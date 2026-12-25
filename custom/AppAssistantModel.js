"use strict";

/**
 * Pure mapping helpers for the appAssistant v1 action layer.
 *
 * The existing platform stores tools in `pptItem` and generated results in
 * `questionData`. This module maps those legacy documents to the v1 contract
 * without requiring a second copy of the content. Keeping the mapping pure
 * makes the legacy adapter cheap to test and keeps the action handler focused
 * on queries, access checks and gateway calls.
 */

const crypto = require("crypto");
const mmh3 = require("murmurhash3js");

const LEGACY_VERSION_PREFIX = "ltv_";

function isTrue(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function folderValues(folderName) {
  const text = String(folderName === undefined || folderName === null ? "" : folderName);
  if (!text) return [];
  const values = [text];
  const number = Number(text);
  if (Number.isFinite(number) && String(number) === text) values.push(number);
  return values;
}

function toIso(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 100000000000 ? value * 1000 : value;
    return new Date(ms).toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    if (/^\d+$/.test(value.trim())) {
      const n = Number(value);
      return new Date(n < 100000000000 ? n * 1000 : n).toISOString();
    }
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date(0).toISOString();
}

function clampText(value, max, fallback) {
  const text =
    value === undefined || value === null
      ? ""
      : typeof value === "string"
        ? value.trim()
        : String(value);
  if (!text || text === "未定义") return fallback || "";
  return text.length > max ? text.slice(0, max) : text;
}

function normalizeTags(value) {
  let list = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === "string" && value.trim()) {
    const trimmed = value.trim();
    if (trimmed !== "未定义") {
      let parsedArray = false;
      if (trimmed[0] === "[") {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            list = parsed;
            parsedArray = true;
          }
        } catch (e) {
          list = [];
        }
      }
      // "[]" is an empty JSON array, not a literal tag named "[]": keep it
      // empty instead of falling back to splitting the raw string.
      if (!parsedArray) list = trimmed.split(/[,，;；\n]/);
    }
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const tag = clampText(item, 40);
    if (!tag || /^\[\s*\]$/.test(tag) || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 30) break;
  }
  return out;
}

function normalizeResultText(value) {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "";
  try {
    return JSON.stringify(value);
  } catch (e) {
    return String(value);
  }
}

function inferOutputKind(result) {
  const text = normalizeResultText(result);
  const trimmed = text.trimStart();
  if (/^data:image\//i.test(trimmed)) return "image";
  if (/^<!doctype\s+html/i.test(trimmed) || /^<(?:html|head|body|main|div|section|svg)[\s>]/i.test(trimmed)) {
    return "html";
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.slides)) return "slides";
      return "json";
    }
  } catch (e) {
    // Plain text is the normal fallback.
  }
  return "text";
}

function mediaTypeFor(kind, result) {
  if (kind === "image") {
    const match = normalizeResultText(result).match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
    return match ? match[1].toLowerCase() : "image/png";
  }
  if (kind === "html") return "text/html";
  if (kind === "json" || kind === "slides") return "application/json";
  return "text/plain";
}

function artifactInfo(result) {
  const text = normalizeResultText(result);
  const kind = inferOutputKind(text);
  return {
    kind,
    mediaType: mediaTypeFor(kind, text),
    text,
  };
}

function toolIdFromDoc(doc) {
  return String((doc && (doc.documentId || doc._id)) || "");
}

function toolVersionIdFor(toolId) {
  return LEGACY_VERSION_PREFIX + String(toolId || "");
}

function toolIdFromVersionId(versionId) {
  const value = String(versionId || "");
  if (!value.startsWith(LEGACY_VERSION_PREFIX)) return "";
  return value.slice(LEGACY_VERSION_PREFIX.length);
}

function toolPublished(doc) {
  return isTrue(doc && doc.publishStatus);
}

function isVersionedTool(doc) {
  return !!(doc && (doc.appAssistantVersioned === true || doc.appAssistantVersioned === "true"));
}

function toolVisibility(doc) {
  if (isVersionedTool(doc)) {
    const visibility = doc.appAssistantVisibility;
    if (visibility === "private" || visibility === "unlisted" || visibility === "public") {
      return visibility;
    }
    return "private";
  }
  return toolPublished(doc) ? "public" : "private";
}

