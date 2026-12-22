<template>
  <!-- 1. 根容器改为弹性盒，禁止内部滚动，强制铺满父级 -->
  <div ref="shellRoot" class="rootContainerItem tw-w-full tw-h-full tw-flex tw-flex-col tw-box-border" style="visibility: hidden" :class="{ 'is-canvas-landscape': canvasOrientation === 'landscape', 'is-canvas-portrait': canvasOrientation === 'portrait' }" :style="{ '--tl-showcase-width': (canvasFrameWidth > 0 ? Math.min(680, canvasFrameWidth) + 'px' : '560px'), visibility: shellReady ? 'visible' : 'hidden' }">

    <div
      v-if="shellSplashVisible && !shellReady"
      class="tl-boot-splash"
      role="status"
      aria-live="polite"
      :style="shellSplashStyle"
    >
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" :style="shellSplashSpinnerStyle">
        <circle cx="16" cy="16" r="12" fill="none" stroke="#d93829" stroke-opacity="0.16" stroke-width="2.4" />
        <circle cx="16" cy="16" r="12" fill="none" stroke="#d93829" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="18 58">
          <animateTransform attributeName="transform" type="rotate" from="0 16 16" to="360 16 16" dur="1.05s" repeatCount="indefinite" />
        </circle>
      </svg>
      <span :style="shellSplashTextStyle">正在打开微课…</span>
    </div>


    <!-- 作品展眉标：把“预览页”变成一件独立作品的入口 -->
    <p class="spec-kicker" aria-hidden="true"><span>数学微课</span><i></i><span>MATH LESSON</span></p>

    <!-- 标题区块（固定高度，按需撑开） -->
    <div class="spec-header tw-shrink-0">
      <h3 class="spec-title tw-m-0 tw-text-base md:tw-text-xl tw-font-semibold tw-leading-snug tw-tracking-tight tw-text-slate-900 tw-break-words">
        {{ accountData.title }}
      </h3>
      <!-- 摘要说明 -->
      <p class="spec-summary tw-m-0 tw-text-xs md:tw-text-sm tw-leading-relaxed tw-text-slate-500">
        {{ accountData.description }}
      </p>

      <!-- 作品元信息：字幕段数 / 总时长 / 配音状态 -->
      <div v-if="scriptCues.length || playerTotal > 0 || dub.acked || dub.dataLoadState === 'loaded'" class="spec-meta">
        <span v-if="scriptCues.length" class="spec-meta-item">{{ scriptCues.length }} 段字幕</span>
        <span v-if="playerTotal > 0" class="spec-meta-item">{{ formatClock(playerTotal) }}</span>
        <span v-if="dub.acked || dub.dataLoadState === 'loaded'" class="spec-meta-item spec-meta-state"><i aria-hidden="true"></i>已就绪</span>
      </div>

      <!-- 生成完成后自动男声配音：进度条 + 明确状态 -->
      <div
        v-if="autoDub.visible"
        class="tl-autodub"
        :class="'is-' + autoDub.state"
        role="status"
        aria-live="polite"
      >
        <span class="tl-autodub-icon" :class="{ 'is-spin': autoDub.state === 'running' }" aria-hidden="true">
          <template v-if="autoDub.state === 'done'">✓</template>
          <template v-else-if="autoDub.state === 'error'">!</template>
        </span>
        <span class="tl-autodub-copy">
          <strong>{{ autoDub.title }}</strong>
          <span>{{ autoDub.message }}</span>
        </span>
        <span class="tl-autodub-meter">
          <b>{{ autoDub.done }} / {{ autoDub.total }}</b>
          <i class="tl-autodub-bar"><span :style="{ width: autoDub.percent + '%' }"></span></i>
        </span>
        <button
          v-if="autoDub.state === 'error'"
          type="button"
          class="tl-autodub-action"
          @click="retryAutoDub"
        >重试</button>
        <button type="button" class="tl-autodub-close" title="收起提醒" aria-label="收起提醒" @click="hideAutoDub">×</button>
      </div>

    </div>

    <!-- 操作区：两列显示时放在第二列（画布）头部；单列时落在标题信息下方。
         配音&字幕浮窗与操作区共用定位容器，保证面板右对齐控件区、落在切换按钮下方。 -->
    <div class="tl-stage-header">
      <div ref="headerHost" class="tl-header-host"></div>
      <div ref="dubPanelHost" class="tl-dub-panel-host"></div>
    </div>

    <!-- 自动配音前确认：显示预计积分，用户允许后才调用 TTS -->
    <div v-if="autoDubPromptVisible" class="tl-dub-confirm-mask" @click.self="declineAutoDub">
      <div class="tl-dub-confirm" role="dialog" aria-modal="true" aria-labelledby="tl-dub-confirm-title">
        <div class="tl-dub-confirm-head">
          <span class="tl-dub-confirm-badge" aria-hidden="true">配音</span>
          <h3 id="tl-dub-confirm-title">为「{{ accountData.title || '当前课件' }}」配音？</h3>
        </div>
        <p class="tl-dub-confirm-lede">
          检测到当前课件还没有配音。将使用 <b>{{ selectedVoiceLabel }}</b> 逐句生成，并自动同步到动画。
        </p>
        <div class="tl-dub-confirm-metrics">
          <div class="tl-dub-confirm-metric">
            <span>字幕句数</span>
            <b>{{ scriptCues.length }} 句</b>
          </div>
          <div class="tl-dub-confirm-metric">
            <span>计费字符</span>
            <b>{{ dubBilledChars.toLocaleString() }}</b>
          </div>
        </div>
        <div class="tl-dub-confirm-voice">
          <span class="tl-dub-confirm-voice-label">音色</span>
          <div class="tl-dub-voice-row">
            <el-select v-model="dub.voiceFilter" class="tl-dub-select tl-dub-filter" :fit-input-width="false" title="音色筛选" aria-label="音色筛选" @change="onVoiceFilterChange">
              <el-option label="全部音色" value="all"></el-option>
              <el-option label="系统音色" value="system"></el-option>
              <el-option label="克隆音色" value="clone"></el-option>
            </el-select>
            <el-select v-model="dub.voice" class="tl-dub-select" :fit-input-width="false" :disabled="dub.busy" title="音色" aria-label="选择配音音色">
              <el-option v-for="voice in filteredVoices" :key="voice.value" :label="voice.label" :value="voice.value"></el-option>
            </el-select>
          </div>
        </div>
        <div class="tl-dub-confirm-cost">
          <span>预计消耗</span>
          <strong>{{ dubTotalPoints.toLocaleString() }} <em>积分</em></strong>
          <small>
            官方 {{ dubPricePoints.toLocaleString() }} + 平台服务费 {{ dubServiceFee.toLocaleString() }}（{{ dubServiceRateLabel }}，逐句取整，实际约 {{ dubEffectiveServiceRateLabel }}）
            · 约 ¥{{ dubTotalYuan.toFixed(2) }}
          </small>
        </div>
        <p class="tl-dub-confirm-note">
          只有点击「开始配音」后才会调用语音合成并扣费；已配音的课件不会重复提示，暂不配音也可以稍后手动生成。
        </p>
        <div class="tl-dub-confirm-actions">
          <button type="button" class="tl-dub-confirm-cancel" @click="declineAutoDub">暂不配音</button>
          <button type="button" class="tl-dub-confirm-ok" @click="confirmAutoDub">开始配音</button>
        </div>
      </div>
    </div>

    <!-- 2. LeaferJS 动画预览区域：始终宽高双向适配；小屏把控制条移到画布下方并完整放进一屏 -->
    <div ref="canvasStage" class="canvas-stage tw-w-full tw-flex tw-items-center tw-justify-center" :class="{ 'is-pending': !designSize }">
      <div class="iframe-container tw-relative tw-rounded-xl tw-overflow-hidden" :style="canvasFrameStyle">
        <!-- 内部视口固定为设计尺寸（width × height），整体用 transform 缩放，画布始终按设计分辨率渲染 -->
        <div class="canvas-viewport" :style="canvasViewportStyle">
          <iframe ref="previewIframe" :src="iframeSrc" :srcdoc="iframeSrcdoc" class="tw-w-full tw-h-full tw-border-none tw-block" :sandbox="iframeSandbox" allow="autoplay; fullscreen" allowfullscreen title="LeaferJS Animation Preview" @load="handleIframeLoad"></iframe>
        </div>

        <!-- 移动端暂停态：画面正中的大播放按钮，点一下继续播放（不进截图 / 录像） -->
        <button v-if="showCenterPlay" type="button" class="tl-center-play" title="继续播放" aria-label="继续播放" @click.stop="handleCenterPlay">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
          </svg>
        </button>

        <!-- 动画控制条：在 iframe 外部、悬浮在画面底部；鼠标悬停才出现，也不会进截图 / 录像 -->
        <div class="tl-anim-bar" :class="{ 'is-idle': !iframeReady, 'is-narrow': canvasFrameWidth > 0 && canvasFrameWidth < 420, 'is-compact': canvasFrameWidth > 0 && canvasFrameWidth < 200, 'is-tight': canvasFrameWidth > 0 && canvasFrameWidth < 160, 'is-tiny': canvasFrameWidth > 0 && canvasFrameWidth < 140 }" :aria-hidden="iframeReady ? 'false' : 'true'">
          <button type="button" class="tl-anim-btn tl-anim-btn--primary" :disabled="!iframeReady || sourceFallbackFailed || isRecording || recordingBusy" :title="playerPlaying ? '暂停动画' : '播放动画'" :aria-label="playerPlaying ? '暂停动画' : '播放动画'" @click="togglePlayback">
            <svg v-if="playerPlaying" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="7" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" />
              <rect x="13.6" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" />
            </svg>
            <svg v-else viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
            </svg>
          </button>

          <button type="button" class="tl-anim-btn tl-anim-btn--ghost" :disabled="!iframeReady || sourceFallbackFailed || isRecording || recordingBusy" title="从头重播" aria-label="从头重播" @click="replayAnimation">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>

          <span class="tl-anim-time">
            <span class="tl-anim-time-current">{{ formatClock(playerTime) }}</span>
            <span class="tl-anim-time-divider">/</span>
            <span class="tl-anim-time-total">{{ formatClock(playerTotal) }}</span>
          </span>

          <div class="tl-anim-progress" role="slider" :aria-valuenow="Math.round(playerTime)" aria-valuemin="0" :aria-valuemax="Math.round(playerTotal)" :aria-valuetext="formatClock(playerTime) + ' / ' + formatClock(playerTotal)" aria-label="动画进度"
            @pointerdown.prevent="onSeekStart"
            @pointermove.prevent="onSeekMove"
            @pointerup.prevent="onSeekEnd"
            @pointercancel.prevent="onSeekEnd">
            <i :style="{ width: playerPercent + '%' }"></i>
            <span class="tl-anim-thumb" :style="{ left: playerPercent + '%' }"></span>
          </div>
        </div>

        <!-- 录制 / 转 MP4 过程提醒：浮在画布上方，不进截图 / 录像 -->
        <transition name="tl-record-fade">
          <div v-if="isRecording || recordingBusy" class="tl-record-toast" role="status" aria-live="polite" data-capture-ignore>
            <span class="tl-record-toast-dot" :class="{ 'is-paused': isRecording && isPaused, 'is-spin': recordingBusy && !isRecording }" aria-hidden="true"></span>
            <span class="tl-record-toast-text">{{ recordingReminderText }}</span>
          </div>
        </transition>

        <!-- 动画画布加载提示：第一帧真正绘制出内容后淡出，避免微信里只看到白屏 -->
        <transition name="tl-loading-fade">
          <div v-if="!sceneReady && !parentLoadingOverlayHidden" class="tl-scene-loading" role="status" aria-live="polite">
            <div class="tl-scene-loading-card">
              <span class="tl-scene-loading-spinner" aria-hidden="true"></span>
              <div class="tl-scene-loading-content">
                <strong>{{ sourceFallbackFailed ? '浏览器无法执行预览脚本' : (sceneLoadTimedOut ? '动画画布仍未就绪' : '正在加载 LeaferJS 动画') }}</strong>
                <span>{{ loadingHint }}</span>
              </div>
            </div>
          </div>
        </transition>
      </div>
    </div>

    <!-- iframe 页面异常弹窗 -->
    <transition name="tl-error-fade">
      <div v-if="errorDialogVisible" class="tl-error-mask" @click.self="closeErrorDialog">
        <div ref="errorDialog" class="tl-error-dialog" role="dialog" aria-modal="true" aria-labelledby="tl-error-title" tabindex="-1" @click.stop>
          <div class="tl-error-header">
            <div class="tl-error-heading">
              <span class="tl-error-badge" aria-hidden="true">!</span>
              <div>
                <h3 id="tl-error-title" class="tl-error-title">页面运行异常</h3>
                <p class="tl-error-subtitle">动画预览 iframe 捕获到 {{ pageErrors.length }} 条异常信息</p>
              </div>
            </div>
            <button type="button" class="tl-error-close" title="关闭" aria-label="关闭异常弹窗" @click="closeErrorDialog">×</button>
          </div>

          <div class="tl-error-body">
            <article v-for="item in pageErrors" :key="item.id" class="tl-error-item">
              <div class="tl-error-item-head">
                <span class="tl-error-type">{{ item.typeLabel }}</span>
                <span class="tl-error-time">{{ item.timeLabel }}</span>
              </div>
              <p class="tl-error-message">{{ item.message }}</p>
              <p v-if="item.location" class="tl-error-location">位置：{{ item.location }}</p>
              <pre v-if="item.stack" class="tl-error-stack">{{ item.stack }}</pre>
            </article>
          </div>

          <div class="tl-error-footer">
            <span v-if="copyState === 'copied'" class="tl-error-copy-hint">已复制到剪贴板</span>
            <span v-else-if="copyState === 'failed'" class="tl-error-copy-hint is-error">复制失败，请手动选择内容</span>
            <button type="button" class="tl-error-btn" :disabled="copyState === 'copying'" @click="copyErrorInfo">{{ copyState === 'copying' ? '复制中…' : '复制异常信息' }}</button>
            <button type="button" class="tl-error-btn tl-error-btn--primary" @click="closeErrorDialog">关闭</button>
          </div>
        </div>
      </div>
    </transition>

    <!-- 右下角：开场二维码显隐开关（仅影响 2 秒开场，切换后重播 / 录制生效） -->
    <button
      type="button"
      class="tl-intro-qr-toggle"
      :class="{ 'is-off': !introQrVisible }"
      :disabled="isRecording || recordingBusy"
      :title="isRecording || recordingBusy ? '录制中不可切换' : (introQrVisible ? '隐藏开场二维码' : '显示开场二维码')"
      :aria-label="introQrVisible ? '隐藏开场二维码' : '显示开场二维码'"
      @click="toggleIntroQr"
    >
      <span class="tl-intro-qr-dot" aria-hidden="true"></span>
      {{ introQrVisible ? '隐藏二维码' : '显示二维码' }}
    </button>

  </div>
</template>

<script>
  /* ============================================================================
   * 截图 / 录制视频运行时
   * ----------------------------------------------------------------------------
   * 原始生成代码（accountData.code）本身是 LeaferJS 动画页面，没有任何加载提示、
   * 截图或录制能力。因此在 codeBase64Url 计算属性链路里，先调用
   * injectCaptureRuntime() 把「加载提示 + 运行时代码」注入 HTML（尽量放在
   * <head> 最前面，保证在业务脚本创建 Canvas 画布之前完成 运行时桥接逻辑），再整体转成 base64 data URL。注入必须发生在转 base64 之前，
   * 否则 iframe 拿到的是不含提示与桥接逻辑的原始页面。
   *
   * 运行时代码全部位于组件方法内部，不在模块顶层声明任何函数。
   *
   * 注入后的 iframe 内会：
   *   1. 静态展示加载提示（即使业务脚本报错或微信限制 postMessage 也能看到）；
   *   2. 监听父窗口 postMessage 指令（screenshot / startRecording / ...）；
   *   3. 在 iframe 内部执行截图、录制、暂停、停止等真实逻辑；
   *   4. 录制时接管页面中的 <audio>/<video> 与 Web Audio 输出，把音频和
   *      画面放进同一个 MediaRecorder，保证音画同步；
   *   5. 截图与录制会把页面中由 HTML 承载的画面文字（标题 / 字幕等）用
   *      Canvas 2D 重绘并合成到导出画面上，录屏逐帧刷新；播放器操作 UI
   *      （状态栏、暂停 / 重播按钮、表单控件）以及 data-capture-ignore
   *      标记的区域不会进入成片；
   *   6. 捕获页面脚本错误、Promise 异常、资源加载失败、Canvas 画布上下文丢失，
   *      通过 postMessage 上报给组件，由组件弹窗展示；
   *   7. 通过 postMessage 把截图/录制结果（dataURL / Blob）与首帧就绪
   *      （scene-ready）状态回传给组件。
   *   8. 录制结束后由组件使用 Mediabunny Conversion API 将 WebM 转为 MP4；
   *      转换失败时保留原始 WebM，保证录制结果不会丢失。
   *
   * 微信 / 手机内置浏览器的兼容处理：
   *   - Canvas 画布上下文按业务属性创建失败时，回退原始属性重试一次；
   *   - Leafer 画布尺寸 收到非法尺寸时回退到 DOM / 窗口尺寸；
   *   - 限制 devicePixelRatio，避免高 DPR 撑爆移动端显存；
   *   - 视口变化时主动补发 resize，修复「画布为 0 尺寸 / 停在旧尺寸」黑屏；
   *   - data: URL iframe 若脚本未执行，组件自动降级为 Blob URL → srcdoc。
   * ========================================================================== */
  export default {
    name: "LeaferAnimationSpecViewer",

    emits: [
      'capture-screenshot',
      'capture-recording-start',
      'capture-recording-pause',
      'capture-recording-resume',
      'capture-recording-stop',
      'capture-error'
    ],

    data() {
      return {
        accountData: {
          title: "单文件 LeaferJS 动画网页生成规范",
          /* 画布设计尺寸：预览窗口按该宽高比等比缩放显示 */
          width: 1000,
          height: 562,
          description: "面向 LeaferJS 2.x 的单文件 Canvas 动画应用规范，支持分镜时间轴、交互预览、截图与录屏。",
          code: `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>悬浮冰晶核心</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#050b18;font-family:Arial,sans-serif}
#stage{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,#173e60,#071426 55%,#030712)}
#hud{position:absolute;bottom:22px;left:50%;transform:translateX(-50%);display:flex;gap:10px;padding:12px 18px;border:1px solid #4b91b966;border-radius:14px;background:#10243bcc;color:#c7edff;backdrop-filter:blur(12px)}
button{border:0;border-radius:7px;padding:8px 15px;background:#167db4;color:white;cursor:pointer}
#caption{position:absolute;top:8%;width:100%;text-align:center;color:#b9eaff;letter-spacing:5px;pointer-events:none}
</style>
</head>
<body>
<div id="stage"></div>
<div id="caption">CRYSTAL AWAKENING</div>
<!-- data-capture-ignore：截图 / 录制时排除播放器操作 UI（状态与按钮） -->
<div id="hud" data-capture-ignore>
  <span id="status">01 / 深空苏醒</span>
  <button id="play">暂停</button>
  <button id="restart">重新播放</button>
</div>
<script>
(async function(){
  'use strict';
  const APP_KEY='__LEAFER_ANIMATION_APP__';
  const SCRIPT_KEY='__LEAFER_RUNTIME_PROMISE__';
  const previous=window[APP_KEY];
  if(previous&&typeof previous.destroy==='function') previous.destroy();

  function loadLeafer(){
    if(window.LeaferUI&&window.LeaferUI.Leafer) return Promise.resolve(window.LeaferUI);
    if(window[SCRIPT_KEY]) return window[SCRIPT_KEY];
    window[SCRIPT_KEY]=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://unpkg.com/leafer@2.3.4/dist/web.min.js';
      script.async=true;
      script.dataset.leaferRuntime='true';
      script.onload=()=>window.LeaferUI&&window.LeaferUI.Leafer
        ?resolve(window.LeaferUI):reject(new Error('LeaferJS 已加载，但未找到 LeaferUI.Leafer'));
      script.onerror=()=>reject(new Error('LeaferJS CDN 加载失败'));
      document.head.appendChild(script);
    }).catch(error=>{
      delete window[SCRIPT_KEY];
      throw error;
    });
    return window[SCRIPT_KEY];
  }

  try{
    const UI=await loadLeafer();
    const {Leafer,Group,Rect,Ellipse,Text}=UI;
    const stage=document.getElementById('stage');
const W=1000,H=562;
const leafer=new Leafer({view:stage,width:W,height:H});
const world=new Group({x:0,y:0});
leafer.add(world);

const $=id=>document.getElementById(id);
const clamp=v=>Math.max(0,Math.min(1,v));
const ease=v=>{v=clamp(v);return v*v*(3-2*v)};
const mix=(a,b,t)=>a+(b-a)*t;

function circle(x,y,r,color,opacity=1){
 const e=new Ellipse({x:x-r,y:y-r,width:r*2,height:r*2,fill:color,opacity});
 world.add(e);return e;
}
function rect(x,y,w,h,color,rotation=0,opacity=1){
 const e=new Rect({x,y,width:w,height:h,fill:color,rotation,around:'center',opacity});
 world.add(e);return e;
}

// 背景星尘
const stars=[];
for(let i=0;i<85;i++){
 const s=circle(Math.random()*W,Math.random()*H,Math.random()*1.8+0.4,'#a6dcff',Math.random()*0.5+0.15);
 stars.push({el:s,phase:Math.random()*6.28,speed:Math.random()*2+0.5});
}

// 核心光晕
const glow=circle(500,280,125,'#167cb8',0.12);
const glow2=circle(500,280,75,'#62d7ff',0.16);

// 统一角色组
const core=new Group({x:500,y:280});
world.add(core);

const crystalParts=[];
for(let i=0;i<8;i++){
 const a=i*Math.PI/4;
 const p=new Rect({
  x:Math.cos(a)*28,
  y:Math.sin(a)*28,
  width:66,
  height:66,
  fill:i%2?'#57bde8':'#c4efff',
  stroke:'#e2f8ff',
  strokeWidth:1.5,
  rotation:45+i*45,
  around:'center',
  opacity:0.8
 });
 core.add(p);
 crystalParts.push(p);
}
const inner=new Ellipse({
 x:-36,y:-36,width:72,height:72,
 fill:'#a6edff',stroke:'#ffffff',strokeWidth:3,
 opacity:0.95
});
core.add(inner);
const center=circle(500,280,18,'#ffffff',0.9);

// 能量环
const rings=[];
for(let i=0;i<3;i++){
 const ring=new Ellipse({
  x:500-(125+i*24),y:280-(45+i*12),
  width:(125+i*24)*2,height:(45+i*12)*2,
  stroke:i%2?'#40caff':'#b8f2ff',
  strokeWidth:2,opacity:0,
  around:'center'
 });
 world.add(ring);rings.push(ring);
}

// 冰晶碎片
const fragments=[];
for(let i=0;i<18;i++){
 const a=i*Math.PI*2/18;
 const r=155+Math.sin(i*2.4)*35;
 const p=rect(500+Math.cos(a)*r,280+Math.sin(a)*r,
  10+i%4*4,25+i%3*7,'#a7eaff',a*180/Math.PI,0);
 fragments.push({el:p,a,r,phase:i*0.7});
}

// 爆发粒子
const sparks=[];
for(let i=0;i<48;i++){
 const a=i*2.399;
 const p=circle(500,280,1.5+i%3,'#b9f5ff',0);
 sparks.push({el:p,a,r:100+(i%12)*16});
}

// HUD
const title=new Text({
 x:390,y:465,text:'ICE CORE',
 fontSize:15,fill:'#9bdfff',
 letterSpacing:5,opacity:0.7
});
world.add(title);

// 全局时间轴
const duration=12;
let elapsed=0,playing=true,last=0;
let raf=0;

const shots=[
 [0,2,'01 / 深空苏醒'],
 [2,4,'02 / 晶体觉醒'],
 [4,6,'03 / 碎片共鸣'],
 [6,8,'04 / 能量聚集'],
 [8,10,'05 / 冰晶绽放'],
 [10,12,'06 / 永恒悬浮']
];

function segment(t,a,b){return ease((t-a)/(b-a));}

function update(t){
 const s1=segment(t,0,2);
 const s2=segment(t,2,4);
 const s3=segment(t,4,6);
 const s4=segment(t,6,8);
 const s5=segment(t,8,10);
 const s6=segment(t,10,12);

 // 镜头：通过世界容器模拟推进与拉远
 const zoom=t<2?mix(0.72,1.05,s1):
  t<4?mix(1.05,1.22,s2):
  t<6?mix(1.22,0.98,s3):
  t<8?mix(0.98,1.12,s4):
  t<10?mix(1.12,0.78,s5):
  mix(0.78,0.88,s6);
 world.scaleX=zoom;
 world.scaleY=zoom;
 world.x=(1-zoom)*500;
 world.y=(1-zoom)*280;

 // 核心浮动和旋转
 const charge=segment(t,6.5,8);
 const burst=segment(t,8,8.35)*(1-segment(t,8.35,9.6));
 core.rotation=t*17;
 core.y=280+Math.sin(t*1.7)*9;
 core.scaleX=1+charge*0.12+burst*0.28;
 core.scaleY=1-charge*0.08+burst*0.2;
 inner.scaleX=1+Math.sin(t*4)*0.1+charge*0.45;
 inner.scaleY=1+Math.sin(t*4)*0.1+charge*0.45;
 inner.opacity=0.75+charge*0.25;

 glow.opacity=0.1+charge*0.25+burst*0.5;
 glow.scaleX=1+burst*1.2;
 glow.scaleY=1+burst*1.2;
 glow2.opacity=0.15+charge*0.4;

 // 碎片：入场、环绕、爆发、回归
 fragments.forEach((f,i)=>{
  const orbit=segment(t,3.8,5.7);
  const explode=segment(t,8,8.6)*(1-segment(t,8.6,9.8));
  const angle=f.a+t*(0.25+i%3*0.08);
  const radius=mix(f.r*1.5,f.r,orbit);
  const x=500+Math.cos(angle)*radius;
  const y=280+Math.sin(angle)*radius;
  const ox=500+Math.cos(angle)*f.r*2.2;
  const oy=280+Math.sin(angle)*f.r*2.2;
  f.el.x=mix(x,ox,explode);
  f.el.y=mix(y,oy,explode);
  f.el.rotation=angle*57.3+t*12;
  f.el.opacity=clamp(orbit*0.85+explode*0.15);
 });

 // 能量轨道
 rings.forEach((r,i)=>{
  r.rotation=t*(i%2?24:-18);
  r.opacity=segment(t,2.3,3.4)*0.65;
  if(t>6)r.scaleX=r.scaleY=1-charge*0.25+(s5*0.7);
  else r.scaleX=r.scaleY=1;
 });

 // 粒子：背景呼吸与中心爆发
 stars.forEach(s=>{
  s.el.opacity=0.2+0.35*(0.5+0.5*Math.sin(t*s.speed+s.phase));
 });
 sparks.forEach((p,i)=>{
  const burst=segment(t,8,8.35)*(1-segment(t,8.35,9.8));
  const dist=p.r*burst;
  p.el.x=500+Math.cos(p.a)*dist;
  p.el.y=280+Math.sin(p.a)*dist;
  p.el.opacity=burst;
 });

 title.opacity=t>10?0.85:0.2;
 title.scaleX=title.scaleY=t>10?1:0.9;
 const current=shots.findIndex(s=>t>=s[0]&&t<s[1]);
 $('status').textContent=shots[Math.max(0,current)][2];
}

// 自适应画布
function resize(){
 const scale=Math.min(stage.clientWidth/W,stage.clientHeight/H);
 leafer.scale={x:scale,y:scale};
 leafer.x=(stage.clientWidth-W*scale)/2;
 leafer.y=(stage.clientHeight-H*scale)/2;
}
window.addEventListener('resize',resize);
resize();

function loop(now){
 if(!playing)return;
 const dt=last?Math.min((now-last)/1000,0.05):0;
 last=now;
 elapsed+=dt;
 if(elapsed>=duration){
  elapsed=duration;
  update(elapsed);
  playing=false;
  $('play').textContent='重新播放';
  return;
 }
 update(elapsed);
 raf=requestAnimationFrame(loop);
}
function play(){
 if(elapsed>=duration)elapsed=0;
 playing=true;last=0;
 $('play').textContent='暂停';
 cancelAnimationFrame(raf);
 raf=requestAnimationFrame(loop);
}
$('play').onclick=()=>{
 if(playing){
  playing=false;
  cancelAnimationFrame(raf);
  $('play').textContent='继续';
 }else play();
};
$('restart').onclick=()=>{
 playing=false;
 cancelAnimationFrame(raf);
 elapsed=0;
 update(0);
 play();
};
update(0);
play();

    const app={
      leafer,
      destroy(){
        playing=false;
        if(raf) cancelAnimationFrame(raf);
        window.removeEventListener('resize',resize);
        if(leafer&&typeof leafer.destroy==='function') leafer.destroy();
      }
    };
    window[APP_KEY]=app;
  }catch(error){
    const status=document.getElementById('status');
    if(status) status.textContent='LeaferJS 加载失败：'+(error&&error.message?error.message:'未知错误');
    console.error('[LeaferJS Animation]',error);
  }
})();
<\/script>
</body>
</html>`
        },

        /* ---------- iframe / 指令状态 ---------- */
        iframeReady: false,
        /* iframe 加载方式：data URL（首选） → blob → srcdoc，微信里逐级降级 */
        iframeSourceMode: 'data',
        iframeBlobUrl: '',
        /* iframe 内运行时是否已成功执行，用于判断是否需要切换加载方式 */
        bridgeAlive: false,
        sourceFallbackFailed: false,
        screenshotBusy: false,
        recordingBusy: false,
        isRecording: false,
        isPaused: false,
        recordingSeconds: 0,
        recordingHasAudio: false,
        statusMessage: '',

        /* ---------- 动画播放状态（由 iframe 回推的 playback 消息维护） ---------- */
        playerPlaying: true,
        playerTime: 0,
        playerTotal: 0,
        /* 2 秒开场卡期间不显示宿主中央播放键 */
        introActive: false,
        seeking: false,
        seekWasPlaying: false,

        /* ---------- 开场二维码：右下角开关（null = 跟随 appCode 的 settings.showQr） ---------- */
        introQrOverride: null,

        /* ---------- 预览画布窗口（按 accountData.width / height 等比缩放，所有屏幕都完整适配） ---------- */
        canvasStageWidth: 0,
        canvasStageHeight: 0,
        /* 小屏把动画控制条移到画布下方，舞台预留的高度（CSS 像素，由 --tl-bar-reserve 给出） */
        canvasBarReserve: 0,

        /* ---------- 动画画布加载状态 ---------- */
        sceneReady: false,
        sceneLoadSlow: false,
        sceneLoadTimedOut: false,
        parentLoadingOverlayHidden: false,

        /* ---------- iframe 页面异常 ---------- */
        pageErrors: [],
        errorDialogVisible: false,
        copyState: '',

        /* ---------- 最近一次结果（方便再次下载，文件名在 created 中按 title 生成） ---------- */
        lastScreenshot: '',
        lastScreenshotName: '',
        lastVideoUrl: '',
        lastVideoName: '',

        /* ---------- 配音：ml-script 字幕 + 语音合成 ---------- */
        scriptCues: [],
        scriptScenes: [],
        scriptTotal: 0,
        /* 平台抽成比例，打开时从 /deepseekTool/listPlatforms 读取，生成后用返回的 usage.taxRate 校正 */
        dubServiceRate: 0.1,
        dub: {
          open: false,
          voice: 'mm:female-chengshu',
          voiceFilter: 'all',
          format: 'wav',
          busy: false,
          cancelled: false,
          progressText: '',
          hint: '',
          status: {},
          audio: {},
          codeHash: '',
          acked: false,
          fallback: false,
          lastError: '',
          priceOpen: false,
          exportingAudio: false,
          pendingCueId: '',
          subtitlePermission: 'checking',
          subtitleDirty: false,
          subtitleSynced: false,
          savingSubtitles: false,
          audioPackageSaved: false,
          audioPackageName: '',
          audioPackageCount: 0,
          dataLoading: false,
          dataLoadState: 'idle',
          dataLoadMessage: ''
        },
        deepseekVoices: [
          { value: 'stella', label: 'Stella · 海星（女声）', shortLabel: 'Stella · 海星', gender: '女声', provider: 'deepseek', kind: 'system' },
          { value: 'tide', label: 'Tide · 暗潮（男声）', shortLabel: 'Tide · 暗潮', gender: '男声', provider: 'deepseek', kind: 'system' }
        ],
        miniMaxEnabled: true,
        miniMaxModel: 'speech-2.8-hd',
        miniMaxPriceCnyPer10k: null,
        miniMaxPriceCnyPer10kOverride: null,
        miniMaxConfigLoaded: false,
        miniMaxVoices: [],
        miniMaxVoicesLoaded: false,
        miniMaxVoicesLoading: false,
        miniMaxVoiceError: '',
        miniMaxSystemVoices: [
          { value: 'mm:female-chengshu', label: 'MiniMax · 成熟女声（默认）', shortLabel: 'MiniMax 成熟女声', gender: '女声', provider: 'minimax', kind: 'system' },
          { value: 'mm:female-tianmei', label: 'MiniMax · 甜美女性', shortLabel: 'MiniMax 甜美女性', gender: '女声', provider: 'minimax', kind: 'system' },
          { value: 'mm:female-shaonv', label: 'MiniMax · 少女音色', shortLabel: 'MiniMax 少女', gender: '女声', provider: 'minimax', kind: 'system' },
          { value: 'mm:male-qn-jingying', label: 'MiniMax · 精英青年', shortLabel: 'MiniMax 精英青年', gender: '男声', provider: 'minimax', kind: 'system' }
        ],
        /* 生成完成后自动男声配音的提醒条 */
        autoDub: {
          visible: false,
          state: 'idle',
          title: '',
          message: '',
          done: 0,
          total: 0,
          percent: 0
        },
        autoDubSignature: '',
        autoDubPromptVisible: false,
        /* 默认不自动弹出配音确认；需要配音时从「配音&字幕」手动生成。 */
        autoDubPromptEnabled: false,
        lastVideoMimeType: '',
        /* 首屏样式未就绪时的安全启动层（见 revealShellWhenStyled） */
        shellReady: false,
        shellSplashVisible: false
      };
    },

    computed: {
      /* ---------- 首屏样式确认：避免 scoped CSS 晚到时闪出无样式正文 ---------- */
      shellSplashStyle() {
        return {
          position: 'fixed',
          top: '0px',
          right: '0px',
          bottom: '0px',
          left: '0px',
          zIndex: '15',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          margin: '0',
          padding: '0',
          background: '#faf9f6',
          color: '#6f6a62',
          fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
          visibility: 'visible',
          pointerEvents: 'auto'
        };
      },
      shellSplashSpinnerStyle() {
        return {
          display: 'block',
          width: '30px',
          height: '30px',
          flex: '0 0 auto'
        };
      },
      shellSplashTextStyle() {
        return {
          margin: '0',
          fontSize: '12px',
          lineHeight: '1.4',
          letterSpacing: '0.08em',
          color: '#9a8d7b',
          visibility: 'visible'
        };
      },
      /* 画布方向：横版（宽 ≥ 高）单列展示，竖版两列展示 */
      canvasOrientation() {
        const size = this.designSize;
        if (!size) return '';
        return size.width >= size.height ? 'landscape' : 'portrait';
      },

      /** iOS 运行时（iPhone / iPad / iPadOS 桌面 UA）：微信里 WebAudio 被静音，配音必须走宿主 <audio>。 */
      narrationIosRuntime() {
        try {
          const raw = navigator.userAgent || '';
          return /iPhone|iPad|iPod/i.test(raw) ||
            (/Macintosh/i.test(raw) && (navigator.maxTouchPoints || 0) > 1);
        } catch (error) {
          return false;
        }
      },

      /** 播放进度百分比（外部控制条用） */
      playerPercent() {
        if (!this.playerTotal) return 0;
        const percent = (this.playerTime / this.playerTotal) * 100;
        return Math.min(100, Math.max(0, percent));
      },

      /**
       * 移动端暂停态的中央播放按钮：暂停即显示（开场卡与加载阶段除外），播到结尾当作重播。
       * 按钮只在移动端由 CSS 显示，桌面端走底部控制条。
       */
      showCenterPlay() {
        if (!this.iframeReady || !this.sceneReady || this.sourceFallbackFailed) return false;
        if (this.isRecording || this.recordingBusy) return false;
        if (this.introActive) return false;
        return !this.playerPlaying;
      },

      /**
       * accountData 声明的画布设计尺寸（width × height）。
       * 缺失或非法时返回 null，此时画布窗口回退为铺满可用区域。
       */
      designSize() {
        const positive = (value) => {
          const number = Number(value);
          return isFinite(number) && number > 0 ? Math.round(number) : 0;
        };
        const data = this.accountData || {};
        const width = positive(data.width);
        const height = positive(data.height);
        if (!width || !height) return null;
        return { width: width, height: height };
      },

      /**
       * 画布窗口相对设计尺寸的缩放比：始终宽高双向适配，保证整块画布
       * （以及底部控制条）都能落在可视区内，不靠滚动才能看全。
       * 小屏会把底部控制条移到画布外，因此可用高度要扣掉控制条预留。
       * 未测量到舞台尺寸时按 1 处理，避免首帧尺寸跳变。
       */
      canvasScale() {
        const size = this.designSize;
        if (!size) return 1;
        if (!(this.canvasStageWidth > 0)) return 1;
        if (!(this.canvasStageHeight > 0)) return 1;
        const availableHeight = Math.max(1, this.canvasStageHeight - this.canvasBarReserve);
        return Math.min(this.canvasStageWidth / size.width, availableHeight / size.height);
      },

      /** 画布窗口（缩放后的可见尺寸），由宽度 / 高度两个属性等比推导 */
      canvasFrameStyle() {
        const size = this.designSize;
        if (!size) return { width: '100%', height: '100%' };
        const scale = this.canvasScale;
        return {
          width: (size.width * scale) + 'px',
          height: (size.height * scale) + 'px'
        };
      },

      /** 画布窗口实际像素宽度：用于判断底部控制条是否需要压缩 */
      canvasFrameWidth() {
        const size = this.designSize;
        if (!size) return 0;
        return Math.round(size.width * this.canvasScale);
      },

      /** iframe 内部视口保持设计尺寸，整体使用 transform 缩放，保证按设计分辨率渲染 */
      canvasViewportStyle() {
        const size = this.designSize;
        if (!size) return { width: '100%', height: '100%', transform: 'none' };
        return {
          width: size.width + 'px',
          height: size.height + 'px',
          transform: 'scale(' + this.canvasScale + ')'
        };
      },

      /**
       * 字幕显示由宿主接管：优先用生成结果里的 subtitles 数组，
       * 老结果没有该字段时退回 ml-script 的 C 行（时间 + 文本）。
       */
      hostSubtitles() {
        const parsed = this.parseScriptBlock(this.accountData && this.accountData.code);
        const fallback = parsed
          ? parsed.cues.map((cue) => ({
              id: cue.id,
              start: cue.start,
              end: cue.end,
              text: cue.text
            }))
          : [];
        const raw = this.accountData && (
          this.accountData.subtitles ||
          this.accountData.captions ||
          this.accountData.subtitleList
        );
        if (!Array.isArray(raw) || !raw.length) return fallback;

        const list = [];
        for (let i = 0; i < raw.length; i += 1) {
          const item = raw[i];
          const source = item && typeof item === 'object' ? item : { text: item };
          const cue = fallback[i] || {};
          const text = String(
            source.text === undefined || source.text === null ? '' : source.text
          ).trim();
          if (!text) continue;

          let start = Number(source.start);
          if (!isFinite(start)) start = Number(source.begin);
          if (!isFinite(start)) start = Number(source.from);
          if (!isFinite(start)) start = Number(cue.start);
          if (!isFinite(start)) start = 0;

          let end = Number(source.end);
          if (!isFinite(end)) end = Number(source.finish);
          if (!isFinite(end)) end = Number(source.to);
          if (!isFinite(end) || end <= start) {
            const duration = Number(source.duration === undefined ? source.sec : source.duration);
            const fallbackDuration = Number(cue.end) - Number(cue.start);
            end = start + (
              isFinite(duration) && duration > 0
                ? duration
                : (isFinite(fallbackDuration) && fallbackDuration > 0 ? fallbackDuration : 3)
            );
          }
          if (!(end > start)) continue;

          list.push({
            id: String(source.id || cue.id || ('c' + (i + 1))),
            start: start,
            end: end,
            text: text
          });
        }
        return list.length ? list : fallback;
      },

      /** 开场二维码当前是否可见（右下角开关的展示状态）。 */
      introQrVisible() {
        return !!(this.introMeta && this.introMeta.showQr);
      },

      /**
       * 2 秒开场信息：appCode 在挂载结果查看器前写入 window.__ML_INTRO_META__。
       * 旧结果 / 独立打开时退回到 accountData 的标题、简介与画幅。
       */
      introMeta() {
        const raw = (typeof window !== 'undefined' && window.__ML_INTRO_META__) || {};
        const data = this.accountData || {};
        const text = (value, fallback) => {
          const str = value === undefined || value === null ? '' : String(value).trim();
          return str || fallback;
        };
        /* 二维码区域可显式隐藏：raw.showQr === false / raw.hideQr 为真时，开场不画二维码。
           默认保留二维码，兼容旧结果与未显式配置的调用方。 */
        const rawShowQr = !(
          raw.showQr === false || raw.showQr === 'false' || raw.showQr === 0 || raw.showQr === '0' ||
          raw.hideQr === true || raw.hideQr === 'true' || raw.hideQr === 1 || raw.hideQr === '1' || raw.hideQr === 'yes'
        );
        /* 右下角开关优先：用户手动切换后以本地状态为准，否则跟随 appCode 的 settings.showQr。 */
        const showQr = (this.introQrOverride === null || this.introQrOverride === undefined)
          ? rawShowQr
          : !!this.introQrOverride;
        return {
          title: text(raw.title, text(data.title, '数学微课')),
          description: text(raw.description, text(data.description, '')),
          toolName: text(raw.toolName, '微课生成器'),
          author: text(raw.author, ''),
          url: text(raw.url, ''),
          qrImage: text(raw.qrImage, ''),
          showQr: showQr,
          width: Math.max(320, Math.round(Number(data.width) || Number(raw.width) || 1920)),
          height: Math.max(320, Math.round(Number(data.height) || Number(raw.height) || 1080))
        };
      },

      /**
       * 注入加载提示、字幕层与截图/录制运行时后的完整 HTML。
       * 该值只在原始代码 / 字幕变化时重算，既用于 data URL，也用于 Blob / srcdoc 降级。
       */
      injectedHtml() {
        if (!this.accountData.code) return '';
        /* 老生成代码的播放时钟会快进（stamp0 只在首帧赋值、之后每帧重复累加，1 秒真实时间约推进 28 秒），
           查看路径不经过 appCode 的修复，必须在注入前补一行 stamp0 = stamp 改成逐帧增量；
           否则动画几秒就跑完、画面闪烁、宿主追着快进的 T 把配音向前 seek，听起来就是「声音被压缩、字幕不同步」。 */
        const raw = Array.isArray(this.accountData.code)
          ? this.accountData.code.join('\n')
          : String(this.accountData.code);
        const code = raw.replace(
          /((?:var|let)\s+t\s*=\s*baseTime\s*\+\s*\(\s*stamp\s*-\s*stamp0\s*\)\s*\/\s*1000\s*;)(?!\s*stamp0\s*=\s*stamp\s*;)/g,
          function (match) {
            return match + '\nstamp0 = stamp;';
          }
        );
        return this.injectCaptureRuntime(code, this.hostSubtitles);
      },

      /**
       * 注意：这里必须先完成注入、再转 base64。
       * 原始 accountData.code 不包含任何加载提示或截图/录制逻辑。
       */
      codeBase64Url() {
        if (!this.injectedHtml) return '';
        const base64Data = btoa(
          encodeURIComponent(this.injectedHtml).replace(/%([0-9A-F]{2})/g, (match, p1) =>
            String.fromCharCode('0x' + p1)
          )
        );
        return `data:text/html;charset=utf-8;base64,${base64Data}`;
      },

      iframeSrc() {
        if (this.iframeSourceMode === 'blob') return this.iframeBlobUrl || null;
        if (this.iframeSourceMode === 'srcdoc') return null;
        return this.codeBase64Url || null;
      },

      iframeSrcdoc() {
        return this.iframeSourceMode === 'srcdoc' ? this.injectedHtml : null;
      },

      /**
       * Blob / srcdoc 模式如果保留 allow-same-origin，iframe 会继承父页面源，
       * 存在安全风险；这两种兼容模式只开放脚本与弹窗能力。
       */
      iframeSandbox() {
        return this.iframeSourceMode === 'data' ?
          'allow-scripts allow-modals allow-same-origin' :
          'allow-scripts allow-modals';
      },

      selectedVoice() {
        return this.voices.filter((item) => item.value === this.dub.voice)[0] || null;
      },

      isMiniMaxVoice() {
        return String(this.dub.voice || '').indexOf('mm:') === 0;
      },

      voices() {
        const list = this.deepseekVoices.slice();
        if (!this.miniMaxEnabled) return list;
        this.miniMaxSystemVoices.forEach((voice) => list.push(voice));
        this.miniMaxVoices.forEach((voice) => list.push(voice));
        return list;
      },

      filteredVoices() {
        if (this.dub.voiceFilter === 'system') {
          return this.voices.filter((voice) =>
            voice.kind === 'system' || voice.provider === 'deepseek'
          );
        }
        if (this.dub.voiceFilter === 'clone') {
          return this.voices.filter((voice) =>
            voice.kind === 'cloning' || voice.kind === 'generation'
          );
        }
        return this.voices;
      },

      selectedVoiceLabel() {
        const voice = this.selectedVoice;
        return voice ? voice.label : 'Tide · 暗潮（男声）';
      },

      statusText() {
        if (this.sourceFallbackFailed) return '浏览器无法执行预览脚本';
        if (!this.iframeReady) return '预览加载中…';
        if (!this.sceneReady) {
          if (this.sceneLoadTimedOut) return '动画画布仍未就绪';
          return this.sceneLoadSlow ? '动画画布加载较慢…' : '动画画布加载中…';
        }
        if (this.isRecording) {
          return (this.isPaused ? '已暂停 ' : '录制中 ') +
            this.formatDuration(this.recordingSeconds) +
            (this.recordingHasAudio ? ' · 含音频' : '');
        }
        return this.statusMessage || '就绪';
      },

      /** 录制 / 转 MP4 过程提醒：浮在画布上方，录制中显示计时，转码中显示进度 */
      recordingReminderText() {
        if (this.recordingBusy) {
          return this.statusMessage || '正在生成视频文件…';
        }
        if (this.isRecording) {
          return '正在录制 ' + this.formatDuration(this.recordingSeconds) +
            (this.recordingHasAudio ? ' · 含音频' : '');
        }
        return '';
      },

      lastVideoFormatLabel() {
        return /mp4/i.test(this.lastVideoMimeType || '') ? 'MP4' : 'WebM';
      },

      loadingHint() {
        if (this.sourceFallbackFailed) {
          return '当前浏览器无法执行预览脚本；请尝试在系统浏览器中打开，或检查浏览器的 Canvas 2D 支持。';
        }
        if (this.sceneLoadTimedOut) {
          return this.pageErrors.length ?
            '加载超时，请打开右上角“异常”查看具体错误。' :
            '加载时间较长，请检查网络或 LeaferJS CDN 是否可访问。';
        }
        if (this.sceneLoadSlow) return '资源较大或网络较慢，请稍候…';
        return '正在初始化 LeaferJS Canvas 画布…';
      },

      /** 已生成的配音句数 */
      dubDoneCount() {
        return this.scriptCues.filter((cue) => !!this.dub.audio[cue.id]).length;
      },

      /** 配音进度百分比 */
      dubPercent() {
        if (!this.scriptCues.length) return 0;
        return Math.round((this.dubDoneCount / this.scriptCues.length) * 100);
      },

      /** 全片时长（由字幕脚本块 C 行求和得到） */
      scriptTimeLabel() {
        const timeline = this.syncedNarrationCues;
        if (timeline && timeline.length) {
          return this.formatClock(this.buildNarrationTimeline(this.scriptCues).total);
        }
        return this.scriptTotal ? this.formatClock(this.scriptTotal) : '';
      },

      /** 全片计费字符：汉字 / 中文标点 / 全角符号算 2 个，其余 1 个（官方口径） */
      dubBilledChars() {
        return this.scriptCues.reduce((sum, cue) => {
          return sum + this.billedChars(cue.text);
        }, 0);
      },

      dubUnitPriceLabel() {
        if (!this.isMiniMaxVoice) return '¥3 / 万计费字符';
        const model = (this.selectedVoice && this.selectedVoice.model) || this.miniMaxModel;
        const price = this.miniMaxPriceForModel(model);
        return price > 0 ? '¥' + price + ' / 万计费字符' : '免费';
      },

      dubPriceRule() {
        if (this.isMiniMaxVoice) {
          const model = (this.selectedVoice && this.selectedVoice.model) || this.miniMaxModel;
          if (!(this.miniMaxPriceForModel(model) > 0)) {
            return '当前音色免费，不会产生配音积分。';
          }
        }
        const rate = this.dubServiceRateLabel;
        const ideal = this.dubIdealPoints + this.dubIdealServiceFee;
        return '按句调用 TTS：每句单独按「字符数 × 单价」向上取整（最低 1 积分），平台服务费也在每句上按 ' + rate +
          ' 向上取整。按整篇直接乘单价约 ' + this.dubIdealPoints.toLocaleString() + ' + ' +
          this.dubIdealServiceFee.toLocaleString() + ' = ' + ideal.toLocaleString() +
          ' 积分；逐句取整后为 ' + this.dubPricePoints.toLocaleString() + ' + ' +
          this.dubServiceFee.toLocaleString() + ' = ' + this.dubTotalPoints.toLocaleString() +
          ' 积分，以逐句合计为准（服务费实际约 ' + this.dubEffectiveServiceRateLabel + '）。';
      },

      /**
       * 预估积分：每句一次 TTS 调用，各自按 ¥3 / 万字符向上取整后累加，
       * 与 interface/toolPlatforms.js + Billing.chargePoints 的实际扣费口径一致（不含服务费）。
       */
      dubPricePoints() {
        return this.scriptCues.reduce((sum, cue) => {
          return sum + this.cuePricePoints(cue);
        }, 0);
      },

      /** 整篇一次性计费的参考值：只用于说明逐句取整造成的差额 */
      dubIdealPoints() {
        const chars = this.dubBilledChars;
        if (!chars) return 0;
        let price = 3;
        if (this.isMiniMaxVoice) {
          const model = (this.selectedVoice && this.selectedVoice.model) || this.miniMaxModel;
          price = this.miniMaxPriceForModel(model);
        }
        if (!(price > 0)) return 0;
        return Math.max(1, Math.ceil((price * chars) / 10000 * 1000));
      },

      dubIdealServiceFee() {
        return Math.ceil(this.dubIdealPoints * this.dubServiceRate);
      },

      dubEffectiveServiceRateLabel() {
        if (!this.dubPricePoints) return '0%';
        return Math.round((this.dubServiceFee / this.dubPricePoints) * 1000) / 10 + '%';
      },

      /** 按 1000 积分 = ¥1 折算 */
      dubPriceYuan() {
        return this.dubPricePoints / 1000;
      },

      /** 平台服务费比例文案：0.1 → 10% */
      dubServiceRateLabel() {
        return Math.round(this.dubServiceRate * 1000) / 10 + '%';
      },

      /** 服务费同样逐句向上取整，和结算时 ceil(points × 比例) 一致 */
      dubServiceFee() {
        return this.scriptCues.reduce((sum, cue) => {
          return sum + this.cueServiceFee(cue);
        }, 0);
      },

      /** 预计总积分（官方价 + 服务费） */
      dubTotalPoints() {
        return this.dubPricePoints + this.dubServiceFee;
      },

      /** 预计总金额 */
      dubTotalYuan() {
        return this.dubTotalPoints / 1000;
      },

      /**
       * 播放位置索引：优先用 S 行章节名（内容要点）命名，
       * 没有章节时退回逐句字幕；每项记住起始句 id 与作者时间。
       */
      /**
       * 配音同步到画面后，内容要点与逐句列表统一消费重排后的时间轴；
       * 收到同步回执（或已有配音）前仍展示脚本原始 start，避免时间提前跳动。
       */
      syncedNarrationCues() {
        if (!this.scriptCues.length || (!this.dub.acked && !this.dubDoneCount)) {
          return null;
        }
        const timeline = this.buildNarrationTimeline(this.scriptCues);
        return timeline && Array.isArray(timeline.cues) ? timeline.cues : null;
      },

      jumpItems() {
        if (!this.scriptCues.length) return [];
        const timeline = this.syncedNarrationCues;
        const effectiveTime = (index) => {
          const row = timeline && timeline[index];
          return row && Number.isFinite(Number(row.ns)) ? Number(row.ns) : null;
        };
        if (this.scriptScenes.length) {
          return this.scriptScenes.map((scene, index) => {
            const cueIndex = Math.max(0, (parseInt(scene.from, 10) || 1) - 1);
            const cue = this.scriptCues[cueIndex] || this.scriptCues[0];
            const syncedTime = effectiveTime(cueIndex);
            return {
              id: 's' + index,
              cueId: cue.id,
              label: scene.title || cue.text.slice(0, 16),
              time: syncedTime !== null ? syncedTime : cue.start,
              originalTime: cue.start,
              retimed: syncedTime !== null &&
                Math.abs(syncedTime - Number(cue.start || 0)) >= 0.005
            };
          });
        }
        return this.scriptCues.map((cue, index) => {
          const syncedTime = effectiveTime(index);
          return {
            id: cue.id,
            cueId: cue.id,
            label: (index + 1) + '. ' + cue.text.slice(0, 18),
            time: syncedTime !== null ? syncedTime : cue.start,
            originalTime: cue.start,
            retimed: syncedTime !== null &&
              Math.abs(syncedTime - Number(cue.start || 0)) >= 0.005
          };
        });
      },

      /** 右上角操作 + 提示区快照：外链组件只负责渲染与发指令 */
      headerDataState() {
          const saved = Math.max(0, Number(this.dub.audioPackageCount) || 0);
          const pendingAudio = Math.max(0, this.dubDoneCount - saved);
          const pendingSubtitle = !!this.dub.subtitleDirty;
          let pendingText = "";
          if (pendingSubtitle && pendingAudio) {
            pendingText = "字幕有修改 · " + pendingAudio + " 段配音待保存";
          } else if (pendingSubtitle) {
            pendingText = "字幕有未保存修改";
          } else if (pendingAudio) {
            pendingText = "待保存 " + pendingAudio + " 段配音";
          }
          return {
            dataLoading: !!this.dub.dataLoading,
            dataLoadState: this.dub.dataLoadState || "idle",
            dataLoadMessage: this.dub.dataLoadMessage || "",
            dataStatusText:
              this.dub.dataLoadState === "loaded"
                ? "已加载字幕和配音" +
                  (saved ? " · " + saved + " 段" : "")
                : "",
            pendingData: pendingSubtitle || pendingAudio > 0,
            pendingText: pendingText,
            pendingCount: pendingAudio
          };
      },

      headerState() {
        return {
          ...this.headerDataState,
          errorCount: this.pageErrors.length,
          jumpItems: this.jumpItems,
          canDub: this.scriptCues.length > 0,
          dubLabel: '配音',
          dubTitle: this.scriptCues.length ? '配音（音色 / 一键生成 / 逐句试听）' : '这段动画没有 ml-script 字幕块，无法配音',
          dubOpen: !!this.dub.open,
          dubDoneCount: this.dubDoneCount,
          dubBusy: !!this.dub.busy,
          canCapture: !!(this.iframeReady && this.sceneReady),
          iframeReady: !!this.iframeReady,
          screenshotBusy: !!this.screenshotBusy,
          isRecording: !!this.isRecording,
          recordingBusy: !!this.recordingBusy,
          statusText: this.statusText,
          isPaused: !!this.isPaused,
          lastScreenshot: this.lastScreenshot,
          lastScreenshotName: this.lastScreenshotName,
          lastVideoUrl: this.lastVideoUrl,
          lastVideoName: this.lastVideoName,
          lastVideoFormatLabel: this.lastVideoFormatLabel
        };
      },

      /** 配音&字幕浮窗快照：dub 状态 + 字幕 + 计费/音色指标 */
      dubPanelState() {
        const timeline = this.syncedNarrationCues;
        return {
          dub: Object.assign({}, this.dub),
          cues: this.scriptCues.map((cue, index) => {
            const row = timeline && timeline[index];
            return {
              id: cue.id,
              text: cue.text,
              start: row ? Number(row.ns) : cue.start,
              end: row ? Number(row.ne) : cue.end,
              sec: cue.sec
            };
          }),
          metrics: {
            title: (this.accountData && this.accountData.title) || '',
            doneCount: this.dubDoneCount,
            percent: this.dubPercent,
            timeLabel: this.scriptTimeLabel,
            billedChars: this.dubBilledChars,
            unitPriceLabel: this.dubUnitPriceLabel,
            pricePoints: this.dubPricePoints,
            priceYuan: this.dubPriceYuan,
            serviceFee: this.dubServiceFee,
            serviceRateLabel: this.dubServiceRateLabel,
            effectiveServiceRateLabel: this.dubEffectiveServiceRateLabel,
            totalPoints: this.dubTotalPoints,
            totalYuan: this.dubTotalYuan,
            totalIsFree: !(this.dubTotalPoints > 0),
            priceRule: this.dubPriceRule,
            voices: this.filteredVoices,
            voiceError: this.miniMaxVoiceError,
            timelineSynced: !!timeline
          }
        };
      }
    },

    watch: {
      /* 换了动画就重新解析字幕，旧配音作废；二维码开关回到跟随新结果 */
      'accountData.code'() {
        this.introQrOverride = null;
        this.syncScript();
      },

      iframeReady(ready) {
        if (ready && this.dubDoneCount && !this.dub.acked) {
          this.queueNarration();
        }
      },

      headerState() {
        this.scheduleHeaderState();
      },

      dubPanelState() {
        this.scheduleDubPanelState();
      },

      codeBase64Url() {
        this.iframeReady = false;
        this.isRecording = false;
        this.isPaused = false;
        this.recordingSeconds = 0;
        this.recordingHasAudio = false;
        this.statusMessage = '';
        this.sceneReady = false;
        this.resetSceneLoading();
        this.resetPageErrors();
        this.rejectPendingCommands('预览已重新加载');
        this.cancelActiveConversion();
        this.clearSourceFallbackCheck();
        this.revokeIframeBlobUrl();
        this.iframeSourceMode = 'data';
        this.iframeBlobUrl = '';
        this.bridgeAlive = false;
        this.sourceFallbackFailed = false;
        this.scheduleSourceFallbackCheck();
      }
    },

    created() {
      /* 非响应式内部状态 */
      this.pendingCommands = Object.create(null);
      this.commandSeq = 0;
      this.statusTimer = null;
      this.lastVideoObjectUrl = '';
      this.bridgeTornDown = false;
      this.errorSeq = 0;
      this.seenPageErrorIds = Object.create(null);
      this.copyResetTimer = null;
      this.errorDialogSuppressedUntil = 0;
      this.sceneSlowTimer = null;
      this.sceneTimeoutTimer = null;
      this.sceneParentOverlayTimer = null;
      this.sourceFallbackTimer = null;

      /* 画布窗口尺寸监听（ResizeObserver 优先，不支持时回退 window.resize） */
      this.canvasStageObserver = null;
      this.canvasStageUsesWindowResize = false;

      /* 下载属性在首次导出前也保持与 title 一致 */
      this.lastScreenshotName = this.buildTitleFileName('png');
      this.lastVideoName = this.buildTitleFileName('mp4');

      /* Mediabunny 按需加载，未录制前不产生 CDN 请求 */
      this.mediabunnyLib = null;
      this.mediabunnyPromise = null;
      this.activeConversion = null;

      /* 配音：重投定时器与试听播放器不需要响应式 */
      this.dubRetryTimer = null;
      this.dubPreviewAudio = null;
      this.autoDubStartTimer = null;
      this.autoDubHideTimer = null;
      this.dubAudioCache = new Map();
      this.autoDubDeclinedHashes = new Set();
      this.recordingStartedAt = 0;
      this.autoStopAtEndBusy = false;
      this.visibilityPaused = false;
      this.visibilityPausedWasPaused = false;
      this.visibilityHandler = () => this.handleVisibilityChange();
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.visibilityHandler);
      }
      this.headerTask = null;
      this.headerPanelId = '';
      this._headerMittHandler = null;
      this._headerStateTimer = null;
      this.dubPanelTask = null;
      this.dubPanelId = '';
      this._dubPanelMittHandler = null;
      this._dubPanelStateTimer = null;
      this.syncScript();
    },

    mounted() {
      this.mountShellReveal();
      window.addEventListener('message', this.handleMessage);
      window.addEventListener('keydown', this.handleKeydown);
      this.scheduleSourceFallbackCheck();
      this.observeCanvasStage();
      this.loadServiceRate();
      this.loadMiniMaxConfig();
      this.loadNarrationAttachment();
      this.mountHeader();
      this.mountDubPanel();
    },

    /* Vue 2 使用 beforeDestroy；Vue 3 使用 beforeUnmount，这里同时兼容，内部做幂等 */
    beforeDestroy() {
      this.teardownShellReveal();
      this.teardownCanvasStage();
      this.teardownCaptureBridge();
      this.teardownDubbing();
      this.teardownHeader();
      this.teardownDubPanel();
      if (this._headerStateTimer) {
        clearTimeout(this._headerStateTimer);
        this._headerStateTimer = null;
      }
      if (this._dubPanelStateTimer) {
        clearTimeout(this._dubPanelStateTimer);
        this._dubPanelStateTimer = null;
      }
    },

    beforeUnmount() {
      this.teardownShellReveal();
      this.teardownCanvasStage();
      this.teardownCaptureBridge();
      this.teardownDubbing();
      this.teardownHeader();
      this.teardownDubPanel();
      if (this._headerStateTimer) {
        clearTimeout(this._headerStateTimer);
        this._headerStateTimer = null;
      }
      if (this._dubPanelStateTimer) {
        clearTimeout(this._dubPanelStateTimer);
        this._dubPanelStateTimer = null;
      }
    },

    methods: {
      /* ---------- 首屏样式确认：scoped CSS 真正生效前只显示内联启动层 ---------- */
      /**
       * reviewer 的 scoped 样式是否真正生效。
       * 同时看根容器自身的 padding / 纸色背景 / align-items——三条规则都只来自本文件的
       * <style>，任意两条命中即可确认样式已经应用；只看 .spec-kicker 的 letter-spacing
       * 会因内容尚未渲染而误判。
       */
      isShellScopedStyleApplied(root) {
        if (!root || typeof window === 'undefined' || !window.getComputedStyle) return false;
        if (root.isConnected === false) return false;
        try {
          const cs = window.getComputedStyle(root);
          const padding = parseFloat(cs.paddingTop) || 0;
          const bg = cs.backgroundColor || '';
          const hasPaper = !!bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)';
          const aligned = cs.alignItems === 'center';
          /* 桌面两列布局会把 align-items 改成 start，此时 display:grid 同样只来自本文件 */
          const isGrid = cs.display === 'grid';
          const hits = (padding > 0 ? 1 : 0) + (hasPaper ? 1 : 0) + (aligned ? 1 : 0) + (isGrid ? 1 : 0);
          return hits >= 2;
        } catch (error) {
          return false;
        }
      },

      /** 挂载时先挂起根节点，等样式命中再揭示；不设「超时即显示」，避免无样式闪烁 */
      mountShellReveal() {
        this._shellSplashTimer = setTimeout(() => {
          this._shellSplashTimer = null;
          if (this.shellReady) return;
          const root = (this.$refs && this.$refs.shellRoot) || this.$el;
          if (!root || !this.isShellScopedStyleApplied(root)) this.shellSplashVisible = true;
        }, 400);
                if (!this._shellRevealFallbackTimer) {
          this._shellRevealFallbackTimer = setTimeout(() => {
            this._shellRevealFallbackTimer = null;
            if (this.shellReady) return;
            const root = (this.$refs && this.$refs.shellRoot) || this.$el;
            let diag = {};
            try {
              const cs = root ? window.getComputedStyle(root) : null;
              diag = {
                paddingTop: cs && cs.paddingTop,
                backgroundColor: cs && cs.backgroundColor,
                alignItems: cs && cs.alignItems,
                styleSheets: document.styleSheets ? document.styleSheets.length : 0,
                readyState: document.readyState
              };
            } catch (error) {
              diag = { error: String((error && error.message) || error) };
            }
            if (typeof console !== 'undefined' && console.warn) {
              console.warn('[math-lesson-reviewer] 15s 内未确认 scoped 样式命中，强制放行；请检查样式注入链路。', diag);
            }
            this.finishShellReveal();
          }, 15000);
        }
        this.revealShellWhenStyled(0);
      },

      revealShellWhenStyled(tries) {
        const count = Number(tries) || 0;
        const root = (this.$refs && this.$refs.shellRoot) || this.$el;
        if (!root || !root.style) return;
        if (this.isShellScopedStyleApplied(root)) {
          this.finishShellReveal();
          return;
        }
        if (count > 600) return;
        if (count < 120 && typeof requestAnimationFrame === 'function') {
          this._shellRevealRaf = requestAnimationFrame(() => this.revealShellWhenStyled(count + 1));
        } else {
          this._shellRevealTimer = setTimeout(() => this.revealShellWhenStyled(count + 1), 200);
        }
      },

      /** 样式命中：揭示正文并收掉安全启动层 */
      finishShellReveal() {
        if (this._shellRevealTimer) {
          clearTimeout(this._shellRevealTimer);
          this._shellRevealTimer = null;
        }
        if (this._shellRevealRaf && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this._shellRevealRaf);
          this._shellRevealRaf = null;
        }
        if (this._shellRevealFallbackTimer) {
          clearTimeout(this._shellRevealFallbackTimer);
          this._shellRevealFallbackTimer = null;
        }
        if (this._shellSplashTimer) {
          clearTimeout(this._shellSplashTimer);
          this._shellSplashTimer = null;
        }
        this.shellSplashVisible = false;
        if (this.shellReady) return;
        this.shellReady = true;
        try { performance.mark('reviewer-shell-ready'); } catch (error) { /* 忽略 */ }
      },

      teardownShellReveal() {
        if (this._shellRevealTimer) {
          clearTimeout(this._shellRevealTimer);
          this._shellRevealTimer = null;
        }
        if (this._shellSplashTimer) {
          clearTimeout(this._shellSplashTimer);
          this._shellSplashTimer = null;
        }
        if (this._shellRevealFallbackTimer) {
          clearTimeout(this._shellRevealFallbackTimer);
          this._shellRevealFallbackTimer = null;
        }
        if (this._shellRevealRaf && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this._shellRevealRaf);
          this._shellRevealRaf = null;
        }
      },

      /* ---- 配音&字幕浮窗：外链组件挂载与消息桥 ---- */
      mountDubPanel() {
        if (this.dubPanelTask) return;
        const host = this.$refs.dubPanelHost;
        if (!host) return;
        const cpu = typeof window !== 'undefined' ? window.webCpu : null;
        if (!cpu || typeof cpu.updateView !== 'function') return;
        const mitt = this.ensureHeaderMitt();
        if (!mitt) return;
        this.dubPanelId = 'ai-lesson-dub-' + (this._uid || Math.random().toString(36).slice(2));
        this._dubPanelMittHandler = (message) => this.handleDubPanelMessage(message);
        mitt.on('ai-lesson-dub-panel', this._dubPanelMittHandler);
        const app = {
          className: 'ElementVueItem',
          task: {
            template: '/bucket/apps/micro-lesson/ai-lesson-dub-panel.vue?v=20261221a',
            data: { panelId: this.dubPanelId },
            style: { width: '100%', height: '100%' }
          }
        };
        try {
          cpu.updateView(host, app);
          this.dubPanelTask = app.task;
          this.scheduleDubPanelState();
        } catch (error) {
          console.warn('[math-lesson-reviewer] dub panel mount failed:', error);
        }
      },

      teardownDubPanel() {
        const task = this.dubPanelTask;
        const mitt = this.ensureHeaderMitt();
        if (mitt && this._dubPanelMittHandler) {
          mitt.off('ai-lesson-dub-panel', this._dubPanelMittHandler);
        }
        this._dubPanelMittHandler = null;
        this.dubPanelTask = null;
        this.dubPanelId = '';
        const vm = task && task.vueItem;
        if (!vm) return;
        try {
          if (vm.$ && vm.$.appContext && vm.$.appContext.app && typeof vm.$.appContext.app.unmount === 'function') {
            vm.$.appContext.app.unmount();
          } else if (typeof vm.$destroy === 'function') {
            vm.$destroy();
          }
        } catch (error) {
          /* 忽略 */
        }
      },

      handleDubPanelMessage(message) {
        if (!message || message.source !== 'panel' || message.panelId !== this.dubPanelId) return;
        const cueOf = (id) => this.scriptCues.filter((cue) => cue.id === id)[0];
        switch (message.type) {
          case 'ready':
            this.sendDubPanelState();
            /* 面板关闭时不拉取账号克隆音色：该接口需要登录，
               分享页（isShare=true）匿名访问不应因此弹出登录框。 */
            if (this.dub.open) this.loadMiniMaxVoices(false);
            break;
          case 'close':
            this.dub.open = false;
            this.scheduleDubPanelState();
            break;
          case 'toggle-price':
            this.dub.priceOpen = !this.dub.priceOpen;
            this.scheduleDubPanelState();
            break;
          case 'voice-filter':
            this.dub.voiceFilter = message.value || 'all';
            this.onVoiceFilterChange();
            break;
          case 'set-voice':
            this.dub.voice = message.value || this.dub.voice;
            this.scheduleDubPanelState();
            break;
          case 'cue-text': {
            const cue = cueOf(message.cueId);
            if (!cue) break;
            cue.text = String(message.text == null ? '' : message.text);
            this.dub.subtitleDirty = true;
            this.dub.subtitleSynced = false;
            this.dub.hint = '字幕已修改：点「同步到动画」会把最新字幕和当前音频送进动画；改动较大时请重新生成该句配音。';
            this.scheduleDubPanelState();
            break;
          }
          case 'cue-audio-file':
            this.applyCueAudioFile(message.cueId, message.file);
            break;
          case 'generate-cue': {
            const cue = cueOf(message.cueId);
            if (cue) this.generateCue(cue);
            break;
          }
          case 'start-dubbing':
            this.startDubbing({ auto: !!message.auto });
            break;
          case 'cancel-dubbing':
            this.cancelDubbing();
            break;
          case 'apply-narration':
            this.applyNarration(!!message.notify);
            break;
          case 'replay':
            this.replayAnimation();
            break;
          case 'remove-audio':
            this.removeCueAudioById(message.cueId);
            break;
          case 'save-subtitle':
            this.saveSubtitleToRecord();
            break;
          case 'save-package':
            this.saveNarrationPackage(message.blob);
            break;
          case 'pause-preview':
            this.pausePlaybackForCuePreview();
            break;
          case 'load-voices':
            this.loadMiniMaxVoices(true);
            break;
          default:
            break;
        }
      },

      applyCueAudioFile(cueId, file) {
        if (!cueId || !file) return;
        const cue = this.scriptCues.filter((item) => item.id === cueId)[0];
        if (!cue) return;
        this.dub.pendingCueId = cueId;
        const fileName = file.name || '本地录音';
        this.readFileAsDataUrl(file).then((url) => {
          return this.measureAudioMeta(url).then((meta) => {
            const nextAudio = Object.assign({}, this.dub.audio);
            nextAudio[cueId] = Object.assign({
              url: url,
              source: 'local',
              fileName: fileName,
              format: (fileName.split('.').pop() || 'm4a').toLowerCase(),
              mime: file.type || ''
            }, meta);
            this.dub.audio = nextAudio;
            this.dub.status = Object.assign({}, this.dub.status, { [cueId]: 'done' });
            this.dub.pendingCueId = '';
            this.dub.hint = '已选择本地录音《' + fileName + '》；点「同步到动画」后按录音时长重排。';
            this.queueNarration();
            this.scheduleDubPanelState();
          });
        }).catch((error) => {
          this.dub.pendingCueId = '';
          this.dub.hint = '读取本地录音失败：' + ((error && error.message) || error);
          this.scheduleDubPanelState();
        });
      },

      readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('文件读取失败'));
          reader.readAsDataURL(file);
        });
      },

      measureAudioDuration(url) {
        return new Promise((resolve) => {
          const audio = new Audio();
          let settled = false;
          const finish = (value) => {
            if (settled) return;
            settled = true;
            resolve(Number(value) || 0);
          };
          const timer = setTimeout(() => finish(0), 5000);
          audio.preload = 'metadata';
          audio.onloadedmetadata = () => {
            clearTimeout(timer);
            finish(audio.duration);
          };
          audio.onerror = () => {
            clearTimeout(timer);
            finish(0);
          };
          audio.src = url;
        });
      },

      removeCueAudioById(cueId) {
        if (!cueId) return;
        const nextAudio = Object.assign({}, this.dub.audio);
        delete nextAudio[cueId];
        this.dub.audio = nextAudio;
        const nextStatus = Object.assign({}, this.dub.status);
        delete nextStatus[cueId];
        this.dub.status = nextStatus;
        this.dub.hint = '已删除该句配音；动画会按字幕时长占位，可重新生成。';
        this.queueNarration();
        this.scheduleDubPanelState();
      },

      scheduleDubPanelState() {
        if (!this.dubPanelId) return;
        if (this._dubPanelStateTimer) clearTimeout(this._dubPanelStateTimer);
        this._dubPanelStateTimer = setTimeout(() => {
          this._dubPanelStateTimer = null;
          this.sendDubPanelState();
        }, 40);
      },

      openDubAudioImport() {
        if (!this.scriptCues.length) return;
        this.dub.open = true;
        this.scheduleDubPanelState();
        const mitt = this.ensureHeaderMitt();
        if (!mitt || !this.dubPanelId) return;
        mitt.emit('ai-lesson-dub-panel', {
          source: 'parent',
          panelId: this.dubPanelId,
          type: 'import-audio'
        });
      },

      sendDubPanelState() {
        if (!this.dubPanelId) return;
        const mitt = this.ensureHeaderMitt();
        if (!mitt) return;
        mitt.emit('ai-lesson-dub-panel', {
          source: 'parent',
          panelId: this.dubPanelId,
          type: 'state',
          state: this.dubPanelState
        });
      },

      /* ---- 右上角操作 + 提示区：外链组件挂载与消息桥 ---- */
      unmountHeaderTask(task) {
        const vm = task && task.vueItem;
        if (!vm) return;
        try {
          if (vm.$ && vm.$.appContext && vm.$.appContext.app && typeof vm.$.appContext.app.unmount === 'function') {
            vm.$.appContext.app.unmount();
          } else if (typeof vm.$destroy === 'function') {
            vm.$destroy();
          }
        } catch (error) {
          /* 忽略 */
        }
      },

      ensureHeaderMitt() {
        const cpu = typeof window !== 'undefined' ? window.webCpu : null;
        if (!cpu) return null;
        if (!cpu.mitt && typeof window.mitt === 'function') {
          cpu.mitt = new window.mitt();
        }
        return cpu.mitt || null;
      },

      mountHeader() {
        if (this.headerTask) return;
        const host = this.$refs.headerHost;
        if (!host) return;
        const cpu = typeof window !== 'undefined' ? window.webCpu : null;
        if (!cpu || typeof cpu.updateView !== 'function') return;
        const mitt = this.ensureHeaderMitt();
        if (!mitt) return;
        this.headerPanelId = 'ai-lesson-header-' + (this._uid || Math.random().toString(36).slice(2));
        this._headerMittHandler = (message) => this.handleHeaderMessage(message);
        mitt.on('ai-lesson-reviewer-header', this._headerMittHandler);
        const app = {
          className: 'ElementVueItem',
          task: {
            template: '/bucket/apps/micro-lesson/ai-lesson-reviewer-header.vue?v=20261221a',
            data: { panelId: this.headerPanelId },
            style: { width: '100%', height: '100%' }
          }
        };
        try {
          cpu.updateView(host, app);
          this.headerTask = app.task;
          this.scheduleHeaderState();
        } catch (error) {
          console.warn('[math-lesson-reviewer] header mount failed:', error);
        }
      },

      teardownHeader() {
        const task = this.headerTask;
        const mitt = this.ensureHeaderMitt();
        if (mitt && this._headerMittHandler) {
          mitt.off('ai-lesson-reviewer-header', this._headerMittHandler);
        }
        this._headerMittHandler = null;
        this.headerTask = null;
        this.headerPanelId = '';
        this.unmountHeaderTask(task);
      },

      handleHeaderMessage(message) {
        if (!message || message.source !== 'header' || message.panelId !== this.headerPanelId) return;
        switch (message.type) {
          case 'ready':
            this.sendHeaderState();
            break;
          case 'open-errors':
            this.openErrorDialog();
            break;
          case 'jump-to':
            this.jumpToCommand(message.command);
            break;
          case 'toggle-dub':
            this.toggleDub();
            break;
          case 'import-audio':
            this.openDubAudioImport();
            break;
          case 'screenshot':
            this.takeScreenshot();
            break;
          case 'start-recording':
            this.startRecording();
            break;
          case 'stop-recording':
            this.stopRecording();
            break;
          case 'height': {
            const host = this.$refs.headerHost;
            if (host) host.style.height = Math.max(48, Math.ceil(Number(message.height) || 0)) + 'px';
            break;
          }
          default:
            break;
        }
      },

      scheduleHeaderState() {
        if (!this.headerPanelId) return;
        if (this._headerStateTimer) clearTimeout(this._headerStateTimer);
        this._headerStateTimer = setTimeout(() => {
          this._headerStateTimer = null;
          this.sendHeaderState();
        }, 40);
      },

      sendHeaderState() {
        if (!this.headerPanelId) return;
        const mitt = this.ensureHeaderMitt();
        if (!mitt) return;
        mitt.emit('ai-lesson-reviewer-header', {
          source: 'parent',
          panelId: this.headerPanelId,
          type: 'state',
          state: this.headerState
        });
      },

      /* ====================================================================
       * 配音：读 ml-script 字幕块 → deepseekToolApi("text_to_speech") → 注入 iframe
       * --------------------------------------------------------------------
       * 动画页只负责「按字幕时间轴播放音频」，音频由本组件生成后
       * postMessage 进去；这样录制视频时 iframe 里的 <audio> 能被一起采集。
       * ================================================================== */
      /**
       * 解析动画里 id 为 ml-script 的字幕脚本块，每行一条：
       *   C|5.6|今天，我们用三分钟看懂一个每天都在发生的事。
       *   S|开场|1|5
       * C 行秒数累加得到 start / end，S 行用 1 基句号引用 C 行。
       * 注意：这里不能出现真正的 script 结束标签，否则 HTML 解析器会提前截断。
       */
      parseScriptBlock(code) {
        const text = typeof code === 'string' ? code : '';
        const match = text.match(/<script[^>]*id=['"]ml-script['"][^>]*>([\s\S]*?)<\/script>/i);
        if (!match) return null;

        const cues = [];
        const scenes = [];
        let cursor = 0;
        const rows = String(match[1] || '').split(/\r?\n/);
        for (let i = 0; i < rows.length; i += 1) {
          const line = rows[i].trim();
          if (!line) continue;
          const parts = line.split('|');
          if (parts[0] === 'C') {
            const sec = parseFloat(parts[1]);
            const cueText = (parts[2] || '').trim();
            if (!(sec > 0) || !cueText) continue;
            const start = cursor;
            cursor = Math.round((cursor + sec) * 100) / 100;
            cues.push({
              id: 'c' + (cues.length + 1),
              text: cueText,
              sec: sec,
              start: start,
              end: cursor
            });
          } else if (parts[0] === 'S') {
            scenes.push({
              title: (parts[1] || '').trim(),
              from: parseInt(parts[2], 10) || 1,
              to: parseInt(parts[3], 10) || 0
            });
          }
        }
        if (!cues.length) return null;

        scenes.forEach((scene) => {
          scene.from = Math.max(1, Math.min(cues.length, scene.from));
          scene.to = Math.max(scene.from, Math.min(cues.length, scene.to || cues.length));
          scene.start = cues[scene.from - 1].start;
          scene.end = cues[scene.to - 1].end;
        });

        return { cues: cues, scenes: scenes, total: cursor };
      },

      /**
       * 同步字幕脚本：字幕文本或时长变了就丢弃旧配音，避免音画错位。
       */
      syncScript() {
        const block = this.parseScriptBlock(this.accountData && this.accountData.code);
        const signature = block
          ? block.cues.map((cue) => cue.text + '|' + cue.sec).join('~')
          : '';
        if (signature !== this.dub.codeHash) {
          this.autoDubPromptVisible = false;
          /* 换结果时先取消上一份字幕的并发配音，避免旧音频写进新结果 */
          if (this.dub.busy) {
            this.dub.cancelled = true;
            this.dub.busy = false;
          }
          this.autoDub.visible = false;
          /* 切版本前把当前配音留在内存，切回来不重复生成、也不重复扣费 */
          if (this.dub.codeHash && this.dubDoneCount && this.dubAudioCache) {
            this.dubAudioCache.set(this.dub.codeHash, {
              audio: Object.assign({}, this.dub.audio),
              status: Object.assign({}, this.dub.status),
              voice: this.dub.voice
            });
          }
          this.dub.codeHash = signature;
          this.dub.fallback = false;
          const cached = signature && this.dubAudioCache
            ? this.dubAudioCache.get(signature)
            : null;
          if (cached) {
            this.dub.audio = Object.assign({}, cached.audio || {});
            this.dub.status = Object.assign({}, cached.status || {});
            if (cached.voice) this.dub.voice = cached.voice;
            this.dub.progressText = '';
            this.dub.acked = false;
            this.stopDubPreview();
            this.$nextTick(() => {
              if (this.iframeReady && this.dubDoneCount) this.queueNarration();
            });
          } else {
            this.dub.audio = {};
            this.dub.status = {};
            this.dub.progressText = '';
            this.dub.acked = false;
            this.stopDubPreview();
          }
        }
        this.scriptCues = block ? block.cues : [];
        this.scriptScenes = block ? block.scenes : [];
        this.scriptTotal = block ? block.total : 0;
        this.dub.hint = this.buildDubHint(block);

        if (this.autoDubStartTimer) clearTimeout(this.autoDubStartTimer);
        if (this.scriptCues.length) {
          this.autoDubStartTimer = setTimeout(() => {
            this.autoDubStartTimer = null;
            this.maybeAutoDub();
          }, 500);
        }
        return block;
      },

      buildDubHint(block) {
        if (!block) {
          return '这段动画没有 ml-script 字幕块，暂时不能配音。生成提示词里要求页面带字幕脚本块。';
        }
        if (this.dubDoneCount) {
          if (this.dub.fallback) {
            return '已生成 ' + this.dubDoneCount + ' 句配音；当前动画页没有接入 narration 消息，预览器已兜底播放，录制同样会带上人声。';
          }
          return '配音已按每句实际时长重排时间轴：句尾留白、画面收束减速，成片不会截断人声；刷新或重新生成后需要再配一次。';
        }
        return '一键配音会为每句字幕调用一次 deepseek 语音合成接口（共 ' + block.cues.length + ' 次），合成后按音频长度自动重排时间轴。';
      },

      setDubHint(text) {
        this.dub.hint = text;
      },

      onVoiceFilterChange() {
        const list = this.filteredVoices;
        if (!list.length) {
          this.dub.voiceFilter = 'all';
          this.setDubHint('当前没有克隆音色，已切换到全部音色。');
          return;
        }
        if (!list.some((voice) => voice.value === this.dub.voice)) {
          this.dub.voice = list[0].value;
        }
      },

      toggleDub() {
        this.dub.open = !this.dub.open;
        if (this.dub.open) this.loadMiniMaxVoices(true);
      },

      /**
       * 一键配音：两路并发，连续两次都失败就停，避免把几十句全打一遍。
       */
      async startDubbing(options) {
        const auto = !!(options && options.auto === true);
        if (this.dub.busy) return;
        if (!this.scriptCues.length) {
          this.setDubHint('没有可配音的字幕。');
          return;
        }
        let queue = this.scriptCues.filter((cue) => !this.dub.audio[cue.id]);
        if (!queue.length) queue = this.scriptCues.slice();

        const runHash = this.dub.codeHash;
        const total = queue.length;
        let done = 0;
        let failed = 0;
        this.dub.busy = true;
        this.dub.cancelled = false;
        this.dub.fallback = false;
        this.dub.progressText = '0 / ' + total;
        this.setDubHint(auto ? '正在自动配音，逐句生成并同步到动画…' : '正在调用语音合成接口…');
        if (auto) this.beginAutoDub(total);

        const worker = async () => {
          while (queue.length) {
            if (this.dub.cancelled || (runHash && this.dub.codeHash !== runHash)) return;
            if (done >= 2 && failed === done) {
              this.dub.cancelled = true;
              return;
            }
            const cue = queue.shift();
            const ok = await this.generateCue(cue, runHash);
            if (!ok) failed += 1;
            done += 1;
            this.dub.progressText = done + ' / ' + total;
            if (auto) this.updateAutoDub(done, total);
          }
        };

        await Promise.all([worker(), worker()]);
        if (runHash && this.dub.codeHash !== runHash) return;
        this.dub.busy = false;
        this.queueNarration();

        if (auto) {
          if (this.dub.cancelled) {
            this.finishAutoDub('error', '自动配音已停止', '已生成 ' + this.dubDoneCount + ' / ' + this.scriptCues.length + ' 句，可打开配音面板继续。');
          } else if (failed) {
            this.finishAutoDub('error', '自动配音有 ' + failed + ' 句失败', '已生成 ' + this.dubDoneCount + ' 句；点重试或打开配音面板逐句处理。');
          } else {
            this.finishAutoDub('done', '自动配音完成', '共 ' + this.scriptCues.length + ' 句，已自动同步到动画。');
          }
        }

        if (this.dub.cancelled) {
          this.setDubHint(failed >= 2 && failed === done
            ? '接口连续失败，已停止：' + (this.dub.lastError || '检查服务端 TTS 地址与密钥')
            : '已停止，已经生成的配音仍然可用。');
        } else if (failed) {
          this.setDubHint('有 ' + failed + ' 句失败（' + (this.dub.lastError || '未知原因') + '），可以单句重试。');
        } else {
          this.setDubHint('配音已就绪，时间轴已按音频长度重排；点「从头播放」听听效果，录制时会带上人声。');
        }
      },

      beginAutoDub(total) {
        if (this.autoDubHideTimer) {
          clearTimeout(this.autoDubHideTimer);
          this.autoDubHideTimer = null;
        }
        this.autoDub.visible = true;
        this.autoDub.state = 'running';
        this.autoDub.title = '正在自动配音';
        this.autoDub.message = this.selectedVoiceLabel + '，逐句生成并自动同步到动画…';
        this.autoDub.done = 0;
        this.autoDub.total = total;
        this.autoDub.percent = 0;
      },

      updateAutoDub(done, total) {
        this.autoDub.done = done;
        this.autoDub.total = total;
        this.autoDub.percent = total ? Math.round((done / total) * 100) : 0;
      },

      finishAutoDub(state, title, message) {
        this.autoDub.state = state;
        this.autoDub.title = title;
        this.autoDub.message = message;
        if (state === 'done') {
          this.autoDub.done = this.autoDub.total;
          this.autoDub.percent = 100;
          if (this.autoDubHideTimer) clearTimeout(this.autoDubHideTimer);
          this.autoDubHideTimer = setTimeout(() => {
            this.autoDub.visible = false;
            this.autoDubHideTimer = null;
          }, 5200);
        }
      },

      hideAutoDub() {
        this.autoDub.visible = false;
        if (this.autoDubHideTimer) {
          clearTimeout(this.autoDubHideTimer);
          this.autoDubHideTimer = null;
        }
      },

      retryAutoDub() {
        if (this.dub.busy || !this.scriptCues.length) return;
        this.startDubbing({ auto: true });
      },

      /**
       * 新结果生成后自动用男声配音：
       * - 只在当前结果尚未生成任何配音时触发，已配音绝不重复扣费；
       * - 同一份字幕（codeHash）只自动触发一次；
       * - 自动触发前把音色切到 Tide 男声。
       */
      maybeAutoDub() {
        /* 默认不自动弹出配音确认对话框；需要配音时从「配音&字幕」手动生成。 */
        if (!this.autoDubPromptEnabled) return;
        if (!this.scriptCues.length || !this.dub.codeHash) return;
        if (this._attachmentLoading) return;
        if (this.autoDubSignature === this.dub.codeHash) return;
        /* 用户已经先开始录制时不再插入自动配音，避免录制中重排时间轴 */
        if (this.isRecording || this.recordingBusy) return;
        this.autoDubSignature = this.dub.codeHash;
        if (this.dub.busy) return;
        if (this.dubDoneCount > 0) return;
        if (this.autoDubDeclinedHashes && this.autoDubDeclinedHashes.has(this.dub.codeHash)) return;
        this.dub.voice = this.miniMaxEnabled ? 'mm:female-chengshu' : 'tide';
        /* 先询问用户是否允许配音，并展示预计积分；确认后才真正调用 TTS */
        this.autoDubPromptVisible = true;
      },

      confirmAutoDub() {
        if (!this.autoDubPromptVisible) return;
        this.autoDubPromptVisible = false;
        if (!this.scriptCues.length || this.dubDoneCount > 0) return;
        this.startDubbing({ auto: true });
      },

      declineAutoDub() {
        this.autoDubPromptVisible = false;
        if (this.dub.codeHash && this.autoDubDeclinedHashes) {
          this.autoDubDeclinedHashes.add(this.dub.codeHash);
        }
      },

      cancelDubbing() {
        this.dub.cancelled = true;
        this.dub.progressText = '';
      },

      async generateCue(cue, runHash) {
        if (!cue) return false;
        if (this.dub.status[cue.id] === 'loading') return false;
        const activeHash = runHash || this.dub.codeHash;
        this.dub.status = Object.assign({}, this.dub.status, { [cue.id]: 'loading' });
        try {
          const audio = await this.requestVoice(cue);
          if (activeHash && this.dub.codeHash !== activeHash) return false;
          this.dub.audio = Object.assign({}, this.dub.audio, { [cue.id]: audio });
          this.dub.status = Object.assign({}, this.dub.status, { [cue.id]: 'done' });
          if (this.dub.codeHash && this.dubAudioCache) {
            this.dubAudioCache.set(this.dub.codeHash, {
              audio: Object.assign({}, this.dub.audio),
              status: Object.assign({}, this.dub.status),
              voice: this.dub.voice
            });
          }
          /* 单句「生成 / 重生成」不再需要手动点「同步到动画」：
             批量配音在 startDubbing 结束时统一投递，这里只处理单句。 */
          if (!runHash) {
            this.queueNarration();
            this.setDubHint('已生成 1 句配音，正在同步到动画…');
          }
          return true;
        } catch (error) {
          this.dub.status = Object.assign({}, this.dub.status, { [cue.id]: 'error' });
          const index = this.scriptCues.indexOf(cue);
          const reason = (error && error.message) || '未知错误';
          this.dub.lastError = reason;
          this.setDubHint('第 ' + (index + 1) + ' 句配音失败：' + reason);
          return false;
        }
      },

      /**
       * 调项目的语音合成：deepseek 平台在 toolPlatforms.js 里注册了
       * text_to_speech（POST /v1/tools/tts，返回 audio/wav），走工具 API 中转，
       * 前端不接触地址与密钥。单句一次请求，返回 data:audio/wav URL。
       */
      requestVoice(cue) {
        if (this.isMiniMaxVoice && this.miniMaxEnabled) {
          return this.requestMiniMaxVoice(cue);
        }
        return this.requestDeepseekVoice(cue);
      },

      requestMiniMaxVoice(cue) {
        return new Promise((resolve, reject) => {
          const api = typeof window !== 'undefined'
            ? (window.miniMaxVoice || window.aigcInterface)
            : null;
          const fn = api && (typeof api.tts === 'function'
            ? api.tts
            : (typeof api.miniMaxVoiceTts === 'function' ? api.miniMaxVoiceTts : null));
          if (!fn) {
            reject(new Error('未加载 MiniMax 配音接口'));
            return;
          }

          let settled = false;
          let timer = null;
          const finish = (error, data) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            if (error) reject(error);
            else resolve(data);
          };
          timer = setTimeout(() => finish(new Error('MiniMax 语音合成超时')), 120000);

          let recordId = '';
          try {
            recordId = (window.WebTool && WebTool.urlQuery(location.href, 'dataId')) || '';
          } catch (e) { }

          const value = String(this.dub.voice || '');
          const voiceId = value.indexOf('mm:') === 0 ? value.slice(3) : value;
          const payload = {
            text: cue.text,
            voiceId: voiceId,
            format: 'mp3',
            model: this.miniMaxModel
          };
          if (recordId) payload.recordId = recordId;

          try {
            Promise.resolve(fn.call(api, payload)).then((data) => {
              const url = this.normalizeVoicePayload(data);
              if (!url) {
                finish(new Error('MiniMax 没有返回音频'));
                return;
              }
              this.applyUsageRate(data);
              this.measureAudioMeta(url).then((meta) => {
                finish(null, Object.assign({ url: url }, meta));
              });
            }, (error) => {
              finish(new Error(
                error && (error.message || error.code) ? (error.message || error.code) : 'MiniMax 语音合成失败'
              ));
            });
          } catch (error) {
            finish(error);
          }
        });
      },

      requestDeepseekVoice(cue) {
        return new Promise((resolve, reject) => {
          const api = typeof window !== 'undefined' ? window.aigcInterface : null;
          if (!api || typeof api.deepseekToolApi !== 'function') {
            reject(new Error('未找到 aigcInterface.deepseekToolApi'));
            return;
          }

          let settled = false;
          let timer = null;
          const finish = (error, data) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            if (error) reject(error);
            else resolve(data);
          };
          timer = setTimeout(() => finish(new Error('语音合成超时')), 90000);

          // 当前作品记录 id（URL 上的 dataId），工具调用记录会挂到这条作品下。
          let recordId = '';
          try {
            recordId = (window.WebTool && WebTool.urlQuery(location.href, 'dataId')) || '';
          } catch (e) { }

          try {
            api.deepseekToolApi(
              'text_to_speech',
              {
                text: cue.text,
                voice_id: this.dub.voice,
                format: this.dub.format || 'wav'
              },
              { recordId: recordId },
              (data) => {
                const url = this.normalizeVoicePayload(data);
                if (!url) {
                  finish(new Error('接口没有返回音频'));
                  return;
                }
                this.applyUsageRate(data);
                // 顺手量一下真实时长，动画页拿到后可以立刻重排，不必再等 loadedmetadata
                this.measureAudioMeta(url).then((meta) => {
                  finish(null, Object.assign({ url: url }, meta));
                });
              },
              (error) => {
                finish(new Error(
                  typeof error === 'string'
                    ? error
                    : (error && error.message) || '语音合成失败'
                ));
              }
            );
          } catch (error) {
            finish(error);
          }
        });
      },

      /**
       * 量音频真实时长；读不到就返回 0，动画页会退回自己读 loadedmetadata。
       */
    getAudioMetaContext() {
      if (this._audioMetaContext) return this._audioMetaContext;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try {
        this._audioMetaContext = new Ctx();
      } catch (error) {
        this._audioMetaContext = null;
      }
      return this._audioMetaContext;
    },

    /**
     * 解码 TTS 音频，测量真实语音区间：
     * leadTrim / tailTrim / speechDuration。
     * 用 20ms 帧 RMS 判断静音，首尾各留 40/60ms 余量，避免裁掉字头字尾。
     */
    measureAudioMeta(url) {
      const source = String(url || "");
      if (!source) {
        return Promise.resolve({
          duration: 0,
          leadTrim: 0,
          tailTrim: 0,
          speechDuration: 0,
        });
      }
      if (!this._audioMetaCache) this._audioMetaCache = new Map();
      if (this._audioMetaCache.has(source)) {
        return Promise.resolve(
          Object.assign({}, this._audioMetaCache.get(source))
        );
      }
      return new Promise((resolve) => {
        let settled = false;
        const fallback = {
          duration: 0,
          leadTrim: 0,
          tailTrim: 0,
          speechDuration: 0,
        };
        const done = (meta) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const value = Object.assign({}, fallback, meta || {});
          this._audioMetaCache.set(source, value);
          resolve(Object.assign({}, value));
        };
        const timer = setTimeout(() => done(fallback), 3000);
        const context = this.getAudioMetaContext();
        if (
          !context ||
          typeof fetch !== "function" ||
          typeof context.decodeAudioData !== "function"
        ) {
          done(fallback);
          return;
        }
        try {
          fetch(source)
            .then((response) => {
              if (!response || typeof response.arrayBuffer !== "function")
                return null;
              return response.arrayBuffer();
            })
            .then((buffer) => {
              if (!buffer) {
                done(fallback);
                return;
              }
              context.decodeAudioData(
                buffer.slice(0),
                (audioBuffer) => {
                  const duration = Number(audioBuffer.duration) || 0;
                  const channel = audioBuffer.getChannelData(0);
                  const frame = Math.max(
                    1,
                    Math.floor(audioBuffer.sampleRate * 0.02)
                  );
                  let firstFrame = -1;
                  let lastFrame = -1;
                  for (
                    let offset = 0;
                    offset < channel.length;
                    offset += frame
                  ) {
                    const end = Math.min(channel.length, offset + frame);
                    let sum = 0;
                    for (let i = offset; i < end; i += 1)
                      sum += channel[i] * channel[i];
                    const rms = Math.sqrt(sum / Math.max(1, end - offset));
                    if (rms > 0.006) {
                      if (firstFrame < 0) firstFrame = offset;
                      lastFrame = offset;
                    }
                  }
                  if (firstFrame < 0 || duration <= 0) {
                    done({
                      duration: duration,
                      leadTrim: 0,
                      tailTrim: 0,
                      speechDuration: duration,
                    });
                    return;
                  }
                  const firstTime = firstFrame / audioBuffer.sampleRate;
                  const lastTime = Math.min(
                    duration,
                    (lastFrame + frame) / audioBuffer.sampleRate
                  );
                  const speechStart = Math.max(0, firstTime - 0.04);
                  const speechEnd = Math.min(duration, lastTime + 0.06);
                  const speechDuration = Math.max(0.2, speechEnd - speechStart);
                  done({
                    duration: duration,
                    leadTrim: speechStart,
                    tailTrim: Math.max(0, duration - speechEnd),
                    speechDuration: speechDuration,
                  });
                },
                () => done(fallback)
              );
            })
            .catch(() => done(fallback));
        } catch (error) {
          done(fallback);
        }
      });
    },

      measureAudioDuration(url) {
        return new Promise((resolve) => {
          let settled = false;
          const done = (value) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(value);
          };
          const timer = setTimeout(() => done(0), 1200);
          try {
            const probe = new Audio();
            probe.preload = 'metadata';
            probe.addEventListener('loadedmetadata', () => {
              const value = probe.duration;
              done(isFinite(value) && value > 0 ? value : 0);
            });
            probe.addEventListener('error', () => done(0));
            probe.src = url;
          } catch (error) {
            done(0);
          }
        });
      },

      /**
       * 兼容 data URL / 远程地址 / 裸 base64 三种返回形态。
       */
      normalizeVoicePayload(data) {
        let candidate = data && (data.audio || data.result || data.data || data.url);
        if (candidate && typeof candidate === 'object') {
          candidate = candidate.audio || candidate.url || candidate.result || '';
        }
        if (typeof candidate !== 'string') return '';
        candidate = candidate.trim();
        if (!candidate) return '';
        if (candidate.indexOf('data:audio/') === 0) return candidate;
        if (/^https?:\/\//i.test(candidate)) return candidate;
        const base64 = candidate.replace(/\s/g, '');
        if (base64.length > 200 && /^[A-Za-z0-9+/=]+$/.test(base64)) {
          return 'data:audio/mpeg;base64,' + base64;
        }
        return '';
      },

      /**
       * 把已生成的配音投进动画页；iframe 刚重建时监听器可能还没挂上，
       * 因此没收到 narration-ack 就重投，最多 8 次。
       */
      queueNarration() {
        if (this.dubRetryTimer) {
          clearTimeout(this.dubRetryTimer);
          this.dubRetryTimer = null;
        }
        this.dub.acked = false;
        this.dub.fallback = false;
        this.postNarration(0);
      },

    buildNarrationTimeline(cues) {
      const TAIL = 0.08;
      const GAP = 0.04;
      const MIN_SLOT = 1.2;
      const END_PAD = 0.6;
      const list = Array.isArray(cues) ? cues : [];
      const rows = [];
      let cursor = 0;
      for (let i = 0; i < list.length; i += 1) {
        const cue = list[i] || {};
        const audio = this.dub.audio[cue.id] || {};
        const duration = Number(audio.duration) || 0;
        const leadTrim = Math.max(0, Number(audio.leadTrim) || 0);
        const tailTrim = Math.max(0, Number(audio.tailTrim) || 0);
        let speechDuration = Number(audio.speechDuration) || 0;
        if (!(speechDuration > 0)) {
          speechDuration = Math.max(0.2, duration - leadTrim - tailTrim);
        }
        if (!(speechDuration > 0)) {
          speechDuration = Math.max(1.2, Math.min(Number(cue.sec) || 2, 3));
        }
        const slot = Math.max(speechDuration + TAIL, MIN_SLOT);
        const ns = Math.round(cursor * 1000) / 1000;
        const ne = Math.round((cursor + slot) * 1000) / 1000;
        const speechEnd = Math.round((ns + speechDuration) * 1000) / 1000;
        rows.push(
          Object.assign({}, cue, {
            index: i,
            order: i + 1,
            ns: ns,
            ne: ne,
            audioStart: ns,
            speechEnd: speechEnd,
            speechDuration: Math.round(speechDuration * 1000) / 1000,
            leadTrim: Math.round(leadTrim * 1000) / 1000,
            tailTrim: Math.round(tailTrim * 1000) / 1000,
            duration: Math.round(duration * 1000) / 1000,
            url: audio.url || "",
            timelineVersion: 2,
          })
        );
        cursor = ne + GAP;
      }
      const total = rows.length
        ? Math.round((rows[rows.length - 1].ne + END_PAD) * 1000) / 1000
        : 0;
      return { version: 2, total: total, cues: rows };
    },

    postNarration(attempt) {
      const frame = this.$refs.previewIframe;
      if (frame && frame.contentWindow) {
        const timeline = this.buildNarrationTimeline(this.scriptCues);
        try {
          frame.contentWindow.postMessage(
            {
              __microLesson: "narration",
              timelineVersion: 2,
              cues: timeline.cues,
              total: timeline.total,
              /* 旧页面仍可用 retime 自行重排；新页面直接采用 ns / ne。 */
              retime: {
                gap: 0.04,
                tail: 0.08,
                minSlot: 1.2,
                minRatio: 0.9,
                maxRatio: 1.8,
                crossfade: 0.1,
                lead: 0.03,
              },
            },
            "*"
          );
        } catch (error) {
          /* 忽略 */
        }
      }
      if (attempt >= 8) return;
      this.dubRetryTimer = setTimeout(() => {
        this.dubRetryTimer = null;
        if (this.dub.acked) return;
        this.postNarration(attempt + 1);
      }, 700);
    },

    async loadSubtitlePermission() {
      this.dub.subtitlePermission = "checking";
      try {
        const token = localStorage.getItem("transweb-token") || "";
        const folderName = localStorage.getItem("folderName") || "";
        if (!token || !folderName) {
          this.dub.subtitlePermission = "denied";
          return;
        }
        const recordId = this.getCurrentRecordId();
        const api = typeof window !== "undefined" ? window.aigcInterface : null;
        if (!recordId || !api || typeof api.getDataItem !== "function") {
          this.dub.subtitlePermission = "denied";
          return;
        }
        await new Promise((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve();
          };
          const timer = setTimeout(() => {
            this.dub.subtitlePermission = "denied";
            done();
          }, 8000);
          try {
            api.getDataItem(
              recordId,
              (result, record) => {
                const owner = String((record && record.folderName) || "");
                this.dub.subtitlePermission =
                  owner && owner === String(folderName) ? "allowed" : "denied";
                done();
              },
              () => {
                this.dub.subtitlePermission = "denied";
                done();
              }
            );
          } catch (error) {
            this.dub.subtitlePermission = "denied";
            done();
          }
        });
      } catch (error) {
        this.dub.subtitlePermission = "denied";
      }
    },

    /**
     * 把当前 scriptCues 的文本写回 accountData.code 的 ml-script C 行。
     * 只改 C 行文本，保留时间、S 行、脚本其他内容和 HTML 结构。
     */
    buildSubtitleCode() {
      const raw = Array.isArray(this.accountData && this.accountData.code)
        ? this.accountData.code.join("\n")
        : String((this.accountData && this.accountData.code) || "");
      if (!raw)
        return { code: raw, changed: false, error: "当前作品没有 HTML 代码。" };
      const match = raw.match(
        /(<script\b[^>]*\bid\s*=\s*['"]ml-script['"][^>]*>)([\s\S]*?)(<\/script>)/i
      );
      if (!match)
        return {
          code: raw,
          changed: false,
          error: "当前代码里没有 ml-script 字幕块。",
        };
      let cueIndex = 0;
      let changed = false;
      const body = match[2]
        .split("\n")
        .map((line) => {
          const cueMatch = line.match(/^(\s*C\|)([^|\r\n]*)(\|)(.*)$/);
          if (!cueMatch) return line;
          const cue = this.scriptCues[cueIndex];
          cueIndex += 1;
          if (!cue) return line;
          const text = String(
            cue.text === undefined || cue.text === null ? "" : cue.text
          )
            .replace(/\|/g, "｜")
            .replace(/\r?\n/g, " ");
          const next = cueMatch[1] + cueMatch[2] + cueMatch[3] + text;
          if (next !== line) changed = true;
          return next;
        })
        .join("\n");
      const code =
        raw.slice(0, match.index) +
        match[1] +
        body +
        match[3] +
        raw.slice(match.index + match[0].length);
      return { code: code, changed: changed, count: cueIndex };
    },

    getCurrentRecordId() {
      try {
        const api = typeof window !== "undefined" ? window.aigcInterface : null;
        if (api && typeof api.getCurrentRecordId === "function") {
          const id = api.getCurrentRecordId();
          if (id) return String(id);
        }
      } catch (error) {
        /* 忽略 */
      }
      try {
        if (
          typeof WebTool !== "undefined" &&
          WebTool &&
          typeof WebTool.urlQuery === "function"
        ) {
          return String(
            WebTool.urlQuery(location.href, "dataId") ||
              WebTool.urlQuery(location.href, "recordId") ||
              ""
          );
        }
      } catch (error) {
        /* 忽略 */
      }
      return "";
    },

    async saveSubtitleToRecord() {
      if (this.dub.savingSubtitles) return;
      if (this.dub.subtitlePermission !== "allowed") {
        this.setDubHint("只有当前作品记录的创建者可以同步字幕。");
        return;
      }
      if (!this.dub.subtitleSynced) {
        /* 字幕刚改过、还没同步：先自动同步到动画，再持久化。 */
        if (!this.applyNarration(false)) {
          this.setDubHint("字幕同步到动画失败，暂时不能保存。");
          return;
        }
      }
      const result = this.buildSubtitleCode();
      if (result.error) {
        this.setDubHint(result.error);
        return;
      }
      const recordId = this.getCurrentRecordId();
      if (!recordId) {
        this.setDubHint(
          "未找到当前作品记录，无法更新数据库；请从作品页重新打开。"
        );
        return;
      }
      const nextAccountData = Object.assign({}, this.accountData, {
        code: result.code,
      });
      this.dub.savingSubtitles = true;
      this.setDubHint("正在更新当前作品记录的字幕…");
      try {
        const origin =
          typeof window !== "undefined" &&
          window.webCpu &&
          window.webCpu.documentPrefix
            ? window.webCpu.documentPrefix
            : location.origin;
        const documentId = (() => {
          try {
            return typeof WebTool !== "undefined" && WebTool && WebTool.urlQuery
              ? WebTool.urlQuery(location.href, "id") || ""
              : new URLSearchParams(location.search).get("id") || "";
          } catch (error) {
            return "";
          }
        })();
        const response = await fetch(origin + "/user/updateQuestionData", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "transweb-token": localStorage.getItem("transweb-token") || "",
          },
          /* 持久化保存的是 accountData 本身：转成 JSON 字符串后写入
               questionData.result。服务端按 id + folderName 原地更新。 */
          body: JSON.stringify({
            id: recordId,
            documentId: documentId,
            result: JSON.stringify(nextAccountData),
          }),
        });
        const responseText = await response.text();
        let data = null;
        try {
          data = responseText ? JSON.parse(responseText) : null;
        } catch (error) {
          if (response.status === 404) {
            throw new Error(
              "保存接口返回 404：服务端尚未加载 /user/updateQuestionData，请重启或部署服务后重试。"
            );
          }
          throw new Error(
            "保存接口返回了非 JSON 响应（HTTP " +
              response.status +
              "），请检查服务端是否已加载新路由。"
          );
        }
        if (!data || Number(data.ret) !== 0) {
          throw new Error((data && data.message) || "数据库更新失败");
        }
        /* 先把 codeHash 推到新字幕签名：accountData.code 改变会触发
             syncScript，签名一致时不会清空已生成音频；iframe 重建后
             iframeReady watcher 会重投 narration。 */
        const newSignature = this.scriptCues
          .map(
            (cue) =>
              String(cue.text || "")
                .replace(/\|/g, "｜")
                .replace(/\r?\n/g, " ") +
              "|" +
              cue.sec
          )
          .join("~");
        this.dub.codeHash = newSignature;
        this.dub.acked = false;
        if (this.dubDoneCount && this.dubAudioCache) {
          this.dubAudioCache.set(newSignature, {
            audio: Object.assign({}, this.dub.audio),
            status: Object.assign({}, this.dub.status),
            voice: this.dub.voice,
          });
        }
        this._preserveDubOnCodeChange = true;
        this.accountData.code = result.code;
        this.$nextTick(() => {
          this._preserveDubOnCodeChange = false;
          this.dub.hint = "已更新当前作品记录的字幕。";
        });
        this.dub.subtitleDirty = false;
        this.dub.subtitleSynced = false;
        this.dub.savingSubtitles = false;
        try {
          window.dispatchEvent(
            new CustomEvent("ml-account-data-updated", {
              detail: { accountData: this.accountData, recordId: recordId },
            })
          );
        } catch (error) {
          /* 忽略 */
        }
      } catch (error) {
        this.dub.savingSubtitles = false;
        this.setDubHint(
          "同步字幕失败：" + ((error && error.message) || "请稍后重试")
        );
      }
    },

    /** 按需加载同源 JSZip；页面已加载过时直接复用 */
    loadJSZip() {
      if (typeof window !== "undefined" && typeof window.JSZip === "function") {
        return Promise.resolve(window.JSZip);
      }
      if (typeof window === "undefined") {
        return Promise.reject(new Error("当前环境不支持压缩包导出"));
      }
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

    /** 读取音频为 Blob：兼容 data URL / blob URL / 同源 HTTP 地址 */

    /**
     * 上传「字幕 + 配音」ZIP 到账号 other 目录，并把附件名写回当前记录。
     * 上传成功后再同步到动画；上传失败时仍保留本地同步。
     */
    async saveNarrationPackage(blob) {
      if (!blob) {
        this.dub.savingSubtitles = false;
        this.setDubHint("压缩包内容为空，未保存。");
        return;
      }
      if (this.dub.subtitlePermission !== "allowed") {
        this.dub.savingSubtitles = false;
        this.applyNarration(true);
        this.setDubHint("当前不是作品创建者：未保存附件，仅同步到本次动画。");
        return;
      }
      const recordId = this.getCurrentRecordId();
      if (!recordId) {
        this.dub.savingSubtitles = false;
        this.applyNarration(true);
        this.setDubHint("找不到当前作品记录：未保存附件，仅同步到本次动画。");
        return;
      }
      const token = typeof localStorage !== "undefined"
        ? localStorage.getItem("transweb-token") || ""
        : "";
      if (!token) {
        this.dub.savingSubtitles = false;
        this.applyNarration(true);
        this.setDubHint("登录状态已失效：未保存附件，仅同步到本次动画。");
        return;
      }
      this.dub.savingSubtitles = true;
      try {
        const origin = typeof location !== "undefined" ? location.origin : "";
        const isBinary =
          (typeof Blob !== "undefined" && blob instanceof Blob) ||
          (typeof ArrayBuffer !== "undefined" && blob instanceof ArrayBuffer);
        const requestUrl = origin + "/user/saveNarrationPackage" +
          (isBinary ? "?id=" + encodeURIComponent(recordId) : "");
        const response = await fetch(requestUrl, {
          method: "POST",
          headers: isBinary
            ? { "Content-Type": "application/zip", "transweb-token": token }
            : { "Content-Type": "application/json", "transweb-token": token },
          body: isBinary ? blob : JSON.stringify({ id: recordId, data: blob })
        });
        const text = await response.text();
        let result = null;
        try {
          result = JSON.parse(text);
        } catch (error) {
          if (response.status === 404) {
            throw new Error("服务端尚未加载 /user/saveNarrationPackage，请重启或部署服务。");
          }
          throw new Error("保存接口返回非 JSON 内容，请检查服务端路由。");
        }
        if (!response.ok || !result || result.ret !== 0) {
          throw new Error((result && result.message) || "保存附件失败");
        }
        const attachment = result.data && result.data.attachment;
        if (!attachment) throw new Error("服务端没有返回附件名称。");
        this.accountData.attachment = attachment;
        this.dub.audioPackageSaved = true;
        this.dub.audioPackageName = attachment;
        this.dub.audioPackageCount = this.dubDoneCount;
        this.dub.dataLoadState = "loaded";
        this.dub.dataLoadMessage =
          "已保存字幕和配音 · " + this.dubDoneCount + " 段音频。";
        this.dub.subtitleDirty = false;
        this.dub.subtitleSynced = true;
        this.dub.savingSubtitles = false;
        this.applyNarration(true);
        this.setDubHint("已保存字幕与配音附件 " + attachment + "，并同步到动画。");
      } catch (error) {
        this.dub.savingSubtitles = false;
        this.applyNarration(true);
        this.setDubHint(
          "附件保存失败：" +
            ((error && error.message) || "请稍后重试") +
            "；已仅同步到本次动画。"
        );
      }
    },

    /**
     * 打开作品时读取 questionData.attachment，下载并解压 ZIP：
     * subtitles.json 还原字幕文本，音频文件按序号 / cN / manifest 映射到 cue。
     */
    async loadNarrationAttachment() {
      if (this._attachmentLoading || this._attachmentChecked) return;
      this._attachmentLoading = true;
      this.dub.subtitlePermission = "checking";
      this.dub.dataLoading = true;
      this.dub.dataLoadState = "loading";
      this.dub.dataLoadMessage = "正在加载字幕和配音数据…";
      if (this.autoDubStartTimer) {
        clearTimeout(this.autoDubStartTimer);
        this.autoDubStartTimer = null;
      }
      let restored = false;
      try {
        const recordId = this.getCurrentRecordId();
        const token = typeof localStorage !== "undefined"
          ? localStorage.getItem("transweb-token") || ""
          : "";
        if (!recordId) {
          this.dub.subtitlePermission = "denied";
          this.dub.dataLoadState = "error";
          this.dub.dataLoadMessage = "缺少作品记录，无法加载字幕和配音。";
          return;
        }
        const origin = typeof location !== "undefined" ? location.origin : "";
        let record = null;
        /* 分享 / 匿名打开时没有 token，也要能读已保存的配音：
           record 优先复用 appCode / viewer 已查到的记录（含 folderName + attachment）。 */
        const preloaded = typeof window !== "undefined"
          ? window.__ML_CURRENT_RECORD__ ||
            (window.__VIEWER__ && window.__VIEWER__.record)
          : null;
        if (preloaded && String(preloaded._id || "") === String(recordId)) {
          record = preloaded;
        } else {
          const condition = encodeURIComponent(JSON.stringify({ _id: recordId }));
          /* 免登录也要能查公开分享的记录：没有 token 时不带鉴权头 */
          const queryHeaders = token ? { "transweb-token": token } : undefined;
          const response = await fetch(
            origin + "/user/queryQuestionData?table=questionData&condition=" +
              condition + "&pageSize=1",
            { headers: queryHeaders }
          );
          const payload = await response.json();
          record = payload && payload.ret === 0 &&
            Array.isArray(payload.data) ? payload.data[0] : null;
        }
        const attachment = record && String(record.attachment || "").trim();
        const ownerFolder = String((record && record.folderName) || "");
        const currentFolder = typeof localStorage !== "undefined"
          ? String(localStorage.getItem("folderName") || "")
          : "";
        /* 免登录只放开「读取」；「同步字幕 / 保存」仍要求创建者登录态。 */
        this.dub.subtitlePermission =
          ownerFolder && currentFolder && ownerFolder === currentFolder && token
            ? "allowed"
            : "denied";
        this._attachmentChecked = true;
        if (!attachment) {
          this.dub.dataLoadState = "empty";
          this.dub.dataLoadMessage = "作品暂无已保存的字幕和配音附件。";
          return;
        }
        const folderName = String(
          ownerFolder ||
            currentFolder ||
            ""
        );
        if (!folderName) {
          this.dub.dataLoadState = "error";
          this.dub.dataLoadMessage = "无法定位配音附件所属空间。";
          return;
        }
        const fileUrl = origin + "/bucket/personal/" +
          encodeURIComponent(folderName) + "/other/" +
          encodeURIComponent(attachment);
        /* 匿名打开时不带 token：个人空间文件按 documentAccess 的 public 级别直接读取 */
        const fileHeaders = token ? { "transweb-token": token } : undefined;
        const fileResponse = await fetch(fileUrl, { headers: fileHeaders });
        if (!fileResponse.ok) {
          throw new Error("附件读取失败（HTTP " + fileResponse.status + "）");
        }
        const buffer = await fileResponse.arrayBuffer();
        this.dub.dataLoadMessage = "正在解压字幕和配音数据…";
        const JSZip = await this.loadJSZip();
        const zip = await JSZip.loadAsync(buffer);
        const subtitleCues = await this.readAttachmentSubtitles(zip);
        const signature = this.applyAttachmentSubtitles(subtitleCues);
        const names = Object.keys(zip.files || {})
          .filter((name) => {
            const entry = zip.files[name];
            return entry && !entry.dir &&
              /\.(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(name);
          })
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const entries = this.mapAttachmentAudio(names);
        const nextAudio = Object.assign({}, this.dub.audio);
        const nextStatus = Object.assign({}, this.dub.status);
        let count = 0;
        for (let i = 0; i < entries.length; i += 1) {
          this.dub.dataLoadMessage =
            "正在还原配音 · " + (i + 1) + "/" + entries.length + " 段…";
          const item = entries[i];
          const zipEntry = zip.files[item.name];
          if (!zipEntry || zipEntry.dir) continue;
          try {
            const blob = await zipEntry.async("blob");
            const baseName = String(item.name).split("/").pop() || "";
            const ext = (baseName.split(".").pop() || "").toLowerCase();
            const mime = ext === "wav" ? "audio/wav"
              : (ext === "m4a" || ext === "aac") ? "audio/mp4"
              : (ext === "ogg" || ext === "opus") ? "audio/ogg"
              : ext === "webm" ? "audio/webm"
              : ext === "flac" ? "audio/flac"
              : "audio/mpeg";
            /* ZIP 里的 Blob 常见 type 是 application/octet-stream，
               直接转 data URL 会让 <audio> 拒绝播放；按扩展名补 MIME。 */
            const typedBlob = blob.type && blob.type !== "application/octet-stream"
              ? blob
              : new Blob([blob], { type: mime });
            const url = await this.readFileAsDataUrl(typedBlob);
            const meta = await this.measureAudioMeta(url);
            nextAudio[item.cue.id] = Object.assign({
              url: url,
              source: "attachment",
              fileName: baseName,
              mime: mime
            }, meta);
            nextStatus[item.cue.id] = "done";
            count += 1;
          } catch (error) {
            /* 单段失败不影响其余字幕与音频 */
          }
        }
        this.dub.audio = nextAudio;
        this.dub.status = nextStatus;
        this.dub.codeHash = signature || this.dub.codeHash;
        if (this.dubAudioCache && this.dub.codeHash) {
          this.dubAudioCache.set(this.dub.codeHash, {
            audio: Object.assign({}, nextAudio),
            status: Object.assign({}, nextStatus),
            voice: this.dub.voice
          });
        }
        this.commitAttachmentCode(signature);
        this.accountData.attachment = attachment;
        this.dub.audioPackageSaved = true;
        this.dub.audioPackageName = attachment;
        this.dub.audioPackageCount = count;
        this.dub.subtitleDirty = false;
        this.dub.subtitleSynced = true;
        this.autoDubPromptVisible = false;
        this.autoDub.visible = false;
        this.autoDubSignature = this.dub.codeHash;
        this.dub.dataLoadState = "syncing";
        this.dub.dataLoadMessage = "正在把配音同步到画面…";
        this.dub.hint =
          "已加载作品保存的配音与字幕附件" +
          (count ? "（" + count + " 段音频）" : "") +
          "。";
        restored = true;
        this.$nextTick(() => this.queueNarration());
        /* 让「同步到画面」至少可见一小段时间；ack 通常远快于这个时长。 */
        await new Promise((resolve) => setTimeout(resolve, 800));
        this.dub.dataLoadState = "loaded";
        this.dub.dataLoadMessage =
          "已加载字幕和配音" + (count ? " · " + count + " 段音频" : "") + "。";
        this.dub.dataLoading = false;
      } catch (error) {
        if (this.dub.subtitlePermission === "checking") {
          this.dub.subtitlePermission = "denied";
        }
        this.dub.dataLoadState = "error";
        this.dub.dataLoadMessage =
          "字幕和配音附件加载失败：" +
          ((error && error.message) || "请稍后重试");
        this.dub.hint =
          "读取字幕 / 配音附件失败：" +
          ((error && error.message) || "请稍后重试") +
          "；已保留当前字幕。";
      } finally {
        this._attachmentLoading = false;
        this.dub.dataLoading = false;
        if (!restored && !this.dubDoneCount && this.scriptCues.length) {
          this.autoDubStartTimer = setTimeout(() => {
            this.autoDubStartTimer = null;
            this.maybeAutoDub();
          }, 350);
        }
      }
    },

    async readAttachmentSubtitles(zip) {
      const names = Object.keys(zip.files || {});
      const subtitleName = names.filter(
        (name) => !zip.files[name].dir && /(^|\/)subtitles\.json$/i.test(name)
      )[0];
      if (subtitleName) {
        try {
          const data = JSON.parse(await zip.files[subtitleName].async("string"));
          if (data && Array.isArray(data.cues)) return data.cues;
        } catch (error) {
          /* 继续尝试 manifest */
        }
      }
      const manifestName = names.filter(
        (name) => !zip.files[name].dir && /(^|\/)manifest\.json$/i.test(name)
      )[0];
      if (manifestName) {
        try {
          const data = JSON.parse(await zip.files[manifestName].async("string"));
          if (data && Array.isArray(data.cues)) return data.cues;
        } catch (error) {
          /* 忽略 */
        }
      }
      return [];
    },

    applyAttachmentSubtitles(cues) {
      if (!Array.isArray(cues) || !cues.length) return "";
      const byId = new Map();
      cues.forEach((cue) => {
        if (cue && cue.id !== undefined && cue.id !== null) {
          byId.set(String(cue.id), cue);
        }
      });
      this.scriptCues.forEach((cue, index) => {
        const item = byId.get(String(cue.id)) || cues[index];
        if (item && typeof item.text === "string" && item.text !== cue.text) {
          cue.text = item.text;
        }
      });
      return this.scriptCues.map((cue) => cue.text + "|" + cue.sec).join("~");
    },

    commitAttachmentCode(signature) {
      const result = this.buildSubtitleCode();
      if (result && result.code && !result.error) {
        if (signature) this.dub.codeHash = signature;
        this.accountData.code = result.code;
      }
    },

    mapAttachmentAudio(names) {
      const cues = this.scriptCues;
      const used = new Set();
      const claimed = new Set();
      const result = [];
      const take = (name, index) => {
        if (!(index >= 1 && index <= cues.length) || used.has(index - 1)) return false;
        used.add(index - 1);
        claimed.add(name);
        result.push({ name: name, cue: cues[index - 1] });
        return true;
      };
      names.forEach((name) => {
        const base = (String(name).split("/").pop() || "").replace(/\.[^.]+$/, "");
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
        result.push({ name: name, cue: cues[cursor] });
        cursor += 1;
      });
      const order = new Map(cues.map((cue, index) => [cue.id, index]));
      result.sort((a, b) => order.get(a.cue.id) - order.get(b.cue.id));
      return result;
    },

    applyNarration(notify) {
      if (!this.scriptCues.length) {
        if (notify) this.setDubHint("还没有可同步的字幕。");
        return false;
      }
      const hasEmptySubtitle = this.scriptCues.some(
        (cue) => !String(cue.text || "").trim()
      );
      if (hasEmptySubtitle) {
        this.setDubHint("有字幕为空，已取消同步：请先补全文本。");
        return false;
      }
      this.queueNarration();
      this.dub.subtitleDirty = false;
      this.dub.subtitleSynced = true;
      if (notify) {
        this.setDubHint(
          this.dubDoneCount
            ? "已同步 " + this.dubDoneCount + " 句配音和最新字幕到动画。"
            : "已同步最新字幕；当前没有配音，动画会按字幕时长占位。"
        );
      }
      return true;
    },

      onSeekStart(event) {
        if (!this.iframeReady || !this.playerTotal || this.isRecording || this.recordingBusy) return;
        this.seeking = true;
        this.seekWasPlaying = this.playerPlaying !== false;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch (error) {
          /* 忽略 */
        }
        /* 拖动期间只更新滑块：先暂停动画与宿主音轨，松手只发一次 seek */
        this.pauseHostTimelineAudioForSeek();
        if (this.seekWasPlaying) {
          this.postSeekCommand({ __microLesson: 'pause' });
          this.playerPlaying = false;
        }
        this.updateSeekFromEvent(event);
      },

      onSeekMove(event) {
        if (!this.seeking) return;
        this.updateSeekFromEvent(event);
      },

      onSeekEnd(event) {
        if (!this.seeking) return;
        this.updateSeekFromEvent(event);
        const target = Number(this.playerTime) || 0;
        const resume = this.seekWasPlaying;
        this.seeking = false;
        this.seekWasPlaying = false;
        this.commitSeek(target);
        if (resume && !this.isRecording && !this.recordingBusy) {
          this.postSeekCommand({ __microLesson: 'play' });
          this.playerPlaying = true;
          this.unlockHostTimelineAudio();
          this.syncHostTimelineAudio();
        }
      },

      /** 只把指针位置换算成时间，更新滑块与时间文案，不发消息 */
      updateSeekFromEvent(event) {
        if (!this.playerTotal) return 0;
        const bar = event && event.currentTarget;
        if (!bar) return 0;
        const rect = bar.getBoundingClientRect();
        if (!rect.width) return 0;
        const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        const time = ratio * this.playerTotal;
        this.playerTime = time;
        return time;
      },

      /** 一次性把最终时间发给动画页，并同步宿主音轨位置（前进 / 后退都对齐） */
      commitSeek(time) {
        const target = Math.max(0, Number(time) || 0);
        this.lastSeekAt = Date.now();
        this.postSeekCommand({ __microLesson: 'seek', time: target });
        const audio = this._hostTimelineAudio;
        if (audio) {
          try { audio.currentTime = target; } catch (error) { /* 忽略 */ }
        }
      },

      /** seek 前后只投递播放控制指令，避免每次重新取 iframe */
      postSeekCommand(payload) {
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return false;
        try {
          frame.contentWindow.postMessage(payload, '*');
          return true;
        } catch (error) {
          return false;
        }
      },

      pauseHostTimelineAudioForSeek() {
        const audio = this._hostTimelineAudio;
        if (!audio) return;
        try { audio.pause(); } catch (error) { /* 忽略 */ }
      },

      /**
       * 动画播放 / 暂停二合一：发 toggle 给动画页，等它回推 playback 再切图标。
       * 录制期间按钮是 disabled 的，这里再兜一层，避免误触。
       */
      togglePlayback() {
        if (this.isRecording || this.recordingBusy) return;
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return;
        /* 动画重新开始时收掉试听音频，和「试听前先暂停动画」成对，避免反向重叠 */
        if (!this.playerPlaying) {
          this.stopDubPreview();
          /* iOS：在真实手势里 play 一次解锁宿主 <audio>，之后整轨连续播放 */
          this.unlockHostTimelineAudio();
        }
        try {
          frame.contentWindow.postMessage({ __microLesson: 'toggle' }, '*');
        } catch (error) {
          /* 忽略 */
        }
      },

      /** 中央播放键：播到结尾时当作重播，其余情况继续播放 */
      handleCenterPlay() {
        const total = Number(this.playerTotal);
        const time = Number(this.playerTime);
        if (isFinite(total) && total > 0 && isFinite(time) && time >= total - 0.4) {
          this.replayAnimation();
          return;
        }
        this.togglePlayback();
      },

      replayAnimation() {
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return;
        this.stopDubPreview();
        this.playerTime = 0;
        if (this._hostTimelineAudio) {
          try { this._hostTimelineAudio.currentTime = 0; } catch (error) { /* 忽略 */ }
          this.unlockHostTimelineAudio();
        }
        try {
          frame.contentWindow.postMessage({ __microLesson: 'replay' }, '*');
        } catch (error) {
          /* 忽略 */
        }
      },

      /* ==================================================================
       * 移动端整轨配音（iOS）：宿主 <audio> 一次 play() 播完整轨
       * ================================================================== */
      /** 释放上一轮宿主整轨 audio：暂停、清 src、load()，并吊销 blob URL。 */
      destroyHostTimelineAudio() {
        const audio = this._hostTimelineAudio;
        if (audio) {
          try { audio.pause(); } catch (error) { /* 忽略 */ }
          try { audio.removeAttribute('src'); audio.load(); } catch (error) { /* 忽略 */ }
          try { if (audio.parentNode) audio.parentNode.removeChild(audio); } catch (error) { /* 忽略 */ }
          this._hostTimelineAudio = null;
        }
        if (this._hostTimelineUrl) {
          try { URL.revokeObjectURL(this._hostTimelineUrl); } catch (error) { /* 忽略 */ }
          this._hostTimelineUrl = '';
        }
      },

      setupHostTimelineWav(bytes, sampleRate) {
        /* 新整轨到达前先释放旧 audio：旧音轨不释放会和新音轨一起播，听起来就是回音 */
        this.destroyHostTimelineAudio();
        try {
          const blob = new Blob([bytes], { type: 'audio/wav' });
          this._hostTimelineUrl = URL.createObjectURL(blob);
          const audio = new Audio(this._hostTimelineUrl);
          audio.preload = 'auto';
          audio.setAttribute('playsinline', '');
          audio.setAttribute('webkit-playsinline', '');
          audio.setAttribute('data-ml-host-timeline', '1');
          /* 微信 / iOS 对不在 DOM 里的 <audio> 偶尔会中断播放，挂一个 1px 元素稳定媒体会话 */
          audio.style.cssText = 'position:fixed;left:-2px;top:-2px;width:1px;height:1px;opacity:0;pointer-events:none;';
          audio.addEventListener('ended', () => {
            if (this.playerPlaying && this.playerTime < this._hostTimelineDuration - 0.5) {
              this.syncHostTimelineAudio();
            }
          });
          document.body.appendChild(audio);
          this._hostTimelineAudio = audio;
        } catch (error) {
          this._hostTimelineAudio = null;
        }
        this._hostTimelineRate = sampleRate || 8000;
        this._hostTimelineDuration = Math.max(0, (bytes.byteLength - 44) / 2 / (sampleRate || 8000));
        /* 释放 44 段 base64 data URL（转成 blob URL 供试听用），是微信 WKWebView 白屏的主要内存来源。
           延后 250ms 执行，避免和 WAV postMessage 同时造成内存尖峰。 */
        clearTimeout(this._releaseUrlTimer);
        this._releaseUrlTimer = setTimeout(() => {
          this._releaseUrlTimer = null;
          this.releaseHostDataUrls();
        }, 250);
      },

      releaseHostDataUrls() {
        const audio = this.dub && this.dub.audio;
        if (!audio) return;
        for (const id in audio) {
          const entry = audio[id];
          if (!entry || typeof entry.url !== 'string' || entry.url.indexOf('data:') !== 0) continue;
          try {
            const comma = entry.url.indexOf(',');
            const meta = entry.url.slice(5, comma);
            const base64 = /;base64/i.test(meta);
            const body = entry.url.slice(comma + 1);
            const binary = base64 ? atob(body) : decodeURIComponent(body);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i) & 0xff;
            const mime = (meta.split(';')[0] || 'audio/mpeg').trim();
            entry.url = URL.createObjectURL(new Blob([bytes], { type: mime }));
          } catch (error) {
            /* 忽略，保留 data URL */
          }
        }
      },

      /** 手势内解锁宿主配音 <audio>：一次 play() 连续播完整轨（避开逐句多次 play 被 iOS 拦截）。 */
      unlockHostTimelineAudio() {
        if (!this.narrationIosRuntime) return false;
        const audio = this._hostTimelineAudio;
        if (!audio) return false;
        try {
          if (audio.paused) {
            const p = audio.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        } catch (error) {
          return false;
        }
        return true;
      },

      /** 跟随动画时间同步宿主整轨配音（只向前 seek；开场卡期间暂停等动画真正开始）。 */
      syncHostTimelineAudio() {
        if (!this.narrationIosRuntime) return;
        const audio = this._hostTimelineAudio;
        if (!audio) return;
        if (!this.playerPlaying) {
          if (!audio.paused) {
            try { audio.pause(); } catch (error) { /* 忽略 */ }
          }
          return;
        }
        const target = Number(this.playerTime) || 0;
        /* 2 秒开场卡期间动画 T 停在 0：先暂停，等动画真正开始再播 */
        if (target <= 0.05 && !audio.paused) {
          try { audio.pause(); } catch (error) { /* 忽略 */ }
          return;
        }
        try {
          /* 只向前跳（音频落后），且只在明显落后时才跳；绝不 seek 回去（避免同一小段反复重播） */
          if (target > (Number(audio.currentTime) || 0) + 2.5) {
            audio.currentTime = target;
          }
        } catch (error) {
          /* 忽略 */
        }
        if (audio.paused) {
          const p = audio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      },

      closeDubPanel() {
        this.dub.open = false;
      },

      /**
       * 点内容要点 → 让动画页定位到那一句。
       * 同时带上作者时间与 cue id：动画页有重排时间轴时优先按 id 取 cue.ns。
       */
      seekToCue(cueId, time) {
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return;
        /* 内容要点跳转也要把宿主音轨拉到同一时间点，否则声音仍停在旧位置 */
        const target = Number(time) || 0;
        const hostAudio = this._hostTimelineAudio;
        if (hostAudio) {
          try { hostAudio.currentTime = target; } catch (error) { /* 忽略 */ }
        }
        try {
          frame.contentWindow.postMessage({
            __microLesson: 'seek',
            cue: cueId || '',
            time: Number(time) || 0
          }, '*');
        } catch (error) {
          /* 忽略 */
        }
      },

      jumpToCommand(id) {
        if (!id) return;
        const item = this.jumpItems.filter((entry) => entry.id === id)[0];
        if (!item) return;
        this.seekToCue(item.cueId, item.time);
      },

      /**
       * 试听单句配音前先暂停动画：动画页自己的旁白还在走，
       * 不暂停就会和试听人声叠在一起。这里发绝对 pause，
       * 避免用 toggle 时把已经暂停的动画又播起来。
       */
      pausePlaybackForCuePreview() {
        const frame = this.$refs.previewIframe;
        this.playerPlaying = false;
        if (!frame || !frame.contentWindow) return;
        try {
          frame.contentWindow.postMessage({ __microLesson: 'pause' }, '*');
        } catch (error) {
          /* 忽略 */
        }
      },

      previewCue(cue) {
        const audio = this.dub.audio[cue.id];
        if (!audio) return;
        this.pausePlaybackForCuePreview();
        this.stopDubPreview();
        try {
          this.dubPreviewAudio = new Audio(audio.url);
          const playing = this.dubPreviewAudio.play();
          if (playing && typeof playing.catch === 'function') playing.catch(() => {});
        } catch (error) {
          /* 忽略 */
        }
      },

      stopDubPreview() {
        if (this.dubPreviewAudio) {
          try {
            this.dubPreviewAudio.pause();
          } catch (error) {
            /* 忽略 */
          }
          this.dubPreviewAudio = null;
        }
      },

      stateOf(cue) {
        const status = this.dub.status[cue.id];
        if (status === 'loading') return 'loading';
        if (status === 'error') return 'error';
        if (this.dub.audio[cue.id]) return 'done';
        return 'idle';
      },

      labelOf(cue) {
        const state = this.stateOf(cue);
        if (state === 'loading') return '生成中';
        if (state === 'error') return '失败';
        if (state === 'done') return '已配音';
        return '待配音';
      },

      /** 单句服务费：与 Billing.chargePoints 的 ceil(points × 比例) 一致 */
      cueServiceFee(cue) {
        return Math.ceil(this.cuePricePoints(cue) * this.dubServiceRate);
      },

      /**
       * 读取平台当前抽成比例（/deepseekTool/listPlatforms 的 serviceRate），
       * 拿不到就沿用默认 10%。
       */
      loadMiniMaxConfig() {
        if (this.miniMaxConfigLoaded) return;
        const api = typeof window !== 'undefined'
          ? (window.miniMaxVoice || window.aigcInterface)
          : null;
        const fn = api && (typeof api.config === 'function'
          ? api.config
          : (typeof api.miniMaxVoiceConfig === 'function' ? api.miniMaxVoiceConfig : null));
        if (!fn) return;
        this.miniMaxConfigLoaded = true;
        Promise.resolve(fn.call(api)).then((data) => {
          if (!data || data.configured === false || data.enabled === false) {
            this.miniMaxEnabled = false;
            if (String(this.dub.voice || '').indexOf('mm:') === 0) {
              this.dub.voice = 'tide';
            }
            return;
          }
          this.miniMaxEnabled = true;
          if (data.defaultModel) this.miniMaxModel = data.defaultModel;
          if (Array.isArray(data.systemVoices) && data.systemVoices.length) {
            this.miniMaxSystemVoices = data.systemVoices
              .filter((voice) => voice && voice.id)
              .map((voice) => ({
                value: 'mm:' + voice.id,
                label: 'MiniMax · ' + (voice.name || voice.id),
                shortLabel: String(voice.name || voice.id).slice(0, 12),
                gender: voice.gender || '系统音色',
                provider: 'minimax',
                kind: 'system'
              }));
          }
          const pricing = data.pricing || {};
          if (pricing.ttsCnyPer10k !== null && pricing.ttsCnyPer10k !== undefined) {
            this.miniMaxPriceCnyPer10k = Number(pricing.ttsCnyPer10k);
          }
          /* 配置加载完不要自动拉克隆音色：listVoices 需要登录，
             分享页匿名访问会被 ensureDeepseekLogin 弹登录框。
             打开「配音&字幕」时 toggleDub / load-voices 会再拉取。 */
          if (this.dub.open) this.loadMiniMaxVoices(true);
        }).catch(() => { });
      },

      /** 合并当前账号的克隆音色；只展示，不提供复刻/管理入口 */
      loadMiniMaxVoices(force) {
        if (!this.miniMaxEnabled) return;
        if (this.miniMaxVoicesLoading || (this.miniMaxVoicesLoaded && force !== true)) return;
        const api = typeof window !== 'undefined'
          ? (window.miniMaxVoice || window.aigcInterface)
          : null;
        const fn = api && (typeof api.voices === 'function'
          ? api.voices
          : (typeof api.miniMaxVoiceListVoices === 'function' ? api.miniMaxVoiceListVoices : null));
        if (!fn) return;

        this.miniMaxVoicesLoading = true;
        Promise.resolve(fn.call(api, {
          page: 1,
          pageSize: 100,
          includeRemote: true
        })).then((data) => {
          const items = (data && data.items) || [];
          const systemValues = new Set(
            this.miniMaxSystemVoices.map((voice) => voice.value)
          );
          const seen = new Set();
          this.miniMaxVoices = items.filter((item) => {
            if (!item || !item.voiceId || item.kind === 'system') return false;
            const value = 'mm:' + item.voiceId;
            if (systemValues.has(value) || seen.has(value)) return false;
            seen.add(value);
            return true;
          }).map((item) => {
            const title = String(item.title || item.voiceId);
            return {
              value: 'mm:' + item.voiceId,
              label: 'MiniMax 克隆 · ' + title,
              shortLabel: title.slice(0, 12),
              gender: '克隆音色',
              provider: 'minimax',
              kind: item.kind || 'cloning',
              voiceId: item.voiceId
            };
          });
          this.miniMaxVoicesLoaded = true;
          if (String(this.dub.voice || '').indexOf('mm:') === 0 &&
            this.dub.voice !== 'mm:female-chengshu' &&
            !this.voices.some((voice) => voice.value === this.dub.voice)) {
            this.dub.voice = 'mm:female-chengshu';
          }
        }).catch((error) => {
          this.miniMaxVoiceError = (error && (error.message || error.code)) ||
            'MiniMax 音色列表加载失败';
        }).then(() => {
          this.miniMaxVoicesLoading = false;
        });
      },

      miniMaxPriceForModel(model) {
        if (this.miniMaxPriceCnyPer10kOverride !== null &&
          this.miniMaxPriceCnyPer10kOverride !== undefined &&
          this.miniMaxPriceCnyPer10kOverride !== '') {
          const override = Number(this.miniMaxPriceCnyPer10kOverride);
          if (isFinite(override) && override >= 0) return override;
        }
        if (this.miniMaxPriceCnyPer10k !== null &&
          this.miniMaxPriceCnyPer10k !== undefined &&
          this.miniMaxPriceCnyPer10k !== '') {
          const configured = Number(this.miniMaxPriceCnyPer10k);
          if (isFinite(configured) && configured >= 0) return configured;
        }
        return /turbo/i.test(String(model || '')) ? 2.0 : 3.5;
      },

      loadServiceRate() {
        const onData = (data) => {
          const platforms = (data && data.platforms) || [];
          const target =
            platforms.filter((item) => item && item.key === 'deepseek')[0] ||
            platforms[0];
          const rate = Number(target && target.serviceRate);
          if (isFinite(rate) && rate >= 0 && rate < 1) {
            this.dubServiceRate = rate;
          }
        };
        try {
          if (window.aigcInterface && typeof window.aigcInterface.listDeepseekPlatforms === 'function') {
            window.aigcInterface.listDeepseekPlatforms(onData, () => {});
            return;
          }
          if (window.deepseekTool && typeof window.deepseekTool.platforms === 'function') {
            window.deepseekTool.platforms(onData, () => {});
          }
        } catch (error) {
          /* 忽略：保持默认比例 */
        }
      },

      /** 用本次结算返回的真实比例校正展示（可能命中文档定向费率） */
      applyUsageRate(data) {
        const rate = Number(data && data.usage && data.usage.taxRate);
        if (isFinite(rate) && rate >= 0 && rate < 1) {
          this.dubServiceRate = rate;
        }
      },

      /** 单句配音的预估积分：官方单价换算后向上取整，至少 1 分 */
      cuePricePoints(cue) {
        const chars = this.billedChars(cue && cue.text);
        if (this.isMiniMaxVoice) {
          const model = (this.selectedVoice && this.selectedVoice.model) || this.miniMaxModel;
          const price = this.miniMaxPriceForModel(model);
          if (!(price > 0)) return 0;
          return Math.max(1, Math.ceil((price * chars) / 10000 * 1000));
        }
        const priceCny = (3 * chars) / 10000;
        return Math.max(1, Math.ceil(priceCny * 1000));
      },

      /** 与 interface/toolPlatforms.js 的 billedChars 同一套口径 */
      billedChars(text) {
        const str = String(text === undefined || text === null ? '' : text);
        let count = 0;
        for (let i = 0; i < str.length; i += 1) {
          const code = str.charCodeAt(i);
          const wide =
            (code >= 0x3400 && code <= 0x9fff) ||
            (code >= 0xf900 && code <= 0xfaff) ||
            (code >= 0x3000 && code <= 0x303f) ||
            (code >= 0xff00 && code <= 0xffef);
          count += wide ? 2 : 1;
        }
        return count;
      },

      formatClock(value) {
        let total = Number(value);
        if (!isFinite(total) || total < 0) total = 0;
        const minutes = Math.floor(total / 60);
        const seconds = Math.floor(total % 60);
        return (minutes < 10 ? '0' : '') + minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
      },

      downloadScript() {
        if (!this.scriptCues.length) return;
        const lines = this.scriptCues.map((cue) => {
          return this.formatClock(cue.start) + '  ' + cue.text;
        });
        const name =
          ((this.accountData && this.accountData.title) || '微课') + '-口播稿.txt';
        const text = lines.join('\n');
        if (typeof WebTool !== 'undefined' && WebTool.downloadString) {
          WebTool.downloadString(text, name);
          return;
        }
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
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

      teardownDubbing() {
        this.destroyHostTimelineAudio();
        if (this.dubRetryTimer) {
          clearTimeout(this.dubRetryTimer);
          this.dubRetryTimer = null;
        }
        if (this.autoDubStartTimer) {
          clearTimeout(this.autoDubStartTimer);
          this.autoDubStartTimer = null;
        }
        if (this.autoDubHideTimer) {
          clearTimeout(this.autoDubHideTimer);
          this.autoDubHideTimer = null;
        }
        this.stopDubPreview();
      },
      /* ====================================================================
       * iframe 运行时注入
       * ================================================================== */
      /**
       * 构造注入 iframe 的截图 / 录制运行时源码。
       * leaferCaptureRuntime 必须完全自包含（不引用组件 this），因为它会
       * 被 toString() 序列化后放进 iframe 执行。这里把它声明在方法内部，
       * 避免在模块顶层出现全局函数声明。
       */
      buildCaptureRuntimeSource() {
        function leaferCaptureRuntime() {
          'use strict';

          if (window.__LEAFER_CAPTURE_INSTALLED__) return;
          window.__LEAFER_CAPTURE_INSTALLED__ = true;

          /* ------------------------------------------------------------------------
           * 1. LeaferJS Canvas 画布准备
           * LeaferJS Web 版使用 HTMLCanvasElement / Canvas 2D 绘制，不依赖
           * Three.js WebGLRenderer，也不需要 preserveDrawingBuffer 补丁。
           * 截图与录屏直接采集 LeaferJS 创建的可见 canvas。
           * ---------------------------------------------------------------------- */

          /* ------------------------------------------------------------------------
           * 2. Web Audio 输出旁路
           * 动画页面中的程序化音效通常通过 Web Audio 播放，
           * 没有对应的 <audio>/<video> 元素可以 captureStream。这里在业务代码创建
           * AudioContext 之后、将节点连接到 context.destination 时，额外并联一个
           * MediaStreamAudioDestinationNode，把同一份声音引出来给 MediaRecorder。
           * 该旁路不会改变原有扬声器输出。
           * ---------------------------------------------------------------------- */
          var audioTapRecords = [];
          var audioTappedNodes = null;
          var webAudioMediaElements = null;

          try {
            if (typeof window.WeakSet === 'function') {
              audioTappedNodes = new window.WeakSet();
              webAudioMediaElements = new window.WeakSet();
            }
          } catch (error) {
            /* 忽略 */ }

          function findAudioTap(context) {
            for (var i = 0; i < audioTapRecords.length; i += 1) {
              if (audioTapRecords[i].context === context) return audioTapRecords[i];
            }
            return null;
          }

          function ensureAudioTap(context) {
            if (!context || !context.destination) return null;
            var existing = findAudioTap(context);
            if (existing) return existing;

            try {
              if (typeof context.createMediaStreamDestination !== 'function') return null;
              var tapDestination = context.createMediaStreamDestination();
              var record = {
                context: context,
                destination: tapDestination,
                nodes: []
              };
              audioTapRecords.push(record);
              return record;
            } catch (error) {
              return null;
            }
          }

          function markAudioNodeTapped(node) {
            if (!node) return false;
            if (audioTappedNodes) {
              if (audioTappedNodes.has(node)) return false;
              audioTappedNodes.add(node);
              return true;
            }
            if (node.__leaferCaptureAudioTapped) return false;
            try {
              node.__leaferCaptureAudioTapped = true;
            } catch (error) {
              /* 忽略 */ }
            return true;
          }

          try {
            var audioNodePrototype = window.AudioNode && window.AudioNode.prototype;
            if (audioNodePrototype && typeof audioNodePrototype.connect === 'function') {
              var nativeAudioConnect = audioNodePrototype.connect;
              audioNodePrototype.connect = function(destination) {
                var result = nativeAudioConnect.apply(this, arguments);
                try {
                  var context = this.context;
                  if (context && destination && destination === context.destination) {
                    var tap = ensureAudioTap(context);
                    if (tap && markAudioNodeTapped(this)) {
                      try {
                        var outputIndex = arguments.length > 1 ? arguments[1] : 0;
                        nativeAudioConnect.call(this, tap.destination, outputIndex);
                        tap.nodes.push(this);
                      } catch (error) {
                        /* 单个节点旁路失败不影响原音频 */ }
                    }
                  }
                } catch (error) {
                  /* 忽略 */ }
                return result;
              };
            }
          } catch (error) {
            /* 忽略 */ }

          /* 被 createMediaElementSource 接入 Web Audio 的媒体元素，声音已经由上面的
           * 旁路采集，这里做个标记，避免再通过 captureStream 采集造成声音重复。 */
          try {
            var baseAudioContextPrototype = window.BaseAudioContext && window.BaseAudioContext.prototype;
            if (!baseAudioContextPrototype && window.AudioContext) {
              baseAudioContextPrototype = window.AudioContext.prototype;
            }
            if (baseAudioContextPrototype &&
              typeof baseAudioContextPrototype.createMediaElementSource === 'function') {
              var nativeCreateMediaElementSource = baseAudioContextPrototype.createMediaElementSource;
              baseAudioContextPrototype.createMediaElementSource = function(element) {
                try {
                  if (webAudioMediaElements && element) webAudioMediaElements.add(element);
                } catch (error) {
                  /* 忽略 */ }
                return nativeCreateMediaElementSource.apply(this, arguments);
              };
            }
          } catch (error) {
            /* 忽略 */ }

          /* ------------------------------------------------------------------------
           * 3. 与父窗口通信
           * ---------------------------------------------------------------------- */
          function postToParent(event, id, action, data) {
            if (!window.parent || window.parent === window) return false;
            try {
              window.parent.postMessage({
                __leaferCapture: true,
                source: 'leafer-capture',
                id: id || null,
                action: action || null,
                event: event,
                data: data || null
              }, '*');
              return true;
            } catch (error) {
              return false;
            }
          }

          function postError(id, action, error, code) {
            postToParent('error', id, action, {
              message: error && error.message ? error.message : String(error || '未知错误'),
              code: code || 'CAPTURE_ERROR'
            });
          }

          /* ------------------------------------------------------------------------
           * 3.1 iframe 内加载提示
           * 这段 UI 是随 HTML 静态注入的（见 injectCaptureRuntime），即使业务脚本
           * 报错、或微信限制 postMessage，用户也能在 iframe 内看到进度与失败原因，
           * 而不是对着一片白屏。首帧真正绘制出内容后才淡出移除。
           * ---------------------------------------------------------------------- */
          var sceneReadyNotified = false;
          var loadingProblemReported = false;

          function getInjectedLoadingOverlay() {
            return document.getElementById('__leafer_loading_overlay__');
          }

          function setInjectedLoadingContent(title, hint) {
            try {
              var titleNode = document.getElementById('__leafer_loading_title__');
              var hintNode = document.getElementById('__leafer_loading_hint__');
              if (titleNode && title) titleNode.textContent = title;
              if (hintNode && hint) hintNode.textContent = hint;
            } catch (error) {
              /* 忽略 */ }
          }

          function showInjectedLoadingProblem(message) {
            if (sceneReadyNotified) return;
            loadingProblemReported = true;
            var hint = message ? String(message) : '请检查网络、LeaferJS CDN 是否可访问，以及浏览器是否支持 Canvas 2D。';
            if (hint.length > 180) hint = hint.slice(0, 180) + '…';
            setInjectedLoadingContent('动画画布加载遇到问题', hint);
          }

          function hideInjectedLoadingOverlay() {
            var overlay = getInjectedLoadingOverlay();
            if (!overlay) return;
            try {
              overlay.style.opacity = '0';
              overlay.style.pointerEvents = 'none';
            } catch (error) {
              /* 忽略 */ }
            window.setTimeout(function() {
              if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
            }, 350);
          }

          /**
           * 部分生成页只写了 `.hidden { display:none }`，但同文件后面的
           * `#loader, #error { display:flex }` 特异性更高，会把 .hidden 压掉，
           * 于是动画已经跑起来，错误层却一直盖在画面上。
           * 首帧绘制成功后，直接隐藏生成页自己的 loader / error。
           */
          function hideGeneratedStatusLayers() {
            var ids = ['loader', 'error'];
            for (var i = 0; i < ids.length; i += 1) {
              var el = document.getElementById(ids[i]);
              if (!el) continue;
              try {
                el.hidden = true;
                el.classList.add('hidden');
                el.style.display = 'none';
                el.style.pointerEvents = 'none';
                el.setAttribute('aria-hidden', 'true');
              } catch (error) {
                /* 忽略 */
              }
            }
          }

          function startInjectedLoadingWatch() {
            /* 6 秒仍无首帧：提示资源较大；12 秒仍无首帧：给出 LeaferJS / Canvas 初始化失败指引。
             * 已经明确报告过问题（如 Canvas 画布不可用）时不再覆盖更具体的提示。 */
            window.setTimeout(function() {
              if (!sceneReadyNotified && !loadingProblemReported) {
                setInjectedLoadingContent('动画画布加载较慢', 'LeaferJS 或动画资源仍在加载，请稍候…');
              }
            }, 6000);

            window.setTimeout(function() {
              if (sceneReadyNotified || loadingProblemReported) return;
              var firstError = pageErrorHistory && pageErrorHistory.length
                ? pageErrorHistory[0]
                : null;
              if (firstError) {
                loadingProblemReported = true;
                var detail = firstError.message || '页面脚本异常';
                if (detail.length > 140) detail = detail.slice(0, 140) + '…';
                setInjectedLoadingContent(
                  '动画脚本报错',
                  detail + '。请点右上角“异常”查看完整信息。'
                );
                return;
              }
              setInjectedLoadingContent(
                '动画画布仍未就绪',
                '可能是 LeaferJS 资源加载失败、动画脚本异常或 Canvas 画布未创建。请检查网络与页面异常信息。'
              );
            }, 12000);
          }

          /* LeaferJS 使用 Canvas 2D；不执行 WebGL 探测。Canvas 是否可用及首帧
           * 是否完成，由下方的真实画布检测统一判断。 */

          /* ------------------------------------------------------------------------
           * 4. 通用工具
           * ---------------------------------------------------------------------- */
          function clampNumber(value, min, max, fallback) {
            var number = typeof value === 'number' ? value : parseFloat(value);
            if (!isFinite(number)) return fallback;
            return Math.min(max, Math.max(min, number));
          }

          function dataUrlByteSize(dataUrl) {
            var commaIndex = dataUrl.indexOf(',');
            if (commaIndex === -1) return dataUrl.length;
            var base64 = dataUrl.slice(commaIndex + 1);
            var padding = 0;
            if (base64.charAt(base64.length - 1) === '=') padding += 1;
            if (base64.charAt(base64.length - 2) === '=') padding += 1;
            return Math.max(0, Math.floor(base64.length * 3 / 4) - padding);
          }

          function collectCanvases() {
            var nodes = document.querySelectorAll('canvas');
            var result = [];
            for (var i = 0; i < nodes.length; i += 1) {
              var canvas = nodes[i];
              if (!canvas || !canvas.width || !canvas.height) continue;
              var rect = canvas.getBoundingClientRect();
              if (!rect || rect.width <= 0 || rect.height <= 0) continue;
              var style = window.getComputedStyle ? window.getComputedStyle(canvas) : null;
              if (style && (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0)) continue;
              result.push({
                canvas: canvas,
                rect: rect
              });
            }
            return result;
          }

          function dominantCanvas() {
            var list = collectCanvases();
            var best = null;
            for (var i = 0; i < list.length; i += 1) {
              var item = list[i];
              /* 开场镜像不是主画布，避免录制源被它抢走 */
              if (item.canvas && item.canvas.id === '__ml_intro_mirror__') continue;
              var area = item.rect.width * item.rect.height;
              if (!best || area > best.area) {
                best = {
                  canvas: item.canvas,
                  rect: item.rect,
                  area: area
                };
              }
            }
            return best;
          }

          function pageBackgroundColor() {
            var nodes = [document.body, document.documentElement];
            for (var i = 0; i < nodes.length; i += 1) {
              if (!nodes[i]) continue;
              var color = window.getComputedStyle ? window.getComputedStyle(nodes[i]).backgroundColor : '';
              if (color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)') return color;
            }
            return '';
          }

          /* ------------------------------------------------------------------------
           * 4.3 DOM 文字标签叠加
           * 截图 / 录制默认只读取 canvas 像素，页面里用 HTML 承载的 HUD、标题、
           * 按钮文案不会出现在成片里。这里把可见文字标签（含简单面板背景）用
           * Canvas 2D 重绘到导出画面上，保持与预览接近的排版。
           * 只处理文字与基础背景，不引入第三方库，也不会污染画布。
           *
           * 播放器操作 UI（状态栏、暂停 / 重播按钮、表单控件）不属于画面内容，
           * 默认不参与合成；悬浮且含按钮的操作条会被自动识别，页面还可以用
           * data-capture-ignore 标记任意容器，它的文案与面板背景都会被整体
           * 排除在截图 / 录制之外。
           * ---------------------------------------------------------------------- */
          function domOverlayCaptureIgnored(element) {
            try {
              if (element && element.closest && element.closest('[data-capture-ignore]')) return true;
              if (element && element.isContentEditable) return true;
            } catch (error) { /* 忽略 */ }
            return false;
          }

          function domOverlayInteractiveRole(element) {
            if (!element || !element.getAttribute) return false;
            var role = '';
            try {
              role = String(element.getAttribute('role') || '');
            } catch (error) {
              role = '';
            }
            return /^(button|switch|checkbox|radio|slider|tab|menuitem|option|combobox|textbox|searchbox)$/i.test(role);
          }

          function domOverlayContainsControl(element) {
            if (!element) return false;
            var selector = 'button,input,select,textarea,[role="button"],[role="switch"],'
              + '[role="checkbox"],[role="slider"],[role="tab"],[contenteditable]';
            try {
              if (element.querySelector && element.querySelector(selector)) return true;
              if (element.shadowRoot && element.shadowRoot.querySelector
                && element.shadowRoot.querySelector(selector)) return true;
            } catch (error) { /* 忽略 */ }
            return false;
          }

          /**
           * 画面之上悬浮的操作条（播放 / 暂停、重播、状态栏等）通常带
           * position: fixed / absolute / sticky 且内部含按钮。这类容器的文案
           * 与面板背景都属于播放器 UI：即使页面没有写 data-capture-ignore，
           * 也不应该进入截图 / 录制画面。
           */
          function domOverlayInsideControlDock(element) {
            var node = element;
            var guard = 0;
            while (node && node !== document.body && node !== document.documentElement && guard < 12) {
              var style = window.getComputedStyle ? window.getComputedStyle(node) : null;
              if (style && (style.position === 'fixed' || style.position === 'absolute'
                || style.position === 'sticky')
                && domOverlayContainsControl(node)
                && !domOverlayContainsCanvas(node)) {
                return true;
              }
              node = domOverlayParentElement(node);
              guard += 1;
            }
            return false;
          }

          function domOverlaySkipElement(element) {
            if (!element || !element.tagName) return true;
            var tag = String(element.tagName).toUpperCase();
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT'
              || tag === 'CANVAS' || tag === 'IFRAME' || tag === 'VIDEO'
              || tag === 'AUDIO' || tag === 'LINK' || tag === 'META'
              || tag === 'HEAD' || tag === 'TITLE') return true;
            /* 按钮 / 表单控件是操作 UI，不是画面内容。 */
            if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT'
              || tag === 'TEXTAREA' || tag === 'OPTION' || tag === 'LABEL') return true;
            if (domOverlayInteractiveRole(element)) return true;
            if (domOverlayCaptureIgnored(element)) return true;
            if (domOverlayInsideControlDock(element)) return true;
            if (element.id === '__leafer_loading_overlay__') return true;
            try {
              if (element.closest && element.closest('#__leafer_loading_overlay__')) return true;
            } catch (error) { /* 忽略 */ }
            return false;
          }

          function domOverlayEffectiveOpacity(element) {
            var value = 1;
            var node = element;
            var guard = 0;
            while (node && node !== document.documentElement && guard < 12) {
              var style = window.getComputedStyle ? window.getComputedStyle(node) : null;
              var opacity = style ? Number(style.opacity) : 1;
              if (isFinite(opacity)) value *= Math.max(0, Math.min(1, opacity));
              node = domOverlayParentElement(node);
              guard += 1;
            }
            return value;
          }

          function domOverlayColorVisible(color) {
            if (!color) return false;
            if (color === 'transparent') return false;
            var match = /^rgba?\(([^)]+)\)$/i.exec(color);
            if (match) {
              var parts = match[1].split(',');
              if (parts.length >= 4) return Number(parts[3]) > 0.02;
              return true;
            }
            return true;
          }

          function domOverlayHasBackground(element, style) {
            if (!style) return false;
            if (domOverlayColorVisible(style.backgroundColor)) return true;
            var borderWidth = Math.max(
              parseFloat(style.borderTopWidth) || 0,
              parseFloat(style.borderRightWidth) || 0,
              parseFloat(style.borderBottomWidth) || 0,
              parseFloat(style.borderLeftWidth) || 0
            );
            return borderWidth > 0
              && style.borderTopStyle !== 'none'
              && domOverlayColorVisible(style.borderTopColor);
          }

          function domOverlayContainsCanvas(element) {
            try {
              if (element.querySelector && element.querySelector('canvas')) return true;
              if (element.shadowRoot && element.shadowRoot.querySelector
                && element.shadowRoot.querySelector('canvas')) return true;
            } catch (error) { /* 忽略 */ }
            return false;
          }

          function domOverlayParentElement(node) {
            if (!node) return null;
            if (node.parentElement) return node.parentElement;
            var parent = node.parentNode;
            if (parent && parent.host) return parent.host;
            return null;
          }

          function domOverlayColorAlphaZero(color) {
            var match = /^rgba\(([^)]+)\)$/i.exec(color || '');
            if (!match) return false;
            var parts = match[1].split(',');
            return parts.length >= 4 && Number(parts[3]) === 0;
          }

          /* 渐变文字（background-clip:text + 透明 color）在 canvas 里会画成透明，
           * 取渐变里的第一个颜色作为回退，避免标题直接消失。 */
          function domOverlayResolveTextColor(style) {
            var color = style.color || '';
            if (!domOverlayColorAlphaZero(color)) return color || '#ffffff';
            var clip = style.webkitBackgroundClip || style.backgroundClip || '';
            if (clip && clip.indexOf('text') !== -1
              && style.backgroundImage && style.backgroundImage !== 'none') {
              var match = style.backgroundImage.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/i);
              if (match) return match[0];
            }
            return '#ffffff';
          }

          function domOverlayStyleSnapshot(style) {
            return {
              fontFamily: style.fontFamily || 'sans-serif',
              fontSize: parseFloat(style.fontSize) || 14,
              fontStyle: style.fontStyle || 'normal',
              fontWeight: style.fontWeight || '400',
              color: domOverlayResolveTextColor(style),
              letterSpacing: style.letterSpacing && style.letterSpacing !== 'normal' ? style.letterSpacing : '',
              textTransform: style.textTransform || 'none',
              textDecoration: style.textDecorationLine || style.textDecoration || '',
              textShadow: style.textShadow && style.textShadow !== 'none' ? style.textShadow : '',
              whiteSpace: style.whiteSpace || 'normal'
            };
          }

          function domOverlayTransformText(text, style) {
            var value = text;
            var space = style.whiteSpace || 'normal';
            if (space.indexOf('pre') !== 0) value = value.replace(/\s+/g, ' ');
            value = value.replace(/^[ \t]+|[ \t]+$/g, '');
            if (!value) return '';
            if (style.textTransform === 'uppercase') value = value.toUpperCase();
            else if (style.textTransform === 'lowercase') value = value.toLowerCase();
            else if (style.textTransform === 'capitalize') {
              value = value.replace(/(^|\s)([^\s])/g, function (match, prefix, first) {
                return prefix + first.toUpperCase();
              });
            }
            return value;
          }

          function domOverlayRangeRects(node) {
            var rects = [];
            try {
              var range = document.createRange();
              range.selectNodeContents(node);
              var list = range.getClientRects ? range.getClientRects() : [];
              for (var i = 0; i < list.length; i += 1) {
                var rect = list[i];
                if (rect && rect.height > 0 && rect.width >= 0) {
                  rects.push({
                    left: rect.left,
                    top: rect.top,
                    right: rect.right,
                    bottom: rect.bottom,
                    width: rect.width,
                    height: rect.height
                  });
                }
              }
            } catch (error) { /* 忽略 */ }
            return rects;
          }

          function domOverlayLineForText(node, style) {
            var raw = node.nodeValue || '';
            var text = domOverlayTransformText(raw, style);
            if (!text) return [];
            var rects = domOverlayRangeRects(node);
            if (!rects.length) return [];

            if (rects.length === 1 || raw.length > 2000) {
              var only = rects[0];
              return [{
                text: text,
                x: only.left,
                top: only.top,
                width: only.width,
                right: only.right,
                bottom: only.bottom,
                height: only.height
              }];
            }

            /* 多行：按字符 client rect 的 top 还原每一行，保证换行位置与页面一致。 */
            var chars = [];
            try {
              var range = document.createRange();
              for (var i = 0; i < raw.length; i += 1) {
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                var cr = range.getBoundingClientRect();
                if (!cr || cr.height <= 0) continue;
                chars.push({
                  ch: raw.charAt(i),
                  left: cr.left,
                  top: cr.top,
                  right: cr.right,
                  bottom: cr.bottom,
                  width: cr.width
                });
              }
            } catch (error) { chars = []; }
            if (!chars.length) {
              return [{
                text: text,
                x: rects[0].left,
                top: rects[0].top,
                width: rects[0].width,
                right: rects[0].right,
                bottom: rects[0].bottom,
                height: rects[0].height
              }];
            }

            var lines = [];
            var current = null;

            function flush() {
              if (!current) return;
              var lineText = '';
              var minTop = Infinity;
              var maxBottom = -Infinity;
              var maxRight = -Infinity;
              var firstVisible = -1;
              for (var k = 0; k < current.chars.length; k += 1) {
                var item = current.chars[k];
                lineText += item.ch;
                if (item.width > 0.4) {
                  if (firstVisible === -1) firstVisible = k;
                  if (minTop > item.top) minTop = item.top;
                  if (maxBottom < item.bottom) maxBottom = item.bottom;
                  if (maxRight < item.right) maxRight = item.right;
                }
              }
              var normalized = domOverlayTransformText(lineText, style);
              if (normalized && firstVisible !== -1) {
                var lineX = current.chars[firstVisible].left;
                lines.push({
                  text: normalized,
                  x: lineX,
                  top: minTop,
                  width: Math.max(0, maxRight - lineX),
                  right: maxRight,
                  bottom: maxBottom,
                  height: Math.max(1, maxBottom - minTop)
                });
              }
              current = null;
            }

            for (var c = 0; c < chars.length; c += 1) {
              var item = chars[c];
              if (!current) current = { top: item.top, chars: [] };
              else if (Math.abs(item.top - current.top) > 2) {
                flush();
                current = { top: item.top, chars: [] };
              }
              current.chars.push(item);
            }
            flush();
            return lines;
          }

          function domOverlayRoundRect(context, x, y, width, height, radius) {
            var r = Math.max(0, Math.min(radius || 0, Math.min(width, height) / 2));
            context.beginPath();
            if (typeof context.roundRect === 'function') {
              context.roundRect(x, y, width, height, r);
              return;
            }
            context.moveTo(x + r, y);
            context.lineTo(x + width - r, y);
            context.quadraticCurveTo(x + width, y, x + width, y + r);
            context.lineTo(x + width, y + height - r);
            context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
            context.lineTo(x + r, y + height);
            context.quadraticCurveTo(x, y + height, x, y + height - r);
            context.lineTo(x, y + r);
            context.quadraticCurveTo(x, y, x + r, y);
            context.closePath();
          }

          function domOverlayShadowValues(value) {
            if (!value || value === 'none') return null;
            if (/inset/i.test(value)) return null;
            var lengths = value.match(/-?\d*\.?\d+px/g);
            if (!lengths || lengths.length < 2) return null;
            var colorPart = value.replace(/-?\d*\.?\d+px/g, '').trim();
            return {
              color: colorPart || 'rgba(0, 0, 0, 0.35)',
              x: parseFloat(lengths[0]) || 0,
              y: parseFloat(lengths[1]) || 0,
              blur: lengths[2] ? (parseFloat(lengths[2]) || 0) : 0
            };
          }

          function domOverlayCollect() {
            var viewport = {
              width: Math.max(1, window.innerWidth || 1),
              height: Math.max(1, window.innerHeight || 1)
            };
            var overlay = { viewport: viewport, backgrounds: [], texts: [] };
            var backgroundElements = [];
            var backgroundOrder = 0;
            var svgTextSeen = [];
            var pseudoSeen = [];

            function addBackground(element, depth, style) {
              if (!element || backgroundElements.indexOf(element) !== -1) return;
              var rect = element.getBoundingClientRect();
              if (!(rect.width > 0) || !(rect.height > 0)) return;
              if (rect.bottom < 0 || rect.top > viewport.height || rect.right < 0 || rect.left > viewport.width) return;
              backgroundElements.push(element);
              backgroundOrder += 1;
              overlay.backgrounds.push({
                x: rect.left,
                y: rect.top,
                width: rect.width,
                height: rect.height,
                radius: parseFloat(style.borderTopLeftRadius) || 0,
                fill: domOverlayColorVisible(style.backgroundColor) ? style.backgroundColor : '',
                borderColor: domOverlayColorVisible(style.borderTopColor) ? style.borderTopColor : '',
                borderWidth: Math.max(
                  parseFloat(style.borderTopWidth) || 0,
                  parseFloat(style.borderRightWidth) || 0,
                  parseFloat(style.borderBottomWidth) || 0,
                  parseFloat(style.borderLeftWidth) || 0
                ),
                borderStyle: style.borderTopStyle || 'none',
                shadow: domOverlayShadowValues(style.boxShadow),
                opacity: domOverlayEffectiveOpacity(element),
                depth: depth,
                order: backgroundOrder
              });
            }

            function processTextNode(node) {
              var raw = node.nodeValue || '';
              if (!raw.replace(/\s+/g, '')) return;
              var element = node.parentElement;
              if (!element || domOverlaySkipElement(element)) return;

              /* SVG <text> 的 Range 行框并不可靠，按整个 <text> 元素重绘一次。 */
              if (element.namespaceURI === 'http://www.w3.org/2000/svg') {
                var svgTextElement = null;
                var svgNode = element;
                while (svgNode && svgNode !== document.body) {
                  if (svgNode.tagName && String(svgNode.tagName).toLowerCase() === 'text') {
                    svgTextElement = svgNode;
                    break;
                  }
                  svgNode = domOverlayParentElement(svgNode);
                }
                if (!svgTextElement || svgTextSeen.indexOf(svgTextElement) !== -1) return;
                svgTextSeen.push(svgTextElement);
                var svgLabel = (svgTextElement.textContent || '').replace(/\s+/g, ' ').trim();
                if (!svgLabel) return;
                var svgStyle = window.getComputedStyle ? window.getComputedStyle(svgTextElement) : null;
                var svgRect = svgTextElement.getBoundingClientRect();
                if (!svgStyle || !(svgRect.width > 0) || !(svgRect.height > 0)) return;
                if (svgRect.bottom < 0 || svgRect.top > viewport.height
                  || svgRect.right < 0 || svgRect.left > viewport.width) return;
                var svgOpacity = domOverlayEffectiveOpacity(svgTextElement);
                if (svgOpacity <= 0.01) return;
                var svgFontSize = parseFloat(svgStyle.fontSize) || 16;
                try {
                  var svgBox = svgTextElement.getBBox ? svgTextElement.getBBox() : null;
                  if (svgBox && svgBox.height > 0) {
                    svgFontSize *= svgRect.height / svgBox.height;
                  }
                } catch (error) { /* 忽略 */ }
                var svgFill = svgStyle.fill && svgStyle.fill !== 'none' && !/^url\(/i.test(svgStyle.fill)
                  ? svgStyle.fill
                  : (svgStyle.color || '#ffffff');
                var svgTextStyle = domOverlayStyleSnapshot(svgStyle);
                svgTextStyle.color = svgFill;
                svgTextStyle.fontSize = svgFontSize;
                overlay.texts.push({
                  text: svgLabel,
                  x: svgRect.left,
                  top: svgRect.top,
                  width: svgRect.width,
                  right: svgRect.right,
                  bottom: svgRect.bottom,
                  height: svgRect.height,
                  style: svgTextStyle,
                  opacity: svgOpacity,
                  clip: { x: svgRect.left, y: svgRect.top, width: svgRect.width, height: svgRect.height }
                });
                return;
              }

              var style = window.getComputedStyle ? window.getComputedStyle(element) : null;
              if (!style) return;
              if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return;
              if (Number(style.opacity) === 0) return;

              var opacity = domOverlayEffectiveOpacity(element);
              if (opacity <= 0.01) return;

              var textStyle = domOverlayStyleSnapshot(style);
              var lines = domOverlayLineForText(node, textStyle);
              if (!lines.length) return;

              var elementRect = element.getBoundingClientRect();
              var hasElementBox = elementRect.width > 0 && elementRect.height > 0;
              var visible = false;
              if (hasElementBox) {
                visible = !(elementRect.bottom < 0 || elementRect.top > viewport.height
                  || elementRect.right < 0 || elementRect.left > viewport.width);
              } else {
                /* display:contents 等零尺寸元素：用文字行框判断是否在视口内 */
                for (var vi = 0; vi < lines.length; vi += 1) {
                  var check = lines[vi];
                  var checkBottom = check.bottom !== undefined ? check.bottom : (check.top + check.height);
                  var checkRight = check.right !== undefined ? check.right : (check.x + (check.width || 0));
                  if (checkBottom >= 0 && check.top <= viewport.height
                    && checkRight >= 0 && check.x <= viewport.width) {
                    visible = true;
                    break;
                  }
                }
              }
              if (!visible) return;

              var clip = hasElementBox ? {
                x: elementRect.left,
                y: elementRect.top,
                width: elementRect.width,
                height: elementRect.height
              } : null;
              for (var i = 0; i < lines.length; i += 1) {
                var line = lines[i];
                line.style = textStyle;
                line.opacity = opacity;
                line.clip = clip;
                overlay.texts.push(line);
              }

              var parent = element;
              var depth = 0;
              while (parent && parent !== document.body && parent !== document.documentElement && depth < 8) {
                var parentStyle = window.getComputedStyle ? window.getComputedStyle(parent) : null;
                if (parentStyle && domOverlayHasBackground(parent, parentStyle)
                  && !domOverlayContainsCanvas(parent)) {
                  addBackground(parent, depth, parentStyle);
                }
                parent = domOverlayParentElement(parent);
                depth += 1;
              }
            }

            function visitTextRoot(root) {
              if (!root) return;
              try {
                var shadowWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
                while (shadowWalker.nextNode()) processTextNode(shadowWalker.currentNode);
                var shadowHosts = root.querySelectorAll ? root.querySelectorAll('*') : [];
                for (var e = 0; e < shadowHosts.length; e += 1) {
                  var host = shadowHosts[e];
                  if (host.shadowRoot) visitTextRoot(host.shadowRoot);
                }
              } catch (error) { /* 忽略 */ }
            }

            visitTextRoot(document.body);

            /* 空元素上的 ::before / ::after 文字标签（徽标、状态标签等）。 */
            function pseudoContentString(value) {
              if (!value || value === 'none' || value === 'normal') return '';
              var match = /^["'](.*)["']$/.exec(value);
              return match ? match[1] : '';
            }

            function addPseudoLabel(element, style) {
              if (!style) return;
              var text = pseudoContentString(style.content);
              if (!text) return;
              var rect = element.getBoundingClientRect();
              if (!(rect.width > 0) || !(rect.height > 0)) return;
              if (rect.bottom < 0 || rect.top > viewport.height || rect.right < 0 || rect.left > viewport.width) return;
              var opacity = domOverlayEffectiveOpacity(element)
                * (isFinite(Number(style.opacity)) ? Number(style.opacity) : 1);
              if (opacity <= 0.01) return;
              var textStyle = domOverlayStyleSnapshot(style);
              var textValue = domOverlayTransformText(text, textStyle);
              if (!textValue) return;
              var fontSize = parseFloat(style.fontSize) || 14;
              overlay.texts.push({
                text: textValue,
                x: rect.left + (parseFloat(style.paddingLeft) || 0),
                top: rect.top + (rect.height - fontSize) / 2,
                width: rect.width,
                right: rect.right,
                bottom: rect.bottom,
                height: fontSize * 1.2,
                style: textStyle,
                opacity: opacity,
                clip: { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
              });
              if (domOverlayHasBackground(element, style)) {
                addBackground(element, 0, style);
              }
            }

            function visitPseudoRoot(root) {
              if (!root) return;
              try {
                var pseudoElements = root.querySelectorAll ? root.querySelectorAll('*') : [];
                for (var e = 0; e < pseudoElements.length; e += 1) {
                  var element = pseudoElements[e];
                  if (element.shadowRoot) visitPseudoRoot(element.shadowRoot);
                  if (domOverlaySkipElement(element) || element.childElementCount > 0) continue;
                  if (pseudoSeen.indexOf(element) !== -1) continue;
                  var hasDirectText = false;
                  for (var c = element.firstChild; c; c = c.nextSibling) {
                    if (c.nodeType === 3 && c.nodeValue && c.nodeValue.replace(/\s+/g, '')) {
                      hasDirectText = true;
                      break;
                    }
                  }
                  if (hasDirectText) continue;
                  var rect = element.getBoundingClientRect();
                  if (!(rect.width > 0) || !(rect.height > 0)) continue;
                  if (rect.bottom < 0 || rect.top > viewport.height || rect.right < 0 || rect.left > viewport.width) continue;
                  pseudoSeen.push(element);
                  if (window.getComputedStyle) {
                    addPseudoLabel(element, window.getComputedStyle(element, '::before'));
                    addPseudoLabel(element, window.getComputedStyle(element, '::after'));
                  }
                }
              } catch (error) { /* 忽略 */ }
            }

            visitPseudoRoot(document.body);

            overlay.backgrounds.sort(function (a, b) {
              return a.depth - b.depth || a.order - b.order;
            });
            return overlay;
          }

          function domOverlayPaint(context, outputWidth, outputHeight, overlay, sourceRect) {
            if (!overlay || !context) return;
            var vw = overlay.viewport.width;
            var vh = overlay.viewport.height;
            if (!(vw > 0) || !(vh > 0)) return;
            var src = sourceRect || { x: 0, y: 0, width: vw, height: vh };
            if (!(src.width > 0) || !(src.height > 0)) src = { x: 0, y: 0, width: vw, height: vh };

            context.save();
            context.translate(-src.x * (outputWidth / src.width), -src.y * (outputHeight / src.height));
            context.scale(outputWidth / src.width, outputHeight / src.height);
            context.textAlign = 'left';
            context.textBaseline = 'middle';

            for (var b = 0; b < overlay.backgrounds.length; b += 1) {
              var bg = overlay.backgrounds[b];
              if (!(bg.width > 0) || !(bg.height > 0)) continue;
              if (!bg.fill && !(bg.borderWidth > 0 && bg.borderStyle !== 'none' && bg.borderColor)) continue;
              context.save();
              context.globalAlpha = bg.opacity;
              if (bg.shadow) {
                context.shadowColor = bg.shadow.color;
                context.shadowBlur = bg.shadow.blur;
                context.shadowOffsetX = bg.shadow.x;
                context.shadowOffsetY = bg.shadow.y;
              }
              domOverlayRoundRect(context, bg.x, bg.y, bg.width, bg.height, bg.radius);
              if (bg.fill) {
                context.fillStyle = bg.fill;
                context.fill();
              }
              if (bg.borderWidth > 0 && bg.borderStyle !== 'none' && bg.borderColor) {
                context.lineWidth = bg.borderWidth;
                context.strokeStyle = bg.borderColor;
                context.stroke();
              }
              context.restore();
            }

            for (var t = 0; t < overlay.texts.length; t += 1) {
              var line = overlay.texts[t];
              if (!line.text) continue;
              var ts = line.style;
              context.save();
              context.globalAlpha = line.opacity;
              context.font = ts.fontStyle + ' ' + ts.fontWeight + ' ' + ts.fontSize + 'px ' + ts.fontFamily;
              context.fillStyle = ts.color;
              if (ts.letterSpacing && 'letterSpacing' in context) {
                try { context.letterSpacing = ts.letterSpacing; } catch (error) { /* 忽略 */ }
              }
              var shadow = domOverlayShadowValues(ts.textShadow);
              if (shadow) {
                context.shadowColor = shadow.color;
                context.shadowBlur = shadow.blur;
                context.shadowOffsetX = shadow.x;
                context.shadowOffsetY = shadow.y;
              }
              if (line.clip && line.clip.width > 0 && line.clip.height > 0) {
                context.beginPath();
                context.rect(line.clip.x, line.clip.y, line.clip.width, line.clip.height);
                context.clip();
              }
              var baseline = line.top + line.height / 2;
              try { context.fillText(line.text, line.x, baseline); } catch (error) { /* 忽略 */ }
              if (ts.textDecoration && ts.textDecoration.indexOf('underline') !== -1) {
                var textWidth = 0;
                try { textWidth = context.measureText(line.text).width; } catch (error) { textWidth = 0; }
                if (textWidth > 0) {
                  context.strokeStyle = ts.color;
                  context.lineWidth = Math.max(1, ts.fontSize * 0.06);
                  context.beginPath();
                  context.moveTo(line.x, baseline + ts.fontSize * 0.34);
                  context.lineTo(line.x + textWidth, baseline + ts.fontSize * 0.34);
                  context.stroke();
                }
              }
              context.restore();
            }

            context.restore();
          }

          /* 主 canvas 之上可能还有一层 2D HUD canvas（文字标签），录屏默认只画主
           * canvas。这里收集 DOM 顺序在主 canvas 之后的可见 canvas，一起合成。 */
          function domOverlayVisibleCanvases(sourceCanvas) {
            var result = [];
            try {
              var canvases = document.querySelectorAll('canvas');
              var sourceIndex = -1;
              for (var i = 0; i < canvases.length; i += 1) {
                if (canvases[i] === sourceCanvas) { sourceIndex = i; break; }
              }
              if (sourceIndex < 0) return result;
              var vw = Math.max(1, window.innerWidth || 1);
              var vh = Math.max(1, window.innerHeight || 1);
              for (var j = sourceIndex + 1; j < canvases.length; j += 1) {
                var canvas = canvases[j];
                var style = window.getComputedStyle ? window.getComputedStyle(canvas) : null;
                if (style && (style.display === 'none' || style.visibility === 'hidden'
                  || Number(style.opacity) === 0)) continue;
                var rect = canvas.getBoundingClientRect();
                if (!(rect.width > 0) || !(rect.height > 0)) continue;
                if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
                result.push({
                  canvas: canvas,
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height
                });
              }
              /* 开场镜像必须画在主 canvas 之后；即使它先出现在 DOM 里，
                 也补进列表，保证录制开头 2 秒有封面。 */
              var introMirror = document.getElementById('__ml_intro_mirror__');
              if (introMirror) {
                var hasMirror = false;
                for (var m = 0; m < result.length; m += 1) {
                  if (result[m].canvas === introMirror) { hasMirror = true; break; }
                }
                if (!hasMirror) {
                  var mirrorStyle = window.getComputedStyle ? window.getComputedStyle(introMirror) : null;
                  var mirrorRect = introMirror.getBoundingClientRect();
                  if (!(mirrorStyle && (mirrorStyle.display === 'none' || mirrorStyle.visibility === 'hidden'
                    || Number(mirrorStyle.opacity) === 0))
                    && mirrorRect.width > 0 && mirrorRect.height > 0
                    && mirrorRect.bottom >= 0 && mirrorRect.top <= vh
                    && mirrorRect.right >= 0 && mirrorRect.left <= vw) {
                    result.push({
                      canvas: introMirror,
                      left: mirrorRect.left,
                      top: mirrorRect.top,
                      width: mirrorRect.width,
                      height: mirrorRect.height
                    });
                  }
                }
              }
            } catch (error) { /* 忽略 */ }
            return result;
          }

          function domOverlayPaintCanvases(context, outputWidth, outputHeight, canvases) {
            if (!canvases || !canvases.length) return;
            var vw = Math.max(1, window.innerWidth || 1);
            var vh = Math.max(1, window.innerHeight || 1);
            var sx = outputWidth / vw;
            var sy = outputHeight / vh;
            for (var i = 0; i < canvases.length; i += 1) {
              var item = canvases[i];
              if (!item || !item.canvas) continue;
              try {
                context.drawImage(item.canvas, item.left * sx, item.top * sy, item.width * sx, item.height * sy);
              } catch (error) { /* 单张叠加 canvas 失败不影响录制 */ }
            }
          }

          /* ---------- 录制期间复用 DOM 标签缓存 ---------- */
          var recordingDomOverlay = { cache: null, timer: 0, frame: 0 };

          function stopRecordingDomOverlay() {
            if (recordingDomOverlay.timer) {
              try { window.clearInterval(recordingDomOverlay.timer); } catch (error) { /* 忽略 */ }
              recordingDomOverlay.timer = 0;
            }
            recordingDomOverlay.cache = null;
            recordingDomOverlay.frame = 0;
          }

          function startRecordingDomOverlay() {
            stopRecordingDomOverlay();
            try { recordingDomOverlay.cache = domOverlayCollect(); } catch (error) { recordingDomOverlay.cache = null; }
          }

          function paintRecordingDomOverlay(context, width, height) {
            /* 标签刷新跟随视频帧，不依赖 setInterval（后台标签页会节流定时器），
             * 保证录制过程中出现 / 更新的标签都能写进后续帧。 */
            recordingDomOverlay.frame += 1;
            if (!recordingDomOverlay.cache || recordingDomOverlay.frame % 15 === 0) {
              try {
                recordingDomOverlay.cache = domOverlayCollect();
              } catch (error) { /* 保留上一份缓存 */ }
            }
            if (!recordingDomOverlay.cache) return;
            try {
              domOverlayPaint(context, width, height, recordingDomOverlay.cache, null);
            } catch (error) { /* 忽略 */ }
          }

          /* ------------------------------------------------------------------------
           * 5. 截图实现：把所有可见 canvas 按 DOM 顺序合成到一张画布
           * ---------------------------------------------------------------------- */
          function captureScreenshot(payload) {
            var options = payload || {};
            var items = collectCanvases();
            if (!items.length) throw new Error('当前页面没有可截图的 canvas 元素');

            var minLeft = Infinity;
            var minTop = Infinity;
            var maxRight = -Infinity;
            var maxBottom = -Infinity;
            for (var i = 0; i < items.length; i += 1) {
              /* 开场镜像覆盖整个视口，不参与截图裁切范围；主画布仍是裁切依据 */
              if (items[i].canvas && items[i].canvas.id === '__ml_intro_mirror__') continue;
              var rect = items[i].rect;
              if (rect.left < minLeft) minLeft = rect.left;
              if (rect.top < minTop) minTop = rect.top;
              if (rect.right > maxRight) maxRight = rect.right;
              if (rect.bottom > maxBottom) maxBottom = rect.bottom;
            }

            var width = maxRight - minLeft;
            var height = maxBottom - minTop;
            if (!(width > 0) || !(height > 0)) throw new Error('canvas 尺寸无效，无法截图');

            var defaultScale = Math.min(window.devicePixelRatio || 1, 2);
            var scale = clampNumber(options.scale, 1, 3, defaultScale);
            var output = document.createElement('canvas');
            output.width = Math.max(1, Math.round(width * scale));
            output.height = Math.max(1, Math.round(height * scale));

            var context = output.getContext('2d');
            if (!context) throw new Error('无法创建 2D 画布上下文');

            var background = options.background || pageBackgroundColor();
            if (background) {
              context.fillStyle = background;
              context.fillRect(0, 0, output.width, output.height);
            }

            for (var j = 0; j < items.length; j += 1) {
              var item = items[j];
              var offsetX = (item.rect.left - minLeft) * scale;
              var offsetY = (item.rect.top - minTop) * scale;
              try {
                context.drawImage(
                  item.canvas,
                  offsetX,
                  offsetY,
                  item.rect.width * scale,
                  item.rect.height * scale
                );
              } catch (error) {
                throw new Error('读取 canvas 像素失败：' + (error && error.message ? error.message : error));
              }
            }

            /* 开场镜像最后画，确保截图里封面压在主画布之上 */
            try {
              var introMirror = document.getElementById('__ml_intro_mirror__');
              if (introMirror) {
                var mirrorRect = introMirror.getBoundingClientRect();
                if (mirrorRect.width > 0 && mirrorRect.height > 0) {
                  context.drawImage(
                    introMirror,
                    (mirrorRect.left - minLeft) * scale,
                    (mirrorRect.top - minTop) * scale,
                    mirrorRect.width * scale,
                    mirrorRect.height * scale
                  );
                }
              }
            } catch (error) { /* 封面镜像失败不影响截图主体 */ }

            /* LeaferJS 只把图形绘制到 canvas，页面里由 HTML 承载的标题、HUD、
             * 按钮文案都不在画布像素里，这里按视口坐标重绘到截图上。 */
            try {
              var domOverlay = domOverlayCollect();
              if (domOverlay && domOverlay.texts.length) {
                domOverlayPaint(context, output.width, output.height, domOverlay, {
                  x: minLeft,
                  y: minTop,
                  width: width,
                  height: height
                });
              }
            } catch (error) { /* 标签绘制失败不影响截图主体 */ }

            var mimeType = options.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
            var quality = clampNumber(options.quality, 0.1, 1, 0.95);
            var dataUrl = output.toDataURL(mimeType, quality);

            return {
              dataUrl: dataUrl,
              mimeType: mimeType,
              width: output.width,
              height: output.height,
              size: dataUrlByteSize(dataUrl)
            };
          }

          /* ------------------------------------------------------------------------
           * 6. 录制实现（canvas 合成器 + captureStream + 页面音频 + MediaRecorder）
           * ---------------------------------------------------------------------- */
          var recorderState = {
            recorder: null,
            stream: null,
            canvasStream: null,
            audioCapture: null,
            compositor: null,
            chunks: [],
            mimeType: '',
            startedAt: 0,
            pausedAt: 0,
            pausedDuration: 0,
            timerId: 0,
            stopRequest: null,
            fps: 30,
            targetWidth: 0,
            targetHeight: 0
          };

          function recordingDurationMs() {
            if (!recorderState.recorder) return 0;
            var end = recorderState.pausedAt || Date.now();
            return Math.max(0, end - recorderState.startedAt - recorderState.pausedDuration);
          }

          function stopProgressTimer() {
            if (recorderState.timerId) {
              window.clearInterval(recorderState.timerId);
              recorderState.timerId = 0;
            }
          }

          function postProgress() {
            if (!recorderState.recorder) return;
            postToParent('progress', null, 'recording', {
              state: recorderState.pausedAt ? 'paused' : 'recording',
              duration: recordingDurationMs() / 1000
            });
          }

          function startProgressTimer() {
            stopProgressTimer();
            recorderState.timerId = window.setInterval(postProgress, 500);
          }

          function stopStreamTracks(stream) {
            if (!stream) return;
            try {
              var tracks = stream.getTracks ? stream.getTracks() : [];
              for (var i = 0; i < tracks.length; i += 1) {
                try {
                  tracks[i].stop();
                } catch (error) {
                  /* 忽略 */ }
              }
            } catch (error) {
              /* 忽略 */ }
          }

          function stopCanvasStream() {
            if (!recorderState.canvasStream) return;
            stopStreamTracks(recorderState.canvasStream);
            recorderState.canvasStream = null;
          }

          /**
           * 录制输出尺寸：沿用主 canvas 的像素尺寸（LeaferJS 已按设备像素比渲染），
           * 这样加上 DOM 标签合成后分辨率与原先直接 captureStream 一致；仅做
           * 16–4096 的安全钳制，并把宽高取偶，避免部分编码器拒绝奇数边长。
           */
          function recordingTargetSize(canvas) {
            var width = canvas && canvas.width ? Math.round(canvas.width) : 0;
            var height = canvas && canvas.height ? Math.round(canvas.height) : 0;
            if (!(width > 0)) width = Math.max(1, Math.round(window.innerWidth || 1));
            if (!(height > 0)) height = Math.max(1, Math.round(window.innerHeight || 1));

            var longest = Math.max(width, height);
            if (longest > 4096) {
              var ratio = 4096 / longest;
              width = Math.round(width * ratio);
              height = Math.round(height * ratio);
            }

            return {
              width: Math.min(4096, Math.max(16, Math.round(width / 2) * 2)),
              height: Math.min(4096, Math.max(16, Math.round(height / 2) * 2))
            };
          }

          /**
           * 录制合成器：把 LeaferJS canvas 逐帧画到输出尺寸的 2D 画布上，再叠加
           * 页面中的 DOM 文字标签，最后从这张画布 captureStream。这样录制过程中
           * 才出现或更新的标签也能写进后续帧，而不是只录到 canvas 像素。
           */
          function createRecordingCompositor(sourceCanvas, target) {
            if (!sourceCanvas || !target) return null;
            var output = document.createElement('canvas');
            output.width = target.width;
            output.height = target.height;
            var context = output.getContext('2d');
            if (!context) return null;

            var overlayCanvases = domOverlayVisibleCanvases(sourceCanvas);
            var overlayFrame = 0;
            var background = pageBackgroundColor();
            var sourceWidth = sourceCanvas.width || target.width;
            var sourceHeight = sourceCanvas.height || target.height;
            var scale = Math.min(target.width / sourceWidth, target.height / sourceHeight);
            var drawWidth = Math.max(1, sourceWidth * scale);
            var drawHeight = Math.max(1, sourceHeight * scale);
            var offsetX = (target.width - drawWidth) / 2;
            var offsetY = (target.height - drawHeight) / 2;
            var rafId = 0;
            var stopped = false;

            function drawFrame() {
              if (stopped) return;
              rafId = window.requestAnimationFrame(drawFrame);
              overlayFrame += 1;
              if (overlayFrame % 30 === 0) {
                overlayCanvases = domOverlayVisibleCanvases(sourceCanvas);
              }
              try {
                context.clearRect(0, 0, target.width, target.height);
                if (background) {
                  context.fillStyle = background;
                  context.fillRect(0, 0, target.width, target.height);
                }
                context.drawImage(sourceCanvas, offsetX, offsetY, drawWidth, drawHeight);
                domOverlayPaintCanvases(context, target.width, target.height, overlayCanvases);
                paintRecordingDomOverlay(context, target.width, target.height);
              } catch (error) { /* 单帧失败不终止录制 */ }
            }

            drawFrame();

            return {
              canvas: output,
              width: target.width,
              height: target.height,
              stop: function() {
                stopped = true;
                if (rafId) {
                  try {
                    window.cancelAnimationFrame(rafId);
                  } catch (error) {
                    /* 忽略 */ }
                }
                rafId = 0;
              }
            };
          }

          /**
           * 采集页面中 <audio>/<video> 元素的声音。
           * 通过元素的 captureStream() 取得音频轨，不改变元素本身的播放与音量。
           * 已被 createMediaElementSource 接入 Web Audio 的元素会跳过，避免重复采集。
           */
          function collectMediaElementAudio(audioCapture) {
            var elements = document.querySelectorAll('audio, video');
            for (var i = 0; i < elements.length; i += 1) {
              var element = elements[i];
              if (webAudioMediaElements && webAudioMediaElements.has(element)) continue;

              var capture = element.captureStream || element.mozCaptureStream;
              if (typeof capture !== 'function') continue;

              var elementStream;
              try {
                elementStream = capture.call(element);
              } catch (error) {
                continue;
              }

              var audioTracks = elementStream.getAudioTracks ? elementStream.getAudioTracks() : [];
              if (!audioTracks.length) {
                stopStreamTracks(elementStream);
                continue;
              }

              /* <video> 的 video 轨道用不到，立即停止以释放资源 */
              var videoTracks = elementStream.getVideoTracks ? elementStream.getVideoTracks() : [];
              for (var j = 0; j < videoTracks.length; j += 1) {
                try {
                  videoTracks[j].stop();
                } catch (error) {
                  /* 忽略 */ }
              }

              audioCapture.mediaStreams.push(elementStream);
              audioCapture.sources.push({
                stream: elementStream,
                kind: 'media',
                element: element
              });
            }
          }

          /**
           * 采集 Web Audio 旁路的音频轨。
           * 即使当前还没有节点连接，只要 AudioContext 已在运行，也先纳入采集，
           * 这样录制过程中才开始播放的声音也能进入同一个音频轨。
           */
          function collectWebAudioAudio(audioCapture) {
            for (var i = 0; i < audioTapRecords.length; i += 1) {
              var record = audioTapRecords[i];
              var context = record.context;
              if (!record.nodes.length && !(context && context.state === 'running')) continue;

              var tracks = record.destination &&
                record.destination.stream &&
                record.destination.stream.getAudioTracks ?
                record.destination.stream.getAudioTracks() :
                [];
              if (!tracks.length) continue;

              audioCapture.sources.push({
                stream: record.destination.stream,
                kind: 'webaudio',
                context: context
              });
            }
          }

          /**
           * 多路音频混音：
           * 优先复用页面中已经运行的 AudioContext（避免跨域 iframe 新建的上下文被
           * 自动播放策略挂起），把每一路音频通过 MediaStreamAudioSourceNode 汇入
           * 同一个 MediaStreamAudioDestinationNode，最终只取一条音频轨交给
           * MediaRecorder，从而和视频轨共用同一录制时间轴。
           */
          function setupAudioMixer(audioCapture) {
            var mixerContext = null;

            for (var i = 0; i < audioTapRecords.length; i += 1) {
              var record = audioTapRecords[i];
              if (record.context && record.context.state === 'running') {
                mixerContext = record.context;
                break;
              }
            }

            var ownsContext = false;
            if (!mixerContext) {
              var AudioContextCtor = window.AudioContext || window.webkitAudioContext;
              if (AudioContextCtor) {
                try {
                  mixerContext = new AudioContextCtor();
                  ownsContext = true;
                } catch (error) {
                  mixerContext = null;
                }
              }
            }

            if (!mixerContext) return;

            var mixerDestination = null;
            try {
              mixerDestination = mixerContext.createMediaStreamDestination();
            } catch (error) {
              mixerDestination = null;
            }

            if (!mixerDestination) {
              if (ownsContext) {
                try {
                  mixerContext.close();
                } catch (error) {
                  /* 忽略 */ }
              }
              return;
            }

            try {
              if (mixerContext.state === 'suspended' && typeof mixerContext.resume === 'function') {
                var resumeResult = mixerContext.resume();
                if (resumeResult && typeof resumeResult.catch === 'function') {
                  resumeResult.catch(function() {
                    /* 无用户手势时可能继续保持挂起 */ });
                }
              }
            } catch (error) {
              /* 忽略 */ }

            var mixerNodes = [];
            for (var j = 0; j < audioCapture.sources.length; j += 1) {
              try {
                var sourceNode = mixerContext.createMediaStreamSource(audioCapture.sources[j].stream);
                sourceNode.connect(mixerDestination);
                mixerNodes.push(sourceNode);
              } catch (error) {
                /* 单路失败不影响其他音频 */ }
            }

            var mixedTracks = mixerDestination.stream && mixerDestination.stream.getAudioTracks ?
              mixerDestination.stream.getAudioTracks() :
              [];

            if (mixerNodes.length && mixedTracks.length) {
              audioCapture.track = mixedTracks[0];
              audioCapture.mode = 'mixed';
              audioCapture.mixerContext = mixerContext;
              audioCapture.mixerDestination = mixerDestination;
              audioCapture.mixerNodes = mixerNodes;
              audioCapture.ownsContext = ownsContext;
              return;
            }

            for (var k = 0; k < mixerNodes.length; k += 1) {
              try {
                mixerNodes[k].disconnect();
              } catch (error) {
                /* 忽略 */ }
            }
            stopStreamTracks(mixerDestination.stream);
            if (ownsContext) {
              try {
                mixerContext.close();
              } catch (error) {
                /* 忽略 */ }
            }

            var fallbackTracks = audioCapture.sources[0].stream.getAudioTracks ?
              audioCapture.sources[0].stream.getAudioTracks() :
              [];
            if (fallbackTracks.length) {
              audioCapture.track = fallbackTracks[0];
              audioCapture.mode = 'direct-fallback';
            }
          }

          function createRecordingAudioCapture() {
            var audioCapture = {
              mode: 'none',
              track: null,
              sourceCount: 0,
              sources: [],
              mediaStreams: [],
              mixerContext: null,
              mixerDestination: null,
              mixerNodes: [],
              ownsContext: false,
              disposed: false,
              dispose: null
            };

            try {
              collectMediaElementAudio(audioCapture);
              collectWebAudioAudio(audioCapture);
            } catch (error) {
              /* 音频采集异常不应阻断视频录制 */ }

            audioCapture.sourceCount = audioCapture.sources.length;

            if (audioCapture.sources.length === 1) {
              var singleTracks = audioCapture.sources[0].stream.getAudioTracks ?
                audioCapture.sources[0].stream.getAudioTracks() :
                [];
              if (singleTracks.length) {
                audioCapture.track = singleTracks[0];
                audioCapture.mode = 'direct';
              }
            } else if (audioCapture.sources.length > 1) {
              setupAudioMixer(audioCapture);
            }

            audioCapture.dispose = function() {
              if (audioCapture.disposed) return;
              audioCapture.disposed = true;

              for (var i = 0; i < audioCapture.mixerNodes.length; i += 1) {
                try {
                  audioCapture.mixerNodes[i].disconnect();
                } catch (error) {
                  /* 忽略 */ }
              }
              audioCapture.mixerNodes = [];

              if (audioCapture.mixerDestination) {
                stopStreamTracks(audioCapture.mixerDestination.stream);
              }

              if (audioCapture.ownsContext && audioCapture.mixerContext) {
                try {
                  var closeResult = audioCapture.mixerContext.close();
                  if (closeResult && typeof closeResult.catch === 'function') {
                    closeResult.catch(function() {
                      /* 忽略 */ });
                  }
                } catch (error) {
                  /* 忽略 */ }
              }

              for (var j = 0; j < audioCapture.mediaStreams.length; j += 1) {
                stopStreamTracks(audioCapture.mediaStreams[j]);
              }
              audioCapture.mediaStreams = [];
              audioCapture.mixerContext = null;
              audioCapture.mixerDestination = null;
              audioCapture.track = null;
            };

            return audioCapture;
          }

          function resetRecorderState() {
            stopRecordingDomOverlay();
            stopProgressTimer();
            if (recorderState.audioCapture) {
              try {
                recorderState.audioCapture.dispose();
              } catch (error) {
                /* 忽略 */ }
              recorderState.audioCapture = null;
            }
            if (recorderState.compositor) {
              try {
                recorderState.compositor.stop();
              } catch (error) {
                /* 忽略 */ }
              recorderState.compositor = null;
            }
            stopCanvasStream();
            recorderState.recorder = null;
            recorderState.stream = null;
            recorderState.chunks = [];
            recorderState.mimeType = '';
            recorderState.startedAt = 0;
            recorderState.pausedAt = 0;
            recorderState.pausedDuration = 0;
            recorderState.stopRequest = null;
            recorderState.targetWidth = 0;
            recorderState.targetHeight = 0;
          }

          function pickMimeType(preferred) {
            if (!window.MediaRecorder) return '';
            var candidates = [];
            if (preferred) candidates.push(preferred);
            candidates = candidates.concat([
              'video/webm;codecs=vp9',
              'video/webm;codecs=vp8',
              'video/webm',
              'video/mp4;codecs=avc1.42E01E',
              'video/mp4'
            ]);

            for (var i = 0; i < candidates.length; i += 1) {
              var candidate = candidates[i];
              try {
                if (typeof window.MediaRecorder.isTypeSupported !== 'function' ||
                  window.MediaRecorder.isTypeSupported(candidate)) {
                  return candidate;
                }
              } catch (error) {
                /* 继续尝试 */ }
            }
            return '';
          }

          function blobToDataUrl(blob, callback) {
            if (!window.FileReader) {
              callback('');
              return;
            }
            try {
              var reader = new FileReader();
              reader.onload = function() {
                callback(typeof reader.result === 'string' ? reader.result : '');
              };
              reader.onerror = function() {
                callback('');
              };
              reader.readAsDataURL(blob);
            } catch (error) {
              callback('');
            }
          }

          function finalizeRecording() {
            var stopRequest = recorderState.stopRequest;
            var mimeType = recorderState.mimeType || 'video/webm';
            var duration = recordingDurationMs() / 1000;
            var chunks = recorderState.chunks.slice(0);
            var outputWidth = recorderState.targetWidth || 0;
            var outputHeight = recorderState.targetHeight || 0;
            var blob = null;

            try {
              blob = new Blob(chunks, {
                type: mimeType
              });
            } catch (error) {
              blob = null;
            }

            resetRecorderState();

            /* 文件名由父组件按 accountData.title 统一生成，这里只回传数据本身。 */
            var payload = {
              mimeType: mimeType,
              duration: duration,
              width: outputWidth,
              height: outputHeight,
              size: blob ? blob.size : 0
            };

            if (!stopRequest) {
              /* 非组件主动停止（例如页面销毁）时，只同步状态 */
              postToParent('state', null, 'recording', {
                state: 'stopped',
                duration: duration,
                width: outputWidth,
                height: outputHeight,
                size: payload.size
              });
              return;
            }

            if (blob) {
              payload.blob = blob;
              if (postToParent('success', stopRequest.id, 'stopRecording', payload)) return;

              /* 极端情况下 Blob 无法结构化克隆时，回退成 dataURL */
              blobToDataUrl(blob, function(dataUrl) {
                if (!dataUrl) {
                  postError(stopRequest.id, 'stopRecording', new Error('无法传输录制数据'), 'TRANSFER_FAILED');
                  return;
                }
                delete payload.blob;
                payload.dataUrl = dataUrl;
                postToParent('success', stopRequest.id, 'stopRecording', payload);
              });
              return;
            }

            postError(stopRequest.id, 'stopRecording', new Error('录制数据为空'), 'EMPTY_RECORDING');
          }

          function startRecording(payload) {
            var options = payload || {};
            if (recorderState.recorder) throw new Error('当前已有录制任务正在进行');
            if (!window.MediaRecorder) throw new Error('当前浏览器不支持 MediaRecorder 录制');

            var target = dominantCanvas();
            if (!target) throw new Error('当前页面没有可用于录制的 canvas 元素');
            var canvas = target.canvas;
            if (typeof canvas.captureStream !== 'function') throw new Error('当前浏览器不支持 canvas.captureStream');

            var fps = Math.round(clampNumber(options.fps, 1, 60, 30));
            var bitrate = Math.round(clampNumber(options.bitrate, 250000, 50000000, 12000000));

            /* 录制一律走合成器：即使开始录制的瞬间还没有 DOM 标签，标签也可能在
             * 录制过程中出现 / 更新，只有逐帧合成才能让整段视频都带标签。
             * 合成器不可用时退回直接录制 canvas，保证至少能录到动画本身。 */
            var targetSize = recordingTargetSize(canvas);
            var compositor = createRecordingCompositor(canvas, targetSize);
            var captureTarget = compositor ? compositor.canvas : canvas;
            var canvasStream;

            try {
              canvasStream = captureTarget.captureStream(fps);
            } catch (error) {
              if (compositor) compositor.stop();
              throw new Error('无法创建视频流：' + (error && error.message ? error.message : error));
            }

            /* 录制开始时一次性接入页面现有音频；音频轨和视频轨一起交给同一个
             * MediaRecorder，二者共用同一时间轴，避免分别录制后再对齐。 */
            ensureNarrationAudioForRecording();
            var audioCapture = null;
            try {
              audioCapture = createRecordingAudioCapture();
              if (audioCapture && audioCapture.track && audioCapture.track.readyState === 'ended') {
                audioCapture.track = null;
                audioCapture.mode = 'ended';
              }
            } catch (error) {
              audioCapture = null;
            }

            var combinedTracks = [];
            try {
              var canvasVideoTracks = canvasStream.getVideoTracks ? canvasStream.getVideoTracks() : [];
              for (var t = 0; t < canvasVideoTracks.length; t += 1) combinedTracks.push(canvasVideoTracks[t]);
            } catch (error) {
              /* 忽略 */ }

            if (!combinedTracks.length) {
              stopStreamTracks(canvasStream);
              if (compositor) compositor.stop();
              if (audioCapture) audioCapture.dispose();
              throw new Error('无法从 canvas 获取视频轨道');
            }

            if (audioCapture && audioCapture.track) combinedTracks.push(audioCapture.track);

            var stream;
            try {
              stream = new window.MediaStream(combinedTracks);
            } catch (error) {
              stopStreamTracks(canvasStream);
              if (compositor) compositor.stop();
              if (audioCapture) audioCapture.dispose();
              throw new Error('无法组合音视频流：' + (error && error.message ? error.message : error));
            }

            var mimeType = pickMimeType(options.mimeType);
            var recorderOptions = {
              videoBitsPerSecond: bitrate
            };
            if (audioCapture && audioCapture.track) {
              recorderOptions.audioBitsPerSecond = Math.round(
                clampNumber(options.audioBitrate, 32000, 320000, 128000)
              );
            }
            if (mimeType) recorderOptions.mimeType = mimeType;

            var recorder = null;
            try {
              recorder = new window.MediaRecorder(stream, recorderOptions);
            } catch (firstError) {
              try {
                recorder = new window.MediaRecorder(stream);
              } catch (secondError) {
                stopStreamTracks(canvasStream);
                if (compositor) compositor.stop();
                if (audioCapture) audioCapture.dispose();
                throw new Error('录制初始化失败：' +
                  (secondError && secondError.message ? secondError.message : String(secondError || firstError)));
              }
            }

            recorderState.recorder = recorder;
            recorderState.stream = stream;
            recorderState.canvasStream = canvasStream;
            recorderState.audioCapture = audioCapture;
            recorderState.compositor = compositor;
            recorderState.chunks = [];
            recorderState.mimeType = recorder.mimeType || mimeType || 'video/webm';
            recorderState.startedAt = Date.now();
            recorderState.pausedAt = 0;
            recorderState.pausedDuration = 0;
            recorderState.stopRequest = null;
            recorderState.fps = fps;
            recorderState.targetWidth = targetSize.width;
            recorderState.targetHeight = targetSize.height;

            recorder.ondataavailable = function(event) {
              if (event.data && event.data.size > 0) recorderState.chunks.push(event.data);
            };

            recorder.onerror = function(event) {
              var message = '录制过程中发生错误';
              if (event && event.error && event.error.message) message += '：' + event.error.message;
              var stopRequest = recorderState.stopRequest;
              recorder.onstop = null;
              resetRecorderState();
              postToParent('error', stopRequest && stopRequest.id, 'stopRecording', {
                message: message,
                code: 'RECORDER_ERROR'
              });
            };

            recorder.onstop = function() {
              finalizeRecording();
            };

            if (compositor) startRecordingDomOverlay();

            try {
              recorder.start(1000);
            } catch (error) {
              resetRecorderState();
              throw new Error('录制启动失败：' + (error && error.message ? error.message : error));
            }

            startProgressTimer();

            return {
              mimeType: recorderState.mimeType,
              fps: fps,
              bitrate: bitrate,
              width: recorderState.targetWidth,
              height: recorderState.targetHeight,
              scaled: !!compositor,
              startedAt: recorderState.startedAt,
              audio: {
                included: !!(audioCapture && audioCapture.track),
                mode: audioCapture ? audioCapture.mode : 'none',
                sourceCount: audioCapture ? audioCapture.sourceCount : 0,
                contextState: audioCapture && audioCapture.mixerContext ?
                  audioCapture.mixerContext.state :
                  null
              }
            };
          }

          function stopRecording(id, action) {
            if (!recorderState.recorder) throw new Error('当前没有正在进行的录制');
            if (recorderState.stopRequest) throw new Error('正在处理停止请求，请稍候');
            if (recorderState.recorder.state === 'inactive') throw new Error('录制已经结束');

            /* 结束录制前先暂停动画与旁白，保证最后一帧、音频和 MP4 转换期间
               页面看到的画面都停在同一个时间点。 */
            try { controlPlayback({ __microLesson: 'pause' }); } catch (error) { /* 忽略 */ }
            try { pauseIntroMedia(); } catch (error) { /* 忽略 */ }

            recorderState.stopRequest = {
              id: id,
              action: action
            };
            stopProgressTimer();

            try {
              recorderState.recorder.stop();
            } catch (error) {
              recorderState.stopRequest = null;
              startProgressTimer();
              throw error;
            }
          }

          function pauseRecording() {
            if (!recorderState.recorder) throw new Error('当前没有正在进行的录制');
            /* 暂停录制时同步暂停动画/旁白：无论暂停来自可见性切换还是宿主指令，
               录到的画面与声音都停在同一个时间点，恢复时再一起继续。 */
            try { controlPlayback({ __microLesson: 'pause' }); } catch (error) { /* 忽略 */ }
            try { pauseIntroMedia(); } catch (error) { /* 忽略 */ }
            if (recorderState.pausedAt) {
              return {
                paused: true,
                duration: recordingDurationMs() / 1000
              };
            }
            if (recorderState.recorder.state !== 'recording') throw new Error('当前录制状态不支持暂停');

            recorderState.pausedAt = Date.now();
            try {
              recorderState.recorder.pause();
            } catch (error) {
              recorderState.pausedAt = 0;
              throw error;
            }

            stopProgressTimer();
            postProgress();
            return {
              paused: true,
              duration: recordingDurationMs() / 1000
            };
          }

          function resumeRecording() {
            if (!recorderState.recorder) throw new Error('当前没有正在进行的录制');
            if (!recorderState.pausedAt) {
              return {
                paused: false,
                duration: recordingDurationMs() / 1000
              };
            }
            if (recorderState.recorder.state !== 'paused') throw new Error('当前录制状态不支持继续');

            try {
              if (recorderState.audioCapture && recorderState.audioCapture.mixerContext &&
                typeof recorderState.audioCapture.mixerContext.resume === 'function' &&
                recorderState.audioCapture.mixerContext.state === 'suspended') {
                recorderState.audioCapture.mixerContext.resume();
              }
            } catch (error) { /* 忽略 */ }

            try {
              recorderState.recorder.resume();
            } catch (error) {
              throw error;
            }

            recorderState.pausedDuration += Date.now() - recorderState.pausedAt;
            recorderState.pausedAt = 0;
            /* 录制继续后动画也继续；开场卡还在时 controlPlayback 会自行忽略，
               等开场收起后由 finishIntro 播放。 */
            try { controlPlayback({ __microLesson: 'play' }); } catch (error) { /* 忽略 */ }
            startProgressTimer();
            postProgress();
            return {
              paused: false,
              duration: recordingDurationMs() / 1000
            };
          }

          /* ------------------------------------------------------------------------
           * 7. iframe 页面异常捕获
           * 监听脚本错误、未处理 Promise、资源加载失败与 Canvas 画布上下文丢失，
           * 通过 postMessage 上报给组件；同时缓存最近 50 条供组件补拉。
           * ---------------------------------------------------------------------- */
          var pageErrorSeq = 0;
          var pageErrorHistory = [];
          var pageErrorRecent = {};
          var pageToken = 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

          function sanitizeErrorText(value, maxLength) {
            var text = value === null || value === undefined ? '' : String(value);
            text = text.replace(/data:[^\s"')]+/g, function(match) {
              return match.length > 48 ? match.slice(0, 36) + '…' : match;
            });
            var limit = maxLength || 2000;
            if (text.length > limit) text = text.slice(0, limit) + '…';
            return text;
          }

          function sanitizeErrorSource(value) {
            var text = sanitizeErrorText(value, 800);
            if (/^data:/i.test(text)) return 'data:text/html（iframe 内联脚本）';
            return text;
          }

          function recordPageError(type, details) {
            try {
              var info = details || {};
              var message = sanitizeErrorText(info.message, 2000) || '未知异常';
              var source = sanitizeErrorSource(info.source);
              var line = Number(info.line) || 0;
              var column = Number(info.column) || 0;
              var stack = sanitizeErrorText(info.stack, 6000);
              var now = Date.now();

              var dedupeKey = type + '|' + message + '|' + source + '|' + line + '|' + column;
              var lastAt = pageErrorRecent[dedupeKey] || 0;
              if (now - lastAt < 2000) return;
              pageErrorRecent[dedupeKey] = now;

              /* 定期清理过期的去重记录 */
              var recentKeys = Object.keys(pageErrorRecent);
              if (recentKeys.length > 100) {
                for (var i = 0; i < recentKeys.length; i += 1) {
                  if (now - pageErrorRecent[recentKeys[i]] > 10000) delete pageErrorRecent[recentKeys[i]];
                }
              }

              if (pageErrorHistory.length >= 50) return;

              pageErrorSeq += 1;
              var payload = {
                pageErrorId: pageErrorSeq,
                pageToken: pageToken,
                type: type,
                message: message,
                source: source,
                line: line,
                column: column,
                stack: stack,
                timestamp: now
              };

              pageErrorHistory.push(payload);
              postToParent('page-error', null, 'pageError', payload);
            } catch (ignore) {
              /* 异常捕获本身不能影响页面 */ }
          }

          function installPageErrorHandlers() {
            window.addEventListener('error', function(event) {
              try {
                var target = event && event.target;
                /* 捕获阶段可以同时拿到资源类错误（script/link/img/audio/video 等） */
                if (target && target !== window && target !== document && target.tagName) {
                  var tagName = String(target.tagName).toLowerCase();
                  var resourceUrl = target.currentSrc || target.src || target.href || '';
                  /* 没有可用地址的音频 / 视频元素不算「资源加载失败」：
                     桥接交给页面的时间轴本就不带配音 URL，页面若仍为每句创建
                     <audio> 并把 src 设为空，会触发只有空地址的 media error。
                     它不是真正的资源故障，也不影响画面与配音，记为异常会误弹
                     「页面运行异常」。带 blob:/data:/http(s) 地址的真实失败照常上报。 */
                  if (tagName === 'audio' || tagName === 'video') {
                    var ownSrc = '';
                    try { ownSrc = target.getAttribute ? (target.getAttribute('src') || '') : ''; } catch (error) { /* 忽略 */ }
                    if (!ownSrc || !resourceUrl) return;
                  } else if (tagName === 'source' && !resourceUrl) {
                    return;
                  }
                  recordPageError('resource', {
                    message: '资源加载失败：<' + tagName + '> ' + sanitizeErrorText(resourceUrl, 500),
                    source: resourceUrl
                  });
                  return;
                }

                var error = event && event.error;
                recordPageError('error', {
                  message: (event && event.message) || (error && error.message) || '未知脚本错误',
                  source: (event && event.filename) || '',
                  line: (event && event.lineno) || 0,
                  column: (event && event.colno) || 0,
                  stack: error && error.stack ? error.stack : ''
                });
              } catch (ignore) {
                /* 忽略 */ }
            }, true);

            window.addEventListener('unhandledrejection', function(event) {
              try {
                var reason = event && event.reason;
                var message = reason && reason.message ?
                  reason.message :
                  String(reason === undefined ? '空的 Promise 拒绝' : reason);
                recordPageError('promise', {
                  message: message,
                  stack: reason && reason.stack ? reason.stack : ''
                });
              } catch (ignore) {
                /* 忽略 */ }
            });

          }

          /* ------------------------------------------------------------------------
           * 8. LeaferJS 首帧就绪检测（scene-ready）
           * 不依赖 Leafer 内部私有对象或 LeaferJS 渲染器 Hook。通过 DOM 中真实
           * canvas 的尺寸、可见性及 Canvas 2D 像素内容判断首帧，兼容 LeaferJS
           * 2.x 的 UMD / ESM 构建方式。空白画布不会被误判为已就绪。
           * ---------------------------------------------------------------------- */
          function canvasHasPainted(canvas) {
            if (!canvas || !canvas.width || !canvas.height) return false;
            var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
            if (rect && (rect.width <= 0 || rect.height <= 0)) return false;
            try {
              var context = canvas.getContext && canvas.getContext('2d');
              if (!context || typeof context.getImageData !== 'function') {
                /* 无法读取像素时，只以已创建且可见的画布作为降级条件。 */
                return !!(rect && rect.width > 0 && rect.height > 0);
              }
              var points = [
                [Math.floor(canvas.width * 0.5), Math.floor(canvas.height * 0.5)],
                [Math.floor(canvas.width * 0.25), Math.floor(canvas.height * 0.25)],
                [Math.floor(canvas.width * 0.75), Math.floor(canvas.height * 0.75)]
              ];
              for (var i = 0; i < points.length; i += 1) {
                var x = Math.max(0, Math.min(canvas.width - 1, points[i][0]));
                var y = Math.max(0, Math.min(canvas.height - 1, points[i][1]));
                var pixel = context.getImageData(x, y, 1, 1).data;
                if (pixel[3] > 0) return true;
              }
              /* 不再只抽中心/两角：生成动画的元素可能偏在一侧，
               * 用 5×5 网格覆盖整块画布，避免「已经有画面却判空白」。 */
              var grid = 5;
              for (var gx = 0; gx < grid; gx += 1) {
                for (var gy = 0; gy < grid; gy += 1) {
                  var x = Math.max(0, Math.min(
                    canvas.width - 1,
                    Math.floor((gx + 0.5) * canvas.width / grid)
                  ));
                  var y = Math.max(0, Math.min(
                    canvas.height - 1,
                    Math.floor((gy + 0.5) * canvas.height / grid)
                  ));
                  var pixel = context.getImageData(x, y, 1, 1).data;
                  if (pixel[3] > 0) return true;
                }
              }
              return false;
            } catch (error) {
              /* 像素读取受限时不阻塞预览：画布存在且可见即可降级就绪。 */
              return !!(rect && rect.width > 0 && rect.height > 0);
            }
          }

          /* 首帧可能是透明淡入 / 空场景，但页面已经暴露了可用的 MICRO。
           * 这种情况下不应让加载遮罩一直盖住正在运行的动画。 */
          function microSceneReady() {
            try {
              var micro = window.MICRO;
              if (!micro || typeof micro.state !== 'function') return false;
              var state = micro.state();
              return !!(state && Number(state.total) > 0);
            } catch (error) {
              return false;
            }
          }

          function notifySceneReadyIfNeeded() {
            if (sceneReadyNotified) return;
            var canvases = document.querySelectorAll('canvas');
            for (var i = 0; i < canvases.length; i += 1) {
              var canvas = canvases[i];
              var painted = canvasHasPainted(canvas);
              if (!painted && !microSceneReady()) continue;
              sceneReadyNotified = true;
              hideInjectedLoadingOverlay();
              hideGeneratedStatusLayers();
              postToParent('scene-ready', null, 'sceneReady', {
                ready: true,
                engine: 'LeaferJS',
                renderer: 'Canvas 2D',
                width: canvas.width,
                height: canvas.height,
                painted: painted
              });
              startIntroAfterSceneReady();
              return;
            }
            /* 极少数生成页在 canvas 创建前就暴露了可用 MICRO（或使用 DOM 渲染）。
             * 只要页面已经完成解析且 MICRO 有时长，就不让遮罩继续挡着。 */
            if (!canvases.length && microSceneReady() &&
              document.readyState !== 'loading') {
              sceneReadyNotified = true;
              hideInjectedLoadingOverlay();
              hideGeneratedStatusLayers();
              postToParent('scene-ready', null, 'sceneReady', {
                ready: true,
                engine: 'MICRO',
                renderer: 'DOM',
                width: window.innerWidth,
                height: window.innerHeight,
                painted: false
              });
              startIntroAfterSceneReady();
            }
          }

          function installLeaferCanvasReadyWatch() {
            var attempts = 0;
            var maxAttempts = 300; // 最长约 30 秒，按 100ms 检查
            var timer = window.setInterval(function() {
              attempts += 1;
              notifySceneReadyIfNeeded();
              if (sceneReadyNotified || attempts >= maxAttempts) {
                window.clearInterval(timer);
              }
            }, 100);
          }

          /* ------------------------------------------------------------------------
           * 9. 移动端视口尺寸守护
           * iOS / Android 的地址栏、软键盘、方向切换会让 iframe 视口在首帧之后
           * 才稳定下来；这里在视口变化时
           * 主动派发 resize 事件，并延迟补发几次。
           * ---------------------------------------------------------------------- */
          function installViewportWatchdog() {
            var lastWidth = -1;
            var lastHeight = -1;

            function dispatchResize(force) {
              var width = window.innerWidth || 0;
              var height = window.innerHeight || 0;
              if (!force && width === lastWidth && height === lastHeight) return;
              lastWidth = width;
              lastHeight = height;
              try {
                var event;
                if (typeof window.Event === 'function') {
                  event = new window.Event('resize');
                } else {
                  event = document.createEvent('Event');
                  event.initEvent('resize', false, false);
                }
                window.dispatchEvent(event);
              } catch (error) {
                /* 忽略 */ }
            }

            function checkCanvasSize() {
              var canvases = document.querySelectorAll('canvas');
              for (var i = 0; i < canvases.length; i += 1) {
                if (!canvases[i].width || !canvases[i].height) {
                  dispatchResize(true);
                  return;
                }
              }
            }

            if (window.ResizeObserver) {
              try {
                var observer = new window.ResizeObserver(function() {
                  dispatchResize(false);
                });
                observer.observe(document.documentElement);
                if (document.body) observer.observe(document.body);
              } catch (error) {
                /* 忽略 */ }
            }

            window.addEventListener('orientationchange', function() {
              window.setTimeout(function() {
                dispatchResize(true);
              }, 250);
            });

            window.addEventListener('load', function() {
              dispatchResize(true);
              window.setTimeout(checkCanvasSize, 300);
              window.setTimeout(checkCanvasSize, 1200);
            });

            window.setTimeout(function() {
              dispatchResize(true);
            }, 100);
            window.setTimeout(function() {
              dispatchResize(true);
            }, 500);
            window.setTimeout(function() {
              dispatchResize(true);
            }, 1500);
          }

          /* ------------------------------------------------------------------------
           * 10. 指令分发
           * ---------------------------------------------------------------------- */
          function handleCommand(event) {
            if (!event || !event.data || event.data.__leaferCapture !== true) return;
            if (event.data.command !== true) return;
            if (window.parent && event.source !== window.parent) return;

            var request = event.data;
            var id = request.id;
            var action = request.action;
            var payload = request.payload || {};

            try {
              switch (action) {
                case 'ping':
                  postToParent('success', id, action, {
                    ready: true
                  });
                  break;
                case 'screenshot':
                  postToParent('success', id, action, captureScreenshot(payload));
                  break;
                case 'startRecording': {
                  var info = startRecording(payload);
                  postToParent('success', id, action, info);
                  postProgress();
                  break;
                }
                case 'stopRecording':
                  stopRecording(id, action);
                  break;
                case 'pauseRecording':
                  postToParent('success', id, action, pauseRecording());
                  break;
                case 'resumeRecording':
                  postToParent('success', id, action, resumeRecording());
                  break;
                case 'getStatus':
                  postToParent('success', id, action, {
                    recording: !!recorderState.recorder,
                    paused: !!recorderState.pausedAt,
                    duration: recordingDurationMs() / 1000,
                    mimeType: recorderState.mimeType
                  });
                  break;
                case 'getPageErrors':
                  postToParent('success', id, action, {
                    pageToken: pageToken,
                    errors: pageErrorHistory.slice(0)
                  });
                  break;
                case 'getSceneStatus':
                  postToParent('success', id, action, {
                    sceneReady: sceneReadyNotified
                  });
                  break;
                default:
                  postError(id, action, new Error('未知的截图/录制指令：' + action), 'UNKNOWN_ACTION');
              }
            } catch (error) {
              postError(id, action, error);
            }
          }

          /* ------------------------------------------------------------------------
           * 11. 初始化
           * ---------------------------------------------------------------------- */
          function announceReady() {
            postToParent('ready', null, 'ready', {
              ready: true,
              mediaRecorder: !!window.MediaRecorder,
              captureStream: !!(window.HTMLCanvasElement && window.HTMLCanvasElement.prototype.captureStream),
              canvasCount: document.querySelectorAll('canvas').length,
              sceneReady: sceneReadyNotified
            });
          }

          /* ==================================================================
           * 2 秒开场：iframe 画面 + 动画时钟按住 + 录制镜像
           * --------------------------------------------------------------------
           * 1. 页面加载后立即用 iframe 覆盖画面，显示标题 / 简介 / 工具 / 作者 / 二维码；
           * 2. 开场期间持续把 MICRO 按在 0 秒，配音先缓存、开场结束后再交给页面；
           * 3. 同一张画面画进 __ml_intro_mirror__ canvas，截图 / 录像的合成器
           *    会把它当作额外 canvas 采集，成片开头也有这 2 秒。
           * ================================================================== */
          var introConfig = window.__ML_INTRO_CONFIG__ || null;
          var INTRO_OVERLAY_ID = '__ml_intro_overlay__';
          var INTRO_FRAME_ID = '__ml_intro_frame__';
          var INTRO_MIRROR_ID = '__ml_intro_mirror__';
          var introState = {
            active: false,
            replay: false,
            timer: null,
            holdTimer: null,
            orderTimer: null,
            startedAt: 0,
            pendingNarration: null,
            delivering: false,
            sceneReadyStarted: false,
            mirror: null,
            mirrorCtx: null,
            mirrorImage: null,
            mirrorReady: false
          };

          function introSeconds() {
            var value = Number(introConfig && introConfig.seconds);
            return isFinite(value) && value > 0 ? Math.min(10, value) : 2;
          }

          function introFrameHtml() {
            var svg = introConfig && introConfig.svg ? String(introConfig.svg) : '';
            return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">'
              + '<meta name="viewport" content="width=device-width,initial-scale=1">'
              + '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0b1411}'
              + 'svg{display:block;width:100%;height:100%}</style></head><bo' + 'dy>'
              + svg + '</bo' + 'dy></html>';
          }

          function ensureIntroOverlay() {
            var body = document.body || document.documentElement;
            if (!body) return null;
            var overlay = document.getElementById(INTRO_OVERLAY_ID);
            if (!overlay) {
              overlay = document.createElement('div');
              overlay.id = INTRO_OVERLAY_ID;
              overlay.setAttribute('aria-hidden', 'true');
              overlay.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;'
                + 'z-index:2147483600;overflow:hidden;background:#0b1411;pointer-events:none;';
              body.appendChild(overlay);
            }
            var frame = document.getElementById(INTRO_FRAME_ID);
            if (!frame) {
              frame = document.createElement('iframe');
              frame.id = INTRO_FRAME_ID;
              frame.title = '课程开场';
              frame.setAttribute('scrolling', 'no');
              frame.style.cssText = 'display:block;width:100%;height:100%;border:0;background:#0b1411;';
              overlay.appendChild(frame);
            }
            overlay.style.display = 'block';
            return frame;
          }

          function resizeIntroMirror() {
            var mirror = introState.mirror;
            if (!mirror) return;
            var width = Math.max(1, Math.round(window.innerWidth || document.documentElement.clientWidth || 1));
            var height = Math.max(1, Math.round(window.innerHeight || document.documentElement.clientHeight || 1));
            if (mirror.width !== width) mirror.width = width;
            if (mirror.height !== height) mirror.height = height;
          }

          function ensureIntroMirror() {
            if (introState.mirror) return introState.mirror;
            var body = document.body;
            if (!body) return null;
            var mirror = document.getElementById(INTRO_MIRROR_ID);
            if (!mirror) {
              mirror = document.createElement('canvas');
              mirror.id = INTRO_MIRROR_ID;
              mirror.setAttribute('aria-hidden', 'true');
              mirror.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;'
                + 'z-index:2147483599;pointer-events:none;display:block;';
              body.appendChild(mirror);
            }
            introState.mirror = mirror;
            introState.mirrorCtx = mirror.getContext ? mirror.getContext('2d') : null;
            resizeIntroMirror();
            if (!introState.mirrorImage && introConfig && introConfig.snapshot) {
              var image = new Image();
              image.onload = function() {
                introState.mirrorReady = true;
                if (introState.active) drawIntroMirror();
              };
              image.onerror = function() {
                introState.mirrorReady = false;
              };
              image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(introConfig.snapshot));
              introState.mirrorImage = image;
            }
            return mirror;
          }

          function drawIntroMirror() {
            var mirror = introState.mirror;
            var context = introState.mirrorCtx;
            var image = introState.mirrorImage;
            if (!mirror || !context) return;
            if (!image || !introState.mirrorReady) return;
            try {
              resizeIntroMirror();
              context.clearRect(0, 0, mirror.width, mirror.height);
              context.drawImage(image, 0, 0, mirror.width, mirror.height);
            } catch (error) {
              /* 镜像失败不能影响开场 iframe 本身 */
            }
          }

          function clearIntroMirror() {
            var mirror = introState.mirror;
            var context = introState.mirrorCtx;
            if (!mirror || !context) return;
            try {
              context.clearRect(0, 0, mirror.width, mirror.height);
            } catch (error) {
              /* 忽略 */
            }
          }

          function holdIntroAnimation() {
            var micro = window.MICRO;
            if (!micro) return;
            try {
              var state = typeof micro.state === 'function' ? micro.state() : null;
              var time = state ? Number(state.time) : 0;
              if (state && state.playing && typeof micro.pause === 'function') {
                micro.pause();
              }
              if ((!isFinite(time) || time > 0.02) && typeof micro.seek === 'function') {
                micro.seek(0);
              }
            } catch (error) {
              /* 页面 MICRO 不完整时只显示开场，不阻断动画 */
            }
          }

          function deliverPendingNarration() {
            var data = introState.pendingNarration;
            introState.pendingNarration = null;
            if (!data) return;
            introState.delivering = true;
            try {
              var event = null;
              try {
                event = new MessageEvent('message', {
                  data: data,
                  origin: window.location.origin || '*',
                  source: window.parent
                });
              } catch (constructorError) {
                event = document.createEvent('MessageEvent');
                event.initMessageEvent('message', false, false, data,
                  window.location.origin || '*', '', window.parent || window);
              }
              window.dispatchEvent(event);
            } catch (error) {
              /* 开场结束后的字幕 / 配音投递失败时保持页面原样 */
            }
            introState.delivering = false;
          }

          function pauseIntroMedia() {
            try {
              var media = document.querySelectorAll('audio,video');
              for (var i = 0; i < media.length; i += 1) {
                try {
                  if (!media[i].paused) media[i].pause();
                } catch (error) {
                  /* 单个媒体暂停失败不影响开场 */
                }
              }
            } catch (error) {
              /* 忽略 */
            }
          }

          function startIntro(replay) {
            if (!introConfig || !introConfig.svg) return false;
            if (!document.body) return false;
            if (introState.active) {
              if (!replay) return true;
              /* 录制在开场中途启动时，重播一次完整 2 秒封面 */
              introState.replay = true;
              introState.startedAt = Date.now();
              var activeFrame = ensureIntroOverlay();
              if (activeFrame) {
                try {
                  activeFrame.srcdoc = introFrameHtml();
                } catch (error) {
                  activeFrame.setAttribute('srcdoc', introFrameHtml());
                }
              }
              drawIntroMirror();
              holdIntroAnimation();
              if (introState.holdTimer) clearInterval(introState.holdTimer);
              introState.holdTimer = setInterval(holdIntroAnimation, 80);
              if (introState.timer) clearTimeout(introState.timer);
              introState.timer = setTimeout(finishIntro, introSeconds() * 1000);
              return true;
            }
            pauseIntroMedia();
            try {
              var subtitleLayer = document.getElementById('__ml_host_subtitle__');
              if (subtitleLayer) subtitleLayer.classList.remove('is-visible');
              document.documentElement.classList.add('__ml-host-subtitle');
              /* 录制中的 DOM 文字缓存可能还留着上一帧字幕，开场时清一次 */
              if (recordingDomOverlay) recordingDomOverlay.cache = null;
            } catch (error) {
              /* 字幕层不存在时忽略 */
            }
            var frame = ensureIntroOverlay();
            if (!frame) return false;
            ensureIntroMirror();
            introState.active = true;
            introState.replay = !!replay;
            introState.startedAt = Date.now();
            try {
              frame.srcdoc = introFrameHtml();
            } catch (error) {
              frame.setAttribute('srcdoc', introFrameHtml());
            }
            drawIntroMirror();
            holdIntroAnimation();
            if (introState.holdTimer) clearInterval(introState.holdTimer);
            introState.holdTimer = setInterval(holdIntroAnimation, 80);
            if (introState.orderTimer) clearInterval(introState.orderTimer);
            /* 把镜像 canvas 保持在 body 末尾：合成器只采集主 canvas 之后的 canvas */
            introState.orderTimer = setInterval(function() {
              var mirror = introState.mirror;
              if (!mirror || !document.body) return;
              try {
                if (document.body.lastChild !== mirror) document.body.appendChild(mirror);
              } catch (error) {
                /* 忽略 */
              }
            }, 180);
            if (introState.timer) clearTimeout(introState.timer);
            introState.timer = setTimeout(finishIntro, introSeconds() * 1000);
            var overlay = document.getElementById(INTRO_OVERLAY_ID);
            if (overlay) overlay.style.display = 'block';
            postToParent('intro-start', null, 'intro', {
              seconds: introSeconds(),
              replay: !!replay
            });
            return true;
          }

          function finishIntro() {
            if (!introState.active) return;
            introState.active = false;
            var replay = introState.replay;
            introState.replay = false;
            if (introState.timer) {
              clearTimeout(introState.timer);
              introState.timer = null;
            }
            if (introState.holdTimer) {
              clearInterval(introState.holdTimer);
              introState.holdTimer = null;
            }
            if (introState.orderTimer) {
              clearInterval(introState.orderTimer);
              introState.orderTimer = null;
            }
            var overlay = document.getElementById(INTRO_OVERLAY_ID);
            if (overlay) overlay.style.display = 'none';
            var frame = document.getElementById(INTRO_FRAME_ID);
            if (frame) {
              try {
                frame.removeAttribute('srcdoc');
              } catch (error) {
                /* 忽略 */
              }
            }
            clearIntroMirror();
            var micro = window.MICRO;
            try {
              if (micro) {
                if (replay && typeof micro.replay === 'function') {
                  micro.replay();
                } else if (typeof micro.seek === 'function') {
                  micro.seek(0);
                }
                if (typeof micro.play === 'function') micro.play();
              }
            } catch (error) {
              /* 页面播放接口异常时保持原状态 */
            }
            try {
              updateHostSubtitle(readPlaybackState());
            } catch (error) {
              /* 字幕层刷新失败不影响动画 */
            }
            deliverPendingNarration();
            postToParent('intro-done', null, 'intro', {
              seconds: introSeconds(),
              replay: replay
            });
          }

          /**
           * 首帧 / MICRO 就绪后再开始 2 秒开场：
           * 生成页加载 Leafer / MathJax 可能超过 2 秒，若从 HTML 解析就开始计时，
           * 开场会在加载遮罩后面放完，用户只看到动画直接开始。
           */
          function startIntroAfterSceneReady() {
            if (!introConfig || !introConfig.svg) return;
            if (introState.sceneReadyStarted || introState.active) return;
            introState.sceneReadyStarted = true;
            ensureIntroMirror();
            startIntro(false);
          }

          function installIntroOverlay() {
            if (!introConfig || !introConfig.svg) return;
            /* 只提前准备镜像 canvas；开场占位在 scene-ready 前保持 display:none，
               让加载提示先显示，避免开场被加载遮罩吃掉。 */
            var booted = false;
            var boot = function() {
              if (booted) return;
              if (!document.body) {
                setTimeout(boot, 20);
                return;
              }
              booted = true;
              ensureIntroMirror();
              if (sceneReadyNotified) startIntroAfterSceneReady();
            };
            boot();
            /* 页面异常 / scene-ready 一直不来时，8 秒后仍给一次开场 */
            setTimeout(function() {
              if (!introState.active && !introState.sceneReadyStarted) {
                startIntroAfterSceneReady();
              }
            }, 8000);
            window.addEventListener('resize', function() {
              if (!introState.mirror) return;
              resizeIntroMirror();
              if (introState.active) drawIntroMirror();
            }, false);
            window.addEventListener('pagehide', function() {
              finishIntro();
            }, false);
          }

          /* ==================================================================
           * 播放桥接：注入到 iframe 里的这段代码负责「监听动画状态 + 执行控制」，
           * 页面本身不用再和宿主 postMessage。
           *
           *   页面只需暴露 window.MICRO：
           *     play() / pause() / toggle() / seek(t) / seekCue(cue, t) / replay()
           *     state() -> { playing, time, total }
           *   桥接每 250ms 读一次 state()，变化时用 playback 事件回推父组件；
           *   父组件的 play / pause / toggle / seek / replay 指令这里转成 MICRO 调用。
           *   老页面没有 play() 时直接放行，仍由页面自己的 message handler 处理。
           * ================================================================== */
          var playbackBridgeTimer = null;
          var lastPlaybackKey = '';
          /* 老页面没有 MICRO.state() 时的影子时钟：按键盘控制 + 墙钟估算 */
          var playbackShadow = { playing: true, time: 0, at: 0, total: 0 };

          function round2(value) {
            return Math.round(Number(value) * 100) / 100;
          }

          function readShadowState() {
            var micro = window.MICRO;
            var total = 0;
            if (micro) {
              var raw = Number(micro.total);
              if (isFinite(raw) && raw > 0) total = raw;
            }
            if (!total) return null;
            var now = Date.now();
            if (playbackShadow.playing && playbackShadow.at) {
              playbackShadow.time = Math.min(
                total,
                playbackShadow.time + (now - playbackShadow.at) / 1000
              );
            }
            playbackShadow.at = now;
            playbackShadow.total = total;
            if (playbackShadow.time >= total) {
              playbackShadow.time = total;
              playbackShadow.playing = false;
            }
            return {
              playing: playbackShadow.playing,
              time: round2(playbackShadow.time),
              total: round2(total)
            };
          }

          function readPlaybackState() {
            /* 开场 2 秒：对宿主回报「正在播放、进度 0」，字幕与配音在
               封面移除后才真正开始，因此整体播放时刻后移 2 秒。 */
            if (introState.active) {
              var introMicro = window.MICRO;
              var introTotal = 0;
              if (introMicro) {
                try {
                  var introStateValue = introMicro.state ? introMicro.state() : null;
                  introTotal = Number(introStateValue && introStateValue.total);
                  if (!isFinite(introTotal) || introTotal <= 0) introTotal = Number(introMicro.total);
                } catch (error) {
                  introTotal = 0;
                }
              }
              if (isFinite(introTotal) && introTotal > 0) {
                return {
                  playing: true,
                  time: 0,
                  total: round2(introTotal)
                };
              }
            }
            var micro = window.MICRO;
            if (micro && typeof micro.state === 'function') {
              try {
                var state = micro.state() || {};
                var total = Number(state.total);
                if (!isFinite(total) || total <= 0) total = Number(micro.total);
                if (!isFinite(total) || total <= 0) return readShadowState();
                var time = Number(state.time);
                if (!isFinite(time) || time < 0) time = 0;
                if (time > total) time = total;
                var playing = state.playing !== false;
                playbackShadow.playing = playing;
                playbackShadow.time = time;
                playbackShadow.at = Date.now();
                return {
                  playing: playing,
                  time: round2(time),
                  total: round2(total)
                };
              } catch (error) {
                return readShadowState();
              }
            }
            return readShadowState();
          }

          function pushPlaybackState() {
            var state = readPlaybackState();
            if (!state) return;
            /* 配音兜底播放跟着同一条播放状态走：暂停、拖动、重播都同步 */
            syncNarrationPlayback(state);
            /* 宿主管控字幕：按同一条播放状态切换，页面自带字幕在接管后隐藏 */
            updateHostSubtitle(state);
            var key = (state.playing ? '1' : '0') + '|' + state.time + '|' + state.total;
            if (key === lastPlaybackKey) return;
            lastPlaybackKey = key;
            postToParent('playback', null, 'playback', state);
          }

          function pressKey(key) {
            try {
              var event = new KeyboardEvent('keydown', {
                key: key,
                code: key === ' ' ? 'Space' : '',
                bubbles: true,
                cancelable: true
              });
              var target = document.body || document;
              target.dispatchEvent(event);
            } catch (error) {
              /* 忽略 */
            }
          }

          /**
           * 执行宿主的播放指令：
           *   1. 页面实现了 MICRO.play/pause/toggle/seek/seekCue/replay 时直接调（状态精确）；
           *   2. 老页面没有播放 API 时用键盘 Space / R 兜底，并用影子时钟维持进度。
           * 返回 true 表示桥接已认领，会阻止页面自己的 message handler 重复处理。
           */
          function controlPlayback(data) {
            var micro = window.MICRO || {};
            var action = data.__microLesson;
            var now = Date.now();

            /* 开场期间只接受重播；播放 / 暂停 / 拖动都先让开场走完 */
            if (introState.active) {
              if (action === 'replay') startIntro(true);
              return true;
            }

            /* 每次重播都重新走 2 秒开场：录制从开场画面开始 */
            if (action === 'replay' && introConfig) {
              if (startIntro(true)) return true;
            }

            if (action === 'seek') {
              var time = Number(data.time) || 0;
              try {
                if (data.cue && typeof micro.seekCue === 'function') {
                  micro.seekCue(data.cue, time);
                } else if (typeof micro.seek === 'function') {
                  micro.seek(time);
                } else {
                  return false;
                }
              } catch (error) {
                return false;
              }
              playbackShadow.time = time;
              playbackShadow.at = now;
              /* 跳转后页面可能重新创建 / 恢复自己的配音，立刻压静音，避免和桥接叠成回音 */
              silencePageNarrationAudio(true);
              return true;
            }

            if (action === 'replay') {
              try {
                if (typeof micro.replay === 'function') micro.replay();
                else pressKey('r');
              } catch (error) {
                return false;
              }
              playbackShadow.time = 0;
              playbackShadow.playing = true;
              playbackShadow.at = now;
              return true;
            }

            if (action !== 'play' && action !== 'pause' && action !== 'toggle') {
              return false;
            }

            try {
              if (typeof micro.play === 'function') {
                if (action === 'play') micro.play();
                else if (action === 'pause') micro.pause();
                else if (typeof micro.toggle === 'function') micro.toggle();
                else if (typeof micro.state === 'function' && micro.state().playing) micro.pause();
                else micro.play();
                playbackShadow.at = now;
                return true;
              }
            } catch (error) {
              /* 落到键盘兜底 */
            }

            // 老页面：用键盘 Space 兜底，按影子状态做「绝对」播放 / 暂停
            var wantPlaying = action === 'toggle' ? !playbackShadow.playing : action === 'play';
            if (wantPlaying !== playbackShadow.playing) {
              playbackShadow.playing = wantPlaying;
              playbackShadow.at = now;
              pressKey(' ');
            }
            return true;
          }

          /* ==================================================================
           * 配音桥接：宿主生成的 TTS 音频真正接进动画。
           *
           * 1. 宿主发来 {__microLesson:'narration', cues, retime}，桥接先按
           *    页面 window.MICRO.cues 的顺序把 cue.id 校正成页面自己的字幕 ID。
           *    页面已实现 setNarration 时照旧由页面播放，保留页面的时间重排。
           * 2. 页面没有接入配音（没有 setNarration、没有创建 <audio>、也没有
           *    调用 play）时，桥接在 1.2s 后接管：在 iframe 内创建真实 <audio>
           *    元素挂到 body，按 MICRO.state() 的播放时间对齐，暂停 / 拖动 /
           *    重播同步。元素留在 DOM 里，录制的 captureStream 能采集到人声。
           * 3. 兜底播放时由桥接回 narration-ack，宿主不再反复重投。
           * ================================================================== */
          var narrationCues = [];
          var narrationKey = null;
          var narrationNonce = 0;
          var narrationHandledNonce = 0;
          var narrationDetectTimer = null;
          var narrationWrapTimer = null;
          var narrationFallback = null;
          var narrationCreatingFallback = false;
          var narrationHostTakeover = false;

          function narrationNumber(value) {
            var n = Number(value);
            return isFinite(n) ? n : 0;
          }

          function normalizeNarrationCues(rawCues) {
            var rows = Array.isArray(rawCues) ? rawCues : [];
            var list = [];
            var seen = Object.create(null);
            for (var i = 0; i < rows.length; i += 1) {
              var row = rows[i] || {};
              var url = typeof row.url === 'string' ? row.url : '';
              var id = row.id === undefined || row.id === null ? '' : String(row.id);
              if (!id) id = 'c' + (i + 1);
              if (seen[id]) continue;
              seen[id] = true;
              list.push({
                id: id,
                index: row.index === undefined || row.index === null ? i : narrationNumber(row.index),
                start: row.start === undefined || row.start === null ? null : narrationNumber(row.start),
                end: row.end === undefined || row.end === null ? null : narrationNumber(row.end),
                ns: row.ns === undefined || row.ns === null ? null : narrationNumber(row.ns),
                ne: row.ne === undefined || row.ne === null ? null : narrationNumber(row.ne),
                sec: narrationNumber(row.sec),
                duration: narrationNumber(row.duration),
                text: typeof row.text === 'string' ? row.text : '',
                url: url
              });
            }
            return list;
          }

          function narrationPayloadKey(cues) {
            /* 不能用 id 做 key：第一次转发会把 id 改写成页面的字幕 ID，
               宿主重投时 id 已经变了，会被误判成新 payload 而重置兜底计时。 */
            var parts = [];
            for (var i = 0; i < cues.length; i += 1) {
              var url = cues[i].url || '';
              /* 取首尾片段而不是只取长度：换音色重新生成时 URL 长度可能相同，
                 只看长度会把新配音误判成宿主重投。 */
              parts.push(
                i + ':' + url.length + ':' +
                url.slice(0, 24) + ':' + url.slice(-24) + ':' +
                cues[i].duration + ':' + cues[i].sec + ':' +
                cues[i].ns + ':' + cues[i].ne + ':' + cues[i].text
              );
            }
            return parts.join('|');
          }

          /**
           * 页面按 C 行顺序自己生成字幕 ID（常见是 c01 / c1 / cue1）。
           * 宿主固定用 c1…cN，直接把 id 改写成页面 MICRO.cues 里的 id，
           * 页面原有的「按 id 找 cue」逻辑就能命中。
           */
          function remapNarrationCueIds(rawCues, cues) {
            if (!Array.isArray(rawCues) || rawCues.length !== cues.length) return false;
            var micro = window.MICRO;
            var pageCues = micro && Array.isArray(micro.cues) ? micro.cues : null;
            if (!pageCues || pageCues.length !== cues.length) return false;
            var changed = false;
            for (var i = 0; i < rawCues.length; i += 1) {
              var target = rawCues[i];
              if (!target || typeof target !== 'object') continue;
              var pageCue = pageCues[i] || {};
              var pageId = pageCue.id;
              if (pageId === undefined || pageId === null) pageId = pageCue.cueId;
              if (pageId === undefined || pageId === null) pageId = pageCue.key;
              if (pageId === undefined || pageId === null) continue;
              pageId = String(pageId);
              if (!pageId) continue;
              if (String(target.id) !== pageId) changed = true;
              target.id = pageId;
              cues[i].id = pageId;
            }
            return changed;
          }

          function watchMicroNarration() {
            var micro = window.MICRO;
            if (!micro || typeof micro.setNarration !== 'function') return;
            var fn = micro.setNarration;
            if (fn.__mlNarrationWrapped) return;
            var wrapped = function() {
              /* 页面 setNarration 抛错时不要停掉兜底，否则两边都没有声音 */
              var result = fn.apply(this, arguments);
              try {
                if (narrationNonce) narrationHandledNonce = narrationNonce;
                stopNarrationFallback();
              } catch (error) {
                /* 忽略 */ }
              return result;
            };
            try {
              wrapped.__mlNarrationWrapped = true;
              micro.setNarration = wrapped;
            } catch (error) {
              /* 页面把 MICRO 冻结了，只能依赖 DOM / play 探测 */
            }
          }

          /* 页面用 detached Audio 播放时 DOM 里看不到，补一个 play() 探测 */
          function installNarrationPlayProbe() {
            var proto = window.HTMLMediaElement && window.HTMLMediaElement.prototype;
            if (!proto || typeof proto.play !== 'function') return;
            var nativePlay = proto.play;
            if (nativePlay.__mlNarrationProbe) return;
            var probe = function() {
              try {
                if (narrationDetectTimer && narrationNonce &&
                  narrationHandledNonce !== narrationNonce) {
                  narrationHandledNonce = narrationNonce;
                }
              } catch (error) {
                /* 忽略 */ }
              /* 桥接已经接管（兜底音频 / 宿主整轨）时，页面自带的配音只静音不暂停，
                 避免两份人声同时出声（听感就是回音）。 */
              try {
                if ((narrationFallback || narrationHostTakeover) &&
                  !isFallbackNarrationAudio(this)) {
                  this.muted = true;
                  this.volume = 0;
                }
              } catch (error) {
                /* 忽略 */ }
              return nativePlay.apply(this, arguments);
            };
            probe.__mlNarrationProbe = true;
            try {
              proto.play = probe;
            } catch (error) {
              /* 忽略 */ }
          }

          /**
           * 页面用 document.createElement('audio') 创建音频（即使没挂到 DOM），
           * 也说明它接住了 narration；不要再叠一层兜底音频。
           */
          /* 页面自己创建的配音 <audio>：接管后只静音不暂停，保留它的 play / ended 时序 */
          function isFallbackNarrationAudio(element) {
            try {
              if (!element) return false;
              /* 兜底音频挂在 #__ml_narration_audio__ 里；cue id 可能为空，不能按值真假判断 */
              if (element.parentNode && element.parentNode.id === '__ml_narration_audio__') return true;
              return !!(element.getAttribute &&
                element.getAttribute('data-ml-narration-cue') !== null);
            } catch (error) {
              return false;
            }
          }

          var narrationPageSilenceAt = 0;
          function silencePageNarrationAudio(force) {
            /* 桥接没接管时页面自己的配音是唯一声源，不能静音 */
            if (!narrationFallback && !narrationHostTakeover) return;
            var now = Date.now();
            if (!force && now - narrationPageSilenceAt < 300) return;
            narrationPageSilenceAt = now;
            var list = document.querySelectorAll('audio');
            for (var i = 0; i < list.length; i += 1) {
              var audio = list[i];
              if (isFallbackNarrationAudio(audio)) continue;
              try {
                audio.muted = true;
                audio.volume = 0;
                audio.setAttribute('data-ml-narration-muted', '1');
              } catch (error) {
                /* 忽略 */
              }
            }
          }

          function installNarrationMediaProbe() {
            var nativeCreate = document.createElement;
            if (typeof nativeCreate !== 'function' || nativeCreate.__mlNarrationProbe) return;
            var probe = function(tagName) {
              var element = nativeCreate.apply(this, arguments);
              try {
                if (!narrationCreatingFallback && narrationDetectTimer && narrationNonce &&
                  narrationHandledNonce !== narrationNonce) {
                  var name = String(tagName || '').toLowerCase();
                  if (name === 'audio' || name === 'video') {
                    narrationHandledNonce = narrationNonce;
                  }
                }
              } catch (error) {
                /* 忽略 */ }
              return element;
            };
            probe.__mlNarrationProbe = true;
            try {
              document.createElement = probe;
            } catch (error) {
              /* 忽略 */ }
          }

          function ackNarration(cues, fallback) {
            if (!window.parent || window.parent === window) return;
            var playable = 0;
            for (var i = 0; i < cues.length; i += 1) {
              if (cues[i].url) playable += 1;
            }
            try {
              window.parent.postMessage({
                __microLesson: 'narration-ack',
                count: playable,
                fallback: !!fallback
              }, '*');
            } catch (error) {
              /* 忽略 */ }
          }

          function pageNarrationLooksHandled(cues) {
            var elements = document.querySelectorAll('audio, video');
            for (var i = 0; i < elements.length; i += 1) {
              /* 兜底自己创建的 <audio> 不算「页面已接入」 */
              if (elements[i].parentNode &&
                elements[i].parentNode.id === '__ml_narration_audio__') continue;
              var src = '';
              try {
                src = elements[i].currentSrc || elements[i].src ||
                  elements[i].getAttribute('src') || '';
              } catch (error) {
                src = '';
              }
              if (!src) continue;
              for (var j = 0; j < cues.length; j += 1) {
                if (cues[j].url && src === cues[j].url) return true;
              }
            }
            return false;
          }

          function authoredNarrationWindows(cues) {
            var windows = [];
            var cursor = 0;
            for (var i = 0; i < cues.length; i += 1) {
              var cue = cues[i];
              var start = cue.start === null ? cursor : Math.max(0, cue.start);
              var sec = cue.sec > 0 ? cue.sec : (cue.duration > 0 ? cue.duration : 3);
              var end = cue.end !== null && cue.end > start ? cue.end : start + sec;
              windows.push({
                start: start,
                end: end
              });
              cursor = end;
            }
            return windows;
          }

          /**
           * 页面已经重排过时间轴时，优先用 MICRO.cues 的 ns / ne（没有就用
           * start / end），这样兜底音频和画面仍然对齐。
           */
          function readPageNarrationWindows(cues) {
            var micro = window.MICRO;
            var pageCues = micro && Array.isArray(micro.cues) ? micro.cues : null;

            var byId = Object.create(null);
            if (pageCues && pageCues.length) {
              for (var p = 0; p < pageCues.length; p += 1) {
                var pageCue = pageCues[p] || {};
                var pageId = pageCue.id;
                if (pageId === undefined || pageId === null) pageId = pageCue.cueId;
                if (pageId === undefined || pageId === null) continue;
                byId[String(pageId)] = pageCue;
              }
            }

            function build(retimed) {
              var windows = [];
              for (var i = 0; i < cues.length; i += 1) {
                var cue = cues[i];
                var match = byId[cue.id] || pageCues[i] || null;
                if (!match) return null;
                var start = retimed ? match.ns : match.start;
                var end = retimed ? match.ne : match.end;
                /* 页面没有暴露时间轴（只有 id / text）时退回宿主给的时间，
                   否则所有 cue 都会被算成 0–3 秒，后半段配音永远不响。 */
                if (start === undefined || start === null) return null;
                start = narrationNumber(start);
                end = narrationNumber(end);
                if (end <= start) {
                  end = start + (narrationNumber(match.sec) ||
                    narrationNumber(match.duration) || cue.sec || 3);
                }
                windows.push({
                  start: start,
                  end: end
                });
              }
              return windows;
            }

            /* 重排后的时间必须单调递增；页面还没 setNarration 时 ns / ne 可能
               全是 0，这种「假重排」要退回原字幕时间，不能把音频全挤到开头。 */
            function valid(windows) {
              if (!windows || !windows.length) return false;
              var previous = -Infinity;
              for (var i = 0; i < windows.length; i += 1) {
                if (!isFinite(windows[i].start) || !isFinite(windows[i].end)) return false;
                if (windows[i].end <= windows[i].start) return false;
                if (windows[i].start < previous - 0.001) return false;
                previous = windows[i].start;
              }
              if (windows.length > 1 &&
                windows[windows.length - 1].start <= windows[0].start) return false;
              return true;
            }

            function buildPayload() {
              var windows = [];
              for (var p = 0; p < cues.length; p += 1) {
                var cue = cues[p];
                if (cue.ns === undefined || cue.ns === null ||
                  cue.ne === undefined || cue.ne === null) return null;
                windows.push({ start: narrationNumber(cue.ns), end: narrationNumber(cue.ne) });
              }
              return windows;
            }

            var retimedWindows = pageCues && pageCues.length ? build(true) : null;
            if (valid(retimedWindows)) return retimedWindows;
            var payloadWindows = buildPayload();
            if (valid(payloadWindows)) return payloadWindows;
            var authoredWindows = pageCues && pageCues.length ? build(false) : null;
            if (valid(authoredWindows)) return authoredWindows;
            return null;
          }

          /* ==================================================================
           * 移动端整轨配音：iOS 的 opaque iframe 里逐句 <audio> 无声，
           * 改为在 iframe 内把 44 段全解码混成一条 WAV，交给宿主用 <audio>
           * 一次 play() 播完（避开 iOS 一次手势只允许一次 play 的限制）。
           * ================================================================== */
          var narrationIosRuntime = (function() {
            try {
              var ua = navigator.userAgent || '';
              if (/iPhone|iPad|iPod/i.test(ua)) return true;
              /* iPadOS 13+ 默认桌面 UA */
              return /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
            } catch (error) {
              return false;
            }
          })();
          var narrationWechatRuntime = (function() {
            try {
              return /MicroMessenger|WeChat/i.test(navigator.userAgent || '');
            } catch (error) {
              return false;
            }
          })();
          var narrationDecodeFailures = 0;

          function narrationDataUrlToArrayBuffer(url) {
            var text = String(url || '');
            if (text.indexOf('data:') !== 0) return null;
            var comma = text.indexOf(',');
            if (comma < 0) return null;
            var meta = text.slice(5, comma);
            var body = text.slice(comma + 1);
            try {
              var binary = /;base64/i.test(meta) ? atob(body) : decodeURIComponent(body);
              var bytes = new Uint8Array(binary.length);
              for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i) & 0xff;
              return bytes.buffer;
            } catch (error) {
              return null;
            }
          }

          function narrationReportError(kind, detail) {
            try {
              postToParent('narration-error', null, 'narration', { kind: kind, detail: detail });
            } catch (error) {
              /* 忽略 */
            }
          }

          function buildNarrationTimelineAudio(cues, windows) {
            var Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return Promise.resolve(null);
            var decodeCtx = null;
            try {
              decodeCtx = new Ctx();
            } catch (error) {
              decodeCtx = null;
            }
            if (!decodeCtx) return Promise.resolve(null);
            try {
              if (decodeCtx.state === 'suspended') {
                var decodeResume = decodeCtx.resume();
                if (decodeResume && typeof decodeResume.catch === 'function') {
                  decodeResume.catch(function() {});
                }
              }
            } catch (error) {
              /* 忽略 */
            }
            /* iOS 宿主 <audio> 8kHz WAV（减半内存，系统重采样）；Android 微信 8kHz；桌面 16kHz */
            var sampleRate = (narrationIosRuntime || narrationWechatRuntime) ? 8000 : 16000;
            var total = 0.5;
            for (var w = 0; w < windows.length; w += 1) {
              total = Math.max(total, narrationNumber(windows[w] && windows[w].end) + 2.0);
            }
            var frameCount = Math.ceil(total * sampleRate);
            if (!(frameCount > 0) || frameCount > sampleRate * 60 * 20) return Promise.resolve(null);
            var pcm = new Int16Array(frameCount);
            narrationDecodeFailures = 0;
            var chain = Promise.resolve();
            for (var i = 0; i < cues.length; i += 1) {
              (function(index) {
                var cue = cues[index];
                if (!cue || !cue.url) return;
                chain = chain.then(function() {
                  var inline = narrationDataUrlToArrayBuffer(cue.url);
                  var source = inline
                    ? Promise.resolve(inline)
                    : fetch(cue.url).then(function(response) {
                        return response.arrayBuffer();
                      });
                  return source.then(function(buffer) {
                    return new Promise(function(resolve) {
                      try {
                        decodeCtx.decodeAudioData(buffer, function(decoded) {
                          resolve(decoded || null);
                        }, function() {
                          resolve(null);
                        });
                      } catch (error) {
                        resolve(null);
                      }
                    });
                  }).then(function(decoded) {
                    if (!decoded || !decoded.getChannelData) {
                      narrationDecodeFailures += 1;
                      return;
                    }
                    var startAt = Math.max(0, narrationNumber(windows[index] && windows[index].start));
                    var outStart = Math.round(startAt * sampleRate);
                    if (outStart >= frameCount) return;
                    var source = decoded.getChannelData(0);
                    var sourceFrames = source ? source.length : 0;
                    if (!sourceFrames) {
                      narrationDecodeFailures += 1;
                      return;
                    }
                    var sourceRate = Number(decoded.sampleRate) || 44100;
                    var ratio = sourceRate / sampleRate;
                    var outFrames = Math.min(
                      frameCount - outStart,
                      Math.max(0, Math.ceil(sourceFrames / ratio))
                    );
                    if (!(outFrames > 0)) return;
                    var fadeFrames = Math.min(Math.round(0.012 * sampleRate), Math.floor(outFrames / 4));
                    for (var n = 0; n < outFrames; n += 1) {
                      var sourcePos = n * ratio;
                      var base = Math.floor(sourcePos);
                      if (base >= sourceFrames) break;
                      var frac = sourcePos - base;
                      var s0 = source[base] || 0;
                      var s1 = base + 1 < sourceFrames ? source[base + 1] : s0;
                      var value = s0 + (s1 - s0) * frac;
                      var gain = 1;
                      if (fadeFrames > 0) {
                        if (n < fadeFrames) gain = n / fadeFrames;
                        else if (n > outFrames - fadeFrames) gain = (outFrames - n) / fadeFrames;
                      }
                      var mixed = pcm[outStart + n] + Math.round(value * gain * 32767);
                      pcm[outStart + n] = mixed > 32767 ? 32767 : (mixed < -32768 ? -32768 : mixed);
                    }
                  }).catch(function() {
                    /* 忽略单句 */
                  });
                });
              }(i));
            }
            return chain.then(function() {
              var pcmPeak = 0;
              for (var pi = 0; pi < frameCount; pi += 1) {
                var pv = pcm[pi] < 0 ? -pcm[pi] : pcm[pi];
                if (pv > pcmPeak) pcmPeak = pv;
              }
              if (pcmPeak === 0) {
                narrationReportError('pcm-silent', 'PCM 全部为零，配音解码可能失败');
                try { decodeCtx.close(); } catch (error) { /* 忽略 */ }
                return null;
              }
              var bytes = new ArrayBuffer(44 + frameCount * 2);
              var view = new DataView(bytes);
              var write = function(offset, text) {
                for (var k = 0; k < text.length; k += 1) {
                  view.setUint8(offset + k, text.charCodeAt(k));
                }
              };
              write(0, 'RIFF');
              view.setUint32(4, 36 + frameCount * 2, true);
              write(8, 'WAVE');
              write(12, 'fmt ');
              view.setUint32(16, 16, true);
              view.setUint16(20, 1, true);
              view.setUint16(22, 1, true);
              view.setUint32(24, sampleRate, true);
              view.setUint32(28, sampleRate * 2, true);
              view.setUint16(32, 2, true);
              view.setUint16(34, 16, true);
              write(36, 'data');
              view.setUint32(40, frameCount * 2, true);
              for (var n = 0; n < frameCount; n += 1) {
                view.setInt16(44 + n * 2, pcm[n], true);
              }
              pcm = null;
              var result = null;
              if (narrationIosRuntime) {
                try {
                  postToParent('narration-wav', null, 'narration', {
                    sampleRate: sampleRate,
                    frames: frameCount,
                    bytes: bytes
                  });
                } catch (error) {
                  /* 忽略 */
                }
                result = '__ml_host__';
              } else {
                result = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
              }
              try {
                for (var ci = 0; ci < cues.length; ci += 1) {
                  if (cues[ci]) cues[ci].url = '';
                }
              } catch (error) {
                /* 忽略 */
              }
              try { decodeCtx.close(); } catch (error) { /* 忽略 */ }
              return result;
            }).catch(function() {
              try { decodeCtx.close(); } catch (error) { /* 忽略 */ }
              return null;
            });
          }

          /**
           * iOS 专用：不管页面有没有接管配音，都把全部 cue 合成一条整轨 WAV 交给宿主 <audio>。
           * opaque iframe 里页面自带的 <audio> / WebAudio 都是无声的，只有宿主能出声。
           */
          function requestHostTimelineAudio(nonce) {
            if (nonce !== narrationNonce) return;
            var allWindows = readPageNarrationWindows(narrationCues) ||
              authoredNarrationWindows(narrationCues);
            var cues = [];
            var windows = [];
            for (var i = 0; i < narrationCues.length; i += 1) {
              if (!narrationCues[i].url) continue;
              cues.push(narrationCues[i]);
              windows.push(allWindows[i] || { start: 0, end: 0 });
            }
            if (!cues.length) return;
            buildNarrationTimelineAudio(cues, windows);
          }

          function startNarrationFallback(nonce) {
            if (nonce !== narrationNonce) return;
            if (narrationHandledNonce === nonce) return;
            if (narrationFallback && narrationFallback.nonce === nonce) return;

            var allWindows = readPageNarrationWindows(narrationCues) ||
              authoredNarrationWindows(narrationCues);
            var cues = [];
            var windows = [];
            for (var i = 0; i < narrationCues.length; i += 1) {
              if (!narrationCues[i].url) continue;
              cues.push(narrationCues[i]);
              windows.push(allWindows[i] || { start: 0, end: 0 });
            }
            if (!cues.length) return;

            stopNarrationFallback();

            var body = document.body || document.documentElement;
            if (!body) return;

            var host = document.getElementById('__ml_narration_audio__');
            if (!host) {
              host = document.createElement('div');
              host.id = '__ml_narration_audio__';
              host.setAttribute('aria-hidden', 'true');
              host.setAttribute('data-capture-ignore', '');
              host.style.cssText =
                'position:fixed;left:0;top:0;width:1px;height:1px;' +
                'overflow:hidden;opacity:0;pointer-events:none;';
              body.appendChild(host);
            }

            var entries = [];
            narrationCreatingFallback = true;
            try {
              for (var k = 0; k < cues.length; k += 1) {
                var audio = document.createElement('audio');
                audio.preload = 'auto';
                audio.src = cues[k].url;
                audio.setAttribute('data-ml-narration-cue', cues[k].id);
                audio.style.cssText = 'width:1px;height:1px;opacity:0;';
                host.appendChild(audio);
                var entry = {
                  cue: cues[k],
                  audio: audio,
                  blockedAt: 0,
                  done: false
                };
                audio.addEventListener('ended', function(ref) {
                  return function() {
                    ref.done = true;
                  };
                }(entry), false);
                entries.push(entry);
              }
            } finally {
              narrationCreatingFallback = false;
            }

            narrationFallback = {
              nonce: nonce,
              cues: cues,
              windows: windows,
              entries: entries,
              startedAt: Date.now()
            };
            silencePageNarrationAudio(true);
            ackNarration(narrationCues, true);
            postToParent('narration-fallback', null, 'narration', {
              count: cues.length,
              mode: 'preview'
            });
            var state = readPlaybackState();
            if (state) syncNarrationPlayback(state);
          }

          /**
           * 录制开始前补一次：页面还没接配音时，先把兜底 <audio> 挂进 DOM，
           * 否则 createRecordingAudioCapture 扫不到元素，录出来就是无声视频。
           */
          function ensureNarrationAudioForRecording() {
            if (narrationFallback) return;
            if (!narrationCues.length || !narrationNonce) return;
            if (narrationHandledNonce === narrationNonce) return;
            if (pageNarrationLooksHandled(narrationCues)) return;
            startNarrationFallback(narrationNonce);
          }

          function stopNarrationFallback() {
            var fallback = narrationFallback;
            narrationFallback = null;
            if (!fallback) return;
            for (var i = 0; i < fallback.entries.length; i += 1) {
              var audio = fallback.entries[i].audio;
              try {
                audio.pause();
              } catch (error) {
                /* 忽略 */ }
              try {
                audio.removeAttribute('src');
                audio.load();
              } catch (error) {
                /* 忽略 */ }
              try {
                if (audio.parentNode) audio.parentNode.removeChild(audio);
              } catch (error) {
                /* 忽略 */ }
            }
            var host = document.getElementById('__ml_narration_audio__');
            if (host && host.parentNode) host.parentNode.removeChild(host);
          }

          function syncNarrationPlayback(state) {
            var fallback = narrationFallback;
            /* 桥接接管后页面自带的配音只静音不暂停，避免和兜底 / 宿主整轨双声（回音） */
            if (fallback || narrationHostTakeover) silencePageNarrationAudio();
            if (!fallback || !state) return;
            /* 开场期间不启动兜底配音，等封面收起后再按 0 秒对齐 */
            if (introState.active) return;
            var time = narrationNumber(state.time);
            var playing = state.playing !== false;
            /* 拖动 / 重播造成时间大跳时，允许已经播完的句子重新播放；
               正常播完的句子停在结束状态，不在每个 tick 里反复重播。 */
            var timeDelta = fallback.lastTime === undefined ? 0 : time - fallback.lastTime;
            if (Math.abs(timeDelta) > 0.8) {
              for (var r = 0; r < fallback.entries.length; r += 1) {
                fallback.entries[r].done = false;
                fallback.entries[r].blockedAt = 0;
                try {
                  fallback.entries[r].audio.currentTime = 0;
                } catch (error) {
                  /* 忽略 */ }
              }
            }
            fallback.lastTime = time;
            var active = -1;
            if (playing) {
              for (var i = 0; i < fallback.windows.length; i += 1) {
                /* 句尾允许再拖 0.35s 收尾，但不能因此压住下一句的起点 */
                var nextStart = i + 1 < fallback.windows.length
                  ? fallback.windows[i + 1].start
                  : Infinity;
                var tail = nextStart > fallback.windows[i].end + 0.35 ? 0.35 : 0;
                if (time >= fallback.windows[i].start - 0.05 &&
                  time < fallback.windows[i].end + tail) {
                  active = i;
                  break;
                }
              }
            }
            for (var j = 0; j < fallback.entries.length; j += 1) {
              var entry = fallback.entries[j];
              var audio = entry.audio;
              if (j !== active) {
                if (!audio.paused) {
                  try {
                    audio.pause();
                  } catch (error) {
                    /* 忽略 */ }
                }
                if (audio.currentTime > 0.05) {
                  try {
                    audio.currentTime = 0;
                  } catch (error) {
                    /* 忽略 */ }
                }
                continue;
              }
              if (entry.done || audio.ended) {
                entry.done = true;
                continue;
              }
              var offset = Math.max(0, time - fallback.windows[j].start);
              var duration = narrationNumber(audio.duration);
              if (duration > 0) offset = Math.min(offset, Math.max(0, duration - 0.05));
              if (audio.paused) {
                if (entry.blockedAt && Date.now() - entry.blockedAt < 1500) continue;
                try {
                  audio.currentTime = offset;
                } catch (error) {
                  /* 忽略 */ }
                var promise = null;
                try {
                  promise = audio.play();
                } catch (error) {
                  entry.blockedAt = Date.now();
                }
                if (promise && typeof promise.then === 'function') {
                  (function(ref) {
                    promise.then(function() {
                      ref.blockedAt = 0;
                    }, function() {
                      ref.blockedAt = Date.now();
                    });
                  })(entry);
                }
              } else if (Math.abs(audio.currentTime - offset) > 0.4) {
                try {
                  audio.currentTime = offset;
                } catch (error) {
                  /* 忽略 */ }
              }
            }
          }

          function handleNarrationMessage(data) {
            var rawCues = data && Array.isArray(data.cues) ? data.cues : [];
            var cues = normalizeNarrationCues(rawCues);
            var key = narrationPayloadKey(cues);
            watchMicroNarration();

            /* 空列表也要回执，宿主才会停止重投；不能创建兜底音频。 */
            if (!cues.length) {
              narrationKey = '';
              narrationNonce += 1;
              narrationHandledNonce = 0;
              narrationCues = [];
              if (narrationDetectTimer) {
                clearTimeout(narrationDetectTimer);
                narrationDetectTimer = null;
              }
              stopNarrationFallback();
              narrationHostTakeover = false;
              ackNarration(cues, false);
              return;
            }

            /* 宿主没收到回执会重投同一份 payload：只补一次转发 / 回执，
               不要重置兜底检测计时，否则永远等不到接管。 */
            if (narrationKey !== null && key === narrationKey) {
              if (narrationFallback) {
                ackNarration(cues, true);
                return;
              }
              remapNarrationCueIds(rawCues, cues);
              return;
            }

            narrationKey = key;
            narrationNonce += 1;
            narrationHandledNonce = 0;
            narrationCues = cues;
            stopNarrationFallback();
            narrationHostTakeover = false;
            remapNarrationCueIds(rawCues, cues);

            /* 页面自己的监听器（注册在本桥接之后）继续处理同一个事件，
               拿到的是已校正 id 的 cues 和完整的 start / end / sec。 */
            var nonce = narrationNonce;
            if (narrationDetectTimer) clearTimeout(narrationDetectTimer);
            narrationDetectTimer = setTimeout(function() {
              narrationDetectTimer = null;
              if (nonce !== narrationNonce) return;
              if (narrationFallback) {
                /* 录制前已经预挂兜底音频，不能把自己的 <audio> 当成页面已接入 */
                ackNarration(cues, true);
                return;
              }
              /* iOS：不管页面有没有接管，都合成整轨 WAV 交给宿主播放（opaque iframe 里页面音频无声） */
              if (narrationIosRuntime) {
                /* 走进宿主整轨模式：页面自带的配音全部静音，只留宿主 <audio> 一路声音 */
                narrationHostTakeover = true;
                silencePageNarrationAudio(true);
                narrationHandledNonce = nonce;
                ackNarration(cues, false);
                requestHostTimelineAudio(nonce);
                return;
              }
              if (narrationHandledNonce === nonce || pageNarrationLooksHandled(cues)) {
                narrationHandledNonce = nonce;
                /* 页面没有回 ack 时补一次，宿主不再反复重投同一份配音 */
                ackNarration(cues, false);
                return;
              }
              startNarrationFallback(nonce);
            }, 1200);
          }

          /* ==================================================================
           * 宿主字幕层：字幕的显示代码与文本由宿主注入，页面自带的 #subtitle
           * 只作为降级。接管后隐藏 #subtitle，字幕固定在底部区域内上下左右居中。
           * 时间轴优先用 MICRO.cues 的重排结果，保证配音后字幕仍与画面同步。
           * ================================================================== */
          var hostSubtitleItems = [];
          var hostSubtitleLayer = null;
          var hostSubtitleText = null;
          var hostSubtitleActiveIndex = -1;
          var hostSubtitleReady = false;
          var hostSubtitleBooted = false;
          var hostSubtitleTimer = 0;

          function readHostSubtitleItems() {
            var raw = window.__ML_HOST_SUBTITLES__;
            if (!Array.isArray(raw)) return [];
            var list = [];
            for (var i = 0; i < raw.length; i += 1) {
              var item = raw[i] || {};
              var text = typeof item.text === 'string' ? item.text.trim() : '';
              var start = Number(item.start);
              var end = Number(item.end);
              if (!text || !isFinite(start) || !isFinite(end) || end <= start) continue;
              list.push({
                id: item.id === undefined || item.id === null ? '' : String(item.id),
                start: start,
                end: end,
                text: text
              });
            }
            return list;
          }

          /**
           * 页面完成配音重排后，MICRO.cues 的 ns / ne（或 start / end）才是
           * 字幕的真实时间；数量对不上或时间非法时退回宿主数组的时间。
           */
          function readHostSubtitleWindows() {
            var micro = window.MICRO;
            var pageCues = micro && Array.isArray(micro.cues) ? micro.cues : null;
            if ((!pageCues || pageCues.length !== hostSubtitleItems.length) &&
              Array.isArray(narrationCues) && narrationCues.length === hostSubtitleItems.length &&
              narrationCues.length && narrationCues[0] && narrationCues[0].ns !== undefined) {
              pageCues = narrationCues;
            }
            if (!pageCues || pageCues.length !== hostSubtitleItems.length) return null;
            var windows = [];
            var previous = -Infinity;
            for (var i = 0; i < hostSubtitleItems.length; i += 1) {
              var cue = pageCues[i] || {};
              var start = cue.ns !== undefined && cue.ns !== null ? cue.ns : cue.start;
              var end = cue.ne !== undefined && cue.ne !== null ? cue.ne : cue.end;
              if (start === undefined || start === null) return null;
              start = Number(start);
              end = Number(end);
              if (!isFinite(start)) return null;
              if (!isFinite(end) || end <= start) {
                end = start + (
                  Number(cue.sec) ||
                  (hostSubtitleItems[i].end - hostSubtitleItems[i].start) ||
                  3
                );
              }
              if (start < previous - 0.001) return null;
              previous = start;
              windows.push({
                start: start,
                end: end
              });
            }
            if (windows.length > 1 &&
              windows[windows.length - 1].start <= windows[0].start) return null;
            return windows;
          }

          function showHostSubtitle(index) {
            if (index === hostSubtitleActiveIndex) return;
            hostSubtitleActiveIndex = index;
            if (!hostSubtitleLayer || !hostSubtitleText) return;
            if (index < 0) {
              hostSubtitleLayer.classList.remove('is-visible');
              return;
            }
            hostSubtitleText.textContent = hostSubtitleItems[index].text;
            hostSubtitleLayer.classList.add('is-visible');
          }

          function updateHostSubtitle(state) {
            if (!hostSubtitleItems.length || !hostSubtitleLayer) return;
            /* 开场 2 秒不显示字幕：预览时被 iframe 封面挡住，录制时字幕层
               会被合成到封面之上，所以这里直接收起，开场结束后再出现。 */
            if (introState.active) {
              /* 页面自带 #subtitle 也要在开场期间藏掉，否则录制的 DOM 合成
                 会把页面字幕画到封面上面。 */
              if (!hostSubtitleReady) {
                hostSubtitleReady = true;
                document.documentElement.classList.add('__ml-host-subtitle');
              }
              hostSubtitleLayer.classList.remove('is-visible');
              hostSubtitleActiveIndex = -1;
              return;
            }
            var info = state || readPlaybackState();
            if (!info) return;
            if (!hostSubtitleReady) {
              hostSubtitleReady = true;
              document.documentElement.classList.add('__ml-host-subtitle');
            }
            var windows = readHostSubtitleWindows();
            if (!windows) {
              windows = [];
              for (var w = 0; w < hostSubtitleItems.length; w += 1) {
                windows.push({
                  start: hostSubtitleItems[w].start,
                  end: hostSubtitleItems[w].end
                });
              }
            }
            var time = Number(info.time);
            if (!isFinite(time)) time = 0;
            var active = -1;
            for (var i = 0; i < windows.length; i += 1) {
              if (time >= windows[i].start && time < windows[i].end) {
                active = i;
                break;
              }
            }
            showHostSubtitle(active);
          }

          function installHostSubtitle() {
            if (hostSubtitleBooted) return;
            hostSubtitleBooted = true;
            var boot = function() {
              hostSubtitleItems = readHostSubtitleItems();
              if (!hostSubtitleItems.length) return;
              hostSubtitleLayer = document.getElementById('__ml_host_subtitle__');
              hostSubtitleText = document.getElementById('__ml_host_subtitle_text__');
              if (!hostSubtitleLayer || !hostSubtitleText) return;
              updateHostSubtitle(readPlaybackState());
              if (hostSubtitleTimer) clearInterval(hostSubtitleTimer);
              hostSubtitleTimer = setInterval(function() {
                if (document.hidden) return;
                updateHostSubtitle(readPlaybackState());
              }, 20);
            };
            if (document.readyState === 'loading') {
              document.addEventListener('DOMContentLoaded', boot, false);
            } else {
              boot();
            }
            window.addEventListener('pagehide', function() {
              if (hostSubtitleTimer) clearInterval(hostSubtitleTimer);
              hostSubtitleTimer = 0;
              document.documentElement.classList.remove('__ml-host-subtitle');
              hostSubtitleLayer = null;
              hostSubtitleText = null;
            }, false);
          }

          function installNarrationBridge() {
            window.addEventListener('message', function(event) {
              var data = event && event.data;
              if (!data || typeof data !== 'object') return;
              if (data.__microLesson !== 'narration') return;
              if (event.source && window.parent && event.source !== window.parent) return;
              /* 开场 2 秒内先缓存配音消息：页面此时被按在 0 秒，
                 等封面收起后再投递，避免开场期间出现旁白声音。 */
              if (introState.active && !introState.delivering) {
                introState.pendingNarration = data;
                if (typeof event.stopImmediatePropagation === 'function') {
                  event.stopImmediatePropagation();
                }
                return;
              }
              try {
                handleNarrationMessage(data);
              } catch (error) {
                /* 配音出错不能影响动画本身 */
              }
            }, false);

            installNarrationPlayProbe();
            installNarrationMediaProbe();
            watchMicroNarration();
            if (narrationWrapTimer) clearInterval(narrationWrapTimer);
            narrationWrapTimer = setInterval(watchMicroNarration, 500);
            setTimeout(watchMicroNarration, 300);
            setTimeout(watchMicroNarration, 1500);
            window.addEventListener('pagehide', function() {
              if (narrationWrapTimer) {
                clearInterval(narrationWrapTimer);
                narrationWrapTimer = null;
              }
              stopNarrationFallback();
            }, false);
          }

          function installPlaybackBridge() {
            window.addEventListener('message', function (event) {
              var data = event && event.data;
              if (!data || typeof data !== 'object' || !data.__microLesson) return;
              if (data.__microLesson === 'narration') return; // 由配音桥接处理
              var handled = controlPlayback(data);
              // 桥接认领后阻止页面自己的 message handler 再执行一次，避免 toggle 被翻转两次
              if (handled && typeof event.stopImmediatePropagation === 'function') {
                event.stopImmediatePropagation();
              }
            }, false);

            playbackBridgeTimer = setInterval(pushPlaybackState, 50);
            setTimeout(pushPlaybackState, 300);
            setTimeout(pushPlaybackState, 1200);
          }

          /* 尽早告诉父组件脚本已经执行；微信等环境若拦截 data: URL 内的脚本，
           * 父组件收不到这条消息，会自动切换 iframe 加载方式。 */
          postToParent('bridge-alive', null, 'bridge', {
            ready: true,
            mode: 'iframe'
          });

          installLeaferCanvasReadyWatch();
          installViewportWatchdog();
          installPageErrorHandlers();
          installIntroOverlay();
          installNarrationBridge();
          installHostSubtitle();
          installPlaybackBridge();
          startInjectedLoadingWatch();

          window.addEventListener('message', handleCommand, false);

          window.addEventListener('pagehide', function() {
            if (recorderState.recorder && recorderState.recorder.state !== 'inactive') {
              try {
                recorderState.recorder.stop();
              } catch (error) {
                /* 忽略 */ }
            }
          });

          if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', announceReady, false);
          } else {
            announceReady();
          }
        }
        return '(' + leaferCaptureRuntime.toString() + ')();';
      },

      /* ====================================================================
       * 2 秒开场画面：标题 / 简介 / 工具名 + 生成 / 作者 / 工具二维码
       * --------------------------------------------------------------------
       * 画面由内联 SVG 生成，运行时以 <iframe> 注入生成页；录制时同步画到
       * 一张镜像 canvas，截图 / 录像的合成器能把它一起采集进去。
       * 开场期间动画时钟被按在 0 秒，因此字幕与配音的实际播放时刻整体后移 2 秒，
       * 课程自身的 cue 时间轴不需要改写。
       * ================================================================== */
      introXmlEscape(value) {
        return String(value === undefined || value === null ? '' : value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&apos;');
      },

      introCharWidth(char, fontSize) {
        if (!char) return 0;
        if (/[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/.test(char)) return fontSize;
        if (char === ' ') return fontSize * 0.32;
        if (/[A-Za-z0-9]/.test(char)) return fontSize * 0.58;
        return fontSize * 0.52;
      },

      introTextWidth(value, fontSize) {
        return Array.from(String(value || '')).reduce((sum, char) => {
          return sum + this.introCharWidth(char, fontSize);
        }, 0);
      },

      introWrapText(value, fontSize, maxWidth, maxLines) {
        const source = String(value === undefined || value === null ? '' : value)
          .replace(/\s+/g, ' ')
          .trim();
        if (!source) return [];
        const chars = Array.from(source);
        const lines = [];
        let line = '';
        let width = 0;
        let index = 0;
        while (index < chars.length) {
          const char = chars[index];
          const charWidth = this.introCharWidth(char, fontSize);
          if (line && width + charWidth > maxWidth) {
            lines.push(line.trim());
            line = '';
            width = 0;
            if (lines.length >= maxLines) break;
            continue;
          }
          line += char;
          width += charWidth;
          index += 1;
        }
        if (line && lines.length < maxLines) lines.push(line.trim());
        if (index < chars.length && lines.length) {
          let last = lines[lines.length - 1];
          while (last.length > 1 && this.introTextWidth(last, fontSize) > maxWidth - fontSize) {
            last = last.slice(0, -1);
          }
          lines[lines.length - 1] = last + '…';
        }
        return lines.filter(Boolean);
      },

      buildIntroSvg(meta, animate) {
  const W = Math.max(320, Math.round(Number(meta && meta.width) || 1920));
  const H = Math.max(320, Math.round(Number(meta && meta.height) || 1080));
  const short = Math.min(W, H);
  const portrait = H > W * 1.05;
  const title = String(meta && meta.title || '数学微课').trim();
  const description = String(meta && meta.description || '').trim();
  const toolName = String(meta && meta.toolName || '微课生成器').trim();
  const author = String(meta && meta.author || '').trim();
  const qrImage = String(meta && meta.qrImage || '').trim();
  const showQr = !(
    (meta && meta.showQr) === false || (meta && meta.showQr) === 'false' ||
    (meta && meta.showQr) === 0 || (meta && meta.showQr) === '0'
  );

  const frame = Math.max(10, Math.round(short * 0.02));
  const trayH = Math.max(16, Math.round(H * 0.032));
  const inset = frame + Math.round(short * 0.034);
  const boardBottom = H - frame - trayH - Math.round(short * 0.012);
  const boardW = Math.max(1, W - inset * 2);
  const boardH = Math.max(1, boardBottom - inset);
  const innerInset = inset + Math.round(short * 0.012);
  const innerW = Math.max(1, W - innerInset * 2);
  const innerH = Math.max(1, boardBottom - innerInset - Math.round(short * 0.012));
  const pad = inset + Math.round(short * 0.052);
  const contentW = Math.max(1, W - pad * 2);

  const measureText = (value, fontSize) => Array.from(String(value || '')).reduce((sum, ch) => {
    return sum + (/[\u0000-\u00ff]/.test(ch) ? fontSize * 0.54 : fontSize);
  }, 0);
  const wrapClauses = (value, fontSize, maxWidth, maxLines) => {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    if (!text) return [];
    const chunks = text.match(/[^，。；：！？、]+[，。；：！？、]?/g) || [text];
    if (chunks.some((chunk) => measureText(chunk, fontSize) > maxWidth)) {
      return this.introWrapText(text, fontSize, maxWidth, maxLines);
    }
    const lines = [];
    let line = '';
    for (let i = 0; i < chunks.length; i += 1) {
      const next = line + chunks[i];
      if (line && measureText(next, fontSize) > maxWidth) {
        lines.push(line.trim());
        line = chunks[i];
        if (lines.length >= maxLines) break;
      } else {
        line = next;
      }
    }
    if (line && lines.length < maxLines) lines.push(line.trim());
    if (lines.length > maxLines) return this.introWrapText(text, fontSize, maxWidth, maxLines);
    return lines;
  };

  const kickerFont = Math.max(11, Math.round(short * 0.0155));
  const kickerY = inset + Math.round(short * 0.05);
  const titleFont = Math.round(short * (portrait ? 0.078 : 0.073));
  const titleLineH = titleFont * 1.28;
  const descFont = Math.round(short * (portrait ? 0.03 : 0.029));
  const descLineH = descFont * 1.52;
  const labelFont = Math.max(10, Math.round(short * 0.014));
  const metaFont = Math.round(short * 0.024);
  const smallFont = Math.max(12, Math.round(short * 0.016));

  const splitTitle = title.split(/\s*[·•]\s*/).filter(Boolean);
  const twoLineTitle = portrait && splitTitle.length >= 2;
  const titleRows = [];
  if (twoLineTitle) {
    this.introWrapText(splitTitle[0], titleFont, contentW * 0.96, 2).forEach((text) => titleRows.push({ text, tone: 'main' }));
    this.introWrapText(splitTitle.slice(1).join(' · '), titleFont, contentW * 0.96, 2).forEach((text) => titleRows.push({ text, tone: 'accent' }));
  } else {
    this.introWrapText(title, titleFont, contentW * (portrait ? 0.98 : 0.92), 3).forEach((text) => titleRows.push({ text, tone: 'main' }));
  }
  if (!titleRows.length) titleRows.push({ text: '数学微课', tone: 'main' });
  const titleH = titleRows.length * titleLineH;
  const underlineY = titleLineH * titleRows.length - titleFont * 0.04;

  let descLines = description ? wrapClauses(description, descFont, contentW * 0.86, 3) : [];
  if (descLines.length > 1 && /^[，。；：！？、,.!?;:]+$/.test(descLines[descLines.length - 1])) {
    descLines[descLines.length - 2] += descLines.pop();
  }
  const descH = descLines.length ? descFont * 1.2 + descLines.length * descLineH : 0;

  const qrSize = Math.round(short * 0.145);
  const qrTile = qrSize + Math.round(short * 0.022);
  const qrFramePad = Math.max(4, Math.round(short * 0.005));
  const qrCaptionH = smallFont * 2.1;

  /* 先算底部工具 / 作者文本，再据此推导 colophon 高度。
     隐藏二维码时文本铺满整行，colophon 只保留文本高度。 */
  const textLeft = pad;
  const toolTextMax = showQr
    ? Math.max(80, (W - pad - qrTile) - textLeft - Math.round(short * 0.08))
    : Math.max(80, W - pad - textLeft);
  const toolLines = this.introWrapText('由「' + toolName + '」生成', metaFont, toolTextMax, 2);
  const authorLines = author ? this.introWrapText('作者 · ' + author, smallFont, toolTextMax, 1) : [];
  const toolLineH = metaFont * 1.4;
  const colophonTextH = toolLines.length * toolLineH + (authorLines.length ? smallFont * 1.9 : 0);

  const qrBlockH = showQr
    ? (qrTile + qrFramePad * 2 + qrCaptionH)
    : (colophonTextH + Math.round(short * 0.02));
  const colophonBottom = boardBottom - Math.round(short * 0.035);
  const colophonY = colophonBottom - qrBlockH;
  const qrTileX = W - pad - qrTile;
  const qrTileY = colophonY + qrFramePad;
  const qrX = qrTileX + Math.round((qrTile - qrSize) / 2);
  const qrY = qrTileY + Math.round((qrTile - qrSize) / 2);
  const qrCaptionY = qrTileY + qrTile + qrFramePad + qrCaptionH * 0.55;

  const areaTop = kickerY + kickerFont * 2.6;
  const areaBottom = colophonY - Math.round(short * 0.08);
  const blockH = titleH + descH;
  const blockTop = areaTop + Math.max(0, areaBottom - areaTop - blockH) * (portrait ? 0.44 : 0.42);
  const titleStartY = blockTop + titleFont * 0.5;
  const descStartY = blockTop + titleH + descFont * 1.15;

  const colophonTextTop = colophonY + (qrBlockH - colophonTextH) / 2 + metaFont * 0.55;

  const serif = 'Songti SC, Noto Serif SC, Source Han Serif SC, STSong, serif';
  const sans = 'PingFang SC, Microsoft YaHei, Noto Sans SC, system-ui, sans-serif';
  const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const rootClass = animate ? ' class="mlIntroRoot"' : '';
  const titleClass = animate ? ' class="mlIntroTitle"' : '';
  const descClass = animate ? ' class="mlIntroDesc"' : '';
  const metaClass = animate ? ' class="mlIntroMeta"' : '';
  const parts = [];

  parts.push('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100%" height="100%" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">');
  if (animate) {
    parts.push('<style>' +
      '.mlIntroRoot{animation:mlIntroFade .46s ease both,mlIntroOut .34s ease 1.66s forwards;}' +
      '.mlIntroTitle,.mlIntroDesc,.mlIntroMeta,.mlIntroLabel{transform-box:fill-box;transform-origin:center;}' +
      '.mlIntroTitle{animation:mlIntroRise .62s .12s cubic-bezier(.22,.85,.2,1) both;}' +
      '.mlIntroDesc{animation:mlIntroRise .58s .28s cubic-bezier(.22,.85,.2,1) both;}' +
      '.mlIntroMeta{animation:mlIntroRise .52s .42s cubic-bezier(.22,.85,.2,1) both;}' +
      '.mlIntroLabel{animation:mlIntroFade .5s .05s ease both;}' +
      '@keyframes mlIntroFade{from{opacity:0}to{opacity:1}}' +
      '@keyframes mlIntroOut{to{opacity:0}}' +
      '@keyframes mlIntroRise{from{opacity:0;transform:translateY(' + Math.round(short * 0.02) + 'px)}to{opacity:1;transform:translateY(0)}}' +
      '</style>');
  }
  parts.push('<defs>' +
    '<linearGradient id="mlWood" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#8a5632"/>' +
      '<stop offset="0.18" stop-color="#6f4528"/>' +
      '<stop offset="0.42" stop-color="#805130"/>' +
      '<stop offset="0.7" stop-color="#5d3a22"/>' +
      '<stop offset="1" stop-color="#432715"/>' +
    '</linearGradient>' +
    '<pattern id="mlWoodGrain" width="' + Math.max(18, Math.round(short * 0.05)) + '" height="' + Math.max(7, Math.round(short * 0.014)) + '" patternUnits="userSpaceOnUse">' +
      '<path d="M0 3 H' + Math.round(short * 0.05) + '" stroke="#2b160b" stroke-opacity="0.22" stroke-width="0.8"/>' +
      '<path d="M0 6 H' + Math.round(short * 0.05) + '" stroke="#d9a36c" stroke-opacity="0.09" stroke-width="0.7"/>' +
    '</pattern>' +
    '<linearGradient id="mlBoard" x1="0" y1="0" x2="0.75" y2="1">' +
      '<stop offset="0" stop-color="#2a5147"/>' +
      '<stop offset="0.52" stop-color="#213f37"/>' +
      '<stop offset="1" stop-color="#162e27"/>' +
    '</linearGradient>' +
    '<radialGradient id="mlLight" cx="20%" cy="8%" r="90%" gradientTransform="rotate(10 0.2 0.08)">' +
      '<stop offset="0" stop-color="#f6e3b6" stop-opacity="0.16"/>' +
      '<stop offset="0.42" stop-color="#cfe6dc" stop-opacity="0.05"/>' +
      '<stop offset="1" stop-color="#cfe6dc" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="mlVignette" cx="50%" cy="44%" r="76%">' +
      '<stop offset="0" stop-color="#06110d" stop-opacity="0"/>' +
      '<stop offset="0.62" stop-color="#06110d" stop-opacity="0.12"/>' +
      '<stop offset="1" stop-color="#06110d" stop-opacity="0.6"/>' +
    '</radialGradient>' +
    '<linearGradient id="mlFoot" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#06110d" stop-opacity="0"/>' +
      '<stop offset="1" stop-color="#06110d" stop-opacity="0.4"/>' +
    '</linearGradient>' +
    '<linearGradient id="mlRim" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#f6e3b6" stop-opacity="0.35"/>' +
      '<stop offset="0.55" stop-color="#f6e3b6" stop-opacity="0.1"/>' +
      '<stop offset="1" stop-color="#f6e3b6" stop-opacity="0"/>' +
    '</linearGradient>' +
    '<filter id="mlChalk" x="-18%" y="-18%" width="136%" height="136%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" result="noise"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="noise" scale="1.6" xChannelSelector="R" yChannelSelector="G"/>' +
    '</filter>' +
    '<clipPath id="mlBoardClip"><rect x="' + innerInset + '" y="' + innerInset + '" width="' + innerW + '" height="' + innerH + '" rx="6"/></clipPath>' +
  '</defs>');

  parts.push('<rect width="' + W + '" height="' + H + '" fill="#0b1411"/>');
  parts.push('<rect x="' + frame + '" y="' + frame + '" width="' + (W - frame * 2) + '" height="' + (H - frame * 2) + '" rx="' + Math.round(frame * 0.9) + '" fill="url(#mlWood)"/>');
  parts.push('<rect x="' + frame + '" y="' + frame + '" width="' + (W - frame * 2) + '" height="' + (H - frame * 2) + '" rx="' + Math.round(frame * 0.9) + '" fill="url(#mlWoodGrain)" opacity="0.55"/>');
  parts.push('<rect x="' + (frame + 3) + '" y="' + (frame + 3) + '" width="' + (W - (frame + 3) * 2) + '" height="' + (H - (frame + 3) * 2) + '" rx="' + Math.max(4, Math.round(frame * 0.7)) + '" fill="none" stroke="#c08a58" stroke-opacity="0.35" stroke-width="1.2"/>');
  parts.push('<rect x="' + inset + '" y="' + inset + '" width="' + boardW + '" height="' + boardH + '" rx="8" fill="#1e3a33"/>');
  parts.push('<rect x="' + innerInset + '" y="' + innerInset + '" width="' + innerW + '" height="' + innerH + '" rx="6" fill="url(#mlBoard)"/>');
  parts.push('<rect x="' + innerInset + '" y="' + innerInset + '" width="' + innerW + '" height="' + innerH + '" rx="6" fill="url(#mlLight)" clip-path="url(#mlBoardClip)"/>');
  parts.push('<rect x="' + innerInset + '" y="' + innerInset + '" width="' + innerW + '" height="2" fill="url(#mlRim)" clip-path="url(#mlBoardClip)"/>');
  parts.push('<rect x="' + innerInset + '" y="' + innerInset + '" width="' + innerW + '" height="' + innerH + '" rx="6" fill="url(#mlVignette)" clip-path="url(#mlBoardClip)"/>');
  /* 极淡的粉笔擦痕 */
  parts.push('<ellipse cx="' + Math.round(W * 0.17) + '" cy="' + Math.round(H * 0.66) + '" rx="' + Math.round(W * 0.14) + '" ry="' + Math.round(short * 0.018) + '" fill="#cfe6dc" opacity="0.025"/>');
  parts.push('<ellipse cx="' + Math.round(W * 0.83) + '" cy="' + Math.round(H * 0.24) + '" rx="' + Math.round(W * 0.1) + '" ry="' + Math.round(short * 0.014) + '" fill="#9fd8ff" opacity="0.022"/>');

  /* 粉笔数学水印：坐标轴 + 抛物线 + 切线，低到只做纹理 */
  const gx = Math.round(W * (portrait ? 0.5 : 0.72));
  const gy = Math.round(H * (portrait ? 0.64 : 0.58));
  const gr = Math.round(short * (portrait ? 0.2 : 0.21));
  parts.push('<g opacity="0.05" stroke="#cfe6dc" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
    '<path d="M' + (gx - gr) + ' ' + (gy - gr * 0.75) + ' H' + (gx + gr) + ' M' + (gx - gr) + ' ' + (gy - gr * 0.25) + ' H' + (gx + gr) + ' M' + (gx - gr) + ' ' + (gy + gr * 0.25) + ' H' + (gx + gr) + ' M' + (gx - gr) + ' ' + (gy + gr * 0.75) + ' H' + (gx + gr) + '" stroke-opacity="0.28" stroke-width="1.2"/>' +
    '<path d="M' + (gx - gr * 0.75) + ' ' + (gy - gr) + ' V' + (gy + gr) + ' M' + (gx - gr * 0.25) + ' ' + (gy - gr) + ' V' + (gy + gr) + ' M' + (gx + gr * 0.25) + ' ' + (gy - gr) + ' V' + (gy + gr) + ' M' + (gx + gr * 0.75) + ' ' + (gy - gr) + ' V' + (gy + gr) + '" stroke-opacity="0.28" stroke-width="1.2"/>' +
    '<path d="M' + (gx - gr * 1.08) + ' ' + gy + ' H' + (gx + gr * 1.08) + ' M' + gx + ' ' + (gy - gr * 1.08) + ' V' + (gy + gr * 1.08) + '"/>' +
    '<path d="M' + (gx - gr * 0.92) + ' ' + (gy + gr * 0.62) + ' Q' + gx + ' ' + (gy - gr * 1.42) + ' ' + (gx + gr * 0.92) + ' ' + (gy + gr * 0.62) + '"/>' +
    '<path d="M' + (gx - gr * 0.72) + ' ' + (gy + gr * 0.38) + ' L' + (gx + gr * 0.72) + ' ' + (gy + gr * 0.38) + '" stroke-opacity="0.45" stroke-dasharray="3 10"/>' +
    '<circle cx="' + gx + '" cy="' + Math.round(gy - gr * 0.4) + '" r="' + Math.max(3, Math.round(gr * 0.022)) + '" fill="#cfe6dc" stroke="none" opacity="0.8"/>' +
    '<circle cx="' + Math.round(gx + gr * 0.58) + '" cy="' + Math.round(gy + gr * 0.3) + '" r="' + Math.max(2, Math.round(gr * 0.016)) + '" fill="#f2d16b" stroke="none" opacity="0.7"/>' +
  '</g>');

  /* 粉笔槽 */
  const trayX = frame + 18;
  const trayW = W - (frame + 18) * 2;
  const trayY = boardBottom + Math.round(short * 0.006);
  parts.push('<rect x="' + trayX + '" y="' + trayY + '" width="' + trayW + '" height="' + trayH + '" rx="5" fill="#6f4528"/>');
  parts.push('<rect x="' + trayX + '" y="' + trayY + '" width="' + trayW + '" height="5" rx="3" fill="#c08a58"/>');
  const chalkY = trayY + Math.round(short * 0.014);
  parts.push('<rect x="' + Math.round(W * 0.12) + '" y="' + chalkY + '" width="' + Math.round(W * 0.085) + '" height="7" rx="3" fill="#f4f1e8"/>');
  parts.push('<rect x="' + Math.round(W * 0.23) + '" y="' + chalkY + '" width="' + Math.round(W * 0.06) + '" height="7" rx="3" fill="#f2d16b"/>');
  parts.push('<rect x="' + Math.round(W * 0.31) + '" y="' + chalkY + '" width="' + Math.round(W * 0.045) + '" height="7" rx="3" fill="#9fd8ff"/>');
  for (let d = 0; d < 18; d += 1) {
    parts.push('<ellipse cx="' + Math.round(W * 0.1 + d * (W * 0.045)) + '" cy="' + Math.round(boardBottom - 4 - (d % 3) * 2) + '" rx="' + (1 + (d % 4)) + '" ry="' + (1 + (d % 3)) + '" fill="#f4f1e8" opacity="' + (0.08 + (d % 4) * 0.02) + '"/>');
  }

  /* 标题 */
  parts.push('<g' + titleClass + '>');
  for (let i = 0; i < titleRows.length; i += 1) {
    const row = titleRows[i];
    const y = titleStartY + i * titleLineH;
    if (!twoLineTitle && titleRows.length === 1 && splitTitle.length >= 2) {
      const firstPart = splitTitle[0];
      const secondPart = splitTitle.slice(1).join(' · ');
      parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(y) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + serif + '" font-size="' + titleFont + '" font-weight="700" letter-spacing="' + Math.round(-titleFont * 0.01) + '">' +
        '<tspan fill="#f4f1e8">' + this.introXmlEscape(firstPart) + '</tspan>' +
        '<tspan fill="#7f9990"> · </tspan>' +
        '<tspan fill="#f2d16b">' + this.introXmlEscape(secondPart) + '</tspan>' +
      '</text>');
      continue;
    }
    const fill = row.tone === 'accent' ? '#f2d16b' : '#f4f1e8';
    parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(y) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + serif + '" font-size="' + titleFont + '" font-weight="700" letter-spacing="' + Math.round(-titleFont * 0.01) + '" fill="' + fill + '">' + this.introXmlEscape(row.text) + '</text>');
  }
  const underlineW = Math.round(titleFont * 1.72);
  parts.push('<rect x="' + Math.round(W / 2 - underlineW / 2) + '" y="' + Math.round(blockTop + underlineY) + '" width="' + underlineW + '" height="' + Math.max(5, Math.round(short * 0.006)) + '" rx="3" fill="#f2d16b" opacity="0.9" filter="url(#mlChalk)"/>');
  parts.push('</g>');

  /* 简介 */
  if (descLines.length) {
    parts.push('<g' + descClass + '>');
    for (let j = 0; j < descLines.length; j += 1) {
      const y = descStartY + j * descLineH;
      parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(y) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + sans + '" font-size="' + descFont + '" font-weight="500" fill="#cfe6dc">' + this.introXmlEscape(descLines[j]) + '</text>');
    }
    parts.push('</g>');
  }

  /* 底部渐隐，让 colophon 落在暗部 */
  parts.push('<rect x="' + innerInset + '" y="' + Math.round(colophonY - short * 0.1) + '" width="' + innerW + '" height="' + Math.round(boardBottom - colophonY + short * 0.1) + '" fill="url(#mlFoot)" clip-path="url(#mlBoardClip)"/>');

  /* 底部 colophon：左侧工具/作者，右侧二维码 */
  parts.push('<g' + metaClass + '>');
  parts.push('<line x1="' + pad + '" y1="' + Math.round(colophonY - short * 0.022) + '" x2="' + (W - pad) + '" y2="' + Math.round(colophonY - short * 0.022) + '" stroke="#cfe6dc" stroke-opacity="0.16" stroke-width="1"/>');
  parts.push('<rect x="' + Math.round(pad) + '" y="' + Math.round(colophonY + qrBlockH * 0.22) + '" width="' + Math.max(3, Math.round(short * 0.004)) + '" height="' + Math.round(qrBlockH * 0.56) + '" rx="2" fill="#f2d16b" opacity="0.8" filter="url(#mlChalk)"/>');
  for (let k = 0; k < toolLines.length; k += 1) {
    const y = colophonTextTop + k * toolLineH;
    parts.push('<text x="' + Math.round(textLeft + short * 0.022) + '" y="' + Math.round(y) + '" dominant-baseline="middle" font-family="' + serif + '" font-size="' + metaFont + '" font-weight="700" fill="#f4f1e8">' + this.introXmlEscape(toolLines[k]) + '</text>');
  }
  if (authorLines.length) {
    parts.push('<text x="' + Math.round(textLeft + short * 0.022) + '" y="' + Math.round(colophonTextTop + (toolLines.length - 1) * toolLineH + metaFont * 1.25) + '" dominant-baseline="middle" font-family="' + mono + '" font-size="' + smallFont + '" font-weight="500" letter-spacing="0.5" fill="#9fd8ff">' + this.introXmlEscape(authorLines[0]) + '</text>');
  }
  if (showQr) {
    parts.push('<line x1="' + Math.round(qrTileX - short * 0.04) + '" y1="' + Math.round(colophonY + qrBlockH * 0.2) + '" x2="' + Math.round(qrTileX - short * 0.04) + '" y2="' + Math.round(colophonY + qrBlockH * 0.8) + '" stroke="#cfe6dc" stroke-opacity="0.14" stroke-width="1"/>');
    parts.push('<rect x="' + Math.round(qrTileX - qrFramePad) + '" y="' + Math.round(qrTileY - qrFramePad) + '" width="' + (qrTile + qrFramePad * 2) + '" height="' + (qrTile + qrFramePad * 2) + '" rx="2" fill="none" stroke="#f2d16b" stroke-width="1.6" opacity="0.72" filter="url(#mlChalk)"/>');
    parts.push('<rect x="' + qrTileX + '" y="' + Math.round(qrTileY) + '" width="' + qrTile + '" height="' + qrTile + '" rx="2" fill="#efe8d8" stroke="rgba(21,26,33,0.10)" stroke-width="1"/>');
    if (qrImage) {
      parts.push('<image x="' + qrX + '" y="' + qrY + '" width="' + qrSize + '" height="' + qrSize + '" href="' + this.introXmlEscape(qrImage) + '" xlink:href="' + this.introXmlEscape(qrImage) + '" preserveAspectRatio="xMidYMid meet"/>');
    } else {
      parts.push('<text x="' + Math.round(qrTileX + qrTile / 2) + '" y="' + Math.round(qrTileY + qrTile / 2) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + sans + '" font-size="' + Math.max(9, Math.round(smallFont * 0.7)) + '" font-weight="500" fill="#5f574c">二维码</text>');
    }
    parts.push('<text x="' + Math.round(qrTileX + qrTile / 2) + '" y="' + Math.round(qrCaptionY) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + mono + '" font-size="' + Math.max(9, Math.round(smallFont * 0.78)) + '" font-weight="500" letter-spacing="0.4" fill="#9fd8ff">扫码 · 查看本工具</text>');
  }
  parts.push('</g>');

  parts.push('</svg>');
  return parts.join('');
},

      buildIntroConfig() {
        const meta = this.introMeta;
        if (!meta || !meta.title) return null;
        return {
          seconds: 2,
          width: meta.width,
          height: meta.height,
          svg: this.buildIntroSvg(meta, true),
          snapshot: this.buildIntroSvg(meta, false)
        };
      },

      /**
       * 右下角「隐藏 / 显示二维码」开关：切换本地覆盖并重建 iframe。
       * 开场配置在 injectCaptureRuntime 时一次性写进 iframe HTML，所以需要重新挂载后
       * 下一次开场 / 重播 / 录制才会反映最新状态；录制中禁用，避免打断录制。
       */
      toggleIntroQr() {
        if (this.isRecording || this.recordingBusy) return;
        this.introQrOverride = !this.introQrVisible;
      },

      /**
       * 把「加载提示 + 截图/录制运行时」注入到 HTML 字符串中。
       * 运行时代码优先放在 <head> 开始处，确保先于业务脚本执行（Canvas 画布上下文
       * 补丁要抢在 LeaferJS 创建 renderer 之前）；加载提示放在 <body> 最前面，
       * 保证业务脚本报错时也能先看到提示。
       *
       * 这个方法在 codeBase64Url 里被调用，也就是「转 base64 之前」完成注入，
       * 因此 data URL / Blob / srcdoc 三种加载方式拿到的都是同一份带提示的 HTML。
       */
      injectCaptureRuntime(html, subtitles) {
        if (typeof html !== 'string' || !html.trim()) return html;

        const marker = 'data-leafer-capture';
        if (html.indexOf(marker) !== -1) return html;

        /* 生成代码里的 unpkg Leafer 直接换成本站同源副本：
           既避免 CDN 被拦截，也避免 unpkg 请求超时把动画启动卡住。 */
        const localLeafer = window.location.origin + '/common/leafer.min.js';
        html = html.replace(
          /https?:\/\/unpkg\.com\/leafer-ui@[^/'"\s]+\/dist\/web\.min\.js/gi,
          localLeafer
        );

        /* 数学公式引擎由 appCode 预热到 window.__ML_MATH_ENGINE__：
           预览 / 分享 / 历史版本走这里注入；导出的 HTML 里 appCode 不在场，
           引擎已经直接写进 accountData.code，用 data-ml-mathjax 标记去重。 */
        const needMathEngine = (
          /<script[^>]*id=['"]ml-math['"][^>]*>/i.test(html) ||
          html.indexOf('MLMath') !== -1
        ) && html.indexOf('data-ml-mathjax') === -1;
        const mathEngineInjection = needMathEngine && window.__ML_MATH_ENGINE__
          ? String(window.__ML_MATH_ENGINE__)
          : '';
        /* 小学版：宿主绘制小黑板背景，页面只负责粉笔色内容 */
        const blackboardInjection = (
          window.__ML_BLACKBOARD_ENGINE__ &&
          html.indexOf('data-ml-blackboard') === -1
        ) ? String(window.__ML_BLACKBOARD_ENGINE__) : '';

        const loadingStyle = `
#__leafer_loading_overlay__ {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 24px;
  background: rgba(8, 13, 23, 0.94);
  color: #e2e8f0;
  font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  transition: opacity 0.3s ease;
}
#__leafer_loading_overlay__ .__leafer_loading_card__ {
  display: flex;
  align-items: center;
  gap: 14px;
  box-sizing: border-box;
  width: max-content;
  max-width: 440px;
  padding: 16px 18px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 14px;
  background: rgba(30, 41, 59, 0.94);
  box-shadow: 0 24px 60px -20px rgba(0, 0, 0, 0.65);
}
#__leafer_loading_overlay__ .__leafer_loading_spinner__ {
  flex-shrink: 0;
  box-sizing: border-box;
  width: 28px;
  height: 28px;
  border: 3px solid rgba(148, 163, 184, 0.28);
  border-top-color: #22d3ee;
  border-radius: 9999px;
  animation: __leafer_loading_spin 0.85s linear infinite;
}
#__leafer_loading_overlay__ .__leafer_loading_copy__ {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
#__leafer_loading_overlay__ .__leafer_loading_title__ {
  color: #f8fafc;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
}
#__leafer_loading_overlay__ .__leafer_loading_hint__ {
  color: #94a3b8;
  font-size: 11px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
#__leafer_loading_overlay__ .__leafer_loading_wechat__ {
  color: #64748b;
  font-size: 10px;
  line-height: 1.6;
}
@keyframes __leafer_loading_spin {
  to { transform: rotate(360deg); }
}
@media (max-width: 640px) {
  #__leafer_loading_overlay__ { padding: 16px; }
  #__leafer_loading_overlay__ .__leafer_loading_card__ { max-width: 100%; padding: 14px 16px; }
}
`;

        /* 宿主字幕：生成结果里的 subtitles 数组是权威文本；运行时会用
           MICRO.cues 的重排时间对齐，并把页面自带的 #subtitle 隐藏。 */
        const hostSubtitleList = Array.isArray(subtitles)
          ? subtitles.filter((item) => {
              if (!item || typeof item !== 'object') return false;
              const text = String(item.text === undefined || item.text === null ? '' : item.text).trim();
              const start = Number(item.start);
              const end = Number(item.end);
              return !!text && isFinite(start) && isFinite(end) && end > start;
            }).map((item) => ({
              id: String(item.id || ''),
              start: Number(item.start),
              end: Number(item.end),
              text: String(item.text || '').trim()
            }))
          : [];
        const hasHostSubtitles = hostSubtitleList.length > 0;
        const hostSubtitleJson = hasHostSubtitles
          ? JSON.stringify(hostSubtitleList)
            .replace(/</g, '\\u003c')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029')
          : '';
        const hostSubtitleSafeStyle = `
:root { --ml-subtitle-safe-bottom: 22vh; }
`;
        const hostSubtitleStyle = `
#__ml_host_subtitle__ {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 2vh;
  z-index: 2147482999;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 100%;
  height: 13vh;
  min-height: 92px;
  max-height: 220px;
  padding: 0 6%;
  pointer-events: none;
  font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
}
#__ml_host_subtitle_text__ {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  max-width: 100%;
  max-height: 100%;
  overflow: hidden;
  padding: 0.32em 0.8em;
  border: 1px solid rgba(31, 41, 55, 0.12);
  border-radius: 0.55em;
  background: rgba(252, 250, 243, 0.94);
  color: #1f2937;
  font-size: clamp(20px, 3.2vmin, 44px);
  font-weight: 500;
  line-height: 1.42;
  letter-spacing: 0.01em;
  text-align: center;
  text-wrap: balance;
  box-shadow: 0 10px 30px -18px rgba(2, 8, 23, 0.7);
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.18s ease, transform 0.18s ease;
}
#__ml_host_subtitle__.is-visible #__ml_host_subtitle_text__ {
  opacity: 1;
  transform: translateY(0);
}
html.__ml-host-subtitle #subtitle {
  display: none !important;
  visibility: hidden !important;
}
`;
        const hostSubtitleData = hasHostSubtitles
          ? '<script data-leafer-capture="subtitles">window.__ML_HOST_SUBTITLES__ = '
            + hostSubtitleJson + ';<' + '/script>'
          : '';
        const hostSubtitleStyleTag = hasHostSubtitles
          ? '<style id="__ml_host_subtitle_style__">' + hostSubtitleStyle + '</style>'
          : '';
        const hostSubtitleLayer = hasHostSubtitles
          ? '<div id="__ml_host_subtitle__" aria-hidden="true"><span id="__ml_host_subtitle_text__"></span></div>'
          : '';

        /* 2 秒开场：配置、样式与 iframe 占位一起注入。
           运行时在占位 div 解析出来后把 iframe srcdoc 填上，并按住动画时钟 2 秒。 */
        const introConfig = this.buildIntroConfig();
        const introConfigJson = introConfig
          ? JSON.stringify(introConfig)
            .replace(/</g, '\\u003c')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029')
          : '';
        const introConfigScript = introConfig
          ? '<script ' + marker + '="intro">window.__ML_INTRO_CONFIG__ = '
            + introConfigJson + ';<' + '/script>'
          : '';
        const introStyle = introConfig ? `
<style id="__ml_intro_style__">
#__ml_intro_overlay__ {
  position: fixed;
  inset: 0;
  z-index: 2147483600;
  display: none;
  overflow: hidden;
  background: #0b1411;
  pointer-events: none;
}
#__ml_intro_overlay__ iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #0b1411;
}
</style>
` : '';
        const introOverlay = introConfig ? [
          '',
          '<!-- 2 秒开场过渡：iframe 注入，动画时钟在开场期间保持在 0 秒 -->',
          '<div id="__ml_intro_overlay__" aria-hidden="true">',
          '  <iframe id="__ml_intro_frame__" title="课程开场" scrolling="no"></iframe>',
          '</div>',
          ''
        ].join('\n') : '';

        const loadingOverlay = [
          '',
          '<!-- leafer loading overlay injected before base64 encoding -->',
          '<div id="__leafer_loading_overlay__" role="status" aria-live="polite">',
          '  <div class="__leafer_loading_card__">',
          '    <span class="__leafer_loading_spinner__" aria-hidden="true"></span>',
          '    <div class="__leafer_loading_copy__">',
          '      <strong id="__leafer_loading_title__" class="__leafer_loading_title__">正在加载 LeaferJS 动画</strong>',
          '      <span id="__leafer_loading_hint__" class="__leafer_loading_hint__">正在准备 Canvas 渲染环境，请稍候…</span>',
          '      <span class="__leafer_loading_wechat__">微信中若长时间无响应，请点右上角 ··· 选择“在浏览器打开”。</span>',
          '    </div>',
          '  </div>',
          '</div>',
          hostSubtitleLayer,
          ''
        ].join('\n');

        const headInjection = [
          '',
          '<!-- leafer CDN fallback + host subtitle + capture bridge + loading UI injected before base64 encoding -->',
          '<script>(function(){try{Object.defineProperty(window,"devicePixelRatio",{value:1,writable:true,configurable:true});}catch(e){try{window.devicePixelRatio=1;}catch(e2){}}})();<' + '/script>',
          '<style id="__ml_subtitle_safe_style__">' + hostSubtitleSafeStyle + '</style>',
          introStyle,
          introConfigScript,
          mathEngineInjection,
          hostSubtitleData,
          hostSubtitleStyleTag,
          '<script src="' + (window.location.origin + '/common/leafer.min.js') + '"><' + '/script>',
          '<style id="__leafer_loading_style__">' + loadingStyle + '</style>',
          '<script ' + marker + '="bridge">',
          this.buildCaptureRuntimeSource(),
          '<' + '/script>',
          ''
        ].join('\n');

        let output = html;

        /* 在指定开标签之后插入片段；返回是否插入成功。 */
        const insertAfterTag = (regex, fragment) => {
          const match = regex.exec(output);
          if (!match) return false;
          const index = match.index + match[0].length;
          output = output.slice(0, index) + fragment + output.slice(index);
          return true;
        };

        /* 小黑板补丁必须放在页面自己的 Leafer 脚本之后、主动画脚本之前；
           这样 LeaferUI 已经就绪，构造器包装不会被页面加载覆盖。 */
        if (blackboardInjection) {
          const leaferScript = /<script[^>]*src=['"][^'"]*leafer[^'"]*['"][^>]*>\s*<\/script>/i;
          if (!insertAfterTag(leaferScript, blackboardInjection)) {
            if (!insertAfterTag(/<body(?:\s[^>]*)?>/i, blackboardInjection)) {
              if (!insertAfterTag(/<\/head\s*>/i, blackboardInjection)) {
                output += blackboardInjection;
              }
            }
          }
        }

        /* 运行时代码必须尽量早执行，优先放在 head 内。 */
        if (!insertAfterTag(/<head(?:\s[^>]*)?>/i, headInjection)) {
          if (!insertAfterTag(/<html(?:\s[^>]*)?>/i, headInjection)) {
            if (!insertAfterTag(/<!doctype[^>]*>/i, headInjection)) {
              output = headInjection + output;
            }
          }
        }

        /* 加载提示放在 body 最前面，确保即使业务脚本报错也能先看到提示。 */
        if (!insertAfterTag(/<body(?:\s[^>]*)?>/i, loadingOverlay + introOverlay)) {
          const bodyClose = /<\/body\s*>/i.exec(output);
          if (bodyClose) {
            output = output.slice(0, bodyClose.index) + loadingOverlay + introOverlay + output.slice(bodyClose.index);
          } else {
            const htmlClose = /<\/html\s*>/i.exec(output);
            if (htmlClose) {
              output = output.slice(0, htmlClose.index) + loadingOverlay + introOverlay + output.slice(htmlClose.index);
            } else {
              output += loadingOverlay + introOverlay;
            }
          }
        }

        return output;
      },

      /* ====================================================================
       * 预览画布窗口尺寸
       * 画布内部按 accountData.width × accountData.height 的设计分辨率渲染，
       * 宽屏按可用区域等比缩放并居中；小屏按整行宽度铺满，超出高度由根容器滚动。
       * ================================================================== */
      observeCanvasStage() {
        const stage = this.$refs.canvasStage;
        if (!stage) return;

        this.teardownCanvasStage();
        this.measureCanvasStage();

        if (typeof window.ResizeObserver === 'function') {
          try {
            this.canvasStageObserver = new window.ResizeObserver(() => {
              this.measureCanvasStage();
            });
            this.canvasStageObserver.observe(stage);
            return;
          } catch (error) {
            this.canvasStageObserver = null;
          }
        }

        window.addEventListener('resize', this.measureCanvasStage);
        window.addEventListener('orientationchange', this.measureCanvasStage);
        this.canvasStageUsesWindowResize = true;
      },

      measureCanvasStage() {
        const stage = this.$refs.canvasStage;
        if (!stage) return;

        /* 小屏控制条移到画布下方，用 CSS 变量声明预留高度；
         * 桌面为 0，仍保持原来的悬浮控制条。 */
        let reserve = 0;
        if (typeof window.getComputedStyle === 'function') {
          reserve = parseFloat(
            window.getComputedStyle(stage).getPropertyValue('--tl-bar-reserve')
          );
          if (!isFinite(reserve) || reserve < 0) reserve = 0;
        }

        /* 用 clientWidth/clientHeight（布局尺寸）而不是 getBoundingClientRect：
         * 宿主若用 transform 缩放预览卡片，rect 会返回缩放后的视觉尺寸，
         * 再乘一次缩放会让画布被重复缩小。 */
        const width = stage.clientWidth;
        const height = stage.clientHeight;
        if (width === this.canvasStageWidth &&
          height === this.canvasStageHeight &&
          reserve === this.canvasBarReserve) return;
        this.canvasStageWidth = width;
        this.canvasStageHeight = height;
        this.canvasBarReserve = reserve;
      },

      teardownCanvasStage() {
        if (this.canvasStageObserver) {
          try {
            this.canvasStageObserver.disconnect();
          } catch (error) {
            /* 忽略 */
          }
          this.canvasStageObserver = null;
        }
        if (this.canvasStageUsesWindowResize) {
          window.removeEventListener('resize', this.measureCanvasStage);
          window.removeEventListener('orientationchange', this.measureCanvasStage);
          this.canvasStageUsesWindowResize = false;
        }
      },

      teardownCaptureBridge() {
        if (this.bridgeTornDown) return;
        this.bridgeTornDown = true;

        if (this.visibilityHandler && typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', this.visibilityHandler);
          this.visibilityHandler = null;
        }
        window.removeEventListener('message', this.handleMessage);
        window.removeEventListener('keydown', this.handleKeydown);
        this.rejectPendingCommands('组件已销毁');
        if (this.statusTimer) {
          clearTimeout(this.statusTimer);
          this.statusTimer = null;
        }
        if (this.copyResetTimer) {
          clearTimeout(this.copyResetTimer);
          this.copyResetTimer = null;
        }
        this.clearSceneLoadingTimers();
        this.clearSourceFallbackCheck();
        this.cancelActiveConversion();
        this.revokeIframeBlobUrl();
        this.releaseVideoObjectUrl();
      },

      /* ====================================================================
       * iframe 页面异常弹窗
       * ================================================================== */
      resetPageErrors() {
        this.pageErrors = [];
        this.errorDialogVisible = false;
        this.copyState = '';
        this.errorSeq = 0;
        this.seenPageErrorIds = Object.create(null);
        this.errorDialogSuppressedUntil = 0;

        if (this.copyResetTimer) {
          clearTimeout(this.copyResetTimer);
          this.copyResetTimer = null;
        }
      },

      /**
       * iframe 在页面加载过程中可能已经产生异常，但组件的 message 监听尚未
       * 建立。iframe 内会缓存最近 50 条异常，这里在 load 之后补拉一次，
       * 配合 pageToken + pageErrorId 去重。
       */
      async requestPageErrors() {
        try {
          const result = await this.postCommand('getPageErrors', {}, 5000);
          if (!result || !Array.isArray(result.errors)) return;
          for (let i = 0; i < result.errors.length; i += 1) {
            this.handlePageError(result.errors[i]);
          }
        } catch (error) {
          /* iframe 已卸载或尚未就绪时忽略 */
        }
      },

      handlePageError(data) {
        if (!data) return;

        const type = data.type || 'error';
        const message = this.safeErrorText(data.message, 2000) || '未知异常';
        const source = this.safeErrorText(data.source, 800);
        const stack = this.safeErrorText(data.stack, 6000);
        const line = Number(data.line) || 0;
        const column = Number(data.column) || 0;
        const pageToken = data.pageToken || 'unknown';
        const errorId = data.pageErrorId;

        let dedupeKey = '';
        if (errorId) {
          dedupeKey = pageToken + ':' + errorId;
        } else {
          dedupeKey = 'fallback:' + type + '|' + message + '|' + source + '|' + line + '|' + column;
        }

        if (this.seenPageErrorIds[dedupeKey]) return;
        this.seenPageErrorIds[dedupeKey] = true;

        this.errorSeq += 1;
        const item = {
          id: this.errorSeq,
          type: type,
          typeLabel: this.errorTypeLabel(type),
          message: message,
          stack: stack,
          location: this.formatErrorLocation(source, line, column),
          timeLabel: this.formatErrorTime(data.timestamp),
          timestamp: Number(data.timestamp) || Date.now()
        };

        this.pageErrors = this.pageErrors.concat(item).slice(-50);

        if (!this.errorDialogVisible && Date.now() >= this.errorDialogSuppressedUntil) {
          this.errorDialogVisible = true;
          this.copyState = '';
          this.$nextTick(() => {
            if (this.$refs.errorDialog && this.$refs.errorDialog.focus) {
              this.$refs.errorDialog.focus();
            }
          });
        }
      },

      openErrorDialog() {
        if (!this.pageErrors.length) return;
        this.errorDialogVisible = true;
        this.copyState = '';
        this.$nextTick(() => {
          if (this.$refs.errorDialog && this.$refs.errorDialog.focus) {
            this.$refs.errorDialog.focus();
          }
        });
      },

      closeErrorDialog() {
        this.errorDialogVisible = false;
        /* 用户主动关闭后短暂抑制自动弹窗，避免页面持续报错时弹窗反复抢焦点；
         * 新异常仍会累计到工具栏的异常计数中。 */
        this.errorDialogSuppressedUntil = Date.now() + 5000;
      },

      handleKeydown(event) {
        if (!this.errorDialogVisible) return;
        if (event.key === 'Escape' || event.key === 'Esc' || event.keyCode === 27) {
          event.preventDefault();
          this.closeErrorDialog();
        }
      },

      async copyErrorInfo() {
        if (!this.pageErrors.length) return;

        this.copyState = 'copying';
        const text = this.buildErrorCopyText();
        let copied = false;

        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            copied = true;
          }
        } catch (error) {
          copied = false;
        }

        if (!copied) copied = this.copyTextFallback(text);

        this.copyState = copied ? 'copied' : 'failed';
        if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
        this.copyResetTimer = setTimeout(() => {
          this.copyResetTimer = null;
          this.copyState = '';
        }, 2500);
      },

      copyTextFallback(text) {
        try {
          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.setAttribute('readonly', 'readonly');
          textarea.style.position = 'fixed';
          textarea.style.top = '0';
          textarea.style.left = '-9999px';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.focus();
          textarea.select();
          textarea.setSelectionRange(0, textarea.value.length);
          const result = document.execCommand('copy');
          textarea.remove();
          return result;
        } catch (error) {
          return false;
        }
      },

      buildErrorCopyText() {
        const lines = [];
        lines.push('页面运行异常（共 ' + this.pageErrors.length + ' 条）');
        lines.push('导出时间：' + this.formatErrorTime(Date.now()));
        lines.push('');

        for (let i = 0; i < this.pageErrors.length; i += 1) {
          const item = this.pageErrors[i];
          lines.push('[' + (i + 1) + '] ' + item.timeLabel + ' · ' + item.typeLabel);
          lines.push(item.message);
          if (item.location) lines.push('位置：' + item.location);
          if (item.stack) {
            lines.push('堆栈：');
            lines.push(item.stack);
          }
          lines.push('----------------------------------------');
        }

        return lines.join('\n');
      },

      errorTypeLabel(type) {
        switch (type) {
          case 'error':
            return '脚本错误';
          case 'promise':
            return 'Promise 异常';
          case 'resource':
            return '资源加载失败';
          case 'canvas':
            return 'Canvas 画布异常';
          default:
            return '页面异常';
        }
      },

      formatErrorTime(timestamp) {
        const value = Number(timestamp);
        const date = new Date(isFinite(value) && value > 0 ? value : Date.now());
        const pad = (number) => String(number).padStart(2, '0');
        return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
      },

      formatErrorLocation(source, line, column) {
        let location = source || '';
        if (line) location += (location ? ':' : '') + line;
        if (column) location += (location ? ':' : '') + column;
        return location;
      },

      safeErrorText(value, maxLength) {
        if (value === null || value === undefined) return '';
        let text = String(value);
        const limit = maxLength || 2000;
        if (text.length > limit) text = text.slice(0, limit) + '…';
        return text;
      },

      /* ====================================================================
       * 动画画布加载状态
       * ================================================================== */
      resetSceneLoading() {
        this.sceneReady = false;
        this.sceneLoadSlow = false;
        this.sceneLoadTimedOut = false;
        this.parentLoadingOverlayHidden = false;
        this.clearSceneLoadingTimers();
      },

      startSceneLoadingTimers() {
        this.clearSceneLoadingTimers();
        this.sceneSlowTimer = setTimeout(() => {
          if (!this.sceneReady) this.sceneLoadSlow = true;
        }, 5000);
        this.sceneTimeoutTimer = setTimeout(() => {
          if (!this.sceneReady) {
            this.sceneLoadSlow = true;
            this.sceneLoadTimedOut = true;
          }
        }, 12000);
        /* 若组件端的 scene-ready 消息被微信等环境拦截，4.5 秒后先让出遮罩，
         * 显示 iframe 内部自己注入的加载 / 失败提示。 */
        this.sceneParentOverlayTimer = setTimeout(() => {
          if (!this.sceneReady) this.parentLoadingOverlayHidden = true;
        }, 4500);
      },

      clearSceneLoadingTimers() {
        if (this.sceneSlowTimer) {
          clearTimeout(this.sceneSlowTimer);
          this.sceneSlowTimer = null;
        }
        if (this.sceneTimeoutTimer) {
          clearTimeout(this.sceneTimeoutTimer);
          this.sceneTimeoutTimer = null;
        }
        if (this.sceneParentOverlayTimer) {
          clearTimeout(this.sceneParentOverlayTimer);
          this.sceneParentOverlayTimer = null;
        }
      },

      markSceneReady() {
        this.sceneReady = true;
        this.sceneLoadSlow = false;
        this.sceneLoadTimedOut = false;
        this.parentLoadingOverlayHidden = false;
        this.clearSceneLoadingTimers();
      },

      async requestSceneStatus() {
        if (!this.iframeReady) return;
        try {
          const result = await this.postCommand('getSceneStatus', {}, 4000);
          if (result && result.sceneReady) this.markSceneReady();
        } catch (error) {
          /* iframe 尚未运行或已卸载时忽略 */
        }
      },

      /* ====================================================================
       * iframe 来源兼容模式
       * 微信等内置浏览器可能渲染 data: URL iframe 的 HTML，却不执行其中的
       * 脚本（表现为白屏 / 画布不出现）。这里用 bridge-alive 探测脚本是否
       * 执行，失败时依次降级：data URL → Blob URL → srcdoc。
       * ================================================================== */
      clearSourceFallbackCheck() {
        if (this.sourceFallbackTimer) {
          clearTimeout(this.sourceFallbackTimer);
          this.sourceFallbackTimer = null;
        }
      },

      scheduleSourceFallbackCheck() {
        this.clearSourceFallbackCheck();
        this.sourceFallbackTimer = setTimeout(() => {
          this.sourceFallbackTimer = null;
          if (this.bridgeAlive || this.sceneReady || this.bridgeTornDown || this.sourceFallbackFailed) {
            return;
          }
          this.tryNextIframeSource();
        }, 3500);
      },

      revokeIframeBlobUrl() {
        if (this.iframeBlobUrl) {
          try {
            URL.revokeObjectURL(this.iframeBlobUrl);
          } catch (error) {
            /* 忽略 */ }
          this.iframeBlobUrl = '';
        }
      },

      prepareForIframeSourceChange() {
        this.iframeReady = false;
        this.sceneReady = false;
        this.bridgeAlive = false;
        this.statusMessage = '';
        this.resetSceneLoading();
        this.resetPageErrors();
        this.clearSourceFallbackCheck();
        this.rejectPendingCommands('正在切换预览兼容模式');
      },

      tryNextIframeSource() {
        if (this.bridgeAlive) return;

        if (this.iframeSourceMode === 'data') {
          this.switchIframeSource('blob');
          return;
        }
        if (this.iframeSourceMode === 'blob') {
          this.switchIframeSource('srcdoc');
          return;
        }

        this.sourceFallbackFailed = true;
        this.parentLoadingOverlayHidden = false;
        this.handlePageError({
          pageToken: 'source-fallback-' + Date.now(),
          pageErrorId: 1,
          type: 'error',
          message: '当前浏览器无法执行预览脚本（已尝试 data URL、Blob、srcdoc），请尝试在系统浏览器中打开。',
          timestamp: Date.now()
        });
      },

      switchIframeSource(mode) {
        this.clearSourceFallbackCheck();
        this.prepareForIframeSourceChange();

        if (mode === 'blob') {
          this.revokeIframeBlobUrl();
          try {
            const blob = new Blob([this.injectedHtml], {
              type: 'text/html;charset=utf-8'
            });
            this.iframeBlobUrl = URL.createObjectURL(blob);
            this.iframeSourceMode = 'blob';
          } catch (error) {
            this.iframeSourceMode = 'data';
            this.sourceFallbackFailed = true;
            this.parentLoadingOverlayHidden = false;
          }
        } else if (mode === 'srcdoc') {
          this.revokeIframeBlobUrl();
          this.iframeSourceMode = 'srcdoc';
        }

        this.scheduleSourceFallbackCheck();
      },

      handleBridgeAlive() {
        this.bridgeAlive = true;
        this.sourceFallbackFailed = false;
        this.clearSourceFallbackCheck();
      },

      /* ====================================================================
       * iframe 消息通道
       * ================================================================== */
      handleIframeLoad() {
        this.iframeReady = true;
        this.isRecording = false;
        this.isPaused = false;
        this.introActive = false;
        this.recordingSeconds = 0;
        this.recordingHasAudio = false;
        this.rejectPendingCommands('iframe 已重新加载');
        this.requestPageErrors();
        if (!this.sceneReady) this.startSceneLoadingTimers();
        this.requestSceneStatus();
        if (this.bridgeAlive) this.clearSourceFallbackCheck();
        else this.scheduleSourceFallbackCheck();
      },

      /**
       * 动画播放到结尾时自动停止录制；stopRecording 内部会走 MediaBunny
       * 转 MP4 并下载。加 1.5s 起始保护，避免录制启动时读到「上一轮的结尾」状态。
       */
      /**
       * 浏览器切换选项卡 / 最小化时，主动暂停录制与动画；回到前台再继续。
       * 后台 rAF 会停摆，canvas captureStream 没有新帧，MediaRecorder 可能
       * 被浏览器提前结束；先 pause 再 resume，成片仍是连续的一段。
       */
      handleVisibilityChange() {
        if (typeof document === 'undefined') return;
        if (document.hidden) this.pauseRecordingForHiddenTab();
        else this.resumeRecordingForVisibleTab();
      },

      pauseRecordingForHiddenTab() {
        if (!this.isRecording || this.recordingBusy) return;
        if (this.visibilityPaused) return;
        this.visibilityPaused = true;
        this.visibilityPausedWasPaused = !!this.isPaused;
        if (this.visibilityPausedWasPaused) return;
        /* 先暂停动画/旁白，再暂停录制，避免后台只剩音频在走 */
        this.postPlaybackControl('pause');
        this.postCommand('pauseRecording', {}, 10000).catch(() => {});
      },

      resumeRecordingForVisibleTab() {
        if (!this.isRecording || this.recordingBusy || !this.visibilityPaused) return;
        const wasPaused = this.visibilityPausedWasPaused;
        this.visibilityPaused = false;
        this.visibilityPausedWasPaused = false;
        /* 切走前用户已经手动暂停录音的，回来保持暂停，不替用户继续 */
        if (wasPaused) return;
        this.postCommand('resumeRecording', {}, 10000).then(() => {
          if (this.isRecording) this.postPlaybackControl('play');
        }).catch(() => {
          if (this.isRecording) this.postPlaybackControl('play');
        });
      },

      postPlaybackControl(action) {
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return;
        try {
          frame.contentWindow.postMessage({ __microLesson: action }, '*');
        } catch (error) {
          /* 忽略 */
        }
      },

      handleAutoStopAtEnd(info) {
        if (!this.isRecording || this.recordingBusy || this.autoStopAtEndBusy || this.visibilityPaused) return;
        if (!info || info.playing !== false) return;
        if (!this.recordingStartedAt || Date.now() - this.recordingStartedAt < 1500) return;
        const total = Number(info.total);
        const time = Number(info.time);
        if (!isFinite(total) || total <= 0 || !isFinite(time)) return;
        if (time < total - 0.35) return;
        this.autoStopAtEndBusy = true;
        this.statusMessage = '已到动画结尾，正在收尾录音…';
        /* 有配音时多录 0.8s post-roll，避免 MediaRecorder 在最后一个字结束前截断 */
        var endPad = this.recordingHasAudio ? 1200 : 0;
        setTimeout(() => {
          this.stopRecording().finally(() => {
            this.autoStopAtEndBusy = false;
          });
        }, endPad);
      },

      handleMessage(event) {
        const message = event && event.data;
        if (!message) return;
        /* 组件状态初始化异常时也保证消息回执表存在，避免录制指令报 NaN / undefined */
        if (!this.pendingCommands) this.pendingCommands = Object.create(null);

        /* 动画页回推的播放状态：用来切换「暂停 / 播放」图标 */
        if (message.__microLesson === 'playback') {
          const preview = this.$refs.previewIframe;
          if (preview && preview.contentWindow && event.source === preview.contentWindow) {
            this.playerPlaying = message.playing !== false;
            const total = Number(message.total);
            if (isFinite(total) && total > 0) this.playerTotal = total;
            // 拖动时以手指位置为准，避免页面回推把滑块拽回去
            if (!this.seeking) {
              const time = Number(message.time);
              if (isFinite(time) && time >= 0) this.playerTime = time;
            }
            this.handleAutoStopAtEnd(message);
          }
          return;
        }

        /* 动画页收到配音后的回执：停止重投 */
        if (message.__microLesson === 'narration-ack') {
          const preview = this.$refs.previewIframe;
          if (preview && preview.contentWindow && event.source === preview.contentWindow) {
            this.dub.acked = Number(message.count) > 0;
            if (message.fallback) this.dub.fallback = true;
            if (this.dubRetryTimer) {
              clearTimeout(this.dubRetryTimer);
              this.dubRetryTimer = null;
            }
          }
          return;
        }

        if (message.__leaferCapture !== true) return;
        if (message.source !== 'leafer-capture') return;
        if (message.command === true) return;

        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return;

        /* 2 秒开场卡：画布还停在封面，宿主中央播放键先不露 */
        if (message.event === 'intro-start' || message.event === 'intro-done') {
          this.introActive = message.event === 'intro-start';
          return;
        }

        if (message.event === 'bridge-alive') {
          this.handleBridgeAlive();
          return;
        }

        if (message.event === 'ready') {
          this.iframeReady = true;
          this.handleBridgeAlive();
          if (message.data && message.data.sceneReady) this.markSceneReady();
          this.queueNarration();
          return;
        }

        if (message.event === 'scene-ready') {
          this.handleBridgeAlive();
          this.markSceneReady();
          this.queueNarration();
          return;
        }

        /* 动画页没有接入 narration 消息：桥接已用预览器内的兜底播放器接管，
           这里只更新提示，不再重投配音消息。 */
        if (message.event === 'narration-fallback') {
          this.dub.fallback = true;
          this.dub.acked = true;
          if (this.dubRetryTimer) {
            clearTimeout(this.dubRetryTimer);
            this.dubRetryTimer = null;
          }
          this.setDubHint('当前动画页没有接入 narration 消息，已由预览器兜底播放；录制时会带上人声。');
          return;
        }

        if (message.event === 'narration-wav') {
          const info = message.data || {};
          if (info && info.bytes && info.bytes.byteLength) {
            this.setupHostTimelineWav(info.bytes, info.sampleRate);
          }
          return;
        }

        if (message.event === 'playback') {
          const info = message.data || {};
          this.playerPlaying = info.playing !== false;
          const total = Number(info.total);
          if (isFinite(total) && total > 0) this.playerTotal = total;
          if (!this.seeking) {
            const time = Number(info.time);
            if (isFinite(time) && time >= 0) this.playerTime = time;
          }
          this.syncHostTimelineAudio();
          this.handleAutoStopAtEnd(info);
          return;
        }

        if (message.event === 'page-error') {
          this.handlePageError(message.data);
          return;
        }

        if (message.event === 'progress' || message.event === 'state') {
          const info = message.data || {};
          if (this.isRecording && typeof info.duration === 'number') {
            this.recordingSeconds = info.duration;
          }
          if (this.isRecording && (info.state === 'paused' || info.state === 'recording')) {
            this.isPaused = info.state === 'paused';
          }
          if (message.event === 'state' && info.state === 'stopped') {
            this.isRecording = false;
            this.isPaused = false;
            this.recordingHasAudio = false;
            this.scheduleStatusReset(1200);
          }
          return;
        }

        const pending = this.pendingCommands[message.id];
        if (pending) {
          delete this.pendingCommands[message.id];
          clearTimeout(pending.timer);
          if (message.event === 'success') {
            pending.resolve(message.data);
          } else {
            pending.reject(new Error(
              message.data && message.data.message ? message.data.message : 'iframe 执行指令失败'
            ));
          }
          return;
        }

        /* 主动推送的录制错误（没有对应的 pending 指令） */
        if (message.event === 'error' && this.isRecording) {
          this.isRecording = false;
          this.isPaused = false;
          this.recordingHasAudio = false;
          this.statusMessage = '录制失败：' + this.errorMessage(message.data);
          this.scheduleStatusReset(5000);
        }
      },

      /**
       * 向 iframe 发送截图 / 录制指令，并等待 iframe 回传结果。
       */
      postCommand(action, payload, timeoutMs) {
        return new Promise((resolve, reject) => {
          const frame = this.$refs.previewIframe;
          if (!frame || !frame.contentWindow) {
            reject(new Error('预览尚未加载完成'));
            return;
          }
          if (!this.iframeReady) {
            reject(new Error('预览尚未加载完成，请稍后再试'));
            return;
          }

          if (!this.pendingCommands) this.pendingCommands = Object.create(null);
          if (typeof this.commandSeq !== 'number' || !isFinite(this.commandSeq)) this.commandSeq = 0;
          const id = 'tl-' + Date.now().toString(36) + '-' + (++this.commandSeq);
          const timer = setTimeout(() => {
            const pending = this.pendingCommands[id];
            if (!pending) return;
            delete this.pendingCommands[id];
            pending.reject(new Error('指令执行超时：' + action));
          }, timeoutMs || 20000);

          this.pendingCommands[id] = {
            resolve,
            reject,
            timer
          };

          try {
            frame.contentWindow.postMessage({
              __leaferCapture: true,
              command: true,
              id: id,
              action: action,
              payload: payload || {}
            }, '*');
          } catch (error) {
            clearTimeout(timer);
            delete this.pendingCommands[id];
            reject(error);
          }
        });
      },

      rejectPendingCommands(reason) {
        const ids = Object.keys(this.pendingCommands || {});
        for (let i = 0; i < ids.length; i += 1) {
          const pending = this.pendingCommands[ids[i]];
          delete this.pendingCommands[ids[i]];
          if (!pending) continue;
          clearTimeout(pending.timer);
          pending.reject(new Error(reason || '指令已取消'));
        }
      },

      /* ====================================================================
       * 截图
       * ================================================================== */
      async takeScreenshot() {
        if (!this.iframeReady || !this.sceneReady || this.screenshotBusy) return;

        this.screenshotBusy = true;
        this.statusMessage = '正在生成截图…';

        try {
          const result = await this.postCommand('screenshot', {
            mimeType: 'image/png',
            quality: 0.95
          }, 20000);

          if (!result || !result.dataUrl) throw new Error('截图数据为空');

          this.lastScreenshot = result.dataUrl;
          this.lastScreenshotName = this.buildTitleFileName('png');

          this.downloadUrl(result.dataUrl, this.lastScreenshotName);
          this.statusMessage = '截图已保存（' +
            result.width + '×' + result.height + '）';

          this.$emit('capture-screenshot', {
            dataUrl: result.dataUrl,
            width: result.width,
            height: result.height,
            size: result.size,
            filename: this.lastScreenshotName
          });
        } catch (error) {
          this.statusMessage = '截图失败：' + this.errorMessage(error);
          console.warn('[LeaferJS-Viewer] screenshot failed:', error);
          this.$emit('capture-error', {
            action: 'screenshot',
            error: error
          });
        } finally {
          this.screenshotBusy = false;
          this.scheduleStatusReset(3000);
        }
      },

      /* ====================================================================
       * 录制
       * ================================================================== */
      async startRecording() {
        if (!this.iframeReady || !this.sceneReady || this.recordingBusy || this.isRecording) return;

        this.recordingBusy = true;
        this.visibilityPaused = false;
        this.visibilityPausedWasPaused = false;
        this.statusMessage = '正在启动录制…';

        try {
          const info = await this.postCommand('startRecording', {
            fps: 30,
            bitrate: 12000000
          }, 20000);

          this.isRecording = true;
          this.isPaused = false;
          this.recordingSeconds = 0;
          this.recordingStartedAt = Date.now();
          this.recordingHasAudio = !!(info && info.audio && info.audio.included);
          this.statusMessage = '';

          /* 录制就绪后自动从头播放，避免用户再点播放键 */
          this.replayAnimation();
          if (typeof document !== 'undefined' && document.hidden) {
            this.pauseRecordingForHiddenTab();
          }

          this.$emit('capture-recording-start', info || {});
        } catch (error) {
          this.isRecording = false;
          this.isPaused = false;
          this.recordingHasAudio = false;
          this.statusMessage = '录制启动失败：' + this.errorMessage(error);
          console.warn('[LeaferJS-Viewer] start recording failed:', error);
          this.$emit('capture-error', {
            action: 'startRecording',
            error: error
          });
          this.scheduleStatusReset(5000);
        } finally {
          this.recordingBusy = false;
        }
      },

      async stopRecording() {
        if (!this.iframeReady || !this.isRecording || this.recordingBusy) return;

        /* 点击停止/暂停录制后，先定格动画，再让 iframe 结束录制并进入 MP4 转换；
           否则转换期间动画仍在播放，成片尾帧与页面看到的停留点对不上。 */
        this.postPlaybackControl('pause');
        this.playerPlaying = false;
        this.recordingBusy = true;
        this.statusMessage = '正在生成视频文件…';

        try {
          const hadAudio = this.recordingHasAudio;
          const result = await this.postCommand('stopRecording', {}, 120000);

          this.isRecording = false;
          this.isPaused = false;
          this.recordingSeconds = 0;
          this.recordingHasAudio = false;
          this.recordingStartedAt = 0;

          const saved = await this.handleRecordingResult(result, hadAudio);

          this.statusMessage = '视频已保存为 ' + saved.formatLabel +
            '（时长 ' + this.formatDuration(result && result.duration) +
            (saved.hasAudio ? '，含音频' : '，无音频') + '）';
          if (saved.conversionError) {
            this.statusMessage = 'MP4 转换失败，已保存 WebM（' + saved.conversionError + '）';
          } else {
            if (saved.audioDropped) {
              this.statusMessage += '；音频轨道未能写入 MP4';
            }
            if (saved.remuxed) {
              this.statusMessage += '；浏览器不支持 H.264 编码，已保留原始编码封装';
            }
          }

          this.$emit('capture-recording-stop', {
            mimeType: saved.mimeType,
            duration: result && result.duration,
            size: saved.size,
            filename: saved.filename,
            hasAudio: saved.hasAudio,
            blob: saved.blob,
            sourceMimeType: result && result.mimeType,
            sourceSize: result && result.size,
            converted: saved.converted,
            remuxed: saved.remuxed,
            audioCodec: saved.audioCodec,
            conversionError: saved.conversionError || null
          });
        } catch (error) {
          this.isRecording = false;
          this.isPaused = false;
          this.recordingHasAudio = false;
          this.recordingStartedAt = 0;
          this.statusMessage = '停止录制失败：' + this.errorMessage(error);
          console.warn('[LeaferJS-Viewer] stop recording failed:', error);
          this.$emit('capture-error', {
            action: 'stopRecording',
            error: error
          });
        } finally {
          this.recordingBusy = false;
          this.scheduleStatusReset(4000);
        }
      },

      async handleRecordingResult(result, hadAudio) {
        if (!result) throw new Error('录制结果为空');

        const sourceMimeType = result.mimeType ||
          (result.blob && result.blob.type) || 'video/webm';
        const sourceSize = result.size || (result.blob ? result.blob.size : 0);
        const sourceBlob = result.blob || null;

        let finalBlob = sourceBlob;
        let finalMimeType = sourceMimeType;
        let converted = false;
        let conversionError = null;
        let audioDropped = false;
        let remuxed = false;
        let audioCodec = null;

        /* 录制结果通常为 WebM。使用 Mediabunny Conversion API 转为 MP4，
         * 让文件可以直接拖进剪辑软件或在移动端 / QuickTime 中播放。
         * 转换失败时保留原始 WebM，绝不因为 MP4 转换失败而丢失录制内容。 */
        if (sourceBlob && !/mp4/i.test(sourceMimeType)) {
          this.statusMessage = '正在转换为 MP4…';
          try {
            const conversionResult = await this.convertRecordingToMp4(sourceBlob);
            finalBlob = conversionResult.blob;
            finalMimeType = 'video/mp4';
            converted = true;
            audioDropped = !!conversionResult.audioDropped;
            remuxed = !!conversionResult.remuxed;
            audioCodec = conversionResult.audioCodec || null;
          } catch (error) {
            conversionError = this.errorMessage(error);
            console.warn('[LeaferJS-Viewer] MP4 conversion failed, fallback to WebM:', error);
          }
        }

        const formatLabel = /mp4/i.test(finalMimeType) ? 'MP4' : 'WebM';
        const extension = formatLabel.toLowerCase();
        /* 导出文件统一以 accountData.title 命名；iframe 内部的临时文件名不再使用，
         * 避免出现两套命名规则。 */
        const filename = this.buildTitleFileName(extension);

        this.releaseVideoObjectUrl();

        let url = '';
        if (finalBlob) {
          url = URL.createObjectURL(finalBlob);
          this.lastVideoObjectUrl = url;
        } else if (result.dataUrl) {
          url = result.dataUrl;
        } else {
          throw new Error('录制结果缺少视频数据');
        }

        this.lastVideoUrl = url;
        this.lastVideoMimeType = finalMimeType;
        this.lastVideoName = filename;

        this.downloadUrl(url, filename);

        return {
          url: url,
          filename: filename,
          formatLabel: formatLabel,
          mimeType: finalMimeType,
          size: finalBlob ? finalBlob.size : sourceSize,
          blob: finalBlob,
          hasAudio: !!hadAudio && !audioDropped,
          converted: converted,
          remuxed: remuxed,
          audioCodec: audioCodec,
          conversionError: conversionError,
          audioDropped: audioDropped
        };
      },

      /* ====================================================================
       * WebM → MP4：Mediabunny Conversion API
       * ================================================================== */
      /**
       * 按需加载 Mediabunny（约 1.7 MB），只在第一次停止录制时请求 CDN。
       * 优先使用脚本标签（全局 Mediabunny），失败后再尝试 ESM 动态导入。
       */
      loadMediabunny() {
        const globalLib = typeof window !== 'undefined' ? window.Mediabunny : null;
        if (globalLib && typeof globalLib.Conversion === 'function') {
          this.mediabunnyLib = globalLib;
          return Promise.resolve(globalLib);
        }
        if (this.mediabunnyPromise) return this.mediabunnyPromise;

        /* 同一页面可能有多个预览组件，共享加载 Promise，避免重复请求整个库 */
        if (!window.__LEAFER_MEDIABUNNY_PROMISE__) {
          const loadScript = () => new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://unpkg.com/mediabunny@1.66.2/dist/bundles/mediabunny.cjs';
            script.async = true;
            script.crossOrigin = 'anonymous';
            script.dataset.mediabunnyRuntime = 'true';

            let settled = false;
            let timer = null;
            const finish = (error) => {
              if (settled) return;
              settled = true;
              if (timer) clearTimeout(timer);
              script.onload = null;
              script.onerror = null;
              if (error) {
                reject(error);
                return;
              }
              const lib = window.Mediabunny;
              if (lib && typeof lib.Conversion === 'function') resolve(lib);
              else reject(new Error('Mediabunny 已加载，但未找到 Conversion API'));
            };

            timer = setTimeout(() => finish(new Error('Mediabunny 加载超时')), 20000);
            script.onload = () => finish(null);
            script.onerror = () => finish(new Error('Mediabunny 脚本加载失败，请检查网络或 CDN 访问'));
            document.head.appendChild(script);
          });

          /* 备用通道：少数环境会拦截第三方脚本，此时尝试 ESM 动态导入。
           * 用 new Function 包装，避免老浏览器在解析阶段因 import() 语法直接报错。 */
          const loadModule = () => {
            const dynamicImport = new Function('url', 'return import(url)');
            return dynamicImport('https://cdn.jsdelivr.net/npm/mediabunny@1.66.2/+esm');
          };

          window.__LEAFER_MEDIABUNNY_PROMISE__ = loadScript()
            .catch((scriptError) => {
              try {
                return loadModule().catch(() => {
                  throw scriptError;
                });
              } catch (error) {
                throw scriptError;
              }
            })
            .then((lib) => {
              if (!lib || typeof lib.Conversion !== 'function') {
                throw new Error('Mediabunny Conversion API 不可用');
              }
              return lib;
            });
        }

        this.mediabunnyPromise = window.__LEAFER_MEDIABUNNY_PROMISE__
          .then((lib) => {
            this.mediabunnyLib = lib;
            return lib;
          })
          .catch((error) => {
            window.__LEAFER_MEDIABUNNY_PROMISE__ = null;
            this.mediabunnyPromise = null;
            throw error;
          });

        return this.mediabunnyPromise;
      },

      /**
       * 把 MediaRecorder 生成的 WebM 转为 MP4。
       *
       * 策略：
       *   - 浏览器能编码 H.264 时，转码为 H.264 + AAC（必要时 Opus），
       *     优先保证 QuickTime、iOS、剪辑软件的兼容性；
       *   - 不能编码 H.264（例如 WebCodecs 不可用的非安全上下文）时，
       *     让 Mediabunny 直接重封装 VP8/VP9 + Opus 到 MP4；
       *   - 任何步骤失败都抛出异常，由调用方回退到原始 WebM。
       */
      async convertRecordingToMp4(sourceBlob) {
        const lib = await this.loadMediabunny();
        const {
          Input,
          Output,
          Mp4OutputFormat,
          BufferTarget,
          Conversion,
          BlobSource,
          ALL_FORMATS,
          Quality,
          canEncodeVideo,
          canEncodeAudio
        } = lib;

        const input = new Input({
          source: new BlobSource(sourceBlob),
          formats: ALL_FORMATS
        });
        let output = null;
        let conversion = null;
        let discardedAudio = false;
        let audioCodec = null;

        try {
          if (!(await input.canRead())) {
            throw new Error('无法解析录制文件，MP4 转换不可用');
          }

          const videoTrack = await input.getPrimaryVideoTrack();
          if (!videoTrack) throw new Error('录制文件中没有视频轨道');

          const audioTrack = await input.getPrimaryAudioTrack();
          const width = await videoTrack.getDisplayWidth();
          const height = await videoTrack.getDisplayHeight();
          const frameRate = 30;
          const bitrate = await this.estimateVideoBitrate(videoTrack, width, height, frameRate);
          const videoQuality = new Quality({ bitrate: bitrate });

          let videoOptions = {};
          let audioOptions = {};

          let canEncodeAvc = false;
          try {
            canEncodeAvc = await canEncodeVideo('avc', {
              width: width,
              height: height,
              frameRate: frameRate,
              quality: videoQuality
            });
          } catch (error) {
            canEncodeAvc = false;
          }

          if (canEncodeAvc) {
            videoOptions = { codec: 'avc', quality: videoQuality };

            if (audioTrack) {
              try {
                const channels = await audioTrack.getNumberOfChannels();
                const sampleRate = await audioTrack.getSampleRate();
                const audioQuality = new Quality({
                  bitrate: Math.min(192000, Math.max(96000, channels * 64000))
                });
                const audioConfig = {
                  numberOfChannels: channels,
                  sampleRate: sampleRate,
                  quality: audioQuality
                };
                if (await canEncodeAudio('aac', audioConfig)) {
                  audioCodec = 'aac';
                  audioOptions = { codec: 'aac', quality: audioQuality };
                } else if (await canEncodeAudio('opus', audioConfig)) {
                  audioCodec = 'opus';
                  audioOptions = { codec: 'opus', quality: audioQuality };
                }
              } catch (error) {
                /* 编码器探测失败时让 Mediabunny 自行选择（通常直接复制 Opus） */
              }
            }
          }

          /* BufferTarget 下 Mp4OutputFormat 默认使用 fast start，moov 位于文件头，
           * 适合网页播放与边下边播。 */
          output = new Output({
            format: new Mp4OutputFormat(),
            target: new BufferTarget()
          });

          conversion = await Conversion.init({
            input: input,
            output: output,
            video: videoOptions,
            audio: audioOptions
          });

          if (!conversion.isValid) {
            const reasons = (conversion.discardedTracks || [])
              .map((item) => item.reason)
              .filter((reason, index, list) => list.indexOf(reason) === index)
              .join(', ');
            throw new Error('当前浏览器无法生成 MP4' + (reasons ? '（' + reasons + '）' : ''));
          }

          const discardedVideo = (conversion.discardedTracks || []).some(
            (item) => item.track && item.track.type === 'video'
          );
          if (discardedVideo) throw new Error('MP4 缺少视频轨道');

          discardedAudio = !!(audioTrack && (conversion.discardedTracks || []).some(
            (item) => item.track && item.track.type === 'audio'
          ));

          this.activeConversion = conversion;
          let lastPercent = -1;
          conversion.onProgress = (progress) => {
            const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));
            if (percent === lastPercent) return;
            lastPercent = percent;
            this.statusMessage = '正在转换为 MP4… ' + percent + '%';
          };

          await conversion.execute();

          const buffer = output.target.buffer;
          if (!buffer) throw new Error('MP4 文件生成失败');

          return {
            blob: new Blob([buffer], { type: 'video/mp4' }),
            audioDropped: discardedAudio,
            /* remuxed = 浏览器无法编码 H.264，仅把原编码重新封装进 MP4 */
            remuxed: !canEncodeAvc,
            audioCodec: audioCodec
          };
        } finally {
          this.activeConversion = null;
          try {
            input.dispose();
          } catch (error) {
            /* 忽略释放异常 */
          }
        }
      },

      async estimateVideoBitrate(track, width, height, frameRate) {
        let sourceBitrate = 0;
        try {
          const stats = await track.computePacketStats(60);
          if (stats && Number.isFinite(stats.averageBitrate)) {
            sourceBitrate = stats.averageBitrate;
          }
        } catch (error) {
          /* 采样失败时退回按分辨率估算 */
        }
        const fallback = (width || 1280) * (height || 720) * (frameRate || 30) * 0.15;
        return Math.round(Math.min(16000000, Math.max(2500000, sourceBitrate || fallback)));
      },

      cancelActiveConversion() {
        const conversion = this.activeConversion;
        this.activeConversion = null;
        if (!conversion) return;
        try {
          const result = conversion.cancel();
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch (error) {
          /* 忽略取消异常 */
        }
      },

      /* ====================================================================
       * 下载 / 清理 / 其他工具
       * ================================================================== */
      downloadUrl(url, filename) {
        if (!url) return;
        try {
          const link = document.createElement('a');
          link.href = url;
          link.download = filename || 'download';
          link.rel = 'noopener';
          link.style.display = 'none';
          document.body.appendChild(link);
          link.click();
          link.remove();
        } catch (error) {
          console.warn('[LeaferJS-Viewer] auto download failed:', error);
        }
      },

      releaseVideoObjectUrl() {
        if (this.lastVideoObjectUrl) {
          try {
            URL.revokeObjectURL(this.lastVideoObjectUrl);
          } catch (error) {
            /* 忽略 */ }
          this.lastVideoObjectUrl = '';
        }
      },

      /**
       * 图片、视频统一使用 accountData.title 作为文件名：
       *   单文件 LeaferJS 动画网页生成规范.png / .mp4（转换失败时为 .webm）
       * 只替换操作系统不允许的字符，保留中文与空格；重名时由浏览器自动追加序号。
       */
      buildTitleFileName(extension) {
        const rawTitle = this.accountData && this.accountData.title ?
          String(this.accountData.title) :
          '动画作品';
        const safeTitle = rawTitle
          .replace(/[\\/:*?"<>|\r\n]+/g, '-')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/^\.+|\.+$/g, '')
          .slice(0, 80)
          .trim();
        const safeExtension = String(extension || 'png').replace(/^\.+/, '') || 'png';
        return (safeTitle || '动画作品') + '.' + safeExtension;
      },

      formatDuration(seconds) {
        const total = Math.max(0, Math.floor(Number(seconds) || 0));
        const minutes = Math.floor(total / 60);
        const remain = total % 60;
        return String(minutes).padStart(2, '0') + ':' + String(remain).padStart(2, '0');
      },

      errorMessage(error) {
        if (!error) return '未知错误';
        if (error.message) return error.message;
        if (error.data && error.data.message) return error.data.message;
        return String(error);
      },

      scheduleStatusReset(delay) {
        if (this.statusTimer) {
          clearTimeout(this.statusTimer);
          this.statusTimer = null;
        }
        this.statusTimer = setTimeout(() => {
          this.statusTimer = null;
          if (!this.isRecording && !this.screenshotBusy && !this.recordingBusy) {
            this.statusMessage = '';
          }
        }, delay || 3000);
      }
    }
  };
</script>

<style>
  /* 确保父级元素在全屏布局中能够百分百撑起高度 */
  html,
  body,
  #app {
    height: 100%;
    margin: 0;
  }

  /* 根容器：去掉整块外框、圆角与投影，只保留顶部一条品牌渐变作为「顶栏」。
   * 顶部渐变用绝对定位伪元素绘制，不占布局尺寸，也不会把内容挤离顶部。 */
  .resultRootContainer {
    position: relative;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    background: transparent;
  }

  /* 去掉顶部品牌渐变线与标题区上下基准线，控制条保持干净 */
  .resultRootContainer::before {
    display: none;
  }

  /* ---------- 根容器与标题区：移动端排版基线 ---------- */
  .rootContainerItem {
    padding: 24px clamp(16px, 4vw, 40px) 32px;
    overflow: hidden;
    align-items: center;
    color: #1e1a14;
    background: transparent;
  }

  /* 作品展眉标：细字距 + 细线，替代“预览页”的工具感 */
  .spec-kicker {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: 560px;
    margin: 0 auto 12px;
    color: #9a8d7b;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 9.5px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.2em;
    white-space: nowrap;
  }

  .spec-kicker i {
    flex: 1 1 auto;
    height: 1px;
    min-width: 24px;
    background: linear-gradient(90deg, rgba(154, 141, 123, 0.42), rgba(154, 141, 123, 0));
  }

  /* PC：标题 / 摘要 / 元信息在左，操作提示在右；≤1024 叠成纵向 */
  /* 单列作品信息：标题不再被右侧工具栏挤成两行；操作行落在元信息下方 */
  .spec-header {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    width: 100%;
    max-width: 560px;
    margin: 0 auto;
    gap: 8px;
    padding-bottom: 0;
    border-bottom: 0;
  }

  .spec-title {
    width: 100%;
    min-width: 0;
    overflow-wrap: anywhere;
    text-wrap: balance;
    color: #1a1610;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: clamp(25px, 3.2vw, 36px);
    font-weight: 600;
    line-height: 1.22;
    letter-spacing: -0.02em;
  }

  .spec-summary {
    width: 100%;
    min-width: 0;
    max-width: 56ch;
    margin-top: 2px;
    overflow-wrap: anywhere;
    color: #746b5e;
    font-size: 12.5px;
    line-height: 1.75;
    letter-spacing: 0.01em;
  }

  /* 作品元信息：经文出处 / 段数 / 时长，一条细字距信息带 */
  .spec-meta {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0;
    min-width: 0;
    margin-top: 2px;
    color: #8a7e6d;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    font-weight: 500;
    line-height: 1.6;
    letter-spacing: 0.08em;
    font-variant-numeric: tabular-nums;
  }

  .spec-meta-item {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    white-space: nowrap;
  }

  .spec-meta-state {
    color: #5f7c64;
  }

  .spec-meta-state i {
    display: inline-block;
    width: 5px;
    height: 5px;
    margin-right: 5px;
    border-radius: 50%;
    background: #6b9272;
  }

  .spec-meta-item + .spec-meta-item::before {
    content: "";
    display: inline-block;
    width: 3px;
    height: 3px;
    margin: 0 9px;
    border-radius: 50%;
    background: #c7b9a4;
    vertical-align: middle;
  }

  /* 自动男声配音状态条：生成过程中清晰可见 */
  .tl-autodub {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 10px;
    flex: 0 0 auto;
    padding: 8px 10px;
    border: 1px solid #dbeafe;
    border-radius: 10px;
    background: #eff6ff;
    color: #1e40af;
    font-size: 12px;
    line-height: 1.45;
  }

  .tl-autodub.is-done {
    border-color: #bbf7d0;
    background: #f0fdf4;
    color: #166534;
  }

  .tl-autodub.is-error {
    border-color: #fecaca;
    background: #fef2f2;
    color: #991b1b;
  }

  .tl-autodub-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
  }

  .tl-autodub-icon.is-spin {
    border: 2px solid currentColor;
    border-top-color: transparent;
    animation: tlAutodubSpin 0.75s linear infinite;
  }

  .tl-autodub-copy {
    display: flex;
    flex-direction: column;
    flex: 1 1 180px;
    min-width: 0;
  }

  .tl-autodub-copy strong {
    font-size: 12px;
    font-weight: 700;
  }

  .tl-autodub-copy span {
    overflow: hidden;
    color: #3b6fd8;
    font-size: 11.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-autodub.is-done .tl-autodub-copy span {
    color: #15803d;
  }

  .tl-autodub.is-error .tl-autodub-copy span {
    color: #b91c1c;
  }

  .tl-autodub-meter {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
    font-family: var(--tl-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .tl-autodub-bar {
    display: block;
    width: 64px;
    height: 4px;
    overflow: hidden;
    border-radius: 999px;
    background: currentColor;
    opacity: 0.22;
  }

  .tl-autodub-bar span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: currentColor;
    opacity: 1;
    transition: width 0.2s ease;
  }

  .tl-autodub-action {
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 999px;
    background: currentColor;
    color: #fff;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
  }

  .tl-autodub-close {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    font-size: 16px;
    line-height: 1;
    opacity: 0.65;
    cursor: pointer;
  }

  .tl-autodub-close:hover {
    opacity: 1;
    background: rgba(15, 23, 42, 0.08);
  }

  @keyframes tlAutodubSpin {
    to { transform: rotate(360deg); }
  }

  /* 自动配音确认弹窗：先把预计积分说清楚，确认后才扣费 */
  .tl-dub-confirm-mask {
    position: fixed;
    inset: 0;
    z-index: 80;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(8, 15, 28, 0.52);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
  }

  .tl-dub-confirm {
    width: min(460px, 100%);
    max-height: 86vh;
    overflow: auto;
    padding: 22px;
    border: 1px solid #e2e8f0;
    border-radius: 18px;
    background: #ffffff;
    box-shadow: 0 32px 80px -28px rgba(8, 15, 28, 0.65);
    color: #0f172a;
    font-size: 13px;
    line-height: 1.6;
  }

  .tl-dub-confirm-head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 8px;
  }

  .tl-dub-confirm-badge {
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    background: #eef2ff;
    color: #4f46e5;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
    line-height: 1;
  }

  .tl-dub-confirm h3 {
    margin: 0;
    min-width: 0;
    color: #0f172a;
    font-size: 18px;
    font-weight: 700;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .tl-dub-confirm-lede {
    margin: 0 0 14px;
    color: #475569;
    font-size: 13px;
    line-height: 1.65;
  }

  .tl-dub-confirm-lede b {
    color: #0f172a;
    font-weight: 600;
  }

  .tl-dub-confirm-metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 10px;
  }

  .tl-dub-confirm-voice {
    margin-bottom: 12px;
  }

  .tl-dub-confirm-voice-label {
    display: block;
    margin-bottom: 6px;
    color: #64748b;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .tl-dub-confirm-voice-options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .tl-dub-confirm-voice-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    height: 38px;
    padding: 0 10px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    background: #ffffff;
    color: #475569;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    transition: border-color 0.16s ease, background-color 0.16s ease,
      color 0.16s ease, box-shadow 0.16s ease;
  }

  .tl-dub-confirm-voice-option > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-dub-confirm-voice-option small {
    flex: 0 0 auto;
    color: #94a3b8;
    font-size: 10.5px;
    font-weight: 500;
  }

  .tl-dub-confirm-voice-option.is-active {
    border-color: #6366f1;
    background: #eef2ff;
    color: #3730a3;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
  }

  .tl-dub-confirm-voice-option.is-active small {
    color: #6366f1;
  }

  .tl-dub-confirm-voice-option:focus-visible {
    outline: 2px solid #6366f1;
    outline-offset: 2px;
  }

  .tl-dub-confirm-metric {
    min-width: 0;
    padding: 9px 10px;
    border: 1px solid #eef2f6;
    border-radius: 10px;
    background: #f8fafc;
  }

  .tl-dub-confirm-metric span {
    display: block;
    color: #94a3b8;
    font-size: 10.5px;
    line-height: 1.4;
  }

  .tl-dub-confirm-metric b {
    display: block;
    margin-top: 2px;
    overflow-wrap: anywhere;
    color: #0f172a;
    font-size: 12.5px;
    line-height: 1.45;
  }

  .tl-dub-confirm-cost {
    padding: 12px 14px;
    border: 1px solid #dbeafe;
    border-radius: 12px;
    background: linear-gradient(135deg, #f0f7ff 0%, #eef2ff 100%);
  }

  .tl-dub-confirm-cost > span {
    display: block;
    color: #64748b;
    font-size: 11px;
    line-height: 1.4;
  }

  .tl-dub-confirm-cost strong {
    display: block;
    margin: 2px 0 4px;
    color: #1d4ed8;
    font-size: 24px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }

  .tl-dub-confirm-cost strong em {
    color: #3b82f6;
    font-size: 12px;
    font-style: normal;
    font-weight: 600;
  }

  .tl-dub-confirm-cost small {
    display: block;
    color: #64748b;
    font-size: 10.5px;
    line-height: 1.55;
  }

  .tl-dub-confirm-note {
    margin: 10px 0 0;
    color: #94a3b8;
    font-size: 11px;
    line-height: 1.6;
  }

  .tl-dub-confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
  }

  .tl-dub-confirm-actions button {
    height: 36px;
    padding: 0 16px;
    border-radius: 10px;
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }

  .tl-dub-confirm-cancel {
    border: 1px solid #e2e8f0;
    background: #ffffff;
    color: #475569;
  }

  .tl-dub-confirm-cancel:hover {
    background: #f8fafc;
    color: #0f172a;
  }

  .tl-dub-confirm-ok {
    border: 1px solid #4f46e5;
    background: #4f46e5;
    color: #ffffff;
    box-shadow: 0 8px 18px -12px rgba(79, 70, 229, 0.7);
  }

  .tl-dub-confirm-ok:hover {
    border-color: #4338ca;
    background: #4338ca;
  }

  .tl-dub-confirm-actions button:focus-visible {
    outline: 2px solid #6366f1;
    outline-offset: 2px;
  }

  /* ---------- 预览画布窗口（始终宽高双向适配居中；小屏控制条移到画布下方） ---------- */
  .canvas-stage {
    /* 小屏把控制条移到画布下方时，JS 用该变量从可用高度里扣掉预留 */
    --tl-bar-reserve: 0px;
    flex: 1 1 0%;
    min-width: 0;
    min-height: 0;
    margin-top: 12px;
    overflow: hidden;
  }

  /* 窗口尺寸由 canvasFrameStyle 精确给出，不参与 flex 压缩/拉伸 */
  .canvas-stage > .iframe-container {
    position: relative;
    flex: 0 0 auto;
    background-color: #050b18;
  }

  /* ---------- 录制 / 转 MP4 过程提醒（浮在画布上方，不进截图 / 录像） ---------- */
  .tl-record-toast {
    position: absolute;
    top: 14px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 40;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 24px);
    padding: 8px 14px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.92);
    color: #f8fafc;
    font: 600 13px/1.2 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
    box-shadow: 0 14px 32px -14px rgba(2, 8, 23, 0.9);
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }

  .tl-record-toast-dot {
    flex: 0 0 auto;
    width: 9px;
    height: 9px;
    border-radius: 9999px;
    background: #ef4444;
    animation: tl-record-pulse 1.4s ease-out infinite;
  }

  .tl-record-toast-dot.is-paused {
    background: #f59e0b;
    animation: none;
  }

  .tl-record-toast-dot.is-spin {
    background: transparent;
    border: 1.5px solid #93c5fd;
    border-right-color: transparent;
    animation: tl-record-spin 0.7s linear infinite;
  }

  .tl-record-toast-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-record-fade-enter-active,
  .tl-record-fade-leave-active {
    transition: opacity 0.18s ease;
  }

  .tl-record-fade-enter-from,
  .tl-record-fade-leave-to {
    opacity: 0;
  }

  @keyframes tl-record-pulse {
    0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.55); }
    70% { box-shadow: 0 0 0 6px rgba(239, 68, 68, 0); }
    100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
  }

  @keyframes tl-record-spin {
    to { transform: rotate(360deg); }
  }

  /* ---------- 动画控制条（iframe 外部，悬浮在画面底部，悬停显示） ---------- */
  .tl-anim-bar {
    position: absolute;
    left: 50%;
    bottom: 14px;
    z-index: 6;
    box-sizing: border-box;
    width: min(560px, calc(100% - 24px));
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px 7px 7px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 16px;
    background: linear-gradient(180deg, rgba(17, 29, 46, 0.9) 0%, rgba(8, 16, 29, 0.94) 100%);
    -webkit-backdrop-filter: blur(12px) saturate(1.2);
    backdrop-filter: blur(12px) saturate(1.2);
    box-shadow:
      0 16px 36px -18px rgba(2, 8, 23, 0.9),
      0 1px 0 rgba(255, 255, 255, 0.06) inset;
    color: #eaf3ff;
    opacity: 0;
    transform: translate(-50%, 8px);
    pointer-events: none;
    transition: opacity 0.18s ease, transform 0.18s ease;
  }

  /* 鼠标进入画面（或键盘聚焦到控制条）才显形 */
  .iframe-container:hover .tl-anim-bar,
  .iframe-container:focus-within .tl-anim-bar {
    opacity: 1;
    transform: translate(-50%, 0);
    pointer-events: auto;
  }

  .tl-anim-bar.is-idle {
    opacity: 0;
    pointer-events: none;
  }

  /* ---------- 移动端暂停态：画面正中的大播放按钮 ---------- */
  .tl-center-play {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 5;
    display: none;
    align-items: center;
    justify-content: center;
    width: 92px;
    height: 92px;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.26);
    border-radius: 999px;
    background: radial-gradient(
      120% 120% at 30% 20%,
      rgba(32, 48, 72, 0.86) 0%,
      rgba(8, 16, 29, 0.92) 100%
    );
    -webkit-backdrop-filter: blur(10px) saturate(1.2);
    backdrop-filter: blur(10px) saturate(1.2);
    box-shadow: 0 18px 40px -16px rgba(2, 8, 23, 0.85),
      0 0 0 1px rgba(2, 8, 23, 0.28);
    color: #f8fbff;
    transform: translate(-50%, -50%);
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    animation: tl-center-play-in 0.18s ease-out;
  }

  .tl-center-play svg {
    width: 40px;
    height: 40px;
    /* 三角形重心偏左，向右挪 3px 才是光学居中 */
    margin-left: 3px;
  }

  .tl-center-play:active {
    background: rgba(8, 16, 29, 0.95);
    transform: translate(-50%, -50%) scale(0.94);
  }

  .tl-center-play:focus-visible {
    outline: 2px solid #7dd3fc;
    outline-offset: 3px;
  }

  @keyframes tl-center-play-in {
    from {
      opacity: 0;
      transform: translate(-50%, -50%) scale(0.86);
    }
    to {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
  }

  /* 只在移动端 / 触屏露出：桌面端底部控制条已经够用，中央按钮会挡住画面 */
  @media (max-width: 640px), (hover: none) and (pointer: coarse) {
    .tl-center-play {
      display: inline-flex;
    }
  }

  /* 触屏没有 hover，直接显示 */
  @media (hover: none) {
    .tl-anim-bar {
      opacity: 0.96;
      transform: translate(-50%, 0);
      pointer-events: auto;
    }
  }

  .tl-anim-btn {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    color: #eaf5ff;
    cursor: pointer;
    transition: background-color 0.16s ease, color 0.16s ease,
      border-color 0.16s ease, transform 0.16s ease;
  }

  .tl-anim-btn svg {
    width: 15px;
    height: 15px;
    display: block;
  }

  .tl-anim-btn--primary {
    width: 34px;
    height: 34px;
    background: #f5faff;
    color: #081426;
    box-shadow: 0 4px 14px -6px rgba(0, 0, 0, 0.75);
  }

  .tl-anim-btn--primary:hover:not(:disabled) {
    background: #ffffff;
    transform: scale(1.04);
  }

  .tl-anim-btn--primary:active:not(:disabled) {
    transform: scale(0.96);
  }

  .tl-anim-btn--ghost svg {
    width: 16px;
    height: 16px;
  }

  .tl-anim-btn--ghost {
    width: 30px;
    height: 30px;
    border: 1px solid rgba(230, 241, 255, 0.16);
    background: rgba(255, 255, 255, 0.03);
    color: rgba(230, 241, 255, 0.82);
  }

  .tl-anim-btn--ghost:hover:not(:disabled) {
    border-color: rgba(230, 241, 255, 0.3);
    background: rgba(255, 255, 255, 0.09);
    color: #ffffff;
  }

  .tl-anim-btn:focus-visible {
    outline: 2px solid #7dd3fc;
    outline-offset: 2px;
  }

  .tl-anim-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .tl-anim-time {
    display: inline-flex;
    align-items: baseline;
    justify-content: center;
    gap: 3px;
    flex: 0 0 auto;
    min-width: 84px;
    color: rgba(230, 241, 255, 0.85);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    font-size: 11.5px;
    font-weight: 500;
    letter-spacing: 0.02em;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .tl-anim-time-current {
    color: #f6fbff;
    font-weight: 600;
  }

  .tl-anim-time-divider {
    color: rgba(230, 241, 255, 0.28);
    font-weight: 400;
  }

  .tl-anim-time-total {
    color: rgba(230, 241, 255, 0.48);
    font-weight: 400;
  }

  .tl-anim-progress {
    position: relative;
    flex: 1 1 auto;
    min-width: 56px;
    height: 20px;
    display: flex;
    align-items: center;
    cursor: pointer;
    touch-action: none;
  }

  .tl-anim-progress::before {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 4px;
    transform: translateY(-50%);
    border-radius: 999px;
    background: rgba(230, 241, 255, 0.16);
    transition: height 0.18s ease, background-color 0.18s ease;
  }

  .tl-anim-progress i {
    position: relative;
    display: block;
    height: 4px;
    max-width: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #7dd3fc 0%, #38bdf8 100%);
    box-shadow: 0 0 12px rgba(56, 189, 248, 0.35);
    transition: height 0.18s ease;
    pointer-events: none;
  }

  .tl-anim-thumb {
    position: absolute;
    top: 50%;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1px solid rgba(8, 20, 38, 0.34);
    background: #f7fcff;
    box-shadow:
      0 1px 4px rgba(2, 8, 23, 0.55),
      0 0 0 3px rgba(56, 189, 248, 0.14);
    transform: translate(-50%, -50%);
    pointer-events: none;
    transition: width 0.18s ease, height 0.18s ease, box-shadow 0.18s ease;
  }

  .tl-anim-progress:hover::before {
    height: 5px;
    background: rgba(230, 241, 255, 0.24);
  }

  .tl-anim-progress:hover i {
    height: 5px;
  }

  .tl-anim-progress:hover .tl-anim-thumb {
    width: 12px;
    height: 12px;
    box-shadow:
      0 2px 6px rgba(2, 8, 23, 0.6),
      0 0 0 4px rgba(56, 189, 248, 0.18);
  }

  /* 内部视口固定为设计尺寸，由 transform 缩放到窗口大小 */
  .canvas-viewport {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
    will-change: transform;
    background-color: #050b18;
  }

  /* ---------- 动画画布加载遮罩 ---------- */
  .tl-scene-loading {
    position: absolute;
    inset: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(15, 23, 42, 0.9);
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .tl-scene-loading-card {
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: 440px;
    padding: 15px 18px;
    border-radius: 16px;
    background: rgba(24, 34, 51, 0.92);
    box-shadow: 0 24px 60px -24px rgba(0, 0, 0, 0.55);
  }

  .tl-scene-loading-spinner {
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    border: 2px solid rgba(148, 163, 184, 0.26);
    border-top-color: #22d3ee;
    border-radius: 9999px;
    animation: tl-scene-loading-spin 0.85s linear infinite;
  }

  .tl-scene-loading-content {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .tl-scene-loading-content strong {
    color: #f8fafc;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.5;
  }

  .tl-scene-loading-content span {
    color: #94a3b8;
    font-size: 11px;
    line-height: 1.6;
  }

  @keyframes tl-scene-loading-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .tl-loading-fade-enter-active,
  .tl-loading-fade-leave-active {
    transition: opacity 0.2s ease;
  }

  .tl-loading-fade-enter,
  .tl-loading-fade-enter-from,
  .tl-loading-fade-leave-to {
    opacity: 0;
  }

  /* ---------- 右上角 header 挂载点 ---------- */
  /* 配音&字幕浮窗外链组件的挂载点：铺满 .spec-header，浮窗自身绝对定位 */
  .tl-dub-panel-host {
    position: absolute;
    inset: 0;
    overflow: visible;
    pointer-events: none;
  }

  .tl-dub-panel-host,
  .tl-dub-panel-host .CardItem,
  .tl-dub-panel-host .__CardItem_componentArea,
  .tl-dub-panel-host .CardItem_componentArea,
  .tl-dub-panel-host .CardItem_content,
  .tl-dub-panel-host .CardItem_contentArea,
  .tl-dub-panel-host .ElementVueItem._task_container,
  .tl-dub-panel-host .tl-dub-layer {
    z-index: auto;
    pointer-events: none;
  }

  /* 操作区：单列时落在标题信息下方；两列时由 grid 放到第二列头部。
     同时作为配音&字幕浮窗的定位容器：面板右对齐控件区，top 落在操作行下方。 */
  .tl-stage-header {
    position: relative;
    width: 100%;
    max-width: 560px;
    margin: 6px auto 2px;
  }

  /* 右上角操作 + 提示区：一个外链组件占右侧整列（含操作行与提示行）。 */
  .tl-header-host {
    align-self: stretch;
    width: 100%;
    height: auto;
    max-width: 100%;
    min-width: 0;
  }



  .tl-header-host .ElementVueItem._task_container,
  .tl-header-host .CardItem,
  .tl-header-host .__CardItem_componentArea,
  .tl-header-host .CardItem_componentArea,
  .tl-header-host .CardItem_content,
  .tl-header-host .CardItem_contentArea {
    width: 100% !important;
    height: 100% !important;
    min-width: 0 !important;
    z-index: auto;
  }

  .tl-anim-btn svg {
    display: block;
  }

  /* 平板和手机：标题 / 摘要 / 工具栏 / 提示行上下四行 */
  @media (max-width: 1024px) {
    .spec-header {
      row-gap: 10px;
    }

    .tl-header-host {
      width: 100%;
      max-width: 100%;
      height: auto;
    }
  }

  /* ---------- iframe 异常弹窗 ---------- */
  .tl-error-mask {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(15, 23, 42, 0.58);
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .tl-error-dialog {
    display: flex;
    flex-direction: column;
    width: min(760px, 100%);
    max-height: 84vh;
    overflow: hidden;
    background: #ffffff;
    border: 0;
    border-radius: 18px;
    box-shadow: 0 32px 80px -28px rgba(15, 23, 42, 0.6);
    outline: none;
  }

  .tl-error-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 18px 20px;
    border: 0;
    background: linear-gradient(180deg, #fef2f2 0%, #ffffff 100%);
  }

  .tl-error-heading {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    min-width: 0;
  }

  .tl-error-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    border-radius: 9999px;
    background: #fee2e2;
    color: #b91c1c;
    font-size: 16px;
    font-weight: 700;
    line-height: 1;
  }

  .tl-error-title {
    margin: 0 0 2px;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.4;
    color: #0f172a;
  }

  .tl-error-subtitle {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: #64748b;
  }

  .tl-error-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 9999px;
    background: transparent;
    color: #64748b;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .tl-error-close:hover {
    background: #f1f5f9;
    color: #0f172a;
  }

  .tl-error-close:focus-visible,
  .tl-error-btn:focus-visible {
    outline: 2px solid #6366f1;
    outline-offset: 2px;
  }

  .tl-error-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px 20px;
    overflow: auto;
    overscroll-behavior: contain;
    background: #f8fafc;
  }

  .tl-error-item {
    padding: 13px 14px;
    border: 0;
    border-radius: 12px;
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }

  .tl-error-item-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  .tl-error-type {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 9999px;
    background: #fee2e2;
    color: #b91c1c;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.6;
  }

  .tl-error-time {
    flex-shrink: 0;
    font-size: 11px;
    color: #94a3b8;
  }

  .tl-error-message {
    margin: 0 0 6px;
    color: #0f172a;
    font-size: 13px;
    line-height: 1.6;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .tl-error-location {
    margin: 0 0 6px;
    color: #64748b;
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .tl-error-stack {
    max-height: 220px;
    margin: 0;
    padding: 10px 12px;
    overflow: auto;
    border-radius: 10px;
    background: #0b1220;
    color: #cbd5e1;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    font-size: 11px;
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .tl-error-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 20px;
    border: 0;
    background: #ffffff;
  }

  .tl-error-copy-hint {
    margin-right: auto;
    color: #16a34a;
    font-size: 12px;
  }

  .tl-error-copy-hint.is-error {
    color: #dc2626;
  }

  .tl-error-btn {
    height: 32px;
    padding: 0 16px;
    border: 0;
    border-radius: 9999px;
    background: #f1f5f9;
    color: #475569;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .tl-error-btn:hover:not(:disabled) {
    background: #eef2ff;
    color: #4338ca;
  }

  .tl-error-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .tl-error-btn--primary {
    background: #4338ca;
    color: #ffffff;
  }

  .tl-error-btn--primary:hover:not(:disabled) {
    background: #3730a3;
    color: #ffffff;
  }

  .tl-error-fade-enter-active,
  .tl-error-fade-leave-active {
    transition: opacity 0.18s ease;
  }

  .tl-error-fade-enter,
  .tl-error-fade-enter-from,
  .tl-error-fade-leave-to {
    opacity: 0;
  }

  /* ---------- 配音浮窗 ---------- */

  .tl-dub-mask {
    position: fixed;
    inset: 0;
    z-index: 45;
  }

  .tl-dub-pop {
    position: absolute;
    z-index: 46;
    top: calc(100% - 4px);
    right: 0;
    display: flex;
    flex-direction: column;
    width: min(560px, 100%);
    max-height: min(62vh, 560px);
    /* 面板本体不出滚动条：头部固定，逐句列表自己滚。
       overflow-y 留 auto 只作为超矮屏幕的兜底，正常手机上面板内容不超出，不会出现滚动条。 */
    overflow-x: hidden;
    overflow-y: auto;
    padding: 12px;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    background: #ffffff;
    box-shadow: 0 24px 60px -24px rgba(15, 23, 42, 0.35);
    overscroll-behavior: contain;
  }

  .tl-dub-pop-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
  }

  .tl-dub-pop-head strong {
    font-size: 13px;
    font-weight: 700;
    color: #0f172a;
  }

  .tl-dub-pop-meta {
    font-size: 11px;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
  }

  .tl-dub-close {
    margin-left: auto;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: #64748b;
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
  }

  .tl-dub-close:hover {
    background: #f1f5f9;
    color: #0f172a;
  }

  .tl-dub-close:focus-visible {
    outline: 2px solid #6366f1;
    outline-offset: 2px;
  }

  /* 内容要点下拉：触发器沿用工具栏按钮样式，菜单项按名称 + 时间两列对齐 */

  .tl-dub-controls {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-left: auto;
  }

  .el-select.tl-dub-select {
    width: 170px;
    min-width: 150px;
    max-width: 170px;
    font-size: 12px;
  }

  .el-select.tl-dub-filter {
    flex: 0 0 104px;
    width: 104px;
    min-width: 104px;
    max-width: 104px;
  }

  .tl-dub-voice-row {
    display: flex;
    flex: 0 0 auto;
    flex-wrap: nowrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .tl-dub-voice-row .el-select.tl-dub-select:not(.tl-dub-filter) {
    flex: 0 0 170px;
    width: 170px;
    min-width: 150px;
    max-width: 170px;
  }

  .tl-dub-voice-row .el-select.tl-dub-filter {
    flex: 0 0 104px;
    width: 104px;
    min-width: 104px;
    max-width: 104px;
  }

  .tl-dub-confirm-voice .tl-dub-voice-row {
    margin-bottom: 6px;
  }

  .tl-dub-confirm-voice .tl-dub-voice-row .el-select.tl-dub-select:not(.tl-dub-filter) {
    flex: 1 1 auto;
    width: auto;
    max-width: none;
  }

  .tl-dub-select .el-select__wrapper {
    min-height: 30px;
    height: 30px;
    padding: 0 8px;
    border-radius: 8px;
    font-size: 12px;
    box-shadow: 0 0 0 1px #e2e8f0 inset;
  }

  .tl-dub-select .el-select__wrapper.is-focused {
    box-shadow: 0 0 0 1px #6366f1 inset;
  }

  .tl-dub-select .el-select__selected-item,
  .tl-dub-select .el-select__placeholder {
    overflow: hidden;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-dub-select .el-input__inner {
    height: 30px;
    line-height: 30px;
    font-size: 12px;
    border-radius: 8px;
  }

  .tl-dub-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0 6px;
    font-size: 11px;
    color: #64748b;
    font-variant-numeric: tabular-nums;
    flex-wrap: wrap;
  }

  .tl-dub-progress {
    flex: 1 1 120px;
    min-width: 80px;
    height: 4px;
    border-radius: 999px;
    background: #e2e8f0;
    overflow: hidden;
  }

  .tl-dub-progress i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: #4f46e5;
    transition: width 0.2s ease;
  }

  .tl-dub-hint {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.6;
    color: #64748b;
  }

  .tl-dub-price {
    margin: 0 0 10px;
    padding: 8px 10px;
    border: 1px solid #eef2f6;
    border-radius: 10px;
    background: #f8fafc;
    font-size: 11px;
    line-height: 1.6;
    color: #64748b;
  }

  .tl-dub-price-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
  }

  .tl-dub-price-title {
    color: #334155;
    font-weight: 600;
  }

  .tl-dub-price b {
    color: #4f46e5;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .tl-dub-price-note {
    color: #94a3b8;
  }

  .tl-dub-price small {
    display: block;
    margin-top: 4px;
    color: #94a3b8;
    font-size: 10.5px;
    line-height: 1.6;
  }

  .tl-dub-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    background: #ffffff;
    overscroll-behavior: contain;
  }

  /* 面板里除列表外的块保持自身高度，不被压扁 */
  .tl-dub-pop-head,
  .tl-dub-controls,
  .tl-dub-meta,
  .tl-dub-hint,
  .tl-dub-price {
    flex: 0 0 auto;
  }

  .tl-dub-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    font-size: 12px;
  }

  .tl-dub-item + .tl-dub-item {
    border-top: 1px solid #f1f5f9;
  }

  .tl-dub-item:hover {
    background: #f8fafc;
  }

  .tl-dub-index {
    width: 20px;
    flex: 0 0 auto;
    text-align: right;
    color: #94a3b8;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .tl-dub-time {
    width: 40px;
    flex: 0 0 auto;
    color: #94a3b8;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .tl-dub-text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #334155;
  }

  .tl-dub-state {
    flex: 0 0 auto;
    padding: 1px 7px;
    border-radius: 999px;
    background: #f1f5f9;
    color: #94a3b8;
    font-size: 11px;
    line-height: 16px;
  }

  .tl-dub-state.is-loading {
    background: #eef2ff;
    color: #4f46e5;
  }

  .tl-dub-state.is-done {
    background: #ecfdf5;
    color: #059669;
  }

  .tl-dub-state.is-error {
    background: #fef2f2;
    color: #dc2626;
  }

  .tl-dub-link {
    flex: 0 0 auto;
    padding: 2px 6px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #4f46e5;
    font-size: 11px;
    cursor: pointer;
  }

  .tl-dub-link:hover:not(:disabled) {
    background: #eef2ff;
  }

  .tl-dub-link:disabled {
    color: #cbd5e1;
    cursor: not-allowed;
  }

  .tl-dub-link:focus-visible {
    outline: 2px solid #6366f1;
    outline-offset: 2px;
  }

  /* 桌面：标题 / 元信息 / 画布共用同一条左轨，避免画布居中后与文字错位 */
  @media (min-width: 641px) {
    .spec-kicker,
    .spec-header,
    .canvas-stage {
      max-width: var(--tl-showcase-width, 560px);
    }
  }

  /* 宽屏：信息在左、画布在右，充分占用横向空间，不再让画布居中两侧留大片空白 */
  @media (min-width: 1024px) {
    /* 竖版画布：左列信息 + 控件，右列画布。
       左列留足宽度（480–560），保证「异常 / 内容要点 / 配音&字幕 / 截图 / 录制」
       这些按钮在左列里排成一行、不折行。 */
    .rootContainerItem.rootContainerItem {
      display: grid;
      grid-template-columns: minmax(480px, 560px) minmax(0, 1fr);
      grid-template-rows: auto 1fr;
      grid-template-areas:
        "kicker stagehead"
        "info   stage";
      align-items: start;
      justify-items: stretch;
      column-gap: 44px;
      row-gap: 8px;
      width: 100%;
      max-width: 1400px;
      margin: 0 auto;
      padding: 32px clamp(28px, 6vw, 72px) 44px;
    }

    .spec-kicker {
      grid-area: kicker;
      align-self: end;
      max-width: none;
      margin: 0;
    }

    .spec-header {
      grid-area: info;
      align-self: start;
      max-width: none;
      margin: 0;
    }

    /* 操作区固定在第二列头部：与标题 / 眉标同一行，画布在它下面 */
    .tl-stage-header {
      grid-area: stagehead;
      align-self: end;
      justify-self: stretch;
      width: 100%;
      max-width: none;
      margin: 0 0 6px;
    }

    .canvas-stage {
      grid-area: stage;
      align-self: stretch;
      justify-self: stretch;
      max-width: none;
      margin: 0;
      min-height: 320px;
    }

    /* 横版画布：改单列，信息与控件在上、画布在下并铺满可用宽度；
       控件行拿到整行宽度，自然不会折行。 */
    .rootContainerItem.is-canvas-landscape {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto auto minmax(0, 1fr);
      grid-template-areas:
        "kicker"
        "info"
        "stagehead"
        "stage";
      row-gap: 12px;
      max-width: 1120px;
    }

    .rootContainerItem.is-canvas-landscape .canvas-stage {
      min-height: 240px;
      margin-top: 4px;
    }

  }

  /* ---------- 移动端：压缩视觉层级，只保留必要线条 ---------- */
  @media (max-width: 640px) {
    /* 小屏同样去掉顶部渐变边 */
    .resultRootContainer::before {
      display: none;
    }

    /* 小屏：画布始终完整适配舞台（不按宽度硬放大），控制条移到画布下方；
     * 正常情况下一屏看全，仅在极矮屏幕上才由根容器兜底滚动。 */
    .rootContainerItem {
      padding: 16px 16px calc(24px + env(safe-area-inset-bottom, 0px));
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior-y: contain;
      -webkit-overflow-scrolling: touch;
    }

    .spec-kicker {
      margin-bottom: 10px;
      font-size: 9px;
      letter-spacing: 0.18em;
    }

    .spec-kicker i {
      min-width: 16px;
    }

    /* 标题区在 ≤1024 已改为上下排布，小屏收紧留白 */
    .spec-header {
      gap: 7px;
      padding-bottom: 0;
    }

    .spec-title {
      font-size: clamp(24px, 7vw, 30px);
      line-height: 1.24;
      letter-spacing: -0.02em;
    }

    .spec-summary {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      font-size: 12.5px;
      line-height: 1.7;
    }

    .spec-meta {
      margin-top: 3px;
      font-size: 9.5px;
      letter-spacing: 0.06em;
    }

    .spec-meta-item + .spec-meta-item::before {
      margin: 0 7px;
    }

    .tl-header-host {
      height: auto;
      min-height: 0;
      margin-top: 1px;
    }

.canvas-stage {
      /* 移动端隐藏控件区域（截图 / 录制 / 配音等），画布上提 20px 贴回状态提示下方 */
      --tl-bar-reserve: 0px;
      flex: 1 1 0%;
      min-height: 140px;
      margin-top: -20px;
      /* 移动端画布贴状态提示下方，不再在剩余高度里垂直居中留下大块空白 */
      align-items: flex-start;
      overflow: visible;
    }

    /* accountData 尚未异步就绪时先保留一块可见的加载区域，避免高度塌成 0 */
    .canvas-stage.is-pending {
      min-height: 180px;
    }

    /* 画布按舞台宽高双向适配并居中；下方 margin 就是控制条的位置 */
    .canvas-stage > .iframe-container {
      margin-inline: auto;
      border: 1px solid rgba(32, 26, 18, 0.14);
      border-radius: 12px;
      overflow: hidden;
      box-shadow:
        0 0 0 4px #fffdf8,
        0 0 0 5px rgba(58, 47, 32, 0.09),
        0 24px 54px -32px rgba(38, 29, 17, 0.6);
    }

    /* 容器放开裁切后，由内部视口继续负责圆角裁切 */
    .canvas-stage > .iframe-container > .canvas-viewport {
      border-radius: 12px;
      overflow: hidden;
    }

    /* 小屏控制条：从画布底部悬浮改为画布正下方，避免遮住字幕与画面；
     * 触屏始终可见，不需要“滚动才能看到操作控件”。 */
    .canvas-stage .tl-anim-bar {
      top: auto;
      bottom: 10px;
      left: 50%;
      width: calc(100% - 20px);
      max-width: 420px;
      margin-top: 0;
      gap: 7px;
      padding: 7px 10px 7px 7px;
      border-radius: 16px;
    }

    /* 控制条已经移到画布外，窄屏直接常显（含窄桌面），不再等 hover */
    .canvas-stage .tl-anim-bar:not(.is-idle) {
      opacity: 0.96;
      transform: translate(-50%, 0);
      pointer-events: auto;
    }

    /* 小屏只显示当前时间，给进度条留出可点击宽度 */
    .canvas-stage .tl-anim-time {
      min-width: 0;
      font-size: 10.5px;
    }

    .canvas-stage .tl-anim-time-divider,
    .canvas-stage .tl-anim-time-total {
      display: none;
    }

    .canvas-stage .tl-anim-progress {
      min-width: 40px;
    }

    .tl-scene-loading {
      padding: 16px;
    }

    .tl-scene-loading-card {
      max-width: 100%;
      padding: 13px 15px;
      gap: 11px;
      border-radius: 14px;
    }

    .tl-scene-loading-content strong {
      font-size: 12.5px;
    }

    .tl-error-mask {
      padding: 12px;
    }

    .tl-error-dialog {
      max-height: 90vh;
      border-radius: 14px;
    }

    .tl-error-header,
    .tl-error-body,
    .tl-error-footer {
      padding-left: 14px;
      padding-right: 14px;
    }

    .tl-error-header {
      padding-top: 16px;
    }

    .tl-error-body {
      padding-top: 12px;
      padding-bottom: 12px;
      gap: 8px;
    }

    .tl-error-footer {
      padding-top: 10px;
      padding-bottom: 10px;
    }

    /* 配音浮窗：窄屏改成整屏浮层，高度铺满视口，面板本体不出滚动条 */
    .tl-dub-pop {
      position: fixed;
      top: 10px;
      right: 10px;
      bottom: 10px;
      left: 10px;
      width: auto;
      max-height: none;
      border-radius: 16px;
    }

    .tl-dub-controls {
      width: 100%;
      margin-left: 0;
    }

    .tl-dub-voice-row {
      width: 100%;
      flex: 0 0 auto;
    }

    .tl-dub-voice-row .el-select.tl-dub-select:not(.tl-dub-filter) {
      flex: 1 1 132px;
      width: auto;
      min-width: 132px;
      max-width: none;
    }

    .tl-dub-voice-row .el-select.tl-dub-filter {
      flex: 0 0 104px;
      width: 104px;
      min-width: 104px;
    }

    /* 列表撑满剩余高度，窄屏隐藏滚动条（仍可触控滑动），看起来就是整页无滚动条 */
    .tl-dub-list {
      min-height: 96px;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    .tl-dub-list::-webkit-scrollbar {
      width: 0;
      height: 0;
    }

    .tl-dub-text {
      white-space: normal;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }

    .tl-dub-meta {
      gap: 8px;
    }

    .tl-dub-confirm-mask {
      padding: 14px;
    }

    .tl-dub-confirm {
      padding: 18px;
      border-radius: 16px;
    }

    .tl-dub-confirm-metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .tl-dub-confirm-actions {
      flex-direction: column-reverse;
    }

    .tl-dub-confirm-actions button {
      width: 100%;
    }
  }

  /* ---------- 画布很窄时：压缩底部控制条，避免时间 / 进度越界 ---------- */
  .canvas-stage .tl-anim-bar.is-narrow {
    width: calc(100% - 12px);
    min-width: 0;
    max-width: 560px;
    gap: 6px;
    padding: 6px 8px 6px 6px;
  }

  .canvas-stage .tl-anim-bar.is-narrow .tl-anim-time {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    font-size: 10.5px;
  }

  .canvas-stage .tl-anim-bar.is-narrow .tl-anim-time-divider,
  .canvas-stage .tl-anim-bar.is-narrow .tl-anim-time-total {
    display: none;
  }

  .canvas-stage .tl-anim-bar.is-narrow .tl-anim-progress {
    min-width: 24px;
  }

  .canvas-stage .tl-anim-bar.is-compact {
    gap: 4px;
    padding: 4px 6px;
  }

  .canvas-stage .tl-anim-bar.is-tight .tl-anim-time {
    display: none;
  }

  .canvas-stage .tl-anim-bar.is-tiny .tl-anim-btn--ghost {
    display: none;
  }
</style>
