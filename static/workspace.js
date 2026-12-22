(function () {
  "use strict";

  var VIEWS = new Set(["home", "tools", "works", "connect"]);
  var state = {
    user: null,
    view: "",
    home: null,
    toolDetail: null,
    workDetail: null,
    toastTimer: null,
  };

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

  function badge(label, tone) {
    return '<span class="wa-badge' + (tone ? " wa-badge--" + tone : "") + '">' + esc(label) + "</span>";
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

  async function runAction(action, params, options) {
    var opts = options || {};
    var idempotencyKey = opts.write ? newKey() : "";
    var payload = await sendAction(
      action,
      params,
      idempotencyKey ? { idempotencyKey: idempotencyKey } : {}
    );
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
      var accepted = window.confirm(
        (confirmation.summary || "该操作需要确认。") +
          "\n\n预计消耗：" +
          cost +
          "\n\n只有点击“确定”后才会执行。"
      );
      if (!accepted) {
        var cancelled = new Error("已取消操作。");
        cancelled.code = "CANCELLED";
        throw cancelled;
      }
      payload = await sendAction(action, params, {
        idempotencyKey: idempotencyKey,
        confirmationToken: confirmation.token,
      });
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

  function showLoginGate(message) {
    $("waApp").hidden = true;
    $("waLogin").hidden = false;
    var messageNode = $("waLoginMessage");
    if (messageNode && message) messageNode.textContent = message;
    $("waAccount").textContent = "未登录";
  }

  function updateAccount() {
    var user = state.user || {};
    var name =
      user["name_zh"] ||
      user.name ||
      user.account ||
      (user.folderName ? "账号 " + user.folderName : "");
    $("waAccount").textContent = name || "已登录";
  }

  function showApp() {
    $("waLogin").hidden = true;
    $("waApp").hidden = false;
    updateAccount();
  }

  function getViewFromHash() {
    var value = (window.location.hash || "").replace(/^#/, "");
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
    state.view = target;
    updateNav(target);
    var sections = document.querySelectorAll("[data-wa-view]");
    for (var i = 0; i < sections.length; i++) {
      sections[i].hidden = sections[i].getAttribute("data-wa-view") !== target;
    }
    if (target === "home") await loadHome();
    if (target === "tools") await loadTools();
    if (target === "works") await loadWorks();
  }

  async function boot() {
    try {
      var response = await fetch("/user/getUserData?lang=zh", {
        credentials: "same-origin",
      });
      var payload = await response.json();
      if (!payload || payload.ret !== 0 || !payload.data) {
        showLoginGate("请先登录 TransWeb，再刷新此页面。");
        return;
      }
      state.user = payload.data;
      showApp();
      state.view = "";
      await showView(getViewFromHash());
    } catch (error) {
      showLoginGate("暂时无法确认登录状态，请稍后重试。");
    }
  }

  function miniTool(items) {
    if (!items.length) {
      return '<div class="wa-empty">还没有工具。先描述一个想反复使用的工具。</div>';
    }
    return items
      .map(function (item) {
        var stateBadge = item.callable
          ? badge("可运行", "green")
          : badge("草稿");
        return (
          '<button class="wa-mini-item" type="button" data-wa-open-tool="' +
          esc(item.id) +
          '">' +
          "<span><strong>" +
          esc(item.name) +
          "</strong><small>" +
          esc(item.summary || item.whenToUse || "") +
          "</small></span>" +
          '<span class="wa-mini-item__meta">' +
          stateBadge +
          "</span></button>"
        );
      })
      .join("");
  }

  function miniWork(items) {
    if (!items.length) {
      return '<div class="wa-empty">还没有作品。运行一个工具后，作品会出现在这里。</div>';
    }
    return items
      .map(function (item) {
        return (
          '<button class="wa-mini-item" type="button" data-wa-open-work="' +
          esc(item.id) +
          '">' +
          "<span><strong>" +
          esc(item.title) +
          "</strong><small>" +
          esc(item.outputKind) +
          " · " +
          esc(formatDate(item.updatedAt)) +
          "</small></span>" +
          '<span class="wa-mini-item__meta">' +
          esc(item.revisionCount) +
          " 版</span></button>"
        );
      })
      .join("");
  }

  async function loadHome() {
    var greeting = $("waGreeting");
    var user = state.user || {};
    var name =
      user["name_zh"] || user.name || user.account || "你";
    greeting.textContent = name + "，今天想做什么？";
    var toolsBox = $("waHomeTools");
    var worksBox = $("waHomeWorks");
    toolsBox.innerHTML = '<div class="wa-empty">正在读取工具…</div>';
    worksBox.innerHTML = '<div class="wa-empty">正在读取作品…</div>';
    try {
      var result = await Promise.all([
        runAction("tools.search", {
          scope: "all",
          callableOnly: false,
          limit: 5,
        }),
        runAction("works.list", { scope: "mine", limit: 5 }),
      ]);
      state.home = { tools: result[0].items || [], works: result[1].items || [] };
      toolsBox.innerHTML = miniTool(state.home.tools);
      worksBox.innerHTML = miniWork(state.home.works);
    } catch (error) {
      toolsBox.innerHTML = '<div class="wa-empty">读取工具失败。</div>';
      worksBox.innerHTML = '<div class="wa-empty">读取作品失败。</div>';
      handleError(error);
    }
  }

  function toolCard(tool) {
    var tags = (tool.tags || [])
      .slice(0, 3)
      .map(function (tag) {
        return badge(tag);
      })
      .join("");
    var availability = tool.publishedVersionId
      ? badge("已发布", "green")
      : badge("草稿");
    var ownership = tool.ownership === "mine" ? badge("我的", "red") : badge("公开");
    return (
      '<article class="wa-card">' +
      '<div class="wa-card__top"><h3>' +
      esc(tool.name) +
      "</h3><div>" +
      ownership +
      "</div></div>" +
      "<p>" +
      esc(tool.summary || tool.whenToUse || "暂无简介") +
      "</p>" +
      '<div class="wa-card__meta">' +
      availability +
      tags +
      '<span class="wa-muted">更新于 ' +
      esc(formatDate(tool.updatedAt)) +
      "</span></div>" +
      '<div class="wa-card__actions"><button class="wa-btn wa-btn--small" type="button" data-wa-open-tool="' +
      esc(tool.id) +
      '">打开工具</button></div></article>'
    );
  }

  async function loadTools() {
    var query = ($("waToolQuery").value || "").trim();
    var scope = $("waToolScope").value || "all";
    var callableOnly = $("waToolCallable").checked;
    var list = $("waToolList");
    list.innerHTML = '<div class="wa-empty">正在读取工具…</div>';
    try {
      var params = { scope: scope, callableOnly: callableOnly, limit: 50 };
      if (query) params.query = query;
      var data = await runAction("tools.search", params);
      var items = data.items || [];
      list.innerHTML = items.length
        ? items.map(toolCard).join("")
        : '<div class="wa-empty">没有找到符合条件的工具。</div>';
    } catch (error) {
      list.innerHTML = '<div class="wa-empty">读取工具失败。</div>';
      handleError(error);
    }
  }

  function workCard(item) {
    var flags =
      (item.visibility === "public" ? badge("公开") : badge("私有")) +
      badge(text(item.revisionCount) + " 个版本");
    return (
      '<article class="wa-card">' +
      '<div class="wa-card__top"><h3>' +
      esc(item.title) +
      "</h3><div>" +
      flags +
      "</div></div>" +
      "<p>" +
      esc(
        (item.outputKind || "作品") +
          " · 来自工具 " +
          shortId(item.source && item.source.toolId)
      ) +
      "</p>" +
      '<div class="wa-card__meta"><span class="wa-muted">更新于 ' +
      esc(formatDate(item.updatedAt)) +
      "</span></div>" +
      '<div class="wa-card__actions"><button class="wa-btn wa-btn--small" type="button" data-wa-open-work="' +
      esc(item.id) +
      '">打开作品</button></div></article>'
    );
  }

  async function loadWorks() {
    var query = ($("waWorkQuery").value || "").trim();
    var scope = $("waWorkScope").value || "mine";
    var list = $("waWorkList");
    list.innerHTML = '<div class="wa-empty">正在读取作品…</div>';
    try {
      var params = { scope: scope, limit: 50 };
      if (query) params.query = query;
      var data = await runAction("works.list", params);
      var items = data.items || [];
      list.innerHTML = items.length
        ? items.map(workCard).join("")
        : '<div class="wa-empty">还没有符合条件的作品。</div>';
    } catch (error) {
      list.innerHTML = '<div class="wa-empty">读取作品失败。</div>';
      handleError(error);
    }
  }

  function openDialog(title, html) {
    $("waDialogTitle").textContent = title;
    $("waDialogBody").innerHTML = html;
    var dialog = $("waDialog");
    if (!dialog.open) dialog.showModal();
  }

  function closeDialog() {
    var dialog = $("waDialog");
    if (dialog.open) dialog.close();
  }

  function visibilityText(value) {
    if (value === "public") return "公开";
    if (value === "unlisted") return "凭链接可见";
    return "私有";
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
    var owner = String(tool.ownerId) === String(state.user.folderName);
    var hasRunVersion = !!tool.publishedVersionId || (owner && !!tool.draftVersionId);
    var runLabel = tool.publishedVersionId ? "运行工具" : "试运行草稿";
    var runHint = tool.publishedVersionId
      ? "将使用当前已发布版本，并在成功后生成一份作品。"
      : "当前没有已发布版本，将以你的草稿版本试运行，只对你可见。";
    var html = "";
    html += '<div class="wa-detail-summary">';
    html += badge(owner ? "我的工具" : "公开工具", owner ? "red" : "");
    html += badge(visibilityText(tool.visibility));
    html += badge(tool.lifecycle === "archived" ? "已归档" : "启用中");
    html += "</div>";
    html += '<p class="wa-detail-lede">' + esc(tool.summary || "暂无简介") + "</p>";

    html += '<section class="wa-section"><h3>运行工具</h3>';
    if (hasRunVersion) {
      html += "<p>" + esc(runHint) + "</p>";
      html +=
        '<label class="wa-label" for="waRunContext">给工具的输入</label>' +
        '<textarea class="wa-textarea" id="waRunContext" rows="4" placeholder="输入资料、问题或生成要求…"></textarea>' +
        '<div class="wa-actions-row"><button class="wa-btn wa-btn--primary" id="waRunBtn" type="button">' +
        esc(runLabel) +
        "</button></div>";
    } else {
      html += '<p>这个工具还没有可运行的版本。先在下面生成并发布版本。</p>';
    }
    html += "</section>";

    if (owner) {
      html += '<section class="wa-section"><h3>修改工具</h3>';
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
          '<div class="wa-actions-row"><button class="wa-btn wa-btn--primary" id="waPublishBtn" type="button">发布所选版本</button>' +
          (tool.publishedVersionId
            ? '<button class="wa-btn" id="waUnpublishBtn" type="button">取消发布</button>'
            : "") +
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
    return html;
  }

  function bindToolDetail() {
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
  }

  async function openTool(toolId) {
    openDialog("工具", '<div class="wa-empty">正在读取工具…</div>');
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
      };
      if (!state.toolDetail.tool) throw new Error("工具不存在。");
      $("waDialogTitle").textContent = state.toolDetail.tool.name;
      $("waDialogBody").innerHTML = renderToolDetail();
      bindToolDetail();
    } catch (error) {
      $("waDialogBody").innerHTML =
        '<div class="wa-inline-message">' + esc(error.message || "读取工具失败。") + "</div>";
      handleError(error);
    }
  }

  async function runSelectedTool() {
    var detail = state.toolDetail;
    if (!detail) return;
    var inputText = ($("waRunContext").value || "").trim();
    if (!inputText) {
      showToast("请先填写要交给工具的内容。", true);
      $("waRunContext").focus();
      return;
    }
    var tool = detail.tool;
    var versionId = tool.publishedVersionId || tool.draftVersionId;
    var button = $("waRunBtn");
    if (button) button.disabled = true;
    try {
      var run = await runAction(
        "tools.run",
        {
          toolId: tool.id,
          versionId: versionId,
          input: { context: inputText },
        },
        { write: true }
      );
      closeDialog();
      showToast("已生成作品，正在打开…");
      await openWork(run.workId);
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function reviseSelectedTool() {
    var detail = state.toolDetail;
    if (!detail) return;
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
      await openTool(tool.id);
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
      await openTool(tool.id);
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
      await openTool(tool.id);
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
    var content = (revision && revision.content) || {};
    var value = text(content.text);
    var mediaType = text(content.mediaType);
    if (mediaType === "text/html" || /^\s*<(?:!doctype\s+html|html|body|main|div|section|svg)[\s>]/i.test(value)) {
      var frame = document.createElement("iframe");
      frame.className = "wa-preview-frame";
      frame.setAttribute("sandbox", "");
      frame.setAttribute("title", "作品预览");
      frame.srcdoc = value;
      box.appendChild(frame);
      return;
    }
    var pre = document.createElement("pre");
    pre.className = "wa-preview";
    pre.textContent =
      mediaType === "application/json" ? prettyResult(value) : value;
    box.appendChild(pre);
  }

  function originLabel(origin) {
    if (origin === "generated") return "运行生成";
    if (origin === "edited") return "AI 修改";
    if (origin === "restored") return "恢复";
    if (origin === "forked") return "分叉";
    if (origin === "imported") return "导入";
    return text(origin);
  }

  function renderWorkDetail() {
    var detail = state.workDetail;
    var work = detail.work;
    var revision = detail.revision;
    var revisions = detail.revisions || [];
    var owner = String(work.ownerId) === String(state.user.folderName);
    var selectedId = detail.selectedRevisionId || work.currentRevisionId;
    var html = "";
    html += '<div class="wa-detail-summary">';
    html += badge(owner ? "我的作品" : "公开作品", owner ? "red" : "");
    html += badge(visibilityText(work.visibility));
    html += badge(text(work.revisionCount) + " 个版本");
    html += "</div>";
    if (work.source && work.source.toolId) {
      html +=
        '<p class="wa-muted">来源工具：<button class="wa-text-link wa-link-button" type="button" data-wa-open-tool="' +
        esc(work.source.toolId) +
        '">' +
        esc(shortId(work.source.toolId)) +
        "</button></p>";
    }
    html +=
      '<section class="wa-section"><label class="wa-label" for="waWorkRevisionSelect">查看版本</label>' +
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
      '<div class="wa-preview-wrap" id="waWorkPreview"></div>' +
      "</section>";

    html += '<section class="wa-section"><h3>继续使用这个作品</h3>';
    html +=
      '<div class="wa-actions-row">' +
      '<button class="wa-btn" id="waWorkForkBtn" type="button">基于所选版本新建作品</button>';
    if (owner && selectedId !== work.currentRevisionId) {
      html +=
        '<button class="wa-btn" id="waWorkRestoreBtn" type="button">恢复所选版本（新增修订）</button>';
    }
    html += "</div>";
    html += '<p class="wa-muted">分叉会新建一份作品；恢复不会删除当前修订，也不会改写旧修订。</p>';
    html += "</section>";

    if (owner) {
      html += '<section class="wa-section"><h3>修改当前作品</h3>';
      if (selectedId === work.currentRevisionId) {
        html +=
          '<p>只作用于这一份作品，不会修改工具，也不会改变其他作品。旧修订会保留。</p>' +
          '<label class="wa-label" for="waWorkReviseRequest">修改要求</label>' +
          '<textarea class="wa-textarea" id="waWorkReviseRequest" rows="3" placeholder="例如：标题改短，保留所有数据，输出更克制。"></textarea>' +
          '<div class="wa-actions-row"><button class="wa-btn wa-btn--primary" id="waWorkReviseBtn" type="button">用 AI 修改这份作品</button></div>';
      } else {
        html += '<p>你正在查看一个历史修订。请先切回“当前”修订，再修改作品；或者使用上面的恢复 / 分叉。</p>';
      }
      html += "</section>";
    } else {
      html +=
        '<section class="wa-section"><p class="wa-muted">你正在查看一个公开作品。可以基于它新建作品；修改或恢复只属于所有者。</p></section>';
    }
    return html;
  }

  function bindWorkDetail() {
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
    var select = $("waWorkRevisionSelect");
    var revisionId = select ? select.value : "";
    if (!revisionId) return;
    try {
      var data = await runAction("works.get", {
        workId: detail.work.id,
        revisionId: revisionId,
      });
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
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function createToolFromHome() {
    var input = $("waCreateRequest");
    var nameInput = $("waCreateName");
    var request = (input.value || "").trim();
    if (!request) {
      showToast("请先描述你想创建的工具。", true);
      input.focus();
      return;
    }
    var button = $("waCreateBtn");
    if (button) button.disabled = true;
    try {
      var params = { request: request };
      var name = (nameInput.value || "").trim();
      if (name) params.name = name;
      var data = await runAction("tools.createDraft", params, { write: true });
      input.value = "";
      nameInput.value = "";
      showToast("已生成工具草稿。");
      await openTool(data.tool.id);
    } catch (error) {
      handleError(error);
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  function bindStatic() {
    $("waLoginRetry").addEventListener("click", boot);
    $("waCreateBtn").addEventListener("click", createToolFromHome);
    $("waToolSearchBtn").addEventListener("click", loadTools);
    $("waWorkSearchBtn").addEventListener("click", loadWorks);
    $("waToolQuery").addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        loadTools();
      }
    });
    $("waWorkQuery").addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        loadWorks();
      }
    });
    $("waToolScope").addEventListener("change", loadTools);
    $("waToolCallable").addEventListener("change", loadTools);
    $("waWorkScope").addEventListener("change", loadWorks);
    $("waDialogClose").addEventListener("click", closeDialog);
    $("waDialog").addEventListener("click", function (event) {
      if (event.target === $("waDialog")) closeDialog();
    });
    $("waDialog").addEventListener("close", function () {
      state.toolDetail = null;
      state.workDetail = null;
      $("waDialogBody").innerHTML = "";
    });
    document.addEventListener("click", function (event) {
      var toolButton = event.target.closest
        ? event.target.closest("[data-wa-open-tool]")
        : null;
      if (toolButton) {
        event.preventDefault();
        openTool(toolButton.getAttribute("data-wa-open-tool"));
        return;
      }
      var workButton = event.target.closest
        ? event.target.closest("[data-wa-open-work]")
        : null;
      if (workButton) {
        event.preventDefault();
        openWork(workButton.getAttribute("data-wa-open-work"));
      }
    });
    window.addEventListener("hashchange", function () {
      if (!state.user) return;
      showView(getViewFromHash());
    });
  }

  bindStatic();
  boot();
})();
