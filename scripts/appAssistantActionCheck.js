#!/usr/bin/env node
"use strict";

/**
 * Integration check for the first AppAssistant action slice.
 *
 * It starts an isolated temporary mongod when no test server is supplied,
 * seeds legacy `pptItem` / `questionData` records, invokes the real action
 * handler with a fake model gateway, and validates the returned domain
 * objects against the v1 JSON Schemas.
 *
 * Run with: npm run check:app-assistant-actions
 * Optional: APP_ASSISTANT_TEST_MONGO_URL=mongodb://127.0.0.1:27017
 */

const assert = require("assert");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const Ajv = require("ajv");
const { MongoClient, ObjectId } = require("mongodb");
const AppAssistant = require("../custom/AppAssistantTool.js");
const Model = require("../custom/AppAssistantModel.js");
const ApiKeyTool = require("../custom/ApiKeyTool.js");
const appAssistantRoutes = require("../interface/appAssistant.js");

const SCHEMA_PATH = path.resolve(
  __dirname,
  "..",
  "contracts",
  "app-assistant",
  "v1",
  "domain.schema.json"
);

function compileValidators() {
  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf8"));
  const ajv = new Ajv({ allErrors: true, strict: false });
  const out = {};
  for (const def of [
    "Tool",
    "ToolVersion",
    "ToolVersionSummary",
    "Work",
    "WorkRevision",
    "Run",
  ]) {
    const local = { ...schema };
    delete local.$id;
    local.oneOf = [{ $ref: `#/definitions/${def}` }];
    out[def] = ajv.compile(local);
  }
  return out;
}

