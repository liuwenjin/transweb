<template>
  <div class="tl-dub-layer">
    <!-- 配音浮窗：播放定位 + 逐句配音 -->
    <div v-if="dub.open" class="tl-dub-mask" @click="closeDubPanel"></div>
    <div
      v-if="dub.open"
      class="tl-dub-pop"
      role="dialog"
      aria-label="配音、字幕与播放定位"
    >
      <div class="tl-dub-pop-head">
        <div class="tl-dub-pop-title">
          <strong>配音 &amp; 字幕</strong>
          <span class="tl-dub-pop-meta">
            {{ scriptCues.length }} 句<template v-if="scriptTimeLabel">
              · {{ scriptTimeLabel }}</template
            >
          </span>
          <span
            v-if="timelineSynced"
            class="tl-dub-pop-sync"
            title="下方逐句时间是配音同步后的时间轴"
            >配音时间已同步</span
          >
        </div>
        <button
          type="button"
          class="tl-dub-close"
          title="关闭"
          aria-label="关闭"
          @click="closeDubPanel"
        >
          ×
        </button>
      </div>

      <div class="tl-dub-controls">
        <div class="tl-dub-voice-row">
          <el-select
            v-model="dub.voiceFilter"
            class="tl-dub-select tl-dub-filter"
            :fit-input-width="false"
            popper-class="tl-dub-select-popper"
            title="音色筛选"
            aria-label="音色筛选"
            @change="onVoiceFilterChange"
          >
            <el-option label="全部音色" value="all"></el-option>
            <el-option label="系统音色" value="system"></el-option>
            <el-option label="克隆音色" value="clone"></el-option>
          </el-select>
          <el-select
            v-model="dub.voice"
            class="tl-dub-select"
            :fit-input-width="false"
            popper-class="tl-dub-select-popper"
            :disabled="dub.busy"
            title="音色"
            aria-label="选择配音音色"
            @change="onVoiceChange"
          >
            <el-option
              v-for="voice in filteredVoices"
              :key="voice.value"
              :label="voice.label"
              :value="voice.value"
            ></el-option>
          </el-select>
        </div>
        <div class="tl-dub-control-actions">
          <button
            type="button"
            class="tl-capture-btn tl-capture-btn--record tl-dub-toggle"
            :class="{ 'tl-capture-btn--stop': dub.busy }"
            :disabled="!scriptCues.length || (dub.busy && dub.cancelled)"
            :title="
              dub.busy
                ? dub.cancelled
                  ? '正在停止配音'
                  : '停止配音'
                : '一键配音'
            "
            @click="dub.busy ? cancelDubbing() : startDubbing()"
          >
            <svg class="tl-capture-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 9.5v5h2.8L12 18V6L6.8 9.5z" />
              <path d="M15.5 8.8a4.6 4.6 0 0 1 0 6.4" />
              <path d="M18.2 6a8.6 8.6 0 0 1 0 12" />
            </svg>
            <span>{{ dub.busy ? (dub.cancelled ? "停止中…" : "停止配音") : "一键配音" }}</span>
          </button>
          <button
            type="button"
            class="tl-capture-btn tl-dub-sync-btn"
            :disabled="!scriptCues.length || dub.busy || dub.savingSubtitles"
            :title="syncButtonTitle"
            @click="saveAndSync()"
          >
            <svg class="tl-capture-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 4.5h9.5L18 8v11.5H5z" />
              <path d="M8 4.5v5h6v-5" />
              <path d="M8 15h7" />
            </svg>
            <span>{{ syncButtonLabel }}</span>
          </button>
        </div>
      </div>

      <div v-if="dub.musicEnabled" class="tl-dub-music">
        <button type="button" class="tl-dub-music-pick" :class="{ 'has-music': !!musicName }" :title="musicName ? '更换背景音乐' : '选择本地背景音乐（不超过 2MB）'" @click="pickMusic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 18V6.5l10-2v11" />
            <circle cx="6.5" cy="18" r="2.5" />
            <circle cx="16.5" cy="15.5" r="2.5" />
          </svg>
          <span>{{ musicName ? "更换" : "选择背景音乐" }}</span>
        </button>
        <span v-if="musicName" class="tl-dub-music-name" :title="musicName">{{ musicName }}</span>
        <span v-if="musicName" class="tl-dub-music-size">{{ formatMusicSize(musicSize) }}</span>
        <span v-else class="tl-dub-music-hint">可选 · 不超过 2MB · 随配音一起保存</span>
        <button v-if="musicName" type="button" class="tl-dub-music-remove" title="移除背景音乐" aria-label="移除背景音乐" @click="removeMusic">×</button>
        <input ref="musicInput" class="tl-dub-music-input" type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.webm,.flac" tabindex="-1" aria-hidden="true" @change="onMusicPicked" />
        <p v-if="musicError" class="tl-dub-music-error" role="alert">{{ musicError }}</p>
      </div>

      <div class="tl-dub-meta">
        <span class="tl-dub-count">已配 {{ dubDoneCount }} 句</span>
        <span v-if="dub.busy">{{ dub.progressText }}</span>
        <div
          class="tl-dub-progress"
          role="progressbar"
          :aria-valuenow="dubPercent"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <i :style="{ width: dubPercent + '%' }"></i>
        </div>
        <button type="button" class="tl-dub-link" @click="downloadScript">
          导出文稿
        </button>
        <button
          type="button"
          class="tl-dub-link"
          :disabled="!dubDoneCount || dub.exportingAudio"
          :title="
            dubDoneCount
              ? '把当前已生成 / 本地录音的音频打包成 ZIP 下载'
              : '还没有可导出的配音'
          "
          @click="exportDubAudio"
        >
          {{ dub.exportingAudio ? "打包中…" : "导出配音" }}
        </button>
        <button
          type="button"
          class="tl-dub-link tl-dub-import"
          :disabled="!scriptCues.length || dub.importingAudio || dub.busy"
          :title="
            scriptCues.length
              ? '导入之前导出的音频 ZIP；按文件名序号 001 / 002 匹配字幕'
              : '当前没有字幕'
          "
          @click="pickAudioZip"
        >
          {{ dub.importingAudio ? "导入中…" : "导入配音" }}
        </button>
      </div>

      <div class="tl-dub-hint-row">
        <p class="tl-dub-hint">{{ dub.hint }}</p>
      </div>
      <p v-if="miniMaxVoiceError" class="tl-dub-hint is-error">
        ⚠ MiniMax 音色加载失败：{{ miniMaxVoiceError }}
      </p>

      <!-- 计费：默认只显示总费用，点「计费明细」再展开单价 / 字符 / 服务费 -->
      <div class="tl-dub-price" :class="{ 'is-open': dub.priceOpen }">
        <button
          type="button"
          class="tl-dub-price-summary"
          :aria-expanded="dub.priceOpen ? 'true' : 'false'"
          :title="
            dub.priceOpen
              ? '收起计费明细'
              : '展开查看官方单价、计费字符与平台服务费'
          "
          @click="toggleDubPrice"
        >
          <span class="tl-dub-price-label">{{
            dubTotalIsFree ? "本课配音" : "整课全量预估"
          }}</span>
          <b class="tl-dub-price-total">{{
            dubTotalIsFree ? "免费" : dubTotalPoints.toLocaleString() + " 积分"
          }}</b>
          <span v-if="!dubTotalIsFree" class="tl-dub-price-yuan"
            >≈ ¥{{ dubTotalYuan.toFixed(2) }}</span
          >
          <span class="tl-dub-price-toggle">{{
            dub.priceOpen ? "收起明细" : "计费明细"
          }}</span>
          <svg
            class="tl-dub-price-caret"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M3 4.5 6 7.5 9 4.5" />
          </svg>
        </button>

        <div v-show="dub.priceOpen" class="tl-dub-price-detail">
          <div class="tl-dub-price-row">
            <span class="tl-dub-price-key">计费方式</span>
            <span
              >{{ dubUnitPriceLabel }}，{{ scriptCues.length }} 句 ·
              {{ dubBilledChars.toLocaleString() }} 计费字符</span
            >
          </div>
          <div class="tl-dub-price-row">
            <span class="tl-dub-price-key">官方合成费</span>
            <span
              ><b>{{ dubPricePoints.toLocaleString() }} 积分</b> ≈ ¥{{
                dubPriceYuan.toFixed(2)
              }}</span
            >
            <span class="tl-dub-price-note">按句向上取整，最低 1 积分</span>
          </div>
          <div class="tl-dub-price-row">
            <span class="tl-dub-price-key">平台服务费</span>
            <span
              ><b>{{ dubServiceFee.toLocaleString() }} 积分</b>（{{
                dubServiceRateLabel
              }}）</span
            >
            <span class="tl-dub-price-note"
              >逐句取整，实际约 {{ dubEffectiveServiceRateLabel }}</span
            >
          </div>
          <small v-if="dubDoneCount"
            >已完成 {{ dubDoneCount }} /
            {{
              scriptCues.length
            }}
            句；以上按整课全量估算，重生成会按句重新计费。</small
          >
          <small>{{ dubPriceRule }}</small>
        </div>
      </div>

      <div class="tl-dub-list">
        <div
          v-for="(cue, index) in scriptCues"
          :key="cue.id"
          class="tl-dub-item"
        >
          <span class="tl-dub-index">{{ index + 1 }}</span>
          <span
            class="tl-dub-time"
            :class="{ 'is-synced': timelineSynced }"
            :title="
              timelineSynced
                ? '按配音同步后的时间轴显示'
                : '按脚本原始时间显示'
            "
            >{{ formatClock(cue.start) }}</span
          >
          <input
            v-model="cue.text"
            class="tl-dub-text-input"
            type="text"
            maxlength="80"
            spellcheck="false"
            :disabled="dub.busy || dub.savingSubtitles"
            :title="cue.text"
            aria-label="编辑本句字幕"
            @input="onSubtitleEdit(cue)"
            @change="normalizeSubtitle(cue)"
          />
          <span class="tl-dub-state-wrap">
            <span
              class="tl-dub-state"
              :class="[
                'is-' + stateOf(cue),
                { 'is-local': isLocalCueAudio(cue) },
              ]"
              >{{ labelOf(cue) }}</span
            >
            <button
              v-if="dub.audio[cue.id]"
              type="button"
              class="tl-dub-remove-audio"
              :disabled="dub.busy || dub.status[cue.id] === 'loading'"
              :title="
                dub.busy || dub.status[cue.id] === 'loading'
                  ? '正在生成，暂不能删除'
                  : '删除第 ' + (index + 1) + ' 句配音'
              "
              aria-label="删除本句配音"
              @click.stop="removeCueAudio(cue)"
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.3"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M3 4.5h10" />
                <path d="M6.5 4.5V3.2h3v1.3" />
                <path d="M4.4 4.5l.5 8.1h6.2l.5-8.1" />
                <path d="M6.8 7v3.2M9.2 7v3.2" />
              </svg>
            </button>
          </span>
          <span class="tl-dub-actions">
            <button
              type="button"
              class="tl-dub-link"
              :disabled="dub.busy || dub.status[cue.id] === 'loading'"
              @click="generateCue(cue)"
            >
              {{ dub.audio[cue.id] ? "重生成" : "生成" }}
            </button>
            <button
              type="button"
              class="tl-dub-link"
              :disabled="!dub.audio[cue.id]"
              @click="previewCue(cue)"
            >
              试听
            </button>
            <button
              type="button"
              class="tl-dub-link tl-dub-upload"
              :disabled="dub.busy || dub.status[cue.id] === 'loading'"
              :title="localAudioTitle(cue)"
              @click="pickCueAudio(cue)"
            >
              {{ isLocalCueAudio(cue) ? "换录音" : "本地录音" }}
            </button>
          </span>
        </div>
      </div>

      <input
        ref="cueAudioInput"
        class="tl-dub-file-input"
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.webm,.flac"
        tabindex="-1"
        aria-hidden="true"
        @change="onCueAudioPicked"
      />
    </div>

    <input
      ref="audioZipInput"
      class="tl-dub-file-input"
      type="file"
      accept=".zip,application/zip"
      tabindex="-1"
      aria-hidden="true"
      @change="onAudioZipPicked"
    />
  </div>
