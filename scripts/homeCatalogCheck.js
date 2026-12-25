#!/usr/bin/env node
"use strict";

/**
 * 首页公开目录集成校验。
 *
 * 启动临时 mongod，写入公开 / 私有工具与公开 / 私有 / 工具调用作品，
 * 校验首页只读接口只展示公开目录、遵循动作层同一套公开条件、只返回
 * 展示摘要，并确认搜索、分类、分页和统计结果。
 *
 * 运行：npm run check:home-catalog
 */

const assert = require("assert");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { MongoClient, ObjectId } = require("mongodb");
const Catalog = require("../custom/AppAssistantPublicCatalog.js");
const appAssistantRoutes = require("../interface/appAssistant.js");
const appConfig = require("../interface/config/appConfig.js");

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
    throw new Error("未找到 mongod，无法执行首页目录集成校验。");
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "transweb-home-catalog-"));
  const port = await freePort();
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
      path.join(dir, "mongod.log"),
    ],
    { stdio: "ignore" }
  );
  try {
    const client = await connectWithRetry(`mongodb://127.0.0.1:${port}`, 20000);
    return { client, child, dir };
  } catch (error) {
    try {
      child.kill("SIGKILL");
    } catch (e) {}
    fs.rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

async function stopTemporaryMongo(resource) {
  if (!resource) return;
  try {
    await resource.client.close();
  } catch (e) {}
  try {
    resource.child.kill("SIGTERM");
  } catch (e) {}
  await new Promise((resolve) => setTimeout(resolve, 250));
  fs.rmSync(resource.dir, { recursive: true, force: true });
}

function routeRequest(query) {
  return { query, headers: {} };
}

function routeResponse() {
  return {
    statusCode: 200,
    headers: {},
    headersSent: false,
    writableEnded: false,
    setHeader(key, value) {
      this.headers[String(key).toLowerCase()] = value;
    },
    json(payload) {
      this.headersSent = true;
      this.writableEnded = true;
      this.payload = payload;
      return this;
    },
    send(body) {
      this.headersSent = true;
      this.writableEnded = true;
      this.body = body;
      return this;
    },
  };
}

async function main() {
  assert.strictEqual(
    appAssistantRoutes.publicCatalog &&
      appAssistantRoutes.publicCatalog.method,
    "get",
    "首页公开目录路由应注册为 GET"
  );

  const mongo = await startTemporaryMongo();
  const client = mongo.client;
  const dbName = "home_catalog_check_" + process.pid + "_" + Date.now().toString(36);
  const database = client.db(dbName);
  const toolPublicA = "a".repeat(32);
  const toolPublicB = "b".repeat(32);
  const toolPrivate = "c".repeat(32);
  const ownerA = "catalog_owner_a";
  const ownerB = "catalog_owner_b";
  const now = Date.now();

  try {
    await database.collection("pptItem").insertMany([
      {
        _id: new ObjectId(),
        documentId: toolPublicA,
        folderName: ownerA,
        appAgent: "agent-alpha",
        appName: "app-generator",
        title: "季度汇报生成器",
        description: "把季度资料整理成一套在线演示文稿。",
        tags: "汇报,演示",
        documentType: "skill",
        publishStatus: "true",
        time: now + 100,
        prompt: "不应出现在首页公开接口中的提示词",
      },
      {
        _id: new ObjectId(),
        documentId: toolPublicB,
        folderName: ownerB,
        appAgent: "agent-alpha",
        appName: "other-app",
        title: "图表工厂",
        description: "输入数据，生成可交互图表。",
        tags: ["图表", "数据"],
        documentType: "skill",
        publishStatus: true,
        time: now + 200,
        prompt: "也不应下发",
      },
      {
        _id: new ObjectId(),
        documentId: toolPrivate,
        folderName: ownerA,
        appAgent: "agent-alpha",
        appName: "app-generator",
        title: "私有草稿工具",
        description: "尚未公开。",
        tags: ["草稿"],
        documentType: "skill",
        publishStatus: "false",
        time: now + 300,
      },
    ]);

    const workAOld = new ObjectId();
    const workACurrent = new ObjectId();
    const workB = new ObjectId();
    const workStory = new ObjectId();
    const workFromPrivateTool = new ObjectId();
    const hiddenWorkflowId = String(
      Object.values(appConfig.aigcAppFlow || {})[0] || ""
    );
    assert(hiddenWorkflowId, "测试配置应包含工作流中间工具 ID");

    await database.collection("questionData").insertMany([
      {
        _id: workAOld,
        workId: "work_a",
        revisionNumber: 1,
        folderName: ownerA,
        documentId: toolPublicA,
        title: "季度复盘（旧版）",
        description: "旧版本",
        result: JSON.stringify({ title: "季度复盘（旧版）", slides: [{ title: "旧" }] }),
        isShare: "true",
        _time: now + 1000,
      },
      {
        _id: workACurrent,
        workId: "work_a",
        revisionNumber: 2,
        folderName: ownerA,
        documentId: toolPublicA,
        title: "季度复盘作品",
        description: "把一季度的进展做成一套可演示的复盘。",
        tags: ["汇报"],
        result: JSON.stringify({ title: "季度复盘作品", slides: [{ title: "进展" }] }),
        isShare: true,
        _time: now + 2000,
      },
      {
        _id: workB,
        folderName: ownerB,
        documentId: toolPublicB,
        title: "图表洞察",
        description: "用图表讲清楚一组数据。",
        tags: "数据,图表",
        result: "<main>公开图表作品</main>",
        isShare: "true",
        _time: now + 1500,
      },
      {
        _id: workStory,
        workId: "work_story",
        folderName: ownerA,
        documentId: toolPublicA,
        title: "星尘旅人",
        description: "一篇以星海为背景的短篇小说。",
        result: JSON.stringify({
          title: "星尘旅人",
          summary: "外环星域的恒星正在一片片熄灭。",
          plot: "拾荒者陆昭踏上父亲失踪的航线。",
        }),
        isShare: "true",
        _time: now + 1250,
      },
      {
        _id: workFromPrivateTool,
        folderName: ownerA,
        documentId: toolPrivate,
        title: "来自未公开工具的作品",
        description: "作品公开，但来源工具不公开。",
        result: "一段文本作品",
        isShare: "true",
        _time: now + 500,
      },
      {
        _id: new ObjectId(),
        folderName: ownerA,
        documentId: toolPublicA,
        title: "未公开作品",
        result: "不应出现的私有作品",
        isShare: "false",
        _time: now + 5000,
      },
      {
        _id: new ObjectId(),
        folderName: ownerA,
        documentId: toolPublicA,
        title: "工具调用记录",
        result: "不应作为作品展示",
        recordType: "toolCall",
        isShare: "true",
        _time: now + 6000,
      },
      {
        _id: new ObjectId(),
        folderName: ownerA,
        documentId: hiddenWorkflowId,
        title: "工作流中间作品",
        result: "不应展示",
        isShare: "true",
        _time: now + 7000,
      },
    ]);

    Catalog.clearPublicCatalogCache();
    const tools = await Catalog.listPublicCatalog({
      database,
      params: { type: "tools", limit: 2 },
    });
    assert.deepStrictEqual(
      tools.items.map((item) => item.id),
      [toolPublicB, toolPublicA],
      "工具按更新时间倒序，只包含公开工具"
    );
    assert.strictEqual(tools.nextCursor, null);
    const firstTool = tools.items[0];
    assert.deepStrictEqual(
      Object.keys(firstTool).sort(),
      ["id", "name", "outputKind", "summary", "tags", "updatedAt"],
      "工具目录只下发展示摘要"
    );

    const filteredTools = await Catalog.listPublicCatalog({
      database,
      params: { type: "tools", tag: "演示" },
    });
    assert.deepStrictEqual(
      filteredTools.items.map((item) => item.id),
      [toolPublicA],
      "工具分类按标签筛选"
    );
    const searchedTools = await Catalog.listPublicCatalog({
      database,
      params: { type: "tools", q: "季度" },
    });
    assert.deepStrictEqual(
      searchedTools.items.map((item) => item.id),
      [toolPublicA],
      "工具搜索覆盖标题和简介"
    );
    const agentTools = await Catalog.listPublicCatalog({
      database,
      params: { type: "tools", agent: "agent-alpha" },
    });
    assert.deepStrictEqual(
      agentTools.items.map((item) => item.id),
      [toolPublicB, toolPublicA],
      "工具目录按 agent(appAgent) 精确筛选，不含其他 agent 或未公开工具"
    );
    const namedTools = await Catalog.listPublicCatalog({
      database,
      params: { type: "tools", agent: "agent-alpha", appName: "app-generator" },
    });
    assert.deepStrictEqual(
      namedTools.items.map((item) => item.id),
      [toolPublicA],
      "工具目录可同时按 agent 与 appName 精确筛选"
    );
    const pagedTools = await Catalog.listPublicCatalog({
      database,
      params: { type: "tools", limit: 1 },
    });
    assert(pagedTools.nextCursor, "工具目录应返回下一页游标");
    const pagedToolsNext = await Catalog.listPublicCatalog({
      database,
      params: {
        type: "tools",
        limit: 1,
        cursor: pagedTools.nextCursor,
      },
    });
    assert.deepStrictEqual(
      pagedToolsNext.items.map((item) => item.id),
      [toolPublicA],
      "工具目录游标分页"
    );

    const works = await Catalog.listPublicCatalog({
      database,
      params: { type: "works", limit: 9 },
    });
    assert.strictEqual(works.items.length, 4, "作品按作品 ID 归并后再计数");
    assert.strictEqual(works.items[0].title, "季度复盘作品", "同一作品只返回最新修订");
    assert.strictEqual(
      String(works.items[0].currentRevisionId),
      String(workACurrent),
      "作品应带当前修订 ID 供打开链接使用"
    );
    assert.strictEqual(works.items[0].displayKind, "slides", "非 JSON 作品沿用输出类型");
    const storyWork = works.items.find((item) => item.id === "work_story");
    assert.strictEqual(storyWork.outputKind, "json", "作品保留原始输出类型供筛选");
    assert.strictEqual(
      storyWork.displayKind,
      "text",
      "JSON 形态的叙事作品应按文字展示，而不是数据图表"
    );
    const workFromPrivate = works.items.find(
      (item) => item.id === String(workFromPrivateTool)
    );
    assert(workFromPrivate, "公开作品不依赖来源工具公开");
    assert.deepStrictEqual(
      workFromPrivate.source,
      { toolId: toolPrivate },
      "来源工具不公开时不能泄露工具名称"
    );
    assert.strictEqual(
      works.items.find((item) => item.id === String(workB)).source.toolName,
      "图表工厂",
      "可公开的来源工具应带工具名称"
    );
    assert(
      works.items.every((item) => item.outputKind),
      "作品应带输出类型"
    );
    assert(
      !works.items.some((item) => item.title === "未公开作品"),
      "私有作品不能出现在首页目录"
    );
    assert(
      !works.items.some((item) => item.title === "工具调用记录"),
      "工具调用记录不能出现在首页目录"
    );
    assert(
      !works.items.some((item) => item.title === "工作流中间作品"),
      "工作流中间作品不能出现在首页目录"
    );
    const firstWork = works.items[0];
    assert(!("ownerId" in firstWork), "作品目录不能下发 ownerId");
    assert(!("result" in firstWork), "作品目录不能下发完整运行结果");

    const searchedWorks = await Catalog.listPublicCatalog({
      database,
      params: { type: "works", q: "季度" },
    });
    assert.deepStrictEqual(
      searchedWorks.items.map((item) => item.id),
      ["work_a"],
      "作品搜索按标题和简介匹配"
    );
    const kindWorks = await Catalog.listPublicCatalog({
      database,
      params: { type: "works", outputKind: "slides" },
    });
    assert.deepStrictEqual(
      kindWorks.items.map((item) => item.id),
      ["work_a"],
      "作品类型筛选"
    );

    const overview = await Catalog.getOverview(database, true);
    assert.deepStrictEqual(
      { tools: overview.stats.tools, works: overview.stats.works },
      { tools: 2, works: 4 },
      "首页公开馆藏统计"
    );
    assert(overview.facets.tags.includes("演示"), "分类面应包含公开工具标签");
    assert(overview.facets.workKinds.includes("slides"), "类型面应包含公开作品类型");
    assert(
      overview.facets.workKindDetails.some(
        (entry) => entry.value === "json" && entry.kind === "text"
      ),
      "类型面应把 JSON 叙事作品标记为文字展示类型"
    );
    const toolsOnlyOverview = await Catalog.getOverview(database);
    assert.strictEqual(
      toolsOnlyOverview.stats.works,
      undefined,
      "首页工具目录请求不应计算公开作品统计"
    );
    assert.strictEqual(
      toolsOnlyOverview.facets.workKinds,
      undefined,
      "首页工具目录请求不应返回作品分类面"
    );

    const response = routeResponse();
    await appAssistantRoutes.publicCatalog.callback(
      routeRequest({ type: "works", outputKind: "html", limit: "1" }),
      response,
      { database: dbName },
      client
    );
    assert.strictEqual(response.payload.ret, 0, "公开目录路由应成功返回");
    assert.strictEqual(response.payload.data.type, "works");
    assert.strictEqual(response.payload.data.stats.tools, 2);
    assert.strictEqual(response.headers["cache-control"], "no-store");

    Catalog.clearPublicCatalogCache();
    await assert.rejects(
      Catalog.listPublicCatalog({
        database,
        params: { type: "tools", limit: 51 },
      }),
      /limit/
    );

    console.log("PASS home catalog: 21 checks");
  } finally {
    await database.dropDatabase().catch(() => {});
    await stopTemporaryMongo(mongo);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("FAIL home catalog:", error && error.stack ? error.stack : error);
    process.exit(1);
  });
