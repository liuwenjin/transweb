// custom/MiniMaxVoiceTool.js —— MiniMax 语音复刻 / 合成统一实现
//
// 路由在 interface/miniMaxVoice.js 注册为 /miniMaxVoice/*：
//   GET  /miniMaxVoice/config        公开配置（模型、系统音色、价格，不含 Key）
//   POST /miniMaxVoice/cloneVoice    上传音频并快速复刻音色
//   GET  /miniMaxVoice/listVoices    当前账号的克隆音色（可合并 MiniMax 账户音色）
//   POST /miniMaxVoice/deleteVoice   删除克隆音色
//   POST /miniMaxVoice/tts           语音合成（返回 base64 data URL）
//   GET  /miniMaxVoice/diagnose      连通性诊断（?tts=1 可实际合成一句）
//
// MiniMax 中国区 API：https://api.minimax.cn
//   上传：POST /v1/files/upload（multipart：purpose=voice_clone + file）
//   复刻：POST /v1/voice_clone（JSON：file_id + voice_id）
//   合成：POST /v1/t2a_v2（JSON，返回 data.audio 为 hex 编码）
//   列表：POST /v1/get_voice（JSON：voice_type=all / voice_cloning）
//   删除：POST /v1/delete_voice（JSON：voice_type=voice_cloning + voice_id）
//
// 环境变量：
//   MINIMAX_API_KEY / API_KEY_MINIMAX    必填
//   MINIMAX_GROUP_ID                     可选，旧版接口需要时追加 ?GroupId=
//   MINIMAX_BASE_URL                     默认 https://api.minimax.cn
//   MINIMAX_TTS_MODEL                    默认 speech-2.8-hd
//   MINIMAX_DEFAULT_VOICE                默认 female-chengshu
//   MINIMAX_TTS_PRICE_CNY_PER_10K        价格覆盖（默认按模型）
//   MINIMAX_CLONE_PRICE_CNY              默认 9.9（展示用）
//   MINIMAX_MAX_TEXT_CHARS               默认 10000
//   MINIMAX_TIMEOUT_MS                   默认 120000

"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const env = require("./env.js");
const WebTool = require("./WebTool.js");

const VOICE_COLLECTION = "miniMaxVoice";
const MAX_PAGE_SIZE = 50;
const MAX_TITLE_LENGTH = 80;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const TTS_MODELS = [
  "speech-2.8-hd",
  "speech-2.8-turbo",
  "speech-2.6-hd",
  "speech-2.6-turbo",
  "speech-02-hd",
  "speech-02-turbo",
  "speech-01-hd",
  "speech-01-turbo",
];

