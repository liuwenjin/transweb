"use strict";

/**
 * 首页公开目录的只读查询。
 *
 * 首页面向未登录访客承担工具 / 作品导航，不能沿用动作层强制登录的入口；
 * 同时这里也不复制一套公开判定：
 *   - 工具：复用 AppAssistantTool.publicToolCondition()
 *   - 作品：复用 AppAssistantTool.worksList() 的版本归并、公开判定与来源隐藏
 *
 * 返回值只包含展示所需的摘要字段，不下发 prompt、代码、运行结果、
 * 所有者 folderName / ownerId、草稿版本等非展示信息。
 */

const AppAssistant = require("./AppAssistantTool.js");
const Model = require("./AppAssistantModel.js");
const WebTool = require("./WebTool.js");
const { ObjectId } = require("mongodb");

const OUTPUT_KINDS = [
  "text",
  "html",
  "web_page",
  "image",
  "slides",
  "audio",
  "video",
  "file",
  "json",
  "mixed",
];
const OUTPUT_KIND_SET = new Set(OUTPUT_KINDS);
const DEFAULT_LIMIT = 9;
const MAX_LIMIT = 50;
const OVERVIEW_TTL_MS = 60 * 1000;

const overviewCache = new Map();
const overviewInflight = new Map();

function invalid(message) {
  const error = new Error(message);
  error.publicMessage = true;
  return error;
}

function trimText(value, max) {
  return Model.clampText(value, max, "");
}

function publicContext(database) {
  return {
    database,
    folderName: "__public_catalog__",
    folderValues: [],
    rawReq: null,
    session: {},
  };
}

function publicToolsMatch() {
  return {
    $and: [
      { _delete: { $ne: true } },
      AppAssistant.__private.publicToolCondition(),
    ],
  };
}

function publicWorksMatch() {
  return AppAssistant.__private.workBaseMatch(
    { folderName: "__public_catalog__", folderValues: [] },
    { scope: "public" }
  );
}

function normalizeLimit(raw) {
  if (raw === undefined || raw === null || raw === "") return DEFAULT_LIMIT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    throw invalid("limit 必须是 1 到 " + MAX_LIMIT + " 之间的整数。");
  }
  return value;
}

function optionalQuery(req, key, max) {
  const raw = req && req.query ? req.query[key] : "";
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") throw invalid(key + " 必须是字符串。");
  const value = raw.trim();
  if (value.length > max) throw invalid(key + " 过长。");
  return value;
}

function sanitizeTool(item) {
  const summary =
    trimText(item && item.summary, 240) ||
    trimText(item && item.whenToUse, 240) ||
    "";
  return {
    id: String((item && item.id) || ""),
    name: trimText(item && item.name, 120) || "未命名工具",
    summary,
    tags: Array.isArray(item && item.tags)
      ? item.tags
          .map((tag) => trimText(tag, 40))
          .filter(Boolean)
          .slice(0, 6)
      : [],
    outputKind: trimText(item && item.outputKind, 32) || "mixed",
    updatedAt: trimText(item && item.updatedAt, 64),
  };
}

function sanitizeWork(item) {
  const source = (item && item.source) || {};
  const toolId = trimText(source.toolId, 128);
  const toolName = trimText(source.toolName, 120);
  return {
    id: String((item && item.id) || ""),
    title: trimText(item && item.title, 200) || "未命名作品",
    description: trimText(item && item.description, 240),
    outputKind: trimText(item && item.outputKind, 32) || "mixed",
    displayKind:
      trimText(item && item.displayKind, 32) ||
      trimText(item && item.outputKind, 32) ||
      "mixed",
    mediaType: trimText(item && item.mediaType, 120),
    tags: Array.isArray(item && item.tags)
      ? item.tags
          .map((tag) => trimText(tag, 40))
          .filter(Boolean)
          .slice(0, 6)
      : [],
    source: toolId
      ? Object.assign(
          { toolId },
          toolName ? { toolName } : {}
        )
      : {},
    currentRevisionId: String((item && item.currentRevisionId) || ""),
    revisionCount: Math.max(1, Number(item && item.revisionCount) || 1),
    updatedAt: trimText(item && item.updatedAt, 64),
  };
}

/**
 * 作品输出格式不等于内容题材：同样存成 JSON，可能是故事、文稿，也可能是图表数据。
 * 只对 `json` 再做一次保守的题材判断，作为首页封面与「按类型」筛选的展示类型；
 * 原始 `outputKind` 保持不变，仍用于目录检索参数 `outputKind`。
 */
