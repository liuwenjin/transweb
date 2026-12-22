// custom/FishAudioTool.js —— Fish Audio 语音能力统一实现
//
// 路由在 interface/fishAudio.js 注册为 /fishAudio/*：
//   GET  /fishAudio/config        公开配置（模型、格式、上限，不含密钥）
//   POST /fishAudio/tts           语音合成（POST https://api.fish.audio/v1/tts）
//   POST /fishAudio/asr           语音识别（POST https://api.fish.audio/v1/asr）
//   POST /fishAudio/cloneVoice    声音克隆（POST https://api.fish.audio/model）
//   GET  /fishAudio/listVoices    当前账号的音色列表（本地 fishAudioVoice 集合）
//   GET  /fishAudio/getVoice      刷新并读取单个音色（GET /model/{id}）
//   POST /fishAudio/updateVoice   修改音色标题 / 描述 / 可见性（PATCH /model/{id}）
//   POST /fishAudio/deleteVoice   删除音色（DELETE /model/{id}）
//
// 设计要点：
//   - Fish Audio 的 API Key 只留在服务端，前端不接触上游地址与密钥；
//   - TTS 返回 base64 data URL，与 deepseekTool 的 text_to_speech 结果保持一致；
//   - ASR / 声音克隆需要上传音频，接收 multipart 的 file 字段（webServer 的全局
//     multer 解析）或 JSON 里的 base64 data URL；
//   - 音色按 folderName 归属保存在本地 fishAudioVoice 集合，避免同一个 API Key
//     下不同用户互相看到对方的声音；
//   - 计费沿用 interface/gpt.js 的 Billing.chargePoints()，与工具 API 同一套账；
//     单价按 Fish Audio 官方美元价换算，环境变量可覆盖。
//
// 环境变量（全部可选，见 .env.example）：
//   API_KEY_FISH_AUDIO / FISH_AUDIO_API_KEY    API Key（二选一，前者优先）
//   FISH_AUDIO_BASE_URL                        默认 https://api.fish.audio
//   FISH_AUDIO_TTS_MODEL                       默认 s2.1-pro
//   FISH_AUDIO_ASR_MODEL                       默认 transcribe-1-pro
//   FISH_AUDIO_USD_CNY                         美元兑人民币，默认 7.2
//   FISH_AUDIO_TTS_PRICE_USD_PER_MB            TTS 每百万 UTF-8 字节美元价（默认按模型）
//   FISH_AUDIO_ASR_PRICE_USD_PER_HOUR          ASR 每小时美元价，默认 0.36
//   FISH_AUDIO_CLONE_PRICE_USD                 每次克隆美元价，默认 0
//   FISH_AUDIO_MAX_TEXT_BYTES                  单次合成文本上限，默认 65536
//   FISH_AUDIO_MAX_UPLOAD_BYTES                上传音频上限，默认 10MB（与全局 multer 一致）
//   FISH_AUDIO_TTS_TIMEOUT_MS                  默认 300000
//   FISH_AUDIO_ASR_TIMEOUT_MS                  默认 300000
//   FISH_AUDIO_CLONE_TIMEOUT_MS                默认 180000

"use strict";

const fs = require("fs");
const path = require("path");
const ObjectId = require("mongodb").ObjectId;

const env = require("./env.js");
const WebTool = require("./WebTool.js");
const ConfigObject = require("./ConfigObject.js");
const { configFile } = require("./configFile.js");

// 复用工具 API 的积分换算比例（默认 1000 积分 = 1 元）。
let POINTS_PER_YUAN = 1000;
try {
  const platforms = require("../interface/toolPlatforms.js");
  if (platforms && Number(platforms.POINTS_PER_YUAN) > 0) {
    POINTS_PER_YUAN = Number(platforms.POINTS_PER_YUAN);
  }
} catch (e) {
  console.warn("[fishAudio] 读取积分换算比例失败，使用默认 1000：", e && e.message);
}

// 复用 interface/gpt.js 的计费实现（与 aiStreamRequest / deepseekTool 同一套账）。
let Billing = null;
try {
  Billing = require("../interface/gpt.js").Billing || null;
} catch (e) {
  console.warn("[fishAudio] 计费模块加载失败，语音调用将不计费：", e && e.message);
}

let commonData = {};
try {
  commonData = new ConfigObject(configFile("common.js")).data || {};
} catch (e) {
  console.warn("[fishAudio] 读取 common.js 失败：", e && e.message);
}

const VOICE_COLLECTION = "fishAudioVoice";
const MAX_PAGE_SIZE = 50;
const MAX_REFERENCE_IDS = 4;
const MAX_TAGS = 8;
const MAX_TITLE_LENGTH = 80;

const TTS_MODELS = ["s1", "s2-pro", "s2.1-pro", "s2.1-pro-free", "drama-3", "s3-pro"];
const ASR_MODELS = ["transcribe-1", "transcribe-1-pro", "transcribe-2-pro"];
const TTS_FORMATS = ["mp3", "wav", "opus", "pcm"];
const TTS_FORMAT_MIME = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  opus: "audio/ogg",
  pcm: "audio/pcm",
};

// Fish Audio 官方价（美元 / 百万 UTF-8 字节）；drama-3 促销售价可用环境变量覆盖。
const TTS_USD_PER_MB = {
  "s2.1-pro": 15,
  "s2-pro": 15,
  s1: 15,
  "s2.1-pro-free": 0,
  "drama-3": 50,
  "s3-pro": 15,
};

const MODEL_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const LANGUAGE_RE = /^[A-Za-z0-9_-]{1,35}$/;

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function numEnv(key, fallback) {
  const raw = env.opt(key);
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ok(req, res, data, message) {
  try {
    res.setHeader("Cache-Control", "no-store");
  } catch (e) {}
  return WebTool.requestTool.sendData(
    { ret: 0, message: message || "success", data: data || {} },
    req,
    res
  );
}

function fail(req, res, ret, code, message, data) {
  try {
    res.setHeader("Cache-Control", "no-store");
  } catch (e) {}
  return WebTool.requestTool.sendData(
    {
      ret: ret,
      code: code,
      message: message || code || "error",
      data: data || {},
    },
    req,
    res
  );
}

function paramError(message, code) {
  const error = new Error(message);
  error.expose = true;
  error.code = code || "INVALID_PARAM";
  return error;
}

function sessionOf(req) {
  return (req.session && req.session.data) || {};
}

function requireLogin(req, res) {
  const session = sessionOf(req);
  if (
    session.folderName === undefined ||
    session.folderName === null ||
    session.folderName === ""
  ) {
    fail(req, res, 1, "LOGIN_REQUIRED", "请先登录后再使用 Fish Audio 语音接口。");
    return null;
  }
  return session;
}

function toBool(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const text = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].indexOf(text) !== -1) return true;
  if (["0", "false", "no", "off"].indexOf(text) !== -1) return false;
  return fallback;
}

function toNumber(value, field, min, max) {
  if (value === undefined || value === null || value === "") return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw paramError(`${field} 必须是 ${min} ~ ${max} 之间的数值`);
  }
  return num;
}

function toInteger(value, field, min, max) {
  const num = toNumber(value, field, min, max);
  if (num === undefined) return undefined;
  if (!Number.isInteger(num)) throw paramError(`${field} 必须是整数`);
  return num;
}