// MiniMax 中国区系统音色（中文普通话，2026-12-01 文档）。前端可以直接用这些 voice_id。
const SYSTEM_VOICES = [
{ id: "male-qn-qingse", name: "青涩青年音色", gender: "男声" },
  { id: "male-qn-jingying", name: "精英青年音色", gender: "男声" },
  { id: "male-qn-badao", name: "霸道青年音色", gender: "男声" },
  { id: "male-qn-daxuesheng", name: "青年大学生音色", gender: "男声" },
  { id: "female-shaonv", name: "少女音色", gender: "女声" },
  { id: "female-yujie", name: "御姐音色", gender: "女声" },
  { id: "female-chengshu", name: "成熟女性音色", gender: "女声" },
  { id: "female-tianmei", name: "甜美女性音色", gender: "女声" },
  { id: "male-qn-qingse-jingpin", name: "青涩青年音色-beta", gender: "男声" },
  { id: "male-qn-jingying-jingpin", name: "精英青年音色-beta", gender: "男声" },
  { id: "male-qn-badao-jingpin", name: "霸道青年音色-beta", gender: "男声" },
  { id: "male-qn-daxuesheng-jingpin", name: "青年大学生音色-beta", gender: "男声" },
  { id: "female-shaonv-jingpin", name: "少女音色-beta", gender: "女声" },
  { id: "female-yujie-jingpin", name: "御姐音色-beta", gender: "女声" },
  { id: "female-chengshu-jingpin", name: "成熟女性音色-beta", gender: "女声" },
  { id: "female-tianmei-jingpin", name: "甜美女性音色-beta", gender: "女声" },
  { id: "clever_boy", name: "聪明男童", gender: "男声" },
  { id: "cute_boy", name: "可爱男童", gender: "男声" },
  { id: "lovely_girl", name: "萌萌女童", gender: "女声" },
  { id: "cartoon_pig", name: "卡通猪小琪", gender: "系统音色" },
  { id: "bingjiao_didi", name: "病娇弟弟", gender: "男声" },
  { id: "junlang_nanyou", name: "俊朗男友", gender: "男声" },
  { id: "chunzhen_xuedi", name: "纯真学弟", gender: "系统音色" },
  { id: "lengdan_xiongzhang", name: "冷淡学长", gender: "男声" },
  { id: "badao_shaoye", name: "霸道少爷", gender: "男声" },
  { id: "tianxin_xiaoling", name: "甜心小玲", gender: "女声" },
  { id: "qiaopi_mengmei", name: "俏皮萌妹", gender: "女声" },
  { id: "wumei_yujie", name: "妩媚御姐", gender: "女声" },
  { id: "diadia_xuemei", name: "嗲嗲学妹", gender: "女声" },
  { id: "danya_xuejie", name: "淡雅学姐", gender: "女声" },
  { id: "Chinese (Mandarin)_Reliable_Executive", name: "沉稳高管", gender: "男声" },
  { id: "Chinese (Mandarin)_News_Anchor", name: "新闻女声", gender: "女声" },
  { id: "Chinese (Mandarin)_Mature_Woman", name: "傲娇御姐", gender: "女声" },
  { id: "Chinese (Mandarin)_Unrestrained_Young_Man", name: "不羁青年", gender: "男声" },
  { id: "Arrogant_Miss", name: "嚣张小姐", gender: "女声" },
  { id: "Robot_Armor", name: "机械战甲", gender: "系统音色" },
  { id: "Chinese (Mandarin)_Kind-hearted_Antie", name: "热心大婶", gender: "女声" },
  { id: "Chinese (Mandarin)_HK_Flight_Attendant", name: "港普空姐", gender: "女声" },
  { id: "Chinese (Mandarin)_Humorous_Elder", name: "搞笑大爷", gender: "男声" },
  { id: "Chinese (Mandarin)_Gentleman", name: "温润男声", gender: "男声" },
  { id: "Chinese (Mandarin)_Warm_Bestie", name: "温暖闺蜜", gender: "女声" },
  { id: "Chinese (Mandarin)_Male_Announcer", name: "播报男声", gender: "男声" },
  { id: "Chinese (Mandarin)_Sweet_Lady", name: "甜美女声", gender: "女声" },
  { id: "Chinese (Mandarin)_Southern_Young_Man", name: "南方小哥", gender: "系统音色" },
  { id: "Chinese (Mandarin)_Wise_Women", name: "阅历姐姐", gender: "女声" },
  { id: "Chinese (Mandarin)_Gentle_Youth", name: "温润青年", gender: "男声" },
  { id: "Chinese (Mandarin)_Warm_Girl", name: "温暖少女", gender: "女声" },
  { id: "Chinese (Mandarin)_Kind-hearted_Elder", name: "花甲奶奶", gender: "女声" },
  { id: "Chinese (Mandarin)_Cute_Spirit", name: "憨憨萌兽", gender: "系统音色" },
  { id: "Chinese (Mandarin)_Radio_Host", name: "电台男主播", gender: "男声" },
  { id: "Chinese (Mandarin)_Lyrical_Voice", name: "抒情男声", gender: "男声" },
  { id: "Chinese (Mandarin)_Straightforward_Boy", name: "率真弟弟", gender: "男声" },
  { id: "Chinese (Mandarin)_Sincere_Adult", name: "真诚青年", gender: "男声" },
  { id: "Chinese (Mandarin)_Gentle_Senior", name: "温柔学姐", gender: "女声" },
  { id: "Chinese (Mandarin)_Stubborn_Friend", name: "嘴硬竹马", gender: "系统音色" },
  { id: "Chinese (Mandarin)_Crisp_Girl", name: "清脆少女", gender: "女声" },
  { id: "Chinese (Mandarin)_Pure-hearted_Boy", name: "清澈邻家弟弟", gender: "男声" },
];

// 公开刊例价（元 / 万计费字符）；实际以 MiniMax 控制台为准。
const TTS_PRICE_CNY_PER_10K = {
  "speech-2.8-hd": 3.5,
  "speech-2.8-turbo": 2.0,
  "speech-2.6-hd": 3.5,
  "speech-2.6-turbo": 2.0,
  "speech-02-hd": 3.5,
  "speech-02-turbo": 2.0,
  "speech-01-hd": 3.5,
  "speech-01-turbo": 2.0,
};

