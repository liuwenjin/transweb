"use strict";

/**
 * 工具 API 平台注册表。
 *
 * 目标：
 *   1. 把「上游平台地址 / 密钥 / 请求字段 / 响应归一化」集中到一个可扩展的位置；
 *   2. 新增平台时只在这里追加一条注册，不必改动 deepseekTool.js 的中转逻辑；
 *   3. 前端只传平台名（deepseek / 深度求索 / 其他注册别名），绝不传 URL 或 API Key。
 *
 * 当前内置平台：DeepSeek（Chat Completions Tool Calls + Search / Fetch 工具 API）。
 *
 * 新增一个 OpenAI 兼容平台的最小示例：
 *
 *   registerPlatform("moonshot", createOpenAICompatible({
 *     key: "moonshot",
 *     label: "Moonshot",
 *     apiConfigName: "月之暗面",      // 复用 interface/config/common.js 里的 apiConfig
 *     defaultModel: "kimi-k2-0905-preview",
 *     timeoutMs: 120000
 *   }));
 *
 * 若平台协议不是 OpenAI 兼容（例如 Anthropic Messages），可以直接 registerPlatform
 * 并覆盖 buildPayload / buildHeaders / normalizeResponse 三个函数。
 */

let ConfigObject = require("../custom/ConfigObject.js");
let env = require("../custom/env.js");
let WebTool = require("../custom/WebTool.js");
const { configFile } = require("../custom/configFile.js");

const DEFAULT_TIMEOUT_MS = 120000;
const DEFAULT_MAX_TOOLS = 128;
const DEFAULT_MAX_MESSAGES = 200;

// OpenAI 兼容 Chat Completions 中与工具调用相关的顶层字段白名单。
// 只转发白名单字段，避免把 platform / documentId / debug 等中转层参数带给上游。
const OPENAI_REQUEST_FIELDS = [
  "tools",
  "tool_choice",
  "thinking",
  "reasoning_effort",
  "max_tokens",
  "response_format",
  "stop",
  "temperature",
  "top_p",
  "safety_check",
  "title",
  "logprobs",
  "top_logprobs",
  "user_id"
];

let commonData = {};
try {
  commonData = new ConfigObject(configFile("common.js")).data || {};
} catch (e) {
  console.warn("[toolPlatforms] 读取 common.js 失败:", e && e.message);
}

// appConfig.js 中由 `transweb api` 维护的条目作为覆盖层，
// 与 interface/config/interface.js 的合并顺序保持一致。
let appConfigData = {};
try {
  appConfigData = require(configFile("appConfig.js")) || {};
} catch (e) {
  appConfigData = {};
}

const apiConfig = Object.assign(
  {},
  commonData.apiConfig || {},
  (appConfigData && appConfigData.apiConfig) || {}
);

// appConfig 中的条目可能只写 apiKey 环境变量名，需要与 common.js 的同名条目合并，
// 避免覆盖掉 url / authorization 等基础字段。
Object.keys((appConfigData && appConfigData.apiConfig) || {}).forEach((key) => {
  apiConfig[key] = Object.assign(
    {},
    (commonData.apiConfig || {})[key] || {},
    appConfigData.apiConfig[key] || {}
  );
});

function trimSlash(url) {
  return String(url || "").replace(/\/+$/, "");
}

function toBearer(value) {
  let raw = String(value || "").trim();
  if (!raw) return "";
  if (/^Bearer$/i.test(raw)) return "";
  if (/^Bearer\s+/i.test(raw)) {
    let token = raw.replace(/^Bearer\s+/i, "").trim();
    return token ? "Bearer " + token : "";
  }
  return "Bearer " + raw;
}

/**
 * 读取 apiConfig 条目。appConfig 只保存环境变量名时，在这里解析为实际密钥。
 */
function readApiEntry(name) {
  let entry = apiConfig[name] || {};
  if (entry.apiKey && !entry.authorization) {
    let value = env.opt(entry.apiKey);
    if (value) {
      entry = Object.assign({}, entry, { authorization: toBearer(value) });
    }
  }
  return entry;
}