function trimString(value, max) {
  const text = String(value === undefined || value === null ? "" : value).trim();
  if (max && text.length > max) {
    throw paramError(`文本长度不能超过 ${max} 个字符`);
  }
  return text;
}

function normalizeVisibility(value) {
  const text = String(value || "private").trim().toLowerCase();
  if (["private", "unlist", "public"].indexOf(text) === -1) {
    throw paramError("visibility 只支持 private / unlist / public");
  }
  return text;
}

function normalizeTags(value) {
  let list = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === "string" && value.trim()) {
    list = value.split(/[,，;；]/);
  }
  return Array.from(
    new Set(
      list
        .map((item) => String(item || "").trim())
        .filter(Boolean)
        .map((item) => item.slice(0, 32))
    )
  ).slice(0, MAX_TAGS);
}

function normalizeLanguage(value) {
  if (value === undefined || value === null || value === "") return "";
  const text = String(value).trim();
  if (!LANGUAGE_RE.test(text)) {
    throw paramError("language 必须是 1 ~ 35 位的语言标签，例如 zh / en / zh-CN");
  }
  return text;
}

function normalizeModelId(value, field) {
  const text = String(value || "").trim();
  if (!MODEL_ID_RE.test(text)) {
    throw paramError(`${field || "id"} 格式不正确`);
  }
  return text;
}

function normalizeReferenceIds(value) {
  if (value === undefined || value === null || value === "") return [];
  const list = Array.isArray(value) ? value : [value];
  if (list.length > MAX_REFERENCE_IDS) {
    throw paramError(`referenceId 最多 ${MAX_REFERENCE_IDS} 个`);
  }
  return list.map((item) => normalizeModelId(item, "referenceId"));
}

function isUploadedFile(req) {
  return Boolean(
    req &&
      req.file &&
      req.file.path &&
      (!req.file.size || req.file.size > 0)
  );
}

function safeFileName(file, mime) {
  const raw = String((file && file.originalname) || "").trim();
  let name = raw ? path.basename(raw) : "";
  name = name.replace(/[^\w.\-]+/g, "_");
  if (!name) {
    const extMap = {
      "audio/mpeg": "mp3",
      "audio/mp3": "mp3",
      "audio/wav": "wav",
      "audio/x-wav": "wav",
      "audio/ogg": "ogg",
      "audio/opus": "opus",
      "audio/webm": "webm",
      "audio/mp4": "m4a",
      "audio/x-m4a": "m4a",
      "audio/flac": "flac",
    };
    name = "audio." + (extMap[String(mime || "").toLowerCase()] || "mp3");
  }
  return name;
}

function guessMime(file, filename) {
  const declared = String((file && file.mimetype) || "").toLowerCase();
  if (declared && declared.indexOf("audio/") === 0) return declared;
  const ext = path.extname(filename || "").toLowerCase();
  const map = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".webm": "audio/webm",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".flac": "audio/flac",
    ".aac": "audio/aac",
  };
  return map[ext] || "audio/mpeg";
}

function decodeBase64Audio(raw, mimeType) {
  const text = String(raw || "").trim();
  if (!text) return null;
  let mime = String(mimeType || "audio/mpeg");
  let base64 = text;
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(text);
  if (match) {
    mime = match[1];
    base64 = match[2];
  }
  const buffer = Buffer.from(base64.replace(/\s+/g, ""), "base64");
  if (!buffer.length) return null;
  return { buffer, mime, name: safeFileName(null, mime) };
}

/**
 * 读取本次请求的音频：
 *   1. multipart 的 file 字段（全局 multer 落在 temp_uploads）；
 *   2. JSON body 里的 audioBase64 / audioData / audio（data URL 或纯 base64）。
 */
async function readAudio(req, cfg) {
  if (isUploadedFile(req)) {
    const filename = safeFileName(req.file, req.file.mimetype);
    const mime = guessMime(req.file, filename);
    let buffer = null;
    try {
      buffer = await fs.promises.readFile(req.file.path);
    } catch (e) {
      throw paramError("读取上传音频失败：" + e.message, "UPLOAD_READ_FAILED");
    }
    if (!buffer.length) throw paramError("上传的音频是空文件", "EMPTY_AUDIO");
    if (buffer.length > cfg.maxUploadBytes) {
      throw paramError(
        `音频文件不能超过 ${Math.floor(cfg.maxUploadBytes / 1024 / 1024)}MB`,
        "FILE_TOO_LARGE"
      );
    }
    return { buffer, mime, name: filename };
  }

  const body = req.body || {};
  const raw = body.audioBase64 || body.audioData || body.audio;
  const audio = decodeBase64Audio(raw, body.mimeType || body.mime);
  if (!audio) {
    throw paramError(
      "请上传音频文件（multipart 字段名 file），或在 JSON 里传 audioBase64。",
      "AUDIO_REQUIRED"
    );
  }
  if (audio.buffer.length > cfg.maxUploadBytes) {
    throw paramError(
      `音频文件不能超过 ${Math.floor(cfg.maxUploadBytes / 1024 / 1024)}MB`,
      "FILE_TOO_LARGE"
    );
  }
  return audio;
}

async function cleanupUpload(req) {
  const filePath = req && req.file && req.file.path;
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (e) {
    // 文件已被清理或不可删除时忽略，避免影响主流程返回。
  }
}

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

let cachedConfig = null;

function getConfig(force) {
  if (cachedConfig && !force) return cachedConfig;

  const apiKey =
    env.opt("FISH_AUDIO_API_KEY") || env.opt("API_KEY_FISH_AUDIO");
  const defaultTtsModel = env.opt("FISH_AUDIO_TTS_MODEL") || "s2.1-pro";
  const defaultAsrModel =
    env.opt("FISH_AUDIO_ASR_MODEL") || "transcribe-1-pro";

  const ttsModels = TTS_MODELS.slice();
  if (defaultTtsModel && ttsModels.indexOf(defaultTtsModel) === -1) {
    ttsModels.push(defaultTtsModel);
  }
  const asrModels = ASR_MODELS.slice();
  if (defaultAsrModel && asrModels.indexOf(defaultAsrModel) === -1) {
    asrModels.push(defaultAsrModel);
  }

  const priceOverride = env.opt("FISH_AUDIO_TTS_PRICE_USD_PER_MB");
  const usdCny = numEnv("FISH_AUDIO_USD_CNY", 7.2);

  cachedConfig = {
    apiKey: apiKey,
    configured: Boolean(apiKey),
    baseUrl: (env.opt("FISH_AUDIO_BASE_URL") || "https://api.fish.audio").replace(
      /\/+$/,
      ""
    ),
    defaultTtsModel: defaultTtsModel,
    ttsModels: ttsModels,
    defaultAsrModel: defaultAsrModel,
    asrModels: asrModels,
    formats: TTS_FORMATS.slice(),
    usdCny: usdCny,
    ttsPriceUsdPerMb:
      priceOverride === "" ? null : Number(priceOverride) || 0,
    asrPriceUsdPerHour: numEnv("FISH_AUDIO_ASR_PRICE_USD_PER_HOUR", 0.36),
    clonePriceUsd: numEnv("FISH_AUDIO_CLONE_PRICE_USD", 0),
    maxTextBytes: numEnv("FISH_AUDIO_MAX_TEXT_BYTES", 64 * 1024),
    maxTextChars: numEnv("FISH_AUDIO_MAX_TEXT_CHARS", 10000),
    maxUploadBytes: numEnv("FISH_AUDIO_MAX_UPLOAD_BYTES", 10 * 1024 * 1024),
    ttsTimeoutMs: numEnv("FISH_AUDIO_TTS_TIMEOUT_MS", 300000),
    asrTimeoutMs: numEnv("FISH_AUDIO_ASR_TIMEOUT_MS", 300000),
    cloneTimeoutMs: numEnv("FISH_AUDIO_CLONE_TIMEOUT_MS", 180000),
    // FISH_AUDIO_BILLING=0 可一键关闭计费（本地调试 / 免费部署时使用）。
    billing:
      env.opt("FISH_AUDIO_BILLING") === "0"
        ? false
        : Boolean(
            commonData.pointsSwitch &&
              commonData.fishAudioBilling !== false &&
              Billing
          ),
  };
  return cachedConfig;
}

