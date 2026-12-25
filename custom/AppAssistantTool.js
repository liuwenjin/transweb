"use strict";

/**
 * AppAssistant v1 action layer.
 *
 * This is a compatibility-backed first implementation:
 * - tools are read from the existing `pptItem` collection
 * - works are read from / written to the existing `questionData` collection
 * - model calls reuse /gpt/aiGatewayRequest's implementation by invoking its
 *   registered handler with a captured response
 * - no second copy of app code, prompts, results or billing data is stored
 *
 * The supported set intentionally starts with the minimal loop from the
 * contract: search/get tools -> run -> list/get works -> revise a work ->
 * inspect versions. The remaining actions return NOT_IMPLEMENTED for now.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { ObjectId } = require("mongodb");
const { configFile } = require("./configFile.js");
const WebTool = require("./WebTool.js");
const Model = require("./AppAssistantModel.js");

let appConfig = {};
try {
  appConfig = require(configFile("appConfig.js")) || {};
} catch (e) {
  appConfig = {};
}

const ERROR_STATUS = {
  INVALID_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  REVISION_CONFLICT: 409,
  NOT_PUBLISHED: 409,
  IDEMPOTENCY_CONFLICT: 409,
  IDEMPOTENCY_IN_PROGRESS: 409,
  INSUFFICIENT_POINTS: 402,
  VALIDATION_FAILED: 422,
  NOT_EDITABLE: 422,
  CONFIRMATION_REQUIRED: 428,
  CONFIRMATION_INVALID: 428,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  NOT_IMPLEMENTED: 501,
};

const ACTION_SCOPES = {
  "tools.search": ["tools:read", "doc:read"],
  "tools.get": ["tools:read", "doc:read"],
  "tools.getVersion": ["tools:read", "doc:read"],
  "tools.listVersions": ["tools:read", "doc:read"],
  "tools.createDraft": ["tools:write", "doc:write", "ai:chat"],
  "tools.revise": ["tools:write", "doc:write", "ai:chat"],
  "tools.publish": ["tools:write", "doc:write", "ai:chat"],
  "tools.publishTo": ["tools:write", "doc:write", "ai:chat"],
  "tools.unpublish": ["tools:write", "doc:write", "ai:chat"],
  "tools.delete": ["tools:write", "doc:write"],
  "tools.run": ["tools:run", "ai:chat"],
  "works.list": ["works:read", "doc:read"],
  "works.get": ["works:read", "doc:read"],
  "works.listRevisions": ["works:read", "doc:read"],
  "works.revise": ["works:write", "doc:write", "ai:chat"],
  "works.fork": ["works:write", "doc:write", "ai:chat"],
  "works.restore": ["works:write", "doc:write", "ai:chat"],
  "works.publishTo": ["works:write", "doc:write", "ai:chat"],
  "works.setVisibility": ["works:write", "doc:write"],
  "works.delete": ["works:write", "doc:write"],
  "runs.get": ["tools:read", "doc:read"],
  "operations.get": ["tools:read", "works:read", "doc:read"],
};

const SUPPORTED_ACTIONS = new Set([
  "tools.search",
  "tools.get",
  "tools.getVersion",
  "tools.listVersions",
  "tools.createDraft",
  "tools.revise",
  "tools.publish",
  "tools.publishTo",
  "tools.unpublish",
  "tools.delete",
  "tools.run",
  "works.list",
  "works.get",
  "works.listRevisions",
  "works.revise",
  "works.fork",
  "works.restore",
  "works.publishTo",
  "works.setVisibility",
  "works.delete",
  "runs.get",
]);

const MUTATING_ACTIONS = new Set([
  "tools.createDraft",
  "tools.revise",
  "tools.publish",
  "tools.publishTo",
  "tools.unpublish",
  "tools.delete",
  "tools.run",
  "works.revise",
  "works.fork",
  "works.restore",
  "works.publishTo",
  "works.setVisibility",
  "works.delete",
]);

const CONFIRMATION_ACTIONS = new Set(MUTATING_ACTIONS);

const COLLECTION_REQUEST = "appAssistantRequest";
const COLLECTION_CONFIRMATION = "appAssistantConfirmation";
const COLLECTION_RUN = "appAssistantRun";
const COLLECTION_TOOL_VERSION = "appAssistantToolVersion";
const TOOL_GENERATION_RECORD_TYPE = "appAssistantToolGeneration";
const NON_WORK_RECORD_TYPES = [
  "toolCall",
  "modelRound",
  TOOL_GENERATION_RECORD_TYPE,
];
const REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

const OUTPUT_KINDS = new Set([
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
]);

class AppAssistantError extends Error {
  constructor(code, message, status, details, retryable) {
    super(message);
    this.name = "AppAssistantError";
    this.code = code;
    this.status = status || ERROR_STATUS[code] || 500;
    this.details = details === undefined ? null : details;
    this.retryable = retryable === true;
  }
}

function invalid(message, details) {
  return new AppAssistantError("INVALID_REQUEST", message, 400, details, false);
}

function requestId() {
  return "req_" + crypto.randomBytes(10).toString("hex");
}

function makeMeta(id, replayed) {
  return { requestId: id, apiVersion: "v1", replayed: replayed === true };
}

function asObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw invalid(`${label} 必须是一个对象。`);
  }
  return value;
}

function assertAllowedKeys(value, allowed) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw invalid(`不支持的参数：${key}`);
    }
  }
}

function requireString(value, key, min, max) {
  if (typeof value !== "string" || !value.trim()) {
    throw invalid(`${key} 不能为空。`);
  }
  const text = value.trim();
  if (min && text.length < min) throw invalid(`${key} 长度不足。`);
  if (max && text.length > max) throw invalid(`${key} 过长。`);
  return text;
}

function optionalString(value, key, max) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw invalid(`${key} 必须是字符串。`);
  const text = value.trim();
  if (max && text.length > max) throw invalid(`${key} 过长。`);
  return text;
}

function optionalBoolean(value, key) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw invalid(`${key} 必须是布尔值。`);
  return value;
}

function enumValue(value, key, allowed, fallback) {
  if (value === undefined || value === null) return fallback;
  if (!allowed.includes(value)) {
    throw invalid(`${key} 不是支持的值。`);
  }
  return value;
}

function normalizeLimit(value) {
  if (value === undefined || value === null) return 20;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 50) {
    throw invalid("limit 必须是 1 到 50 之间的整数。");
  }
  return number;
}

function encodeCursor(skip) {
  return Buffer.from(JSON.stringify({ skip })).toString("base64url");
}

function decodeCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === "") return 0;
  if (typeof cursor !== "string" || cursor.length > 1000) {
    throw invalid("cursor 不合法。");
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!Number.isInteger(parsed.skip) || parsed.skip < 0) throw new Error("bad skip");
    return parsed.skip;
  } catch (e) {
    throw invalid("cursor 不合法。");
  }
}

function regexFor(text) {
  return { $regex: String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
}

function isOwner(ctx, record) {
  return String(record && record.folderName) === ctx.folderName;
}

function isToolPublished(doc) {
  return Model.toolPublished(doc);
}

function canReadTool(ctx, doc) {
  return isOwner(ctx, doc) || Model.toolAccessibleByOther(doc);
}

function canReadWork(ctx, group) {
  if (!group || !group.current) return false;
  return isOwner(ctx, group.current) || Model.isTrue(group.current.isShare);
}

function makeActor(ctx) {
  if (ctx.rawReq && ctx.rawReq.apiKey) {
    const key = ctx.rawReq.apiKey;
    const actor = { type: "ai_skill", id: String(key.keyId || "api-key") };
    if (typeof key.name === "string" && key.name.trim()) {
      actor.label = key.name.trim().slice(0, 120);
    }
    return actor;
  }
  const actor = { type: "user", id: ctx.folderName };
  if (typeof ctx.session.account === "string" && ctx.session.account.trim()) {
    actor.label = ctx.session.account.trim().slice(0, 120);
  }
  return actor;
}

function hasScope(ctx, action) {
  const required = ACTION_SCOPES[action];
  if (!required) return false;
  const raw = ctx.rawReq;
  if (!raw || !raw.apiKey) return true; // Cookie session: a real logged-in person.
  const scopes = Array.isArray(raw.apiKey.scopes) ? raw.apiKey.scopes : [];
  return required.some((scope) => scopes.includes(scope));
}

function buildContext(req, db, dbInfo) {
  const session = (req.session && req.session.data) || {};
  const folderName = String(session.folderName === undefined ? "" : session.folderName);
  const ctx = {
    database: db.db(dbInfo.database),
    dbClient: db,
    dbInfo,
    folderName,
    folderValues: Model.folderValues(folderName),
    session,
    rawReq: req,
    sourceInterface:
      req.headers && req.headers["x-transweb-client"] === "ai_skill"
        ? "ai_skill"
        : req.apiKey
          ? "api"
          : "web",
  };
  ctx.actor = makeActor(ctx);
  return ctx;
}

const indexPromises = new Map();

async function ensureActionIndexes(database) {
  const key = database.databaseName || String(database);
  if (indexPromises.has(key)) return indexPromises.get(key);
  const promise = (async () => {
    const request = database.collection(COLLECTION_REQUEST);
    const confirmation = database.collection(COLLECTION_CONFIRMATION);
    const run = database.collection(COLLECTION_RUN);
    const works = database.collection("questionData");
    await Promise.all([
      request.createIndex(
        { folderName: 1, idempotencyKey: 1 },
        { name: "aa_request_folder_key", unique: true }
      ),
      request.createIndex(
        { expiresAt: 1 },
        { name: "aa_request_ttl", expireAfterSeconds: 0 }
      ),
      confirmation.createIndex(
        { tokenHash: 1 },
        { name: "aa_confirmation_token", unique: true }
      ),
      confirmation.createIndex(
        { expiresAt: 1 },
        { name: "aa_confirmation_ttl", expireAfterSeconds: 0 }
      ),
      run.createIndex({ id: 1 }, { name: "aa_run_id", unique: true }),
      run.createIndex(
        { folderName: 1, createdAt: -1 },
        { name: "aa_run_folder_time" }
      ),
      works.createIndex(
        { workId: 1, revisionNumber: -1 },
        { name: "aa_work_revisions" }
      ),
      works.createIndex(
        { folderName: 1, workId: 1, revisionNumber: -1 },
        { name: "aa_work_folder_revisions" }
      ),
      works.createIndex(
        { appAssistantRunId: 1 },
        { name: "aa_work_run_id" }
      ),
      database.collection(COLLECTION_TOOL_VERSION).createIndex(
        { id: 1 },
        { name: "aa_tool_version_id", unique: true }
      ),
      database.collection(COLLECTION_TOOL_VERSION).createIndex(
        { toolId: 1, versionNumber: -1 },
        { name: "aa_tool_version_tool_number" }
      ),
    ]);
  })();
  indexPromises.set(key, promise);
  try {
    await promise;
  } catch (error) {
    indexPromises.delete(key);
    throw error;
  }
}

function isDuplicateKeyError(error) {
  return !!error && (error.code === 11000 || error.code === 11001);
}

function hashConfirmationToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function confirmationSummary(action, params) {
  if (action === "tools.run") {
    return `运行工具 ${params.toolId}，生成一份作品。模型用量会产生积分消耗，确认后才开始执行。`;
  }
  if (action === "works.revise") {
    return `基于作品 ${params.workId} 的修订 ${params.baseRevisionId} 创建一条新修订。旧修订会保留，模型用量会产生积分消耗。`;
  }
  if (action === "works.fork") {
    return `基于作品 ${params.workId} 创建一份独立副本。原作品和原修订保持不变。`;
  }
  if (action === "works.restore") {
    return `把作品 ${params.workId} 恢复到修订 ${params.sourceRevisionId}。恢复会新增一条修订，不删除当前修订。`;
  }
  if (action === "tools.publishTo") {
    return `将工具 ${params.toolId} 的版本 ${
      params.versionId
    } 发布（覆盖）到工具 ${params.targetToolId}。目标工具会新增一个版本并成为当前草稿与已发布版本，旧版本仍保留。`;
  }
  if (action === "works.publishTo") {
    return `将作品 ${params.workId} 的修订 ${
      params.revisionId
    } 发布（覆盖）到作品 ${params.targetWorkId}。目标作品会新增一条当前修订，旧修订仍保留。`;
  }
  if (action === "works.setVisibility") {
    return `把作品 ${params.workId} 的可见性改为 ${
      params.visibility === "public" ? "公开可访问" : "不共享（仅自己可见）"
    }。只改变访问权限，不新增修订，也不修改内容。`;
  }
  if (action === "tools.delete") {
    return `删除工具 ${params.toolId}（包含草稿与已发布版本）。删除后工作台不再显示该工具，已生成的作品仍会保留，但无法再从这些作品继续修改。`;
  }
  if (action === "works.delete") {
    return `删除作品 ${params.workId} 及其全部修订。删除后工作台不再显示该作品，页面无法撤销。`;
  }
  return `执行 ${action}。该动作会产生状态变更，确认后才开始执行。`;
}

async function issueConfirmation(ctx, action, params, requestHash) {
  const token = "conf_" + crypto.randomBytes(24).toString("hex");
  const now = Date.now();
  const expiresAt = new Date(now + CONFIRMATION_TTL_MS);
  await ctx.database.collection(COLLECTION_CONFIRMATION).insertOne({
    tokenHash: hashConfirmationToken(token),
    folderName: ctx.folderName,
    action,
    requestHash,
    createdAt: new Date(now),
    expiresAt,
    usedAt: null,
  });
  return {
    token,
    expiresAt: expiresAt.toISOString(),
    summary: confirmationSummary(action, params),
    estimatedPoints: null,
    billing: "metered",
  };
}

async function consumeConfirmation(ctx, token, action, requestHash) {
  const result = await ctx.database
    .collection(COLLECTION_CONFIRMATION)
    .updateOne(
      {
        tokenHash: hashConfirmationToken(token),
        folderName: ctx.folderName,
        action,
        requestHash,
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { usedAt: new Date() } }
    );
  const changed =
    Number(result.modifiedCount) ||
    Number(result.result && result.result.nModified) ||
    0;
  if (!changed) {
    throw new AppAssistantError(
      "CONFIRMATION_INVALID",
      "确认已失效或与本次请求不匹配，请重新发起写请求并确认。",
      428
    );
  }
}

async function findLedger(ctx, idempotencyKey) {
  if (!idempotencyKey) return null;
  return ctx.database.collection(COLLECTION_REQUEST).findOne({
    folderName: ctx.folderName,
    idempotencyKey,
  });
}

async function claimLedger(ctx, action, idempotencyKey, requestHash) {
  const now = Date.now();
  const collection = ctx.database.collection(COLLECTION_REQUEST);
  const doc = {
    folderName: ctx.folderName,
    idempotencyKey,
    action,
    requestHash,
    status: "pending",
    createdAt: new Date(now),
    updatedAt: new Date(now),
    expiresAt: new Date(now + REQUEST_TTL_MS),
  };
  try {
    await collection.insertOne(doc);
    return { kind: "claimed", doc };
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const prior = await findLedger(ctx, idempotencyKey);
    if (!prior) throw error;
    if (prior.requestHash !== requestHash) {
      return { kind: "conflict", doc: prior };
    }
    if (prior.status === "succeeded") {
      return { kind: "replay", doc: prior };
    }
    if (prior.status === "failed") {
      return { kind: "failed", doc: prior };
    }
    return { kind: "pending", doc: prior };
  }
}

async function finishLedger(ctx, idempotencyKey, update) {
  await ctx.database.collection(COLLECTION_REQUEST).updateOne(
    { folderName: ctx.folderName, idempotencyKey },
    { $set: { ...update, updatedAt: new Date() } }
  );
}

function storedError(error) {
  const known = error instanceof AppAssistantError;
  return {
    code: known ? error.code : "INTERNAL_ERROR",
    message: known ? error.message : "服务器内部错误。",
    status: known ? error.status : 500,
    retryable: known ? !!error.retryable : false,
    details: known && error.details !== null ? error.details : null,
  };
}

function errorFromStored(stored) {
  const data = stored || {};
  return new AppAssistantError(
    data.code || "INTERNAL_ERROR",
    data.message || "服务器内部错误。",
    data.status || 500,
    data.details === undefined ? null : data.details,
    data.retryable === true
  );
}

function findToolQuery(id) {
  const text = String(id || "");
  const or = [{ documentId: text }];
  if (/^[0-9a-f]{24}$/i.test(text)) or.push({ _id: new ObjectId(text) });
  return { $or: or, _delete: { $ne: true } };
}

async function findTool(ctx, id) {
  return ctx.database.collection("pptItem").findOne(findToolQuery(id));
}

const REAL_VERSION_RE = /^tver_[0-9a-f]{24}$/i;

function isRealVersionId(value) {
  return REAL_VERSION_RE.test(String(value || ""));
}

function newToolVersionId() {
  return "tver_" + crypto.randomBytes(12).toString("hex");
}

function versionContentHash(prompt, manifest, componentCode, dependencies) {
  return crypto
    .createHash("sha256")
    .update(
      Model.stableStringify({
        prompt: String(prompt || ""),
        manifest: manifest || {},
        componentCode: String(componentCode || ""),
        dependencies: Array.isArray(dependencies) ? dependencies : [],
      })
    )
    .digest("hex");
}

function validateVersionContent(prompt, manifest) {
  const checks = [];
  const promptText = String(prompt || "").trim();
  checks.push({
    name: "prompt_nonempty",
    status: promptText ? "passed" : "failed",
    ...(!promptText ? { message: "提示词不能为空。" } : {}),
  });
  const examples = manifest && Array.isArray(manifest.examples) ? manifest.examples : [];
  checks.push({
    name: "manifest_examples",
    status:
      examples.length > 0 && examples.every((item) => item && item.input && typeof item.input === "object")
        ? "passed"
        : "failed",
    ...(!examples.length ? { message: "能力清单至少需要一个输入示例。" } : {}),
  });
  const status = checks.every((check) => check.status === "passed")
    ? "passed"
    : "failed";
  return { status, checks };
}

async function createVersionDoc(ctx, info) {
  const id = info.id || newToolVersionId();
  const prompt = String(info.prompt || "");
  const componentCode = String(info.componentCode || "");
  const dependencies = Array.isArray(info.dependencies)
    ? info.dependencies.map(String)
    : [];
  const validation =
    info.validation || validateVersionContent(prompt, info.manifest);
  const doc = {
    id,
    toolId: String(info.toolId),
    folderName: ctx.folderName,
    versionNumber: Math.max(1, Number(info.versionNumber) || 1),
    parentVersionId: info.parentVersionId ? String(info.parentVersionId) : null,
    manifest: JSON.parse(JSON.stringify(info.manifest || {})),
    implementation: {
      runtime: "transweb-web-app",
      prompt,
      componentCode,
      dependencies,
    },
    validation,
    contentHash:
      info.contentHash ||
      versionContentHash(prompt, info.manifest, componentCode, dependencies),
    createdAt: info.createdAt || new Date().toISOString(),
    createdBy:
      info.createdBy && typeof info.createdBy === "object"
        ? JSON.parse(JSON.stringify(info.createdBy))
        : ctx.actor || { type: "system", id: "app-assistant" },
  };
  if (info.changeSummary) {
    doc.changeSummary = Model.clampText(info.changeSummary, 2000);
  }
  await ctx.database.collection(COLLECTION_TOOL_VERSION).insertOne(doc);
  return doc;
}

async function findVersionDoc(ctx, versionId) {
  if (!isRealVersionId(versionId)) return null;
  return ctx.database
    .collection(COLLECTION_TOOL_VERSION)
    .findOne({ id: String(versionId) });
}

/**
 * Legacy tools have only a mutable pptItem row. The first write-side action on
 * such a tool materialises an immutable version 1 from the current content.
 * Readers keep the existing `ltv_<toolId>` view until that happens.
 */
