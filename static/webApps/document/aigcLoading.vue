<template>
  <div
    ref="containerRef"
    class="tw-relative tw-w-full tw-h-full tw-overflow-hidden aigc-loader"
  >
    <canvas
      ref="canvasRef"
      class="tw-absolute tw-inset-0 tw-w-full tw-h-full aigc-canvas"
    ></canvas>

    <div class="tw-absolute tw-inset-0 tw-pointer-events-none aigc-grid"></div>
    <div
      class="tw-absolute tw-inset-0 tw-pointer-events-none aigc-spotlight"
    ></div>
    <div
      class="tw-absolute tw-top-0 tw-left-0 tw-right-0 aigc-topline"
    ></div>

    <transition name="aigcvis-fade">
      <div
        v-if="!result"
        class="tw-absolute tw-inset-0 tw-z-[5] tw-flex tw-items-center tw-justify-center tw-pointer-events-none aigcvis-stage"
      >
        <svg
          class="aigcvis-svg"
          viewBox="40 20 520 360"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          focusable="false"
        >
          <line
            v-for="(ln, i) in inputHiddenLines"
            :key="'ih' + i"
            :x1="ln.x1"
            :y1="ln.y1"
            :x2="ln.x2"
            :y2="ln.y2"
            class="aigcvis-synapse"
            :style="{ animationDelay: ln.delay + 's' }"
          />

          <line
            v-for="(ln, i) in hiddenOutputLines"
            :key="'ho' + i"
            :x1="ln.x1"
            :y1="ln.y1"
            :x2="ln.x2"
            :y2="ln.y2"
            class="aigcvis-synapse aigcvis-synapse--out"
            :style="{ animationDelay: ln.delay + 's' }"
          />

          <circle
            v-for="(n, i) in inputNodes"
            :key="'in' + i"
            :cx="n.x"
            :cy="n.y"
            :r="6"
            class="aigcvis-node aigcvis-node--input"
            :style="{ animationDelay: i * 0.15 + 's' }"
          />

          <circle
            v-for="(n, i) in hiddenNodes"
            :key="'hn' + i"
            :cx="n.x"
            :cy="n.y"
            :r="hiddenRadius(i)"
            class="aigcvis-node aigcvis-node--hidden"
            :style="{ animationDelay: i * 0.12 + 's' }"
          />

          <circle
            v-for="(n, i) in outputNodes"
            :key="'on' + i"
            :cx="n.x"
            :cy="n.y"
            :r="7"
            class="aigcvis-node aigcvis-node--output"
            :style="{ animationDelay: i * 0.18 + 's' }"
          />

          <circle cx="300" cy="200" :r="coreRadius" class="aigcvis-core" />
          <circle
            cx="300"
            cy="200"
            :r="coreRadius * 0.55"
            class="aigcvis-core-inner"
          />

          <path :d="waveformPath" class="aigcvis-waveform" />
          <path :d="distributionPath" class="aigcvis-distribution" />

          <circle
            :cx="dataParticle.x"
            :cy="dataParticle.y"
            r="4"
            class="aigcvis-particle"
          />

          <line
            :x1="attentionRay.x1"
            :y1="attentionRay.y1"
            :x2="attentionRay.x2"
            :y2="attentionRay.y2"
            class="aigcvis-attention"
          />
          <circle
            :cx="attentionRay.x2"
            :cy="attentionRay.y2"
            r="3"
            class="aigcvis-attention-dot"
          />

          <circle
            cx="300"
            cy="200"
            r="50"
            class="aigcvis-progress-track"
          />
          <path :d="progressArcPath" class="aigcvis-progress" />

          <circle
            v-for="(pt, i) in floatingTokens"
            :key="'tk' + i"
            :cx="pt.x"
            :cy="pt.y"
            :r="pt.r"
            class="aigcvis-token"
            :style="{ animationDelay: pt.delay + 's' }"
          />

          <text
            v-for="(f, i) in floatingPrompts"
            :key="'fp' + i"
            :x="f.x"
            :y="f.y"
            class="aigcvis-prompt"
            :style="{
              animationDelay: f.delay + 's',
              animationDuration: f.duration + 's',
            }"
          >
            {{ f.text }}
          </text>

          <line
            v-for="(ln, i) in mappingLines"
            :key="'ml' + i"
            :x1="ln.x1"
            :y1="ln.y1"
            :x2="ln.x2"
            :y2="ln.y2"
            class="aigcvis-mapping"
            :style="{ animationDelay: ln.delay + 's' }"
          />

          <text x="300" y="206" class="aigcvis-core-percent">
            {{ Math.floor(progress) }}%
          </text>
        </svg>

        <transition name="milestone-pop">
          <div v-if="milestone" class="aigcvis-milestone" role="status">
            <span class="aigcvis-milestone-icon" aria-hidden="true">{{
              milestone.icon
            }}</span>
            <span class="aigcvis-milestone-text">{{ milestone.text }}</span>
            <span class="aigcvis-milestone-pct">{{ milestone.at }}%</span>
          </div>
        </transition>

        <div
          class="aigcvis-hint"
          :class="{ 'is-generating': isGenerating, 'is-long': longWaiting }"
        >
          <div class="aigcvis-hint-head">
            <span class="aigcvis-hint-phase">
              <span class="aigcvis-hint-phase-icon" aria-hidden="true">{{
                phaseIcon
              }}</span>
              {{ phaseLabel }}
            </span>
            <span class="aigcvis-hint-say">
              <transition name="hint-swap">
                <span class="aigcvis-hint-text" :key="hintText">{{
                  hintText
                }}</span>
              </transition>
            </span>
            <span class="aigcvis-hint-percent"
              >{{ Math.floor(progress) }}<i>%</i></span
            >
          </div>

          <!-- 模型思考（reason_content / reasoning_content）实时流：
               有推理内容时占用小贴士的位置，让等待的人能读到「它正在想什么」 -->
          <div
            v-if="reasonText"
            class="aigcvis-reason"
            :class="{ 'is-live': reasonLive }"
            role="log"
            aria-live="off"
            aria-label="模型思考过程"
          >
            <div class="aigcvis-reason-head">
              <span class="aigcvis-reason-dot" aria-hidden="true"></span>
              <span class="aigcvis-reason-label">{{
                reasonLive ? "思考中" : "思考过程"
              }}</span>
              <span class="aigcvis-reason-count" aria-hidden="true"
                >{{ reasonCount }} 字</span
              >
            </div>
            <div
              ref="reasonBox"
              class="aigcvis-reason-body"
              @scroll="onReasonScroll"
            ><span class="aigcvis-reason-text">{{ reasonText }}</span
              ><span
                v-if="reasonLive"
                class="aigcvis-reason-caret"
                aria-hidden="true"
              ></span></div>
          </div>

          <div v-else class="aigcvis-hint-tip">
            <span class="aigcvis-tip-tag"
              ><span aria-hidden="true">✦</span> {{ tip.tag }}</span
            >
            <span class="aigcvis-tip-count" aria-hidden="true">{{
              tipCounter
            }}</span>
            <span class="aigcvis-tip-wrap">
              <transition name="tip-swap">
                <span class="aigcvis-tip-text" :key="tip.text">{{
                  tip.text
                }}</span>
              </transition>
            </span>
          </div>

          <div class="aigcvis-hint-meta">
            <span class="aigcvis-meta-slot">
              <transition name="tip-swap" mode="out-in">
                <span
                  v-if="cheerText"
                  key="cheer"
                  class="aigcvis-cheer-say"
                  role="status"
                  >{{ cheerText }}</span
                >
                <span v-else key="meta" class="aigcvis-meta-text">{{
                  metaText
                }}</span>
              </transition>
            </span>
            <transition name="cheer-in">
              <button
                v-if="showCheer"
                type="button"
                class="aigcvis-cheer"
                @click="cheer"
              >
                <span aria-hidden="true">👏</span>
                <span>给 AI 加油</span>
                <b
                  v-if="cheerCount"
                  :key="cheerCount"
                  class="aigcvis-cheer-count"
                  >{{ cheerCount }}</b
                >
              </button>
            </transition>
          </div>
        </div>
      </div>
    </transition>

    <div
      v-if="result"
      ref="scrollContainer"
      class="tw-relative tw-z-10 tw-h-full tw-w-full tw-p-8 tw-overflow-y-auto tw-scrollbar-hide"
    >
      <div class="tw-max-w-3xl tw-mx-auto">
        <div
          v-if="index === 0"
          class="tw-flex tw-items-center tw-gap-3 tw-mb-6 aigc-step-header"
        >
          <div class="aigc-step-dot"></div>
          <span class="aigc-step-label">
            <span class="aigc-step-prefix"
              >STEP {{ index + 1 }} / {{ steps.length }}</span
            >
            <span class="aigc-step-text">{{ steps[index] }}</span>
          </span>
          <div class="aigc-step-progress">
            <span :class="{ active: index >= 0 }"></span>
            <span :class="{ active: index >= 1 }"></span>
            <span :class="{ active: index >= 2 }"></span>
          </div>
        </div>

        <div class="aigc-console">
          <div class="aigc-console-header">
            <span class="console-tag">✦</span>
            <span class="console-title">Generation Stream</span>
          </div>
          <div
            class="aigc-console-body tw-whitespace-pre-wrap tw-break-words"
          >
            {{ displayedResult }}<span v-if="isPrinting" class="aigc-cursor"></span>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="!result"
      class="aigcvis-progressbar"
      role="progressbar"
      aria-label="生成进度"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.floor(progress)"
    >
      <div
        class="aigcvis-progressbar-fill"
        :style="{ width: progress + '%' }"
      ></div>
      <div
        class="aigcvis-progressbar-shimmer"
        :style="{ left: progress + '%' }"
      ></div>
    </div>
  </div>