// ---------------------------------------------------------------------------
// 上游请求
// ---------------------------------------------------------------------------

async function requestFish(cfg, method, endpoint, options) {
  options = options || {};
  const url = cfg.baseUrl + endpoint;
  const headers = Object.assign(
    { Authorization: "Bearer " + cfg.apiKey },
    options.headers || {}
  );
  let body = null;

  if (options.form) {
    body = options.form;
  } else if (options.json !== undefined) {
    body = JSON.stringify(options.json);
    headers["Content-Type"] = "application/json";
  }

  headers.Accept = options.binary ? "*/*" : "application/json";

  const timeoutMs =
    Number(options.timeoutMs) || Number(cfg.ttsTimeoutMs) || 300000;
  const attempts = Number(options.retries) > 0 ? Number(options.retries) : 2;
  let lastResult = { ok: false, status: 0 };

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(function () {
      controller.abort();
    }, timeoutMs);

    let response = null;
    try {
      response = await fetch(url, {
        method: method,
        headers: headers,
        body: body,
        signal: controller.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      if (e && e.name === "AbortError") {
        return { ok: false, status: 0, timedOut: true };
      }
      lastResult = { ok: false, status: 0, error: e };
      if (attempt < attempts) {
        await sleep(400 * attempt);
        continue;
      }
      return lastResult;
    }

    const contentType = response.headers.get("content-type") || "";

    if (options.binary && response.ok) {
      const buffer = Buffer.from(await response.arrayBuffer());
      clearTimeout(timer);
      return {
        ok: true,
        status: response.status,
        binary: buffer,
        bytes: buffer.length,
        contentType: contentType,
      };
    }

    const text = await response.text();
    clearTimeout(timer);

    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (e) {
      json = null;
    }

    const result = {
      ok: response.ok,
      status: response.status,
      json: json,
      text: text,
      contentType: contentType,
    };

    if (
      !response.ok &&
      [429, 500, 502, 503, 504].indexOf(response.status) !== -1 &&
      attempt < attempts
    ) {
      lastResult = result;
      await sleep(400 * attempt);
      continue;
    }

    return result;
  }

  return lastResult;
}

function upstreamMessage(upstream) {
  upstream = upstream || {};
  const json = upstream.json || {};
  const reason =
    json.message ||
    (json.error && (json.error.message || json.error)) ||
    (json.reason !== undefined && json.reason !== null ? json.reason : "");
  const text = reason || upstream.text || "";
  return String(text).slice(0, 300);
}

function upstreamErrorDetails(upstream) {
  const mapped = mapUpstreamError(upstream);
  return {
    status: Number(upstream && upstream.status) || 0,
    code: mapped.code,
    message: mapped.message,
    reason: upstreamMessage(upstream),
  };
}

function mapUpstreamError(upstream) {
  upstream = upstream || {};
  const status = Number(upstream.status) || 0;
  const message = upstreamMessage(upstream);
  const detail = message ? { reason: message } : {};

  if (upstream.timedOut) {
    return {
      ret: 5,
      code: "FISH_TIMEOUT",
      message: "Fish Audio 请求超时，请稍后重试或缩短音频 / 文本。",
    };
  }
  if (!status) {
    return {
      ret: 3,
      code: "FISH_NETWORK",
      message:
        "无法连接 Fish Audio（api.fish.audio），请检查服务器是否能直连该域名。",
      data: detail,
    };
  }
  if (status === 401 || status === 403) {
    return {
      ret: 3,
      code: "FISH_AUTH",
      message: "Fish Audio 鉴权失败，请检查服务端 API Key。",
    };
  }
  if (status === 402) {
    return {
      ret: 3,
      code: "FISH_CREDIT",
      message: "Fish Audio 账户余额不足，请先在 Fish Audio 充值。",
    };
  }
  if (status === 413) {
    return {
      ret: 4,
      code: "FILE_TOO_LARGE",
      message: "音频文件超过 Fish Audio 的大小限制，请压缩或分段后重试。",
    };
  }
  if (status === 429) {
    return {
      ret: 4,
      code: "FISH_RATE_LIMIT",
      message: "Fish Audio 调用过于频繁，请稍后再试。",
    };
  }
  if (status === 400 || status === 422) {
    return {
      ret: 4,
      code: "FISH_INVALID",
      message: message || "Fish Audio 拒绝了请求参数。",
      data: upstream.json && upstream.json.code
        ? { upstreamCode: upstream.json.code }
        : {},
    };
  }
  if (status >= 500) {
    return {
      ret: 3,
      code: "FISH_UPSTREAM",
      message: "Fish Audio 服务暂时不可用，请稍后重试。",
      data: detail,
    };
  }
  return {
    ret: 3,
    code: "FISH_ERROR",
    message: message || "Fish Audio 请求失败。",
  };
}

// ---------------------------------------------------------------------------
// 计费
// ---------------------------------------------------------------------------

function pointsFromCny(cny) {
  const value = Number(cny) || 0;
  if (value <= 0) return 0;
  return Math.max(1, Math.ceil(value * POINTS_PER_YUAN));
}

function ttsUnitPriceUsd(cfg, model) {
  if (cfg.ttsPriceUsdPerMb !== null) return cfg.ttsPriceUsdPerMb;
  const price = TTS_USD_PER_MB[model];
  return price === undefined ? 15 : price;
}

function ttsCost(cfg, model, textBytes) {
  const usd =
    (Number(textBytes) || 0) / 1000000 * ttsUnitPriceUsd(cfg, model);
  return {
    usd: usd,
    cny: usd * cfg.usdCny,
    points: pointsFromCny(usd * cfg.usdCny),
    units: Number(textBytes) || 0,
    unit: "byte",
  };
}

function asrCost(cfg, durationSeconds) {
  const seconds = Math.max(1, Math.ceil(Number(durationSeconds) || 0));
  const usd = (seconds / 3600) * cfg.asrPriceUsdPerHour;
  return {
    usd: usd,
    cny: usd * cfg.usdCny,
    points: pointsFromCny(usd * cfg.usdCny),
    units: seconds,
    unit: "second",
  };
}

function cloneCost(cfg) {
  const usd = Number(cfg.clonePriceUsd) || 0;
  return {
    usd: usd,
    cny: usd * cfg.usdCny,
    points: pointsFromCny(usd * cfg.usdCny),
    units: 1,
    unit: "request",
  };
}

function requestMeta(req, body) {
  body = body || {};
  let urlId = "";
  try {
    urlId =
      WebTool.objectTool.urlQuery(req.headers.referer || "", "id") || "";
  } catch (e) {}
  return {
    documentId: String(body.documentId || urlId || ""),
    recordId: String(body.recordId || body.parentId || body.dataId || ""),
    agentId: String(body.agentId || ""),
    from: String(body.from || body.fromAccount || ""),
    root: String(body.rootAccount || ""),
    taxRate: body.taxRate,
  };
}

function billingEnabled() {
  return Boolean(getConfig().billing);
}

async function ensureBalance(session, points, db) {
  if (!billingEnabled() || !Billing || !db) return true;
  const cost = Math.max(100, Math.ceil((Number(points) || 0) * 1.1));
  try {
    return await Billing.checkBalance(session, cost, db);
  } catch (e) {
    console.warn("[fishAudio] 余额检查失败：", e && e.message);
    return false;
  }
}

async function settlePoints(meta, cost, session, db) {
  if (!billingEnabled() || !Billing || !db) return null;
  if (!cost || !(cost.points > 0)) return null;

  const request = meta.request || {};

  // 与 Billing.chargePoints 的默认抽成保持一致，并把实际比例写回 usage.taxRate，
  // 前端据此校正「平台服务费」展示（不传时 chargePoints 内部按 0.1 计算，但
  // 旧实现会把 taxRate 记为 0）。
  const requestTaxRate = Number(request.taxRate);
  const configuredTaxRate = Number(commonData.marginRate);
  const marginRate = isFinite(requestTaxRate) && requestTaxRate >= 0
    ? requestTaxRate
    : (isFinite(configuredTaxRate) && configuredTaxRate >= 0 ? configuredTaxRate : 0.1);

  try {
    const usage = await Billing.chargePoints(
      Object.assign({}, cost, {
        model: meta.model,
        result: meta.result,
        _id: new ObjectId(),
        recordType: "toolCall",
        recordId: request.recordId || "",
        tool: meta.tool,
        platform: "fishAudio",
        toolType: "api",
        isShare: "false",
        label: meta.label,
      }),
      {
        folderName: session.folderName,
        root: request.root,
        agentId: request.agentId,
        from: request.from,
        documentId: request.documentId,
        marginRate: marginRate,
        model: meta.model,
        sessionData: session,
      },
      db
    );
    return usage || null;
  } catch (e) {
    // 计费失败不影响本次结果，只记日志，避免用户拿不到音频 / 文本。
    console.warn("[fishAudio] 计费失败：", e && e.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// 音色（本地归属 + Fish Audio model 同步）
// ---------------------------------------------------------------------------

function dbOf(db, dbInfo) {
  return db.db((dbInfo && dbInfo.database) || undefined);
}

function voiceCol(db, dbInfo) {
  return dbOf(db, dbInfo).collection(VOICE_COLLECTION);
}

let indexesEnsured = false;

async function ensureIndexes(db, dbInfo) {
  if (indexesEnsured) return;
  indexesEnsured = true;
  try {
    const col = voiceCol(db, dbInfo);
    await col.createIndex({ folderName: 1, createdAt: -1 }, { background: true });
    await col.createIndex(
      { folderName: 1, modelId: 1 },
      { unique: true, background: true }
    );
  } catch (e) {
    console.warn("[fishAudio] fishAudioVoice 索引创建失败：", e && e.message);
  }
}

function normalizeVoice(raw, local) {
  raw = raw || {};
  local = local || {};
  return {
    id: String(raw._id || raw.id || local.modelId || ""),
    modelId: String(raw._id || raw.id || local.modelId || ""),
    title: String(raw.title || local.title || ""),
    description: String(raw.description || local.description || ""),
    state: String(raw.state || local.state || ""),
    visibility: String(raw.visibility || local.visibility || "private"),
    trainMode: String(raw.train_mode || local.trainMode || "fast"),
    coverImage: String(raw.cover_image || ""),
    tags: Array.isArray(raw.tags)
      ? raw.tags.map(function (item) {
          return String(item || "");
        })
      : Array.isArray(local.tags)
        ? local.tags
        : [],
    languages: Array.isArray(raw.languages) ? raw.languages : [],
    createdAt: raw.created_at || local.createdAt || "",
    updatedAt: raw.updated_at || local.updatedAt || "",
    sampleName: local.sampleName || "",
    sampleBytes: Number(local.sampleBytes) || 0,
  };
}

async function saveVoice(db, dbInfo, session, voice, extra) {
  if (!db) return null;
  await ensureIndexes(db, dbInfo);
  const now = Date.now();
  const filter = {
    folderName: String(session.folderName),
    modelId: voice.id,
  };
  const update = {
    $set: Object.assign(
      {
        folderName: String(session.folderName),
        account: String(session.account || ""),
        modelId: voice.id,
        title: voice.title,
        description: voice.description,
        state: voice.state,
        visibility: voice.visibility,
        trainMode: voice.trainMode,
        tags: voice.tags,
        languages: voice.languages,
        updatedAt: now,
      },
      extra || {}
    ),
    $setOnInsert: { createdAt: now },
  };
  await voiceCol(db, dbInfo).updateOne(filter, update, { upsert: true });
  return voiceCol(db, dbInfo).findOne(filter);
}

async function findVoice(db, dbInfo, folderName, modelId) {
  return voiceCol(db, dbInfo).findOne({
    folderName: String(folderName),
    modelId: String(modelId),
  });
}

// ---------------------------------------------------------------------------
// 公开配置
// ---------------------------------------------------------------------------

async function handleConfig(req, res) {
  const cfg = getConfig();
  return ok(req, res, {
    provider: "fish.audio",
    enabled: cfg.configured,
    configured: cfg.configured,
    ttsModels: cfg.ttsModels,
    defaultTtsModel: cfg.defaultTtsModel,
    asrModels: cfg.asrModels,
    defaultAsrModel: cfg.defaultAsrModel,
    formats: cfg.formats,
    limits: {
      maxTextBytes: cfg.maxTextBytes,
      maxTextChars: cfg.maxTextChars,
      maxUploadBytes: cfg.maxUploadBytes,
    },
    pricing: {
      usdCny: cfg.usdCny,
      ttsUsdPerMb: cfg.ttsPriceUsdPerMb,
      asrUsdPerHour: cfg.asrPriceUsdPerHour,
      cloneUsd: cfg.clonePriceUsd,
    },
    billing: cfg.billing,
  });
}

/**
 * 连通性诊断：只请求 Fish Audio 的音色列表（GET /model），返回状态码与错误，
 * 不返回 API Key。用于排查「音色列表为空 / 配音失败」是网络、鉴权还是额度问题。
 */
async function handleDiagnose(req, res) {
  const session = requireLogin(req, res);
  if (!session) return;

  const cfg = getConfig();
  if (!cfg.configured) {
    return ok(req, res, {
      configured: false,
      enabled: false,
      message: "服务端未配置 Fish Audio API Key",
    });
  }

  const started = Date.now();
  const upstream = await requestFish(
    cfg,
    "GET",
    "/model?self=true&page_size=1&page_number=1",
    { timeoutMs: 15000, retries: 1 }
  );
  const raw = upstream.ok ? upstream.json || {} : {};
  const items = Array.isArray(raw.items) ? raw.items : [];

  // ?tts=1 额外实际合成一句「测试」，用于区分“列表能通但合成失败”的模型 / 额度问题。
  // 会消耗 Fish Audio 的一点点额度，默认不执行。
  let ttsResult = null;
  if (toBool(req.query.tts || req.body.tts, false)) {
    const tts = await requestFish(cfg, "POST", "/v1/tts", {
      json: { text: "测试" },
      headers: { model: cfg.defaultTtsModel },
      binary: true,
      timeoutMs: 60000,
    });
    ttsResult = {
      ok: Boolean(tts.ok),
      status: Number(tts.status) || 0,
      bytes: Number(tts.bytes) || 0,
      error: tts.ok ? null : upstreamErrorDetails(tts),
    };
  }

  return ok(req, res, {
    configured: true,
    enabled: true,
    baseUrl: cfg.baseUrl,
    defaultTtsModel: cfg.defaultTtsModel,
    ok: Boolean(upstream.ok),
    status: Number(upstream.status) || 0,
    elapsedMs: Date.now() - started,
    itemCount: items.length,
    total: Number(raw.total) || 0,
    error: upstream.ok ? null : upstreamErrorDetails(upstream),
    tts: ttsResult,
  });
}

// ---------------------------------------------------------------------------
// 语音合成
// ---------------------------------------------------------------------------

function buildTtsPayload(cfg, body) {
  body = body || {};

  let text = body.text;
  if (text === undefined) text = body.input;
  if (text === undefined) text = body.content;
  text = String(text === undefined || text === null ? "" : text).trim();
  if (!text) throw paramError("text 不能为空");
  if (Array.from(text).length > cfg.maxTextChars) {
    throw paramError(`text 不能超过 ${cfg.maxTextChars} 个字符`);
  }
  const textBytes = Buffer.byteLength(text, "utf8");
  if (textBytes > cfg.maxTextBytes) {
    throw paramError(
      `text 的 UTF-8 体积不能超过 ${cfg.maxTextBytes} 字节`
    );
  }

  const model = String(body.model || cfg.defaultTtsModel).trim();
  if (cfg.ttsModels.indexOf(model) === -1) {
    throw paramError(`model 只支持 ${cfg.ttsModels.join(" / ")}`);
  }

  const referenceIds = normalizeReferenceIds(
    body.referenceId !== undefined ? body.referenceId : body.reference_id
  );

  let format = String(body.format || "mp3").trim().toLowerCase();
  if (cfg.formats.indexOf(format) === -1) {
    throw paramError(`format 只支持 ${cfg.formats.join(" / ")}`);
  }

  const payload = { text: text };
  if (referenceIds.length === 1) payload.reference_id = referenceIds[0];
  if (referenceIds.length > 1) payload.reference_id = referenceIds;
  payload.format = format;

  const language = normalizeLanguage(body.language);
  if (language) payload.language = language;

  if (body.temperature !== undefined) {
    payload.temperature = toNumber(body.temperature, "temperature", 0, 1);
  }
  if (body.topP !== undefined || body.top_p !== undefined) {
    payload.top_p = toNumber(
      body.topP !== undefined ? body.topP : body.top_p,
      "topP",
      0,
      1
    );
  }
  if (body.chunkLength !== undefined || body.chunk_length !== undefined) {
    payload.chunk_length = toInteger(
      body.chunkLength !== undefined ? body.chunkLength : body.chunk_length,
      "chunkLength",
      100,
      300
    );
  }
  if (body.normalize !== undefined) {
    payload.normalize = toBool(body.normalize, true);
  }
  if (body.latency !== undefined) {
    const latency = String(body.latency).trim().toLowerCase();
    if (["low", "normal", "balanced"].indexOf(latency) === -1) {
      throw paramError("latency 只支持 low / normal / balanced");
    }
    payload.latency = latency;
  }
  if (body.sampleRate !== undefined || body.sample_rate !== undefined) {
    const sampleRate = toInteger(
      body.sampleRate !== undefined ? body.sampleRate : body.sample_rate,
      "sampleRate",
      8000,
      48000
    );
    if ([8000, 16000, 24000, 32000, 44100, 48000].indexOf(sampleRate) === -1) {
      throw paramError("sampleRate 只支持 8000 / 16000 / 24000 / 32000 / 44100 / 48000");
    }
    payload.sample_rate = sampleRate;
  }
  if (body.mp3Bitrate !== undefined || body.mp3_bitrate !== undefined) {
    const bitrate = toInteger(
      body.mp3Bitrate !== undefined ? body.mp3Bitrate : body.mp3_bitrate,
      "mp3Bitrate",
      64,
      192
    );
    if ([64, 128, 192].indexOf(bitrate) === -1) {
      throw paramError("mp3Bitrate 只支持 64 / 128 / 192");
    }
    payload.mp3_bitrate = bitrate;
  }
  if (body.opusBitrate !== undefined || body.opus_bitrate !== undefined) {
    const bitrate = toInteger(
      body.opusBitrate !== undefined ? body.opusBitrate : body.opus_bitrate,
      "opusBitrate",
      -1000,
      64000
    );
    if ([-1000, 24000, 32000, 48000, 64000].indexOf(bitrate) === -1) {
      throw paramError("opusBitrate 只支持 -1000 / 24000 / 32000 / 48000 / 64000");
    }
    payload.opus_bitrate = bitrate;
  }
  if (body.maxNewTokens !== undefined || body.max_new_tokens !== undefined) {
    payload.max_new_tokens = toInteger(
      body.maxNewTokens !== undefined
        ? body.maxNewTokens
        : body.max_new_tokens,
      "maxNewTokens",
      1,
      8192
    );
  }
  if (
    body.repetitionPenalty !== undefined ||
    body.repetition_penalty !== undefined
  ) {
    payload.repetition_penalty = toNumber(
      body.repetitionPenalty !== undefined
        ? body.repetitionPenalty
        : body.repetition_penalty,
      "repetitionPenalty",
      0.5,
      2
    );
  }
  if (
    body.minChunkLength !== undefined ||
    body.min_chunk_length !== undefined
  ) {
    payload.min_chunk_length = toInteger(
      body.minChunkLength !== undefined
        ? body.minChunkLength
        : body.min_chunk_length,
      "minChunkLength",
      0,
      100
    );
  }
  if (
    body.conditionOnPreviousChunks !== undefined ||
    body.condition_on_previous_chunks !== undefined
  ) {
    payload.condition_on_previous_chunks = toBool(
      body.conditionOnPreviousChunks !== undefined
        ? body.conditionOnPreviousChunks
        : body.condition_on_previous_chunks,
      true
    );
  }
  if (
    body.earlyStopThreshold !== undefined ||
    body.early_stop_threshold !== undefined
  ) {
    payload.early_stop_threshold = toNumber(
      body.earlyStopThreshold !== undefined
        ? body.earlyStopThreshold
        : body.early_stop_threshold,
      "earlyStopThreshold",
      0,
      1
    );
  }

  // prosody 只接受白名单字段，避免把前端对象原样透传给上游。
  const prosody = {};
  const inputProsody =
    body.prosody && typeof body.prosody === "object" ? body.prosody : {};
  const speed =
    body.speed !== undefined ? body.speed : inputProsody.speed;
  const volume =
    body.volume !== undefined ? body.volume : inputProsody.volume;
  const normalizeLoudness =
    body.normalizeLoudness !== undefined
      ? body.normalizeLoudness
      : inputProsody.normalize_loudness;
  if (speed !== undefined) {
    prosody.speed = toNumber(speed, "speed", 0.5, 2);
  }
  if (volume !== undefined) {
    prosody.volume = toNumber(volume, "volume", -20, 20);
  }
  if (normalizeLoudness !== undefined) {
    prosody.normalize_loudness = toBool(normalizeLoudness, true);
  }
  if (Object.keys(prosody).length) payload.prosody = prosody;

  return {
    payload: payload,
    model: model,
    format: format,
    textBytes: textBytes,
    referenceIds: referenceIds,
  };
}

async function handleTts(req, res, dbInfo, db) {
  // TTS 只需要 JSON；如果误用 multipart 上传，清理临时文件并给出明确提示。
  if (req.file) {
    await cleanupUpload(req);
    return fail(
      req,
      res,
      4,
      "INVALID_CONTENT_TYPE",
      "语音合成只接受 application/json，不支持上传文件。"
    );
  }

  const session = requireLogin(req, res);
  if (!session) return;

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "FISH_NOT_CONFIGURED",
      "服务端未配置 Fish Audio API Key，请设置 API_KEY_FISH_AUDIO。"
    );
  }

  const body = req.body || {};
  const meta = requestMeta(req, body);

  let params;
  try {
    params = buildTtsPayload(cfg, body);
  } catch (e) {
    return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
  }

  const cost = ttsCost(cfg, params.model, params.textBytes);
  const balanceOk = await ensureBalance(session, cost.points, db);
  if (!balanceOk) {
    return fail(req, res, 2, "RECHARGE_REQUIRED", "积分余额不足，请充值。");
  }

  const upstream = await requestFish(cfg, "POST", "/v1/tts", {
    json: params.payload,
    headers: { model: params.model },
    binary: true,
    timeoutMs: cfg.ttsTimeoutMs,
  });

  if (!upstream.ok) {
    const mapped = mapUpstreamError(upstream);
    console.warn(
      "[fishAudio] tts 上游失败：",
      upstream.status,
      mapped.code,
      upstreamMessage(upstream)
    );
    return fail(req, res, mapped.ret, mapped.code, mapped.message, mapped.data);
  }
  if (!upstream.binary || !upstream.binary.length) {
    return fail(
      req,
      res,
      3,
      "FISH_EMPTY_AUDIO",
      "Fish Audio 没有返回音频数据。"
    );
  }

  const upstreamMime = String(upstream.contentType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const mime =
    upstreamMime.indexOf("audio/") === 0
      ? upstreamMime
      : TTS_FORMAT_MIME[params.format] || "audio/mpeg";

  const data = {
    audio:
      "data:" + mime + ";base64," + upstream.binary.toString("base64"),
    mime: mime,
    bytes: upstream.binary.length,
    format: params.format,
    model: params.model,
    textBytes: params.textBytes,
    referenceId:
      params.referenceIds.length === 1
        ? params.referenceIds[0]
        : params.referenceIds,
    priceCny: Math.round(cost.cny * 1e6) / 1e6,
    points: cost.points,
  };

  const usage = await settlePoints(
    {
      tool: "tts",
      label: "Fish Audio 语音合成",
      model: params.model,
      request: meta,
      result: {
        format: params.format,
        bytes: upstream.binary.length,
        textBytes: params.textBytes,
        model: params.model,
      },
    },
    cost,
    session,
    db
  );
  if (usage) data.usage = usage;

  return ok(req, res, data);
}

// ---------------------------------------------------------------------------
// 语音识别
// ---------------------------------------------------------------------------

async function handleAsr(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) {
    await cleanupUpload(req);
    return;
  }

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "FISH_NOT_CONFIGURED",
      "服务端未配置 Fish Audio API Key，请设置 API_KEY_FISH_AUDIO。"
    );
  }

  const body = req.body || {};
  const meta = requestMeta(req, body);

  let audio;
  try {
    audio = await readAudio(req, cfg);
  } catch (e) {
    await cleanupUpload(req);
    return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
  }

  try {
    const model = String(body.model || cfg.defaultAsrModel).trim();
    if (cfg.asrModels.indexOf(model) === -1) {
      throw paramError(`ASR model 只支持 ${cfg.asrModels.join(" / ")}`);
    }

    const form = new FormData();
    form.append(
      "audio",
      new Blob([audio.buffer], { type: audio.mime }),
      audio.name
    );

    const language = normalizeLanguage(body.language);
    if (language) form.append("language", language);

    const ignoreTimestamps = toBool(
      body.ignoreTimestamps !== undefined
        ? body.ignoreTimestamps
        : body.ignore_timestamps,
      true
    );
    form.append("ignore_timestamps", ignoreTimestamps ? "true" : "false");

    if (
      body.tagAudioEvents !== undefined ||
      body.tag_audio_events !== undefined
    ) {
      form.append(
        "tag_audio_events",
        toBool(
          body.tagAudioEvents !== undefined
            ? body.tagAudioEvents
            : body.tag_audio_events,
          true
        )
          ? "true"
          : "false"
      );
    }
    if (body.diarize !== undefined) {
      const diarize = String(body.diarize).trim().toLowerCase();
      if (["auto", "true", "false"].indexOf(diarize) === -1) {
        throw paramError("diarize 只支持 auto / true / false");
      }
      form.append("diarize", diarize);
    }
    [
      ["numSpeakers", "num_speakers"],
      ["minSpeakers", "min_speakers"],
      ["maxSpeakers", "max_speakers"],
    ].forEach(function (pair) {
      if (body[pair[0]] !== undefined && body[pair[0]] !== "") {
        const count = toInteger(body[pair[0]], pair[0], 1, 100);
        if (count !== undefined) form.append(pair[1], String(count));
      }
    });

    // 余额预检：ASR 按音频时长计费，请求前无法知道时长，先按最低消费检查。
    const balanceOk = await ensureBalance(session, 100, db);
    if (!balanceOk) {
      return fail(req, res, 2, "RECHARGE_REQUIRED", "积分余额不足，请充值。");
    }

    const upstream = await requestFish(cfg, "POST", "/v1/asr", {
      form: form,
      headers: { model: model },
      timeoutMs: cfg.asrTimeoutMs,
    });

    if (!upstream.ok) {
      const mapped = mapUpstreamError(upstream);
      return fail(req, res, mapped.ret, mapped.code, mapped.message, mapped.data);
    }

    const raw = upstream.json || {};
    const duration = Number(raw.duration) || 0;
    const cost = asrCost(cfg, duration);

    const segments = Array.isArray(raw.segments) ? raw.segments : [];
    const speakerTurns = Array.isArray(raw.speaker_turns)
      ? raw.speaker_turns
      : [];

    const data = {
      text: String(raw.text || ""),
      duration: duration,
      segments: segments,
      speakerTurns: speakerTurns,
      language: raw.language || "",
      languageCode: raw.language_code || "",
      model: model,
      priceCny: Math.round(cost.cny * 1e6) / 1e6,
      points: cost.points,
    };

    const usage = await settlePoints(
      {
        tool: "asr",
        label: "Fish Audio 语音识别",
        model: model,
        request: meta,
        result: {
          duration: duration,
          language: data.languageCode,
          textLength: data.text.length,
          model: model,
        },
      },
      cost,
      session,
      db
    );
    if (usage) data.usage = usage;

    return ok(req, res, data);
  } finally {
    await cleanupUpload(req);
  }
}

