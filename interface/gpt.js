let WebTool = require("../custom/WebTool.js");
let ConfigObject = require("../custom/ConfigObject.js");
const { configFile } = require("../custom/configFile.js");
let mmh3 = require("murmurhash3js");
let path = require("path");
let ObjectId = require("mongodb").ObjectId;
let Adapter = require("../custom/Adapter.js");
let ModelRate = require("../custom/ModelRate.js");
let t = path.resolve(__dirname, ".");
let tPath = t + "/config/" + "interface.js";
let cPath = configFile("common.js");
let commonData = new ConfigObject(cPath).data;
let interface = new ConfigObject(tPath);
let adapter = new Adapter(interface.data);
const { encode } = require("gpt-tokenizer");

// 计费基准：1 元 = 1000 积分；1 积分 = 1000 token → 0.001 积分/token。
// tokenRateMap 里的 input / output 是「每 1 token 消耗的积分」，即基准 × 模型倍率。
const BASE_TOKEN_RATE = 0.001;

let awardPoints = function (
  folderName,
  amount,
  name,
  db,
  callback,
  documentId
) {
  console.log("奖励积分_: ", amount, folderName);
  WebTool.objectTool.dealIncome(
    db,
    {
      folderName: folderName + "",
      value: amount,
      documentId: documentId,
      name: name || "积分提成",
    },
    function (ret) {
      console.log("奖励积分: ", amount, folderName);
      if (typeof callback === "function") {
        callback(ret);
      }
    }
  );
};

let consumePoints = function (
  folderName,
  amount,
  name,
  db,
  callback,
  documentId
) {
  console.log("消费积分_: ", amount, folderName);
  WebTool.objectTool.dealExpenses(
    db,
    {
      folderName: folderName + "",
      value: amount,
      documentId: documentId,
      name: name || "算力消费",
    },
    function (ret) {
      console.log("消费积分: ", amount, folderName + "");
      if (typeof callback === "function") {
        callback(ret);
      }
    }
  );
};

let adjustQuery = function (req, db, callback) {
  let query = req.body;
  // SSRF 防护：客户端/文档指定的自定义模型地址仅允许公网 http(s)
  if (query && query.url) {
    try {
      WebTool.objectTool.assertSafePublicUrl(query.url);
    } catch (e) {
      return res.status(400).json({ ret: 1, message: e.message });
    }
  }
  let id = query.documentId;
  let hUrl = req.get("referer");
  id = id || WebTool.objectTool.urlQuery(hUrl, "id");
  if (id) {
    // 自定义接口，参数来源完全由前端传递，后端不做任何假设和补全
    WebTool.objectTool.dbQuery(
      db,
      "pptItem",
      { documentId: id },
      {},
      async (err, result) => {
        if (err) {
          console.error("查询文档时出错:", err);
          return res.status(500).send("Internal Server Error");
        }
        let doc = (result || [])[0] || {};
        let apiName = query.apiName || doc.apiName;
        if (apiName === "custom") {
          query.url = query.url || doc.platformUrl;
          try {
            WebTool.objectTool.assertSafePublicUrl(query.url);
          } catch (e) {
            return res.status(400).json({ ret: 1, message: e.message });
          }
          query.apiKey = query.apiKey || doc.apiKey;
          query.apiSecret = query.apiSecret || doc.apiSecret;
          query.inputPrice = doc.inputPrice;
          query.outputPrice = doc.outputPrice;
        }

        query.prompt = query.content =
          query.content || query.prompt || doc.prompt;

        query.knowledgeBase = query.knowledgeBase || "";
        //todo: get knowledge
        if (doc.knowledges) {
          try {
            let arr = doc.knowledges;
            if (typeof doc.knowledges === "string") {
              arr = JSON.parse(doc.knowledges);
            }
            let choice = await WebTool.objectTool.analyzeKnowledgeBase(query.context, arr);
            console.log("#choice: ", choice);
            if (choice !== "none") {
              for (let i = 0; i < arr.length; i++) {
                let item = arr[i];
                if (choice.search(item.name) !== -1) {
                  console.log("knowledge item: ", item);
                  let { list } = await WebTool.objectTool.fetchQuestionData({
                    db: db.db(),
                    table: "questionData",
                    condition: WebTool.mongoTool.normalizeQuery({ _id: item.id }),
                    sortField: { _id: 1 } // 可选：建议加上默认排序规范，避免 sortField 报错
                  });
                  console.log("knowledges results: ", list[0]);
                  if (list && list[0]) {
                    query.context = `严格以以下知识库内容作为第一事实来源回答问题；若问题超出知识库范围或无法从中获取答案，可在明确提醒用户超出当前知识库范围的前提下，给出具体且有参考价值的回答。
                    <<<KNOWLEDGE_BASE_FULL_CONTENT_START>>>${list[0].result}<<<KNOWLEDGE_BASE_FULL_CONTENT_END>>>
                    现在请回答：${query.context}
                    ` ;
                  }
                  break;
                }
              }
            }

          } catch (e) {
            console.log("知识库判断异常：", e);
          }
        }

        if (query.prompt) {
          query.prompt = query.prompt.bindData(query);
        }

        console.log("adjustQuery doc.documentId: ", doc.documentId);
        query.rootAccount = doc.rootAccount;
        query.apiName = apiName;
        query.model = query.model || doc.model;
        query.taxRate = doc.taxRate;
        query.documentId = doc.documentId;

        if (query.image) {
          query.image = query.image;
        }
        if (typeof callback) {
          callback(query);
        }
      }
    );
  } else {
    delete query.apiKey;
    delete query.url;
    if (typeof callback) {
      callback(query);
    }
  }
};

