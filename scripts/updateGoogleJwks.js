#!/usr/bin/env node
/**
 * 刷新内置 Google JWKS 公钥快照（custom/googleJwks.json）。
 *
 * 生产服务器无法直连 www.googleapis.com 时，GoogleLoginTool 会优先用这份
 * 公钥快照验签 Google ID Token；Google 轮换签名密钥后，需要重新执行本脚本
 * 并重新部署 custom/googleJwks.json。
 *
 *   node scripts/updateGoogleJwks.js
 *   GOOGLE_LOGIN_CERTS_URL=https://你的镜像/oauth2/v3/certs node scripts/updateGoogleJwks.js
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");
require("../custom/env.js");

const url =
  String(process.env.GOOGLE_LOGIN_CERTS_URL || "").trim() ||
  "https://www.googleapis.com/oauth2/v3/certs";
const outFile = path.resolve(__dirname, "../custom/googleJwks.json");

(async function () {
  try {
    const res = await axios.get(url, { timeout: 15000 });
    const keys = res && res.data && res.data.keys;
    if (!Array.isArray(keys) || !keys.length) {
      throw new Error("返回里没有 keys");
    }
    const out = {
      updatedAt: new Date().toISOString(),
      source: url,
      keys,
    };
    fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
    console.log(
      "已刷新 Google JWKS：",
      keys.length,
      "把钥匙 →",
      outFile
    );
    console.log(
      "kids:",
      keys
        .map(function (k) {
          return k.kid;
        })
        .join(", ")
    );
  } catch (e) {
    console.error("刷新 Google JWKS 失败：", e && e.message);
    process.exitCode = 1;
  }
})();