async function ensureBaselineVersion(ctx, toolDoc) {
  if (Model.isVersionedTool(toolDoc)) {
    return {
      doc: toolDoc,
      baselineVersionId: toolDoc.appAssistantBaselineVersionId || toolDoc.appAssistantDraftVersionId || null,
      migrated: false,
    };
  }
  const toolId = Model.toolIdFromDoc(toolDoc);
  const legacyVersionId = Model.toolVersionIdFor(toolId);
  const prompt = typeof toolDoc.prompt === "string" ? toolDoc.prompt : "";
  const manifest = Model.legacyManifest(toolDoc);
  const validation = validateVersionContent(prompt, manifest);
  const versionDoc = await createVersionDoc(ctx, {
    id: newToolVersionId(),
    toolId,
    versionNumber: 1,
    parentVersionId: null,
    manifest,
    prompt,
    componentCode: readLegacyComponentCode(toolDoc),
    dependencies: [],
    validation,
    createdBy: Model.legacyActor(toolDoc),
    changeSummary: "由现有工具当前内容生成的兼容基线版本。",
  });
  const wasPublished = Model.toolPublished(toolDoc);
  const update = {
    appAssistantVersioned: true,
    appAssistantBaselineVersionId: versionDoc.id,
    appAssistantDraftVersionId: versionDoc.id,
    appAssistantPublishedVersionId: wasPublished ? versionDoc.id : null,
    appAssistantLatestVersionNumber: 1,
    appAssistantVisibility: wasPublished ? "public" : "private",
  };
  try {
    const result = await ctx.database
      .collection("pptItem")
      .updateOne({ _id: toolDoc._id }, { $set: update });
    const changed =
      Number(result.modifiedCount) ||
      Number(result.result && result.result.nModified) ||
      0;
    if (!changed) {
      throw new AppAssistantError(
        "VERSION_CONFLICT",
        "工具在生成基线版本时已被更新，请重新读取。",
        409
      );
    }
  } catch (error) {
    await ctx.database
      .collection(COLLECTION_TOOL_VERSION)
      .deleteOne({ id: versionDoc.id })
      .catch(() => {});
    throw error;
  }
  const migratedDoc = await findTool(ctx, toolId);
  return {
    doc: migratedDoc,
    baselineVersionId: versionDoc.id,
    legacyVersionId,
    migrated: true,
  };
}

function defaultInputSchema() {
  return {
    type: "object",
    properties: {
      context: {
        type: "string",
        description: "给工具的自然语言输入或资料。",
      },
    },
    required: [],
    additionalProperties: true,
  };
}

function normalizeBuilderExamples(value, fallbackInput) {
  const list = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const input =
        item.input && typeof item.input === "object" && !Array.isArray(item.input)
          ? item.input
          : null;
      if (!input) continue;
      const example = { input };
      const title = Model.clampText(item.title, 120);
      if (title) example.title = title;
      const note = Model.clampText(item.note, 300);
      if (note) example.note = note;
      list.push(example);
      if (list.length >= 8) break;
    }
  }
  if (!list.length) {
    list.push({
      title: "最小输入示例",
      input: {
        context: String(fallbackInput || "请描述你的需求或粘贴要处理的资料。"),
      },
    });
  }
  return list;
}

function parseToolBuilderResponse(text, fallbackTitle) {
  let parsed = null;
  try {
    const value = WebTool.objectTool.extractJSON(String(text || ""));
    if (value && typeof value === "object" && !Array.isArray(value)) {
      parsed = value;
    }
  } catch (e) {
    parsed = null;
  }
  const raw = parsed || {};
  const prompt = String(
    raw.prompt || raw.systemPrompt || (parsed ? "" : text) || ""
  ).trim();
  const title = Model.clampText(
    raw.title || fallbackTitle,
    120,
    "未命名工具"
  );
  return {
    parsed: !!parsed,
    title,
    description: Model.clampText(
      raw.description || raw.summary,
      600,
      `用于「${title}」的 AI 工具。`
    ),
    whenToUse: Model.clampText(
      raw.whenToUse,
      1000,
      `当用户需要「${title}」时使用。`
    ),
    whenNotToUse: Array.isArray(raw.whenNotToUse)
      ? raw.whenNotToUse
          .map((item) => Model.clampText(item, 300))
          .filter(Boolean)
          .slice(0, 20)
      : [],
    prompt,
    examples: raw.examples,
  };
}

function manifestForCreatedTool(builder, request) {
  const output = {
    kind: "text",
    description: "生成文本成果，并保存为一份作品。",
  };
  return {
    whenToUse: builder.whenToUse,
    whenNotToUse: builder.whenNotToUse || [],
    inputSchema: defaultInputSchema(),
    output,
    examples: normalizeBuilderExamples(
      builder.examples,
      `请按以下需求生成成果：${request}`
    ),
  };
}

function manifestForRevisedTool(baseManifest, builder) {
  const base = JSON.parse(JSON.stringify(baseManifest || {}));
  return {
    ...base,
    whenToUse: builder.whenToUse || base.whenToUse || "当用户需要这个工具时使用。",
    whenNotToUse: Array.isArray(builder.whenNotToUse)
      ? builder.whenNotToUse
      : base.whenNotToUse || [],
    inputSchema: base.inputSchema || defaultInputSchema(),
    output: base.output || {
      kind: "text",
      description: "生成文本成果，并保存为一份作品。",
    },
    examples:
      Array.isArray(builder.examples) && builder.examples.length
        ? normalizeBuilderExamples(builder.examples, "请描述你的需求。")
        : Array.isArray(base.examples) && base.examples.length
          ? base.examples
          : normalizeBuilderExamples([], "请描述你的需求。"),
  };
}

const TOOL_BUILDER_CREATE_PROMPT = [
  "你是 TransWeb 应用助手的工具定义编辑。",
  "根据用户需求，生成一个供 AI 调用该工具时使用的系统提示词，并只返回一个 JSON 对象，不要解释、不要代码围栏。",
  "JSON 字段：",
  '{"title":"不超过40字","description":"不超过120字","whenToUse":"什么时候用这个工具","whenNotToUse":["不适用场景"],"prompt":"完整可执行的系统提示词","examples":[{"title":"示例","input":{"context":"示例输入"}}]}',
  "提示词要求：明确角色、任务、输入、输出格式、质量约束和禁止项；要求只输出最终成果；不要声称能访问互联网或使用不存在的外部系统；不要依赖用户没有提供的资料。",
].join("\n");

const TOOL_BUILDER_REVISE_PROMPT = [
  "你是工具定义编辑。",
  "根据当前工具使用的能力清单和用户修改要求，重写一份完整的系统提示词；不要执行修改要求本身，只修改工具定义。",
  "只返回 JSON：",
  '{"whenToUse":"更新后的适用场景","whenNotToUse":["不适用场景"],"prompt":"完整的新系统提示词","examples":[{"title":"示例","input":{"context":"示例输入"}}]}',
  "保持工具原有用途，除非用户明确要改变用途。",
].join("\n");

async function resolveToolBuilderHostDoc(ctx) {
  const flow = (appConfig && appConfig.aigcAppFlow) || {};
  const candidates = [
    flow.requirement,
    appConfig && appConfig.promptEditor,
    appConfig && appConfig.aigcHistory,
    flow.contentQuality,
    flow.pageTemplate,
  ].filter(Boolean);
  for (const id of candidates) {
    const doc = await ctx.database
      .collection("pptItem")
      .findOne({ documentId: String(id) });
    if (doc) return doc;
  }
  const fallback = await ctx.database.collection("pptItem").findOne({
    _delete: { $ne: true },
    documentId: { $exists: true, $nin: ["", null] },
  });
  if (!fallback) {
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      "没有可供工具定义生成使用的宿主应用。"
    );
  }
  return fallback;
}

async function markToolBuilderRecord(ctx, generated, documentId, label) {
  if (!generated || !/^[0-9a-f]{24}$/i.test(String(generated.recordId || ""))) {
    return;
  }
  const result = String(generated.text || "");
  await ctx.database.collection("questionData").updateOne(
    { _id: new ObjectId(generated.recordId) },
    {
      $set: {
        folderName: ctx.folderName,
        account: ctx.session.account,
        documentId,
        result,
        type: "aigcTool",
        recordType: "toolCall",
        toolType: "appAssistantToolBuilder",
        tool: label || "appAssistantToolBuilder",
        recordId: generated.recordId,
        versionId: Model.resultVersionId(result),
        isShare: "false",
        _time: Date.now(),
      },
    },
    { upsert: true }
  );
}

function validateToolCreateDraftParams(params) {
  assertAllowedKeys(params, ["request", "name", "tags"]);
  requireString(params.request, "request", 1, 20000);
  if (params.name !== undefined) requireString(params.name, "name", 1, 120);
  if (params.tags !== undefined) {
    if (!Array.isArray(params.tags) || params.tags.length > 30) {
      throw invalid("tags 必须是最多 30 项的字符串数组。");
    }
    for (const tag of params.tags) {
      if (typeof tag !== "string" || !tag.trim() || tag.length > 40) {
        throw invalid("tags 项不合法。");
      }
    }
  }
}

function validateToolReviseParams(params) {
  assertAllowedKeys(params, [
    "toolId",
    "baseVersionId",
    "expectedDraftVersionId",
    "request",
  ]);
  requireString(params.toolId, "toolId", 1, 128);
  requireString(params.baseVersionId, "baseVersionId", 1, 128);
  requireString(params.request, "request", 1, 20000);
  if (
    params.expectedDraftVersionId !== null &&
    typeof params.expectedDraftVersionId !== "string"
  ) {
    throw invalid("expectedDraftVersionId 必须是版本 ID 或 null。");
  }
}

function validateToolPublishParams(params, unpublish) {
  assertAllowedKeys(
    params,
    unpublish
      ? ["toolId", "expectedPublishedVersionId"]
      : [
          "toolId",
          "versionId",
          "expectedPublishedVersionId",
          "visibility",
        ]
  );
  requireString(params.toolId, "toolId", 1, 128);
  if (!unpublish) requireString(params.versionId, "versionId", 1, 128);
  if (
    params.expectedPublishedVersionId !== null &&
    typeof params.expectedPublishedVersionId !== "string"
  ) {
    throw invalid("expectedPublishedVersionId 必须是版本 ID 或 null。");
  }
  if (!unpublish && params.visibility !== undefined) {
    enumValue(
      params.visibility,
      "visibility",
      ["private", "unlisted", "public"]
    );
  }
}

