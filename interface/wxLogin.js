// interface/wxLogin.js —— 微信登录独立接口模块（参考 interface/apiKey.js）
//
// 所有微信登录相关路由统一放在本文件，挂载后前缀为 /wxLogin/*：
//   GET  /wxLogin/wxLoginConfig    公开配置（入口显隐）
//   POST /wxLogin/wxQrCreate       PC 创建扫码会话
//   GET  /wxLogin/wxQrPoll         PC 轮询扫码状态
//   POST /wxLogin/wxQrCancel       PC 取消扫码
//   POST /wxLogin/wxQrExchange     PC 确认后换取登录 token
//   POST /wxLogin/wxAuthUrl        生成公众号网页授权地址（mobile/scan）
//   POST /wxLogin/wxLogin          OAuth 回调校验
//   POST /wxLogin/wxBindSms        发送绑定手机号验证码
//   POST /wxLogin/wxBindPhone      校验验证码、绑定手机号并登录/确认
//   POST /wxLogin/wxScanApprove    手机端确认登录电脑（已绑定用户）
//
// 业务逻辑全部在 custom/WxLoginTool.js，本文件只做路由注册，避免把微信相关代码
// 分散到 interface/test.js 或 webServer.js。

let WxLoginTool = require("../custom/WxLoginTool.js");

let data = {
  wxLoginConfig: {
    method: "get",
    dbItem: "visualTool",
    callback: WxLoginTool.handleConfig,
  },
  wxQrCreate: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleQrCreate,
  },
  wxQrPoll: {
    method: "get",
    dbItem: "visualTool",
    callback: WxLoginTool.handleQrPoll,
  },
  wxQrCancel: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleQrCancel,
  },
  wxQrExchange: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleQrExchange,
  },
  wxAuthUrl: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleAuthUrl,
  },
  wxLogin: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleLogin,
  },
  wxBindSms: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleBindSms,
  },
  wxBindPhone: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleBindPhone,
  },
  wxScanApprove: {
    method: "post",
    dbItem: "visualTool",
    callback: WxLoginTool.handleScanApprove,
  },
};

module.exports = data;
