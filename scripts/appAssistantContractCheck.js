#!/usr/bin/env node
"use strict";

/**
 * Validate the normative TransWeb 应用助手 v1 contracts.
 *
 * This is intentionally a contract check, not a server implementation:
 * - domain examples must validate against domain.schema.json
 * - every AI action request must validate against actions.schema.json
 * - cross-object invariants used by the design must hold in the examples
 *
 * Run with: npm run check:app-assistant-contract
 */

const fs = require("fs");
const path = require("path");
const Ajv = require("ajv");

const ROOT = path.resolve(__dirname, "..");
const CONTRACT_DIR = path.join(ROOT, "contracts", "app-assistant", "v1");
const EXAMPLE_DIR = path.join(CONTRACT_DIR, "examples");
const DOMAIN_DIR = path.join(EXAMPLE_DIR, "domain");

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function formatErrors(errors) {
  return (errors || [])
    .map((e) => `${e.dataPath || "/"} ${e.message}`)
    .join("; ");
}

function expectValid(validate, value, label) {
  if (!validate(value)) {
    throw new Error(`${label} 不符合契约：${formatErrors(validate.errors)}`);
  }
}

function assert(condition, label) {
  if (!condition) throw new Error(`语义检查失败：${label}`);
}

const domainSchema = readJson(path.join(CONTRACT_DIR, "domain.schema.json"));
const actionsSchema = readJson(path.join(CONTRACT_DIR, "actions.schema.json"));
const actionNames = actionsSchema.oneOf
  .map((item) => item.properties.action.const)
  .sort();

const ajv = new Ajv({ allErrors: true, strict: false });

function compileDef(def) {
  const local = { ...domainSchema };
  delete local.$id;
  local.oneOf = [{ $ref: `#/definitions/${def}` }];
  return ajv.compile(local);
}

const domainValidators = {
  Tool: compileDef("Tool"),
  ToolVersion: compileDef("ToolVersion"),
  ToolVersionSummary: compileDef("ToolVersionSummary"),
  Work: compileDef("Work"),
  WorkRevision: compileDef("WorkRevision"),
  Run: compileDef("Run"),
  Operation: compileDef("Operation"),
};

const actionValidate = ajv.compile(actionsSchema);

const fixtureSpecs = [
  ["Tool", "tool.json"],
  ["ToolVersion", "tool-version-published.json"],
  ["ToolVersionSummary", "tool-version-draft-summary.json"],
  ["Work", "work.json"],
  ["WorkRevision", "work-revision-generated.json"],
  ["WorkRevision", "work-revision-edited.json"],
  ["Run", "run.json"],
  ["Operation", "operation.json"],
];

const fixtures = fixtureSpecs.map(([def, file]) => {
  const value = readJson(path.join(DOMAIN_DIR, file));
  expectValid(domainValidators[def], value, file);
  return { def, file, value };
});

const byType = (def) =>
  fixtures.filter((item) => item.def === def).map((item) => item.value);
const tools = byType("Tool");
const versions = [
  ...byType("ToolVersion"),
  ...byType("ToolVersionSummary"),
];
const works = byType("Work");
const revisions = byType("WorkRevision");
const runs = byType("Run");
const operations = byType("Operation");

const allIds = new Map();
for (const { file, value } of fixtures) {
  assert(!allIds.has(value.id), `${file} 的 id 与其他示例重复：${value.id}`);
  allIds.set(value.id, value);
}

const versionById = new Map(versions.map((version) => [version.id, version]));
const revisionById = new Map(revisions.map((revision) => [revision.id, revision]));
const runById = new Map(runs.map((run) => [run.id, run]));
const workById = new Map(works.map((work) => [work.id, work]));

for (const tool of tools) {
  const toolVersions = versions.filter((version) => version.toolId === tool.id);
  assert(toolVersions.length > 0, `工具 ${tool.id} 至少应有一个版本`);
  const maxVersionNumber = Math.max(
    ...toolVersions.map((version) => version.versionNumber)
  );
  assert(
    tool.latestVersionNumber === maxVersionNumber,
    `工具 ${tool.id} 的 latestVersionNumber 应等于当前最大版本号`
  );
  assert(
    new Set(toolVersions.map((version) => version.versionNumber)).size ===
      toolVersions.length,
    `工具 ${tool.id} 的版本号不能重复`
  );

  if (tool.draftVersionId) {
    const draft = versionById.get(tool.draftVersionId);
    assert(!!draft, `工具 ${tool.id} 的 draftVersionId 不存在`);
    assert(
      draft.toolId === tool.id,
      `工具 ${tool.id} 的 draftVersionId 必须指向本工具的版本`
    );
  }
  if (tool.publishedVersionId) {
    const published = versionById.get(tool.publishedVersionId);
    assert(!!published, `工具 ${tool.id} 的 publishedVersionId 不存在`);
    assert(
      published.toolId === tool.id,
      `工具 ${tool.id} 的 publishedVersionId 必须指向本工具的版本`
    );
    assert(
      published.validation.status === "passed",
      `工具 ${tool.id} 的已发布版本必须通过校验`
    );
  }
}

for (const version of versions) {
  if (!version.parentVersionId) continue;
  const parent = versionById.get(version.parentVersionId);
  assert(!!parent, `版本 ${version.id} 的 parentVersionId 不存在`);
  assert(
    parent.toolId === version.toolId,
    `版本 ${version.id} 的 parentVersionId 必须指向同一工具`
  );
  assert(
    parent.versionNumber < version.versionNumber,
    `版本 ${version.id} 的版本号必须大于父版本`
  );
}