/**
 * 工具计费换算
 * ----------------------------------------------------------------------------
 * DeepSeek 官方按「元」报价，transweb 按「积分」结算：
 *   充值页 ¥499 = 500,000 积分，即约 1000 积分 / 元。
 * 这里把官方单价换算成积分，再由 interface/deepseekTool.js 走
 * Billing.chargePoints() 做余额预检、扣费与提成（与 aiStreamRequest 同一套）。
 *
 * 可用环境变量 POINTS_PER_YUAN 覆盖（例如活动期按 800 积分 / 元结算）。
 */
const DEFAULT_POINTS_PER_YUAN = 1000;
const POINTS_PER_YUAN = (function () {
  const value = Number(env.opt("POINTS_PER_YUAN"));
  return isFinite(value) && value > 0 ? value : DEFAULT_POINTS_PER_YUAN;
})();

/**
 * 语音合成的计费字符数：官方口径「汉字算 2 个字符，其它字符算 1 个」。
 */
function billedChars(text) {
  const str = String(text === undefined || text === null ? "" : text);
  let count = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    const wide =
      (code >= 0x3400 && code <= 0x9fff) || // CJK 统一表意文字
      (code >= 0xf900 && code <= 0xfaff) || // CJK 兼容表意文字
      (code >= 0x3000 && code <= 0x303f) || // 中文标点
      (code >= 0xff00 && code <= 0xffef); // 全角符号
    count += wide ? 2 : 1;
  }
  return count;
}

function roundPrice(value) {
  return Math.round(Number(value || 0) * 1e6) / 1e6;
}

/**
 * 按工具的 billing 配置算这次调用要扣多少积分。
 *
 * billing 结构：
 *   label      计费名称（写进消费记录）
 *   unit       request / char
 *   priceCny   官方单价（元）
 *   perUnits   单价的计量单位，例如 1000 次、10000 字符
 *   units(params, result)  实际用量
 *   billable(result)       是否计费（失败 / 空结果不计费）
 *
 * 返回 null 表示本次不计费；否则给出 { points, priceCny, units, ... }。
 */
function computeToolBilling(tool, params, result, options) {
  const billing = tool && tool.billing;
  if (!billing) return null;
  const skipBillable = !!(options && options.skipBillable);
  if (
    !skipBillable &&
    typeof billing.billable === "function" &&
    !billing.billable(result || {})
  ) {
    return null;
  }

  let units = 0;
  try {
    units = Number(billing.units ? billing.units(params || {}, result || {}) : 1) || 0;
  } catch (e) {
    console.warn("[toolPlatforms] 计算工具用量失败:", e && e.message);
    units = 0;
  }
  if (!(units > 0)) return null;

  const perUnits = Number(billing.perUnits) || 1;
  const priceCny = (Number(billing.priceCny) || 0) * units / perUnits;
  const points = Math.max(1, Math.ceil(priceCny * POINTS_PER_YUAN));

  return {
    tool: (tool && tool.key) || "",
    label: billing.label || (tool && tool.label) || (tool && tool.key) || "工具调用",
    unit: billing.unit || "request",
    units: units,
    priceCny: roundPrice(priceCny),
    unitPriceCny: roundPrice((Number(billing.priceCny) || 0) / perUnits),
    points: points
  };
}

function cloneJson(value, fallback) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (e) {
    return fallback;
  }
}

function toArgumentsText(value) {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "";
  try {
    return JSON.stringify(value);
  } catch (e) {
    return String(value);
  }
}

function parseArguments(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { value: {}, valid: true };
  }
  try {
    return { value: JSON.parse(text), valid: true };
  } catch (e) {
    return { value: null, valid: false, error: e.message };
  }
}

/**
 * 把上游返回的 tool_call 归一化成前端可直接消费的结构。
 * arguments 既保留原始字符串，也尝试解析为对象；解析失败不会抛错。
 */
