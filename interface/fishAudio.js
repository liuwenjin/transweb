// interface/fishAudio.js —— Fish Audio 语音接口模块
//
// 挂载后前缀为 /fishAudio/*：
//   GET  /fishAudio/config        公开配置（是否可用、模型、格式、上限）
//   POST /fishAudio/tts           语音合成（文本 → base64 data URL 音频）
//   POST /fishAudio/asr           语音识别（音频 → 文本 / 时间戳 / 说话人）
//   POST /fishAudio/cloneVoice    声音克隆（音频 → 可复用的音色 ID）
//   GET  /fishAudio/listVoices    当前账号的音色列表
//   GET  /fishAudio/getVoice      读取并刷新单个音色
//   POST /fishAudio/updateVoice   修改音色标题 / 描述 / 可见性
//   POST /fishAudio/deleteVoice   删除音色
//
// 业务逻辑全部在 custom/FishAudioTool.js，本文件只做路由注册，
// 与 interface/wxLogin.js + custom/WxLoginTool.js 的分层保持一致。

let FishAudioTool = require("../custom/FishAudioTool.js");

// 统一兜底：任何未捕获异常都返回 JSON，避免 Express 默认 HTML 500。
function wrap(fn) {
  return async function (req, res, dbInfo, db) {
    try {
      return await fn(req, res, dbInfo, db);
    } catch (e) {
      return FishAudioTool.handleError(req, res, e);
    }
  };
}

let data = {
  config: {
    method: "get",
    // 公开配置不依赖数据库；不写 dbItem，避免 MongoDB 不可用时连配置都拿不到。
    callback: wrap(FishAudioTool.handleConfig),
  },
  diagnose: {
    method: "get",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleDiagnose),
  },
  tts: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleTts),
  },
  asr: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleAsr),
  },
  cloneVoice: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleCloneVoice),
  },
  listVoices: {
    method: "get",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleListVoices),
  },
  getVoice: {
    method: "get",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleGetVoice),
  },
  updateVoice: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleUpdateVoice),
  },
  deleteVoice: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(FishAudioTool.handleDeleteVoice),
  },
};

module.exports = data;
