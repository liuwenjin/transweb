#!/usr/bin/env node
/**
 * SMTP 连通性 / 授权自检。
 *
 *   node scripts/mailCheck.js
 *
 * 验证码邮件发送失败（535 authentication failed）时，先检查：
 * - SMTP_HOST / SMTP_USER / SMTP_PASS 是否配置正确；
 * - 163 邮箱是否使用「客户端授权密码」而不是网页登录密码；
 * - 163 邮箱设置里是否开启了 POP3/SMTP 服务。
 */
const MailTool = require("../custom/MailTool.js");
const { envFile } = require("../custom/configFile.js");
console.log("envFile:", envFile(), "TRANSWEB_HOME:", process.env.TRANSWEB_HOME || "");

const shown = Object.assign({}, MailTool.config, {
  auth: {
    user: MailTool.config.auth.user,
    pass: MailTool.config.auth.pass ? "***" : "(empty)",
  },
});
console.log("SMTP config:", JSON.stringify(shown));

MailTool.verify()
  .then(function () {
    console.log("SMTP login OK");
  })
  .catch(function (e) {
    console.error(
      "SMTP login FAILED:",
      (e && e.code) || "",
      (e && e.message) || e
    );
    process.exitCode = 1;
  });