function toolAccessibleByOther(doc) {
  if (!doc) return false;
  if (isVersionedTool(doc)) {
    return (
      !!doc.appAssistantPublishedVersionId &&
      (toolVisibility(doc) === "public" || toolVisibility(doc) === "unlisted")
    );
  }
  return toolPublished(doc);
}

function toolFingerprint(doc) {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        documentId: toolIdFromDoc(doc),
        prompt: doc && doc.prompt !== undefined ? doc.prompt : "",
        document: doc && doc.document !== undefined ? doc.document : "",
        documentType: doc && doc.documentType !== undefined ? doc.documentType : "",
        apiName: doc && doc.apiName !== undefined ? doc.apiName : "",
        model: doc && doc.model !== undefined ? doc.model : "",
      })
    )
    .digest("hex");
}

function legacyManifest(doc) {
  const name = clampText(doc && (doc.title || doc.name), 120, "未命名工具");
  const summary = clampText(
    doc && (doc.description || doc.introduce),
    600,
    name
  );
  const documentType = String((doc && doc.documentType) || "").toLowerCase();
  const outputKind = documentType === "agent" ? "text" : "mixed";
  return {
    whenToUse: clampText(
      `当用户需要「${name}」时使用。${summary}`,
      1000,
      `当用户需要「${name}」时使用。`
    ),
    whenNotToUse: [],
    inputSchema: {
      type: "object",
      properties: {
        context: {
          type: "string",
          description:
            "给工具的自然语言输入或资料。兼容旧工具时，也可直接传任意 JSON 输入对象。",
        },
      },
      required: [],
      additionalProperties: true,
    },
    output: {
      kind: outputKind,
      description: "生成的文本、页面或其他内容会作为一份作品保存。",
    },
    examples: [
      {
        title: "最小输入示例",
        input: { context: "请按你的需求输入资料或任务。" },
      },
    ],
  };
}

function legacyValidation(doc) {
  if (toolPublished(doc)) {
    return {
      status: "passed",
      checks: [
        {
          name: "legacy_publish_status",
          status: "passed",
        },
      ],
    };
  }
  return { status: "not_run", checks: [] };
}

function legacyActor(doc) {
  const id = clampText(doc && doc.folderName, 128, "legacy-owner");
  const actor = { type: "user", id };
  const label = clampText(doc && (doc.creator || doc.appOwner), 120);
  if (label) actor.label = label;
  return actor;
}

function toTool(doc) {
  const id = toolIdFromDoc(doc);
  const versioned = isVersionedTool(doc);
  const legacyVersionId = toolVersionIdFor(id);
  const published = versioned
    ? !!doc.appAssistantPublishedVersionId
    : toolPublished(doc);
  const draftVersionId = versioned
    ? doc.appAssistantDraftVersionId || null
    : legacyVersionId;
  const publishedVersionId = versioned
    ? doc.appAssistantPublishedVersionId || null
    : published
      ? legacyVersionId
      : null;
  const time = doc && (doc.time || doc.publishTime || doc._time);
  return {
    id,
    ownerId: String((doc && doc.folderName) || ""),
    name: clampText(doc && (doc.title || doc.name), 120, "未命名工具"),
    summary: clampText(
      doc && (doc.description || doc.introduce),
      600,
      clampText(doc && (doc.title || doc.name), 120, "未命名工具")
    ),
    tags: normalizeTags(doc && doc.tags),
    lifecycle: doc && doc._delete === true ? "archived" : "active",
    visibility: toolVisibility(doc),
    draftVersionId,
    publishedVersionId,
    latestVersionNumber: versioned
      ? Math.max(1, Number(doc.appAssistantLatestVersionNumber) || 1)
      : 1,
    createdAt: toIso(time),
    updatedAt: toIso(
      doc && (doc.publishTime || doc.updateTime || doc.time || doc._time)
    ),
  };
}

function toToolVersionSummary(doc) {
  const id = toolIdFromDoc(doc);
  const time = doc && (doc.time || doc.publishTime || doc._time);
  const summary = {
    id: toolVersionIdFor(id),
    toolId: id,
    versionNumber: 1,
    parentVersionId: null,
    manifest: legacyManifest(doc),
    validation: legacyValidation(doc),
    contentHash: toolFingerprint(doc),
    createdAt: toIso(time),
    createdBy: legacyActor(doc),
  };
  const changeSummary = clampText(doc && (doc.description || doc.introduce), 2000);
  if (changeSummary) summary.changeSummary = changeSummary;
  return summary;
}

