/* ==========================================================================
   TransWeb · 用户增长分析
   纯浏览器端逻辑：拉取 /growthStats/overview、渲染 KPI / 图表 / 明细表、导出 CSV。
   ========================================================================== */

(function () {
  "use strict";

  var COLORS = {
    ink: "#191817",
    muted: "#6e6a60",
    line: "#ded7c7",
    red: "#c33a1e",
    redSoft: "rgba(195, 58, 30, 0.82)",
    green: "#2f6b4f",
    greenSoft: "rgba(47, 107, 79, 0.82)",
    ochre: "#9a6700",
    ochreSoft: "rgba(154, 103, 0, 0.82)",
    grid: "#ebe5d8",
    card: "#fcfaf3"
  };

  var CHART_IDS = ["chartUsers", "chartActive", "chartContent", "chartPoints"];
  var GRANULARITY_LABEL = { day: "按日", week: "按周", month: "按月" };

  var state = {
    data: null,
    granularity: "day",
    charts: {},
    loading: false,
    requestId: 0,
    controller: null
  };

  var els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function pad2(value) {
    return value < 10 ? "0" + value : String(value);
  }

  function shanghaiToday() {
    try {
      var parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(new Date());
      var map = {};
      parts.forEach(function (part) {
        map[part.type] = part.value;
      });
      return map.year + "-" + map.month + "-" + map.day;
    } catch (e) {
      var now = new Date();
      return (
        now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate())
      );
    }
  }

  function addDays(dateKey, days) {
    var parts = String(dateKey || "").split("-").map(Number);
    if (parts.length !== 3) return dateKey;
    var ms = Date.UTC(parts[0], parts[1] - 1, parts[2]) + days * 86400000;
    return new Date(ms).toISOString().slice(0, 10);
  }

  function dayDiff(start, end) {
    var a = String(start || "").split("-").map(Number);
    var b = String(end || "").split("-").map(Number);
    if (a.length !== 3 || b.length !== 3) return NaN;
    return Math.round(
      (Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000
    );
  }

  function formatInt(value) {
    return new Intl.NumberFormat("zh-CN", {
      maximumFractionDigits: 0
    }).format(Number(value) || 0);
  }

  function formatNumber(value) {
    return new Intl.NumberFormat("zh-CN", {
      maximumFractionDigits: 2
    }).format(Number(value) || 0);
  }

  function formatMoney(value) {
    return (
      "¥" +
      new Intl.NumberFormat("zh-CN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(Number(value) || 0)
    );
  }

  function formatPct(value) {
    if (value === null || typeof value === "undefined") return "—";
    var n = Number(value);
    if (!isFinite(n)) return "—";
    if (n === 0) return "持平";
    return (n > 0 ? "↑ " : "↓ ") + Math.abs(n).toFixed(1) + "%";
  }

  function pctClass(value) {
    if (value === null || typeof value === "undefined") return "";
    var n = Number(value);
    if (!isFinite(n) || n === 0) return "";
    return n > 0 ? "is-up" : "is-down";
  }

  function formatTime(ts) {
    if (!ts) return "—";
    try {
      return new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }).format(new Date(ts));
    } catch (e) {
      return new Date(ts).toLocaleTimeString();
    }
  }

  function setText(id, text) {
    var node = $(id);
    if (node) node.textContent = text;
  }

  function setKpi(valueId, subId, value, sub, trend, formatter) {
    setText(valueId, (formatter || formatInt)(value));

    var subNode = $(subId);
    if (!subNode) return;
    subNode.textContent = sub;
    subNode.className = "g-kpi__sub" + (pctClass(trend) ? " " + pctClass(trend) : "");
  }

  function setLoading(loading) {
    state.loading = loading;
    if (els.loading) els.loading.hidden = !loading;
    if (els.refreshBtn) els.refreshBtn.disabled = loading;
    if (els.content) {
      els.content.setAttribute("aria-busy", loading ? "true" : "false");
    }
  }

  function clearMessages() {
    if (els.gate) els.gate.hidden = true;
    if (els.errorBox) els.errorBox.hidden = true;
  }

  function showGate(message) {
    if (els.gateMessage) {
      els.gateMessage.textContent =
        message || "增长统计仅允许管理员账号访问，请先使用管理员账号登录。";
    }
    if (els.gate) els.gate.hidden = false;
    if (els.errorBox) els.errorBox.hidden = true;
    if (els.content) els.content.hidden = true;
    if (els.toolbar) els.toolbar.hidden = true;
  }

  function showError(message) {
    if (els.errorMessage) {
      els.errorMessage.textContent = message || "请稍后重试。";
    }
    if (els.errorBox) els.errorBox.hidden = false;
    if (els.gate) els.gate.hidden = true;
  }

  function readRange() {
    var start = els.startDate ? els.startDate.value : "";
    var end = els.endDate ? els.endDate.value : "";

    if (!start || !end) {
      throw new Error("请选择开始日期和结束日期。");
    }
    if (start > end) {
      throw new Error("开始日期不能晚于结束日期。");
    }
    if (dayDiff(start, end) + 1 > 366) {
      throw new Error("查询跨度不能超过 366 天。");
    }
    return { start: start, end: end };
  }

  function updatePresetActive() {
    if (!els.presetGroup || !els.startDate || !els.endDate) return;
    var days = dayDiff(els.startDate.value, els.endDate.value) + 1;
    var buttons = els.presetGroup.querySelectorAll("button[data-days]");

    Array.prototype.forEach.call(buttons, function (button) {
      var match = Number(button.getAttribute("data-days")) === days;
      button.classList.toggle("is-active", match);
    });
  }

  function updateGranularityActive() {
    if (!els.granularityGroup) return;
    var buttons = els.granularityGroup.querySelectorAll("[data-granularity]");
    Array.prototype.forEach.call(buttons, function (button) {
      button.classList.toggle(
        "is-active",
        button.getAttribute("data-granularity") === state.granularity
      );
    });
  }

  function updateRangeHint(data) {
    if (!els.rangeHint || !data || !data.range) return;
    var range = data.range;
    var label = GRANULARITY_LABEL[range.granularity] || "按日";
    var generated = data.meta && data.meta.generatedAt
      ? " · 生成于 " + formatTime(data.meta.generatedAt)
      : "";
    var cached = data.meta && data.meta.cached ? " · 缓存" : "";
    els.rangeHint.textContent =
      range.start +
      " 至 " +
      range.end +
      " · " +
      label +
      " · 共 " +
      range.days +
      " 天" +
      generated +
      cached;
  }

  function load() {
    var range;
    try {
      range = readRange();
    } catch (e) {
      showError(e.message);
      return;
    }

    if (state.controller) {
      try {
        state.controller.abort();
      } catch (e) {
        // 忽略旧请求取消失败
      }
    }

    var controller = typeof AbortController === "function" ? new AbortController() : null;
    state.controller = controller;
    var requestId = ++state.requestId;

    clearMessages();
    setLoading(true);

    var url =
      "/growthStats/overview?start=" +
      encodeURIComponent(range.start) +
      "&end=" +
      encodeURIComponent(range.end) +
      "&granularity=" +
      encodeURIComponent(state.granularity) +
      "&compare=1&_t=" +
      Date.now();

    var options = {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    };
    if (controller) options.signal = controller.signal;

    fetch(url, options)
      .then(function (response) {
        return response.text().then(function (text) {
          var json;
          try {
            json = JSON.parse(text);
          } catch (e) {
            throw new Error("服务响应异常（HTTP " + response.status + "）。");
          }
          return json;
        });
      })
      .then(function (json) {
        if (requestId !== state.requestId) return;
        if (!json || typeof json.ret === "undefined") {
          throw new Error("服务响应格式不正确。");
        }
        if (json.ret === 2) {
          showGate(json.message);
          return;
        }
        if (json.ret !== 0) {
          throw new Error(json.message || "统计数据加载失败。");
        }
        state.data = json.data;
        renderAll(json.data);
      })
      .catch(function (error) {
        if (error && error.name === "AbortError") return;
        if (requestId !== state.requestId) return;
        showError((error && error.message) || "统计数据加载失败，请稍后重试。");
      })
      .finally(function () {
        if (requestId !== state.requestId) return;
        state.loading = false;
        setLoading(false);
      });
  }

  function renderAll(data) {
    if (els.gate) els.gate.hidden = true;
    if (els.errorBox) els.errorBox.hidden = true;
    if (els.content) els.content.hidden = false;
    if (els.toolbar) els.toolbar.hidden = false;

    renderKpis(data);
    renderCharts(data);
    renderTable(data);
    updateRangeHint(data);
    updatePresetActive();
    updateGranularityActive();
  }

  function renderKpis(data) {
    var summary = data.summary || {};
    var compare = data.compare || {};
    var end = data.range ? data.range.end : "";

    setKpi(
      "kpiTotalUsers",
      "kpiTotalUsersSub",
      summary.cumulativeUsers,
      "当前总数 " +
        formatInt(summary.totalUsers) +
        " · 区间新增 " +
        formatInt(summary.newUsers) +
        " · 较上期 " +
        formatPct(compare.newUsers),
      compare.newUsers
    );

    setKpi(
      "kpiDau",
      "kpiDauSub",
      summary.dau,
      "当天有任一行为 · 截至 " + end,
      null
    );

    setKpi(
      "kpiWau",
      "kpiWauSub",
      summary.wau,
      "近 7 天滚动去重 · 截至 " + end,
      null
    );

    setKpi(
      "kpiMau",
      "kpiMauSub",
      summary.mau,
      "近 30 天滚动去重 · 截至 " + end,
      null
    );

    setKpi(
      "kpiTotalTools",
      "kpiTotalToolsSub",
      summary.totalTools,
      "区间新增 " +
        formatInt(summary.newTools) +
        " · 已发布 " +
        formatInt(summary.publishedTools) +
        " · 较上期 " +
        formatPct(compare.newTools),
      compare.newTools
    );

    setKpi(
      "kpiTotalWorks",
      "kpiTotalWorksSub",
      summary.totalWorks,
      "区间新增 " +
        formatInt(summary.newWorks) +
        " · 较上期 " +
        formatPct(compare.newWorks),
      compare.newWorks
    );

    setKpi(
      "kpiConsumed",
      "kpiConsumedSub",
      summary.consumedPoints,
      "消费用户 " +
        formatInt(summary.consumedUsers) +
        " · 较上期 " +
        formatPct(compare.consumedPoints),
      compare.consumedPoints,
      formatNumber
    );

    setKpi(
      "kpiPurchased",
      "kpiPurchasedSub",
      summary.purchasedPoints,
      "已入账订单 " +
        formatInt(summary.purchaseOrders) +
        " 笔 · " +
        formatMoney(summary.purchaseAmount) +
        " · 较上期 " +
        formatPct(compare.purchasedPoints),
      compare.purchasedPoints,
      formatNumber
    );
  }

  function chartTooltip() {
    return {
      backgroundColor: COLORS.ink,
      titleColor: COLORS.card,
      bodyColor: COLORS.card,
      padding: 10,
      cornerRadius: 0,
      displayColors: true,
      boxWidth: 8,
      boxHeight: 8
    };
  }

  function chartLegend() {
    return {
      position: "bottom",
      labels: {
        color: COLORS.muted,
        boxWidth: 9,
        boxHeight: 9,
        padding: 14,
        font: { size: 11 }
      }
    };
  }

  function xAxis() {
    return {
      grid: { display: false },
      border: { display: false },
      ticks: {
        color: COLORS.muted,
        font: { size: 11 },
        maxRotation: 0,
        autoSkip: true,
        maxTicksLimit: 12
      }
    };
  }

  function yAxis(extra) {
    var base = {
      beginAtZero: true,
      grid: { color: COLORS.grid, drawBorder: false },
      border: { display: false },
      ticks: {
        color: COLORS.muted,
        font: { size: 11 },
        precision: 0
      }
    };
    return Object.assign(base, extra || {});
  }

  function baseOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      animation: { duration: 250 },
      plugins: {
        legend: chartLegend(),
        tooltip: chartTooltip()
      },
      scales: {
        x: xAxis(),
        y: yAxis()
      }
    };
  }

  function destroyCharts() {
    Object.keys(state.charts).forEach(function (key) {
      try {
        state.charts[key].destroy();
      } catch (e) {
        // 忽略销毁失败
      }
    });
    state.charts = {};

    Array.prototype.forEach.call(
      document.querySelectorAll(".g-chart__empty"),
      function (node) {
        if (node && node.parentNode) node.parentNode.removeChild(node);
      }
    );

    CHART_IDS.forEach(function (id) {
      var canvas = $(id);
      if (canvas) canvas.style.display = "";
    });
  }

  function chartFallback() {
    CHART_IDS.forEach(function (id) {
      var canvas = $(id);
      if (!canvas) return;
      canvas.style.display = "none";
      var note = document.createElement("p");
      note.className = "g-chart__empty";
      note.textContent = "图表库加载失败，请查看下方周期明细。";
      canvas.parentNode.appendChild(note);
    });
  }

  function makeChart(id, config) {
    var canvas = $(id);
    if (!canvas) return;
    var context = canvas.getContext("2d");
    if (!context) return;
    state.charts[id] = new window.Chart(context, config);
  }

  function renderCharts(data) {
    destroyCharts();

    if (!window.Chart) {
      chartFallback();
      return;
    }

    try {
      window.Chart.defaults.font.family =
        window.getComputedStyle(document.body).fontFamily || "sans-serif";
      window.Chart.defaults.color = COLORS.muted;
    } catch (e) {
      // 忽略主题字体设置失败
    }

    var series = data.series || {};
    var labels = series.labels || [];
    var pointRadius = labels.length > 90 ? 0 : 2;

    // 1. 用户增长：新增注册柱状 + 累计用户折线
    var userOptions = baseOptions();
    userOptions.scales.y1 = yAxis({
      position: "right",
      beginAtZero: false,
      grid: { display: false },
      border: { display: false },
      ticks: {
        color: COLORS.muted,
        font: { size: 11 },
        precision: 0
      }
    });
    userOptions.plugins.tooltip.callbacks = {
      label: function (context) {
        return (
          (context.dataset.label || "") +
          "：" +
          formatInt(context.parsed.y)
        );
      }
    };

    makeChart("chartUsers", {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            type: "bar",
            label: "新增注册",
            data: series.registrations || [],
            backgroundColor: COLORS.redSoft,
            borderColor: COLORS.red,
            borderWidth: 0,
            borderRadius: 0,
            maxBarThickness: 22,
            yAxisID: "y"
          },
          {
            type: "line",
            label: "累计用户",
            data: series.cumulativeUsers || [],
            borderColor: COLORS.ink,
            backgroundColor: COLORS.ink,
            borderWidth: 2,
            pointRadius: pointRadius,
            pointHoverRadius: 3,
            tension: 0.25,
            fill: false,
            yAxisID: "y1"
          }
        ]
      },
      options: userOptions
    });

    // 2. 活跃用户：DAU / WAU / MAU
    var activeOptions = baseOptions();
    activeOptions.plugins.tooltip.callbacks = {
      label: function (context) {
        return (
          (context.dataset.label || "") +
          "：" +
          formatInt(context.parsed.y)
        );
      }
    };

    makeChart("chartActive", {
      type: "line",
      data: {
        labels: labels,
        datasets: [
          {
            label: "行为 DAU",
            data: series.dau || [],
            borderColor: COLORS.ink,
            backgroundColor: COLORS.ink,
            borderWidth: 2,
            pointRadius: pointRadius,
            pointHoverRadius: 3,
            tension: 0.25,
            fill: false
          },
          {
            label: "行为 WAU",
            data: series.wau || [],
            borderColor: COLORS.red,
            backgroundColor: COLORS.red,
            borderWidth: 2,
            pointRadius: pointRadius,
            pointHoverRadius: 3,
            tension: 0.25,
            fill: false
          },
          {
            label: "行为 MAU",
            data: series.mau || [],
            borderColor: COLORS.green,
            backgroundColor: COLORS.green,
            borderWidth: 2,
            pointRadius: pointRadius,
            pointHoverRadius: 3,
            tension: 0.25,
            fill: false
          }
        ]
      },
      options: activeOptions
    });

    // 3. 工具与作品
    var contentOptions = baseOptions();
    contentOptions.plugins.tooltip.callbacks = {
      label: function (context) {
        return (
          (context.dataset.label || "") +
          "：" +
          formatInt(context.parsed.y)
        );
      }
    };

    makeChart("chartContent", {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "新增工具",
            data: series.tools || [],
            backgroundColor: COLORS.greenSoft,
            borderColor: COLORS.green,
            borderWidth: 0,
            borderRadius: 0,
            maxBarThickness: 22
          },
          {
            label: "新增作品",
            data: series.works || [],
            backgroundColor: COLORS.ochreSoft,
            borderColor: COLORS.ochre,
            borderWidth: 0,
            borderRadius: 0,
            maxBarThickness: 22
          }
        ]
      },
      options: contentOptions
    });

    // 4. 积分流水
    var pointOptions = baseOptions();
    pointOptions.plugins.tooltip.callbacks = {
      label: function (context) {
        return (
          (context.dataset.label || "") +
          "：" +
          formatNumber(context.parsed.y)
        );
      },
      afterBody: function (items) {
        if (!items || !items.length) return "";
        var index = items[0].dataIndex;
        var s = state.data && state.data.series ? state.data.series : {};
        var amount = (s.purchaseAmount || [])[index];
        var orders = (s.purchaseOrders || [])[index];
        return [
          "购买金额：" + formatMoney(amount),
          "购买订单：" + formatInt(orders) + " 笔"
        ];
      }
    };

    makeChart("chartPoints", {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "消耗积分",
            data: series.consumedPoints || [],
            backgroundColor: COLORS.redSoft,
            borderColor: COLORS.red,
            borderWidth: 0,
            borderRadius: 0,
            maxBarThickness: 22
          },
          {
            label: "购买积分",
            data: series.purchasedPoints || [],
            backgroundColor: COLORS.greenSoft,
            borderColor: COLORS.green,
            borderWidth: 0,
            borderRadius: 0,
            maxBarThickness: 22
          }
        ]
      },
      options: pointOptions
    });
  }

  function appendCell(row, text, className) {
    var cell = document.createElement("td");
    if (className) cell.className = className;
    cell.textContent = text;
    row.appendChild(cell);
  }

  function renderTable(data) {
    var tbody = els.detailBody;
    if (!tbody) return;
    tbody.textContent = "";

    var series = data.series || {};
    var points = series.points || [];

    if (!points.length) {
      var emptyRow = document.createElement("tr");
      var emptyCell = document.createElement("td");
      emptyCell.colSpan = 12;
      emptyCell.className = "g-table__empty";
      emptyCell.textContent = "当前区间暂无数据。";
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    var fragment = document.createDocumentFragment();

    points.forEach(function (point, index) {
      var row = document.createElement("tr");
      var period =
        point.start === point.end
          ? point.start
          : point.start + " ~ " + point.end;

      appendCell(row, period);
      appendCell(row, formatInt((series.registrations || [])[index]));
      appendCell(row, formatInt((series.cumulativeUsers || [])[index]));
      appendCell(row, formatInt((series.dau || [])[index]));
      appendCell(row, formatInt((series.wau || [])[index]));
      appendCell(row, formatInt((series.mau || [])[index]));
      appendCell(row, formatInt((series.tools || [])[index]));
      appendCell(row, formatInt((series.works || [])[index]));
      appendCell(row, formatNumber((series.consumedPoints || [])[index]));
      appendCell(row, formatNumber((series.purchasedPoints || [])[index]));
      appendCell(row, formatMoney((series.purchaseAmount || [])[index]));
      appendCell(row, formatInt((series.purchaseOrders || [])[index]));

      fragment.appendChild(row);
    });

    tbody.appendChild(fragment);
  }

  function csvEscape(value) {
    var text = value === null || typeof value === "undefined" ? "" : String(value);
    if (/[\",\r\n]/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  function exportCsv() {
    if (!state.data || !state.data.series) {
      showError("暂无可导出的统计数据。");
      return;
    }

    var data = state.data;
    var series = data.series;
    var points = series.points || [];
    var rows = [];

    rows.push([
      "周期",
      "新增注册",
      "累计用户",
      "DAU",
      "WAU",
      "MAU",
      "新增工具",
      "新增作品",
      "消耗积分",
      "购买积分",
      "购买金额",
      "订单数"
    ]);

    points.forEach(function (point, index) {
      rows.push([
        point.start === point.end
          ? point.start
          : point.start + " ~ " + point.end,
        (series.registrations || [])[index],
        (series.cumulativeUsers || [])[index],
        (series.dau || [])[index],
        (series.wau || [])[index],
        (series.mau || [])[index],
        (series.tools || [])[index],
        (series.works || [])[index],
        (series.consumedPoints || [])[index],
        (series.purchasedPoints || [])[index],
        (series.purchaseAmount || [])[index],
        (series.purchaseOrders || [])[index]
      ]);
    });

    var csv =
      "\uFEFF" +
      rows
        .map(function (row) {
          return row.map(csvEscape).join(",");
        })
        .join("\r\n");

    var blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download =
      "transweb-growth-" +
      (data.range ? data.range.start : "start") +
      "-" +
      (data.range ? data.range.end : "end") +
      ".csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function setDefaultRange() {
    var today = shanghaiToday();
    if (els.endDate) els.endDate.value = today;
    if (els.startDate) els.startDate.value = addDays(today, -29);
    updatePresetActive();
  }

  function setGranularity(value) {
    state.granularity = value;
    updateGranularityActive();
    load();
  }

  function bindEvents() {
    if (els.presetGroup) {
      els.presetGroup.addEventListener("click", function (event) {
        var button = event.target.closest
          ? event.target.closest("button[data-days]")
          : null;
        if (!button) return;

        var days = Number(button.getAttribute("data-days"));
        if (!days) return;

        var end = shanghaiToday();
        els.endDate.value = end;
        els.startDate.value = addDays(end, -(days - 1));
        updatePresetActive();
        load();
      });
    }

    if (els.granularityGroup) {
      els.granularityGroup.addEventListener("click", function (event) {
        var button = event.target.closest
          ? event.target.closest("[data-granularity]")
          : null;
        if (!button) return;

        var value = button.getAttribute("data-granularity");
        if (!value || value === state.granularity) return;
        setGranularity(value);
      });
    }

    if (els.startDate) {
      els.startDate.addEventListener("change", function () {
        updatePresetActive();
        load();
      });
    }

    if (els.endDate) {
      els.endDate.addEventListener("change", function () {
        updatePresetActive();
        load();
      });
    }

    if (els.refreshBtn) {
      els.refreshBtn.addEventListener("click", load);
    }

    if (els.retryBtn) {
      els.retryBtn.addEventListener("click", load);
    }

    if (els.gateRetryBtn) {
      els.gateRetryBtn.addEventListener("click", load);
    }

    if (els.exportCsv) {
      els.exportCsv.addEventListener("click", exportCsv);
    }
  }

  function init() {
    els = {
      gate: $("gate"),
      gateMessage: $("gateMessage"),
      errorBox: $("errorBox"),
      errorMessage: $("errorMessage"),
      content: $("content"),
      toolbar: $("toolbar"),
      loading: $("loading"),
      startDate: $("startDate"),
      endDate: $("endDate"),
      presetGroup: $("presetGroup"),
      granularityGroup: $("granularityGroup"),
      refreshBtn: $("refreshBtn"),
      retryBtn: $("retryBtn"),
      gateRetryBtn: $("gateRetryBtn"),
      exportCsv: $("exportCsv"),
      rangeHint: $("rangeHint"),
      detailBody: $("detailBody")
    };

    if (window.Chart) {
      try {
        window.Chart.defaults.font.family =
          window.getComputedStyle(document.body).fontFamily || "sans-serif";
        window.Chart.defaults.color = COLORS.muted;
      } catch (e) {
        // 忽略主题设置失败
      }
    }

    setDefaultRange();
    updateGranularityActive();
    bindEvents();
    load();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