const FORMAT_MIME = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  flac: "audio/flac",
};

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function numEnv(key, fallback) {
  const raw = env.opt(key);
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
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
    { ret: ret, code: code, message: message || code || "error", data: data || {} },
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
    fail(req, res, 1, "LOGIN_REQUIRED", "请先登录后再使用 MiniMax 音色接口。");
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

function trimString(value, max) {
  const text = String(value === undefined || value === null ? "" : value).trim();
  if (max && text.length > max) throw paramError(`文本长度不能超过 ${max} 个字符`);
  return text;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

let cachedConfig = null;

function getConfig(force) {
  if (cachedConfig && !force) return cachedConfig;

  const apiKey =
    env.opt("MINIMAX_API_KEY") || env.opt("API_KEY_MINIMAX");
  const defaultModel = env.opt("MINIMAX_TTS_MODEL") || "speech-2.8-hd";
  const models = TTS_MODELS.slice();
  if (defaultModel && models.indexOf(defaultModel) === -1) models.push(defaultModel);

  const priceOverride = env.opt("MINIMAX_TTS_PRICE_CNY_PER_10K");

  cachedConfig = {
    apiKey: apiKey,
    configured: Boolean(apiKey),
    baseUrl: (env.opt("MINIMAX_BASE_URL") || "https://api.minimax.cn").replace(
      /\/+$/,
      ""
    ),
    groupId: env.opt("MINIMAX_GROUP_ID") || "",
    defaultModel: defaultModel,
    models: models,
    defaultVoice: env.opt("MINIMAX_DEFAULT_VOICE") || "female-chengshu",
    systemVoices: SYSTEM_VOICES.slice(),
    ttsPriceCnyPer10k:
      priceOverride === "" ? null : Number(priceOverride) || 0,
    clonePriceCny: numEnv("MINIMAX_CLONE_PRICE_CNY", 9.9),
    maxTextChars: numEnv("MINIMAX_MAX_TEXT_CHARS", 10000),
    maxUploadBytes: MAX_UPLOAD_BYTES,
    timeoutMs: numEnv("MINIMAX_TIMEOUT_MS", 120000),
  };
  return cachedConfig;
}

function ttsPrice(cfg, model) {
  if (cfg.ttsPriceCnyPer10k !== null) return cfg.ttsPriceCnyPer10k;
  const price = TTS_PRICE_CNY_PER_10K[model];
  return price === undefined ? 3.5 : price;
}

function billedChars(text) {
  const str = String(text === undefined || text === null ? "" : text);
  let count = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    const wide =
      (code >= 0x3400 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef);
    count += wide ? 2 : 1;
  }
  return count;
}

// ---------------------------------------------------------------------------
// 上游请求
// ---------------------------------------------------------------------------

function miniMaxUrl(cfg, endpoint) {
  let url = cfg.baseUrl + endpoint;
  if (cfg.groupId) {
    url += (endpoint.indexOf("?") === -1 ? "?" : "&") +
      "GroupId=" + encodeURIComponent(cfg.groupId);
  }
  return url;
}

async function requestMiniMax(cfg, method, endpoint, options) {
  options = options || {};
  const url = miniMaxUrl(cfg, endpoint);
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
  headers.Accept = "application/json";

  const timeoutMs = Number(options.timeoutMs) || cfg.timeoutMs;
  const attempts = Number(options.retries) > 0 ? Number(options.retries) : 2;
  let lastResult = { ok: false, status: 0 };

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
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
  const base = json.base_resp || {};
  return String(
    base.status_msg ||
      json.message ||
      json.error ||
      (upstream.text || "")
  ).slice(0, 300);
}

function upstreamDetails(upstream) {
  upstream = upstream || {};
  const json = upstream.json || {};
  const base = json.base_resp || {};
  return {
    status: Number(upstream.status) || 0,
    statusCode: Number(base.status_code) || 0,
    message: upstreamMessage(upstream),
  };
}

/**
 * MiniMax 可能 HTTP 200 但 base_resp.status_code != 0。
 * 返回 null 表示成功，否则返回 { ret, code, message, data }。
 */
function miniMaxFailure(upstream) {
  upstream = upstream || {};
  if (upstream.timedOut) {
    return {
      ret: 5,
      code: "MINIMAX_TIMEOUT",
      message: "MiniMax 请求超时，请稍后重试。",
    };
  }
  if (!upstream.status) {
    return {
      ret: 3,
      code: "MINIMAX_NETWORK",
      message: "无法连接 MiniMax（api.minimax.cn），请检查服务器是否能直连该域名。",
    };
  }
  const json = upstream.json || {};
  const base = json.base_resp || {};
  const baseCode = Number(base.status_code);
  const message = upstreamMessage(upstream);

  if (upstream.ok && (!baseCode || baseCode === 0)) return null;

  if (
    upstream.status === 401 ||
    upstream.status === 403 ||
    baseCode === 1004 ||
    baseCode === 2049
  ) {
    return {
      ret: 3,
      code: "MINIMAX_AUTH",
      message:
        "MiniMax 鉴权失败：Key 无效，或 Key 与 API 区域不匹配（中国区用 api.minimax.cn / api.minimaxi.com，国际区用 api.minimax.io）。",
    };
  }
  if (upstream.status === 402 || baseCode === 1008) {
    return {
      ret: 3,
      code: "MINIMAX_CREDIT",
      message: "MiniMax 账户余额不足，请先在 MiniMax 控制台充值。",
    };
  }
  if (upstream.status === 429 || baseCode === 1002) {
    return {
      ret: 4,
      code: "MINIMAX_RATE_LIMIT",
      message: "MiniMax 调用过于频繁，请稍后再试。",
    };
  }
  if (upstream.status === 400 || upstream.status === 422) {
    return {
      ret: 4,
      code: "MINIMAX_INVALID",
      message: message || "MiniMax 拒绝了请求参数。",
    };
  }
  if (upstream.status >= 500) {
    return {
      ret: 3,
      code: "MINIMAX_UPSTREAM",
      message: "MiniMax 服务暂时不可用，请稍后重试。",
    };
  }
  return {
    ret: 3,
    code: "MINIMAX_ERROR",
    message: message || "MiniMax 请求失败。",
  };
}

// ---------------------------------------------------------------------------
// 上传 / 音频
// ---------------------------------------------------------------------------

function safeFileName(file, mime) {
  const raw = String((file && file.originalname) || "").trim();
  let name = raw ? path.basename(raw) : "";
  name = name.replace(/[^\w.\-]+/g, "_");
  if (!name) {
    const ext = String(mime || "").indexOf("wav") !== -1 ? "wav" : "mp3";
    name = "audio." + ext;
  }
  return name;
}

function guessMime(file, filename) {
  const declared = String((file && file.mimetype) || "").toLowerCase();
  if (declared && declared.indexOf("audio/") === 0) return declared;
  const ext = path.extname(filename || "").toLowerCase();
  const map = {
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".wav": "audio/wav",
  };
  return map[ext] || "audio/mpeg";
}

async function readAudio(req, cfg) {
  if (req && req.file && req.file.path) {
    const filename = safeFileName(req.file, req.file.mimetype);
    const mime = guessMime(req.file, filename);
    let buffer;
    try {
      buffer = await fs.promises.readFile(req.file.path);
    } catch (e) {
      throw paramError("读取上传音频失败：" + e.message, "UPLOAD_READ_FAILED");
    }
    if (!buffer.length) throw paramError("上传的音频是空文件", "EMPTY_AUDIO");
    if (buffer.length > cfg.maxUploadBytes) {
      throw paramError("音频文件不能超过 10MB", "FILE_TOO_LARGE");
    }
    return { buffer: buffer, mime: mime, name: filename };
  }

  const body = req.body || {};
  const raw = body.audioBase64 || body.audioData || body.audio;
  if (typeof raw === "string" && raw.trim()) {
    let mime = body.mimeType || body.mime || "audio/mpeg";
    let base64 = raw.trim();
    const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(base64);
    if (match) {
      mime = match[1];
      base64 = match[2];
    }
    const buffer = Buffer.from(base64.replace(/\s+/g, ""), "base64");
    if (!buffer.length) throw paramError("音频数据为空", "EMPTY_AUDIO");
    if (buffer.length > cfg.maxUploadBytes) {
      throw paramError("音频文件不能超过 10MB", "FILE_TOO_LARGE");
    }
    return { buffer: buffer, mime: mime, name: safeFileName(null, mime) };
  }

  throw paramError(
    "请上传音频文件（multipart 字段名 file），或在 JSON 里传 audioBase64。",
    "AUDIO_REQUIRED"
  );
}

async function cleanupUpload(req) {
  const filePath = req && req.file && req.file.path;
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (e) {
    /* 忽略 */
  }
}

async function uploadCloneAudio(cfg, audio) {
  const form = new FormData();
  form.append("purpose", "voice_clone");
  form.append(
    "file",
    new Blob([audio.buffer], { type: audio.mime }),
    audio.name
  );
  const upstream = await requestMiniMax(cfg, "POST", "/v1/files/upload", {
    form: form,
    timeoutMs: 60000,
    retries: 1,
  });
  const failure = miniMaxFailure(upstream);
  if (failure) throw Object.assign(new Error(failure.message), { failure: failure });
  const file = (upstream.json && upstream.json.file) || {};
  const fileId = Number(file.file_id);
  if (!fileId) {
    throw Object.assign(new Error("MiniMax 没有返回 file_id"), {
      failure: {
        ret: 3,
        code: "MINIMAX_EMPTY_FILE_ID",
        message: "MiniMax 没有返回 file_id。",
      },
    });
  }
  return fileId;
}

// ---------------------------------------------------------------------------
// 音色
// ---------------------------------------------------------------------------

function generateVoiceId() {
  // 首字母开头，长度 8~256，只含字母/数字/-/_
  // mm + base36 时间 + 6 位随机 hex，末位不会是 -/_
  return "mm" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
}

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
      { folderName: 1, voiceId: 1 },
      { unique: true, background: true }
    );
  } catch (e) {
    console.warn("[miniMaxVoice] 索引创建失败：", e && e.message);
  }
}