function normalizeToolCall(call) {
  call = call || {};
  const fn = call.function || {};
  const text = toArgumentsText(
    fn.arguments !== undefined ? fn.arguments : call.arguments
  );
  const parsed = parseArguments(text);

  const result = {
    id: call.id || "",
    type: call.type || "function",
    name: fn.name || call.name || "",
    arguments: parsed.value,
    argumentsText: text,
    argumentsValid: parsed.valid
  };
  if (!parsed.valid) result.argumentsError = parsed.error;
  return result;
}

/**
 * OpenAI 兼容请求体。stream 固定为 false：工具调用需要完整 JSON，
 * 流式增量（tool_calls 分片）留给后续按需扩展。
 */
function buildOpenAIPayload(query) {
  query = query || {};
  const payload = {
    model: query.model,
    messages: query.messages,
    stream: false
  };

  for (const field of OPENAI_REQUEST_FIELDS) {
    if (query[field] !== undefined && query[field] !== null) {
      payload[field] = query[field];
    }
  }
  return payload;
}

function buildOpenAIHeaders(platform) {
  platform = platform || {};
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: platform.authorization,
    "User-Agent": "transweb-tool-gateway/1.0"
  };
}

/**
 * OpenAI 兼容响应归一化。
 *
 * 保留 DeepSeek 扩展字段（reasoning_content / server_tool_calls / annotations），
 * 同时输出现代 OpenAI 风格的 tool_calls，供前端多轮工具执行直接回填。
 */
function normalizeOpenAIResponse(raw, context) {
  raw = raw || {};
  context = context || {};

  const choice = (raw.choices || [])[0] || {};
  const message = choice.message || {};
  const content = message.content === undefined || message.content === null
    ? ""
    : message.content;
  const reasoning =
    message.reasoning_content === undefined || message.reasoning_content === null
      ? ""
      : message.reasoning_content;
  const toolCalls = Array.isArray(message.tool_calls)
    ? message.tool_calls.map(normalizeToolCall)
    : [];

  const assistantMessage = {
    role: "assistant",
    content: content
  };
  if (reasoning) assistantMessage.reasoning_content = reasoning;
  if (toolCalls.length) {
    assistantMessage.tool_calls = toolCalls.map((call) => {
      return {
        id: call.id,
        type: "function",
        function: {
          name: call.name,
          arguments: call.argumentsText
        }
      };
    });
  }
  if (
    Array.isArray(message.server_tool_calls) &&
    message.server_tool_calls.length
  ) {
    assistantMessage.server_tool_calls = cloneJson(
      message.server_tool_calls,
      []
    );
  }

  return {
    id: raw.id || "",
    object: raw.object || "",
    created: raw.created || 0,
    model: raw.model || context.model || "",
    platform: context.platform || "",
    finish_reason: choice.finish_reason || "",
    content: content,
    reasoning_content: reasoning,
    tool_calls: toolCalls,
    server_tool_calls: Array.isArray(message.server_tool_calls)
      ? message.server_tool_calls
      : [],
    annotations: Array.isArray(message.annotations) ? message.annotations : [],
    title: message.title || "",
    refusal: message.refusal || "",
    usage: raw.usage || {},
    system_fingerprint: raw.system_fingerprint || "",
    assistantMessage: assistantMessage
  };
}

/**
 * 创建一个 OpenAI 兼容工具平台。
 *
 * @param {Object} options
 * @param {string} options.key                平台唯一 key（调用时传这个值）
 * @param {string} [options.label]            展示名
 * @param {string} [options.apiConfigName]    从 common.js/appConfig.js 的 apiConfig 读取 url / authorization
 * @param {string} [options.envKey]           直接指定密钥环境变量名（apiConfig 没有时使用）
 * @param {string} [options.url]              完整 chat/completions 地址
 * @param {string} [options.baseUrl]          base 地址，自动拼 /chat/completions 与 /beta/chat/completions
 * @param {string} [options.betaUrl]          strict 模式使用的 beta 地址
 * @param {string} [options.defaultModel]
 * @param {string[]} [options.models]
 * @param {string[]} [options.aliases]        前端可传的平台别名
 * @param {number} [options.timeoutMs]
 */