</template>

<script>
// ============================================================
// 性能优化要点：
// 1. geoTick 改为非响应式 _geoTick，避免每帧触发大量 computed 重算
// 2. 三路 rAF（animate / startLoadingAnimation / startProgress）合并为唯一主循环
// 3. Canvas 绘制降频：等待期间每 3 帧绘制一次
// 4. 所有清理逻辑加 try-catch 防护，避免重复挂载残留
// ============================================================


export default {
  name: "AigcLoadingWizard",

  props: {
    estimatedDuration: {
      type: Number,
      default: 30000,
    },
  },

  data() {
    return {
      dpr: window.devicePixelRatio || 1,
      fontSize: 15,
      targetText: "",
      currentPos: 0,
      isPrinting: false,
      result: "",
      // ---- 模型思考流 ----
      // 宿主（appCode.vue 之类）在流式回调里把累积的 reason_content 写进
      // reasonContent；同时认 reason_content 这个名字，方便直接把接口字段塞进来。
      reasonContent: "",
      reason_content: "",
      reasonText: "",
      reasonCount: 0,
      reasonLive: false,
      magicSymbols: [
        "0", "1", "{", "}", "<", ">", "/", "*", "+", "=", "?", "!", "✦", "✧", "✺", "◆", "◇", "▲", "△", "●", "○", "◉", "⚡", "⟡", "⟢", "∞", "Σ", "Δ", "λ", "α", "β", "AI", "ML", "GPT"
      ].join(""),
      energyLevel: 0,
      index: 0,
      steps: [
        "正在唤醒 AI 模型...",
        "正在理解你的创意意图...",
        "正在生成专属内容...",
      ],
      displayedResult: "",

      // ---- 进度模拟 ----
      progress: 0,
      progressStartTime: 0,
      elapsedSeconds: 0,
      longWaiting: false,

      // ---- 等待文案 ----
      hintText: "",
      tip: { tag: "小技巧", text: "" },
      tipStep: 0,

      // 分阶段文案池：等待时轮换，每个阶段换一套说法
      hintPool: [
        {
          range: [0, 25],
          step: 0,
          prefix: "初始化",
          icon: "🌱",
          messages: [
            "正在揭开模型的防尘布…",
            "正在把你的一句话译成机器的语言…",
            "正在搬来一块干净的工作台…",
            "正在翻出相关的知识与例子…",
            "正在给这次创作定一个起点…",
            "正在确认工具都插好电了…",
          ],
        },
        {
          range: [25, 55],
          step: 1,
          prefix: "理解中",
          icon: "🔍",
          messages: [
            "正在揣摩你真正想要的东西…",
            "正在把你的描述拆成几个关键线索…",
            "正在给每个词称重，看哪个更重要…",
            "正在回忆类似的例子，找参照…",
            "正在搭一条不跑题的思路…",
            "正在判断该写详细，还是该收着写…",
          ],
        },
        {
          range: [55, 85],
          step: 2,
          prefix: "生成中",
          icon: "✍️",
          messages: [
            "正在一个字一个字地写…",
            "正在比较两种写法，挑更顺的那个…",
            "正在删掉不够好的那一版…",
            "正在把想法接成完整的句子…",
            "正在调整语气，让它像人说的话…",
            "正在补几处容易漏掉的细节…",
          ],
        },
        {
          range: [85, 101],
          step: 2,
          prefix: "收尾",
          icon: "✨",
          messages: [
            "正在通读一遍，找不顺畅的地方…",
            "正在校对，把多余的字拿走…",
            "正在检查前后有没有打架…",
            "快好了，就差最后一句落地…",
            "正在把毛边磨平…",
          ],
        },
      ],

      // 超长等待时的安抚文案：说清「它没卡住」，别只让用户等
      patientMessages: [
        "比平时久一点，说明值得慢慢写。",
        "它没卡住，只是在比较几种写法。",
        "进度条还在走，只是这一程慢了。",
        "好内容都要多等一会儿，这话不假。",
      ],

      // 等待时轮换的「可读内容」，比单纯转圈更能压住无聊
      tipDeck: [
        { tag: "小技巧", text: "把「高级感」换成具体的画面，比堆形容词管用。" },
        { tag: "冷知识", text: "它每写一个字，都要从成千上万个候选里挑一个。" },
        { tag: "小技巧", text: "给它一个参考样例，风格比五个形容词更稳。" },
        { tag: "冷知识", text: "同一个提示词跑两遍，结果通常不会一样。" },
        { tag: "慢慢来", text: "这几十秒，正好想想下一版要改哪一处。" },
        { tag: "小技巧", text: "先定结构，再填内容，比一次提十个要求靠谱。" },
        { tag: "冷知识", text: "模型眼里的最小单位叫 token，不是字。" },
        { tag: "小技巧", text: "嫌回答空泛？补一句「举个具体的例子」。" },
        { tag: "慢慢来", text: "第一版的价值，是让你知道哪些不要。" },
        { tag: "小技巧", text: "给它一个身份，比如「你是资深编辑」。" },
        { tag: "冷知识", text: "它不会累，但会犹豫——犹豫时在比较写法。" },
        { tag: "慢慢来", text: "你说得越清楚，它走的弯路越少。" },
      ],

      // 点「加油」时的回话
      cheerQuips: [
        "AI：收到，干劲 +1",
        "它听见了，写得稍微快了一点（大概）",
        "动力已送达，正在加急 ✍️",
        "AI：谢谢，会尽量少写废话",
        "进度条悄悄挺直了腰",
        "这声加油记在账上了 🙌",
      ],
      cheerCount: 0,
      cheerText: "",

      // 进度节点上的小奖励，给等待一个「一段一段过」的节奏
      milestones: [
        { at: 25, icon: "🌱", text: "框架立起来了，剩下的是填内容" },
        { at: 50, icon: "⚡", text: "过半了，可以顺手接杯水" },
        { at: 75, icon: "🎯", text: "主体写完，正在抠细节" },
        { at: 85, icon: "⏳", text: "最后一段，正在收口" },
      ],
      milestone: null,
    };
  },

  computed: {
    inputNodes() {
      return Array.from({ length: 5 }, (_, i) => ({
        x: 110,
        y: 90 + i * 55,
      }));
    },
    hiddenNodes() {
      const cx = 300,
        cy = 200,
        r = 110;
      const tick = this._geoTick;
      return Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + tick * 0.005;
        return {
          x: cx + Math.cos(a) * r,
          y: cy + Math.sin(a) * r,
        };
      });
    },
    outputNodes() {
      return Array.from({ length: 4 }, (_, i) => ({
        x: 500,
        y: 110 + i * 60,
      }));
    },
    inputHiddenLines() {
      const lines = [];
      this.inputNodes.forEach((a, i) => {
        this.hiddenNodes.forEach((b, j) => {
          if ((i + j) % 2 === 0) {
            lines.push({
              x1: a.x,
              y1: a.y,
              x2: b.x,
              y2: b.y,
              delay: ((i + j) % 5) * 0.2,
            });
          }
        });
      });
      return lines;
    },
    hiddenOutputLines() {
      const lines = [];
      this.hiddenNodes.forEach((a, i) => {
        this.outputNodes.forEach((b, j) => {
          if ((i + j) % 2 === 1) {
            lines.push({
              x1: a.x,
              y1: a.y,
              x2: b.x,
              y2: b.y,
              delay: ((i + j) % 5) * 0.18 + 0.5,
            });
          }
        });
      });
      return lines;
    },
    coreRadius() {
      return 22 + Math.sin(this._geoTick * 0.05) * 6;
    },
    waveformPath() {
      const t = this._geoTick;
      const points = [];
      const maxX = Math.min(440, (t * 4) % 520);
      for (let x = 0; x <= maxX; x += 2) {
        const y =
          340 -
          Math.sin(x / 30 + t * 0.05) * 14 -
          Math.sin(x / 12 + t * 0.08) * 6;
        points.push(`${x === 0 ? "M" : "L"}${80 + x},${y}`);
      }
      return points.join(" ") || "M80,340";
    },
    distributionPath() {
      const t = this._geoTick;
      const phase = (t * 0.02) % (Math.PI * 2);
      const points = [];
      const sigma = 50 + Math.sin(phase) * 12;
      for (let i = -120; i <= 120; i += 3) {
        const x = 300 + i;
        const y = 75 - Math.exp(-(i * i) / (2 * sigma * sigma)) * 50;
        points.push(`${points.length === 0 ? "M" : "L"}${x},${y}`);
      }
      return points.join(" ");
    },
    dataParticle() {
      const t = this._geoTick;
      const a = t * 0.04;
      const r = 75 + Math.sin(t * 0.03) * 8;
      return {
        x: 300 + Math.cos(a) * r,
        y: 200 + Math.sin(a) * r,
      };
    },
    attentionRay() {
      const t = this._geoTick;
      const a = t * 0.03;
      const len = 95 + Math.sin(t * 0.05) * 10;
      return {
        x1: 300,
        y1: 200,
        x2: 300 + Math.cos(a) * len,
        y2: 200 + Math.sin(a) * len,
      };
    },
    progressArcPath() {
      const cx = 300,
        cy = 200,
        r = 50;
      const ratio = Math.min(1, this.progress / 100);
      if (ratio < 0.001) return "";
      const end = ratio * Math.PI * 2;
      const x1 = cx;
      const y1 = cy - r;
      const x2 = cx + Math.cos(end - Math.PI / 2) * r;
      const y2 = cy + Math.sin(end - Math.PI / 2) * r;
      const large = end > Math.PI ? 1 : 0;
      if (ratio >= 0.9999) {
        return `M${cx},${cy - r} A${r},${r} 0 1 1 ${cx - 0.01},${cy - r}`;
      }
      return `M${x1},${y1} A${r},${r} 0 ${large} 1 ${x2},${y2}`;
    },
    floatingTokens() {
      const seed = 42;
      return Array.from({ length: 14 }, (_, i) => {
        const s = Math.sin(seed + i * 127.1) * 43758.5453;
        const s2 = Math.sin(seed + i * 269.5) * 43758.5453;
        return {
          x: 100 + (s - Math.floor(s)) * 400,
          y: 60 + (s2 - Math.floor(s2)) * 280,
          r: 2 + (i % 3) * 1.2,
          delay: i * 0.16,
        };
      });
    },
    floatingPrompts() {
      return [
        { text: "prompt →", x: 140, y: 70, delay: 0, duration: 4 },
        { text: "tokenize", x: 220, y: 320, delay: 0.8, duration: 4.5 },
        { text: "embedding", x: 380, y: 90, delay: 1.6, duration: 5 },
        { text: "attention", x: 430, y: 260, delay: 2.2, duration: 4.2 },
        { text: "decode →", x: 480, y: 320, delay: 3, duration: 4.8 },
        { text: "✦ generate", x: 270, y: 195, delay: 1.2, duration: 3.8 },
      ];
    },
    mappingLines() {
      return [
        { x1: 140, y1: 78, x2: 180, y2: 130, delay: 0.5 },
        { x1: 290, y1: 200, x2: 310, y2: 200, delay: 1.0 },
        { x1: 430, y1: 265, x2: 460, y2: 240, delay: 1.8 },
        { x1: 380, y1: 95, x2: 410, y2: 150, delay: 2.5 },
      ];
    },
    currentPhase() {
      return (
        this.hintPool.find(
          (p) => this.progress >= p.range[0] && this.progress < p.range[1]
        ) || this.hintPool[this.hintPool.length - 1]
      );
    },
    phaseIcon() {
      return this.longWaiting ? "⏳" : this.currentPhase.icon;
    },
    phaseLabel() {
      return this.longWaiting ? "深挖中" : this.currentPhase.prefix;
    },
    isGenerating() {
      return this.progress >= 55;
    },
    // 先自己看几秒，别一上来就塞按钮
    showCheer() {
      return this.elapsedSeconds >= 5;
    },
    metaText() {
      if (this.longWaiting) {
        return `已等 ${this.elapsedSeconds} 秒，这段确实要多花点时间`;
      }
      if (this.elapsedSeconds < 5) {
        return `通常 ${Math.round(this.estimatedDuration / 1000)} 秒左右`;
      }
      return `AI 已工作 ${this.elapsedSeconds} 秒`;
    },
    tipCounter() {
      return `${this.tipStep || 1}/${this.tipDeck.length}`;
    },
  },

  watch: {
    result(newVal, oldVal) {
      this.targetText = newVal;

      if (newVal && !oldVal) {
        this.finishProgress();
      }

      if (newVal) {
        this.index = newVal.includes("script") ? 2 : 1;
      }

      if (!this.isPrinting) {
        this.isPrinting = true;
        this.runTypewriter();
      }

      this.onResultUpdate();
    },

    // 宿主每追加一段思考内容就推过来；组件内部节流后再上屏
    reasonContent(newVal) {
      this._syncReason(newVal);
    },

    reason_content(newVal) {
      this._syncReason(newVal);
    },
  },

  created() {
    // ===== 非响应式内部状态 =====
    this.ctx = null;
    this.columns = [];
    this.resizeObserver = null;

    // ---- 合并后的唯一主循环句柄 ----
    this._mainLoopId = null;

    // ---- 打字机句柄 ----
    this._typewriterId = null;

    // ---- hint 文案轮播定时器 ----
    this._hintTimerId = null;

    // ---- 进度冲刺句柄 ----
    this._progressSprintId = null;

    // ---- 低频进度更新定时器 ----
    this._progressTimerId = null;

    // ---- 文案轮播：hint / tip / 加油气泡 / 里程碑 ----
    this._tipTimerId = null;
    this._cheerTimerId = null;
    this._milestoneTimerId = null;
    this._hintBag = null;
    this._hintBagKey = "";
    this._tipOrder = null;
    this._tipCursor = 0;
    this._cheerBag = null;
    this._milestoneCursor = 0;
    this._finishing = false;

    // ---- 思考流：节流上屏 / 静默判定 / 自动跟随滚动 ----
    this._reasonRaw = "";
    this._reasonFlushId = null;
    this._reasonIdleId = null;
    this._reasonFollow = true;

    // ---- 非响应式 geoTick，只在此处维护 ----
    this._geoTick = 0;

    // ---- Canvas 绘制降频计数器 ----
    this._drawSkipCounter = 0;

    // ---- 标记组件是否已销毁 ----
    this._destroyed = false;

    // V2 生命周期资源管理
    this._started = false;
    this._resources = {
      frameId: null,
      progressTimer: null,
      hintTimer: null,
      typewriterId: null,
      resizeObserver: null,
    };
  },

  mounted() {
    if (this._started) return;

    this._destroyed = false;
    this._started = true;

    this.initCanvas();
    this.initResizeObserver();
    this._startMainLoop();

    if (!this.result) {
      this._startProgress();
    }

    // 宿主可能在挂载前就把首段思考内容写进 data，这里补一次首屏
    this._syncReason(this.reasonContent || this.reason_content, true);
  },

  beforeUnmount() {
    this.reset();
    this._started = false;
  },

  methods: {
    // =========================================================
    //  统一主循环（合并原 animate + startLoadingAnimation）
    // =========================================================
    _startMainLoop() {
      if (this._mainLoopId || this._started === false) return;

      const loop = () => {
        if (this._destroyed) return;

        // 动画内部计数，不进入 Vue 响应式系统
        // 避免 geoTick 变化触发 computed -> SVG 重渲染
        this._geoTick++;

        // --- Canvas 降频绘制 ---
        this._drawSkipCounter++;
        if (this._drawSkipCounter >= 3) {
          this._drawSkipCounter = 0;
          this._drawCanvas();
        }

        this._mainLoopId = requestAnimationFrame(loop);
      };

      this._mainLoopId = requestAnimationFrame(loop);
    },

    _stopMainLoop() {
      if (this._mainLoopId) {
        cancelAnimationFrame(this._mainLoopId);
        this._mainLoopId = null;
      }
    },

    // =========================================================
    //  Canvas 绘制（从原 animate 独立出来）
    // =========================================================
    _drawCanvas() {
      if (!this.ctx) return;
      const { ctx, fontSize, columns } = this;
      const canvas = ctx.canvas;
      const w = canvas.width / this.dpr;
      const h = canvas.height / this.dpr;

      ctx.fillStyle = "rgba(248, 250, 252, 0.22)";
      ctx.fillRect(0, 0, w, h);

      ctx.font = `${fontSize}px 'JetBrains Mono', 'Fira Code', 'SF Mono', monospace`;
      ctx.textBaseline = "top";

      const len = columns.length;
      for (let i = 0; i < len; i++) {
        const col = columns[i];
        col.x = i * (fontSize * 1.4);

        const a = col.opacity + this.energyLevel * 0.15;
        if (col.hue === "magenta") {
          ctx.fillStyle = `rgba(217, 70, 239, ${a})`;
        } else if (col.hue === "cyan") {
          ctx.fillStyle = `rgba(6, 182, 212, ${
            col.opacity + this.energyLevel * 0.12
          })`;
        } else {
          ctx.fillStyle = `rgba(124, 58, 237, ${a})`;
        }

        ctx.fillText(col.char, col.x, col.y);
        col.y += col.speed;

        if (Math.random() > 0.985) {
          col.char =
            this.magicSymbols[
              Math.floor(Math.random() * this.magicSymbols.length)
            ];
        }
        if (col.y > h) {
          col.y = -fontSize;
          col.speed = 0.4 + Math.random() * 1.1;
          col.opacity = 0.15 + Math.random() * 0.35;
        }
      }

      if (this.energyLevel > 0) this.energyLevel *= 0.98;
    },

    // =========================================================
    //  进度模拟（低频定时器，仅在等待期运行）
    // =========================================================
    _startProgress() {
      this._stopProgress();

      this.progress = 0;
      this.progressStartTime = Date.now();
      this.elapsedSeconds = 0;
      this.longWaiting = false;
      this.milestone = null;
      this.hintText = "";
      this.cheerText = "";
      this._finishing = false;
      this._hintBag = null;
      this._hintBagKey = "";
      this._tipOrder = null;
      this._tipCursor = 0;
      this._milestoneCursor = 0;
      this._resetReasonView();

      // 先给一段文案，别让面板空着等第一次 tick
      this._refreshHint(true);
      this._refreshTip();

      // 进度不是动画，不应该使用 requestAnimationFrame
      // 原逻辑 60 次/s 修改 Vue 状态，等待 API 时间越长 CPU 越高
      this._progressTimerId = setInterval(() => {
        if (this._destroyed) return;

        const elapsed = Date.now() - this.progressStartTime;
        const tau = this.estimatedDuration / 3;
        const target = 90 * (1 - Math.exp(-elapsed / tau));

        this.progress = Math.min(90, target);
        this.index = this.currentPhase.step;
        this.elapsedSeconds = Math.floor(elapsed / 1000);

        // 超出预期 1.5 倍：换成安抚说法，并明确「它没卡住」
        const longWaiting = elapsed > this.estimatedDuration * 1.5;
        if (longWaiting !== this.longWaiting) {
          this.longWaiting = longWaiting;
          this._refreshHint(true);
        }

        this._fireMilestone();
      }, 1000);

      this._hintTimerId = setInterval(() => {
        if (this._destroyed) return;
        this._refreshHint();
      }, 2800);

      this._tipTimerId = setInterval(() => {
        if (this._destroyed) return;
        this._refreshTip();
      }, 6800);
    },

    // ---- 文案轮播 ----
    _shuffle(list) {
      const arr = list.slice();
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },

    _refreshHint(force) {
      const phase = this.currentPhase;
      const key =
        (this.longWaiting ? "long" : "phase") + this.hintPool.indexOf(phase);

      if (
        force ||
        this._hintBagKey !== key ||
        !this._hintBag ||
        !this._hintBag.length
      ) {
        this._hintBag = this._shuffle(
          this.longWaiting ? this.patientMessages : phase.messages
        );
        this._hintBagKey = key;
      }

      let next = this._hintBag.pop();
      // 换场时别立刻重复上一句
      if (next && next === this.hintText && this._hintBag.length) {
        this._hintBag.unshift(next);
        next = this._hintBag.pop();
      }
      if (next) this.hintText = next;
    },

    _refreshTip() {
      if (!this.tipDeck.length) return;
      if (!this._tipOrder || this._tipCursor >= this._tipOrder.length) {
        this._tipOrder = this._shuffle(this.tipDeck.map((_, i) => i));
        this._tipCursor = 0;
      }
      this.tip = this.tipDeck[this._tipOrder[this._tipCursor]];
      this._tipCursor += 1;
      this.tipStep = this._tipCursor;
    },

    // 进度到节点时弹一枚小奖励，让等待有「一段一段」的节奏
    _fireMilestone() {
      if (this._finishing) return;
      const m = this.milestones[this._milestoneCursor];
      if (!m || this.progress < m.at) return;

      this._milestoneCursor += 1;
      this.milestone = m;

      if (this._milestoneTimerId) clearTimeout(this._milestoneTimerId);
      this._milestoneTimerId = setTimeout(() => {
        this._milestoneTimerId = null;
        if (this._destroyed) return;
        this.milestone = null;
      }, 2800);
    },

    // 无聊时戳一下：给一句回话，进度不动，气氛动
    cheer() {
      this.cheerCount += 1;
      if (!this._cheerBag || !this._cheerBag.length) {
        this._cheerBag = this._shuffle(this.cheerQuips);
      }
      this.cheerText = this._cheerBag.pop();

      if (this._cheerTimerId) clearTimeout(this._cheerTimerId);
      this._cheerTimerId = setTimeout(() => {
        this._cheerTimerId = null;
        if (this._destroyed) return;
        this.cheerText = "";
      }, 2600);
    },

    finishProgress() {
      // 结果已经回来了，剩下的里程碑没有意义，直接冲线
      this._finishing = true;
      this.milestone = null;
      if (this._milestoneTimerId) clearTimeout(this._milestoneTimerId);

      if (this._progressSprintId) {
        cancelAnimationFrame(this._progressSprintId);
        this._progressSprintId = null;
      }
      const start = this.progress;
      const startTime = Date.now();
      const duration = 600;

      const sprint = () => {
        if (this._destroyed) return;
        const t = Math.min(1, (Date.now() - startTime) / duration);
        this.progress = start + (100 - start) * (1 - Math.pow(1 - t, 3));
        if (t < 1) {
          this._progressSprintId = requestAnimationFrame(sprint);
        } else {
          this.progress = 100;
          this._stopProgress();
        }
      };
      this._progressSprintId = requestAnimationFrame(sprint);
    },

    _stopProgress() {
      if (this._progressSprintId) {
        cancelAnimationFrame(this._progressSprintId);
        this._progressSprintId = null;
      }

      if (this._progressTimerId) {
        clearInterval(this._progressTimerId);
        this._progressTimerId = null;
      }

      if (this._hintTimerId) {
        clearInterval(this._hintTimerId);
        this._hintTimerId = null;
      }

      if (this._tipTimerId) {
        clearInterval(this._tipTimerId);
        this._tipTimerId = null;
      }

      if (this._cheerTimerId) {
        clearTimeout(this._cheerTimerId);
        this._cheerTimerId = null;
      }

      if (this._milestoneTimerId) {
        clearTimeout(this._milestoneTimerId);
        this._milestoneTimerId = null;
      }
    },

    // =========================================================
    //  思考流：reason_content 实时上屏
    //  流式回调可能每几十毫秒推一次，这里合并到 ~80ms 一帧，
    //  同时只保留尾部一段文字，避免长推理把 DOM 撑爆。
    // =========================================================
    _normalizeReason(raw) {
      if (raw === undefined || raw === null) return "";
      return String(raw)
        .replace(/\r\n?/g, "\n")
        .replace(/\u0000/g, "")
        .replace(/\n{3,}/g, "\n\n");
    },

    _resetReasonView() {
      if (this._reasonFlushId) {
        clearTimeout(this._reasonFlushId);
        this._reasonFlushId = null;
      }
      if (this._reasonIdleId) {
        clearTimeout(this._reasonIdleId);
        this._reasonIdleId = null;
      }
      this.reasonText = "";
      this.reasonCount = 0;
      this.reasonLive = false;
      this._reasonRaw = "";
      this._reasonFollow = true;
    },

    _reasonTail(text) {
      const limit = 1600;
      if (text.length <= limit) return text;
      // 只留结尾：等待的人看的是「它现在想到哪」
      return "…" + text.slice(-limit);
    },

    _syncReason(raw, initial) {
      if (this._destroyed) return;
      const text = this._normalizeReason(raw);
      if (text === this._reasonRaw) return;
      this._reasonRaw = text;

      if (!initial) {
        // 有新内容就保持「思考中」；停 0.9 秒后收掉光标
        this.reasonLive = true;
        if (this._reasonIdleId) clearTimeout(this._reasonIdleId);
        this._reasonIdleId = setTimeout(() => {
          this._reasonIdleId = null;
          if (!this._destroyed) this.reasonLive = false;
        }, 900);
      }

      if (this._reasonFlushId) return;
      this._reasonFlushId = setTimeout(() => {
        this._reasonFlushId = null;
        if (this._destroyed) return;
        this.reasonText = this._reasonTail(this._reasonRaw);
        this.reasonCount = this._reasonRaw.length;
        if (this._reasonFollow) this.$nextTick(this._scrollReasonToEnd);
      }, 80);
    },

    _scrollReasonToEnd() {
      const el = this.$refs.reasonBox;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
    },

    onReasonScroll() {
      const el = this.$refs.reasonBox;
      if (!el) return;
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      // 用户往上翻着看时不抢滚动位置，回到底部附近再恢复自动跟随
      this._reasonFollow = distance <= 24;
    },

    // =========================================================
    //  打字机
    // =========================================================
    runTypewriter() {
      if (this._typewriterId) {
        cancelAnimationFrame(this._typewriterId);
      }

      const step = () => {
        if (this._destroyed) return;
        if (this.currentPos < this.targetText.length) {
          this.displayedResult = this.targetText.substring(
            0,
            this.currentPos + 1
          );
          this.currentPos++;
          this.scrollToBottom();
          this._typewriterId = requestAnimationFrame(step);
        } else {
          this.isPrinting = false;
          this._typewriterId = null;
        }
      };

      this._typewriterId = requestAnimationFrame(step);
    },

    // =========================================================
    //  清理（增强健壮性）
    // =========================================================
    reset() {
      this._destroyed = true;
      this.isPrinting = false;

      // 统一主循环
      this._stopMainLoop();

      // 进度 & hint 定时器
      this._stopProgress();

      // 思考流节流 / 静默定时器
      this._resetReasonView();

      // 打字机
      if (this._typewriterId) {
        cancelAnimationFrame(this._typewriterId);
        this._typewriterId = null;
      }

      // ResizeObserver
      try {
        if (this.resizeObserver) {
          if (this.$refs.containerRef) {
            this.resizeObserver.unobserve(this.$refs.containerRef);
          }
          this.resizeObserver.disconnect();
          this.resizeObserver = null;
        }
      } catch (_) {
        this.resizeObserver = null;
      }

      // 重置状态
      this.targetText = "";
      this.displayedResult = "";
      this.currentPos = 0;
      this.result = "";
      this.progress = 0;
      this.hintText = "";
      this.tip = { tag: "小技巧", text: "" };
      this.tipStep = 0;
      this.milestone = null;
      this.longWaiting = false;
      this.elapsedSeconds = 0;
      this.cheerText = "";
      this.cheerCount = 0;
      this.reasonContent = "";
      this.reason_content = "";
      this._resetReasonView();
      this._finishing = false;
      this._hintBag = null;
      this._hintBagKey = "";
      this._tipOrder = null;
      this._tipCursor = 0;
      this._cheerBag = null;
      this._milestoneCursor = 0;
      this._geoTick = 0;
      this._drawSkipCounter = 0;
    },

    // =========================================================
    //  工具方法
    // =========================================================
    hiddenRadius(i) {
      return 5 + Math.sin(this._geoTick * 0.06 + i * 0.8) * 2.5;
    },

    scrollToBottom() {
      this.$nextTick(() => {
        const el = this.$refs.scrollContainer;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      });
    },

    initCanvas() {
      const canvas = this.$refs.canvasRef;
      if (!canvas) return;
      this.ctx = canvas.getContext("2d");
      this.resizeCanvas();
    },

    resizeCanvas() {
      const container = this.$refs.containerRef;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const canvas = this.$refs.canvasRef;
      if (!canvas) return;
      canvas.width = rect.width * this.dpr;
      canvas.height = rect.height * this.dpr;
      // 用 setTransform 重置变换，避免多次 resize 后 scale 叠加导致画布被逐级放大
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.initColumns(rect.width);
    },

    initColumns(width) {
      const colCount = Math.floor(width / (this.fontSize * 1.4));
      this.columns = Array.from({ length: colCount }, () => ({
        y: Math.random() * -500,
        speed: 0.4 + Math.random() * 1.1,
        char: this.magicSymbols[
          Math.floor(Math.random() * this.magicSymbols.length)
        ],
        opacity: 0.15 + Math.random() * 0.35,
        hue:
          Math.random() > 0.88
            ? "magenta"
            : Math.random() > 0.5
            ? "primary"
            : "cyan",
      }));
    },

    onResultUpdate() {
      this.energyLevel = 1.0;
      if (this.columns && this.columns.length) {
        this.columns.forEach((col) => {
          if (Math.random() > 0.8) {
            col.speed += 1.5;
            col.y = -20;
          }
        });
      }
    },

    initResizeObserver() {

      if (this.resizeObserver) {
        return;
      }

      this.resizeObserver = new ResizeObserver(() => {
        if (!this._destroyed) {
          this.resizeCanvas();
        }
      });

      if (this.$refs.containerRef) {
        this.resizeObserver.observe(this.$refs.containerRef);
      }
    },
  },
};
</script>