for (const work of works) {
  const current = revisionById.get(work.currentRevisionId);
  assert(!!current, `作品 ${work.id} 的 currentRevisionId 不存在`);
  assert(
    current.workId === work.id,
    `作品 ${work.id} 的当前修订必须属于本作品`
  );
  const workRevisions = revisions.filter((revision) => revision.workId === work.id);
  assert(
    work.revisionCount === workRevisions.length,
    `作品 ${work.id} 的 revisionCount 应与示例版本链一致`
  );

  const { source } = work;
  if (source.toolId) {
    assert(!!tools.find((tool) => tool.id === source.toolId), `作品 ${work.id} 的来源工具不存在`);
  }
  if (source.toolVersionId) {
    const sourceVersion = versionById.get(source.toolVersionId);
    assert(!!sourceVersion, `作品 ${work.id} 的来源工具版本不存在`);
    assert(
      !source.toolId || sourceVersion.toolId === source.toolId,
      `作品 ${work.id} 的来源工具版本必须属于来源工具`
    );
  }
  if (source.runId) {
    const sourceRun = runById.get(source.runId);
    assert(!!sourceRun, `作品 ${work.id} 的来源 run 不存在`);
    assert(sourceRun.workId === work.id, `作品 ${work.id} 的来源 run 必须指向本作品`);
  }
}

for (const revision of revisions) {
  if (revision.parentRevisionId) {
    const parent = revisionById.get(revision.parentRevisionId);
    assert(!!parent, `作品修订 ${revision.id} 的 parentRevisionId 不存在`);
    assert(
      parent.workId === revision.workId,
      `作品修订 ${revision.id} 的父修订必须属于同一作品`
    );
    assert(
      parent.revisionNumber < revision.revisionNumber,
      `作品修订 ${revision.id} 的修订号必须大于父修订`
    );
  }
  if (revision.source.runId) {
    const sourceRun = runById.get(revision.source.runId);
    assert(!!sourceRun, `作品修订 ${revision.id} 的来源 run 不存在`);
    assert(
      sourceRun.workRevisionId === revision.id,
      `作品修订 ${revision.id} 的来源 run 必须指向本修订`
    );
  }
}

for (const run of runs) {
  const version = versionById.get(run.toolVersionId);
  assert(!!version, `运行 ${run.id} 的 toolVersionId 不存在`);
  assert(version.toolId === run.toolId, `运行 ${run.id} 的 toolId 与版本不一致`);
  if (run.status === "succeeded") {
    assert(!!run.workId, `成功的运行 ${run.id} 必须产出 workId`);
    assert(!!run.workRevisionId, `成功的运行 ${run.id} 必须产出 workRevisionId`);
    const work = workById.get(run.workId);
    const revision = revisionById.get(run.workRevisionId);
    assert(!!work && !!revision, `运行 ${run.id} 的产出对象不存在`);
    assert(revision.workId === work.id, `运行 ${run.id} 产出的作品与修订不匹配`);
    assert(
      revision.origin === "generated",
      `成功的运行 ${run.id} 应产出一条 generated 修订`
    );
  } else {
    assert(!run.workId, `未成功的运行 ${run.id} 不应产出 workId`);
    assert(!run.workRevisionId, `未成功的运行 ${run.id} 不应产出 workRevisionId`);
  }
}

for (const operation of operations) {
  assert(
    actionNames.includes(operation.action),
    `操作 ${operation.id} 的 action 不在动作清单中`
  );
}

const actionRequests = readJson(path.join(EXAMPLE_DIR, "action-requests.json"));
assert(Array.isArray(actionRequests), "action-requests.json 应为数组");
const exampleActions = actionRequests.map((request) => request.action).sort();
assert(
  new Set(exampleActions).size === exampleActions.length,
  "每个动作应恰好有一个请求示例"
);
assert(
  JSON.stringify(exampleActions) === JSON.stringify(actionNames),
  "动作清单与请求示例不一致；请同时补齐 schema 和 examples"
);

for (const request of actionRequests) {
  expectValid(actionValidate, request, `动作 ${request.action}`);
}

// Negative checks: make sure the contract actually rejects the two mistakes
// that caused data loss in the legacy flow.
assert(
  !actionValidate({
    action: "tools.revise",
    params: {
      toolId: "tool_quarterly_report",
      baseVersionId: "tver_quarterly_report_1",
      request: "改一下",
    },
  }),
  "tools.revise 必须要求 expectedDraftVersionId"
);

const invalidRevision = JSON.parse(
  JSON.stringify(byType("WorkRevision")[0])
);
invalidRevision.content.assetUri = "bucket://demo";
assert(
  !domainValidators.WorkRevision(invalidRevision),
  "WorkRevision.content 不能同时包含 text 和 assetUri"
);
assert(
  !domainValidators.ToolVersionSummary(byType("ToolVersion")[0]),
  "ToolVersionSummary 不得包含实现代码"
);

console.log(
  JSON.stringify(
    {
      ok: true,
      contract: "appAssistant/v1",
      domainDefinitions: 7,
      domainFixtures: fixtures.length,
      actions: actionNames.length,
      actionExamples: actionRequests.length,
      negativeChecks: 3,
    },
    null,
    2
  )
);
