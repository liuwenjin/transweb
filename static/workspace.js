(function () {
  "use strict";

  var VIEWS = new Set(["home", "tools", "works", "connect"]);
  // 首页与工作台共用同一个工具归属约束：appAgent=4140329349 且 appName=appGenerator。
  var TOOL_SCOPE_AGENT = "4140329349";
  var TOOL_SCOPE_APP_NAME = "appGenerator";
  var WORKS_CARD_LIMIT = 3;
  var publishTargetFormSeq = 0;
  var state = {
    user: null,
    view: "",
    home: null,
    toolDetail: null,
    workDetail: null,
    workGroupContext: null,
    toolNames: {},
    collapsedWorkGroups: Object.create(null),
    previewMode: "desktop",
    toastTimer: null,
    booting: false,
    requestSeq: { home: 0, tools: 0, works: 0 },
    apiKeys: [],
    apiKeysLoading: false,
    apiKeysError: "",
    apiKeyCreating: false,
    apiKeyName: "",
    apiKeyPlainMap: {},
    apiKeyReveal: null,
    apiKeyBusyId: "",
    apiKeyRequestSeq: 0,
    toolDeleteBusy: false,
    workDeleteBusy: false,
    toolsPage: null,
    worksPage: null,
  };
  var paginationScrollQueued = false;

  function $(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function text(value) {
    return value === undefined || value === null ? "" : String(value);
  }

  function isOwner(item) {
    return !!(
      state.user &&
      item &&
      String(item.ownerId) === String(state.user.folderName)
    );
  }

  function beginRequest(key) {
    state.requestSeq[key] = (state.requestSeq[key] || 0) + 1;
    return state.requestSeq[key];
  }

  function isLatestRequest(key, sequence) {
    return state.requestSeq[key] === sequence;
  }

  function setBusy(node, busy) {
    if (!node) return;
    if (busy) node.setAttribute("aria-busy", "true");
    else node.setAttribute("aria-busy", "false");
  }

  function retryMarkup(view) {
    return (
      '<div class="wa-empty wa-empty--action">' +
      "<span>读取失败，请检查网络后重试。</span>" +
      '<button class="wa-btn wa-btn--small" type="button" data-wa-retry-view="' +
      esc(view) +
      '">重试</button></div>'
    );
  }

  function shortId(value) {
    var id = text(value);
    return id.length > 12 ? id.slice(0, 6) + "…" + id.slice(-4) : id;
  }

  function formatDate(value) {
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  // 工作台里的「打开工具 / 打开作品」统一打开 Skill 页面：
  // 工具 → skill.html?id=<toolId>
  // 作品 → skill.html?id=<toolId>&dataId=<revisionId>&dataView=true&solo=true
  function skillPageUrl(toolId, dataId) {
    var url = "/skill.html?id=" + encodeURIComponent(text(toolId));
    if (dataId) {
      url +=
        "&dataId=" +
        encodeURIComponent(text(dataId)) +
        "&dataView=true&solo=true";
    }
    return url;
  }

  function isMineTool(tool) {
    if (!tool) return false;
    if (tool.ownership) return tool.ownership === "mine";
    return isOwner(tool);
  }

  function toolPageUrl(tool) {
    var url = skillPageUrl(tool && tool.id);
    // 作者自己从工作台打开工具页保持原页面；其他人通过 solo 独立页使用。
    if (!isMineTool(tool)) url += "&solo=true";
    return url;
  }

  function workPageUrl(work) {
    if (!work) return "/skill.html";
    return skillPageUrl(
      work.source && work.source.toolId,
      work.currentRevisionId
    );
  }

  function workToolName(item) {
    var source = (item && item.source) || {};
    var toolId = text(source.toolId).trim();
    var name = text(source.toolName).trim();
    if (!name && state.workGroupContext && state.workGroupContext.toolNames) {
      name = text(state.workGroupContext.toolNames[toolId]).trim();
    }
    if (!name && state.toolNames) name = text(state.toolNames[toolId]).trim();
    return name || (toolId ? "未命名工具" : "未关联工具");
  }

  function toolRefMarkup(item) {
    var source = (item && item.source) || {};
    var toolId = text(source.toolId).trim();
    if (!toolId) return "";
    return (
      '<span class="wa-tool-ref">' +
      '<a class="wa-tool-ref__name" href="' +
      esc(skillPageUrl(toolId)) +
      '" target="_blank" rel="noopener">' +
      esc(workToolName(item)) +
      "</a>" +
      "</span>"
    );
  }

  function openPageInNewTab(url) {
    if (!url) return;
    var link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function badge(label, tone) {
    return '<span class="wa-badge' + (tone ? " wa-badge--" + tone : "") + '">' + esc(label) + "</span>";
  }

  function actionGroup(content) {
    return '<div class="wa-action-group">' + content + "</div>";
  }

  function moreMenu(content, label) {
    return (
      '<details class="wa-more" name="wa-more-menu">' +
      '<summary class="wa-more__trigger" aria-label="更多操作' +
      (label ? "：" + esc(label) : "") +
      '" title="更多操作"><span aria-hidden="true">⋯</span></summary>' +
      '<div class="wa-more__panel" role="group" aria-label="操作' +
      (label ? "：" + esc(label) : "") +
      '">' +
      content +
      "</div></details>"
    );
  }

  function moreMenuAnchor(button) {
    var menu =
      button && typeof button.closest === "function"
        ? button.closest("details.wa-more")
        : null;
    var summary = menu ? menu.querySelector("summary") : null;
    return summary || button;
  }

  function visibilitySwitch(item) {
    var isPublic = item.visibility === "public";
    return (
      '<button class="wa-switch" type="button" role="switch" data-wa-work-share="' +
      esc(item.id) +
      '" aria-checked="' +
      (isPublic ? "true" : "false") +
      '" aria-label="作品可见性：' +
      esc(visibilityLabel(item.visibility)) +
      '，点击切换" title="开启后拿到链接的人都能打开；关闭后仅自己可见">' +
      '<span class="wa-switch__track" aria-hidden="true"><span class="wa-switch__thumb"></span></span>' +
      '<span class="wa-switch__label">' +
      esc(visibilityLabel(item.visibility)) +
      "</span></button>"
    );
  }

  function toolPublishSwitch(tool) {
    var published = !!tool.publishedVersionId;
    return (
      '<button class="wa-switch" type="button" role="switch" data-wa-tool-publish="' +
      esc(tool.id) +
      '" aria-checked="' +
      (published ? "true" : "false") +
      '" aria-label="工具发布状态：' +
      (published ? "已发布" : "未发布") +
      '，点击切换" title="已发布时默认运行该版本；取消发布不删除任何版本或作品">' +
      '<span class="wa-switch__track" aria-hidden="true"><span class="wa-switch__thumb"></span></span>' +
      '<span class="wa-switch__label">' +
      (published ? "已发布" : "未发布") +
      "</span></button>"
    );
  }

  function assetIdNote(label, id, modifier) {
    var fullId = text(id);
    return (
      '<div class="wa-menu-idrow' +
      (modifier ? " " + modifier : "") +
      '">' +
      '<button class="wa-menu-copy" type="button" data-wa-copy-text="' +
      esc(fullId) +
      '" aria-label="复制' +
      esc(label) +
      "：" +
      esc(fullId) +
      '" title="' +
      esc(fullId) +
      '"><code>' +
      esc(shortId(fullId)) +
      '</code><span class="wa-menu-copy__label">复制</span></button>' +
      "</div>"
    );
  }

  function menuHeader(kind, item) {
    var isWork = kind === "work";
    var title = isWork ? item.title : item.name;
    // 浮窗标题带上当前资产 ID 的缩略形式。作品沿用卡片上的「链接 dataId」
    // （当前修订 ID），没有修订 ID 时回退到稳定 Work ID。
    var assetId = isWork ? item.currentRevisionId || item.id : item.id;
    var kicker =
      (isWork ? "作品操作" : "工具操作") +
      (text(assetId) ? " · " + shortId(assetId) : "");
    return (
      '<header class="wa-menu-header">' +
      '<p class="wa-menu-kicker">' +
      esc(kicker) +
      "</p>" +
      '<p class="wa-menu-title">' +
      esc(title || (isWork ? "未命名作品" : "未命名工具")) +
      "</p></header>"
    );
  }

  function menuSection(kicker, content, modifier) {
    return (
      '<section class="wa-menu-section' +
      (modifier ? " " + modifier : "") +
      '">' +
      (kicker ? '<p class="wa-menu-kicker">' + esc(kicker) + "</p>" : "") +
      content +
      "</section>"
    );
  }

  // 「更多」浮窗里的发布（覆盖）入口：把当前版本发布到另一个已有 ID。
  // 点击按钮只负责提交目标 ID；真正的写入会先读取目标当前指针，再进入确认对话框。
  function publishTargetForm(kind, sourceId, versionId) {
    var isWork = kind === "work";
    var noun = isWork ? "作品" : "工具";
    var fieldId = "wa-publish-target-" + (publishTargetFormSeq += 1);
    var placeholder = isWork
      ? "粘贴作品链接里的 dataId"
      : "输入目标工具 ID";
    return (
      '<form class="wa-publish-form" data-wa-publish-form="' +
      (isWork ? "work" : "tool") +
      '" data-wa-publish-source="' +
      esc(sourceId) +
      '" data-wa-publish-version="' +
      esc(versionId || "") +
      '">' +
      '<label class="wa-publish-form__label" for="' +
      fieldId +
      '">目标' +
      noun +
      " ID" +
      "</label>" +
      '<div class="wa-publish-form__row">' +
      '<input class="wa-input wa-publish-form__input" id="' +
      fieldId +
      '" name="targetId" type="text" autocomplete="off" spellcheck="false" placeholder="' +
      esc(placeholder) +
      '" aria-label="目标' +
      noun +
      ' ID">' +
      '<button class="wa-publish-form__submit" type="submit">发布（覆盖）</button>' +
      "</div>" +
      '<p class="wa-publish-form__error" role="alert" hidden></p>' +
      "</form>"
    );
  }

  function workMenuContent(item, withSwitch) {
    var owner = isOwner(item);
    var content = menuHeader("work", item);
    var primary = "";
    if (owner && withSwitch) {
      primary +=
        '<div class="wa-menu-field">' +
        visibilitySwitch(item) +
        "</div>" +
        '<p class="wa-menu-hint">开启后拿到链接的人都能打开；关闭后仅自己可见。</p>';
    } else {
      primary +=
        '<p class="wa-menu-note">' +
        esc(visibilityLabel(item.visibility)) +
        "</p>";
    }
    primary +=
      '<p class="wa-menu-meta">' +
      esc(text(item.revisionCount)) +
      " 个版本</p>";
    content += menuSection("", primary);
    if (owner) {
      content += menuSection(
        "发布到其他作品",
        '<p class="wa-menu-hint">将当前版本发布（覆盖）到已有作品；可粘贴作品链接里的 dataId，目标旧修订仍保留。</p>' +
          publishTargetForm(
            "work",
            item.id,
            item.currentRevisionId || ""
          ),
        "wa-menu-section--publish"
      );
      content +=
        menuSection(
          "",
          '<button class="wa-menu-action wa-menu-action--danger" type="button" data-wa-work-delete="' +
            esc(item.id) +
            '" data-wa-work-title="' +
            esc(item.title) +
            '">删除作品</button>',
          "wa-menu-section--danger"
        );
    }
    return content;
  }

  function toolMenuContent(tool) {
    var content = menuHeader("tool", tool);
    content += menuSection(
      "",
      '<button class="wa-menu-action" type="button" data-wa-tool-detail="' +
        esc(tool.id) +
        '" data-wa-tool-action="edit">修改工具</button>' +
        '<div class="wa-menu-field">' +
        toolPublishSwitch(tool) +
        "</div>" +
        '<p class="wa-menu-hint">已发布时默认运行该版本；取消发布不会删除任何版本或作品。</p>'
    );
    content += menuSection(
      "发布到其他工具",
      '<p class="wa-menu-hint">将当前版本发布（覆盖）到已有工具；目标旧版本仍保留。</p>' +
        publishTargetForm(
          "tool",
          tool.id,
          tool.draftVersionId || tool.publishedVersionId || ""
        ),
      "wa-menu-section--publish"
    );
    content += menuSection(
      "",
      '<button class="wa-menu-action wa-menu-action--danger" type="button" data-wa-tool-delete="' +
        esc(tool.id) +
        '" data-wa-tool-label="' +
        esc(tool.name) +
        '">删除工具</button>',
      "wa-menu-section--danger"
    );
    return content;
  }

  function showToast(message, isError) {
    var node = $("waToast");
    if (!node) return;
    window.clearTimeout(state.toastTimer);
    node.textContent = message;
    node.classList.toggle("is-error", !!isError);
    node.hidden = false;
    state.toastTimer = window.setTimeout(function () {
      node.hidden = true;
    }, 5000);
  }

  function newKey() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID().replace(/-/g, "");
    }
    return "wa_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  function apiError(payload) {
    var error = new Error(
      (payload && payload.error && payload.error.message) || "操作失败。"
    );
    error.code = payload && payload.error && payload.error.code;
    error.details = payload && payload.error && payload.error.details;
    return error;
  }

  var confirmState = { active: null };

  function confirmationTitleForAction(action) {
    switch (action) {
      case "tools.createDraft":
        return "确认创建工具";
      case "tools.revise":
        return "确认修改工具";
      case "tools.publish":
        return "确认发布工具";
      case "tools.publishTo":
        return "确认发布（覆盖）工具";
      case "tools.unpublish":
        return "确认取消发布";
      case "tools.delete":
        return "确认删除工具";
      case "tools.run":
        return "确认运行工具";
      case "works.revise":
        return "确认修改作品";
      case "works.fork":
        return "确认新建作品副本";
      case "works.restore":
        return "确认恢复版本";
      case "works.publishTo":
        return "确认发布（覆盖）作品";
      case "works.setVisibility":
        return "确认修改可见性";
      case "works.delete":
        return "确认删除作品";
      default:
        return "确认操作";
    }
  }

  function actionMayConsumePoints(action) {
    return (
      action === "tools.createDraft" ||
      action === "tools.run" ||
      action === "tools.revise" ||
      action === "works.revise"
    );
  }

  function closeConfirmDialog(accepted) {
    var active = confirmState.active;
    if (!active) return;
    confirmState.active = null;
    var dialog = $("waConfirmDialog");
    if (dialog && dialog.open) dialog.close();
    if (typeof active.resolve === "function") active.resolve(!!accepted);
    var focusTarget = active.returnFocus;
    if (
      focusTarget &&
      focusTarget.isConnected &&
      typeof focusTarget.focus === "function"
    ) {
      try {
        focusTarget.focus({ preventScroll: true });
      } catch (error) {
        try {
          focusTarget.focus();
        } catch (ignored) {
          // 被移除或不可聚焦的触发点忽略即可。
        }
      }
    }
  }

  // 工作台自己的确认框：所有破坏性 / 计费动作都用它，不调用 window.confirm。
  function confirmDialog(options) {
    var opts = options || {};
    var dialog = $("waConfirmDialog");
    if (!dialog || typeof dialog.showModal !== "function") {
      console.warn("[workspace] 确认对话框不可用，已取消该操作。");
      return Promise.resolve(false);
    }
    if (confirmState.active) closeConfirmDialog(false);
    $("waConfirmTitle").textContent = opts.title || "确认操作";
    $("waConfirmMessage").textContent =
      opts.message || "确认继续这个操作吗？";
    var detailNode = $("waConfirmDetail");
    if (detailNode) {
      detailNode.textContent = opts.detail || "";
      detailNode.hidden = !opts.detail;
    }
    var accept = $("waConfirmAccept");
    var cancel = $("waConfirmCancel");
    if (accept) {
      accept.textContent = opts.confirmLabel || "确认";
      accept.disabled = false;
      accept.classList.toggle("wa-btn--danger", opts.danger === true);
      accept.classList.toggle("wa-btn--primary", opts.danger !== true);
    }
    if (cancel) cancel.textContent = opts.cancelLabel || "取消";
    var returnFocus = document.activeElement;
    return new Promise(function (resolve) {
      confirmState.active = { resolve: resolve, returnFocus: returnFocus };
      if (!dialog.open) dialog.showModal();
      try {
        (opts.danger ? cancel : accept || cancel).focus();
      } catch (error) {
        // 老浏览器 / 测试 DOM 无法聚焦时忽略即可。
      }
    });
  }

  var deletePopoverState = { active: null };

  function closeDeletePopover(accepted) {
    var active = deletePopoverState.active;
    if (!active) return;
    deletePopoverState.active = null;
    document.removeEventListener("keydown", active.onKeydown, true);
    document.removeEventListener("pointerdown", active.onPointerDown, true);
    document.removeEventListener("mousedown", active.onPointerDown, true);
    window.removeEventListener("resize", active.reposition);
    window.removeEventListener("scroll", active.reposition, true);
    var host = active.host;
    if (host && host.parentNode) host.parentNode.removeChild(host);
    if (typeof active.resolve === "function") active.resolve(!!accepted);
    var focusTarget = active.returnFocus;
    if (
      focusTarget &&
      focusTarget.isConnected &&
      typeof focusTarget.focus === "function"
    ) {
      try {
        focusTarget.focus({ preventScroll: true });
      } catch (error) {
        // 触发点被列表刷新移除时忽略焦点恢复。
      }
    }
  }

  function positionDeletePopover(active) {
    if (!active || !active.panel || !active.panel.isConnected) return;
    var anchor = active.anchorEl;
    if (!anchor || typeof anchor.getBoundingClientRect !== "function") return;
    var rect = anchor.getBoundingClientRect();
    var viewportWidth =
      window.innerWidth || document.documentElement.clientWidth || 0;
    var viewportHeight =
      window.innerHeight || document.documentElement.clientHeight || 0;
    if (!viewportWidth || !viewportHeight) return;
    var gutter = 12;
    var box = active.panel.getBoundingClientRect();
    var width = Math.min(
      box.width || 360,
      Math.max(0, viewportWidth - gutter * 2)
    );
    var left = Math.min(
      Math.max(gutter, rect.right - width),
      Math.max(gutter, viewportWidth - gutter - width)
    );
    var height = box.height || active.panel.offsetHeight || 0;
    var top = rect.bottom + 8;
    if (height && top + height > viewportHeight - gutter) {
      var above = rect.top - 8 - height;
      top =
        above >= gutter
          ? above
          : Math.max(gutter, viewportHeight - gutter - height);
    }
    active.panel.style.left = left + "px";
    active.panel.style.top = Math.max(gutter, top) + "px";
  }

  function appendPopoverText(parent, tagName, className, value) {
    var node = document.createElement(tagName);
    node.className = className;
    node.textContent = value;
    parent.appendChild(node);
    return node;
  }

  function buildDeletePopover(opts) {
    var panel = document.createElement("div");
    panel.className = "wa-delete-popover-panel";
    var box = document.createElement("div");
    box.className = "wa-delete-popover";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "false");
    box.setAttribute("aria-label", opts.title || "确认删除");
    appendPopoverText(
      box,
      "p",
      "wa-delete-popover__eyebrow",
      "CONFIRM"
    );
    appendPopoverText(
      box,
      "h2",
      "wa-delete-popover__title",
      opts.title || "确认删除"
    );
    appendPopoverText(
      box,
      "p",
      "wa-delete-popover__message",
      opts.message || ""
    );
    if (opts.detail) {
      appendPopoverText(
        box,
        "p",
        "wa-delete-popover__detail",
        opts.detail
      );
    }
    var actions = document.createElement("div");
    actions.className = "wa-delete-popover__actions";
    var cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className =
      "wa-delete-popover__cancel wa-btn wa-btn--small";
    cancelButton.textContent = opts.cancelLabel || "取消";
    var acceptButton = document.createElement("button");
    acceptButton.type = "button";
    acceptButton.className =
      "wa-delete-popover__accept wa-btn wa-btn--small wa-btn--danger";
    acceptButton.textContent = opts.confirmLabel || "删除";
    actions.appendChild(cancelButton);
    actions.appendChild(acceptButton);
    box.appendChild(actions);
    panel.appendChild(box);
    return {
      panel: panel,
      cancelButton: cancelButton,
      acceptButton: acceptButton,
    };
  }

  // 删除类操作的气泡确认直接使用轻量 DOM 渲染并挂到 body；不再为每次
  // 打开重新拉取、编译 workspaceDeleteConfirm.vue 并挂载整套 Vue + Element Plus。
  function showDeletePopover(anchorEl, options) {
    var opts = options || {};
    if (!anchorEl) {
      return confirmDialog(opts);
    }
    if (deletePopoverState.active) closeDeletePopover(false);
    var built = buildDeletePopover(opts);
    var panel = built.panel;
    var host = panel;
    return new Promise(function (resolve) {
      var active = {
        host: host,
        panel: panel,
        anchorEl: anchorEl,
        resolve: resolve,
        returnFocus: anchorEl,
        onKeydown: function (event) {
          if (event.key !== "Escape") return;
          event.preventDefault();
          closeDeletePopover(false);
        },
        onPointerDown: function (event) {
          if (!event || !event.target) return;
          if (panel.contains(event.target)) return;
          closeDeletePopover(false);
        },
        reposition: function () {
          positionDeletePopover(active);
        },
      };
      deletePopoverState.active = active;
      document.addEventListener("keydown", active.onKeydown, true);
      document.addEventListener("pointerdown", active.onPointerDown, true);
      document.addEventListener("mousedown", active.onPointerDown, true);
      window.addEventListener("resize", active.reposition);
      window.addEventListener("scroll", active.reposition, true);
      built.cancelButton.addEventListener("click", function () {
        closeDeletePopover(false);
      });
      built.acceptButton.addEventListener("click", function () {
        closeDeletePopover(true);
      });
      document.body.appendChild(panel);
      positionDeletePopover(active);
      try {
        built.cancelButton.focus({ preventScroll: true });
      } catch (error) {
        // 自动聚焦失败不影响确认框显示。
      }
    });
  }

  async function sendAction(action, params, options) {
    var opts = options || {};
    var headers = { "Content-Type": "application/json" };
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    if (opts.confirmationToken) {
      headers["Confirmation-Token"] = opts.confirmationToken;
    }
    var response;
    try {
      response = await fetch("/appAssistant/v1/actions", {
        method: "POST",
        credentials: "same-origin",
        headers: headers,
        body: JSON.stringify({ action: action, params: params }),
      });
    } catch (cause) {
      throw new Error("无法连接 TransWeb 服务，请检查网络后重试。");
    }
    var payload;
    try {
      payload = await response.json();
    } catch (cause) {
      throw new Error("服务返回了无法解析的响应（HTTP " + response.status + "）。");
    }
    if (!payload || typeof payload !== "object") {
      throw new Error("服务返回结构不正确。");
    }
    return payload;
  }

  // 调试工具需要边生成边看到推理文本：同一动作接口加
  // X-AppAssistant-Stream 头后，服务端以 SSE 逐条发送 prompt / reasoning，
  // 最后发送 result；确认、鉴权等前置错误仍走普通 JSON 响应。
  async function sendActionStreaming(action, params, options) {
    var opts = options || {};
    var headers = {
      "Content-Type": "application/json",
      "Accept": "text/event-stream",
      "X-AppAssistant-Stream": "1",
    };
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    if (opts.confirmationToken) {
      headers["Confirmation-Token"] = opts.confirmationToken;
    }
    var response;
    try {
      response = await fetch("/appAssistant/v1/actions", {
        method: "POST",
        credentials: "same-origin",
        headers: headers,
        body: JSON.stringify({ action: action, params: params }),
      });
    } catch (cause) {
      throw new Error("无法连接 TransWeb 服务，请检查网络后重试。");
    }
    var contentType = "";
    try {
      if (response.headers && typeof response.headers.get === "function") {
        contentType = String(response.headers.get("content-type") || "");
      }
    } catch (cause) {
      contentType = "";
    }
    if (contentType.toLowerCase().indexOf("text/event-stream") < 0) {
      var payload;
      try {
        payload = await response.json();
      } catch (cause) {
        throw new Error(
          "服务返回了无法解析的响应（HTTP " + response.status + "）。"
        );
      }
      if (!payload || typeof payload !== "object") {
        throw new Error("服务返回结构不正确。");
      }
      return payload;
    }
    if (!response.body || typeof response.body.getReader !== "function") {
      throw new Error("当前浏览器不支持流式读取调试结果。");
    }

    var reader = response.body.getReader();
    var Decoder =
      typeof window.TextDecoder === "function"
        ? window.TextDecoder
        : TextDecoder;
    var decoder = new Decoder();
    var buffer = "";
    var finalPayload = null;
    var streamErrorPayload = null;

    function handleStreamEvent(event) {
      if (!event || typeof event !== "object") return;
      if (
        event.type === "prompt" ||
        event.type === "reasoning" ||
        event.type === "content"
      ) {
        if (typeof opts.onProgress === "function") opts.onProgress(event);
        return;
      }
      if (event.type === "result") {
        finalPayload = {
          ok: event.ok !== false,
          data: event.data,
          meta: event.meta,
        };
        return;
      }
      if (event.type === "error") {
        streamErrorPayload = {
          ok: false,
          error: event.error,
          meta: event.meta,
        };
      }
    }

    function handleStreamBlock(block) {
      var dataLines = [];
      var lines = block.split("\n");
      for (var i = 0; i < lines.length; i += 1) {
        if (lines[i].indexOf("data:") === 0) {
          dataLines.push(lines[i].slice(5).trim());
        }
      }
      if (!dataLines.length) return;
      var raw = dataLines.join("\n");
      if (raw === "[DONE]") return;
      var event;
      try {
        event = JSON.parse(raw);
      } catch (cause) {
        return;
      }
      handleStreamEvent(event);
    }

    try {
      for (;;) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        var boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          var block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleStreamBlock(block);
          boundary = buffer.indexOf("\n\n");
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleStreamBlock(buffer);
    } finally {
      try {
        reader.releaseLock();
      } catch (cause) {
        // 忽略释放失败。
      }
    }

    if (streamErrorPayload) return streamErrorPayload;
    if (!finalPayload) throw new Error("服务返回的流式响应不完整。");
    return finalPayload;
  }

  async function runAction(action, params, options) {
    var opts = options || {};
    var idempotencyKey = opts.write ? newKey() : "";
    var requestOptions = idempotencyKey
      ? { idempotencyKey: idempotencyKey }
      : {};
    if (opts.stream) requestOptions.onProgress = opts.onProgress;
    var send = function () {
      return opts.stream
        ? sendActionStreaming(action, params, requestOptions)
        : sendAction(action, params, requestOptions);
    };
    var payload = await send();
    if (
      payload.ok !== true &&
      payload.error &&
      payload.error.code === "CONFIRMATION_REQUIRED" &&
      opts.autoConfirm !== false
    ) {
      var confirmation =
        payload.error.details && payload.error.details.confirmation;
      if (!confirmation || !confirmation.token) {
        throw apiError(payload);
      }
      var cost =
        confirmation.estimatedPoints === null ||
        confirmation.estimatedPoints === undefined
          ? "按模型实际用量计算"
          : confirmation.estimatedPoints + " 积分";
      var confirmText = confirmation.summary || "该操作需要确认。";
      var isDeleteAction =
        action === "tools.delete" || action === "works.delete";
      var confirmLabel =
        opts.confirmLabel ||
        (isDeleteAction ? "确认删除" : "确认执行");
      var message = opts.confirmMessage || confirmText;
      var detailParts = [];
      if (opts.confirmMessage && confirmText !== opts.confirmMessage) {
        detailParts.push(confirmText);
      }
      if (opts.confirmDetail) detailParts.push(opts.confirmDetail);
      // 只有调用模型的动作才展示"预计消耗"；发布、可见性、删除等不产生积分。
      if (actionMayConsumePoints(action)) {
        detailParts.push("预计消耗：" + cost);
      }
      detailParts.push("只有点击「" + confirmLabel + "」后才会执行。");
      var confirmOptions = {
        title: opts.confirmTitle || confirmationTitleForAction(action),
        message: message,
        detail: detailParts.join("\n"),
        confirmLabel: confirmLabel,
        danger: opts.danger === true || isDeleteAction,
      };
      var accepted =
        typeof opts.confirmWith === "function"
          ? await opts.confirmWith(confirmOptions)
          : await confirmDialog(confirmOptions);
      if (!accepted) {
        var cancelled = new Error("已取消操作。");
        cancelled.code = "CANCELLED";
        throw cancelled;
      }
      requestOptions.confirmationToken = confirmation.token;
      payload = await send();
    }
    if (payload.ok !== true) throw apiError(payload);
    return payload.data;
  }

  function handleError(error) {
    if (!error) return;
    if (error.code === "CANCELLED") return;
    if (error.code === "UNAUTHENTICATED") {
      showLoginGate("登录已失效，请重新登录后刷新工作台。");
      return;
    }
    showToast(error.message || "操作失败，请稍后重试。", true);
  }

  function resetApiKeyState() {
    state.apiKeyRequestSeq += 1;
    state.apiKeys = [];
    state.apiKeysLoading = false;
    state.apiKeysError = "";
    state.apiKeyCreating = false;
    state.apiKeyName = "";
    state.apiKeyPlainMap = {};
    state.apiKeyReveal = null;
    state.apiKeyBusyId = "";
    renderApiKeyManager();
  }

  function apiKeyToken() {
    try {
      return window.localStorage.getItem("transweb-token") || "";
    } catch (error) {
      return "";
    }
  }

  function apiKeyEndpoint(path) {
    var prefix =
      window.webCpu && typeof window.webCpu.documentPrefix === "string"
        ? window.webCpu.documentPrefix
        : "";
    if (!prefix) return path;
    return prefix.replace(/\/+$/, "") + path;
  }

  async function apiKeyRequest(path, options) {
    var opts = options || {};
    var response;
    try {
      response = await fetch(apiKeyEndpoint(path), {
        method: opts.method || "GET",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "transweb-token": apiKeyToken(),
        },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
    } catch (cause) {
      throw new Error("无法连接 TransWeb 服务，请检查网络后重试。");
    }
    var payload;
    try {
      payload = await response.json();
    } catch (cause) {
      throw new Error(
        "服务返回了无法解析的响应（HTTP " + response.status + "）。"
      );
    }
    if (
      response.ok === false ||
      (response.status && (response.status < 200 || response.status >= 300)) ||
      !payload ||
      payload.ret !== 0
    ) {
      var error = new Error(
        (payload && payload.message) || "操作失败，请稍后重试。"
      );
      if (
        response.status === 401 ||
        (payload && /仅支持账号登录/.test(payload.message || ""))
      ) {
        error.code = "UNAUTHENTICATED";
      }
      throw error;
    }
    return payload.data;
  }

  function fallbackCopyText(value) {
    var input = document.createElement("textarea");
    input.value = value;
    input.readOnly = true;
    input.style.position = "fixed";
    input.style.left = "-999px";
    input.style.top = "10px";
    document.body.appendChild(input);
    input.select();
    input.setSelectionRange(0, input.value.length);
    var copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    document.body.removeChild(input);
    return copied;
  }

  async function copyPlainText(value) {
    if (
      window.isSecureContext &&
      window.navigator &&
      window.navigator.clipboard &&
      typeof window.navigator.clipboard.writeText === "function"
    ) {
      try {
        await window.navigator.clipboard.writeText(value);
        return true;
      } catch (error) {
        // 非 HTTPS 或权限被拒绝时回退到 execCommand。
      }
    }
    return fallbackCopyText(value);
  }

  function findApiKey(keyId) {
    for (var i = 0; i < state.apiKeys.length; i += 1) {
      if (state.apiKeys[i] && state.apiKeys[i].keyId === keyId) {
        return state.apiKeys[i];
      }
    }
    return { keyId: keyId, name: "API Key" };
  }

  function apiKeyRowHtml(key) {
    var busy = state.apiKeyBusyId === key.keyId;
    var name = text(key.name) || "未命名 Key";
    return (
      '<div class="wa-key-row">' +
      '<div class="wa-key-row__info">' +
      '<strong class="wa-key-row__name">' +
      esc(name) +
      "</strong>" +
      '<span class="wa-key-row__meta"><code>' +
      esc(key.maskedKey || "ak_live_…") +
      "</code><span>创建于 " +
      esc(formatDate(key.createdAt)) +
      "</span></span>" +
      "</div>" +
      '<div class="wa-key-row__actions">' +
      '<button class="wa-key-action" type="button" data-wa-api-key-copy="' +
      esc(key.keyId) +
      '" aria-label="复制 API Key：' +
      esc(name) +
      '"' +
      (busy ? " disabled" : "") +
      ">复制</button>" +
      '<button class="wa-key-action wa-key-row__delete" type="button" data-wa-api-key-revoke="' +
      esc(key.keyId) +
      '" aria-label="删除 API Key：' +
      esc(name) +
      '"' +
      (busy ? " disabled" : "") +
      ">删除</button>" +
      "</div></div>"
    );
  }

  function renderApiKeyManager() {
    var host = $("waApiKeyManager");
    if (!host) return;
    var html = "";
    if (state.apiKeyReveal) {
      html +=
        '<div class="wa-key-reveal" id="waApiKeyReveal" role="status" tabindex="-1">' +
        '<div class="wa-key-reveal__head"><strong>API Key 创建成功</strong><span>仅显示一次</span></div>' +
        '<code class="wa-key-reveal__value">' +
        esc(state.apiKeyReveal.apiKey) +
        "</code>" +
        '<div class="wa-key-reveal__actions">' +
        '<button class="wa-btn wa-btn--small wa-btn--primary" type="button" data-wa-api-key-copy="' +
        esc(state.apiKeyReveal.keyId) +
        '">复制 API Key</button>' +
        '<button class="wa-link-button wa-key-action" type="button" data-wa-api-key-dismiss>我已保存</button>' +
        "</div>" +
        '<p class="wa-key-reveal__hint">请立即保存到安全位置。关闭后无法再次查看明文；需要再次复制时会提示重新生成并让旧 Key 失效。</p>' +
        "</div>";
    }
    html +=
      '<form class="wa-key-form" id="waApiKeyForm">' +
      '<label class="wa-label" for="waApiKeyName">新建 API Key</label>' +
      '<div class="wa-key-form__row">' +
      '<input class="wa-input" id="waApiKeyName" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="例如：家里的电脑" value="' +
      esc(state.apiKeyName) +
      '"' +
      (state.apiKeyCreating ? " disabled" : "") +
      ">" +
      '<button class="wa-btn wa-btn--primary" id="waApiKeyCreateBtn" type="submit"' +
      (state.apiKeyCreating ? " disabled" : "") +
      ">" +
      (state.apiKeyCreating ? "创建中…" : "创建 Key") +
      "</button>" +
      "</div>" +
      '<p class="wa-key-form__hint">名称只用于区分设备或客户端；建议为 transweb-ai 单独创建一个 Key。</p>' +
      "</form>";
    html +=
      '<div class="wa-key-list-head"><h3>已有 Key</h3>' +
      '<button class="wa-text-link wa-link-button" type="button" data-wa-api-key-refresh' +
      (state.apiKeysLoading ? " disabled" : "") +
      ">" +
      (state.apiKeysLoading ? "刷新中…" : "刷新") +
      "</button></div>";
    if (state.apiKeysError) {
      html +=
        '<div class="wa-key-error" role="alert">' +
        esc(state.apiKeysError) +
        ' <button class="wa-link-button wa-key-action" type="button" data-wa-api-key-refresh>重试</button></div>';
    }
    if (state.apiKeysLoading && !state.apiKeys.length) {
      html += '<div class="wa-empty">正在读取 API Key…</div>';
    } else if (!state.apiKeys.length && !state.apiKeysError) {
      html +=
        '<div class="wa-empty">还没有 API Key。填写上面的名称并创建第一个。</div>';
    } else if (state.apiKeys.length) {
      html +=
        '<div class="wa-key-list" aria-busy="' +
        (state.apiKeysLoading ? "true" : "false") +
        '">' +
        state.apiKeys.map(apiKeyRowHtml).join("") +
        "</div>";
    }
    host.innerHTML = html;
    host.setAttribute(
      "aria-busy",
      state.apiKeysLoading || state.apiKeyCreating ? "true" : "false"
    );
  }

  async function loadApiKeys() {
    if (!state.user) return;
    state.apiKeyRequestSeq += 1;
    var sequence = state.apiKeyRequestSeq;
    state.apiKeysLoading = true;
    state.apiKeysError = "";
    renderApiKeyManager();
    try {
      var data = await apiKeyRequest("/apiKey/listApiKeys");
      if (state.apiKeyRequestSeq !== sequence) return;
      state.apiKeys = Array.isArray(data) ? data : [];
    } catch (error) {
      if (state.apiKeyRequestSeq !== sequence) return;
      if (error.code === "UNAUTHENTICATED") {
        handleError(error);
        return;
      }
      state.apiKeysError = error.message || "读取 API Key 失败。";
    } finally {
      if (state.apiKeyRequestSeq === sequence) {
        state.apiKeysLoading = false;
        renderApiKeyManager();
      }
    }
  }

  async function createApiKey() {
    if (state.apiKeyCreating) return;
    var input = $("waApiKeyName");
    var name = (input ? input.value : state.apiKeyName || "").trim();
    state.apiKeyName = name;
    if (!name) {
      showToast("请先填写 API Key 名称。", true);
      if (input) input.focus();
      return;
    }
    state.apiKeyCreating = true;
    renderApiKeyManager();
    var data;
    try {
      data = await apiKeyRequest("/apiKey/createApiKey", {
        method: "POST",
        body: { name: name, scopes: ["doc:read", "ai:chat"] },
      });
    } catch (error) {
      state.apiKeyCreating = false;
      renderApiKeyManager();
      handleError(error);
      return;
    }
    state.apiKeyCreating = false;
    if (!data || !data.apiKey) {
      renderApiKeyManager();
      handleError(new Error("创建成功，但服务没有返回 API Key。"));
      return;
    }
    state.apiKeyPlainMap[data.keyId] = data.apiKey;
    state.apiKeyReveal = {
      keyId: data.keyId,
      apiKey: data.apiKey,
      name: data.name || name,
    };
    state.apiKeyName = "";
    renderApiKeyManager();
    showToast("API Key 已创建，请立即保存。");
    await loadApiKeys();
    var reveal = $("waApiKeyReveal");
    if (reveal) {
      try {
        reveal.focus();
      } catch (error) {
        // 没有可聚焦 API 的旧浏览器忽略即可。
      }
    }
  }

  async function rotateApiKey(keyId) {
    if (state.apiKeyBusyId) return;
    var key = findApiKey(keyId);
    state.apiKeyBusyId = keyId;
    renderApiKeyManager();
    try {
      var data = await apiKeyRequest("/apiKey/rotateApiKey", {
        method: "POST",
        body: { keyId: keyId },
      });
      if (!data || !data.apiKey) {
        throw new Error("服务没有返回新的 API Key。");
      }
      state.apiKeyPlainMap[keyId] = data.apiKey;
      state.apiKeyReveal = {
        keyId: keyId,
        apiKey: data.apiKey,
        name: key.name || "API Key",
      };
      var copied = await copyPlainText(data.apiKey);
      renderApiKeyManager();
      showToast(
        copied
          ? "已重新生成并复制 API Key；原 Key 已失效。"
          : "已重新生成 API Key，请手动复制。",
        !copied
      );
      await loadApiKeys();
    } catch (error) {
      handleError(error);
    } finally {
      state.apiKeyBusyId = "";
      renderApiKeyManager();
    }
  }

  async function copyApiKey(keyId) {
    if (!keyId || state.apiKeyBusyId) return;
    var key = findApiKey(keyId);
    var cached = state.apiKeyPlainMap[keyId];
    if (cached) {
      var copied = await copyPlainText(cached);
      if (copied) {
        showToast("已复制 API Key。");
        return;
      }
      state.apiKeyReveal = {
        keyId: keyId,
        apiKey: cached,
        name: key.name || "API Key",
      };
      renderApiKeyManager();
      showToast("复制失败，请手动复制下面的 Key。", true);
      var reveal = $("waApiKeyReveal");
      if (reveal) reveal.focus();
      return;
    }
    var accepted = await confirmDialog({
      title: "重新生成 API Key",
      message:
        "出于安全考虑，API Key 明文仅在创建时显示一次，之后无法再次查看。",
      detail:
        "是否重新生成一个新的 Key 并立即复制？重新生成后，当前 Key 会立即失效。",
      confirmLabel: "重新生成并复制",
      danger: true,
    });
    if (!accepted) return;
    await rotateApiKey(keyId);
  }

  async function revokeApiKey(keyId, anchorEl) {
    if (!keyId || state.apiKeyBusyId) return;
    var key = findApiKey(keyId);
    var accepted = await showDeletePopover(anchorEl, {
      title: "确认删除 API Key",
      message:
        "删除后该 Key 将立即失效，确定删除「" +
        (key.name || "这个 Key") +
        "」？",
      detail: "删除后该 Key 将立即失效，使用它的客户端不能再访问。",
      confirmLabel: "删除 Key",
    });
    if (!accepted) return;
    state.apiKeyBusyId = keyId;
    renderApiKeyManager();
    try {
      await apiKeyRequest("/apiKey/revokeApiKey", {
        method: "POST",
        body: { keyId: keyId },
      });
      delete state.apiKeyPlainMap[keyId];
      if (state.apiKeyReveal && state.apiKeyReveal.keyId === keyId) {
        state.apiKeyReveal = null;
      }
      showToast("已删除 API Key。");
      await loadApiKeys();
    } catch (error) {
      handleError(error);
    } finally {
      state.apiKeyBusyId = "";
      renderApiKeyManager();
    }
  }

  function showLoginGate(message) {
    var reentered = $("waLogin").hidden;
    state.user = null;
    resetApiKeyState();
    $("waApp").hidden = true;
    $("waLogin").hidden = false;
    var messageNode = $("waLoginMessage");
    if (messageNode && message) messageNode.textContent = message;
    var gateSlot = $("waLoginBar");
    if (gateSlot && (reentered || !gateSlot.__waLoginMounted)) {
      refreshLoginSlot(gateSlot);
    }
  }

  function showApp() {
    $("waLogin").hidden = true;
    $("waApp").hidden = false;
  }

  function getViewFromHash() {
    var value = (window.location.hash || "").replace(/^#/, "");
    if (value === "create") return "home";
    return VIEWS.has(value) ? value : "home";
  }

  function updateNav(view) {
    var links = document.querySelectorAll("[data-wa-nav]");
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      var active = link.getAttribute("data-wa-nav") === view;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  }

  async function showView(view) {
    var target = VIEWS.has(view) ? view : "home";
    if (state.view === target) {
      return;
    }
    var isFirstView = !state.view;
    state.view = target;
    updateNav(target);
    var sections = document.querySelectorAll("[data-wa-view]");
    for (var i = 0; i < sections.length; i++) {
      sections[i].hidden = sections[i].getAttribute("data-wa-view") !== target;
    }
    if (!isFirstView) {
      // 主导航切换后从新视图顶部开始，避免沿用上一页的滚动位置。
      document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
    if (target === "home") await loadHome();
    if (target === "tools") await loadTools();
    if (target === "works") await loadWorks();
    if (target === "connect") await loadApiKeys();
  }

  async function boot() {
    if (state.booting) return;
    state.booting = true;
    try {
      var response = await fetch("/user/getUserData?lang=zh", {
        credentials: "same-origin",
      });
      var payload = await response.json();
      if (!payload || payload.ret !== 0 || !payload.data) {
        showLoginGate("请登录 TransWeb，登录成功后会自动进入工作台。");
        return;
      }
      state.user = payload.data;
      showApp();
      state.view = "";
      await showView(getViewFromHash());
      if ((window.location.hash || "") === "#create") setCreatorOpen(true);
    } catch (error) {
      showLoginGate("暂时无法确认登录状态，请稍后重试。");
    } finally {
      state.booting = false;
    }
  }

  /*
   * 页眉账号区与未登录提示区复用首页的 loginBar / 登录弹窗
   * （index.js 内的 aigcInterface）。登录成功由组件自身写入登录态，
   * 这里在组件切到已登录态后重新读取工作台登录信息。
   */
  var loginRuntimeReady = false;

  function whenI18nReady(callback) {
    if (typeof window.__i18nReady === "function") {
      window.__i18nReady(callback);
    } else {
      callback();
    }
  }

  function prepareLoginRuntime() {
    if (loginRuntimeReady) return true;
    if (!window.webCpu || !window.aigcInterface) return false;
    try {
      aigcInterface.init();
    } catch (error) {
      console.warn("登录组件初始化失败", error);
      return false;
    }
    loginRuntimeReady = true;
    return true;
  }

  function mountLoginBar(slot) {
    if (!slot || slot.__waLoginMounted || slot.__waLoginPending) return;
    slot.__waLoginPending = true;
    whenI18nReady(function () {
      slot.__waLoginPending = false;
      if (slot.__waLoginMounted) return;
      if (!prepareLoginRuntime()) return;
      if (slot.__waLoginObserver) {
        slot.__waLoginObserver.disconnect();
        slot.__waLoginObserver = null;
      }
      slot.__waLoginMounted = true;
      try {
        aigcInterface.updateLoginBar(slot);
      } catch (error) {
        slot.__waLoginMounted = false;
        console.warn("登录组件渲染失败", error);
        return;
      }
      if (!window.MutationObserver) return;
      var observer = new MutationObserver(function () {
        if (state.user) return;
        if ($("waLogin").hidden || !$("waApp").hidden) return;
        if (!slot.querySelector(".user-trigger-btn")) return;
        var fromGate = slot !== $("waAccount");
        boot().then(function () {
          if (!state.user) return;
          // 从提示区登录后，把仍停留在未登录态的页眉账号区同步成已登录组件。
          if (fromGate) refreshLoginSlot($("waAccount"));
        });
      });
      observer.observe(slot, { childList: true, subtree: true });
      slot.__waLoginObserver = observer;
    });
  }

  function refreshLoginSlot(slot) {
    if (!slot) return;
    if (slot.__waLoginObserver) {
      slot.__waLoginObserver.disconnect();
      slot.__waLoginObserver = null;
    }
    slot.__waLoginMounted = false;
    slot.innerHTML = "";
    mountLoginBar(slot);
  }

  function initAccountLogin() {
    mountLoginBar($("waAccount"));
  }

  function miniTool(items) {
    if (!items.length) {
      return (
        '<div class="wa-empty wa-empty--action"><span>还没有工具。</span>' +
        '<button class="wa-btn wa-btn--small" type="button" data-wa-open-creator>新建工具</button></div>'
      );
    }
    return items
      .map(function (item) {
        var mine = isMineTool(item);
        var menuContent = mine ? toolMenuContent(item) : "";
        var description = text(item.summary || item.whenToUse).trim();
        var actions = mine
          ? '<div class="wa-mini-item__actions">' +
            assetIdNote("工具 ID", item.id, "wa-mini-item__id") +
            actionGroup(
              '<button class="wa-btn wa-btn--small wa-btn--primary" type="button" data-wa-tool-detail="' +
                esc(item.id) +
                '" data-wa-tool-action="debug">调试工具</button>' +
                moreMenu(menuContent, item.name)
            ) +
            "</div>"
          : "";
        return (
          '<div class="wa-mini-item">' +
          '<div class="wa-mini-item__body"><span class="wa-mini-item__copy"><strong><a class="wa-title-link" href="' +
          esc(toolPageUrl(item)) +
          '" target="_blank" rel="noopener">' +
          esc(item.name) +
          "</a></strong>" +
          (description
            ? '<small class="wa-mini-item__desc" title="' +
              esc(description) +
              '">' +
              esc(description) +
              "</small>"
            : "") +
          "</span>" +
          "</div>" +
          cardMetaMarkup(item) +
          actions +
          "</div>"
        );
      })
      .join("");
  }

  function miniWork(items) {
    if (!items.length) {
      return (
        '<div class="wa-empty wa-empty--action"><span>还没有作品。</span>' +
        '<a class="wa-btn wa-btn--small" href="#tools">去使用工具创作</a></div>'
      );
    }
    return items
      .map(function (item) {
        var owner = isOwner(item);
        var description = workDescription(item);
        return (
          '<div class="wa-mini-item">' +
          '<div class="wa-mini-item__body"><span class="wa-mini-item__copy"><strong><a class="wa-title-link" href="' +
          esc(workPageUrl(item)) +
          '" target="_blank" rel="noopener">' +
          esc(item.title) +
          "</a></strong>" +
          (description
            ? '<span class="wa-mini-item__desc" title="' +
              esc(description) +
              '">' +
              esc(description) +
              "</span>"
            : "") +
          (item.source && item.source.toolId
            ? '<span class="wa-mini-item__tool">' +
              toolRefMarkup(item) +
              "</span>"
            : "") +
          "</span>" +
          '</div><div class="wa-card__actions wa-mini-item__actions">' +
          actionGroup(
          '<button class="wa-btn wa-btn--small wa-btn--primary" type="button" data-wa-work-detail="' +
          esc(item.id) +
          '">' +
          (owner ? "继续修改" : "查看详情") +
          "</button>" +
          moreMenu(workMenuContent(item, true), item.title)
          ) +
          assetIdNote(
            "作品 ID（链接 dataId）",
            item.currentRevisionId || item.id,
            "wa-card__id"
          ) +
          "</div>" +
          cardMetaMarkup(item) +
          "</div>"
        );
      })
      .join("");
  }

  async function loadHome() {
    var sequence = beginRequest("home");
    var greeting = $("waGreeting");
    var user = state.user || {};
    var name =
      user.nickname || user.name || user["name_zh"] || user.name_en || "";
    if (!name) {
      try {
        name = window.localStorage.getItem("userName") || "";
      } catch (error) {
        name = "";
      }
    }
    name = name || user.account || "你";
    greeting.textContent = name + "的工作台";
    var toolsBox = $("waHomeTools");
    var worksBox = $("waHomeWorks");
    setBusy(toolsBox, true);
    setBusy(worksBox, true);
    toolsBox.innerHTML = '<div class="wa-empty wa-loading">正在读取工具…</div>';
    worksBox.innerHTML = '<div class="wa-empty wa-loading">正在读取作品…</div>';
    try {
      var result = await Promise.all([
        runAction("tools.search", {
          scope: "mine",
          callableOnly: false,
          limit: 5,
          agent: TOOL_SCOPE_AGENT,
          appName: TOOL_SCOPE_APP_NAME,
        }),
        runAction("works.list", { scope: "mine", limit: 5 }),
      ]);
      if (!isLatestRequest("home", sequence)) return;
      // 「最近工具」「最近作品」只展示当前账号名下的数据项：服务端已按
      // scope:"mine" 过滤，这里再按所有者兜底过滤一次，避免响应混入
      // 其他账号的公开工具 / 作品。
      state.home = {
        tools: ((result[0] && result[0].items) || []).filter(isMineTool),
        works: ((result[1] && result[1].items) || []).filter(isOwner),
      };
      toolsBox.innerHTML = miniTool(state.home.tools);
      worksBox.innerHTML = miniWork(state.home.works);
    } catch (error) {
      if (!isLatestRequest("home", sequence)) return;
      toolsBox.innerHTML = retryMarkup("home");
      worksBox.innerHTML = retryMarkup("home");
      handleError(error);
    } finally {
      if (isLatestRequest("home", sequence)) {
        setBusy(toolsBox, false);
        setBusy(worksBox, false);
      }
    }
  }

  function toolCard(tool) {
    var owner = isMineTool(tool);
    var menuContent = owner ? toolMenuContent(tool) : "";
    var actions = owner
      ? '<div class="wa-card__actions">' +
        actionGroup(
          '<button class="wa-btn wa-btn--small wa-btn--primary" type="button" data-wa-tool-detail="' +
            esc(tool.id) +
            '" data-wa-tool-action="debug">调试工具</button>' +
            moreMenu(menuContent, tool.name)
        ) +
        assetIdNote("工具 ID", tool.id, "wa-card__id") +
        "</div>"
      : "";
    return (
      '<article class="wa-card' +
      (owner ? "" : " wa-card--readonly") +
      '" data-wa-tool-card="' +
      esc(tool.id) +
      '">' +
      '<div class="wa-card__main">' +
      '<div class="wa-card__top"><h3><a class="wa-title-link" href="' +
      esc(toolPageUrl(tool)) +
      '" target="_blank" rel="noopener">' +
      esc(tool.name) +
      "</a></h3></div>" +
      '<p class="wa-card__desc" title="' +
      esc(tool.summary || tool.whenToUse || "暂无简介") +
      '">' +
      esc(tool.summary || tool.whenToUse || "暂无简介") +
      "</p></div>" +
      actions +
      cardMetaMarkup(tool) +
      "</article>"
    );
  }

  function listScopeForFilter(value) {
    if (value === "public") return "public";
    if (value === "mine") return "mine";
    return "all";
  }

  function toolSearchParams(query, visibility, cursor, limit) {
    var numericLimit = Math.floor(Number(limit));
    var params = {
      scope: listScopeForFilter(visibility),
      callableOnly: true,
      limit:
        numericLimit >= 1 && numericLimit <= 50 ? numericLimit : 50,
      agent: TOOL_SCOPE_AGENT,
      appName: TOOL_SCOPE_APP_NAME,
    };
    if (query) params.query = query;
    if (cursor) params.cursor = cursor;
    return params;
  }

  function mergeUniquePageItems(page, items) {
    var added = [];
    (items || []).forEach(function (item) {
      if (!item || !item.id) return;
      var id = String(item.id);
      if (page.seen[id]) return;
      page.seen[id] = true;
      page.items.push(item);
      added.push(item);
    });
    return added;
  }

  function visibleToolPageItems(items, visibility) {
    return (items || []).filter(function (item) {
      return item && (visibility !== "public" || item.visibility === "public");
    });
  }

  function updatePaginationUi(kind, page) {
    var box = $(kind === "tools" ? "waToolPagination" : "waWorkPagination");
    if (!box) return;
    var hasMore = !!(page && page.hasMore);
    box.hidden = !hasMore;
    if (!hasMore) return;
    var loading = !!page.loading;
    box.setAttribute("aria-busy", loading ? "true" : "false");
    var hint = box.querySelector(".wa-pagination__hint");
    if (hint) {
      hint.textContent = loading
        ? "正在加载更多…"
        : "向下滚动自动加载下一页";
    }
    var button = box.querySelector("[data-wa-load-more]");
    if (button) {
      button.disabled = loading;
      button.textContent = loading
        ? "正在加载…"
        : kind === "tools"
          ? "加载更多工具"
          : "加载更多作品";
    }
  }

  function toolPageSummary(page) {
    if (!page || !page.items.length) return "没有符合条件的工具";
    return page.hasMore
      ? "已加载 " + page.items.length + " 个工具，向下滚动加载更多"
      : "共 " + page.items.length + " 个工具";
  }

  function toolPageEmptyMarkup(page) {
    if (!page.query && page.visibility === "all") {
      return (
        '<div class="wa-empty wa-empty--action"><span>还没有工具。</span>' +
        '<button class="wa-btn wa-btn--small" type="button" data-wa-open-creator>新建工具</button></div>'
      );
    }
    return '<div class="wa-empty">没有找到符合条件的工具。可以清空搜索词或放宽范围后再试。</div>';
  }

  function findToolsPageItem(page, toolId) {
    if (!page || !page.items) return null;
    for (var i = 0; i < page.items.length; i += 1) {
      if (String(page.items[i] && page.items[i].id) === String(toolId)) {
        return page.items[i];
      }
    }
    return null;
  }

  async function loadTools() {
    var sequence = beginRequest("tools");
    var query = ($("waToolQuery").value || "").trim();
    var visibility = $("waToolScope").value || "mine";
    var list = $("waToolList");
    var summary = $("waToolSummary");
    var page = {
      sequence: sequence,
      query: query,
      visibility: visibility,
      nextCursor: null,
      hasMore: false,
      loading: false,
      items: [],
      seen: Object.create(null),
    };
    state.toolsPage = page;
    updatePaginationUi("tools", null);
    setBusy(list, true);
    if (summary) summary.textContent = "";
    list.innerHTML = '<div class="wa-empty wa-loading">正在读取工具…</div>';
    try {
      var data = await runAction(
        "tools.search",
        toolSearchParams(query, visibility, null)
      );
      if (!isLatestRequest("tools", sequence) || state.toolsPage !== page) {
        return;
      }
      mergeUniquePageItems(
        page,
        visibleToolPageItems(data.items || [], visibility)
      );
      page.nextCursor = data.nextCursor || null;
      page.hasMore = !!page.nextCursor;
      if (page.items.length) {
        list.innerHTML = page.items.map(toolCard).join("");
      } else {
        list.innerHTML = toolPageEmptyMarkup(page);
      }
      if (summary) summary.textContent = toolPageSummary(page);
    } catch (error) {
      if (!isLatestRequest("tools", sequence)) return;
      page.hasMore = false;
      if (summary) summary.textContent = "";
      list.innerHTML = retryMarkup("tools");
      handleError(error);
    } finally {
      if (isLatestRequest("tools", sequence)) {
        setBusy(list, false);
        updatePaginationUi("tools", page);
      }
    }
  }

  async function loadMoreTools() {
    var page = state.toolsPage;
    if (!page || page.loading || !page.hasMore) return;
    page.loading = true;
    updatePaginationUi("tools", page);
    setBusy($("waToolList"), true);
    try {
      while (page.hasMore) {
        var cursor = page.nextCursor;
        var data = await runAction(
          "tools.search",
          toolSearchParams(page.query, page.visibility, cursor)
        );
        if (
          state.toolsPage !== page ||
          !isLatestRequest("tools", page.sequence)
        ) {
          return;
        }
        var added = mergeUniquePageItems(
          page,
          visibleToolPageItems(data.items || [], page.visibility)
        );
        page.nextCursor = data.nextCursor || null;
        page.hasMore = !!page.nextCursor;
        if (page.hasMore && page.nextCursor === cursor) {
          page.hasMore = false;
        }
        if (added.length) {
          $("waToolList").insertAdjacentHTML(
            "beforeend",
            added.map(toolCard).join("")
          );
        }
        // 若这一页因客户端可见性过滤后没有新增，但服务端还有下一页，
        // 就继续读取，直到出现可展示的工具或游标耗尽。
        if (!added.length && page.hasMore && page.nextCursor !== cursor) {
          continue;
        }
        break;
      }
      if (state.toolsPage !== page || !isLatestRequest("tools", page.sequence)) {
        return;
      }
      $("waToolSummary").textContent = toolPageSummary(page);
    } catch (error) {
      if (state.toolsPage === page && isLatestRequest("tools", page.sequence)) {
        handleError(error);
      }
    } finally {
      page.loading = false;
      if (state.toolsPage === page && isLatestRequest("tools", page.sequence)) {
        setBusy($("waToolList"), false);
        updatePaginationUi("tools", page);
        $("waToolSummary").textContent = toolPageSummary(page);
      }
    }
  }

  // 删除工具后按删除前的可见条数重新读取当前已加载的这一段工具，
  // 补齐下一条工具并重建正确的 skip 游标。已有工具卡节点保持不动，
  // 只移除被删卡片、追加补位卡片，页面滚动位置在渲染后恢复。
  async function reloadToolsAfterDelete(page) {
    var targetCount = page.items.length;
    var fetched = [];
    var fetchedSeen = Object.create(null);
    var cursor = null;
    var nextCursor = null;
    while (fetched.length < targetCount) {
      var limit = Math.min(50, targetCount - fetched.length);
      var data = await runAction(
        "tools.search",
        toolSearchParams(page.query, page.visibility, cursor, limit)
      );
      if (
        state.toolsPage !== page ||
        !isLatestRequest("tools", page.sequence)
      ) {
        return false;
      }
      visibleToolPageItems(
        (data && data.items) || [],
        page.visibility
      ).forEach(function (item) {
        if (!item || !item.id) return;
        var id = String(item.id);
        if (fetchedSeen[id]) return;
        fetchedSeen[id] = true;
        fetched.push(item);
      });
      nextCursor = (data && data.nextCursor) || null;
      if (!nextCursor) break;
      if (nextCursor === cursor) {
        nextCursor = null;
        break;
      }
      cursor = nextCursor;
    }
    page.items = fetched;
    page.seen = fetchedSeen;
    page.nextCursor = nextCursor;
    page.hasMore = !!nextCursor;
    page.loading = false;
    renderToolsAfterDelete(page);
    return true;
  }

  function renderToolsAfterDelete(page) {
    var list = $("waToolList");
    if (!list) return;
    if (!page.items.length) {
      list.innerHTML = toolPageEmptyMarkup(page);
    } else {
      var cardsById = Object.create(null);
      Array.prototype.slice.call(list.children).forEach(function (child) {
        var id = child.getAttribute("data-wa-tool-card");
        if (id) cardsById[id] = child;
        else child.remove();
      });
      var wanted = Object.create(null);
      page.items.forEach(function (tool) {
        wanted[String(tool.id)] = true;
      });
      Object.keys(cardsById).forEach(function (id) {
        if (!wanted[id]) cardsById[id].remove();
      });
      page.items.forEach(function (tool) {
        var id = String(tool.id);
        var card = cardsById[id];
        if (!card) {
          var holder = document.createElement("div");
          holder.innerHTML = toolCard(tool);
          card = holder.firstElementChild;
        }
        if (card) list.appendChild(card);
      });
    }
    var summary = $("waToolSummary");
    if (summary) summary.textContent = toolPageSummary(page);
    updatePaginationUi("tools", page);
  }

  function workTimeValue(item) {
    var value = item && item.updatedAt ? new Date(item.updatedAt).getTime() : 0;
    return Number.isFinite(value) ? value : 0;
  }

  function workDescription(item) {
    return text(item && (item.description || item.introduce)).trim();
  }

  function cardMetaMarkup(item) {
    var tags = Array.isArray(item && item.tags) ? item.tags.slice() : [];
    tags = tags
      .map(function (tag) {
        return text(tag).trim();
      })
      .filter(function (tag) {
        return !!tag && !/^\[\s*\]$/.test(tag);
      });
    var updated = item ? formatDate(item.updatedAt) : "";
    if (!updated && !tags.length) return "";
    return (
      '<div class="wa-card__meta">' +
      (updated
        ? '<span class="wa-card__updated">更新于 ' + esc(updated) + "</span>"
        : "") +
      (tags.length
        ? '<span class="wa-card__tags" aria-label="标签">' +
          tags
            .map(function (tag) {
              return '<span class="wa-card__tag">' + esc(tag) + "</span>";
            })
            .join("") +
          "</span>"
        : "") +
      "</div>"
    );
  }

  function previewModeValue() {
    return state.previewMode === "mobile" ? "mobile" : "desktop";
  }

  function previewModeSwitcher() {
    var mobile = previewModeValue() === "mobile";
    return (
      '<div class="wa-preview-modes" role="group" aria-label="版本预览模式">' +
      '<button class="wa-preview-mode" type="button" data-wa-preview-mode="desktop" aria-pressed="' +
      (mobile ? "false" : "true") +
      '">PC端</button>' +
      '<button class="wa-preview-mode" type="button" data-wa-preview-mode="mobile" aria-pressed="' +
      (mobile ? "true" : "false") +
      '">移动端</button>' +
      "</div>"
    );
  }

  function previewWrapClass() {
    return (
      "wa-preview-wrap" +
      (previewModeValue() === "mobile" ? " is-mobile" : "")
    );
  }

  // PC 端预览固定按 1440px 宽的桌面视口渲染，再用 transform: scale
  // 等比缩到预览容器宽度，避免 1440px 的 iframe 把父级撑出横向滚动条。
  var DESKTOP_PREVIEW_WIDTH = 1440;

  function layoutPreviewWrap(wrap) {
    if (!wrap) return;
    var stage = wrap.querySelector(".wa-preview-stage");
    if (!stage) return;
    if (wrap.classList.contains("is-mobile")) {
      stage.style.removeProperty("--wa-preview-scale");
      return;
    }
    var width = stage.clientWidth;
    if (!width) return;
    stage.style.setProperty(
      "--wa-preview-scale",
      String(width / DESKTOP_PREVIEW_WIDTH)
    );
  }

  function layoutPreviewFrames() {
    Array.prototype.forEach.call(
      document.querySelectorAll("#waDialogBody .wa-preview-wrap"),
      layoutPreviewWrap
    );
  }

  var previewLayoutQueued = false;

  function schedulePreviewLayout() {
    if (previewLayoutQueued) return;
    previewLayoutQueued = true;
    var run = function () {
      previewLayoutQueued = false;
      layoutPreviewFrames();
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(run);
    } else {
      window.setTimeout(run, 0);
    }
  }

  function appendPreviewFrame(box, frame) {
    var stage = document.createElement("div");
    stage.className = "wa-preview-stage";
    stage.appendChild(frame);
    box.appendChild(stage);
    layoutPreviewWrap(box);
  }

  function refreshPreviewFrames() {
    Array.prototype.forEach.call(
      document.querySelectorAll("#waDialogBody .wa-preview-wrap iframe"),
      function (frame) {
        var src = frame.getAttribute("src");
        if (src) {
          frame.setAttribute("src", src);
        } else if (frame.hasAttribute("srcdoc")) {
          frame.setAttribute("srcdoc", frame.getAttribute("srcdoc"));
        }
        frame.setAttribute(
          "data-wa-preview-reload",
          String(Number(frame.getAttribute("data-wa-preview-reload") || 0) + 1)
        );
      }
    );
  }

  function bindPreviewModeControls() {
    var buttons = document.querySelectorAll(
      "#waDialogBody [data-wa-preview-mode]"
    );
    Array.prototype.forEach.call(buttons, function (button) {
      button.addEventListener("click", function () {
        var mode =
          button.getAttribute("data-wa-preview-mode") === "mobile"
            ? "mobile"
            : "desktop";
        var previousMode = previewModeValue();
        state.previewMode = mode;
        Array.prototype.forEach.call(buttons, function (item) {
          item.setAttribute(
            "aria-pressed",
            item === button ? "true" : "false"
          );
        });
        Array.prototype.forEach.call(
          document.querySelectorAll("#waDialogBody .wa-preview-wrap"),
          function (wrap) {
            wrap.classList.toggle("is-mobile", mode === "mobile");
          }
        );
        layoutPreviewFrames();
        if (previousMode !== mode) refreshPreviewFrames();
      });
    });
  }

  // 作品列表按来源工具分组：一个工具一张卡片，卡片内列出该工具的作品。
  // 分组与作品条目都只由 works.list（questionData）返回的 source.toolId 决定，
  // toolNames / source.toolName 仅用于给卡片补工具名称，不参与分组判断。
  function groupWorksByTool(items, toolNames) {
    var groups = [];
    var byKey = Object.create(null);
    (items || []).forEach(function (item) {
      if (!item) return;
      // 同一个工具的所有作品必须落到同一张卡片：key 只取归一化后的
      // source.toolId，不看版本、run 或标题，避免同工具被拆成多张卡片。
      var toolId = text(item.source && item.source.toolId).trim();
      var key = toolId || "__unlinked__";
      var group = byKey[key];
      if (!group) {
        group = {
          key: key,
          toolId: toolId,
          name: toolId
            ? text(toolNames && toolNames[toolId]) ||
              text(item.source && item.source.toolName).trim()
            : "",
          works: [],
        };
        byKey[key] = group;
        groups.push(group);
      } else if (!group.name && item.source && item.source.toolName) {
        group.name = text(item.source.toolName).trim();
      }
      group.works.push(item);
    });
    groups.forEach(function (group) {
      group.works.sort(function (a, b) {
        return workTimeValue(b) - workTimeValue(a);
      });
      group.updatedAt = group.works.length
        ? workTimeValue(group.works[0])
        : 0;
    });
    groups.sort(function (a, b) {
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });
    return groups;
  }

  function workRow(item) {
    var owner = isOwner(item);
    var description = workDescription(item);
    var primaryButton =
      '<button class="wa-btn wa-btn--small wa-btn--primary" type="button" data-wa-work-detail="' +
      esc(item.id) +
      '">' +
      (owner ? "继续修改" : "查看详情") +
      "</button>";
    return (
      '<li class="wa-work-row">' +
      '<div class="wa-work-row__main">' +
      '<div class="wa-work-row__top"><h4 class="wa-work-row__title"><a class="wa-title-link" href="' +
      esc(workPageUrl(item)) +
      '" target="_blank" rel="noopener">' +
      esc(item.title) +
      "</a></h4></div>" +
      (description
        ? '<p class="wa-work-row__desc" title="' +
          esc(description) +
          '">' +
          esc(description) +
          "</p>"
        : "") +
      "</div>" +
      '<div class="wa-card__actions wa-work-row__actions">' +
      actionGroup(primaryButton + moreMenu(workMenuContent(item, true), item.title)) +
      assetIdNote(
        "作品ID（链接 dataId）",
        item.currentRevisionId || item.id,
        "wa-card__id"
      ) +
      "</div>" +
      cardMetaMarkup(item) +
      "</li>"
    );
  }

  function workGroupToggleMarkup(group, collapsed, listId) {
    return (
      '<button class="wa-text-link wa-link-button wa-tool-group__toggle" type="button" data-wa-toggle-works="' +
      esc(group.key) +
      '" aria-expanded="' +
      (collapsed ? "false" : "true") +
      '" aria-controls="' +
      esc(listId) +
      '">' +
      (collapsed ? "展开" : "收起") +
      '<span class="wa-tool-group__chevron" aria-hidden="true">' +
      (collapsed ? "▸" : "▾") +
      "</span></button>"
    );
  }

  function workGroupCard(group) {
    var name = group.toolId ? group.name || "未命名工具" : "未关联工具";
    var works = group.works || [];
    var hasScroll = works.length > WORKS_CARD_LIMIT;
    var collapsed = !!state.collapsedWorkGroups[group.key];
    var listId = "waWorkGroupList-" + group.key;
    var footer = "";
    if (group.hasMore) {
      footer =
        '<div class="wa-tool-group__more"' +
        (collapsed ? " hidden" : "") +
        ">" +
        '<span class="wa-tool-group__hint">' +
        (hasScroll
          ? "向下滚动加载本工具更多作品"
          : "本工具还有更多作品") +
        "</span>" +
        '<button class="wa-text-link wa-link-button wa-more-works" type="button" data-wa-more-works="' +
        esc(group.key) +
        '">加载更多作品<span aria-hidden="true"> →</span></button>' +
        "</div>";
    } else if (hasScroll) {
      footer =
        '<div class="wa-tool-group__more"' +
        (collapsed ? " hidden" : "") +
        ">" +
        '<span class="wa-tool-group__hint">组内滚动查看全部作品</span>' +
        "</div>";
    }
    return (
      '<article class="wa-tool-group' +
      (hasScroll ? " wa-tool-group--fixed" : "") +
      (collapsed ? " wa-tool-group--collapsed" : "") +
      '" data-wa-tool-group="' +
      esc(group.key) +
      '">' +
      '<div class="wa-tool-group__head">' +
      '<div class="wa-tool-group__identity">' +
      '<span class="wa-tool-group__label">所属工具</span>' +
      "<h3>" +
      '<span class="wa-tool-group__name">' +
      esc(name) +
      "</span>" +
      "</h3>" +
      '<span class="wa-tool-group__meta">' +
      esc(group.works.length) +
      " 个作品</span>" +
      "</div>" +
      workGroupToggleMarkup(group, collapsed, listId) +
      "</div>" +
      '<ul class="wa-work-list" id="' +
      esc(listId) +
      '"' +
      (collapsed ? " hidden" : "") +
      (hasScroll
        ? ' tabindex="0" aria-label="' +
          esc(name + " 的作品列表，可滚动加载更多") +
          '"'
        : "") +
      ">" +
      works.map(workRow).join("") +
      "</ul>" +
      footer +
      "</article>"
    );
  }

  function syncWorkGroupCollapsed(groupEl, collapsed) {
    var key = groupEl.getAttribute("data-wa-tool-group") || "";
    var list = groupEl.querySelector(".wa-work-list");
    var more = groupEl.querySelector(".wa-tool-group__more");
    var toggle = groupEl.querySelector("[data-wa-toggle-works]");
    groupEl.classList.toggle("wa-tool-group--collapsed", collapsed);
    if (list) list.hidden = collapsed;
    if (more) more.hidden = collapsed;
    if (toggle) {
      toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
      toggle.innerHTML =
        (collapsed ? "展开" : "收起") +
        '<span class="wa-tool-group__chevron" aria-hidden="true">' +
        (collapsed ? "▸" : "▾") +
        "</span>";
    }
    if (!collapsed) lockWorkGroupHeights();
    return key;
  }

  function toggleWorkGroup(button) {
    var groupEl = button.closest
      ? button.closest("[data-wa-tool-group]")
      : null;
    if (!groupEl) return;
    var collapsed = button.getAttribute("aria-expanded") === "true";
    var key = syncWorkGroupCollapsed(groupEl, collapsed);
    if (collapsed) state.collapsedWorkGroups[key] = true;
    else delete state.collapsedWorkGroups[key];
  }

  function lockWorkGroupHeights() {
    var groupEls = document.querySelectorAll("#waWorkList .wa-tool-group");
    Array.prototype.forEach.call(groupEls, function (groupEl) {
      var list = groupEl.querySelector(".wa-work-list");
      if (!list) return;
      list.style.maxHeight = "";
      if (!groupEl.classList.contains("wa-tool-group--fixed")) return;
      var rows = list.children;
      if (rows.length <= WORKS_CARD_LIMIT) return;
      var visibleHeight =
        rows[WORKS_CARD_LIMIT - 1].getBoundingClientRect().bottom -
        rows[0].getBoundingClientRect().top;
      if (visibleHeight > 0) {
        list.style.maxHeight = Math.ceil(visibleHeight) + "px";
      }
    });
  }

  function capturePageScroll() {
    return {
      x: window.scrollX || window.pageXOffset || 0,
      y: window.scrollY || window.pageYOffset || 0,
    };
  }

  function restorePageScroll(position) {
    if (!position) return;
    var currentX = window.scrollX || window.pageXOffset || 0;
    var currentY = window.scrollY || window.pageYOffset || 0;
    if (currentX === position.x && currentY === position.y) return;
    try {
      if (typeof window.scrollTo === "function") {
        window.scrollTo(position.x || 0, position.y || 0);
      } else {
        document.documentElement.scrollTop = position.y || 0;
        if (document.body) document.body.scrollTop = position.y || 0;
      }
    } catch (error) {
      // 页面滚动恢复失败不应影响列表刷新结果。
    }
  }

  function captureWorkGroupScroll() {
    var positions = Object.create(null);
    var groupEls = document.querySelectorAll("#waWorkList [data-wa-tool-group]");
    Array.prototype.forEach.call(groupEls, function (groupEl) {
      var list = groupEl.querySelector(".wa-work-list");
      if (list) {
        positions[groupEl.getAttribute("data-wa-tool-group")] = list.scrollTop;
      }
    });
    return positions;
  }

  function restoreWorkGroupScroll(positions) {
    var groupEls = document.querySelectorAll("#waWorkList [data-wa-tool-group]");
    Array.prototype.forEach.call(groupEls, function (groupEl) {
      var key = groupEl.getAttribute("data-wa-tool-group");
      var list = groupEl.querySelector(".wa-work-list");
      if (list && positions && positions[key] !== undefined) {
        list.scrollTop = positions[key];
      }
    });
  }

  function workGroupElement(key) {
    var groupEls = document.querySelectorAll("#waWorkList [data-wa-tool-group]");
    for (var i = 0; i < groupEls.length; i += 1) {
      if (groupEls[i].getAttribute("data-wa-tool-group") === String(key)) {
        return groupEls[i];
      }
    }
    return null;
  }

  function updateWorkGroupLoadingUi(key, loading) {
    var groupEl = workGroupElement(key);
    if (!groupEl) return;
    var button = groupEl.querySelector("[data-wa-more-works]");
    if (!button) return;
    button.disabled = !!loading;
    button.setAttribute("aria-busy", loading ? "true" : "false");
    button.textContent = loading ? "正在加载…" : "加载更多作品";
  }

  function findWorksPageWork(page, workId) {
    if (!page || !page.items) return null;
    for (var i = 0; i < page.items.length; i += 1) {
      if (String(page.items[i] && page.items[i].id) === String(workId)) {
        return page.items[i];
      }
    }
    return null;
  }

  // 删除作品后只重新读取该作品所属的工具分组：其他分组已加载的作品、
  // 分组顺序以外的 DOM 与内部滚动位置都不重建。读取条数沿用删除前
  // 该组已加载的数量，删除后的分页游标由服务端重新给出。
  async function reloadWorkGroupAfterDelete(page, work) {
    var toolId = text(work && work.source && work.source.toolId).trim();
    if (!toolId || !page.groupMap || !page.groupMap[toolId]) return false;
    var previousGroupCount = page.groups ? page.groups.length : 0;
    var previousGroup = page.groupMap[toolId];
    var previousLoaded =
      previousGroup.works && previousGroup.works.length
        ? previousGroup.works.length
        : 1;
    var limit = Math.max(1, Math.min(50, previousLoaded));
    var fetched = [];
    var fetchedSeen = Object.create(null);
    var cursor = null;
    var nextCursor = null;
    while (true) {
      var params = { scope: "mine", limit: limit, toolId: toolId };
      if (page.query) params.query = page.query;
      if (cursor) params.cursor = cursor;
      var data = await runAction("works.list", params);
      if (
        state.worksPage !== page ||
        !isLatestRequest("works", page.sequence)
      ) {
        return false;
      }
      visibleWorkPageItems(
        (data && data.items) || [],
        page.visibility
      ).forEach(function (item) {
        if (!item || !item.id) return;
        var id = String(item.id);
        if (fetchedSeen[id]) return;
        fetchedSeen[id] = true;
        fetched.push(item);
      });
      nextCursor = (data && data.nextCursor) || null;
      if (!nextCursor) break;
      if (nextCursor === cursor) {
        nextCursor = null;
        break;
      }
      cursor = nextCursor;
      if (fetched.length >= previousLoaded) break;
      limit = 50;
    }
    // 用该工具的新结果替换 page.items 中原来的同工具条目，保留其位置。
    var insertAt = -1;
    var remaining = [];
    page.items.forEach(function (item) {
      var itemKey =
        text(item && item.source && item.source.toolId).trim() ||
        "__unlinked__";
      if (itemKey === toolId) {
        if (insertAt < 0) insertAt = remaining.length;
      } else {
        remaining.push(item);
      }
    });
    if (insertAt < 0) insertAt = remaining.length;
    Array.prototype.splice.apply(
      remaining,
      [insertAt, 0].concat(fetched)
    );
    page.items = remaining;
    fetched.forEach(function (item) {
      page.seen[String(item.id)] = true;
    });
    // 服务端游标是 skip 计数，删除一条后旧游标会少算一条。重置游标，
    // page.seen 仍会帮下一次从首页读取时跳过已加载项。
    if (page.hasMore) page.nextCursor = null;
    syncWorkPage(page);
    var nextGroup = page.groupMap[toolId];
    if (nextGroup) {
      nextGroup.serverLoaded = true;
      nextGroup.serverCursor = nextCursor;
      nextGroup.hasMore = page.hasMore && !!nextCursor;
      nextGroup.loading = false;
    }
    // 如果删除后该工具已经没有作品、分组卡片随之消失，则从外层分页补读
    // 下一批作品，尽量补回一个分组，保持当前显示的分组数量不变。
    if (page.groups.length < previousGroupCount && page.hasMore) {
      var filled = await fillWorkGroupsAfterDelete(page, previousGroupCount);
      if (!filled) return false;
    }
    var pageScroll = capturePageScroll();
    var scrollPositions = captureWorkGroupScroll();
    renderAfterWorkGroupReload(page, toolId);
    restoreWorkGroupScroll(scrollPositions);
    restorePageScroll(pageScroll);
    return true;
  }

  async function fillWorkGroupsAfterDelete(page, targetGroupCount) {
    while (page.groups.length < targetGroupCount && page.hasMore) {
      var cursor = page.nextCursor;
      var params = { scope: "mine", limit: 50 };
      if (page.query) params.query = page.query;
      if (cursor) params.cursor = cursor;
      var data = await runAction("works.list", params);
      if (
        state.worksPage !== page ||
        !isLatestRequest("works", page.sequence)
      ) {
        return false;
      }
      mergeUniquePageItems(
        page,
        visibleWorkPageItems((data && data.items) || [], page.visibility)
      );
      var next = (data && data.nextCursor) || null;
      if (next && next === cursor) next = null;
      page.nextCursor = next;
      page.hasMore = !!next;
      syncWorkPage(page);
      if (!next) break;
    }
    return true;
  }

  function renderAfterWorkGroupReload(page, key) {
    var listEl = $("waWorkList");
    if (!listEl) return;
    if (!page.groups.length) {
      renderWorksPage(page);
      return;
    }
    var oldEl = workGroupElement(key);
    if (oldEl) {
      if (page.groupMap[key]) {
        var holder = document.createElement("div");
        holder.innerHTML = workGroupCard(page.groupMap[key]);
        var freshEl = holder.firstElementChild;
        if (freshEl) oldEl.parentNode.replaceChild(freshEl, oldEl);
      } else {
        oldEl.parentNode.removeChild(oldEl);
      }
    }
    // 清掉旧空态 / 已不存在的分组，再按当前顺序移动节点（移动节点会
    // 保留分组内部滚动位置与展开 / 收起状态）。
    Array.prototype.slice.call(listEl.children).forEach(function (child) {
      if (!child.hasAttribute("data-wa-tool-group")) child.remove();
    });
    Array.prototype.slice.call(
      listEl.querySelectorAll("[data-wa-tool-group]")
    ).forEach(function (el) {
      if (!page.groupMap[el.getAttribute("data-wa-tool-group")]) el.remove();
    });
    page.groups.forEach(function (group) {
      var el = workGroupElement(group.key);
      if (!el) {
        var holder = document.createElement("div");
        holder.innerHTML = workGroupCard(group);
        el = holder.firstElementChild;
      }
      if (el) listEl.appendChild(el);
    });
    lockWorkGroupHeights();
    var summary = $("waWorkSummary");
    if (summary) summary.textContent = workPageSummary(page);
    updatePaginationUi("works", page);
  }

  async function loadMoreWorksInGroup(groupKey) {
    var page = state.worksPage;
    if (!page || !page.groupMap) return;
    var group = page.groupMap[groupKey];
    if (
      !group ||
      group.loading ||
      !group.hasMore ||
      !group.toolId
    ) {
      return;
    }
    group.loading = true;
    updateWorkGroupLoadingUi(groupKey, true);
    try {
      while (true) {
        group = page.groupMap[groupKey];
        if (!group || !group.hasMore) break;
        var cursor = group.serverLoaded ? group.serverCursor : null;
        var params = {
          scope: "mine",
          limit: 50,
          toolId: group.toolId,
        };
        if (page.query) params.query = page.query;
        if (cursor) params.cursor = cursor;
        var data = await runAction("works.list", params);
        if (
          state.worksPage !== page ||
          !isLatestRequest("works", page.sequence)
        ) {
          return;
        }
        group = page.groupMap[groupKey];
        if (!group) break;
        var added = mergeUniquePageItems(
          page,
          visibleWorkPageItems((data && data.items) || [], page.visibility)
        );
        group.serverLoaded = true;
        group.serverCursor = (data && data.nextCursor) || null;
        group.hasMore = !!group.serverCursor;
        if (group.hasMore && group.serverCursor === cursor && !added.length) {
          group.hasMore = false;
        }
        if (added.length) break;
        if (!group.hasMore) break;
      }
      if (state.worksPage !== page || !isLatestRequest("works", page.sequence)) {
        return;
      }
      group = page.groupMap[groupKey];
      if (group) group.loading = false;
      var scrollPositions = captureWorkGroupScroll();
      syncWorkPage(page);
      renderWorksPage(page);
      restoreWorkGroupScroll(scrollPositions);
    } catch (error) {
      if (state.worksPage === page && isLatestRequest("works", page.sequence)) {
        group = page.groupMap[groupKey];
        if (group) group.loading = false;
        updateWorkGroupLoadingUi(groupKey, false);
        handleError(error);
      }
    } finally {
      if (state.worksPage === page && isLatestRequest("works", page.sequence)) {
        group = page.groupMap[groupKey];
        if (group && group.loading) group.loading = false;
      }
    }
  }

  function visibleWorkPageItems(items, visibility) {
    var list = (items || []).filter(function (item) {
      return isOwner(item);
    });
    if (visibility === "public") {
      list = list.filter(function (item) {
        return item.visibility === "public";
      });
    } else if (visibility === "private") {
      list = list.filter(function (item) {
        return item.visibility !== "public";
      });
    }
    return list;
  }

  // 合并一页 works.list 结果并推进游标。可见性筛选只能在前端做（服务端
  // scope:"mine" 返回全部自有作品），所以调用方可能需要连续读多页才能
  // 找到匹配项。
  function mergeWorkListResult(page, data, requestedCursor) {
    var added = mergeUniquePageItems(
      page,
      visibleWorkPageItems((data && data.items) || [], page.visibility)
    );
    page.nextCursor = (data && data.nextCursor) || null;
    page.hasMore = !!page.nextCursor;
    if (page.hasMore && requestedCursor && page.nextCursor === requestedCursor) {
      page.hasMore = false;
    }
    return added;
  }

  function workPageSummary(page) {
    if (!page || !page.items.length) return "没有符合条件的作品";
    return (
      (page.hasMore ? "已加载 " : "共 ") +
      page.items.length +
      " 份作品，来自 " +
      page.groups.length +
      " 个工具" +
      (page.hasMore ? "，向下滚动加载更多" : "")
    );
  }

  function syncWorkPage(page) {
    page.items.forEach(function (item) {
      var source = (item && item.source) || {};
      var id = text(source.toolId).trim();
      if (id && !page.toolNames[id] && source.toolName) {
        page.toolNames[id] = text(source.toolName).trim();
      }
    });
    var previously = page.groupMap || {};
    var groups = groupWorksByTool(page.items, page.toolNames);
    groups.forEach(function (group) {
      var prior = previously[group.key];
      if (prior) {
        group.hasMore = !!prior.hasMore;
        group.serverCursor = prior.serverCursor || null;
        group.serverLoaded = !!prior.serverLoaded;
        group.loading = !!prior.loading;
      } else {
        group.hasMore = !!page.hasMore;
        group.serverCursor = null;
        group.serverLoaded = false;
        group.loading = false;
      }
      if (!group.toolId) group.hasMore = false;
      if (!page.hasMore) group.hasMore = false;
    });
    var groupMap = {};
    groups.forEach(function (group) {
      groupMap[group.key] = group;
    });
    page.groups = groups;
    page.groupMap = groupMap;
    state.toolNames = page.toolNames;
    state.workGroupContext = {
      query: page.query,
      scope: page.visibility,
      toolNames: page.toolNames,
      groups: groupMap,
    };
  }

  function renderWorksPage(page) {
    var list = $("waWorkList");
    var summary = $("waWorkSummary");
    if (page.groups.length) {
      list.innerHTML = page.groups.map(workGroupCard).join("");
      lockWorkGroupHeights();
    } else if (page.query) {
      list.innerHTML =
        '<div class="wa-empty">没有找到符合条件的作品。可以清空搜索词或放宽范围后再试。</div>';
    } else {
      list.innerHTML =
        '<div class="wa-empty wa-empty--action"><span>还没有作品。</span>' +
        '<a class="wa-btn wa-btn--small" href="#tools">去使用工具创作</a></div>';
    }
    if (summary) summary.textContent = workPageSummary(page);
    updatePaginationUi("works", page);
  }

  async function loadWorks() {
    var sequence = beginRequest("works");
    var query = ($("waWorkQuery").value || "").trim();
    var visibility = $("waWorkScope").value || "mine";
    var list = $("waWorkList");
    var summary = $("waWorkSummary");
    var page = {
      sequence: sequence,
      query: query,
      visibility: visibility,
      nextCursor: null,
      hasMore: false,
      loading: false,
      items: [],
      seen: Object.create(null),
      toolNames: {},
      groups: [],
      groupMap: {},
    };
    state.worksPage = page;
    updatePaginationUi("works", null);
    setBusy(list, true);
    if (summary) summary.textContent = "";
    list.innerHTML = '<div class="wa-empty wa-loading">正在读取作品…</div>';
    try {
      // 作品列表始终只围绕自己创建的作品筛选：已公开 / 全部 都只在
      // 当前账号的作品里过滤，不能因为范围切换把其他人的作品筛出来。
      var params = { scope: "mine", limit: 50 };
      if (query) params.query = query;
      // 作品条目只来自 works.list（服务端查询 questionData）；tools.search
      // 仅用于给分组卡片补工具名称，失败时显示「未命名工具」，不影响作品列表。
      var results = await Promise.all([
        runAction("works.list", params),
        runAction("tools.search", {
          scope: "all",
          callableOnly: false,
          // 动作契约限制 limit 为 1–50；超过会被服务端以 400 拒绝。
          limit: 50,
        }).catch(function () {
          return { items: [] };
        }),
      ]);
      if (!isLatestRequest("works", sequence) || state.worksPage !== page) {
        return;
      }
      ((results[1] && results[1].items) || []).forEach(function (tool) {
        if (tool && tool.id && tool.name) {
          page.toolNames[String(tool.id)] = tool.name;
        }
      });
      mergeWorkListResult(page, results[0], null);
      // 当前页按可见性筛选后为空、但后面还有作品时，自动继续读取，
      // 直到找到匹配项或读到底，避免「未公开」首屏误显示为空态、点
      // 「加载更多」才冒出来。
      while (!page.items.length && page.hasMore) {
        var cursor = page.nextCursor;
        var nextParams = { scope: "mine", limit: 50 };
        if (query) nextParams.query = query;
        if (cursor) nextParams.cursor = cursor;
        var nextPage = await runAction("works.list", nextParams);
        if (
          state.worksPage !== page ||
          !isLatestRequest("works", sequence)
        ) {
          return;
        }
        mergeWorkListResult(page, nextPage, cursor);
      }
      syncWorkPage(page);
      renderWorksPage(page);
    } catch (error) {
      if (!isLatestRequest("works", sequence)) return;
      page.hasMore = false;
      if (summary) summary.textContent = "";
      list.innerHTML = retryMarkup("works");
      handleError(error);
    } finally {
      if (isLatestRequest("works", sequence)) {
        setBusy(list, false);
        updatePaginationUi("works", page);
      }
    }
  }

  async function loadMoreWorks() {
    var page = state.worksPage;
    if (!page || page.loading || !page.hasMore) return;
    page.loading = true;
    updatePaginationUi("works", page);
    setBusy($("waWorkList"), true);
    try {
      while (page.hasMore) {
        var cursor = page.nextCursor;
        var params = { scope: "mine", limit: 50 };
        if (page.query) params.query = page.query;
        if (cursor) params.cursor = cursor;
        var data = await runAction("works.list", params);
        if (
          state.worksPage !== page ||
          !isLatestRequest("works", page.sequence)
        ) {
          return;
        }
        var added = mergeWorkListResult(page, data, cursor);
        if (!added.length && page.hasMore) continue;
        break;
      }
      if (state.worksPage !== page || !isLatestRequest("works", page.sequence)) {
        return;
      }
      var scrollPositions = captureWorkGroupScroll();
      syncWorkPage(page);
      renderWorksPage(page);
      restoreWorkGroupScroll(scrollPositions);
    } catch (error) {
      if (state.worksPage === page && isLatestRequest("works", page.sequence)) {
        handleError(error);
      }
    } finally {
      page.loading = false;
      if (state.worksPage === page && isLatestRequest("works", page.sequence)) {
        setBusy($("waWorkList"), false);
        updatePaginationUi("works", page);
      }
    }
  }

  function paginationNearViewport(id) {
    var box = $(id);
    if (!box || box.hidden) return false;
    var rect = box.getBoundingClientRect();
    var viewportHeight =
      window.innerHeight || document.documentElement.clientHeight || 0;
    return rect.top <= viewportHeight + 160;
  }

  function checkPaginationOnScroll() {
    if (
      state.view === "tools" &&
      state.toolsPage &&
      state.toolsPage.hasMore &&
      !state.toolsPage.loading &&
      paginationNearViewport("waToolPagination")
    ) {
      loadMoreTools();
      return;
    }
    if (
      state.view === "works" &&
      state.worksPage &&
      state.worksPage.hasMore &&
      !state.worksPage.loading &&
      paginationNearViewport("waWorkPagination")
    ) {
      loadMoreWorks();
    }
  }

  function schedulePaginationCheck() {
    if (paginationScrollQueued) return;
    paginationScrollQueued = true;
    var run = function () {
      paginationScrollQueued = false;
      checkPaginationOnScroll();
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(run);
    } else {
      window.setTimeout(run, 16);
    }
  }

  function openDialog(title, html) {
    $("waDialogTitle").textContent = title;
    $("waDialogBody").innerHTML = html;
    var dialog = $("waDialog");
    if (!dialog.open) dialog.showModal();
    schedulePreviewLayout();
  }

  function closeDialog() {
    var dialog = $("waDialog");
    if (dialog.open) dialog.close();
  }

  function visibilityText(value) {
    return visibilityLabel(value);
  }

  function visibilityLabel(value) {
    if (value === "public") return "公开可访问";
    if (value === "unlisted") return "凭链接可见";
    return "仅自己可见";
  }

  function versionBadges(tool, version) {
    var out = [];
    if (tool.publishedVersionId === version.id) out.push(badge("当前已发布", "green"));
    if (tool.draftVersionId === version.id) out.push(badge("当前草稿", "red"));
    if (!out.length) out.push(badge("历史版本"));
    out.push(badge(version.validation && version.validation.status === "passed" ? "已校验" : "未校验"));
    return out.join("");
  }

  function renderToolDetail() {
    var detail = state.toolDetail;
    var tool = detail.tool;
    var versions = detail.versions || [];
    var owner = isOwner(tool);
    // 草稿版本也可以运行（只有所有者可以运行自己的草稿）。
    var canRunDraft = owner && !!tool.draftVersionId;
    var runOptions = [];
    if (tool.publishedVersionId) {
      runOptions.push({ id: tool.publishedVersionId, label: "已发布版本" });
    }
    if (canRunDraft && tool.draftVersionId !== tool.publishedVersionId) {
      runOptions.push({ id: tool.draftVersionId, label: "草稿版本" });
    }
    var hasRunVersion = runOptions.length > 0;
    var runLabel = tool.publishedVersionId ? "调试工具" : "调试草稿";
    var runHint = tool.publishedVersionId
      ? runOptions.length > 1
        ? "可以选择调试已发布版本或草稿版本。草稿版本只对你自己可见，调试成功后同样会生成一份作品。"
        : "将使用当前已发布版本，并在成功后生成一份作品。"
      : "当前没有已发布版本，也可以直接调试草稿版本（仅对你可见），并在成功后生成一份作品。";
    var activeTab = detail.tab === "edit" ? "edit" : "debug";
    var html = "";
    html += '<div class="wa-detail-summary">';
    html += badge(owner ? "我的工具" : "公开工具", owner ? "red" : "");
    html += badge(visibilityText(tool.visibility));
    html += badge(tool.lifecycle === "archived" ? "已归档" : "启用中");
    html += "</div>";
    html += '<p class="wa-detail-lede">' + esc(tool.summary || "暂无简介") + "</p>";

    // 非所有者只能打开工具页面使用，不提供修改或调试入口。
    if (!owner) {
      html +=
        '<div class="wa-actions-row">' +
        '<a class="wa-btn wa-btn--primary" href="' +
        esc(toolPageUrl(tool)) +
        '" target="_blank" rel="noopener">打开工具页面<span aria-hidden="true"> ↗</span></a>' +
        "</div>";
      return html;
    }

    html +=
      '<div class="wa-tabs" role="tablist" aria-label="工具操作">' +
      '<button class="wa-tab" id="waToolTabDebug" type="button" role="tab" aria-controls="waToolPanelDebug" aria-selected="' +
      (activeTab === "debug" ? "true" : "false") +
      '" tabindex="' +
      (activeTab === "debug" ? "0" : "-1") +
      '" data-wa-tool-tab="debug">调试工具</button>' +
      '<button class="wa-tab" id="waToolTabEdit" type="button" role="tab" aria-controls="waToolPanelEdit" aria-selected="' +
      (activeTab === "edit" ? "true" : "false") +
      '" tabindex="' +
      (activeTab === "edit" ? "0" : "-1") +
      '" data-wa-tool-tab="edit">修改工具</button>' +
      "</div>" +
      '<div class="wa-tabpanel" id="waToolPanelDebug" role="tabpanel" aria-labelledby="waToolTabDebug"' +
      (activeTab === "debug" ? "" : " hidden") +
      ">";

    html += '<section class="wa-section">';
    if (hasRunVersion) {
      html += "<p>" + esc(runHint) + "</p>";
      html +=
        '<p class="wa-notice wa-notice--inline" role="note">调试成功会生成一份作品。新作品默认公开可访问；生成后可在「作品」列表把它的可见性切换为「仅自己可见」。</p>';
      if (runOptions.length > 1) {
        html +=
          '<label class="wa-label" for="waRunVersionSelect">调试版本</label>' +
          '<select class="wa-select" id="waRunVersionSelect" style="width:100%;margin-bottom:12px">' +
          runOptions
            .map(function (option) {
              return (
                '<option value="' +
                esc(option.id) +
                '">' +
                esc(option.label) +
                " · " +
                esc(shortId(option.id)) +
                "</option>"
              );
            })
            .join("") +
          "</select>";
      }
      html +=
        '<label class="wa-label" for="waRunContext">给工具的输入</label>' +
        '<textarea class="wa-textarea" id="waRunContext" rows="4" placeholder="输入资料、问题或生成要求…"></textarea>' +
        '<div class="wa-actions-row"><button class="wa-btn wa-btn--primary" id="waRunBtn" type="button">' +
        esc(runLabel) +
        "</button></div>";
    } else {
      html += '<p>这个工具还没有可调试的版本。先在「修改工具」里生成并发布版本。</p>';
    }
    html += "</section>";
    html +=
      '<section class="wa-section" id="waToolResultSection"' +
      (detail.debugResult ? "" : " hidden") +
      ">" +
      '<div id="waToolRunDetails">' +
      debugRunDetailsMarkup(detail) +
      "</div>" +
      '<div class="wa-preview-head"><h3>调试结果作品</h3>' +
      previewModeSwitcher() +
      "</div>" +
      '<div class="' +
      previewWrapClass() +
      '" id="waToolResultPreview"></div>' +
      "</section></div>";

    html +=
      '<div class="wa-tabpanel" id="waToolPanelEdit" role="tabpanel" aria-labelledby="waToolTabEdit"' +
      (activeTab === "edit" ? "" : " hidden") +
      ">";

    if (owner) {
      html += '<section class="wa-section">';
      html += '<p>修改工具会生成一个新的草稿版本，不会改变当前已发布版本；旧作品也不受影响。</p>';
      if (tool.draftVersionId) {
        html +=
          '<label class="wa-label" for="waReviseToolRequest">修改要求</label>' +
          '<textarea class="wa-textarea" id="waReviseToolRequest" rows="3" placeholder="例如：增加负责人和截止时间字段，输出更简洁。"></textarea>' +
          '<div class="wa-actions-row"><button class="wa-btn" id="waReviseToolBtn" type="button">生成新草稿版本</button></div>';
      } else {
        html += "<p>当前没有草稿版本可以继续修改。</p>";
      }
      html += "</section>";

      html += '<section class="wa-section"><h3>发布</h3>';
      if (versions.length) {
        html +=
          '<p>只有通过校验的版本才能发布。发布后，调用方可以按你选择的可见性发现或凭 ID 访问它。</p>' +
          '<div class="wa-form-row">' +
          '<label class="wa-label" for="waPublishVersion">版本</label>' +
          '<select class="wa-select" id="waPublishVersion" style="flex:1 1 180px">' +
          versions
            .map(function (version) {
              var selected =
                version.id === (tool.draftVersionId || tool.publishedVersionId)
                  ? " selected"
                  : "";
              return (
                '<option value="' +
                esc(version.id) +
                '"' +
                selected +
                ">v" +
                esc(version.versionNumber) +
                " · " +
                esc(shortId(version.id)) +
                "</option>"
              );
            })
            .join("") +
          "</select>" +
          '<select class="wa-select" id="waPublishVisibility" aria-label="可见性">' +
          ["private", "unlisted", "public"]
            .map(function (visibility) {
              return (
                '<option value="' +
                visibility +
                '"' +
                (tool.visibility === visibility ? " selected" : "") +
                ">" +
                visibilityText(visibility) +
                "</option>"
              );
            })
            .join("") +
          "</select>" +
          "</div>" +
          '<div class="wa-actions-row">' +
          actionGroup(
            '<button class="wa-btn wa-btn--primary" id="waPublishBtn" type="button">发布所选版本</button>' +
              (tool.publishedVersionId
                ? '<button class="wa-btn" id="waUnpublishBtn" type="button">取消发布</button>'
                : "")
          ) +
          "</div>";
      } else {
        html += "<p>还没有版本可发布。</p>";
      }
      html += "</section>";
    } else {
      html +=
        '<section class="wa-section"><p class="wa-muted">你正在查看一个公开工具。只有所有者可以修改或发布它。</p></section>';
    }

    html += '<section class="wa-section"><h3>版本</h3><div class="wa-version-list">';
    if (!versions.length) {
      html += '<div class="wa-empty">还没有版本。</div>';
    } else {
      html += versions
        .map(function (version) {
          var current = version.id === tool.draftVersionId || version.id === tool.publishedVersionId;
          return (
            '<div class="wa-version-row' +
            (current ? " is-current" : "") +
            '">' +
            "<span><strong>v" +
            esc(version.versionNumber) +
            "</strong> · <code>" +
            esc(shortId(version.id)) +
            "</code></span>" +
            "<span>" +
            versionBadges(tool, version) +
            "</span>" +
            "<span class=\"wa-muted\">" +
            esc(version.changeSummary || "") +
            "</span></div>"
          );
        })
        .join("");
    }
    html += "</div></section>";
    html +=
      '<section class="wa-section">' +
      '<div class="wa-preview-head"><h3>工具页面预览</h3>' +
      previewModeSwitcher() +
      "</div>" +
      '<div class="' +
      previewWrapClass() +
      '" id="waToolPreview"></div>' +
      "</section>";
    html += "</div>";
    return html;
  }

  function switchToolDetailTab(tab) {
    var detail = state.toolDetail;
    if (!detail) return;
    var active = tab === "edit" ? "edit" : "debug";
    detail.tab = active;
    var tabs = document.querySelectorAll("#waDialogBody [data-wa-tool-tab]");
    Array.prototype.forEach.call(tabs, function (button) {
      var selected = button.getAttribute("data-wa-tool-tab") === active;
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.setAttribute("tabindex", selected ? "0" : "-1");
    });
    var debugPanel = $("waToolPanelDebug");
    var editPanel = $("waToolPanelEdit");
    if (debugPanel) debugPanel.hidden = active !== "debug";
    if (editPanel) editPanel.hidden = active !== "edit";
    // 隐藏的预览容器宽度为 0，切回可见后需要重新计算缩放。
    layoutPreviewFrames();
  }

  function bindToolDetail() {
    bindPreviewModeControls();
    var runBtn = $("waRunBtn");
    if (runBtn) {
      runBtn.addEventListener("click", function () {
        runSelectedTool();
      });
    }
    var reviseBtn = $("waReviseToolBtn");
    if (reviseBtn) {
      reviseBtn.addEventListener("click", function () {
        reviseSelectedTool();
      });
    }
    var publishBtn = $("waPublishBtn");
    if (publishBtn) {
      publishBtn.addEventListener("click", function () {
        publishSelectedTool();
      });
    }
    var unpublishBtn = $("waUnpublishBtn");
    if (unpublishBtn) {
      unpublishBtn.addEventListener("click", function () {
        unpublishSelectedTool();
      });
    }
    var toolTabs = document.querySelectorAll(
      "#waDialogBody [data-wa-tool-tab]"
    );
    Array.prototype.forEach.call(toolTabs, function (button, index) {
      button.addEventListener("click", function () {
        switchToolDetailTab(button.getAttribute("data-wa-tool-tab"));
      });
      button.addEventListener("keydown", function (event) {
        if (
          event.key !== "ArrowLeft" &&
          event.key !== "ArrowRight" &&
          event.key !== "Home" &&
          event.key !== "End"
        ) {
          return;
        }
        event.preventDefault();
        var next = index;
        if (event.key === "ArrowRight") {
          next = (index + 1) % toolTabs.length;
        } else if (event.key === "ArrowLeft") {
          next = (index - 1 + toolTabs.length) % toolTabs.length;
        } else if (event.key === "Home") {
          next = 0;
        } else if (event.key === "End") {
          next = toolTabs.length - 1;
        }
        var target = toolTabs[next];
        switchToolDetailTab(target.getAttribute("data-wa-tool-tab"));
        target.focus();
      });
    });
  }

  async function openTool(toolId, options) {
    var focusTarget = options && options.focus;
    var requestedTab =
      (options && options.tab) === "edit" || focusTarget === "edit"
        ? "edit"
        : "debug";
    openDialog("工具", '<div class="wa-empty wa-loading">正在读取工具…</div>');
    try {
      var results = await Promise.all([
        runAction("tools.get", { toolId: toolId }),
        runAction("tools.listVersions", { toolId: toolId, limit: 50 }),
      ]);
      state.toolDetail = {
        tool: results[0].tool,
        publishedVersion: results[0].publishedVersion,
        draftVersion: results[0].draftVersion,
        versions: results[1].items || [],
        tab: requestedTab,
      };
      if (!state.toolDetail.tool) throw new Error("工具不存在。");
      $("waDialogTitle").textContent = state.toolDetail.tool.name;
      $("waDialogBody").innerHTML = renderToolDetail();
      bindToolDetail();
      renderToolPreview(state.toolDetail.tool);
      if (focusTarget === "run" || focusTarget === "debug") {
        var runInput = $("waRunContext");
        if (runInput) {
          try {
            runInput.focus({ preventScroll: true });
            if (typeof runInput.scrollIntoView === "function") {
              runInput.scrollIntoView({ block: "center" });
            }
          } catch (error) {
            runInput.focus();
          }
        }
      } else if (focusTarget === "edit") {
        var reviseInput = $("waReviseToolRequest");
        if (reviseInput) {
          try {
            reviseInput.focus({ preventScroll: true });
            if (typeof reviseInput.scrollIntoView === "function") {
              reviseInput.scrollIntoView({ block: "center" });
            }
          } catch (error) {
            reviseInput.focus();
          }
        }
      }
    } catch (error) {
      $("waDialogBody").innerHTML =
        '<div class="wa-inline-message">' + esc(error.message || "读取工具失败。") + "</div>";
      handleError(error);
    }
  }

  async function runSelectedTool() {
    var detail = state.toolDetail;
    if (!detail) return;
    if (!isOwner(detail.tool)) {
      showToast("只有工具所有者可以调试。", true);
      return;
    }
    var inputText = ($("waRunContext").value || "").trim();
    if (!inputText) {
      showToast("请先填写要交给工具的内容。", true);
      $("waRunContext").focus();
      return;
    }
    var tool = detail.tool;
    var versionSelect = $("waRunVersionSelect");
    var versionId =
      (versionSelect && versionSelect.value) ||
      tool.publishedVersionId ||
      tool.draftVersionId;
    var button = $("waRunBtn");
    if (button) button.disabled = true;
    var previousResult = detail.debugResult || null;
    detail.debugRunning = true;
    detail.debugError = "";
    detail.debugResult = {
      runId: "",
      workId: null,
      workRevisionId: null,
      prompt: "",
      reasoning: "",
      result: "",
    };
    var resultSection = $("waToolResultSection");
    if (resultSection) {
      resultSection.hidden = false;
      if (typeof resultSection.scrollIntoView === "function") {
        resultSection.scrollIntoView({ block: "nearest" });
      }
    }
    var resultPreview = $("waToolResultPreview");
    if (resultPreview) resultPreview.innerHTML = "";
    renderDebugRunDetails(detail);
    try {
      var run = await runAction(
        "tools.run",
        {
          toolId: tool.id,
          versionId: versionId,
          input: { context: inputText },
        },
        {
          write: true,
          stream: true,
          onProgress: function (event) {
            if (state.toolDetail !== detail || !event) return;
            if (event.type === "prompt" && typeof event.text === "string") {
              detail.debugResult.prompt = event.text;
              setDebugTextNode("waToolRunPromptText", event.text, false);
            } else if (event.type === "reasoning") {
              var reasoning =
                typeof event.text === "string"
                  ? event.text
                  : (detail.debugResult.reasoning || "") +
                    (event.delta || "");
              detail.debugResult.reasoning = reasoning;
              setDebugTextNode("waToolRunReasoningText", reasoning, true);
            } else if (event.type === "content") {
              var content =
                typeof event.text === "string"
                  ? event.text
                  : (detail.debugResult.result || "") +
                    (event.delta || "");
              detail.debugResult.result = content;
              setDebugTextNode("waToolRunResultText", content, true);
            }
          },
        }
      );
      if (state.toolDetail !== detail) return;
      detail.debugRunning = false;
      detail.debugError = "";
      detail.debugResult = {
        runId: run.id,
        workId: run.workId,
        workRevisionId: run.workRevisionId,
        prompt: typeof run.prompt === "string" ? run.prompt : "",
        reasoning: typeof run.reasoning === "string" ? run.reasoning : "",
        result: typeof run.result === "string" ? run.result : "",
      };
      renderDebugRunDetails(detail);
      renderDebugResultPreview(detail);
      showToast("已生成作品，已在对话框中显示预览。");
      await refreshDataViews();
    } catch (error) {
      if (state.toolDetail === detail) {
        detail.debugRunning = false;
        detail.debugError =
          error && error.message ? error.message : "调试运行失败。";
        if (error && error.code === "CANCELLED") {
          detail.debugResult = previousResult;
          detail.debugError = "";
        }
        if (!detail.debugResult) {
          var section = $("waToolResultSection");
          if (section) section.hidden = true;
        } else {
          renderDebugRunDetails(detail);
          renderDebugResultPreview(detail);
        }
      }
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function reviseSelectedTool() {
    var detail = state.toolDetail;
    if (!detail) return;
    if (!isOwner(detail.tool)) {
      showToast("只有工具所有者可以修改。", true);
      return;
    }
    var request = ($("waReviseToolRequest").value || "").trim();
    if (!request) {
      showToast("请先填写修改要求。", true);
      $("waReviseToolRequest").focus();
      return;
    }
    var tool = detail.tool;
    if (!tool.draftVersionId) {
      showToast("当前没有草稿版本可修改。", true);
      return;
    }
    var button = $("waReviseToolBtn");
    if (button) button.disabled = true;
    try {
      await runAction(
        "tools.revise",
        {
          toolId: tool.id,
          baseVersionId: tool.draftVersionId,
          expectedDraftVersionId: tool.draftVersionId,
          request: request,
        },
        { write: true }
      );
      showToast("已生成新的草稿版本。");
      await openTool(tool.id, { tab: "edit" });
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function publishSelectedTool() {
    var detail = state.toolDetail;
    if (!detail) return;
    var tool = detail.tool;
    if (!isOwner(tool)) {
      showToast("只有工具所有者可以发布。", true);
      return;
    }
    var versionId = $("waPublishVersion").value;
    var visibility = $("waPublishVisibility").value;
    if (!versionId) return;
    var button = $("waPublishBtn");
    if (button) button.disabled = true;
    try {
      await runAction(
        "tools.publish",
        {
          toolId: tool.id,
          versionId: versionId,
          expectedPublishedVersionId: tool.publishedVersionId || null,
          visibility: visibility,
        },
        { write: true }
      );
      showToast("已发布版本 " + shortId(versionId) + "。");
      await openTool(tool.id, { tab: "edit" });
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function unpublishSelectedTool() {
    var detail = state.toolDetail;
    if (!detail) return;
    var tool = detail.tool;
    if (!isOwner(tool)) {
      showToast("只有工具所有者可以取消发布。", true);
      return;
    }
    if (!tool.publishedVersionId) return;
    var button = $("waUnpublishBtn");
    if (button) button.disabled = true;
    try {
      await runAction(
        "tools.unpublish",
        {
          toolId: tool.id,
          expectedPublishedVersionId: tool.publishedVersionId,
        },
        { write: true }
      );
      showToast("已取消发布，历史版本和作品都保留。");
      await openTool(tool.id, { tab: "edit" });
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  function prettyResult(value) {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch (error) {
      return text(value);
    }
  }

  function renderRevisionPreview(revision) {
    var box = $("waWorkPreview");
    if (!box) return;
    box.innerHTML = "";
    var detail = state.workDetail;
    var work = detail && detail.work;
    var source = (work && work.source) || {};
    if (source.toolId && revision && revision.id) {
      var frame = document.createElement("iframe");
      frame.className = "wa-preview-frame";
      frame.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
      );
      frame.setAttribute("title", "作品链接预览：" + text(work.title || "作品"));
      frame.setAttribute("src", skillPageUrl(source.toolId, revision.id));
      appendPreviewFrame(box, frame);
      return;
    }
    var content = (revision && revision.content) || {};
    var value = text(content.text);
    var mediaType = text(content.mediaType);
    if (mediaType === "text/html" || /^\s*<(?:!doctype\s+html|html|body|main|div|section|svg)[\s>]/i.test(value)) {
      var legacyFrame = document.createElement("iframe");
      legacyFrame.className = "wa-preview-frame";
      legacyFrame.setAttribute("sandbox", "");
      legacyFrame.setAttribute("title", "作品预览");
      legacyFrame.srcdoc = value;
      appendPreviewFrame(box, legacyFrame);
      return;
    }
    var pre = document.createElement("pre");
    pre.className = "wa-preview";
    pre.textContent =
      mediaType === "application/json" ? prettyResult(value) : value;
    box.appendChild(pre);
  }

  function renderToolPreview(tool) {
    var box = $("waToolPreview");
    if (!box) return;
    box.innerHTML = "";
    if (!tool || !tool.id) return;
    var frame = document.createElement("iframe");
    frame.className = "wa-preview-frame";
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
    );
    frame.setAttribute("title", "工具页面预览：" + text(tool.name || "工具"));
    frame.setAttribute("src", toolPageUrl(tool));
    appendPreviewFrame(box, frame);
  }

  function renderDebugResultPreview(detail) {
    var box = $("waToolResultPreview");
    if (!box) return;
    box.innerHTML = "";
    var result = detail && detail.debugResult;
    if (!result || !result.workRevisionId || !detail.tool) return;
    var frame = document.createElement("iframe");
    frame.className = "wa-preview-frame";
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
    );
    frame.setAttribute("title", "调试结果作品预览");
    frame.setAttribute(
      "src",
      skillPageUrl(detail.tool.id, result.workRevisionId)
    );
    appendPreviewFrame(box, frame);
  }

  function debugRunDetailsMarkup(detail) {
    var result = detail && detail.debugResult;
    if (!result) return "";
    var running = !!detail.debugRunning;
    function block(title, hint, field, emptyText, pendingText, id) {
      var value = typeof result[field] === "string" ? result[field] : "";
      var html =
        '<div class="wa-debug-block"><h3>' +
        esc(title) +
        " <small>" +
        esc(hint) +
        "</small></h3>";
      if (value) {
        html +=
          '<pre class="wa-preview wa-debug-text" id="' +
          id +
          '" aria-label="' +
          esc(title) +
          '" tabindex="0">' +
          esc(value) +
          "</pre>";
      } else if (running) {
        html +=
          '<pre class="wa-preview wa-debug-text is-pending" id="' +
          id +
          '" aria-label="' +
          esc(title) +
          '" tabindex="0">' +
          esc(pendingText) +
          "</pre>";
      } else {
        html += '<p class="wa-muted">' + esc(emptyText) + "</p>";
      }
      return html + "</div>";
    }
    var errorHtml = detail.debugError
      ? '<p class="wa-debug-error" role="alert">' +
        esc(detail.debugError) +
        "</p>"
      : "";
    return (
      '<div class="wa-debug-output">' +
      errorHtml +
      block(
        "执行结果",
        "模型输出原文",
        "result",
        "本次运行没有返回执行结果文本。",
        "正在生成执行结果…",
        "waToolRunResultText"
      ) +
      block(
        "推理过程",
        "模型思考文本",
        "reasoning",
        "本次运行的模型没有返回推理过程文本。",
        "等待模型返回推理过程…",
        "waToolRunReasoningText"
      ) +
      block(
        "过程提示",
        "实际发送给模型的完整提示",
        "prompt",
        "服务没有返回本次运行的过程提示。",
        "正在准备完整过程提示…",
        "waToolRunPromptText"
      ) +
      "</div>"
    );
  }

  function renderDebugRunDetails(detail) {
    var box = $("waToolRunDetails");
    if (!box) return;
    box.innerHTML = debugRunDetailsMarkup(detail);
  }

  function setDebugTextNode(id, value, followBottom) {
    var node = $(id);
    if (!node) return;
    var nearBottom =
      node.scrollHeight - node.scrollTop - node.clientHeight < 48;
    node.textContent = value;
    node.classList.remove("is-pending");
    if (followBottom && nearBottom) {
      node.scrollTop = node.scrollHeight;
    }
  }

  function originLabel(origin) {
    if (origin === "generated") return "运行生成";
    if (origin === "edited") return "AI 修改";
    if (origin === "restored") return "恢复";
    if (origin === "forked") return "分叉";
    if (origin === "published") return "发布（覆盖）";
    if (origin === "imported") return "导入";
    return text(origin);
  }

  function renderWorkDetail() {
    var detail = state.workDetail;
    var work = detail.work;
    var revision = detail.revision;
    var revisions = detail.revisions || [];
    var owner = isOwner(work);
    var selectedId = detail.selectedRevisionId || work.currentRevisionId;
    var selectedRevision = revision;
    for (var i = 0; i < revisions.length; i += 1) {
      if (revisions[i].id === selectedId) {
        selectedRevision = revisions[i];
        break;
      }
    }
    var selectedNumber =
      selectedRevision && selectedRevision.revisionNumber
        ? selectedRevision.revisionNumber
        : "";
    var isCurrent = selectedId === work.currentRevisionId;
    var html = "";
    html += '<div class="wa-detail-summary">';
    html += badge(owner ? "我的作品" : "公开作品", owner ? "red" : "");
    html += badge(visibilityText(work.visibility));
    html += badge(text(work.revisionCount) + " 个版本");
    html += "</div>";
    if (work.source && work.source.toolId) {
      var names =
        (state.workGroupContext && state.workGroupContext.toolNames) || {};
      var sourceName =
        names[work.source.toolId] ||
        text(work.source.toolName).trim() ||
        "未命名工具";
      html +=
        '<p class="wa-work-source">所属工具：<a class="wa-text-link" href="' +
        esc(skillPageUrl(work.source.toolId)) +
        '" target="_blank" rel="noopener">' +
        esc(sourceName) +
        "</a></p>";
    }

    html += '<div class="wa-work-detail-grid">';
    html += '<section class="wa-work-detail__preview">';
    html +=
      '<label class="wa-label" for="waWorkRevisionSelect">查看版本</label>' +
      '<select class="wa-select" id="waWorkRevisionSelect" style="width:100%">' +
      revisions
        .map(function (rev) {
          return (
            '<option value="' +
            esc(rev.id) +
            '"' +
            (rev.id === selectedId ? " selected" : "") +
            ">v" +
            esc(rev.revisionNumber) +
            " · " +
            esc(originLabel(rev.origin)) +
            (rev.id === work.currentRevisionId ? " · 当前" : "") +
            " · " +
            esc(formatDate(rev.createdAt)) +
            "</option>"
          );
        })
        .join("") +
      "</select>" +
      '<div class="wa-preview-toolbar">' +
      previewModeSwitcher() +
      "</div>" +
      '<div class="' +
      previewWrapClass() +
      '" id="waWorkPreview"></div>' +
      (work.source && work.source.toolId
        ? '<div class="wa-actions-row">' +
          '<a class="wa-btn wa-btn--small" href="' +
          esc(skillPageUrl(work.source.toolId, selectedId)) +
          '" target="_blank" rel="noopener">在新页面打开所选版本</a>' +
          "</div>"
        : "");
    html += "</section>";

    html += '<aside class="wa-work-detail__side">';
    if (owner) {
      html += '<section class="wa-section"><h3>继续修改这份作品</h3>';
      if (isCurrent) {
        html +=
          '<p>只作用于这一份作品，不会修改工具，也不会改变其他作品。旧修订会保留。</p>' +
          '<label class="wa-label" for="waWorkReviseRequest">修改要求</label>' +
          '<textarea class="wa-textarea" id="waWorkReviseRequest" rows="4" placeholder="例如：标题改短，保留所有数据，输出更克制。">' +
          esc(detail.reviseDraft || "") +
          "</textarea>" +
          '<div class="wa-actions-row"><button class="wa-btn wa-btn--primary" id="waWorkReviseBtn" type="button">用 AI 修改这份作品</button></div>';
      } else {
        html +=
          "<p>你正在查看历史版本" +
          (selectedNumber ? " v" + esc(selectedNumber) : "") +
          "。继续修改需要先回到当前版本；也可以把这一版恢复为新的当前修订。</p>" +
          '<div class="wa-actions-row"><button class="wa-btn wa-btn--primary" id="waWorkGoCurrent" type="button">回到当前版本</button></div>';
      }
      html += "</section>";
    } else {
      html +=
        '<section class="wa-section"><p class="wa-muted">你正在查看一个公开作品。可以基于它新建作品；修改或恢复只属于所有者。</p></section>';
    }

    html += '<section class="wa-section"><h3>基于这个版本</h3>';
    html +=
      '<div class="wa-actions-row">' +
      actionGroup(
        '<button class="wa-btn" id="waWorkForkBtn" type="button">基于所选版本新建作品</button>' +
          (owner && !isCurrent
            ? '<button class="wa-btn" id="waWorkRestoreBtn" type="button">恢复所选版本（新增修订）</button>'
            : "")
      ) +
      "</div>";
    html += '<p class="wa-muted">分叉会新建一份作品；恢复不会删除当前修订，也不会改写旧修订。</p>';
    html += "</section>";
    html += "</aside></div>";
    return html;
  }

  function bindWorkDetail() {
    bindPreviewModeControls();
    var select = $("waWorkRevisionSelect");
    if (select) {
      select.addEventListener("change", function () {
        loadSelectedWorkRevision();
      });
    }
    var revise = $("waWorkReviseBtn");
    if (revise) {
      revise.addEventListener("click", function () {
        reviseSelectedWork();
      });
    }
    var fork = $("waWorkForkBtn");
    if (fork) {
      fork.addEventListener("click", function () {
        forkSelectedWork();
      });
    }
    var restore = $("waWorkRestoreBtn");
    if (restore) {
      restore.addEventListener("click", function () {
        restoreSelectedWork();
      });
    }
    var goCurrent = $("waWorkGoCurrent");
    if (goCurrent) {
      goCurrent.addEventListener("click", function () {
        var detail = state.workDetail;
        if (!detail) return;
        var select = $("waWorkRevisionSelect");
        if (select) select.value = detail.work.currentRevisionId;
        loadSelectedWorkRevision();
      });
    }
    if (state.workDetail && state.workDetail.revision) {
      renderRevisionPreview(state.workDetail.revision);
    }
  }

  async function openWork(workId) {
    openDialog("作品", '<div class="wa-empty">正在读取作品…</div>');
    try {
      var results = await Promise.all([
        runAction("works.get", { workId: workId }),
        runAction("works.listRevisions", { workId: workId, limit: 50 }),
      ]);
      state.workDetail = {
        work: results[0].work,
        revision: results[0].revision,
        revisions: results[1].items || [],
        selectedRevisionId: results[0].revision.id,
        reviseDraft: "",
        revisionRequest: 0,
      };
      $("waDialogTitle").textContent = state.workDetail.work.title;
      $("waDialogBody").innerHTML = renderWorkDetail();
      bindWorkDetail();
    } catch (error) {
      $("waDialogBody").innerHTML =
        '<div class="wa-inline-message">' + esc(error.message || "读取作品失败。") + "</div>";
      handleError(error);
    }
  }

  async function loadSelectedWorkRevision() {
    var detail = state.workDetail;
    if (!detail) return;
    var draftBox = $("waWorkReviseRequest");
    if (draftBox) detail.reviseDraft = draftBox.value;
    var select = $("waWorkRevisionSelect");
    var revisionId = select ? select.value : "";
    if (!revisionId) return;
    detail.revisionRequest = (detail.revisionRequest || 0) + 1;
    var sequence = detail.revisionRequest;
    try {
      var data = await runAction("works.get", {
        workId: detail.work.id,
        revisionId: revisionId,
      });
      if (state.workDetail !== detail || detail.revisionRequest !== sequence) {
        return;
      }
      detail.revision = data.revision;
      detail.selectedRevisionId = revisionId;
      $("waDialogBody").innerHTML = renderWorkDetail();
      bindWorkDetail();
    } catch (error) {
      handleError(error);
    }
  }

  async function reviseSelectedWork() {
    var detail = state.workDetail;
    if (!detail) return;
    var work = detail.work;
    if (detail.selectedRevisionId !== work.currentRevisionId) {
      showToast("请先切回当前修订，再修改作品。", true);
      return;
    }
    var request = ($("waWorkReviseRequest").value || "").trim();
    if (!request) {
      showToast("请先填写修改要求。", true);
      $("waWorkReviseRequest").focus();
      return;
    }
    var button = $("waWorkReviseBtn");
    if (button) button.disabled = true;
    try {
      await runAction(
        "works.revise",
        {
          workId: work.id,
          baseRevisionId: work.currentRevisionId,
          request: request,
        },
        { write: true }
      );
      showToast("已生成新的作品修订。");
      await openWork(work.id);
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function forkSelectedWork() {
    var detail = state.workDetail;
    if (!detail) return;
    var button = $("waWorkForkBtn");
    if (button) button.disabled = true;
    try {
      var data = await runAction(
        "works.fork",
        {
          workId: detail.work.id,
          revisionId: detail.selectedRevisionId,
        },
        { write: true }
      );
      showToast("已新建一份作品。");
      await openWork(data.work.id);
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function restoreSelectedWork() {
    var detail = state.workDetail;
    if (!detail) return;
    var button = $("waWorkRestoreBtn");
    if (button) button.disabled = true;
    try {
      await runAction(
        "works.restore",
        {
          workId: detail.work.id,
          sourceRevisionId: detail.selectedRevisionId,
          expectedCurrentRevisionId: detail.work.currentRevisionId,
        },
        { write: true }
      );
      showToast("已新增恢复修订，旧修订仍然保留。");
      await openWork(detail.work.id);
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function refreshDataViews() {
    if (!state.user) return;
    try {
      if (state.view === "home") await loadHome();
      else if (state.view === "tools") await loadTools();
      else if (state.view === "works") await loadWorks();
    } catch (error) {
      // 各 loader 已经处理并提示了错误，这里只做兜底。
    }
  }

  async function toggleWorkVisibility(control) {
    var workId = control.getAttribute("data-wa-work-share");
    if (!workId || control.__waBusy) return;
    var makePrivate = control.getAttribute("aria-checked") === "true";
    var visibility = makePrivate ? "private" : "public";
    control.__waBusy = true;
    control.disabled = true;
    control.setAttribute("aria-busy", "true");
    try {
      await runAction(
        "works.setVisibility",
        { workId: workId, visibility: visibility },
        { write: true }
      );
      showToast(
        makePrivate ? "已设为仅自己可见。" : "已恢复公开可访问。"
      );
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      control.__waBusy = false;
      if (control.isConnected) {
        control.disabled = false;
        control.removeAttribute("aria-busy");
      }
    }
  }

  async function toggleToolPublish(control) {
    var toolId = control.getAttribute("data-wa-tool-publish");
    if (!toolId || control.__waBusy) return;
    var makePublished = control.getAttribute("aria-checked") !== "true";
    control.__waBusy = true;
    control.disabled = true;
    control.setAttribute("aria-busy", "true");
    try {
      var detail = await runAction("tools.get", { toolId: toolId });
      var tool = (detail && detail.tool) || {};
      if (makePublished) {
        var versionId = tool.draftVersionId || tool.publishedVersionId;
        if (!versionId) {
          throw new Error("这个工具还没有可发布的版本。");
        }
        await runAction(
          "tools.publish",
          {
            toolId: toolId,
            versionId: versionId,
            expectedPublishedVersionId: tool.publishedVersionId || null,
            visibility: tool.visibility,
          },
          {
            write: true,
            confirmTitle: "确认发布工具",
            confirmDetail: "将使用当前草稿版本发布，草稿版本需要先通过校验。",
          }
        );
        showToast("已发布工具。");
      } else {
        await runAction(
          "tools.unpublish",
          {
            toolId: toolId,
            expectedPublishedVersionId: tool.publishedVersionId || null,
          },
          {
            write: true,
            confirmTitle: "确认取消发布",
            confirmDetail: "取消发布不会删除任何版本或作品。",
          }
        );
        showToast("已取消发布。");
      }
      await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      control.__waBusy = false;
      if (control.isConnected) {
        control.disabled = false;
        control.removeAttribute("aria-busy");
      }
    }
  }

  function publishFormButton(form) {
    return form ? form.querySelector(".wa-publish-form__submit") : null;
  }

  function setPublishFormBusy(form, busy) {
    if (!form) return;
    form.__waBusy = !!busy;
    var button = publishFormButton(form);
    if (button) {
      button.disabled = !!busy;
      button.setAttribute("aria-busy", busy ? "true" : "false");
      button.textContent = busy ? "正在核对目标…" : "发布（覆盖）";
    }
  }

  function setPublishFormError(form, message) {
    if (!form) return;
    var input = form.querySelector('input[name="targetId"]');
    var error = form.querySelector(".wa-publish-form__error");
    if (error) {
      error.textContent = message || "";
      error.hidden = !message;
    }
    if (input) {
      if (message) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  async function publishWorkToTarget(form) {
    if (!form || form.__waBusy) return;
    var input = form.querySelector('input[name="targetId"]');
    var targetId = (input && input.value ? input.value : "").trim();
    var sourceId = form.getAttribute("data-wa-publish-source") || "";
    var revisionId = form.getAttribute("data-wa-publish-version") || "";
    setPublishFormError(form, "");
    if (!targetId) {
      setPublishFormError(form, "请输入目标作品 ID。");
      if (input) input.focus();
      return;
    }
    if (targetId === sourceId) {
      setPublishFormError(form, "目标作品不能与当前作品相同。");
      if (input) input.focus();
      return;
    }
    if (!revisionId) {
      setPublishFormError(form, "当前作品没有可发布的版本。");
      return;
    }
    setPublishFormBusy(form, true);
    try {
      var target = await runAction("works.get", { workId: targetId });
      if (!target || !target.work) {
        throw new Error("目标作品不存在。");
      }
      if (String(target.work.id) === String(sourceId)) {
        setPublishFormError(form, "目标作品不能与当前作品相同。");
        return;
      }
      if (!isOwner(target.work)) {
        setPublishFormError(
          form,
          "只有目标作品的所有者可以发布（覆盖）它。"
        );
        return;
      }
      closeMoreMenus();
      await runAction(
        "works.publishTo",
        {
          workId: sourceId,
          revisionId: revisionId,
          targetWorkId: target.work.id,
          expectedTargetRevisionId: target.work.currentRevisionId,
        },
        {
          write: true,
          confirmTitle: "确认发布（覆盖）作品",
          confirmMessage:
            "确定将当前版本发布（覆盖）到作品「" +
            text(target.work.title || "未命名作品") +
            "」吗？",
          confirmDetail:
            "目标作品 ID：" +
            target.work.id +
            "\n当前版本 dataId：" +
            target.work.currentRevisionId +
            "\n目标会新增一条修订并成为当前版本，旧修订仍保留；源作品不变。",
          confirmLabel: "确认发布（覆盖）",
        }
      );
      showToast("已将当前版本发布（覆盖）到作品 " + shortId(targetId) + "。");
      await refreshDataViews();
    } catch (error) {
      if (error && error.code === "NOT_FOUND") {
        setPublishFormError(form, error.message || "目标作品不存在。");
      } else {
        handleError(error);
      }
    } finally {
      setPublishFormBusy(form, false);
    }
  }

  async function publishToolToTarget(form) {
    if (!form || form.__waBusy) return;
    var input = form.querySelector('input[name="targetId"]');
    var targetId = (input && input.value ? input.value : "").trim();
    var sourceId = form.getAttribute("data-wa-publish-source") || "";
    var versionId = form.getAttribute("data-wa-publish-version") || "";
    setPublishFormError(form, "");
    if (!targetId) {
      setPublishFormError(form, "请输入目标工具 ID。");
      if (input) input.focus();
      return;
    }
    if (targetId === sourceId) {
      setPublishFormError(form, "目标工具不能与当前工具相同。");
      if (input) input.focus();
      return;
    }
    if (!versionId) {
      setPublishFormError(form, "当前工具没有可发布的版本。");
      return;
    }
    setPublishFormBusy(form, true);
    try {
      var targetDetail = await runAction("tools.get", { toolId: targetId });
      var targetTool = targetDetail && targetDetail.tool;
      if (!targetTool) {
        throw new Error("目标工具不存在。");
      }
      if (String(targetTool.id) === String(sourceId)) {
        setPublishFormError(form, "目标工具不能与当前工具相同。");
        return;
      }
      if (!isOwner(targetTool)) {
        setPublishFormError(
          form,
          "只有目标工具的所有者可以发布（覆盖）它。"
        );
        return;
      }
      closeMoreMenus();
      await runAction(
        "tools.publishTo",
        {
          toolId: sourceId,
          versionId: versionId,
          targetToolId: targetId,
          expectedTargetDraftVersionId: targetTool.draftVersionId || null,
          expectedTargetPublishedVersionId:
            targetTool.publishedVersionId || null,
        },
        {
          write: true,
          confirmTitle: "确认发布（覆盖）工具",
          confirmMessage:
            "确定将当前版本发布（覆盖）到工具「" +
            text(targetTool.name || "未命名工具") +
            "」吗？",
          confirmDetail:
            "目标工具 ID：" +
            targetId +
            "\n目标会新增一个版本并同时成为当前草稿与已发布版本，旧版本仍保留；源工具与目标可见性不变。",
          confirmLabel: "确认发布（覆盖）",
        }
      );
      showToast("已将当前版本发布（覆盖）到工具 " + shortId(targetId) + "。");
      await refreshDataViews();
    } catch (error) {
      if (error && error.code === "NOT_FOUND") {
        setPublishFormError(form, error.message || "目标工具不存在。");
      } else {
        handleError(error);
      }
    } finally {
      setPublishFormBusy(form, false);
    }
  }

  async function deleteToolById(toolId, toolName, anchorEl) {
    if (!toolId || state.toolDeleteBusy) return;
    state.toolDeleteBusy = true;
    try {
      var accepted = await showDeletePopover(anchorEl, {
        title: "确认删除工具",
        message: "确定删除工具「" + (toolName || "未命名工具") + "」吗？",
        detail:
          "删除后，该工具及其全部版本将不再显示在工作台；已生成的作品仍会保留。",
        confirmLabel: "删除工具",
      });
      if (!accepted) return;
      await runAction(
        "tools.delete",
        { toolId: toolId },
        {
          write: true,
          // 确认浮层已在点击时同步弹出；服务端 428 的二次确认直接放行，
          // 不再等待首个网络往返后才显示确认 UI。
          confirmWith: function () {
            return true;
          },
        }
      );
      showToast("已删除工具。");
      if (
        state.toolDetail &&
        String(state.toolDetail.tool.id) === String(toolId)
      ) {
        closeDialog();
      }
      var page = state.toolsPage;
      var tool = findToolsPageItem(page, toolId);
      var reloaded = false;
      if (state.view === "tools" && page && tool) {
        var pageScroll = capturePageScroll();
        var list = $("waToolList");
        var summary = $("waToolSummary");
        if (list) setBusy(list, true);
        if (summary) summary.textContent = "正在更新工具列表…";
        reloaded = await reloadToolsAfterDelete(page).catch(function () {
          return false;
        });
        if (list) setBusy(list, false);
        if (reloaded) restorePageScroll(pageScroll);
      }
      if (!reloaded) await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      state.toolDeleteBusy = false;
    }
  }

  async function deleteWorkById(workId, workTitle, anchorEl) {
    if (!workId || state.workDeleteBusy) return;
    state.workDeleteBusy = true;
    try {
      var accepted = await showDeletePopover(anchorEl, {
        title: "确认删除作品",
        message: "确定删除作品「" + (workTitle || "未命名作品") + "」吗？",
        detail: "该作品及其全部修订会一起删除，页面无法撤销。",
        confirmLabel: "删除作品",
      });
      if (!accepted) return;
      await runAction(
        "works.delete",
        { workId: workId },
        {
          write: true,
          // 确认浮层已在点击时同步弹出；服务端 428 的二次确认直接放行。
          confirmWith: function () {
            return true;
          },
        }
      );
      showToast("已删除作品。");
      if (
        state.workDetail &&
        String(state.workDetail.work.id) === String(workId)
      ) {
        closeDialog();
      }
      var page = state.worksPage;
      var work = findWorksPageWork(page, workId);
      var reloaded = false;
      if (state.view === "works" && page && work) {
        var groupKey =
          text(work.source && work.source.toolId).trim() || "__unlinked__";
        var groupEl = workGroupElement(groupKey);
        var summary = $("waWorkSummary");
        if (groupEl) setBusy(groupEl, true);
        if (summary) summary.textContent = "正在更新当前工具分组…";
        reloaded = await reloadWorkGroupAfterDelete(page, work).catch(
          function () {
            return false;
          }
        );
        var refreshedGroupEl = workGroupElement(groupKey);
        if (refreshedGroupEl) setBusy(refreshedGroupEl, false);
      }
      if (!reloaded) await refreshDataViews();
    } catch (error) {
      handleError(error);
    } finally {
      state.workDeleteBusy = false;
    }
  }

  var skillCreatorMounted = false;
  var skillCreatorLoading = false;
  var skillCreatorRetryCount = 0;

  function onSkillCreatorCreated(payload) {
    if (payload && payload.id) {
      showToast("工具已创建，最新工具列表已更新。");
    }
    refreshDataViews();
  }

  function mountSkillCreator() {
    if (skillCreatorMounted || skillCreatorLoading) return;
    var host = $("waSkillCreator");
    if (!host) return;
    if (!window.webCpu || typeof window.webCpu.updateView !== "function") {
      host.innerHTML =
        '<div class="wa-inline-message">创建器脚本尚未加载，请刷新页面重试。</div>';
      return;
    }
    if (!prepareLoginRuntime()) {
      skillCreatorRetryCount += 1;
      if (skillCreatorRetryCount > 25) {
        host.innerHTML =
          '<div class="wa-inline-message">创建器初始化超时，请刷新页面后重试。</div>';
        return;
      }
      window.setTimeout(mountSkillCreator, 200);
      return;
    }
    skillCreatorRetryCount = 0;
    skillCreatorLoading = true;
    try {
      window.webCpu.updateView(
        host,
        {
          url: "/webApps/document/skillCreator.vue",
          className: "ElementVueItem",
        },
        function () {
          skillCreatorLoading = false;
          skillCreatorMounted = true;
          if (
            window.webCpu &&
            webCpu.mitt &&
            typeof webCpu.mitt.on === "function"
          ) {
            webCpu.mitt.on("skillCreator:created", onSkillCreatorCreated);
          }
        }
      );
    } catch (error) {
      skillCreatorLoading = false;
      host.innerHTML =
        '<div class="wa-inline-message">创建器加载失败，请刷新页面重试。</div>';
    }
  }

  function setCreatorOpen(open) {
    var panel = $("waCreatorPanel");
    var toggle = $("waOpenCreator");
    if (!panel) return;
    panel.hidden = !open;
    if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open) {
      if (toggle) {
        try {
          toggle.focus({ preventScroll: true });
        } catch (error) {
          toggle.focus();
        }
      }
      return;
    }
    mountSkillCreator();
    var heading = $("waCreatorHeading");
    if (heading) {
      try {
        heading.focus({ preventScroll: true });
      } catch (error) {
        heading.focus();
      }
    }
    if (typeof panel.scrollIntoView === "function") {
      var reduceMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  }

  function closeMoreMenus(except) {
    var menus = document.querySelectorAll("details.wa-more[open]");
    for (var i = 0; i < menus.length; i += 1) {
      if (menus[i] !== except) menus[i].removeAttribute("open");
    }
  }

  // 作品列表的固定高度分组内部有 overflow-y:auto，绝对定位的浮窗会被裁掉。
  // 浮窗打开时改为视口坐标的 fixed 定位，并根据触发器位置上下翻转 / 收窄。
  function positionMorePanel(menu) {
    if (
      !menu ||
      !menu.open ||
      menu.classList.contains("wa-privacy-hint")
    ) {
      return;
    }
    var trigger = menu.querySelector("summary");
    var panel = menu.querySelector(".wa-more__panel");
    if (!trigger || !panel) return;
    var rect = trigger.getBoundingClientRect();
    var viewportWidth =
      window.innerWidth || document.documentElement.clientWidth || 0;
    var viewportHeight =
      window.innerHeight || document.documentElement.clientHeight || 0;
    if (!viewportWidth || !viewportHeight) return;
    var gutter = 12;
    panel.style.position = "fixed";
    panel.style.right = "auto";
    panel.style.left = "0px";
    panel.style.top = "0px";
    var box = panel.getBoundingClientRect();
    var width = Math.min(
      box.width || 320,
      Math.max(0, viewportWidth - gutter * 2)
    );
    var left = Math.min(
      Math.max(gutter, rect.right - width),
      Math.max(gutter, viewportWidth - gutter - width)
    );
    panel.style.left = left + "px";
    var maxHeight = Math.min(720, viewportHeight - gutter * 2);
    var height = Math.min(panel.scrollHeight || box.height || 0, maxHeight);
    var top = rect.bottom + 10;
    if (height && top + height > viewportHeight - gutter) {
      var availableAbove = rect.top - gutter;
      var availableBelow = viewportHeight - rect.bottom - gutter;
      if (availableAbove >= Math.min(height, availableBelow)) {
        top = rect.top - 10 - height;
      } else if (availableAbove < height && availableBelow < height) {
        // 上下都放不下时靠上铺开，再由 maxHeight 在浮窗内部滚动。
        top = gutter;
      }
    }
    panel.style.top = Math.max(gutter, top) + "px";
    panel.style.maxHeight = maxHeight + "px";
  }

  function repositionOpenMoreMenus() {
    var menus = document.querySelectorAll("details.wa-more[open]");
    for (var i = 0; i < menus.length; i += 1) {
      positionMorePanel(menus[i]);
    }
  }

  // HTML 与脚本/样式是分开缓存的；发布或本地保存时可能出现「新页面配旧脚本」
  // （或反之），这时某个 #wa* 节点会暂时不存在。逐个绑定，缺哪个只跳过哪个，
  // 不能让一个空节点打断 bindStatic，导致登录、搜索、详情全部失效。
  function bindEvent(id, type, handler) {
    var node = $(id);
    if (!node) {
      console.warn("[workspace] 缺少元素 #" + id + "，已跳过 " + type + " 绑定");
      return null;
    }
    node.addEventListener(type, handler);
    return node;
  }

  function bindStatic() {
    bindEvent("waLoginRetry", "click", boot);
    bindEvent("waOpenCreator", "click", function () {
      var panel = $("waCreatorPanel");
      setCreatorOpen(!!(panel && panel.hidden));
    });
    bindEvent("waCreatorClose", "click", function () {
      setCreatorOpen(false);
    });
    bindEvent("waToolSearchBtn", "click", loadTools);
    bindEvent("waWorkSearchBtn", "click", loadWorks);
    bindEvent("waToolQuery", "keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        loadTools();
      }
    });
    bindEvent("waWorkQuery", "keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        loadWorks();
      }
    });
    bindEvent("waToolScope", "change", loadTools);
    bindEvent("waWorkScope", "change", loadWorks);
    bindEvent("waDialogClose", "click", closeDialog);
    var waDialog = bindEvent("waDialog", "click", function (event) {
      if (event.target === waDialog) closeDialog();
    });
    if (waDialog) {
      waDialog.addEventListener("close", function () {
        state.toolDetail = null;
        state.workDetail = null;
        var dialogBody = $("waDialogBody");
        if (dialogBody) dialogBody.innerHTML = "";
      });
    }
    var waConfirmDialog = $("waConfirmDialog");
    if (waConfirmDialog) {
      bindEvent("waConfirmAccept", "click", function () {
        closeConfirmDialog(true);
      });
      bindEvent("waConfirmCancel", "click", function () {
        closeConfirmDialog(false);
      });
      waConfirmDialog.addEventListener("click", function (event) {
        if (event.target === waConfirmDialog) closeConfirmDialog(false);
      });
      waConfirmDialog.addEventListener("cancel", function (event) {
        event.preventDefault();
        closeConfirmDialog(false);
      });
      waConfirmDialog.addEventListener("close", function () {
        if (confirmState.active) closeConfirmDialog(false);
      });
    }
    document.addEventListener("click", function (event) {
      var openMenu = event.target.closest
        ? event.target.closest("details.wa-more")
        : null;
      closeMoreMenus(openMenu);
      if (
        openMenu &&
        event.target.closest &&
        event.target.closest(".wa-menu-link, .wa-menu-action")
      ) {
        // 发布（覆盖）表单提交后再决定是否收起浮窗：目标 ID 未填时浮窗
        // 需要留在原地，方便继续输入。
        if (!event.target.closest(".wa-publish-form")) closeMoreMenus();
      }
      var apiKeyCopyButton = event.target.closest
        ? event.target.closest("[data-wa-api-key-copy]")
        : null;
      if (apiKeyCopyButton) {
        event.preventDefault();
        copyApiKey(apiKeyCopyButton.getAttribute("data-wa-api-key-copy"));
        return;
      }
      var apiKeyRevokeButton = event.target.closest
        ? event.target.closest("[data-wa-api-key-revoke]")
        : null;
      if (apiKeyRevokeButton) {
        event.preventDefault();
        revokeApiKey(
          apiKeyRevokeButton.getAttribute("data-wa-api-key-revoke"),
          apiKeyRevokeButton
        );
        return;
      }
      var apiKeyDismissButton = event.target.closest
        ? event.target.closest("[data-wa-api-key-dismiss]")
        : null;
      if (apiKeyDismissButton) {
        event.preventDefault();
        state.apiKeyReveal = null;
        renderApiKeyManager();
        return;
      }
      var apiKeyRefreshButton = event.target.closest
        ? event.target.closest("[data-wa-api-key-refresh]")
        : null;
      if (apiKeyRefreshButton) {
        event.preventDefault();
        loadApiKeys();
        return;
      }
      var copyPromptButton = event.target.closest
        ? event.target.closest("[data-wa-copy-text]")
        : null;
      if (copyPromptButton) {
        event.preventDefault();
        var promptText = copyPromptButton.getAttribute("data-wa-copy-text") || "";
        copyPlainText(promptText).then(function (copied) {
          showToast(copied ? "已复制。" : "复制失败，请手动选择文本。", !copied);
        });
        return;
      }
      var loadMoreButton = event.target.closest
        ? event.target.closest("[data-wa-load-more]")
        : null;
      if (loadMoreButton) {
        event.preventDefault();
        if (loadMoreButton.getAttribute("data-wa-load-more") === "tools") {
          loadMoreTools();
        } else if (
          loadMoreButton.getAttribute("data-wa-load-more") === "works"
        ) {
          loadMoreWorks();
        }
        return;
      }
      var openCreatorButton = event.target.closest
        ? event.target.closest("[data-wa-open-creator]")
        : null;
      if (openCreatorButton) {
        event.preventDefault();
        if (state.view === "home") {
          setCreatorOpen(true);
        } else if ((window.location.hash || "") === "#create") {
          showView("home").then(function () {
            setCreatorOpen(true);
          });
        } else {
          // 创建器只存在于首页视图；从工具 / 作品 / 连接 AI 页进入时
          // 通过 #create 路由切回首页，再由 hashchange 处理打开创建器。
          window.location.hash = "#create";
        }
        return;
      }
      var retryButton = event.target.closest
        ? event.target.closest("[data-wa-retry-view]")
        : null;
      if (retryButton) {
        event.preventDefault();
        var retryView = retryButton.getAttribute("data-wa-retry-view");
        if (retryView === "home") loadHome();
        else if (retryView === "tools") loadTools();
        else if (retryView === "works") loadWorks();
        return;
      }
      var visibilityButton = event.target.closest
        ? event.target.closest("[data-wa-work-share]")
        : null;
      if (visibilityButton) {
        event.preventDefault();
        toggleWorkVisibility(visibilityButton);
        return;
      }
      var toolPublishButton = event.target.closest
        ? event.target.closest("[data-wa-tool-publish]")
        : null;
      if (toolPublishButton) {
        event.preventDefault();
        toggleToolPublish(toolPublishButton);
        return;
      }
      var toolDeleteButton = event.target.closest
        ? event.target.closest("[data-wa-tool-delete]")
        : null;
      if (toolDeleteButton) {
        event.preventDefault();
        deleteToolById(
          toolDeleteButton.getAttribute("data-wa-tool-delete"),
          toolDeleteButton.getAttribute("data-wa-tool-label"),
          moreMenuAnchor(toolDeleteButton)
        );
        return;
      }
      var workDeleteButton = event.target.closest
        ? event.target.closest("[data-wa-work-delete]")
        : null;
      if (workDeleteButton) {
        event.preventDefault();
        deleteWorkById(
          workDeleteButton.getAttribute("data-wa-work-delete"),
          workDeleteButton.getAttribute("data-wa-work-title"),
          moreMenuAnchor(workDeleteButton)
        );
        return;
      }
      var toolButton = event.target.closest
        ? event.target.closest("[data-wa-tool-detail]")
        : null;
      if (toolButton) {
        event.preventDefault();
        openTool(toolButton.getAttribute("data-wa-tool-detail"), {
          focus: toolButton.getAttribute("data-wa-tool-action"),
        });
        return;
      }
      var workGroupToggle = event.target.closest
        ? event.target.closest("[data-wa-toggle-works]")
        : null;
      if (workGroupToggle) {
        event.preventDefault();
        toggleWorkGroup(workGroupToggle);
        return;
      }
      var moreWorksButton = event.target.closest
        ? event.target.closest("[data-wa-more-works]")
        : null;
      if (moreWorksButton) {
        event.preventDefault();
        loadMoreWorksInGroup(
          moreWorksButton.getAttribute("data-wa-more-works") || ""
        );
        return;
      }
      var workButton = event.target.closest
        ? event.target.closest("[data-wa-work-detail]")
        : null;
      if (workButton) {
        event.preventDefault();
        openWork(workButton.getAttribute("data-wa-work-detail"));
      }
    });
    document.addEventListener("submit", function (event) {
      if (event.target && event.target.id === "waApiKeyForm") {
        event.preventDefault();
        createApiKey();
        return;
      }
      var publishForm =
        event.target && event.target.closest
          ? event.target.closest(".wa-publish-form")
          : null;
      if (!publishForm) return;
      event.preventDefault();
      if (publishForm.getAttribute("data-wa-publish-form") === "work") {
        publishWorkToTarget(publishForm);
      } else {
        publishToolToTarget(publishForm);
      }
    });
    document.addEventListener("input", function (event) {
      if (event.target && event.target.id === "waApiKeyName") {
        state.apiKeyName = event.target.value || "";
        return;
      }
      var publishForm =
        event.target && event.target.closest
          ? event.target.closest(".wa-publish-form")
          : null;
      if (publishForm) setPublishFormError(publishForm, "");
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      var openMenus = document.querySelectorAll("details.wa-more[open]");
      if (!openMenus.length) return;
      event.preventDefault();
      var last = openMenus[openMenus.length - 1];
      closeMoreMenus();
      var trigger = last.querySelector("summary");
      if (trigger && typeof trigger.focus === "function") trigger.focus();
    });
    document.addEventListener(
      "toggle",
      function (event) {
        var menu = event.target;
        if (
          !menu ||
          menu.tagName !== "DETAILS" ||
          !menu.classList.contains("wa-more") ||
          !menu.open
        ) {
          return;
        }
        positionMorePanel(menu);
      },
      true
    );
    document.addEventListener(
      "scroll",
      function (event) {
        if (
          event.target &&
          event.target.closest &&
          event.target.closest(".wa-more__panel")
        ) {
          return;
        }
        closeMoreMenus();
      },
      true
    );
    document.addEventListener(
      "scroll",
      function (event) {
        var list = event.target;
        if (
          !list ||
          !list.classList ||
          !list.classList.contains("wa-work-list") ||
          state.view !== "works" ||
          !state.worksPage
        ) {
          return;
        }
        if (
          list.scrollTop + list.clientHeight <
          list.scrollHeight - 24
        ) {
          return;
        }
        var groupEl = list.closest
          ? list.closest("[data-wa-tool-group]")
          : null;
        if (!groupEl) return;
        loadMoreWorksInGroup(
          groupEl.getAttribute("data-wa-tool-group") || ""
        );
      },
      true
    );
    window.addEventListener("resize", function () {
      schedulePreviewLayout();
      repositionOpenMoreMenus();
    });
    window.addEventListener("scroll", schedulePaginationCheck, {
      passive: true,
    });
    window.addEventListener("hashchange", function () {
      if (!state.user) return;
      if ((window.location.hash || "") === "#create") {
        showView("home").then(function () {
          setCreatorOpen(true);
        });
      } else {
        showView(getViewFromHash());
      }
    });
  }

  bindStatic();
  initAccountLogin();
  boot();
})();