<style scoped>
.aigc-loader {
  position: relative;
  border-radius: 20px;
  background: radial-gradient(
      ellipse 80% 60% at 50% 0%,
      rgba(124, 58, 237, 0.06) 0%,
      transparent 60%
    ),
    radial-gradient(
      ellipse 60% 50% at 100% 100%,
      rgba(217, 70, 239, 0.05) 0%,
      transparent 60%
    ),
    linear-gradient(180deg, #fbfafe 0%, #f3f0fa 100%);
  border: 1px solid rgba(124, 58, 237, 0.14);
  box-shadow: 0 1px 2px rgba(30, 41, 59, 0.04),
    0 12px 32px rgba(124, 58, 237, 0.08);
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "PingFang SC",
    "Microsoft YaHei", sans-serif;
  color: #1e1b3a;
}

.aigc-canvas {
  opacity: 0.65;
  mix-blend-mode: multiply;
}

.aigc-grid {
  background-image: linear-gradient(
      to right,
      rgba(124, 58, 237, 0.07) 1px,
      transparent 1px
    ),
    linear-gradient(to bottom, rgba(124, 58, 237, 0.07) 1px, transparent 1px),
    radial-gradient(
      circle at 1px 1px,
      rgba(217, 70, 239, 0.1) 1px,
      transparent 0
    );
  background-size: 64px 64px, 64px 64px, 16px 16px;
  background-position: 0 0, 0 0, 0 0;
  mask-image: radial-gradient(
    ellipse 100% 80% at 50% 50%,
    #000 40%,
    transparent 90%
  );
  -webkit-mask-image: radial-gradient(
    ellipse 100% 80% at 50% 50%,
    #000 40%,
    transparent 90%
  );
}

.aigc-spotlight {
  background: radial-gradient(
    ellipse 60% 50% at 50% 40%,
    rgba(255, 255, 255, 0.55) 0%,
    transparent 70%
  );
}

.aigc-topline {
  height: 2px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(124, 58, 237, 0.5) 20%,
    rgba(217, 70, 239, 0.55) 50%,
    rgba(6, 182, 212, 0.5) 80%,
    transparent 100%
  );
  background-size: 200% 100%;
  animation: topLineFlow 3.6s linear infinite;
  border-radius: 2px;
}