function normalizeVoice(raw, local) {
  raw = raw || {};
  local = local || {};
  const voiceId = String(raw.voice_id || raw.voiceId || local.voiceId || "");
  return {
    id: voiceId,
    voiceId: voiceId,
    title: String(local.title || raw.voice_name || raw.name || voiceId),
    description: String(local.description || ""),
    state: String(local.state || (raw.created_time ? "ready" : "")),
    kind: String(raw.kind || local.kind || ""),
    shared: Boolean(raw.shared),
    sampleName: String(local.sampleName || ""),
    sampleBytes: Number(local.sampleBytes) || 0,
    model: String(local.model || ""),
    createdAt: local.createdAt || raw.created_time || "",
  };
}

async function saveVoice(db, dbInfo, session, voice, extra) {
  if (!db) return null;
  await ensureIndexes(db, dbInfo);
  const now = Date.now();
  const filter = {
    folderName: String(session.folderName),
    voiceId: voice.voiceId,
  };
  await voiceCol(db, dbInfo).updateOne(
    filter,
    {
      $set: Object.assign(
        {
          folderName: String(session.folderName),
          account: String(session.account || ""),
          voiceId: voice.voiceId,
          title: voice.title,
          description: voice.description,
          state: voice.state || "ready",
          sampleName: voice.sampleName || "",
          sampleBytes: voice.sampleBytes || 0,
          model: voice.model || "",
          updatedAt: now,
        },
        extra || {}
      ),
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );
  return voiceCol(db, dbInfo).findOne(filter);
}

async function findVoice(db, dbInfo, folderName, voiceId) {
  return voiceCol(db, dbInfo).findOne({
    folderName: String(folderName),
    voiceId: String(voiceId),
  });
}

// ---------------------------------------------------------------------------
// 接口实现
// ---------------------------------------------------------------------------

async function handleConfig(req, res) {
  const cfg = getConfig();
  return ok(req, res, {
    provider: "minimax",
    enabled: cfg.configured,
    configured: cfg.configured,
    baseUrl: cfg.baseUrl,
    defaultModel: cfg.defaultModel,
    models: cfg.models,
    defaultVoice: cfg.defaultVoice,
    systemVoices: cfg.systemVoices,
    pricing: {
      cloneCny: cfg.clonePriceCny,
      ttsCnyPer10k: cfg.ttsPriceCnyPer10k,
      modelPrices: TTS_PRICE_CNY_PER_10K,
    },
    limits: {
      maxTextChars: cfg.maxTextChars,
      maxUploadBytes: cfg.maxUploadBytes,
    },
  });
}

async function handleCloneVoice(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) {
    await cleanupUpload(req);
    return;
  }

  const cfg = getConfig();
  if (!cfg.configured) {
    await cleanupUpload(req);
    return fail(
      req,
      res,
      3,
      "MINIMAX_NOT_CONFIGURED",
      "服务端未配置 MiniMax API Key，请设置 MINIMAX_API_KEY。"
    );
  }

  try {
    const body = req.body || {};
    const title = trimString(body.title, MAX_TITLE_LENGTH);
    if (!title) throw paramError("title 不能为空");
    const description = trimString(body.description, 500);
    const model = String(body.model || cfg.defaultModel).trim();
    if (cfg.models.indexOf(model) === -1) {
      throw paramError(`model 只支持 ${cfg.models.join(" / ")}`);
    }
    const audio = await readAudio(req, cfg);

    let fileId;
    try {
      fileId = await uploadCloneAudio(cfg, audio);
    } catch (e) {
      const failure = e.failure || {
        ret: 3,
        code: "MINIMAX_UPLOAD_FAILED",
        message: "上传音频到 MiniMax 失败。",
      };
      return fail(req, res, failure.ret, failure.code, failure.message);
    }

    const voiceId = generateVoiceId();
    const payload = {
      file_id: fileId,
      voice_id: voiceId,
      need_noise_reduction: toBool(body.needNoiseReduction, true),
      need_volume_normalization: toBool(body.needVolumeNormalization, true),
    };
    const upstream = await requestMiniMax(cfg, "POST", "/v1/voice_clone", {
      json: payload,
      timeoutMs: 120000,
      retries: 1,
    });
    const failure = miniMaxFailure(upstream);
    if (failure) {
      return fail(
        req,
        res,
        failure.ret,
        failure.code,
        failure.message,
        { upstream: upstreamDetails(upstream) }
      );
    }

    const voice = normalizeVoice(
      { voice_id: voiceId },
      { voiceId: voiceId, title: title, state: "ready", model: model }
    );
    voice.description = description;
    voice.sampleName = audio.name;
    voice.sampleBytes = audio.buffer.length;

    let local = null;
    try {
      local = await saveVoice(db, dbInfo, session, voice);
    } catch (e) {
      console.warn("[miniMaxVoice] 保存音色记录失败：", e && e.message);
    }

    return ok(req, res, {
      voice: local ? normalizeVoice({}, local) : voice,
      sample: { name: audio.name, bytes: audio.buffer.length },
      clonePriceCny: cfg.clonePriceCny,
    });
  } catch (e) {
    if (e && e.expose) {
      return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
    }
    console.error("[miniMaxVoice] 复刻异常：", e && e.message);
    return fail(req, res, 3, "MINIMAX_CLONE_FAILED", "音色复刻失败，请稍后重试。");
  } finally {
    await cleanupUpload(req);
  }
}