// ---------------------------------------------------------------------------
// 声音克隆 / 音色管理
// ---------------------------------------------------------------------------

async function handleCloneVoice(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) {
    await cleanupUpload(req);
    return;
  }

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "FISH_NOT_CONFIGURED",
      "服务端未配置 Fish Audio API Key，请设置 API_KEY_FISH_AUDIO。"
    );
  }

  const body = req.body || {};
  const meta = requestMeta(req, body);

  let audio;
  try {
    audio = await readAudio(req, cfg);
  } catch (e) {
    await cleanupUpload(req);
    return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
  }

  try {
    const title = trimString(body.title, MAX_TITLE_LENGTH);
    if (!title) throw paramError("title 不能为空");

    const description = trimString(
      body.description !== undefined ? body.description : body.desc,
      500
    );
    const transcript = trimString(
      body.text !== undefined ? body.text : body.transcript,
      2000
    );
    const visibility = normalizeVisibility(body.visibility);
    const tags = normalizeTags(body.tags);
    const enhanceAudioQuality = toBool(
      body.enhanceAudioQuality !== undefined
        ? body.enhanceAudioQuality
        : body.enhance_audio_quality,
      true
    );
    const generateSample = toBool(
      body.generateSample !== undefined
        ? body.generateSample
        : body.generate_sample,
      false
    );

    // 训练模式固定 fast：创建后立即可用，适合在线克隆；需要更高保真度可在
    // Fish Audio 控制台另行处理。
    const trainMode = String(body.trainMode || body.train_mode || "fast")
      .trim()
      .toLowerCase();
    if (trainMode !== "fast") {
      throw paramError("当前只支持 trainMode=fast（创建后立即可用）");
    }

    const form = new FormData();
    form.append("type", "tts");
    form.append("title", title);
    form.append("train_mode", trainMode);
    form.append("visibility", visibility);
    if (description) form.append("description", description);
    if (transcript) form.append("texts", transcript);
    tags.forEach(function (tag) {
      form.append("tags", tag);
    });
    form.append("enhance_audio_quality", enhanceAudioQuality ? "true" : "false");
    form.append("generate_sample", generateSample ? "true" : "false");
    form.append(
      "voices",
      new Blob([audio.buffer], { type: audio.mime }),
      audio.name
    );

    const balanceOk = await ensureBalance(
      session,
      cloneCost(cfg).points,
      db
    );
    if (!balanceOk) {
      return fail(req, res, 2, "RECHARGE_REQUIRED", "积分余额不足，请充值。");
    }

    const upstream = await requestFish(cfg, "POST", "/model", {
      form: form,
      timeoutMs: cfg.cloneTimeoutMs,
    });

    if (!upstream.ok) {
      const mapped = mapUpstreamError(upstream);
      return fail(req, res, mapped.ret, mapped.code, mapped.message, mapped.data);
    }

    const raw = upstream.json || {};
    const voice = normalizeVoice(raw);
    if (!voice.id) {
      return fail(
        req,
        res,
        3,
        "FISH_EMPTY_VOICE",
        "Fish Audio 没有返回音色 ID。"
      );
    }

    let local = null;
    try {
      local = await saveVoice(db, dbInfo, session, voice, {
        sampleName: audio.name,
        sampleBytes: audio.buffer.length,
        sampleText: transcript,
        visibility: visibility,
        tags: tags,
      });
    } catch (e) {
      // 音色已在 Fish Audio 创建成功，本地记录失败不影响返回；
      // 后续可通过 getVoice / listVoices 手动补录。
      console.warn("[fishAudio] 保存音色记录失败：", e && e.message);
    }

    const cost = cloneCost(cfg);
    const usage = await settlePoints(
      {
        tool: "cloneVoice",
        label: "Fish Audio 声音克隆",
        model: "voice-clone",
        request: meta,
        result: {
          modelId: voice.id,
          state: voice.state,
          bytes: audio.buffer.length,
        },
      },
      cost,
      session,
      db
    );

    return ok(req, res, {
      voice: local ? normalizeVoice(raw, local) : voice,
      sample: { name: audio.name, bytes: audio.buffer.length },
      priceCny: Math.round(cost.cny * 1e6) / 1e6,
      points: cost.points,
      usage: usage || undefined,
    });
  } catch (e) {
    if (e && e.expose) {
      return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
    }
    console.error("[fishAudio] 声音克隆异常：", e && e.message);
    return fail(
      req,
      res,
      3,
      "FISH_CLONE_FAILED",
      "声音克隆失败，请稍后重试。"
    );
  } finally {
    await cleanupUpload(req);
  }
}