@keyframes topLineFlow {
  0% { background-position: 0% 0; }
  100% { background-position: 200% 0; }
}

.aigc-step-header {
  padding: 10px 14px;
  background: rgba(255, 255, 255, 0.78);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(124, 58, 237, 0.16);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(124, 58, 237, 0.06);
  animation: stepFadeIn 0.5s ease-out;
}

.aigc-step-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #7c3aed;
  box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.18),
    0 0 8px rgba(217, 70, 239, 0.5);
  animation: aigcPulse 1.6s ease-in-out infinite;
  flex-shrink: 0;
}

@keyframes aigcPulse {
  0%, 100% {
    transform: scale(1);
    box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.18),
      0 0 8px rgba(217, 70, 239, 0.5);
  }
  50% {
    transform: scale(1.18);
    box-shadow: 0 0 0 5px rgba(217, 70, 239, 0.12),
      0 0 16px rgba(124, 58, 237, 0.6);
  }
}

.aigc-step-label {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  line-height: 1.4;
  text-align: left;
}

.aigc-step-prefix {
  font-family: "JetBrains Mono", "Fira Code", monospace;
  font-size: 10.5px;
  font-weight: 600;
  color: #d946ef;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.aigc-step-text {
  font-size: 13px;
  font-weight: 500;
  color: #1e1b3a;
  letter-spacing: 0.01em;
  margin-top: 1px;
}

