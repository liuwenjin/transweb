// custom/GoogleLoginTool.js —— Google 邮箱登录统一实现（Google Identity Services）
//
// 设计参考 custom/WxLoginTool.js：
//   - interface/googleLogin.js 只注册路由（/googleLogin/*），本文件承担全部业务逻辑；
//   - 前端通过 Google Identity Services 拿到 ID Token（JWT），服务端用 Google 官方
//     JWKS 公钥验签，再校验 issuer / audience / 有效期 / email_verified；
//   - 账号以邮箱（account）为唯一键：邮箱与 /user/check 邮箱验证码登录保持一致
//     （/user/check 首次登录也使用 account=email、同一个 folderName 哈希规则）；
//   - 已有同邮箱账号直接登录；首次 Google 登录自动建号（邮箱账号初始赠送积分为 0）；
//   - 仅在 Google 明确返回 email_verified=true 时才签发 token。
//
// 环境变量见 .env.example / README.md：
//   GOOGLE_LOGIN_ENABLED / GOOGLE_CLIENT_ID / GOOGLE_LOGIN_AUTO_SELECT
//   GOOGLE_LOGIN_HOSTED_DOMAIN / GOOGLE_LOGIN_MOCK / GOOGLE_LOGIN_CERTS_URL

const crypto = require("crypto");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const mmh3 = require("murmurhash3js");

const env = require("./env.js");
const WebTool = require("./WebTool.js");
const ConfigObject = require("./ConfigObject.js");
const { configFile } = require("./configFile.js");

const BINDING_COLLECTION = "googleBinding";
const ACCOUNT_COLLECTION = "account";
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

let commonData = {};
try {
  commonData = new ConfigObject(configFile("common.js")).data || {};
} catch (e) {
  commonData = {};
}

class GoogleError extends Error {
  constructor(code, message, data) {
    super(message || code);
    this.code = code;
    this.data = data || {};
  }
}

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

function getConfig() {
  const clientId = String(env.opt("GOOGLE_CLIENT_ID") || "").trim();
  const enabledFlag = env.opt("GOOGLE_LOGIN_ENABLED");
  const enabled = enabledFlag === "0" ? false : Boolean(clientId);
  const hostedDomain = String(env.opt("GOOGLE_LOGIN_HOSTED_DOMAIN") || "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "");
  return {
    clientId: clientId,
    enabled: enabled,
    // 是否在登录弹窗里展示 Google 入口。默认 0（隐藏整个 Google 区块，不加载
    // GSI、不弹 One Tap）；需要展示时显式设 GOOGLE_LOGIN_UI_ENABLED=1。
    uiEnabled: parseBool(env.opt("GOOGLE_LOGIN_UI_ENABLED")),
    autoSelect: env.opt("GOOGLE_LOGIN_AUTO_SELECT") !== "0",
    hostedDomain: hostedDomain,
    mock:
      env.opt("GOOGLE_LOGIN_MOCK") === "1" &&
      process.env.NODE_ENV !== "production",
  };
}

function certsUrl() {
  return (
    String(env.opt("GOOGLE_LOGIN_CERTS_URL") || "").trim() || DEFAULT_CERTS_URL
  );
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function ok(req, res, data, message) {
  return WebTool.requestTool.sendData(
    { ret: 0, data: data || {}, message: message || "ok" },
    req,
    res
  );
}

function fail(req, res, code, message, data) {
  return WebTool.requestTool.sendData(
    {
      ret: 1,
      code: code,
      message: message || code,
      data: data || {},
    },
    req,
    res
  );
}

function input(req, key) {
  try {
    if (req.body && req.body[key] !== undefined) return req.body[key];
  } catch (e) { }
  try {
    if (req.query && req.query[key] !== undefined) return req.query[key];
  } catch (e) { }
  return undefined;
}

function cleanString(value, maxLen) {
  let str = typeof value === "string" ? value.trim() : "";
  if (maxLen && str.length > maxLen) str = str.slice(0, maxLen);
  return str;
}

function parseBool(v) {
  return v === true || v === 1 || v === "1" || v === "true" || v === "on";
}

function normalizeEmail(raw) {
  return cleanString(raw, 254).toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || ""));
}

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clientIp(req) {
  let ip =
    (req.headers &&
      (req.headers["x-forwarded-for"] ||
        req.headers["x-real-ip"] ||
        req.headers["cf-connecting-ip"])) ||
    (req.connection && req.connection.remoteAddress) ||
    (req.socket && req.socket.remoteAddress) ||
    "";
  return String(ip).split(",")[0].trim();
}

