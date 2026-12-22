#!/usr/bin/env node
"use strict";

/**
 * Fish Audio 直连自检（不走代理）。
 *
 * 用法：
 *   node scripts/fishAudioCheck.js          # 只检查 Key 与音色列表
 *   node scripts/fishAudioCheck.js --tts    # 额外实际合成一句「测试」
 *
 * 输出只包含状态码 / 错误 / 音色数量，不会打印 API Key。
 * 在服务器上执行，可以快速区分：
 *   - ECONNRESET / timeout：服务器网络无法直连 api.fish.audio
 *   - 401：Key 无效
 *   - 402：Fish 余额不足
 *   - 200 但 itemCount=0：Key 所属 workspace 下没有音色
 */

const env = require("../custom/env.js");

const key =
  env.opt("FISH_AUDIO_API_KEY") || env.opt("API_KEY_FISH_AUDIO");
const baseUrl = (
  env.opt("FISH_AUDIO_BASE_URL") || "https://api.fish.audio"
).replace(/\/+$/, "");
const model = env.opt("FISH_AUDIO_TTS_MODEL") || "s2.1-pro";
const withTts = process.argv.indexOf("--tts") !== -1;

function log(...args) {
  console.log(...args);
}

async function main() {
  log("[fishAudioCheck] baseUrl:", baseUrl);
  log("[fishAudioCheck] key:", key ? "configured" : "MISSING");
  if (!key) {
    log("[fishAudioCheck] 缺少 FISH_AUDIO_API_KEY / API_KEY_FISH_AUDIO");
    process.exitCode = 1;
    return;
  }

  try {
    const res = await fetch(
      baseUrl + "/model?self=true&page_size=1&page_number=1",
      {
        headers: {
          Authorization: "Bearer " + key,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(20000),
      }
    );
    const text = await res.text();
    if (res.ok) {
      let json = {};
      try {
        json = JSON.parse(text);
      } catch (e) {
        json = {};
      }
      log(
        "[fishAudioCheck] GET /model:",
        res.status,
        "itemCount=" + (Array.isArray(json.items) ? json.items.length : 0)
      );
    } else {
      log("[fishAudioCheck] GET /model:", res.status, text.slice(0, 500));
    }
  } catch (e) {
    log(
      "[fishAudioCheck] GET /model error:",
      (e && e.message) || e,
      (e && e.cause && e.cause.code) || ""
    );
  }

  if (!withTts) return;

  try {
    const res = await fetch(baseUrl + "/v1/tts", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        model: model,
        Accept: "audio/*",
      },
      body: JSON.stringify({ text: "测试", format: "mp3" }),
      signal: AbortSignal.timeout(60000),
    });
    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.indexOf("audio/") === 0) {
      const buffer = Buffer.from(await res.arrayBuffer());
      log(
        "[fishAudioCheck] POST /v1/tts:",
        res.status,
        contentType,
        "bytes=" + buffer.length
      );
    } else {
      const text = await res.text();
      log(
        "[fishAudioCheck] POST /v1/tts:",
        res.status,
        contentType,
        text.slice(0, 500)
      );
    }
  } catch (e) {
    log(
      "[fishAudioCheck] POST /v1/tts error:",
      (e && e.message) || e,
      (e && e.cause && e.cause.code) || ""
    );
  }
}

main().catch((e) => {
  console.error("[fishAudioCheck] failed:", e);
  process.exitCode = 1;
});