function createOpenAICompatible(options) {
  options = options || {};
  const entry = options.apiConfigName
    ? readApiEntry(options.apiConfigName)
    : {};

  const baseUrl = trimSlash(
    options.baseUrl ||
      (entry.url || "").replace(/\/chat\/completions\/?$/, "") ||
      ""
  );
  const authorization = toBearer(
    options.authorization ||
      entry.authorization ||
      (options.envKey ? env.opt(options.envKey) : "")
  );
  const url =
    options.url || entry.url || (baseUrl ? baseUrl + "/chat/completions" : "");
  const betaUrl =
    options.betaUrl ||
    (baseUrl ? baseUrl + "/beta/chat/completions" : "");

  return {
    key: options.key,
    protocol: "openai",
    label: options.label || options.apiConfigName || options.key,
    aliases: options.aliases || [],
    url: url,
    baseUrl: baseUrl,
    betaUrl: betaUrl,
    // 工具类 API（Search / Fetch 等）的根地址；默认与聊天接口同源
    toolBaseUrl: options.toolBaseUrl || baseUrl,
    authorization: authorization,
    defaultModel: options.defaultModel || "",
    models: options.models || [],
    tools: options.tools || {},
    timeoutMs: Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS,
    maxTools: Number(options.maxTools) || DEFAULT_MAX_TOOLS,
    maxMessages: Number(options.maxMessages) || DEFAULT_MAX_MESSAGES,
    buildPayload: options.buildPayload || buildOpenAIPayload,
    buildHeaders: options.buildHeaders || buildOpenAIHeaders,
    normalizeResponse: options.normalizeResponse || normalizeOpenAIResponse
  };
}

const platforms = new Map();
const aliasIndex = new Map();

/**
 * 注册/覆盖一个工具平台。重复注册同 key 会覆盖旧定义（便于热更新配置后重启生效）。
 */
function registerPlatform(key, definition) {
  key = String(key || "").trim();
  if (!key) throw new Error("工具平台 key 不能为空");

  definition = definition || {};
  const platform = Object.assign(
    {
      key: key,
      protocol: "openai",
      label: key,
      aliases: [],
      models: [],
      defaultModel: "",
      url: "",
      baseUrl: "",
      betaUrl: "",
      toolBaseUrl: "",
      authorization: "",
      tools: {},
      timeoutMs: DEFAULT_TIMEOUT_MS,
      maxTools: DEFAULT_MAX_TOOLS,
      maxMessages: DEFAULT_MAX_MESSAGES,
      buildPayload: buildOpenAIPayload,
      buildHeaders: buildOpenAIHeaders,
      normalizeResponse: normalizeOpenAIResponse
    },
    definition,
    { key: key }
  );

  platform.aliases = Array.from(
    new Set(
      [key, platform.label]
        .concat(definition.aliases || [])
        .map((item) => String(item || "").trim())
        .filter(Boolean)
    )
  );
  platform.models = Array.from(
    new Set((platform.models || []).map((item) => String(item || "").trim()))
  ).filter(Boolean);

  // 工具类 API 定义（Search / Fetch / 其他平台自定义工具）。
  // 扩展点时只需在平台定义里加一个 tools 条目：
  //   tools: { search: { path: "/v1/tools/search", buildPayload, normalizeResponse } }
  const normalizedTools = {};
  Object.keys(platform.tools || {}).forEach((toolKey) => {
    const tool = platform.tools[toolKey] || {};
    normalizedTools[toolKey] = Object.assign(
      {
        key: toolKey,
        label: tool.label || toolKey,
        method: tool.method || "post",
        path: tool.path || "",
        url: tool.url || "",
        headers: tool.headers || null,
        buildPayload: tool.buildPayload || ((params) => params || {}),
        normalizeResponse:
          tool.normalizeResponse || ((raw) => ({ result: raw }))
      },
      tool
    );
  });
  platform.tools = normalizedTools;

  platforms.set(key, platform);
  platform.aliases.forEach((alias) => {
    aliasIndex.set(alias.toLowerCase(), key);
  });
  return platform;
}

