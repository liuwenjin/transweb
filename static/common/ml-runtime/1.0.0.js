/*!
 * MLRuntime 1.0.0 — 成年人 AI 通识微课运行时
 * 宿主注入；生成页只写 SCENE_SPEC 与 MLRuntime.boot。
 * 只读历史：新增 preset / iconKey 不改变既有语义；破坏性变更新版本号。
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  if (global.MLRuntime && global.MLRuntime.version === VERSION) return;

  var L = null;
  var W = 0;
  var H = 0;
  var SHORT = 0;
  var PORTRAIT = false;
  var stage = null;
  var SCENES = [];
  var cues = [];
  var SCENE_SPEC = [];
  var VISUAL = null;
  var hostTotal = 0;
  var T = 0;
  var playing = false;
  var raf = 0;
  var lastFrame = 0;
  var booted = false;
  var AUD = {};
  var FS = {};
  var C = {};
  var SAFE = {};
  var FONT_TITLE = "'Songti SC','Noto Serif SC',serif";
  var FONT_BODY = "'PingFang SC','Noto Sans SC',sans-serif";
  var FONT_MONO = "'SFMono-Regular',Menlo,monospace";
  var measureCtx = null;

  var PALETTES = {
    paper: {
      paper: '#f6f3eb', ink: '#1e2229', mute: '#6b7280',
      structure: '#2f6f9f', change: '#c2703b', ok: '#3f8f6b', risk: '#c1512f'
    }
  };

  var ROLE_COLOR = {
    title: 'ink', label: 'mute', node: 'structure', edge: 'structure',
    data: 'change', callout: 'change', icon: 'structure', conclusion: 'ok',
    note: 'mute', risk: 'risk'
  };

  var FS_ROLE = {
    title: 'title', conclude: 'conclude', body: 'body', label: 'label', note: 'note'
  };

  /* ---------- 基础工具 ---------- */

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOut(p) { p = clamp(p, 0, 1); return 1 - (1 - p) * (1 - p) * (1 - p); }
  function easeIn(p) { p = clamp(p, 0, 1); return p * p * p; }
  function easeInOut(p) {
    p = clamp(p, 0, 1);
    return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function baseState() { return { opacity: 1, dx: 0, dy: 0, scale: 1, scaleX: 1, scaleY: 1, rotate: 0 }; }
  function blend(a, b, p) {
    var out = baseState(), k, av, bv;
    for (k in out) {
      av = a && a[k] !== undefined ? a[k] : out[k];
      bv = b && b[k] !== undefined ? b[k] : out[k];
      out[k] = av + (bv - av) * p;
    }
    if (out.scale !== 1) { out.scaleX = out.scale; out.scaleY = out.scale; }
    return out;
  }
  function tint(hex, alpha) {
    var h = String(hex || '#000').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }
  function colorOf(role, spec) {
    if (spec && spec.color && C[spec.color]) return C[spec.color];
    var key = ROLE_COLOR[role || 'body'] || 'ink';
    return C[key] || C.ink;
  }
  function fontOf(sizeRole) {
    if (typeof sizeRole === 'number' && isFinite(sizeRole)) return sizeRole;
    var key = FS_ROLE[sizeRole || 'body'] || 'body';
    return FS[key] || FS.body;
  }

  /* ---------- 舞台 / 画布 ---------- */

  function stageEl() {
    var el = document.getElementById('stage');
    if (!el) {
      el = document.createElement('div');
      el.id = 'stage';
      document.body.appendChild(el);
    }
    return el;
  }
  function loaderEl() { return document.getElementById('loader'); }
  function errorEl() { return document.getElementById('error'); }

  function fail(message) {
    var loader = loaderEl(), error = errorEl();
    if (loader) loader.hidden = true;
    if (error) {
      error.hidden = false;
      error.textContent = message || '画面加载失败';
    }
    if (global.console && console.error) console.error('[MLRuntime] ' + message);
    exposeSafeMicro();
  }

  function exposeSafeMicro() {
    global.MICRO = {
      cues: [], scenes: [],
      get total() { return 0; },
      state: function () { return { playing: false, time: 0, total: 0 }; },
      play: function () {}, pause: function () {}, toggle: function () {},
      seek: function () {}, seekCue: function () {}, replay: function () {},
      setNarration: function () { return false; }
    };
  }

  function initSizes() {
    W = Math.max(320, document.documentElement.clientWidth || 1920);
    H = Math.max(320, document.documentElement.clientHeight || 1080);
    SHORT = Math.min(W, H);
    PORTRAIT = H > W;
    FS = {
      title: Math.round(SHORT * 0.062),
      conclude: Math.round(SHORT * 0.040),
      body: Math.round(SHORT * 0.028),
      label: Math.round(SHORT * 0.020),
      note: Math.round(SHORT * 0.015)
    };
    SAFE = {
      top: PORTRAIT ? H * 0.12 : H * 0.07,
      side: PORTRAIT ? W * 0.09 : W * 0.06,
      ui: PORTRAIT ? H * (H / W > 1.6 ? 0.30 : 0.34) : H * 0.24
    };
    SAFE.bottom = H - SAFE.ui;
    SAFE.left = SAFE.side;
    SAFE.right = W - SAFE.side;
  }

  function ensureSubtitleSafeStyle() {
    if (!PORTRAIT) return;
    var id = '__ml_runtime_subtitle_safe__';
    if (document.getElementById(id)) return;
    var style = document.createElement('style');
    style.id = id;
    style.textContent = '#__ml_host_subtitle__{bottom:' + (H / W > 1.6 ? '30vh' : '34vh') + ' !important}';
    document.head.appendChild(style);
  }

  /* ---------- 字幕 / 时间轴 ---------- */

  function parseScript() {
    var node = document.getElementById('ml-script');
    if (!node) return [];
    var lines = String(node.textContent || '')
      .split(String.fromCharCode(13)).join('')
      .split(String.fromCharCode(10));
    var out = [], cursor = 0, i, line, parts, sec;
    for (i = 0; i < lines.length; i += 1) {
      line = lines[i].trim();
      if (line.indexOf('C|') !== 0) continue;
      parts = line.split('|');
      if (parts.length < 3) continue;
      sec = num(parts[1], 3);
      out.push({
        id: 'c' + (out.length + 1),
        sec: sec,
        text: parts.slice(2).join('|').trim(),
        ns: cursor,
        ne: cursor + sec,
        url: ''
      });
      cursor += sec;
    }
    return out;
  }

  function sceneWindow(i) {
    var c = cues[i] || {};
    var ns = num(c.ns, 0);
    var ne = num(c.ne, ns + num(c.sec, 3));
    return { ns: ns, ne: Math.max(ne, ns + 0.05) };
  }
  function sceneProgress(i, t) {
    var w = sceneWindow(i);
    return clamp((t - w.ns) / (w.ne - w.ns), 0, 1);
  }
  function activeScene(t) {
    if (!cues.length) return -1;
    var a = 0, i;
    for (i = 0; i < cues.length; i += 1) {
      if (t >= sceneWindow(i).ns - 0.0001) a = i; else break;
    }
    return a;
  }
  function totalNow() {
    if (hostTotal > 0) return hostTotal;
    if (cues.length) {
      var w = sceneWindow(cues.length - 1);
      if (w.ne > 0) return w.ne + 1.0;
    }
    return 0;
  }

  /* ---------- 排版 ---------- */

  function measure(text, size, maxWidth, family) {
    var fs = num(size, FS.body);
    var value = String(text === undefined || text === null ? '' : text);
    if (!measureCtx) {
      var canvas = document.createElement('canvas');
      if (canvas && typeof canvas.getContext === 'function') {
        try { measureCtx = canvas.getContext('2d'); } catch (error) { measureCtx = null; }
      }
    }
    var width;
    if (measureCtx && typeof measureCtx.measureText === 'function') {
      measureCtx.font = '400 ' + fs + 'px ' + (family || FONT_BODY);
      width = measureCtx.measureText(value).width;
    } else {
      /* 无 canvas 时按中文 1em、ASCII 0.55em 估算 */
      width = 0;
      for (var ci = 0; ci < value.length; ci += 1) {
        width += value.charCodeAt(ci) > 255 ? fs : fs * 0.55;
      }
    }
    var box = Math.max(1, num(maxWidth, width || 1));
    var lines = Math.max(1, Math.ceil(width / box));
    return { width: width, height: lines * fs * 1.5, lines: lines, fontSize: fs };
  }

  function layout(boxes, safe) {
    if (!Array.isArray(boxes) || boxes.length < 2) return boxes || [];
    var area = safe || SAFE;
    var gap = Math.max(6, SHORT * 0.012);
    var list = boxes.slice().sort(function (a, b) { return a.y - b.y; });
    var i, j, a, b, overlap;
    for (i = 0; i < list.length; i += 1) {
      a = list[i];
      if (!a || a.skip) continue;
      for (j = i + 1; j < list.length; j += 1) {
        b = list[j];
        if (!b || b.skip) continue;
        if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
          overlap = a.y + a.h + gap - b.y;
          if (overlap > 0) b.y += overlap;
          if (b.y + b.h > area.bottom) {
            b.y = Math.max(area.top, area.bottom - b.h);
            if (b.el && b.el.node) b.el.node.fontSize = Math.max(12, Math.round((b.fontSize || FS.body) * 0.88));
          }
          if (b.el && b.el.base) b.el.base.y = b.y;
          if (b.el && b.el.node) b.el.node.y = b.y;
        }
      }
    }
    return list;
  }

  /* ---------- 图标 ---------- */

  function shapeRect(g, x, y, w, h, c, lw, fill, radius) {
    g.add(new L.Rect({ x: x, y: y, width: w, height: h, stroke: c, strokeWidth: lw, fill: fill || null, cornerRadius: radius || 0 }));
  }
  function shapeLine(g, x1, y1, x2, y2, c, lw) {
    g.add(new L.Line({ points: [x1, y1, x2, y2], stroke: c, strokeWidth: lw, strokeCap: 'round' }));
  }
  function shapeCircle(g, x, y, r, c, lw, fill) {
    g.add(new L.Ellipse({ x: x - r, y: y - r, width: r * 2, height: r * 2, stroke: c, strokeWidth: lw || 0, fill: fill || null }));
  }
  function shapePoly(g, x, y, w, h, sides, c, lw, fill) {
    g.add(new L.Polygon({ x: x, y: y, width: w, height: h, sides: sides || 3, stroke: c, strokeWidth: lw, fill: fill || null }));
  }

  var ICON_DRAWERS = {
    'ic-ai-core': function (g, s, c, lw) {
      shapePoly(g, -s / 2, -s / 2, s, s, 6, c, lw);
      shapeCircle(g, 0, 0, s * 0.09, c, 0, c);
      shapeLine(g, -s / 2, 0, -s * 0.68, 0, c, lw);
      shapeLine(g, s / 2, 0, s * 0.68, 0, c, lw);
      shapeLine(g, 0, -s / 2, 0, -s * 0.68, c, lw);
    },
    'ic-llm': function (g, s, c, lw) {
      shapeRect(g, -s / 2, -s / 2, s, s * 0.26, c, lw);
      shapeRect(g, -s * 0.42, -s * 0.1, s, s * 0.26, c, lw);
      shapeRect(g, -s * 0.34, s * 0.3, s, s * 0.26, c, lw);
      shapeLine(g, s * 0.32, -s * 0.45, s * 0.6, -s * 0.45, c, lw);
      shapeLine(g, s * 0.32, -s * 0.3, s * 0.5, -s * 0.3, c, lw);
    },
    'ic-data': function (g, s, c, lw) {
      shapeCircle(g, 0, -s * 0.32, s * 0.36, c, lw);
      shapeLine(g, -s * 0.36, -s * 0.32, -s * 0.36, s * 0.3, c, lw);
      shapeLine(g, s * 0.36, -s * 0.32, s * 0.36, s * 0.3, c, lw);
      shapeLine(g, -s * 0.36, s * 0.3, s * 0.36, s * 0.3, c, lw);
      shapeLine(g, -s * 0.36, 0, s * 0.36, 0, c, lw);
    },
    'ic-compute': function (g, s, c, lw) {
      shapeRect(g, -s * 0.3, -s * 0.3, s * 0.6, s * 0.6, c, lw, null, s * 0.08);
      for (var i = 0; i < 4; i += 1) {
        shapeLine(g, -s * 0.3 + i * s * 0.18, -s * 0.3, -s * 0.3 + i * s * 0.18, -s * 0.48, c, lw);
        shapeLine(g, -s * 0.3 + i * s * 0.18, s * 0.3, -s * 0.3 + i * s * 0.18, s * 0.48, c, lw);
      }
    },
    'ic-token': function (g, s, c, lw) {
      for (var i = 0; i < 4; i += 1) {
        shapeRect(g, -s / 2 + i * s * 0.26, -s * 0.2, s * 0.18, s * 0.4, c, lw, i === 2 ? c : null);
      }
    },
    'ic-weights': function (g, s, c, lw) {
      for (var x = 0; x < 3; x += 1) for (var y = 0; y < 3; y += 1) {
        shapeCircle(g, -s * 0.28 + x * s * 0.28, -s * 0.28 + y * s * 0.28, s * 0.07, c, 0, (x + y) % 2 ? c : null);
      }
    },
    'ic-training': function (g, s, c, lw) {
      shapeCircle(g, -s * 0.3, 0, s * 0.2, c, lw);
      shapeLine(g, -s * 0.1, 0, s * 0.1, 0, c, lw);
      shapeRect(g, s * 0.1, -s * 0.22, s * 0.36, s * 0.44, c, lw);
      shapeLine(g, s * 0.46, s * 0.22, s * 0.46, s * 0.46, c, lw);
      shapeLine(g, s * 0.46, s * 0.46, -s * 0.3, s * 0.46, c, lw);
    },
    'ic-inference': function (g, s, c, lw) {
      shapeLine(g, -s * 0.55, 0, -s * 0.28, 0, c, lw);
      shapeRect(g, -s * 0.28, -s * 0.24, s * 0.56, s * 0.48, c, lw);
      shapeLine(g, s * 0.28, 0, s * 0.55, 0, c, lw);
    },
    'ic-context': function (g, s, c, lw) {
      shapeRect(g, -s * 0.4, -s * 0.3, s * 0.8, s * 0.6, c, lw, null, s * 0.08);
      shapeLine(g, -s * 0.26, -s * 0.12, s * 0.26, -s * 0.12, c, lw);
      shapeLine(g, -s * 0.26, s * 0.02, s * 0.26, s * 0.02, c, lw);
      shapeLine(g, -s * 0.26, s * 0.16, s * 0.16, s * 0.16, c, lw * 1.6);
    },
    'ic-memory': function (g, s, c, lw) {
      for (var i = 0; i < 3; i += 1) shapeCircle(g, 0, -s * 0.26 + i * s * 0.26, s * 0.28, c, lw);
      shapeLine(g, s * 0.28, -s * 0.26, s * 0.28, s * 0.26, c, lw);
    },
    'ic-knowledge': function (g, s, c, lw) {
      shapeRect(g, -s * 0.4, -s * 0.32, s * 0.4, s * 0.64, c, lw);
      shapeLine(g, -s * 0.2, -s * 0.32, -s * 0.2, s * 0.32, c, lw);
      shapeCircle(g, s * 0.22, s * 0.18, s * 0.2, c, lw);
      shapeLine(g, s * 0.22, 0, s * 0.22, s * 0.36, c, lw);
    },
    'ic-retrieval': function (g, s, c, lw) {
      shapeRect(g, -s * 0.42, -s * 0.34, s * 0.46, s * 0.6, c, lw);
      shapeCircle(g, s * 0.2, s * 0.12, s * 0.18, c, lw);
      shapeLine(g, s * 0.3, s * 0.22, s * 0.5, s * 0.42, c, lw);
      shapeLine(g, s * 0.28, -s * 0.42, s * 0.5, -s * 0.42, c, lw);
    },
    'ic-source': function (g, s, c, lw) {
      shapeRect(g, -s * 0.4, -s * 0.36, s * 0.8, s * 0.72, c, lw);
      shapeRect(g, s * 0.08, s * 0.1, s * 0.26, s * 0.18, c, lw, c);
    },
    'ic-prompt': function (g, s, c, lw) {
      shapeRect(g, -s * 0.42, -s * 0.32, s * 0.84, s * 0.56, c, lw, null, s * 0.14);
      shapeLine(g, -s * 0.24, -s * 0.08, s * 0.24, -s * 0.08, c, lw);
      shapeLine(g, -s * 0.24, s * 0.08, s * 0.08, s * 0.08, c, lw);
      shapeLine(g, s * 0.1, s * 0.24, s * 0.3, s * 0.42, c, lw);
    },
    'ic-constraint': function (g, s, c, lw) {
      shapePoly(g, -s * 0.4, -s * 0.4, s * 0.8, s * 0.8, 3, c, lw);
      shapeCircle(g, 0, s * 0.18, s * 0.07, c, 0, c);
      shapeLine(g, -s * 0.2, -s * 0.12, s * 0.2, -s * 0.12, c, lw);
    },
    'ic-goal': function (g, s, c, lw) {
      shapeCircle(g, 0, 0, s * 0.38, c, lw);
      shapeCircle(g, 0, 0, s * 0.18, c, lw);
      shapeLine(g, s * 0.26, -s * 0.26, s * 0.48, -s * 0.48, c, lw);
      shapeLine(g, s * 0.34, -s * 0.48, s * 0.48, -s * 0.48, c, lw);
    },
    'ic-io': function (g, s, c, lw) {
      shapeRect(g, -s * 0.22, -s * 0.24, s * 0.44, s * 0.48, c, lw);
      shapeLine(g, -s * 0.55, 0, -s * 0.22, 0, c, lw);
      shapeLine(g, s * 0.22, 0, s * 0.55, 0, c, lw);
    },
    'ic-conversation': function (g, s, c, lw) {
      shapeRect(g, -s * 0.42, -s * 0.34, s * 0.6, s * 0.38, c, lw, null, s * 0.1);
      shapeRect(g, -s * 0.12, -s * 0.02, s * 0.6, s * 0.38, c, lw, null, s * 0.1);
      shapeLine(g, s * 0.36, s * 0.26, s * 0.36, s * 0.42, c, lw);
    },
    'ic-tool': function (g, s, c, lw) {
      shapeRect(g, -s * 0.12, -s * 0.18, s * 0.24, s * 0.44, c, lw, null, s * 0.06);
      shapeLine(g, -s * 0.12, s * 0.26, -s * 0.26, s * 0.44, c, lw);
      shapeLine(g, s * 0.12, s * 0.26, s * 0.26, s * 0.44, c, lw);
      shapeLine(g, -s * 0.4, -s * 0.34, s * 0.4, -s * 0.34, c, lw);
    },
    'ic-agent': function (g, s, c, lw) {
      shapeCircle(g, 0, 0, s * 0.16, c, 0, c);
      for (var i = 0; i < 3; i += 1) {
        var a = -Math.PI / 2 + i * (Math.PI * 2 / 3);
        var x = Math.cos(a) * s * 0.36, y = Math.sin(a) * s * 0.36;
        shapeCircle(g, x, y, s * 0.09, c, lw);
        shapeLine(g, 0, 0, x, y, c, lw);
      }
    },
    'ic-workflow': function (g, s, c, lw) {
      shapeRect(g, -s * 0.46, -s * 0.12, s * 0.2, s * 0.24, c, lw);
      shapeRect(g, -s * 0.1, -s * 0.12, s * 0.2, s * 0.24, c, lw);
      shapeRect(g, s * 0.26, -s * 0.12, s * 0.2, s * 0.24, c, lw);
      shapeLine(g, -s * 0.26, 0, -s * 0.1, 0, c, lw);
      shapeLine(g, s * 0.1, 0, s * 0.26, 0, c, lw);
    },
    'ic-human': function (g, s, c, lw) {
      shapeCircle(g, 0, -s * 0.22, s * 0.16, c, lw);
      shapeLine(g, -s * 0.3, s * 0.34, -s * 0.16, s * 0.04, c, lw);
      shapeLine(g, s * 0.3, s * 0.34, s * 0.16, s * 0.04, c, lw);
      shapeLine(g, -s * 0.16, s * 0.04, 0, -s * 0.02, c, lw);
      shapeLine(g, s * 0.16, s * 0.04, 0, -s * 0.02, c, lw);
    },
    'ic-collaboration': function (g, s, c, lw) {
      shapeCircle(g, -s * 0.28, 0, s * 0.14, c, lw);
      shapeCircle(g, s * 0.28, 0, s * 0.14, c, lw);
      shapeLine(g, -s * 0.14, 0, s * 0.14, 0, c, lw);
      shapeLine(g, -s * 0.04, -s * 0.08, s * 0.04, 0, c, lw);
      shapeLine(g, -s * 0.04, s * 0.08, s * 0.04, 0, c, lw);
    },
    'ic-judgment': function (g, s, c, lw) {
      shapeLine(g, 0, -s * 0.36, 0, s * 0.36, c, lw);
      shapeLine(g, -s * 0.36, -s * 0.12, s * 0.36, -s * 0.12, c, lw);
      shapeCircle(g, -s * 0.36, s * 0.08, s * 0.12, c, lw);
      shapeCircle(g, s * 0.36, s * 0.08, s * 0.12, c, lw);
    },
    'ic-oversight': function (g, s, c, lw) {
      shapeRect(g, -s * 0.4, -s * 0.3, s * 0.8, s * 0.6, c, lw, null, s * 0.08);
      shapeCircle(g, 0, 0, s * 0.08, c, 0, c);
      shapeLine(g, -s * 0.2, 0, s * 0.2, 0, c, lw);
    },
    'ic-probability': function (g, s, c, lw) {
      for (var i = 0; i < 5; i += 1) {
        var bh = s * (0.24 + i * 0.12);
        shapeRect(g, -s * 0.42 + i * s * 0.18, s * 0.36 - bh, s * 0.1, bh, c, lw, i === 3 ? c : null);
      }
    },
    'ic-hallucination': function (g, s, c, lw) {
      shapeRect(g, -s * 0.4, -s * 0.34, s * 0.56, s * 0.6, c, lw);
      shapeLine(g, -s * 0.26, -s * 0.18, s * 0.02, -s * 0.18, c, lw);
      shapeLine(g, -s * 0.26, -s * 0.04, s * 0.02, -s * 0.04, c, lw);
      shapeLine(g, -s * 0.26, s * 0.1, s * 0.02, s * 0.1, c, lw);
      shapePoly(g, s * 0.12, s * 0.06, s * 0.28, s * 0.28, 3, c, lw);
    },
    'ic-uncertainty': function (g, s, c, lw) {
      shapeLine(g, 0, -s * 0.4, 0, -s * 0.02, c, lw);
      shapeLine(g, 0, -s * 0.02, -s * 0.28, s * 0.24, c, lw);
      shapeLine(g, 0, -s * 0.02, s * 0.28, s * 0.24, c, lw);
      shapeCircle(g, 0, -s * 0.02, s * 0.05, c, 0, c);
    },
    'ic-verify': function (g, s, c, lw) {
      shapePoly(g, -s * 0.38, -s * 0.28, s * 0.76, s * 0.48, 5, c, lw);
      shapeLine(g, -s * 0.14, 0, -s * 0.02, s * 0.14, c, lw);
      shapeLine(g, -s * 0.02, s * 0.14, s * 0.2, -s * 0.16, c, lw);
    },
    'ic-risk': function (g, s, c, lw) {
      shapePoly(g, -s * 0.44, -s * 0.34, s * 0.88, s * 0.68, 3, c, lw);
      shapeLine(g, 0, -s * 0.06, 0, s * 0.14, c, lw);
      shapeCircle(g, 0, s * 0.25, s * 0.04, c, 0, c);
    },
    'ic-bias': function (g, s, c, lw) {
      shapeLine(g, 0, -s * 0.36, 0, s * 0.36, c, lw);
      shapeLine(g, -s * 0.36, -s * 0.12, s * 0.36, -s * 0.02, c, lw);
      shapeCircle(g, -s * 0.3, s * 0.04, s * 0.1, c, lw);
      shapeCircle(g, s * 0.34, -s * 0.16, s * 0.14, c, lw);
    },
    'ic-privacy': function (g, s, c, lw) {
      shapeRect(g, -s * 0.26, -s * 0.08, s * 0.52, s * 0.42, c, lw, null, s * 0.06);
      shapeCircle(g, 0, -s * 0.18, s * 0.16, c, lw);
      shapeLine(g, 0, s * 0.08, 0, s * 0.2, c, lw);
    },
    'ic-ml': function (g, s, c, lw) {
      for (var i = 0; i < 3; i += 1) {
        shapeCircle(g, -s * 0.34 + i * s * 0.34, -s * 0.3, s * 0.07, c, 0, c);
        shapeCircle(g, -s * 0.34 + i * s * 0.34, 0, s * 0.07, c, 0, c);
        shapeCircle(g, -s * 0.34 + i * s * 0.34, s * 0.3, s * 0.07, c, 0, c);
      }
      for (var j = 0; j < 3; j += 1) {
        shapeLine(g, -s * 0.34 + j * s * 0.34, -s * 0.3, -s * 0.34 + j * s * 0.34, s * 0.3, c, 0.8);
      }
    },
    'ic-multimodal': function (g, s, c, lw) {
      shapeCircle(g, 0, 0, s * 0.12, c, 0, c);
      shapeRect(g, -s * 0.46, -s * 0.14, s * 0.2, s * 0.28, c, lw);
      shapeCircle(g, s * 0.36, 0, s * 0.1, c, lw);
      shapeLine(g, -s * 0.22, 0, -s * 0.14, 0, c, lw);
      shapeLine(g, s * 0.14, 0, s * 0.26, 0, c, lw);
    },
    'ic-embedding': function (g, s, c, lw) {
      shapeCircle(g, -s * 0.26, -s * 0.12, s * 0.06, c, 0, c);
      shapeCircle(g, s * 0.18, -s * 0.22, s * 0.06, c, 0, c);
      shapeCircle(g, s * 0.1, s * 0.18, s * 0.06, c, 0, c);
      shapeLine(g, -s * 0.26, -s * 0.12, s * 0.18, -s * 0.22, c, lw);
      shapeLine(g, s * 0.18, -s * 0.22, s * 0.1, s * 0.18, c, lw);
    },
    'ic-finetune': function (g, s, c, lw) {
      shapeRect(g, -s * 0.4, -s * 0.26, s * 0.5, s * 0.42, c, lw);
      shapeCircle(g, s * 0.26, s * 0.18, s * 0.12, c, lw);
      shapeLine(g, -s * 0.16, s * 0.2, s * 0.1, s * 0.2, c, lw);
    },
    'ic-deepfake': function (g, s, c, lw) {
      shapeCircle(g, 0, -s * 0.18, s * 0.14, c, lw);
      shapeLine(g, -s * 0.3, s * 0.34, -s * 0.14, s * 0.02, c, lw);
      shapeLine(g, s * 0.3, s * 0.34, s * 0.14, s * 0.02, c, lw);
      shapeLine(g, -s * 0.1, s * 0.1, s * 0.06, s * 0.2, c, lw * 1.6);
    },
    'ic-regulation': function (g, s, c, lw) {
      shapeRect(g, -s * 0.34, -s * 0.36, s * 0.68, s * 0.72, c, lw);
      shapeLine(g, -s * 0.2, -s * 0.18, s * 0.2, -s * 0.18, c, lw);
      for (var i = 0; i < 3; i += 1) shapeLine(g, -s * 0.48, -s * 0.3 + i * s * 0.3, -s * 0.34, -s * 0.3 + i * s * 0.3, c, lw);
    },
    'ic-copyright': function (g, s, c, lw) {
      shapeRect(g, -s * 0.4, -s * 0.3, s * 0.5, s * 0.6, c, lw);
      shapeRect(g, -s * 0.1, -s * 0.18, s * 0.5, s * 0.6, c, lw);
      shapeCircle(g, s * 0.3, s * 0.3, s * 0.12, c, lw);
    },
    'ic-energy': function (g, s, c, lw) {
      shapeRect(g, -s * 0.3, -s * 0.3, s * 0.6, s * 0.6, c, lw);
      shapeLine(g, -s * 0.1, 0, -s * 0.1, s * 0.22, c, lw);
      shapeLine(g, s * 0.1, -s * 0.22, s * 0.1, 0, c, lw);
    },
    'ic-generic': function (g, s, c, lw) {
      shapeRect(g, -s / 2, -s / 2, s, s, c, lw, null, s * 0.12);
      shapeCircle(g, 0, 0, s * 0.07, c, 0, c);
    }
  };

  function drawIcon(group, key, size, color) {
    var s = num(size, SHORT * 0.075);
    var c = color || C.structure;
    var lw = Math.max(1.4, s * 0.047);
    var drawer = ICON_DRAWERS[key] || ICON_DRAWERS['ic-generic'];
    try { drawer(group, s, c, lw); } catch (error) { ICON_DRAWERS['ic-generic'](group, s, c, lw); }
  }

  /* ---------- 元素工厂 ---------- */

  function makeText(content, x, y, w, opt) {
    var o = opt || {};
    return new L.Text({
      x: x * W, y: y * H, width: (w || 0.6) * W,
      text: String(content || ''),
      fontSize: o.size || FS.body,
      fontFamily: o.font || FONT_BODY,
      fontWeight: o.weight || 400,
      fill: o.color || C.ink,
      lineHeight: o.lineHeight || 1.5,
      textAlign: o.align || 'left',
      textWrap: 'break'
    });
  }
  function makeRect(x, y, w, h, opt) {
    var o = opt || {};
    return new L.Rect({
      x: x * W, y: y * H, width: w * W, height: h * H,
      fill: o.fill || tint(o.color || C.structure, 0.12),
      stroke: o.stroke || o.color || null,
      strokeWidth: o.strokeWidth === undefined ? 2 : o.strokeWidth,
      cornerRadius: o.radius || 0
    });
  }
  function makeLine(x1, y1, x2, y2, opt) {
    var o = opt || {};
    return new L.Line({
      points: [x1 * W, y1 * H, x2 * W, y2 * H],
      stroke: o.color || C.structure,
      strokeWidth: o.width || Math.max(2, SHORT * 0.004),
      strokeCap: 'round'
    });
  }
  function makeDot(x, y, r, opt) {
    var o = opt || {};
    return new L.Ellipse({
      x: x * W - r * SHORT, y: y * H - r * SHORT,
      width: r * 2 * SHORT, height: r * 2 * SHORT,
      fill: o.color || C.structure
    });
  }
  function makeIcon(key, x, y, opt) {
    var o = opt || {};
    var g = new L.Group({ x: x * W, y: y * H });
    drawIcon(g, key, o.size || SHORT * 0.075, o.color || C.structure);
    return g;
  }

  /* ---------- 动效 preset ---------- */

  function presetState(el, p) {
    var spec = el.process || {};
    var name = typeof spec === 'string' ? spec : (spec.preset || 'reveal');
    var q = typeof spec === 'string' ? {} : spec;
    var s = baseState();
    var at = num(q.at, 0);
    var local = at > 0 ? clamp((p - at) / Math.max(0.001, 1 - at), 0, 1) : p;
    switch (name) {
      case 'grow':
        s.scale = num(q.from, 0.2) + (num(q.to, 1) - num(q.from, 0.2)) * easeOut(local);
        s.opacity = clamp(0.4 + local, 0, 1);
        break;
      case 'flow':
        s.opacity = 0.35 + 0.65 * easeOut(local);
        s.dx = (1 - easeOut(local)) * SHORT * 0.012;
        break;
      case 'morph':
        s.opacity = 0.45 + 0.55 * easeOut(local);
        s.scale = 0.96 + 0.04 * easeOut(local);
        break;
      case 'compare':
        s.opacity = 0.55 + 0.45 * easeOut(local);
        break;
      case 'zoom':
        s.scale = num(q.from, 1) + (num(q.to, 1.04) - num(q.from, 1)) * easeInOut(local);
        break;
      case 'count':
        s.opacity = 1;
        break;
      case 'settle':
        s.scale = num(q.from, 0.98) + (num(q.to, 1) - num(q.from, 0.98)) * easeOut(local);
        s.opacity = 1;
        break;
      case 'loopOnce':
        var pulse = local > 0.55 && local < 0.85 ? Math.sin((local - 0.55) / 0.3 * Math.PI) : 0;
        s.scale = 1 + pulse * 0.02;
        s.opacity = 1;
        break;
      case 'reveal':
      default:
        s.opacity = num(q.dim, 0.25) + (1 - num(q.dim, 0.25)) * easeOut(local);
        break;
    }
    if (s.scale !== 1) { s.scaleX = s.scale; s.scaleY = s.scale; }
    return s;
  }

  function elementState(el, u) {
    if (el.text) return baseState();
    var ed = num(el.enter && el.enter.d, 0.1);
    var xd = num(el.exit && el.exit.d, 0.08);
    var pd = Math.max(0.001, 1 - ed - xd);
    if (u < ed) return blend(presetState(el, 0), el.enter && el.enter.from, easeOut(u / ed));
    if (u > 1 - xd) return blend(presetState(el, 1), el.exit && el.exit.to, easeIn((u - (1 - xd)) / xd));
    return presetState(el, (u - ed) / pd);
  }

  function setNodeState(node, base, s) {
    if (!node) return;
    node.opacity = num(s.opacity, 1);
    node.x = base.x + num(s.dx, 0);
    node.y = base.y + num(s.dy, 0);
    node.scaleX = num(s.scaleX, num(s.scale, 1));
    node.scaleY = num(s.scaleY, num(s.scale, 1));
    node.rotation = num(s.rotate, 0);
  }

  /* ---------- 建幕 ---------- */

  function addEl(scene, node, spec) {
    if (!node) return;
    scene.group.add(node);
    var isText = spec.kind === 'text';
    var enter = spec.enter || { d: isText ? 0.04 : 0.1, from: { opacity: isText ? 1 : (spec.anchor ? 1 : 0.65) } };
    var exit = spec.exit || { d: isText ? 0.03 : 0.08, to: { opacity: isText ? 1 : (spec.anchor ? 1 : 0.85) } };
    if (isText) {
      enter.d = Math.min(num(enter.d, 0.04), 0.06);
      enter.from = { opacity: 1 };
      exit.d = Math.min(num(exit.d, 0.03), 0.05);
    }
    scene.elements.push({
      id: spec.id || (scene.id + '-e' + (scene.elements.length + 1)),
      spec: spec,
      node: node,
      text: isText,
      enter: enter,
      exit: exit,
      base: { x: num(spec.x, 0.1) * W, y: num(spec.y, 0.1) * H },
      process: spec.process || { preset: 'reveal' }
    });
  }

  function textContent(scene, spec) {
    if (spec.text !== undefined && spec.text !== null) return String(spec.text);
    if (spec.role === 'title') return String(scene.title || '');
    return '';
  }

  function createNode(scene, spec) {
    var role = spec.role || 'body';
    var color = colorOf(role, spec);
    var kind = spec.kind || 'text';
    var size = fontOf(spec.size || spec.role);
    if (kind === 'text') {
      var content = textContent(scene, spec);
      if (!content) return null;
      return makeText(content, num(spec.x, 0.1), num(spec.y, 0.1), num(spec.w, 0.6), {
        size: size, weight: spec.weight || (spec.role === 'title' ? 700 : 400),
        color: color, align: spec.align || 'left', font: spec.font || (spec.role === 'title' ? FONT_TITLE : FONT_BODY)
      });
    }
    if (kind === 'rect') {
      return makeRect(num(spec.x, 0.1), num(spec.y, 0.1), num(spec.w, 0.3), num(spec.h, 0.12), {
        fill: spec.fill || tint(color, num(spec.opacity, 0.12)),
        stroke: spec.stroke || color,
        strokeWidth: spec.strokeWidth === undefined ? 2 : spec.strokeWidth,
        radius: spec.radius || 0
      });
    }
    if (kind === 'line') {
      var pts = spec.points;
      if (Array.isArray(pts) && pts.length >= 4) {
        return makeLine(pts[0], pts[1], pts[2], pts[3], { color: color, width: spec.strokeWidth || spec.width });
      }
      return makeLine(num(spec.x, 0.1), num(spec.y, 0.1), num(spec.x, 0.1) + num(spec.w, 0.2), num(spec.y, 0.1) + num(spec.h, 0), { color: color, width: spec.strokeWidth || spec.width });
    }
    if (kind === 'dot') {
      return makeDot(num(spec.x, 0.5), num(spec.y, 0.5), num(spec.r, 0.012), { color: color });
    }
    if (kind === 'icon') {
      return makeIcon(spec.iconKey, num(spec.x, 0.5), num(spec.y, 0.5), {
        size: spec.sizePx || num(spec.size, 0) || SHORT * (spec.iconSize || 0.075),
        color: color
      });
    }
    if (kind === 'group') {
      return new L.Group({ x: num(spec.x, 0.1) * W, y: num(spec.y, 0.1) * H });
    }
    return null;
  }

  function layoutScene(scene) {
    var boxes = [], i, el, spec, node, h, m;
    for (i = 0; i < scene.elements.length; i += 1) {
      el = scene.elements[i];
      spec = el.spec;
      node = el.node;
      if (!node) continue;
      if (el.text) {
        m = measure(node.text, node.fontSize, node.width);
        h = m.height;
        boxes.push({
          el: el, x: node.x, y: node.y, w: node.width, h: h,
          fontSize: node.fontSize
        });
      } else if (spec.kind === 'icon') {
        var s = num(spec.iconSize, 0.075) * SHORT;
        boxes.push({ el: el, x: node.x - s / 2, y: node.y - s / 2, w: s, h: s, skip: true });
      }
    }
    /* 文本之间做简单避让；图标不参与，避免误伤中轴。 */
    var texts = boxes.filter(function (b) { return !b.skip; });
    if (texts.length > 1) layout(texts, SAFE);
  }

  function buildScene(i) {
    var spec = SCENE_SPEC[i] || {};
    var g = new L.Group({ visible: false });
    stage.add(g);
    var scene = {
      id: 's' + (i + 1),
      cueId: cues[i] ? cues[i].id : 'c' + (i + 1),
      shotId: spec.shotId || 'shot' + (Math.floor(i / 3) + 1),
      recipe: spec.recipe || 'flow',
      visualVerb: spec.verb || '流动',
      title: spec.title || (cues[i] ? cues[i].text : ''),
      beats: Array.isArray(spec.beats) ? spec.beats : [0, 0.4, 0.8],
      group: g,
      elements: []
    };
    SCENES.push(scene);
    var els = Array.isArray(spec.els) ? spec.els : [];
    for (var j = 0; j < els.length; j += 1) {
      var elSpec = els[j] || {};
      var node = createNode(scene, elSpec);
      if (node) addEl(scene, node, elSpec);
    }
    layoutScene(scene);
    return scene;
  }

  function renderScene(scene, u) {
    if (!scene || !scene.elements) return;
    for (var i = 0; i < scene.elements.length; i += 1) {
      var el = scene.elements[i];
      var s = elementState(el, u);
      setNodeState(el.node, el.base, s);
      var q = el.process || {};
      if (q.preset === 'count' && el.node && el.text) {
        var from = num(q.from, 0), to = num(q.to, 100);
        var v = from + (to - from) * clamp(u, 0, 1);
        el.node.text = (q.prefix || '') + Math.round(v) + (q.suffix || '');
      }
    }
  }

  function renderAt(t) {
    var i = activeScene(t), j;
    for (j = 0; j < SCENES.length; j += 1) {
      if (SCENES[j].group) {
        SCENES[j].group.visible = j === i;
        SCENES[j].group.opacity = j === i ? 1 : 0;
      }
    }
    if (i >= 0 && SCENES[i]) renderScene(SCENES[i], sceneProgress(i, t));
  }

  /* ---------- 播放 / 音频 ---------- */

  function syncAudio(t, on) {
    var i, cue, a, ns, ne, inside, want, p;
    for (i = 0; i < cues.length; i += 1) {
      cue = cues[i];
      a = AUD[cue.id];
      if (!a || !a.el) continue;
      ns = num(cue.ns, 0);
      ne = num(cue.ne, ns + 1);
      inside = t >= ns - 0.03 && t < ne;
      if (on && inside) {
        want = Math.max(0, t - ns);
        if (Math.abs(a.el.currentTime - want) > 0.2) {
          try { a.el.currentTime = want; } catch (e) { /* ignore */ }
        }
        if (a.el.paused) {
          p = a.el.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
      } else if (!a.el.paused) {
        a.el.pause();
      }
    }
  }

  function ensureAudio(cue) {
    if (!cue || !cue.url) return;
    if (AUD[cue.id] && AUD[cue.id].url === cue.url) return;
    var el = document.createElement('audio');
    el.src = cue.url;
    el.preload = 'auto';
    el.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
    el.addEventListener('loadedmetadata', function () { /* 时长由宿主 timeline 提供 */ });
    document.body.appendChild(el);
    AUD[cue.id] = { el: el, url: cue.url };
  }

  function loop(now) {
    if (!playing) return;
    if (!lastFrame) lastFrame = now;
    var dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    T += dt;
    var total = totalNow();
    if (T >= total) {
      T = total;
      playing = false;
      raf = 0;
      renderAt(T);
      return;
    }
    renderAt(T);
    syncAudio(T, true);
    raf = global.requestAnimationFrame(loop);
  }
  function play() {
    if (playing && raf) return;
    if (!(totalNow() > 0)) return;
    if (T >= totalNow()) T = 0;
    playing = true;
    lastFrame = 0;
    global.cancelAnimationFrame(raf);
    raf = global.requestAnimationFrame(loop);
  }
  function pause() {
    playing = false;
    global.cancelAnimationFrame(raf);
    raf = 0;
    lastFrame = 0;
    syncAudio(T, false);
    renderAt(T);
  }
  function seek(t) {
    T = clamp(num(t, 0), 0, totalNow());
    lastFrame = 0;
    syncAudio(T, playing);
    renderAt(T);
    if (playing && !raf) raf = global.requestAnimationFrame(loop);
  }
  function replay() {
    T = 0;
    lastFrame = 0;
    syncAudio(0, false);
    renderAt(0);
    playing = true;
    global.cancelAnimationFrame(raf);
    raf = global.requestAnimationFrame(loop);
  }

  function adoptTimeline(list, options, msgTotal) {
    var opt = options || {};
    var gap = num(opt.gap, 0.3);
    var tail = num(opt.tail, 0.12);
    var minSlot = num(opt.minSlot, 1.4);
    var cursor = 0, ok = true, i, c, ns, ne, mine, sec, slot, d;
    for (i = 0; i < list.length; i += 1) {
      c = list[i];
      if (!c || !isFinite(Number(c.ns)) || !isFinite(Number(c.ne)) || Number(c.ne) <= Number(c.ns)) { ok = false; break; }
    }
    for (i = 0; i < list.length; i += 1) {
      c = list[i];
      mine = cues[i] || (cues[i] = { id: 'c' + (i + 1), sec: 3, text: '', ns: 0, ne: 3, url: '' });
      if (ok) {
        ns = Number(c.ns);
        ne = Number(c.ne);
      } else {
        d = num(c.duration, 0);
        sec = num(c.sec, num(mine.sec, 3));
        slot = d > 0 ? Math.max(d + tail, sec * 0.85) : sec;
        slot = Math.max(slot, minSlot);
        ns = cursor;
        ne = cursor + slot;
        cursor = ne + gap;
      }
      mine.id = mine.id || ('c' + (i + 1));
      mine.sec = num(c.sec, ne - ns) || 3;
      mine.ns = ns;
      mine.ne = ne;
      mine.url = c.url || mine.url || '';
      ensureAudio(mine);
    }
    hostTotal = num(msgTotal, 0) > 0 ? Number(msgTotal) :
      (list.length ? num(list[list.length - 1].ne, 0) + 1.0 : 0);
    return true;
  }

  function setNarration(list, options, msgTotal) {
    if (!Array.isArray(list) || !list.length) return false;
    adoptTimeline(list, options, msgTotal);
    T = 0;
    lastFrame = 0;
    renderAt(0);
    if (playing) {
      global.cancelAnimationFrame(raf);
      raf = global.requestAnimationFrame(loop);
    }
    return true;
  }

  function seekCue(id) {
    for (var i = 0; i < cues.length; i += 1) {
      if (String(cues[i].id) === String(id)) {
        seek(num(cues[i].ns, 0));
        return true;
      }
    }
    return false;
  }

  function exposeMicro() {
    global.MICRO = {
      cues: cues,
      scenes: SCENES,
      get total() { return totalNow(); },
      state: function () {
        var total = totalNow();
        return { playing: !!playing, time: clamp(num(T, 0), 0, total), total: total };
      },
      play: play,
      pause: pause,
      toggle: function () { if (playing) { pause(); } else { play(); } },
      seek: seek,
      seekCue: seekCue,
      replay: replay,
      setNarration: setNarration
    };
  }

  /* ---------- 启动 ---------- */

  function boot(options) {
    if (booted) return global.MICRO;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { boot(options); });
      return;
    }
    options = options || {};
    L = global.LeaferUI;
    if (!L || !L.Leafer) { fail('动画引擎未加载'); return global.MICRO; }
    if (document.documentElement) document.documentElement.setAttribute('data-ml-runtime', VERSION);

    initSizes();
    C = PALETTES[options.palette] || PALETTES.paper;
    VISUAL = options.visual || null;
    cues = parseScript();
    SCENE_SPEC = Array.isArray(options.scenes) ? options.scenes :
      (Array.isArray(global.SCENE_SPEC) ? global.SCENE_SPEC : []);
    if (!cues.length) { fail('缺少 ml-script 字幕块'); return global.MICRO; }
    if (!SCENE_SPEC.length) { fail('缺少 SCENE_SPEC'); return global.MICRO; }
    if (SCENE_SPEC.length !== cues.length) {
      if (global.console && console.warn) {
        console.warn('[MLRuntime] SCENE_SPEC.length=' + SCENE_SPEC.length + ' cues=' + cues.length);
      }
      SCENE_SPEC = SCENE_SPEC.slice(0, cues.length);
      while (SCENE_SPEC.length < cues.length) SCENE_SPEC.push({ recipe: 'flow', verb: '流动', title: cues[SCENE_SPEC.length].text, els: [] });
    }

    try {
      stage = new L.Leafer({ view: 'stage', width: W, height: H, fill: C.paper });
      var bg = new L.Rect({ x: 0, y: 0, width: W, height: H, fill: C.paper });
      stage.add(bg);
    } catch (stageError) {
      fail('画布初始化失败');
      return global.MICRO;
    }

    try {
      for (var i = 0; i < SCENE_SPEC.length; i += 1) buildScene(i);
    } catch (buildError) {
      fail('场景创建失败：' + (buildError && buildError.message ? buildError.message : '未知错误'));
      return global.MICRO;
    }
    ensureSubtitleSafeStyle();
    exposeMicro();
    renderAt(0);

    var loader = loaderEl();
    var error = errorEl();
    if (loader) loader.hidden = true;
    if (error) error.hidden = true;

    global.addEventListener('message', function (e) {
      var d = e.data;
      if (!d || d.__microLesson !== 'narration') return;
      var list = Array.isArray(d.cues) ? d.cues : [];
      if (list.length) {
        try { setNarration(list, null, d.total); } catch (err) { /* ignore */ }
      }
      try {
        global.parent.postMessage({ __microLesson: 'narration-ack', count: list.length, timelineVersion: 2 }, '*');
      } catch (err) { /* ignore */ }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && playing) pause();
    });

    booted = true;
    try {
      renderAt(0);
      if (options.startPlaying !== false) play();
    } catch (startErr) {
      if (global.console && console.warn) console.warn(startErr);
    }
    return global.MICRO;
  }

  global.MLRuntime = {
    version: VERSION,
    boot: boot,
    measure: measure,
    layout: layout,
    process: presetState,
    icons: { draw: drawIcon },
    registerElement: function () { /* v1 保留扩展点 */ }
  };
})(typeof window !== 'undefined' ? window : this);