</template>

<script>
/* 配音&字幕浮窗：状态与操作响应都在组件内部完成；
 * 只通过 webCpu.mitt.emit / on 与父组件（reviewer）交换数据。
 * 父组件 → 组件：state（dub / cues / metrics）
 * 组件 → 父组件：ready / close / toggle-price / voice-filter / cue-text /
 *                cue-audio-file / generate-cue / start-dubbing / cancel-dubbing /
 *                apply-narration / replay / remove-audio / save-subtitle / pause-preview /
 *                load-voices / export?（导出在本地完成） */
export default {
  name: "AiLessonDubPanel",

  data() {
    return {
      panelId: "",
      dub: {
        open: false,
        voice: "mm:female-chengshu",
        voiceFilter: "all",
        busy: false,
        cancelled: false,
        progressText: "",
        hint: "",
        status: {},
        audio: {},
        priceOpen: false,
        musicEnabled: false,
        exportingAudio: false,
        importingAudio: false,
        pendingCueId: "",
        subtitlePermission: "checking",
        subtitleDirty: false,
        subtitleSynced: false,
        syncLabel: "",
        savingSubtitles: false,
        savingAudioPackage: false,
        audioPackageSaved: false,
        audioPackageName: "",
        audioPackageCount: 0,
        restoringAudioPackage: false,
      },
      scriptCues: [],
      metrics: {},
      stateTimer: null,
      musicFile: null,
      musicName: "",
      musicSize: 0,
      musicMime: "",
      musicDuration: 0,
      musicError: "",
    };
  },

  created() {
    this._panelMitt = this.dubMitt();
    if (this._panelMitt) {
      this._panelMittHandler = (message) => this.handleParentMessage(message);
      this._panelMitt.on("ai-lesson-dub-panel", this._panelMittHandler);
    }
    this.post("ready");
  },

  mounted() {
    this.ensureDubSelectPopperStyle();
    this._onResize = () => this.updatePopPosition();
    window.addEventListener("resize", this._onResize);
    window.addEventListener("visualViewportResize", this._onResize);
  },

  beforeUnmount() {
    if (this._onResize) {
      window.removeEventListener("resize", this._onResize);
      window.removeEventListener("visualViewportResize", this._onResize);
      this._onResize = null;
    }
    if (this._panelMitt && this._panelMittHandler) {
      this._panelMitt.off("ai-lesson-dub-panel", this._panelMittHandler);
    }
    this._panelMitt = null;
    this._panelMittHandler = null;
    this.stopDubPreview();
    if (this.stateTimer) {
      clearTimeout(this.stateTimer);
      this.stateTimer = null;
    }
  },

  watch: {
    "dub.open"(open) {
      if (open) {
        this.$nextTick(() => this.updatePopPosition());
      }
    },
  },

  computed: {
    dubDoneCount() {
      return Number(this.metrics.doneCount) || 0;
    },
    dubPercent() {
      return Number(this.metrics.percent) || 0;
    },
    scriptTimeLabel() {
      return this.metrics.timeLabel || "";
    },
    timelineSynced() {
      return !!this.metrics.timelineSynced;
    },
    syncButtonLabel() {
      if (this.dub.savingSubtitles) return "同步中…";
      if (this.dub.syncLabel) return this.dub.syncLabel;
      return this.dub.subtitlePermission === "allowed"
        ? "保存并同步"
        : "同步到动画";
    },
    syncButtonTitle() {
      if (this.dub.savingSubtitles) return "正在同步字幕、配音和背景音乐…";
      if (this.dub.syncLabel) return "把最新字幕、配音和背景音乐保存到作品记录";
      return this.dub.subtitlePermission === "allowed"
        ? "把最新字幕、配音和背景音乐保存到作品记录，并同步到动画"
        : "把最新字幕和配音同步到动画";
    },
    dubBilledChars() {
      return Number(this.metrics.billedChars) || 0;
    },
    dubUnitPriceLabel() {
      return this.metrics.unitPriceLabel || "";
    },
    dubPricePoints() {
      return Number(this.metrics.pricePoints) || 0;
    },
    dubPriceYuan() {
      return Number(this.metrics.priceYuan) || 0;
    },
    dubServiceFee() {
      return Number(this.metrics.serviceFee) || 0;
    },
    dubServiceRateLabel() {
      return this.metrics.serviceRateLabel || "";
    },
    dubEffectiveServiceRateLabel() {
      return this.metrics.effectiveServiceRateLabel || "";
    },
    dubTotalPoints() {
      return Number(this.metrics.totalPoints) || 0;
    },
    dubTotalYuan() {
      return Number(this.metrics.totalYuan) || 0;
    },
    dubTotalIsFree() {
      return !!this.metrics.totalIsFree;
    },
    dubPriceRule() {
      return this.metrics.priceRule || "";
    },
    filteredVoices() {
      return this.metrics.voices || [];
    },
    miniMaxVoiceError() {
      return this.metrics.voiceError || "";
    },
  },

  methods: {
    /* 桌面浮窗贴底：当触发按钮较低 / 窗口较矮时，浮窗会超出视口底部，
       这里把 max-height 钳到视口内，保证列表最后两行不被屏幕切掉。 */
    updatePopPosition() {
      const pop = this.$el && this.$el.querySelector && this.$el.querySelector(".tl-dub-pop");
      if (!pop) return;
      /* 宿主把浮窗钉在第二列操作区下方时，不再用视口 max-height 覆盖 */
      if (pop.dataset && pop.dataset.columnDock === '1') return;
      if (window.innerWidth <= 640) {
        const vv = typeof window.visualViewport !== 'undefined' ? window.visualViewport : null;
        const keyboard = vv && vv.height ? Math.max(0, window.innerHeight - vv.height) : 0;
        if (vv && keyboard > 80) {
          pop.style.top = "10px";
          pop.style.bottom = Math.round(keyboard + 10) + "px";
          pop.style.maxHeight = Math.max(240, Math.round(vv.height - 20)) + "px";
        } else {
          pop.style.maxHeight = "";
          pop.style.top = "";
          pop.style.bottom = "";
        }
        return;
      }
      const margin = 16;
      const maxBottom = window.innerHeight - margin;
      const rect = pop.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > maxBottom) {
        const overflow = rect.bottom - maxBottom;
        pop.style.maxHeight = Math.max(200, Math.round(rect.height - overflow)) + "px";
      } else {
        pop.style.maxHeight = "";
      }
    },

    dubMitt() {
      const cpu = typeof window !== "undefined" ? window.webCpu : null;
      if (!cpu) return null;
      if (!cpu.mitt && typeof window.mitt === "function") {
        cpu.mitt = new window.mitt();
      }
      return cpu.mitt || null;
    },

    post(type, payload) {
      if (!this.panelId) return;
      const mitt = this.dubMitt();
      if (!mitt) return;
      mitt.emit(
        "ai-lesson-dub-panel",
        Object.assign(
          {
            source: "panel",
            panelId: this.panelId,
            type: type,
          },
          payload || {}
        )
      );
    },

    handleParentMessage(message) {
      if (!message || message.source !== "parent" || message.panelId !== this.panelId) {
        return;
      }
      if (message.type === "state") {
        this.applyParentState(message.state || {});
      }
      if (message.type === "auto-save") {
        /* 父组件在一键配音全部句子生成完后触发：跳过 busy / saving 守卫，
           但仍由父组件负责按钮置灰与保存串行。 */
        this.saveAndSync(true);
      }
      if (message.type === "import-audio") {
        this.pickAudioZip();
      }
      if (message.type === "set-music") {
        this.musicFile = message.file || null;
        const info = message.music || {};
        this.musicName = String(info.name || (message.file && message.file.name) || "");
        this.musicSize = Number(info.size) || (message.file && message.file.size) || 0;
        this.musicMime = String(info.mime || (message.file && message.file.type) || "");
        this.musicDuration = Math.max(0, Number(info.duration) || 0);
        this.musicError = "";
      }
      if (message.type === "clear-music") {
        this.musicFile = null;
        this.musicName = "";
        this.musicSize = 0;
        this.musicMime = "";
        this.musicDuration = 0;
        this.musicError = "";
      }
    },

    applyParentState(state) {
      if (state.dub) {
        const localOnly = ["pendingCueId", "exportingAudio", "importingAudio"];
        const next = Object.assign({}, this.dub, state.dub);
        localOnly.forEach((key) => {
          next[key] = this.dub[key];
        });
        this.dub = next;
      }
      if (Array.isArray(state.cues)) {
        this.scriptCues = state.cues;
      }
      if (state.metrics) {
        this.metrics = state.metrics;
      }
    },

    /* ---------- 本地 UI 操作 ---------- */

    closeDubPanel() {
      this.dub.open = false;
      this.post("close");
    },

    toggleDubPrice() {
      this.dub.priceOpen = !this.dub.priceOpen;
      this.post("toggle-price");
    },

    onVoiceFilterChange() {
      this.post("voice-filter", { value: this.dub.voiceFilter });
    },

    onVoiceChange(value) {
      this.post("set-voice", { value: value });
    },

    formatMusicSize(size) {
      const n = Number(size) || 0;
      if (!n) return "";
      return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(2) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB";
    },

    pickMusic() {
      this.musicError = "";
      const input = this.$refs.musicInput;
      if (input) input.click();
    },

    onMusicPicked(event) {
      const input = event && event.target;
      const file = input && input.files && input.files[0];
      if (input) input.value = "";
      if (!file) return;
      const maxBytes = 2 * 1024 * 1024;
      this.musicError = "";
      if (file.size > maxBytes) {
        this.musicError = "背景音乐不能超过 2MB（当前 " + (file.size / 1024 / 1024).toFixed(2) + "MB）。";
        return;
      }
      const name = file.name || "background-music";
      const isAudio = /^audio\//i.test(file.type || "") || /\.(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(name);
      if (!isAudio) {
        this.musicError = "请选择音频文件。";
        return;
      }
      this.musicFile = file;
      this.musicName = name;
      this.musicSize = file.size;
      this.musicMime = file.type || "";
      this.musicDuration = 0;
      this.post("select-music", { file: file });
    },

    removeMusic() {
      this.musicFile = null;
      this.musicName = "";
      this.musicSize = 0;
      this.musicMime = "";
      this.musicDuration = 0;
      this.musicError = "";
      this.post("remove-music");
    },

    onSubtitleEdit(cue) {
      if (!cue) return;
      this.dub.subtitleDirty = true;
      this.dub.subtitleSynced = false;
      this.setHint(
        "字幕已修改：会自动同步到动画；点右侧「保存并同步」保存到作品记录。改动较大时请重新生成该句配音。"
      );
      this.post("cue-text", { cueId: cue.id, text: cue.text });
    },

    normalizeSubtitle(cue) {
      if (!cue) return;
      const text = String(cue.text == null ? "" : cue.text)
        .replace(/\s+/g, " ")
        .trim();
      cue.text = text;
      if (!text) this.setHint("字幕不能为空：请补回文本后再同步。");
      else if (this.dub.subtitleDirty)
        this.setHint(
          "字幕已更新：会自动同步到动画；音频仍是上次生成的版本。"
        );
      this.post("cue-text", { cueId: cue.id, text: text });
    },

    setHint(text) {
      this.dub.hint = text;
    },

    generateCue(cue) {
      if (!cue || this.dub.busy || this.dub.status[cue.id] === "loading")
        return;
      this.dub.status = Object.assign({}, this.dub.status, {
        [cue.id]: "loading",
      });
      this.post("generate-cue", { cueId: cue.id });
    },

    startDubbing() {
      if (this.dub.busy || !this.scriptCues.length) return;
      this.dub.busy = true;
      this.dub.cancelled = false;
      this.dub.progressText = "0 / " + this.scriptCues.length;
      this.setHint("正在调用语音合成接口…");
      this.post("start-dubbing", { auto: false });
    },

    cancelDubbing() {
      this.dub.cancelled = true;
      this.post("cancel-dubbing");
    },

    applyNarration(notify, keepDirty) {
      this.post("apply-narration", {
        notify: !!notify,
        keepDirty: !!keepDirty,
      });
      if (notify) this.setHint("正在把最新字幕和音频同步到动画…");
    },

    replayAnimation() {
      this.post("replay");
    },

    pickAudioZip() {
      if (!this.scriptCues.length) {
        this.setHint("当前没有字幕，无法导入音频。");
        return;
      }
      if (this.dub.busy) {
        this.setHint("配音进行中，请先停止后再导入音频压缩包。");
        return;
      }
      const input = this.$refs.audioZipInput;
      if (!input) {
        this.setHint("当前浏览器不支持导入音频压缩包，请刷新后重试。");
        return;
      }
      input.value = "";
      input.click();
    },

    async onAudioZipPicked(event) {
      const input = event && event.target;
      const file = input && input.files && input.files[0];
      try { if (input) input.value = ""; } catch (error) { /* 忽略 */ }
      if (!file) return;
      if (!/\.zip$/i.test(file.name || "")) {
        this.setHint("请选择 .zip 音频压缩包。");
        return;
      }
      if (!this.scriptCues.length) {
        this.setHint("当前没有字幕，无法导入音频。");
        return;
      }
      if (this.dub.busy) {
        this.setHint("配音进行中，请先停止后再导入。");
        return;
      }
      this.dub.importingAudio = true;
      this.setHint("正在读取音频压缩包…");
      try {
        const JSZip = await this.loadJSZip();
        const zip = await JSZip.loadAsync(file);
        const names = Object.keys(zip.files || {}).filter((name) => {
          const entry = zip.files[name];
          return entry && !entry.dir && /\.(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(name);
        }).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        if (!names.length) throw new Error("压缩包里没有音频文件");
        const mapping = this.mapAudioZipEntries(names);
        for (let i = 0; i < mapping.length; i += 1) {
          const item = mapping[i];
          const blob = await zip.files[item.name].async("blob");
          const base = item.name.split("/").pop() || ("audio-" + (i + 1));
          const audioFile = new File([blob], base, {
            type: blob.type || this.audioMimeFromName(base)
          });
          this.post("cue-audio-file", { cueId: item.cueId, file: audioFile });
        }
        const matched = mapping.length;
        const total = this.scriptCues.length;
        this.setHint(
          "已提交 " + matched + " / " + total + " 段音频" +
          (matched < total ? "（其余句子保留原配音）" : "") +
          "；正在读取时长并重排时间轴…"
        );
      } catch (error) {
        this.setHint("导入配音失败：" + ((error && error.message) || error));
      } finally {
        this.dub.importingAudio = false;
      }
    },

    mapAudioZipEntries(names) {
      const cues = this.scriptCues;
      const used = new Set();
      const claimed = new Set();
      const result = [];
      const take = (name, index) => {
        if (!(index >= 1 && index <= cues.length) || used.has(index - 1)) return false;
        used.add(index - 1);
        claimed.add(name);
        result.push({ name: name, cueId: cues[index - 1].id });
        return true;
      };
      names.forEach((name) => {
        const base = (name.split("/").pop() || "").replace(/\.[^.]+$/, "");
        let index = 0;
        let match = base.match(/^(\d{1,4})(?:[^\d]|$)/);
        if (match) index = parseInt(match[1], 10);
        if (!index) {
          match = base.match(/(?:^|[^\d])(?:c|cue)[-_]?(\d{1,4})(?:[^\d]|$)/i);
          if (match) index = parseInt(match[1], 10);
        }
        take(name, index);
      });
      let cursor = 0;
      names.forEach((name) => {
        if (claimed.has(name)) return;
        while (cursor < cues.length && used.has(cursor)) cursor += 1;
        if (cursor >= cues.length) return;
        used.add(cursor);
        claimed.add(name);
        result.push({ name: name, cueId: cues[cursor].id });
        cursor += 1;
      });
      const order = new Map(cues.map((cue, index) => [cue.id, index]));
      result.sort((a, b) => order.get(a.cueId) - order.get(b.cueId));
      return result;
    },

    audioMimeFromName(name) {
      const ext = String(name || "").split(".").pop().toLowerCase();
      if (ext === "wav") return "audio/wav";
      if (ext === "m4a" || ext === "aac") return "audio/mp4";
      if (ext === "ogg" || ext === "opus") return "audio/ogg";
      if (ext === "webm") return "audio/webm";
      if (ext === "flac") return "audio/flac";
      return "audio/mpeg";
    },

    pickCueAudio(cue) {
      if (!cue || this.dub.busy) return;
      this.dub.pendingCueId = cue.id;
      const input = this.$refs.cueAudioInput;
      if (!input) {
        this.setHint("当前浏览器不支持选择本地录音，请刷新后重试。");
        return;
      }
      try {
        input.value = "";
        input.click();
      } catch (error) {
        this.setHint(
          "无法打开文件选择器：" + ((error && error.message) || error)
        );
      }
    },

    onCueAudioPicked(event) {
      const input = event && event.target;
      const file = input && input.files && input.files[0];
      const cueId = this.dub.pendingCueId;
      this.dub.pendingCueId = "";
      try {
        if (input) input.value = "";
      } catch (error) {
        /* 忽略 */
      }
      if (!file || !cueId) return;
      if (
        !/^audio\//i.test(file.type || "") &&
        !/\.(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(file.name || "")
      ) {
        this.setHint("请选择音频文件：支持 mp3 / wav / m4a / ogg 等格式。");
        return;
      }
      this.setHint("正在读取本地录音时长…");
      this.post("cue-audio-file", { cueId: cueId, file: file });
    },

    previewCue(cue) {
      const audio = this.dub.audio[cue.id];
      if (!audio) return;
      this.post("pause-preview");
      this.stopDubPreview();
      try {
        this._previewAudio = new Audio(audio.url);
        const playing = this._previewAudio.play();
        if (playing && typeof playing.catch === "function")
          playing.catch(() => {});
      } catch (error) {
        /* 忽略 */
      }
    },

    stopDubPreview() {
      if (this._previewAudio) {
        try {
          this._previewAudio.pause();
        } catch (error) {
          /* 忽略 */
        }
        this._previewAudio = null;
      }
    },

    removeCueAudio(cue) {
      if (!cue || this.dub.busy || this.dub.status[cue.id] === "loading")
        return;
      if (!this.dub.audio[cue.id]) return;
      this.stopDubPreview();
      const nextAudio = Object.assign({}, this.dub.audio);
      delete nextAudio[cue.id];
      this.dub.audio = nextAudio;
      const nextStatus = Object.assign({}, this.dub.status);
      delete nextStatus[cue.id];
      this.dub.status = nextStatus;
      this.setHint(
        "已删除第 " +
          (this.scriptCues.indexOf(cue) + 1) +
          " 句配音；动画会按字幕时长占位，点「生成」可重新配音。"
      );
      this.post("remove-audio", { cueId: cue.id });
    },

    async saveAndSync(force) {
      const isAuto = force === true;
      if (!isAuto && (this.dub.savingSubtitles || this.dub.busy)) return;
      if (!this.scriptCues.length) {
        this.setHint("当前没有可同步的字幕。");
        if (isAuto) this.post("save-package-skip");
        return;
      }
      if (this.scriptCues.some((cue) => !String(cue.text || "").trim())) {
        this.setHint("有字幕为空，请先补全文本再保存。");
        if (isAuto) this.post("save-package-skip");
        return;
      }
      if (this.dub.subtitlePermission === "checking") {
        if (isAuto) {
          this.post("save-package-skip");
          return;
        }
        if (this.dub.syncLabel) {
          this.applyNarration(false, true);
          this.setHint("正在确认保存权限，请稍后再点右侧同步按钮。");
          return;
        }
        this.applyNarration(true);
        return;
      }
      if (this.dub.subtitlePermission !== "allowed") {
        if (isAuto) {
          this.post("save-package-skip");
          return;
        }
        if (this.dub.syncLabel) {
          this.applyNarration(false, true);
          this.setHint("当前不是作品创建者：已同步到动画，但无法保存到作品记录。");
          return;
        }
        this.applyNarration(true);
        return;
      }
      this.dub.savingSubtitles = true;
      /* 取消父组件里可能还在等待的字幕防抖同步，避免保存期间又发一次状态 */
      this.post("save-package-start");
      this.setHint(
        isAuto ? "正在自动保存字幕、配音与背景音乐…" : "正在打包字幕、配音与背景音乐…"
      );
      try {
        const blob = await this.buildNarrationPackage();
        this.post("save-package", { blob: blob });
        this.setHint("正在上传字幕、配音与背景音乐压缩包并同步到动画…");
      } catch (error) {
        this.dub.savingSubtitles = false;
        /* 压包失败也要让最新字幕先落到画面上 */
        if (this.dub.syncLabel) this.applyNarration(false, true);
        this.setHint("同步失败：" + ((error && error.message) || error));
        if (isAuto)
          this.post("save-package-error", {
            message: (error && error.message) || String(error || ""),
          });
      }
    },

    /**
     * 打包字幕文本 + 全部配音：
     * - subtitles.json：所有句子的最新文本与时间；
     * - manifest.json：音频文件名、顺序、真实时长与 trim 信息；
     * - 001-...mp3：实际音频。
     */
    async buildNarrationPackage() {
      const JSZip = await this.loadJSZip();
      const zip = new JSZip();
      const title = String((this.metrics && this.metrics.title) || "动画作品");
      const createdAt = new Date().toISOString();
      const cues = this.scriptCues.map((cue, index) => ({
        id: cue.id,
        index: index,
        order: index + 1,
        text: String(cue.text == null ? "" : cue.text),
        start: Number(cue.start) || 0,
        end: Number(cue.end) || 0,
        sec: Number(cue.sec) || 0
      }));
      const manifest = {
        version: 2,
        title: title,
        createdAt: createdAt,
        backgroundMusic: null,
        cues: []
      };
      let exported = 0;
      let failed = 0;
      for (let i = 0; i < this.scriptCues.length; i += 1) {
        const cue = this.scriptCues[i];
        const audio = this.dub.audio[cue.id];
        if (!audio || !audio.url) continue;
        try {
          const blob = await this.fetchAudioBlob(audio.url);
          const extension = this.audioFileExtension(audio, blob);
          const name = this.buildAudioFileName(cue, i + 1, extension);
          zip.file(name, blob);
          manifest.cues.push({
            id: cue.id,
            order: i + 1,
            name: name,
            text: String(cue.text == null ? "" : cue.text),
            mime: blob.type || audio.mime || "",
            duration: Math.max(0, Number(audio.duration) || 0),
            leadTrim: Math.max(0, Number(audio.leadTrim) || 0),
            tailTrim: Math.max(0, Number(audio.tailTrim) || 0),
            speechDuration: Math.max(0, Number(audio.speechDuration) || 0),
            start: Number(cue.start) || 0,
            end: Number(cue.end) || 0,
            sec: Number(cue.sec) || 0
          });
          exported += 1;
        } catch (error) {
          failed += 1;
        }
      }
      if (this.dubDoneCount > 0 && !exported) {
        throw new Error("音频读取失败，未生成压缩包。");
      }
      /* 背景音乐与字幕 / 配音放进同一个 ZIP；重开作品时按 background-music.* 还原 */
      if (this.musicFile) {
        const rawExt = String(this.musicName || "background-music").split(".").pop() || "mp3";
        const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "") || "mp3";
        const musicName = "background-music." + ext;
        zip.file(musicName, this.musicFile);
        manifest.backgroundMusic = {
          name: musicName,
          originalName: this.musicName || musicName,
          mime: this.musicMime || this.musicFile.type || "",
          size: Number(this.musicSize) || Number(this.musicFile.size) || 0,
          duration: Math.max(0, Number(this.musicDuration) || 0)
        };
      }
      zip.file(
        "subtitles.json",
        JSON.stringify({ version: 2, title: title, createdAt: createdAt, cues: cues }, null, 2)
      );
      zip.file("manifest.json", JSON.stringify(manifest, null, 2));
      /* 音频本身已是压缩格式，再 DEFLATE 会额外占用内存 / CPU；
         微信 WebView 在 44 段音频打包时容易因压缩峰值白屏，直接 STORE。 */
      const blob = await zip.generateAsync({
        type: "blob",
        compression: "STORE"
      });
      const sizeMb = blob.size / 1024 / 1024;
      if (sizeMb > 200) {
        throw new Error("压缩包约 " + sizeMb.toFixed(1) + " MB，超过 200MB 上限。");
      }
      if (failed) {
        this.setHint("有 " + failed + " 段音频读取失败，已用其余音频生成压缩包…");
      }
      return blob;
    },

    saveSubtitleToRecord() {
      if (this.dub.savingSubtitles) return;
      this.dub.savingSubtitles = true;
      this.post("save-subtitle");
    },

    saveAudioPackage() {
      if (this.dub.savingAudioPackage) return;
      if (!this.dubDoneCount) {
        this.setHint("当前没有可保存的配音。");
        return;
      }
      this.dub.savingAudioPackage = true;
      this.post("save-audio-package");
    },

    formatClock(value) {
      let total = Number(value);
      if (!isFinite(total) || total < 0) total = 0;
      const minutes = Math.floor(total / 60);
      const seconds = Math.floor(total % 60);
      return (
        (minutes < 10 ? "0" : "") +
        minutes +
        ":" +
        (seconds < 10 ? "0" : "") +
        seconds
      );
    },

    stateOf(cue) {
      const status = this.dub.status[cue.id];
      if (status === "loading") return "loading";
      if (status === "error") return "error";
      if (this.dub.audio[cue.id]) return "done";
      return "idle";
    },

    labelOf(cue) {
      const state = this.stateOf(cue);
      if (state === "loading") return "生成中";
      if (state === "error") return "失败";
      if (state === "done")
        return this.isLocalCueAudio(cue) ? "本地录音" : "已配音";
      return "待配音";
    },

    isLocalCueAudio(cue) {
      const audio = cue ? this.dub.audio[cue.id] : null;
      return !!(audio && audio.source === "local");
    },

    localAudioTitle(cue) {
      if (!cue) return "选择本地录音文件";
      const audio = this.dub.audio[cue.id];
      if (audio && audio.source === "local") {
        return (
          "更换第 " +
          (this.scriptCues.indexOf(cue) + 1) +
          " 句的本地录音" +
          (audio.fileName ? "（当前：" + audio.fileName + "）" : "")
        );
      }
      return (
        "为第 " +
        (this.scriptCues.indexOf(cue) + 1) +
        " 句选择本地录音文件，支持 mp3 / wav / m4a 等格式"
      );
    },

    /* ---------- 导出文稿 / 配音 ---------- */

    downloadScript() {
      if (!this.scriptCues.length) return;
      const lines = this.scriptCues.map(
        (cue) => this.formatClock(cue.start) + "  " + cue.text
      );
      const name = (this.metrics.title || "微课") + "-口播稿.txt";
      const text = lines.join("\n");
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      this.downloadUrl(url, name);
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch (error) {
          /* 忽略 */
        }
      }, 30000);
    },

    buildTitleFileName(extension) {
      const raw = String(this.metrics.title || "动画作品");
      const safe = raw
        .replace(/[\\/:*?"<>|\r\n]+/g, "-")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80)
        .trim();
      return (
        (safe || "动画作品") +
        "." +
        (String(extension || "zip").replace(/^\.+/, "") || "zip")
      );
    },

    downloadUrl(url, filename) {
      if (!url) return;
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = filename || "download";
        link.rel = "noopener";
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } catch (error) {
        this.setHint("下载失败：" + ((error && error.message) || error));
      }
    },

    async exportDubAudio() {
      if (this.dub.exportingAudio) return;
      const items = [];
      this.scriptCues.forEach((cue, index) => {
        const audio = this.dub.audio[cue.id];
        if (audio && audio.url)
          items.push({ cue: cue, order: index + 1, audio: audio });
      });
      if (!items.length) {
        this.setHint(
          "还没有可导出的配音：请先生成配音，或为字幕选择本地录音。"
        );
        return;
      }
      this.dub.exportingAudio = true;
      let exported = 0;
      let failed = 0;
      try {
        const JSZip = await this.loadJSZip();
        const zip = new JSZip();
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          this.setHint(
            "正在打包 " + (i + 1) + " / " + items.length + " 段配音…"
          );
          try {
            const blob = await this.fetchAudioBlob(item.audio.url);
            const extension = this.audioFileExtension(item.audio, blob);
            zip.file(
              this.buildAudioFileName(item.cue, item.order, extension),
              blob
            );
            exported += 1;
          } catch (error) {
            failed += 1;
          }
        }
        if (!exported) throw new Error("没有成功读取任何音频");
        const zipBlob = await zip.generateAsync({
          type: "blob",
          compression: "STORE",
        });
        const zipUrl = URL.createObjectURL(zipBlob);
        this.downloadUrl(zipUrl, this.buildTitleFileName("zip"));
        setTimeout(() => {
          try {
            URL.revokeObjectURL(zipUrl);
          } catch (error) {
            /* 忽略 */
          }
        }, 30000);
        this.setHint(
          "已导出 " +
            exported +
            " 段配音" +
            (failed ? "（" + failed + " 段读取失败）" : "") +
            "。"
        );
      } catch (error) {
        this.setHint("导出配音失败：" + ((error && error.message) || error));
      } finally {
        this.dub.exportingAudio = false;
      }
    },

    loadJSZip() {
      if (typeof window !== "undefined" && typeof window.JSZip === "function") {
        return Promise.resolve(window.JSZip);
      }
      if (typeof window === "undefined")
        return Promise.reject(new Error("当前环境不支持压缩包导出"));
      if (window.__TL_JSZIP_PROMISE__) return window.__TL_JSZIP_PROMISE__;
      const loadScript = (src) =>
        new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = src;
          script.async = true;
          script.onload = () => {
            if (typeof window.JSZip === "function") resolve(window.JSZip);
            else reject(new Error("JSZip 已加载，但未找到构造函数"));
          };
          script.onerror = () => reject(new Error("JSZip 脚本加载失败"));
          document.head.appendChild(script);
        });
      window.__TL_JSZIP_PROMISE__ = loadScript("/common/jszip.min.js").catch(
        (error) => {
          delete window.__TL_JSZIP_PROMISE__;
          throw error;
        }
      );
      return window.__TL_JSZIP_PROMISE__;
    },

    async fetchAudioBlob(url) {
      const source = String(url || "");
      if (!source) throw new Error("音频地址为空");
      if (/^data:/i.test(source)) {
        try {
          const response = await fetch(source);
          if (response && response.ok) return await response.blob();
        } catch (error) {
          /* 忽略 */
        }
        const match = source.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
        if (!match) throw new Error("无法解析音频数据");
        const mime = match[1] || "audio/mpeg";
        const payload = match[3] || "";
        if (match[2]) {
          const binary = atob(payload);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1)
            bytes[i] = binary.charCodeAt(i);
          return new Blob([bytes], { type: mime });
        }
        return new Blob([decodeURIComponent(payload)], { type: mime });
      }
      const response = await fetch(source);
      if (!response || !response.ok)
        throw new Error(
          "音频读取失败（HTTP " + (response ? response.status : "0") + "）"
        );
      return await response.blob();
    },

    audioFileExtension(audio, blob) {
      const mime = String((blob && blob.type) || (audio && audio.mime) || "");
      if (/mpeg|mp3/i.test(mime)) return "mp3";
      if (/wav|wave|x-wav/i.test(mime)) return "wav";
      if (/mp4|m4a|aac/i.test(mime)) return "m4a";
      if (/ogg|opus/i.test(mime)) return "ogg";
      if (/webm/i.test(mime)) return "webm";
      if (/flac/i.test(mime)) return "flac";
      const nameMatch = String((audio && audio.fileName) || "").match(
        /\.([a-z0-9]{2,5})$/i
      );
      if (
        nameMatch &&
        /^(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(nameMatch[1])
      )
        return nameMatch[1].toLowerCase();
      const dataMime = String((audio && audio.url) || "").match(
        /^data:audio\/([a-z0-9.+-]+)/i
      );
      if (dataMime) {
        const value = dataMime[1].toLowerCase();
        if (/mpeg|mp3/.test(value)) return "mp3";
        if (/wav|wave/.test(value)) return "wav";
        if (/mp4|m4a|aac/.test(value)) return "m4a";
        if (/ogg|opus/.test(value)) return "ogg";
        if (/webm/.test(value)) return "webm";
      }
      const declared = String((audio && audio.format) || "").toLowerCase();
      if (/^(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/.test(declared))
        return declared;
      return "mp3";
    },

    buildAudioFileName(cue, index, extension) {
      const number = String(index).padStart(3, "0");
      const clock = this.formatClock(cue && cue.start).replace(/:/g, "-");
      const label = String((cue && cue.text) || "")
        .replace(/[\\/:*?"<>|\r\n\t]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 16)
        .trim();
      return (
        number + "-" + clock + (label ? "-" + label : "") + "." + extension
      );
    },

    ensureDubSelectPopperStyle() {
      try {
        if (typeof document === "undefined" || !document.head) return;
        let style = document.getElementById("tl-dub-select-popper-style");
        if (!style) {
          style = document.createElement("style");
          style.id = "tl-dub-select-popper-style";
          document.head.appendChild(style);
        }
        style.textContent = `
.tl-dub-select-popper.el-popper,
.tl-dub-select-popper.el-select__popper.el-popper {
  padding: 0;
  border: 1px solid #e3d8c7;
  border-radius: 10px;
  background: #fffdf8;
  box-shadow: 0 20px 44px -26px rgba(62, 42, 20, 0.46);
  overflow: hidden;
}
.tl-dub-select-popper.el-popper .el-popper__arrow {
  display: none;
}
.tl-dub-select-popper .el-select-dropdown,
.tl-dub-select-popper.el-select-dropdown {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.tl-dub-select-popper .el-select-dropdown__wrap {
  padding: 4px;
}
.tl-dub-select-popper .el-select-dropdown__item {
  height: 32px;
  border-radius: 6px;
  color: #5f5242;
  font-size: 12px;
  line-height: 32px;
}
.tl-dub-select-popper .el-select-dropdown__item.is-hovering,
.tl-dub-select-popper .el-select-dropdown__item:hover {
  background: #f7f0e4;
  color: #241c13;
}
.tl-dub-select-popper .el-select-dropdown__item.is-selected {
  color: #873321;
  font-weight: 600;
}
`;
      } catch (error) {
        /* 忽略 */
      }
    },
  },
};
</script>

<style>
/* 根节点只做容器；mask / panel 仍按绝对 / 固定定位 */
.tl-dub-layer {
  --tld-ink: #241c13;
  --tld-ink-soft: #594c3c;
  --tld-muted: #8b7c68;
  --tld-faint: #ad9d87;
  --tld-paper: #fffdf8;
  --tld-paper-2: #faf4e9;
  --tld-paper-3: #f3ebdd;
  --tld-line: #e3d7c5;
  --tld-line-strong: #cebca3;
  --tld-accent: #a8432b;
  --tld-accent-deep: #873321;
  --tld-moss: #4f6b55;
  --tld-gold: #8d641f;
  --tld-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  position: static;
  pointer-events: none;
}

.tl-dub-mask,
.tl-dub-pop {
  pointer-events: auto;
}

.tl-dub-mask {
  position: fixed;
  inset: 0;
  z-index: 45;
  background: rgba(37, 27, 16, 0.16);
  -webkit-backdrop-filter: blur(1.5px);
  backdrop-filter: blur(1.5px);
}

.tl-dub-pop {
  position: absolute;
  z-index: 46;
  top: calc(100% - 4px);
  right: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: min(560px, 100%);
  max-height: min(62vh, 560px);
  /* 面板本体不出滚动条：头部固定，逐句列表自己滚。
     overflow-y 留 auto 只作为超矮屏幕的兜底，正常手机上面板内容不超出，不会出现滚动条。 */
  overflow-x: hidden;
  overflow-y: auto;
  padding: 14px;
  border: 1px solid var(--tld-line);
  border-radius: 16px;
  background: linear-gradient(180deg, #fffdf8 0%, #fffbf4 100%);
  color: var(--tld-ink);
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  box-shadow: inset 0 2px 0 var(--tld-accent),
    0 30px 70px -34px rgba(62, 42, 20, 0.56), 0 3px 9px rgba(62, 42, 20, 0.07);
  overscroll-behavior: contain;
}

.tl-dub-pop-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex: 0 0 auto;
  margin: 0 0 10px;
  padding: 2px 2px 10px;
  border-bottom: 1px solid #eee4d5;
}

.tl-dub-pop-title {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 3px 9px;
  min-width: 0;
}

.tl-dub-pop-title strong {
  color: #211910;
  font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.tl-dub-pop-meta {
  color: var(--tld-muted);
  font-family: var(--tld-mono);
  font-size: 10px;
  line-height: 1.5;
  letter-spacing: 0.03em;
  font-variant-numeric: tabular-nums;
}

.tl-dub-pop-sync {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border: 1px solid #cddccb;
  border-radius: 999px;
  background: #eff5ed;
  color: var(--tld-moss);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.tl-dub-pop-sync::before {
  content: "";
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}

.tl-dub-close {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-top: -2px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: transparent;
  color: #8b7c68;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.tl-dub-close:hover {
  border-color: var(--tld-line);
  background: var(--tld-paper-2);
  color: var(--tld-ink);
}

.tl-dub-close:focus-visible {
  outline: 2px solid rgba(168, 67, 43, 0.72);
  outline-offset: 2px;
}

.tl-capture-btn {
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--tld-line);
  border-radius: 8px;
  background: var(--tld-paper);
  color: var(--tld-ink-soft);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.72) inset;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.tl-capture-btn > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tl-capture-btn:hover:not(:disabled) {
  border-color: var(--tld-line-strong);
  background: var(--tld-paper-2);
  color: var(--tld-ink);
}

.tl-capture-btn:focus-visible {
  outline: 2px solid rgba(168, 67, 43, 0.72);
  outline-offset: 2px;
}

.tl-capture-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.tl-capture-btn--record {
  border-color: rgba(168, 67, 43, 0.36);
  background: #fffdf8;
  color: var(--tld-accent);
}

.tl-capture-btn--record:hover:not(:disabled) {
  border-color: rgba(168, 67, 43, 0.52);
  background: rgba(168, 67, 43, 0.08);
  color: var(--tld-accent-deep);
}

.tl-capture-btn--stop {
  border-color: var(--tld-accent);
  background: var(--tld-accent);
  color: #ffffff;
}

.tl-capture-btn--stop:hover:not(:disabled) {
  border-color: #8f3321;
  background: #8f3321;
  color: #ffffff;
}

.tl-capture-icon {
  display: block;
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
}

.tl-dub-sync-btn {
  border-color: #2b2117;
  background: #2b2117;
  color: #fffaf0;
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.12) inset,
    0 6px 14px -10px rgba(43, 33, 23, 0.7);
}

.tl-dub-sync-btn:hover:not(:disabled) {
  border-color: #403223;
  background: #403223;
  color: #fffaf0;
}

.tl-dub-controls {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px 8px;
  min-width: 0;
  margin: 0 0 10px;
}

.tl-dub-voice-row {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.tl-dub-control-actions {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-left: auto;
}

.el-select.tl-dub-select {
  flex: 0 0 168px;
  width: 168px;
  min-width: 0;
  max-width: 168px;
  font-size: 12px;
}

.el-select.tl-dub-filter {
  flex-basis: 104px;
  width: 104px;
  max-width: 104px;
}

.tl-dub-select .el-select__wrapper {
  min-height: 32px;
  height: 32px;
  padding: 0 9px;
  border-radius: 8px;
  background: var(--tld-paper);
  font-size: 12px;
  box-shadow: 0 0 0 1px var(--tld-line) inset;
  transition: box-shadow 0.15s ease, background-color 0.15s ease;
}

.tl-dub-select .el-select__wrapper:hover {
  box-shadow: 0 0 0 1px var(--tld-line-strong) inset;
}

.tl-dub-select .el-select__wrapper.is-focused,
.tl-dub-select .el-select__wrapper.is-focus {
  background: #fffefb;
  box-shadow: 0 0 0 1px var(--tld-accent) inset,
    0 0 0 3px rgba(168, 67, 43, 0.1);
}

.tl-dub-select .el-select__selected-item,
.tl-dub-select .el-select__placeholder {
  overflow: hidden;
  color: var(--tld-ink-soft);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tl-dub-select .el-select__caret {
  color: #9b8c77;
}

.tl-dub-select .el-input__inner {
  height: 30px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 30px;
}

.tl-dub-music {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 7px;
  min-width: 0;
  margin: 0 0 9px;
  padding: 7px 8px;
  border: 1px solid #eadcc5;
  border-radius: 10px;
  background: #fbf5e9;
}

.tl-dub-music-pick {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid #dbc9aa;
  border-radius: 7px;
  background: var(--tld-paper);
  color: #855b18;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.tl-dub-music-pick svg {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
}

.tl-dub-music-pick:hover {
  border-color: #cda866;
  background: #f7eacf;
}

.tl-dub-music-pick.has-music {
  border-color: #d8b87d;
  background: #f6e8cb;
}

.tl-dub-music-pick:focus-visible {
  outline: 2px solid rgba(168, 67, 43, 0.72);
  outline-offset: 2px;
}

.tl-dub-music-input {
  display: none;
}

.tl-dub-music-name {
  flex: 1 1 96px;
  min-width: 0;
  overflow: hidden;
  color: #604a25;
  font-size: 11px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tl-dub-music-size {
  flex: 0 0 auto;
  color: #a18d68;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.tl-dub-music-hint {
  flex: 1 1 160px;
  color: #a18d68;
  font-size: 10.5px;
  line-height: 1.5;
}

.tl-dub-music-remove {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid #e7c4bc;
  border-radius: 50%;
  background: #fffdf8;
  color: var(--tld-accent);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}

.tl-dub-music-remove:hover {
  border-color: #db9f92;
  background: #fbede8;
}

.tl-dub-music-error {
  flex: 1 1 100%;
  margin: 0;
  color: #9a3927;
  font-size: 10.5px;
  line-height: 1.5;
}

.tl-dub-meta {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 0 0 8px;
  color: var(--tld-muted);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.tl-dub-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #5d5141;
  font-weight: 600;
}

.tl-dub-count::before {
  content: "";
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--tld-accent);
  box-shadow: 0 0 0 2px rgba(168, 67, 43, 0.12);
}

.tl-dub-progress {
  flex: 1 1 110px;
  min-width: 70px;
  height: 3px;
  border-radius: 999px;
  background: #eee4d5;
  overflow: hidden;
}

.tl-dub-progress i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tld-accent), #c87a58);
  transition: width 0.2s ease;
}

.tl-dub-link {
  flex: 0 0 auto;
  padding: 3px 6px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #9c4029;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.5;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.tl-dub-link:hover:not(:disabled) {
  background: #f7ece2;
  color: var(--tld-accent-deep);
}

.tl-dub-link:disabled {
  color: #cbbdaa;
  cursor: not-allowed;
}

.tl-dub-link:focus-visible {
  outline: 2px solid rgba(168, 67, 43, 0.72);
  outline-offset: 2px;
}

.tl-dub-hint-row {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 9px;
}

.tl-dub-hint,
.tl-dub-hint-row .tl-dub-hint {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  padding-left: 9px;
  border-left: 2px solid #dcc6ad;
  color: #786957;
  font-size: 10.5px;
  line-height: 1.65;
}

.tl-dub-hint.is-error {
  color: #9a3927;
}

.tl-dub-price {
  flex: 0 0 auto;
  margin: 0 0 10px;
  padding: 8px 10px;
  border: 1px solid var(--tld-line);
  border-radius: 10px;
  background: var(--tld-paper-2);
  color: #796a57;
  font-size: 10.5px;
  line-height: 1.6;
}

.tl-dub-price-summary {
  display: flex;
  align-items: baseline;
  gap: 7px;
  width: 100%;
  min-height: 26px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.tl-dub-price-summary:focus-visible {
  outline: 2px solid rgba(168, 67, 43, 0.72);
  outline-offset: 2px;
  border-radius: 4px;
}

.tl-dub-price-label {
  flex: 0 0 auto;
  color: #665340;
  font-weight: 600;
}

.tl-dub-price .tl-dub-price-total {
  flex: 0 0 auto;
  color: var(--tld-accent-deep);
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.tl-dub-price-yuan {
  flex: 0 0 auto;
  color: var(--tld-muted);
  font-variant-numeric: tabular-nums;
}

.tl-dub-price-toggle {
  flex: 0 0 auto;
  margin-left: auto;
  color: #923d27;
  font-size: 10px;
  font-weight: 600;
}

.tl-dub-price-caret {
  flex: 0 0 auto;
  width: 12px;
  height: 12px;
  color: #9c4831;
  transform: translateY(1px);
  transition: transform 0.16s ease;
}

.tl-dub-price.is-open .tl-dub-price-caret {
  transform: translateY(1px) rotate(180deg);
}

.tl-dub-price-detail {
  display: grid;
  gap: 4px;
  margin-top: 7px;
  padding-top: 7px;
  border-top: 1px dashed #dfcfbb;
}

.tl-dub-price-row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 1px 8px;
  align-items: baseline;
}

.tl-dub-price-key {
  color: #62513d;
  font-weight: 600;
}

.tl-dub-price b {
  color: #93402b;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tl-dub-price-note {
  grid-column: 2;
  color: #a6957f;
  font-size: 10px;
}

.tl-dub-price small {
  display: block;
  margin-top: 2px;
  color: #a6957f;
  font-size: 10px;
  line-height: 1.6;
}

.tl-dub-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  /* 末行与面板底边留足气口：移动端手势条 / 键盘会压住最后 1~3 行 */
  padding-bottom: 22px;
  scroll-padding-bottom: 22px;
  border: 1px solid var(--tld-line);
  border-radius: 10px;
  background: #fffefb;
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.7) inset;
  overscroll-behavior: contain;
  scrollbar-color: #d8c5a9 transparent;
  scrollbar-width: thin;
}

.tl-dub-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 9px;
  color: var(--tld-ink-soft);
  font-size: 12px;
  transition: background-color 0.14s ease;
}