const Billing = {
  checkBalance: async (data, cost, db) => {
    try {
      const config = {
        projection: { tokenUsed: 1, tokenLimit: 1 },
      };

      // 假设将 WebTool 封装为返回 Promise 的版本
      const result = await WebTool.objectTool.findItems(
        db,
        "account",
        { folderName: Number(data.folderName) },
        config
      );

      console.log("查询账户信息 result: ", result);

      if (!result || result.length === 0) {
        return false;
      }

      const { tokenLimit = 0, tokenUsed = 0 } = result[0];

      console.log("账户信息: ", { tokenLimit, tokenUsed, cost });

      // 核心逻辑判断
      return tokenLimit - tokenUsed >= cost;
    } catch (err) {
      console.error("查询账户信息时出错:", err);
      return false;
    }
  },
  /**
   * token 费率解析：usage.tokenRateMap → ModelRate → exchangeRate；
   * 未命中任何配置时回落到 1 元 = 1000 积分、1 积分 = 1000 token 的基准费率
   * （0.001 积分/token）；不同大语言模型按 tokenRateMap 中的倍率计费。
   * custom 接口改用文档里填写的输入 / 输出单价（积分 / 百万 token）。
   */
  resolveTokenRate: (tQuery, usage) => {
    const model = String((tQuery && tQuery.model) || "api").toLocaleLowerCase();
    const override = (usage && usage.tokenRateMap) || {};
    // 模型名统一按小写比较，兼容 tokenRateMap 里的大小写（如 MiniMax-M4）。
    // 找不到配置时回落到 commonData.exchangeRate（= 0.001 的基准费率）。
    const lookupRate = (map) => {
      if (!map) return undefined;
      if (map[model] !== undefined) return map[model];
      const hit = Object.keys(map).find(function (key) {
        return key.toLowerCase() === model;
      });
      return hit === undefined ? undefined : map[hit];
    };
    let rate =
      lookupRate(override) ||
      lookupRate(ModelRate.getTokenRateMap()) ||
      commonData.exchangeRate ||
      BASE_TOKEN_RATE;

    if (typeof rate === "number") {
      rate = { input: rate, output: rate };
    } else {
      rate = Object.assign({}, rate);
    }

    if (tQuery && tQuery.apiName === "custom") {
      rate.input = (tQuery.inputPrice || 0) / 1000000 || BASE_TOKEN_RATE;
      rate.output = (tQuery.outputPrice || 0) / 1000000 || BASE_TOKEN_RATE;
    } else {
      rate.input = rate.input || BASE_TOKEN_RATE;
      rate.output = rate.output || BASE_TOKEN_RATE;
    }
    return rate;
  },

  /**
   * token → 积分（基准 1 积分 = 1000 token，模型按 tokenRateMap 的倍率计费）：
   *   基础积分 = prompt × input 费率 + completion × output 费率，不足 minCost 按 minCost；
   *   再乘平台折扣，最后叠加毛利（文档定向费率 → apiName 费率 → 全局 marginRate）；
   *   custom 自有文档自用时固定 100 点毛利。
   * 返回明细，供响应里的 usage 与结算共用，避免两处各算一套。
   */
  priceForTokens: (usage, tQuery, folderName) => {
    usage = usage || {};
    tQuery = tQuery || {};

    const promptTokens =
      usage.prompt_tokens === undefined ? 100 : Number(usage.prompt_tokens) || 0;
    const completionTokens =
      usage.completion_tokens === undefined
        ? 100
        : Number(usage.completion_tokens) || 0;
    const tokenRate = Billing.resolveTokenRate(tQuery, usage);

    let points = Math.floor(
      promptTokens * tokenRate.input + completionTokens * tokenRate.output
    );
    const minCost = Number(commonData.minCost);
    points = Math.floor(
      Math.max(isFinite(minCost) ? minCost : 10, points) *
        (commonData.discount || 1)
    );

    const documentId = tQuery.documentId || "";
    const apiName = tQuery.apiName || "";
    const root = tQuery.rootAccount || tQuery.agentId || "1714628260";

    const marginMap = commonData.marginMap || {};
    const taxRateMap = commonData.taxRateMap || {};
    let taxRate = documentId ? marginMap[documentId] : undefined;
    if (taxRate === undefined || taxRate === null) {
      taxRate = taxRateMap[apiName];
    }
    if (taxRate === undefined || taxRate === null) {
      taxRate = commonData.marginRate;
    }
    if (taxRate === undefined || taxRate === null) {
      taxRate = 0.1;
    }
    if (
      tQuery.taxRate !== undefined &&
      tQuery.taxRate !== null &&
      tQuery.taxRate !== ""
    ) {
      taxRate = Number(tQuery.taxRate);
    }

    let margin = Math.floor(points * taxRate);
    if (
      apiName === "custom" &&
      ((!documentId && !root) || root === String(folderName))
    ) {
      margin = 100;
    }

    return {
      promptTokens: promptTokens,
      completionTokens: completionTokens,
      tokenRate: tokenRate,
      points: points,
      margin: margin,
      taxRate: Number(taxRate) || 0,
      total: Math.floor(points + margin),
      model: String(tQuery.model || "api").toLocaleLowerCase(),
      apiName: apiName,
    };
  },

  /**
   * 兼容旧调用：只要总积分（aiStreamRequest 的动态余额检查用）。
   */
  tokensToCost: (promptTokens, completionTokens, tQuery, folderName) => {
    return Billing.priceForTokens(
      {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
      },
      tQuery,
      folderName
    ).total;
  },

  /**
   * 提成比例：params 显式 → common.commissionRate → default*Rate → 兜底。
   * 网关 / 流式 / 工具三条链路共用，避免同一笔消费在不同接口分成不同。
   */
  commissionRates: (params) => {
    params = params || {};
    const cfg = commonData.commissionRate || {};
    const pick = (value, configured, fallback, last) => {
      const candidates = [value, configured, fallback, last];
      for (let i = 0; i < candidates.length; i += 1) {
        if (candidates[i] !== undefined && candidates[i] !== null) {
          return Number(candidates[i]) || 0;
        }
      }
      return 0;
    };
    return {
      publish: pick(
        params.publishRate,
        cfg.contentPublisher,
        commonData.defaultPublishRate,
        0.7
      ),
      developer: pick(
        params.develeperRate,
        cfg.toolDeveloper,
        commonData.defaultDeveloperRate,
        0.2
      ),
      transfer: pick(
        params.transferRate,
        cfg.contentTransfer,
        commonData.defaultTransferRate,
        0.1
      ),
    };
  },

  /**
   * 按 token 计费（模型调用）：网关非流式之外的所有模型请求走这里。
   */
  recordUsage: async (data, params, status, db) => {
    data = data || {};
    params = params || {};
    const price = Billing.priceForTokens(
      data,
      {
        model: params.model,
        apiName: params.apiName,
        documentId: params.documentId,
        rootAccount: params.root,
        taxRate: params.taxRate,
      },
      params.folderName
    );

    params.margin = price.margin;
    params.tokenRate = price.tokenRate;

    console.log(
      "recordUsage pointCost: ",
      price.points,
      "margin: ",
      price.margin
    );

    await Billing.settlePoints(
      params,
      Object.assign({}, data, {
        pointsCost: price.total,
        points: price.points,
        margin: price.margin,
        taxRate: price.taxRate,
        tokenRate: price.tokenRate,
        model: price.model,
        type: data.type || "aigcText",
        label: data.label || "算力消费",
        /* 便于前端断线后判断这条记录是已完成还是中途失败的部分内容。 */
        generationStatus: data.generationStatus || status || "success",
      }),
      db
    );
  },

  /**
   * 按次 / 按字符计费（工具 API）：单价换算在 toolPlatforms.computeToolBilling()。
   *   data: { points, label, units, unit, priceCny, result }
   */
  chargePoints: async (data, params, db) => {
    data = data || {};
    params = params || {};

    let pointCost = Math.max(1, Math.floor(Number(data.points) || 0));
    pointCost = Math.max(1, Math.floor(pointCost * (commonData.discount || 1)));
    // 需要「最低消费」时在 common.js 配 toolMinCost（默认 0，保持与官方单价一致）
    const minPoints = Math.max(0, Math.floor(Number(commonData.toolMinCost) || 0));
    if (pointCost < minPoints) pointCost = minPoints;
    // 工具单价很小，用 ceil 保证小额调用也有 1 点毛利可分成
    params.margin = Math.ceil(pointCost * (params.marginRate || 0.1));

    const usage = {
      pointsCost: pointCost + params.margin,
      points: pointCost,
      margin: params.margin,
      units: Number(data.units) || 0,
      unit: data.unit || "request",
      priceCny: Number(data.priceCny) || 0,
      model: data.model || params.model || "tool",
      taxRate: Number(params.marginRate) || 0,
    };

    await Billing.settlePoints(
      params,
      Object.assign({}, data, {
        pointsCost: usage.pointsCost,
        type: "aigcTool",
        label: data.label ? data.label + " 调用" : "工具调用",
      }),
      db
    );

    return usage;
  },

  /**
   * 统一结算收尾：扣积分 → 写用量记录 → 发放发布者 / 开发者 / 传播者提成。
   * 三条链路（网关非流式 / 流式 / 工具）都走这里，账目与分成只有一份实现。
   *
   *   params: { folderName, root, agentId, from, documentId, marginRate, sessionData }
   *   data:   { pointsCost, margin, type, label, result, ...记录字段 }
   */
  settlePoints: async (params, data, db) => {
    const pointsCost = Math.max(
      0,
      Math.floor(Number(data && data.pointsCost) || 0)
    );
    if (!pointsCost) return;

    params.pointsCost = pointsCost;
    // 会话级用量（部分页面用 session 里的 tokenUsed 做进度展示）
    if (params.sessionData && typeof params.sessionData === "object") {
      params.sessionData.tokenUsed =
        (Number(params.sessionData.tokenUsed) || 0) + pointsCost;
    }

    const rates = Billing.commissionRates(params);

    consumePoints(
      params.folderName,
      pointsCost,
      (data && data.label) || "算力消费",
      db,
      async (ret) => {
        try {
          let defaultId = "1714628260";
          Object.assign(params, data);
          params.pointsCost = pointsCost;
          params.type = (data && data.type) || "aigcText";

          recordRequestItem(params, "questionData", db, () => {
            params.root = params.root || defaultId;
            if (!params.root) return;

            console.log("_奖励发布者: ", params.root);
            awardPoints(
              params.root,
              Math.ceil((Number(params.margin) || 0) * rates.publish),
              "发布者-奖励提成",
              db,
              () => {
                params.agentId = params.agentId || defaultId;
                console.log("_奖励开发商: ", params.agentId);
                awardPoints(
                  params.agentId,
                  Math.ceil((Number(params.margin) || 0) * rates.developer),
                  "开发者-奖励提成",
                  db,
                  () => {
                    params.from = params.from || defaultId;
                    if (
                      params.from === params.root ||
                      params.from === params.folderName
                    ) {
                      params.from = defaultId;
                    }
                    console.log("_奖励传播者: ", params.from);
                    awardPoints(
                      params.from,
                      Math.ceil((Number(params.margin) || 0) * rates.transfer),
                      "传播者-奖励提成",
                      db,
                      () => {
                        db.close();
                      },
                      params.documentId
                    );
                  },
                  params.documentId
                );
              },
              params.documentId
            );
          }).catch((e) => {
            console.log("recordRequestItem err: ", e);
            try {
              db.close();
            } catch (closeErr) {
              console.log("db close err: ", closeErr);
            }
          });
        } catch (e) {
          console.log("recordRequestItem err: ", e);
        }
      },
      params.documentId
    );
  },
};