.aigc-step-progress {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-shrink: 0;
}

.aigc-step-progress span {
  width: 18px;
  height: 3px;
  border-radius: 2px;
  background: rgba(124, 58, 237, 0.16);
  transition: background 0.3s ease, box-shadow 0.3s ease;
}

.aigc-step-progress span.active {
  background: linear-gradient(90deg, #7c3aed, #d946ef);
  box-shadow: 0 0 8px rgba(217, 70, 239, 0.55);
}

.aigc-console {
  position: relative;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(124, 58, 237, 0.16);
  border-radius: 14px;
  box-shadow: 0 1px 2px rgba(30, 41, 59, 0.04),
    0 8px 24px rgba(124, 58, 237, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(12px);
  overflow: hidden;
  animation: consoleFadeIn 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}

.aigc-console::before {
  content: "";
  position: absolute;
  top: 0;
  left: 12px;
  right: 12px;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(124, 58, 237, 0.4) 30%,
    rgba(217, 70, 239, 0.4) 70%,
    transparent 100%
  );
}

.aigc-console-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  background: linear-gradient(
    90deg,
    rgba(124, 58, 237, 0.06) 0%,
    rgba(217, 70, 239, 0.05) 100%
  );
  border-bottom: 1px solid rgba(124, 58, 237, 0.1);
}

