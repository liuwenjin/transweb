"use strict";

// custom/GrowthGate.js —— 用户增长分析页面（/growth.html）的访问闸门。
//
// 该页面只允许站点管理员账号打开：
//   - 页面本身不再交给静态中间件直接放行；
//   - 非管理员 / 未登录请求返回 403，不返回统计页面内容；
//   - 管理员身份判定复用 custom/AdminGate.js 的 isAdminSession（common.js 的 adminAccount）。
//
// 说明：增长统计接口（/growthStats/overview）也有同样的管理员校验，
// 因此即使有人绕过页面直接请求接口，也无法拿到统计数据。

const AdminGate = require("./AdminGate.js");

const GROWTH_PAGE_RE = /^\/growth\.html$/i;

function isGrowthPage(urlPath) {
  return GROWTH_PAGE_RE.test(String(urlPath || ""));
}

function forbiddenHtml() {
  return [
    "<!DOCTYPE html>",
    '<html lang="zh-CN">',
    "<head>",
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<meta name="robots" content="noindex, nofollow">',
    "<title>需要管理员权限 · TransWeb</title>",
    "<style>",
    "html,body{margin:0;min-height:100%;background:#f7f4ec;color:#191817;",
    'font-family:Inter,-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,"PingFang SC","Microsoft YaHei",sans-serif;}',
    "body{display:flex;align-items:center;justify-content:center;padding:24px;}",
    ".box{width:100%;max-width:560px;padding:32px;background:#fcfaf3;border:1px solid #ded7c7;border-top:3px solid #c33a1e;}",
    ".mark{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;",
    "margin-bottom:14px;border:1px solid #c33a1e;color:#c33a1e;font-weight:700;}",
    "h1{margin:0 0 8px;font-size:20px;line-height:1.35;}",
    "p{margin:0 0 18px;color:#6e6a60;font-size:14px;line-height:1.8;}",
    "a{display:inline-flex;align-items:center;height:34px;padding:0 16px;",
    "background:#c33a1e;color:#fff;font-size:13px;text-decoration:none;}",
    "a:hover{background:#a62f17;}",
    "</style>",
    "</head>",
    "<body>",
    '<main class="box">',
    '<span class="mark" aria-hidden="true">!</span>',
    "<h1>需要管理员权限</h1>",
    "<p>用户增长分析仅限站点管理员账号访问。请先使用管理员账号登录主站，再重新打开本页。</p>",
    '<a href="/">前往主站登录</a>',
    "</main>",
    "</body>",
    "</html>"
  ].join("");
}

module.exports = {
  isGrowthPage,
  forbiddenHtml,
  isAdminSession: AdminGate.isAdminSession
};