let aiRequestConfirm = function (req, res, db, recordId, recordIdText) {
  adjustQuery(req, db, (query) => {
    _aiRequestConfirm(query, req, res, db, recordId, recordIdText);
  });
};

let _aiRequestConfirm = function (query, req, res, db, recordId, recordIdText) {
  let sData = req.session.data;
  let tQuery = JSON.parse(JSON.stringify(query));
  let config = interface.data[tQuery.apiName] || {};
  // 应用助手的调试运行需要拿到过程提示与推理文本；普通调用不额外回传，
  // 避免把可能很长的提示 / 思考内容带进所有生成响应。
  let debugEnabled = !!(query && query.__appAssistantDebug === true);
  if (debugEnabled) {
    delete query.__appAssistantDebug;
    delete tQuery.__appAssistantDebug;
  }
  if (typeof config.qCallback === "function") {
    query = config.qCallback(tQuery);
  }
  // GPT-5 等模型拒绝 max_tokens，按供应商声明的字段名改名（仅非流式路径；
  // 流式路径会直接移除 max_tokens，避免被上游截断）。
  if (config.maxTokensField && query.max_tokens !== undefined) {
    query[config.maxTokensField] = query.max_tokens;
    delete query.max_tokens;
  }
  if (config.strictBody) {
    delete query.parameters;
  }
  delete query.apiName;
  delete query.apiKey;
  delete query.apiSecret;
  delete query.from;
  delete query.fromAccount;
  delete query.agentId;
  delete query.rootAccount;
  delete query.root;
  delete query.context;
  delete query.content;
  delete query.url;
  let debugPrompt = "";
  if (debugEnabled) {
    debugPrompt = extractPromptForDebug(query, config.protocol || "openai");
  }
  try {
    let start = new Date().getTime();
    adapter[tQuery.apiName](
      query,
      (tData) => {
        // ---------- 1. 基础兜底 ----------
        tData = tData || {};

        // 明确 raw 数据来源
        let raw = Object.prototype.hasOwnProperty.call(tData, "data")
          ? tData.data
          : tData;

        let rData;
        let usage = {};

        // ---------- 2. Binary 判定（最关键） ----------
        const isBinary =
          (typeof Buffer !== "undefined" && Buffer.isBuffer(raw)) ||
          raw instanceof ArrayBuffer ||
          raw instanceof Uint8Array;

        // ---------- 3. Binary 管线 ----------
        if (isBinary) {
          rData = {
            ret: 0,
            result: raw, // 直接透传 binary
            usage: {},
          };
        }
        // ---------- 4. String（JSON / base64 / dataUrl） ----------
        else if (typeof raw === "string") {
          rData = {
            ret: 0,
            result: raw,
            usage: {},
          };
        }
        // ---------- 5. Object（标准 JSON 管线） ----------
        else if (typeof raw === "object" && raw !== null) {
          rData = raw;
          // 统一约定字段（不覆盖已有值）
          rData.ret = typeof rData.ret === "number" ? rData.ret : 0;
          rData.usage = rData.usage || {};
        } else {
        }

        let debugReasoning = "";
        if (debugEnabled && rData) {
          try {
            let debugChoice = Array.isArray(rData.choices)
              ? rData.choices[0]
              : null;
            debugReasoning =
              extractReasoningDelta({}, debugChoice, rData) || "";
          } catch (e) {
            debugReasoning = "";
          }
        }

        if (typeof config.rCallback === "function") {
          rData.apiName = tQuery.apiName;
          usage = config.rCallback(rData);
          if (usage) rData.usage = usage;
        }

        rData.apiName = tQuery.apiName;
        if (debugEnabled) {
          rData.__appAssistantDebug = {
            prompt: debugPrompt,
            reasoning: debugReasoning,
          };
        }
        let gap = Number(new Date().getTime() - start);
        console.log(
          "请求耗时 gap: ",
          gap,
          usage.prompt_tokens,
          usage.completion_tokens
        );
        if (gap < 5 * 60 * 1000 + 300) {
          // 超过 300 秒，算为请求失败
          const agentId = req.body.agentId || "1714628260";
          const from = req.body.fromAccount || req.body.from || agentId;
          const root = req.body.rootAccount || agentId;
          const hUrl = req.get("referer");
          const documentId =
            query.documentId ||
            WebTool.objectTool.urlQuery(hUrl, "id") ||
            hUrl ||
            tQuery.documentId;

          // 费率 / 毛利 / 折扣与 recordUsage、chargePoints 共用同一套换算
          const price = Billing.priceForTokens(usage, tQuery, sData.folderName);

          const responseUsage = Object.assign({}, usage);
          delete responseUsage.tokenRateMap;
          responseUsage.prompt_tokens = price.promptTokens;
          responseUsage.completion_tokens = price.completionTokens;
          responseUsage.pointsCost = price.total;
          responseUsage.points = price.points;
          responseUsage.margin = price.margin;
          responseUsage.taxRate = price.taxRate;
          responseUsage.tokenRate = price.tokenRate;
          responseUsage.model = price.model;
          responseUsage.recordId = recordIdText;

          rData.model = price.model;
          rData.usage = responseUsage;
          rData.recordId = recordIdText;

          // 先回数据，再异步结算，避免计费拖慢响应
          WebTool.requestTool.sendData(rData, req, res);

          (async () => {
            try {
              let recordData = rData.data || responseUsage.result || "";
              if (responseUsage.type === "aigcImage") {
                const compressed =
                  (await WebTool.objectTool.compressImageNode(recordData, {
                    maxWidth: 900,
                    targetSizeKb: 150,
                  })) || { base64: "" };
                recordData = compressed.base64;
              } else if (typeof recordData !== "string") {
                recordData = JSON.stringify(recordData);
              }

              await Billing.settlePoints(
                {
                  folderName: sData.folderName,
                  root: root,
                  agentId: agentId,
                  from: from,
                  documentId: documentId,
                  sessionData: sData,
                  context: req.body.context,
                },
                Object.assign({}, responseUsage, {
                  pointsCost: price.total,
                  points: price.points,
                  margin: price.margin,
                  taxRate: price.taxRate,
                  tokenRate: price.tokenRate,
                  apiName: rData.apiName,
                  documentId: tQuery.documentId || documentId,
                  folderName: sData.folderName,
                  model: price.model,
                  root: root,
                  created: rData.created || new Date().getTime(),
                  result: recordData,
                  data: recordData,
                  baseId: tQuery.baseContent
                    ? mmh3.x64.hash128(tQuery.baseContent, 31)
                    : "default",
                  type: responseUsage.type || "aigcText",
                  label: "算力消费",
                  _id: recordId,
                  recordId: recordIdText,
                }),
                db
              );
            } catch (e) {
              console.warn("[aiGatewayRequest] 积分结算失败:", e && e.message);
            }
          })();
        } else {
          console.log("超过 300 秒:", gap);
          WebTool.requestTool.sendData(rData, req, res);
        }
      },
      tQuery,
      (err) => {
        console.error("请求出错: ", err);
        res
          .status(err.status || 500)
          .json({
            ret: 1,
            message: err.message || "请求失败",
            data: err.data || null,
          });
      }
    );
  } catch (e) {
    WebTool.requestTool.sendData(
      {
        ret: 1,
        error: e.toString(),
        message: "当前接口调用失败, 请稍后再试。",
      },
      req,
      res
    );
  }
};

