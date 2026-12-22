"use strict";

/**
 * DeepSeek 工具 API 统一中转接口。
 *
 * 结构参考 interface/custom.js：默认导出一个对象，键名即路由名，
 * RestFulConfig 会自动注册成 /deepseekTool/<键名>。
 *
 * 提供三个端点：
 *   POST /deepseekTool/toolCall      统一工具调用中转（Function Calling，当前支持
 *                                    DeepSeek，可在 interface/toolPlatforms.js 中扩展）
 *   POST /deepseekTool/toolApi       平台工具类 API 中转（Search / Fetch 等）
 *   GET  /deepseekTool/listPlatforms 列出已注册平台、模型与工具
 *
 * 设计要点：
 *   - 前端只传平台名与工具定义，URL / API Key 全部留在服务端；
 *   - 请求字段按白名单转发，避免中转层参数泄漏给上游；
 *   - 响应归一化为 { content, reasoning_content, tool_calls, assistantMessage, usage }，
 *     前端拿到后可以直接回填下一轮 messages；
 *   - 沿用现有 AI 网关的登录鉴权、积分余额检查与计费记录。
 */

let WebTool = require("../custom/WebTool.js");
let ConfigObject = require("../custom/ConfigObject.js");
const { configFile } = require("../custom/configFile.js");
let crypto = require("crypto");
let ObjectId = require("mongodb").ObjectId;
let toolPlatforms = require("./toolPlatforms.js");

let commonData = {};
try {
  commonData = new ConfigObject(configFile("common.js")).data || {};
} catch (e) {
  console.warn("[deepseekTool] 读取 common.js 失败:", e && e.message);
}

// 复用 interface/gpt.js 的计费实现。gpt.js 把 Billing 作为非端点字段导出，
// RestFulConfig 只注册带 callback 的字段，因此不会额外暴露 HTTP 路由。
let Billing = null;
try {
  Billing = require("./gpt.js").Billing || null;
} catch (e) {
  console.warn("[deepseekTool] 计费模块加载失败，工具调用将不计费:", e && e.message);
}

const ALLOWED_ROLES = ["system", "user", "assistant", "tool", "latest_reminder"];
const TOOL_NAME_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const TOOL_TYPE_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
const MODEL_RE = /^[a-zA-Z0-9._:/@-]{1,160}$/;
const TRANSIENT_STATUS = [408, 429, 500, 502, 503, 504];
const RATE_LIMIT_PER_MINUTE = 60;
const MAX_MESSAGES = 200;
const MAX_TOOLS = 128;
const MAX_TOKENS_LIMIT = 393216;

const rateBuckets = new Map();

function reply(data, req, res) {
  if (res.headersSent || res.writableEnded) return;
  return WebTool.requestTool.sendData(data, req, res);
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

function assertNumberInRange(value, field, min, max, integer) {
  if (value === undefined || value === null) return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new Error(`${field} 必须是 ${min} ~ ${max} 之间的${integer ? "整数" : "数值"}`);
  }
  if (integer && !Number.isInteger(num)) {
    throw new Error(`${field} 必须是整数`);
  }
  return num;
}

function normalizeAssistantToolCall(call, index) {
  call = call || {};
  const fn = call.function || {};
  if (!fn.name || !TOOL_NAME_RE.test(String(fn.name))) {
    throw new Error(`messages[assistant].tool_calls[${index}] 缺少合法的 function.name`);
  }
  return {
    id: call.id || `call_${Date.now()}_${index}`,
    type: "function",
    function: {
      name: String(fn.name),
      arguments: toArgumentsText(fn.arguments)
    }
  };
}

/**
 * 统一 messages 结构：只保留 Chat Completions 认识的字段。
 * 支持字符串内容、图片 content parts、assistant.tool_calls、tool.tool_call_id。
 */
function normalizeMessages(input) {
  if (!Array.isArray(input)) return [];

  if (input.length > MAX_MESSAGES) {
    throw new Error(`messages 数量不能超过 ${MAX_MESSAGES}`);
  }

  return input.map((message, index) => {
    if (typeof message === "string") {
      return { role: "user", content: message };
    }
    if (!message || typeof message !== "object") {
      throw new Error(`messages[${index}] 格式不正确`);
    }

    const role = String(message.role || "");
    if (ALLOWED_ROLES.indexOf(role) === -1) {
      throw new Error(
        `messages[${index}].role 非法：${role || "(empty)"}，允许值：${ALLOWED_ROLES.join(" / ")}`
      );
    }

    const item = {
      role: role,
      content: message.content === undefined ? "" : message.content
    };

    if (typeof item.content === "function" || typeof item.content === "symbol") {
      throw new Error(`messages[${index}].content 类型非法`);
    }
    if (message.name) item.name = String(message.name);
    if (message.reasoning_content !== undefined) {
      item.reasoning_content = message.reasoning_content;
    }

    if (role === "tool") {
      if (!message.tool_call_id) {
        throw new Error(`messages[${index}] 为 tool 消息时必须提供 tool_call_id`);
      }
      item.tool_call_id = String(message.tool_call_id);
    }

    if (Array.isArray(message.tool_calls)) {
      item.tool_calls = message.tool_calls.map(normalizeAssistantToolCall);
    }

    // DeepSeek 联网工具：服务端工具调用记录需要原样回填
    if (Array.isArray(message.server_tool_calls)) {
      item.server_tool_calls = cloneJson(message.server_tool_calls, []);
    }

    return item;
  });
}