function toToolVersionSummaryFromDoc(doc) {
  const summary = {
    id: String(doc.id || ""),
    toolId: String(doc.toolId || ""),
    versionNumber: Math.max(1, Number(doc.versionNumber) || 1),
    parentVersionId: doc.parentVersionId ? String(doc.parentVersionId) : null,
    manifest: JSON.parse(JSON.stringify(doc.manifest || legacyManifest({}))),
    validation: JSON.parse(
      JSON.stringify(doc.validation || { status: "not_run", checks: [] })
    ),
    contentHash: String(doc.contentHash || ""),
    createdAt: toIso(doc.createdAt),
    createdBy:
      doc.createdBy && typeof doc.createdBy === "object"
        ? JSON.parse(JSON.stringify(doc.createdBy))
        : { type: "system", id: "app-assistant" },
  };
  if (doc.changeSummary) {
    summary.changeSummary = clampText(doc.changeSummary, 2000);
  }
  return summary;
}

function toToolVersionFromDoc(doc) {
  const version = toToolVersionSummaryFromDoc(doc);
  const implementation = doc.implementation || {};
  version.implementation = {
    runtime: "transweb-web-app",
    prompt:
      typeof implementation.prompt === "string" ? implementation.prompt : "",
    componentCode:
      typeof implementation.componentCode === "string"
        ? implementation.componentCode
        : "",
    dependencies: Array.isArray(implementation.dependencies)
      ? implementation.dependencies
      : [],
  };
  return version;
}

function toToolVersion(doc, options) {
  const opts = options || {};
  const version = toToolVersionSummary(doc);
  version.implementation = {
    runtime: "transweb-web-app",
    prompt: typeof doc.prompt === "string" ? doc.prompt : "",
    componentCode: typeof opts.componentCode === "string" ? opts.componentCode : "",
    dependencies: [],
  };
  return version;
}

function toToolSearchItem(doc, isOwner, manifest) {
  const tool = toTool(doc);
  const effectiveManifest = manifest || legacyManifest(doc);
  return {
    id: tool.id,
    name: tool.name,
    summary: tool.summary,
    tags: tool.tags,
    ownership: isOwner ? "mine" : "public",
    visibility: tool.visibility,
    // 草稿版本同样可以运行：所有者可以用自己的草稿（或已发布）版本试运行。
    // 非所有者只能运行已发布且可公开访问的版本。
    callable: !!tool.publishedVersionId || (isOwner && !!tool.draftVersionId),
    publishedVersionId: tool.publishedVersionId,
    draftVersionId: isOwner ? tool.draftVersionId : null,
    whenToUse: effectiveManifest.whenToUse,
    outputKind: effectiveManifest.output.kind,
    updatedAt: tool.updatedAt,
  };
}

function workIdFromRecord(record) {
  return String((record && (record.workId || record._id)) || "");
}

function normalizeDetailId(value) {
  if (value === undefined || value === null) return null;
  return String(value);
}

function deriveWorkTitle(record) {
  const direct = clampText(record && record.title, 200);
  if (direct) return direct;
  const result = normalizeResultText(record && record.result);
  try {
    const parsed = JSON.parse(result);
    if (parsed && typeof parsed === "object") {
      const title = clampText(parsed.title || parsed.name || parsed.subject, 200);
      if (title) return title;
    }
  } catch (e) {
    // Fall through to a lightweight HTML/title or ID-based title.
  }
  const htmlTitle = result.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (htmlTitle) {
    const title = clampText(htmlTitle[1].replace(/<[^>]+>/g, ""), 200);
    if (title) return title;
  }
  const id = String((record && record._id) || "");
  return id ? `作品 ${id.slice(-6)}` : "作品";
}

function readWorkDescriptionValue(value) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (!text || text === "undefined" || text === "未定义") return "";
  return clampText(text.replace(/\s+/g, " "), 600);
}

function deriveWorkDescription(record) {
  if (!record) return "";
  const direct =
    readWorkDescriptionValue(record.description) ||
    readWorkDescriptionValue(record.introduce);
  if (direct) return direct;
  const raw = normalizeResultText(record.result).trim();
  if (!raw) return "";
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return "";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "";
  return (
    readWorkDescriptionValue(parsed.description) ||
    readWorkDescriptionValue(parsed.introduce) ||
    readWorkDescriptionValue(parsed.summary)
  );
}