// 基于内容生成稳定版本 ID：JSON 内容按规范化后的 JSON 计算，普通文本按原文计算。
let buildRequestVersionId = function (result) {
  let temp = result;

  try {
    if (result) {
      const json = WebTool.objectTool.extractJSON(result);
      temp = JSON.stringify(json);
    }
  } catch (e) { }

  return mmh3.x64.hash128(temp || "", 31);
};

// 生成作品记录 id：aiStreamRequest / aiGatewayRequest 在请求开始时先分配，
// 写库时作为 questionData._id，并随响应返回给前端，供后续工具调用关联。
let createRecordId = function () {
  return new ObjectId();
};

// 把字符串 / ObjectId 统一成合法的 ObjectId，非法值返回 null。
let normalizeRecordId = function (value) {
  if (!value) return null;
  if (value instanceof ObjectId) return value;
  const text = String(value);
  return /^[0-9a-fA-F]{24}$/.test(text) ? new ObjectId(text) : null;
};

// 统一整理待写入 questionData 的记录：
// - 默认分享（isShare 统一存为字符串 "true"，与查询端过滤规则保持一致）
// - 每条记录按自身 result 计算 versionId，避免批量写入时共用同一个版本号
// - 写入 _time；显式传入的 _id 会被保留（作品 / 工具记录用预生成 id 关联）
let normalizeRequestItem = function (item) {
  const rawIsShare = item.isShare;
  let isShare = "true";

  if (rawIsShare === false || rawIsShare === "false" || rawIsShare === 0 || rawIsShare === "0") {
    isShare = "false";
  } else if (rawIsShare !== undefined && rawIsShare !== null && rawIsShare !== "") {
    isShare = "true";
  }

  const newItem = {
    ...item,
    versionId: buildRequestVersionId(item.result),
    isShare,
    viewCount: Number(item.viewCount) || 0,
    _time: Date.now(),
  };

  if (
    newItem._id === undefined ||
    newItem._id === null ||
    newItem._id === ""
  ) {
    delete newItem._id;
  } else {
    const recordId = normalizeRecordId(newItem._id);
    if (recordId) newItem._id = recordId;
    else delete newItem._id;
  }

  return newItem;
};

// 带 _id 的作品记录以 _id 为幂等键写入：
// 生成记录（aiStreamRequest / aiGatewayRequest）与首次版本存档（putQuestionData）
// 共用同一个 _id。谁先写入谁创建，后写入的一方只补自己的字段，
// 既不会产生第二份副本，也不会因为 duplicate key 丢掉计费 / 提成。
let isDuplicateKeyError = function (err) {
  if (!err) return false;
  if (err.code === 11000 || err.code === 11001) return true;
  const writeErrors =
    err.writeErrors || (err.result && err.result.writeErrors) || [];
  return (
    Array.isArray(writeErrors) &&
    writeErrors.some(
      (item) => item && (item.code === 11000 || item.code === 11001)
    )
  );
};

let upsertExplicitIdItems = async function (tObject, items) {
  const billingFields = [
    "pointsCost",
    "points",
    "margin",
    "taxRate",
    "tokenRate",
    "model",
    "usage",
    "apiName",
    "units",
    "unit",
    "priceCny",
    "created",
    "root",
    "agentId",
    "from",
    "documentId",
    "recordId",
    "baseId",
  ];
  let insertedCount = 0;
  let upsertedCount = 0;

  for (const item of items) {
    if (item._id === undefined) {
      // 同一批里混入无 _id 的记录时沿用普通插入；重复内容由调用方去重。
      try {
        await tObject.insertOne(item);
        insertedCount += 1;
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err;
      }
      continue;
    }

    const setOnInsert = { ...item };
    delete setOnInsert._id;

    const set = {};
    billingFields.forEach((field) => {
      if (item[field] !== undefined) {
        set[field] = item[field];
        // 同一路径不能同时出现在 $set 与 $setOnInsert 中。
        delete setOnInsert[field];
      }
    });

    const updateDoc = { $setOnInsert: setOnInsert };
    if (Object.keys(set).length) updateDoc.$set = set;

    const updated = await tObject.updateOne(
      { _id: item._id },
      updateDoc,
      { upsert: true }
    );

    const matchCount = Number(
      updated && (updated.matchedCount !== undefined
        ? updated.matchedCount
        : updated.n)
    ) || 0;
    if (matchCount > 0) upsertedCount += 1;
    else insertedCount += 1;
  }

  return { insertedCount, upsertedCount };
};

let recordRequestItem = async function (
  qItem,
  tName = "questionData",
  db,
  callback,
  uniqueFields = ["versionId", "folderName", "documentId"] // 指定哪些字段组合唯一
) {
  const dbItem = db.db();
  const tObject = dbItem.collection(tName);

  // 单条与批量写入走同一套默认值整理逻辑
  const tData = (Array.isArray(qItem) ? qItem : [qItem]).map(normalizeRequestItem);

  try {
    // 显式带 _id 的记录（作品 / 工具调用）不再做内容去重：
    // 该 id 已经随生成响应返回给前端，必须保证库里能查到。
    let insertList = tData;

    if (!tData.some((item) => item._id !== undefined)) {
      // 构建去重查询条件
      const orConditions = tData.map((item) => {
        const condition = {};

        uniqueFields.forEach((field) => {
          condition[field] = item[field];
        });

        return condition;
      });

      // 查询已存在的数据
      const existsList = await tObject
        .find({
          $or: orConditions,
        })
        .toArray();

      // 构建已存在 key 集合
      const existsSet = new Set(
        existsList.map((item) =>
          uniqueFields.map((field) => item[field]).join("::")
        )
      );

      // 过滤重复数据
      insertList = tData.filter((item) => {
        const key = uniqueFields.map((field) => item[field]).join("::");

        return !existsSet.has(key);
      });
    }

    // 没有需要插入的数据
    if (insertList.length === 0) {
      if (typeof callback === "function") {
        callback({
          insertedCount: 0,
          message: "No new data inserted",
        });
      }

      return;
    }

    // 批量插入
    let result;
    try {
      result = await tObject.insertMany(insertList);
    } catch (err) {
      // 版本存档可能已经用同一个 recordId 先写入（并发的 putQuestionData）。
      // 此时按 _id 幂等补写，而不是把它当成失败丢掉。
      if (!isDuplicateKeyError(err)) throw err;
      console.warn(
        "[recordRequestItem] duplicate _id, fallback to idempotent upsert"
      );
      result = await upsertExplicitIdItems(tObject, insertList);
    }

    if (typeof callback === "function") {
      callback(result);
    }

    return result;
  } catch (err) {
    console.error("recordRequestItem error:", err);
    throw err;
  }
};