function expectValid(validators, def, value, label) {
  if (!validators[def](value)) {
    throw new Error(
      `${label} 不符合 ${def} schema: ${JSON.stringify(validators[def].errors)}`
    );
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function connectWithRetry(url, timeoutMs) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeoutMs) {
    try {
      return await MongoClient.connect(url, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        serverSelectionTimeoutMS: 500,
      });
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError || new Error("MongoDB 连接超时");
}

async function startTemporaryMongo() {
  const available = spawnSync("mongod", ["--version"], { stdio: "ignore" });
  if (available.error || available.status !== 0) {
    console.log("SKIP: 未找到 mongod，跳过动作层集成校验。");
    return null;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "transweb-app-assistant-"));
  const port = await freePort();
  const log = path.join(dir, "mongod.log");
  const child = spawn(
    "mongod",
    [
      "--dbpath",
      dir,
      "--port",
      String(port),
      "--bind_ip",
      "127.0.0.1",
      "--logpath",
      log,
    ],
    { stdio: "ignore" }
  );
  let childError = null;
  child.once("error", (error) => {
    childError = error;
  });
  try {
    const client = await connectWithRetry(`mongodb://127.0.0.1:${port}`, 20000);
    if (childError) throw childError;
    return {
      client,
      child,
      dir,
      ownServer: true,
    };
  } catch (error) {
    try {
      child.kill("SIGKILL");
    } catch (e) {
      // ignore cleanup failure
    }
    fs.rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

async function stopTemporaryMongo(resource) {
  if (!resource) return;
  try {
    await resource.client.close();
  } catch (e) {
    // ignore cleanup failure
  }
  if (resource.ownServer) {
    try {
      resource.child.kill("SIGTERM");
    } catch (e) {
      // ignore cleanup failure
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    fs.rmSync(resource.dir, { recursive: true, force: true });
  }
}

function makeResponse() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    headersSent: false,
    writableEnded: false,
    setHeader(key, value) {
      this.headers[String(key).toLowerCase()] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      this.headersSent = true;
      this.writableEnded = true;
      return this;
    },
  };
}

function apiKey(folderName, scopes, id) {
  return {
    keyId: id || "key_" + folderName,
    name: "action check " + folderName,
    scopes,
    folderName,
  };
}

async function main() {
  const validators = compileValidators();
  assert.strictEqual(
    appAssistantRoutes["v1/actions"].method,
    "post",
    "接口文件应注册 POST v1/actions"
  );
  for (const scope of [
    "tools:read",
    "tools:write",
    "tools:run",
    "works:read",
    "works:write",
  ]) {
    assert(ApiKeyTool.SCOPES.includes(scope), `API Key 白名单缺少 ${scope}`);
  }
  const suppliedUrl = process.env.APP_ASSISTANT_TEST_MONGO_URL;
  let mongo;
  let client;
  if (suppliedUrl) {
    client = await MongoClient.connect(suppliedUrl, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
  } else {
    mongo = await startTemporaryMongo();
    if (!mongo) return;
    client = mongo.client;
  }

  const dbName =
    "app_assistant_action_check_" + process.pid + "_" + Date.now().toString(36);
  const database = client.db(dbName);
  const ownerA = "action_owner_a_" + process.pid;
  const ownerB = "action_owner_b_" + process.pid;
  const toolA = "a".repeat(32);
  const toolB = "b".repeat(32);
  const toolC = "c".repeat(32);
  const now = Date.now();
  const gatewayOutputs = [
    JSON.stringify({ title: "新汇报", slides: [{ title: "第一页" }] }),
    JSON.stringify({ title: "新汇报（精简）", slides: [{ title: "精简页" }] }),
    JSON.stringify({ title: "旧作品修订", paragraphs: ["新内容"] }),
  ];
  const gatewayCalls = [];
  const deps = {
    invokeGateway: async (input) => {
      gatewayCalls.push(input);
      const text = gatewayOutputs.shift();
      if (!text) throw new Error("测试 gateway 没有剩余输出");
      return {
        recordId: new ObjectId().toHexString(),
        text,
        pointsCost: 11,
      };
    },
  };
  const defaultScopes = [
    "tools:read",
    "tools:write",
    "tools:run",
    "works:read",
    "works:write",
  ];
  const ownerAKey = apiKey(ownerA, defaultScopes);
  const ownerBKey = apiKey(ownerB, ["tools:read", "works:read"]);

  function request(action, params, options) {
    const opts = options || {};
    const key = opts.apiKey === undefined ? ownerAKey : opts.apiKey;
    const folderName =
      opts.folderName || (key && key.folderName) || ownerA;
    const headers = { ...(opts.headers || {}) };
    if (opts.idempotencyKey) {
      headers["idempotency-key"] = opts.idempotencyKey;
    }
    if (opts.confirmationToken) {
      headers["confirmation-token"] = opts.confirmationToken;
    }
    if (opts.client !== false) headers["x-transweb-client"] = "ai_skill";
    return {
      body: { action, params, ...(opts.reason ? { reason: opts.reason } : {}) },
      session: {
        data: {
          logined: true,
          folderName,
          account: folderName,
        },
      },
      headers,
      apiKey: key || undefined,
      get(name) {
        return this.headers[String(name).toLowerCase()] || "";
      },
    };
  }

  async function call(action, params, options) {
    const opts = options || {};
    const invoke = async (requestOptions) => {
      const res = makeResponse();
      await AppAssistant.handleAction(
        request(action, params, requestOptions),
        res,
        { database: dbName },
        client,
        requestOptions.deps || deps
      );
      assert(
        res.body && res.body.meta && res.body.meta.requestId,
        `${action} 缺少 meta`
      );
      return res;
    };
    let res = await invoke(opts);
    if (
      opts.autoConfirm !== false &&
      res.statusCode === 428 &&
      res.body &&
      res.body.error &&
      res.body.error.code === "CONFIRMATION_REQUIRED"
    ) {
      const confirmation =
        res.body.error.details && res.body.error.details.confirmation;
      if (!confirmation || !confirmation.token) {
        throw new Error(`${action} 的确认响应缺少 token`);
      }
      res = await invoke({
        ...opts,
        confirmationToken: confirmation.token,
      });
    }
    return res;
  }

  function ok(res, label) {
    assert.strictEqual(
      res.statusCode,
      200,
      `${label} 应成功，实际 ${res.statusCode}: ${JSON.stringify(res.body)}`
    );
    assert.strictEqual(res.body.ok, true, `${label} ok 应为 true`);
    return res.body.data;
  }

  function fails(res, code, status, label) {
    assert.strictEqual(res.body.ok, false, `${label} 应失败`);
    assert.strictEqual(res.body.error.code, code, `${label} 错误码`);
    if (status) assert.strictEqual(res.statusCode, status, `${label} HTTP 状态`);
  }

  try {
    await database.collection("pptItem").insertMany([
      {
        _id: new ObjectId(),
        documentId: toolA,
        folderName: ownerA,
        title: "季度汇报生成器",
        description: "把季度数据变成在线汇报页",
        tags: "汇报,PPT",
        documentType: "skill",
        publishStatus: "true",
        time: now,
        publishTime: now,
        prompt: "把季度数据生成汇报页。",
        document: "/bucket/personal/not-present/action-check-a.vue",
        creator: "ownerA",
      },
      {
        _id: new ObjectId(),
        documentId: toolB,
        folderName: ownerB,
        title: "公共图表工具",
        description: "生成图表",
        tags: ["图表"],
        documentType: "skill",
        publishStatus: "true",
        time: now + 1,
        prompt: "生成图表。",
      },
      {
        _id: new ObjectId(),
        documentId: toolC,
        folderName: ownerA,
        title: "私有草稿工具",
        description: "草稿",
        tags: ["草稿"],
        documentType: "agent",
        publishStatus: "false",
        time: now + 2,
        prompt: "私有草稿。",
      },
    ]);

    const legacyWorkA = new ObjectId();
    const legacyWorkB = new ObjectId();
    await database.collection("questionData").insertMany([
      {
        _id: legacyWorkA,
        folderName: ownerA,
        account: ownerA,
        documentId: toolA,
        result: JSON.stringify({ title: "已有季度作品", paragraphs: ["旧内容"] }),
        _time: now + 10,
        isShare: "false",
      },
      {
        _id: legacyWorkB,
        folderName: ownerB,
        account: ownerB,
        documentId: toolB,
        result: "<main>公共作品</main>",
        _time: now + 20,
        isShare: "true",
      },
      {
        _id: new ObjectId(),
        folderName: ownerA,
        account: ownerA,
        documentId: toolA,
        result: "this must not be listed as a work",
        _time: now + 30,
        recordType: "toolCall",
      },
    ]);

    // ── reads: tools ────────────────────────────────────────────────
    let res = await call("tools.search", { query: "季度" });
    let data = ok(res, "tools.search");
    assert.strictEqual(data.items.length, 1);
    assert.strictEqual(data.items[0].id, toolA);
    assert.strictEqual(data.items[0].ownership, "mine");
    assert.strictEqual(data.items[0].callable, true);

    res = await call("tools.search", {
      scope: "all",
      callableOnly: false,
      limit: 1,
    });
    data = ok(res, "tools.search page 1");
    assert.strictEqual(data.items.length, 1);
    assert(data.nextCursor, "tools.search 应返回 nextCursor");
    const firstId = data.items[0].id;
    res = await call("tools.search", {
      scope: "all",
      callableOnly: false,
      limit: 1,
      cursor: data.nextCursor,
    });
    data = ok(res, "tools.search page 2");
    assert.notStrictEqual(data.items[0].id, firstId, "游标应前进到不同工具");

    res = await call("tools.search", { scope: "mine", callableOnly: false });
    data = ok(res, "tools.search own drafts");
    assert.strictEqual(data.items.length, 2);
    assert(data.items.some((item) => item.id === toolC), "所有者应能看到私有草稿");

    res = await call("tools.get", { toolId: toolA });
    data = ok(res, "tools.get");
    expectValid(validators, "Tool", data.tool, "tools.get tool");
    expectValid(
      validators,
      "ToolVersionSummary",
      data.publishedVersion,
      "tools.get publishedVersion"
    );
    expectValid(
      validators,
      "ToolVersionSummary",
      data.draftVersion,
      "tools.get draftVersion"
    );

    res = await call("tools.getVersion", { versionId: data.tool.publishedVersionId });
    data = ok(res, "tools.getVersion summary");
    expectValid(validators, "ToolVersionSummary", data, "tools.getVersion summary");

    res = await call("tools.getVersion", {
      versionId: data.id,
      includeImplementation: true,
    });
    data = ok(res, "tools.getVersion implementation");
    expectValid(validators, "ToolVersion", data, "tools.getVersion implementation");

    const otherVersionId = Model.toolVersionIdFor(toolA);
    res = await call(
      "tools.getVersion",
      { versionId: otherVersionId, includeImplementation: true },
      { apiKey: ownerBKey }
    );
    fails(res, "FORBIDDEN", 403, "非所有者读取实现");

    res = await call("tools.listVersions", { toolId: toolA });
    data = ok(res, "tools.listVersions");
    assert.strictEqual(data.items.length, 1);
    expectValid(
      validators,
      "ToolVersionSummary",
      data.items[0],
      "tools.listVersions item"
    );

    // ── reads: works ────────────────────────────────────────────────
    res = await call("works.list", { scope: "mine" });
    data = ok(res, "works.list mine");
    assert.strictEqual(data.items.length, 1);
    assert.strictEqual(data.items[0].id, String(legacyWorkA));
    expectValid(validators, "Work", data.items[0], "works.list mine item");

    res = await call(
      "works.list",
      { scope: "public" },
      { apiKey: ownerBKey }
    );
    data = ok(res, "works.list public");
    assert(data.items.some((item) => item.id === String(legacyWorkB)));

    res = await call("works.get", { workId: String(legacyWorkA) });
    data = ok(res, "works.get legacy");
    expectValid(validators, "Work", data.work, "works.get legacy work");
    expectValid(
      validators,
      "WorkRevision",
      data.revision,
      "works.get legacy revision"
    );

    // ── run: create a new work + Run from the existing gateway shape ─
    const beforeRunCount = await database
      .collection("questionData")
      .countDocuments({ folderName: ownerA });
    const runParams = {
      toolId: toolA,
      input: { context: "生成一份 2026 Q4 汇报" },
    };
    res = await call(
      "tools.run",
      runParams,
      { idempotencyKey: "check-run-1", autoConfirm: false }
    );
    fails(res, "CONFIRMATION_REQUIRED", 428, "tools.run 需要确认");
    assert.strictEqual(
      res.body.error.details.confirmation.token.slice(0, 5),
      "conf_"
    );
    assert.strictEqual(gatewayCalls.length, 0);
    const runConfirmation = res.body.error.details.confirmation.token;
    const runKey = "check-run-1-confirmed";
    res = await call(
      "tools.run",
      runParams,
      {
        idempotencyKey: runKey,
        confirmationToken: runConfirmation,
        autoConfirm: false,
      }
    );
    const run = ok(res, "tools.run");
    expectValid(validators, "Run", run, "tools.run");
    assert.strictEqual(run.status, "succeeded");
    assert.strictEqual(run.toolId, toolA);
    assert.strictEqual(run.workId, run.workRevisionId);
    assert.strictEqual(gatewayCalls.length, 1);
    assert.strictEqual(gatewayCalls[0].context, "生成一份 2026 Q4 汇报");

    res = await call(
      "tools.run",
      runParams,
      {
        idempotencyKey: "check-run-token-reuse",
        confirmationToken: runConfirmation,
        autoConfirm: false,
      }
    );
    fails(res, "CONFIRMATION_INVALID", 428, "确认 token 只能使用一次");
    assert.strictEqual(gatewayCalls.length, 1);

    res = await call("works.get", { workId: run.workId });
    data = ok(res, "works.get after run");
    expectValid(validators, "Work", data.work, "new work");
    expectValid(validators, "WorkRevision", data.revision, "new revision");
    assert.strictEqual(data.work.revisionCount, 1);
    assert.strictEqual(data.work.visibility, "private");
    assert.strictEqual(data.work.outputKind, "slides");
    assert.strictEqual(data.work.source.runId, run.id);
    assert.strictEqual(data.revision.origin, "generated");
    assert.strictEqual(data.revision.input.context, "生成一份 2026 Q4 汇报");

    res = await call("runs.get", { runId: run.id });
    data = ok(res, "runs.get");
    expectValid(validators, "Run", data, "runs.get");
    assert.strictEqual(data.id, run.id);

    const afterRunCount = await database
      .collection("questionData")
      .countDocuments({ folderName: ownerA });
    assert.strictEqual(afterRunCount, beforeRunCount + 1);

    res = await call(
      "tools.run",
      runParams,
      { idempotencyKey: runKey }
    );
    data = ok(res, "tools.run replay");
    assert.strictEqual(res.body.meta.replayed, true);
    assert.strictEqual(data.id, run.id);
    assert.strictEqual(gatewayCalls.length, 1);
    assert.strictEqual(
      await database.collection("questionData").countDocuments({ folderName: ownerA }),
      afterRunCount
    );

    res = await call(
      "tools.run",
      { toolId: toolA, input: { context: "换一个输入" } },
      { idempotencyKey: runKey }
    );
    fails(res, "IDEMPOTENCY_CONFLICT", 409, "同 key 不同请求");
    assert.strictEqual(gatewayCalls.length, 1);

    res = await call("tools.run", { toolId: toolA, input: {} });
    fails(res, "INVALID_REQUEST", 400, "缺少 Idempotency-Key");

    res = await call(
      "tools.run",
      { toolId: toolA, input: { context: "无权限" } },
      {
        idempotencyKey: "check-run-scope",
        apiKey: apiKey(ownerA, ["tools:read"]),
      }
    );
    fails(res, "FORBIDDEN", 403, "缺少 tools:run scope");

    // ── revise: old revision stays, currentRevision moves, replay is idempotent
    const firstRevisionId = run.workRevisionId;
    res = await call(
      "works.revise",
      {
        workId: run.workId,
        baseRevisionId: firstRevisionId,
        request: "把标题改成更短的版本",
      },
      { idempotencyKey: "check-revise-1" }
    );
    data = ok(res, "works.revise");
    expectValid(validators, "Work", data.work, "revised work");
    expectValid(validators, "WorkRevision", data.revision, "revised revision");
    assert.strictEqual(data.revision.revisionNumber, 2);
    assert.strictEqual(data.revision.parentRevisionId, firstRevisionId);
    assert.strictEqual(data.revision.origin, "edited");
    assert.strictEqual(data.work.currentRevisionId, data.revision.id);
    assert.strictEqual(data.work.revisionCount, 2);
    assert.strictEqual(gatewayCalls.length, 2);
    assert(gatewayCalls[1].context.includes("把标题改成更短的版本"));

    const secondRevisionId = data.revision.id;
    res = await call("works.get", {
      workId: run.workId,
      revisionId: firstRevisionId,
    });
    data = ok(res, "works.get old revision");
    assert.strictEqual(data.revision.id, firstRevisionId);
    assert.strictEqual(data.work.currentRevisionId, secondRevisionId);
    assert(data.revision.content.text.includes("新汇报"));

    res = await call("works.listRevisions", { workId: run.workId });
    data = ok(res, "works.listRevisions");
    assert.strictEqual(data.items.length, 2);
    assert.strictEqual(data.items[0].id, secondRevisionId);
    assert.strictEqual(data.items[1].id, firstRevisionId);

    res = await call(
      "works.revise",
      {
        workId: run.workId,
        baseRevisionId: firstRevisionId,
        request: "把标题改成更短的版本",
      },
      { idempotencyKey: "check-revise-1" }
    );
    data = ok(res, "works.revise replay");
    assert.strictEqual(res.body.meta.replayed, true);
    assert.strictEqual(data.revision.id, secondRevisionId);
    assert.strictEqual(gatewayCalls.length, 2);

    res = await call(
      "works.revise",
      {
        workId: run.workId,
        baseRevisionId: firstRevisionId,
        request: "基于旧修订再改一次",
      },
      { idempotencyKey: "check-revise-2" }
    );
    fails(res, "REVISION_CONFLICT", 409, "基于旧修订修改");
    assert.strictEqual(gatewayCalls.length, 2);

    res = await call(
      "works.revise",
      {
        workId: run.workId,
        baseRevisionId: firstRevisionId,
        request: "兼容 scope 检查",
      },
      {
        idempotencyKey: "check-revise-legacy-scope",
        apiKey: apiKey(ownerA, ["doc:read", "ai:chat"]),
      }
    );
    fails(res, "REVISION_CONFLICT", 409, "旧 scope 仍可进入既有动作");
    assert.strictEqual(gatewayCalls.length, 2);

    res = await call("works.list", { scope: "mine", toolId: toolA });
    data = ok(res, "works.list after revise");
    const revised = data.items.find((item) => item.id === run.workId);
    assert(revised, "作品库应包含刚修订的作品");
    assert.strictEqual(revised.revisionCount, 2);
    assert.strictEqual(revised.currentRevisionId, secondRevisionId);
    expectValid(validators, "Work", revised, "works.list revised item");

    res = await call("works.list", {
      scope: "mine",
      outputKind: "slides",
      query: "新汇报",
    });
    data = ok(res, "works.list filters");
    assert.strictEqual(data.items.length, 1);
    assert.strictEqual(data.items[0].id, run.workId);

    // A legacy root has no revisionNumber/revisionOrigin fields. Revising it
    // must still put the new record ahead of the implicit revision 1.
    res = await call(
      "works.revise",
      {
        workId: String(legacyWorkA),
        baseRevisionId: String(legacyWorkA),
        request: "给旧作品补一版",
      },
      { idempotencyKey: "check-revise-legacy-root" }
    );
    data = ok(res, "works.revise legacy root");
    assert.strictEqual(data.work.id, String(legacyWorkA));
    assert.strictEqual(data.work.revisionCount, 2);
    assert.strictEqual(data.work.currentRevisionId, data.revision.id);
    assert.strictEqual(data.revision.revisionNumber, 2);
    assert.strictEqual(gatewayCalls.length, 3);
    const legacyNewRevisionId = data.revision.id;

    res = await call("works.list", { scope: "mine", toolId: toolA });
    data = ok(res, "works.list legacy revised");
    const legacyRevised = data.items.find((item) => item.id === String(legacyWorkA));
    assert(legacyRevised, "旧作品修订后应出现在作品库");
    assert.strictEqual(legacyRevised.revisionCount, 2);
    assert.strictEqual(legacyRevised.currentRevisionId, legacyNewRevisionId);

    // ── atomic idempotency: same key in flight must not start a second run ──
    let releaseConcurrent;
    let signalConcurrentEntered;
    const concurrentEntered = new Promise((resolve) => {
      signalConcurrentEntered = resolve;
    });
    let concurrentCalls = 0;
    const concurrentDeps = {
      invokeGateway: async () => {
        concurrentCalls += 1;
        signalConcurrentEntered();
        await new Promise((resolve) => {
          releaseConcurrent = resolve;
        });
        return {
          recordId: new ObjectId().toHexString(),
          text: JSON.stringify({ title: "并发幂等测试" }),
          pointsCost: 3,
        };
      },
    };
    const concurrentParams = {
      toolId: toolA,
      input: { context: "检查并发幂等" },
    };
    const concurrentKey = "check-concurrent-1";
    res = await call("tools.run", concurrentParams, {
      idempotencyKey: concurrentKey,
      autoConfirm: false,
    });
    fails(res, "CONFIRMATION_REQUIRED", 428, "并发用例先取得确认");
    const concurrentToken =
      res.body.error.details.confirmation.token;
    const concurrentFirst = call("tools.run", concurrentParams, {
      idempotencyKey: concurrentKey,
      confirmationToken: concurrentToken,
      autoConfirm: false,
      deps: concurrentDeps,
    });
    await concurrentEntered;
    res = await call("tools.run", concurrentParams, {
      idempotencyKey: concurrentKey,
      autoConfirm: false,
    });
    fails(res, "IDEMPOTENCY_IN_PROGRESS", 409, "同 key 并发写");
    assert.strictEqual(concurrentCalls, 1);
    releaseConcurrent();
    res = await concurrentFirst;
    data = ok(res, "tools.run concurrent first");
    expectValid(validators, "Run", data, "concurrent run");
    const concurrentRunId = data.id;
    assert.strictEqual(concurrentCalls, 1);
    res = await call("tools.run", concurrentParams, {
      idempotencyKey: concurrentKey,
    });
    data = ok(res, "tools.run concurrent replay");
    assert.strictEqual(res.body.meta.replayed, true);
    assert.strictEqual(data.id, concurrentRunId);
    assert.strictEqual(concurrentCalls, 1);

    // ── failed run: persisted, queryable, no work, replay returns same error ──
    const beforeFailedCount = await database
      .collection("questionData")
      .countDocuments({ folderName: ownerA });
    let failedCalls = 0;
    const failingDeps = {
      invokeGateway: async () => {
        failedCalls += 1;
        throw new AppAssistant.AppAssistantError(
          "INTERNAL_ERROR",
          "模拟模型失败。",
          500
        );
      },
    };
    const failedParams = {
      toolId: toolA,
      input: { context: "触发失败运行" },
    };
    const failedKey = "check-failed-1";
    res = await call("tools.run", failedParams, {
      idempotencyKey: failedKey,
      deps: failingDeps,
    });
    fails(res, "INTERNAL_ERROR", 500, "模型失败");
    const failedRunId =
      res.body.error.details && res.body.error.details.runId;
    assert(failedRunId, "失败响应应携带 runId");
    assert.strictEqual(failedCalls, 1);
    const failedRunDoc = await database
      .collection("appAssistantRun")
      .findOne({ id: failedRunId });
    assert(failedRunDoc && failedRunDoc.status === "failed");
    assert.strictEqual(failedRunDoc.workId, null);
    assert.strictEqual(failedRunDoc.workRevisionId, null);
    assert.strictEqual(failedRunDoc.error.code, "INTERNAL_ERROR");
    assert.strictEqual(
      await database
        .collection("questionData")
        .countDocuments({ folderName: ownerA }),
      beforeFailedCount
    );
    res = await call("runs.get", { runId: failedRunId });
    data = ok(res, "runs.get failed");
    expectValid(validators, "Run", data, "failed run");
    assert.strictEqual(data.status, "failed");
    assert(data.error && data.error.code === "INTERNAL_ERROR");
    assert.strictEqual(data.workId, null);
    res = await call("tools.run", failedParams, {
      idempotencyKey: failedKey,
      autoConfirm: false,
    });
    fails(res, "INTERNAL_ERROR", 500, "失败请求重放");
    assert.strictEqual(failedCalls, 1);
    assert.strictEqual(
      res.body.error.details && res.body.error.details.runId,
      failedRunId
    );

    // ── tool lifecycle: create draft → revise draft → publish → run ──
    const toolCreateOutput = {
      title: "会议纪要生成器",
      description: "把会议记录整理成带行动项的纪要。",
      whenToUse: "当用户需要把会议记录整理成带负责人和行动项的纪要时使用。",
      whenNotToUse: ["用户只需要实时语音转写时不要使用。"],
      prompt: "你是会议纪要生成器。请将输入整理为背景、决议、行动项三部分，不要编造信息。",
      examples: [
        {
          title: "产品周会",
          input: { context: "本周决定上线时间，负责人小王跟进。" },
        },
      ],
    };
    gatewayOutputs.push(JSON.stringify(toolCreateOutput));
    const createCallCount = gatewayCalls.length;
    res = await call(
      "tools.createDraft",
      {
        request: "做一个把会议记录整理成带行动项纪要的工具。",
        name: "会议纪要生成器",
        tags: ["会议", "纪要"],
      },
      { idempotencyKey: "check-tool-create-1" }
    );
    const createdTool = ok(res, "tools.createDraft");
    expectValid(validators, "Tool", createdTool.tool, "created tool");
    expectValid(
      validators,
      "ToolVersionSummary",
      createdTool.draftVersion,
      "created draftVersion"
    );
    const createdToolId = createdTool.tool.id;
    const toolV1 = createdTool.draftVersion.id;
    assert.strictEqual(createdTool.tool.publishedVersionId, null);
    assert.strictEqual(createdTool.tool.draftVersionId, toolV1);
    assert.strictEqual(createdTool.tool.latestVersionNumber, 1);
    assert.strictEqual(createdTool.draftVersion.versionNumber, 1);
    assert.strictEqual(gatewayCalls.length, createCallCount + 1);
    assert(
      gatewayCalls[createCallCount].promptOverride.startsWith("你是 TransWeb")
    );
    res = await call(
      "tools.createDraft",
      {
        request: "做一个把会议记录整理成带行动项纪要的工具。",
        name: "会议纪要生成器",
        tags: ["会议", "纪要"],
      },
      { idempotencyKey: "check-tool-create-1", autoConfirm: false }
    );
    data = ok(res, "tools.createDraft replay");
    assert.strictEqual(res.body.meta.replayed, true);
    assert.strictEqual(data.tool.id, createdToolId);
    assert.strictEqual(gatewayCalls.length, createCallCount + 1);

    res = await call("tools.search", {
      scope: "mine",
      callableOnly: false,
      query: "会议纪要",
    });
    data = ok(res, "tools.search created draft");
    assert(data.items.some((item) => item.id === createdToolId));

    res = await call("tools.get", { toolId: createdToolId });
    data = ok(res, "tools.get created");
    assert.strictEqual(data.tool.id, createdToolId);
    assert.strictEqual(data.publishedVersion, null);
    assert.strictEqual(data.draftVersion.id, toolV1);

    res = await call("tools.getVersion", { versionId: toolV1 });
    data = ok(res, "tools.getVersion v1");
    expectValid(validators, "ToolVersionSummary", data, "new tool v1");
    assert.strictEqual(data.versionNumber, 1);

    const toolRevisionOutput = {
      whenToUse: "当用户需要把会议记录整理成带负责人和行动项的纪要时使用。",
      whenNotToUse: ["用户只需要实时语音转写时不要使用。"],
      prompt: "你是会议纪要生成器。请输出背景、决议、行动项，并单独突出负责人和截止时间；不要编造信息。",
      examples: [
        {
          title: "带行动项的周会",
          input: { context: "小王负责周五前上线。" },
        },
      ],
    };
    gatewayOutputs.push(JSON.stringify(toolRevisionOutput));
    const reviseCallCount = gatewayCalls.length;
    res = await call(
      "tools.revise",
      {
        toolId: createdToolId,
        baseVersionId: toolV1,
        expectedDraftVersionId: toolV1,
        request: "增加负责人和截止时间的行动项栏位。",
      },
      { idempotencyKey: "check-tool-revise-1" }
    );
    const revisedTool = ok(res, "tools.revise");
    expectValid(validators, "Tool", revisedTool.tool, "revised tool");
    expectValid(
      validators,
      "ToolVersionSummary",
      revisedTool.draftVersion,
      "revised tool draftVersion"
    );
    const toolV2 = revisedTool.draftVersion.id;
    assert.strictEqual(revisedTool.draftVersion.versionNumber, 2);
    assert.strictEqual(revisedTool.draftVersion.parentVersionId, toolV1);
    assert.strictEqual(revisedTool.tool.draftVersionId, toolV2);
    assert.strictEqual(revisedTool.tool.latestVersionNumber, 2);
    assert.strictEqual(revisedTool.tool.publishedVersionId, null);
    assert.strictEqual(gatewayCalls.length, reviseCallCount + 1);
    assert(gatewayCalls[reviseCallCount].promptOverride.includes("工具定义编辑"));

    res = await call("tools.getVersion", { versionId: toolV1 });
    data = ok(res, "tools.getVersion old v1 after revise");
    assert.strictEqual(data.versionNumber, 1);
    assert.strictEqual(data.id, toolV1);

    res = await call(
      "tools.revise",
      {
        toolId: createdToolId,
        baseVersionId: toolV1,
        expectedDraftVersionId: toolV1,
        request: "增加负责人和截止时间的行动项栏位。",
      },
      { idempotencyKey: "check-tool-revise-1", autoConfirm: false }
    );
    data = ok(res, "tools.revise replay");
    assert.strictEqual(res.body.meta.replayed, true);
    assert.strictEqual(data.draftVersion.id, toolV2);
    assert.strictEqual(gatewayCalls.length, reviseCallCount + 1);

    res = await call(
      "tools.publish",
      {
        toolId: createdToolId,
        versionId: toolV2,
        expectedPublishedVersionId: null,
        visibility: "unlisted",
      },
      { idempotencyKey: "check-tool-publish-1" }
    );
    const publishedTool = ok(res, "tools.publish");
    expectValid(validators, "Tool", publishedTool, "published tool");
    assert.strictEqual(publishedTool.publishedVersionId, toolV2);
    assert.strictEqual(publishedTool.visibility, "unlisted");
    assert.strictEqual(publishedTool.latestVersionNumber, 2);
    res = await call(
      "tools.publish",
      {
        toolId: createdToolId,
        versionId: toolV2,
        expectedPublishedVersionId: null,
        visibility: "unlisted",
      },
      { idempotencyKey: "check-tool-publish-1", autoConfirm: false }
    );
    data = ok(res, "tools.publish replay");
    assert.strictEqual(res.body.meta.replayed, true);
    assert.strictEqual(data.publishedVersionId, toolV2);

    gatewayOutputs.push(JSON.stringify({ title: "会议纪要", actions: ["上线"] }));
    const toolRunCallCount = gatewayCalls.length;
    res = await call(
      "tools.run",
      { toolId: createdToolId, input: { context: "小王周五前上线。" } },
      { idempotencyKey: "check-tool-run-1" }
    );
    const runToolV2 = ok(res, "tools.run new version");
    expectValid(validators, "Run", runToolV2, "run new version");
    assert.strictEqual(runToolV2.toolId, createdToolId);
    assert.strictEqual(runToolV2.toolVersionId, toolV2);
    assert.strictEqual(gatewayCalls.length, toolRunCallCount + 1);
    assert.strictEqual(
      gatewayCalls[toolRunCallCount].promptOverride,
      toolRevisionOutput.prompt
    );
    res = await call("works.get", { workId: runToolV2.workId });
    data = ok(res, "works.get new tool work");
    assert.strictEqual(data.work.source.toolId, createdToolId);
    assert.strictEqual(data.work.source.toolVersionId, toolV2);

    res = await call(
      "tools.unpublish",
      { toolId: createdToolId, expectedPublishedVersionId: toolV2 },
      { idempotencyKey: "check-tool-unpublish-1" }
    );
    const unpublishedTool = ok(res, "tools.unpublish");
    assert.strictEqual(unpublishedTool.publishedVersionId, null);
    assert.strictEqual(unpublishedTool.latestVersionNumber, 2);
    assert.strictEqual(unpublishedTool.draftVersionId, toolV2);

    // ── a legacy tool is materialised into an immutable baseline on write ──
    const legacyToolVersion = Model.toolVersionIdFor(toolC);
    res = await call(
      "tools.publish",
      {
        toolId: toolC,
        versionId: legacyToolVersion,
        expectedPublishedVersionId: null,
        visibility: "private",
      },
      { idempotencyKey: "check-legacy-tool-publish-1" }
    );
    const migratedTool = ok(res, "legacy tool baseline publish");
    expectValid(validators, "Tool", migratedTool, "migrated tool");
    assert(migratedTool.publishedVersionId.startsWith("tver_"));
    assert.strictEqual(
      migratedTool.publishedVersionId,
      migratedTool.draftVersionId
    );
    assert.strictEqual(migratedTool.latestVersionNumber, 1);
    res = await call("tools.listVersions", { toolId: toolC });
    data = ok(res, "legacy tool baseline listVersions");
    assert.strictEqual(data.items.length, 1);
    assert.strictEqual(data.items[0].id, migratedTool.publishedVersionId);
    expectValid(
      validators,
      "ToolVersionSummary",
      data.items[0],
      "migrated baseline version"
    );

    // ── works.fork / works.restore without touching the source work ──
    const gatewayCallsBeforeFork = gatewayCalls.length;
    const forkParams = {
      workId: run.workId,
      revisionId: firstRevisionId,
      title: "Q4 汇报副本",
    };
    res = await call("works.fork", forkParams, {
      idempotencyKey: "check-work-fork-1",
    });
    const forked = ok(res, "works.fork");
    expectValid(validators, "Work", forked.work, "forked work");
    expectValid(validators, "WorkRevision", forked.revision, "forked revision");
    assert.notStrictEqual(forked.work.id, run.workId);
    assert.strictEqual(forked.work.ownerId, ownerA);
    assert.strictEqual(forked.work.revisionCount, 1);
    assert.strictEqual(forked.work.title, "Q4 汇报副本");
    assert.strictEqual(forked.work.visibility, "private");
    assert.strictEqual(forked.revision.origin, "forked");
    assert.strictEqual(forked.revision.parentRevisionId, null);
    assert.strictEqual(forked.revision.source.runId, undefined);
    assert.strictEqual(forked.work.source.runId, undefined);
    assert(forked.revision.content.text.includes("新汇报"));
    assert.strictEqual(gatewayCalls.length, gatewayCallsBeforeFork);
    res = await call("works.fork", forkParams, {
      idempotencyKey: "check-work-fork-1",
      autoConfirm: false,
    });
    data = ok(res, "works.fork replay");
    assert.strictEqual(res.body.meta.replayed, true);
    assert.strictEqual(data.work.id, forked.work.id);
    assert.strictEqual(data.revision.id, forked.revision.id);

    const restoreKey = "check-work-restore-1";
    res = await call(
      "works.restore",
      {
        workId: run.workId,
        sourceRevisionId: firstRevisionId,
        expectedCurrentRevisionId: secondRevisionId,
      },
      { idempotencyKey: restoreKey }
    );
    const restored = ok(res, "works.restore");
    expectValid(validators, "Work", restored.work, "restored work");
    expectValid(
      validators,
      "WorkRevision",
      restored.revision,
      "restored revision"
    );
    assert.strictEqual(restored.revision.revisionNumber, 3);
    assert.strictEqual(restored.revision.origin, "restored");
    assert.strictEqual(restored.revision.parentRevisionId, secondRevisionId);
    assert.strictEqual(
      restored.revision.source.restoredFromRevisionId,
      firstRevisionId
    );
    assert.strictEqual(restored.work.currentRevisionId, restored.revision.id);
    assert.strictEqual(restored.work.revisionCount, 3);
    assert(restored.revision.content.text.includes("新汇报"));
    assert.strictEqual(gatewayCalls.length, gatewayCallsBeforeFork);
    res = await call("works.get", {
      workId: run.workId,
      revisionId: secondRevisionId,
    });
    data = ok(res, "works.get revision before restore");
    assert.strictEqual(data.revision.id, secondRevisionId);
    res = await call("works.listRevisions", { workId: run.workId });
    data = ok(res, "works.listRevisions after restore");
    assert.strictEqual(data.items.length, 3);
    assert.strictEqual(data.items[0].id, restored.revision.id);

    res = await call("operations.get", { operationId: "op_unused" });
    fails(res, "NOT_IMPLEMENTED", 501, "尚未接入的 operations.get");

    console.log(
      JSON.stringify(
        {
          ok: true,
          database: suppliedUrl ? "supplied" : "temporary mongod",
          checks: {
            toolsSearch: true,
            toolsGetAndVersions: true,
            worksListAndGet: true,
            toolsRunAndRunsGet: true,
            worksReviseAndVersions: true,
            idempotencyReplayConflict: true,
            confirmationTokens: true,
            atomicIdempotency: true,
            failedRunsPersisted: true,
            toolLifecycle: true,
            toolVersioning: true,
            legacyBaselineMigration: true,
            worksForkAndRestore: true,
            scopeCompatibility: true,
            schemaValidation: true,
          },
          gatewayCalls: gatewayCalls.length,
          concurrentGatewayCalls: concurrentCalls,
          failedGatewayCalls: failedCalls,
        },
        null,
        2
      )
    );
  } finally {
    await database.dropDatabase().catch(() => {});
    if (suppliedUrl) {
      await client.close();
    } else {
      await stopTemporaryMongo(mongo);
    }
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