/**
 * 拉取 Fish Audio 账户下的音色（GET /model?self=true）。
 * 平台通常只有一个 API Key，账户里既可能有本平台克隆的音色，也可能有用户
 * 直接在 fish.audio 控制台创建的音色；includeRemote 时把它们合并返回。
 */
async function fetchAccountVoices(cfg, limit) {
  if (!cfg.configured) return [];
  const size = Math.min(100, Math.max(1, Number(limit) || 100));
  const upstream = await requestFish(
    cfg,
    "GET",
    "/model?self=true&page_size=" + size + "&page_number=1",
    { timeoutMs: 12000, retries: 1 }
  );
  if (!upstream.ok) {
    const details = upstreamErrorDetails(upstream);
    console.warn(
      "[fishAudio] 拉取 Fish Audio 账户音色失败：",
      details.status,
      details.code,
      details.reason || details.message
    );
    return { items: [], error: details };
  }
  const raw = upstream.json || {};
  const list = Array.isArray(raw.items) ? raw.items : [];
  return {
    items: list.filter(function (item) {
      return item && (item._id || item.id) && item.state !== "failed";
    }),
    error: null,
  };
}

async function handleListVoices(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) return;

  const page = Math.max(1, Number(req.query.page || req.body.page) || 1);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number(req.query.pageSize || req.body.pageSize) || 20)
  );
  const keyword = String(req.query.q || req.body.q || "").trim();
  const refresh = toBool(req.query.refresh || req.body.refresh, false);
  // 合并 Fish Audio 账户里的音色（包括直接在 fish.audio 控制台创建的音色）
  const includeRemote = toBool(
    req.query.includeRemote || req.body.includeRemote,
    false
  );

  try {
    await ensureIndexes(db, dbInfo);
    const query = { folderName: String(session.folderName) };
    if (keyword) {
      query.title = { $regex: keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    }

    const col = voiceCol(db, dbInfo);
    let total = await col.countDocuments(query);
    const items = await col
      .find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    // 可选：把仍在训练的少量音色向 Fish Audio 刷新一次状态。
    if (refresh) {
      const cfg = getConfig();
      if (cfg.configured) {
        const pending = items
          .filter(function (item) {
            return item.state === "created" || item.state === "training";
          })
          .slice(0, 3);
        for (let i = 0; i < pending.length; i += 1) {
          const item = pending[i];
          const upstream = await requestFish(
            cfg,
            "GET",
            "/model/" + encodeURIComponent(item.modelId),
            { timeoutMs: 8000, retries: 1 }
          );
          if (upstream.ok && upstream.json) {
            const fresh = normalizeVoice(upstream.json, item);
            await saveVoice(db, dbInfo, session, fresh);
            item.state = fresh.state;
            item.title = fresh.title || item.title;
          }
        }
      }
    }

    let output = items.map(function (item) {
      const voice = normalizeVoice({}, item);
      voice.shared = false;
      return voice;
    });
    let remoteError = null;

    if (includeRemote) {
      const cfg = getConfig();
      if (cfg.configured) {
        const remote = await fetchAccountVoices(cfg, 100);
        remoteError = remote.error || null;
        if (remote.items.length) {
          const remoteIds = remote.items
            .map(function (item) {
              return String(item._id || item.id || "");
            })
            .filter(Boolean);
          // 本地记录用于判断音色归属：别人通过本平台克隆的音色不展示，
          // 直接在 fish.audio 控制台创建、没有本地记录的音色按“平台共享”展示。
          let localRows = [];
          if (remoteIds.length) {
            localRows = await col
              .find({ modelId: { $in: remoteIds } })
              .toArray();
          }
          const ownerMap = new Map();
          localRows.forEach(function (row) {
            ownerMap.set(String(row.modelId), row);
          });

          const seen = new Set(
            output.map(function (item) {
              return String(item.modelId);
            })
          );
          remote.items.forEach(function (raw) {
            const id = String(raw._id || raw.id || "");
            if (!id || seen.has(id)) return;
            const owner = ownerMap.get(id);
            if (
              owner &&
              String(owner.folderName) !== String(session.folderName)
            ) {
              return;
            }
            const local =
              owner && String(owner.folderName) === String(session.folderName)
                ? owner
                : {};
            const voice = normalizeVoice(raw, local);
            voice.shared = !owner;
            output.push(voice);
            seen.add(id);
          });
          output = output.slice(0, Math.max(pageSize, 60));
          total = Math.max(total, output.length);
        }
      }
    }

    return ok(req, res, {
      items: output,
      total: total,
      page: page,
      pageSize: pageSize,
      remoteError: remoteError,
    });
  } catch (e) {
    console.error("[fishAudio] 读取音色列表失败：", e && e.message);
    return fail(req, res, 3, "DB_ERROR", "读取音色列表失败。");
  }
}