/**
 * 按 key 或别名取平台。未知平台返回 null，由中转接口给出明确错误。
 */
function getPlatform(name) {
  const target = String(name || "deepseek").trim().toLowerCase();
  const key = aliasIndex.get(target);
  return key ? platforms.get(key) : null;
}

/**
 * 按名称取平台下的工具类 API（search / fetch / 其他自定义工具）。
 */
function getPlatformTool(platform, name) {
  if (!platform || !platform.tools) return null;
  const target = String(name || "").trim().toLowerCase();
  if (!target) return null;

  const keys = Object.keys(platform.tools);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === target) {
      return platform.tools[keys[i]];
    }
  }
  return null;
}

/**
 * 列出可调用平台（不返回 URL / 密钥，避免敏感信息下发）。
 */
/**
 * 平台当前生效的抽成比例：taxRateMap（按 key / label）→ 全局 marginRate → 0.1。
 * 与 Billing.priceForTokens 的毛利口径一致，供前端展示「平台服务费 xx%」。
 */
function resolveServiceRate(platform) {
  const taxRateMap = commonData.taxRateMap || {};
  const candidates = [
    taxRateMap[platform.key],
    taxRateMap[platform.label],
    commonData.marginRate,
    0.1
  ];
  for (let i = 0; i < candidates.length; i += 1) {
    const value = candidates[i];
    if (value !== undefined && value !== null && isFinite(Number(value))) {
      return Number(value);
    }
  }
  return 0.1;
}

function listPlatforms() {
  return Array.from(platforms.values()).map((platform) => {
    return {
      key: platform.key,
      label: platform.label,
      aliases: platform.aliases.slice(),
      protocol: platform.protocol,
      defaultModel: platform.defaultModel,
      models: platform.models.slice(),
      tools: Object.keys(platform.tools || {}).map((toolKey) => {
        const tool = platform.tools[toolKey];
        const billing = tool.billing || null;
        return {
          key: toolKey,
          label: tool.label || toolKey,
          billing: billing
            ? {
                unit: billing.unit || "request",
                priceCny: Number(billing.priceCny) || 0,
                perUnits: Number(billing.perUnits) || 1
              }
            : null
        };
      }),
      timeoutMs: platform.timeoutMs,
      // 前端用来显示「平台服务费 xx%」
      serviceRate: resolveServiceRate(platform),
      configured: Boolean(
        platform.authorization &&
          (platform.url || Object.keys(platform.tools || {}).length)
      )
    };
  });
}

// ─────────────────────────────────────────────────────────────
// 内置平台：DeepSeek
// 地址与密钥优先取 common.js 的 apiConfig["深度求索"]（可用 appConfig 覆盖），
// 没有配置时回退到官方地址与 API_KEY_DEEPSEEK。
// ─────────────────────────────────────────────────────────────
const deepseekEntry = readApiEntry("深度求索");

