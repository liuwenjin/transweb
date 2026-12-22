// custom/WxLoginTool.js —— 微信登录（移动端一键 / PC 扫码）统一实现
//
// 设计参考 custom/ApiKeyTool.js：
//   - interface/wxLogin.js 只注册路由（/wxLogin/*），本文件承担全部业务逻辑；
//   - 账号仍然以“手机号”为唯一登录账号；微信 openid/unionid 只作为身份凭据；
//   - 只有手机号验证通过并写入 wechatBinding 后才会签发 token；
//   - 默认 mode=self：二维码指向 /wxAuth.html，手机完成公众号网页授权后再绑定手机号/确认，
//     PC 轮询并通过 /wxLogin/wxQrExchange 换取 token，不依赖开放平台网站应用，
//     也不依赖公众号服务器配置/事件回调。
//
// 环境变量见 .env.example / README.md：
//   WX_LOGIN_ENABLED / WX_LOGIN_MODE / WX_LOGIN_SCOPE / WX_LOGIN_QR_TTL ...
//   WX_MP_APP_ID / WX_MP_APP_SECRET（缺省回退 WX_PAY_APP_ID / WX_PAY_APP_SECRET）
//   WX_LOGIN_MOCK（仅非 production 生效）

let crypto = require("crypto");
let axios = require("axios");
let https = require("https");
let querystring = require("querystring");
let fs = require("fs");
let path = require("path");
let mmh3 = require("murmurhash3js");

let env = require("./env.js");
let WebTool = require("./WebTool.js");
let ConfigObject = require("./ConfigObject.js");
let { configFile } = require("./configFile.js");

const SESSION_COLLECTION = "wxLoginSession";
const BINDING_COLLECTION = "wechatBinding";
const ACCOUNT_COLLECTION = "account";

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

let commonData = {};
try {
  commonData = new ConfigObject(configFile("common.js")).data || {};
} catch (e) {
  commonData = {};
}

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

let cachedConfig = null;

