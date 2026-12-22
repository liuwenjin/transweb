// interface/googleLogin.js —— Google 邮箱登录独立接口模块（参考 interface/wxLogin.js）
//
// 所有 Google 登录相关路由统一放在本文件，挂载后前缀为 /googleLogin/*：
//   GET  /googleLogin/googleLoginConfig  公开配置（clientId / 是否启用 / 自动选择）
//   POST /googleLogin/googleLogin        校验 Google ID Token 并签发登录 token
//
// 业务逻辑全部在 custom/GoogleLoginTool.js，本文件只做路由注册，避免把 Google
// 登录相关代码分散到 interface/test.js 或 webServer.js。

let GoogleLoginTool = require("../custom/GoogleLoginTool.js");

let data = {
  googleLoginConfig: {
    method: "get",
    dbItem: "visualTool",
    callback: GoogleLoginTool.handleConfig,
  },
  googleLogin: {
    method: "post",
    dbItem: "visualTool",
    callback: GoogleLoginTool.handleLogin,
  },
};

module.exports = data;
