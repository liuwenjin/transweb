// custom/MailTool.js —— 邮件发送（验证码 / 反馈）统一 SMTP 配置
//
// 以前 SMTP 账号和授权码硬编码在 interface/test.js 中，授权码失效时验证码邮件
// 会直接 EAUTH 535，且无法在不改代码的情况下更换邮箱。现在统一从环境变量读取：
//   SMTP_HOST / SMTP_PORT / SMTP_SECURE / SMTP_USER / SMTP_PASS / SMTP_FROM
// 163 邮箱必须使用「客户端授权密码」，不是网页登录密码，并需在邮箱设置里开启
// POP3/SMTP 服务。自检：node scripts/mailCheck.js。

const nodemailer = require("nodemailer");
const env = require("./env.js");
const { envFile } = require("./configFile.js");

function getMailConfig() {
  const host = String(env.opt("SMTP_HOST") || "smtp.163.com").trim();
  const port = Number(env.opt("SMTP_PORT")) || 465;
  const secureFlag = String(env.opt("SMTP_SECURE") || "").toLowerCase();
  const secure =
    secureFlag === ""
      ? port === 465
      : !(secureFlag === "0" || secureFlag === "false");
  const user = String(env.opt("SMTP_USER") || "neilking@163.com").trim();
  const pass = env.opt("SMTP_PASS") || "";
  const from = String(env.opt("SMTP_FROM") || user).trim() || user;
  return {
    host: host,
    port: port,
    secure: secure,
    auth: { user: user, pass: pass },
    from: from,
  };
}

const mailConfig = getMailConfig();

const transporter = nodemailer.createTransport({
  host: mailConfig.host,
  port: mailConfig.port,
  secure: mailConfig.secure,
  auth: mailConfig.auth,
});

// 启动时打印一次（不打印授权码），方便确认当前进程实际加载到的 SMTP 配置。
console.log(
  "[mail] SMTP " +
    mailConfig.host +
    ":" +
    mailConfig.port +
    " user=" +
    mailConfig.auth.user +
    " pass=" +
    (mailConfig.auth.pass ? "set" : "missing") +
    " from=" +
    mailConfig.from +
    " envFile=" +
    envFile() +
    (process.env.TRANSWEB_HOME
      ? " TRANSWEB_HOME=" + process.env.TRANSWEB_HOME
      : "")
);
if (
  mailConfig.host === "smtp.163.com" &&
  /@transweb\.cn$/i.test(mailConfig.auth.user)
) {
  console.warn(
    "[mail] SMTP_USER 是 custom@transweb.cn（ImprovMX 转发地址），不能用于 smtp.163.com 登录；请改用真实 163 邮箱账号"
  );
}

function verify() {
  return new Promise(function (resolve, reject) {
    transporter.verify(function (err, success) {
      if (err) reject(err);
      else resolve(success);
    });
  });
}

module.exports = {
  transporter: transporter,
  config: mailConfig,
  from: mailConfig.from,
  verify: verify,
};