.console-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: linear-gradient(135deg, #7c3aed 0%, #d946ef 100%);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 1px 3px rgba(124, 58, 237, 0.35),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

.console-title {
  font-family: "JetBrains Mono", "Fira Code", monospace;
  font-size: 11px;
  font-weight: 600;
  color: #5b4b8a;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.aigc-console-body {
  padding: 18px 20px;
  font-family: "JetBrains Mono", "Fira Code", "SF Mono", monospace;
  font-size: 13px;
  line-height: 1.75;
  color: #1e1b3a;
  letter-spacing: 0.005em;
  min-height: 60px;
  text-align: left;
  text-shadow: 0 0 12px rgba(124, 58, 237, 0.05);
}

.aigc-cursor {
  display: inline-block;
  width: 2px;
  height: 15px;
  background: linear-gradient(180deg, #7c3aed, #d946ef);
  margin-left: 3px;
  vertical-align: text-bottom;
  animation: cursorBlink 0.95s ease-in-out infinite;
  box-shadow: 0 0 8px rgba(217, 70, 239, 0.65);
  border-radius: 1px;
}

@keyframes cursorBlink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.tw-scrollbar-hide::-webkit-scrollbar { display: none; }
.tw-scrollbar-hide {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

@keyframes stepFadeIn {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes consoleFadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.aigcvis-fade-enter-active { transition: opacity 0.5s ease; }
.aigcvis-fade-leave-active { transition: opacity 0.8s ease; }
.aigcvis-fade-enter-from,
.aigcvis-fade-leave-to { opacity: 0; }

.aigcvis-stage {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 16px;
  box-sizing: border-box;
  overflow: hidden;
  pointer-events: none;
  gap: 16px;
}

.aigcvis-svg {
  width: min(560px, 100%);
  max-width: 560px;
  max-height: 100%;
  height: auto;
  flex: 0 1 auto;
  min-height: 0;
  filter: drop-shadow(0 4px 28px rgba(124, 58, 237, 0.12));
}

.aigcvis-synapse {
  stroke: rgba(124, 58, 237, 0.35);
  stroke-width: 1;
  stroke-linecap: round;
  opacity: 0;
  animation: synapseFlow 3.2s ease-in-out infinite;
}

.aigcvis-synapse--out {
  stroke: rgba(217, 70, 239, 0.38);
  animation-duration: 3.6s;
}

@keyframes synapseFlow {
  0%, 100% { opacity: 0.15; stroke-width: 0.8; }
  50% { opacity: 0.7; stroke-width: 1.4; }
}

.aigcvis-node {
  animation: nodePulse 2.4s ease-in-out infinite;
}

.aigcvis-node--input {
  fill: #06b6d4;
  filter: drop-shadow(0 0 6px rgba(6, 182, 212, 0.5));
}

.aigcvis-node--hidden {
  fill: #7c3aed;
  filter: drop-shadow(0 0 8px rgba(124, 58, 237, 0.55));
}

.aigcvis-node--output {
  fill: #d946ef;
  filter: drop-shadow(0 0 8px rgba(217, 70, 239, 0.6));
}

@keyframes nodePulse {
  0%, 100% { opacity: 0.7; }
  50% { opacity: 1; }
}

.aigcvis-core {
  fill: rgba(124, 58, 237, 0.1);
  stroke: #7c3aed;
  stroke-width: 2;
  filter: drop-shadow(0 0 16px rgba(124, 58, 237, 0.5));
  animation: coreGlow 2.4s ease-in-out infinite;
}

.aigcvis-core-inner {
  fill: rgba(217, 70, 239, 0.85);
  filter: drop-shadow(0 0 10px rgba(217, 70, 239, 0.7));
  animation: coreInnerSpin 2s ease-in-out infinite alternate;
}

@keyframes coreGlow {
  0%, 100% { filter: drop-shadow(0 0 12px rgba(124, 58, 237, 0.4)); }
  50% { filter: drop-shadow(0 0 24px rgba(217, 70, 239, 0.7)); }
}

@keyframes coreInnerSpin {
  0% { opacity: 0.7; }
  100% { opacity: 1; }
}

.aigcvis-core-percent {
  font-family: "JetBrains Mono", "Fira Code", monospace;
  font-size: 14px;
  font-weight: 700;
  fill: #fff;
  text-anchor: middle;
  letter-spacing: 0.02em;
  text-shadow: 0 0 6px rgba(0, 0, 0, 0.3);
  font-variant-numeric: tabular-nums;
}

.aigcvis-waveform {
  stroke: #06b6d4;
  stroke-width: 2;
  stroke-linecap: round;
  fill: none;
  filter: drop-shadow(0 0 6px rgba(6, 182, 212, 0.45));
  animation: waveGlow 2s ease-in-out infinite alternate;
}

@keyframes waveGlow {
  0% { filter: drop-shadow(0 0 4px rgba(6, 182, 212, 0.3)); }
  100% { filter: drop-shadow(0 0 12px rgba(6, 182, 212, 0.6)); }
}

.aigcvis-distribution {
  stroke: #d946ef;
  stroke-width: 1.8;
  stroke-linecap: round;
  fill: none;
  stroke-dasharray: 6 4;
  opacity: 0.7;
  animation: distFlow 3s linear infinite;
}

@keyframes distFlow {
  0% { stroke-dashoffset: 0; }
  100% { stroke-dashoffset: -20; }
}

.aigcvis-particle {
  fill: #f0abfc;
  filter: drop-shadow(0 0 6px rgba(217, 70, 239, 0.85));
  animation: particlePing 1.4s ease-in-out infinite;
}

@keyframes particlePing {
  0%, 100% { r: 4; opacity: 1; }
  50% { r: 6; opacity: 0.7; }
}

.aigcvis-attention {
  stroke: #fbbf24;
  stroke-width: 1.2;
  stroke-dasharray: 4 3;
  opacity: 0.7;
  filter: drop-shadow(0 0 4px rgba(251, 191, 36, 0.6));
}

.aigcvis-attention-dot {
  fill: #fbbf24;
  filter: drop-shadow(0 0 6px rgba(251, 191, 36, 0.8));
  animation: attentionPing 1.2s ease-in-out infinite;
}

@keyframes attentionPing {
  0%, 100% { r: 3; opacity: 1; }
  50% { r: 5; opacity: 0.6; }
}

.aigcvis-progress-track {
  fill: none;
  stroke: rgba(124, 58, 237, 0.12);
  stroke-width: 3;
}

.aigcvis-progress {
  stroke: #d946ef;
  stroke-width: 3;
  stroke-linecap: round;
  fill: none;
  filter: drop-shadow(0 0 6px rgba(217, 70, 239, 0.6));
  transition: all 0.3s ease;
}

.aigcvis-token {
  fill: #7c3aed;
  opacity: 0;
  animation: tokenIn 0.6s ease-out forwards,
    tokenTwinkle 2.4s ease-in-out infinite;
}

@keyframes tokenIn {
  0% { opacity: 0; r: 0; }
  60% { opacity: 0.8; }
  100% { opacity: 0.55; }
}

@keyframes tokenTwinkle {
  0%, 100% { opacity: 0.4; }
  50% { opacity: 0.85; }
}

.aigcvis-prompt {
  font-family: "JetBrains Mono", "Fira Code", monospace;
  font-size: 12px;
  font-weight: 500;
  fill: #5b4b8a;
  opacity: 0;
  letter-spacing: 0.03em;
  animation: promptFloat 4s ease-in-out infinite;
}

@keyframes promptFloat {
  0% { opacity: 0; transform: translateY(8px); }
  15% { opacity: 0.8; transform: translateY(0); }
  85% { opacity: 0.8; transform: translateY(-4px); }
  100% { opacity: 0; transform: translateY(-12px); }
}

.aigcvis-mapping {
  stroke: #d946ef;
  stroke-width: 1;
  stroke-dasharray: 3 3;
  opacity: 0;
  animation: mappingDraw 3s ease-in-out infinite;
}

@keyframes mappingDraw {
  0% { opacity: 0; stroke-dashoffset: 20; }
  30% { opacity: 0.6; stroke-dashoffset: 0; }
  70% { opacity: 0.6; stroke-dashoffset: 0; }
  100% { opacity: 0; stroke-dashoffset: -20; }
}

.hint-swap-enter-active {
  transition: opacity 0.3s ease, transform 0.34s cubic-bezier(0.22, 1, 0.36, 1);
}
.hint-swap-leave-active {
  transition: opacity 0.16s ease;
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
}
.hint-swap-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.hint-swap-leave-to {
  opacity: 0;
}

/* 小贴士 / 底部一行文案的切换：只淡入淡出，句子长短变化时不跳位 */
.tip-swap-enter-active {
  transition: opacity 0.26s ease, transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}
.tip-swap-leave-active {
  transition: opacity 0.14s ease;
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
}
.tip-swap-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.tip-swap-leave-to {
  opacity: 0;
}

.milestone-pop-enter-active {
  transition: opacity 0.24s ease,
    transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}
.milestone-pop-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.milestone-pop-enter-from {
  opacity: 0;
  transform: translate(-50%, -12px) scale(0.94);
}
.milestone-pop-leave-to {
  opacity: 0;
  transform: translate(-50%, -6px) scale(0.98);
}

.cheer-in-enter-active,
.cheer-in-leave-active {
  transition: opacity 0.24s ease, transform 0.24s ease;
}
.cheer-in-enter-from,
.cheer-in-leave-to {
  opacity: 0;
  transform: translateY(3px);
}

.aigcvis-progressbar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: rgba(124, 58, 237, 0.08);
  overflow: hidden;
  z-index: 6;
  border-radius: 0 0 20px 20px;
}

.aigcvis-progressbar-fill {
  position: relative;
  height: 100%;
  background: linear-gradient(
    90deg,
    #06b6d4 0%,
    #7c3aed 50%,
    #d946ef 100%
  );
  background-size: 200% 100%;
  border-radius: 0 2px 2px 0;
  box-shadow: 0 0 12px rgba(217, 70, 239, 0.6),
    0 0 4px rgba(124, 58, 237, 0.5);
  transition: width 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  animation: barFlow 2s linear infinite;
}

@keyframes barFlow {
  0% { background-position: 0% 0; }
  100% { background-position: 200% 0; }
}

.aigcvis-progressbar-shimmer {
  position: absolute;
  top: 0;
  width: 80px;
  height: 100%;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.85),
    transparent
  );
  transform: translateX(-50%);
  transition: left 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
  filter: blur(0.5px);
}

/* ==========================================================================
   GOV.UK 服务设计规范适配层
   - 白色画布、1px 描边、直角；紫色光效收敛为 GDS 蓝绿
   - 文字不低于 16px；动画尊重「减少动态效果」
   ========================================================================== */
.aigc-loader {
  min-height: 420px;
  --gds-black: #0b0c0c;
  --gds-blue: #1d70b8;
  --gds-green: #00703c;
  --gds-yellow: #ffdd00;
  --gds-grey: #f3f2f1;
  --gds-border: #b1b4b6;
  --gds-secondary: #505a5f;
  --gds-font: "GDS Transport", Arial, "Noto Sans SC", "Source Han Sans SC",
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;

  border-radius: 0;
  background: #ffffff;
  border: 1px solid var(--gds-border);
  box-shadow: none;
  font-family: var(--gds-font);
  color: var(--gds-black);
}

.aigc-canvas {
  opacity: 0.18;
  mix-blend-mode: normal;
}

.aigc-grid {
  background-image: linear-gradient(
      to right,
      rgba(177, 180, 182, 0.35) 1px,
      transparent 1px
    ),
    linear-gradient(
      to bottom,
      rgba(177, 180, 182, 0.35) 1px,
      transparent 1px
    ),
    radial-gradient(circle at 1px 1px, rgba(29, 112, 184, 0.18) 1px, transparent 0);
  background-size: 64px 64px, 64px 64px, 16px 16px;
}

.aigc-spotlight {
  background: radial-gradient(
    ellipse 60% 50% at 50% 40%,
    rgba(255, 255, 255, 0.85) 0%,
    transparent 70%
  );
}

.aigc-topline {
  height: 3px;
  border-radius: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--gds-blue) 30%,
    var(--gds-green) 70%,
    transparent 100%
  );
}