async function handleGetVoice(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) return;

  let modelId;
  try {
    modelId = normalizeModelId(req.query.id || req.body.id, "id");
  } catch (e) {
    return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
  }

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "FISH_NOT_CONFIGURED",
      "服务端未配置 Fish Audio API Key，请设置 API_KEY_FISH_AUDIO。"
    );
  }

  try {
    const local = await findVoice(db, dbInfo, session.folderName, modelId);
    if (!local) {
      return fail(req, res, 4, "VOICE_NOT_FOUND", "音色不存在或不属于当前账号。");
    }

    const upstream = await requestFish(
      cfg,
      "GET",
      "/model/" + encodeURIComponent(modelId),
      { timeoutMs: 30000, retries: 1 }
    );
    if (!upstream.ok) {
      const mapped = mapUpstreamError(upstream);
      return fail(req, res, mapped.ret, mapped.code, mapped.message, mapped.data);
    }

    const voice = normalizeVoice(upstream.json, local);
    try {
      await saveVoice(db, dbInfo, session, voice);
    } catch (e) {
      console.warn("[fishAudio] 更新音色状态失败：", e && e.message);
    }
    return ok(req, res, { voice: voice });
  } catch (e) {
    console.error("[fishAudio] 读取音色失败：", e && e.message);
    return fail(req, res, 3, "DB_ERROR", "读取音色失败。");
  }
}

