let env = require("../../custom/env.js");
let data = {
  servicePrice: {
    publishDocument: 2000,
    publishApp: 500,
    publishLayout: 500,
    generateSubtitle: 100
  },
  transferAward: 0.1,
  initPoints: 1000,
  basicCost: 20,
  minCost: 10,
  costRate: 0.1,
  discount: 1,
  // 计费基准：1 元 = 1000 积分；1 积分 = 1000 token（即 0.001 积分/token）。
  // 未命中 tokenRateMap 的模型按该基准价计费，具体模型按各自费率（倍率）计费。
  exchangeRate: 0.001,
  miningRatio: 1,
  marginRate: 0.1,
  defaultPublishRate: 0.9,
  defaultTransferRate: 0.01,
  defaultDeveloperRate: 0.1,
  marginMap: {
    "475953914e5b6c9111435976544b8f15": 0,
    "83f54aa47a99510912a69cabc1d8ca13": 0
  },
  gatewayCost: 100,
  pointsSwitch: true,
  adminSwitch: true,
  powerAdmin: env.get("POWER_ADMIN"),
  adminAccount: env.get("ADMIN_ACCOUNT"),
  // 跨站请求许可（CORS），默认允许
  // allow: true 允许其他站点跨站调用本站接口（返回 Access-Control-Allow-* 并放行预检 OPTIONS）；
  //        false 关闭：不返回 CORS 头，并直接拒绝带外部 Origin 的跨站请求（同源与 curl 调用不受影响）。
  // origin: 允许的来源，* 表示全部；也可写 "https://a.com,https://b.com" 或数组做白名单。
  // credentials: 是否允许跨站请求携带 Cookie（origin 为 * 时会自动改为回显来源，仅放行匹配来源）。
  // 开关命令：transweb cors on / transweb cors off
  crossOrigin: {
    allow: true,
    origin: "*",
    credentials: false
  },
  // 文档读取访问权限（getDocumentData 接口与 /bucket/personal/ 静态文件共用）
  // level 取值：
  //   "public" — 免登陆获取：任何访问者均可读取（getDocumentData 会对非发布者隐藏敏感字段；
  //              /bucket/personal/ 是静态文件，无法裁剪字段，请勿在其中存放密钥等敏感内容）
  //   "login"  — 所有人登录获取：仅登录用户可读取
  //   "owner"  — 发布者登录获取：仅文档发布者本人可读取
  // tables 可按集合名覆盖默认级别，例如：{ document: "owner", pptItem: "login" }
  documentAccess: {
    level: "public",
    tables: {}
  },
  apiConfig: {
    "智能体@文心一言": {
      url: "https://agentapi.baidu.com/assistant/getAnswer?appId={{appId}}&secretKey={{secretKey}}",
    },
    "火山引擎-图片生成": {
      url: "https://ark.cn-beijing.volces.com/api/v3/images/generations",
      authorization: "Bearer " + env.opt("API_KEY_HUOSHAN_IMAGE"),
    },
    "抖音豆包": {
      url: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_DOUBAO"),
    },
    "腾讯混元": {
      url: "https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation",
      authorization: "Bearer " + env.opt("API_KEY_TENCENT_HUNYUAN")
    },
    "pixmiller抠图": {
      url: "https://api.pixmiller.com/v1/remove-background",
      authorization: "Bearer " + env.opt("API_KEY_PIXMILLER")
    },
    "novitaAi": {
      url: "https://api.novita.ai/v1/generate",
      authorization: "Bearer " + env.opt("API_KEY_NOVITA")
    },
    "novitaSeedream": {
      url: "https://api.novita.ai/v3/seedream-5.0-lite",
      authorization: "Bearer " + env.opt("API_KEY_NOVITA")
    },
    "阿里-图片生成": {
      url: "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
      authorization: "Bearer " + env.opt("API_KEY_ALIYUN_IMAGE")
    },
    "imageEdits302ai": {
      url: "https://api.302.ai/v1/images/edits",
      authorization: "Bearer " + env.opt("API_KEY_302AI_IMAGE")
    },
    "七牛云-Anthropic": {
      url: "https://api.qnaigc.com",
      authorization: "Bearer " + env.opt("API_KEY_QINIU_ANTHROPIC")
    },
    "七牛云-OpenAI": {
      url: "https://api.qnaigc.com/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_QINIU_OPENAI")
    },
    "白山云": {
      url: "https://api.edgefn.net/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_BAISHAN")
    },
    "阿里云百炼": {
      url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      authorization: "Bearer " + env.opt("API_KEY_ALIYUN_BAILIAN")
    },
    "通义千问": {
      url: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_TONGYI")
    },
    "智谱-文本生成": {
      url: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_ZHIPU_TEXT")
    },
    "智谱-图片分析": {
      url: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_ZHIPU_IMAGE_ANALYSIS")
    },
    "图片分析": {
      url: "https://api.302.ai/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_302AI_IMAGE_ANALYSIS")
    },
    "腾讯-代码生成": {
      url: "https://copilot.tencent.com/openapi/v1/completions",
      authorization: "Bearer " + env.opt("API_KEY_TENCENT_CODE")
    },
    "智谱-图片生成": {
      url: "https://open.bigmodel.cn/api/paas/v4/images/generation",
      authorization: "Bearer " + env.opt("API_KEY_ZHIPU_IMAGE")
    },
    "月之暗面": {
      url: "https://api.moonshot.cn/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_MOONSHOT")
    },
    "gptsapi": {
      url: "https://api.gptsapi.com/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_GPTSAPI")
    },
    "openrouter": {
      url: "https://openrouter.ai/api/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_OPENROUTER")
    },
    "vectrustRouter": {
      url: "https://api.openai-next.com/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_VECTRUST"),
    },
    // ModelMak（https://api.openai-next.com/modelmak）上的 Claude 走独立令牌：
    // 该平台的 claude-haiku-5-5 只在 claude / claudecode1 分组开放，
    // 与 vectrustRouter 使用的 Reverse 分组不通用，因此单独配一把 Key。
    "modelmak": {
      url: "https://api.openai-next.com/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_MODELMAK"),
    },
    "modelRouter": {
      url: "https://api.302.ai/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_MODELROUTER")
    },
    "dmxapi": {
      url: "https://www.dmxapi.com/v1/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_DMXAPI")
    },
    // 官方 OpenAI（Chat Completions）。默认直连 api.openai.com；
    // 需要经代理 / 网关访问时用 OPENAI_BASE_URL 覆盖（填到 /v1 为止）。
    "OpenAI": {
      url:
        (env.opt("OPENAI_BASE_URL") || "https://api.openai.com/v1").replace(
          /\/+$/,
          ""
        ).replace(/\/chat\/completions$/, "") + "/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_OPENAI"),
      // 供后台「API 配置」显示密钥变量名（url 里先出现了 OPENAI_BASE_URL）。
      envKey: "API_KEY_OPENAI",
      // 流式响应默认不带 usage，显式要求上游在最后一帧返回真实用量，便于计费。
      // 个别 OpenAI 兼容网关不认识 stream_options，可用 OPENAI_STREAM_USAGE=0 关闭。
      streamUsage: env.opt("OPENAI_STREAM_USAGE") !== "0",
      // GPT-5 系列只接受 max_completion_tokens，非流式请求需要改名后再发。
      maxTokensField: "max_completion_tokens",
      // 官方 API 对未知字段严格，移除默认 query 里继承的 parameters。
      strictBody: true
    },
    "深度求索": {
      url: "https://api.deepseek.com/chat/completions",
      authorization: "Bearer " + env.opt("API_KEY_DEEPSEEK"),
    },
     "MiniMax": {
      url: "https://api.minimax.io/v1/chat/completions",
      authorization: "Bearer " + env.opt("MINIMAX_API_KEY"),
    }
  },
  commissionRate: {
    contentPublisher: 0.7,
    contentTransfer: 0.1,
    toolDeveloper: 0.2
  },
  taxRateMap: {
    modelRouter: 0.1,
    "白山云": 0.1
  },
  // token 计费口径：1 元 = 1000 积分，1 积分 = 1000 token（基准 0.001 积分/token）。
  // 各模型的 input / output 为「每 1 token 消耗多少积分」，即基准 × 模型倍率；
  // 不同大语言模型按各自倍率计费，输入 / 输出分开计价。
  tokenRateMap: {
    "claude-haiku-5-5": {
      "input": 0.0007,
      "output": 0.0035,
      "context": 1000000,
      "apiName": "modelmak",
      "from": "国外"
    },
    "gemini-3.8-flash": {
      "input": 0.004725,
      "output": 0.023625,
      "context": 128000,
      "apiName": "modelRouter",
      "from": "国外"
    },
    "gpt-6-luna": {
      "input": 0.0007,
      "output": 0.0035,
      "context": 200000,
      "apiName": "modelRouter",
      "from": "国外"
    },
    // 官方 OpenAI Chat Completions 模型。
    // 费率按官方美元价折算：1 美元 = 7 元、1 元 = 1000 积分（即 USD/百万 token × 0.007）。
    // GPT-5.2 Pro / Codex 只支持 Responses API，不在 Chat Completions 中提供。
    "gpt-5.2": {
      "input": 0.01225,
      "output": 0.098,
      "context": 400000,
      "apiName": "OpenAI",
      "from": "国外"
    },
    "gpt-5-mini": {
      "input": 0.00175,
      "output": 0.014,
      "context": 400000,
      "apiName": "OpenAI",
      "from": "国外"
    },
    "gpt-5-nano": {
      "input": 0.00035,
      "output": 0.0028,
      "context": 400000,
      "apiName": "OpenAI",
      "from": "国外"
    },
    "qwen4-max": {
      "input": 0.010,
      "output": 0.030,
      "context": 128000,
      "apiName": "通义千问",
      "from": "国内"
    },
    "qwen3.8-flash": {
      "input": 0.0008,
      "output": 0.0027,
      "context": 128000,
      "apiName": "通义千问",
      "from": "国内"
    },
    "qwen4-35b-a3b": {
      "input": 0.00045,
      "output": 0.0024,
      "context": 128000,
      "apiName": "通义千问",
      "from": "国内"
    },
    "MiniMax-M4": {
      "input": 0.0064,
      "output": 0.024,
      "context": 128000,
      "apiName": "MiniMax",
      "from": "国内"
    },
    "kimi-k3": {
      "input": 0.02,
      "output": 0.1,
      "context": 128000,
      "apiName": "月之暗面",
      "from": "国内"
    },
    "deepseek-v4-pro": {
      "input": 0.009,
      "output": 0.027,
      "context": 128000,
      "apiName": "深度求索",
      "from": "国内"
    },
    "deepseek-v4-flash": {
      "input": 0.003,
      "output": 0.009,
      "context": 128000,
      "apiName": "深度求索",
      "from": "国内"
    },
    "deepseek-flash": {
      "input": 0.003,
      "output": 0.009,
      "context": 128000,
      "apiName": "深度求索",
      "model": "deepseek-flash",
      "from": "国内"
    },

    "glm-5.4": {
      "input": 0.008,
      "output": 0.028,
      "context": 128000,
      "apiName": "智谱-文本生成",
      "from": "国内"
    },
    "glm-5.3-flash": {
      "input": 0.0008,
      "output": 0.0028,
      "context": 128000,
      "apiName": "智谱-文本生成",
      "from": "国内"
    },
  },
}

module.exports = data;