.aigc-step-header {
  width: min(760px, calc(100% - 40px));
  margin: 0 auto 20px;
  padding: 15px;
  background: var(--gds-grey);
  border: 1px solid var(--gds-border);
  border-radius: 0;
  box-shadow: none;
}

.aigc-step-dot {
  width: 12px;
  height: 12px;
  border-radius: 0;
  background: var(--gds-blue);
  box-shadow: none;
  animation: none;
}

.aigc-step-prefix {
  font-family: var(--gds-font);
  font-size: 1rem;
  font-weight: 700;
  color: var(--gds-secondary);
  letter-spacing: 0.05em;
}

.aigc-step-text {
  margin-top: 3px;
  font-size: 1.1875rem;
  font-weight: 700;
  color: var(--gds-black);
  letter-spacing: 0;
}

.aigc-step-progress span {
  width: 24px;
  height: 4px;
  border-radius: 0;
  background: var(--gds-border);
}

.aigc-step-progress span.active {
  background: var(--gds-blue);
  box-shadow: none;
}

.aigc-console {
  width: min(760px, calc(100% - 40px));
  margin: 0 auto;
  background: #ffffff;
  border: 1px solid var(--gds-border);
  border-radius: 0;
  box-shadow: none;
  backdrop-filter: none;
}

.aigc-console::before {
  display: none;
}

.aigc-console-header {
  padding: 12px 15px;
  background: var(--gds-grey);
  border-bottom: 1px solid var(--gds-border);
}

.console-tag {
  width: 24px;
  height: 24px;
  border-radius: 0;
  background: var(--gds-black);
  color: #ffffff;
  font-size: 1rem;
  box-shadow: none;
}

.console-title {
  font-family: var(--gds-font);
  font-size: 1rem;
  font-weight: 700;
  color: var(--gds-black);
  letter-spacing: 0.02em;
}

.aigc-console-body {
  padding: 20px;
  color: var(--gds-black);
  font-family: var(--gds-font);
  font-size: 1.1875rem;
  line-height: 1.5;
  letter-spacing: 0;
  text-shadow: none;
}

.aigc-cursor {
  width: 2px;
  height: 1.1em;
  background: var(--gds-black);
  box-shadow: none;
  border-radius: 0;
}

.aigcvis-hint {
  flex: 0 0 auto;
  width: min(560px, calc(100% - 36px));
  max-width: 100%;
  display: block;
  padding: 0;
  background: #ffffff;
  border: 1px solid var(--gds-border);
  border-left: 4px solid var(--gds-blue);
  border-radius: 0;
  box-shadow: 0 2px 0 rgba(11, 12, 12, 0.06);
  backdrop-filter: none;
  text-align: left;
  transition: border-left-color 0.5s ease;
}

/* 进入生成阶段换成 GDS green；超长等待退回黑色，像状态灯 */
.aigcvis-hint.is-generating {
  border-left-color: var(--gds-green);
}

.aigcvis-hint.is-long {
  border-left-color: var(--gds-black);
}

.aigcvis-hint-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 12px 14px 8px;
}

.aigcvis-hint-phase {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  padding: 4px 10px;
  border-radius: 0;
  background: var(--gds-black);
  color: #ffffff;
  font-family: var(--gds-font);
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
  box-shadow: none;
}

.aigcvis-hint-phase-icon {
  font-size: 0.95em;
  line-height: 1;
}

.aigcvis-hint-say {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 120px;
  min-width: 0;
  min-height: 1.6em;
}

.aigcvis-hint-text {
  min-width: 0;
  color: var(--gds-black);
  font-size: 1.1875rem;
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: 0;
}