async function handleUpdateVoice(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) return;

  const body = req.body || {};
  let modelId;
  let title;
  let description;
  let visibility;
  try {
    modelId = normalizeModelId(body.id, "id");
    if (body.title !== undefined) {
      title = trimString(body.title, MAX_TITLE_LENGTH);
      if (!title) throw paramError("title 不能为空");
    }
    if (body.description !== undefined) {
      description = trimString(body.description, 500);
    }
    if (body.visibility !== undefined) {
      visibility = normalizeVisibility(body.visibility);
    }
    if (title === undefined && description === undefined && visibility === undefined) {
      throw paramError("至少要修改 title / description / visibility 中的一项");
    }
  } catch (e) {
    return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
  }

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "FISH_NOT_CONFIGURED",
      "服务端未配置 Fish Audio API Key，请设置 API_KEY_FISH_AUDIO。"
    );
  }

  try {
    const local = await findVoice(db, dbInfo, session.folderName, modelId);
    if (!local) {
      return fail(req, res, 4, "VOICE_NOT_FOUND", "音色不存在或不属于当前账号。");
    }

    const payload = {};
    if (title !== undefined) payload.title = title;
    if (description !== undefined) payload.description = description;
    if (visibility !== undefined) payload.visibility = visibility;

    const upstream = await requestFish(
      cfg,
      "PATCH",
      "/model/" + encodeURIComponent(modelId),
      { json: payload, timeoutMs: 30000, retries: 1 }
    );
    if (!upstream.ok) {
      const mapped = mapUpstreamError(upstream);
      return fail(req, res, mapped.ret, mapped.code, mapped.message, mapped.data);
    }

    const voice = normalizeVoice(upstream.json, local);
    await saveVoice(db, dbInfo, session, voice);
    return ok(req, res, { voice: voice });
  } catch (e) {
    console.error("[fishAudio] 修改音色失败：", e && e.message);
    return fail(req, res, 3, "FISH_UPDATE_FAILED", "修改音色失败。");
  }
}