function validateToolPublishToParams(params) {
  assertAllowedKeys(params, [
    "toolId",
    "versionId",
    "targetToolId",
    "expectedTargetDraftVersionId",
    "expectedTargetPublishedVersionId",
  ]);
  requireString(params.toolId, "toolId", 1, 128);
  requireString(params.versionId, "versionId", 1, 128);
  requireString(params.targetToolId, "targetToolId", 1, 128);
  if (
    params.expectedTargetDraftVersionId !== null &&
    typeof params.expectedTargetDraftVersionId !== "string"
  ) {
    throw invalid("expectedTargetDraftVersionId 必须是版本 ID 或 null。");
  }
  if (
    params.expectedTargetPublishedVersionId !== null &&
    typeof params.expectedTargetPublishedVersionId !== "string"
  ) {
    throw invalid("expectedTargetPublishedVersionId 必须是版本 ID 或 null。");
  }
}

function validateToolDeleteParams(params) {
  assertAllowedKeys(params, ["toolId"]);
  requireString(params.toolId, "toolId", 1, 128);
}

function hiddenWorkflowToolIds() {
  const flow = (appConfig && appConfig.aigcAppFlow) || {};
  const ids = [];
  const add = function (id) {
    if (typeof id === "string" && id.trim()) ids.push(id.trim());
  };
  Object.keys(flow).forEach(function (key) {
    add(flow[key]);
  });
  // 编辑器工具同样只用于中间生成，不属于工作台作品。
  add(appConfig && appConfig.vueCodeEditor);
  add(appConfig && appConfig.promptEditor);
  return Array.from(new Set(ids));
}

function workBaseMatch(ctx, params) {
  const and = [
    { _delete: { $ne: true } },
    { recordType: { $nin: NON_WORK_RECORD_TYPES } },
    { type: { $ne: "aigcTool" } },
  ];
  // aigcWorkflow（aigcAppFlow）与编辑器的中间过程作品不作为作品展示。
  const hiddenIds = hiddenWorkflowToolIds();
  if (hiddenIds.length) {
    and.push({ documentId: { $nin: hiddenIds } });
  }
  if (params.toolId) and.push({ documentId: String(params.toolId) });
  if (params.query) {
    const re = regexFor(params.query);
    and.push({ $or: [{ title: re }, { result: re }] });
  }
  const own = { folderName: { $in: ctx.folderValues } };
  const shared = { isShare: { $in: [true, "true"] } };
  if (params.scope === "mine") and.push(own);
  else if (params.scope === "public") and.push(shared);
  else and.push({ $or: [own, shared] });
  return { $and: and };
}

function compareRevisions(a, b) {
  const an = Number(a.revisionNumber) || 1;
  const bn = Number(b.revisionNumber) || 1;
  if (an !== bn) return bn - an;
  const at = Number(a._time) || 0;
  const bt = Number(b._time) || 0;
  if (at !== bt) return bt - at;
  return String(b._id || "").localeCompare(String(a._id || ""));
}

async function readWorkGroup(ctx, workId) {
  const col = ctx.database.collection("questionData");
  const text = String(workId || "");
  let found = null;
  if (/^[0-9a-f]{24}$/i.test(text)) {
    found = await col.findOne({
      _id: new ObjectId(text),
      _delete: { $ne: true },
    });
  }
  if (!found) {
    found = await col.findOne({ workId: text, _delete: { $ne: true } });
  }
  if (!found) return null;

  const rootId = Model.workIdFromRecord(found);
  const or = [{ workId: rootId }];
  if (/^[0-9a-f]{24}$/i.test(rootId)) {
    or.push({ _id: new ObjectId(rootId) });
  }
  const records = await col
    .find({
      $or: or,
      _delete: { $ne: true },
      recordType: { $nin: NON_WORK_RECORD_TYPES },
      type: { $ne: "aigcTool" },
    })
    .toArray();
  if (!records.length) return null;
  records.sort(compareRevisions);
  const times = records
    .map((record) => Number(record._time) || 0)
    .filter((n) => n > 0);
  return {
    workId: rootId,
    records,
    current: records[0],
    revisionCount: records.length,
    createdAtMs: times.length ? Math.min(...times) : undefined,
  };
}

function buildWorkFromGroup(group) {
  return Model.toWork(group.current, {
    revisionCount: group.revisionCount,
    createdAtMs: group.createdAtMs,
  });
}

async function attachWorkToolNames(ctx, works) {
  const list = (Array.isArray(works) ? works : [works]).filter(
    (work) => work && work.source && work.source.toolId
  );
  if (!list.length) return works;
  const ids = Array.from(
    new Set(list.map((work) => String(work.source.toolId)))
  );
  const or = [];
  for (const id of ids) {
    or.push({ documentId: id });
    if (/^[0-9a-f]{24}$/i.test(id)) or.push({ _id: new ObjectId(id) });
  }
  let docs = [];
  try {
    docs = await ctx.database
      .collection("pptItem")
      .find(
        { $or: or, _delete: { $ne: true } },
        {
          projection: {
            _id: 1,
            documentId: 1,
            title: 1,
            name: 1,
            folderName: 1,
            publishStatus: 1,
            appAssistantVersioned: 1,
            appAssistantVisibility: 1,
            appAssistantPublishedVersionId: 1,
          },
        }
      )
      .toArray();
  } catch (error) {
    // 工具名称只是作品列表的展示信息，查询失败时不阻断作品读取。
    return works;
  }
  const names = new Map();
  for (const doc of docs) {
    const owned = (ctx.folderValues || []).some(
      (value) => String(value) === String(doc.folderName || "")
    );
    // 公开作品可能来自非公开工具：只有调用者拥有的工具，或本来就
    // 对所有账号可访问的工具，才把工具名称写进作品来源。
    if (!owned && !Model.toolAccessibleByOther(doc)) continue;
    const name = Model.clampText(doc && (doc.title || doc.name), 120, "未命名工具");
    if (name) names.set(Model.toolIdFromDoc(doc), name);
  }
  for (const work of list) {
    const name = names.get(String(work.source.toolId));
    if (name) work.source.toolName = name;
  }
  return works;
}

function validateToolsSearchParams(params) {
  assertAllowedKeys(params, [
    "query",
    "tags",
    "scope",
    "callableOnly",
    "includeArchived",
    "cursor",
    "limit",
    "agent",
    "appName",
  ]);
  if (params.query !== undefined && typeof params.query !== "string") {
    throw invalid("query 必须是字符串。");
  }
  if (params.query && params.query.length > 500) throw invalid("query 过长。");
  if (params.tags !== undefined) {
    if (!Array.isArray(params.tags) || params.tags.length > 30) {
      throw invalid("tags 必须是最多 30 项的字符串数组。");
    }
    for (const tag of params.tags) {
      if (typeof tag !== "string" || !tag.trim() || tag.length > 40) {
        throw invalid("tags 项不合法。");
      }
    }
  }
  enumValue(params.scope, "scope", ["mine", "public", "all"], "all");
  optionalBoolean(params.callableOnly, "callableOnly");
  optionalBoolean(params.includeArchived, "includeArchived");
  optionalString(params.cursor, "cursor", 1000);
  optionalString(params.agent, "agent", 128);
  optionalString(params.appName, "appName", 128);
  normalizeLimit(params.limit);
}

function publicToolCondition() {
  return {
    $or: [
      {
        appAssistantVersioned: true,
        appAssistantVisibility: "public",
        appAssistantPublishedVersionId: { $nin: [null, ""] },
      },
      {
        appAssistantVersioned: { $ne: true },
        publishStatus: { $in: [true, "true"] },
      },
    ],
  };
}

async function toolsSearch(ctx, params) {
  validateToolsSearchParams(params);
  const limit = normalizeLimit(params.limit);
  const skip = decodeCursor(params.cursor);
  const and = [{ _delete: { $ne: true } }];
  const scope = params.scope || "all";
  if (scope === "mine") {
    and.push({ folderName: { $in: ctx.folderValues } });
  } else if (scope === "public") {
    and.push(publicToolCondition());
  } else {
    and.push({
      $or: [
        { folderName: { $in: ctx.folderValues } },
        publicToolCondition(),
      ],
    });
  }
  if (params.query) {
    const re = regexFor(params.query);
    and.push({
      $or: [
        { title: re },
        { name: re },
        { description: re },
        { introduce: re },
        { tags: re },
      ],
    });
  }
  if (Array.isArray(params.tags)) {
    for (const tag of params.tags) and.push({ tags: regexFor(tag) });
  }
  const agent = optionalString(params.agent, "agent", 128);
  if (agent) and.push({ appAgent: agent });
  const appName = optionalString(params.appName, "appName", 128);
  if (appName) and.push({ appName });
  const docs = await ctx.database
    .collection("pptItem")
    .find({ $and: and })
    .sort({ time: -1, _id: -1 })
    .skip(skip)
    .limit(limit + 1)
    .toArray();
  const page = docs.slice(0, limit);
  const versionIds = [];
  for (const doc of page) {
    if (!Model.isVersionedTool(doc)) continue;
    const id = doc.appAssistantPublishedVersionId || doc.appAssistantDraftVersionId;
    if (id) versionIds.push(String(id));
  }
  const versionMap = new Map();
  if (versionIds.length) {
    const versionDocs = await ctx.database
      .collection(COLLECTION_TOOL_VERSION)
      .find({ id: { $in: versionIds } })
      .toArray();
    for (const versionDoc of versionDocs) versionMap.set(versionDoc.id, versionDoc);
  }
  let items = page.map((doc) => {
    let manifest;
    if (Model.isVersionedTool(doc)) {
      const versionId =
        doc.appAssistantPublishedVersionId || doc.appAssistantDraftVersionId;
      const versionDoc = versionMap.get(versionId);
      if (versionDoc) manifest = versionDoc.manifest;
    }
    return Model.toToolSearchItem(doc, isOwner(ctx, doc), manifest);
  });
  if (params.callableOnly !== false) {
    items = items.filter((item) => item.callable);
  }
  return {
    items,
    nextCursor: docs.length > limit ? encodeCursor(skip + limit) : null,
  };
}

async function toolsGet(ctx, params) {
  assertAllowedKeys(params, ["toolId"]);
  const toolId = requireString(params.toolId, "toolId", 1, 128);
  const doc = await findTool(ctx, toolId);
  if (!doc || !canReadTool(ctx, doc)) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  const tool = Model.toTool(doc);
  const owner = isOwner(ctx, doc);
  const load = async (versionId) => {
    if (!versionId) return null;
    if (isRealVersionId(versionId)) {
      const versionDoc = await findVersionDoc(ctx, versionId);
      return versionDoc && versionDoc.toolId === tool.id
        ? Model.toToolVersionSummaryFromDoc(versionDoc)
        : null;
    }
    if (
      !Model.isVersionedTool(doc) &&
      versionId === Model.toolVersionIdFor(tool.id)
    ) {
      return Model.toToolVersionSummary(doc);
    }
    return null;
  };
  const publishedVersion = await load(tool.publishedVersionId);
  const draftVersion = owner ? await load(tool.draftVersionId) : null;
  return {
    tool,
    publishedVersion,
    draftVersion,
  };
}

function readLegacyComponentCode(doc) {
  try {
    if (typeof doc.document !== "string" || !doc.document) return "";
    const root = path.resolve(__dirname, "..", "static");
    const candidate = path.resolve(root, doc.document.replace(/^[/\\]+/, ""));
    if (candidate !== root && !candidate.startsWith(root + path.sep)) return "";
    const stat = fs.statSync(candidate);
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) return "";
    return fs.readFileSync(candidate, "utf8");
  } catch (e) {
    return "";
  }
}

async function toolsGetVersion(ctx, params) {
  assertAllowedKeys(params, ["versionId", "includeImplementation"]);
  const versionId = requireString(params.versionId, "versionId", 1, 128);
  const includeImplementation = optionalBoolean(
    params.includeImplementation,
    "includeImplementation"
  );
  if (isRealVersionId(versionId)) {
    const versionDoc = await findVersionDoc(ctx, versionId);
    if (!versionDoc) {
      throw new AppAssistantError("NOT_FOUND", "版本不存在。");
    }
    const doc = await findTool(ctx, versionDoc.toolId);
    if (!doc || !canReadTool(ctx, doc)) {
      throw new AppAssistantError("NOT_FOUND", "版本不存在或当前账号不可见。");
    }
    const owner = isOwner(ctx, doc);
    if (
      !owner &&
      (String(doc.appAssistantPublishedVersionId || "") !== versionId ||
        !Model.toolAccessibleByOther(doc))
    ) {
      throw new AppAssistantError("NOT_FOUND", "版本不存在或当前账号不可见。");
    }
    if (includeImplementation === true) {
      if (!owner) {
        throw new AppAssistantError(
          "FORBIDDEN",
          "只有工具所有者可以读取实现内容。"
        );
      }
      return Model.toToolVersionFromDoc(versionDoc);
    }
    return Model.toToolVersionSummaryFromDoc(versionDoc);
  }
  const toolId = Model.toolIdFromVersionId(versionId);
  if (!toolId) throw new AppAssistantError("NOT_FOUND", "版本不存在。");
  const doc = await findTool(ctx, toolId);
  if (
    !doc ||
    Model.isVersionedTool(doc) ||
    !canReadTool(ctx, doc)
  ) {
    throw new AppAssistantError("NOT_FOUND", "版本不存在或当前账号不可见。");
  }
  if (includeImplementation === true) {
    if (!isOwner(ctx, doc)) {
      throw new AppAssistantError(
        "FORBIDDEN",
        "只有工具所有者可以读取实现内容。"
      );
    }
    return Model.toToolVersion(doc, {
      componentCode: readLegacyComponentCode(doc),
    });
  }
  return Model.toToolVersionSummary(doc);
}

async function toolsListVersions(ctx, params) {
  assertAllowedKeys(params, ["toolId", "cursor", "limit"]);
  const toolId = requireString(params.toolId, "toolId", 1, 128);
  const limit = normalizeLimit(params.limit);
  const skip = decodeCursor(params.cursor);
  const doc = await findTool(ctx, toolId);
  if (!doc || !canReadTool(ctx, doc)) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  if (!Model.isVersionedTool(doc)) {
    return { items: [Model.toToolVersionSummary(doc)], nextCursor: null };
  }
  const filter = { toolId: doc.documentId || String(doc._id) };
  if (!isOwner(ctx, doc)) {
    filter.id = doc.appAssistantPublishedVersionId || "__not_published__";
  }
  const versionDocs = await ctx.database
    .collection(COLLECTION_TOOL_VERSION)
    .find(filter)
    .sort({ versionNumber: -1 })
    .skip(skip)
    .limit(limit + 1)
    .toArray();
  return {
    items: versionDocs
      .slice(0, limit)
      .map(Model.toToolVersionSummaryFromDoc),
    nextCursor:
      versionDocs.length > limit ? encodeCursor(skip + limit) : null,
  };
}

function extractGatewayPayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AppAssistantError("INTERNAL_ERROR", "模型接口返回为空。");
  }
  if (payload.ret === 2 || payload.code === 2) {
    throw new AppAssistantError("INSUFFICIENT_POINTS", "积分余额不足。", 402);
  }
  if (
    payload.ret === 1 ||
    payload.code === 1 ||
    payload.ok === false
  ) {
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      payload.message || payload.error || "模型生成失败。",
      500
    );
  }
  const text = Model.extractGeneratedText(payload);
  if (!text.trim()) {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "模型接口返回成功，但没有生成内容。",
      422
    );
  }
  const usage = payload.usage && typeof payload.usage === "object" ? payload.usage : {};
  const recordId = String(payload.recordId || usage.recordId || "").trim();
  if (!/^[0-9a-f]{24}$/i.test(recordId)) {
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      "模型接口没有返回可保存的作品记录 ID。"
    );
  }
  const pointsCost = Number(usage.pointsCost);
  const debugInfo =
    payload.__appAssistantDebug && typeof payload.__appAssistantDebug === "object"
      ? payload.__appAssistantDebug
      : {};
  return {
    text,
    recordId,
    pointsCost: Number.isFinite(pointsCost) ? pointsCost : undefined,
    usage,
    prompt: typeof debugInfo.prompt === "string" ? debugInfo.prompt : "",
    reasoning:
      typeof debugInfo.reasoning === "string" ? debugInfo.reasoning : "",
  };
}

/**
 * Reuse the existing aiGatewayRequest handler without an HTTP loopback.
 * The handler only needs a small Express-like request/response pair; capturing
 * `res.json` lets the action layer wait for the same response the AI skill
 * receives over HTTP.
 */
async function defaultInvokeGateway({
  ctx,
  documentId,
  context,
  promptOverride,
}, onProgress) {
  const gpt = require("../interface/gpt.js");
  const doc = await ctx.database
    .collection("pptItem")
    .findOne({ documentId: documentId });
  if (!doc) throw new AppAssistantError("NOT_FOUND", "源工具不存在。");
  const defaults = (appConfig && appConfig.defaultModel) || {};
  const body = {
    documentId,
    context,
    folderName: ctx.session.folderName,
    apiName: doc.apiName || defaults.apiName,
    model: doc.model || defaults.model,
    // 仅应用助手调试运行需要回传过程提示与推理文本。
    __appAssistantDebug: true,
  };
  if (typeof promptOverride === "string" && promptOverride.trim()) {
    // aiGatewayRequest uses body.content ahead of the document prompt.
    // This lets a run use the prompt from the pinned ToolVersion.
    body.content = promptOverride;
  }
  delete body.folderName; // aiGatewayRequest fills it from the session itself.

  const gatewayReq = {
    body,
    session: ctx.rawReq && ctx.rawReq.session
      ? ctx.rawReq.session
      : { data: ctx.session },
    headers: (ctx.rawReq && ctx.rawReq.headers) || {},
    query: {},
    method: "POST",
    get(name) {
      if (ctx.rawReq && typeof ctx.rawReq.get === "function") {
        return ctx.rawReq.get(name) || "";
      }
      return gatewayReq.headers[String(name).toLowerCase()] || "";
    },
  };

  if (typeof onProgress === "function") {
    return defaultInvokeGatewayStreaming(
      gpt,
      gatewayReq,
      ctx,
      {
        model: body.model,
        documentId: doc.documentId || documentId,
        rootAccount: doc.rootAccount,
      },
      onProgress
    );
  }

  let resolveResponse;
  let settled = false;
  const responsePromise = new Promise((resolve) => {
    resolveResponse = resolve;
  });
  const fakeRes = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader() {
      return this;
    },
    getHeader() {
      return undefined;
    },
    removeHeader() {
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      if (!settled) {
        settled = true;
        this.headersSent = true;
        this.writableEnded = true;
        resolveResponse({ status: this.statusCode || 200, payload });
      }
      return this;
    },
    send(payload) {
      return this.json(payload);
    },
    end() {
      return this;
    },
  };

  try {
    await gpt.aiGatewayRequest.callback(
      gatewayReq,
      fakeRes,
      ctx.dbInfo,
      ctx.dbClient
    );
  } catch (e) {
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      "调用现有生成接口失败：" + (e && e.message ? e.message : "未知错误")
    );
  }

  const timeoutMs = Math.max(
    1000,
    Number(process.env.APP_ASSISTANT_GATEWAY_TIMEOUT_MS) || 360000
  );
  let timer;
  const response = await Promise.race([
    responsePromise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(
          new AppAssistantError(
            "INTERNAL_ERROR",
            "等待模型生成结果超时。",
            500,
            null,
            true
          )
        );
      }, timeoutMs);
    }),
  ]).finally(() => clearTimeout(timer));

  if (response.status >= 400) {
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      (response.payload && (response.payload.message || response.payload.error)) ||
        "模型生成失败。"
    );
  }
  return extractGatewayPayload(response.payload);
}

/**
 * 调试运行使用流式网关：一边接收模型增量，一边把 reasoning_content
 * 交给调用方（动作层 SSE）实时转发给工作台。
 */
async function defaultInvokeGatewayStreaming(
  gpt,
  gatewayReq,
  ctx,
  pricing,
  onProgress
) {
  const { EventEmitter } = require("events");
  const streamReq = Object.assign(new EventEmitter(), gatewayReq);
  let jsonPayload = null;
  let rawBuffer = "";
  let contentText = "";
  let reasoningText = "";
  let promptText = "";
  let recordId = "";
  let finalUsage = null;
  let streamError = null;

  function consumeChunk(chunk) {
    rawBuffer += String(chunk);
    let boundary = rawBuffer.indexOf("\n\n");
    while (boundary >= 0) {
      const block = rawBuffer.slice(0, boundary);
      rawBuffer = rawBuffer.slice(boundary + 2);
      boundary = rawBuffer.indexOf("\n\n");
      const dataLines = block
        .split(/\r?\n/)
        .filter((line) => line.indexOf("data:") === 0)
        .map((line) => line.slice(5).trim());
      if (!dataLines.length) continue;
      const raw = dataLines.join("\n");
      if (raw === "[DONE]") continue;
      let event;
      try {
        event = JSON.parse(raw);
      } catch (e) {
        continue;
      }
      if (!event || typeof event !== "object") continue;
      if (event.recordId) recordId = String(event.recordId);
      if (typeof event.prompt === "string") {
        promptText = event.prompt;
        try {
          onProgress({ type: "prompt", text: promptText });
        } catch (e) {
          // 进度回调失败不能中断模型生成。
        }
      }
      if (
        typeof event.reasoning_content === "string" &&
        event.reasoning_content
      ) {
        reasoningText += event.reasoning_content;
        try {
          onProgress({
            type: "reasoning",
            text: reasoningText,
            delta: event.reasoning_content,
          });
        } catch (e) {
          // 进度回调失败不能中断模型生成。
        }
      }
      if (typeof event.content === "string" && event.content) {
        contentText += event.content;
        try {
          onProgress({
            type: "content",
            text: contentText,
            delta: event.content,
          });
        } catch (e) {
          // 进度回调失败不能中断模型生成。
        }
      }
      if (event.final && event.usage && typeof event.usage === "object") {
        finalUsage = event.usage;
      }
      if (event.error) {
        streamError = {
          code:
            event.ret === 2 || event.code === "BALANCE_EXHAUSTED"
              ? "INSUFFICIENT_POINTS"
              : "INTERNAL_ERROR",
          message:
            event.message ||
            (typeof event.error === "string" ? event.error : "模型生成失败。"),
        };
      }
      if (event.ret === 2) {
        streamError = streamError || {};
        streamError.code = "INSUFFICIENT_POINTS";
        streamError.message =
          streamError.message || event.message || "积分余额不足。";
      }
    }
  }

  const streamRes = Object.assign(new EventEmitter(), {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader() {
      return this;
    },
    getHeader() {
      return undefined;
    },
    removeHeader() {
      return this;
    },
    flushHeaders() {},
    flush() {},
    write(chunk) {
      consumeChunk(chunk);
      return true;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      jsonPayload = payload;
      this.writableEnded = true;
      return this;
    },
    send(payload) {
      return this.json(payload);
    },
    end() {
      this.writableEnded = true;
      return this;
    },
  });

  const timeoutMs = Math.max(
    1000,
    Number(process.env.APP_ASSISTANT_GATEWAY_TIMEOUT_MS) || 360000
  );
  let timer;
  try {
    await Promise.race([
      gpt.aiStreamRequest.callback(
        streamReq,
        streamRes,
        ctx.dbInfo,
        ctx.dbClient
      ),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          try {
            streamReq.emit("close");
          } catch (e) {
            // 已关闭时忽略。
          }
          reject(
            new AppAssistantError(
              "INTERNAL_ERROR",
              "等待模型生成结果超时。",
              500,
              null,
              true
            )
          );
        }, timeoutMs);
      }),
    ]);
  } catch (error) {
    if (error instanceof AppAssistantError) throw error;
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      "调用现有生成接口失败：" + (error && error.message ? error.message : "未知错误")
    );
  } finally {
    clearTimeout(timer);
  }

  if (jsonPayload) {
    if (jsonPayload.ret === 2) {
      throw new AppAssistantError(
        "INSUFFICIENT_POINTS",
        jsonPayload.message || "积分余额不足。",
        402
      );
    }
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      jsonPayload.message || jsonPayload.error || "模型生成失败。"
    );
  }
  if (streamError) {
    throw new AppAssistantError(
      streamError.code || "INTERNAL_ERROR",
      streamError.message || "模型生成失败。",
      streamError.code === "INSUFFICIENT_POINTS" ? 402 : 500
    );
  }
  if (!contentText.trim()) {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "模型接口返回成功，但没有生成内容。",
      422
    );
  }
  if (!/^[0-9a-f]{24}$/i.test(recordId)) {
    throw new AppAssistantError(
      "INTERNAL_ERROR",
      "模型接口没有返回可保存的作品记录 ID。"
    );
  }

  const usage = Object.assign({}, finalUsage || {});
  let pointsCost = 0;
  try {
    pointsCost = gpt.Billing.priceForTokens(
      usage,
      pricing,
      ctx.session.folderName
    ).total;
  } catch (e) {
    pointsCost = 0;
  }
  usage.pointsCost = pointsCost;
  return {
    text: contentText,
    recordId,
    pointsCost,
    usage,
    prompt: promptText,
    reasoning: reasoningText,
  };
}

function gatewayInvoker(ctx, deps) {
  if (deps && typeof deps.invokeGateway === "function") {
    return (input) =>
      deps.invokeGateway(
        input,
        deps && typeof deps.onProgress === "function"
          ? deps.onProgress
          : undefined
      );
  }
  return async (input) => {
    if (process.env.APP_ASSISTANT_GATEWAY_MOCK) {
      return {
        text: String(process.env.APP_ASSISTANT_GATEWAY_MOCK),
        recordId: new ObjectId().toHexString(),
        pointsCost: 0,
      };
    }
    return defaultInvokeGateway(
      input,
      deps && typeof deps.onProgress === "function"
        ? deps.onProgress
        : undefined
    );
  };
}

async function persistGeneratedRecord(ctx, info) {
  const recordId = String(info.recordId || "");
  if (!/^[0-9a-f]{24}$/i.test(recordId)) {
    throw new AppAssistantError("INTERNAL_ERROR", "作品记录 ID 不合法。");
  }
  const _id = new ObjectId(recordId);
  const now = Number(info.now || info.createdAtMs) || Date.now();
  const completedAt = Number(info.completedAtMs) || now;
  const result = String(info.resultText || "");
  const fields = {
    documentId: info.documentId,
    folderName: ctx.folderName,
    account: ctx.session.account,
    result,
    versionId: Model.resultVersionId(result),
    type: "uploadText",
    recordId,
    isShare: info.isShare === true || info.isShare === "true" ? "true" : "false",
    workId: String(info.workId),
    revisionNumber: Math.max(1, Number(info.revisionNumber) || 1),
    parentRevisionId:
      info.parentRevisionId === null || info.parentRevisionId === undefined
        ? null
        : String(info.parentRevisionId),
    revisionOrigin: info.origin || "generated",
    title: Model.clampText(info.title, 200, "作品"),
    tags: Model.normalizeTags(info.tags),
    appAssistantToolVersionId:
      info.toolVersionId ||
      Model.toolVersionIdFor(info.documentId),
    appAssistantInput:
      info.input && typeof info.input === "object" ? info.input : null,
    appAssistantSourceInterface: ctx.sourceInterface,
    appAssistantActor: ctx.actor,
    appAssistantCreatedAt: now,
    appAssistantCompletedAt: completedAt,
    appAssistantIdempotencyKey: info.idempotencyKey || undefined,
    appAssistantRequestHash: info.requestHash || undefined,
  };
  if (info.runId) fields.appAssistantRunId = String(info.runId);
  if (Number.isFinite(Number(info.pointsCost))) {
    fields.appAssistantPointsCost = Number(info.pointsCost);
  }
  if (info.changeSummary) {
    fields.changeSummary = Model.clampText(info.changeSummary, 2000);
  }
  for (const key of Object.keys(fields)) {
    if (fields[key] === undefined) delete fields[key];
  }
  const col = ctx.database.collection("questionData");
  const setOnInsert = { _time: now };
  await col.updateOne(
    { _id },
    {
      $set: fields,
      $setOnInsert: setOnInsert,
    },
    { upsert: true }
  );
  const saved = await col.findOne({ _id });
  if (!saved) {
    throw new AppAssistantError("INTERNAL_ERROR", "作品记录保存后读取失败。");
  }
  return saved;
}

function validateToolsRunParams(params) {
  assertAllowedKeys(params, ["toolId", "versionId", "input"]);
  requireString(params.toolId, "toolId", 1, 128);
  optionalString(params.versionId, "versionId", 128);
  asObject(params.input, "input");
}

