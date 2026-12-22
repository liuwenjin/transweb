#!/usr/bin/env node
"use strict";

/**
 * DOM-level smoke test for static/workspace.js using jsdom and mocked fetch.
 * It verifies that the workbench boots, renders tools/works and opens detail
 * dialogs without a running backend or browser.
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "static", "workspace.html"), "utf8");
const script = fs.readFileSync(path.join(ROOT, "static", "workspace.js"), "utf8");

function response(payload) {
  return Promise.resolve({
    status: 200,
    json: () => Promise.resolve(payload),
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, message, timeout = 2000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return;
    await sleep(10);
  }
  throw new Error("等待超时：" + message);
}

async function main() {
  const dom = new JSDOM(html, {
    url: "http://127.0.0.1:8123/workspace.html",
    runScripts: "outside-only",
  });
  const win = dom.window;
  const doc = win.document;
  if (win.HTMLDialogElement) {
    win.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    win.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new win.Event("close"));
    };
  }
  win.confirm = () => true;

  const tool = {
    id: "a".repeat(32),
    name: "季度汇报生成器",
    summary: "把季度数据整理成汇报页",
    tags: ["汇报"],
    visibility: "public",
    lifecycle: "active",
    ownerId: "folder1",
    draftVersionId: "tver_" + "1".repeat(24),
    publishedVersionId: "tver_" + "2".repeat(24),
    latestVersionNumber: 2,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const versions = [
    {
      id: tool.publishedVersionId,
      versionNumber: 1,
      validation: { status: "passed" },
      changeSummary: "首个发布版本",
    },
    {
      id: tool.draftVersionId,
      versionNumber: 2,
      validation: { status: "passed" },
      changeSummary: "草稿版本",
    },
  ];
  const workId = "b".repeat(24);
  const revisionId = "c".repeat(24);
  const work = {
    id: workId,
    title: "测试季度汇报",
    ownerId: "folder1",
    visibility: "private",
    revisionCount: 1,
    currentRevisionId: revisionId,
    outputKind: "html",
    source: { toolId: tool.id },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const revision = {
    id: revisionId,
    revisionNumber: 1,
    origin: "generated",
    createdAt: new Date().toISOString(),
    content: { mediaType: "text/html", text: "<main><h1>测试季度汇报</h1></main>" },
    source: { toolId: tool.id },
    changeSummary: "初始生成",
  };

  let actionCalls = 0;
  win.fetch = async function (url, options) {
    if (String(url).startsWith("/user/getUserData")) {
      return response({
        ret: 0,
        data: { name_zh: "测试用户", folderName: "folder1" },
      });
    }
    if (String(url).endsWith("/appAssistant/v1/actions")) {
      actionCalls += 1;
      const body = JSON.parse(options.body);
      if (body.action === "tools.search") {
        return response({
          ok: true,
          data: {
            items: [
              {
                id: tool.id,
                name: tool.name,
                summary: tool.summary,
                tags: tool.tags,
                ownership: "mine",
                callable: true,
                publishedVersionId: tool.publishedVersionId,
                whenToUse: "需要生成季度汇报时",
                outputKind: "text",
                updatedAt: tool.updatedAt,
              },
            ],
            nextCursor: null,
          },
        });
      }
      if (body.action === "works.list") {
        return response({
          ok: true,
          data: { items: [work], nextCursor: null },
        });
      }
      if (body.action === "tools.get") {
        return response({
          ok: true,
          data: {
            tool,
            publishedVersion: versions[0],
            draftVersion: versions[1],
          },
        });
      }
      if (body.action === "tools.listVersions") {
        return response({
          ok: true,
          data: { items: versions, nextCursor: null },
        });
      }
      if (body.action === "works.get") {
        return response({
          ok: true,
          data: { work, revision },
        });
      }
      if (body.action === "works.listRevisions") {
        return response({
          ok: true,
          data: { items: [revision], nextCursor: null },
        });
      }
      throw new Error("unexpected mocked action: " + body.action);
    }
    throw new Error("unexpected fetch: " + url);
  };

  win.eval(script);
  await waitFor(
    () => !doc.getElementById("waApp").hidden,
    "工作台没有在 mock 登录后显示"
  );
  assert(
    doc.getElementById("waGreeting").textContent.includes("测试用户"),
    "首页应显示账号名"
  );
  assert(
    doc.getElementById("waHomeTools").textContent.includes("季度汇报生成器"),
    "首页应显示最近工具"
  );
  assert(
    doc.getElementById("waHomeWorks").textContent.includes("测试季度汇报"),
    "首页应显示最近作品"
  );

  win.location.hash = "#tools";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () => doc.getElementById("waToolList").textContent.includes("季度汇报生成器"),
    "工具列表没有渲染"
  );
  doc.querySelector("[data-wa-open-tool]").click();
  await waitFor(
    () => doc.getElementById("waDialog").open && doc.getElementById("waRunBtn"),
    "工具详情没有打开"
  );
  assert(
    doc.getElementById("waDialogTitle").textContent === "季度汇报生成器",
    "工具详情标题"
  );
  assert(
    doc.getElementById("waDialogBody").textContent.includes("当前已发布"),
    "工具详情应显示版本状态"
  );
  doc.getElementById("waDialogClose").click();

  win.location.hash = "#works";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () => doc.getElementById("waWorkList").textContent.includes("测试季度汇报"),
    "作品列表没有渲染"
  );
  doc.querySelector("[data-wa-open-work]").click();
  await waitFor(
    () => doc.getElementById("waDialog").open && doc.getElementById("waWorkPreview"),
    "作品详情没有打开"
  );
  assert(
    doc.getElementById("waDialogBody").textContent.includes("修改当前作品"),
    "作品详情应显示修改入口"
  );
  assert(
    doc.querySelector("#waWorkPreview iframe"),
    "HTML 作品应使用沙箱 iframe 预览"
  );
  assert(
    doc.querySelector("#waWorkPreview iframe").getAttribute("sandbox") === "",
    "作品预览 iframe 必须带 sandbox"
  );
  assert(actionCalls >= 6, "应调用动作接口读取工作台数据");

  console.log(
    JSON.stringify(
      {
        ok: true,
        checks: [
          "bootWithUserSession",
          "homeRecentToolsAndWorks",
          "toolListAndDetail",
          "workListAndSandboxedPreview",
        ],
        actionCalls,
      },
      null,
      2
    )
  );
  dom.window.close();
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
