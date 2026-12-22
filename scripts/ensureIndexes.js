#!/usr/bin/env node
// 为历史记录 / 作品列表 / 应用助手动作层补充分页、幂等和版本索引。
// 只创建索引，不修改数据；可重复执行。
// 用法：node scripts/ensureIndexes.js
const ConnectDB = require("../custom/ConnectDB.js");
const config = require("../interface/index.js");

const groups = [
  {
    collection: "questionData",
    indexes: [
      {
        name: "hist_folder_time",
        key: { folderName: 1, _time: -1 },
        comment: "按账号取最近作品记录（历史记录默认排序）",
      },
      {
        name: "hist_folder_doc_time",
        key: { folderName: 1, documentId: 1, _time: -1 },
        comment: "按账号 + 作品取版本记录",
      },
      {
        name: "aa_work_revisions",
        key: { workId: 1, revisionNumber: -1 },
        comment: "按作品取修订链",
      },
      {
        name: "aa_work_folder_revisions",
        key: { folderName: 1, workId: 1, revisionNumber: -1 },
        comment: "按账号 + 作品取修订链",
      },
      {
        name: "aa_work_run_id",
        key: { appAssistantRunId: 1 },
        comment: "兼容旧 Run 查询",
      },
    ],
  },
  {
    collection: "appAssistantRequest",
    indexes: [
      {
        name: "aa_request_folder_key",
        key: { folderName: 1, idempotencyKey: 1 },
        unique: true,
        comment: "同一账号同一 Idempotency-Key 只能占位一次",
      },
      {
        name: "aa_request_ttl",
        key: { expiresAt: 1 },
        expireAfterSeconds: 0,
        comment: "幂等记录保留期由 expiresAt 控制",
      },
    ],
  },
  {
    collection: "appAssistantConfirmation",
    indexes: [
      {
        name: "aa_confirmation_token",
        key: { tokenHash: 1 },
        unique: true,
        comment: "确认 token 只允许使用一次",
      },
      {
        name: "aa_confirmation_ttl",
        key: { expiresAt: 1 },
        expireAfterSeconds: 0,
        comment: "过期确认 token 自动清理",
      },
    ],
  },
  {
    collection: "appAssistantRun",
    indexes: [
      {
        name: "aa_run_id",
        key: { id: 1 },
        unique: true,
        comment: "Run ID 唯一",
      },
      {
        name: "aa_run_folder_time",
        key: { folderName: 1, createdAt: -1 },
        comment: "按账号查看运行记录",
      },
    ],
  },
  {
    collection: "appAssistantToolVersion",
    indexes: [
      {
        name: "aa_tool_version_id",
        key: { id: 1 },
        unique: true,
        comment: "ToolVersion ID 唯一",
      },
      {
        name: "aa_tool_version_tool_number",
        key: { toolId: 1, versionNumber: -1 },
        comment: "按工具取版本链",
      },
    ],
  },
];

async function main() {
  const dbCfg = config.dbConfig.visualTool;
  const client = await ConnectDB.getClient(dbCfg);
  const db = client.db(dbCfg.database);

  for (const group of groups) {
    const collection = db.collection(group.collection);
    for (const item of group.indexes) {
      const options = { name: item.name };
      if (item.unique) options.unique = true;
      if (item.expireAfterSeconds !== undefined) {
        options.expireAfterSeconds = item.expireAfterSeconds;
      }
      const name = await collection.createIndex(item.key, options);
      console.log(
        `[${group.collection}] index ${name} ready — ${item.comment}`
      );
    }
  }
  console.log("完成。");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("创建索引失败：", err.message);
    process.exit(1);
  });