function classifyDisplayKind(outputKind, rawResult) {
  const kind = trimText(outputKind, 32) || "mixed";
  if (kind !== "json") return kind;
  let parsed;
  try {
    parsed = JSON.parse(Model.normalizeResultText(rawResult));
  } catch (error) {
    return "text";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return "text";
  }
  if (Array.isArray(parsed.slides)) return "slides";
  if (typeof parsed.html === "string" || typeof parsed.markup === "string") {
    return "web_page";
  }
  const dataKeys = ["series", "datasets", "chart", "charts", "data", "rows", "columns"];
  if (dataKeys.some((key) => parsed[key] !== undefined)) return "data";
  const writingKeys = [
    "summary",
    "story",
    "content",
    "chapters",
    "paragraphs",
    "sections",
    "narrative",
    "plot",
    "characters",
  ];
  if (writingKeys.some((key) => parsed[key] !== undefined)) return "text";
  return "data";
}

async function attachDisplayKinds(database, works) {
  const list = works || [];
  const ids = [];
  const seen = Object.create(null);
  list.forEach((work) => {
    const id = String((work && work.currentRevisionId) || "");
    if (/^[0-9a-f]{24}$/i.test(id) && !seen[id]) {
      seen[id] = true;
      ids.push(new ObjectId(id));
    }
  });
  const resultById = new Map();
  if (ids.length) {
    const docs = await database
      .collection("questionData")
      .find({ _id: { $in: ids } }, { projection: { _id: 1, result: 1 } })
      .toArray();
    docs.forEach((doc) => {
      resultById.set(String(doc._id), doc.result);
    });
  }
  list.forEach((work) => {
    work.displayKind = classifyDisplayKind(
      work.outputKind,
      resultById.get(String(work.currentRevisionId)) || ""
    );
  });
  return list;
}

function countTags(items) {
  const counts = new Map();
  for (const item of items) {
    for (const tag of (item && item.tags) || []) {
      const value = trimText(tag, 40);
      if (!value) continue;
      counts.set(value, (counts.get(value) || 0) + 1);
    }
  }
  return counts;
}