async function toolsRun(ctx, params, deps, request) {
  validateToolsRunParams(params);
  const toolId = params.toolId.trim();
  const doc = await findTool(ctx, toolId);
  if (!doc) throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  const tool = Model.toTool(doc);
  const owner = isOwner(ctx, doc);
  if (!owner && !Model.toolAccessibleByOther(doc)) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  const versioned = Model.isVersionedTool(doc);
  let versionId;
  let versionDoc = null;
  let promptOverride;
  if (versioned) {
    const publishedVersionId = doc.appAssistantPublishedVersionId || null;
    versionId = params.versionId
      ? String(params.versionId)
      : publishedVersionId;
    if (!versionId) {
      throw new AppAssistantError("NOT_PUBLISHED", "工具没有可运行的已发布版本。");
    }
    versionDoc = await findVersionDoc(ctx, versionId);
    if (!versionDoc || versionDoc.toolId !== tool.id) {
      throw new AppAssistantError("NOT_FOUND", "工具版本不存在。");
    }
    if (
      !owner &&
      (String(publishedVersionId || "") !== versionId ||
        !Model.toolAccessibleByOther(doc))
    ) {
      throw new AppAssistantError("FORBIDDEN", "当前账号不能运行该工具版本。");
    }
    promptOverride =
      versionDoc.implementation && versionDoc.implementation.prompt;
  } else {
    const currentVersionId = Model.toolVersionIdFor(tool.id);
    versionId = params.versionId
      ? String(params.versionId)
      : Model.toolPublished(doc)
        ? currentVersionId
        : null;
    if (!versionId) {
      throw new AppAssistantError("NOT_PUBLISHED", "工具没有可运行的已发布版本。");
    }
    if (versionId !== currentVersionId) {
      throw new AppAssistantError("NOT_FOUND", "工具版本不存在。");
    }
    if (!owner && !Model.toolPublished(doc)) {
      throw new AppAssistantError("FORBIDDEN", "当前账号不能运行该工具版本。");
    }
  }

  const runId = "run_" + crypto.randomBytes(12).toString("hex");
  const runCollection = ctx.database.collection(COLLECTION_RUN);
  const runDoc = {
    id: runId,
    folderName: ctx.folderName,
    toolId: tool.id,
    toolVersionId: versionId,
    input: params.input,
    status: "running",
    workId: null,
    workRevisionId: null,
    sourceInterface: ctx.sourceInterface,
    actor: ctx.actor,
    cost: { points: 0 },
    createdAt: new Date(),
  };
  await runCollection.insertOne(runDoc);
  try {
    const invokeGateway = gatewayInvoker(ctx, deps);
    const generated = await invokeGateway({
      ctx,
      documentId: tool.id,
      context: Model.inputToContext(params.input),
      ...(typeof promptOverride === "string" && promptOverride.trim()
        ? { promptOverride }
        : {}),
    });
    const now = Date.now();
    const record = await persistGeneratedRecord(ctx, {
      recordId: generated.recordId,
      documentId: tool.id,
      resultText: generated.text,
      // 新建作品默认公开可访问；用户可在工作台作品列表中手动设为「不共享」。
      isShare: true,
      workId: String(generated.recordId),
      revisionNumber: 1,
      parentRevisionId: null,
      origin: "generated",
      title: Model.deriveWorkTitle({ result: generated.text }),
      tags: [],
      toolVersionId: versionId,
      input: params.input,
      runId,
      pointsCost: generated.pointsCost,
      createdAtMs: now,
      completedAtMs: now,
      idempotencyKey: request.idempotencyKey,
      requestHash: request.requestHash,
    });
    await runCollection.updateOne(
      { id: runId },
      {
        $set: {
          status: "succeeded",
          workId: Model.workIdFromRecord(record),
          workRevisionId: String(record._id),
          cost: {
            points: Number.isFinite(Number(generated.pointsCost))
              ? Number(generated.pointsCost)
              : 0,
          },
          prompt:
            typeof generated.prompt === "string" ? generated.prompt : "",
          reasoning:
            typeof generated.reasoning === "string"
              ? generated.reasoning
              : "",
          result: String(generated.text || ""),
          completedAt: new Date(),
        },
      }
    );
    const finished = await runCollection.findOne({ id: runId });
    return Model.toRunDocument(finished);
  } catch (error) {
    const stored = storedError(error);
    if (!(error instanceof AppAssistantError)) {
      console.error("[appAssistant] tools.run failed:", runId, error);
    }
    await runCollection
      .updateOne(
        { id: runId },
        {
          $set: {
            status: "failed",
            error: { code: stored.code, message: stored.message },
            completedAt: new Date(),
          },
        }
      )
      .catch(() => {});
    const details =
      error instanceof AppAssistantError &&
      error.details &&
      typeof error.details === "object" &&
      !Array.isArray(error.details)
        ? { ...error.details, runId }
        : { runId };
    throw new AppAssistantError(
      stored.code,
      stored.message,
      stored.status,
      details,
      stored.retryable
    );
  }
}

async function toolsCreateDraft(ctx, params, deps, request) {
  validateToolCreateDraftParams(params);
  const requirement = params.request.trim();
  const hostDoc = await resolveToolBuilderHostDoc(ctx);
  const invokeGateway = gatewayInvoker(ctx, deps);
  const generated = await invokeGateway({
    ctx,
    documentId: Model.toolIdFromDoc(hostDoc),
    context: requirement,
    promptOverride: TOOL_BUILDER_CREATE_PROMPT,
  });
  await markToolBuilderRecord(
    ctx,
    generated,
    Model.toolIdFromDoc(hostDoc),
    "appAssistantCreateTool"
  );
  const builder = parseToolBuilderResponse(generated.text, params.name);
  if (!builder.prompt) {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "工具定义生成结果没有可用的系统提示词。",
      422
    );
  }
  const title = Model.clampText(
    params.name || builder.title,
    120,
    "未命名工具"
  );
  const manifest = manifestForCreatedTool(
    { ...builder, title },
    requirement
  );
  const validation = validateVersionContent(builder.prompt, manifest);
  if (validation.status !== "passed") {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "工具定义没有通过基础校验。",
      422,
      { checks: validation.checks }
    );
  }
  const toolId = crypto.randomBytes(16).toString("hex");
  const versionDoc = await createVersionDoc(ctx, {
    id: newToolVersionId(),
    toolId,
    versionNumber: 1,
    parentVersionId: null,
    manifest,
    prompt: builder.prompt,
    componentCode: "",
    dependencies: [],
    validation,
    createdBy: ctx.actor,
    changeSummary: "由自然语言需求创建的工具草稿。",
  });
  const now = Date.now();
  const tags = Model.normalizeTags(params.tags);
  const defaults = (appConfig && appConfig.defaultModel) || {};
  const doc = {
    _id: new ObjectId(),
    documentId: toolId,
    name: title,
    title,
    description: builder.description,
    introduce: builder.description,
    tags: JSON.stringify(tags),
    folderName: ctx.folderName,
    account: ctx.session.account,
    creator: ctx.session.account || ctx.folderName,
    type: "AI 工具",
    documentType: "skill",
    publishStatus: "false",
    time: now,
    prompt: builder.prompt,
    apiName: hostDoc.apiName || defaults.apiName,
    model: hostDoc.model || defaults.model,
    appAssistantVersioned: true,
    appAssistantBaselineVersionId: versionDoc.id,
    appAssistantDraftVersionId: versionDoc.id,
    appAssistantPublishedVersionId: null,
    appAssistantLatestVersionNumber: 1,
    appAssistantVisibility: "private",
  };
  try {
    await ctx.database.collection("pptItem").insertOne(doc);
  } catch (error) {
    await ctx.database
      .collection(COLLECTION_TOOL_VERSION)
      .deleteOne({ id: versionDoc.id })
      .catch(() => {});
    throw error;
  }
  return {
    tool: Model.toTool(doc),
    draftVersion: Model.toToolVersionSummaryFromDoc(versionDoc),
  };
}

async function toolsRevise(ctx, params, deps, request) {
  validateToolReviseParams(params);
  const toolId = params.toolId.trim();
  let doc = await findTool(ctx, toolId);
  if (!doc) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, doc)) {
    throw new AppAssistantError("FORBIDDEN", "只有工具所有者可以修改工具。");
  }
  const ensured = await ensureBaselineVersion(ctx, doc);
  doc = ensured.doc;
  let baseVersionId = String(params.baseVersionId);
  let expectedDraftVersionId = params.expectedDraftVersionId;
  if (ensured.migrated) {
    const legacyId =
      ensured.legacyVersionId || Model.toolVersionIdFor(toolId);
    if (baseVersionId === legacyId) baseVersionId = ensured.baselineVersionId;
    if (expectedDraftVersionId === legacyId) {
      expectedDraftVersionId = ensured.baselineVersionId;
    }
  }
  const currentDraftVersionId = doc.appAssistantDraftVersionId || null;
  if (String(expectedDraftVersionId || "") !== String(currentDraftVersionId || "")) {
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "工具草稿已经更新，请先读取最新版本。",
      409,
      {
        toolId,
        expectedDraftVersionId,
        actualDraftVersionId: currentDraftVersionId,
      }
    );
  }
  const baseVersion = await findVersionDoc(ctx, baseVersionId);
  if (!baseVersion || baseVersion.toolId !== toolId) {
    throw new AppAssistantError("NOT_FOUND", "工具版本不存在。");
  }
  const changeRequest = params.request.trim();
  const context = [
    "当前能力清单：",
    JSON.stringify(baseVersion.manifest || {}),
    "",
    "当前系统提示词：",
    baseVersion.implementation && baseVersion.implementation.prompt
      ? baseVersion.implementation.prompt
      : "",
    "",
    "用户修改要求：",
    changeRequest,
  ].join("\n");
  const invokeGateway = gatewayInvoker(ctx, deps);
  const generated = await invokeGateway({
    ctx,
    documentId: toolId,
    context,
    promptOverride: TOOL_BUILDER_REVISE_PROMPT,
  });
  await markToolBuilderRecord(
    ctx,
    generated,
    toolId,
    "appAssistantReviseTool"
  );
  const builder = parseToolBuilderResponse(generated.text, Model.toTool(doc).name);
  if (!builder.prompt) {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "工具定义生成结果没有可用的系统提示词。",
      422
    );
  }
  const manifest = manifestForRevisedTool(baseVersion.manifest, builder);
  const validation = validateVersionContent(builder.prompt, manifest);
  if (validation.status !== "passed") {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "修改后的工具定义没有通过基础校验。",
      422,
      { checks: validation.checks }
    );
  }
  const nextNumber =
    Math.max(
      1,
      Number(doc.appAssistantLatestVersionNumber) || 1
    ) + 1;
  const versionDoc = await createVersionDoc(ctx, {
    id: newToolVersionId(),
    toolId,
    versionNumber: nextNumber,
    parentVersionId: baseVersionId,
    manifest,
    prompt: builder.prompt,
    componentCode:
      (baseVersion.implementation && baseVersion.implementation.componentCode) || "",
    dependencies:
      (baseVersion.implementation && baseVersion.implementation.dependencies) || [],
    validation,
    createdBy: ctx.actor,
    changeSummary: changeRequest,
  });
  const updateResult = await ctx.database.collection("pptItem").updateOne(
    {
      _id: doc._id,
      appAssistantDraftVersionId: currentDraftVersionId,
    },
    {
      $set: {
        appAssistantDraftVersionId: versionDoc.id,
        appAssistantLatestVersionNumber: nextNumber,
        appAssistantVisibility: doc.appAssistantVisibility || "private",
      },
    }
  );
  const changed =
    Number(updateResult.modifiedCount) ||
    Number(updateResult.result && updateResult.result.nModified) ||
    0;
  if (!changed) {
    await ctx.database
      .collection(COLLECTION_TOOL_VERSION)
      .deleteOne({ id: versionDoc.id })
      .catch(() => {});
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "工具草稿已经更新，请先读取最新版本再执行。",
      409
    );
  }
  const updated = await findTool(ctx, toolId);
  return {
    tool: Model.toTool(updated),
    draftVersion: Model.toToolVersionSummaryFromDoc(versionDoc),
  };
}

function normalizePublishedPointer(value) {
  return value === null || value === undefined || value === "" ? null : String(value);
}

async function toolsPublish(ctx, params) {
  validateToolPublishParams(params, false);
  const toolId = params.toolId.trim();
  let doc = await findTool(ctx, toolId);
  if (!doc) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, doc)) {
    throw new AppAssistantError("FORBIDDEN", "只有工具所有者可以发布工具。");
  }
  const ensured = await ensureBaselineVersion(ctx, doc);
  doc = ensured.doc;
  let versionId = String(params.versionId);
  let expected = normalizePublishedPointer(params.expectedPublishedVersionId);
  if (ensured.migrated) {
    const legacyId =
      ensured.legacyVersionId || Model.toolVersionIdFor(toolId);
    if (versionId === legacyId) versionId = ensured.baselineVersionId;
    if (expected === legacyId) expected = ensured.baselineVersionId;
  }
  const actual = normalizePublishedPointer(doc.appAssistantPublishedVersionId);
  if (expected !== actual) {
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "工具的已发布版本已经变化，请先读取最新状态。",
      409,
      { toolId, expectedPublishedVersionId: expected, actualPublishedVersionId: actual }
    );
  }
  const versionDoc = await findVersionDoc(ctx, versionId);
  if (!versionDoc || versionDoc.toolId !== toolId) {
    throw new AppAssistantError("NOT_FOUND", "工具版本不存在。");
  }
  if (
    !versionDoc.validation ||
    versionDoc.validation.status !== "passed"
  ) {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "版本尚未通过校验，不能发布。",
      422,
      { checks: (versionDoc.validation && versionDoc.validation.checks) || [] }
    );
  }
  const visibility =
    params.visibility || doc.appAssistantVisibility || "private";
  const update = {
    appAssistantPublishedVersionId: versionId,
    appAssistantVisibility: visibility,
    publishStatus: visibility === "public" ? "true" : "false",
    prompt:
      (versionDoc.implementation && versionDoc.implementation.prompt) || "",
  };
  if (visibility === "public") update.publishTime = Date.now();
  const result = await ctx.database.collection("pptItem").updateOne(
    {
      _id: doc._id,
      appAssistantPublishedVersionId: actual,
    },
    { $set: update }
  );
  const changed =
    Number(result.modifiedCount) ||
    Number(result.result && result.result.nModified) ||
    0;
  if (!changed) {
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "工具的已发布版本已经变化，请先读取最新状态。",
      409
    );
  }
  return Model.toTool(await findTool(ctx, toolId));
}