async function handleDeleteVoice(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) return;

  const body = req.body || {};
  let modelId;
  try {
    modelId = normalizeModelId(body.id || req.query.id, "id");
  } catch (e) {
    return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
  }

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "FISH_NOT_CONFIGURED",
      "服务端未配置 Fish Audio API Key，请设置 API_KEY_FISH_AUDIO。"
    );
  }

  try {
    const local = await findVoice(db, dbInfo, session.folderName, modelId);
    if (!local) {
      return fail(req, res, 4, "VOICE_NOT_FOUND", "音色不存在或不属于当前账号。");
    }

    const upstream = await requestFish(
      cfg,
      "DELETE",
      "/model/" + encodeURIComponent(modelId),
      { timeoutMs: 30000, retries: 1 }
    );
    // Fish Audio 返回 204 / 200；404 视为已经删除。
    if (!upstream.ok && upstream.status !== 404) {
      const mapped = mapUpstreamError(upstream);
      return fail(req, res, mapped.ret, mapped.code, mapped.message, mapped.data);
    }

    await voiceCol(db, dbInfo).deleteOne({
      folderName: String(session.folderName),
      modelId: modelId,
    });
    return ok(req, res, { id: modelId, deleted: true });
  } catch (e) {
    console.error("[fishAudio] 删除音色失败：", e && e.message);
    return fail(req, res, 3, "FISH_DELETE_FAILED", "删除音色失败。");
  }
}

function handleError(req, res, error) {
  console.error(
    "[fishAudio] 内部错误：",
    (error && error.stack) || (error && error.message) || error
  );
  if (res.headersSent || res.writableEnded) return;
  return fail(
    req,
    res,
    3,
    "FISH_INTERNAL",
    "Fish Audio 服务内部错误，请稍后重试。"
  );
}

module.exports = {
  handleConfig,
  handleDiagnose,
  handleTts,
  handleAsr,
  handleCloneVoice,
  handleListVoices,
  handleGetVoice,
  handleUpdateVoice,
  handleDeleteVoice,
  handleError,
  // 供测试 / 其他模块复用
  __test__: {
    getConfig,
    buildTtsPayload,
    ttsCost,
    asrCost,
    cloneCost,
    requestFish,
    normalizeVoice,
    mapUpstreamError,
    pointsFromCny,
    decodeBase64Audio,
  },
};