const buckets = new Map();

function allow(key, limit, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start >= windowMs) {
    b = { start: now, count: 0 };
    buckets.set(key, b);
  }
  b.count += 1;
  if (buckets.size > 2000) {
    buckets.forEach(function (v, k) {
      if (now - v.start >= windowMs) buckets.delete(k);
    });
  }
  return {
    ok: b.count <= limit,
    retryAfter: Math.max(1, Math.ceil((b.start + windowMs - now) / 1000)),
  };
}

function base64url(buf) {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64url(str) {
  let s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Buffer.from(s, "base64");
}

function decodeJwtPart(part) {
  try {
    return JSON.parse(fromBase64url(part).toString("utf8"));
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Google ID Token 验签
// ---------------------------------------------------------------------------

let keyCache = { keys: [], expiresAt: 0 };
let keyFetchPromise = null;
let bundledKeysCache = null;

// 生产服务器可能无法直连 www.googleapis.com（本机实测直连会超时），因此内置一份
// Google 公钥快照，优先用快照验签；快照里找不到 token 的 kid 时才访问远端刷新。
// Google 轮换密钥后执行 `node scripts/updateGoogleJwks.js` 重新生成快照。
function loadBundledGoogleKeys() {
  if (bundledKeysCache !== null) return bundledKeysCache;
  try {
    const file = path.join(__dirname, "googleJwks.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(raw)) bundledKeysCache = raw;
    else if (raw && Array.isArray(raw.keys)) bundledKeysCache = raw.keys;
    else bundledKeysCache = [];
  } catch (e) {
    bundledKeysCache = [];
    console.warn("[googlelogin] 内置 Google JWKS 读取失败：", e && e.message);
  }
  return bundledKeysCache;
}

function getDefaultGoogleKeys(force) {
  if (!force) {
    const bundled = loadBundledGoogleKeys();
    const cached =
      keyCache &&
      keyCache.keys &&
      Date.now() < keyCache.expiresAt
        ? keyCache.keys
        : [];
    const merged = [];
    const seen = {};
    bundled.concat(cached).forEach(function (k) {
      const id = (k && (k.kid || k.n)) || "";
      if (!id || seen[id]) return;
      seen[id] = true;
      merged.push(k);
    });
    if (merged.length) return Promise.resolve(merged);
  }
  return fetchGoogleKeys(force);
}

function parseCacheMaxAge(header) {
  const m = /(?:^|,)\s*max-age\s*=\s*(\d+)/i.exec(String(header || ""));
  if (m) return Math.max(60, Number(m[1]));
  return 3600;
}

function fetchGoogleKeys(force) {
  const now = Date.now();
  if (!force && keyCache.keys.length && now < keyCache.expiresAt) {
    return Promise.resolve(keyCache.keys);
  }
  if (keyFetchPromise) return keyFetchPromise;
  keyFetchPromise = axios
    .get(certsUrl(), { timeout: 8000, headers: { Accept: "application/json" } })
    .then(function (res) {
      const keys = res && res.data && res.data.keys;
      if (!Array.isArray(keys) || !keys.length) {
        throw new GoogleError(
          "GOOGLE_CERTS_ERROR",
          "Google 公钥服务暂时不可用"
        );
      }
      keyCache = {
        keys: keys,
        expiresAt:
          Date.now() +
          parseCacheMaxAge(res.headers && res.headers["cache-control"]) * 1000,
      };
      return keys;
    })
    .catch(function (e) {
      if (e instanceof GoogleError) throw e;
      console.warn(
        "[googlelogin] 获取 Google 公钥失败：",
        (e && e.message) || e,
        "（内置快照仅覆盖已有 kid；密钥轮换请执行 scripts/updateGoogleJwks.js）"
      );
      throw new GoogleError("GOOGLE_CERTS_ERROR", "Google 公钥服务暂时不可用");
    })
    .finally(function () {
      keyFetchPromise = null;
    });
  return keyFetchPromise;
}

function verifyIdTokenWithKeys(token, cfg, keys) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证格式无效");
  }
  const header = decodeJwtPart(parts[0]);
  if (!header || header.alg !== "RS256") {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证签名算法无效");
  }
  const list = Array.isArray(keys) ? keys : [];
  const candidates = list.filter(function (k) {
    return k && (!header.kid || k.kid === header.kid);
  });
  if (!candidates.length) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证公钥不匹配");
  }

  let verified = false;
  for (let i = 0; i < candidates.length; i++) {
    try {
      const jwk = candidates[i];
      const pubKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
      const verifier = crypto.createVerify("RSA-SHA256");
      verifier.update(parts[0] + "." + parts[1]);
      verifier.end();
      if (verifier.verify(pubKey, fromBase64url(parts[2]))) {
        verified = true;
        break;
      }
    } catch (e) {
      // 尝试下一把密钥
    }
  }
  if (!verified) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证验签失败");
  }

  const payload = decodeJwtPart(parts[1]);
  if (!payload) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证内容无效");
  }
  if (GOOGLE_ISSUERS.indexOf(payload.iss) === -1) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证签发者无效");
  }
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!cfg || !cfg.clientId || aud.indexOf(cfg.clientId) === -1) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证受众不匹配");
  }
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || now >= Number(payload.exp)) {
    throw new GoogleError("GOOGLE_TOKEN_EXPIRED", "Google 登录凭证已过期");
  }
  if (payload.nbf && now + 60 < Number(payload.nbf)) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证尚未生效");
  }
  if (payload.iat && Number(payload.iat) > now + 300) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证时间无效");
  }
  if (!payload.sub || !payload.email) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证缺少账号信息");
  }
  const emailVerified =
    payload.email_verified === true || payload.email_verified === "true";
  if (!emailVerified) {
    throw new GoogleError(
      "GOOGLE_EMAIL_UNVERIFIED",
      "该 Google 邮箱尚未验证，无法登录"
    );
  }
  const email = normalizeEmail(payload.email);
  if (!isValidEmail(email)) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证邮箱无效");
  }
  if (cfg.hostedDomain && email.split("@").pop() !== cfg.hostedDomain) {
    throw new GoogleError(
      "GOOGLE_DOMAIN_NOT_ALLOWED",
      "该 Google 邮箱不在允许的域名内"
    );
  }
  return payload;
}

