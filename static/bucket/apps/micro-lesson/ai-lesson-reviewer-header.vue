<template>
  <div class="tl-reviewer-header">
    <div class="tl-capture-toolbar">
      <button v-if="state.errorCount" type="button" class="tl-capture-btn tl-capture-btn--error" title="查看 iframe 页面运行异常" @click="openErrors">
        <svg class="tl-capture-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3.5 21 20H3z" />
          <path d="M12 9v5" />
          <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
        </svg>
        <span>异常 {{ state.errorCount }}</span>
      </button>

      <el-dropdown v-if="state.jumpItems.length" class="tl-jump-dropdown" trigger="click" placement="bottom-end" :teleported="false" @command="jumpTo">
        <button type="button" class="tl-capture-btn tl-jump-btn" :title="jumpTitle" :aria-label="jumpTitle">
          <svg class="tl-capture-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 6h16" />
            <path d="M4 12h10" />
            <path d="M4 18h7" />
          </svg>
          <span>内容要点</span>
          <i v-if="jumpTimeSynced" class="tl-jump-dot" aria-hidden="true"></i>
        </button>
        <template #dropdown>
          <el-dropdown-menu class="tl-jump-menu">
            <el-dropdown-item disabled class="tl-jump-caption">
              <span>按要点定位</span>
              <em v-if="jumpTimeSynced" class="is-synced">配音时间已同步</em>
              <em v-else>脚本原始时间</em>
            </el-dropdown-item>
            <el-dropdown-item
              v-for="item in state.jumpItems"
              :key="item.id"
              :command="item.id"
              class="tl-jump-item"
              :class="{ 'is-retimed': !!item.retimed }"
            >
              <span class="tl-jump-label">{{ item.label }}</span>
              <span
                class="tl-jump-time"
                :class="{ 'is-retimed': !!item.retimed }"
                :title="item.retimed ? '按配音同步后的时间轴显示' : '按脚本原始时间显示'"
              >{{ formatClock(item.time) }}</span>
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>

      <button
        v-if="state.canDub && state.musicEnabled"
        type="button"
        class="tl-capture-btn tl-music-btn"
        :class="{ 'is-active': !!state.musicName }"
        :title="state.musicName ? '背景音乐：' + state.musicName + '（点击更换，≤2MB）' : '选择本地背景音乐（≤2MB）'"
        @click="pickMusic"
      >
        <svg class="tl-capture-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 18V6.5l10-2v11" />
          <circle cx="6.5" cy="18" r="2.5" />
          <circle cx="16.5" cy="15.5" r="2.5" />
        </svg>
        <span>背景音乐</span>
      </button>
      <input ref="musicFileInput" class="tl-music-file-input" type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.webm,.flac" @change="onMusicPicked" />

      <button type="button" class="tl-capture-btn tl-dub-btn" :class="{ 'is-active': state.dubOpen }" :disabled="!state.canDub" :title="dubTitle" :aria-expanded="state.dubOpen ? 'true' : 'false'" @click="toggleDub">
        <svg class="tl-capture-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 9.5v5h2.8L12 18V6L6.8 9.5z" />
          <path d="M15.5 8.8a4.6 4.6 0 0 1 0 6.4" />
          <path d="M18.2 6a8.6 8.6 0 0 1 0 12" />
        </svg>
        <span>{{ dubLabel }}{{ state.dubDoneCount ? ' · ' + state.dubDoneCount : '' }}</span>
      </button>

      <button type="button" class="tl-capture-btn tl-capture-btn--main" :disabled="!state.canCapture || state.screenshotBusy" :title="state.canCapture ? '截取当前 LeaferJS 画面并自动下载 PNG' : '动画画布加载中…'" @click="takeScreenshot">
        <svg class="tl-capture-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2a1 1 0 0 0 .82-.43l.84-1.14A1 1 0 0 1 10.18 4h3.64a1 1 0 0 1 .82.43l.84 1.14a1 1 0 0 0 .82.43h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" />
          <circle cx="12" cy="12.5" r="3.2" />
        </svg>
        <span>{{ state.screenshotBusy ? '截图中…' : '截图' }}</span>
      </button>

      <div class="tl-record-group">
        <button v-if="!state.isRecording" type="button" class="tl-capture-btn tl-capture-btn--record" :disabled="!state.canCapture || state.recordingBusy || state.dubBusy" title="开始录制：自动从头播放动画并录制画面与声音" @click="startRecording">
          <svg class="tl-capture-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="6" fill="currentColor" />
          </svg>
          <span>{{ state.recordingBusy ? '启动中…' : '开始录制' }}</span>
        </button>

        <button v-else type="button" class="tl-capture-btn tl-capture-btn--stop" :disabled="!state.iframeReady || state.recordingBusy" title="停止录制并自动保存视频" @click="stopRecording">
          <svg class="tl-capture-icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
          </svg>
          <span>{{ state.recordingBusy ? '处理中…' : '停止并保存' }}</span>
        </button>
      </div>
    </div>

    <div class="tl-status-row" :title="state.statusText" aria-live="polite">
      <div class="tl-status-bar">
        <span class="tl-capture-dot" :class="{ 'is-paused': state.isPaused, 'is-idle': !state.isRecording }"></span>
        <span class="tl-capture-status-text">{{ state.statusText }}</span>
      </div>

      <span v-if="state.dataLoading" class="tl-data-status is-loading" :title="state.dataLoadMessage">
        <i class="tl-data-spinner" aria-hidden="true"></i>
        <span>{{ state.dataLoadMessage || "正在加载字幕和配音数据…" }}</span>
      </span>
      <button v-if="state.pendingData" type="button" class="tl-data-status is-pending" title="有积压的字幕或配音未保存，点击打开配音&字幕" @click="toggleDub">
        <svg class="tl-data-status-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 2.5 14 13H2z" />
          <path d="M8 6.5v3" />
          <circle cx="8" cy="11.4" r="0.6" fill="currentColor" stroke="none" />
        </svg>
        <span>{{ state.pendingText }}</span>
      </button>
      <span v-if="!state.dataLoading && !state.pendingData && state.dataLoadState === 'error'" class="tl-data-status is-error" :title="state.dataLoadMessage">
        <span>{{ state.dataLoadMessage || "字幕和配音加载失败" }}</span>
      </span>
      <span v-if="!state.dataLoading && !state.pendingData && state.dataLoadState === 'loaded'" class="tl-data-status is-loaded" :title="state.dataLoadMessage">
        <span>{{ state.dataStatusText }}</span>
      </span>

      <a v-if="state.lastScreenshot" class="tl-capture-thumb" :href="state.lastScreenshot" :download="state.lastScreenshotName" title="下载最近一次截图">
        <img :src="state.lastScreenshot" alt="最近一次截图预览">
      </a>

      <a v-if="state.lastVideoUrl" class="tl-capture-link" :href="state.lastVideoUrl" :download="state.lastVideoName" :title="'下载最近一次录制的视频（' + state.lastVideoFormatLabel + '）'">最近视频 · {{ state.lastVideoFormatLabel }}</a>
    </div>
  </div>