.tl-dub-item + .tl-dub-item {
  border-top: 1px solid #f1e9dc;
}

.tl-dub-item:hover {
  background: #fbf6ed;
}

.tl-dub-index {
  flex: 0 0 auto;
  width: 20px;
  color: #b09f87;
  font-family: var(--tld-mono);
  font-size: 10px;
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.tl-dub-time {
  flex: 0 0 auto;
  width: 40px;
  color: #9d8b74;
  font-family: var(--tld-mono);
  font-size: 10px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  transition: color 0.14s ease;
}

.tl-dub-time.is-synced {
  color: #8b5838;
  font-weight: 600;
}

.tl-dub-text-input {
  box-sizing: border-box;
  flex: 1 1 auto;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #eadfce;
  border-radius: 6px;
  background: #fffdf8;
  color: #3c3225;
  font: inherit;
  font-size: 12px;
  line-height: 28px;
  outline: none;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
}

.tl-dub-text-input:hover:not(:disabled) {
  border-color: #d7c4aa;
}

.tl-dub-text-input:focus {
  border-color: #bb6b54;
  background: #fffefb;
  box-shadow: 0 0 0 2px rgba(168, 67, 43, 0.1);
}

.tl-dub-text-input::placeholder {
  color: #c4b5a1;
}

.tl-dub-text-input:disabled {
  background: #f8f3ea;
  color: #9c8f7e;
}

.tl-dub-state-wrap {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 3px;
}

.tl-dub-state {
  flex: 0 0 auto;
  padding: 2px 6px;
  border-radius: 4px;
  background: #f3ede3;
  color: #958671;
  font-size: 10px;
  line-height: 1.45;
  white-space: nowrap;
}

.tl-dub-state.is-loading {
  background: #faede4;
  color: #9f4a33;
}

.tl-dub-state.is-done {
  background: #edf3ec;
  color: #49674f;
}

.tl-dub-state.is-error {
  background: #fbe8e4;
  color: #a23d2b;
}

.tl-dub-state.is-done.is-local {
  background: #fbf0dc;
  color: #8b631f;
}

.tl-dub-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 1px;
  margin-left: auto;
}