async function verifyGoogleIdToken(token, cfg, keysProvider) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证格式无效");
  }
  const header = decodeJwtPart(parts[0]);
  if (!header || header.alg !== "RS256") {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证签名算法无效");
  }

  const getKeys = keysProvider || getDefaultGoogleKeys;
  let keys = await getKeys(false);
  let matched = Array.isArray(keys)
    ? keys.filter(function (k) {
      return k && (!header.kid || k.kid === header.kid);
    })
    : [];
  if (!matched.length) {
    keys = await getKeys(true);
    matched = Array.isArray(keys)
      ? keys.filter(function (k) {
        return k && k.kid === header.kid;
      })
      : [];
  }
  if (!matched.length) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证公钥不匹配");
  }
  return verifyIdTokenWithKeys(token, cfg, matched);
}

function isMockRequest(req, cfg) {
  if (!cfg || !cfg.mock) return false;
  return parseBool(input(req, "mock"));
}

function buildMockProfile(req) {
  const email = normalizeEmail(
    input(req, "mockEmail") || "google-demo@example.com"
  );
  if (!isValidEmail(email)) {
    throw new GoogleError("GOOGLE_TOKEN_INVALID", "Google 登录凭证格式无效");
  }
  const displayName =
    cleanString(input(req, "mockName"), 64) || email.split("@")[0];
  return {
    sub: cleanString(input(req, "mockSub"), 128) || "mock-" + email,
    email: email,
    email_verified: true,
    name: displayName,
    picture: "",
  };
}

// ---------------------------------------------------------------------------
// Mongo 账号 / Google 绑定
// ---------------------------------------------------------------------------

function dbOf(db, dbInfo) {
  return db.db(dbInfo.database);
}

function colOf(db, dbInfo, name) {
  return dbOf(db, dbInfo).collection(name);
}

let indexesEnsured = false;