/* 光标：让轮播文案读起来像「正在写」，跟着最后一个字走 */
.aigcvis-hint-text::after {
  content: "";
  display: inline-block;
  width: 7px;
  height: 0.92em;
  margin-left: 6px;
  vertical-align: -0.1em;
  background: var(--gds-black);
  animation: caretSteady 1.1s steps(1, end) infinite;
}

@keyframes caretSteady {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.aigcvis-hint-percent {
  flex: 0 0 auto;
  min-width: 0;
  margin-left: auto;
  color: var(--gds-black);
  font-family: var(--gds-font);
  font-size: 1.375rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  background: none;
  -webkit-text-fill-color: currentColor;
  text-align: right;
}

.aigcvis-hint-percent i {
  margin-left: 1px;
  font-size: 0.68em;
  font-style: normal;
  font-weight: 600;
  color: var(--gds-secondary);
}

/* 第二行：等待时轮换的小贴士，给用户一件「可以读」的事 */
.aigcvis-hint-tip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 10px;
  padding: 8px 14px;
  border-top: 1px solid var(--gds-border);
  background: var(--gds-grey);
}

.aigcvis-tip-tag {
  flex: 0 0 auto;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--gds-secondary);
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.aigcvis-tip-wrap {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 200px;
  min-width: 0;
}

.aigcvis-tip-text {
  font-size: 1rem;
  line-height: 1.5;
  color: var(--gds-black);
}

.aigcvis-tip-count {
  flex: 0 0 auto;
  font-size: 0.875rem;
  color: var(--gds-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* 「小技巧 · 2/12」读成一条标签，而不是两个并列信息 */
.aigcvis-tip-count::before {
  content: "· ";
}

/* 第二行的思考态：模型推理（reason_content）逐字铺开，
   有内容时顶替轮播小贴士，让等待的人看到「它现在想到哪」 */
.aigcvis-reason {
  padding: 8px 14px 10px;
  border-top: 1px solid var(--gds-border);
  background: #ffffff;
}

.aigcvis-reason-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  color: var(--gds-secondary);
  font-size: 0.875rem;
  line-height: 1.4;
}

.aigcvis-reason-dot {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  background: var(--gds-border);
}

/* 还在出字时用生成中的 GDS green，停了退回灰，读起来像一盏状态灯 */
.aigcvis-reason.is-live .aigcvis-reason-dot {
  background: var(--gds-green);
  animation: reasonBlink 1s steps(1, end) infinite;
}

@keyframes reasonBlink {
  0%, 60% { opacity: 1; }
  61%, 100% { opacity: 0.35; }
}

.aigcvis-reason-label {
  color: var(--gds-black);
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.aigcvis-reason-count {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.aigcvis-reason-body {
  max-height: 88px;
  overflow-y: auto;
  padding-right: 6px;
  color: var(--gds-black);
  font-size: 1rem;
  line-height: 1.55;
  text-align: left;
  white-space: pre-wrap;
  word-break: break-word;
  scrollbar-width: thin;
  scrollbar-color: var(--gds-border) transparent;
  /* 等待面板整体 pointer-events: none，这里放开才能上翻阅读 */
  pointer-events: auto;
}

.aigcvis-reason-body::-webkit-scrollbar {
  width: 4px;
}

.aigcvis-reason-body::-webkit-scrollbar-thumb {
  background: var(--gds-border);
}

.aigcvis-reason-caret {
  display: inline-block;
  width: 7px;
  height: 0.95em;
  margin-left: 4px;
  vertical-align: -0.12em;
  background: var(--gds-black);
  animation: caretSteady 1.1s steps(1, end) infinite;
}

/* 第三行：等待时长 + 「给 AI 加油」 */
.aigcvis-hint-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 14px 10px;
}

.aigcvis-meta-slot {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.875rem;
}

.aigcvis-meta-text {
  color: var(--gds-secondary);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

.aigcvis-cheer-say {
  color: var(--gds-black);
  font-size: 0.875rem;
  font-weight: 700;
}

.aigcvis-cheer {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  padding: 4px 9px;
  border: 1px solid var(--gds-black);
  border-bottom-width: 2px;
  border-radius: 0;
  background: #ffffff;
  color: var(--gds-black);
  font-family: var(--gds-font);
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.4;
  cursor: pointer;
  pointer-events: auto;
  transition: background 0.15s ease;
}

.aigcvis-cheer:hover {
  background: var(--gds-grey);
}

.aigcvis-cheer:active {
  border-bottom-width: 1px;
  transform: translateY(1px);
}

.aigcvis-cheer:focus-visible {
  outline: 3px solid var(--gds-yellow);
  outline-offset: 0;
  background: var(--gds-yellow);
}

.aigcvis-cheer-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 3px;
  background: var(--gds-black);
  color: #ffffff;
  font-size: 0.6875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  animation: cheerBump 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes cheerBump {
  0% { transform: scale(0.6); }
  60% { transform: scale(1.25); }
  100% { transform: scale(1); }
}

/* 进度节点的奖励条：GDS 黄，唯一的亮色，只在这种时刻出现 */
.aigcvis-milestone {
  position: absolute;
  top: 14px;
  left: 50%;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 32px);
  padding: 5px 12px;
  border: 1px solid var(--gds-black);
  background: var(--gds-yellow);
  color: var(--gds-black);
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.35;
  box-shadow: 3px 3px 0 rgba(11, 12, 12, 0.16);
  transform: translateX(-50%);
}

.aigcvis-milestone-pct {
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  opacity: 0.68;
}

.aigcvis-core-percent {
  font-family: var(--gds-font);
  font-size: 1rem;
}

.aigcvis-prompt {
  font-family: var(--gds-font);
  font-size: 1rem;
}

.aigcvis-progressbar {
  height: 4px;
  background: var(--gds-grey);
  border-radius: 0;
}

/* 25/50/75 三道刻度，让进度条看起来是「量出来的」而非装饰 */
.aigcvis-progressbar::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  background-image: linear-gradient(
    90deg,
    rgba(255, 255, 255, 0.9) 0,
    rgba(255, 255, 255, 0.9) 1px,
    transparent 1px
  );
  background-size: 25% 100%;
}

.aigcvis-progressbar-fill {
  background: var(--gds-blue);
  border-radius: 0;
  box-shadow: none;
  animation: none;
  transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}

.aigcvis-progressbar-shimmer {
  display: none;
}

@media (max-width: 560px) {
  .aigcvis-hint-head {
    gap: 4px 8px;
    padding: 10px 12px 6px;
  }

  /* 手机上正文单独占一行，别和阶段标签抢宽度 */
  .aigcvis-hint-say {
    flex: 1 1 100%;
    order: 3;
  }

  .aigcvis-hint-tip {
    gap: 2px 8px;
    padding: 8px 12px;
  }

  /* 手机上贴士正文也单独占一行，别挤在标签右边 */
  .aigcvis-tip-wrap {
    flex: 1 1 100%;
  }

  /* 思考流在窄屏收短一点，别把阶段行和等待时长挤出面板 */
  .aigcvis-reason {
    padding: 8px 12px;
  }

  .aigcvis-reason-body {
    max-height: 72px;
    font-size: 0.9375rem;
  }

  .aigcvis-hint-meta {
    gap: 8px;
    padding: 6px 12px 10px;
  }

  .aigcvis-meta-text,
  .aigcvis-cheer-say {
    font-size: 0.8125rem;
  }

  .aigcvis-hint-percent {
    font-size: 1.25rem;
  }

  .aigcvis-milestone {
    top: 10px;
    gap: 6px;
    padding: 4px 9px;
    font-size: 0.875rem;
  }
}

/* PC 宽屏：提示卡固定高度，内部思考流自己滚动。
   - 5 秒后出现「给 AI 加油」按钮、模型思考流逐字出现，提示卡会变高；
     舞台是 flex 居中，高度一变 SVG 与提示卡就一起上下跳；
   - 固定卡片高度 + 中间区 flex 撑满，head / meta 不再推动布局；
   - 26vh 随视口高度温和缩放，最低 180px，矮屏把空间让给 SVG。 */
@media (min-width: 901px) {
  .aigcvis-hint {
    display: flex;
    flex-direction: column;
    height: clamp(180px, 26vh, 236px);
    overflow: hidden;
  }

  .aigcvis-hint-tip {
    flex: 1 1 auto;
    min-height: 0;
    align-items: center;
    overflow: hidden;
  }

  .aigcvis-reason {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .aigcvis-reason-body {
    flex: 1 1 auto;
    min-height: 0;
    max-height: none;
  }

  .aigcvis-hint-meta {
    flex: 0 0 auto;
    min-height: 49px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .aigc-loader *,
  .aigc-loader *::before,
  .aigc-loader *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
}
</style>