function numEnv(key, fallback) {
  const n = Number(env.opt(key));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function getConfig(force) {
  if (cachedConfig && !force) return cachedConfig;

  const appId = env.opt("WX_MP_APP_ID") || env.opt("WX_PAY_APP_ID");
  const appSecret =
    env.opt("WX_MP_APP_SECRET") || env.opt("WX_PAY_APP_SECRET");
  const enabledFlag = env.opt("WX_LOGIN_ENABLED");
  const enabled =
    enabledFlag === "0" ? false : Boolean(appId && appSecret);

  cachedConfig = {
    appId,
    appSecret,
    enabled,
    mode: (env.opt("WX_LOGIN_MODE") || "self").toLowerCase(),
    scope:
      (env.opt("WX_LOGIN_SCOPE") || "base").toLowerCase() === "userinfo"
        ? "snsapi_userinfo"
        : "snsapi_base",
    qrTtl: numEnv("WX_LOGIN_QR_TTL", 600),
    stateTtl: numEnv("WX_LOGIN_STATE_TTL", 600),
    smsTtl: numEnv("WX_LOGIN_SMS_TTL", 600),
    pcConfirm: env.opt("WX_LOGIN_PC_CONFIRM") !== "0",
    mock:
      env.opt("WX_LOGIN_MOCK") === "1" &&
      process.env.NODE_ENV !== "production",
  };
  if (cachedConfig.mock) {
    console.warn(
      "[wxlogin] WX_LOGIN_MOCK 已启用：将使用模拟微信身份和固定验证码，仅限开发/测试环境！"
    );
  }
  return cachedConfig;
}

function resetConfig() {
  cachedConfig = null;
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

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

function randomToken(bytes) {
  return base64url(crypto.randomBytes(bytes || 24));
}

function secret() {
  return (
    env.opt("WX_LOGIN_STATE_SECRET") ||
    env.opt("SESSION_SECRET") ||
    "wx-login-dev-secret"
  );
}

function hashToken(raw) {
  return crypto
    .createHash("sha256")
    .update(secret() + ":" + String(raw))
    .digest("hex");
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function signState(payload) {
  const body = base64url(Buffer.from(JSON.stringify(payload), "utf8"));
  const sig = base64url(
    crypto.createHmac("sha256", secret()).update(body).digest()
  );
  return body + "." + sig;
}

function verifyState(raw, ttlSec) {
  if (typeof raw !== "string" || raw.indexOf(".") === -1) {
    return { ok: false, reason: "invalid" };
  }
  const idx = raw.indexOf(".");
  const body = raw.slice(0, idx);
  const sig = raw.slice(idx + 1);
  if (!body || !sig) return { ok: false, reason: "invalid" };

  const expect = crypto
    .createHmac("sha256", secret())
    .update(body)
    .digest();
  const got = fromBase64url(sig);
  if (
    got.length !== expect.length ||
    !crypto.timingSafeEqual(got, expect)
  ) {
    return { ok: false, reason: "invalid" };
  }

  let payload = null;
  try {
    payload = JSON.parse(fromBase64url(body).toString("utf8"));
  } catch (e) {
    return { ok: false, reason: "invalid" };
  }
  if (!payload || !payload.k || !payload.s || !payload.t) {
    return { ok: false, reason: "invalid" };
  }
  const ttl = (ttlSec || 600) * 1000;
  if (Date.now() - Number(payload.t) > ttl) {
    return { ok: false, reason: "expired", payload };
  }
  return { ok: true, payload };
}

function normalizePhone(raw) {
  let s = String(raw === undefined || raw === null ? "" : raw)
    .replace(/[\s\-()]/g, "")
    .trim();
  if (!s) return "";
  if (s.indexOf("+86") === 0) s = s.slice(3);
  else if (s.indexOf("86") === 0 && s.length > 11) s = s.slice(2);
  if (!/^1[3-9]\d{9}$/.test(s)) return "";
  return s;
}

function maskPhone(phone) {
  const s = String(phone || "");
  if (s.length < 7) return s;
  return s.slice(0, 3) + "****" + s.slice(-4);
}

function cleanString(value, maxLen) {
  if (typeof value !== "string") return "";
  const s = value.trim();
  return s.slice(0, maxLen || 200);
}

function clientIp(req) {
  let ip = "";
  try {
    ip = WebTool.requestTool.getClientIp(req) || "";
  } catch (e) {
    ip = "";
  }
  return String(ip).split(",")[0].trim() || "unknown";
}

function getRequestOrigin(req) {
  try {
    const origin = req.get("origin");
    if (origin) return String(origin).replace(/\/+$/, "");
  } catch (e) { }
  let proto = "https";
  let host = "";
  try {
    proto = String(
      req.get("x-forwarded-proto") || req.protocol || "https"
    )
      .split(",")[0]
      .trim();
    host = req.get("host") || "";
  } catch (e) { }
  if (!host) {
    try {
      host = (req.headers && req.headers.host) || "";
    } catch (e) {
      host = "";
    }
  }
  return host ? proto + "://" + host : "";
}

function allowedHosts() {
  const raw = env.opt("WX_LOGIN_RETURN_HOSTS");
  return String(raw || "")
    .split(",")
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
}

function isAllowedOrigin(origin, req) {
  if (!origin) return false;
  let u = null;
  try {
    u = new URL(origin);
  } catch (e) {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;

  const hosts = allowedHosts();
  if (hosts.length) {
    return hosts.indexOf(u.host) !== -1 || hosts.indexOf(u.hostname) !== -1;
  }
  let reqHost = "";
  try {
    reqHost = req.get("host") || "";
  } catch (e) { }
  if (!reqHost) reqHost = (req.headers && req.headers.host) || "";
  return !reqHost || u.host === reqHost;
}

function validateReturnUrl(raw, origin) {
  let u = null;
  try {
    u = new URL(String(raw || "/"), origin);
  } catch (e) {
    return "";
  }
  if (u.origin !== origin) return "";
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  if (u.username || u.password) return "";
  if (u.pathname === "/wxAuth.html") return "";
  if (u.toString().length > 2048) return "";
  ["code", "state", "wxlogin", "wxscan", "mock"].forEach(function (k) {
    u.searchParams.delete(k);
  });
  return u.toString();
}

function buildAuthUrl(origin, state, cfg) {
  const redirectUri = origin + "/wxAuth.html";
  const query = querystring.stringify({
    appid: cfg.appId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: cfg.scope,
    state: state,
    connect_redirect: "1",
  });
  return (
    "https://open.weixin.qq.com/connect/oauth2/authorize?" +
    query +
    "#wechat_redirect"
  );
}

// ---------------------------------------------------------------------------
// 轻量限流（单进程；多实例部署时由网关或 Mongo/Redis 承接）
// ---------------------------------------------------------------------------

const buckets = new Map();

function allow(key, limit, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now >= b.reset) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  if (buckets.size > 10000) {
    const first = buckets.keys().next().value;
    buckets.delete(first);
  }
  if (b.count <= limit) return { ok: true };
  return {
    ok: false,
    retryAfter: Math.max(1, Math.ceil((b.reset - now) / 1000)),
  };
}

// ---------------------------------------------------------------------------
// 响应封装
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

class WxError extends Error {
  constructor(code, message, data) {
    super(message || code);
    this.code = code;
    this.data = data || {};
  }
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

function parseBool(v) {
  return v === true || v === 1 || v === "1" || v === "true" || v === "on";
}

function isMockRequest(req, cfg) {
  if (!cfg.mock) return false;
  return parseBool(input(req, "mock"));
}

// ---------------------------------------------------------------------------
// 微信 API
// ---------------------------------------------------------------------------

async function oauthAccessToken(code, cfg) {
  let res = null;
  try {
    res = await axios.get(
      "https://api.weixin.qq.com/sns/oauth2/access_token",
      {
        params: {
          appid: cfg.appId,
          secret: cfg.appSecret,
          code: code,
          grant_type: "authorization_code",
        },
        timeout: 8000,
      }
    );
  } catch (e) {
    throw new WxError("WX_WECHAT_API_ERROR", "微信授权服务暂时不可用");
  }
  const d = res && res.data ? res.data : {};
  if (d.errcode) {
    if (d.errcode === 40029 || d.errcode === 40163) {
      throw new WxError("WX_CODE_INVALID", "微信授权码无效或已使用");
    }
    throw new WxError(
      "WX_WECHAT_API_ERROR",
      d.errmsg || "微信授权失败",
      { errcode: d.errcode }
    );
  }
  if (!d.openid) {
    throw new WxError("WX_WECHAT_API_ERROR", "微信未返回 openid");
  }
  return {
    appid: cfg.appId,
    openid: String(d.openid),
    unionid: d.unionid ? String(d.unionid) : "",
    accessToken: d.access_token || "",
  };
}

async function oauthUserInfo(accessToken, openid) {
  if (!accessToken || !openid) return {};
  try {
    const res = await axios.get("https://api.weixin.qq.com/sns/userinfo", {
      params: {
        access_token: accessToken,
        openid: openid,
        lang: "zh_CN",
      },
      timeout: 6000,
    });
    const d = res && res.data ? res.data : {};
    if (d.errcode || !d.nickname) return {};
    return {
      nickname: String(d.nickname).slice(0, 64),
      avatar: d.headimgurl ? String(d.headimgurl) : "",
    };
  } catch (e) {
    return {};
  }
}

// ---------------------------------------------------------------------------
// 短信
// ---------------------------------------------------------------------------

function sendSmsCode(mobile, code) {
  return new Promise(function (resolve, reject) {
    const key = env.opt("SEND_MESSAGE_API_KEY");
    if (!key) {
      reject(new WxError("WX_SMS_UNAVAILABLE", "短信服务未配置"));
      return;
    }
    const postData = querystring.stringify({
      mobile: mobile,
      message: "验证码:" + code + "【北京津度科技】",
    });
    const options = {
      host: "sms-api.luosimao.com",
      path: "/v1/send.json",
      method: "POST",
      auth: "api:" + key,
      agent: false,
      rejectUnauthorized: false,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(postData),
      },
    };
    const req = https.request(options, function (res) {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", function (chunk) {
        body += chunk;
      });
      res.on("end", function () {
        let d = null;
        try {
          d = JSON.parse(body);
        } catch (e) {
          d = null;
        }
        if (d && d.error === 0) {
          resolve(d);
        } else {
          reject(
            new WxError(
              "WX_SMS_SEND_FAILED",
              (d && (d.msg || d.error)) || "验证码发送失败",
              d || {}
            )
          );
        }
      });
    });
    req.on("error", function (e) {
      reject(new WxError("WX_SMS_SEND_FAILED", "验证码发送失败"));
    });
    req.write(postData);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// Mongo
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
    const sessions = colOf(db, dbInfo, SESSION_COLLECTION);
    await sessions.createIndex(
      { expireAt: 1 },
      { expireAfterSeconds: 0, background: true }
    );
    await sessions.createIndex({ bindTokenHash: 1 }, { background: true });
    await sessions.createIndex({ pollTokenHash: 1 }, { background: true });

    const bindings = colOf(db, dbInfo, BINDING_COLLECTION);
    await bindings.createIndex(
      { appid: 1, openid: 1 },
      { unique: true, background: true }
    );
    try {
      await bindings.createIndex(
        { unionid: 1 },
        { unique: true, sparse: true, background: true }
      );
    } catch (e) {
      console.warn(
        "[wxlogin] unionid 索引创建失败（可忽略，后续用代码去重）：",
        e && e.message
      );
    }
    try {
      await bindings.createIndex(
        { phone: 1 },
        {
          unique: true,
          partialFilterExpression: { status: "active" },
          background: true,
        }
      );
    } catch (e) {
      console.warn(
        "[wxlogin] binding.phone 唯一索引创建失败：",
        e && e.message
      );
    }

    const accounts = colOf(db, dbInfo, ACCOUNT_COLLECTION);
    await accounts.createIndex({ account: 1 }, { background: true });
    try {
      await accounts.createIndex(
        { phone: 1 },
        {
          unique: true,
          partialFilterExpression: { phone: { $type: "string" } },
          background: true,
        }
      );
    } catch (e) {
      console.warn(
        "[wxlogin] account.phone 唯一索引创建失败（历史数据可能重复）：",
        e && e.message
      );
    }
  } catch (e) {
    console.warn("[wxlogin] 索引创建失败：", e && e.message);
  }
}

async function newSession(db, dbInfo, doc, ttlSec) {
  await ensureIndexes(db, dbInfo);
  const now = Date.now();
  const row = Object.assign({}, doc, {
    createdAt: now,
    updatedAt: now,
    expireAt: new Date(now + (ttlSec || 600) * 1000),
  });
  delete row.sid;
  row._id = doc.sid;
  await colOf(db, dbInfo, SESSION_COLLECTION).insertOne(row);
  return row;
}

async function getSession(db, dbInfo, sid) {
  if (!sid) return null;
  return colOf(db, dbInfo, SESSION_COLLECTION).findOne({ _id: String(sid) });
}

async function updateSession(db, dbInfo, sid, set, unset) {
  const update = {};
  if (set && Object.keys(set).length) update.$set = set;
  if (unset && Object.keys(unset).length) update.$unset = unset;
  if (!update.$set && !update.$unset) return;
  await colOf(db, dbInfo, SESSION_COLLECTION).updateOne(
    { _id: String(sid) },
    update
  );
}

// ---------------------------------------------------------------------------
// 账号 / 绑定
// ---------------------------------------------------------------------------

function accountQuery(phone) {
  const numberPhone = Number(phone);
  const arr = [phone];
  if (Number.isFinite(numberPhone)) arr.push(numberPhone);
  return { account: { $in: arr } };
}

async function findAccountByPhone(db, dbInfo, phone) {
  if (!phone) return null;
  return colOf(db, dbInfo, ACCOUNT_COLLECTION).findOne(accountQuery(phone));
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

function defaultName(phone) {
  const suffix = String(phone || "").slice(-4);
  return suffix ? "微信用户" + suffix : "微信用户";
}

function initPersonalData(folderName) {
  try {
    const root = path.resolve(
      __dirname,
      "../static/bucket/personal/" + folderName
    );
    if (fs.existsSync(root)) return;
    fs.mkdirSync(root);
    ["app", "layout", "document", "other", "webApps"].forEach(
      function (name) {
        fs.mkdirSync(path.join(root, name));
      }
    );
  } catch (e) {
    console.warn("[wxlogin] 初始化个人目录失败：", e && e.message);
  }
}

// 注意：以下建号字段 / 首登赠送积分规则与 interface/test.js 的 /user/check
// 首次验证码登录分支保持一致；修改 initPoints、folderName 计算或个人目录结构时
// 两处必须同步，避免微信登录与短信登录创建出不同形态的账号。
async function ensureAccountByPhone(db, dbInfo, phone, meta, profile) {
  const accounts = colOf(db, dbInfo, ACCOUNT_COLLECTION);
  let account = await findAccountByPhone(db, dbInfo, phone);
  if (account) return { account: account, isNew: false };

  const now = Date.now();
  const folderName = mmh3.x86.hash32(
    String(phone) + String(commonData.powerAdmin || "")
  );
  const displayName =
    (profile && profile.nickname) || defaultName(phone);
  const doc = {
    account: phone,
    phone: phone,
    phoneVerifiedAt: now,
    password: "",
    folderName: folderName,
    tokenUsed: 0,
    tokenLimit: commonData.initPoints || 10000,
    impactIndex: 0,
    time: now,
    rootAccount: (meta && meta.rootAccount) || "",
    root: (meta && meta.root) || "",
    role:
      commonData.adminAccount &&
      String(commonData.adminAccount) === String(phone)
        ? "['partner']"
        : "[]",
    documentId: (meta && meta.documentId) || "",
    name: displayName,
    name_zh: displayName,
    name_en: displayName,
  };
  if (profile && profile.avatar) doc.image = profile.avatar;

  try {
    await accounts.insertOne(doc);
  } catch (e) {
    if (e && e.code === 11000) {
      account = await findAccountByPhone(db, dbInfo, phone);
      if (account) return { account: account, isNew: false };
    }
    throw e;
  }
  return { account: doc, isNew: true };
}

// 绑定/登录前确保账号带手机号验证标记；历史短信账号可能只有 account 字段。
async function markPhoneVerified(db, dbInfo, account, phone) {
  if (!account || !account._id) return account;
  const verifiedPhone = phone || account.phone || account.account;
  if (!verifiedPhone) return account;
  if (account.phoneVerifiedAt && account.phone) return account;
  const now = Date.now();
  const set = { phoneVerifiedAt: now, phone: String(verifiedPhone) };
  try {
    await colOf(db, dbInfo, ACCOUNT_COLLECTION).updateOne(
      { _id: account._id },
      { $set: set }
    );
  } catch (e) {
    console.warn("[wxlogin] 更新手机号验证标记失败：", e && e.message);
  }
  account.phoneVerifiedAt = now;
  account.phone = set.phone;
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
      console.warn("[wxlogin] 首登积分记录失败：", e && e.message);
      resolve(false);
    }
  });
}