async function ensureIndexes(db, dbInfo) {
  if (indexesEnsured) return;
  indexesEnsured = true;
  try {
    const bindings = colOf(db, dbInfo, BINDING_COLLECTION);
    await bindings.createIndex({ sub: 1 }, { unique: true, background: true });
    await bindings.createIndex({ email: 1 }, { background: true });
    await bindings.createIndex({ folderName: 1 }, { background: true });
    const accounts = colOf(db, dbInfo, ACCOUNT_COLLECTION);
    await accounts.createIndex({ account: 1 }, { background: true });
  } catch (e) {
    console.warn("[googlelogin] 索引创建失败：", e && e.message);
  }
}

async function findAccountByEmail(db, dbInfo, email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const accounts = colOf(db, dbInfo, ACCOUNT_COLLECTION);
  const candidates = Array.from(new Set([normalized, String(email || "").trim()]));
  let account = await accounts.findOne({
    account: { $in: candidates.filter(Boolean) },
  });
  if (account) return account;
  // 兼容历史上大小写混合录入的邮箱账号
  return accounts.findOne({
    account: new RegExp("^" + escapeRegex(normalized) + "$", "i"),
  });
}

async function findAccountByFolderName(db, dbInfo, folderName) {
  if (folderName === undefined || folderName === null || folderName === "") {
    return null;
  }
  const arr = [String(folderName)];
  const n = Number(folderName);
  if (Number.isFinite(n)) arr.push(n);
  return colOf(db, dbInfo, ACCOUNT_COLLECTION).findOne({
    folderName: { $in: arr },
  });
}

function initPersonalData(folderName) {
  try {
    const root = path.resolve(
      __dirname,
      "../static/bucket/personal/" + folderName
    );
    if (fs.existsSync(root)) return;
    fs.mkdirSync(root);
    ["app", "layout", "document", "other", "webApps"].forEach(function (name) {
      fs.mkdirSync(path.join(root, name));
    });
  } catch (e) {
    console.warn("[googlelogin] 初始化个人目录失败：", e && e.message);
  }
}

// 建号字段与 interface/test.js 的 /user/check（验证码邮箱登录）保持一致：
// account=email、folderName=hash(email+powerAdmin)。邮箱账号初始 tokenLimit=0，
// 不再写首登赠送积分记录。
async function ensureAccountByEmail(db, dbInfo, email, meta, profile) {
  const accounts = colOf(db, dbInfo, ACCOUNT_COLLECTION);
  let account = await findAccountByEmail(db, dbInfo, email);
  if (account) return { account: account, isNew: false };

  const now = Date.now();
  const folderName = mmh3.x86.hash32(
    String(email) + String(commonData.powerAdmin || "")
  );
  const displayName =
    (profile && profile.name) ||
    String(email).split("@")[0] ||
    "Google 用户";
  const doc = {
    account: email,
    email: email,
    emailVerifiedAt: now,
    googleSub: (profile && profile.sub) || "",
    password: "",
    folderName: folderName,
    tokenUsed: 0,
    // 邮箱账号初始化赠送积分为 0（手机号账号仍按 commonData.initPoints）。
    tokenLimit: 0,
    impactIndex: 0,
    time: now,
    rootAccount: (meta && meta.rootAccount) || "",
    root: (meta && meta.root) || "",
    role:
      commonData.adminAccount &&
      String(commonData.adminAccount).toLowerCase() === String(email).toLowerCase()
        ? "['partner']"
        : "[]",
    documentId: (meta && meta.documentId) || "",
    name: displayName,
    name_zh: displayName,
    name_en: displayName,
  };
  if (profile && profile.picture) doc.image = String(profile.picture);

  try {
    await accounts.insertOne(doc);
  } catch (e) {
    if (e && e.code === 11000) {
      account = await findAccountByEmail(db, dbInfo, email);
      if (account) return { account: account, isNew: false };
    }
    throw e;
  }
  return { account: doc, isNew: true };
}

async function markEmailVerified(db, dbInfo, account, email, profile) {
  const now = Date.now();
  const set = {
    email: email,
    emailVerifiedAt: account.emailVerifiedAt || now,
    googleSub: (profile && profile.sub) || account.googleSub || "",
  };
  if (!account.image && profile && profile.picture) {
    set.image = String(profile.picture);
  }
  if (!account.name && profile && profile.name) {
    // 历史邮箱验证码账号没有昵称时，用 Google 返回的名字补上，避免用户区显示匿名。
    set.name = String(profile.name);
    set.name_zh = String(profile.name);
    set.name_en = String(profile.name);
  }
  try {
    await colOf(db, dbInfo, ACCOUNT_COLLECTION).updateOne(
      { _id: account._id },
      { $set: set }
    );
  } catch (e) {
    console.warn("[googlelogin] 更新邮箱验证标记失败：", e && e.message);
  }
  Object.assign(account, set);
  return account;
}