/**
 * 统一工具定义：
 *   { type:"function", function:{ name, description, parameters, strict } }
 *   { type:"deepseek_web_search" } / { type:"deepseek_read_url" }
 * 同时兼容 { name, description, parameters } 简写。
 */
function normalizeTools(input) {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) {
    throw new Error("tools 必须是数组");
  }
  if (input.length > MAX_TOOLS) {
    throw new Error(`tools 数量不能超过 ${MAX_TOOLS}`);
  }

  const names = Object.create(null);

  return input.map((tool, index) => {
    if (typeof tool === "string") {
      if (!TOOL_TYPE_RE.test(tool)) {
        throw new Error(`tools[${index}] 类型非法`);
      }
      return { type: tool };
    }
    if (!tool || typeof tool !== "object") {
      throw new Error(`tools[${index}] 格式不正确`);
    }

    let fn = null;
    if (tool.type === "function") {
      fn = tool.function || (tool.name ? tool : {});
    } else if (!tool.type && tool.name) {
      fn = tool;
    }

    if (fn) {
      const name = String(fn.name || "").trim();
      if (!TOOL_NAME_RE.test(name)) {
        throw new Error(
          `tools[${index}].function.name 非法：${name || "(empty)"}，仅允许字母、数字、下划线和短横线，最长 128`
        );
      }
      if (names[name]) {
        throw new Error(`工具名称重复：${name}`);
      }
      names[name] = true;

      const output = {
        type: "function",
        function: {
          name: name
        }
      };
      if (fn.description) output.function.description = String(fn.description);
      if (fn.parameters !== undefined && fn.parameters !== null) {
        if (typeof fn.parameters !== "object" || Array.isArray(fn.parameters)) {
          throw new Error(`tools[${index}].function.parameters 必须是 JSON Schema 对象`);
        }
        output.function.parameters = cloneJson(fn.parameters, {});
      }
      if (fn.strict === true) output.function.strict = true;
      return output;
    }

    // 内置工具（deepseek_web_search / deepseek_read_url）或其他平台扩展工具
    const type = String(tool.type || "").trim();
    if (!type) {
      throw new Error(`tools[${index}] 缺少 type 或 function.name`);
    }
    if (!TOOL_TYPE_RE.test(type)) {
      throw new Error(`tools[${index}].type 非法：${type}`);
    }

    const output = {};
    Object.keys(tool).forEach((key) => {
      if (typeof tool[key] !== "function" && tool[key] !== undefined) {
        output[key] = cloneJson(tool[key], tool[key]);
      }
    });
    output.type = type;
    return output;
  });
}

function withStrictMode(tools, strict) {
  if (!strict) return tools;
  return tools.map((tool) => {
    if (tool.type !== "function") return tool;
    return Object.assign({}, tool, {
      function: Object.assign({}, tool.function, { strict: true })
    });
  });
}