async function toolsPublishTo(ctx, params) {
  validateToolPublishToParams(params);
  const sourceToolId = params.toolId.trim();
  const targetToolId = params.targetToolId.trim();
  let sourceDoc = await findTool(ctx, sourceToolId);
  if (!sourceDoc) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, sourceDoc)) {
    throw new AppAssistantError(
      "FORBIDDEN",
      "只有工具所有者可以发布（覆盖）工具版本。"
    );
  }
  let targetDoc = await findTool(ctx, targetToolId);
  if (!targetDoc) {
    throw new AppAssistantError("NOT_FOUND", "目标工具不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, targetDoc)) {
    throw new AppAssistantError(
      "FORBIDDEN",
      "只有目标工具的所有者可以发布（覆盖）它。"
    );
  }
  const sourceId = Model.toolIdFromDoc(sourceDoc);
  const targetId = Model.toolIdFromDoc(targetDoc);
  if (
    sourceId === targetId ||
    String(sourceDoc._id || "") === String(targetDoc._id || "")
  ) {
    throw invalid("源工具和目标工具不能是同一个工具。");
  }

  const sourceEnsured = await ensureBaselineVersion(ctx, sourceDoc);
  sourceDoc = sourceEnsured.doc;
  let versionId = String(params.versionId);
  if (sourceEnsured.migrated) {
    const legacyId =
      sourceEnsured.legacyVersionId || Model.toolVersionIdFor(sourceToolId);
    if (versionId === legacyId) versionId = sourceEnsured.baselineVersionId;
  }
  const sourceVersion = await findVersionDoc(ctx, versionId);
  if (!sourceVersion || sourceVersion.toolId !== sourceId) {
    throw new AppAssistantError("NOT_FOUND", "要发布的工具版本不存在。");
  }
  if (
    !sourceVersion.validation ||
    sourceVersion.validation.status !== "passed"
  ) {
    throw new AppAssistantError(
      "VALIDATION_FAILED",
      "源版本尚未通过校验，不能发布（覆盖）。",
      422,
      { checks: (sourceVersion.validation && sourceVersion.validation.checks) || [] }
    );
  }

  const targetEnsured = await ensureBaselineVersion(ctx, targetDoc);
  targetDoc = targetEnsured.doc;
  let expectedDraft = normalizePublishedPointer(
    params.expectedTargetDraftVersionId
  );
  let expectedPublished = normalizePublishedPointer(
    params.expectedTargetPublishedVersionId
  );
  if (targetEnsured.migrated) {
    const legacyId =
      targetEnsured.legacyVersionId ||
      Model.toolVersionIdFor(targetToolId);
    if (expectedDraft === legacyId) {
      expectedDraft = targetEnsured.baselineVersionId;
    }
    if (expectedPublished === legacyId) {
      expectedPublished = targetEnsured.baselineVersionId;
    }
  }
  const actualDraft = normalizePublishedPointer(
    targetDoc.appAssistantDraftVersionId
  );
  const actualPublished = normalizePublishedPointer(
    targetDoc.appAssistantPublishedVersionId
  );
  if (expectedDraft !== actualDraft || expectedPublished !== actualPublished) {
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "目标工具的版本指针已经变化，请先读取最新状态。",
      409,
      {
        targetToolId,
        expectedTargetDraftVersionId: expectedDraft,
        actualTargetDraftVersionId: actualDraft,
        expectedTargetPublishedVersionId: expectedPublished,
        actualTargetPublishedVersionId: actualPublished,
      }
    );
  }

  const nextNumber =
    Math.max(1, Number(targetDoc.appAssistantLatestVersionNumber) || 1) + 1;
  const implementation = sourceVersion.implementation || {};
  const visibility = targetDoc.appAssistantVisibility || "private";
  const sourceTool = Model.toTool(sourceDoc);
  const now = Date.now();
  const newVersion = await createVersionDoc(ctx, {
    id: newToolVersionId(),
    toolId: targetId,
    versionNumber: nextNumber,
    parentVersionId: actualDraft || actualPublished || null,
    manifest: sourceVersion.manifest,
    prompt: implementation.prompt || "",
    componentCode: implementation.componentCode || "",
    dependencies: implementation.dependencies || [],
    validation: sourceVersion.validation,
    contentHash: sourceVersion.contentHash,
    createdBy: ctx.actor,
    changeSummary: `从工具 ${sourceId} 的版本 v${sourceVersion.versionNumber} 发布（覆盖）。`,
  });
  const update = {
    appAssistantDraftVersionId: newVersion.id,
    appAssistantPublishedVersionId: newVersion.id,
    appAssistantLatestVersionNumber: nextNumber,
    publishStatus: visibility === "public" ? "true" : "false",
    prompt: implementation.prompt || "",
    name: sourceTool.name,
    title: sourceTool.name,
    description: sourceTool.summary,
    introduce: sourceTool.summary,
    tags: sourceDoc.tags === undefined ? sourceTool.tags : sourceDoc.tags,
    time: now,
    updateTime: now,
  };
  if (visibility === "public") update.publishTime = now;
  const result = await ctx.database.collection("pptItem").updateOne(
    {
      _id: targetDoc._id,
      _delete: { $ne: true },
      appAssistantDraftVersionId: actualDraft,
      appAssistantPublishedVersionId: actualPublished,
    },
    { $set: update }
  );
  const changed =
    Number(result.modifiedCount) ||
    Number(result.result && result.result.nModified) ||
    0;
  if (!changed) {
    await ctx.database
      .collection(COLLECTION_TOOL_VERSION)
      .deleteOne({ id: newVersion.id })
      .catch(() => {});
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "目标工具的版本指针已经变化，请先读取最新状态。",
      409
    );
  }
  return Model.toTool(await findTool(ctx, targetToolId));
}

async function toolsUnpublish(ctx, params) {
  validateToolPublishParams(params, true);
  const toolId = params.toolId.trim();
  let doc = await findTool(ctx, toolId);
  if (!doc) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, doc)) {
    throw new AppAssistantError("FORBIDDEN", "只有工具所有者可以取消发布工具。");
  }
  const ensured = await ensureBaselineVersion(ctx, doc);
  doc = ensured.doc;
  let expected = normalizePublishedPointer(params.expectedPublishedVersionId);
  if (ensured.migrated) {
    const legacyId =
      ensured.legacyVersionId || Model.toolVersionIdFor(toolId);
    if (expected === legacyId) expected = ensured.baselineVersionId;
  }
  const actual = normalizePublishedPointer(doc.appAssistantPublishedVersionId);
  if (expected !== actual) {
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "工具的已发布版本已经变化，请先读取最新状态。",
      409,
      { toolId, expectedPublishedVersionId: expected, actualPublishedVersionId: actual }
    );
  }
  if (actual === null) {
    return Model.toTool(doc);
  }
  const result = await ctx.database.collection("pptItem").updateOne(
    {
      _id: doc._id,
      appAssistantPublishedVersionId: actual,
    },
    {
      $set: {
        appAssistantPublishedVersionId: null,
        publishStatus: "false",
      },
    }
  );
  const changed =
    Number(result.modifiedCount) ||
    Number(result.result && result.result.nModified) ||
    0;
  if (!changed) {
    throw new AppAssistantError(
      "VERSION_CONFLICT",
      "工具的已发布版本已经变化，请先读取最新状态。",
      409
    );
  }
  return Model.toTool(await findTool(ctx, toolId));
}

async function toolsDelete(ctx, params) {
  validateToolDeleteParams(params);
  const toolId = params.toolId.trim();
  const doc = await findTool(ctx, toolId);
  if (!doc) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, doc)) {
    throw new AppAssistantError("FORBIDDEN", "只有工具所有者可以删除工具。");
  }
  const id = Model.toolIdFromDoc(doc);
  const result = await ctx.database.collection("pptItem").updateOne(
    { _id: doc._id, _delete: { $ne: true } },
    {
      $set: {
        _delete: true,
        appAssistantDeletedAt: new Date().toISOString(),
        appAssistantDeletedBy: ctx.actor,
      },
    }
  );
  const changed =
    Number(result.modifiedCount) ||
    Number(result.result && result.result.nModified) ||
    0;
  if (!changed) {
    throw new AppAssistantError("NOT_FOUND", "工具不存在或已被删除。");
  }
  return { id, deleted: true };
}

function validateWorksListParams(params) {
  assertAllowedKeys(params, [
    "query",
    "toolId",
    "outputKind",
    "scope",
    "includeArchived",
    "cursor",
    "limit",
  ]);
  if (params.query !== undefined && typeof params.query !== "string") {
    throw invalid("query 必须是字符串。");
  }
  if (params.query && params.query.length > 500) throw invalid("query 过长。");
  optionalString(params.toolId, "toolId", 128);
  enumValue(params.outputKind, "outputKind", Array.from(OUTPUT_KINDS));
  enumValue(params.scope, "scope", ["mine", "public", "all"], "mine");
  optionalBoolean(params.includeArchived, "includeArchived");
  optionalString(params.cursor, "cursor", 1000);
  normalizeLimit(params.limit);
}

async function worksList(ctx, params) {
  validateWorksListParams(params);
  const limit = normalizeLimit(params.limit);
  const skip = decodeCursor(params.cursor);
  const scope = params.scope || "mine";
  const pipeline = [
    { $match: workBaseMatch(ctx, { ...params, scope }) },
    {
      $addFields: {
        // Work IDs are opaque strings. One legacy root has no workId, so its
        // ObjectId _id must be converted before grouping with later revisions
        // whose workId is the hex string of that same root.
        _workKey: { $ifNull: ["$workId", { $toString: "$_id" }] },
      },
    },
    {
      $group: {
        _id: "$_workKey",
        doc: { $first: "$$ROOT" },
        revisionCount: { $sum: 1 },
        minTime: { $min: "$_time" },
      },
    },
    { $sort: { "doc._time": -1, _id: -1 } },
    { $skip: skip },
    { $limit: limit + 1 },
  ];
  // Sorting must happen before $group so $first is the latest revision.
  pipeline.splice(1, 0, { $sort: { revisionNumber: -1, _time: -1, _id: -1 } });
  const groups = await ctx.database
    .collection("questionData")
    .aggregate(pipeline, { allowDiskUse: true })
    .toArray();
  let items = groups
    .slice(0, limit)
    .map((group) =>
      Model.toWork(group.doc, {
        revisionCount: group.revisionCount,
        createdAtMs: group.minTime,
      })
    );
  if (scope !== "mine") {
    items = items.filter(
      (work) =>
        work.ownerId === ctx.folderName || work.visibility === "public"
    );
  }
  if (params.outputKind) {
    items = items.filter((work) => work.outputKind === params.outputKind);
  }
  await attachWorkToolNames(ctx, items);
  return {
    items,
    nextCursor: groups.length > limit ? encodeCursor(skip + limit) : null,
  };
}

async function worksGet(ctx, params) {
  assertAllowedKeys(params, ["workId", "revisionId"]);
  const workId = requireString(params.workId, "workId", 1, 128);
  optionalString(params.revisionId, "revisionId", 128);
  const group = await readWorkGroup(ctx, workId);
  if (!group || !canReadWork(ctx, group)) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或当前账号不可见。");
  }
  let selected = group.current;
  if (params.revisionId) {
    selected = group.records.find(
      (record) => String(record._id) === String(params.revisionId)
    );
    if (!selected) {
      throw new AppAssistantError("NOT_FOUND", "作品修订不存在。");
    }
    if (!isOwner(ctx, selected) && !Model.isTrue(selected.isShare)) {
      throw new AppAssistantError("NOT_FOUND", "作品修订不存在或当前账号不可见。");
    }
  }
  const work = buildWorkFromGroup(group);
  await attachWorkToolNames(ctx, [work]);
  return {
    work,
    revision: Model.toWorkRevision(selected),
  };
}

async function worksListRevisions(ctx, params) {
  assertAllowedKeys(params, ["workId", "cursor", "limit"]);
  const workId = requireString(params.workId, "workId", 1, 128);
  optionalString(params.cursor, "cursor", 1000);
  const limit = normalizeLimit(params.limit);
  const skip = decodeCursor(params.cursor);
  const group = await readWorkGroup(ctx, workId);
  if (!group || !canReadWork(ctx, group)) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或当前账号不可见。");
  }
  let records = group.records;
  if (!isOwner(ctx, group.current)) {
    records = records.filter((record) => Model.isTrue(record.isShare));
  }
  const page = records.slice(skip, skip + limit);
  return {
    items: page.map(Model.toWorkRevisionSummary),
    nextCursor: records.length > skip + limit ? encodeCursor(skip + limit) : null,
  };
}

function validateWorksReviseParams(params) {
  assertAllowedKeys(params, ["workId", "baseRevisionId", "request"]);
  requireString(params.workId, "workId", 1, 128);
  requireString(params.baseRevisionId, "baseRevisionId", 1, 128);
  requireString(params.request, "request", 1, 20000);
}

async function worksRevise(ctx, params, deps, request) {
  validateWorksReviseParams(params);
  const workId = params.workId.trim();
  const baseRevisionId = requireString(
    params.baseRevisionId,
    "baseRevisionId",
    1,
    128
  );
  const changeRequest = params.request.trim();
  const group = await readWorkGroup(ctx, workId);
  if (!group || !canReadWork(ctx, group)) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, group.current)) {
    throw new AppAssistantError("FORBIDDEN", "只有作品所有者可以修改作品。");
  }
  if (String(group.current._id) !== baseRevisionId) {
    throw new AppAssistantError(
      "REVISION_CONFLICT",
      "作品修订已变化，请先读取最新版本。",
      409,
      {
        workId,
        expectedRevisionId: baseRevisionId,
        actualRevisionId: String(group.current._id),
      }
    );
  }
  const sourceDocumentId = String(group.current.documentId || "");
  if (!sourceDocumentId) {
    throw new AppAssistantError("NOT_EDITABLE", "该作品没有可用的源工具。");
  }
  const toolDoc = await findTool(ctx, sourceDocumentId);
  if (!toolDoc) {
    throw new AppAssistantError("NOT_EDITABLE", "作品的源工具已不存在。");
  }

  let sourceVersionId = String(group.current.appAssistantToolVersionId || "");
  if (
    !isRealVersionId(sourceVersionId) &&
    Model.isVersionedTool(toolDoc) &&
    toolDoc.appAssistantBaselineVersionId
  ) {
    sourceVersionId = String(toolDoc.appAssistantBaselineVersionId);
  }
  let promptOverride;
  if (isRealVersionId(sourceVersionId)) {
    const sourceVersionDoc = await findVersionDoc(ctx, sourceVersionId);
    if (
      sourceVersionDoc &&
      sourceVersionDoc.implementation &&
      typeof sourceVersionDoc.implementation.prompt === "string"
    ) {
      promptOverride = sourceVersionDoc.implementation.prompt;
    }
  }

  const invokeGateway = gatewayInvoker(ctx, deps);
  const generated = await invokeGateway({
    ctx,
    documentId: sourceDocumentId,
    context: Model.buildRevisionContext(group.current.result, changeRequest),
    ...(typeof promptOverride === "string" && promptOverride.trim()
      ? { promptOverride }
      : {}),
  });

  // Read the group again after generation so the new revision number follows
  // any edits that may have completed while the model was running.
  const fresh = (await readWorkGroup(ctx, group.workId)) || group;
  const nextNumber =
    Math.max(
      1,
      ...fresh.records.map((record) => Number(record.revisionNumber) || 1)
    ) + 1;
  const now = Date.now();
  const record = await persistGeneratedRecord(ctx, {
    recordId: generated.recordId,
    documentId: sourceDocumentId,
    resultText: generated.text,
    isShare: Model.isTrue(group.current.isShare),
    workId: group.workId,
    revisionNumber: nextNumber,
    parentRevisionId: baseRevisionId,
    origin: "edited",
    title: Model.deriveWorkTitle(group.current),
    tags: group.current.tags,
    toolVersionId:
      isRealVersionId(sourceVersionId)
        ? sourceVersionId
        : Model.toolVersionIdFor(sourceDocumentId),
    input:
      group.current.appAssistantInput &&
      typeof group.current.appAssistantInput === "object"
        ? group.current.appAssistantInput
        : null,
    changeSummary: changeRequest,
    pointsCost: generated.pointsCost,
    createdAtMs: now,
    completedAtMs: now,
    idempotencyKey: request.idempotencyKey,
    requestHash: request.requestHash,
  });
  const latestGroup = (await readWorkGroup(ctx, group.workId)) || {
    ...group,
    records: [...group.records, record],
    current: record,
    revisionCount: group.revisionCount + 1,
  };
  const work = buildWorkFromGroup(latestGroup);
  await attachWorkToolNames(ctx, [work]);
  return {
    work,
    revision: Model.toWorkRevision(record),
  };
}

