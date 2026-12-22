// custom/AdminGate.js —— 后台 / 初始化页面（admin.html、initAdmin.html、initialize.html）的访问闸门
//
// 同时提供管理员会话判定（currentAdminAccount / isAdminSession），
// 供用户增长分析页面与 /growthStats 接口复用，避免各处各写一套账号比较。
//
// 规则由环境变量 TRANSWEB_DISABLE_ADMIN 决定：
//   1 / true / yes  → 始终 404（即使页面文件还在 static 目录，用于公网部署）
//   0 / false / no  → 始终放行（页面文件不存在时仍由静态中间件返回 404）
//   未设置 / 空值   → 仅在实例「尚未完成初始化」时放行
//
// 未初始化时放行的原因：首次部署必须能打开初始化页面。
// transweb init 会写入一个不含 publishInfo 的空 appConfig.js，因此判断依据是
// appConfig.js 里的 publishInfo.folderName 是否已写入（初始化最后一步才写）。
// 初始化完成后自动回到 404，既不用改环境变量，也不用重启服务。

const fs = require("fs");
const { configFile } = require("./configFile.js");

const ADMIN_PAGE_RE = /^\/(?:admin|initAdmin|initialize)\.html$/i;
const DEFAULT_APP_CONFIG_PATH = configFile("appConfig.js");

function isAdminPage(urlPath) {
  return ADMIN_PAGE_RE.test(String(urlPath || ""));
}

// 是否已完成应用初始化：appConfig.js 中存在非空的 publishInfo.folderName
function isInitialized(appConfigPath) {
  let src = "";
  try {
    src = fs.readFileSync(appConfigPath || DEFAULT_APP_CONFIG_PATH, "utf8");
  } catch (e) {
    return false;
  }
  const block = src.match(/["']?publishInfo["']?\s*:\s*\{([\s\S]*?)\}/);
  if (!block) return false;
  const folder = block[1].match(/["']?folderName["']?\s*:\s*["']([^"']*)["']/);
  return Boolean(folder && folder[1].trim());
}

// flag / initialized 参数仅用于测试；不传时读取环境变量与本地 appConfig.js
function enabled(flag, initialized) {
  const value = String(
    flag === undefined || flag === null ? process.env.TRANSWEB_DISABLE_ADMIN || "" : flag
  ).trim();
  if (/^(1|true|yes)$/i.test(value)) return false;
  if (/^(0|false|no)$/i.test(value)) return true;
  return !(initialized === undefined ? isInitialized() : initialized);
}

// 当前站点管理员账号：以 common.js 的 adminAccount 为准，缺失时回退环境变量。
// 控制面板可能在运行期修改 common.js，因此这里刷新 require 缓存后再读取。
function currentAdminAccount(commonConfigPath) {
  const file = commonConfigPath || configFile("common.js");
  try {
    delete require.cache[require.resolve(file)];
    const data = require(file) || {};
    return String(data.adminAccount || process.env.ADMIN_ACCOUNT || "");
  } catch (e) {
    return String(process.env.ADMIN_ACCOUNT || "");
  }
}

// 是否为已登录的管理员会话。
// 与 controlPanel.js 的判定保持一致：登录状态 + 会话账号 === 站点管理员账号。
function isAdminSession(req, commonConfigPath) {
  const data = (req && req.session && req.session.data) || {};
  const admin = currentAdminAccount(commonConfigPath);
  return Boolean(
    data.logined &&
      data.account &&
      admin &&
      String(data.account) === admin
  );
}

module.exports = {
  isAdminPage,
  isInitialized,
  enabled,
  currentAdminAccount,
  isAdminSession
};