function optionalObject(value, field) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${field} 必须是对象`);
  }
  return cloneJson(value, {});
}

function pickNumber(body, key, min, max, integer) {
  return assertNumberInRange(body[key], key, min, max, integer);
}

function takeRateToken(key) {
  const now = Date.now();
  const windowStart = Math.floor(now / 60000);
  let bucket = rateBuckets.get(key);

  if (!bucket || bucket.window !== windowStart) {
    bucket = { window: windowStart, count: 0 };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;

  // 防止 Map 无限增长：窗口切换时顺手清理旧桶
  if (rateBuckets.size > 5000) {
    for (const [bucketKey, item] of rateBuckets) {
      if (!item || item.window !== windowStart) rateBuckets.delete(bucketKey);
    }
  }
  return bucket.count <= RATE_LIMIT_PER_MINUTE;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 发起上游请求：超时 + 客户端断开联动取消 + 瞬时错误重试一次。
 *
 * options:
 *   headers   额外请求头（工具级覆盖）
 *   timeoutMs 本次超时（默认取平台配置）
 *   method    HTTP 方法（默认 POST；GET/DELETE 会把 payload 拼到 query）
 */
async function requestUpstream(platform, url, payload, clientSignal, options) {
  options = options || {};
  const attempts = 2;
  const timeoutMs = Number(options.timeoutMs) || platform.timeoutMs;
  const method = String(options.method || "POST").toUpperCase();
  const headers = Object.assign(
    {},
    platform.buildHeaders(platform),
    options.headers || {}
  );
  let targetUrl = url;
  let requestBody;

  if (method === "GET" || method === "DELETE") {
    targetUrl = WebTool.objectTool.attachParams(url, payload || {});
  } else {
    requestBody = JSON.stringify(payload || {});
  }

  const responseType = String(options.responseType || "json").toLowerCase();

  let lastResult = null;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    let timedOut = false;
    let clientAborted = false;

    const onClientAbort = () => {
      clientAborted = true;
      controller.abort();
    };

    if (clientSignal) {
      if (clientSignal.aborted) onClientAbort();
      else clientSignal.addEventListener("abort", onClientAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(targetUrl, {
        method: method,
        headers: headers,
        body: requestBody,
        signal: controller.signal
      });
      const contentType = response.headers.get("content-type") || "";
      // 音频一类二进制响应不能按文本解码；失败时仍然读文本，方便把上游错误透出
      const wantsBinary =
        response.ok &&
        (responseType === "arraybuffer" ||
          responseType === "binary" ||
          responseType === "audio");

      let text = "";
      let json = null;
      let parseError = "";
      let binary = null;

      if (wantsBinary) {
        binary = Buffer.from(await response.arrayBuffer());
      } else {
        text = await response.text();
        if (text) {
          try {
            json = JSON.parse(text);
          } catch (e) {
            parseError = e.message;
          }
        }
      }

      const result = {
        ok: response.ok,
        status: response.status,
        json: json,
        text: text,
        binary: binary,
        contentType: contentType,
        bytes: binary ? binary.length : 0,
        parseError: parseError,
        timedOut: false,
        aborted: false
      };

      if (
        response.ok ||
        TRANSIENT_STATUS.indexOf(response.status) === -1 ||
        attempt === attempts
      ) {
        return result;
      }
      lastResult = result;
    } catch (error) {
      if (clientAborted) {
        return { ok: false, aborted: true, timedOut: false, error: error };
      }
      if (timedOut) {
        return { ok: false, aborted: false, timedOut: true, error: error };
      }

      lastResult = {
        ok: false,
        aborted: false,
        timedOut: false,
        status: 0,
        error: error
      };
      if (attempt === attempts) return lastResult;
    } finally {
      clearTimeout(timer);
      if (clientSignal) {
        clientSignal.removeEventListener("abort", onClientAbort);
      }
    }

    await sleep(300 * attempt);
  }

  return lastResult;
}

function readUpstreamError(upstream) {
  upstream = upstream || {};
  const body = upstream.json || {};
  const error = body.error || {};
  let message =
    error.message ||
    (upstream.text ? String(upstream.text).slice(0, 500) : "") ||
    (upstream.parseError
      ? "上游返回了非 JSON 内容：" + upstream.parseError
      : "上游接口请求失败");

  return {
    status: upstream.status || 0,
    code: error.code || "",
    type: error.type || "",
    param: error.param || "",
    message: message
  };
}

function mapUpstreamError(upstream) {
  const info = readUpstreamError(upstream);
  const status = info.status;

  if (status === 401) {
    return {
      ret: 1,
      message: "工具平台鉴权失败，请检查服务端 API Key 配置。",
      data: { status: status }
    };
  }
  if (status === 402) {
    return {
      ret: 2,
      message: "工具平台账户余额不足，请先充值。",
      data: { status: status }
    };
  }
  if (status === 429) {
    return {
      ret: 4,
      message: "工具平台请求过于频繁，请稍后再试。",
      data: { status: status }
    };
  }
  if (status === 403) {
    return {
      ret: 3,
      message: "工具平台拒绝了本次请求：" + info.message,
      data: info
    };
  }
  if (status === 404) {
    return {
      ret: 3,
      message: "工具平台未找到可用结果：" + info.message,
      data: info
    };
  }
  if (status === 400 || status === 422) {
    return {
      ret: 3,
      message: "工具调用参数被上游拒绝：" + info.message,
      data: info
    };
  }
  return {
    ret: 3,
    message: "工具接口上游请求失败：" + info.message,
    data: info
  };
}

function readRequestMeta(req, body) {
  const hUrl = req.get("referer") || "";
  const documentId =
    body.documentId || WebTool.objectTool.urlQuery(hUrl, "id") || "";
  const fromUrl = WebTool.objectTool.urlQuery(hUrl, "from") || "";
  // 作品查看页 URL 通常带 dataId（questionData._id），
  // 即使前端没显式传 recordId，也能在服务端兜底关联。
  const urlDataId = WebTool.objectTool.urlQuery(hUrl, "dataId") || "";
  return {
    documentId: String(documentId || ""),
    // 所属作品记录 id（aiStreamRequest / aiGatewayRequest 写入 questionData 的 _id）。
    // 优先请求体，其次页面 URL 上的 dataId，最后兼容 parentId / workId。
    recordId: String(
      body.recordId ||
        body.parentId ||
        body.dataId ||
        body.workId ||
        urlDataId ||
        ""
    ),
    platform: String(body.platform || body.apiName || "deepseek"),
    agentId: String(body.agentId || ""),
    from: String(body.fromAccount || body.from || fromUrl || ""),
    root: String(body.rootAccount || ""),
    taxRate: Number(body.taxRate) || 0.1
  };
}

/**
 * 请求里没带 recordId 时的兜底：
 * 取同一文档最近一条带 recordId 的作品记录（排除工具记录本身）。
 * 只在确实拿不到 id 时查一次，避免工具记录全部变成无主记录。
 */
async function resolveRecordIdFromDb(meta, session, db) {
  if (meta.recordId) return meta.recordId;
  if (!db || !meta.documentId) return "";
  try {
    const dbItem = typeof db.db === "function" ? db.db() : db;
    const doc = await dbItem.collection("questionData").findOne(
      {
        folderName: session.folderName,
        documentId: meta.documentId,
        recordId: { $exists: true, $ne: "" },
        recordType: { $nin: ["toolCall", "modelRound"] },
        type: { $ne: "aigcTool" }
      },
      {
        sort: { _time: -1 },
        projection: { recordId: 1, _id: 1 }
      }
    );
    if (!doc) return "";
    return String(doc.recordId || doc._id || "");
  } catch (e) {
    console.warn("[deepseekTool] 兜底查找作品记录失败:", e && e.message);
    return "";
  }
}

/** 解析工具记录查询的候选 versionId（32 位 hex），支持逗号分隔或 JSON 数组。 */
function normalizeHashList(value) {
  let list = value;
  if (typeof list === "string") {
    const text = list.trim();
    if (text.startsWith("[")) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) list = parsed;
      } catch (e) {
        list = null;
      }
    }
    if (!Array.isArray(list)) list = text.split(",");
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  list.forEach((item) => {
    const text = String(item || "").trim();
    if (/^[0-9a-fA-F]{32}$/.test(text)) seen.add(text);
  });
  return Array.from(seen);
}

function buildBillingBaseId(messages) {
  try {
    return crypto
      .createHash("md5")
      .update(JSON.stringify(messages || []))
      .digest("hex");
  } catch (e) {
    return "tool-" + Date.now();
  }
}

function recordBilling(result, meta, session, db) {
  if (!Billing || !db || !result || !result.usage) return;
  if (commonData.toolRelayBilling === false) return;

  const usage = result.usage || {};
  const promptTokens = Number(usage.prompt_tokens) || 0;
  const completionTokens = Number(usage.completion_tokens) || 0;
  if (!promptTokens && !completionTokens) return;

  const content =
    result.content ||
    (result.tool_calls && result.tool_calls.length
      ? JSON.stringify(result.tool_calls.map((call) => call.arguments))
      : "");

  const toolNames = (result.tool_calls || [])
    .map((call) => call && call.name)
    .filter(Boolean);
  const hasToolCalls = toolNames.length > 0;

  console.log(
    "[deepseekTool] record",
    hasToolCalls ? "toolCall" : "modelRound",
    "recordId:",
    meta.recordId || "(empty)",
    "tool:",
    hasToolCalls ? toolNames.join(",") : "模型回合"
  );

  try {
    Promise.resolve(
      Billing.recordUsage(
        Object.assign({}, usage, {
          result: content,
          // 工具记录使用独立 _id，并通过 recordId + recordType 挂到作品记录下。
          _id: new ObjectId(),
          recordType: hasToolCalls ? "toolCall" : "modelRound",
          recordId: meta.recordId || "",
          tool: hasToolCalls ? toolNames.join(",") : "模型回合",
          platform: meta.platform || "deepseek",
          toolType: "function",
          isShare: "false",
          type: "aigcTool",
          label: hasToolCalls ? "工具调用" : "模型回合"
        }),
        {
          model: String(meta.model || "api").toLowerCase(),
          root: meta.root,
          baseId: buildBillingBaseId(meta.messages),
          folderName: session.folderName,
          agentId: meta.agentId,
          documentId: meta.documentId,
          from: meta.from,
          marginRate: meta.taxRate,
          sessionData: session
        },
        "success",
        db
      )
    ).catch((e) => {
      console.warn("[deepseekTool] 计费记录失败:", e && e.message);
    });
  } catch (e) {
    console.warn("[deepseekTool] 计费记录失败:", e && e.message);
  }
}

async function checkBilling(session, db, cost) {
  if (!commonData.pointsSwitch || !Billing || !db) return true;
  const need = Number(cost) > 0 ? Number(cost) : 100;
  try {
    return await Billing.checkBalance(session, need, db);
  } catch (e) {
    console.warn("[deepseekTool] 余额检查失败:", e && e.message);
    return true; // 余额服务异常时不阻断工具调用，后续计费仍会记录
  }
}

/** 工具 API 记录里保存一份可读的结果摘要，避免只存时间戳无法排查。 */
function buildToolRecordResult(platform, tool, params, normalized) {
  try {
    let output = normalized;
    if (normalized && typeof normalized === "object") {
      if (typeof normalized.audio === "string" && normalized.audio.length > 200) {
        // TTS 返回的是完整 base64 音频，记录里只保留大小信息
        output = {
          mime: normalized.mime,
          bytes: normalized.bytes,
          format: normalized.format,
          audio: "[audio data " + normalized.audio.length + " chars]",
        };
      } else if (Array.isArray(normalized.results)) {
        output = {
          count: normalized.count || normalized.results.length,
          results: normalized.results.slice(0, 5).map(function (item) {
            if (!item || typeof item !== "object") return item;
            return {
              title: item.title || item.name || "",
              url: item.url || item.link || "",
              snippet: String(
                item.snippet || item.content || item.summary || ""
              ).slice(0, 300),
            };
          }),
        };
      } else if (
        typeof normalized.content === "string" &&
        normalized.content.length > 2000
      ) {
        output = Object.assign({}, normalized, {
          content: normalized.content.slice(0, 2000) + "…",
        });
      }
    }

    const payload = {
      platform: platform.key,
      tool: tool.key,
      params: params,
      output: output,
    };
    let text = JSON.stringify(payload);
    if (text.length > 4000) text = text.slice(0, 4000) + "…";
    return text;
  } catch (e) {
    return "tool:" + tool.key + ":" + Date.now();
  }
}

async function handleToolCall(req, res, db) {
  const body = req.body || {};
  const session = (req.session && req.session.data) || {};

  if (!session.folderName) {
    return reply({ ret: 1, message: "请先登录后再调用工具接口。" }, req, res);
  }

  const platformName = body.platform || body.apiName || "deepseek";
  const platform = toolPlatforms.getPlatform(platformName);
  if (!platform) {
    return reply(
      {
        ret: 1,
        message: `暂不支持的工具平台：${platformName}，请先在 interface/toolPlatforms.js 中注册。`
      },
      req,
      res
    );
  }
  if (!platform.url) {
    return reply(
      { ret: 1, message: `工具平台「${platform.label}」未配置接口地址。` },
      req,
      res
    );
  }
  if (!platform.authorization) {
    return reply(
      {
        ret: 1,
        message: `工具平台「${platform.label}」未配置 API Key，请检查服务端环境变量。`
      },
      req,
      res
    );
  }

  let messages;
  let tools;
  try {
    messages = normalizeMessages(body.messages);
    tools = normalizeTools(body.tools);
  } catch (e) {
    return reply({ ret: 1, message: e.message }, req, res);
  }

  if (!messages.length) {
    return reply({ ret: 1, message: "messages 不能为空。" }, req, res);
  }
  if (messages.length > (platform.maxMessages || MAX_MESSAGES)) {
    return reply(
      {
        ret: 1,
        message: `messages 数量不能超过 ${platform.maxMessages || MAX_MESSAGES}`
      },
      req,
      res
    );
  }
  if (tools.length > (platform.maxTools || MAX_TOOLS)) {
    return reply(
      {
        ret: 1,
        message: `tools 数量不能超过 ${platform.maxTools || MAX_TOOLS}`
      },
      req,
      res
    );
  }

  const model = String(body.model || platform.defaultModel || "").trim();
  if (!model || !MODEL_RE.test(model)) {
    return reply(
      {
        ret: 1,
        message: `请为平台「${platform.label}」指定合法的 model。`
      },
      req,
      res
    );
  }

  let maxTokens;
  let temperature;
  let topP;
  let topLogprobs;
  try {
    maxTokens = assertNumberInRange(
      body.max_tokens,
      "max_tokens",
      1,
      MAX_TOKENS_LIMIT,
      true
    );
    temperature = pickNumber(body, "temperature", 0, 2, false);
    topP = pickNumber(body, "top_p", 0, 1, false);
    topLogprobs = pickNumber(body, "top_logprobs", 0, 20, true);
  } catch (e) {
    return reply({ ret: 1, message: e.message }, req, res);
  }

  if (!takeRateToken(String(session.folderName))) {
    return reply(
      {
        ret: 4,
        message: `工具调用过于频繁（每分钟最多 ${RATE_LIMIT_PER_MINUTE} 次），请稍后再试。`
      },
      req,
      res
    );
  }

  const balanceOk = await checkBilling(session, db);
  if (!balanceOk) {
    return reply({ ret: 2, message: "积分余额不足，请充值。" }, req, res);
  }

  const strict =
    body.strict === true ||
    tools.some(
      (tool) =>
        tool.type === "function" && tool.function && tool.function.strict === true
    );
  if (strict && !tools.length) {
    return reply(
      { ret: 1, message: "strict 模式需要至少声明一个 function 工具。" },
      req,
      res
    );
  }

  let responseFormat;
  let thinking;
  let safetyCheck;
  let title;
  try {
    responseFormat = optionalObject(body.response_format, "response_format");
    if (body.thinking === true) thinking = { type: "enabled" };
    else if (body.thinking === false) thinking = { type: "disabled" };
    else thinking = optionalObject(body.thinking, "thinking");
    safetyCheck = optionalObject(body.safety_check, "safety_check");
    title = optionalObject(body.title, "title");
  } catch (e) {
    return reply({ ret: 1, message: e.message }, req, res);
  }

  const meta = readRequestMeta(req, body);
  meta.recordId = await resolveRecordIdFromDb(meta, session, db);
  const userId =
    typeof body.user_id === "string" && body.user_id.trim()
      ? body.user_id.trim().slice(0, 512)
      : "tw-" + buildBillingBaseId([String(session.folderName)]).slice(0, 16);

  const query = {
    model: model,
    messages: messages,
    tools: tools.length ? tools : undefined,
    tool_choice: body.tool_choice,
    thinking: thinking,
    reasoning_effort: body.reasoning_effort,
    max_tokens: maxTokens,
    response_format: responseFormat,
    stop: body.stop,
    temperature: temperature,
    top_p: topP,
    safety_check: safetyCheck,
    title: title,
    logprobs: body.logprobs === true ? true : undefined,
    top_logprobs: topLogprobs,
    user_id: userId,
    strict: strict
  };

  if (strict) {
    query.tools = withStrictMode(tools, true);
  }

  let payload;
  try {
    payload = await platform.buildPayload(query);
  } catch (e) {
    return reply(
      { ret: 1, message: "工具调用参数组装失败：" + (e.message || e) },
      req,
      res
    );
  }
  const targetUrl = strict && platform.betaUrl ? platform.betaUrl : platform.url;

  // 客户端断开时联动取消上游请求，避免继续消耗 token。
  const clientAbort = new AbortController();
  const onResClose = () => {
    if (!res.writableEnded) clientAbort.abort();
  };
  res.once("close", onResClose);

  let upstream;
  try {
    upstream = await requestUpstream(
      platform,
      targetUrl,
      payload,
      clientAbort.signal
    );
  } catch (e) {
    console.error("[deepseekTool] 请求上游异常:", e && e.message);
    return reply(
      { ret: 3, message: "工具接口上游请求失败。", data: { reason: String(e && e.message || e) } },
      req,
      res
    );
  } finally {
    res.removeListener("close", onResClose);
  }

  if (upstream && upstream.aborted) {
    // 客户端已断开，不再写响应
    return;
  }
  if (upstream && upstream.timedOut) {
    return reply(
      {
        ret: 5,
        message: `工具平台请求超时（${Math.round(platform.timeoutMs / 1000)} 秒），请稍后重试。`
      },
      req,
      res
    );
  }
  if (!upstream || !upstream.ok) {
    if (upstream && !upstream.status) {
      console.error(
        "[deepseekTool] 网络错误:",
        upstream && upstream.error && upstream.error.message
      );
      return reply(
        { ret: 3, message: "工具接口网络请求失败，请稍后重试。" },
        req,
        res
      );
    }
    return reply(mapUpstreamError(upstream), req, res);
  }
  if (!upstream.json) {
    return reply(
      {
        ret: 3,
        message: "工具平台返回了无法解析的响应。",
        data: { parseError: upstream.parseError || "" }
      },
      req,
      res
    );
  }

  let result;
  try {
    result = platform.normalizeResponse(upstream.json, {
      platform: platform.key,
      model: model
    });
  } catch (e) {
    console.error("[deepseekTool] 响应归一化失败:", e && e.message);
    return reply(
      { ret: 3, message: "工具平台响应归一化失败。", data: { reason: String(e && e.message || e) } },
      req,
      res
    );
  }

  recordBilling(
    result,
    Object.assign({}, meta, {
      model: model,
      messages: messages,
      platform: platform.key,
    }),
    session,
    db
  );

  const data = Object.assign({}, result, {
    platform: platform.key,
    model: result.model || model,
    billing: {
      charged: Boolean(Billing && db && commonData.toolRelayBilling !== false)
    }
  });
  if (body.debug === true) data.raw = upstream.json;

  return reply({ ret: 0, message: "success", data: data }, req, res);
}

const TOOL_API_PARAM_KEYS = [
  "query",
  "q",
  "count",
  "ori_question",
  "localization",
  "need_content",
  "url"
];

function normalizeToolParams(body) {
  const params = body.params;
  if (params && typeof params === "object" && !Array.isArray(params)) {
    return params;
  }

  // 未使用 params 包装时，允许直接传 query / count / url 等字段
  const output = {};
  TOOL_API_PARAM_KEYS.forEach((key) => {
    if (body[key] !== undefined) output[key] = body[key];
  });
  return output;
}

function buildToolUrl(platform, tool) {
  if (tool.url) return String(tool.url);
  const base = platform.toolBaseUrl || platform.baseUrl || "";
  if (!base || !tool.path) return "";
  const path = String(tool.path);
  return String(base).replace(/\/+$/, "") + (path.charAt(0) === "/" ? path : "/" + path);
}

/**
 * 工具类 API 中转：搜索 / 网页读取 / 其他平台注册的只读或写工具端点。
 *
 * 与 toolCall 的区别：
 *   - toolCall 处理模型的 Function Calling（Chat Completions）；
 *   - toolApi 处理平台自己的工具 API（例如 DeepSeek 的 /v1/tools/search、/v1/tools/fetch）。
 *
 * 扩展新平台时，只需在 interface/toolPlatforms.js 的平台定义里增加 tools 条目，
 * 无需修改这里的转发逻辑。
 */
async function handleToolApi(req, res, db) {
  const body = req.body || {};
  const session = (req.session && req.session.data) || {};

  if (!session.folderName) {
    return reply({ ret: 1, message: "请先登录后再调用工具接口。" }, req, res);
  }

  const platformName = body.platform || body.apiName || "deepseek";
  const platform = toolPlatforms.getPlatform(platformName);
  if (!platform) {
    return reply(
      {
        ret: 1,
        message: `暂不支持的工具平台：${platformName}，请先在 interface/toolPlatforms.js 中注册。`
      },
      req,
      res
    );
  }
  if (!platform.authorization) {
    return reply(
      {
        ret: 1,
        message: `工具平台「${platform.label}」未配置 API Key，请检查服务端环境变量。`
      },
      req,
      res
    );
  }

  const toolName = body.tool || body.toolName || body.name || "";
  const tool = toolPlatforms.getPlatformTool(platform, toolName);
  if (!tool) {
    return reply(
      {
        ret: 1,
        message: `平台「${platform.label}」不支持工具：${toolName || "(empty)"}。`,
        data: { tools: Object.keys(platform.tools || {}) }
      },
      req,
      res
    );
  }

  const url = buildToolUrl(platform, tool);
  if (!url) {
    return reply(
      { ret: 1, message: `工具「${tool.label}」未配置请求地址。` },
      req,
      res
    );
  }

  const params = normalizeToolParams(body);
  let payload;
  try {
    payload = await tool.buildPayload(params, {
      platform: platform,
      tool: tool,
      session: session,
      body: body
    });
  } catch (e) {
    return reply({ ret: 1, message: e.message }, req, res);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return reply({ ret: 1, message: "工具参数格式不正确。" }, req, res);
  }

  if (!takeRateToken(String(session.folderName))) {
    return reply(
      {
        ret: 4,
        message: `工具调用过于频繁（每分钟最多 ${RATE_LIMIT_PER_MINUTE} 次），请稍后再试。`
      },
      req,
      res
    );
  }

  // 工具按官方单价计费（Search / Fetch 每 1000 次 5 元，TTS 每 10000 字符 3 元），
  // 这里用本次最大预估费用做余额预检，防止零余额账号无限调用。
  const requestMeta = readRequestMeta(req, body);
  requestMeta.platform = platform.key;
  requestMeta.recordId = await resolveRecordIdFromDb(
    requestMeta,
    session,
    db
  );
  const estimate = toolPlatforms.computeToolBilling(tool, params, {}, {
    skipBillable: true
  });
  const estimateCost = estimate
    ? Math.ceil(estimate.points * (1 + (requestMeta.taxRate || 0.1)))
    : 100;
  const balanceOk = await checkBilling(session, db, Math.max(100, estimateCost));
  if (!balanceOk) {
    return reply({ ret: 2, message: "积分余额不足，请充值。" }, req, res);
  }

  const clientAbort = new AbortController();
  const onResClose = () => {
    if (!res.writableEnded) clientAbort.abort();
  };
  res.once("close", onResClose);

  let upstream;
  try {
    upstream = await requestUpstream(platform, url, payload, clientAbort.signal, {
      method: tool.method,
      headers: tool.headers,
      timeoutMs: tool.timeoutMs,
      responseType: tool.responseType
    });
  } catch (e) {
    console.error("[deepseekTool] 工具 API 请求异常:", e && e.message);
    return reply(
      {
        ret: 3,
        message: "工具 API 上游请求失败。",
        data: { reason: String((e && e.message) || e) }
      },
      req,
      res
    );
  } finally {
    res.removeListener("close", onResClose);
  }

  if (upstream && upstream.aborted) {
    return;
  }
  if (upstream && upstream.timedOut) {
    return reply(
      {
        ret: 5,
        message: `工具平台请求超时（${Math.round(
          (tool.timeoutMs || platform.timeoutMs) / 1000
        )} 秒），请稍后重试。`
      },
      req,
      res
    );
  }
  if (!upstream || !upstream.ok) {
    if (upstream && !upstream.status) {
      console.error(
        "[deepseekTool] 工具 API 网络错误:",
        upstream && upstream.error && upstream.error.message
      );
      return reply(
        { ret: 3, message: "工具 API 网络请求失败，请稍后重试。" },
        req,
        res
      );
    }
    return reply(mapUpstreamError(upstream), req, res);
  }
  // 音频等二进制工具返回 Buffer，其余工具返回 JSON
  const binaryTool =
    String(tool.responseType || "").toLowerCase() === "arraybuffer";
  if (binaryTool) {
    if (!upstream.binary || !upstream.binary.length) {
      return reply(
        { ret: 3, message: "工具平台没有返回音频内容。" },
        req,
        res
      );
    }
  } else if (!upstream.json) {
    return reply(
      {
        ret: 3,
        message: "工具平台返回了无法解析的响应。",
        data: { parseError: upstream.parseError || "" }
      },
      req,
      res
    );
  }

  let normalized;
  try {
    const source = binaryTool
      ? {
          buffer: upstream.binary,
          contentType: upstream.contentType,
          bytes: upstream.bytes
        }
      : upstream.json;
    normalized = await tool.normalizeResponse(source, {
      platform: platform,
      tool: tool,
      params: params
    });
  } catch (e) {
    console.error("[deepseekTool] 工具响应归一化失败:", e && e.message);
    return reply(
      {
        ret: 3,
        message: "工具平台响应归一化失败。",
        data: { reason: String((e && e.message) || e) }
      },
      req,
      res
    );
  }
  if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) {
    normalized = { result: normalized };
  }

  const data = Object.assign(
    { platform: platform.key, tool: tool.key },
    normalized
  );
  if (body.debug === true) data.raw = upstream.json;

  // ── 积分结算：按 DeepSeek 官方单价换算积分，与 aiStreamRequest 走同一套账 ──
  // 只有真正计费的成功调用才扣费（Search 空结果 / Fetch 没正文不扣）。
  if (commonData.pointsSwitch && commonData.toolApiBilling !== false && Billing && db) {
    const bill = toolPlatforms.computeToolBilling(tool, params, normalized);
    if (bill) {
      console.log(
        "[deepseekTool] record toolApi",
        platform.key + "/" + tool.key,
        "recordId:",
        requestMeta.recordId || "(empty)"
      );
      try {
        const usage = await Billing.chargePoints(
          Object.assign({}, bill, {
            model: tool.key,
            result: buildToolRecordResult(platform, tool, params, normalized),
            // 工具记录标记与所属作品记录 id
            _id: new ObjectId(),
            recordType: "toolCall",
            recordId: requestMeta.recordId || "",
            tool: tool.key,
            platform: platform.key,
            toolType: "api",
            isShare: "false",
            label: tool.label || tool.key,
          }),
          {
            folderName: session.folderName,
            root: requestMeta.root,
            agentId: requestMeta.agentId,
            from: requestMeta.from,
            documentId: requestMeta.documentId,
            marginRate: requestMeta.taxRate,
            model: tool.key,
            sessionData: session
          },
          db
        );
        if (usage) data.usage = usage;
      } catch (e) {
        // 计费失败不影响本次工具结果，只记日志，避免用户白付费又拿不到数据
        console.warn("[deepseekTool] 工具调用计费失败:", e && e.message);
      }
    }
  }

  return reply({ ret: 0, message: "success", data: data }, req, res);
}

let data = {
  toolRecords: {
    method: "get",
    dbItem: "visualTool",
    callback: async function (req, res, dbInfo, db) {
      const session = (req.session && req.session.data) || {};
      if (!session.folderName) {
        return reply(
          { ret: 1, message: "请先登录后再查询工具调用记录。" },
          req,
          res
        );
      }

      const query = req.query || {};
      const recordId = String(query.recordId || "").trim();
      const documentId = String(query.documentId || "").trim();
      const versionId = String(query.versionId || "").trim();
      const hashes = normalizeHashList(query.hashes || versionId);
      const resolve = String(query.resolve || "") === "1";
      const pageNo = Math.max(Number(query.pageNo) || 1, 1);
      const pageSize = Math.min(
        Math.max(Number(query.pageSize) || 10, 1),
        200
      );
      const folderName =
        Number(session.folderName) || session.folderName;

      const projection = {};
      String(
        query.fields ||
          "recordType,recordId,tool,toolType,platform,model,pointsCost,result,type,label,_time,documentId"
      )
        .split(",")
        .forEach((field) => {
          const key = field.trim();
          if (key) projection[key] = 1;
        });

      const ids = [];
      const addId = (value) => {
        const text = String(value || "").trim();
        if (text && ids.indexOf(text) === -1) ids.push(text);
      };
      if (recordId) addId(recordId);
      String(query.recordIds || "")
        .split(",")
        .forEach((value) => {
          const text = value.trim();
          if (text) addId(text);
        });

      try {
        const collection = db.db(dbInfo.database).collection("questionData");
        let fallback = false;

        // 旧版本记录没有 recordId 时，一次请求内解析出同内容的生成记录 id。
        if (resolve) {
          const branches = [];
          if (hashes.length) {
            branches.push({
              versionId: hashes.length > 1 ? { $in: hashes } : hashes[0],
            });
          }
          if (documentId) {
            branches.push({
              documentId: documentId,
              recordId: { $exists: true, $ne: "" },
            });
          }
          if (branches.length) {
            const workFilter = {
              folderName: folderName,
              recordType: { $nin: ["toolCall", "modelRound"] },
              type: { $ne: "aigcTool" },
            };
            if (branches.length === 1) {
              Object.assign(workFilter, branches[0]);
            } else {
              workFilter.$or = branches;
            }
            const works = await collection
              .find(workFilter, {
                projection: { recordId: 1, _id: 1, versionId: 1 },
                allowDiskUse: true,
              })
              .sort({ _time: -1 })
              .limit(50)
              .toArray();
            const versionMatched =
              hashes.length > 0 &&
              works.some((item) =>
                hashes.indexOf(String(item.versionId || "")) !== -1
              );
            works.forEach((item) => addId(item.recordId || item._id));
            fallback = !versionMatched && !!documentId;
          }
        }

        const toolFilter = {
          folderName: folderName,
          recordId: { $in: ids },
          // 新记录用 recordType 标识；兼容早期只有 type: "aigcTool" 的工具记录。
          $or: [
            { recordType: { $in: ["toolCall", "modelRound"] } },
            { recordType: { $exists: false }, type: "aigcTool" },
          ],
        };
        const total = await collection.countDocuments(toolFilter);
        const data = await collection
          .find(toolFilter, { projection: projection, allowDiskUse: true })
          .sort({ _time: -1 })
          .skip((pageNo - 1) * pageSize)
          .limit(pageSize)
          .toArray();

        return reply(
          {
            ret: 0,
            total: total,
            pageNo: pageNo,
            pageSize: pageSize,
            resolvedIds: ids,
            fallback: fallback,
            data: data,
          },
          req,
          res
        );
      } catch (e) {
        console.error("[deepseekTool] 工具记录查询失败:", e);
        return reply(
          { ret: 1, message: "工具调用记录查询失败。" },
          req,
          res
        );
      }
    },
  },
  toolCall: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: async function (req, res, dbInfo, db) {
      try {
        return await handleToolCall(req, res, db);
      } catch (e) {
        console.error("[deepseekTool] toolCall 处理失败:", e);
        return reply(
          {
            ret: 3,
            message: "工具接口内部错误，请稍后重试。",
            data: { reason: String(e && e.message || e) }
          },
          req,
          res
        );
      }
    }
  },
  listPlatforms: {
    method: "get",
    callback: function (req, res) {
      return reply(
        {
          ret: 0,
          message: "success",
          data: {
            defaultPlatform: "deepseek",
            platforms: toolPlatforms.listPlatforms()
          }
        },
        req,
        res
      );
    }
  },
  toolApi: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: async function (req, res, dbInfo, db) {
      try {
        return await handleToolApi(req, res, db);
      } catch (e) {
        console.error("[deepseekTool] toolApi 处理失败:", e);
        return reply(
          {
            ret: 3,
            message: "工具接口内部错误，请稍后重试。",
            data: { reason: String((e && e.message) || e) }
          },
          req,
          res
        );
      }
    }
  }
};

module.exports = data;