async function fetchAccountVoices(cfg) {
  const upstream = await requestMiniMax(cfg, "POST", "/v1/get_voice", {
    json: { voice_type: "all" },
    timeoutMs: 20000,
    retries: 1,
  });
  const failure = miniMaxFailure(upstream);
  if (failure) {
    return { items: [], error: failure, upstream: upstreamDetails(upstream) };
  }
  const json = upstream.json || {};
  const system = Array.isArray(json.system_voice) ? json.system_voice : [];
  const cloning = Array.isArray(json.voice_cloning) ? json.voice_cloning : [];
  const generation = Array.isArray(json.voice_generation)
    ? json.voice_generation
    : [];
  const nameMap = {};
  (cfg.systemVoices || []).forEach(function (voice) {
    nameMap[voice.id] = voice;
  });

  const items = [];
  const seen = new Set();
  // 用户音色优先，系统音色兜底；这样 includeRemote 的 listVoices 至少不会为空。
  [
    ["cloning", cloning],
    ["generation", generation],
  ].forEach(function (pair) {
    pair[1].forEach(function (item) {
      const id = String((item && (item.voice_id || item.voiceId)) || "");
      if (!id || seen.has(id)) return;
      seen.add(id);
      items.push(Object.assign({}, item, { voice_id: id, kind: pair[0] }));
    });
  });

  const systemItems = [];
  if (system.length) {
    system.forEach(function (item) {
      const id = String((item && (item.voice_id || item.voiceId)) || "");
      if (!id || seen.has(id)) return;
      const known = nameMap[id] || {};
      seen.add(id);
      systemItems.push(
        Object.assign({}, item, {
          voice_id: id,
          voice_name: item.voice_name || item.name || known.name || id,
          kind: "system",
        })
      );
    });
  } else {
    // get_voice 没回 system_voice 时，用服务端静态系统音色兜底。
    (cfg.systemVoices || []).forEach(function (voice) {
      if (!voice.id || seen.has(voice.id)) return;
      seen.add(voice.id);
      systemItems.push({
        voice_id: voice.id,
        voice_name: voice.name,
        kind: "system",
      });
    });
  }
  items.push.apply(items, systemItems);

  return {
    items: items,
    error: null,
    meta: {
      system: system.length || (cfg.systemVoices || []).length,
      cloning: cloning.length,
      generation: generation.length,
    },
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
  // 默认合并 MiniMax 账户/系统音色；显式传 includeRemote=0 才只看本地记录。
  const includeRemote = toBool(
    req.query.includeRemote || req.body.includeRemote,
    true
  );
  const keyword = String(req.query.q || req.body.q || "").trim();

  try {
    await ensureIndexes(db, dbInfo);
    const query = { folderName: String(session.folderName) };
    if (keyword) {
      query.title = {
        $regex: keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    }
    const col = voiceCol(db, dbInfo);
    let total = await col.countDocuments(query);
    const rows = await col
      .find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    let output = rows.map((row) => normalizeVoice({}, row));
    let remoteError = null;
    let remoteMeta = null;

    if (includeRemote) {
      const cfg = getConfig();
      if (cfg.configured) {
        const remote = await fetchAccountVoices(cfg);
        remoteError = remote.error || null;
        remoteMeta = remote.meta || null;
        if (!remote.items.length && remote.error) {
          // 上游不可用时，至少返回静态系统音色，避免列表彻底为空；
          // 合成仍会返回具体网络/鉴权错误。
          remote.items = (cfg.systemVoices || []).map(function (voice) {
            return {
              voice_id: voice.id,
              voice_name: voice.name,
              kind: "system",
            };
          });
          remoteMeta = {
            system: remote.items.length,
            cloning: 0,
            generation: 0,
          };
        }
        if (remote.items.length) {
          const ids = remote.items
            .map((item) => String(item.voice_id || ""))
            .filter(Boolean);
          let localRows = [];
          if (ids.length) {
            localRows = await col.find({ voiceId: { $in: ids } }).toArray();
          }
          const ownerMap = new Map();
          localRows.forEach((row) => ownerMap.set(String(row.voiceId), row));

          const seen = new Set(output.map((item) => String(item.voiceId)));
          remote.items.forEach((raw) => {
            const id = String(raw.voice_id || "");
            if (!id || seen.has(id)) return;
            const owner = ownerMap.get(id);
            if (owner && String(owner.folderName) !== String(session.folderName)) {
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
          output = output.slice(0, Math.max(pageSize, 100));
          total = Math.max(total, output.length);
        }
      }
    }

    // 未配置 Key 时也返回服务端静态系统音色，避免调用方只看到空数组；
    // 同时用 remoteError 明确告诉前端/排查者缺少 MINIMAX_API_KEY。
    if (includeRemote && !getConfig().configured) {
      const cfg = getConfig();
      const seen = new Set(output.map((item) => String(item.voiceId)));
      (cfg.systemVoices || []).forEach(function (voice) {
        if (!voice.id || seen.has(voice.id)) return;
        const item = normalizeVoice(
          { voice_id: voice.id, voice_name: voice.name, kind: "system" },
          {}
        );
        item.shared = true;
        output.push(item);
        seen.add(voice.id);
      });
      remoteError = {
        ret: 3,
        code: "MINIMAX_NOT_CONFIGURED",
        message: "服务端未配置 MINIMAX_API_KEY，当前只返回系统音色。",
      };
      remoteMeta = {
        system: (cfg.systemVoices || []).length,
        cloning: 0,
        generation: 0,
      };
      output = output.slice(0, Math.max(pageSize, 100));
      total = Math.max(total, output.length);
    }

    return ok(req, res, {
      items: output,
      total: total,
      page: page,
      pageSize: pageSize,
      remoteError: remoteError,
      remoteMeta: remoteMeta,
    });
  } catch (e) {
    console.error("[miniMaxVoice] 读取音色列表失败：", e && e.message);
    return fail(req, res, 3, "DB_ERROR", "读取音色列表失败。");
  }
}

/**
 * 手动导入 MiniMax 控制台已有的 voice_id。
 * MiniMax 的 get_voice 只返回「已激活」的克隆音色；控制台刚创建、尚未合成过的
 * 音色不会出现在列表里。用户可以把 voice_id 粘进来，先保存到本地账号，
 * 首次用它合成时会自动激活。
 */
async function handleImportVoice(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) return;
  const body = req.body || {};
  const voiceId = String(body.voiceId || body.id || "").trim();
  if (!voiceId) return fail(req, res, 4, "INVALID_PARAM", "voiceId 不能为空");
  if (!/^[A-Za-z0-9 _().\-]{1,256}$/.test(voiceId)) {
    return fail(req, res, 4, "INVALID_PARAM", "voiceId 格式不正确");
  }
  const title = trimString(body.title, MAX_TITLE_LENGTH) || voiceId;
  try {
    const voice = normalizeVoice(
      { voice_id: voiceId },
      { voiceId: voiceId, title: title, state: "imported" }
    );
    const local = await saveVoice(db, dbInfo, session, voice);
    return ok(req, res, { voice: local ? normalizeVoice({}, local) : voice });
  } catch (e) {
    console.error("[miniMaxVoice] 导入音色失败：", e && e.message);
    return fail(req, res, 3, "DB_ERROR", "导入音色失败。");
  }
}

async function handleDeleteVoice(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) return;
  const body = req.body || {};
  const voiceId = String(body.voiceId || body.id || req.query.voiceId || "").trim();
  if (!voiceId) return fail(req, res, 4, "INVALID_PARAM", "voiceId 不能为空");

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "MINIMAX_NOT_CONFIGURED",
      "服务端未配置 MiniMax API Key，请设置 MINIMAX_API_KEY。"
    );
  }

  try {
    const local = await findVoice(db, dbInfo, session.folderName, voiceId);
    if (!local) {
      return fail(req, res, 4, "VOICE_NOT_FOUND", "音色不存在或不属于当前账号。");
    }
    const upstream = await requestMiniMax(cfg, "POST", "/v1/delete_voice", {
      json: { voice_type: "voice_cloning", voice_id: voiceId },
      timeoutMs: 30000,
      retries: 1,
    });
    const failure = miniMaxFailure(upstream);
    if (failure) {
      return fail(
        req,
        res,
        failure.ret,
        failure.code,
        failure.message,
        { upstream: upstreamDetails(upstream) }
      );
    }
    await voiceCol(db, dbInfo).deleteOne({
      folderName: String(session.folderName),
      voiceId: voiceId,
    });
    return ok(req, res, { voiceId: voiceId, deleted: true });
  } catch (e) {
    console.error("[miniMaxVoice] 删除音色失败：", e && e.message);
    return fail(req, res, 3, "MINIMAX_DELETE_FAILED", "删除音色失败。");
  }
}

async function handleTts(req, res, dbInfo, db) {
  const session = requireLogin(req, res);
  if (!session) return;

  const cfg = getConfig();
  if (!cfg.configured) {
    return fail(
      req,
      res,
      3,
      "MINIMAX_NOT_CONFIGURED",
      "服务端未配置 MiniMax API Key，请设置 MINIMAX_API_KEY。"
    );
  }

  const body = req.body || {};
  let text;
  let voiceId;
  let model;
  let format;
  let speed;
  let volume;
  let pitch;
  try {
    text = trimString(body.text !== undefined ? body.text : body.input, cfg.maxTextChars);
    if (!text) throw paramError("text 不能为空");
    if (billedChars(text) > cfg.maxTextChars * 2) {
      throw paramError(`text 不能超过 ${cfg.maxTextChars} 个字符`);
    }
    voiceId = String(body.voiceId || body.voice_id || "").trim();
    if (voiceId.indexOf("mm:") === 0) voiceId = voiceId.slice(3);
    if (!voiceId) throw paramError("voiceId 不能为空");
    if (!/^[A-Za-z0-9 _().\-]{1,256}$/.test(voiceId)) {
      throw paramError("voiceId 格式不正确");
    }
    model = String(body.model || cfg.defaultModel).trim();
    if (cfg.models.indexOf(model) === -1) {
      throw paramError(`model 只支持 ${cfg.models.join(" / ")}`);
    }
    format = String(body.format || "mp3").trim().toLowerCase();
    if (!FORMAT_MIME[format]) throw paramError("format 只支持 mp3 / wav / flac");
    speed = toNumber(body.speed, "speed", 0.5, 2);
    volume = toNumber(body.volume, "volume", 0.1, 10);
    pitch = toNumber(body.pitch, "pitch", -12, 12);
  } catch (e) {
    return fail(req, res, 4, e.code || "INVALID_PARAM", e.message);
  }

  const payload = {
    model: model,
    text: text,
    stream: false,
    voice_setting: {
      voice_id: voiceId,
      speed: speed === undefined ? 1 : speed,
      vol: volume === undefined ? 1 : volume,
      pitch: pitch === undefined ? 0 : pitch,
    },
    audio_setting: {
      sample_rate: 32000,
      bitrate: 128000,
      format: format,
      channel: 1,
    },
    output_format: "hex",
  };

  const upstream = await requestMiniMax(cfg, "POST", "/v1/t2a_v2", {
    json: payload,
    timeoutMs: 120000,
  });
  const failure = miniMaxFailure(upstream);
  if (failure) {
    console.warn(
      "[miniMaxVoice] tts 上游失败：",
      upstream.status,
      failure.code,
      upstreamMessage(upstream)
    );
    return fail(
      req,
      res,
      failure.ret,
      failure.code,
      failure.message,
      { upstream: upstreamDetails(upstream) }
    );
  }

  const json = upstream.json || {};
  const hex = json.data && json.data.audio;
  if (typeof hex !== "string" || !hex.trim()) {
    return fail(req, res, 3, "MINIMAX_EMPTY_AUDIO", "MiniMax 没有返回音频数据。");
  }
  let buffer;
  try {
    buffer = Buffer.from(hex.trim(), "hex");
  } catch (e) {
    return fail(req, res, 3, "MINIMAX_BAD_AUDIO", "MiniMax 返回的音频格式无法解析。");
  }
  if (!buffer.length) {
    return fail(req, res, 3, "MINIMAX_EMPTY_AUDIO", "MiniMax 没有返回音频数据。");
  }

  const extra = json.extra_info || {};
  const durationMs = Number(extra.audio_length) || 0;
  const mime = FORMAT_MIME[format] || "audio/mpeg";
  return ok(req, res, {
    audio: "data:" + mime + ";base64," + buffer.toString("base64"),
    mime: mime,
    bytes: buffer.length,
    format: format,
    model: model,
    voiceId: voiceId,
    durationMs: durationMs,
    characters: billedChars(text),
    priceCny: Math.round((billedChars(text) / 10000) * ttsPrice(cfg, model) * 1e6) / 1e6,
  });
}

async function handleDiagnose(req, res) {
  const session = requireLogin(req, res);
  if (!session) return;
  const cfg = getConfig();
  if (!cfg.configured) {
    return ok(req, res, { configured: false, enabled: false });
  }

  const started = Date.now();
  const upstream = await requestMiniMax(cfg, "POST", "/v1/get_voice", {
    json: { voice_type: "all" },
    timeoutMs: 20000,
    retries: 1,
  });
  const failure = miniMaxFailure(upstream);
  const json = upstream.json || {};
  const system = Array.isArray(json.system_voice) ? json.system_voice : [];
  const cloning = Array.isArray(json.voice_cloning) ? json.voice_cloning : [];
  const generation = Array.isArray(json.voice_generation)
    ? json.voice_generation
    : [];
  const items = cloning.concat(generation);

  let ttsResult = null;
  if (toBool(req.query.tts || req.body.tts, false)) {
    const tts = await requestMiniMax(cfg, "POST", "/v1/t2a_v2", {
      json: {
        model: cfg.defaultModel,
        text: "测试",
        stream: false,
        voice_setting: { voice_id: cfg.defaultVoice, speed: 1, vol: 1, pitch: 0 },
        audio_setting: { sample_rate: 32000, bitrate: 128000, format: "mp3", channel: 1 },
        output_format: "hex",
      },
      timeoutMs: 60000,
    });
    const ttsFailure = miniMaxFailure(tts);
    const hex = tts.json && tts.json.data && tts.json.data.audio;
    ttsResult = {
      ok: !ttsFailure,
      status: Number(tts.status) || 0,
      bytes: typeof hex === "string" ? Math.floor(hex.length / 2) : 0,
      error: ttsFailure,
    };
  }

  return ok(req, res, {
    configured: true,
    enabled: true,
    baseUrl: cfg.baseUrl,
    defaultModel: cfg.defaultModel,
    defaultVoice: cfg.defaultVoice,
    ok: !failure,
    status: Number(upstream.status) || 0,
    elapsedMs: Date.now() - started,
    itemCount: items.length,
    counts: {
      system: system.length,
      cloning: cloning.length,
      generation: generation.length,
    },
    error: failure,
    tts: ttsResult,
  });
}

function handleError(req, res, error) {
  console.error(
    "[miniMaxVoice] 内部错误：",
    (error && error.stack) || (error && error.message) || error
  );
  if (res.headersSent || res.writableEnded) return;
  return fail(req, res, 3, "MINIMAX_INTERNAL", "MiniMax 服务内部错误，请稍后重试。");
}

module.exports = {
  handleConfig,
  handleCloneVoice,
  handleListVoices,
  handleImportVoice,
  handleDeleteVoice,
  handleTts,
  handleDiagnose,
  handleError,
  __test__: {
    getConfig,
    billedChars,
    ttsPrice,
    generateVoiceId,
    miniMaxFailure,
    requestMiniMax,
    normalizeVoice,
  },
};