function actorFromRecord(record) {
  if (record && record.appAssistantActor && typeof record.appAssistantActor === "object") {
    return record.appAssistantActor;
  }
  if (record && record.createdBy && typeof record.createdBy === "object") {
    return record.createdBy;
  }
  return {
    type: "user",
    id: String((record && record.folderName) || "legacy-owner"),
  };
}

function toWork(record, options) {
  const opts = options || {};
  const artifact = artifactInfo(record.result);
  const source = {};
  if (record.documentId) {
    source.toolId = String(record.documentId);
    source.toolVersionId =
      record.appAssistantToolVersionId ||
      toolVersionIdFor(record.documentId);
  }
  if (record.appAssistantRunId) source.runId = String(record.appAssistantRunId);
  const visibility = isTrue(record.isShare) ? "public" : "private";
  return {
    id: workIdFromRecord(record),
    ownerId: String(record.folderName || ""),
    title: deriveWorkTitle(record),
    description: deriveWorkDescription(record),
    outputKind: artifact.kind,
    mediaType: artifact.mediaType,
    source,
    lifecycle: record._delete === true ? "archived" : "active",
    visibility,
    currentRevisionId: String(record._id || ""),
    revisionCount: Math.max(1, Number(opts.revisionCount) || 1),
    tags: normalizeTags(record.tags),
    createdAt: toIso(
      opts.createdAtMs || record.appAssistantCreatedAt || record._time || record.createdAt
    ),
    updatedAt: toIso(
      record.appAssistantCompletedAt || record._time || record.updatedAt
    ),
  };
}

function toWorkRevision(record) {
  const artifact = artifactInfo(record.result);
  const source = {};
  if (record.appAssistantToolVersionId) {
    source.toolVersionId = String(record.appAssistantToolVersionId);
  } else if (record.documentId) {
    source.toolVersionId = toolVersionIdFor(record.documentId);
  }
  if (record.appAssistantRunId) source.runId = String(record.appAssistantRunId);
  if (record.restoredFromRevisionId) {
    source.restoredFromRevisionId = String(record.restoredFromRevisionId);
  }
  let origin = record.revisionOrigin;
  if (!origin) origin = record.parentRevisionId ? "edited" : "generated";
  const revision = {
    id: String(record._id || ""),
    workId: workIdFromRecord(record),
    revisionNumber: Math.max(1, Number(record.revisionNumber) || 1),
    parentRevisionId: normalizeDetailId(record.parentRevisionId),
    origin,
    content: {
      mediaType: artifact.mediaType,
      text: artifact.text,
    },
    input:
      record.appAssistantInput && typeof record.appAssistantInput === "object"
        ? record.appAssistantInput
        : null,
    source,
    contentHash: crypto
      .createHash("sha256")
      .update(artifact.text)
      .digest("hex"),
    createdAt: toIso(record.appAssistantCreatedAt || record._time || record.createdAt),
    createdBy: actorFromRecord(record),
  };
  const changeSummary = clampText(record.changeSummary, 2000);
  if (changeSummary) revision.changeSummary = changeSummary;
  return revision;
}

function toWorkRevisionSummary(record) {
  const revision = toWorkRevision(record);
  return {
    id: revision.id,
    workId: revision.workId,
    revisionNumber: revision.revisionNumber,
    parentRevisionId: revision.parentRevisionId,
    origin: revision.origin,
    contentHash: revision.contentHash,
    createdAt: revision.createdAt,
    createdBy: revision.createdBy,
    ...(revision.changeSummary ? { changeSummary: revision.changeSummary } : {}),
  };
}

function toRun(record) {
  const resultCost = Number(record.appAssistantPointsCost);
  const settledCost = Number(record.pointsCost);
  const points =
    Number.isFinite(resultCost) && resultCost >= 0
      ? resultCost
      : Number.isFinite(settledCost) && settledCost >= 0
        ? settledCost
        : 0;
  const run = {
    id: String(record.appAssistantRunId || ""),
    toolId: String(record.documentId || ""),
    toolVersionId:
      record.appAssistantToolVersionId ||
      toolVersionIdFor(record.documentId || ""),
    input:
      record.appAssistantInput && typeof record.appAssistantInput === "object"
        ? record.appAssistantInput
        : {},
    status: record.appAssistantRunStatus || "succeeded",
    workId: workIdFromRecord(record),
    workRevisionId: String(record._id || ""),
    sourceInterface: record.appAssistantSourceInterface || "web",
    actor: actorFromRecord(record),
    cost: { points },
    createdAt: toIso(
      record.appAssistantCreatedAt || record._time || record.createdAt
    ),
  };
  const completedAt = toIso(
    record.appAssistantCompletedAt || record._time || record.createdAt
  );
  if (completedAt) run.completedAt = completedAt;
  if (typeof record.result === "string") run.result = record.result;
  return run;
}