.tl-dub-upload {
  color: var(--tld-moss);
}

.tl-dub-upload:hover:not(:disabled) {
  background: #eef4ec;
  color: #3d5943;
}

.tl-dub-remove-audio {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--tld-line);
  border-radius: 50%;
  background: #fffdf8;
  color: #82725e;
  box-shadow: 0 2px 6px -3px rgba(68, 48, 24, 0.3);
  opacity: 0;
  visibility: hidden;
  transform: scale(0.85);
  pointer-events: none;
  cursor: pointer;
  transition: opacity 0.14s ease, transform 0.14s ease, visibility 0.14s ease,
    color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;
}

.tl-dub-remove-audio svg {
  width: 12px;
  height: 12px;
}

.tl-dub-item:hover .tl-dub-remove-audio,
.tl-dub-item:focus-within .tl-dub-remove-audio {
  opacity: 1;
  visibility: visible;
  transform: scale(1);
  pointer-events: auto;
}

.tl-dub-remove-audio:hover {
  border-color: #e4b6aa;
  background: #fbede8;
  color: var(--tld-accent);
}

.tl-dub-remove-audio:focus-visible {
  opacity: 1;
  visibility: visible;
  transform: scale(1);
  pointer-events: auto;
  outline: 2px solid rgba(168, 67, 43, 0.72);
  outline-offset: 2px;
}