function recordFirstLoginBonus(db, account) {
  initPersonalData(account.folderName);
  return new Promise(function (resolve) {
    try {
      WebTool.objectTool.recordDeal(
        db,
        {
          name: "第一次登录，获赠积分",
          value: account.tokenLimit,
          documentId: account.documentId || "",
          folderName: account.folderName,
          type: "income",
        },
        function () {
          resolve(true);
        }
      );
    } catch (e) {
      console.warn("[googlelogin] 首登积分记录失败：", e && e.message);
      resolve(false);
    }
  });
}

async function findBinding(db, dbInfo, sub, email) {
  const bindings = colOf(db, dbInfo, BINDING_COLLECTION);
  let binding = await bindings.findOne({ sub: String(sub) });
  if (binding) return binding;
  if (email) return bindings.findOne({ email: normalizeEmail(email) });
  return null;
}

async function upsertBinding(db, dbInfo, sub, email, account, profile) {
  const now = Date.now();
  const set = {
    sub: String(sub),
    email: normalizeEmail(email),
    folderName: String(account.folderName),
    name: (profile && profile.name) || "",
    picture: (profile && profile.picture) || "",
    lastLoginAt: now,
    status: "active",
  };
  try {
    await colOf(db, dbInfo, BINDING_COLLECTION).updateOne(
      { sub: String(sub) },
      { $set: set, $setOnInsert: { createdAt: now } },
      { upsert: true }
    );
  } catch (e) {
    console.warn("[googlelogin] 更新 Google 绑定失败：", e && e.message);
  }
}

// ---------------------------------------------------------------------------
// 登录态（复用现有 logined.js → transweb-token 体系）
// ---------------------------------------------------------------------------

function issueLoginToken(account) {
  if (!account || !account.emailVerifiedAt) {
    throw new GoogleError(
      "GOOGLE_EMAIL_UNVERIFIED",
      "邮箱未验证，无法完成登录"
    );
  }
  const logined = new ConfigObject(configFile("logined.js"));
  logined.data = logined.data || {};
  const now = Date.now();
  const token =
    "t_" +
    mmh3.x86.hash32(
      String(account.account) +
        "@google:" +
        now +
        ":" +
        crypto.randomBytes(8).toString("hex"),
      31
    );
  logined.data[token] = {
    account: account.account,
    folderName: account.folderName,
    tokenLimit: account.tokenLimit,
    tokenUsed: account.tokenUsed,
    subscription: account.subscription || 0,
    vipTimeout: now > (account.subscription || 0),
    logined: true,
    name: account.name,
    image: account.image,
    role: account.role,
    introduce: account.introduce,
    timeout: now + TOKEN_TTL_MS,
  };
  logined.save();
  return token;
}

function maskEmail(email) {
  const str = String(email || "");
  const at = str.indexOf("@");
  if (at <= 0) return str;
  const local = str.slice(0, at);
  const domain = str.slice(at + 1);
  const head = local.slice(0, Math.min(2, local.length));
  return head + "***@" + domain;
}

function buildLoginPayload(account, token) {
  const now = Date.now();
  return {
    token: token,
    logined: true,
    account: account.account,
    email: account.email || account.account,
    emailMasked: maskEmail(account.email || account.account),
    folderName: String(account.folderName),
    name: account.name,
    name_zh: account.name_zh,
    name_en: account.name_en,
    image: account.image,
    role: account.role,
    tokenLimit: account.tokenLimit,
    tokenUsed: account.tokenUsed,
    subscription: account.subscription || 0,
    vipTimeout: now > (account.subscription || 0),
    loginProvider: "google",
  };
}