function toRunDocument(record) {
  const run = {
    id: String(record.id || ""),
    toolId: String(record.toolId || ""),
    toolVersionId: String(record.toolVersionId || ""),
    input:
      record.input && typeof record.input === "object" ? record.input : {},
    status: record.status || "succeeded",
    workId: record.workId ? String(record.workId) : null,
    workRevisionId: record.workRevisionId
      ? String(record.workRevisionId)
      : null,
    sourceInterface: record.sourceInterface || "web",
    actor: record.actor || { type: "user", id: "unknown" },
    cost: {
      points: Number(record.cost && record.cost.points) || 0,
    },
    createdAt: toIso(record.createdAt),
  };
  if (record.completedAt) run.completedAt = toIso(record.completedAt);
  for (const key of ["prompt", "reasoning", "result"]) {
    if (typeof record[key] === "string") run[key] = record[key];
  }
  if (record.error && typeof record.error === "object") {
    run.error = {
      code: String(record.error.code || "INTERNAL_ERROR"),
      message: String(record.error.message || "运行失败。"),
    };
  }
  return run;
}

function extractGeneratedText(payload) {
  if (!payload || typeof payload !== "object") return "";
  const usage = payload.usage;
  const containers = [payload];
  if (usage && typeof usage === "object") containers.push(usage);
  const data = payload.data;
  if (typeof data === "string" && data.trim()) return data;
  if (data && typeof data === "object") containers.push(data);
  for (const container of containers) {
    for (const key of ["result", "content", "text"]) {
      const value = container[key];
      if (typeof value === "string" && value.trim()) return value;
      if (value && typeof value === "object") {
        try {
          return JSON.stringify(value);
        } catch (e) {
          // Try the next field.
        }
      }
    }
  }
  return "";
}

function inputToContext(input) {
  const value = input && typeof input === "object" ? input : {};
  for (const key of ["context", "prompt", "text", "query"]) {
    if (typeof value[key] === "string" && value[key].trim()) return value[key];
  }
  return JSON.stringify(value);
}

function buildRevisionContext(currentResult, request) {
  return (
    "下面是该作品当前的内容（可能是 JSON）：\n" +
    normalizeResultText(currentResult) +
    "\n\n请按用户要求修改它，并只输出修改后的完整内容（不要解释、不要代码围栏）：\n" +
    String(request || "")
  );
}

function resultVersionId(resultText) {
  return mmh3.x64.hash128(normalizeResultText(resultText), 31);
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((item) => stableStringify(item)).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return (
    "{" +
    keys
      .filter((key) => value[key] !== undefined)
      .map((key) => JSON.stringify(key) + ":" + stableStringify(value[key]))
      .join(",") +
    "}"
  );
}

function requestHash(action, params) {
  return crypto
    .createHash("sha256")
    .update(stableStringify({ action, params }))
    .digest("hex");
}

module.exports = {
  LEGACY_VERSION_PREFIX,
  folderValues,
  isTrue,
  toIso,
  clampText,
  normalizeTags,
  normalizeResultText,
  inferOutputKind,
  artifactInfo,
  toolIdFromDoc,
  toolVersionIdFor,
  toolIdFromVersionId,
  toolPublished,
  isVersionedTool,
  toolVisibility,
  toolAccessibleByOther,
  toolFingerprint,
  legacyManifest,
  legacyValidation,
  legacyActor,
  toTool,
  toToolVersionSummary,
  toToolVersion,
  toToolVersionSummaryFromDoc,
  toToolVersionFromDoc,
  toToolSearchItem,
  workIdFromRecord,
  deriveWorkTitle,
  deriveWorkDescription,
  toWork,
  toWorkRevision,
  toWorkRevisionSummary,
  toRun,
  toRunDocument,
  extractGeneratedText,
  inputToContext,
  buildRevisionContext,
  resultVersionId,
  stableStringify,
  requestHash,
};