.tl-dub-remove-audio:disabled,
.tl-dub-item:hover .tl-dub-remove-audio:disabled,
.tl-dub-item:focus-within .tl-dub-remove-audio:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.tl-dub-file-input {
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
}

@media (pointer: coarse) {
  .tl-dub-remove-audio {
    width: 24px;
    height: 24px;
    opacity: 1;
    visibility: visible;
    transform: scale(1);
    pointer-events: auto;
  }

  .tl-dub-remove-audio svg {
    width: 13px;
    height: 13px;
  }
}

@media (max-width: 640px) {
  .tl-dub-pop {
    position: fixed;
    top: 10px;
    right: 10px;
    /* 底部留足：env() 在未声明 viewport-fit=cover 时恒为 0，
       所以用 28px 硬留白兜底，再叠加安全区，避免最后 1~2 行被手势条压住 */
    bottom: calc(28px + env(safe-area-inset-bottom, 0px));
    left: 10px;
    width: auto;
    max-height: none;
    padding: 14px 12px calc(12px + env(safe-area-inset-bottom, 0px));
    border-radius: 16px;
  }

  .tl-dub-pop-head {
    margin-bottom: 9px;
    padding-bottom: 9px;
  }

  .tl-dub-pop-title strong {
    font-size: 15px;
  }

  .tl-dub-controls {
    gap: 8px;
  }

  /* 窄屏把音色与主操作拆成两行：音色下拉铺满，主按钮各占一半。 */
  .tl-dub-voice-row {
    flex: 1 1 100%;
  }

  .el-select.tl-dub-select {
    flex: 1 1 0;
    width: auto;
    max-width: none;
  }

  .el-select.tl-dub-filter {
    flex: 0 0 92px;
    width: 92px;
    max-width: 92px;
  }

  .tl-dub-select .el-select__wrapper {
    min-height: 34px;
    height: 34px;
  }

  .tl-dub-control-actions {
    flex: 1 1 100%;
    margin-left: 0;
  }

  .tl-dub-control-actions .tl-capture-btn {
    flex: 1 1 0;
    height: 34px;
    padding: 0 9px;
    font-size: 12px;
  }

  .tl-capture-icon {
    width: 15px;
    height: 15px;
  }

  .tl-dub-hint-row {
    flex-wrap: wrap;
  }

  .tl-dub-hint-row .tl-dub-hint {
    flex: 1 1 100%;
  }

  /* 键盘 / 手势条可能盖住列表末尾：留出可滚动的尾部空间 */
  .tl-dub-list {
    min-height: 96px;
    padding-bottom: 80px;
    scroll-padding-bottom: 80px;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .tl-dub-list::-webkit-scrollbar {
    width: 0;
    height: 0;
  }

  .tl-dub-item {
    flex-wrap: wrap;
    gap: 4px 7px;
    padding: 7px 8px;
  }

  .tl-dub-index {
    width: 16px;
  }

  .tl-dub-time {
    width: 36px;
  }

  .tl-dub-text-input {
    flex: 1 1 140px;
    height: 32px;
    font-size: 13px;
    line-height: 30px;
  }

  .tl-dub-actions {
    width: 100%;
    justify-content: flex-end;
    gap: 2px;
    margin-left: 0;
  }

  .tl-dub-actions .tl-dub-link {
    padding: 4px 8px;
    font-size: 11.5px;
  }

  .tl-dub-meta {
    gap: 7px;
  }

  .tl-dub-price-summary {
    min-height: 30px;
  }
}
</style>