</template>

<script>
  export default {
    name: 'AiLessonReviewerHeader',

    data() {
      return {
        panelId: '',
        state: {
          errorCount: 0,
          jumpItems: [],
          canDub: false,
          dubOpen: false,
          dubDoneCount: 0,
          dubUnitPriceLabel: '',
          dubBusy: false,
          dubPackageSaved: false,
          dubRestoringAudioPackage: false,
          canCapture: false,
          iframeReady: false,
          screenshotBusy: false,
          isRecording: false,
          recordingBusy: false,
          statusText: '',
          isPaused: false,
          lastScreenshot: '',
          lastScreenshotName: '',
          lastVideoUrl: '',
          lastVideoName: '',
          lastVideoFormatLabel: '',
          dataLoading: false,
          dataLoadState: 'idle',
          dataLoadMessage: '',
          dataStatusText: '',
          pendingData: false,
          pendingText: '',
          pendingCount: 0
        }
      };
    },

    created() {
      this._mitt = this.headerMitt();
      if (this._mitt) {
        this._mittHandler = (message) => this.handleParentMessage(message);
        this._mitt.on('ai-lesson-reviewer-header', this._mittHandler);
      }
      this.post('ready');
    },

    mounted() {
      this.reportHeight();
      if (typeof ResizeObserver !== 'undefined' && this.$el) {
        this._heightObserver = new ResizeObserver(() => this.reportHeight());
        this._heightObserver.observe(this.$el);
      }
    },

    beforeUnmount() {
      if (this._heightObserver) {
        this._heightObserver.disconnect();
        this._heightObserver = null;
      }
      if (this._mitt && this._mittHandler) {
        this._mitt.off('ai-lesson-reviewer-header', this._mittHandler);
      }
      this._mitt = null;
      this._mittHandler = null;
    },

    computed: {
      dubLabel() {
        return this.state.dubLabel || '配音&字幕';
      },

      jumpTimeSynced() {
        return (this.state.jumpItems || []).some((item) => item && item.retimed);
      },

      jumpTitle() {
        if (!this.state.jumpItems.length) return '按内容要点定位播放位置';
        return this.jumpTimeSynced
          ? '按配音同步后的时间轴定位 · ' + this.state.jumpItems.length + ' 项'
          : '按脚本原始时间定位 · ' + this.state.jumpItems.length + ' 项';
      },

      dubTitle() {
        if (this.state.dubRestoringAudioPackage) {
          return '正在从作品记录还原配音压缩包…';
        }
        if (this.state.dubTitle) return this.state.dubTitle;
        if (!this.state.canDub) return '这段动画没有 ml-script 字幕块，无法配音';
        return (
          '配音&字幕（音色 / 字幕编辑 / 一键生成 / 逐句试听）· ' +
          (this.state.dubUnitPriceLabel || '') +
          (this.state.dubPackageSaved ? ' · 已保存配音包' : '')
        );
      }
    },

    methods: {
      headerMitt() {
        const cpu = typeof window !== 'undefined' ? window.webCpu : null;
        if (!cpu) return null;
        if (!cpu.mitt && typeof window.mitt === 'function') {
          cpu.mitt = new window.mitt();
        }
        return cpu.mitt || null;
      },

      post(type, payload) {
        if (!this.panelId) return;
        const mitt = this.headerMitt();
        if (!mitt) return;
        mitt.emit('ai-lesson-reviewer-header', Object.assign({
          source: 'header',
          panelId: this.panelId,
          type: type
        }, payload || {}));
      },

      handleParentMessage(message) {
        if (!message || message.source !== 'parent' || message.panelId !== this.panelId) return;
        if (message.type === 'state' && message.state) {
          this.state = message.state;
        }
      },

      reportHeight() {
        if (!this.$el) return;
        const height = Math.ceil(this.$el.getBoundingClientRect().height || 0);
        if (height > 0) this.post('height', { height: height });
      },

      pickMusic() {
        const input = this.$refs.musicFileInput;
        if (input) input.click();
      },

      onMusicPicked(event) {
        const input = event && event.target;
        const file = input && input.files && input.files[0];
        if (input) input.value = "";
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
          this.post("music-error", {
            message: "背景音乐不能超过 2MB（当前 " + (file.size / 1024 / 1024).toFixed(2) + "MB）。",
          });
          return;
        }
        const name = file.name || "";
        if (!/^audio\//i.test(file.type || "") && !/\.(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(name)) {
          this.post("music-error", { message: "请选择音频文件。" });
          return;
        }
        this.post("select-music", { file: file });
      },

      openErrors() {
        this.post('open-errors');
      },

      jumpTo(command) {
        this.post('jump-to', { command: command });
      },

      toggleDub() {
        this.post('toggle-dub');
      },

      takeScreenshot() {
        this.post('screenshot');
      },

      startRecording() {
        this.post('start-recording');
      },

      stopRecording() {
        this.post('stop-recording');
      },

      formatClock(value) {
        let total = Number(value);
        if (!isFinite(total) || total < 0) total = 0;
        const minutes = Math.floor(total / 60);
        const seconds = Math.floor(total % 60);
        return (minutes < 10 ? '0' : '') + minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
      }
    }
  };