function validateWorksForkParams(params) {
  assertAllowedKeys(params, ["workId", "revisionId", "title"]);
  requireString(params.workId, "workId", 1, 128);
  if (params.revisionId !== undefined) {
    requireString(params.revisionId, "revisionId", 1, 128);
  }
  if (params.title !== undefined) {
    requireString(params.title, "title", 1, 200);
  }
}

async function worksFork(ctx, params) {
  validateWorksForkParams(params);
  const workId = params.workId.trim();
  const group = await readWorkGroup(ctx, workId);
  if (!group || !canReadWork(ctx, group)) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或当前账号不可见。");
  }
  let source = group.current;
  if (params.revisionId) {
    source = group.records.find(
      (record) => String(record._id) === String(params.revisionId)
    );
    if (
      !source ||
      (!isOwner(ctx, source) && !Model.isTrue(source.isShare))
    ) {
      throw new AppAssistantError("NOT_FOUND", "作品修订不存在。");
    }
  }
  const now = Date.now();
  const newId = new ObjectId();
  const result = String(source.result || "");
  const record = {
    _id: newId,
    folderName: ctx.folderName,
    account: ctx.session.account,
    documentId: source.documentId || "",
    result,
    versionId: Model.resultVersionId(result),
    baseId: "default",
    recordId: newId.toHexString(),
    type: "uploadText",
    // 分叉也是新建作品：默认公开可访问，可随后设为不共享。
    isShare: "true",
    workId: newId.toHexString(),
    revisionNumber: 1,
    parentRevisionId: null,
    revisionOrigin: "forked",
    title: Model.clampText(
      params.title || Model.deriveWorkTitle(source),
      200,
      "作品"
    ),
    tags: Model.normalizeTags(source.tags),
    appAssistantToolVersionId: source.appAssistantToolVersionId,
    appAssistantInput:
      source.appAssistantInput && typeof source.appAssistantInput === "object"
        ? source.appAssistantInput
        : null,
    appAssistantSourceInterface: ctx.sourceInterface,
    appAssistantActor: ctx.actor,
    appAssistantCreatedAt: now,
    appAssistantCompletedAt: now,
    _time: now,
  };
  for (const key of Object.keys(record)) {
    if (record[key] === undefined) delete record[key];
  }
  await ctx.database.collection("questionData").insertOne(record);
  const work = Model.toWork(record, { revisionCount: 1, createdAtMs: now });
  await attachWorkToolNames(ctx, [work]);
  return {
    work,
    revision: Model.toWorkRevision(record),
  };
}

function validateWorksRestoreParams(params) {
  assertAllowedKeys(params, [
    "workId",
    "sourceRevisionId",
    "expectedCurrentRevisionId",
  ]);
  requireString(params.workId, "workId", 1, 128);
  requireString(params.sourceRevisionId, "sourceRevisionId", 1, 128);
  requireString(
    params.expectedCurrentRevisionId,
    "expectedCurrentRevisionId",
    1,
    128
  );
}

function validateWorksPublishToParams(params) {
  assertAllowedKeys(params, [
    "workId",
    "revisionId",
    "targetWorkId",
    "expectedTargetRevisionId",
  ]);
  requireString(params.workId, "workId", 1, 128);
  requireString(params.revisionId, "revisionId", 1, 128);
  requireString(params.targetWorkId, "targetWorkId", 1, 128);
  requireString(
    params.expectedTargetRevisionId,
    "expectedTargetRevisionId",
    1,
    128
  );
}

function validateWorksSetVisibilityParams(params) {
  assertAllowedKeys(params, ["workId", "visibility"]);
  requireString(params.workId, "workId", 1, 128);
  const visibility = requireString(params.visibility, "visibility", 1, 20);
  if (visibility !== "private" && visibility !== "public") {
    throw invalid("visibility 只支持 private 或 public。");
  }
}

async function worksSetVisibility(ctx, params) {
  validateWorksSetVisibilityParams(params);
  const workId = params.workId.trim();
  const group = await readWorkGroup(ctx, workId);
  if (!group || !canReadWork(ctx, group)) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, group.current)) {
    throw new AppAssistantError("FORBIDDEN", "只有作品所有者可以修改可见性。");
  }
  const isShare = params.visibility === "public" ? "true" : "false";
  await ctx.database
    .collection("questionData")
    .updateMany(
      { _id: { $in: group.records.map((record) => record._id) } },
      { $set: { isShare } }
    );
  const latest = (await readWorkGroup(ctx, workId)) || group;
  const work = buildWorkFromGroup(latest);
  await attachWorkToolNames(ctx, [work]);
  return { work };
}

function validateWorksDeleteParams(params) {
  assertAllowedKeys(params, ["workId"]);
  requireString(params.workId, "workId", 1, 128);
}

async function worksDelete(ctx, params) {
  validateWorksDeleteParams(params);
  const workId = params.workId.trim();
  const group = await readWorkGroup(ctx, workId);
  if (!group || !canReadWork(ctx, group)) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, group.current)) {
    throw new AppAssistantError("FORBIDDEN", "只有作品所有者可以删除作品。");
  }
  const revisionIds = group.records.map((record) => record._id);
  const result = await ctx.database
    .collection("questionData")
    .updateMany(
      { _id: { $in: revisionIds }, _delete: { $ne: true } },
      {
        $set: {
          _delete: true,
          appAssistantDeletedAt: new Date().toISOString(),
          appAssistantDeletedBy: ctx.actor,
        },
      }
    );
  const changed =
    Number(result.modifiedCount) ||
    Number(result.result && result.result.nModified) ||
    0;
  if (!changed) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或已被删除。");
  }
  return { id: group.workId, deleted: true, revisionCount: changed };
}