// ============================================================
// 协议适配器：把各家原生流统一成 { content, reasoning, usage, done }
// ============================================================

/**
 * 兼容各家 reasoning 字段的差异：
 * - DeepSeek / 智谱 / 硅基流动：delta.reasoning_content
 * - OpenRouter / 部分网关：delta.reasoning
 * - 部分 OpenAI 兼容实现：delta.thinking / delta.thought
 * - reasoning_details：数组，元素可能是 { text } / { content } / { summary }
 * - 非流式兜底：choice.message.reasoning_content / 顶层 json.reasoning_content
 */
function collectReasoningText(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") return item;
        if (!item || typeof item !== "object") return "";
        const direct =
          item.text ||
          item.summary ||
          item.reasoning ||
          item.reasoning_content ||
          "";
        return (
          collectReasoningText(direct) || collectReasoningText(item.content)
        );
      })
      .join("");
  }
  if (typeof value === "object") {
    const direct =
      value.text ||
      value.summary ||
      value.reasoning ||
      value.reasoning_content ||
      "";
    return collectReasoningText(direct) || collectReasoningText(value.content);
  }
  return "";
}

function extractReasoningDelta(delta, choice, json) {
  const message = (choice && choice.message) || {};
  const candidates = [
    delta && delta.reasoning_content,
    delta && delta.reasoning,
    delta && delta.thinking,
    delta && delta.thought,
    delta && delta.reasoning_details,
    message.reasoning_content,
    message.reasoning,
    json && json.reasoning_content,
    json && json.reasoning,
    json && json.thinking,
  ];
  for (const value of candidates) {
    const text = collectReasoningText(value);
    if (text) return text;
  }
  return "";
}

const ProtocolAdapters = {
  /**
   * OpenAI 兼容系：GPT / DeepSeek / Kimi / 通义 / 智谱 / Grok / OpenRouter...
   */
  openai: {
    // 是否使用 JSON Array 流（Gemini 专用，openai 固定 false）
    isJsonArrayStream: false,
    parse(eventName, json) {
      const choice = json.choices?.[0];
      if (!choice) {
        // 少数网关把 reasoning 放在事件顶层、不带 choices
        const reasoning = extractReasoningDelta({}, null, json);
        if (reasoning || json.usage) {
          return {
            reasoning,
            usage: json.usage
              ? normalizeUsage(json.usage, "openai")
              : undefined,
          };
        }
        return {};
      }
      const delta = choice.delta || {};
      return {
        content: delta.content || "",
        reasoning: extractReasoningDelta(delta, choice, json),
        usage: json.usage ? normalizeUsage(json.usage, "openai") : undefined,
        done: choice.finish_reason != null,
      };
    },
  },

  /**
   * Anthropic Claude 原生 /v1/messages
   */
  claude: {
    isJsonArrayStream: false,
    parse(eventName, json) {
      switch (eventName || json.type) {
        case "message_start":
          return {
            usage: json.message?.usage
              ? normalizeUsage(json.message.usage, "claude")
              : undefined,
          };
        case "content_block_delta": {
          const d = json.delta || {};
          if (d.type === "text_delta") return { content: d.text || "" };
          if (d.type === "thinking_delta")
            return { reasoning: d.thinking || "" };
          if (d.type === "input_json_delta") {
            // 工具调用增量（如需支持 function calling 可在此扩展）
            return {};
          }
          return {};
        }
        case "message_delta":
          return {
            usage: json.usage
              ? normalizeUsage(json.usage, "claude")
              : undefined,
          };
        case "message_stop":
          return { done: true };
        case "ping":
        case "content_block_start":
        case "content_block_stop":
        default:
          return {};
      }
    },
  },

  /**
   * Google Gemini —— SSE 模式（推荐，URL 加 ?alt=sse）
   */
  gemini: {
    isJsonArrayStream: false,
    parse(eventName, json) {
      const cand = json.candidates?.[0];
      const parts = (cand && cand.content && cand.content.parts) || [];
      const content = parts
        .filter((part) => !part.thought)
        .map((part) => part.text || "")
        .join("");
      const reasoning = parts
        .filter((part) => part.thought)
        .map((part) => part.text || "")
        .join("");
      return {
        content,
        reasoning,
        usage: json.usageMetadata
          ? normalizeUsage(json.usageMetadata, "gemini")
          : undefined,
        done: cand?.finishReason != null,
      };
    },
  },

  /**
   * Google Gemini —— JSON Array 流模式（官方默认 streamGenerateContent）
   * 需要增量 JSON 解析，复用 gemini 的 parse
   */
  "gemini-json": {
    isJsonArrayStream: true,
    parse(eventName, json) {
      return ProtocolAdapters.gemini.parse(eventName, json);
    },
  },
};

/**
 * 将各家 usage 字段映射成 OpenAI 风格
 */
function normalizeUsage(u, from) {
  if (!u) return undefined;
  if (from === "claude") {
    const p = u.input_tokens ?? 0;
    const c = u.output_tokens ?? 0;
    return {
      prompt_tokens: p,
      completion_tokens: c,
      total_tokens: p + c,
      _source: "upstream",
    };
  }
  if (from === "gemini") {
    return {
      prompt_tokens: u.promptTokenCount ?? 0,
      completion_tokens: u.candidatesTokenCount ?? 0,
      total_tokens:
        u.totalTokenCount ??
        (u.promptTokenCount ?? 0) + (u.candidatesTokenCount ?? 0),
      _source: "upstream",
    };
  }
  // openai
  return {
    prompt_tokens: u.prompt_tokens ?? 0,
    completion_tokens: u.completion_tokens ?? 0,
    total_tokens:
      u.total_tokens ?? (u.prompt_tokens ?? 0) + (u.completion_tokens ?? 0),
    _source: "upstream",
  };
}

// ============================================================
// SSE 行解析器（流式，处理跨 chunk 边界）
// ============================================================
function createSSELineParser(onEvent) {
  let buffer = "";
  let currentEvent = "";
  let currentData = [];

  const dispatch = () => {
    if (currentData.length === 0 && !currentEvent) return;
    const data = currentData.join("\n");
    const evt = currentEvent;
    currentEvent = "";
    currentData = [];
    onEvent(evt, data);
  };

  return {
    feed(text) {
      buffer += text;
      let idx;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        let line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        if (line.endsWith("\r")) line = line.slice(0, -1);

        if (line === "") {
          dispatch();
          continue;
        } // 空行 = 事件结束
        if (line.startsWith(":")) continue; // 注释（心跳）
        if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          currentData.push(line.slice(5).replace(/^ /, ""));
        }
        // id:/retry: 忽略
      }
    },
    flush() {
      if (buffer) {
        const tail = buffer;
        buffer = "";
        if (tail.startsWith("data:")) currentData.push(tail.slice(5).trim());
      }
      dispatch();
    },
  };
}

