// interface/miniMaxVoice.js —— MiniMax 音色复刻 / 语音合成接口
//
// 挂载后前缀为 /miniMaxVoice/*：
//   GET  /miniMaxVoice/config        公开配置（是否可用、模型、系统音色、价格）
//   POST /miniMaxVoice/cloneVoice    上传音频并快速复刻音色
//   GET  /miniMaxVoice/listVoices    当前账号的克隆音色（includeRemote 合并账户音色）
//   POST /miniMaxVoice/deleteVoice   删除克隆音色
//   POST /miniMaxVoice/tts           语音合成（文本 → base64 data URL 音频）
//   GET  /miniMaxVoice/diagnose      连通性诊断（?tts=1 实际合成一句）
//
// 业务逻辑全部在 custom/MiniMaxVoiceTool.js。

let MiniMaxVoiceTool = require("../custom/MiniMaxVoiceTool.js");

function wrap(fn) {
  return async function (req, res, dbInfo, db) {
    try {
      return await fn(req, res, dbInfo, db);
    } catch (e) {
      return MiniMaxVoiceTool.handleError(req, res, e);
    }
  };
}

let data = {
  config: {
    method: "get",
    callback: wrap(MiniMaxVoiceTool.handleConfig),
  },
  cloneVoice: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(MiniMaxVoiceTool.handleCloneVoice),
  },
  listVoices: {
    method: "get",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(MiniMaxVoiceTool.handleListVoices),
  },
  importVoice: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(MiniMaxVoiceTool.handleImportVoice),
  },
  deleteVoice: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(MiniMaxVoiceTool.handleDeleteVoice),
  },
  tts: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(MiniMaxVoiceTool.handleTts),
  },
  diagnose: {
    method: "get",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: wrap(MiniMaxVoiceTool.handleDiagnose),
  },
};

module.exports = data;