async function worksRestore(ctx, params) {
  validateWorksRestoreParams(params);
  const workId = params.workId.trim();
  const expectedCurrent = params.expectedCurrentRevisionId.trim();
  const sourceId = params.sourceRevisionId.trim();
  const group = await readWorkGroup(ctx, workId);
  if (!group || !canReadWork(ctx, group)) {
    throw new AppAssistantError("NOT_FOUND", "作品不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, group.current)) {
    throw new AppAssistantError("FORBIDDEN", "只有作品所有者可以恢复作品。");
  }
  if (String(group.current._id) !== expectedCurrent) {
    throw new AppAssistantError(
      "REVISION_CONFLICT",
      "作品修订已经变化，请先读取最新版本。",
      409,
      {
        workId,
        expectedCurrentRevisionId: expectedCurrent,
        actualCurrentRevisionId: String(group.current._id),
      }
    );
  }
  const source = group.records.find(
    (record) => String(record._id) === sourceId
  );
  if (!source) {
    throw new AppAssistantError("NOT_FOUND", "要恢复的作品修订不存在。");
  }
  const now = Date.now();
  const newId = new ObjectId();
  const nextNumber =
    Math.max(
      1,
      ...group.records.map((record) => Number(record.revisionNumber) || 1)
    ) + 1;
  const result = String(source.result || "");
  const record = {
    _id: newId,
    folderName: ctx.folderName,
    account: ctx.session.account,
    documentId: group.current.documentId || source.documentId || "",
    result,
    versionId: Model.resultVersionId(result),
    baseId: source.versionId || "default",
    recordId: newId.toHexString(),
    type: "uploadText",
    isShare: Model.isTrue(group.current.isShare) ? "true" : "false",
    workId: group.workId,
    revisionNumber: nextNumber,
    parentRevisionId: String(group.current._id),
    revisionOrigin: "restored",
    restoredFromRevisionId: String(source._id),
    title: Model.deriveWorkTitle(group.current),
    tags: Model.normalizeTags(group.current.tags),
    appAssistantToolVersionId:
      source.appAssistantToolVersionId ||
      group.current.appAssistantToolVersionId,
    appAssistantInput:
      group.current.appAssistantInput &&
      typeof group.current.appAssistantInput === "object"
        ? group.current.appAssistantInput
        : null,
    appAssistantSourceInterface: ctx.sourceInterface,
    appAssistantActor: ctx.actor,
    appAssistantCreatedAt: now,
    appAssistantCompletedAt: now,
    changeSummary: `恢复到修订 ${source._id} 的内容。`,
    _time: now,
  };
  for (const key of Object.keys(record)) {
    if (record[key] === undefined) delete record[key];
  }
  await ctx.database.collection("questionData").insertOne(record);
  const latest =
    (await readWorkGroup(ctx, group.workId)) || {
      ...group,
      records: [...group.records, record],
      current: record,
      revisionCount: group.revisionCount + 1,
    };
  const work = buildWorkFromGroup(latest);
  await attachWorkToolNames(ctx, [work]);
  return {
    work,
    revision: Model.toWorkRevision(record),
  };
}

async function worksPublishTo(ctx, params) {
  validateWorksPublishToParams(params);
  const sourceWorkId = params.workId.trim();
  const sourceRevisionId = params.revisionId.trim();
  const targetWorkId = params.targetWorkId.trim();
  const expectedTargetRevisionId = params.expectedTargetRevisionId.trim();
  const sourceGroup = await readWorkGroup(ctx, sourceWorkId);
  if (!sourceGroup || !canReadWork(ctx, sourceGroup)) {
    throw new AppAssistantError("NOT_FOUND", "源作品不存在或当前账号不可见。");
  }
  const sourceRevision = sourceGroup.records.find(
    (record) => String(record._id) === sourceRevisionId
  );
  if (!sourceRevision) {
    throw new AppAssistantError("NOT_FOUND", "要发布的作品修订不存在。");
  }
  if (!isOwner(ctx, sourceRevision)) {
    throw new AppAssistantError(
      "FORBIDDEN",
      "只有作品所有者可以发布（覆盖）作品修订。"
    );
  }
  const targetGroup = await readWorkGroup(ctx, targetWorkId);
  if (!targetGroup || !canReadWork(ctx, targetGroup)) {
    throw new AppAssistantError("NOT_FOUND", "目标作品不存在或当前账号不可见。");
  }
  if (!isOwner(ctx, targetGroup.current)) {
    throw new AppAssistantError(
      "FORBIDDEN",
      "只有目标作品的所有者可以发布（覆盖）它。"
    );
  }
  if (String(sourceGroup.workId) === String(targetGroup.workId)) {
    throw invalid("源作品和目标作品不能是同一个作品。");
  }
  const actualTargetRevisionId = String(targetGroup.current._id);
  if (actualTargetRevisionId !== expectedTargetRevisionId) {
    throw new AppAssistantError(
      "REVISION_CONFLICT",
      "目标作品的修订已经变化，请先读取最新版本。",
      409,
      {
        targetWorkId,
        expectedTargetRevisionId,
        actualTargetRevisionId,
      }
    );
  }

  const now = Date.now();
  const newId = new ObjectId();
  const nextNumber =
    Math.max(
      1,
      ...targetGroup.records.map(
        (record) => Number(record.revisionNumber) || 1
      )
    ) + 1;
  const result = String(sourceRevision.result || "");
  const record = {
    _id: newId,
    folderName: targetGroup.current.folderName || ctx.folderName,
    account: targetGroup.current.account || ctx.session.account,
    documentId: sourceRevision.documentId || targetGroup.current.documentId || "",
    result,
    versionId: sourceRevision.versionId || Model.resultVersionId(result),
    baseId: sourceRevision.baseId || "default",
    recordId: newId.toHexString(),
    type: "uploadText",
    isShare: Model.isTrue(targetGroup.current.isShare) ? "true" : "false",
    workId: targetGroup.workId,
    revisionNumber: nextNumber,
    parentRevisionId: String(targetGroup.current._id),
    revisionOrigin: "published",
    title: Model.deriveWorkTitle(sourceRevision),
    description: Model.deriveWorkDescription(sourceRevision),
    tags: Model.normalizeTags(sourceRevision.tags),
    appAssistantToolVersionId: sourceRevision.appAssistantToolVersionId,
    appAssistantInput:
      sourceRevision.appAssistantInput &&
      typeof sourceRevision.appAssistantInput === "object"
        ? sourceRevision.appAssistantInput
        : null,
    appAssistantSourceInterface: ctx.sourceInterface,
    appAssistantActor: ctx.actor,
    appAssistantCreatedAt: now,
    appAssistantCompletedAt: now,
    appAssistantPublishedFromWorkId: sourceGroup.workId,
    appAssistantPublishedFromRevisionId: sourceRevisionId,
    changeSummary: `从作品 ${sourceGroup.workId} 的修订 ${sourceRevisionId} 发布（覆盖）。`,
    _time: now,
  };
  for (const key of Object.keys(record)) {
    if (record[key] === undefined) delete record[key];
  }
  await ctx.database.collection("questionData").insertOne(record);
  const latest =
    (await readWorkGroup(ctx, targetGroup.workId)) || {
      ...targetGroup,
      records: [...targetGroup.records, record],
      current: record,
      revisionCount: targetGroup.revisionCount + 1,
    };
  const work = buildWorkFromGroup(latest);
  await attachWorkToolNames(ctx, [work]);
  return {
    work,
    revision: Model.toWorkRevision(record),
  };
}

async function runsGet(ctx, params) {
  assertAllowedKeys(params, ["runId"]);
  const runId = requireString(params.runId, "runId", 1, 128);
  const run = await ctx.database
    .collection(COLLECTION_RUN)
    .findOne({ id: runId });
  if (run) {
    if (String(run.folderName) !== ctx.folderName) {
      throw new AppAssistantError("NOT_FOUND", "运行记录不存在。");
    }
    return Model.toRunDocument(run);
  }
  // Compatibility with runs created by the first slice before Run records
  // were stored separately from questionData.
  const record = await ctx.database
    .collection("questionData")
    .findOne({ appAssistantRunId: runId });
  if (!record || !isOwner(ctx, record)) {
    throw new AppAssistantError("NOT_FOUND", "运行记录不存在。");
  }
  return Model.toRun(record);
}

function resultRefForAction(action, data) {
  if (action === "tools.createDraft" || action === "tools.revise") {
    return {
      kind: "toolDraft",
      toolId: data.tool.id,
      draftVersionId: data.draftVersion.id,
    };
  }
  if (
    action === "tools.publish" ||
    action === "tools.publishTo" ||
    action === "tools.unpublish"
  ) {
    return { kind: "toolState", toolId: data.id };
  }
  if (action === "tools.delete") {
    return { kind: "toolDeleted", toolId: data.id };
  }
  if (action === "tools.run") {
    return { kind: "run", runId: data.id };
  }
  if (
    action === "works.revise" ||
    action === "works.fork" ||
    action === "works.restore" ||
    action === "works.publishTo"
  ) {
    return {
      kind: "workRevision",
      recordId: data.revision.id,
      workId: data.work.id,
    };
  }
  if (action === "works.setVisibility") {
    return { kind: "workState", workId: data.work.id };
  }
  if (action === "works.delete") {
    return {
      kind: "workDeleted",
      workId: data.id,
      revisionCount: data.revisionCount,
    };
  }
  return null;
}

async function replayFor(action, ledger, ctx) {
  const ref = ledger.resultRef || {};
  if (action === "tools.createDraft" || action === "tools.revise") {
    const toolDoc = ref.toolId ? await findTool(ctx, ref.toolId) : null;
    const versionDoc = ref.draftVersionId
      ? await findVersionDoc(ctx, ref.draftVersionId)
      : null;
    if (!toolDoc || !versionDoc) {
      throw new AppAssistantError("NOT_FOUND", "幂等记录对应的工具版本不存在。");
    }
    return {
      tool: Model.toTool(toolDoc),
      draftVersion: Model.toToolVersionSummaryFromDoc(versionDoc),
    };
  }
  if (
    action === "tools.publish" ||
    action === "tools.publishTo" ||
    action === "tools.unpublish"
  ) {
    const toolDoc = ref.toolId ? await findTool(ctx, ref.toolId) : null;
    if (!toolDoc) {
      throw new AppAssistantError("NOT_FOUND", "幂等记录对应的工具不存在。");
    }
    return Model.toTool(toolDoc);
  }
  if (action === "tools.delete") {
    return { id: ref.toolId, deleted: true };
  }
  if (action === "tools.run") {
    if (ref.runId) {
      const run = await ctx.database
        .collection(COLLECTION_RUN)
        .findOne({ id: ref.runId });
      if (run) return Model.toRunDocument(run);
    }
    if (ref.recordId && /^[0-9a-f]{24}$/i.test(ref.recordId)) {
      const record = await ctx.database
        .collection("questionData")
        .findOne({ _id: new ObjectId(ref.recordId) });
      if (record) return Model.toRun(record);
    }
    throw new AppAssistantError("INTERNAL_ERROR", "幂等记录缺少运行结果。");
  }
  if (
    action === "works.revise" ||
    action === "works.fork" ||
    action === "works.restore" ||
    action === "works.publishTo"
  ) {
    let record = null;
    if (ref.recordId && /^[0-9a-f]{24}$/i.test(ref.recordId)) {
      record = await ctx.database
        .collection("questionData")
        .findOne({ _id: new ObjectId(ref.recordId) });
    }
    if (!record) {
      throw new AppAssistantError("NOT_FOUND", "幂等记录对应的作品修订不存在。");
    }
    const group = await readWorkGroup(ctx, ref.workId || Model.workIdFromRecord(record));
    if (!group) throw new AppAssistantError("NOT_FOUND", "作品不存在。");
    const work = buildWorkFromGroup(group);
    await attachWorkToolNames(ctx, [work]);
    return {
      work,
      revision: Model.toWorkRevision(record),
    };
  }
  if (action === "works.setVisibility") {
    const group = ref.workId ? await readWorkGroup(ctx, ref.workId) : null;
    if (!group) throw new AppAssistantError("NOT_FOUND", "作品不存在。");
    const work = buildWorkFromGroup(group);
    await attachWorkToolNames(ctx, [work]);
    return { work };
  }
  if (action === "works.delete") {
    return {
      id: ref.workId,
      deleted: true,
      revisionCount: Number(ref.revisionCount) || 0,
    };
  }
  throw new AppAssistantError("INTERNAL_ERROR", "该动作缺少幂等结果映射。");
}

function preflightAction(action, params) {
  switch (action) {
    case "tools.createDraft":
      validateToolCreateDraftParams(params);
      break;
    case "tools.revise":
      validateToolReviseParams(params);
      break;
    case "tools.publish":
      validateToolPublishParams(params, false);
      break;
    case "tools.publishTo":
      validateToolPublishToParams(params);
      break;
    case "tools.unpublish":
      validateToolPublishParams(params, true);
      break;
    case "tools.delete":
      validateToolDeleteParams(params);
      break;
    case "tools.run":
      validateToolsRunParams(params);
      break;
    case "works.revise":
      validateWorksReviseParams(params);
      break;
    case "works.fork":
      validateWorksForkParams(params);
      break;
    case "works.restore":
      validateWorksRestoreParams(params);
      break;
    case "works.publishTo":
      validateWorksPublishToParams(params);
      break;
    case "works.setVisibility":
      validateWorksSetVisibilityParams(params);
      break;
    case "works.delete":
      validateWorksDeleteParams(params);
      break;
    default:
      break;
  }
}

async function executeAction(action, params, ctx, deps, request) {
  const req = request || {};
  switch (action) {
    case "tools.search":
      return { data: await toolsSearch(ctx, params) };
    case "tools.get":
      return { data: await toolsGet(ctx, params) };
    case "tools.getVersion":
      return { data: await toolsGetVersion(ctx, params) };
    case "tools.listVersions":
      return { data: await toolsListVersions(ctx, params) };
    case "tools.createDraft": {
      const data = await toolsCreateDraft(ctx, params, deps, req);
      return { data };
    }
    case "tools.revise": {
      const data = await toolsRevise(ctx, params, deps, req);
      return { data };
    }
    case "tools.publish":
      return { data: await toolsPublish(ctx, params) };
    case "tools.publishTo":
      return { data: await toolsPublishTo(ctx, params) };
    case "tools.unpublish":
      return { data: await toolsUnpublish(ctx, params) };
    case "tools.delete":
      return { data: await toolsDelete(ctx, params) };
    case "tools.run": {
      const data = await toolsRun(ctx, params, deps, req);
      return { data };
    }
    case "works.list":
      return { data: await worksList(ctx, params) };
    case "works.get":
      return { data: await worksGet(ctx, params) };
    case "works.listRevisions":
      return { data: await worksListRevisions(ctx, params) };
    case "works.revise": {
      const data = await worksRevise(ctx, params, deps, req);
      return { data };
    }
    case "works.fork":
      return { data: await worksFork(ctx, params) };
    case "works.restore":
      return { data: await worksRestore(ctx, params) };
    case "works.publishTo":
      return { data: await worksPublishTo(ctx, params) };
    case "works.setVisibility":
      return { data: await worksSetVisibility(ctx, params) };
    case "works.delete":
      return { data: await worksDelete(ctx, params) };
    case "runs.get":
      return { data: await runsGet(ctx, params) };
    default:
      throw new AppAssistantError(
        "NOT_IMPLEMENTED",
        "该动作尚未接入当前兼容层。",
        501
      );
  }
}

function writeActionStreamEvent(res, payload) {
  if (!res || res.writableEnded || typeof res.write !== "function") return false;
  try {
    res.write("data: " + JSON.stringify(payload) + "\n\n");
    if (typeof res.flush === "function") res.flush();
    return true;
  } catch (e) {
    return false;
  }
}

async function handleAction(req, res, dbInfo, db, deps) {
  const meta = { requestId: requestId(), apiVersion: "v1" };
  res.setHeader("X-Request-Id", meta.requestId);
  let streamStarted = false;
  try {
    const body = asObject(req.body, "请求体");
    assertAllowedKeys(body, ["action", "params", "reason"]);
    if (typeof body.action !== "string" || !ACTION_SCOPES[body.action]) {
      throw invalid("未知 action。");
    }
    const action = body.action;
    const wantsStream =
      action === "tools.run" &&
      typeof req.get === "function" &&
      String(req.get("x-appassistant-stream") || "").trim() === "1";
    const params = asObject(body.params || {}, "params");
    if (body.reason !== undefined && typeof body.reason !== "string") {
      throw invalid("reason 必须是字符串。");
    }
    if (body.reason && body.reason.length > 2000) {
      throw invalid("reason 过长。");
    }
    const session = (req.session && req.session.data) || {};
    if (!session.logined || session.folderName === undefined || session.folderName === "") {
      throw new AppAssistantError("UNAUTHENTICATED", "请先登录。");
    }
    const ctx = buildContext(req, db, dbInfo);
    if (!hasScope(ctx, action)) {
      throw new AppAssistantError("FORBIDDEN", "缺少执行该动作所需的权限。");
    }
    if (!SUPPORTED_ACTIONS.has(action)) {
      throw new AppAssistantError(
        "NOT_IMPLEMENTED",
        "该动作尚未接入当前兼容层。",
        501
      );
    }
    const requestHash = Model.requestHash(action, params);
    if (MUTATING_ACTIONS.has(action)) {
      const idempotencyKey =
        typeof req.get === "function"
          ? String(req.get("idempotency-key") || "").trim()
          : "";
      if (!idempotencyKey) {
        throw invalid("写动作必须提供 Idempotency-Key 请求头。");
      }
      preflightAction(action, params);
      await ensureActionIndexes(ctx.database);

      // Check the durable request record before asking for confirmation. A
      // retry after success must be able to replay without consuming a new
      // confirmation token.
      const existing = await findLedger(ctx, idempotencyKey);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new AppAssistantError(
            "IDEMPOTENCY_CONFLICT",
            "同一个 Idempotency-Key 已用于不同的请求。",
            409
          );
        }
        if (existing.status === "succeeded") {
          const data = await replayFor(action, existing, ctx);
          res.status(200).json({
            ok: true,
            data,
            meta: { ...meta, replayed: true },
          });
          return;
        }
        if (existing.status === "failed") {
          throw errorFromStored(existing.error);
        }
        throw new AppAssistantError(
          "IDEMPOTENCY_IN_PROGRESS",
          "同一个 Idempotency-Key 的请求正在执行，请稍后重试。",
          409,
          null,
          true
        );
      }

      if (CONFIRMATION_ACTIONS.has(action)) {
        const confirmationToken =
          typeof req.get === "function"
            ? String(req.get("confirmation-token") || "").trim()
            : "";
        if (!confirmationToken) {
          const confirmation = await issueConfirmation(
            ctx,
            action,
            params,
            requestHash
          );
          throw new AppAssistantError(
            "CONFIRMATION_REQUIRED",
            "该操作需要用户确认后才能继续。",
            428,
            { confirmation },
            true
          );
        }
        await consumeConfirmation(
          ctx,
          confirmationToken,
          action,
          requestHash
        );
      }

      const claim = await claimLedger(
        ctx,
        action,
        idempotencyKey,
        requestHash
      );
      if (claim.kind === "conflict") {
        throw new AppAssistantError(
          "IDEMPOTENCY_CONFLICT",
          "同一个 Idempotency-Key 已用于不同的请求。",
          409
        );
      }
      if (claim.kind === "failed") {
        throw errorFromStored(claim.doc.error);
      }
      if (claim.kind === "pending") {
        throw new AppAssistantError(
          "IDEMPOTENCY_IN_PROGRESS",
          "同一个 Idempotency-Key 的请求正在执行，请稍后重试。",
          409,
          null,
          true
        );
      }
      if (claim.kind === "replay") {
        const data = await replayFor(action, claim.doc, ctx);
        res.status(200).json({
          ok: true,
          data,
          meta: { ...meta, replayed: true },
        });
        return;
      }

      let actionDeps = deps;
      if (wantsStream) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        if (typeof res.flushHeaders === "function") res.flushHeaders();
        if (typeof res.write === "function") res.write(": connected\n\n");
        streamStarted = true;
        actionDeps = Object.assign({}, deps || {}, {
          onProgress: function (event) {
            if (event && typeof event === "object") {
              writeActionStreamEvent(res, event);
            }
          },
        });
      }

      const request = { idempotencyKey, requestHash };
      let outcome;
      try {
        outcome = await executeAction(action, params, ctx, actionDeps, request);
      } catch (error) {
        try {
          await finishLedger(ctx, idempotencyKey, {
            status: "failed",
            error: storedError(error),
          });
        } catch (ledgerError) {
          console.error(
            "[appAssistant] finish failed request ledger error:",
            meta.requestId,
            ledgerError
          );
        }
        throw error;
      }
      try {
        await finishLedger(ctx, idempotencyKey, {
          status: "succeeded",
          resultRef: resultRefForAction(action, outcome.data),
        });
      } catch (ledgerError) {
        // The side effect already happened. Never turn it into a visible
        // failure and invite a second attempt; keep the result reachable and
        // surface the bookkeeping problem in logs.
        console.error(
          "[appAssistant] finish succeeded request ledger error:",
          meta.requestId,
          ledgerError
        );
      }
      if (streamStarted) {
        writeActionStreamEvent(res, {
          type: "result",
          ok: true,
          data: outcome.data,
          meta: { ...meta, replayed: false },
        });
        if (!res.writableEnded) res.end();
        return;
      }
      res.status(200).json({
        ok: true,
        data: outcome.data,
        meta: { ...meta, replayed: false },
      });
      return;
    }
    const outcome = await executeAction(
      action,
      params,
      ctx,
      deps,
      { idempotencyKey: "", requestHash }
    );
    res.status(200).json({
      ok: true,
      data: outcome.data,
      meta: { ...meta, replayed: false },
    });
  } catch (error) {
    const known = error instanceof AppAssistantError;
    const status = known ? error.status : ERROR_STATUS.INTERNAL_ERROR;
    const code = known ? error.code : "INTERNAL_ERROR";
    const message = known ? error.message : "服务器内部错误。";
    if (!known) {
      console.error("[appAssistant] action failed:", meta.requestId, error);
    }
    const errorPayload = {
      code,
      message,
      retryable: known ? !!error.retryable : false,
      ...(known && error.details !== null ? { details: error.details } : {}),
    };
    if (streamStarted) {
      if (!res.writableEnded) {
        writeActionStreamEvent(res, {
          type: "error",
          error: errorPayload,
          meta,
        });
        try {
          res.end();
        } catch (e) {
          // 客户端可能已断开。
        }
      }
      return;
    }
    if (res.headersSent || res.writableEnded) return;
    res.status(status).json({
      ok: false,
      error: errorPayload,
      meta,
    });
  }
}

module.exports = {
  ACTION_SCOPES,
  SUPPORTED_ACTIONS,
  AppAssistantError,
  buildContext,
  executeAction,
  handleAction,
  toolsSearch,
  toolsGet,
  toolsGetVersion,
  toolsListVersions,
  toolsDelete,
  worksList,
  worksGet,
  worksListRevisions,
  worksDelete,
  runsGet,
  __private: {
    encodeCursor,
    decodeCursor,
    compareRevisions,
    extractGatewayPayload,
    persistGeneratedRecord,
    readWorkGroup,
    defaultInvokeGateway,
    hasScope,
    // 首页公开目录复用同一套公开条件与作品过滤规则，避免首页和动作层
    // 对「公开工具 / 公开作品」的判定发生漂移。两项只供服务端内部使用。
    publicToolCondition,
    workBaseMatch,
  },
};
