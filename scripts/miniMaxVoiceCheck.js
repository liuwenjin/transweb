#!/usr/bin/env node
"use strict";

/**
 * MiniMax 直连自检。
 *
 * 用法：
 *   node scripts/miniMaxVoiceCheck.js          # Key / 克隆音色列表
 *   node scripts/miniMaxVoiceCheck.js --tts    # 额外合成一句「测试」
 *
 * 不打印 API Key。返回：
 *   - base_resp.status_code = 0：Key 正常
 *   - 1004：Key 无效
 *   - 1008：余额不足
 *   - ECONNRESET / timeout：网络不通
 */

const env = require("../custom/env.js");

const key =
  env.opt("MINIMAX_API_KEY") || env.opt("API_KEY_MINIMAX");
const baseUrl = (env.opt("MINIMAX_BASE_URL") || "https://api.minimax.cn").replace(
  /\/+$/,
  ""
);
const groupId = env.opt("MINIMAX_GROUP_ID");
const model = env.opt("MINIMAX_TTS_MODEL") || "speech-2.8-hd";
const voice = env.opt("MINIMAX_DEFAULT_VOICE") || "female-chengshu";
const withTts = process.argv.indexOf("--tts") !== -1;

function url(path) {
  return baseUrl + path + (groupId ? "?GroupId=" + encodeURIComponent(groupId) : "");
}

function log(...args) {
  console.log(...args);
}

async function main() {
  log("[miniMaxCheck] baseUrl:", baseUrl);
  log("[miniMaxCheck] key:", key ? "configured" : "MISSING");
  if (!key) {
    log("[miniMaxCheck] 缺少 MINIMAX_API_KEY / API_KEY_MINIMAX");
    process.exitCode = 1;
    return;
  }

  try {
    const res = await fetch(url("/v1/get_voice"), {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ voice_type: "voice_cloning" }),
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch (e) {
      json = {};
    }
    const base = json.base_resp || {};
    const items = Array.isArray(json.voice_cloning) ? json.voice_cloning : [];
    log(
      "[miniMaxCheck] POST /v1/get_voice:",
      res.status,
      "base_resp=" + (base.status_code === undefined ? "?" : base.status_code),
      "itemCount=" + items.length,
      base.status_msg || ""
    );
    if (base.status_code !== 0 && res.ok) {
      log("[miniMaxCheck] body:", text.slice(0, 500));
    }
  } catch (e) {
    log(
      "[miniMaxCheck] /v1/get_voice error:",
      (e && e.message) || e,
      (e && e.cause && e.cause.code) || ""
    );
  }

  if (!withTts) return;

  try {
    const res = await fetch(url("/v1/t2a_v2"), {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model: model,
        text: "测试",
        stream: false,
        voice_setting: { voice_id: voice, speed: 1, vol: 1, pitch: 0 },
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: "mp3",
          channel: 1,
        },
        output_format: "hex",
      }),
      signal: AbortSignal.timeout(60000),
    });
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch (e) {
      json = {};
    }
    const base = json.base_resp || {};
    const hex = json.data && json.data.audio;
    log(
      "[miniMaxCheck] POST /v1/t2a_v2:",
      res.status,
      "base_resp=" + (base.status_code === undefined ? "?" : base.status_code),
      "bytes=" + (typeof hex === "string" ? Math.floor(hex.length / 2) : 0),
      base.status_msg || (res.ok ? "" : text.slice(0, 300))
    );
  } catch (e) {
    log(
      "[miniMaxCheck] /v1/t2a_v2 error:",
      (e && e.message) || e,
      (e && e.cause && e.cause.code) || ""
    );
  }
}

main().catch((e) => {
  console.error("[miniMaxCheck] failed:", e);
  process.exitCode = 1;
});