async function findBinding(db, dbInfo, identity) {
  const bindings = colOf(db, dbInfo, BINDING_COLLECTION);
  const ors = [{ appid: identity.appid, openid: identity.openid }];
  if (identity.unionid) ors.push({ unionid: identity.unionid });
  const list = await bindings
    .find({ status: "active", $or: ors })
    .limit(2)
    .toArray();
  if (identity.unionid) {
    const byUnion = list.filter(function (b) {
      return b.unionid === identity.unionid;
    })[0];
    if (byUnion) return byUnion;
  }
  return (
    list.filter(function (b) {
      return (
        b.appid === identity.appid && b.openid === identity.openid
      );
    })[0] ||
    list[0] ||
    null
  );
}

async function bindIdentity(db, dbInfo, identity, phone, profile, meta) {
  const bindings = colOf(db, dbInfo, BINDING_COLLECTION);
  const accounts = colOf(db, dbInfo, ACCOUNT_COLLECTION);

  let existing = await findBinding(db, dbInfo, identity);
  if (existing) {
    if (String(existing.phone) !== String(phone)) {
      throw new WxError(
        "WX_WECHAT_BOUND_OTHER",
        "该微信已绑定其他手机号，请先解绑后再试"
      );
    }
    let account =
      (await findAccountByFolderName(db, dbInfo, existing.folderName)) ||
      (await findAccountByPhone(db, dbInfo, phone));
    let isNew = false;
    if (!account) {
      const ensured = await ensureAccountByPhone(
        db,
        dbInfo,
        phone,
        meta,
        profile
      );
      account = ensured.account;
      isNew = ensured.isNew;
    }
    await markPhoneVerified(db, dbInfo, account, phone);
    await bindings.updateOne(
      { _id: existing._id },
      {
        $set: {
          folderName: account.folderName,
          phone: phone,
          lastLoginAt: Date.now(),
          nickname:
            (profile && profile.nickname) || existing.nickname || "",
          avatar:
            (profile && profile.avatar) || existing.avatar || "",
        },
      }
    );
    if (isNew) await recordFirstLoginBonus(db, account);
    return { account: account, isNew: isNew };
  }

  const phoneBinding = await bindings.findOne({
    phone: phone,
    status: "active",
  });
  if (
    phoneBinding &&
    !(
      phoneBinding.appid === identity.appid &&
      phoneBinding.openid === identity.openid
    )
  ) {
    throw new WxError(
      "WX_PHONE_BOUND_OTHER",
      "该手机号已绑定其他微信，请联系客服处理"
    );
  }

  const ensured = await ensureAccountByPhone(
    db,
    dbInfo,
    phone,
    meta,
    profile
  );
  const account = ensured.account;
  const doc = {
    appid: identity.appid,
    openid: identity.openid,
    phone: phone,
    folderName: account.folderName,
    status: "active",
    createdAt: Date.now(),
    lastLoginAt: Date.now(),
  };
  if (identity.unionid) doc.unionid = identity.unionid;
  if (profile && profile.nickname) doc.nickname = profile.nickname;
  if (profile && profile.avatar) doc.avatar = profile.avatar;

  try {
    await bindings.insertOne(doc);
  } catch (e) {
    if (e && e.code === 11000) {
      const again = await findBinding(db, dbInfo, identity);
      if (again && String(again.phone) === String(phone)) {
        return { account: account, isNew: ensured.isNew };
      }
      if (again) {
        throw new WxError(
          "WX_WECHAT_BOUND_OTHER",
          "该微信已绑定其他手机号，请先解绑后再试"
        );
      }
      throw new WxError(
        "WX_PHONE_BOUND_OTHER",
        "该手机号已绑定其他微信，请联系客服处理"
      );
    }
    if (ensured.isNew && account && account._id) {
      try {
        await accounts.deleteOne({ _id: account._id });
      } catch (cleanupErr) { }
    }
    throw e;
  }

  await accounts.updateOne(
    { _id: account._id },
    {
      $set: Object.assign(
        { phone: phone, phoneVerifiedAt: Date.now() },
        account.name ? {} : { name: defaultName(phone) }
      ),
    }
  );

  if (ensured.isNew) await recordFirstLoginBonus(db, account);
  return { account: account, isNew: ensured.isNew };
}