function applyReqSession(req, account, token) {
  try {
    const now = Date.now();
    req.session.data = {
      account: account.account,
      folderName: String(account.folderName),
      token: token,
      tokenLimit: account.tokenLimit,
      tokenUsed: account.tokenUsed,
      subscription: account.subscription || 0,
      vipTimeout: now > (account.subscription || 0),
      logined: true,
      name: account.name,
      image: account.image,
      role: account.role,
      introduce: account.introduce,
      _googleLogin: true,
    };
  } catch (e) {
    console.warn("[googlelogin] 写入 session 失败：", e && e.message);
  }
}

function metaFrom(req) {
  return {
    rootAccount: cleanString(input(req, "rootAccount"), 64),
    root: cleanString(input(req, "root"), 64),
    documentId: cleanString(input(req, "documentId"), 128),
  };
}

// ---------------------------------------------------------------------------
// 路由处理（interface/googleLogin.js 直接引用）
// ---------------------------------------------------------------------------

async function handleConfig(req, res) {
  const cfg = getConfig();
  return ok(req, res, {
    // enabled 只控制登录弹窗的 UI / 自动登录；隐藏 UI 不影响 /googleLogin/googleLogin
    // 这个登录接口本身（仍可用 credential 直接调用）。
    enabled: Boolean(cfg.enabled && cfg.clientId && cfg.uiEnabled),
    uiEnabled: cfg.uiEnabled,
    clientId: cfg.clientId,
    autoSelect: cfg.autoSelect,
    hostedDomain: cfg.hostedDomain,
    mock: cfg.mock,
  });
}

async function handleLogin(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "GOOGLE_DISABLED", "Google 登录暂未开放");
  }
  const rate = allow("login:" + clientIp(req), 30, 60 * 1000);
  if (!rate.ok) {
    return fail(req, res, "GOOGLE_RATE_LIMIT", "请求过于频繁，请稍后再试", {
      retryAfter: rate.retryAfter,
    });
  }

  try {
    let profile = null;
    if (isMockRequest(req, cfg)) {
      profile = buildMockProfile(req);
    } else {
      const credential = input(req, "credential") || input(req, "idToken");
      if (!credential || typeof credential !== "string") {
        return fail(req, res, "GOOGLE_TOKEN_INVALID", "缺少 Google 登录凭证");
      }
      profile = await verifyGoogleIdToken(credential, cfg);
    }

    const email = normalizeEmail(profile.email);
    if (!email || !isValidEmail(email)) {
      return fail(req, res, "GOOGLE_TOKEN_INVALID", "Google 登录邮箱无效");
    }
    if (cfg.hostedDomain && email.split("@").pop() !== cfg.hostedDomain) {
      return fail(
        req,
        res,
        "GOOGLE_DOMAIN_NOT_ALLOWED",
        "该 Google 邮箱不在允许的域名内"
      );
    }

    await ensureIndexes(db, dbInfo);
    const ensured = await ensureAccountByEmail(db, dbInfo, email, metaFrom(req), profile);
    const account = await markEmailVerified(
      db,
      dbInfo,
      ensured.account,
      email,
      profile
    );
    initPersonalData(account.folderName);
    // 邮箱账号初始赠送积分为 0，不再记录“第一次登录，获赠积分”。
    if (ensured.isNew && account.tokenLimit > 0) {
      await recordFirstLoginBonus(db, account);
    }
    await upsertBinding(
      db,
      dbInfo,
      profile.sub,
      email,
      account,
      profile
    );

    const token = issueLoginToken(account);
    applyReqSession(req, account, token);
    return ok(req, res, {
      login: buildLoginPayload(account, token),
      isNew: ensured.isNew,
      provider: "google",
    });
  } catch (e) {
    if (e instanceof GoogleError) {
      return fail(req, res, e.code, e.message, e.data);
    }
    console.error("[googlelogin] Google 登录失败：", e && e.message);
    return fail(req, res, "GOOGLE_SERVER_ERROR", "登录失败，请稍后重试");
  }
}

module.exports = {
  handleConfig: handleConfig,
  handleLogin: handleLogin,

  // 便于测试 / 调试
  getConfig: getConfig,
  normalizeEmail: normalizeEmail,
  isValidEmail: isValidEmail,
  verifyIdTokenWithKeys: verifyIdTokenWithKeys,
  verifyGoogleIdToken: verifyGoogleIdToken,
  loadBundledGoogleKeys: loadBundledGoogleKeys,
  issueLoginToken: issueLoginToken,
  maskEmail: maskEmail,
  GoogleError: GoogleError,
};