</script>

<style>
  .tl-reviewer-header {
    --tlh-ink: #241c13;
    --tlh-ink-soft: #5f5242;
    --tlh-muted: #8b7c68;
    --tlh-paper: #fffdf8;
    --tlh-paper-2: #f7f0e4;
    --tlh-line: #e3d8c7;
    --tlh-line-strong: #cdbba2;
    --tlh-accent: #a8432b;
    --tlh-accent-deep: #873321;
    --tlh-moss: #55715b;
    --tlh-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    width: 100%;
  }

  /* ---------- 工具栏 ---------- */
  .tl-capture-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-content: center;
    justify-content: flex-end;
    gap: 7px;
    min-height: 32px;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    flex-shrink: 0;
  }

  .tl-capture-toolbar > * {
    align-self: center;
    margin: 0;
  }

  .tl-capture-btn,
  .tl-capture-thumb,
  .tl-capture-link {
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }

  .tl-record-group {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .tl-capture-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--tlh-line);
    border-radius: 8px;
    background: rgba(255, 253, 248, 0.86);
    color: var(--tlh-ink-soft);
    font-family: inherit;
    font-size: 11px;
    font-weight: 500;
    line-height: 1;
    letter-spacing: 0.01em;
    white-space: nowrap;
    box-shadow: 0 1px 0 rgba(255, 255, 255, 0.72) inset;
    cursor: pointer;
    transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease,
      box-shadow 0.16s ease;
  }

  .tl-capture-btn:hover:not(:disabled) {
    border-color: var(--tlh-line-strong);
    background: var(--tlh-paper-2);
    color: var(--tlh-ink);
  }

  .tl-capture-btn:focus-visible {
    outline: 2px solid rgba(168, 67, 43, 0.72);
    outline-offset: 2px;
  }

  .tl-capture-btn:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }

  /* 截图是工具栏里最常用的一拍即得操作：用墨色实心按钮建立主次。 */
  .tl-capture-btn--main {
    border-color: #2b2117;
    background: #2b2117;
    color: #fffaf0;
    box-shadow: 0 1px 0 rgba(255, 255, 255, 0.12) inset,
      0 6px 14px -10px rgba(43, 33, 23, 0.7);
  }

  .tl-capture-btn--main:hover:not(:disabled) {
    border-color: #403223;
    background: #403223;
    color: #fffaf0;
  }

  .tl-capture-btn--record {
    border-color: rgba(168, 67, 43, 0.36);
    background: rgba(255, 252, 247, 0.86);
    color: var(--tlh-accent);
  }

  .tl-capture-btn--record:hover:not(:disabled) {
    border-color: rgba(168, 67, 43, 0.52);
    background: rgba(168, 67, 43, 0.08);
    color: var(--tlh-accent-deep);
  }

  .tl-capture-btn--stop {
    border-color: var(--tlh-accent);
    background: var(--tlh-accent);
    color: #ffffff;
  }

  .tl-capture-btn--stop:hover:not(:disabled) {
    border-color: #8f3321;
    background: #8f3321;
    color: #ffffff;
  }

  .tl-capture-btn--error {
    border-color: rgba(168, 67, 43, 0.34);
    background: rgba(255, 250, 246, 0.9);
    color: var(--tlh-accent);
  }

  .tl-capture-btn--error:hover:not(:disabled) {
    border-color: rgba(168, 67, 43, 0.5);
    background: rgba(168, 67, 43, 0.08);
    color: var(--tlh-accent-deep);
  }

  .tl-capture-icon {
    display: block;
    width: 15px;
    height: 15px;
    flex-shrink: 0;
  }

  .tl-dub-btn.is-active,
  .tl-jump-btn[aria-expanded="true"],
  .tl-music-btn.is-active {
    border-color: var(--tlh-line-strong);
    background: #f2e7d7;
    color: var(--tlh-ink);
  }

  .tl-music-btn.is-active {
    border-color: #dec89f;
    background: #fbf1dc;
    color: #8a5f1e;
  }

  .tl-jump-btn {
    position: relative;
  }

  /* 提示时间轴已经按配音重排的小绿点，不抢文字层级。 */
  .tl-jump-dot {
    display: block;
    flex: 0 0 auto;
    width: 5px;
    height: 5px;
    margin-left: 1px;
    border-radius: 50%;
    background: var(--tlh-moss);
    box-shadow: 0 0 0 2px rgba(85, 113, 91, 0.14);
  }

  /* ---------- 内容要点 ---------- */
  .tl-jump-dropdown {
    display: inline-flex;
    align-items: center;
  }

  .tl-jump-dropdown .el-popper.is-light {
    border: 0;
    background: transparent;
    box-shadow: none;
  }

  .tl-jump-dropdown .el-popper.is-light .el-popper__arrow {
    display: none;
  }

  .el-dropdown-menu.tl-jump-menu {
    min-width: 248px;
    max-width: min(320px, calc(100vw - 32px));
    margin: 0;
    padding: 6px;
    border: 1px solid var(--tlh-line);
    border-radius: 12px;
    background: var(--tlh-paper);
    box-shadow: 0 24px 52px -30px rgba(62, 42, 20, 0.5),
      0 3px 8px rgba(62, 42, 20, 0.06);
  }

  .tl-jump-menu .el-dropdown-menu__item {
    box-sizing: border-box;
    min-height: 34px;
    margin: 0;
    padding: 7px 9px;
    border-radius: 8px;
    color: var(--tlh-ink-soft);
    font-size: 12px;
    line-height: 1.5;
    transition: background-color 0.14s ease, color 0.14s ease;
  }

  .tl-jump-menu .el-dropdown-menu__item:not(.is-disabled):hover,
  .tl-jump-menu .el-dropdown-menu__item:not(.is-disabled):focus {
    background: var(--tlh-paper-2);
    color: var(--tlh-ink);
  }

  .tl-jump-menu .el-dropdown-menu__item.tl-jump-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .tl-jump-menu .el-dropdown-menu__item.tl-jump-item + .tl-jump-item {
    margin-top: 1px;
  }

  .tl-jump-menu .el-dropdown-menu__item.tl-jump-caption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 24px;
    margin: 0 0 4px;
    padding: 2px 9px 7px;
    border-bottom: 1px solid #eee5d7;
    border-radius: 0;
    background: transparent;
    color: #9a8b76;
    font-size: 10px;
    line-height: 1.4;
    letter-spacing: 0.06em;
    cursor: default;
  }

  .tl-jump-caption em {
    flex: 0 0 auto;
    color: #a0917c;
    font-size: 9.5px;
    font-style: normal;
    letter-spacing: 0.02em;
  }

  .tl-jump-caption em.is-synced {
    color: var(--tlh-moss);
  }

  .tl-jump-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-jump-time {
    flex: 0 0 auto;
    padding: 2px 6px;
    border: 1px solid #ece2d3;
    border-radius: 5px;
    background: #fbf7ef;
    color: #7d6e5a;
    font-family: var(--tlh-mono);
    font-size: 10px;
    line-height: 1.35;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
  }

  .tl-jump-time.is-retimed {
    border-color: #efd7ca;
    background: #fcf1ea;
    color: var(--tlh-accent-deep);
    font-weight: 600;
  }

  .tl-jump-item:hover .tl-jump-time,
  .tl-jump-item:focus .tl-jump-time {
    border-color: #e2d3bf;
    background: #fffdf8;
  }

  /* ---------- 提示行 ---------- */
  .tl-status-row {
    display: flex;
    flex: 0 0 auto;
    align-self: start;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    /* 固定第二行高度：有状态提示 / 无状态提示时 header 高度不变，
       始终保留「控件行 + 状态行」两行，不会因加载完成、提示出现而抖动。 */
    height: 30px;
    min-height: 30px;
    margin: 0;
    white-space: nowrap;
    flex-wrap: nowrap;
    overflow: hidden;
    row-gap: 0;
  }

  .tl-status-bar {
    display: none;
    flex: 1 1 auto;
    align-items: center;
    justify-content: flex-start;
    gap: 6px;
    width: auto;
    max-width: none;
    min-width: 0;
    min-height: 22px;
    margin: 0;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.5;
    color: var(--tlh-muted);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .tl-capture-status-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-data-status {
    display: inline-flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 240px;
    height: 22px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 6px;
    font: inherit;
    font-size: 10.5px;
    line-height: 1;
    white-space: nowrap;
    overflow: hidden;
    cursor: default;
  }

  .tl-data-status > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-data-status.is-loading {
    color: #3e607e;
    background: #f2f7fb;
    border-color: #dbe8f1;
  }

  .tl-data-status.is-pending {
    color: #855c1f;
    background: #fcf5e6;
    border-color: #eed9ae;
    cursor: pointer;
  }

  .tl-music-file-input {
    display: none;
  }

  .tl-data-status.is-loaded {
    display: none;
    color: var(--tlh-moss);
    background: #f0f4ed;
    border-color: #cfdccb;
  }

  .tl-data-status.is-error {
    color: #953522;
    background: #fbf0ea;
    border-color: #efd1c6;
  }

  .tl-data-status-icon {
    flex: 0 0 auto;
    width: 12px;
    height: 12px;
  }

  .tl-data-spinner {
    flex: 0 0 auto;
    width: 10px;
    height: 10px;
    border: 1.5px solid currentColor;
    border-right-color: transparent;
    border-radius: 50%;
    animation: tl-data-spin 0.7s linear infinite;
  }

  @keyframes tl-data-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .tl-capture-dot {
    display: inline-block;
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    border-radius: 9999px;
    background: #c44a34;
    animation: tl-capture-pulse 1.4s ease-out infinite;
  }

  .tl-capture-dot.is-paused {
    background: #c69035;
    animation: none;
  }

  .tl-capture-dot.is-idle {
    background: #5b4d3d;
    animation: none;
  }

  @keyframes tl-capture-pulse {
    0% { box-shadow: 0 0 0 0 rgba(196, 74, 52, 0.42); }
    70% { box-shadow: 0 0 0 6px rgba(196, 74, 52, 0); }
    100% { box-shadow: 0 0 0 0 rgba(196, 74, 52, 0); }
  }

  .tl-capture-thumb {
    display: block;
    flex: 0 0 auto;
    width: 44px;
    height: 28px;
    border: 1px solid var(--tlh-line);
    border-radius: 7px;
    overflow: hidden;
    background: var(--tlh-paper-2);
  }

  .tl-capture-thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .tl-capture-link {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--tlh-accent);
    text-decoration: underline;
    text-decoration-color: rgba(168, 67, 43, 0.32);
    text-underline-offset: 3px;
    white-space: nowrap;
  }

  /* 平板和手机：标题 / 摘要 / header 上下排布 */
  @media (max-width: 1024px) {
    .tl-reviewer-header .tl-capture-toolbar {
      width: 100%;
      max-width: 100%;
      justify-content: flex-start;
      gap: 6px 8px;
      padding-top: 10px;
      border-top: 0;
    }
  }

  @media (max-width: 640px) {
    /* 移动端只保留状态提示：右上角截图 / 录制 / 配音等操作全部隐藏 */
    .tl-capture-toolbar {
      display: none;
    }

    /* 最近截图 / 视频下载入口也属于操作结果，不占用移动端状态行 */
    .tl-capture-thumb,
    .tl-capture-link {
      display: none;
    }

    /* 移动端状态行收成“只在加载 / 出错时出现”的提示；
       加载成功的徽章交给作品元信息行，避免调试感和大色块。 */
    .tl-status-row {
      gap: 6px;
      margin-top: 0;
      height: auto;
      min-height: 0;
      flex-wrap: wrap;
      overflow: visible;
    }

    .tl-status-bar {
      display: none;
    }

    .tl-data-status.is-loaded {
      display: none;
    }

    .tl-data-status {
      max-width: 100%;
      height: 22px;
      padding: 0 8px;
      border-radius: 6px;
      font-size: 10.5px;
      letter-spacing: 0.01em;
    }

    .tl-capture-btn {
      flex: 0 0 auto;
      height: 34px;
      padding: 0 13px;
    }

    .tl-capture-icon {
      width: 15px;
      height: 15px;
    }

    .tl-capture-thumb {
      width: 42px;
      height: 26px;
    }
  }

  @media (max-width: 480px) {
    .tl-reviewer-header .tl-record-group {
      flex: 1 1 auto;
    }

    .tl-reviewer-header .tl-record-group .tl-capture-btn--record,
    .tl-reviewer-header .tl-record-group .tl-capture-btn--stop {
      flex: 1 1 auto;
      justify-content: center;
    }
  }
</style>