// ============================================================
// JSON Array 流解析器（Gemini 原生默认格式）
// 流格式示例：[ {...} ,\r\n {...} ,\r\n {...} ]
// 用轻量状态机做括号深度追踪，兼顾字符串/转义
// ============================================================
function createJsonArrayParser(onObject) {
  let buf = "";
  let depth = 0;
  let inStr = false;
  let esc = false;
  let started = false;
  let objStart = -1;

  return {
    feed(text) {
      buf += text;
      for (let i = buf.length - text.length; i < buf.length; i++) {
        const ch = buf[i];
        if (!started) {
          if (ch === "[") started = true;
          continue;
        }
        if (inStr) {
          if (esc) {
            esc = false;
            continue;
          }
          if (ch === "\\") {
            esc = true;
            continue;
          }
          if (ch === '"') {
            inStr = false;
          }
          continue;
        }
        if (ch === '"') {
          inStr = true;
          continue;
        }
        if (ch === "{") {
          if (depth === 0) objStart = i;
          depth++;
        } else if (ch === "}") {
          depth--;
          if (depth === 0 && objStart !== -1) {
            const slice = buf.slice(objStart, i + 1);
            objStart = -1;
            try {
              onObject(JSON.parse(slice));
            } catch (_) { }
          }
        }
      }
      // 保留尚未闭合的尾部，避免内存无限增长
      if (depth === 0 && objStart === -1) {
        buf = "";
      } else if (objStart > 0) {
        buf = buf.slice(objStart);
        objStart = 0;
      }
    },
    flush() {
      /* JSON array 模式不需要 flush 尾部 */
    },
  };
}

// ============================================================
// Token 节流累计器
// ============================================================
function createTokenCounter(
  encode,
  { charThreshold = 50, timeThreshold = 300 } = {}
) {
  let pending = "";
  let total = 0;
  let lastTime = Date.now();

  return {
    add(text) {
      if (text) pending += text;
    },
    get() {
      return total + (pending ? estimate(pending) : 0);
    },
    flush(force = false) {
      const now = Date.now();
      if (
        !force &&
        pending.length < charThreshold &&
        now - lastTime < timeThreshold
      )
        return total;
      if (pending) {
        total += encode(pending).length;
        pending = "";
        lastTime = now;
      }
      return total;
    },
    // 尚未 encode 前的估算值（用于实时展示，最终 flush 后会被真实值替代）
  };
  // 粗略估算：中文 ~1 token/字，英文 ~0.25 token/字。这里简化为 chars 即可
  function estimate(s) {
    return Math.ceil(s.length);
  }
}

function extractPromptText(query, protocol) {
  try {
    if (protocol === "claude") {
      const sys =
        typeof query.system === "string"
          ? query.system
          : Array.isArray(query.system)
            ? query.system.map((s) => s.text || "").join("")
            : "";
      const msgs = (query.messages || [])
        .map((m) => {
          if (typeof m.content === "string") return m.content;
          if (Array.isArray(m.content)) {
            return m.content.map((c) => c.text || "").join("");
          }
          return "";
        })
        .join("");
      return sys + msgs;
    }
    if (protocol.startsWith("gemini")) {
      const contents = query.contents || [];
      return contents
        .map((c) => (c.parts || []).map((p) => p.text || "").join(""))
        .join("");
    }
    // openai
    return (query.messages || [])
      .map((m) =>
        typeof m.content === "object"
          ? JSON.stringify(m.content)
          : m.content || ""
      )
      .join("");
  } catch {
    return "";
  }
}

// 调试展示用：把实际发给模型的多条提示按段拼起来（不改变 token 估算用的
// extractPromptText，避免为了显示引入额外的 token 偏差）。
function extractPromptForDebug(query, protocol) {
  if (!query || typeof query !== "object") return "";
  const contentText = (content) => {
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((item) =>
          typeof item === "string" ? item : contentText(item && item.text)
        )
        .join("");
    }
    if (content && typeof content === "object") {
      if (typeof content.text === "string") return content.text;
      try {
        return JSON.stringify(content);
      } catch (e) {
        return "";
      }
    }
    return "";
  };
  try {
    const parts = [];
    if (protocol === "claude") {
      const sys = Array.isArray(query.system)
        ? query.system.map((item) => contentText(item && item.text)).join("")
        : contentText(query.system);
      if (sys) parts.push(sys);
      (query.messages || []).forEach((message) => {
        const value = contentText(message && message.content);
        if (value) parts.push(value);
      });
      return parts.join("\n\n");
    }
    if (typeof protocol === "string" && protocol.startsWith("gemini")) {
      (query.contents || []).forEach((item) => {
        (item && item.parts ? item.parts : []).forEach((part) => {
          const value = contentText(part && part.text);
          if (value) parts.push(value);
        });
      });
      return parts.join("\n\n");
    }
    (query.messages || []).forEach((message) => {
      const value = contentText(message && message.content);
      if (value) parts.push(value);
    });
    if (parts.length) return parts.join("\n\n");
    if (typeof query.prompt === "string") return query.prompt;
    if (typeof query.content === "string") return query.content;
    if (typeof query.text === "string") return query.text;
  } catch (e) {
    return "";
  }
  return "";
}