// ---------------------------------------------------------------------------
// 登录态（复用现有 logined.js → transweb-token 体系）
// ---------------------------------------------------------------------------

function issueLoginToken(account) {
  if (!account || !account.phoneVerifiedAt) {
    throw new WxError(
      "WX_PHONE_NOT_VERIFIED",
      "手机号未验证，无法完成登录"
    );
  }
  const logined = new ConfigObject(configFile("logined.js"));
  logined.data = logined.data || {};
  const now = Date.now();
  const token =
    "t_" +
    mmh3.x86.hash32(
      String(account.account) +
        "@wx:" +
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

function buildLoginPayload(account, token) {
  const now = Date.now();
  return {
    token: token,
    logined: true,
    account: account.account,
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
    phoneMasked: maskPhone(account.phone || account.account),
  };
}

function buildSessionSnapshot(account, token) {
  const now = Date.now();
  return {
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
    _wxLogin: true,
  };
}

function applyReqSession(req, account, token) {
  try {
    req.session.data = buildSessionSnapshot(account, token);
  } catch (e) {
    console.warn("[wxlogin] 写入 session 失败：", e && e.message);
  }
}

function profileOf(session) {
  if (!session) return {};
  const p = session.profile || {};
  const out = {};
  if (p.nickname) out.nickname = p.nickname;
  if (p.avatar) out.avatar = p.avatar;
  if (session.phone || (p && p.phone)) {
    out.phoneMasked = maskPhone(session.phone || p.phone);
  }
  return out;
}

function metaFrom(req) {
  return {
    rootAccount: cleanString(input(req, "rootAccount"), 64),
    root: cleanString(input(req, "root"), 64),
    documentId: cleanString(input(req, "documentId"), 128),
  };
}

// ---------------------------------------------------------------------------
// 路由处理（interface/wxLogin.js 直接引用）
// ---------------------------------------------------------------------------

async function handleConfig(req, res) {
  const cfg = getConfig();
  try {
    res.setHeader("Cache-Control", "no-store");
  } catch (e) { }
  return ok(req, res, {
    enabled: cfg.enabled,
    mode: cfg.mode,
    scope: cfg.scope === "snsapi_userinfo" ? "userinfo" : "base",
    pcConfirm: cfg.pcConfirm,
    mock: cfg.mock,
  });
}

async function handleQrCreate(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }
  if (cfg.mode !== "self") {
    return fail(
      req,
      res,
      "WX_MODE_UNSUPPORTED",
      "当前微信登录模式未实现，请使用 mode=self"
    );
  }

  const ip = clientIp(req);
  const rate = allow("qr:" + ip, 30, 60 * 60 * 1000);
  if (!rate.ok) {
    return fail(req, res, "WX_RATE_LIMIT", "请求过于频繁，请稍后再试", {
      retryAfter: rate.retryAfter,
    });
  }

  const origin = getRequestOrigin(req);
  if (!isAllowedOrigin(origin, req)) {
    return fail(req, res, "WX_ORIGIN_INVALID", "来源地址不合法");
  }

  try {
    await ensureIndexes(db, dbInfo);
    const sid = randomToken(24);
    const pollToken = randomToken(32);
    const meta = metaFrom(req);

    await newSession(
      db,
      dbInfo,
      {
        sid: sid,
        kind: "scan",
        status: "pending",
        pollTokenHash: hashToken(pollToken),
        meta: meta,
        ip: ip,
        ua: cleanString(req.get("user-agent"), 300),
      },
      cfg.qrTtl
    );

    const qrText =
      origin +
      "/wxAuth.html?s=" +
      encodeURIComponent(sid) +
      (cfg.mock ? "&mock=1" : "");

    return ok(req, res, {
      sid: sid,
      pollToken: pollToken,
      qrText: qrText,
      expiresIn: cfg.qrTtl,
      mode: "self",
      pcConfirm: cfg.pcConfirm,
      mock: cfg.mock,
    });
  } catch (e) {
    console.error("[wxlogin] 创建扫码会话失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "创建二维码失败，请稍后重试");
  }
}

async function handleQrPoll(req, res, dbInfo, db) {
  const cfg = getConfig();
  try {
    res.setHeader("Cache-Control", "no-store");
  } catch (e) { }
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }

  const sid = cleanString(input(req, "sid"), 128);
  const pollToken = cleanString(input(req, "pollToken"), 256);
  if (!sid || !pollToken) {
    return fail(req, res, "WX_PARAM_INVALID", "缺少 sid 或 pollToken");
  }

  const rate = allow("poll:" + sid, 120, 60 * 1000);
  if (!rate.ok) {
    return fail(req, res, "WX_RATE_LIMIT", "轮询过于频繁", {
      retryAfter: rate.retryAfter,
    });
  }

  try {
    const s = await getSession(db, dbInfo, sid);
    if (!s) {
      return ok(req, res, { status: "expired" });
    }
    if (!safeEqual(s.pollTokenHash, hashToken(pollToken))) {
      return fail(req, res, "WX_TOKEN_INVALID", "无效的扫码会话");
    }
    if (
      s.expireAt &&
      new Date(s.expireAt).getTime() < Date.now() &&
      ["pending", "scanned", "needPhone"].indexOf(s.status) !== -1
    ) {
      await updateSession(db, dbInfo, sid, { status: "expired" });
      return ok(req, res, { status: "expired" });
    }

    if (s.status === "consumed") {
      return ok(req, res, { status: "expired" });
    }
    if (s.status === "cancelled") {
      return ok(req, res, { status: "cancelled" });
    }
    if (s.status === "approved") {
      return ok(req, res, {
        status: "approved",
        profile: profileOf(s),
        pcConfirm: cfg.pcConfirm,
      });
    }
    if (s.status === "scanned") {
      return ok(req, res, {
        status: "scanned",
        profile: profileOf(s),
      });
    }
    if (s.status === "needPhone") {
      return ok(req, res, {
        status: "needPhone",
        profile: profileOf(s),
      });
    }
    return ok(req, res, { status: "pending" });
  } catch (e) {
    console.error("[wxlogin] 轮询失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "轮询失败，请稍后重试");
  }
}

async function handleQrCancel(req, res, dbInfo, db) {
  const sid = cleanString(input(req, "sid"), 128);
  const pollToken = cleanString(input(req, "pollToken"), 256);
  if (!sid || !pollToken) {
    return fail(req, res, "WX_PARAM_INVALID", "缺少 sid 或 pollToken");
  }
  try {
    const s = await getSession(db, dbInfo, sid);
    if (!s) return ok(req, res, { cancelled: true });
    if (!safeEqual(s.pollTokenHash, hashToken(pollToken))) {
      return fail(req, res, "WX_TOKEN_INVALID", "无效的扫码会话");
    }
    if (["pending", "scanned", "needPhone"].indexOf(s.status) !== -1) {
      await updateSession(db, dbInfo, sid, {
        status: "cancelled",
        cancelledAt: Date.now(),
      });
    }
    return ok(req, res, { cancelled: true });
  } catch (e) {
    console.error("[wxlogin] 取消扫码失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "取消失败");
  }
}

async function handleAuthUrl(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }

  const kind = cleanString(input(req, "kind"), 16);
  if (kind !== "mobile" && kind !== "scan") {
    return fail(req, res, "WX_PARAM_INVALID", "kind 必须为 mobile 或 scan");
  }

  const ip = clientIp(req);
  const rate = allow("auth:" + ip, 60, 60 * 60 * 1000);
  if (!rate.ok) {
    return fail(req, res, "WX_RATE_LIMIT", "请求过于频繁，请稍后再试", {
      retryAfter: rate.retryAfter,
    });
  }

  const origin = getRequestOrigin(req);
  if (!isAllowedOrigin(origin, req)) {
    return fail(req, res, "WX_ORIGIN_INVALID", "来源地址不合法");
  }

  try {
    await ensureIndexes(db, dbInfo);
    let sid = "";
    let returnUrl = "";

    if (kind === "scan") {
      sid = cleanString(input(req, "sid"), 128);
      if (!sid) return fail(req, res, "WX_PARAM_INVALID", "缺少 sid");
      const s = await getSession(db, dbInfo, sid);
      if (!s || s.kind !== "scan") {
        return fail(req, res, "WX_QR_EXPIRED", "二维码已过期");
      }
      if (s.status === "approved" || s.status === "consumed") {
        return fail(req, res, "WX_QR_ALREADY_DONE", "该二维码已完成登录");
      }
      if (s.status === "cancelled") {
        return fail(req, res, "WX_QR_CANCELLED", "该二维码已取消");
      }
      // 允许失败后重新授权：清掉上一次的 state 使用标记
      await updateSession(
        db,
        dbInfo,
        sid,
        { stateIssuedAt: Date.now() },
        { stateUsedAt: "" }
      );
    } else {
      if (!parseBool(input(req, "agreed"))) {
        return fail(
          req,
          res,
          "WX_AGREEMENT_REQUIRED",
          "请先勾选同意《用户协议》"
        );
      }
      returnUrl = validateReturnUrl(input(req, "returnUrl"), origin);
      if (!returnUrl) {
        return fail(req, res, "WX_RETURN_INVALID", "回跳地址不合法");
      }
      sid = randomToken(24);
      await newSession(
        db,
        dbInfo,
        {
          sid: sid,
          kind: "mobile",
          status: "pending",
          returnUrl: returnUrl,
          agreed: parseBool(input(req, "agreed")),
          meta: metaFrom(req),
          ip: ip,
          ua: cleanString(req.get("user-agent"), 300),
        },
        cfg.stateTtl + 60
      );
    }

    const state = signState({ k: kind, s: sid, t: Date.now() });
    const authUrl = cfg.mock
      ? origin +
        "/wxAuth.html?mock=1&state=" +
        encodeURIComponent(state)
      : buildAuthUrl(origin, state, cfg);

    return ok(req, res, {
      authUrl: authUrl,
      sid: sid,
      mock: cfg.mock,
    });
  } catch (e) {
    console.error("[wxlogin] 生成授权地址失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "生成微信授权地址失败");
  }
}

async function handleLogin(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }

  const ip = clientIp(req);
  const rate = allow("login:" + ip, 30, 60 * 1000);
  if (!rate.ok) {
    return fail(req, res, "WX_RATE_LIMIT", "请求过于频繁，请稍后再试", {
      retryAfter: rate.retryAfter,
    });
  }

  const verified = verifyState(
    input(req, "state"),
    cfg.stateTtl
  );
  if (!verified.ok) {
    return fail(
      req,
      res,
      verified.reason === "expired" ? "WX_STATE_EXPIRED" : "WX_STATE_INVALID",
      verified.reason === "expired"
        ? "登录已过期，请重新发起"
        : "登录状态无效"
    );
  }
  const payload = verified.payload;
  const kind = payload.k;
  const sid = String(payload.s);
  if (kind !== "mobile" && kind !== "scan") {
    return fail(req, res, "WX_STATE_INVALID", "登录类型无效");
  }

  try {
    await ensureIndexes(db, dbInfo);
    const sessions = colOf(db, dbInfo, SESSION_COLLECTION);
    const claimed = await sessions.findOneAndUpdate(
      {
        _id: sid,
        kind: kind,
        status: "pending",
        stateUsedAt: { $exists: false },
        expireAt: { $gt: new Date() },
      },
      { $set: { stateUsedAt: Date.now() } },
      { returnOriginal: false }
    );
    const s = claimed && claimed.value;
    if (!s) {
      const exists = await getSession(db, dbInfo, sid);
      if (!exists) {
        return fail(req, res, "WX_STATE_EXPIRED", "登录已过期");
      }
      if (exists.stateUsedAt) {
        return fail(req, res, "WX_STATE_USED", "登录状态已使用，请重试");
      }
      return fail(req, res, "WX_STATE_EXPIRED", "登录已过期");
    }

    let identity = null;
    let profile = {};
    if (isMockRequest(req, cfg)) {
      identity = {
        appid: "mock",
        openid: "mock_openid",
        unionid: "mock_unionid",
      };
      profile = { nickname: "Mock 微信用户", avatar: "" };
    } else {
      const code = cleanString(input(req, "code"), 512);
      if (!code) {
        return fail(req, res, "WX_CODE_INVALID", "缺少微信授权码");
      }
      const tokenData = await oauthAccessToken(code, cfg);
      identity = {
        appid: tokenData.appid,
        openid: tokenData.openid,
        unionid: tokenData.unionid,
      };
      if (cfg.scope === "snsapi_userinfo") {
        profile = await oauthUserInfo(
          tokenData.accessToken,
          tokenData.openid
        );
      }
    }

    const binding = await findBinding(db, dbInfo, identity);
    if (binding) {
      let account =
        (await findAccountByFolderName(
          db,
          dbInfo,
          binding.folderName
        )) || (await findAccountByPhone(db, dbInfo, binding.phone));
      if (!account) {
        const ensured = await ensureAccountByPhone(
          db,
          dbInfo,
          binding.phone,
          s.meta || {},
          profile
        );
        account = ensured.account;
        if (ensured.isNew) await recordFirstLoginBonus(db, account);
        await colOf(db, dbInfo, BINDING_COLLECTION).updateOne(
          { _id: binding._id },
          { $set: { folderName: account.folderName } }
        );
      }

      await markPhoneVerified(db, dbInfo, account, account.phone || binding.phone);
      try {
        await colOf(db, dbInfo, BINDING_COLLECTION).updateOne(
          { _id: binding._id },
          {
            $set: {
              lastLoginAt: Date.now(),
              nickname:
                (profile && profile.nickname) || binding.nickname || "",
              avatar:
                (profile && profile.avatar) || binding.avatar || "",
            },
          }
        );
      } catch (e) { }
      if (kind === "mobile") {
        const token = issueLoginToken(account);
        applyReqSession(req, account, token);
        await updateSession(db, dbInfo, sid, {
          status: "consumed",
          consumedAt: Date.now(),
          folderName: account.folderName,
          phone: account.phone || binding.phone,
          agreedAt: s.agreed ? Date.now() : s.agreedAt,
        });
        return ok(req, res, {
          kind: "mobile",
          login: buildLoginPayload(account, token),
          returnUrl: s.returnUrl || "",
        });
      }

      const confirmToken = randomToken(24);
      await updateSession(db, dbInfo, sid, {
        status: "scanned",
        scannedAt: Date.now(),
        identity: identity,
        phone: account.phone || binding.phone,
        folderName: account.folderName,
        confirmTokenHash: hashToken(confirmToken),
        profile: {
          nickname: profile.nickname || binding.nickname || "",
          avatar: profile.avatar || binding.avatar || "",
        },
      });
      return ok(req, res, {
        kind: "scan",
        sid: sid,
        needConfirm: true,
        confirmToken: confirmToken,
        profile: {
          phoneMasked: maskPhone(account.phone || binding.phone),
          nickname: profile.nickname || binding.nickname || "",
        },
      });
    }

    const bindToken = randomToken(24);
    await updateSession(db, dbInfo, sid, {
      status: "needPhone",
      identity: identity,
      bindTokenHash: hashToken(bindToken),
      profile: {
        nickname: profile.nickname || "",
        avatar: profile.avatar || "",
      },
      needPhoneAt: Date.now(),
    });
    return ok(req, res, {
      kind: kind,
      sid: sid,
      needPhone: true,
      bindToken: bindToken,
      returnUrl: s.returnUrl || "",
      profile: {
        nickname: profile.nickname || "",
      },
    });
  } catch (e) {
    if (e instanceof WxError) {
      return fail(req, res, e.code, e.message, e.data);
    }
    console.error("[wxlogin] 微信登录失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "微信登录失败，请稍后重试");
  }
}

async function handleBindSms(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }

  const bindToken = cleanString(input(req, "bindToken"), 256);
  const phone = normalizePhone(input(req, "phone"));
  if (!bindToken) return fail(req, res, "WX_PARAM_INVALID", "缺少 bindToken");
  if (!phone) return fail(req, res, "WX_PHONE_INVALID", "请输入正确的手机号");

  const ip = clientIp(req);
  try {
    const s = await colOf(db, dbInfo, SESSION_COLLECTION).findOne({
      bindTokenHash: hashToken(bindToken),
      status: "needPhone",
      expireAt: { $gt: new Date() },
    });
    if (!s) {
      return fail(req, res, "WX_STATE_EXPIRED", "绑定状态已过期，请重新扫码");
    }

    const perPhone = allow("sms:" + phone, 1, 60 * 1000);
    if (!perPhone.ok) {
      return fail(req, res, "WX_SMS_TOO_FREQUENT", "验证码发送过于频繁，请稍后再试", {
        retryAfter: perPhone.retryAfter,
      });
    }
    const daily = allow("smsday:" + phone, 5, 24 * 60 * 60 * 1000);
    if (!daily.ok) {
      return fail(req, res, "WX_SMS_LIMIT", "该手机号今日验证码次数已达上限");
    }
    const perIp = allow("smsip:" + ip, 20, 60 * 60 * 1000);
    if (!perIp.ok) {
      return fail(req, res, "WX_SMS_LIMIT", "请求过于频繁，请稍后再试");
    }

    const code = cfg.mock
      ? "123456"
      : String(Math.floor(100000 + Math.random() * 900000));

    if (!cfg.mock) {
      await sendSmsCode(phone, code);
    } else {
      console.log("[wxlogin] mock sms code:", phone, code);
    }

    await updateSession(db, dbInfo, s._id, {
      bindPhone: phone,
      bindCodeHash: hashToken(code),
      bindCodeExpireAt: new Date(Date.now() + cfg.smsTtl * 1000),
      bindCodeAttempts: 0,
      bindSmsAt: Date.now(),
    });

    return ok(req, res, {
      cooldown: 60,
      mock: cfg.mock,
      phoneMasked: maskPhone(phone),
    });
  } catch (e) {
    if (e instanceof WxError) {
      return fail(req, res, e.code, e.message, e.data);
    }
    console.error("[wxlogin] 发送绑定验证码失败：", e && e.message);
    return fail(req, res, "WX_SMS_SEND_FAILED", "验证码发送失败，请稍后重试");
  }
}

async function handleBindPhone(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }

  const bindToken = cleanString(input(req, "bindToken"), 256);
  const phone = normalizePhone(input(req, "phone"));
  const code = cleanString(input(req, "code"), 16);
  if (!bindToken) return fail(req, res, "WX_PARAM_INVALID", "缺少 bindToken");
  if (!phone) return fail(req, res, "WX_PHONE_INVALID", "请输入正确的手机号");
  if (!/^\d{6}$/.test(code)) {
    return fail(req, res, "WX_SMS_INVALID", "请输入 6 位验证码");
  }

  try {
    const sessions = colOf(db, dbInfo, SESSION_COLLECTION);
    const s = await sessions.findOne({
      bindTokenHash: hashToken(bindToken),
      status: "needPhone",
      expireAt: { $gt: new Date() },
    });
    if (!s) {
      return fail(req, res, "WX_STATE_EXPIRED", "绑定状态已过期，请重新扫码");
    }

    if (!s.identity || !s.identity.openid) {
      return fail(req, res, "WX_STATE_INVALID", "登录状态无效，请重新扫码");
    }
    const agreed = parseBool(input(req, "agreed")) || parseBool(s.agreed);
    if (!agreed) {
      return fail(req, res, "WX_AGREEMENT_REQUIRED", "请先同意用户协议");
    }

    if (!s.bindCodeHash || !s.bindCodeExpireAt) {
      return fail(req, res, "WX_SMS_REQUIRED", "请先获取验证码");
    }
    // 必须与发送验证码时绑定的手机号一致，防止“用 A 手机号的验证码绑定 B 手机号”
    if (!s.bindPhone || normalizePhone(s.bindPhone) !== phone) {
      return fail(
        req,
        res,
        "WX_PHONE_MISMATCH",
        "手机号与验证码不匹配，请重新获取验证码"
      );
    }
    if (new Date(s.bindCodeExpireAt).getTime() < Date.now()) {
      return fail(req, res, "WX_SMS_EXPIRED", "验证码已过期，请重新获取");
    }
    if (Number(s.bindCodeAttempts || 0) >= 5) {
      return fail(req, res, "WX_SMS_ATTEMPTS", "验证码错误次数过多，请重新获取");
    }
    if (!safeEqual(s.bindCodeHash, hashToken(code))) {
      await updateSession(db, dbInfo, s._id, {
        bindCodeAttempts: Number(s.bindCodeAttempts || 0) + 1,
      });
      return fail(req, res, "WX_SMS_INVALID", "验证码不正确");
    }

    const bound = await bindIdentity(
      db,
      dbInfo,
      s.identity || {},
      phone,
      s.profile || {},
      s.meta || {}
    );
    const account = bound.account;

    if (s.kind === "mobile") {
      const token = issueLoginToken(account);
      applyReqSession(req, account, token);
      await updateSession(
        db,
        dbInfo,
        s._id,
        {
          status: "consumed",
          consumedAt: Date.now(),
          phone: phone,
          folderName: account.folderName,
          agreedAt: Date.now(),
        },
        { bindTokenHash: "", bindCodeHash: "" }
      );
      return ok(req, res, {
        kind: "mobile",
        login: buildLoginPayload(account, token),
        returnUrl: s.returnUrl || "",
      });
    }

    await updateSession(
      db,
      dbInfo,
      s._id,
      {
        status: "approved",
        approvedAt: Date.now(),
        phone: phone,
        folderName: account.folderName,
        agreedAt: Date.now(),
        profile: Object.assign({}, s.profile || {}, {
          phoneMasked: maskPhone(phone),
        }),
      },
      { bindTokenHash: "", bindCodeHash: "" }
    );
    return ok(req, res, {
      kind: "scan",
      sid: s._id,
      approved: true,
      profile: { phoneMasked: maskPhone(phone) },
    });
  } catch (e) {
    if (e instanceof WxError) {
      return fail(req, res, e.code, e.message, e.data);
    }
    console.error("[wxlogin] 绑定手机号失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "绑定失败，请稍后重试");
  }
}

async function handleScanApprove(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }

  const sid = cleanString(input(req, "sid"), 128);
  const confirmToken = cleanString(input(req, "confirmToken"), 256);
  if (!sid || !confirmToken) {
    return fail(req, res, "WX_PARAM_INVALID", "缺少 sid 或 confirmToken");
  }

  try {
    const sessions = colOf(db, dbInfo, SESSION_COLLECTION);
    const s = await sessions.findOne({
      _id: sid,
      status: "scanned",
      expireAt: { $gt: new Date() },
    });
    if (!s) {
      return fail(req, res, "WX_STATE_EXPIRED", "扫码确认已过期，请重新扫码");
    }
    if (!safeEqual(s.confirmTokenHash, hashToken(confirmToken))) {
      return fail(req, res, "WX_TOKEN_INVALID", "确认令牌无效");
    }
    const agreed = parseBool(input(req, "agreed")) || parseBool(s.agreed);
    if (!agreed) {
      return fail(req, res, "WX_AGREEMENT_REQUIRED", "请先同意用户协议");
    }

    await sessions.updateOne(
      { _id: sid, status: "scanned" },
      {
        $set: {
          status: "approved",
          approvedAt: Date.now(),
          agreedAt: Date.now(),
        },
        $unset: { confirmTokenHash: "" },
      }
    );
    return ok(req, res, {
      kind: "scan",
      sid: sid,
      approved: true,
      profile: profileOf(s),
    });
  } catch (e) {
    console.error("[wxlogin] 扫码确认失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "确认失败，请稍后重试");
  }
}

async function handleQrExchange(req, res, dbInfo, db) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return fail(req, res, "WX_DISABLED", "微信登录暂未开放");
  }

  const sid = cleanString(input(req, "sid"), 128);
  const pollToken = cleanString(input(req, "pollToken"), 256);
  if (!sid || !pollToken) {
    return fail(req, res, "WX_PARAM_INVALID", "缺少 sid 或 pollToken");
  }

  try {
    const sessions = colOf(db, dbInfo, SESSION_COLLECTION);
    const s = await sessions.findOne({
      _id: sid,
      status: "approved",
      expireAt: { $gt: new Date() },
    });
    if (!s) {
      return fail(req, res, "WX_QR_EXPIRED", "登录已过期，请重新扫码");
    }
    if (!safeEqual(s.pollTokenHash, hashToken(pollToken))) {
      return fail(req, res, "WX_TOKEN_INVALID", "无效的扫码会话");
    }

    const account =
      (await findAccountByFolderName(db, dbInfo, s.folderName)) ||
      (await findAccountByPhone(db, dbInfo, s.phone));
    if (!account) {
      return fail(req, res, "WX_ACCOUNT_NOT_FOUND", "账号不存在，请重新扫码");
    }

    await markPhoneVerified(db, dbInfo, account, s.phone);
    const token = issueLoginToken(account);
    applyReqSession(req, account, token);
    const updated = await sessions.updateOne(
      { _id: sid, status: "approved" },
      { $set: { status: "consumed", consumedAt: Date.now() } }
    );
    const changed =
      updated &&
      (updated.modifiedCount ||
        (updated.result && updated.result.nModified) ||
        0);
    if (!changed) {
      return fail(req, res, "WX_QR_EXPIRED", "登录已过期，请重新扫码");
    }
    return ok(req, res, {
      kind: "scan",
      login: buildLoginPayload(account, token),
    });
  } catch (e) {
    console.error("[wxlogin] 扫码换取登录态失败：", e && e.message);
    return fail(req, res, "WX_SERVER_ERROR", "登录失败，请稍后重试");
  }
}

module.exports = {
  // 路由处理
  handleConfig: handleConfig,
  handleQrCreate: handleQrCreate,
  handleQrPoll: handleQrPoll,
  handleQrCancel: handleQrCancel,
  handleAuthUrl: handleAuthUrl,
  handleLogin: handleLogin,
  handleBindSms: handleBindSms,
  handleBindPhone: handleBindPhone,
  handleScanApprove: handleScanApprove,
  handleQrExchange: handleQrExchange,

  // 便于测试/调试
  getConfig: getConfig,
  resetConfig: resetConfig,
  normalizePhone: normalizePhone,
  maskPhone: maskPhone,
  signState: signState,
  verifyState: verifyState,
  hashToken: hashToken,
  safeEqual: safeEqual,
  validateReturnUrl: validateReturnUrl,
  buildAuthUrl: buildAuthUrl,
  issueLoginToken: issueLoginToken,
};