async function computeOverview(database, includeWorks) {
  const toolsCollection = database.collection("pptItem");
  const ctx = publicContext(database);

  const toolRequests = [
    toolsCollection.countDocuments(publicToolsMatch()),
    AppAssistant.toolsSearch(ctx, {
      scope: "public",
      callableOnly: false,
      limit: 50,
    }),
  ];
  let toolCount;
  let toolSample;
  let workCountRows = [];
  let workSample = { items: [] };
  if (includeWorks) {
    const worksCollection = database.collection("questionData");
    [toolCount, toolSample, workCountRows, workSample] = await Promise.all([
      ...toolRequests,
      worksCollection
        .aggregate([
          { $match: publicWorksMatch() },
          {
            $group: {
              _id: { $ifNull: ["$workId", { $toString: "$_id" }] },
            },
          },
          { $count: "total" },
        ])
        .toArray(),
      AppAssistant.worksList(ctx, { scope: "public", limit: 50 }),
    ]);
  } else {
    [toolCount, toolSample] = await Promise.all(toolRequests);
  }

  const tagCounts = countTags(toolSample.items || []);
  const stats = {
    tools: toolCount,
    updatedAt: new Date().toISOString(),
  };
  const facets = {
    tags: Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map((entry) => entry[0]),
  };
  if (includeWorks) {
    await attachDisplayKinds(database, workSample.items || []);
    stats.works = Number(workCountRows[0] && workCountRows[0].total) || 0;
    facets.workKinds = Array.from(
      new Set(
        (workSample.items || []).map(
          (work) => trimText(work && work.outputKind, 32) || "mixed"
        )
      )
    );
    const kindDetails = new Map();
    for (const work of workSample.items || []) {
      const value = trimText(work && work.outputKind, 32) || "mixed";
      const kind = trimText(work && work.displayKind, 32) || value;
      let existing = kindDetails.get(value);
      if (!existing) {
        existing = { value, count: 0, votes: new Map() };
        kindDetails.set(value, existing);
      }
      existing.count += 1;
      existing.votes.set(kind, (existing.votes.get(kind) || 0) + 1);
    }
    facets.workKindDetails = Array.from(kindDetails.values())
      .map((entry) => ({
        value: entry.value,
        kind: Array.from(entry.votes.entries()).sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
        )[0][0],
        count: entry.count,
      }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
      .slice(0, 8);
  }

  return { stats, facets };
}

async function getOverview(database, includeWorks) {
  const databaseName =
    (database && (database.databaseName || database.namespace)) || "visualTool";
  const wantsWorks = includeWorks === true;
  const cacheKey = databaseName + (wantsWorks ? "|works" : "|tools");
  const cached = overviewCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  if (overviewInflight.has(cacheKey)) {
    return overviewInflight.get(cacheKey);
  }
  const task = computeOverview(database, wantsWorks)
    .then((value) => {
      overviewCache.set(cacheKey, {
        value,
        expiresAt: Date.now() + OVERVIEW_TTL_MS,
      });
      return value;
    })
    .finally(() => {
      overviewInflight.delete(cacheKey);
    });
  overviewInflight.set(cacheKey, task);
  return task;
}

async function listPublicCatalog(options) {
  const opts = options || {};
  const database = opts.database;
  const params = opts.params || {};
  const type = params.type === "works" ? "works" : "tools";
  const limit = normalizeLimit(params.limit);
  const query = trimText(params.q, 80);
  const agent = trimText(params.agent, 128);
  const appName = trimText(params.appName, 128);
  const ctx = publicContext(database);

  if (type === "tools") {
    const tag = trimText(params.tag, 40);
    const result = await AppAssistant.toolsSearch(ctx, {
      scope: "public",
      callableOnly: false,
      limit,
      ...(query ? { query } : {}),
      ...(tag ? { tags: [tag] } : {}),
      ...(agent ? { agent } : {}),
      ...(appName ? { appName } : {}),
      ...(params.cursor ? { cursor: String(params.cursor) } : {}),
    });
    return {
      type: "tools",
      items: (result.items || []).map(sanitizeTool),
      nextCursor: result.nextCursor || null,
    };
  }

  const outputKind = trimText(params.outputKind, 32);
  if (outputKind && !OUTPUT_KIND_SET.has(outputKind)) {
    throw invalid("outputKind 不是支持的作品类型。");
  }
  const result = await AppAssistant.worksList(ctx, {
    scope: "public",
    limit,
    ...(query ? { query } : {}),
    ...(outputKind ? { outputKind } : {}),
    ...(params.cursor ? { cursor: String(params.cursor) } : {}),
  });
  await attachDisplayKinds(database, result.items || []);
  return {
    type: "works",
    items: (result.items || []).map(sanitizeWork),
    nextCursor: result.nextCursor || null,
  };
}

function send(req, res, payload) {
  if (res.headersSent || res.writableEnded) return;
  res.setHeader("Cache-Control", "no-store");
  WebTool.requestTool.sendData(payload, req, res);
}

async function handlePublicCatalog(req, res, dbInfo, db) {
  try {
    const databaseName = (dbInfo && dbInfo.database) || "visualTool";
    const database = db.db(databaseName);
    const rawType =
      req && req.query && typeof req.query.type === "string"
        ? req.query.type
        : "tools";
    if (rawType !== "tools" && rawType !== "works") {
      throw invalid("type 只能是 tools 或 works。");
    }
    const params = {
      type: rawType,
      q: optionalQuery(req, "q", 80),
      tag: optionalQuery(req, "tag", 40),
      outputKind: optionalQuery(req, "outputKind", 32),
      agent: optionalQuery(req, "agent", 128),
      appName: optionalQuery(req, "appName", 128),
      cursor: optionalQuery(req, "cursor", 1000),
      limit: normalizeLimit(req && req.query ? req.query.limit : ""),
    };
    const overview = await getOverview(database, rawType === "works");
    const result = await listPublicCatalog({ database, params });
    return send(req, res, {
      ret: 0,
      message: "success",
      data: Object.assign({}, result, overview),
    });
  } catch (error) {
    if (!error || !error.publicMessage) {
      console.error(
        "[appAssistant] publicCatalog error:",
        (error && error.stack) || error
      );
    }
    return send(req, res, {
      ret: 1,
      message:
        error && error.publicMessage
          ? error.message
          : "目录读取失败，请稍后重试。",
    });
  }
}

function clearPublicCatalogCache() {
  overviewCache.clear();
  overviewInflight.clear();
}

module.exports = {
  handlePublicCatalog,
  listPublicCatalog,
  getOverview,
  normalizeLimit,
  clearPublicCatalogCache,
  OUTPUT_KINDS,
  classifyDisplayKind,
};