let data = {
  aiStreamRequest: {
    method: "post",
    dbItem: "visualTool",
    CORS: true,
    requiredScope: "ai:chat",
    callback: async function (req, res, dbInfo, db) {
      // ─────────────────────────────────────────────
      // 0. 基础校验
      // ─────────────────────────────────────────────
      const sessionData = req.session.data || {};
      if (!sessionData || sessionData.folderName === undefined) {
        return WebTool.requestTool.sendData(
          { ret: 1, message: "请先登录账号。" },
          req,
          res
        );
      }
      /* 数学微课走“断线后服务端继续生成、按 recordId 找回”的恢复模式。
         其他调用方不传这个标记，保持原来的断开即中止行为。 */
      const resumeAfterDisconnect = !!!(req.body && req.body.__resumeOnDisconnect === true);

      // 本次生成对应的 questionData 记录 id：随 SSE 先发给前端，
      // 后续工具调用带上它就能挂到这条作品记录下。
      const recordId = createRecordId();
      const recordIdText = recordId.toHexString();
      console.log("[aiStreamRequest] recordId:", recordIdText);

      // ─────────────────────────────────────────────
      // 1. 预校验余额（100 积分保证金）
      // ─────────────────────────────────────────────
      if (commonData.pointsSwitch) {
        const balanceOk = await Billing.checkBalance(sessionData, 100, db);
        if (!balanceOk) {
          return WebTool.requestTool.sendData(
            { ret: 2, message: "积分余额不足，请充值。" },
            req,
            res
          );
        }
      }

      // ─────────────────────────────────────────────
      // 2. SSE 响应头
      // ─────────────────────────────────────────────
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof res.flushHeaders === "function") res.flushHeaders();

      // ─────────────────────────────────────────────
      // 3. 生命周期管理
      // ─────────────────────────────────────────────
      const abortController = new AbortController();
      let clientClosed = false;
      let finished = false;
      let heartbeatTimer;

      const cleanup = () => {
        if (finished) return;
        finished = true;
        clearInterval(heartbeatTimer);
        if (!res.writableEnded) {
          try {
            res.end();
          } catch (_) {
            /* ignore */
          }
        }
      };

      const handleClientDisconnect = () => {
        if (finished) return;
        clientClosed = true;
        if (resumeAfterDisconnect) {
          /* 不中止上游，不立即 end 响应；继续读取上游并落库。
             浏览器侧可用首屏 SSE 已拿到的 recordId 轮询取回结果。 */
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
          return;
        }
        abortController.abort();
        cleanup();
      };
      req.on("close", handleClientDisconnect);
      /* 某些代理 / WebView 会先断响应再断请求；两端都监听，避免漏掉移动端断线。 */
      res.on("close", handleClientDisconnect);

      // ─────────────────────────────────────────────
      // 4. 带背压的 SSE 写入工具
      // ─────────────────────────────────────────────
      const safeWrite = (chunk) => {
        if (clientClosed || res.writableEnded) return false;
        const ok = res.write(chunk);
        if (typeof res.flush === "function") res.flush();
        return ok;
      };

      /**
       * 发送 SSE 事件，遇到背压时等待 drain
       * @param {object} payload - 事件数据（自动 JSON 序列化）
       */
      const writeEvent = async (payload) => {
        const ok = safeWrite(`data: ${JSON.stringify(payload)}\n\n`);
        if (!ok && !clientClosed) {
          await new Promise((resolve) => {
            const onDrain = () => {
              res.off("close", onAbort);
              resolve();
            };
            const onAbort = () => {
              res.off("drain", onDrain);
              resolve();
            };
            res.once("drain", onDrain);
            res.once("close", onAbort);
          });
        }
      };

      // ─────────────────────────────────────────────
      // 5. 心跳（防止代理层超时断连）
      // ─────────────────────────────────────────────
      heartbeatTimer = setInterval(() => {
        if (!clientClosed && !res.writableEnded) {
          safeWrite(`: ping ${Date.now()}\n\n`);
        }
      }, 15_000);

      // 先告知前端本次生成记录的 id，工具调用可立即带上它。
      await writeEvent({ recordId: recordIdText });

      // ─────────────────────────────────────────────
      // 6. Token 节流计数器
      // ─────────────────────────────────────────────
      const completionCounter = createTokenCounter(encode, {
        charThreshold: 50,
        timeThreshold: 300,
      });

      // ─────────────────────────────────────────────
      // 7. 主流程（将回调式 adjustQuery 包装为 Promise）
      // ─────────────────────────────────────────────

      // 提升到 try/catch 外层，确保 catch 和最终计费均可访问
      let promptTokensLocal = 0;
      let fullContent = "";
      let upstreamUsage = null;
      let tQueryRef = null; // 持有 adjustQuery 注入后的 query 引用
      let clientInfo = null;

      try {
        // 将 callback-based adjustQuery 转为 Promise
        const tQuery = await new Promise((resolve, reject) => {
          adjustQuery(req, db, (q) => {
            try {
              resolve(q);
            } catch (e) {
              reject(e);
            }
          });
        });

        tQueryRef = tQuery;
        /* 恢复标记只属于宿主控台与浏览器通信，不能传给模型供应商。 */
        clientInfo = tQuery && tQuery.__clientInfo && typeof tQuery.__clientInfo === "object"
          ? {
              isWechat: !!tQuery.__clientInfo.isWechat,
              isMobile: !!tQuery.__clientInfo.isMobile,
              viewport: String(tQuery.__clientInfo.viewport || "").slice(0, 32),
              ua: String(tQuery.__clientInfo.ua || "").slice(0, 300),
            }
          : null;
        if (tQuery) {
          delete tQuery.__resumeOnDisconnect;
          delete tQuery.__clientInfo;
        }
        const debugEnabled = !!(tQuery && tQuery.__appAssistantDebug === true);
        if (debugEnabled) delete tQuery.__appAssistantDebug;
        // apiConfig = interface.data[tQuery.apiName];

        const apiName = tQuery.apiName || "深度求索";
        let apiConfig = interface.data[apiName]; // 避免使用保留字 `interface`

        if (!apiConfig) {
          return WebTool.requestTool.sendData(
            { ret: 1, message: "暂不支持该 AI 模型。" },
            req,
            res
          );
        }

        const protocol = apiConfig.protocol || "openai";
        const adapter = ProtocolAdapters[protocol];
        if (!adapter) {
          return WebTool.requestTool.sendData(
            { ret: 1, message: `未知协议: ${protocol}` },
            req,
            res
          );
        }

        // ── 7.1 组装请求 ──────────────────────────
        // 在 qCallback 覆盖之前记下调用方是否显式给了 max_tokens：
        // 显式值要保留，未显式给出时仍沿用原逻辑删除 provider 默认值。
        const clientMaxTokens = tQuery.max_tokens;
        const query = apiConfig.qCallback
          ? apiConfig.qCallback(tQuery)
          : tQuery;
        query.stream = true;
        if (debugEnabled) {
          await writeEvent({
            type: "prompt",
            prompt: extractPromptForDebug(query, protocol),
          });
        }

        // 官方 OpenAI 的流式 Chat Completions 默认不返回 usage，
        // 用 provider 级开关要求最后一帧带上真实 token 用量（不影响其他兼容网关）。
        if (protocol === "openai" && apiConfig.streamUsage) {
          query.stream_options = Object.assign({}, query.stream_options, {
            include_usage: true,
          });
        }

        // 官方 OpenAI 对未知字段很严格：移除默认 query 里继承的 parameters。
        if (apiConfig.strictBody) {
          delete query.parameters;
        }

        // 调用方显式指定 max_tokens 时保留（长 JSON 生成需要高于默认 64K 的输出上限）；
        // 未指定时删除 provider 默认值，避免被上游强行截断。GPT-5 等要求改名
        // max_tokens 或严格 body 的 provider 仍走原有删除逻辑。
        if (
          clientMaxTokens === undefined ||
          clientMaxTokens === null ||
          apiConfig.maxTokensField ||
          apiConfig.strictBody
        ) {
          delete query.max_tokens;
        }

        const hUrl = req.get("referer") || "";
        tQuery.documentId = tQuery.documentId || WebTool.objectTool.urlQuery(hUrl, "id") || hUrl;

        tQuery.taxRate = tQuery.taxRate || 0.1;

        // ── 7.2 组装请求头（按协议差异化）──────────
        const upstreamUrl =
          typeof apiConfig.url === "function"
            ? apiConfig.url(req.body)
            : apiConfig.url;

        const headers = {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(apiConfig.headers || {}),
        };

        if (protocol === "claude") {
          headers["x-api-key"] = apiConfig.authorization;
          headers["anthropic-version"] =
            apiConfig.anthropicVersion || "2023-06-01";
        } else if (protocol.startsWith("gemini")) {
          if (apiConfig.authorization)
            headers["x-goog-api-key"] = apiConfig.authorization;
        } else {
          headers["Authorization"] = apiConfig.authorization;
        }

        // ── 7.3 本地 Prompt token 估算 ───────────
        const promptContent = extractPromptText(query, protocol);
        promptTokensLocal = promptContent ? encode(promptContent).length : 0;

        // ── 7.4 发起上游请求（带超时保护）────────
        const UPSTREAM_TIMEOUT_MS = 60_000;
        const timeoutId = setTimeout(
          () => abortController.abort(),
          UPSTREAM_TIMEOUT_MS
        );

        console.log(
          "Upstream request to:",
          upstreamUrl,
          "with headers:",
          headers,
          "and body:",
          query
        );

        let response;
        try {
          response = await fetch(upstreamUrl, {
            method: "POST",
            headers,
            body: JSON.stringify(query),
            signal: abortController.signal,
          });
        } finally {
          clearTimeout(timeoutId);
        }

        // ── 7.5 上游错误处理 ─────────────────────
        if (!response.ok) {
          const errText = await response.text().catch(() => "");
          await writeEvent({
            error: "Upstream Error",
            status: response.status,
            details: errText.slice(0, 2_000),
          });
          return cleanup();
        }
        if (!response.body) {
          await writeEvent({ error: "Empty upstream body" });
          return cleanup();
        }

        // ─────────────────────────────────────────
        // 8. 统一 delta 处理器
        // ─────────────────────────────────────────
        /** 余额不足时中断流的已触发标记 */
        let balanceExhausted = false;
        /** 下次做余额检查时的 token 阈值 */
        let nextBalanceCheckAt = 100;

        const handleDelta = async (delta) => {
          if (!delta || balanceExhausted) return;

          // 收到上游 usage，优先使用
          if (delta.usage) upstreamUsage = delta.usage;

          // 累积 completion token
          const piece = (delta.content || "") + (delta.reasoning || "");
          if (piece) {
            fullContent += delta.content || ""; // 只累积实际内容，用于计费记录
            completionCounter.add(piece);
            completionCounter.flush(false);
          }

          // 推送增量内容给客户端
          if (delta.content || delta.reasoning) {
            const currentCompletion = completionCounter.get();
            const currentTotal = promptTokensLocal + currentCompletion;

            const usageSnapshot = upstreamUsage || {
              prompt_tokens: promptTokensLocal,
              completion_tokens: currentCompletion,
              total_tokens: currentTotal,
              _source: "local",
            };

            await writeEvent({
              content: delta.content || "",
              // 即使这一拍没有思考内容也保留字段，方便前端/调试面板确认协议；
              // 有内容时才是真正的 reasoning_content 增量。
              reasoning_content: delta.reasoning || "",
              usage: usageSnapshot,
            });

            // 动态余额检查：超过阈值时检查一次，并指数退避减少 DB 压力
            if (currentTotal >= nextBalanceCheckAt) {
              nextBalanceCheckAt = currentTotal + Math.min(currentTotal, 500); // 退避增长
              // currentTotal 是 token 数，需按 _aiRequestConfirm 的 tokenCount 逻辑换算为积分成本
              const cost = Billing.tokensToCost(
                promptTokensLocal,
                currentCompletion,
                tQuery,
                sessionData.folderName
              );
              const stillOk = await Billing.checkBalance(
                sessionData,
                cost,
                db
              );
              if (!stillOk) {
                if (commonData.pointsSwitch) {
                  balanceExhausted = true;
                  await writeEvent({
                    ret: 2,
                    error: "余额不足",
                    code: "BALANCE_EXHAUSTED",
                  });
                  abortController.abort(); // 中断上游连接
                }
              }
            }
          }

          // 上游发送最终 usage
          if (delta.done && upstreamUsage) {
            await writeEvent({
              usage: upstreamUsage,
              final: true,
              recordId: recordIdText,
            });
          }
        };

        // ─────────────────────────────────────────
        // 9. 按协议选择流解析器
        // ─────────────────────────────────────────
        const decoder = new TextDecoder("utf-8");

        if (adapter.isJsonArrayStream) {
          // Gemini JSON Array 流
          const parser = createJsonArrayParser(async (obj) => {
            await handleDelta(adapter.parse(null, obj));
          });
          for await (const chunk of response.body) {
            if ((clientClosed && !resumeAfterDisconnect) || balanceExhausted) break;
            parser.feed(decoder.decode(chunk, { stream: true }));
          }
          parser.feed(decoder.decode()); // flush 剩余字节
        } else {
          // SSE 流（OpenAI / Claude / Gemini-SSE 通用）
          const sse = createSSELineParser(async (eventName, dataStr) => {
            if (!dataStr) return;

            if (dataStr === "[DONE]") {
              await handleDelta({ done: true });
              return;
            }

            let json;
            try {
              json = JSON.parse(dataStr);
            } catch {
              return;
            }

            await handleDelta(adapter.parse(eventName, json));
          });

          for await (const chunk of response.body) {
            if ((clientClosed && !resumeAfterDisconnect) || balanceExhausted) break;
            sse.feed(decoder.decode(chunk, { stream: true }));
          }
          sse.feed(decoder.decode()); // flush 剩余字节
          sse.flush();
        }

        // ─────────────────────────────────────────
        // 10. 收尾：发送 final usage + 记录计费
        // ─────────────────────────────────────────
        completionCounter.flush(true);

        if ((!clientClosed || resumeAfterDisconnect) && !balanceExhausted) {
          const finalUsage = upstreamUsage || {
            prompt_tokens: promptTokensLocal,
            completion_tokens: completionCounter.get(),
            total_tokens: promptTokensLocal + completionCounter.get(),
            _source: "local",
          };

          await writeEvent({
            usage: finalUsage,
            final: true,
            recordId: recordIdText,
          });
          safeWrite("data: [DONE]\n\n");

          let baseId = tQuery.baseContent
            ? mmh3.x64.hash128(tQuery.baseContent, 31)
            : "default";

          await Billing.recordUsage(
            {
              ...finalUsage,
              result: fullContent,
              _id: recordId,
              recordId: recordIdText,
              clientInfo: clientInfo,
            },
            {
              model: tQuery.model,
              root: tQuery.root,
              baseId: baseId,
              folderName: sessionData.folderName,
              agentId: tQuery.agentId,
              documentId: tQuery.documentId,
              from: tQuery.from,
              marginRate: tQuery.taxRate || 0.1,
              sessionData: sessionData,
            },
            "success",
            db
          );
        }
      } catch (error) {
        const isAbort = error.name === "AbortError" || clientClosed;

        if (!isAbort) {
          console.error("[aiStreamRequest] Error:", error);
          if (!res.writableEnded) {
            safeWrite(
              `data: ${JSON.stringify({
                error: "Stream failed",
                message: error?.message || String(error),
              })}\n\n`
            );
          }
        }

        // 中断/失败时按实际消耗计费
        const consumed = completionCounter?.get() ?? 0;
        if (consumed > 0 && tQueryRef) {
          let baseId = tQueryRef.baseContent
            ? mmh3.x64.hash128(tQueryRef.baseContent, 31)
            : "default";

          await Billing.recordUsage(
            {
              prompt_tokens: promptTokensLocal,
              completion_tokens: consumed,
              total_tokens: promptTokensLocal + consumed,
              result: fullContent,
              _id: recordId,
              recordId: recordIdText,
              clientInfo: clientInfo,
            },
            {
              model: tQueryRef.model,
              root: tQueryRef.rootAccount,
              baseId: baseId,
              agentId: tQueryRef.agentId,
              folderName: sessionData.folderName,
              from: tQueryRef.from,
              documentId: tQueryRef.documentId,
              marginRate: tQueryRef.taxRate || 0.1,
              sessionData: sessionData,
            },
            isAbort ? "interrupted" : "error",
            db
          );
        }
      } finally {
        cleanup();
      }
    },
  },
  aiGatewayRequest: {
    method: "post",
    dbItem: "visualTool",
    requiredScope: "ai:chat",
    callback: async function (req, res, dbInfo, db) {
      let data = req.session.data || {};
      let tData = req.body;
      tData.folderName = data.folderName;
      try {
        if (data.folderName) {
          if (commonData.pointsSwitch) {
            const balanceOk = await Billing.checkBalance(data, 100,  db);
            if (!balanceOk) {
              return WebTool.requestTool.sendData(
                { ret: 2, message: "积分余额不足，请充值。" },
                req,
                res
              );
            }
          }

          // 本次生成对应的 questionData 记录 id：随响应返回给前端，
          // 后续工具调用带上它就能挂到这条作品记录下。
          const recordId = createRecordId();
          const recordIdText = recordId.toHexString();
          console.log("[aiGatewayRequest] recordId:", recordIdText);

          try {
            aiRequestConfirm(req, res, db, recordId, recordIdText);
          } catch (e) {
            console.log("error", e);
            WebTool.requestTool.sendData(
              {
                ret: 1,
                message: "AI接口异常",
              },
              req,
              res
            );
          }
        } else {
          WebTool.requestTool.sendData(
            {
              ret: 1,
              message: "需要登录后使用。",
            },
            req,
            res
          );
        }
      } catch (e) {
        console.log("recordRequest err: ", e);
      }
    },
  },
  /* 前端先探测是否支持“断线后继续生成”，老服务端没有此路由时自动退回原流程。 */
  aiStreamCapabilities: {
    method: "get",
    CORS: true,
    requiredScope: "ai:chat",
    callback: function (req, res) {
      return WebTool.requestTool.sendData(
        {
          ret: 0,
          data: {
            resumeOnDisconnect: true,
            generationStatus: true,
            clientInfo: true,
          },
        },
        req,
        res
      );
    },
  },
};

// 供其他自定义接口复用计费逻辑（如 interface/deepseekTool.js）。
// 该字段没有 callback，RestFulConfig 不会把它注册成 HTTP 路由。
data.Billing = Billing;

module.exports = data;
