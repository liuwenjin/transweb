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
const { TextDecoder } = require("util");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "static", "workspace.html"), "utf8");
const script = fs.readFileSync(path.join(ROOT, "static", "workspace.js"), "utf8");
const workspaceCss = fs.readFileSync(path.join(ROOT, "static", "workspace.css"), "utf8");

function response(payload) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(payload),
  });
}

function streamResponse(events, delays) {
  const chunks = events.map((event) =>
    Buffer.from("data: " + JSON.stringify(event) + "\n\n")
  );
  let index = 0;
  return Promise.resolve({
    ok: true,
    status: 200,
    headers: {
      get(name) {
        return String(name).toLowerCase() === "content-type"
          ? "text/event-stream; charset=utf-8"
          : "";
      },
    },
    body: {
      getReader() {
        return {
          async read() {
            if (index < chunks.length) {
              const current = index;
              index += 1;
              const delay = Number(delays && delays[current]) || 0;
              if (delay > 0) await sleep(delay);
              return { done: false, value: chunks[current] };
            }
            return { done: true, value: undefined };
          },
          releaseLock() {},
        };
      },
    },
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

function formatDateForTest(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function main() {
  const dom = new JSDOM(html, {
    url: "http://127.0.0.1:8123/workspace.html",
    runScripts: "outside-only",
  });
  const win = dom.window;
  const doc = win.document;
  win.TextDecoder = TextDecoder;
  if (win.HTMLDialogElement) {
    win.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    win.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new win.Event("close"));
    };
  }
  win.confirm = () => {
    throw new Error("工作台不应使用 window.confirm 等浏览器原生弹窗");
  };
  Object.defineProperty(win, "isSecureContext", {
    value: true,
    configurable: true,
  });
  let clipboardText = "";
  Object.defineProperty(win.navigator, "clipboard", {
    value: {
      writeText(value) {
        clipboardText = String(value);
        return Promise.resolve();
      },
    },
    configurable: true,
  });
  win.localStorage.setItem("transweb-token", "test-token");
  let creatorMounts = 0;
  let deletePopoverMounts = 0;
  win.aigcInterface = {
    init() {},
    updateLoginBar(slot) {
      slot.innerHTML =
        '<button type="button" class="user-trigger-btn">测试用户</button>';
    },
  };
  const workflowToolId = "8".repeat(32);
  win.webCpu = {
    updateView(host, options, done) {
      if (
        options &&
        String(options.url || "").indexOf("workspaceDeleteConfirm.vue") >= 0
      ) {
        deletePopoverMounts += 1;
        const popoverData = options.data || {};
        host.innerHTML =
          '<div class="wa-delete-popover" role="dialog" aria-modal="false">' +
          '<p class="wa-delete-popover__eyebrow">CONFIRM</p>' +
          '<h2 class="wa-delete-popover__title"></h2>' +
          '<p class="wa-delete-popover__message"></p>' +
          '<p class="wa-delete-popover__detail"></p>' +
          '<div class="wa-delete-popover__actions">' +
          '<button type="button" class="wa-delete-popover__cancel"></button>' +
          '<button type="button" class="wa-delete-popover__accept"></button>' +
          "</div></div>";
        host.querySelector(".wa-delete-popover__title").textContent =
          popoverData.title || "";
        host.querySelector(".wa-delete-popover__message").textContent =
          popoverData.message || "";
        host.querySelector(".wa-delete-popover__detail").textContent =
          popoverData.detail || "";
        host.querySelector(".wa-delete-popover__cancel").textContent =
          popoverData.cancelLabel || "取消";
        host.querySelector(".wa-delete-popover__accept").textContent =
          popoverData.confirmLabel || "删除";
        host
          .querySelector(".wa-delete-popover__cancel")
          .addEventListener("click", function () {
            if (typeof popoverData.onCancel === "function") {
              popoverData.onCancel();
            }
          });
        host
          .querySelector(".wa-delete-popover__accept")
          .addEventListener("click", function () {
            if (typeof popoverData.onAccept === "function") {
              popoverData.onAccept();
            }
          });
        if (typeof done === "function") done();
        return;
      }
      creatorMounts += 1;
      host.innerHTML = '<div class="wa-creator-stub">创建器已加载</div>';
      if (typeof done === "function") done();
    },
    mitt: { on() {} },
  };
  win.webCpu.appConfig = {
    aigcWorkflow: [{ label: "需求分析", id: workflowToolId }],
    aigcAppFlow: { requirement: workflowToolId },
  };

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
    description: "一份用于验证作品列表介绍展示的季度汇报。",
    tags: ["季度", "汇报"],
    ownerId: "folder1",
    visibility: "private",
    revisionCount: 1,
    currentRevisionId: revisionId,
    outputKind: "html",
    source: { toolId: tool.id, toolName: tool.name },
    createdAt: new Date().toISOString(),
    updatedAt: "2026-12-22T10:00:00.000Z",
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
  const olderRevisionId = "9".repeat(24);
  const debugRevisionId = "7".repeat(24);
  const olderRevision = {
    id: olderRevisionId,
    revisionNumber: 1,
    origin: "generated",
    createdAt: "2026-12-22T09:00:00.000Z",
    content: { mediaType: "text/html", text: "<main><h1>旧版季度汇报</h1></main>" },
    source: { toolId: tool.id },
    changeSummary: "上一版",
  };
  const emptyTool = {
    id: "d".repeat(32),
    name: "还没有作品的工具",
    summary: "只在工具列表里，没有作品",
    tags: ["[]"],
    ownership: "mine",
    ownerId: "folder1",
    callable: true,
    visibility: "public",
    draftVersionId: "tver_" + "6".repeat(24),
    publishedVersionId: "tver_" + "3".repeat(24),
    updatedAt: "2026-12-22T07:00:00.000Z",
  };
  const publicTool = {
    id: "9".repeat(32),
    name: "公共数据看板",
    summary: "其他作者公开的工具",
    tags: ["看板"],
    ownership: "public",
    callable: true,
    visibility: "public",
    lifecycle: "active",
    ownerId: "folder_other",
    draftVersionId: null,
    publishedVersionId: "tver_" + "8".repeat(24),
    latestVersionNumber: 1,
    createdAt: "2026-12-22T06:00:00.000Z",
    updatedAt: "2026-12-22T06:00:00.000Z",
  };
  const secondToolId = "e".repeat(32);
  const workSameTool = {
    id: "f".repeat(24),
    title: "同工具第二份作品",
    introduce: "同工具第二份作品的介绍。",
    ownerId: "folder1",
    visibility: "public",
    revisionCount: 2,
    currentRevisionId: "1".repeat(24),
    outputKind: "text",
    source: { toolId: tool.id, toolName: tool.name },
    createdAt: "2026-12-22T08:00:00.000Z",
    updatedAt: "2026-12-22T09:00:00.000Z",
  };
  const otherToolWork = {
    id: "2".repeat(24),
    title: "另一工具的作品",
    description: "另一工具的作品介绍。",
    ownerId: "folder1",
    visibility: "public",
    revisionCount: 1,
    currentRevisionId: "3".repeat(24),
    outputKind: "json",
    source: { toolId: secondToolId },
    createdAt: "2026-12-22T07:00:00.000Z",
    updatedAt: "2026-12-22T08:00:00.000Z",
  };
  const spareTools = [
    {
      id: "6".repeat(32),
      name: "补位工具一",
      summary: "删除工具后用于补位的工具一",
      tags: ["补位"],
      ownership: "mine",
      ownerId: "folder1",
      callable: true,
      visibility: "public",
      draftVersionId: "tver_" + "4".repeat(24),
      publishedVersionId: "tver_" + "5".repeat(24),
      updatedAt: "2026-12-22T05:00:00.000Z",
    },
    {
      id: "8".repeat(32),
      name: "补位工具二",
      summary: "删除工具后用于补位的工具二",
      tags: ["补位"],
      ownership: "mine",
      ownerId: "folder1",
      callable: true,
      visibility: "public",
      draftVersionId: "tver_" + "7".repeat(24),
      publishedVersionId: "tver_" + "8".repeat(24),
      updatedAt: "2026-12-22T04:00:00.000Z",
    },
  ];
  const workflowWork = {
    id: "e".repeat(24),
    title: "工作流中间作品",
    description: "由 aigcWorkflow 中的工具生成的中间作品。",
    ownerId: "folder1",
    visibility: "private",
    revisionCount: 1,
    currentRevisionId: "6".repeat(24),
    outputKind: "text",
    source: { toolId: workflowToolId, toolName: "需求分析" },
    createdAt: "2026-12-22T11:30:00.000Z",
    updatedAt: "2026-12-22T11:30:00.000Z",
  };
  const foreignWork = {
    id: "b".repeat(23) + "9",
    title: "其他账号的公开作品",
    description: "不应出现在当前账号的最近作品中。",
    ownerId: "folder_other",
    visibility: "public",
    revisionCount: 1,
    currentRevisionId: "c".repeat(23) + "9",
    outputKind: "text",
    source: { toolId: publicTool.id, toolName: publicTool.name },
    createdAt: "2026-12-22T12:00:00.000Z",
    updatedAt: "2026-12-22T12:00:00.000Z",
  };
  // 同一个工具超过 3 个作品，用来验证卡片截断和「更多」对话分页。
  const extraToolWorks = [];
  for (let i = 0; i < 10; i += 1) {
    const minute = String(30 - i * 2).padStart(2, "0");
    extraToolWorks.push({
      id: "4".repeat(22) + String(i).padStart(2, "0"),
      title: "季度归档作品 " + (i + 1),
      ownerId: "folder1",
      visibility: "public",
      revisionCount: 1,
      currentRevisionId: "5".repeat(22) + String(i).padStart(2, "0"),
      outputKind: "text",
      source: { toolId: tool.id, toolName: tool.name },
      createdAt: "2026-12-22T08:" + minute + ":00.000Z",
      updatedAt: "2026-12-22T08:" + minute + ":00.000Z",
    });
  }

  let actionCalls = 0;
  let visibilityCalls = 0;
  let workVisible = "private";
  let toolPublishCalls = 0;
  let toolPublishToCalls = 0;
  let toolUnpublishCalls = 0;
  let toolDeleteCalls = 0;
  let streamedRunRequests = 0;
  let workDeleteCalls = 0;
  let workPublishToCalls = 0;
  let lastToolPublishParams = null;
  let lastToolPublishToParams = null;
  let lastWorkPublishToParams = null;
  let lastWorksListParams = null;
  let lastToolsSearchParams = null;
  let worksListCalls = 0;
  let workGroupListCalls = 0;
  let includeSpareTools = false;
  let simulatedScrollY = 0;
  let resetSimScrollOnToolsSearch = false;
  let simulatedScrollToCalls = [];
  let invalidActionLimitCalls = 0;
  let includePublicTool = false;
  let forceEmptyTools = false;
  let mockToolsPageSize = 50;
  let mockWorksPageSize = 50;
  let putPrivateWorksLast = false;
  let includeForeignWork = false;
  const toolPublishedState = {};
  toolPublishedState[tool.id] = true;
  toolPublishedState[emptyTool.id] = true;
  toolPublishedState[publicTool.id] = true;
  const deletedToolIds = new Set();
  const deletedWorkIds = new Set();
  let apiKeyCreateCalls = 0;
  let apiKeyRotateCalls = 0;
  let apiKeyRevokeCalls = 0;
  let apiKeyCreateBody = null;
  let apiKeyTokenHeader = "";
  let apiKeyItems = [
    {
      keyId: "key_seed_1",
      name: "家里的电脑",
      maskedKey: "ak_live_seed…****",
      scopes: ["doc:read", "ai:chat"],
      createdAt: "2026-12-20T08:00:00.000Z",
    },
  ];

  function confirmMutationIfNeeded(body, options) {
    const confirmable = [
      "tools.run",
      "tools.revise",
      "tools.publish",
      "tools.publishTo",
      "tools.unpublish",
      "tools.delete",
      "works.revise",
      "works.fork",
      "works.restore",
      "works.publishTo",
      "works.setVisibility",
      "works.delete",
    ];
    if (confirmable.indexOf(body.action) < 0) return null;
    const token = String(
      (options.headers && options.headers["Confirmation-Token"]) || ""
    );
    if (token) return null;
    const params = body.params || {};
    let summary = "执行 " + body.action + "。";
    if (body.action === "tools.run") {
      summary = "运行工具 " + params.toolId + "，生成一份作品。";
    } else if (body.action === "works.setVisibility") {
      summary =
        "把作品 " + params.workId + " 的可见性改为 " + params.visibility + "。";
    } else if (body.action === "tools.publish") {
      summary = "发布工具 " + params.toolId + "。";
    } else if (body.action === "tools.publishTo") {
      summary =
        "将工具 " +
        params.toolId +
        " 的版本 " +
        params.versionId +
        " 发布（覆盖）到工具 " +
        params.targetToolId +
        "。";
    } else if (body.action === "tools.unpublish") {
      summary = "取消发布工具 " + params.toolId + "。";
    } else if (body.action === "tools.delete") {
      summary = "删除工具 " + params.toolId + " 及其全部版本。";
    } else if (body.action === "works.publishTo") {
      summary =
        "将作品 " +
        params.workId +
        " 的修订 " +
        params.revisionId +
        " 发布（覆盖）到作品 " +
        params.targetWorkId +
        "。";
    } else if (body.action === "works.delete") {
      summary = "删除作品 " + params.workId + " 及其全部修订。";
    }
    return response({
      ok: false,
      error: {
        code: "CONFIRMATION_REQUIRED",
        message: "该操作需要用户确认后才能继续。",
        details: {
          confirmation: {
            token: "mock-confirm-" + body.action,
            summary: summary,
            estimatedPoints: null,
            billing: "metered",
          },
        },
      },
    });
  }

  async function waitForConfirmDialog() {
    await waitFor(
      () => doc.getElementById("waConfirmDialog").open,
      "应弹出工作台自己的确认对话框，而不是浏览器原生弹窗"
    );
    return doc.getElementById("waConfirmDialog");
  }

  function clickConfirmAccept() {
    doc.getElementById("waConfirmAccept").click();
  }

  function clickConfirmCancel() {
    doc.getElementById("waConfirmCancel").click();
  }

  async function waitForDeletePopover() {
    await waitFor(
      () => doc.querySelector(".wa-delete-popover"),
      "应弹出 el-popover 删除确认"
    );
    return doc.querySelector(".wa-delete-popover");
  }

  function clickDeletePopoverAccept() {
    doc.querySelector(".wa-delete-popover__accept").click();
  }

  function clickDeletePopoverCancel() {
    doc.querySelector(".wa-delete-popover__cancel").click();
  }

  win.fetch = async function (url, options) {
    if (String(url).indexOf("/apiKey/") >= 0) {
      apiKeyTokenHeader = String(
        (options && options.headers && options.headers["transweb-token"]) || ""
      );
      if (String(url).endsWith("/apiKey/listApiKeys")) {
        return response({ ret: 0, data: apiKeyItems.slice() });
      }
      if (String(url).endsWith("/apiKey/createApiKey")) {
        apiKeyCreateCalls += 1;
        apiKeyCreateBody = JSON.parse(options.body);
        const data = {
          keyId: "key_created_1",
          apiKey: "ak_live_created_secret_0001",
          name: apiKeyCreateBody.name,
          scopes: apiKeyCreateBody.scopes,
        };
        apiKeyItems.unshift({
          keyId: data.keyId,
          name: data.name,
          maskedKey: "ak_live_created…****",
          scopes: data.scopes,
          createdAt: "2026-12-23T01:00:00.000Z",
        });
        return response({ ret: 0, data });
      }
      if (String(url).endsWith("/apiKey/rotateApiKey")) {
        apiKeyRotateCalls += 1;
        const body = JSON.parse(options.body);
        return response({
          ret: 0,
          data: {
            keyId: body.keyId,
            apiKey: "ak_live_rotated_secret_0002",
          },
        });
      }
      if (String(url).endsWith("/apiKey/revokeApiKey")) {
        apiKeyRevokeCalls += 1;
        const body = JSON.parse(options.body);
        apiKeyItems = apiKeyItems.filter((item) => item.keyId !== body.keyId);
        return response({ ret: 0, data: { modifiedCount: 1 } });
      }
    }
    if (String(url).startsWith("/user/getUserData")) {
      return response({
        ret: 0,
        data: {
          name: "测试昵称",
          name_zh: "测试用户",
          folderName: "folder1",
        },
      });
    }
    if (String(url).endsWith("/appAssistant/v1/actions")) {
      actionCalls += 1;
      const body = JSON.parse(options.body);
      const confirmationResponse = confirmMutationIfNeeded(body, options);
      if (confirmationResponse) return confirmationResponse;
      if (body.action === "tools.search") {
        lastToolsSearchParams = body.params || {};
        if (resetSimScrollOnToolsSearch) {
          resetSimScrollOnToolsSearch = false;
          simulatedScrollY = 0;
        }
        if (forceEmptyTools) {
          return response({
            ok: true,
            data: { items: [], nextCursor: null },
          });
        }
        if (
          body.params &&
          body.params.limit !== undefined &&
          (Number(body.params.limit) < 1 || Number(body.params.limit) > 50)
        ) {
          invalidActionLimitCalls += 1;
          return response({
            ok: false,
            error: {
              code: "INVALID_REQUEST",
              message: "limit 必须是 1 到 50 之间的整数。",
            },
            meta: { requestId: "mock-limit-error" },
          });
        }
        let searchItems = [
          {
            id: tool.id,
            name: tool.name,
            summary: tool.summary,
            tags: tool.tags,
            ownership: "mine",
            visibility: tool.visibility,
            callable: true,
            draftVersionId: tool.draftVersionId,
            publishedVersionId: toolPublishedState[tool.id]
              ? tool.publishedVersionId
              : null,
            whenToUse: "需要生成季度汇报时",
            outputKind: "text",
            updatedAt: tool.updatedAt,
          },
          {
            id: emptyTool.id,
            name: emptyTool.name,
            summary: emptyTool.summary,
            tags: emptyTool.tags,
            ownership: "mine",
            visibility: "public",
            callable: true,
            draftVersionId: emptyTool.draftVersionId,
            publishedVersionId: toolPublishedState[emptyTool.id]
              ? emptyTool.publishedVersionId
              : null,
            outputKind: "text",
            updatedAt: emptyTool.updatedAt,
          },
        ];
        if (includePublicTool) {
          searchItems.push({
            id: publicTool.id,
            name: publicTool.name,
            summary: publicTool.summary,
            tags: publicTool.tags,
            ownership: "public",
            visibility: "public",
            callable: true,
            draftVersionId: null,
            publishedVersionId: publicTool.publishedVersionId,
            whenToUse: "查看公共数据",
            outputKind: "text",
            updatedAt: publicTool.updatedAt,
          });
        }
        if (includeSpareTools) {
          searchItems.push(...spareTools.map((item) => Object.assign({}, item)));
        }
        const scope = (body.params && body.params.scope) || "all";
        if (scope === "mine") {
          searchItems = searchItems.filter(
            (item) => item.ownership === "mine"
          );
        } else if (scope === "public") {
          searchItems = searchItems.filter(
            (item) => item.visibility === "public"
          );
        }
        searchItems = searchItems.filter(
          (item) => !deletedToolIds.has(item.id)
        );
        const toolLimit = Math.min(
          Number(body.params && body.params.limit) || 20,
          mockToolsPageSize
        );
        let toolSkip = 0;
        if (body.params && body.params.cursor) {
          const match = String(body.params.cursor).match(
            /^mock-cursor-(\d+)$/
          );
          toolSkip = match ? Number(match[1]) : 0;
        }
        const toolPage = searchItems.slice(toolSkip, toolSkip + toolLimit);
        return response({
          ok: true,
          data: {
            items: toolPage,
            nextCursor:
              toolSkip + toolLimit < searchItems.length
                ? "mock-cursor-" + (toolSkip + toolLimit)
                : null,
          },
        });
      }
      if (body.action === "works.list") {
        const listParams = body.params || {};
        lastWorksListParams = listParams;
        worksListCalls += 1;
        if (listParams.toolId) workGroupListCalls += 1;
        let items = [
          workflowWork,
          Object.assign({}, work, { visibility: workVisible }),
          workSameTool,
          ...extraToolWorks,
          otherToolWork,
        ];
        if (includeForeignWork) items.unshift(foreignWork);
        items = items.filter((item) => !deletedWorkIds.has(item.id));
        const hiddenWorkflowIds = Object.values(
          win.webCpu.appConfig.aigcAppFlow || {}
        ).map(String);
        items = items.filter(
          (item) =>
            !item.source ||
            hiddenWorkflowIds.indexOf(String(item.source.toolId)) < 0
        );
        if (listParams.toolId) {
          items = items.filter(
            (item) => item.source && item.source.toolId === listParams.toolId
          );
        }
        if (putPrivateWorksLast) {
          items.sort(
            (a, b) =>
              (a.visibility === "public" ? 0 : 1) -
              (b.visibility === "public" ? 0 : 1)
          );
        }
        const limit = Math.min(
          Number(listParams.limit) || 20,
          mockWorksPageSize
        );
        const skip = listParams.cursor
          ? Number(String(listParams.cursor).replace(/^mock-cursor-/, ""))
          : 0;
        const page = items.slice(skip, skip + limit);
        const nextCursor =
          skip + limit < items.length
            ? "mock-cursor-" + (skip + limit)
            : null;
        return response({
          ok: true,
          data: {
            items: page,
            nextCursor: nextCursor,
          },
        });
      }
      if (body.action === "works.setVisibility") {
        visibilityCalls += 1;
        workVisible = body.params.visibility;
        return response({
          ok: true,
          data: {
            work: Object.assign({}, work, { visibility: workVisible }),
          },
        });
      }
      if (body.action === "works.publishTo") {
        workPublishToCalls += 1;
        lastWorkPublishToParams = body.params;
        return response({
          ok: true,
          data: {
            work: Object.assign({}, workSameTool, {
              revisionCount: workSameTool.revisionCount + 1,
              currentRevisionId: "0".repeat(24),
            }),
            revision: Object.assign({}, olderRevision, {
              id: "0".repeat(24),
              workId: workSameTool.id,
              revisionNumber: workSameTool.revisionCount + 1,
              origin: "published",
            }),
          },
        });
      }
      if (body.action === "tools.get") {
        const requestedToolId = (body.params && body.params.toolId) || "";
        const baseTool =
          requestedToolId === emptyTool.id
            ? emptyTool
            : requestedToolId === publicTool.id
              ? publicTool
              : tool;
        return response({
          ok: true,
          data: {
            tool: Object.assign({}, baseTool, {
              draftVersionId:
                requestedToolId === publicTool.id
                  ? null
                  : baseTool.draftVersionId || tool.draftVersionId,
              publishedVersionId: toolPublishedState[baseTool.id]
                ? baseTool.publishedVersionId
                : null,
            }),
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
      if (body.action === "tools.publish") {
        toolPublishCalls += 1;
        lastToolPublishParams = body.params;
        toolPublishedState[body.params.toolId] = true;
        return response({
          ok: true,
          data: Object.assign({}, tool, {
            id: body.params.toolId,
            publishedVersionId: body.params.versionId,
          }),
        });
      }
      if (body.action === "tools.publishTo") {
        toolPublishToCalls += 1;
        lastToolPublishToParams = body.params;
        return response({
          ok: true,
          data: Object.assign({}, emptyTool, {
            id: body.params.targetToolId,
            draftVersionId: body.params.versionId,
            publishedVersionId: body.params.versionId,
            latestVersionNumber: emptyTool.latestVersionNumber + 1,
          }),
        });
      }
      if (body.action === "tools.unpublish") {
        toolUnpublishCalls += 1;
        toolPublishedState[body.params.toolId] = false;
        return response({
          ok: true,
          data: Object.assign({}, tool, {
            id: body.params.toolId,
            publishedVersionId: null,
          }),
        });
      }
      if (body.action === "tools.delete") {
        toolDeleteCalls += 1;
        deletedToolIds.add(body.params.toolId);
        return response({
          ok: true,
          data: { id: body.params.toolId, deleted: true },
        });
      }
      if (body.action === "works.delete") {
        workDeleteCalls += 1;
        deletedWorkIds.add(body.params.workId);
        return response({
          ok: true,
          data: {
            id: body.params.workId,
            deleted: true,
            revisionCount: 1,
          },
        });
      }
      if (body.action === "tools.run") {
        const runData = {
          id: "run_debug_1",
          toolId: tool.id,
          toolVersionId: (body.params && body.params.versionId) || tool.publishedVersionId,
          status: "succeeded",
          workId: workId,
          workRevisionId: debugRevisionId,
          prompt:
            "完整提示词：根据输入生成季度汇报。\n\n用户输入：生成一份用于调试的季度汇报",
          reasoning: "先读取输入，再梳理季度汇报的结构与数据。",
          result: "调试执行结果：2026 Q4 季度汇报",
        };
        if (
          options &&
          options.headers &&
          options.headers["X-AppAssistant-Stream"] === "1"
        ) {
          streamedRunRequests += 1;
          return streamResponse([
            { type: "prompt", text: runData.prompt },
            {
              type: "reasoning",
              text: runData.reasoning,
              delta: runData.reasoning,
            },
            {
              type: "reasoning",
              text: runData.reasoning,
              delta: "",
            },
            {
              type: "content",
              text: "调试执行",
              delta: "调试执行",
            },
            {
              type: "content",
              text: runData.result,
              delta: "结果：2026 Q4 季度汇报",
            },
            { type: "result", ok: true, data: runData, meta: { requestId: "mock-stream-run" } },
          ], [0, 0, 0, 0, 80, 80]);
        }
        return response({ ok: true, data: runData });
      }
      if (body.action === "works.get") {
        if (
          body.params &&
          (body.params.workId === workSameTool.id ||
            body.params.workId === workSameTool.currentRevisionId)
        ) {
          return response({
            ok: true,
            data: {
              work: workSameTool,
              revision: Object.assign({}, revision, {
                id: workSameTool.currentRevisionId,
                workId: workSameTool.id,
                revisionNumber: workSameTool.revisionCount,
              }),
            },
          });
        }
        return response({
          ok: true,
          data: {
            work,
            revision:
              body.params && body.params.revisionId === olderRevisionId
                ? olderRevision
                : revision,
          },
        });
      }
      if (body.action === "works.listRevisions") {
        return response({
          ok: true,
          data: { items: [revision, olderRevision], nextCursor: null },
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
  assert.strictEqual(
    doc.querySelector(".wa-brand").getAttribute("href"),
    "/",
    "工作台品牌标识应返回首页"
  );
  assert(
    doc.querySelector('.wa-nav > a[href="/"]'),
    "工作台导航应提供返回首页入口"
  );
  assert(
    doc.getElementById("waGreeting").textContent.includes("测试昵称"),
    "首页应优先显示用户昵称"
  );
  assert.strictEqual(
    doc.getElementById("waGreeting").textContent,
    "测试昵称的工作台",
    "首页标题应回到工作台语境，而不是聊天式提问"
  );
  assert.strictEqual(
    creatorMounts,
    0,
    "首页默认不应挂载创建器，先让用户看到最近的工作"
  );
  assert.strictEqual(
    doc.getElementById("waCreatorPanel").hidden,
    true,
    "创建区默认应收起"
  );
  assert(
    doc.getElementById("waOpenCreator").getAttribute("aria-expanded") ===
      "false",
    "「新建工具」应声明创建区当前为收起态"
  );
  assert(
    doc.getElementById("waHomeTools").textContent.includes("季度汇报生成器"),
    "首页应显示最近工具"
  );
  assert(
    doc.getElementById("waHomeWorks").textContent.includes("测试季度汇报"),
    "首页应显示最近作品"
  );
  assert.strictEqual(
    doc.getElementById("waHomeWorks").textContent.includes(workflowWork.title),
    false,
    "首页最近作品不应显示 aigcWorkflow 工具生成的作品"
  );
  assert(
    doc.getElementById("waHomeWorks").textContent.includes("季度汇报生成器") &&
      !doc.getElementById("waHomeWorks").textContent.includes("ID " + tool.id),
    "首页最近作品只显示来源工具名称与链接，不显示工具 ID"
  );
  const homeWorkItem = doc.querySelector("#waHomeWorks .wa-mini-item");
  assert(
    homeWorkItem &&
      homeWorkItem.querySelector(
        ".wa-mini-item__body .wa-mini-item__copy strong"
      ) &&
      homeWorkItem.querySelector(
        ".wa-card__actions.wa-mini-item__actions .wa-action-group"
      ),
    "工作台最近作品应为主信息列 + 操作列两列卡片结构"
  );
  const homeWorkDescription = homeWorkItem.querySelector(
    ".wa-mini-item__desc"
  );
  assert(
    homeWorkDescription &&
      homeWorkDescription.textContent === work.description &&
      homeWorkDescription.getAttribute("title") === work.description,
    "最近作品卡片简介应显示悬停全文提示"
  );
  const homeWorkMeta = homeWorkItem.querySelector(".wa-card__meta");
  assert(
    homeWorkItem.lastElementChild === homeWorkMeta &&
      homeWorkMeta.querySelector(".wa-card__updated").textContent ===
        "更新于 " + formatDateForTest(work.updatedAt) &&
      Array.from(homeWorkMeta.querySelectorAll(".wa-card__tag")).some(
        (tag) => tag.textContent === "季度"
      ),
    "最近作品卡片底部应以灰色字体显示更新时间和标签项"
  );
  const homeWorkIdTrigger = doc.querySelector(
    '#waHomeWorks [data-wa-work-detail="' + workId + '"]'
  );
  const homeWorkIdItem =
    homeWorkIdTrigger && homeWorkIdTrigger.closest(".wa-mini-item");
  const homeWorkActions =
    homeWorkIdItem && homeWorkIdItem.querySelector(".wa-mini-item__actions");
  const homeWorkIdNote =
    homeWorkActions && homeWorkActions.querySelector(".wa-card__id");
  const homeWorkIdCopy =
    homeWorkIdNote && homeWorkIdNote.querySelector(".wa-menu-copy");
  assert(
    homeWorkIdItem &&
      homeWorkActions &&
      homeWorkIdNote &&
      homeWorkIdCopy &&
      homeWorkIdNote.previousElementSibling ===
        homeWorkActions.querySelector(".wa-action-group") &&
      homeWorkActions.lastElementChild === homeWorkIdNote &&
      homeWorkIdCopy.getAttribute("data-wa-copy-text") === revisionId &&
      !homeWorkIdNote.querySelector(".wa-menu-idlabel") &&
      !homeWorkIdNote.textContent.includes("作品ID"),
    "最近作品卡片应在右侧操作按钮组下方显示缩略作品 ID 与复制按钮，不带可见标签"
  );
  const homeWorkTitleLink =
    homeWorkIdItem &&
    homeWorkIdItem.querySelector(
      ".wa-mini-item__copy strong a.wa-title-link"
    );
  assert(
    homeWorkTitleLink &&
      homeWorkTitleLink.textContent.trim() === work.title &&
      homeWorkTitleLink.getAttribute("href") ===
        "/skill.html?id=" +
          tool.id +
          "&dataId=" +
          revisionId +
          "&dataView=true&solo=true" &&
      homeWorkTitleLink.getAttribute("target") === "_blank",
    "最近作品卡片的标题应直接链接到对应作品页面"
  );
  assert.strictEqual(
    doc.querySelector("#waHomeTools .wa-card__actions"),
    null,
    "最近工具的原有排版不应改变"
  );
  const homeWorkToolLink = doc.querySelector(
    '#waHomeWorks a.wa-tool-ref__name[href="/skill.html?id=' + tool.id + '"]'
  );
  assert(
    homeWorkToolLink,
    "首页最近作品的来源工具名称应能打开对应工具"
  );
  const homeWorkToolRef = homeWorkToolLink.closest(".wa-mini-item__tool");
  assert(
    homeWorkToolRef &&
      homeWorkToolRef.textContent.trim() === tool.name &&
      !homeWorkToolRef.querySelector(".wa-tool-id") &&
      !homeWorkToolRef.querySelector(".wa-tool-ref__label"),
    "首页最近作品左下角只显示带链接的工具名称，不带工具标签或工具 ID"
  );
  assert(
    doc.querySelector("#waHomeWorks [data-wa-work-detail]").textContent.includes(
      "继续修改"
    ),
    "首页最近作品的主操作应为「继续修改」"
  );
  const homeToolIdItem = doc
    .querySelector(
      '#waHomeTools a.wa-title-link[href="/skill.html?id=' + tool.id + '"]'
    )
    .closest(".wa-mini-item");
  assert(
    homeToolIdItem &&
      !doc.getElementById("waHomeTools").textContent.includes("打开工具页面"),
    "首页最近工具卡片不应再显示「打开工具页面」按钮"
  );
  const homeToolDebug = homeToolIdItem.querySelector(
    '[data-wa-tool-detail][data-wa-tool-action="debug"]'
  );
  assert(
    homeToolDebug &&
      homeToolDebug.textContent.includes("调试工具") &&
      homeToolDebug.classList.contains("wa-btn--primary"),
    "首页最近工具的「调试工具」应为红色主操作"
  );
  const homeToolDescription = homeToolIdItem.querySelector(
    ".wa-mini-item__desc"
  );
  assert(
    homeToolDescription &&
      homeToolDescription.textContent === tool.summary &&
      homeToolDescription.getAttribute("title") === tool.summary,
    "最近工具卡片简介应显示悬停全文提示"
  );
  const homeToolActions =
    homeToolIdItem && homeToolIdItem.querySelector(".wa-mini-item__actions");
  const homeToolIdNote =
    homeToolActions && homeToolActions.querySelector(".wa-mini-item__id");
  const homeToolIdCopy =
    homeToolIdNote && homeToolIdNote.querySelector(".wa-menu-copy");
  assert(
    homeToolIdItem &&
      homeToolActions &&
      homeToolIdNote &&
      homeToolIdCopy &&
      homeToolActions.firstElementChild === homeToolIdNote &&
      homeToolIdNote.nextElementSibling ===
        homeToolActions.querySelector(".wa-action-group") &&
      homeToolIdCopy.getAttribute("data-wa-copy-text") === tool.id &&
      !homeToolIdNote.querySelector(".wa-menu-idlabel") &&
      !homeToolIdNote.textContent.includes("工具 ID"),
    "最近工具卡片应在左下角与操作按钮同一行显示缩略工具 ID 与复制按钮，不带可见标签"
  );
  const homeToolMeta = homeToolIdItem.querySelector(".wa-card__meta");
  assert(
    homeToolMeta &&
      homeToolMeta.nextElementSibling === homeToolActions &&
      homeToolIdItem.lastElementChild === homeToolActions &&
      homeToolMeta.querySelector(".wa-card__updated").textContent ===
        "更新于 " + formatDateForTest(tool.updatedAt) &&
      Array.from(homeToolMeta.querySelectorAll(".wa-card__tag")).some(
        (tag) => tag.textContent === "汇报"
      ),
    "最近工具卡片的更新时间 / 标签行应位于操作按钮行上方，且仍以灰色字体显示"
  );
  const homeToolTitleLink =
    homeToolIdItem &&
    homeToolIdItem.querySelector(
      ".wa-mini-item__copy strong a.wa-title-link"
    );
  assert(
    homeToolTitleLink &&
      homeToolTitleLink.textContent.trim() === tool.name &&
      homeToolTitleLink.getAttribute("href") ===
        "/skill.html?id=" + tool.id &&
      homeToolTitleLink.getAttribute("target") === "_blank",
    "最近工具卡片的标题应直接链接到对应工具页面"
  );
  assert.strictEqual(
    doc.getElementById("waHomeWorks").getAttribute("aria-busy"),
    "false",
    "首页作品加载完成后应清除忙碌态"
  );
  const toolSearchCombo = doc
    .getElementById("waToolQuery")
    .closest(".wa-search-combo");
  const workSearchCombo = doc
    .getElementById("waWorkQuery")
    .closest(".wa-search-combo");
  assert(
    toolSearchCombo &&
      toolSearchCombo.contains(doc.getElementById("waToolScope")) &&
      toolSearchCombo.contains(doc.getElementById("waToolSearchBtn")) &&
      workSearchCombo &&
      workSearchCombo.contains(doc.getElementById("waWorkScope")) &&
      workSearchCombo.contains(doc.getElementById("waWorkSearchBtn")),
    "工具页和作品页的输入框、范围下拉与搜索按钮应包在同一个搜索组合框里"
  );
  const toolScopeSelect = doc.getElementById("waToolScope");
  assert.deepStrictEqual(
    Array.from(toolScopeSelect.options).map(function (option) {
      return option.textContent.trim();
    }),
    ["社区公开", "我的", "全部"],
    "工具范围的下拉选项应为社区公开、我的、全部"
  );
  assert.strictEqual(
    toolScopeSelect.value,
    "mine",
    "工具范围应默认选中我的"
  );
  const workScopeSelect = doc.getElementById("waWorkScope");
  assert.deepStrictEqual(
    Array.from(workScopeSelect.options).map(function (option) {
      return option.textContent.trim();
    }),
    ["我的所有", "已公开", "未公开"],
    "作品范围的下拉选项应为我的所有、已公开、未公开"
  );
  assert.strictEqual(
    workScopeSelect.value,
    "mine",
    "作品范围应默认选中我的所有"
  );
  assert.strictEqual(
    workScopeSelect.options[0].selected,
    true,
    "「我的所有」应是作品范围的第一个且默认选中的选项"
  );

  doc.getElementById("waOpenCreator").click();
  assert.strictEqual(
    doc.getElementById("waCreatorPanel").hidden,
    false,
    "点击「新建工具」后应展开创建区"
  );
  assert.strictEqual(creatorMounts, 1, "展开后才应挂载创建器");
  assert(
    doc.getElementById("waSkillCreator").textContent.includes("创建器已加载"),
    "展开后应加载创建器"
  );
  assert.strictEqual(
    doc.getElementById("waOpenCreator").getAttribute("aria-expanded"),
    "true",
    "展开后应更新 aria-expanded"
  );
  doc.getElementById("waCreatorClose").click();
  assert.strictEqual(
    doc.getElementById("waCreatorPanel").hidden,
    true,
    "点击「收起」后创建区应隐藏"
  );
  doc.getElementById("waOpenCreator").click();
  assert.strictEqual(
    creatorMounts,
    1,
    "再次展开应复用已挂载的创建器，不重复初始化"
  );
  doc.getElementById("waCreatorClose").click();

  win.location.hash = "#tools";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () => doc.getElementById("waToolList").textContent.includes("季度汇报生成器"),
    "工具列表没有渲染"
  );
  assert(
    doc.querySelector('#waToolList a[href="/skill.html?id=' + tool.id + '"]'),
    "工具应提供 skill.html?id= 链接"
  );
  assert(
    doc.getElementById("waToolSummary").textContent.includes("2 个工具"),
    "工具列表应显示结果数量"
  );
  assert(
    !doc.getElementById("waToolCallable") &&
      !doc.body.textContent.includes("只看可运行"),
    "工具列表不应再显示「只看可运行」筛选"
  );
  const toolCardLayout = doc.querySelector("#waToolList .wa-card");
  assert(
    toolCardLayout &&
      toolCardLayout.querySelector(".wa-card__main .wa-card__top h3") &&
      toolCardLayout.querySelector(
        ".wa-card__actions .wa-action-group"
      ),
    "工具列表每一项应为「主信息列 + 操作列」两列卡片"
  );
  const toolCardDescription = toolCardLayout.querySelector(".wa-card__desc");
  assert(
    toolCardDescription &&
      toolCardDescription.textContent === tool.summary &&
      toolCardDescription.getAttribute("title") === tool.summary,
    "工具卡片简介应带悬停全文提示"
  );
  const toolCardMeta = toolCardLayout.querySelector(".wa-card__meta");
  assert(
    toolCardLayout.lastElementChild === toolCardMeta &&
      toolCardMeta.querySelector(".wa-card__updated").textContent ===
        "更新于 " + formatDateForTest(tool.updatedAt) &&
      Array.from(toolCardMeta.querySelectorAll(".wa-card__tag")).some(
        (tag) => tag.textContent === "汇报"
      ),
    "工具卡片的更新时间和标签项应显示在卡片底部"
  );
  const toolTitleLink = toolCardLayout.querySelector(
    ".wa-card__top h3 a.wa-title-link"
  );
  assert(
    toolTitleLink &&
      toolTitleLink.textContent.trim() === tool.name &&
      toolTitleLink.getAttribute("href") ===
        "/skill.html?id=" + tool.id &&
      toolTitleLink.getAttribute("target") === "_blank",
    "工具卡片标题应直接链接到对应工具页面"
  );
  assert.strictEqual(
    doc.getElementById("waToolList").textContent.includes("打开工具页面"),
    false,
    "工具页面卡片不应再显示「打开工具页面」按钮"
  );
  const debugToolButton = doc.querySelector(
    '#waToolList [data-wa-tool-detail][data-wa-tool-action="debug"]'
  );
  assert(
    debugToolButton &&
      debugToolButton.textContent.includes("调试工具") &&
      debugToolButton.classList.contains("wa-btn--primary"),
    "工具卡应提供红色字体的「调试工具」主操作"
  );
  assert.strictEqual(
    doc.getElementById("waToolList").textContent.includes("运行工具"),
    false,
    "工具列表里的「运行工具」应改称「调试工具」"
  );
  const toolMenu = doc.querySelector(
    "#waToolList .wa-action-group details.wa-more"
  );
  assert(
    toolMenu &&
      toolMenu.open === false &&
      toolMenu.textContent.includes("修改工具"),
    "所有者工具卡的修改入口应默认收在更多菜单中"
  );
  assert.strictEqual(
    toolMenu.textContent.includes("打开工具页"),
    false,
    "工具页面不再显示「打开工具页面」按钮，更多菜单中也不应出现该入口"
  );
  const toolMenuLeafTexts = Array.from(toolMenu.querySelectorAll("*"))
    .filter((node) => !node.children.length)
    .map((node) => node.textContent.trim());
  assert(
    !toolMenu.textContent.includes("更新于") &&
      !toolMenu.querySelector(".wa-menu-tags") &&
      toolMenuLeafTexts.indexOf("汇报") < 0,
    "操作按钮的浮窗中不应显示更新时间和标签项"
  );
  debugToolButton.click();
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
  assert(
    doc.getElementById("waToolTabDebug").getAttribute("aria-selected") ===
      "true" &&
      doc.getElementById("waToolTabEdit").getAttribute("aria-selected") ===
        "false" &&
      doc.getElementById("waToolPanelDebug").hidden === false &&
      doc.getElementById("waToolPanelEdit").hidden === true,
    "从调试工具进入时应显示「调试工具」选项卡"
  );
  assert(
    doc.getElementById("waRunBtn").textContent.includes("调试工具"),
    "调试提交按钮应显示「调试工具」"
  );
  assert(
    doc.getElementById("waToolPanelEdit").contains(doc.getElementById("waToolPreview")) &&
      !doc
        .getElementById("waToolPanelDebug")
        .contains(doc.getElementById("waToolPreview")),
    "调试工具时不应显示工具预览，工具页面预览应放在修改工具选项卡"
  );
  assert.strictEqual(
    doc.getElementById("waToolResultSection").hidden,
    true,
    "调试前不应显示调试结果作品预览"
  );
  assert.strictEqual(
    doc.activeElement,
    doc.getElementById("waRunContext"),
    "从「调试工具」进入详情后应聚焦调试输入框"
  );

  doc.getElementById("waRunContext").value = "生成一份用于调试的季度汇报";
  doc.getElementById("waRunBtn").click();
  await waitForConfirmDialog();
  assert.strictEqual(
    doc.getElementById("waConfirmTitle").textContent,
    "确认运行工具",
    "运行工具前的确认应使用工作台自己的对话框并展示标题"
  );
  assert(
    doc.getElementById("waConfirmMessage").textContent.includes("运行工具"),
    "写动作确认对话框应展示服务端返回的 summary"
  );
  assert(
    doc.getElementById("waConfirmDetail").textContent.includes("预计消耗"),
    "调用模型的动作确认应展示预计消耗"
  );
  clickConfirmAccept();
  await waitFor(
    () =>
      doc.getElementById("waToolRunResultText") &&
      doc.getElementById("waToolRunResultText").textContent === "调试执行",
    "调试运行中应实时显示流式执行结果"
  );
  await waitFor(
    () =>
      !doc.getElementById("waToolResultSection").hidden &&
      doc.querySelector("#waToolResultPreview iframe"),
    "调试成功后应显示结果作品预览"
  );
  const debugResultFrame = doc.querySelector("#waToolResultPreview iframe");
  assert.strictEqual(
    debugResultFrame.getAttribute("src"),
    "/skill.html?id=" +
      tool.id +
      "&dataId=" +
      debugRevisionId +
      "&dataView=true&solo=true",
    "调试结果 iframe 应加载本次调试产出的作品链接"
  );
  assert.strictEqual(
    doc.getElementById("waToolRunResultText").textContent,
    "调试执行结果：2026 Q4 季度汇报",
    "调试成功后应显示执行结果原文"
  );
  assert(
    doc.getElementById("waToolRunReasoningText").textContent.includes(
      "先读取输入"
    ),
    "调试成功后应显示模型推理过程文本"
  );
  assert.strictEqual(
    streamedRunRequests,
    1,
    "调试工具应以流式方式读取推理过程"
  );
  assert(
    doc.getElementById("waToolRunPromptText").textContent.includes(
      "完整提示词"
    ) &&
      doc.getElementById("waToolRunPromptText").textContent.includes(
        "用户输入：生成一份用于调试的季度汇报"
      ),
    "调试成功后应显示实际发送给模型的完整过程提示"
  );
  assert(
    !doc
      .getElementById("waToolPanelDebug")
      .contains(doc.getElementById("waToolPreview")),
    "调试结果出现后仍不应显示工具页面预览"
  );
  doc.getElementById("waToolTabEdit").click();
  assert(
    doc.getElementById("waToolTabEdit").getAttribute("aria-selected") ===
      "true" &&
      doc.getElementById("waToolPanelEdit").hidden === false &&
      doc.getElementById("waToolPanelDebug").hidden === true,
    "切换到「修改工具」选项卡后应只显示修改内容"
  );
  assert(
    doc.getElementById("waReviseToolRequest"),
    "修改工具选项卡应包含修改要求输入框"
  );
  const toolPreviewFrame = doc.querySelector("#waToolPreview iframe");
  assert(
    toolPreviewFrame &&
      toolPreviewFrame.getAttribute("src") === "/skill.html?id=" + tool.id,
    "修改工具选项卡应通过 iframe 预览工具页面"
  );
  const toolPreviewStage = toolPreviewFrame.parentElement;
  assert(
    toolPreviewStage && toolPreviewStage.classList.contains("wa-preview-stage"),
    "PC 端工具预览应放在独立的缩放舞台里"
  );
  Object.defineProperty(toolPreviewStage, "clientWidth", {
    value: 720,
    configurable: true,
  });
  win.dispatchEvent(new win.Event("resize"));
  await waitFor(
    () =>
      toolPreviewStage.style.getPropertyValue("--wa-preview-scale") === "0.5",
    "PC 端工具预览应固定按 1440px 视口宽度等比缩放"
  );
  const toolMobileMode = doc.querySelector(
    '#waToolPanelEdit [data-wa-preview-mode="mobile"]'
  );
  const toolDesktopMode = doc.querySelector(
    '#waToolPanelEdit [data-wa-preview-mode="desktop"]'
  );
  assert(
    toolMobileMode &&
      toolDesktopMode &&
      toolDesktopMode.getAttribute("aria-pressed") === "true",
    "工具页面预览应提供 PC端和移动端两种模式"
  );
  toolMobileMode.click();
  assert(
    doc.getElementById("waToolPreview").classList.contains("is-mobile") &&
      toolMobileMode.getAttribute("aria-pressed") === "true",
    "切换移动端后工具页面预览应进入移动端模式"
  );
  assert.strictEqual(
    toolPreviewFrame.getAttribute("data-wa-preview-reload"),
    "1",
    "切换预览模式时应刷新工具页面 iframe"
  );
  toolDesktopMode.click();
  assert(
    !doc.getElementById("waToolPreview").classList.contains("is-mobile"),
    "切回 PC端后工具页面预览应恢复桌面宽度"
  );
  assert.strictEqual(
    toolPreviewFrame.getAttribute("data-wa-preview-reload"),
    "2",
    "每次切换 PC端 / 移动端都应刷新工具页面 iframe"
  );
  doc.getElementById("waDialogClose").click();

  const editToolButton = doc.querySelector(
    '#waToolList [data-wa-tool-detail][data-wa-tool-action="edit"]'
  );
  assert(editToolButton, "工具卡应提供「修改工具」入口");
  editToolButton.click();
  await waitFor(
    () =>
      doc.getElementById("waDialog").open &&
      doc.getElementById("waToolPanelEdit") &&
      doc.getElementById("waToolPanelEdit").hidden === false,
    "从修改工具入口打开详情时应直接进入「修改工具」选项卡"
  );
  assert(
    doc.getElementById("waToolTabEdit").getAttribute("aria-selected") ===
      "true" &&
      doc.getElementById("waToolPanelDebug").hidden === true,
    "「修改工具」入口应打开对应的修改工具选项卡"
  );
  assert.strictEqual(
    doc.activeElement,
    doc.getElementById("waReviseToolRequest"),
    "从「修改工具」进入详情后应聚焦修改要求输入框"
  );
  doc.getElementById("waDialogClose").click();

  doc.getElementById("waToolScope").value = "public";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waToolList").textContent.includes("季度汇报生成器") &&
      doc.getElementById("waToolSummary").textContent.includes("共 2 个工具"),
    "工具列表选择社区公开后应显示所有人的公开工具"
  );
  doc.getElementById("waToolScope").value = "mine";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waToolSummary").textContent.includes("共 2 个工具") &&
      doc.getElementById("waToolList").textContent.includes("季度汇报生成器") &&
      doc.getElementById("waToolList").textContent.includes(emptyTool.name),
    "工具列表选择我的时应显示自己的全部工具"
  );
  doc.getElementById("waToolScope").value = "all";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () => doc.getElementById("waToolList").textContent.includes("季度汇报生成器"),
    "工具列表切回全部后应恢复显示"
  );

  assert.strictEqual(
    script.includes("去调试工具"),
    false,
    "「去调试工具」文案应改为「去使用工具创作」"
  );
  assert(
    script.includes("去使用工具创作"),
    "空列表引导应使用「去使用工具创作」"
  );
  assert.strictEqual(
    doc.getElementById("waToolList").textContent.includes("可运行"),
    false,
    "工具列表不应显示可运行状态标识"
  );

  includePublicTool = true;
  doc.getElementById("waToolScope").value = "all";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () => doc.getElementById("waToolList").textContent.includes(publicTool.name),
    "全部范围应能显示其他作者公开的工具"
  );
  const publicToolCard = Array.from(
    doc.querySelectorAll("#waToolList .wa-card")
  ).find(function (card) {
    return card.textContent.includes(publicTool.name);
  });
  assert(publicToolCard, "应能找到其他作者工具的工具卡");
  assert.strictEqual(
    publicToolCard.querySelectorAll("button").length,
    0,
    "非作者工具卡不应提供修改、调试或复制按钮"
  );
  assert.strictEqual(
    publicToolCard.querySelector(".wa-more"),
    null,
    "非作者工具卡不应显示更多操作菜单"
  );
  assert.strictEqual(
    publicToolCard.querySelector("[data-wa-tool-detail]"),
    null,
    "非作者工具卡不应提供打开工具详情的修改或调试入口"
  );
  assert.strictEqual(
    publicToolCard.querySelector(".wa-action-group"),
    null,
    "非作者工具卡不应显示空操作组或「打开工具页面」按钮"
  );
  assert.strictEqual(
    publicToolCard.textContent.includes("打开工具页面"),
    false,
    "非作者工具卡也不应显示「打开工具页面」按钮"
  );
  const publicToolTitleLink = publicToolCard.querySelector(
    ".wa-card__top h3 a.wa-title-link"
  );
  assert(
    publicToolTitleLink &&
      publicToolTitleLink.textContent.trim() === publicTool.name &&
      publicToolTitleLink.getAttribute("href") ===
        "/skill.html?id=" + publicTool.id + "&solo=true",
    "非作者工具卡标题也应直接链接到 solo 工具页面"
  );
  assert.strictEqual(
    publicToolCard.querySelector(".wa-card__id"),
    null,
    "非作者工具卡不应显示工具 ID"
  );
  assert.strictEqual(
    publicToolCard.querySelector(".wa-card__actions"),
    null,
    "非作者工具卡不应显示操作列"
  );
  assert(
    publicToolCard.classList.contains("wa-card--readonly"),
    "非作者工具卡应使用单列只读布局"
  );

  doc.getElementById("waToolScope").value = "public";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waToolSummary").textContent.includes("共 3 个工具") &&
      doc.getElementById("waToolList").textContent.includes(publicTool.name) &&
      doc.getElementById("waToolList").textContent.includes("季度汇报生成器"),
    "社区公开应筛选所有人的公开工具"
  );

  doc.getElementById("waToolScope").value = "mine";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waToolList").textContent.includes("季度汇报生成器") &&
      !doc.getElementById("waToolList").textContent.includes(publicTool.name),
    "「我的」范围不应显示其他作者的工具"
  );
  doc.getElementById("waToolScope").value = "all";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () => doc.getElementById("waToolList").textContent.includes(publicTool.name),
    "切回全部后应重新显示其他作者公开的工具"
  );

  const publicDetailProbe = doc.createElement("button");
  publicDetailProbe.setAttribute("data-wa-tool-detail", publicTool.id);
  publicDetailProbe.setAttribute("data-wa-tool-action", "debug");
  doc.body.appendChild(publicDetailProbe);
  publicDetailProbe.click();
  await waitFor(
    () =>
      doc.getElementById("waDialog").open &&
      doc.getElementById("waDialogTitle").textContent === publicTool.name,
    "非作者工具详情应能展示只读视图"
  );
  assert(
    !doc.getElementById("waToolTabDebug") &&
      !doc.getElementById("waToolTabEdit") &&
      !doc.getElementById("waRunBtn") &&
      !doc.getElementById("waReviseToolRequest"),
    "非作者工具详情不应显示调试或修改入口"
  );
  const publicDetailLinks = doc.querySelectorAll("#waDialogBody .wa-btn");
  assert.strictEqual(
    publicDetailLinks.length,
    1,
    "非作者工具详情只应显示一个操作按钮"
  );
  assert(
    publicDetailLinks[0].getAttribute("href") ===
      "/skill.html?id=" + publicTool.id + "&solo=true" &&
      publicDetailLinks[0].textContent.includes("打开工具页面"),
    "非作者工具详情的「打开工具页面」应只提供链接并带 solo=true"
  );
  doc.getElementById("waDialogClose").click();
  publicDetailProbe.remove();

  // 回归：工作台「最近工具」「最近作品」只展示当前账号名下的数据项。
  includeForeignWork = true;
  win.location.hash = "#home";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.querySelector('[data-wa-view="home"]').hidden === false &&
      doc.getElementById("waHomeTools").getAttribute("aria-busy") === "false" &&
      doc.getElementById("waHomeTools").textContent.includes(tool.name),
    "切回首页后应重新加载最近工具"
  );
  assert.strictEqual(
    doc.getElementById("waHomeTools").textContent.includes(publicTool.name),
    false,
    "最近工具不应包含其他账号名下的公开工具"
  );
  assert.strictEqual(
    lastToolsSearchParams.scope,
    "mine",
    "最近工具的 tools.search 应使用 scope:\"mine\" 只取当前账号的数据"
  );
  assert.strictEqual(
    doc.getElementById("waHomeWorks").textContent.includes(foreignWork.title),
    false,
    "最近作品不应包含其他账号名下的作品"
  );
  assert(
    doc.getElementById("waHomeWorks").textContent.includes(work.title),
    "最近作品仍应显示当前账号名下的作品"
  );
  assert.strictEqual(
    lastWorksListParams.scope,
    "mine",
    "最近作品的 works.list 应使用 scope:\"mine\" 只取当前账号的数据"
  );
  includeForeignWork = false;
  includePublicTool = false;
  win.location.hash = "#tools";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.querySelector('[data-wa-view="tools"]').hidden === false &&
      doc.getElementById("waToolList").textContent.includes(tool.name) &&
      !doc.getElementById("waToolList").textContent.includes(publicTool.name),
    "返回工具视图后应恢复当前账号的工具列表"
  );

  includePublicTool = false;
  doc.getElementById("waToolScope").value = "all";
  doc
    .getElementById("waToolScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      !doc.getElementById("waToolList").textContent.includes(publicTool.name) &&
      doc.getElementById("waToolList").textContent.includes("季度汇报生成器"),
    "恢复原有工具列表"
  );

  const emptyPublishSelector =
    '#waToolList [data-wa-tool-publish="' + emptyTool.id + '"]';
  let emptyPublishSwitch = doc.querySelector(emptyPublishSelector);
  assert(
    emptyPublishSwitch &&
      emptyPublishSwitch.getAttribute("role") === "switch" &&
      emptyPublishSwitch.getAttribute("aria-checked") === "true" &&
      emptyPublishSwitch.textContent.includes("已发布") &&
      emptyPublishSwitch.closest("details.wa-more") &&
      emptyPublishSwitch.closest("details.wa-more").open === false,
    "工具卡的更多菜单里应有发布状态开关"
  );
  const emptyToolCard = emptyPublishSwitch.closest(".wa-card");
  assert(
    emptyPublishSwitch
      .closest(".wa-card")
      .querySelector('[data-wa-tool-delete="' + emptyTool.id + '"]'),
    "工具卡的更多菜单里应有删除工具入口"
  );
  assert(
    emptyToolCard.querySelector(".wa-card__meta") &&
      !emptyToolCard.querySelector(".wa-card__tag") &&
      !emptyToolCard.querySelector(".wa-card__meta").textContent.includes("[]"),
    "工具的标签列表为空（含 [] 占位）时卡片底部不应显示 []"
  );
  emptyPublishSwitch.closest("details.wa-more").open = true;
  emptyPublishSwitch.click();
  await waitForConfirmDialog();
  assert.strictEqual(
    doc.getElementById("waConfirmTitle").textContent,
    "确认取消发布",
    "取消发布前的确认应使用工作台自己的对话框"
  );
  clickConfirmAccept();
  await waitFor(
    () =>
      toolUnpublishCalls === 1 &&
      (emptyPublishSwitch = doc.querySelector(emptyPublishSelector)) &&
      emptyPublishSwitch.getAttribute("aria-checked") === "false" &&
      emptyPublishSwitch.textContent.includes("未发布"),
    "取消发布后工具卡开关应变为未发布"
  );
  emptyPublishSwitch.click();
  await waitForConfirmDialog();
  assert.strictEqual(
    doc.getElementById("waConfirmTitle").textContent,
    "确认发布工具",
    "发布前的确认应使用工作台自己的对话框"
  );
  clickConfirmAccept();
  await waitFor(
    () =>
      toolPublishCalls === 1 &&
      (emptyPublishSwitch = doc.querySelector(emptyPublishSelector)) &&
      emptyPublishSwitch.getAttribute("aria-checked") === "true",
    "发布后工具卡开关应变为已发布"
  );
  assert.strictEqual(
    lastToolPublishParams.versionId,
    emptyTool.draftVersionId,
    "快捷发布应使用当前草稿版本"
  );
  assert.strictEqual(
    lastToolPublishParams.expectedPublishedVersionId,
    null,
    "快捷发布应带上读取到的已发布版本指针作为前置条件"
  );

  const toolPublishToForm = doc.querySelector(
    '#waToolList .wa-publish-form[data-wa-publish-source="' +
      tool.id +
      '"]'
  );
  assert(
    toolPublishToForm &&
      toolPublishToForm.getAttribute("data-wa-publish-form") === "tool" &&
      toolPublishToForm.getAttribute("data-wa-publish-version") ===
        tool.draftVersionId &&
      toolPublishToForm.closest("details.wa-more") &&
      toolPublishToForm.closest("details.wa-more").open === false,
    "工具更多菜单应默认收起「发布（覆盖）」表单，并带上当前草稿版本"
  );
  const toolPublishToInput = toolPublishToForm.querySelector(
    'input[name="targetId"]'
  );
  const toolPublishToButton = toolPublishToForm.querySelector(
    ".wa-publish-form__submit"
  );
  assert(
    toolPublishToInput &&
      toolPublishToInput.getAttribute("aria-label") === "目标工具 ID" &&
      toolPublishToButton &&
      toolPublishToButton.textContent === "发布（覆盖）",
    "工具操作浮窗应有目标工具 ID 输入框和「发布（覆盖）」按钮"
  );
  const toolPublishRow = toolPublishToButton.parentElement;
  assert(
    toolPublishRow.classList.contains("wa-publish-form__row") &&
      toolPublishRow.children.length === 2 &&
      toolPublishRow.children[0] === toolPublishToInput &&
      toolPublishRow.children[1] === toolPublishToButton &&
      !toolPublishToInput.closest("label") &&
      toolPublishToForm
        .querySelector(".wa-publish-form__label")
        .getAttribute("for") === toolPublishToInput.id,
    "目标 ID 输入与发布（覆盖）按钮应在同一行组合，并通过 label for 关联"
  );
  const toolMenuPanel = toolPublishToForm
    .closest("details.wa-more")
    .querySelector(".wa-more__panel");
  assert(
    toolMenuPanel.getAttribute("role") === "group" &&
      toolMenuPanel.getAttribute("aria-label").includes(tool.name) &&
      toolMenuPanel.querySelector(".wa-menu-header .wa-menu-kicker")
        .textContent === "工具操作 · aaaaaa…aaaa" &&
      toolMenuPanel.querySelector(".wa-menu-header .wa-menu-title")
        .textContent === tool.name,
    "工具操作浮窗应有无障碍名称、当前工具标题和省略中段的工具 ID"
  );
  assert(
    !toolMenuPanel
      .querySelector(".wa-menu-header .wa-menu-kicker")
      .textContent.includes(tool.id),
    "工具操作浮窗标题只显示省略中段的工具 ID"
  );
  assert(
    toolMenuPanel.textContent.includes("旧版本仍保留") &&
      !toolMenuPanel.querySelector(".wa-menu-copy"),
    "工具操作浮窗应说明发布（覆盖）的版本影响，但工具 ID 与复制按钮不再放在浮窗里"
  );
  assert(
    /\.wa-card__main p\s*\{/.test(workspaceCss) &&
      !/(?:^|\})\s*\.wa-card p\s*\{/.test(workspaceCss),
    "工具卡正文段落样式应限定在卡片主信息区，不能覆盖操作浮窗标题等排版"
  );
  assert(
    /\.wa-more__panel \.wa-menu-title\s*\{/.test(workspaceCss) &&
      /\.wa-more__panel \.wa-menu-kicker\s*\{/.test(workspaceCss) &&
      /\.wa-more__panel \.wa-publish-form__error\s*\{/.test(workspaceCss),
    "操作浮窗标题、分组标签与错误提示的样式应优先于 .wa-panel p，确保工作台首页浮窗与作品页排版一致"
  );
  const toolCardForId = toolPublishToForm.closest(".wa-card");
  const toolCardForIdActions =
    toolCardForId && toolCardForId.querySelector(".wa-card__actions");
  const toolDataIdNote =
    toolCardForIdActions &&
    toolCardForIdActions.querySelector(".wa-card__id");
  const toolDataIdCopy =
    toolDataIdNote && toolDataIdNote.querySelector(".wa-menu-copy");
  assert(
    toolCardForId &&
      toolCardForIdActions &&
      toolDataIdNote &&
      toolDataIdCopy &&
      toolDataIdNote.parentElement === toolCardForIdActions &&
      toolDataIdNote.previousElementSibling ===
        toolCardForIdActions.querySelector(".wa-action-group") &&
      toolCardForIdActions.lastElementChild === toolDataIdNote &&
      toolDataIdCopy.getAttribute("data-wa-copy-text") === tool.id &&
      !toolDataIdNote.querySelector(".wa-menu-idlabel") &&
      !toolDataIdNote.textContent.includes("工具 ID") &&
      toolDataIdNote.textContent.includes("复制"),
    "工具卡片不应显示「工具 ID」标签，只保留缩写 ID 与复制按钮并在操作组下方右对齐"
  );
  assert(
    doc.querySelectorAll("#waToolList .wa-publish-form").length === 2,
    "每个自有工具的操作浮窗都应支持发布（覆盖）"
  );
  toolPublishToForm.closest("details.wa-more").open = true;
  toolDataIdCopy.click();
  await waitFor(
    () => clipboardText === tool.id,
    "点击工具卡片上的复制按钮应复制完整工具 ID"
  );
  toolPublishToInput.value = "";
  toolPublishToForm.dispatchEvent(
    new win.Event("submit", { bubbles: true, cancelable: true })
  );
  await waitFor(
    () =>
      !toolPublishToForm.querySelector(".wa-publish-form__error").hidden &&
      toolPublishToForm
        .querySelector(".wa-publish-form__error")
        .textContent.includes("请输入目标工具 ID"),
    "目标工具 ID 为空时应在字段旁显示错误而不是直接弹确认"
  );
  assert.strictEqual(
    toolPublishToInput.getAttribute("aria-invalid"),
    "true",
    "目标 ID 为空时输入框应标记 aria-invalid"
  );
  assert.strictEqual(
    doc.getElementById("waConfirmDialog").open,
    false,
    "目标 ID 为空时不应进入确认对话框"
  );
  toolPublishToInput.value = tool.id;
  toolPublishToForm.dispatchEvent(
    new win.Event("submit", { bubbles: true, cancelable: true })
  );
  await waitFor(
    () =>
      toolPublishToForm
        .querySelector(".wa-publish-form__error")
        .textContent.includes("不能与当前工具相同"),
    "目标工具不能是当前工具本身"
  );
  toolPublishToInput.value = emptyTool.id;
  toolPublishToForm.dispatchEvent(
    new win.Event("submit", { bubbles: true, cancelable: true })
  );
  await waitForConfirmDialog();
  assert.strictEqual(
    doc.getElementById("waConfirmTitle").textContent,
    "确认发布（覆盖）工具",
    "工具发布（覆盖）前应弹出工作台自己的确认对话框"
  );
  assert(
    doc.getElementById("waConfirmMessage").textContent.includes(emptyTool.name) &&
      doc
        .getElementById("waConfirmDetail")
        .textContent.includes("当前草稿与已发布版本") &&
      doc.getElementById("waConfirmDetail").textContent.includes(emptyTool.id),
    "工具发布（覆盖）确认应说明目标工具、目标 ID 与版本影响"
  );
  assert.strictEqual(
    doc.getElementById("waConfirmDetail").textContent.includes("预计消耗"),
    false,
    "发布（覆盖）不调用模型，确认中不应展示预计消耗"
  );
  clickConfirmCancel();
  await waitFor(
    () =>
      !doc.getElementById("waConfirmDialog").open &&
      toolPublishToButton.disabled === false &&
      toolPublishToButton.textContent === "发布（覆盖）",
    "取消后应关闭确认并恢复发布（覆盖）按钮"
  );
  await sleep(50);
  assert.strictEqual(
    toolPublishToCalls,
    0,
    "在发布（覆盖）确认里点取消不应发起写入"
  );
  toolPublishToForm.dispatchEvent(
    new win.Event("submit", { bubbles: true, cancelable: true })
  );
  await waitForConfirmDialog();
  clickConfirmAccept();
  await waitFor(
    () => toolPublishToCalls === 1,
    "确认后应调用 tools.publishTo"
  );
  assert.deepStrictEqual(
    lastToolPublishToParams,
    {
      toolId: tool.id,
      versionId: tool.draftVersionId,
      targetToolId: emptyTool.id,
      expectedTargetDraftVersionId: emptyTool.draftVersionId,
      expectedTargetPublishedVersionId: emptyTool.publishedVersionId,
    },
    "tools.publishTo 应带上源当前草稿版本和目标工具的两项版本指针"
  );
  assert(
    doc.getElementById("waToast").textContent.includes("发布（覆盖）"),
    "发布（覆盖）成功后应显示结果提示"
  );

  mockToolsPageSize = 1;
  doc.getElementById("waToolSearchBtn").click();
  await waitFor(
    () =>
      doc.getElementById("waToolSummary").textContent.includes(
        "已加载 1 个工具"
      ) &&
      doc.querySelectorAll("#waToolList .wa-card").length === 1,
    "工具列表首屏有下一页时应提示已加载数量"
  );
  assert.strictEqual(
    doc.getElementById("waToolPagination").hidden,
    false,
    "工具列表有下一页时应显示滚动加载提示"
  );
  assert(
    doc.querySelector('#waToolPagination [data-wa-load-more="tools"]') &&
      doc
        .getElementById("waToolPagination")
        .textContent.includes("向下滚动自动加载"),
    "工具分页区应提示向下滚动并保留按钮兜底"
  );
  win.dispatchEvent(new win.Event("scroll"));
  await waitFor(
    () =>
      doc.querySelectorAll("#waToolList .wa-card").length === 2 &&
      doc.getElementById("waToolList").textContent.includes(emptyTool.name) &&
      doc.getElementById("waToolSummary").textContent.includes("共 2 个工具"),
    "滚动到工具列表底部应触发下一页加载"
  );
  assert.strictEqual(
    doc.getElementById("waToolPagination").hidden,
    true,
    "工具列表加载完最后一页后应收起分页提示"
  );
  mockToolsPageSize = 50;

  const deleteEmptyToolButton = doc.querySelector(
    '#waToolList [data-wa-tool-delete="' + emptyTool.id + '"]'
  );
  assert(deleteEmptyToolButton, "工具卡应提供删除工具入口");
  const actionCallsBeforeToolConfirm = actionCalls;
  deleteEmptyToolButton.click();
  assert(
    doc.querySelector(".wa-delete-popover"),
    "点击删除工具时确认浮层应同步出现"
  );
  assert.strictEqual(
    actionCalls,
    actionCallsBeforeToolConfirm,
    "工具删除确认不应等待服务端 428 往返后才显示"
  );
  await waitForDeletePopover();
  assert.strictEqual(
    doc.querySelector(".wa-delete-popover__title").textContent,
    "确认删除工具",
    "删除工具前应弹出 el-popover 确认"
  );
  assert(
    doc.getElementById("waConfirmDialog").open === false,
    "删除确认不应再走通用的整页弹窗"
  );
  assert(
    doc.querySelector(".wa-delete-popover__message").textContent.includes(emptyTool.name) &&
      doc.querySelector(".wa-delete-popover__detail").textContent.includes(
        "已生成的作品仍会保留"
      ),
    "删除工具确认应说明删除对象与对作品的影响"
  );
  assert.strictEqual(
    doc.querySelector(".wa-delete-popover__detail").textContent.includes("预计消耗"),
    false,
    "删除工具不调用模型，确认中不应展示预计消耗"
  );
  clickDeletePopoverCancel();
  await waitFor(
    () => !doc.querySelector(".wa-delete-popover"),
    "取消后 el-popover 确认应关闭"
  );
  await sleep(50);
  assert.strictEqual(
    toolDeleteCalls,
    0,
    "在 el-popover 确认里点取消不应删除工具"
  );
  assert(
    doc.getElementById("waToolList").textContent.includes(emptyTool.name),
    "取消删除后工具仍应在列表中"
  );
  doc.querySelector(
    '#waToolList [data-wa-tool-delete="' + emptyTool.id + '"]'
  ).click();
  await waitForDeletePopover();
  clickDeletePopoverAccept();
  await waitFor(
    () =>
      toolDeleteCalls === 1 &&
      !doc.getElementById("waToolList").textContent.includes(emptyTool.name),
    "确认删除后工具应从列表移除"
  );
  assert(
    doc.getElementById("waToolSummary").textContent.includes("共 1 个工具"),
    "删除工具后结果计数应刷新"
  );
  assert.strictEqual(
    deletePopoverMounts,
    0,
    "删除确认不应每次打开都重新挂载 workspaceDeleteConfirm.vue / Element Plus"
  );

  win.location.hash = "#works";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () => doc.getElementById("waWorkList").textContent.includes("测试季度汇报"),
    "作品列表没有渲染"
  );
  assert.strictEqual(
    doc.getElementById("waWorkList").textContent.includes(workflowWork.title),
    false,
    "作品列表不应显示 aigcWorkflow 工具生成的作品"
  );
  const workGroups = doc.querySelectorAll("#waWorkList [data-wa-tool-group]");
  assert.strictEqual(workGroups.length, 2, "作品应按来源工具分成两张工具卡片");
  const groupA = doc.querySelector(
    '#waWorkList [data-wa-tool-group="' + tool.id + '"]'
  );
  const groupB = doc.querySelector(
    '#waWorkList [data-wa-tool-group="' + secondToolId + '"]'
  );
  assert(groupA && groupB, "应按 works.list 返回的 source.toolId 建立工具分组");
  assert(
    groupA.textContent.includes("季度汇报生成器") &&
      groupA.textContent.includes("测试季度汇报") &&
      groupA.textContent.includes("同工具第二份作品") &&
      groupA.textContent.includes("季度归档作品 1"),
    "同一工具的多份作品应列在同一张卡片内，并显示工具名称"
  );
  const workRowLayout = groupA.querySelector(".wa-work-row");
  const workRowDescription = workRowLayout.querySelector(
    ".wa-work-row__desc"
  );
  assert(
    workRowDescription &&
      workRowDescription.textContent === work.description &&
      workRowDescription.getAttribute("title") === work.description,
    "作品卡片简介应带悬停全文提示"
  );
  const workRowMeta = workRowLayout && workRowLayout.lastElementChild;
  assert(
    workRowLayout &&
      workRowMeta &&
      workRowMeta.classList.contains("wa-card__meta") &&
      workRowMeta.querySelector(".wa-card__updated").textContent ===
        "更新于 " + formatDateForTest(work.updatedAt) &&
      Array.from(workRowMeta.querySelectorAll(".wa-card__tag")).some(
        (tag) => tag.textContent === "季度"
      ) &&
      !workRowLayout.querySelector(".wa-work-row__meta") &&
      !workRowLayout.textContent.includes("html"),
    "作品卡片的更新时间和标签项应在卡片底部，且不显示原始类型字符串"
  );
  assert(
    workRowLayout &&
      workRowLayout.querySelector(
        ".wa-work-row__main .wa-work-row__title"
      ) &&
      workRowLayout.querySelector(
        ".wa-card__actions.wa-work-row__actions .wa-action-group"
      ),
    "作品列表每一项应为「主信息列 + 操作列」两列卡片"
  );
  assert(
    /\.wa-card p\.wa-card__desc\s*\{[^}]*-webkit-line-clamp:\s*2;/.test(
      workspaceCss
    ) &&
      /\.wa-work-row__desc\s*\{[^}]*-webkit-line-clamp:\s*2;/.test(
        workspaceCss
      ) &&
      /\.wa-mini-item__desc\s*\{[^}]*-webkit-line-clamp:\s*2;/.test(
        workspaceCss
      ),
    "工具与作品卡片的简介都应限制为两行并显示省略号"
  );
  assert(
    /\.wa-preview-wrap\s*\{[^}]*--wa-preview-height:\s*clamp\(520px,\s*68vh,\s*780px\);/.test(
      workspaceCss
    ) &&
      /\.wa-preview-wrap\.is-mobile\s*\{[^}]*--wa-preview-height:\s*clamp\(620px,\s*82vh,\s*840px\);/.test(
        workspaceCss
      ) &&
      /--wa-preview-display-height:\s*var\(--wa-preview-height\)/.test(
        workspaceCss
      ) &&
      /\.wa-preview-frame\s*\{[^}]*height:\s*var\(--wa-preview-height\);/.test(
        workspaceCss
      ),
    "作品与工具预览区域应使用统一加高后的桌面 / 移动端高度"
  );
  assert(
    groupA.textContent.includes("一份用于验证作品列表介绍展示的季度汇报。") &&
      groupA.textContent.includes("同工具第二份作品的介绍。"),
    "作品列表应显示作品的介绍信息（description / introduce）"
  );
  const groupHeader = groupA.querySelector(".wa-tool-group__head");
  const groupToggle = groupA.querySelector("button.wa-tool-group__toggle");
  const groupList = groupA.querySelector(".wa-work-list");
  assert(
    groupHeader &&
      groupHeader.textContent.includes("所属工具") &&
      groupHeader.textContent.includes("季度汇报生成器") &&
      !groupA.textContent.includes("ID " + tool.id) &&
      !groupA.querySelector(".wa-tool-id") &&
      !groupA.querySelector("a.wa-tool-group__open") &&
      !groupHeader.querySelector("a[href]") &&
      groupToggle &&
      groupToggle.textContent.includes("收起") &&
      groupToggle.getAttribute("aria-expanded") === "true" &&
      groupToggle.getAttribute("aria-controls") === groupList.id,
    "作品列表的工具分组应显示所属工具名称与作品数，不显示工具 ID / 打开工具链接，并提供展开收起按钮"
  );
  groupToggle.click();
  assert(
    groupToggle.getAttribute("aria-expanded") === "false" &&
      groupToggle.textContent.includes("展开") &&
      groupList.hidden === true &&
      groupA.classList.contains("wa-tool-group--collapsed"),
    "点击收起按钮应收起该工具的作品列表"
  );
  groupToggle.click();
  assert(
    groupToggle.getAttribute("aria-expanded") === "true" &&
      groupToggle.textContent.includes("收起") &&
      groupList.hidden === false &&
      !groupA.classList.contains("wa-tool-group--collapsed"),
    "再次点击展开按钮应恢复该工具的作品列表"
  );
  assert(
    doc.getElementById("waWorkSummary").textContent.includes("份作品"),
    "作品列表应显示作品与工具数量"
  );
  assert.strictEqual(
    groupA.querySelectorAll(".wa-work-row").length,
    12,
    "工具组已加载的作品应全部渲染，交由组内滚动容器浏览"
  );
  assert(
    groupA.classList.contains("wa-tool-group--fixed") &&
      groupA.querySelector(".wa-work-list"),
    "超过 3 个作品的工具组应使用内部滚动容器"
  );
  assert(
    !groupA.querySelector("[data-wa-more-works]") &&
      !groupB.classList.contains("wa-tool-group--fixed"),
    "没有下一页时不显示加载更多按钮；少量作品组不固定高度"
  );
  assert(
    groupB.textContent.includes("另一工具的作品") &&
      groupB.textContent.includes("未命名工具") &&
      !groupB.textContent.includes(secondToolId),
    "工具名缺失时也应按作品里的 source.toolId 独立成组，且不显示 ID 字符串"
  );
  assert(
    !groupB.querySelector(".wa-work-row__meta") &&
      !groupB.querySelector(".wa-work-row").textContent.includes("json"),
    "作品列表卡片不应显示 json 这样的 outputKind 类型字符串"
  );
  assert(
    !doc.querySelector(
      '#waWorkList [data-wa-tool-group="' + emptyTool.id + '"]'
    ) && !doc.getElementById("waWorkList").textContent.includes("还没有作品的工具"),
    "没有作品的工具不应出现在作品列表中"
  );
  assert(
    doc.body.textContent.includes("作品默认公开可访问"),
    "作品列表应提示默认公开可访问"
  );
  const privacyHint = doc.querySelector(".wa-privacy-hint");
  assert(
    privacyHint &&
      privacyHint.tagName === "DETAILS" &&
      privacyHint.open === false &&
      privacyHint.textContent.includes("不删除任何历史版本"),
    "可见性说明默认应收起，展开后仍能看到完整说明"
  );
  assert(
    groupA.querySelector(".wa-action-group") &&
      groupA.querySelector(".wa-action-group .wa-more"),
    "作品操作应按同一个组合按钮分组，并带更多菜单"
  );
  const expectedWorkHref =
    "/skill.html?id=" +
    tool.id +
    "&dataId=" +
    revisionId +
    "&dataView=true&solo=true";
  const workTitleLink = Array.from(
    doc.querySelectorAll("#waWorkList .wa-work-row__title a.wa-title-link")
  ).find(function (link) {
    return link.getAttribute("href") === expectedWorkHref;
  });
  assert(
    workTitleLink &&
      workTitleLink.textContent.includes("测试季度汇报") &&
      workTitleLink.getAttribute("target") === "_blank",
    "作品卡片标题应直接链接到对应作品页面"
  );
  const workMenu = doc
    .querySelector(
      '#waWorkList [data-wa-work-detail="' + workId + '"]'
    )
    .closest(".wa-work-row")
    .querySelector("details.wa-more");
  assert(
    workMenu &&
      workMenu.open === false &&
      !workMenu.querySelector(".wa-menu-link") &&
      !workMenu.textContent.includes("打开成品"),
    "作品操作浮窗不再提供打开成品按钮"
  );
  assert(
    workMenu
      .querySelector("summary")
      .getAttribute("aria-label")
      .includes("测试季度汇报"),
    "更多菜单的可访问名称应带上对应作品标题"
  );
  workMenu.open = true;
  doc.body.click();
  assert.strictEqual(
    workMenu.open,
    false,
    "点击菜单外部应收起更多菜单"
  );
  assert(
    groupA.textContent.includes("季度归档作品 10"),
    "组内滚动容器应包含本工具已加载的全部作品"
  );

  doc.getElementById("waWorkScope").value = "public";
  doc
    .getElementById("waWorkScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes("共 12 份作品") &&
      doc.getElementById("waWorkList").textContent.includes("同工具第二份作品"),
    "作品列表选择已公开后应只显示公开作品"
  );
  assert.strictEqual(
    doc.getElementById("waWorkList").textContent.includes("测试季度汇报"),
    false,
    "已公开筛选不应包含私有作品"
  );
  assert.strictEqual(
    lastWorksListParams.scope,
    "mine",
    "作品列表的已公开筛选也应限制在自己创建的作品中"
  );
  doc.getElementById("waWorkScope").value = "mine";
  doc
    .getElementById("waWorkScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes("共 13 份作品") &&
      doc.getElementById("waWorkList").textContent.includes("测试季度汇报") &&
      doc.getElementById("waWorkList").textContent.includes("同工具第二份作品"),
    "作品列表选择我的所有后应显示自己的全部作品"
  );
  assert.strictEqual(
    lastWorksListParams.scope,
    "mine",
    "作品列表的我的所有筛选应限制在自己创建的作品中"
  );
  doc.getElementById("waWorkScope").value = "private";
  doc
    .getElementById("waWorkScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes("共 1 份作品") &&
      doc.getElementById("waWorkList").textContent.includes("测试季度汇报"),
    "作品列表选择未公开后应只显示自己的未公开作品"
  );
  assert.strictEqual(
    doc.getElementById("waWorkList").textContent.includes("同工具第二份作品"),
    false,
    "未公开筛选不应包含公开作品"
  );
  assert.strictEqual(
    lastWorksListParams.scope,
    "mine",
    "作品列表的未公开筛选也不应请求其他人的作品"
  );
  // 回归：服务端按 scope:"mine" 返回全部自有作品，可见性在前端筛选。
  // 首屏 5 条全为公开作品（被筛掉）而不公开作品在后面的页里时，初次
  // 加载应自动续读后续页，不能先显示空态等用户点「加载更多」。
  putPrivateWorksLast = true;
  mockWorksPageSize = 5;
  const callsBeforePrivateAutoPaging = worksListCalls;
  doc
    .getElementById("waWorkScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes("共 1 份作品") &&
      doc.getElementById("waWorkList").textContent.includes("测试季度汇报"),
    "未公开筛选首屏无匹配时应自动继续读取后续页，而不是显示空态"
  );
  assert.strictEqual(
    doc.getElementById("waWorkList").textContent.includes("同工具第二份作品"),
    false,
    "自动翻页后的未公开筛选仍不应包含公开作品"
  );
  assert.strictEqual(
    doc.getElementById("waWorkPagination").hidden,
    true,
    "未公开筛选自动读到最后一页后应隐藏加载更多"
  );
  assert(
    worksListCalls - callsBeforePrivateAutoPaging >= 3,
    "未公开首屏筛选后应自动读取后续页，而不是等待点击加载更多"
  );
  putPrivateWorksLast = false;
  mockWorksPageSize = 50;
  doc.getElementById("waWorkScope").value = "mine";
  doc
    .getElementById("waWorkScope")
    .dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes("共 13 份作品") &&
      doc.getElementById("waWorkList").textContent.includes("测试季度汇报") &&
      doc.getElementById("waWorkList").textContent.includes("同工具第二份作品"),
    "作品列表切回我的所有后应恢复显示全部自有作品"
  );

  doc.querySelector("[data-wa-work-detail]").click();
  await waitFor(
    () => doc.getElementById("waDialog").open && doc.getElementById("waWorkPreview"),
    "作品详情没有打开"
  );
  assert(
    doc.getElementById("waDialogBody").textContent.includes("继续修改这份作品"),
    "作品详情应显示继续迭代入口"
  );
  const workSource = doc.querySelector("#waDialogBody .wa-work-source");
  assert(
    workSource &&
      workSource.textContent.includes("所属工具") &&
      workSource.textContent.includes("季度汇报生成器") &&
      !workSource.textContent.includes(tool.id) &&
      !workSource.querySelector(".wa-tool-id"),
    "作品详情的所属工具应显示工具名，不显示工具 ID"
  );
  assert(
    doc.querySelector(
      "#waDialogBody .wa-work-detail__side #waWorkReviseBtn"
    ) &&
      doc.querySelector(
        "#waDialogBody .wa-work-detail__preview #waWorkPreview"
      ),
    "作品详情应把预览与继续修改并排放置"
  );
  const previewFrame = doc.querySelector("#waWorkPreview iframe");
  assert(previewFrame, "作品详情应使用 iframe 预览作品链接");
  assert.strictEqual(
    previewFrame.getAttribute("src"),
    "/skill.html?id=" +
      tool.id +
      "&dataId=" +
      revisionId +
      "&dataView=true&solo=true",
    "作品预览 iframe 应加载所选版本的作品链接"
  );
  const previewSandbox = previewFrame.getAttribute("sandbox") || "";
  assert(
    previewSandbox.includes("allow-scripts") &&
      previewSandbox.includes("allow-same-origin"),
    "作品链接 iframe 应允许脚本运行以加载作品"
  );
  const workPreviewStage = previewFrame.parentElement;
  assert(
    workPreviewStage && workPreviewStage.classList.contains("wa-preview-stage"),
    "PC 端作品预览应放在独立的缩放舞台里"
  );
  Object.defineProperty(workPreviewStage, "clientWidth", {
    value: 720,
    configurable: true,
  });
  win.dispatchEvent(new win.Event("resize"));
  await waitFor(
    () =>
      workPreviewStage.style.getPropertyValue("--wa-preview-scale") === "0.5",
    "PC 端作品预览应固定按 1440px 视口宽度等比缩放"
  );
  const workDesktopMode = doc.querySelector(
    '#waDialogBody [data-wa-preview-mode="desktop"]'
  );
  const workMobileMode = doc.querySelector(
    '#waDialogBody [data-wa-preview-mode="mobile"]'
  );
  assert(
    workDesktopMode &&
      workMobileMode &&
      workDesktopMode.getAttribute("aria-pressed") === "true",
    "作品版本预览应提供 PC端和移动端两种模式"
  );
  workMobileMode.click();
  assert(
    doc.getElementById("waWorkPreview").classList.contains("is-mobile") &&
      workMobileMode.getAttribute("aria-pressed") === "true",
    "切换移动端后作品版本预览应进入移动端模式"
  );
  assert.strictEqual(
    previewFrame.getAttribute("data-wa-preview-reload"),
    "1",
    "切换预览模式时应刷新作品版本 iframe"
  );
  const reviseDraft = doc.getElementById("waWorkReviseRequest");
  reviseDraft.value = "标题改短，保留全部数据。";
  const revisionSelect = doc.getElementById("waWorkRevisionSelect");
  revisionSelect.value = olderRevisionId;
  revisionSelect.dispatchEvent(new win.Event("change", { bubbles: true }));
  await waitFor(
    () => doc.getElementById("waWorkGoCurrent"),
    "切到历史版本后应提供回到当前版本的入口"
  );
  assert(
    doc
      .querySelector("#waWorkPreview iframe")
      .getAttribute("src")
      .includes("dataId=" + olderRevisionId),
    "切换版本后 iframe 应加载所选版本的作品链接"
  );
  assert(
    doc.getElementById("waWorkPreview").classList.contains("is-mobile"),
    "切换版本后应保留移动端预览模式"
  );
  assert(
    !doc.getElementById("waWorkReviseRequest"),
    "历史版本不应允许直接改写当前作品"
  );
  doc.getElementById("waWorkGoCurrent").click();
  await waitFor(
    () => doc.getElementById("waWorkReviseRequest"),
    "回到当前版本后应恢复修改输入框"
  );
  assert(
    doc
      .querySelector("#waWorkPreview iframe")
      .getAttribute("src")
      .includes("dataId=" + revisionId),
    "回到当前版本后 iframe 应恢复当前版本的作品链接"
  );
  assert.strictEqual(
    doc.getElementById("waWorkReviseRequest").value,
    "标题改短，保留全部数据。",
    "在版本之间切换时不能丢失已经写下的修改要求"
  );
  doc
    .querySelector('#waDialogBody [data-wa-preview-mode="desktop"]')
    .click();
  assert(
    !doc.getElementById("waWorkPreview").classList.contains("is-mobile"),
    "切回 PC端后作品版本预览应恢复桌面宽度"
  );
  doc.getElementById("waDialogClose").click();

  const shareSelector =
    '#waWorkList [data-wa-work-share="' + workId + '"]';
  let toggle = doc.querySelector(shareSelector);
  assert(
    toggle &&
      toggle.getAttribute("role") === "switch" &&
      toggle.getAttribute("aria-checked") === "false" &&
      toggle.textContent.includes("仅自己可见") &&
      toggle.closest("details.wa-more") &&
      toggle.closest("details.wa-more").open === false,
    "私有作品的可见性开关应在默认收起的更多菜单中"
  );
  toggle.closest("details.wa-more").open = true;
  toggle.click();
  await waitForConfirmDialog();
  assert.strictEqual(
    doc.getElementById("waConfirmTitle").textContent,
    "确认修改可见性",
    "切换作品可见性前的确认应使用工作台自己的对话框"
  );
  assert(
    doc.getElementById("waConfirmMessage").textContent.includes("可见性"),
    "可见性确认应展示服务端 summary"
  );
  assert.strictEqual(
    doc.getElementById("waConfirmDetail").textContent.includes("预计消耗"),
    false,
    "修改可见性不调用模型，确认中不应展示预计消耗"
  );
  clickConfirmAccept();
  await waitFor(
    () => visibilityCalls >= 1 && workVisible === "public",
    "可见性开关没有调用 works.setVisibility(public)"
  );
  await waitFor(
    () => {
      toggle = doc.querySelector(shareSelector);
      return (
        toggle &&
        toggle.getAttribute("aria-checked") === "true" &&
        toggle.textContent.includes("公开可访问")
      );
    },
    "修改可见性后作品列表没有刷新为公开状态"
  );

  const workPublishToForm = doc.querySelector(
    '#waWorkList .wa-publish-form[data-wa-publish-source="' +
      workId +
      '"]'
  );
  assert(
    workPublishToForm &&
      workPublishToForm.getAttribute("data-wa-publish-form") === "work" &&
      workPublishToForm.getAttribute("data-wa-publish-version") ===
        revisionId &&
      workPublishToForm.closest("details.wa-more") &&
      workPublishToForm.closest("details.wa-more").open === false,
    "作品更多菜单应默认收起「发布（覆盖）」表单，并带上当前修订"
  );
  const workPublishToInput = workPublishToForm.querySelector(
    'input[name="targetId"]'
  );
  const workPublishToButton = workPublishToForm.querySelector(
    ".wa-publish-form__submit"
  );
  assert(
    workPublishToInput &&
      workPublishToInput.getAttribute("aria-label") === "目标作品 ID" &&
      workPublishToButton &&
      workPublishToButton.textContent === "发布（覆盖）",
    "作品操作浮窗应有目标作品 ID 输入框和「发布（覆盖）」按钮"
  );
  const workPublishRow = workPublishToButton.parentElement;
  assert(
    workPublishRow.classList.contains("wa-publish-form__row") &&
      workPublishRow.children.length === 2 &&
      workPublishRow.children[0] === workPublishToInput &&
      workPublishRow.children[1] === workPublishToButton,
    "作品目标 ID 输入与发布（覆盖）按钮应在同一行组合"
  );
  const workMenuPanel = workPublishToForm
    .closest("details.wa-more")
    .querySelector(".wa-more__panel");
  assert(
    workMenuPanel.getAttribute("role") === "group" &&
      workMenuPanel.getAttribute("aria-label").includes("测试季度汇报") &&
      workMenuPanel.querySelector(".wa-menu-header .wa-menu-kicker")
        .textContent === "作品操作 · cccccc…cccc" &&
      workMenuPanel.querySelector(".wa-menu-header .wa-menu-title")
        .textContent === "测试季度汇报" &&
      !workMenuPanel.querySelector(".wa-menu-copy") &&
      !workMenuPanel.querySelector(".wa-menu-link") &&
      !workMenuPanel.textContent.includes("打开成品"),
    "作品操作浮窗标题应带省略中段的当前修订 ID，且不再提供打开成品按钮与复制控件"
  );
  assert(
    !workMenuPanel
      .querySelector(".wa-menu-header .wa-menu-kicker")
      .textContent.includes(workId) &&
      !workMenuPanel
        .querySelector(".wa-menu-header .wa-menu-kicker")
        .textContent.includes(revisionId),
    "作品操作浮窗标题只显示省略中段的当前修订 ID，不显示完整 ID"
  );
  const workDataIdTrigger = doc.querySelector(
    '#waWorkList [data-wa-work-detail="' + workId + '"]'
  );
  const workDataIdRow =
    workDataIdTrigger && workDataIdTrigger.closest(".wa-work-row");
  const workDataIdActions =
    workDataIdRow && workDataIdRow.querySelector(".wa-work-row__actions");
  const workDataIdNote =
    workDataIdActions && workDataIdActions.querySelector(".wa-card__id");
  const workDataIdCopy =
    workDataIdNote && workDataIdNote.querySelector(".wa-menu-copy");
  assert(
    workDataIdRow &&
      workDataIdActions &&
      workDataIdNote &&
      workDataIdCopy &&
      workDataIdNote.parentElement === workDataIdActions &&
      workDataIdNote.previousElementSibling ===
        workDataIdActions.querySelector(".wa-action-group") &&
      workDataIdActions.lastElementChild === workDataIdNote &&
      workDataIdCopy.getAttribute("data-wa-copy-text") === revisionId &&
      !workDataIdNote.querySelector(".wa-menu-idlabel") &&
      !workDataIdNote.textContent.includes("作品ID") &&
      !workDataIdNote.textContent.includes("链接 dataId") &&
      workDataIdNote.textContent.includes("复制"),
    "作品卡片不应显示「作品ID（链接 dataId）」标签，只保留缩写 ID 与复制按钮并在操作组下方右对齐"
  );
  workDataIdCopy.click();
  await waitFor(
    () => clipboardText === revisionId,
    "点击作品卡片上的复制按钮应复制完整的当前修订 dataId"
  );
  assert(
    doc.querySelectorAll("#waWorkList .wa-publish-form").length > 0,
    "作品操作浮窗应支持发布（覆盖）"
  );
  workPublishToForm.closest("details.wa-more").open = true;
  workPublishToInput.value = "";
  workPublishToForm.dispatchEvent(
    new win.Event("submit", { bubbles: true, cancelable: true })
  );
  await waitFor(
    () =>
      !workPublishToForm.querySelector(".wa-publish-form__error").hidden &&
      workPublishToForm
        .querySelector(".wa-publish-form__error")
        .textContent.includes("请输入目标作品 ID"),
    "目标作品 ID 为空时应在字段旁显示错误"
  );
  assert.strictEqual(
    doc.getElementById("waConfirmDialog").open,
    false,
    "目标作品 ID 为空时不应进入确认对话框"
  );
  workPublishToInput.value = workSameTool.currentRevisionId;
  workPublishToForm.dispatchEvent(
    new win.Event("submit", { bubbles: true, cancelable: true })
  );
  await waitForConfirmDialog();
  assert.strictEqual(
    doc.getElementById("waConfirmTitle").textContent,
    "确认发布（覆盖）作品",
    "作品发布（覆盖）前应弹出工作台自己的确认对话框"
  );
  assert(
    doc
      .getElementById("waConfirmMessage")
      .textContent.includes(workSameTool.title) &&
      doc.getElementById("waConfirmDetail").textContent.includes(
        workSameTool.id
      ) &&
      doc.getElementById("waConfirmDetail").textContent.includes(
        workSameTool.currentRevisionId
      ) &&
      doc.getElementById("waConfirmDetail").textContent.includes("dataId") &&
      doc.getElementById("waConfirmDetail").textContent.includes("旧修订仍保留"),
    "作品发布（覆盖）确认应展示目标 Work ID、链接 dataId 与修订影响"
  );
  assert.strictEqual(
    doc.getElementById("waConfirmDetail").textContent.includes("预计消耗"),
    false,
    "发布（覆盖）不调用模型，确认中不应展示预计消耗"
  );
  clickConfirmCancel();
  await waitFor(
    () =>
      !doc.getElementById("waConfirmDialog").open &&
      workPublishToButton.disabled === false &&
      workPublishToButton.textContent === "发布（覆盖）",
    "取消后应关闭确认并恢复发布（覆盖）按钮"
  );
  await sleep(50);
  assert.strictEqual(
    workPublishToCalls,
    0,
    "在作品发布（覆盖）确认里点取消不应发起写入"
  );
  workPublishToForm.dispatchEvent(
    new win.Event("submit", { bubbles: true, cancelable: true })
  );
  await waitForConfirmDialog();
  clickConfirmAccept();
  await waitFor(
    () => workPublishToCalls === 1,
    "确认后应调用 works.publishTo"
  );
  assert.deepStrictEqual(
    lastWorkPublishToParams,
    {
      workId: workId,
      revisionId: revisionId,
      targetWorkId: workSameTool.id,
      expectedTargetRevisionId: workSameTool.currentRevisionId,
    },
    "works.publishTo 应带上源当前修订与目标作品当前修订"
  );
  assert(
    doc.getElementById("waToast").textContent.includes("发布（覆盖）"),
    "作品发布（覆盖）成功后应显示结果提示"
  );

  const deleteWorkButton = doc.querySelector(
    '#waWorkList [data-wa-work-delete="' + workSameTool.id + '"]'
  );
  assert(
    deleteWorkButton &&
      deleteWorkButton.closest("details.wa-more") &&
      deleteWorkButton.closest("details.wa-more").open === false,
    "作品更多菜单里应有默认收起的删除作品入口"
  );
  const actionCallsBeforeWorkConfirm = actionCalls;
  deleteWorkButton.click();
  assert(
    doc.querySelector(".wa-delete-popover"),
    "点击删除作品时确认浮层应同步出现"
  );
  assert.strictEqual(
    actionCalls,
    actionCallsBeforeWorkConfirm,
    "作品删除确认不应等待服务端 428 往返后才显示"
  );
  await waitForDeletePopover();
  assert.strictEqual(
    doc.querySelector(".wa-delete-popover__title").textContent,
    "确认删除作品",
    "删除作品前应弹出 el-popover 确认"
  );
  assert(
    doc.querySelector(".wa-delete-popover__message").textContent.includes(
      workSameTool.title
    ) &&
      doc.querySelector(".wa-delete-popover__detail").textContent.includes(
        "全部修订"
      ),
    "删除作品确认应说明删除对象与全部修订会被删除"
  );
  clickDeletePopoverCancel();
  await waitFor(
    () => !doc.querySelector(".wa-delete-popover"),
    "取消后 el-popover 确认应关闭"
  );
  await sleep(50);
  assert.strictEqual(
    workDeleteCalls,
    0,
    "在 el-popover 确认里点取消不应删除作品"
  );
  assert(
    doc.getElementById("waWorkList").textContent.includes(workSameTool.title),
    "取消删除后作品仍应在列表中"
  );
  doc.querySelector(
    '#waWorkList [data-wa-work-delete="' + workSameTool.id + '"]'
  ).click();
  await waitForDeletePopover();
  const otherWorkGroupBeforeDelete = doc.querySelector(
    '#waWorkList [data-wa-tool-group="' + secondToolId + '"]'
  );
  const workGroupListBeforeDelete = doc.querySelector(
    '#waWorkList [data-wa-tool-group="' + tool.id + '"] .wa-work-list'
  );
  workGroupListBeforeDelete.scrollTop = 46;
  const worksListCallsBeforeDelete = worksListCalls;
  const workGroupListCallsBeforeDelete = workGroupListCalls;
  clickDeletePopoverAccept();
  await waitFor(
    () =>
      workDeleteCalls === 1 &&
      !doc.getElementById("waWorkList").textContent.includes(workSameTool.title),
    "确认删除后作品应从列表移除"
  );
  assert(
    doc.getElementById("waWorkSummary").textContent.includes("份作品"),
    "删除作品后列表结果计数应刷新"
  );
  assert.strictEqual(
    worksListCalls - worksListCallsBeforeDelete,
    1,
    "删除作品后只应重新读取一次列表"
  );
  assert.strictEqual(
    workGroupListCalls - workGroupListCallsBeforeDelete,
    1,
    "删除作品后只应重新读取当前工具分组（works.list 带 toolId）"
  );
  assert.deepStrictEqual(
    lastWorksListParams,
    { scope: "mine", limit: 12, toolId: tool.id },
    "重新读取的分组应沿用原工具 ID 与已加载条数，且不带整页查询条件"
  );
  assert.strictEqual(
    doc.querySelector('#waWorkList [data-wa-tool-group="' + secondToolId + '"]'),
    otherWorkGroupBeforeDelete,
    "删除作品不应重建其他工具分组的 DOM 节点"
  );
  assert.strictEqual(
    doc.querySelectorAll(
      '#waWorkList [data-wa-tool-group="' +
        tool.id +
        '"] .wa-work-row'
    ).length,
    11,
    "当前工具分组应更新为删除后的作品数量"
  );
  assert.strictEqual(
    doc.querySelectorAll("#waWorkList [data-wa-tool-group]").length,
    2,
    "删除作品后应保持当前显示的工具分组数量"
  );
  assert.strictEqual(
    doc.querySelector(
      '#waWorkList [data-wa-tool-group="' + tool.id + '"] .wa-work-list'
    ).scrollTop,
    46,
    "删除作品后当前工具分组的内部滚动条应保持原位置"
  );

  win.location.hash = "#connect";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.getElementById("waApiKeyManager") &&
      doc.getElementById("waApiKeyManager").textContent.includes("家里的电脑"),
    "连接 AI 页没有读取 API Key 列表"
  );
  assert.strictEqual(
    apiKeyTokenHeader,
    "test-token",
    "API Key 管理请求应携带当前登录 token"
  );
  assert(
    doc
      .querySelector(".wa-install-steps")
      .textContent.includes("WorkBuddy") &&
      doc
        .querySelector(".wa-install-steps")
        .textContent.includes("~/.claude/skills/transweb-ai/"),
    "安装步骤应给出 WorkBuddy 与常见 Agent Skills 客户端的位置"
  );
  assert(
    doc.querySelector(".wa-demo__result-card") &&
      doc.querySelector(".wa-demo").textContent.includes(
        "用 transweb-ai 提炼“Q4 数据”生成幻灯片。"
      ) &&
      doc.querySelector(".wa-demo").textContent.includes("找到 PPT 工具") &&
      doc.querySelector(".wa-demo").textContent.includes("演示文稿") &&
      doc.querySelector(".wa-demo").textContent.includes("直接生成作品") &&
      doc.querySelector(".wa-demo").textContent.includes("2026 Q4 业务复盘"),
    "使用演示应从 Q4 数据请求开始，找到 PPT 工具并直接生成作品"
  );
  assert(
    doc.querySelector(".wa-demo__message--user") &&
      doc.querySelector(".wa-demo__message--assistant") &&
      doc.querySelectorAll(".wa-demo__avatar").length >= 2 &&
      doc.querySelector(".wa-demo__tool-tag") &&
      doc.querySelector(".wa-demo__composer") &&
      doc.querySelector(".wa-demo").textContent.includes("TransWeb 应用助手"),
    "使用演示应呈现为带双方消息、头像、工具标签与输入栏的聊天窗口"
  );
  assert(
    doc.querySelector(".wa-demo__linkline") &&
      doc
        .querySelector(".wa-demo__linkline")
        .textContent.includes("作品链接") &&
      doc.querySelector(".wa-demo__linkline").textContent.includes(
        "https://transweb.cn/skill.html?id=…"
      ) &&
      doc.querySelector(".wa-demo__open") &&
      doc.querySelector(".wa-demo__open").textContent.includes("打开"),
    "使用演示的结果应提供作品链接"
  );
  assert.strictEqual(
    doc.querySelector(".wa-demo__step--confirm"),
    null,
    "简化后的示例不应再保留中间确认阶段"
  );
  doc.querySelector(".wa-install-prompt [data-wa-copy-text]").click();
  await waitFor(
    () => clipboardText.includes("transweb-ai 技能可用"),
    "安装确认话术没有复制到剪贴板"
  );

  const apiKeyNameInput = doc.getElementById("waApiKeyName");
  apiKeyNameInput.value = "我的新设备";
  apiKeyNameInput.dispatchEvent(new win.Event("input", { bubbles: true }));
  doc
    .getElementById("waApiKeyForm")
    .dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
  await waitFor(
    () =>
      apiKeyCreateCalls === 1 &&
      doc.getElementById("waApiKeyReveal") &&
      doc
        .getElementById("waApiKeyReveal")
        .textContent.includes("ak_live_created_secret_0001") &&
      doc.getElementById("waApiKeyManager").textContent.includes("我的新设备"),
    "在准备 API Key 卡片里创建 Key 后没有展示一次性明文并刷新列表"
  );
  assert.deepStrictEqual(
    apiKeyCreateBody.scopes,
    ["doc:read", "ai:chat"],
    "创建 Key 应沿用登录条目的默认 scope"
  );
  assert(
    doc.getElementById("waApiKeyReveal").textContent.includes("仅显示一次"),
    "一次性 Key 应明确提示只显示一次"
  );
  doc
    .getElementById("waApiKeyReveal")
    .querySelector("[data-wa-api-key-copy]")
    .click();
  await waitFor(
    () => clipboardText === "ak_live_created_secret_0001",
    "创建后的 API Key 没有复制到剪贴板"
  );
  doc.querySelector("[data-wa-api-key-dismiss]").click();
  await waitFor(
    () => !doc.getElementById("waApiKeyReveal"),
    "「我已保存」没有关闭一次性明文提示"
  );

  doc.querySelector('[data-wa-api-key-copy="key_seed_1"]').click();
  await waitForConfirmDialog();
  assert.strictEqual(
    doc.getElementById("waConfirmTitle").textContent,
    "重新生成 API Key",
    "重新生成 API Key 前应弹出工作台自己的确认对话框"
  );
  assert(
    doc
      .getElementById("waConfirmMessage")
      .textContent.includes("明文仅在创建时显示一次"),
    "重新生成 API Key 的确认应说明明文只显示一次"
  );
  clickConfirmAccept();
  await waitFor(
    () =>
      apiKeyRotateCalls === 1 &&
      clipboardText === "ak_live_rotated_secret_0002" &&
      doc.getElementById("waApiKeyReveal") &&
      doc
        .getElementById("waApiKeyReveal")
        .textContent.includes("ak_live_rotated_secret_0002"),
    "无法再次查看明文的 Key 复制时应提示轮换并复制"
  );
  doc.querySelector("[data-wa-api-key-dismiss]").click();
  await waitFor(
    () => !doc.getElementById("waApiKeyReveal"),
    "轮换后的明文提示没有关闭"
  );

  doc.querySelector('[data-wa-api-key-revoke="key_seed_1"]').click();
  await waitForDeletePopover();
  assert.strictEqual(
    doc.querySelector(".wa-delete-popover__title").textContent,
    "确认删除 API Key",
    "删除 API Key 前应弹出 el-popover 确认"
  );
  assert(
    doc.querySelector(".wa-delete-popover__message").textContent.includes("家里的电脑"),
    "删除 API Key 的确认应带上 Key 名称"
  );
  clickDeletePopoverCancel();
  await waitFor(
    () => !doc.querySelector(".wa-delete-popover"),
    "取消后 el-popover 确认应关闭"
  );
  await sleep(50);
  assert.strictEqual(
    apiKeyRevokeCalls,
    0,
    "取消删除 API Key 不应发起删除请求"
  );
  doc.querySelector('[data-wa-api-key-revoke="key_seed_1"]').click();
  await waitForDeletePopover();
  clickDeletePopoverAccept();
  await waitFor(
    () =>
      apiKeyRevokeCalls === 1 &&
      !doc.getElementById("waApiKeyManager").textContent.includes("家里的电脑"),
    "删除 API Key 后列表没有刷新"
  );
  assert(
    doc.getElementById("waApiKeyManager").textContent.includes("我的新设备"),
    "删除一个 Key 不应影响其他 Key"
  );
  assert.strictEqual(
    doc.getElementById("waApiKeyManager").getAttribute("aria-busy"),
    "false",
    "API Key 管理加载完成后应清除忙碌态"
  );
  await sleep(400);
  assert(actionCalls >= 10, "应调用动作接口读取工作台数据");
  assert.strictEqual(
    invalidActionLimitCalls,
    0,
    "工作台动作请求的 limit 不应超过服务端允许的最大值 50"
  );

  // 工具页头部也要有与工作台一致的「新建工具」主按钮。
  win.location.hash = "#tools";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () => doc.querySelector('[data-wa-view="tools"] [data-wa-open-creator]'),
    "工具页头部应显示「新建工具」按钮"
  );
  const toolsHeaderCreatorButton = doc.querySelector(
    '[data-wa-view="tools"] .wa-page-head__actions [data-wa-open-creator]'
  );
  assert(
    toolsHeaderCreatorButton &&
      toolsHeaderCreatorButton.textContent.includes("新建工具") &&
      toolsHeaderCreatorButton.classList.contains("wa-btn--primary") &&
      toolsHeaderCreatorButton.classList.contains("wa-btn--cta") &&
      toolsHeaderCreatorButton.getAttribute("type") === "button",
    "工具页「新建工具」应使用与工作台一致的实心朱砂主按钮"
  );
  assert.strictEqual(
    toolsHeaderCreatorButton.getAttribute("aria-expanded"),
    null,
    "工具页的「新建工具」是跳转入口，不应带错误的展开状态"
  );
  toolsHeaderCreatorButton.click();
  assert.strictEqual(
    win.location.hash,
    "#create",
    "工具页「新建工具」应带上 #create 路由"
  );
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.querySelector('[data-wa-view="home"]').hidden === false &&
      doc.getElementById("waCreatorPanel").hidden === false,
    "工具页「新建工具」应切回首页并展开创建器"
  );
  doc.getElementById("waCreatorClose").click();

  forceEmptyTools = true;
  win.location.hash = "#tools";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.getElementById("waToolList").textContent.includes("还没有工具") &&
      doc.querySelector("#waToolList [data-wa-open-creator]"),
    "工具列表为空时应展示「新建工具」入口"
  );
  const emptyToolsCreatorButton = doc.querySelector(
    "#waToolList [data-wa-open-creator]"
  );
  emptyToolsCreatorButton.click();
  assert.strictEqual(
    win.location.hash,
    "#create",
    "工具空态的「新建工具」应带上 #create 路由"
  );
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.querySelector('[data-wa-view="home"]').hidden === false &&
      doc.getElementById("waCreatorPanel").hidden === false,
    "工具空态的「新建工具」应切回首页并展开创建器"
  );
  assert.strictEqual(
    doc.querySelector('[data-wa-view="tools"]').hidden,
    true,
    "点击后工具视图应让位给已展开创建器的首页视图"
  );
  assert.strictEqual(
    doc.getElementById("waOpenCreator").getAttribute("aria-expanded"),
    "true",
    "打开创建器后首页按钮的 aria-expanded 应为 true"
  );
  assert(creatorMounts >= 1, "创建器加载完成后应在首页可见");

  forceEmptyTools = false;
  mockWorksPageSize = 5;
  win.location.hash = "#works";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes(
        "已加载 5 份作品"
      ) &&
      doc.getElementById("waWorkPagination").hidden === false,
    "作品列表首屏有下一页时应显示已加载数量与滚动分页提示"
  );
  assert(
    doc.querySelector('#waWorkPagination [data-wa-load-more="works"]') &&
      doc
        .getElementById("waWorkPagination")
        .textContent.includes("向下滚动自动加载"),
    "作品分页区应提示向下滚动并保留按钮兜底"
  );
  let scrollGroupA = doc.querySelector(
    '#waWorkList [data-wa-tool-group="' + tool.id + '"]'
  );
  assert(
    scrollGroupA &&
      scrollGroupA.classList.contains("wa-tool-group--fixed") &&
      scrollGroupA.querySelectorAll(".wa-work-row").length === 5 &&
      scrollGroupA
        .querySelector(".wa-tool-group__hint")
        .textContent.includes("向下滚动加载本工具更多作品"),
    "作品分组应以内部滚动容器展示已加载作品并提示滚动加载"
  );
  let scrollGroupAList = scrollGroupA.querySelector(".wa-work-list");
  scrollGroupAList.dispatchEvent(new win.Event("scroll"));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes(
        "已加载 10 份作品"
      ) &&
      lastWorksListParams.toolId === tool.id &&
      !!lastWorksListParams.cursor,
    "组内滚动应带 toolId 与 cursor 单独加载该工具下的作品"
  );
  scrollGroupA = doc.querySelector(
    '#waWorkList [data-wa-tool-group="' + tool.id + '"]'
  );
  assert.strictEqual(
    scrollGroupA.querySelectorAll(".wa-work-row").length,
    10,
    "组内滚动应把该工具下一页作品合并进同一分组"
  );
  scrollGroupAList = scrollGroupA.querySelector(".wa-work-list");
  scrollGroupAList.dispatchEvent(new win.Event("scroll"));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes(
        "已加载 11 份作品"
      ) &&
      !doc.querySelector(
        '#waWorkList [data-wa-tool-group="' + tool.id + '"] [data-wa-more-works]'
      ),
    "组内滚动加载完该工具全部作品后应隐藏加载入口"
  );
  win.dispatchEvent(new win.Event("scroll"));
  await waitFor(
    () =>
      doc.getElementById("waWorkSummary").textContent.includes("共 12 份作品") &&
      doc.getElementById("waWorkPagination").hidden === true &&
      doc.querySelector(
        '#waWorkList [data-wa-tool-group="' + secondToolId + '"]'
      ),
    "分组列表容器滚动应继续加载下一批工具分组"
  );
  mockWorksPageSize = 50;

  includeSpareTools = true;
  mockToolsPageSize = 2;
  win.location.hash = "#tools";
  win.dispatchEvent(new win.Event("hashchange"));
  await waitFor(
    () =>
      doc.getElementById("waToolSummary").textContent.includes("已加载 2 个工具") &&
      doc.querySelectorAll("#waToolList .wa-card").length === 2,
    "工具列表首屏应加载到 2 个工具"
  );
  Object.defineProperty(win, "scrollY", {
    configurable: true,
    get: function () {
      return simulatedScrollY;
    },
  });
  Object.defineProperty(win, "pageYOffset", {
    configurable: true,
    get: function () {
      return simulatedScrollY;
    },
  });
  win.scrollTo = function (x, y) {
    simulatedScrollToCalls.push([x, y]);
    simulatedScrollY = y;
  };
  simulatedScrollY = 240;
  const spareToolCardBeforeDelete = doc.querySelector(
    '#waToolList [data-wa-tool-card="' + spareTools[0].id + '"]'
  );
  assert(
    spareToolCardBeforeDelete,
    "工具列表应渲染出用于补位的工具卡"
  );
  const toolDeleteCallsBeforeReplace = toolDeleteCalls;
  resetSimScrollOnToolsSearch = true;
  doc
    .querySelector(
      '#waToolList [data-wa-tool-delete="' + tool.id + '"]'
    )
    .click();
  await waitForDeletePopover();
  clickDeletePopoverAccept();
  await waitFor(
    () =>
      toolDeleteCalls === toolDeleteCallsBeforeReplace + 1 &&
      !doc.getElementById("waToolList").textContent.includes(tool.name) &&
      doc.getElementById("waToolList").textContent.includes(spareTools[0].name) &&
      doc.getElementById("waToolList").textContent.includes(spareTools[1].name) &&
      doc.querySelectorAll("#waToolList .wa-card").length === 2 &&
      simulatedScrollY === 240,
    "删除工具后应补入下一工具并保持当前显示数量与滚动位置"
  );
  assert.strictEqual(
    lastToolsSearchParams.limit,
    2,
    "删除工具后的局部刷新应按原已加载条数读取工具"
  );
  assert.strictEqual(
    doc.querySelector('#waToolList [data-wa-tool-card="' + spareTools[0].id + '"]'),
    spareToolCardBeforeDelete,
    "删除工具不应重建其他仍存在的工具卡节点"
  );
  assert.strictEqual(
    doc.getElementById("waToolSummary").textContent,
    "共 2 个工具",
    "删除工具补齐后工具数量与分页状态应正确"
  );
  assert(
    simulatedScrollToCalls.length > 0 &&
      simulatedScrollToCalls[simulatedScrollToCalls.length - 1][1] === 240,
    "删除工具后的局部刷新应恢复页面滚动位置"
  );
  mockToolsPageSize = 50;

  console.log(
    JSON.stringify(
      {
        ok: true,
        checks: [
          "bootWithUserSession",
          "workspaceHeaderHomeLinks",
          "homeGreetingAndProgressiveCreator",
          "homeRecentToolsAndWorks",
          "homeRecentWorksShowSourceToolNameAndId",
          "toolAndWorkSearchCombos",
          "visibilityScopeFilterOptions",
          "toolListAndDetail",
          "toolOpenPagePrimaryAction",
          "toolDebugAndEditTabs",
          "toolPagePreviewModes",
          "toolDebugResultPreviewOnly",
          "toolSecondaryMenu",
          "toolPublishSwitch",
          "toolPublishTo",
          "toolScrollPagination",
          "emptyToolsCreatesInHome",
          "deleteToolWithCustomConfirm",
          "toolAndWorkOpenSkillLinks",
          "worksGroupedByTool",
          "worksComeFromWorksListNotToolList",
          "worksSecondaryDisclosures",
          "workCardLimitAndInlineMoreWorks",
          "workListAndSandboxedPreview",
          "workDetailPreviewAndContinuationLayout",
          "workPreviewModesPCAndMobile",
          "workRevisionDraftRetained",
          "workVisibilitySwitch",
          "workPublishTo",
          "workScrollPagination",
          "deleteWorkWithCustomConfirm",
          "deleteWorkKeepsGroupCountAndScroll",
          "deleteToolKeepsListCountAndScroll",
          "customConfirmDialogForWriteActions",
          "connectApiKeyManagement",
          "customConfirmDialogForApiKeys",
          "connectInstallGuide",
          "connectGraphicDemo",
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