registerPlatform(
  "deepseek",
  createOpenAICompatible({
    key: "deepseek",
    label: "DeepSeek",
    apiConfigName: "深度求索",
    url: deepseekEntry.url || "https://api.deepseek.com/chat/completions",
    betaUrl: "https://api.deepseek.com/beta/chat/completions",
    authorization:
      deepseekEntry.authorization ||
      (env.opt("API_KEY_DEEPSEEK")
        ? toBearer(env.opt("API_KEY_DEEPSEEK"))
        : ""),
    // 与 interface/config/appConfig.js 的 defaultModel 保持一致，
    // 同时也在 common.js 的 tokenRateMap 中，避免计费落到默认费率。
    defaultModel: "deepseek-v4-flash",
    models: ["deepseek-v4-flash", "deepseek-v4-pro", "deepseek-flash"],
    aliases: [
      "深度求索",
      "deepseek-chat",
      "deepseek-flash",
      "deepseek-v4-flash",
      "deepseek-v4-pro"
    ],
    // DeepSeek Tool APIs（Search / Fetch）与聊天接口同域，路径见官方文档
    toolBaseUrl: deepseekEntry.toolBaseUrl || "https://api.deepseek.com",
    tools: {
      search: {
        label: "联网搜索",
        path: "/v1/tools/search",
        buildPayload: function (params) {
          params = params || {};
          let query = params.query !== undefined ? params.query : params.q;
          query = String(query || "").trim();
          if (!query) throw new Error("search 需要 query");
          if (Array.from(query).length > 128) {
            throw new Error("search.query 不能超过 128 个字符");
          }

          const payload = { query: query };
          if (params.count !== undefined) {
            const count = Number(params.count);
            if (!Number.isInteger(count) || count < 1 || count > 50) {
              throw new Error("search.count 必须是 1 ~ 50 的整数");
            }
            payload.count = count;
          }
          if (params.ori_question !== undefined && params.ori_question !== null) {
            const ori = String(params.ori_question).trim();
            if (!ori || Array.from(ori).length > 128) {
              throw new Error("search.ori_question 必须是 1 ~ 128 个字符");
            }
            payload.ori_question = ori;
          }
          if (params.localization !== undefined && params.localization !== null) {
            payload.localization = String(params.localization);
          }
          if (params.need_content !== undefined) {
            payload.need_content = params.need_content === true;
          }
          return payload;
        },
        normalizeResponse: function (raw) {
          raw = raw || {};
          const results = Array.isArray(raw.results) ? raw.results : [];
          return { results: results, count: results.length };
        },
        // DeepSeek 官方：Search API 每 1,000 次成功请求 5 元，
        // 只有 HTTP 200 且 results 非空才计费。
        billing: {
          label: "Search API",
          unit: "request",
          priceCny: 5,
          perUnits: 1000,
          units: function () {
            return 1;
          },
          billable: function (result) {
            return !!(result && Array.isArray(result.results) && result.results.length);
          }
        }
      },
      fetch: {
        label: "网页读取",
        path: "/v1/tools/fetch",
        buildPayload: function (params) {
          params = params || {};
          const url = String(params.url || "").trim();
          if (!url) throw new Error("fetch 需要 url");
          if (url.length > 8192) {
            throw new Error("fetch.url 不能超过 8192 个字符");
          }

          // 虽然实际抓取发生在 DeepSeek 侧，仍在入口拦截内网 / 回环地址，
          // 避免把中转接口变成内网探测入口。
          let parsed;
          try {
            parsed = WebTool.objectTool.assertSafePublicUrl(url);
          } catch (e) {
            throw new Error("fetch.url 不允许：" + e.message);
          }
          if (parsed.username || parsed.password) {
            throw new Error("fetch.url 不允许包含用户名或密码");
          }
          return { url: parsed.toString() };
        },
        normalizeResponse: function (raw) {
          raw = raw || {};
          return {
            title: raw.title || "",
            content: raw.content || ""
          };
        },
        // DeepSeek 官方：Fetch API 每 1,000 次成功请求 5 元，
        // 只有返回网页正文才计费。
        billing: {
          label: "Fetch API",
          unit: "request",
          priceCny: 5,
          perUnits: 1000,
          units: function () {
            return 1;
          },
          billable: function (result) {
            return !!(result && String(result.content || "").trim());
          }
        }
      },
      /**
       * 语音合成：DeepSeek 官方「整段合成」接口。
       * 文档：https://api-docs.deepseek.com/zh-cn/guides/tts/
       *
       *   POST https://api.deepseek.com/v1/tools/tts
       *   { text, voice_id: "stella" | "tide", format: "wav" | "pcm", filter_markdown }
       *
       * 音频在响应体里流式返回：wav 为 audio/wav，pcm 为 24kHz / 16bit / 单声道
       * 原始数据，所以必须用 responseType: arraybuffer 读二进制，不能按 JSON 解析。
       * 前端通过 aigcInterface.deepseekToolApi("text_to_speech", {...}) 调用；
       * deepseekToolCall 只转发 Chat Completions，拿不到音频字节。
       *
       * 环境变量（都可选）：
       *   DEEPSEEK_TTS_URL   完整地址覆盖（默认 <platform.toolBaseUrl>/v1/tools/tts）
       *   DEEPSEEK_TTS_KEY   单独的音色密钥（默认复用平台 Authorization）
       */
      text_to_speech: {
        label: "语音合成",
        path: "/v1/tools/tts",
        url: env.opt("DEEPSEEK_TTS_URL") || "",
        method: "post",
        responseType: "arraybuffer",
        timeoutMs: 180000,
        headers: env.opt("DEEPSEEK_TTS_KEY")
          ? { Authorization: toBearer(env.opt("DEEPSEEK_TTS_KEY")) }
          : null,
        buildPayload: function (params) {
          params = params || {};

          let text = params.text;
          if (text === undefined) text = params.input;
          if (text === undefined) text = params.content;
          text = String(text === undefined || text === null ? "" : text).trim();
          if (!text) throw new Error("text_to_speech 需要 text");
          if (Array.from(text).length > 10000) {
            throw new Error("text_to_speech.text 不能超过 10000 个计费字符");
          }
          if (Buffer.byteLength(text, "utf8") > 64 * 1024) {
            throw new Error("text_to_speech.text 超过 64 KiB 请求体上限");
          }

          const payload = { text: text };

          const voice = String(params.voice_id || params.voiceId || "").trim();
          if (voice) payload.voice_id = voice;

          const format = String(params.format || "").trim().toLowerCase();
          if (format) {
            if (format !== "wav" && format !== "pcm") {
              throw new Error("text_to_speech.format 只支持 wav 或 pcm");
            }
            payload.format = format;
          }

          if (params.filter_markdown !== undefined && params.filter_markdown !== null) {
            payload.filter_markdown = params.filter_markdown !== false;
          }

          return payload;
        },
        normalizeResponse: function (raw, context) {
          raw = raw || {};
          const buffer = raw.buffer;
          if (!buffer || !buffer.length) {
            throw new Error("语音合成没有返回音频数据");
          }

          const requested = String(
            (context && context.params && context.params.format) || "wav"
          ).toLowerCase();

          // wav 返回 audio/wav；pcm 的 content-type 带 rate/bits 等参数，取主类型即可
          let mime = String(raw.contentType || "").split(";")[0].trim().toLowerCase();
          if (mime.indexOf("audio/") !== 0) {
            mime = requested === "pcm" ? "audio/pcm" : "audio/wav";
          }

          return {
            audio: "data:" + mime + ";base64," + Buffer.from(buffer).toString("base64"),
            mime: mime,
            bytes: buffer.length,
            format: requested
          };
        },
        // DeepSeek 官方：语音合成每 10,000 个计费字符 3 元（限时 5 折），
        // 汉字算 2 个字符，其它算 1 个；按请求文本计费，不按返回音频时长。
        billing: {
          label: "TTS API",
          unit: "char",
          priceCny: 3,
          perUnits: 10000,
          units: function (params) {
            return billedChars(params && params.text);
          },
          billable: function (result) {
            return !!(result && Number(result.bytes) > 0);
          }
        }
      }
    },
    timeoutMs: 120000
  })
);

module.exports = {
  registerPlatform,
  getPlatform,
  getPlatformTool,
  listPlatforms,
  createOpenAICompatible,
  normalizeToolCall,
  normalizeOpenAIResponse,
  buildOpenAIPayload,
  OPENAI_REQUEST_FIELDS,
  computeToolBilling,
  billedChars,
  resolveServiceRate,
  POINTS_PER_YUAN
};
