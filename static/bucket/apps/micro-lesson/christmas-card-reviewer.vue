<template>
  <!-- 1. 根容器改为弹性盒，禁止内部滚动，强制铺满父级 -->
  <div ref="shellRoot" class="rootContainerItem tw-w-full tw-h-full tw-flex tw-flex-col tw-box-border" style="visibility: hidden" :class="{ 'is-standalone-viewer': isStandaloneViewer, 'is-card-author': canGeneratePoster, 'is-shell-revealing': shellReveal, 'is-mobile-device': isMobileDevice, 'is-canvas-landscape': canvasOrientation === 'landscape', 'is-canvas-portrait': canvasOrientation === 'portrait', 'has-study-notes': hasCardNote }" :style="{ '--tl-showcase-width': (canvasFrameWidth > 0 ? Math.min(680, canvasFrameWidth) + 'px' : '560px'), visibility: shellReady ? 'visible' : 'hidden' }">

    <!--
      样式未生效时的安全启动层：全部内联样式，不依赖 reviewer 的 scoped CSS。
      根节点在样式命中前保持 visibility:hidden，这里用 visibility:visible 覆盖继承；
      慢设备 / 微信 WebView 上 SFC 样式晚到时，用户看到的是纸色加载底，而不是无样式正文。
    -->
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
      <span :style="shellSplashTextStyle">正在打开贺卡…</span>
    </div>

    <!-- 作者入口：在「圣诞贺卡」眉标上方显示修改内容 / 生成海报 / 权限设置 -->
    <div v-if="accessAllowed" class="spec-kicker">
      <div v-if="canGeneratePoster" class="tl-poster-row">
        <button
          type="button"
          class="tl-edit-btn"
          title="修改页面标题、寄语抬头、经文与署名"
          @click="openCardEditor"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 20h4L18.5 9.5a2.12 2.12 0 0 0-3-3L5 17v3z" />
            <path d="m14 5.5 3 3" />
          </svg>
          <span>修改贺卡内容</span>
        </button>
        <button
          type="button"
          class="tl-poster-btn"
          :disabled="posterBusy"
          :aria-busy="posterBusy ? 'true' : 'false'"
          title="用 AI 把这张贺卡生成一张可分享的海报（预计消耗 300~500 积分）"
          @click="openPosterDialog"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3.2" y="4.2" width="17.6" height="15.6" rx="2.2" />
            <path d="M3.6 16.2 8.6 11l4.1 4.1 2.9-2.9 5 5" />
            <circle cx="8.6" cy="8.4" r="1.35" />
          </svg>
          <span>{{ posterBusy ? '准备中…' : '生成专属海报' }}</span>
        </button>
        <button
          type="button"
          class="tl-access-btn"
          title="设置接收人手机号、解锁时间与拆开密码"
          @click="openAccessSettings"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="5" y="10.4" width="14" height="10" rx="1.8" />
            <path d="M8.4 10.4V7.8a3.6 3.6 0 0 1 7.2 0v2.6" />
            <circle cx="12" cy="15" r="1.2" fill="currentColor" stroke="none" />
            <path d="M12 16.2v2" />
          </svg>
          <span>权限设置</span>
          <i v-if="accessConfiguredCount" class="tl-access-count" aria-hidden="true">{{ accessConfiguredCount }}</i>
        </button>
      </div>
      <div class="spec-kicker-line">
        <span class="spec-kicker-cn">圣诞贺卡</span>
        <i aria-hidden="true"></i>
        <span class="spec-kicker-name" aria-hidden="true">NATIVITY CARD</span>
      </div>
    </div>

    <!-- 移动端顶部入口：贺卡寄语收进浮窗；PC 端内容直接显示在左栏第一列 -->
    <div v-if="hasCardNote" class="tl-notes-topbar">
      <button
        type="button"
        class="tl-notes-toggle"
        :aria-expanded="cardNoteOpen ? 'true' : 'false'"
        aria-controls="tl-card-notes-drawer"
        @click="toggleCardNote"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 4h9l3 3v13H6z" />
          <path d="M9 9h6M9 13h6M9 17h4" />
        </svg>
        <span>贺卡寄语</span>
        <span class="tl-notes-toggle-arrow" aria-hidden="true">{{ cardNoteOpen ? '×' : '＋' }}</span>
      </button>
    </div>

    <!-- 标题区块（固定高度，按需撑开） -->
    <div v-if="accessAllowed" class="spec-header tw-shrink-0">
      <h3 class="spec-title tw-m-0 tw-text-base md:tw-text-xl tw-font-semibold tw-leading-snug tw-tracking-tight tw-text-slate-900 tw-break-words"
        title="长按 1.2 秒可打开配音诊断"
        @pointerdown="startDiagLongPress"
        @pointerup="cancelDiagLongPress"
        @pointercancel="cancelDiagLongPress"
        @pointerleave="cancelDiagLongPress">
        {{ accountData.title }}
      </h3>
      <!-- 摘要说明 -->
      <p class="spec-summary tw-m-0 tw-text-xs md:tw-text-sm tw-leading-relaxed tw-text-slate-500">
        {{ accountData.description }}
      </p>

      <!-- 作品元信息：左侧刊头参数，右侧分享 / 氛围动作 -->
      <div class="spec-meta-row">
        <div v-if="accountData.scriptureRef || playerTotal > 0 || dub.acked || dub.dataLoadState === 'loaded'" class="spec-meta">
          <span v-if="accountData.scriptureRef" class="spec-meta-item">{{ accountData.scriptureRef }}</span>
          <span v-if="playerTotal > 0" class="spec-meta-item">{{ formatClock(playerTotal) }}</span>
          <span v-if="dub.acked || dub.dataLoadState === 'loaded'" class="spec-meta-item spec-meta-state"><i aria-hidden="true"></i>已就绪</span>
        </div>
      </div>
      <p v-if="cardShareHint" class="spec-share-hint" role="status" aria-live="polite">{{ cardShareHint }}</p>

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
    <div v-show="accessAllowed" class="tl-stage-header">
      <div ref="headerHost" class="tl-header-host"></div>
      <div ref="dubPanelHost" class="tl-dub-panel-host"></div>
    </div>

    <!-- PC：贺卡寄语，固定在左栏第一列；移动端改由顶部按钮打开浮窗 -->
    <div v-if="hasCardNote" class="tl-notes-card" role="region" aria-label="贺卡寄语">
      <div class="tl-notes-card-head">
        <span class="tl-notes-card-eyebrow">贺卡寄语</span>
        <span class="tl-notes-card-title">写给 {{ cardTo || '你' }} · {{ cardFrom || '匿名' }} 敬上</span>
      </div>
      <div class="tl-notes-scroll">
        <p v-if="cardGreeting" class="tl-card-greeting">{{ cardGreeting }}</p>
        <blockquote v-if="accountData.scriptureText" class="tl-card-verse">
          {{ accountData.scriptureText }}
          <cite v-if="accountData.scriptureRef">{{ accountData.scriptureRef }}</cite>
        </blockquote>
        <span v-if="cardFrom" class="tl-card-sign">—— {{ cardFrom }}</span>
      </div>
      <div class="tl-notes-card-foot" aria-hidden="true">
        <span>A LETTER</span>
        <i></i>
        <span>平安夜 · 2026</span>
      </div>
    </div>

    <!-- 访问控制：非作者、非接收人、未到时间或未输入密码时，整张贺卡内容与动画都不渲染 -->
    <div v-if="!accessAllowed" class="tl-access-gate" :class="'is-' + (accessBlockReason || 'checking')" role="region" aria-live="polite">
      <div class="tl-access-gate-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <rect x="5" y="10.4" width="14" height="10" rx="1.8" />
          <path d="M8.4 10.4V7.8a3.6 3.6 0 0 1 7.2 0v2.6" />
          <circle cx="12" cy="15" r="1.2" fill="currentColor" stroke="none" />
          <path d="M12 16.2v2" />
        </svg>
      </div>
      <p class="tl-access-gate-eyebrow">PRIVATE CARD · 仅限收件人</p>
      <h3 class="tl-access-gate-title">{{ accessGateTitle }}</h3>
      <p class="tl-access-gate-desc">{{ accessGateMessage }}</p>

      <div v-if="accessBlockReason === 'time'" class="tl-access-countdown" aria-live="polite">
        <div class="tl-access-clock"><b>{{ accessCountdown.days }}</b><span>天</span></div>
        <div class="tl-access-clock"><b>{{ accessCountdown.hours }}</b><span>时</span></div>
        <div class="tl-access-clock"><b>{{ accessCountdown.minutes }}</b><span>分</span></div>
        <div class="tl-access-clock"><b>{{ accessCountdown.seconds }}</b><span>秒</span></div>
      </div>

      <form v-else-if="accessBlockReason === 'password'" class="tl-access-password" @submit.prevent="submitAccessPassword">
        <label for="tl-access-password-input">拆开密码</label>
        <div class="tl-access-password-row">
          <input id="tl-access-password-input" v-model="accessPasswordInput" type="password" inputmode="text" autocomplete="off" placeholder="输入作者设置的密码" />
          <button type="submit">拆开贺卡</button>
        </div>
        <p v-if="accessPasswordError" class="tl-access-password-error" role="alert">{{ accessPasswordError }}</p>
      </form>

      <p v-else-if="accessBlockReason === 'checking'" class="tl-access-gate-checking">正在确认查看权限…</p>
      <p v-else class="tl-access-gate-account">当前账号：{{ accessCurrentAccountLabel }}</p>

      <p class="tl-access-gate-foot">寄给 {{ accessSettings.maskedPhone || '收件人' }} · 只有 TA 能拆开</p>
    </div>

    <!-- 自动配音前确认：显示预计积分，用户允许后才调用 TTS -->
    <div v-if="accessAllowed && autoDubPromptVisible" class="tl-dub-confirm-mask" @click.self="declineAutoDub">
      <div class="tl-dub-confirm" role="dialog" aria-modal="true" aria-labelledby="tl-dub-confirm-title">
        <div class="tl-dub-confirm-head">
          <span class="tl-dub-confirm-badge" aria-hidden="true">配音</span>
          <h3 id="tl-dub-confirm-title">为这张贺卡配音？</h3>
        </div>
        <p class="tl-dub-confirm-lede">
          检测到这张贺卡还没有配音。将使用 <b>{{ selectedVoiceLabel }}</b> 逐句生成，全部完成后自动保存并同步到动画。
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
            <el-select v-model="dub.voiceFilter" class="tl-dub-select tl-dub-filter" :fit-input-width="false" popper-class="ml-reviewer-select-popper" title="音色筛选" aria-label="音色筛选" @change="onVoiceFilterChange">
              <el-option label="全部音色" value="all"></el-option>
              <el-option label="系统音色" value="system"></el-option>
              <el-option label="克隆音色" value="clone"></el-option>
            </el-select>
            <el-select v-model="dub.voice" class="tl-dub-select" :fit-input-width="false" popper-class="ml-reviewer-select-popper" :disabled="dub.busy" title="音色" aria-label="选择配音音色">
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
          只有点击「开始配音」后才会调用语音合成并扣费；已配音的贺卡不会重复提示，暂不配音也可以稍后手动生成。
        </p>
        <div class="tl-dub-confirm-actions">
          <button type="button" class="tl-dub-confirm-cancel" @click="declineAutoDub">暂不配音</button>
          <button type="button" class="tl-dub-confirm-ok" @click="confirmAutoDub">开始配音</button>
        </div>
      </div>
    </div>

    <!-- 2. LeaferJS 动画预览区域：始终宽高双向适配；小屏把控制条移到画布下方并完整放进一屏 -->
    <div v-if="accessAllowed" ref="canvasStage" class="canvas-stage tw-w-full tw-flex tw-items-center tw-justify-center" :class="{ 'is-pending': !designSize }" @mouseenter="showPlaybackControls" @mouseleave="hidePlaybackControls">
      <div class="iframe-container tw-relative tw-rounded-xl tw-overflow-hidden" :class="{ 'is-chapel': canvasTheme === 'chapel' }" :style="canvasFrameStyle">
        <!-- 内部视口固定为设计尺寸（width × height），整体用 transform 缩放，画布始终按设计分辨率渲染 -->
        <div class="canvas-viewport" :style="canvasViewportStyle">
          <iframe ref="previewIframe" :src="iframeSrc" :srcdoc="iframeSrcdoc" class="tw-w-full tw-h-full tw-border-none tw-block" :sandbox="iframeSandbox" allow="autoplay; fullscreen" allowfullscreen title="圣诞贺卡预览" @load="handleIframeLoad"></iframe>
        </div>
        <div class="tl-stage-atmos" data-capture-ignore aria-hidden="true"></div>

        <!-- 移动端暂停态：画面正中的大播放按钮，点一下继续播放（不进截图 / 录像） -->
        <button v-if="showCenterPlay" type="button" class="tl-center-play" title="继续播放" aria-label="继续播放" @click.stop="handleCenterPlay">
          <svg class="tl-center-play-progress" viewBox="0 0 100 100" aria-hidden="true">
            <circle class="tl-center-play-track" cx="50" cy="50" r="46" />
            <circle
              class="tl-center-play-arc"
              cx="50"
              cy="50"
              r="46"
              :stroke-dasharray="289.03"
              :stroke-dashoffset="289.03 * (1 - playerPercent / 100)"
              transform="rotate(-90 50 50)"
            />
          </svg>
          <svg class="tl-center-play-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
          </svg>
        </button>

        <!-- 动画控制条：在 iframe 外部、悬浮在画面底部；鼠标悬停才出现，也不会进截图 / 录像 -->
        <div v-show="controlsVisible" class="tl-anim-bar" :class="{ 'is-visible': controlsVisible, 'is-idle': !iframeReady, 'is-seek-preview': seeking, 'is-narrow': canvasFrameWidth > 0 && canvasFrameWidth < 420, 'is-compact': canvasFrameWidth > 0 && canvasFrameWidth < 200, 'is-tight': canvasFrameWidth > 0 && canvasFrameWidth < 160, 'is-tiny': canvasFrameWidth > 0 && canvasFrameWidth < 140, 'is-chapel': canvasTheme === 'chapel' }" :aria-hidden="iframeReady ? 'false' : 'true'">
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

        <!-- 动画画布加载提示：第一帧真正绘制出内容后淡出，避免微信里只看到白屏 -->
        <transition name="tl-loading-fade">
          <div v-if="!sceneReady && !parentLoadingOverlayHidden" class="tl-scene-loading" role="status" aria-live="polite">
            <div class="tl-scene-loading-card">
              <span class="tl-scene-loading-spinner" aria-hidden="true"></span>
              <div class="tl-scene-loading-content">
                <strong>{{ !hasPreviewSource ? '正在等待这张贺卡' : (sourceFallbackFailed ? '这张贺卡暂时打不开' : (sceneLoadTimedOut ? '画面还没有亮起来' : '正在把这张贺卡展开…')) }}</strong>
                <span>{{ loadingHint }}</span>
              </div>
            </div>
          </div>
        </transition>

      </div>

      <!-- 录制 / 转 MP4 过程提醒：浮在画布上方，不进截图 / 录像 -->
      <transition name="tl-record-fade">
        <div v-if="isRecording || recordingBusy" class="tl-record-toast" role="status" aria-live="polite" data-capture-ignore>
          <span class="tl-record-toast-dot" :class="{ 'is-paused': isRecording && isPaused, 'is-spin': recordingBusy && !isRecording }" aria-hidden="true"></span>
          <span class="tl-record-toast-text">{{ recordingReminderText }}</span>
        </div>
      </transition>

      <!-- 风格菜单打开时铺一层透明遮罩：点画布任意位置也能收起 -->
      <div v-if="styleMenuOpen" class="tl-style-backdrop" @click="closeStyleMenu"></div>

      <!-- 画布工具条：风格切换 + 停顿校对，位于 iframe 外容器右下角，不进截图 / 录像 -->
      <div v-if="!isRecording && !recordingBusy" class="tl-canvas-tools" :class="{ 'is-chapel': canvasTheme === 'chapel', 'is-narrow-canvas': canvasFrameWidth > 0 && canvasFrameWidth < 640 }" :style="canvasToolsStyle">
        <transition name="tl-proofread-toast">
          <div v-if="narrationRhythm.toastVisible" class="tl-proofread-toast" role="status" aria-live="polite">
            <div class="tl-proofread-toast-head">
              <span class="tl-proofread-toast-badge">校对</span>
              <strong>{{ narrationRhythm.toastTitle }}</strong>
              <button type="button" class="tl-proofread-toast-close" title="关闭校对结果" aria-label="关闭校对结果" @click="hideProofreadToast">×</button>
            </div>
            <p class="tl-proofread-toast-body">{{ narrationRhythm.toastBody }}</p>
            <div class="tl-proofread-toast-foot">
              <span>{{ narrationRhythm.toastMeta }}</span>
              <button v-if="narrationRhythm.applied" type="button" class="tl-proofread-undo" @click="resetNarrationRhythm">恢复默认</button>
            </div>
          </div>
        </transition>

        <!-- 窄屏没有足够空间放结果卡，改成工具条上方的小状态条 -->
        <div v-if="narrationRhythm.toastVisible" class="tl-proofread-mini" role="status" aria-live="polite">
          <span>{{ narrationRhythm.toastMini }}</span>
          <button v-if="narrationRhythm.applied" type="button" class="tl-proofread-mini-undo" @click="resetNarrationRhythm">恢复</button>
        </div>

        <button
          v-if="scriptCues.length > 1"
          type="button"
          class="tl-proofread-btn"
          :class="{ 'is-applied': narrationRhythm.applied, 'is-busy': proofreadBusy }"
          :disabled="proofreadDisabled"
          :title="proofreadButtonTitle"
          :aria-label="proofreadButtonTitle"
          :aria-pressed="narrationRhythm.applied ? 'true' : 'false'"
          @click="runNarrationProofread()">
          <span class="tl-proofread-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 7h9" />
              <path d="M17 7h3" />
              <circle cx="15" cy="7" r="2" />
              <path d="M4 12h4" />
              <path d="M12 12h8" />
              <circle cx="10" cy="12" r="2" />
              <path d="M4 17h9" />
              <path d="M17 17h3" />
              <circle cx="15" cy="17" r="2" />
            </svg>
          </span>
          <span class="tl-proofread-label">{{ proofreadButtonLabel }}</span>
          <span v-if="narrationRhythm.applied" class="tl-proofread-dot" aria-hidden="true"></span>
        </button>
      </div>
    </div>

    <!-- 真机配音诊断面板：?diag=1 或长按标题开启，正常浏览不出现 -->
    <div v-if="accessAllowed && diagOpen" id="tl-diag-panel" class="tl-diag" role="status" aria-live="polite" data-capture-ignore>
      <div class="tl-diag-head">
        <span class="tl-diag-badge">配音诊断</span>
        <button type="button" class="tl-diag-action" data-diag-copy @click="copyDiagText">{{ diagCopied ? '已复制' : '复制' }}</button>
        <button type="button" class="tl-diag-close" title="关闭诊断" aria-label="关闭诊断" @click="closeDiagPanel">×</button>
      </div>
      <div class="tl-diag-body">
        <div v-for="(line, index) in diagLines" :key="index" class="tl-diag-line">{{ line }}</div>
      </div>
    </div>

    <!-- iframe 页面异常弹窗 -->
    <transition name="tl-error-fade">
      <div v-if="accessAllowed && errorDialogVisible" class="tl-error-mask" @click.self="closeErrorDialog">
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

    <!-- 移动端：贺卡寄语浮窗（PC 端由 CSS 隐藏，内容显示在左栏第一列） -->
    <div
      v-if="accessAllowed && hasCardNote && cardNoteOpen"
      id="tl-card-notes-drawer"
      class="tl-notes-drawer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tl-notes-drawer-title"
      @click.self="closeCardNote"
    >
      <div class="tl-notes-drawer-sheet">
        <div class="tl-notes-drawer-head">
          <div class="tl-notes-drawer-heading">
            <span class="tl-notes-drawer-eyebrow">贺卡寄语</span>
            <strong id="tl-notes-drawer-title">写给 {{ cardTo || '你' }} · {{ cardFrom || '匿名' }} 敬上</strong>
          </div>
          <button type="button" class="tl-notes-drawer-close" title="关闭贺卡寄语" aria-label="关闭贺卡寄语" @click="closeCardNote">×</button>
        </div>
        <div class="tl-notes-drawer-body tl-notes-scroll">
          <p v-if="cardGreeting" class="tl-card-greeting">{{ cardGreeting }}</p>
          <blockquote v-if="accountData.scriptureText" class="tl-card-verse">
            {{ accountData.scriptureText }}
            <cite v-if="accountData.scriptureRef">{{ accountData.scriptureRef }}</cite>
          </blockquote>
          <span v-if="cardFrom" class="tl-card-sign">—— {{ cardFrom }}</span>
        </div>
      </div>
    </div>

    <!-- 修改贺卡内容：仅作者可见；标题 / 抬头 / 经文 / 索引 / 署名写回作品记录 -->
    <transition name="tl-edit-fade">
      <div v-if="editOpen" class="tl-edit-mask" @click.self="closeCardEditor">
        <form class="tl-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="tl-edit-dialog-title" @submit.prevent="saveCardContent">
          <div class="tl-edit-head">
            <div class="tl-edit-heading">
              <span class="tl-edit-kicker">CARD COPY</span>
              <strong id="tl-edit-dialog-title">修改贺卡内容</strong>
              <span>改完会同步到这张贺卡的标题与寄语，并保存到作品记录。</span>
            </div>
            <button type="button" class="tl-edit-close" title="关闭修改贺卡内容" aria-label="关闭修改贺卡内容" @click="closeCardEditor">×</button>
          </div>

          <div class="tl-edit-body">
            <label class="tl-edit-field">
              <span class="tl-edit-label">页面标题</span>
              <input v-model="editForm.title" type="text" maxlength="60" autocomplete="off" placeholder="例如：没有房间的那一夜" />
            </label>

            <div class="tl-edit-grid">
              <label class="tl-edit-field">
                <span class="tl-edit-label">写给</span>
                <input v-model="editForm.to" type="text" maxlength="24" autocomplete="off" placeholder="收件人，例如：果果" />
              </label>
              <label class="tl-edit-field">
                <span class="tl-edit-label">署名</span>
                <input v-model="editForm.from" type="text" maxlength="24" autocomplete="off" placeholder="写信人，例如：爸爸" />
              </label>
            </div>

            <p class="tl-edit-preview">写给 {{ editForm.to || '你' }} · {{ editForm.from || '匿名' }} 敬上</p>

            <label class="tl-edit-field">
              <span class="tl-edit-label">寄语里想说的话</span>
              <textarea v-model="editForm.greeting" rows="5" maxlength="1000" placeholder="写下你想对收件人说的话"></textarea>
            </label>

            <label class="tl-edit-field">
              <span class="tl-edit-label">经文内容</span>
              <textarea v-model="editForm.scriptureText" rows="4" maxlength="300" placeholder="写下要引用的经文内容"></textarea>
            </label>

            <label class="tl-edit-field">
              <span class="tl-edit-label">经文索引编号</span>
              <input v-model="editForm.scriptureRef" type="text" maxlength="40" autocomplete="off" placeholder="例如：路加福音 2:7" />
            </label>

            <p v-if="editError" class="tl-edit-error" role="alert">{{ editError }}</p>
            <p v-if="editMessage" class="tl-edit-success" role="status">{{ editMessage }}</p>
          </div>

          <div class="tl-edit-footer">
            <button type="button" class="tl-edit-cancel" @click="closeCardEditor">取消</button>
            <button type="submit" class="tl-edit-save" :disabled="editSaving">{{ editSaving ? '保存中…' : '保存贺卡内容' }}</button>
          </div>
        </form>
      </div>
    </transition>

    <!-- 权限设置：仅作者可见；接收人手机号 / 解锁时间 / 拆开密码持久化到作品记录 -->
    <transition name="tl-access-fade">
      <div v-if="accessOpen" class="tl-access-mask" @click.self="closeAccessSettings">
        <div class="tl-access-dialog" role="dialog" aria-modal="true" aria-labelledby="tl-access-dialog-title">
          <div class="tl-access-head">
            <div class="tl-access-heading">
              <span class="tl-access-kicker">CARD ACCESS</span>
              <strong id="tl-access-dialog-title">权限设置</strong>
              <span>控制谁能看到寄语与动画，以及什么时候能拆开。</span>
            </div>
            <button type="button" class="tl-access-close" title="关闭权限设置" aria-label="关闭权限设置" @click="closeAccessSettings">×</button>
          </div>

          <div class="tl-access-body">
            <label class="tl-access-field">
              <span class="tl-access-label">接收人手机号</span>
              <input v-model="accessForm.phone" type="tel" inputmode="numeric" maxlength="11" autocomplete="off" placeholder="留空表示不限制手机号" />
              <em>只有这个手机号登录的账号才能看到；可以留空。</em>
            </label>

            <label class="tl-access-field">
              <span class="tl-access-label">解锁时间</span>
              <input v-model="accessForm.unlockAtText" type="datetime-local" />
              <em>未到时间时，画布区域只显示倒计时；留空表示立即解锁。</em>
            </label>

            <label class="tl-access-field">
              <span class="tl-access-label">拆开密码</span>
              <input v-model="accessForm.password" type="password" autocomplete="new-password" placeholder="留空表示不修改；设置后需输入密码" />
              <em>密码只保存 MurmurHash 密文，不保存明文。当前{{ accessSettings.hasPassword ? '已设置' : '未设置' }}密码。</em>
            </label>

            <label v-if="accessSettings.hasPassword" class="tl-access-clear">
              <input v-model="accessForm.clearPassword" type="checkbox" />
              <span>清除已设置的密码</span>
            </label>

            <p v-if="accessFormError" class="tl-access-error" role="alert">{{ accessFormError }}</p>
            <p v-if="accessSaveMessage" class="tl-access-success" role="status">{{ accessSaveMessage }}</p>
          </div>

          <div class="tl-access-footer">
            <button type="button" class="tl-access-cancel" @click="closeAccessSettings">取消</button>
            <button type="button" class="tl-access-save" :disabled="accessSaving" @click="saveAccessSettings">{{ accessSaving ? '保存中…' : '保存权限设置' }}</button>
          </div>
        </div>
      </div>
    </transition>

    <!-- 生成专属海报前的积分提醒：确认后才启动耗积分流程 -->
    <transition name="tl-edit-fade">
      <div v-if="posterConfirmOpen" class="tl-poster-confirm-mask" @click.self="cancelPosterGeneration">
        <div class="tl-poster-confirm" role="dialog" aria-modal="true" aria-labelledby="tl-poster-confirm-title">
          <div class="tl-poster-confirm-head">
            <div class="tl-poster-confirm-heading">
              <span class="tl-poster-confirm-kicker">POSTER · CREDITS</span>
              <strong id="tl-poster-confirm-title">生成专属海报</strong>
              <span>这张 3:4 海报会调用 AI 生成，预计消耗 300 ~ 500 积分。</span>
            </div>
            <button type="button" class="tl-poster-confirm-close" title="关闭积分提醒" aria-label="关闭积分提醒" @click="cancelPosterGeneration">×</button>
          </div>
          <div class="tl-poster-confirm-body">
            <div class="tl-poster-cost">
              <b>300 ~ 500</b>
              <span>积分</span>
            </div>
            <p>实际扣费以最终生成结果为准；确认后才会开始生成。</p>
          </div>
          <div class="tl-poster-confirm-footer">
            <button type="button" class="tl-poster-confirm-cancel" @click="cancelPosterGeneration">取消</button>
            <button type="button" class="tl-poster-confirm-ok" @click="confirmPosterGeneration">确认并生成</button>
          </div>
        </div>
      </div>
    </transition>

    <!-- 生成专属海报：内嵌海报 Skill 浮层；agentInput 已预填这张贺卡的信息 -->
    <transition name="tl-poster-fade">
      <div
        v-if="posterOpen"
        class="tl-poster-mask"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tl-poster-title"
        @click.self="closePosterDialog"
      >
        <div class="tl-poster-dialog">
          <div class="tl-poster-head">
            <div class="tl-poster-heading">
              <strong id="tl-poster-title">生成专属海报</strong>
              <span>用圣诞贺卡海报 Skill 把这张贺卡做成可分享的 3:4 海报</span>
            </div>
            <button type="button" class="tl-poster-close" title="关闭海报生成器" aria-label="关闭海报生成器" @click="closePosterDialog">×</button>
          </div>
          <div class="tl-poster-stage">
            <iframe
              v-if="posterUrl"
              class="tl-poster-frame"
              :src="posterUrl"
              title="圣诞贺卡海报生成"
              allow="clipboard-write; autoplay; fullscreen"
              @load="handlePosterFrameLoad"
            ></iframe>
            <div v-if="!posterFrameReady" class="tl-poster-loading" role="status" aria-live="polite">
              <span class="tl-poster-spinner" aria-hidden="true"></span>
              <strong>正在准备海报生成器…</strong>
              <span>正在载入这张贺卡的素材与版式，请稍候</span>
            </div>
          </div>
        </div>
      </div>
    </transition>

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
        /* viewer.html 独立作品页：隐藏会压在画布上的风格切换 */
        isStandaloneViewer: false,
        /* 移动端「贺卡寄语」浮窗开关；PC 端内容常驻左栏，不依赖该状态 */
        cardNoteOpen: false,
        /* 生成专属海报：内嵌海报 Skill，agentInput 预填当前贺卡信息 */
        posterOpen: false,
        posterConfirmOpen: false,
        posterUrl: "",
        posterBusy: false,
        posterFrameReady: false,
        /* 作者修改贺卡文案：标题 / 抬头 / 经文 / 索引 / 署名 */
        editOpen: false,
        editSaving: false,
        editError: '',
        editMessage: '',
        editForm: {
          title: '',
          to: '',
          from: '',
          greeting: '',
          scriptureText: '',
          scriptureRef: ''
        },
        /* 作品访问控制：接收人手机号 / 解锁时间 / 拆开密码（只存哈希） */
        accessOpen: false,
        accessSaving: false,
        accessFormError: "",
        accessSaveMessage: "",
        accessForm: {
          phone: "",
          unlockAtText: "",
          password: "",
          clearPassword: false
        },
        accessConfig: {
          recipientPhone: "",
          unlockAt: 0,
          passwordHash: ""
        },
        accessNow: Date.now(),
        accessUnlocked: false,
        accessAuthorConfirmed: false,
        accessPasswordInput: "",
        accessPasswordError: "",
        /* 页眉分享动作的轻提示 */
        cardShareHint: "",
        /* 当前登录账号（用于接收人手机号比对；不展示完整号码） */
        accessCurrentAccount: "",
        /* 多来源账号候选：避免 userInfo / account 过期或字段不一致导致误判 */
        accessCurrentAccounts: [],
        /* 服务端 getLoginInfo 返回的 folderName；优先于可能过期的 localStorage */
        accessUserFolderName: "",
        accessFolderVerified: false,
        accountData: {
          /* 默认示例：一张真实的圣诞贺卡，仅在没有数据时展示 */
          title: '马槽边的平安',
          /* 画布设计尺寸：默认竖版 3:4，预览窗口按该宽高比等比缩放显示 */
          width: 1080,
          height: 1440,
          description: '给妈妈 · 平安夜的一封短信',
          /* 贺卡寄语面板读取：收件人 / 寄件人 / 寄语 */
          to: '妈妈',
          from: '阿哲',
          /* 2 秒开场与经句块展示的经句出处与原文；真实结果由生成 JSON 提供 */
          scriptureRef: '路加福音 2:11',
          scriptureText: '因今天在大卫的城里，为你们生了救主，就是主基督。',
          greeting: '妈，今年不能回家陪你过平安夜。想告诉你：两千年前的那个夜里，有一个婴孩被放在马槽里，神就是这样靠近我们的。愿这一夜，你心里也有那份不被环境拿走的平安。',
          highlights: ['马槽', '大喜的信息', '以马内利'],
          /* 静态占位卡：深墨蓝夜底 + 一颗星 + 马槽剪影 + 标题 / 收件人 / 经句。
             文字与版式用纯 HTML/CSS，渐变、星与剪影用一块 canvas 画（无外部资源）；
             canvas 有内容后宿主的首帧检测才会放行开场，不会一直卡在加载遮罩。
             晨光主题由 html[data-ml-theme='chapel'] 反相画布，文字色在这里同步适配。
             注意：这里不能出现字面量脚本闭合标签，含脚本的部分按需拆开拼接。 */
          code: [
            "<!DOCTYPE html>",
            "<html lang='zh-CN'>",
            "<head>",
            "<meta charset='UTF-8'>",
            "<meta name='viewport' content='width=device-width,initial-scale=1'>",
            "<title>马槽边的平安</title>",
            "<style>",
            "*{box-sizing:border-box}",
            "html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#060b16}",
            "body{font-family:'Songti SC','Noto Serif SC',Georgia,serif}",
            "#bg{position:fixed;inset:0;width:100%;height:100%;display:block}",
            "#card{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 8%;text-align:center;color:#f3e7cf}",
            "#frame{position:absolute;inset:4.2%;z-index:2;border:1px solid rgba(214,178,116,.42)}",
            "#frame::after{content:'';position:absolute;inset:8px;border:1px solid rgba(243,231,207,.12)}",
            ".kicker{position:relative;margin:0;font-family:ui-monospace,Menlo,monospace;font-size:13px;letter-spacing:.42em;color:#c9a46a}",
            "h1{position:relative;margin:26px 0 0;font-size:58px;font-weight:600;letter-spacing:.14em}",
            ".to{margin:18px 0 0;font-family:ui-monospace,Menlo,monospace;font-size:15px;letter-spacing:.22em;color:#9d8f7a}",
            ".verse{position:relative;margin:44px 0 0;max-width:80%;font-size:24px;line-height:2;color:#e8dcc4}",
            ".ref{margin:14px 0 0;font-size:16px;letter-spacing:.16em;color:#c9a46a}",
            ".sign{margin:52px 0 0;font-size:15px;letter-spacing:.2em;color:#b9a98e}",
            "html[data-ml-theme='chapel'] #card{color:#1e1b18}",
            "html[data-ml-theme='chapel'] .kicker,html[data-ml-theme='chapel'] .ref{color:#8a6a2f}",
            "html[data-ml-theme='chapel'] .to{color:#6b5c48}",
            "html[data-ml-theme='chapel'] .verse{color:#3b3328}",
            "html[data-ml-theme='chapel'] .sign{color:#241d14}",
            "html[data-ml-theme='chapel'] #frame{border-color:rgba(120,86,36,.38)}",
            "</style>",
            "</head>",
            "<body>",
            "<canvas id='bg' width='1080' height='1440' aria-hidden='true'></canvas>",
            "<div id='frame'></div>",
            "<div id='card'>",
            "<p class='kicker'>CHRISTMAS · 平安夜</p>",
            "<h1>马槽边的平安</h1>",
            "<p class='to'>TO 妈妈 · FROM 阿哲</p>",
            "<p class='verse'>因今天在大卫的城里，<br>为你们生了救主，就是主基督。</p>",
            "<p class='ref'>路加福音 2:11</p>",
            "<p class='sign'>—— 阿哲</p>",
            "</div>",
            "<scr" + "ipt>",
            "(function(){",
            "var c=document.getElementById('bg'),x=c.getContext('2d'),W=1080,H=1440;",
            "var g=x.createLinearGradient(0,0,W*0.45,H);",
            "g.addColorStop(0,'#0e1c33');g.addColorStop(0.55,'#0a1526');g.addColorStop(1,'#050a14');",
            "x.fillStyle=g;x.fillRect(0,0,W,H);",
            "for(var i=0;i<70;i+=1){",
            "var sx=Math.random()*W,sy=Math.random()*H*0.72,r=Math.random()*1.7+0.4;",
            "x.globalAlpha=Math.random()*0.5+0.15;x.fillStyle='#e8dcc4';",
            "x.beginPath();x.arc(sx,sy,r,0,6.2832);x.fill();",
            "}",
            "x.globalAlpha=1;",
            "var halo=x.createRadialGradient(W/2,H*0.25,0,W/2,H*0.25,W*0.44);",
            "halo.addColorStop(0,'rgba(232,196,130,0.24)');halo.addColorStop(1,'rgba(232,196,130,0)');",
            "x.fillStyle=halo;x.fillRect(0,0,W,H*0.7);",
            "var cx=W/2,cy=H*0.25,sr=46;",
            "x.fillStyle='#f2d79f';x.beginPath();",
            "x.moveTo(cx,cy-sr);x.quadraticCurveTo(cx+6,cy-6,cx+sr,cy);",
            "x.quadraticCurveTo(cx+6,cy+6,cx,cy+sr);",
            "x.quadraticCurveTo(cx-6,cy+6,cx-sr,cy);",
            "x.quadraticCurveTo(cx-6,cy-6,cx,cy-sr);",
            "x.closePath();x.fill();",
            "x.fillStyle='#04070d';",
            "x.beginPath();x.moveTo(W*0.24,H*0.855);x.lineTo(W*0.5,H*0.73);x.lineTo(W*0.76,H*0.855);x.closePath();x.fill();",
            "x.fillRect(W*0.3,H*0.855,W*0.4,44);",
            "x.fillRect(W*0.34,H*0.895,W*0.055,62);",
            "x.fillRect(W*0.6,H*0.895,W*0.055,62);",
            "x.strokeStyle='rgba(232,196,130,0.32)';x.lineWidth=2;",
            "x.beginPath();x.moveTo(W*0.18,H*0.955);x.lineTo(W*0.82,H*0.955);x.stroke();",
            "})();",
            "</scr" + "ipt>",
            "</body>",
            "</html>"
          ].join("\n")
        },

        /* ---------- 真机配音诊断（?diag=1 或长按标题开启） ---------- */
        diagOpen: false,
        diagCopied: false,
        diagLongPressTimer: null,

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
        playerAudioTime: 0,
        playerAudioPaused: false,
        playerAudioDuration: 0,
        playerTime: 0,
        playerTotal: 0,
        /* 2 秒开场卡期间不显示宿主中央播放键 */
        introActive: false,
        seeking: false,
        /* 拖动进度条前是否正在播放；松手后按这个状态决定是否续播 */
        seekWasPlaying: false,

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
          syncLabel: '同步配音&字幕',
          savingSubtitles: false,
          timelineAudioReady: false,
          timelineAudioResolved: false,
          timelineAudioMode: '',
          audioDebug: null,
          audioError: null,
          audioEvent: null,
          /* 移动端自动播放被系统拦截，等待用户点画布上的「开启配音声音」 */
          audioBlocked: false,
          audioPackageSaved: false,
          audioPackageName: '',
          audioPackageCount: 0,
          music: { name: '', size: 0, mime: '', duration: 0 },
          musicEnabled: true,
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

        /* ---------- 停顿校对：按句末标点、语速与章节切换重排句间气口 ---------- */
        proofreadBusy: false,
        narrationRhythm: {
          applied: false,
          gaps: {},
          /* 旧页面只能读单一 gap，这里存一份校对后的平均值 */
          averageGap: 0.2,
          chapterGap: 0.5,
          appliedAt: 0,
          toastVisible: false,
          toastTitle: '',
          toastBody: '',
          toastMeta: '',
          toastMini: ''
        },

        /* 初始化配音后的时间轴自动校对结果（只做诊断与提示，不影响播放） */
        timelineAudit: {
          pass: false,
          at: 0,
          cues: 0,
          missing: 0,
          ack: 0,
          ackVersion: 0,
          total: 0,
          playerTotal: 0,
          totalDrift: 0,
          lag: null
        },

        /* ---------- 画布风格：codex = 圣夜·深墨蓝（默认），chapel = 晨光·纸白现代 ---------- */
        canvasTheme: 'codex',
        styleMenuOpen: false,
        controlsVisible: false,
        shellReady: false,
        /* 样式确认后播放入场动画；只作用约 0.6s，不影响后续弹窗定位 */
        shellReveal: false,
        /* 样式确认前先显示内联样式的加载底；正常设备上 400ms 内就会揭示，不会闪 */
        shellSplashVisible: false
      };
    },

    computed: {
      /** 安全启动层：只用内联样式，保证 reviewer 的 scoped CSS 未就绪时也能正确显示 */
      shellSplashStyle() {
        return {
          position: 'fixed',
          top: '0px',
          right: '0px',
          bottom: '0px',
          left: '0px',
          /* 低于 gift/viewer 页的 loading 层（z-index:20）：加载动画还盖着时看不到这层 */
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
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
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

      /** 只有作者账号预览（同 folderName 且已登录）才显示「生成专属海报」入口 */
      canGeneratePoster() {
        /* 作者身份一旦确认就保持可见：附件加载期间 subtitlePermission 会短暂回到 checking */
        return !!this.accessAuthor;
      },

      /** 作品作者本人：可以配置权限，也可以直接查看内容 */
      accessAuthor() {
        return !!this.accessAuthorConfirmed || !!this.dub && this.dub.subtitlePermission === 'allowed';
      },

      /** 规范化后的访问配置（从 accountData.access 读取，缺省为空） */
      accessSettings() {
        const raw = this.accessConfig || {};
        const phone = String(raw.recipientPhone || '');
        const hash = String(raw.passwordHash || '');
        return {
          recipientPhone: phone,
          unlockAt: Number(raw.unlockAt) || 0,
          passwordHash: hash,
          hasPassword: !!hash,
          maskedPhone: this.maskAccessPhone(phone)
        };
      },

      /** 是否启用了任一访问限制 */
      accessEnabled() {
        const config = this.accessSettings;
        return !!(config.recipientPhone || config.unlockAt > 0 || config.passwordHash);
      },

      /** 当前登录账号是否就是接收人手机号（account / phone / mobile 全部参与比对） */
      accessRecipientMatch() {
        const target = this.accessSettings.recipientPhone;
        if (!target) return true;
        const accounts = (this.accessCurrentAccounts && this.accessCurrentAccounts.length)
          ? this.accessCurrentAccounts
          : [this.normalizeAccessPhone(this.accessCurrentAccount)].filter(Boolean);
        return accounts.indexOf(target) !== -1;
      },

      /** 只有校验通过、属于接收人且已到时间，才允许查看 */
      accessBlockReason() {
        if (this.accessAuthor) return '';
        if (!this.accessEnabled) return '';
        /* 作者权限查询期间先显示「确认中」；一旦放行过，后续附件加载把权限临时置为 checking 时不再回退 */
        if (
          this.dub &&
          this.dub.subtitlePermission === 'checking' &&
          !this._accessGranted
        ) {
          return 'checking';
        }
        if (!this.accessRecipientMatch) return 'recipient';
        if (this.accessSettings.unlockAt > this.accessNow) return 'time';
        if (this.accessSettings.passwordHash && !this.accessUnlocked) return 'password';
        return '';
      },

      accessAllowed() {
        return !this.accessBlockReason;
      },

      accessCurrentAccountLabel() {
        const current = this.normalizeAccessPhone(this.accessCurrentAccount);
        if (!current) return '未登录';
        return this.maskAccessPhone(current);
      },

      accessCountdown() {
        const total = Math.max(0, this.accessSettings.unlockAt - this.accessNow);
        const pad = (value) => String(value).padStart(2, '0');
        return {
          days: pad(Math.floor(total / 86400000)),
          hours: pad(Math.floor((total % 86400000) / 3600000)),
          minutes: pad(Math.floor((total % 3600000) / 60000)),
          seconds: pad(Math.floor((total % 60000) / 1000))
        };
      },

      accessUnlockLabel() {
        const stamp = this.accessSettings.unlockAt;
        if (!stamp) return '';
        const date = new Date(stamp);
        const pad = (value) => String(value).padStart(2, '0');
        return (
          date.getFullYear() + '年' +
          (date.getMonth() + 1) + '月' +
          date.getDate() + '日 ' +
          pad(date.getHours()) + ':' + pad(date.getMinutes())
        );
      },

      accessGateTitle() {
        const reason = this.accessBlockReason;
        if (reason === 'time') return '还没到拆开的时候';
        if (reason === 'password') return '这张贺卡已加锁';
        if (reason === 'recipient') return '这张贺卡不是写给当前账号的';
        if (reason === 'checking') return '正在确认这张贺卡的查看权限';
        return '这张贺卡暂时无法查看';
      },

      accessGateMessage() {
        const reason = this.accessBlockReason;
        if (reason === 'time') {
          return '这张贺卡将在 ' + this.accessUnlockLabel + ' 解锁；现在先留一点期待。';
        }
        if (reason === 'password') {
          return '输入作者设置的拆开密码，才能查看贺卡寄语和动画。';
        }
        if (reason === 'recipient') {
          return '这张贺卡只写给 ' + this.accessSettings.maskedPhone + ' 的收件人。请用接收人手机号登录后再打开。';
        }
        if (reason === 'checking') {
          return '正在确认当前账号是否被允许查看这张贺卡…';
        }
        return '当前账号暂时不能查看这张贺卡。';
      },

      accessConfiguredCount() {
        const config = this.accessSettings;
        return (
          (config.recipientPhone ? 1 : 0) +
          (config.unlockAt ? 1 : 0) +
          (config.passwordHash ? 1 : 0)
        );
      },

      /** 播放进度百分比（外部控制条用） */
      playerPercent() {
        if (!this.playerTotal) return 0;
        const percent = (this.playerTime / this.playerTotal) * 100;
        return Math.min(100, Math.max(0, percent));
      },

      /** 当前最上层模态框：用于 Esc / 焦点归还与初始聚焦 */
      activeModalKey() {
        if (this.errorDialogVisible) return 'error';
        if (this.posterOpen) return 'poster';
        if (this.posterConfirmOpen) return 'posterConfirm';
        if (this.editOpen) return 'edit';
        if (this.accessOpen) return 'access';
        if (this.autoDubPromptVisible) return 'autoDub';
        if (this.cardNoteOpen) return 'cardNote';
        if (this.diagOpen) return 'diag';
        return '';
      },

      /**
       * 移动端暂停态的中央播放按钮：暂停即显示（开场卡与加载阶段除外），播到结尾当作重播。
       * iframe 里已经自带中央播放键（暂停即显示），只有宿主音轨模式（微信 / iOS）
       * 会把它藏起来 —— 那种情况才由这里的宿主按钮兜底，避免两个按钮叠在一起。
       */
      showCenterPlay() {
        if (this.dub.timelineAudioMode !== 'host') return false;
        if (!this.iframeReady || !this.sceneReady || this.sourceFallbackFailed) return false;
        if (this.isRecording || this.recordingBusy) return false;
        if (this.introActive) return false;
        return !this.playerPlaying;
      },

      /** 贺卡收件人：缺失时一律空串，避免模板里出现 undefined */
      cardTo() {
        return String((this.accountData && this.accountData.to) || '').trim();
      },

      /** 贺卡寄件人：缺失时一律空串 */
      cardFrom() {
        return String((this.accountData && this.accountData.from) || '').trim();
      },

      /** 贺卡寄语：缺失时一律空串 */
      cardGreeting() {
        return String((this.accountData && this.accountData.greeting) || '').trim();
      },

      /** 真实移动设备才用「贺卡寄语」按钮 / 抽屉；桌面微信 / PC 窄窗口仍直接展示卡片 */
      isMobileDevice() {
        try {
          const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
          if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
          return /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
        } catch (error) {
          return false;
        }
      },

      /** 只要收件人 / 寄件人 / 寄语有一个，就展示「贺卡寄语」面板 */
      hasCardNote() {
        if (!this.accessAllowed) return false;
        return !!(this.cardGreeting || this.cardTo || this.cardFrom);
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

      /* 画布方向：横版（宽 ≥ 高）单列展示，竖版两列展示 */
      canvasOrientation() {
        const size = this.designSize;
        if (!size) return '';
        return size.width >= size.height ? 'landscape' : 'portrait';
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

      /**
       * iframe 外工具条（风格切换 + 校对）贴到画布卡 / 控制条下方，
       * 而不是漂在舞台最底部；舞台有额外留白时按画布居中后的空隙换算。
       */
      canvasToolsStyle() {
        const size = this.designSize;
        const stageHeight = Number(this.canvasStageHeight) || 0;
        const frameHeight = size ? size.height * this.canvasScale : 0;
        const reserve = Number(this.canvasBarReserve) || 0;
        const spare = stageHeight - frameHeight - reserve;
        /* 44 ≈ 工具条高度 34 + 与画布 / 控制条的 10px 气口 */
        const gap = Math.max(8, Math.round(spare / 2 - 44));
        return { bottom: gap + 'px' };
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

      /**
       * 2 秒开场：经句出处 + 经句原文 + 收件人 / 寄件人。
       * appCode 在挂载结果查看器前把同一份信息写入 window.__ML_INTRO_META__；
       * 存档 / 分享页没有 appCode，退回到 accountData 里的同名字段。
       * 老结果没有这两个字段时，用标题 + description 兜底，开场仍然成立。
       * to / from / greeting 缺失时一律空串，开场与寄语面板据此决定是否绘制。
       */
      introMeta() {
        const raw = (typeof window !== 'undefined' && window.__ML_INTRO_META__) || {};
        const data = this.accountData || {};
        const text = (value, fallback) => {
          const str = value === undefined || value === null ? '' : String(value).trim();
          return str || fallback;
        };
        const scriptureRef = text(raw.scriptureRef, text(data.scriptureRef, ''));
        const scriptureText = text(raw.scriptureText, text(data.scriptureText, ''));
        return {
          scriptureRef: scriptureRef,
          scriptureText: scriptureText || text(data.description, text(data.title, '圣诞贺卡')),
          title: text(data.title, '圣诞贺卡'),
          description: text(data.description, ''),
          /* 贺卡寄语字段：开场只画「TO … · FROM …」，greeting 太长不进画面 */
          to: text(raw.to, text(data.to, '')),
          from: text(raw.from, text(data.from, '')),
          greeting: text(raw.greeting, text(data.greeting, '')),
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
        /* 生成协议里的 code 可能是「一行 HTML 一个元素」的字符串数组；
           分享页 / viewer.html 原样传入时必须先拼成字符串，否则 iframe 会拿到
           逗号分隔的数组文本，既执行不了脚本也解析不到 ml-script。 */
        const raw = Array.isArray(this.accountData.code)
          ? this.accountData.code.join('\n')
          : String(this.accountData.code);
        /* 老生成代码的播放时钟会快进（stamp0 只在首帧赋值、之后每帧重复累加，1 秒真实时间约推进 28 秒），
           viewer 路径不经过 appCode 的修复，必须在注入前补一行 stamp0 = stamp 改成逐帧增量；
           否则动画几秒就跑完、画面闪烁、宿主追着快进的 T 把配音向前 seek，听起来就是「声音被压缩、字幕不同步」。 */
        let repaired = 0;
        const code = raw.replace(
          /((?:var|let)\s+t\s*=\s*baseTime\s*\+\s*\(\s*stamp\s*-\s*stamp0\s*\)\s*\/\s*1000\s*;)(?!\s*stamp0\s*=\s*stamp\s*;)/g,
          function (match) {
            repaired += 1;
            return match + '\nstamp0 = stamp;';
          }
        );
        this._hostClockRepaired = repaired;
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
       * 是否有可加载的作品内容（accountData.code 是否已经到达）。
       * 首次渲染 / 流式解析时可能先有标题与寄语、code 还没写入：
       * 此时 iframe 是空的，如果照常启动「脚本能否执行」探测，三种加载方式
       * 都会因为「什么都没有」而失败，最后误报一条「当前浏览器无法执行预览脚本」。
       * 所有兜底探测与 iframe load 处理都先过这个开关，等内容到达后由
       * codeBase64Url 的 watcher 重新排程。
       */
      hasPreviewSource() {
        return !!this.injectedHtml;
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
        if (this.sourceFallbackFailed) return '这张贺卡暂时打不开';
        if (!this.iframeReady) return '正在展开贺卡…';
        if (!this.sceneReady) {
          if (this.sceneLoadTimedOut) return '画面还没有亮起来';
          return this.sceneLoadSlow ? '灯亮得慢了一点…' : '正在点亮画面…';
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
        if (!this.hasPreviewSource) {
          return '贺卡内容到了，画面会自动亮起来。';
        }
        if (this.sourceFallbackFailed) {
          return '这张贺卡暂时打不开；换一个浏览器或刷新后再试。';
        }
        if (this.sceneLoadTimedOut) {
          return this.pageErrors.length ?
            '画面还没亮起来；点右上角「异常」可以看看原因。' :
            '这张贺卡准备得久了一点，请稍候；也可以刷新后再试。';
        }
        if (this.sceneLoadSlow) return '灯还在亮起来，请稍候…';
        return '正在把画面点亮…';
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

      /** 右下角「校对」按钮是否可用 */
      proofreadDisabled() {
        return !this.iframeReady ||
          this.sourceFallbackFailed ||
          this.proofreadBusy ||
          this.dub.busy ||
          this.isRecording ||
          this.recordingBusy ||
          this.scriptCues.length < 2;
      },

      proofreadButtonLabel() {
        if (this.proofreadBusy) return '校对中…';
        return this.narrationRhythm.applied ? '已校对' : '校对';
      },

      proofreadButtonTitle() {
        if (this.proofreadBusy) return '正在按配音实测时长校对句间停顿…';
        if (this.dub.busy) return '配音生成中，完成后可校对停顿';
        if (this.isRecording || this.recordingBusy) return '录制中暂不可校对停顿';
        if (!this.iframeReady) return '画面还在亮起来，暂不可校对';
        if (this.sourceFallbackFailed) return '这张贺卡暂时打不开';
        if (this.scriptCues.length < 2) return '至少需要两句字幕才能校对停顿';
        if (this.narrationRhythm.applied) return '已校对停顿，点击可按最新配音重新校对';
        if (!this.dubDoneCount) return '一键校对停顿：当前没有配音，将按字幕时长估算句间气口';
        return '一键校对配音停顿：按句末标点和语速，让句间气口更自然';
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
            pendingCount: pendingAudio,
            musicName: (this.dub.music && this.dub.music.name) || '',
            musicEnabled: !!this.dub.musicEnabled,
          };
      },

      /**
       * 真机配音诊断快照：把桥接回传的三个关键字段摊平成可直接读的行。
       * iOS 上「动画在播、配音没声」只可能是这几类，读这几行就能分辨：
       *   err=decode-failed  → 44 段 MP3 解码失败，播的是全零静音音轨
       *   err=play-rejected  → <audio>.play() 被拦，evt.errorCode=4 说明 blob 读不出来
       *   ctxState=suspended → AudioContext 没被手势解锁（WebAudio 路径）
       *   全部正常仍无声     → 硬件 / 音频会话层（当前已排除）
       */
      narrationIosRuntime() {
        try {
          const raw = navigator.userAgent || '';
          return /iPhone|iPad|iPod/i.test(raw) ||
            (/Macintosh/i.test(raw) && (navigator.maxTouchPoints || 0) > 1);
        } catch (error) {
          return false;
        }
      },

      narrationWechatRuntime() {
        try {
          return /MicroMessenger/i.test(navigator.userAgent || '');
        } catch (error) {
          return false;
        }
      },

      /** 微信 / iOS 都走宿主 <audio> 单轨，不再在 opaque iframe 里出声。 */
      narrationHostAudioRuntime() {
        return this.narrationIosRuntime || this.narrationWechatRuntime;
      },

      diagLines() {
        const err = this.dub.audioError || null;
        const debug = this.dub.audioDebug || null;
        const evt = this.dub.audioEvent || null;
        const ua = (() => {
          try {
            const raw = navigator.userAgent || '';
            const wechat = /MicroMessenger/i.test(raw);
            const ios = /iPhone|iPad|iPod/i.test(raw) ||
              (/Macintosh/i.test(raw) && (navigator.maxTouchPoints || 0) > 1);
            return (ios ? 'iOS' : 'other') + (wechat ? '/WeChat' : '');
          } catch (error) {
            return 'unknown';
          }
        })();
        const lines = [
          'ua=' + ua + ' tpl=' + (this.$options.name || 'reviewer'),
          'mode=' + (this.dub.timelineAudioMode || '-') +
            ' ready=' + (this.dub.timelineAudioReady ? '1' : '0') +
            ' acked=' + (this.dub.acked ? '1' : '0') +
            ' cues=' + this.scriptCues.length +
            ' audio=' + this.dubDoneCount,
          'load=' + (this.dub.dataLoadState || 'idle') +
            ' busy=' + (this._attachmentLoading ? '1' : '0') +
            ' pending=' + (this._attachmentPendingLoad ? '1' : '0') +
            ' checked=' + (this._attachmentChecked ? '1' : '0') +
            ' frame=' + (this.iframeReady ? '1' : '0') +
            ' scene=' + (this.sceneReady ? '1' : '0') +
            ' perm=' + (this.dub.subtitlePermission || '-') +
            ' msg=' + String(this.dub.dataLoadMessage || '-').slice(0, 80) +
            ' att=' + (this.dub.audioPackageName || '-'),
          'ctxState=' + ((debug && debug.ctxState) || '-') +
            ' started=' + (debug && debug.started ? '1' : '0') +
            ' source=' + (debug && debug.sourceStarted ? '1' : '0') +
            ' sec=' + ((debug && debug.audioSeconds) || 0) +
            ' peak=' + ((debug && debug.pcmPeak !== undefined) ? debug.pcmPeak : '-') +
            ' rms=' + ((debug && debug.pcmRms !== undefined) ? debug.pcmRms : '-') +
            ' dec=' + ((debug && debug.decodeFailures) || 0),
          'host=' + (this._hostTimelineAudio ? '1' : '0') +
            ' paused=' + (this._hostTimelineAudio ? (this._hostTimelineAudio.paused ? '1' : '0') : '-') +
            ' t=' + (this._hostTimelineAudio ? (Math.round((this._hostTimelineAudio.currentTime || 0) * 10) / 10) : '-') +
            ' err=' + (this._hostTimelineAudio && this._hostTimelineAudio.error ? this._hostTimelineAudio.error.code : 0) +
            ' pe=' + (this._hostPlayError || '-') +
            ' rep=' + (this._hostClockRepaired || 0) +
            ' seek=' + (this._hostSeekCount || 0),
          'blocked=' + (this.dub.audioBlocked ? '1' : '0') +
            ' err=' + (err ? (err.kind || '-') : '-') +
            (err && err.detail ? ' (' + String(err.detail).slice(0, 80) + ')' : ''),
          'evt=' + (evt ? (evt.event || '-') : '-') +
            ' errorCode=' + (evt && evt.errorCode ? evt.errorCode : 0) +
            ' readyState=' + (evt && evt.readyState !== undefined ? evt.readyState : '-'),
          'player=' + (this.playerPlaying ? 'play' : 'pause') +
            ' t=' + (Math.round((this.playerTime || 0) * 10) / 10) +
            ' total=' + (Math.round((this.playerTotal || 0) * 10) / 10)
        ];
        return lines;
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
      /* 换了动画就重新解析字幕，旧配音作废 */
      'accountData.code'() {
        this.syncScript();
      },

      /* 权限设置保存 / 外部更新后，重新读取接收人、时间与密码 */
      accountData: {
        deep: true,
        handler() {
          this.syncAccessConfigFromData();
        }
      },

      /* 配音&字幕浮窗：固定在第二列按钮下方，右缘 / 宽度对齐控件，底边对齐画布 */
      'dub.open'(open) {
        if (!open) return;
        this.$nextTick(() => {
          this.positionDubPanel();
          setTimeout(() => this.positionDubPanel(), 80);
        });
      },

      /* 从「确认中 / 未到时间 / 未输入密码」变为可查看时，再启动画布与配音加载 */
      accessBlockReason(value) {
        if (!value && this._accessWasBlocked) this.onAccessGranted();
        this._accessWasBlocked = !!value;
      },

      /* 锁卡期间彻底停掉预览兜底与异常弹窗，避免隐藏 iframe 后还报「无法执行预览脚本」 */
      accessAllowed(value) {
        if (value) return;
        this.clearSourceFallbackCheck();
        this.sourceFallbackFailed = false;
        this.clearSceneLoadingTimers();
        this.iframeReady = false;
        this.sceneReady = false;
        this.resetPageErrors();
      },

      iframeReady(ready) {
        if (!ready) return;
        if (this._narrationPending || (this.dubDoneCount && !this.dub.acked)) {
          this.queueNarration();
        }
      },

      /* 旋屏 / 改窗口会改变缩放比，叠层按钮需要重新按 1/scale 放大 */
      canvasScale() {
        this.$nextTick(() => this.postViewportScale());
      },

      /* 时间轴总长变化时收敛当前时间，避免 playerTime > playerTotal 让进度条越界 */
      playerTotal(total) {
        const value = Number(total) || 0;
        if (value > 0 && Number(this.playerTime) > value) {
          this.playerTime = value;
        }
      },

      headerState() {
        this.scheduleHeaderState();
      },

      dubPanelState() {
        this.scheduleDubPanelState();
      },

      /* 权限晚到时补一次自动保存：一键配音可能早于附件权限查询完成 */
      'dub.subtitlePermission'(value) {
        if (value === 'allowed') this.accessAuthorConfirmed = true;
        if (value === 'allowed' && this._autoSaveRequested && !this.dub.busy) {
          this.scheduleNarrationAutoSaveRetry(120);
        }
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
      },

      activeModalKey(next) {
        if (!next) {
          this.restoreModalFocus();
          return;
        }
        this.$nextTick(() => this.focusActiveModal(next));
      },

   },

    created() {
      try {
        this.isStandaloneViewer = !!(window.__VIEWER__ && window.__VIEWER__.dataId);
      } catch (error) {
        this.isStandaloneViewer = false;
      }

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
      this.recordingAutoStopTimer = 0;
      /* 真机配音诊断：?diag=1（或 ?diag）直接展开；不带参数时长按标题也能开 */
      try {
        const search = typeof location !== 'undefined' ? String(location.search || '') : '';
        if (/[?&]diag(?:=[^&]*)?(&|$)/.test(search) && !/[?&]diag=(?:0|false|off)(&|$)/.test(search)) {
          this.diagOpen = true;
        }
      } catch (error) {
        /* 忽略 */
      }

      this.headerTask = null;
      this.headerPanelId = '';
      this._headerMittHandler = null;
      this._headerStateTimer = null;
      this.dubPanelTask = null;
      this.dubPanelId = '';
      this._dubPanelMittHandler = null;
      this._dubPanelStateTimer = null;

      /* 一键配音自动保存：全部句子生成完后只保存一次 */
      this._autoSaveTimer = null;
      this._autoSaveWatchdogTimer = null;
      this._autoSaveInFlight = false;
      this._autoSaveRequested = false;
      this._autoSaveAgain = false;
      this._autoSavePermissionTries = 0;
      this._autoSavePanelTries = 0;
      this._autoSaveErrorNotified = false;
      /* iframe 未就绪时缓存 narration 投递 */
      this._narrationPending = false;
      this._attachmentScheduleTimer = null;
      this._attachmentPendingLoad = false;
      this._attachmentLoadSeq = 0;

      /* 画布风格沿用上次选择；读不到就默认「圣夜」 */
      this._canvasThemeSaved = false;
      try {
        const savedTheme = localStorage.getItem('ml-canvas-theme');
        if (savedTheme === 'chapel' || savedTheme === 'codex') {
          this.canvasTheme = savedTheme;
          this._canvasThemeSaved = true;
        }
      } catch (error) {
        /* 忽略隐私模式 / 存储被禁用 */
      }

      /* 访问控制：先读 accountData.access，再决定是否解析字幕 / 启动倒计时 */
      this._accessGranted = false;
      this._accessWasBlocked = false;
      this._accessCloseTimer = null;
      this._accessSessionPending = false;
      this._accessSessionSeq = 0;
      this._subtitlePermissionSeq = 0;
      this._cleanupAllDone = false;
      this._modalReturnFocus = null;
      this._shellRevealFallbackTimer = null;
      this._audioMetaInflight = new Map();
      this.syncAccessConfigFromData();
      this._accessWasBlocked = !!this.accessBlockReason;
      if (!this._accessTimer) {
        this._accessTimer = setInterval(() => {
          this.accessNow = Date.now();
          const nextAccounts = this.readAccessAccounts();
          if (nextAccounts.join('|') !== this.accessCurrentAccounts.join('|')) {
            this.accessCurrentAccounts = nextAccounts;
            this.accessCurrentAccount = nextAccounts[0] || '';
            /* 切号后清空本次会话的作者 / 密码放行状态，避免上一账号的权限被沿用 */
            this.accessAuthorConfirmed = false;
            this.accessUnlocked = false;
            this._accessGranted = false;
            this.accessPasswordInput = '';
            this.accessPasswordError = '';
            this.refreshAccessSession();
            this.loadSubtitlePermission();
          }
        }, 1000);
      }

      this.syncScript();
    },

    mounted() {
      /* 首屏防闪烁：根节点先 visibility:hidden（内联样式，CSS 未就绪也生效），
         等评审器自己的 scoped 样式真正命中后再显示，避免慢设备 / 微信 WebView 上
         出现一瞬「无样式」的白屏。样式未就绪期间只显示内联样式的安全启动层，
         绝不再用定时器把无样式正文放出来。 */
      this._shellSplashTimer = setTimeout(() => {
        this._shellSplashTimer = null;
        if (this.shellReady) return;
        const root = (this.$refs && this.$refs.shellRoot) || this.$el;
        if (!root || !this.isShellScopedStyleApplied(root)) this.shellSplashVisible = true;
      }, 400);
      this.revealShellWhenStyled(0);
      /* 安全网：极端情况下样式选择器 / CSS 加载异常也不能永久停在加载底。
         15s 后仍未命中则记录诊断信息并放行正文（正常设备不会走到这里）。 */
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
            diag = { error: String(error && error.message || error) };
          }
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[christmas-card-reviewer] 15s 内未确认 scoped 样式命中，强制放行；请检查样式注入链路。', diag);
          }
          this.finishShellReveal();
        }, 15000);
      }
      window.addEventListener('message', this.handleMessage);
      window.addEventListener('tl-gift-open', this.playShellReveal);
      /* 版本切换 / 新生成后 app 会同步当前作品记录：让权限与第一列头部按钮立即跟着刷新 */
      window.addEventListener('ml-current-record-changed', this.handleCurrentRecordChanged);
      document.addEventListener('click', this.closeStyleMenu);
      window.addEventListener('keydown', this.handleKeydown);
      /* 微信 / iOS 的 <audio>.play() 必须在手势里；播放中任何一次触摸都补一次解锁，
         避免系统中断后只有画面、没有声音。 */
      this._hostAudioGestureHandler = () => {
        if (this.narrationHostAudioRuntime && this.playerPlaying) {
          this.unlockHostTimelineAudio();
        }
      };
      document.addEventListener('pointerdown', this._hostAudioGestureHandler, true);
      document.addEventListener('touchstart', this._hostAudioGestureHandler, true);
      document.addEventListener('click', this._hostAudioGestureHandler, true);
      this.scheduleSourceFallbackCheck();
      this.observeCanvasStage();
      this.loadServiceRate();
      this.refreshAccessSession();
      this.loadSubtitlePermission();
      this.loadMiniMaxConfig();
      this.scheduleLoadNarrationAttachment();
      if (typeof this.ensureSelectPopperStyle === 'function') {
        try {
          this.ensureSelectPopperStyle();
        } catch (error) {
          /* 音色下拉样式注入失败不影响预览 */
        }
      }
      this.mountHeader();
      this.mountDubPanel();
    },

    /* Vue 2 使用 beforeDestroy；Vue 3 使用 beforeUnmount，统一走幂等的 cleanupAll() */
    beforeDestroy() {
      this.cleanupAll();
    },

    beforeUnmount() {
      this.cleanupAll();
    },

    methods: {
      /**
       * 统一销毁清理：幂等、零遗漏。
       * 两套生命周期都会调用；内部标志位、监听器、定时器与异步序号全部在这里收口，
       * 避免新增状态时只清一半。teardown 方法本身保留（也服务于运行中切换），
       * 这里只负责在销毁时按顺序调用并补清剩余资源。
       */
      cleanupAll() {
        if (this._cleanupAllDone) return;
        this._cleanupAllDone = true;

        /* 先让所有在途异步请求失效，防止销毁后回调写回状态 */
        this._accessSessionSeq = Number(this._accessSessionSeq || 0) + 1;
        this._subtitlePermissionSeq = Number(this._subtitlePermissionSeq || 0) + 1;
        this._attachmentLoadSeq = Number(this._attachmentLoadSeq || 0) + 1;
        this._accessSessionPending = false;
        this._attachmentPendingLoad = false;
        this._narrationPending = false;
        this._modalReturnFocus = null;

        const run = (fn, label) => {
          try {
            if (typeof fn === 'function') fn.call(this);
          } catch (error) {
            if (typeof console !== 'undefined' && console.warn) {
              console.warn('[christmas-card-reviewer] cleanup failed:', label || 'anonymous', error);
            }
          }
        };

        run(this.closePosterDialog, 'closePosterDialog');
        run(this.stopRecordingAutoStopWatch, 'stopRecordingAutoStopWatch');
        run(this.teardownCanvasStage, 'teardownCanvasStage');
        run(this.teardownCaptureBridge, 'teardownCaptureBridge');
        run(this.teardownDubbing, 'teardownDubbing');
        run(this.teardownProofread, 'teardownProofread');
        run(this.teardownHeader, 'teardownHeader');
        run(this.teardownDubPanel, 'teardownDubPanel');
        run(this.clearSourceFallbackCheck, 'clearSourceFallbackCheck');

        /* 事件监听：teardownCaptureBridge 已移除一部分，这里做兜底，重复 remove 是安全的 */
        try {
          if (typeof window !== 'undefined') {
            window.removeEventListener('message', this.handleMessage);
            window.removeEventListener('keydown', this.handleKeydown);
            window.removeEventListener('tl-gift-open', this.playShellReveal);
            window.removeEventListener('ml-current-record-changed', this.handleCurrentRecordChanged);
          }
          if (typeof document !== 'undefined') {
            document.removeEventListener('click', this.closeStyleMenu);
            if (this._hostAudioGestureHandler) {
              document.removeEventListener('pointerdown', this._hostAudioGestureHandler, true);
              document.removeEventListener('touchstart', this._hostAudioGestureHandler, true);
              document.removeEventListener('click', this._hostAudioGestureHandler, true);
            }
            if (this.visibilityHandler) {
              document.removeEventListener('visibilitychange', this.visibilityHandler);
            }
          }
        } catch (error) {
          /* 清理失败不应阻止组件销毁 */
        }
        this._hostAudioGestureHandler = null;
        this.visibilityHandler = null;

        /* 定时器 / 动画帧：逐个清空并置 null，保证重复调用安全 */
        if (this._accessTimer) {
          clearInterval(this._accessTimer);
          this._accessTimer = null;
        }
        if (this.recordingAutoStopTimer) {
          clearInterval(this.recordingAutoStopTimer);
          this.recordingAutoStopTimer = 0;
        }
        const timers = [
          '_shellSplashTimer', '_shellRevealTimer', '_shellRevealFallbackTimer',
          '_shellRevealClassTimer', '_headerStateTimer', '_dubPanelStateTimer',
          '_accessCloseTimer', '_shareHintTimer', '_editCloseTimer',
          '_attachmentScheduleTimer', '_autoProofreadTimer', '_narrationLevelTimer',
          '_timelineAuditTimer', '_proofreadApplyTimer', '_proofreadResumeTimer',
          '_proofreadToastTimer', '_posterReadyTimer', '_posterFallbackTimer',
          '_releaseUrlTimer', '_subtitlePreviewTimer', 'dubRetryTimer',
          'autoDubStartTimer', 'autoDubHideTimer', '_autoSaveTimer',
          '_autoSaveWatchdogTimer', 'statusTimer', 'copyResetTimer',
          'sourceFallbackTimer'
        ];
        timers.forEach((key) => {
          if (this[key]) {
            clearTimeout(this[key]);
            this[key] = null;
          }
        });
        if (this._shellRevealRaf && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this._shellRevealRaf);
          this._shellRevealRaf = null;
        }
        if (this._audioMetaInflight) {
          this._audioMetaInflight.clear();
          this._audioMetaInflight = null;
        }
        this._modalReturnFocus = null;
      },


      /* ---- 配音&字幕浮窗：外链组件挂载与消息桥 ---- */
      positionDubPanel() {
        const host = this.$refs.dubPanelHost;
        const pop = host && host.querySelector && host.querySelector('.tl-dub-pop');
        if (!pop) return;
        const reset = () => {
          pop.dataset.columnDock = '';
          pop.style.position = '';
          pop.style.top = '';
          pop.style.left = '';
          pop.style.right = '';
          pop.style.width = '';
          pop.style.height = '';
          pop.style.bottom = '';
          pop.style.maxHeight = '';
          pop.style.zIndex = '';
        };
        if (typeof window === 'undefined' || window.innerWidth < 1024) {
          reset();
          return;
        }
        const header = (this.$refs.headerHost && this.$refs.headerHost.closest)
          ? this.$refs.headerHost.closest('.tl-stage-header')
          : document.querySelector('.tl-stage-header');
        const canvas = this.$refs.canvasStage;
        if (!header || !canvas) {
          reset();
          return;
        }
        const h = header.getBoundingClientRect();
        const c = canvas.getBoundingClientRect();
        const top = h.bottom + 8;
        /* 浮窗底边跟随第二列，但不越过当前视口；否则列表最后几行会落到屏幕外 */
        const viewportBottom = (typeof window.visualViewport !== 'undefined' && window.visualViewport)
          ? window.visualViewport.offsetTop + window.visualViewport.height
          : window.innerHeight;
        const bottom = Math.min(c.bottom, viewportBottom - 16);
        const height = Math.max(180, Math.round(bottom - top));
        if (height < 180) {
          reset();
          return;
        }
        pop.dataset.columnDock = '1';
        pop.style.position = 'absolute';
        pop.style.top = 'calc(100% + 8px)';
        pop.style.left = '0';
        pop.style.right = '0';
        pop.style.bottom = 'auto';
        pop.style.width = 'auto';
        pop.style.height = height + 'px';
        pop.style.maxHeight = 'none';
        pop.style.zIndex = '46';
      },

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
          console.warn('[jesus-lesson-reviewer] dub panel mount failed:', error);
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
            if (this.dub.open) {
              this.loadMiniMaxVoices(false);
              this.$nextTick(() => this.positionDubPanel());
            }
            this.sendMusicToPanel();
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
            this.dub.hint = '字幕已修改：会自动同步到动画；点「同步配音&字幕」保存到作品记录。改动较大时请重新生成该句配音。';
            this.scheduleDubPanelState();
            this.scheduleSubtitlePreviewSync();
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
            this.applyNarration(!!message.notify, { keepDirty: !!message.keepDirty });
            break;
          case 'save-package-start':
            /* 保存开始后不再补发字幕防抖同步，避免保存期间状态互相覆盖 */
            this.cancelSubtitlePreviewSync();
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
          case 'save-package-error':
            this.handleAutoSavePackageError(message.message);
            break;
          case 'save-package-skip':
            if (this._autoSaveInFlight) this.finishNarrationAutoSave();
            break;
          case 'select-music':
            this.setBackgroundMusicFile(message.file);
            break;
          case 'remove-music':
            this.clearBackgroundMusic();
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
            this.scheduleNarrationLevelRefresh();
            this.dub.hint = '已选择本地录音《' + fileName + '》；已同步到动画，点「同步配音&字幕」保存到作品记录。';
            this.queueNarration();
            this.scheduleDubPanelState();
          });
        }).catch((error) => {
          this.dub.pendingCueId = '';
          this.dub.hint = '读取本地录音失败：' + ((error && error.message) || error);
          this.scheduleDubPanelState();
        });
      },

      /* ---------- 背景音乐：本地文件 ≤2MB，随字幕/配音包一起保存 ---------- */
      async setBackgroundMusicFile(file, options) {
        const opts = options || {};
        if (!file) return;
        const maxBytes = 2 * 1024 * 1024;
        const name = String(opts.name || file.name || "background-music").trim();
        const mime = String(file.type || opts.mime || "");
        const isAudio = /^audio\//i.test(mime) || /\.(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(name);
        if (!isAudio) {
          this.dub.hint = "背景音乐需要是音频文件。";
          this.dub.open = true;
          this.scheduleDubPanelState();
          return;
        }
        if (file.size > maxBytes) {
          this.dub.hint = "背景音乐文件不能超过 2MB（当前 " + (file.size / 1024 / 1024).toFixed(2) + "MB）。";
          this.dub.open = true;
          this.scheduleDubPanelState();
          return;
        }
        let duration = 0;
        try {
          const url = URL.createObjectURL(file);
          duration = await this.measureAudioDuration(url);
          URL.revokeObjectURL(url);
        } catch (error) {
          duration = 0;
        }
        let level = null;
        try {
          level = await this.measureAudioLevel(file);
        } catch (error) {
          level = null;
        }
        this._bgmFile = file;
        this._bgmName = name;
        this._bgmMime = mime;
        this._bgmLevel = level;
        this._bgmBuffer = null;
        if (opts.fromHeader) this.dub.open = true;
        this.dub.music = {
          name: name,
          size: Number(file.size) || 0,
          mime: mime,
          duration: Math.max(0, Number(duration) || 0),
          bgmRms: level ? level.activeRms : 0,
          bgmDb: level && isFinite(level.db) ? level.db : null
        };
        this.setupBackgroundMusic();
        this.dub.hint = "已添加背景音乐《" + name + "》，会随字幕与配音一起保存。";
        this.scheduleHeaderState();
        this.scheduleDubPanelState();
        this.sendMusicToPanel();
        this.syncBackgroundMusicToIframe('load');
        this.scheduleNarrationLevelRefresh();
      },

      clearBackgroundMusic() {
        this._bgmFile = null;
        this._bgmName = "";
        this._bgmMime = "";
        this._bgmLevel = null;
        this._bgmMetrics = null;
        this._bgmBuffer = null;
        this._bgmInIframe = false;
        this._iframeBgmVolume = null;
        this.syncBackgroundMusicToIframe('clear');
        if (this._narrationLevelTimer) {
          clearTimeout(this._narrationLevelTimer);
          this._narrationLevelTimer = null;
        }
        this.dub.music = { name: "", size: 0, mime: "", duration: 0 };
        this.destroyBackgroundMusic();
        this.dub.hint = "已移除背景音乐。";
        this.scheduleHeaderState();
        this.scheduleDubPanelState();
        this.sendMusicToPanel();
      },

      setupBackgroundMusic() {
        this.destroyBackgroundMusic();
        if (!this._bgmFile) return;
        try {
          const url = URL.createObjectURL(this._bgmFile);
          this._bgmUrl = url;
          const audio = new Audio(url);
          audio.loop = true;
          /* 先用 1/5 兜底，真正增益在 syncBackgroundMusic 里按双方 RMS 计算 */
          audio.volume = 1 / 5;
          audio.preload = "auto";
          audio.setAttribute("playsinline", "");
          audio.setAttribute("webkit-playsinline", "");
          audio.setAttribute("data-ml-background-music", "1");
          audio.style.cssText = "position:fixed;left:-2px;top:-2px;width:1px;height:1px;opacity:0;pointer-events:none;";
          document.body.appendChild(audio);
          this._bgmAudio = audio;
          /* 桌面 / iOS 都走宿主 WebAudio GainNode：iOS 的 <audio>.volume 是只读的，
             只设 volume 会导致背景音乐按原始满音量播放。 */
          try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) {
              const ctx = new Ctx();
              const source = ctx.createMediaElementSource(audio);
              const gain = ctx.createGain();
              gain.gain.value = 0.2;
              source.connect(gain);
              gain.connect(ctx.destination);
              audio.volume = 1;
              this._hostBgmContext = ctx;
              this._hostBgmSource = source;
              this._hostBgmGain = gain;
            }
          } catch (error) {
            this._hostBgmContext = null;
            this._hostBgmSource = null;
            this._hostBgmGain = null;
          }
          this.syncBackgroundMusic();
        } catch (error) {
          this._bgmAudio = null;
        }
      },

      destroyBackgroundMusic() {
        try { if (this._hostBgmSource) this._hostBgmSource.disconnect(); } catch (error) { /* 忽略 */ }
        try { if (this._hostBgmGain) this._hostBgmGain.disconnect(); } catch (error) { /* 忽略 */ }
        this._hostBgmSource = null;
        this._hostBgmGain = null;
        if (this._hostBgmContext) {
          try { this._hostBgmContext.close(); } catch (error) { /* 忽略 */ }
          this._hostBgmContext = null;
        }
        const audio = this._bgmAudio;
        if (audio) {
          try { audio.pause(); } catch (error) { /* 忽略 */ }
          try { audio.removeAttribute("src"); audio.load(); } catch (error) { /* 忽略 */ }
          try { if (audio.parentNode) audio.parentNode.removeChild(audio); } catch (error) { /* 忽略 */ }
          this._bgmAudio = null;
        }
        if (this._bgmUrl) {
          try { URL.revokeObjectURL(this._bgmUrl); } catch (error) { /* 忽略 */ }
          this._bgmUrl = "";
        }
      },

      unlockBackgroundMusic() {
        const audio = this._bgmAudio;
        if (!audio) return;
        if (this._hostBgmContext && this._hostBgmContext.state === "suspended" &&
          typeof this._hostBgmContext.resume === "function") {
          try {
            const resumeResult = this._hostBgmContext.resume();
            if (resumeResult && typeof resumeResult.catch === "function") resumeResult.catch(() => {});
          } catch (error) { /* 忽略 */ }
        }
        try {
          const p = audio.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        } catch (error) {
          /* 忽略 */
        }
      },

      backgroundMusicGainValue() {
        if (this._hostBgmGain) {
          const value = Number(this._hostBgmGain.gain.value);
          if (isFinite(value)) return Math.max(0, Math.min(1, value));
        }
        if (this._bgmAudio) {
          const value = Number(this._bgmAudio.volume);
          if (isFinite(value)) return Math.max(0, Math.min(1, value));
        }
        return 0.2;
      },

      syncBackgroundMusic() {
        const audio = this._bgmAudio;
        if (!audio) return;
        const narrationAudio = this._hostTimelineAudio;
        const narrationVolume = narrationAudio && isFinite(Number(narrationAudio.volume))
          ? Number(narrationAudio.volume)
          : 1;
        const voiceLevel = this._narrationLevel;
        const bgmLevel = this._bgmLevel;
        const voiceRms = voiceLevel && isFinite(Number(voiceLevel.activeRms))
          ? Math.max(0, Number(voiceLevel.activeRms))
          : 0;
        const bgmRms = bgmLevel && isFinite(Number(bgmLevel.activeRms))
          ? Math.max(0, Number(bgmLevel.activeRms))
          : 0;
        let musicVolume = 0.03;
        if (voiceRms > 0 && bgmRms > 0) {
          /* 按实测有效 RMS 对齐：背景音乐输出 RMS = 配音输出 RMS 的 1/5 */
          const voiceOutputRms = voiceRms * Math.max(0, narrationVolume);
          musicVolume = (voiceOutputRms / 5) / bgmRms;
        } else if (bgmRms > 0) {
          /* 还没拿到配音 RMS（跨域 / 解码失败）时按保守的语音响度下限估：
             宁可把 BGM 压低，也不要在测量失败时让 BGM 盖过人声。 */
          const assumedVoiceRms = 0.02;
          musicVolume = (assumedVoiceRms / 5) / bgmRms;
        }
        musicVolume = Math.max(0, Math.min(1, musicVolume));
        this._bgmMetrics = {
          voiceRms: voiceRms,
          bgmRms: bgmRms,
          voiceDb: voiceRms > 0 ? 20 * Math.log10(voiceRms) : -Infinity,
          bgmSourceDb: bgmRms > 0 ? 20 * Math.log10(bgmRms) : -Infinity,
          bgmOutputDb: bgmRms > 0 && musicVolume > 0 ? 20 * Math.log10(bgmRms * musicVolume) : -Infinity,
          gain: musicVolume
        };
        if (this._hostBgmGain) {
          if (Math.abs(Number(this._hostBgmGain.gain.value) - musicVolume) > 0.001) {
            this._hostBgmGain.gain.value = musicVolume;
          }
          if (Math.abs((Number(audio.volume) || 0) - 1) > 0.001) audio.volume = 1;
        } else if (Math.abs((Number(audio.volume) || 0) - musicVolume) > 0.001) {
          audio.volume = musicVolume;
        }
        /* 录制期间 BGM 由 iframe 内的 <audio> 发声并被采集，宿主音轨保持暂停 */
        if (this._bgmInIframe) {
          if (!audio.paused) {
            try { audio.pause(); } catch (error) { /* 忽略 */ }
          }
          if (this._iframeBgmVolume === null || this._iframeBgmVolume === undefined ||
            Math.abs(Number(this._iframeBgmVolume) - musicVolume) > 0.01) {
            this._iframeBgmVolume = musicVolume;
            this.syncBackgroundMusicToIframe('volume', { volume: musicVolume });
          }
          return;
        }
        if (!this.playerPlaying || (Number(this.playerTime) || 0) <= 0.05) {
          if (!audio.paused) {
            try { audio.pause(); } catch (error) { /* 忽略 */ }
          }
          return;
        }
        const duration = Number(audio.duration) || Number((this.dub.music || {}).duration) || 0;
        let target = Number(this.playerTime) || 0;
        if (duration > 0) target = target % duration;
        if (Math.abs((Number(audio.currentTime) || 0) - target) > 0.8) {
          try { audio.currentTime = target; } catch (error) { /* 忽略 */ }
        }
        if (audio.paused) {
          if (this._hostBgmContext && this._hostBgmContext.state === "suspended" &&
            typeof this._hostBgmContext.resume === "function") {
            try {
              const resumeResult = this._hostBgmContext.resume();
              if (resumeResult && typeof resumeResult.catch === "function") resumeResult.catch(() => {});
            } catch (error) { /* 忽略 */ }
          }
          const p = audio.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        }
      },

      sendMusicToPanel() {
        if (!this.dubPanelId) return;
        const mitt = this.ensureHeaderMitt();
        if (!mitt) return;
        mitt.emit("ai-lesson-dub-panel", {
          source: "parent",
          panelId: this.dubPanelId,
          type: this._bgmFile ? "set-music" : "clear-music",
          file: this._bgmFile,
          music: Object.assign({}, this.dub.music)
        });
      },

      /**
       * 把 BGM 送进 iframe：平时只预加载成隐藏 <audio>，录制时由 iframe 内的
       * captureStream 采集，保证 MP4 里同时有配音和背景音乐。
       */
      async syncBackgroundMusicToIframe(action, options) {
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return false;
        const opts = options || {};
        if (action === 'load') {
          if (!this._bgmFile) return false;
          if (!this._bgmBuffer) {
            try {
              this._bgmBuffer = await this._bgmFile.arrayBuffer();
            } catch (error) {
              return false;
            }
          }
          if (!this._bgmBuffer) return false;
        }
        const rawVolume = Number.isFinite(Number(opts.volume))
          ? Number(opts.volume)
          : this.backgroundMusicGainValue();
        const volume = Math.max(0, Math.min(1, rawVolume));
        try {
          frame.contentWindow.postMessage({
            __microLesson: 'background-music',
            action: action,
            buffer: action === 'load' ? this._bgmBuffer : null,
            mime: this._bgmMime || '',
            volume: volume,
            time: opts.time
          }, '*');
          return true;
        } catch (error) {
          return false;
        }
      },

      async prepareRecordingBackgroundMusic() {
        if (!this._bgmFile) {
          this._bgmInIframe = false;
          return false;
        }
        this._bgmInIframe = true;
        if (this._bgmAudio) {
          try { this._bgmAudio.pause(); } catch (error) { /* 忽略 */ }
        }
        const volume = this.backgroundMusicGainValue();
        await this.syncBackgroundMusicToIframe('load', { volume: volume });
        /* 给 iframe 里的 <audio> 一点解码时间，再开始录制 */
        await new Promise((resolve) => setTimeout(resolve, 120));
        return true;
      },

      endRecordingBackgroundMusic() {
        if (!this._bgmInIframe) return;
        this.syncBackgroundMusicToIframe('record-stop');
        this._bgmInIframe = false;
        this._iframeBgmVolume = null;
        this.syncBackgroundMusic();
      },

      /** 解码音频源并返回有效 RMS（跳过句间静音），用于真实响度对齐而不是盲设 volume */
      async measureAudioLevel(source) {
        if (!source) return null;
        const Ctx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
        if (!Ctx) return null;
        let objectUrl = "";
        let ctx = null;
        try {
          let target = source;
          if (typeof source !== "string") {
            objectUrl = URL.createObjectURL(source);
            target = objectUrl;
          }
          const response = await fetch(target);
          if (!response.ok) return null;
          const buffer = await response.arrayBuffer();
          ctx = new Ctx();
          const decoded = await new Promise((resolve, reject) => {
            const ret = ctx.decodeAudioData(buffer, resolve, reject);
            if (ret && typeof ret.then === "function") ret.then(resolve, reject);
          });
          if (!decoded) return null;
          const channels = Math.min(2, decoded.numberOfChannels || 1);
          const length = decoded.length || 0;
          if (!length) return null;
          const data = [];
          for (let c = 0; c < channels; c += 1) data.push(decoded.getChannelData(c));
          let sum = 0;
          let activeSum = 0;
          let activeCount = 0;
          let peak = 0;
          const step = Math.max(1, Math.floor(length / 240000));
          let count = 0;
          for (let i = 0; i < length; i += step) {
            let sample = 0;
            for (let c = 0; c < channels; c += 1) sample += data[c][i] || 0;
            sample /= channels;
            const abs = Math.abs(sample);
            if (abs > peak) peak = abs;
            sum += sample * sample;
            count += 1;
            if (abs > 0.005) {
              activeSum += sample * sample;
              activeCount += 1;
            }
          }
          const rms = count ? Math.sqrt(sum / count) : 0;
          const activeRms = activeCount ? Math.sqrt(activeSum / activeCount) : rms;
          return {
            rms: rms,
            activeRms: activeRms,
            peak: peak,
            duration: Number(decoded.duration) || 0,
            db: activeRms > 0 ? 20 * Math.log10(activeRms) : -Infinity
          };
        } catch (error) {
          return null;
        } finally {
          if (ctx && typeof ctx.close === "function") {
            try { ctx.close(); } catch (error) { /* 忽略 */ }
          }
          if (objectUrl) {
            try { URL.revokeObjectURL(objectUrl); } catch (error) { /* 忽略 */ }
          }
        }
      },

      /** 宿主整轨 WAV 是 16-bit PCM，直接算 RMS 比再解码一遍更轻 */
      computePcmLevel(bytes) {
        if (!bytes) return null;
        try {
          const view = bytes instanceof Uint8Array
            ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
            : new DataView(bytes);
          let offset = 0;
          let total = Math.floor(view.byteLength / 2);
          /* 如果传进来的是完整 WAV（RIFF），跳过 44 字节头 */
          if (view.byteLength > 44 && view.getUint32(0, false) === 0x52494646) {
            offset = 44;
            total = Math.floor((view.byteLength - 44) / 2);
          }
          if (total <= 0) return null;
          let sum = 0;
          let activeSum = 0;
          let activeCount = 0;
          let peak = 0;
          const step = Math.max(1, Math.floor(total / 240000));
          let count = 0;
          for (let i = 0; i < total; i += step) {
            const sample = view.getInt16(offset + i * 2, true) / 32768;
            const abs = Math.abs(sample);
            if (abs > peak) peak = abs;
            sum += sample * sample;
            count += 1;
            if (abs > 0.005) {
              activeSum += sample * sample;
              activeCount += 1;
            }
          }
          const rms = count ? Math.sqrt(sum / count) : 0;
          const activeRms = activeCount ? Math.sqrt(activeSum / activeCount) : rms;
          return {
            rms: rms,
            activeRms: activeRms,
            peak: peak,
            duration: 0,
            db: activeRms > 0 ? 20 * Math.log10(activeRms) : -Infinity
          };
        } catch (error) {
          return null;
        }
      },

      scheduleNarrationLevelRefresh() {
        if (!this._bgmFile) return;
        if (this._narrationLevelTimer) clearTimeout(this._narrationLevelTimer);
        this._narrationLevelTimer = setTimeout(() => {
          this._narrationLevelTimer = null;
          this.refreshNarrationLevel();
        }, 500);
      },

      async refreshNarrationLevel() {
        if (!this._bgmFile || this._narrationLevelLoading) return;
        const entries = Object.keys(this.dub.audio || {})
          .map((key) => this.dub.audio[key])
          .filter((entry) => entry && entry.url)
          .slice(0, 3);
        if (!entries.length) return;
        this._narrationLevelLoading = true;
        try {
          const levels = [];
          for (const entry of entries) {
            const level = await this.measureAudioLevel(entry.url);
            if (level && level.activeRms > 0) levels.push(level);
          }
          if (!levels.length) return;
          const activeRms = levels.reduce((sum, item) => sum + item.activeRms, 0) / levels.length;
          const rms = levels.reduce((sum, item) => sum + item.rms, 0) / levels.length;
          const peak = levels.reduce((max, item) => Math.max(max, item.peak), 0);
          this._narrationLevel = {
            rms: rms,
            activeRms: activeRms,
            peak: peak,
            db: activeRms > 0 ? 20 * Math.log10(activeRms) : -Infinity
          };
          this.syncBackgroundMusic();
        } finally {
          this._narrationLevelLoading = false;
        }
      },

      readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('文件读取失败'));
          reader.readAsDataURL(file);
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
          console.warn('[jesus-lesson-reviewer] header mount failed:', error);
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
          case 'select-music':
            this.setBackgroundMusicFile(message.file, { fromHeader: true });
            break;
          case 'music-error':
            this.dub.hint = message.message || '背景音乐选择失败。';
            this.dub.open = true;
            this.scheduleDubPanelState();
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

      /**
       * 音色下拉由 Element Plus 传送到 body，组件内的前缀样式管不到；
       * 这里补一条全局样式：去掉箭头和列表自身那层 12px 圆角描边，
       * 由 popper 统一提供一层 1px 细线 + 浮层阴影，避免叠成双边框。
       */
      ensureSelectPopperStyle() {
        try {
          if (typeof document === 'undefined' || !document.head) return;
          let style = document.getElementById('ml-reviewer-select-popper-style');
          if (!style) {
            style = document.createElement('style');
            style.id = 'ml-reviewer-select-popper-style';
            document.head.appendChild(style);
          }
          style.textContent = `
.ml-reviewer-select-popper.el-popper,
.ml-reviewer-select-popper.el-select__popper.el-popper {
  padding: 0;
  border: 1px solid #e2e8f0;
  border-radius: 0;
  background: #ffffff;
  box-shadow: 0 12px 30px -18px rgba(15, 23, 42, 0.35);
  overflow: hidden;
}
.ml-reviewer-select-popper.el-popper .el-popper__arrow {
  display: none;
}
.ml-reviewer-select-popper .el-select-dropdown,
.ml-reviewer-select-popper.el-select-dropdown {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
`;
        } catch (error) {
          /* 注入失败不影响录制 / 播放 */
        }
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
        const text = Array.isArray(code)
          ? code.join('\n')
          : (typeof code === 'string' ? code : '');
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
        if (!this.accessAllowed) {
          this.scriptCues = [];
          this.scriptScenes = [];
          this.scriptTotal = 0;
          this.dub.hint = '';
          return null;
        }
        const block = this.parseScriptBlock(this.accountData && this.accountData.code);
        const signature = block
          ? block.cues.map((cue) => cue.text + '|' + cue.sec).join('~')
          : '';
        /* 字幕 / 句数变了，旧的逐句气口不再对应当前 cue，回到默认停顿 */
        if (signature !== this.dub.codeHash) {
          this.resetNarrationRhythmState();
        }
        if (signature !== this.dub.codeHash) {
          this.autoDubPromptVisible = false;
          /* 换结果后旧的自动保存队列作废，避免把上一份音频写进新记录 */
          if (this._autoSaveTimer) {
            clearTimeout(this._autoSaveTimer);
            this._autoSaveTimer = null;
          }
          this._autoSaveRequested = false;
          this._autoSaveAgain = false;
          /* 换结果时先取消上一份字幕的并发配音，避免旧音频写进新结果 */
          if (this.dub.busy) {
            this.dub.cancelled = true;
            this.dub.busy = false;
          }
          this.autoDub.visible = false;
          /* 切版本前把当前配音留在内存，切回来不重复生成、也不重复扣费 */
          if (this.dub.codeHash && this.dubDoneCount && this.dubAudioCache) {
            this.cacheDubAudio(this.dub.codeHash, {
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
        this.setDubHint(auto ? '正在自动配音，全部句子生成后自动保存并同步到动画…' : '正在调用语音合成接口…');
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
        /* 批量测时长结束就关掉解码用 AudioContext，避免持续配音时多个大 AudioBuffer 叠加 */
        this.closeAudioMetaContext();
        this.queueNarration();
        /* 全部句子生成完（含中途失败 / 停止）后才自动保存并同步一次 */
        this.requestNarrationAutoSave();

        if (auto) {
          if (this.dub.cancelled) {
            this.finishAutoDub('error', '自动配音已停止', '已生成 ' + this.dubDoneCount + ' / ' + this.scriptCues.length + ' 句，可打开配音面板继续。');
          } else if (failed) {
            this.finishAutoDub('error', '自动配音有 ' + failed + ' 句失败', '已生成 ' + this.dubDoneCount + ' 句；点重试或打开配音面板逐句处理。');
          } else {
            this.finishAutoDub(
              'done',
              '自动配音完成',
              this._autoSaveRequested
                ? '共 ' + this.scriptCues.length + ' 句，全部生成完成，正在自动保存并同步…'
                : '共 ' + this.scriptCues.length + ' 句，已自动同步到动画。'
            );
          }
        }

        if (this.dub.cancelled) {
          this.setDubHint(failed >= 2 && failed === done
            ? '接口连续失败，已停止：' + (this.dub.lastError || '检查服务端 TTS 地址与密钥')
            : '已停止，已经生成的配音仍然可用。');
        } else if (failed) {
          this.setDubHint('有 ' + failed + ' 句失败（' + (this.dub.lastError || '未知原因') + '），可以单句重试。');
        } else if (this._autoSaveRequested) {
          this.setDubHint('全部 ' + this.scriptCues.length + ' 句配音已生成，正在自动保存并同步到动画…');
        } else {
          this.setDubHint('配音已就绪，时间轴已按音频长度重排；点「从头播放」听听效果，录制时会带上人声。');
        }

        /* 全部句子成功生成后自动校对一次句间气口；失败 / 取消保留现状，由用户手动校对 */
        if (!this.dub.cancelled && !failed) {
          this.scheduleAutoProofread();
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
        this.autoDub.message = this.selectedVoiceLabel + '，全部句子生成后自动保存同步…';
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
        if (!this.accessAllowed) return;
        if (!this.autoDubPromptEnabled) return;
        if (!this.scriptCues.length || !this.dub.codeHash) return;
        if (this._attachmentLoading || this._attachmentPendingLoad) return;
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
          this.scheduleNarrationLevelRefresh();
          if (this.dub.codeHash && this.dubAudioCache) {
            this.cacheDubAudio(this.dub.codeHash, {
              audio: Object.assign({}, this.dub.audio),
              status: Object.assign({}, this.dub.status),
              voice: this.dub.voice
            });
          }
          /* 单句「生成 / 重生成」不再需要手动点「同步配音&字幕」：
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

      /* ====================================================================
       * 一键配音自动保存：全部句子生成完后只保存并同步一次
       * --------------------------------------------------------------------
       * 逐句生成阶段不触发保存（避免每成功一句就打包上传一次）。批量结束
       * 后由父组件通知配音&字幕浮窗打包 / 上传，父组件负责按钮置灰、权限
       * 等待、浮窗就绪重试与超时兜底。
       * ================================================================== */
      requestNarrationAutoSave() {
        if (!this.dubDoneCount || !this.scriptCues.length) return;
        this._autoSaveRequested = true;
        this._autoSavePermissionTries = 0;
        this._autoSavePanelTries = 0;
        this.tryNarrationAutoSave();
      },

      tryNarrationAutoSave() {
        if (!this._autoSaveRequested) return;
        if (!this.dubDoneCount) {
          this._autoSaveRequested = false;
          return;
        }
        if (this._autoSaveInFlight) {
          /* 新一轮配音在上一份保存结束前完成：等它结束后再补一次 */
          this._autoSaveAgain = true;
          return;
        }
        if (this.dub.subtitlePermission === 'checking') {
          /* 权限还在查询：最多等 10 次（约 8 秒），期间不重复打包 */
          if (this._autoSavePermissionTries >= 10) {
            this._autoSaveRequested = false;
            return;
          }
          this._autoSavePermissionTries += 1;
          this.scheduleNarrationAutoSaveRetry(800);
          return;
        }
        this._autoSavePermissionTries = 0;
        if (this.dub.subtitlePermission !== 'allowed') {
          /* 非作品创建者无法保存附件，动画同步已在批量结束时完成 */
          this._autoSaveRequested = false;
          return;
        }
        const task = this.dubPanelTask;
        const mitt = this.ensureHeaderMitt();
        if (!task || !task.vueItem || !this.dubPanelId || !mitt) {
          /* 浮窗还没挂载完：稍后再试，避免自动保存悄悄丢失 */
          if (this._autoSavePanelTries < 6) {
            this._autoSavePanelTries += 1;
            this.scheduleNarrationAutoSaveRetry(500);
          }
          return;
        }
        this._autoSavePanelTries = 0;
        this._autoSaveInFlight = true;
        /* 先置灰「同步配音&字幕」再让浮窗打包：整个自动保存期间按钮保持禁用 */
        this.dub.savingSubtitles = true;
        if (this._autoSaveWatchdogTimer) clearTimeout(this._autoSaveWatchdogTimer);
        this._autoSaveWatchdogTimer = setTimeout(() => {
          this._autoSaveWatchdogTimer = null;
          if (!this._autoSaveInFlight) return;
          if (!this._autoSaveErrorNotified) {
            this._autoSaveErrorNotified = true;
            this.setDubHint('自动保存超时；配音仍保留在当前页面，可稍后点「同步配音&字幕」。');
          }
          this.finishNarrationAutoSave();
        }, 120000);
        this.sendDubPanelState();
        mitt.emit('ai-lesson-dub-panel', {
          source: 'parent',
          panelId: this.dubPanelId,
          type: 'auto-save'
        });
      },

      scheduleNarrationAutoSaveRetry(delay) {
        if (this._autoSaveTimer) {
          clearTimeout(this._autoSaveTimer);
          this._autoSaveTimer = null;
        }
        this._autoSaveTimer = setTimeout(() => {
          this._autoSaveTimer = null;
          this.tryNarrationAutoSave();
        }, typeof delay === 'number' ? delay : 500);
      },

      finishNarrationAutoSave() {
        const again = this._autoSaveAgain;
        this._autoSaveAgain = false;
        this._autoSaveRequested = false;
        this._autoSaveInFlight = false;
        if (this._autoSaveTimer) {
          clearTimeout(this._autoSaveTimer);
          this._autoSaveTimer = null;
        }
        if (this._attachmentScheduleTimer) {
          clearTimeout(this._attachmentScheduleTimer);
          this._attachmentScheduleTimer = null;
        }
        if (this._autoSaveWatchdogTimer) {
          clearTimeout(this._autoSaveWatchdogTimer);
          this._autoSaveWatchdogTimer = null;
        }
        this.dub.savingSubtitles = false;
        this.scheduleDubPanelState();
        if (again) {
          this._autoSaveRequested = true;
          this.tryNarrationAutoSave();
        }
      },

      handleAutoSavePackageError(message) {
        this.dub.savingSubtitles = false;
        if (!this._autoSaveInFlight) return;
        if (!this._autoSaveErrorNotified) {
          this._autoSaveErrorNotified = true;
          this.setDubHint(
            '自动保存失败：' + (message || '请稍后重试') +
            '；配音仍保留在当前页面，可稍后点「同步配音&字幕」。'
          );
        }
        this.finishNarrationAutoSave();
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

    /** 附件加载 / 测时长结束后关闭宿主侧的测时长 AudioContext，
        微信 WKWebView 对多 AudioContext + 大 AudioBuffer 叠加时容易内存崩白屏。 */
    closeAudioMetaContext() {
      if (this._audioMetaContext) {
        try { this._audioMetaContext.close(); } catch (error) { /* 忽略 */ }
        this._audioMetaContext = null;
      }
    },

    /** 音频元信息缓存键：不能直接拿 data URL 当 key，否则 44 段大字符串会一直驻留内存。 */
    audioMetaCacheKey(source) {
      let hash = 2166136261;
      for (let i = 0; i < source.length; i += 1) {
        hash ^= source.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return source.length + ':' + (hash >>> 0).toString(36);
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
      if (!this._audioMetaInflight) this._audioMetaInflight = new Map();
      const cacheKey = this.audioMetaCacheKey(source);
      if (this._audioMetaCache.has(cacheKey)) {
        return Promise.resolve(
          Object.assign({}, this._audioMetaCache.get(cacheKey))
        );
      }
      /* 同一 cacheKey 并发请求只解码一次；后续调用复用同一个 Promise */
      if (this._audioMetaInflight.has(cacheKey)) {
        return this._audioMetaInflight.get(cacheKey);
      }
      let settledFlag = false;
      const inflight = new Promise((resolve) => {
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
          settledFlag = true;
          clearTimeout(timer);
          if (this._audioMetaInflight) this._audioMetaInflight.delete(cacheKey);
          const value = Object.assign({}, fallback, meta || {});
          this._audioMetaCache.set(cacheKey, value);
          /* 只留最近 96 条元信息；键是哈希，不持有音频 data URL。 */
          while (this._audioMetaCache.size > 96) {
            const oldest = this._audioMetaCache.keys().next().value;
            this._audioMetaCache.delete(oldest);
          }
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
      if (!settledFlag && this._audioMetaInflight) {
        this._audioMetaInflight.set(cacheKey, inflight);
      }
      return inflight;
    },

      /**
       * 读取音频时长：唯一实现，BGM / 本地录音共用。
       * @param {string} url 音频地址
       * @param {{ timeout?: number }} [options] timeout 默认 5000ms
       */
      measureAudioDuration(url, options) {
        const opts = options || {};
        const timeout = Number(opts.timeout) > 0 ? Number(opts.timeout) : 5000;
        return new Promise((resolve) => {
          let settled = false;
          let probe = null;
          const cleanup = () => {
            if (!probe) return;
            try {
              probe.removeAttribute('src');
              probe.load();
            } catch (error) {
              /* 忽略 */
            }
            probe = null;
          };
          const done = (value) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            cleanup();
            resolve(Number(value) || 0);
          };
          const timer = setTimeout(() => done(0), timeout);
          try {
            probe = new Audio();
            probe.preload = 'metadata';
            probe.addEventListener('loadedmetadata', () => {
              const value = probe.duration;
              done(isFinite(value) && value > 0 ? value : 0);
            }, { once: true });
            probe.addEventListener('error', () => done(0), { once: true });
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
        /* iframe 还没就绪时先缓存：等 ready / scene-ready 后统一投递，
           避免画布未挂好时的 postMessage 丢失、重投 8 次后仍收不到 */
        if (!this.iframeReady) {
          this._narrationPending = true;
          return;
        }
        this._narrationPending = false;
        this.dub.acked = false;
        this.dub.fallback = false;
        this.postNarration(0);
      },

    /**
     * 单句实际语音时长：优先用生成时测得的 speechDuration，
     * 其次用音频总时长减首尾静音；没有音频时按 C 行 sec 占位。
     * 时间轴与右下角「校对」共用这一处，保证两边算的是同一句长度。
     */
    cueSpeechSeconds(cue) {
      const item = cue || {};
      const audio = this.dub.audio[item.id] || {};
      const duration = Number(audio.duration) || 0;
      const leadTrim = Math.max(0, Number(audio.leadTrim) || 0);
      const tailTrim = Math.max(0, Number(audio.tailTrim) || 0);
      let speech = Number(audio.speechDuration) || 0;
      if (!(speech > 0) && duration > 0) {
        speech = Math.max(0.2, duration - leadTrim - tailTrim);
      }
      if (!(speech > 0)) {
        /* 没有配音时按字幕时长占位；沿用旧的 1.2–3s 区间，避免长句撑出空画面 */
        speech = Math.max(1.2, Math.min(Number(item.sec) || 2, 3));
      }
      return Math.max(0.2, speech);
    },

    /** 章节首句（0 基下标集合）：下一句是章节首句时，上一句之后留长气口 */
    getNarrationChapterStarts() {
      const starts = new Set();
      const scenes = Array.isArray(this.scriptScenes) ? this.scriptScenes : [];
      for (let s = 0; s < scenes.length; s += 1) {
        const scene = scenes[s] || {};
        const from = parseInt(scene.from, 10);
        if (Number.isFinite(from) && from >= 1) starts.add(from - 1);
      }
      return starts;
    },

    /** 仅统计真正读出来的字符，用于估算语速（字 / 秒） */
    spokenCharCount(text) {
      return String(text === undefined || text === null ? '' : text)
        .replace(/[\s，。！？；：、,.!?;:—…"'“”‘’（）()《》【】\[\]{}<>·~\-]/g, '')
        .length;
    },

    /**
     * 按「句末标点 + 语速 + 句长」给一句旁白配一个自然气口。
     * 普通观众能接受的节奏大致是：逗号 0.15s、陈述句 0.30s、
     * 问句 / 感叹句 0.34–0.36s；说得快时再多留一点吸收时间。
     */
    naturalPauseForCue(cue, speechSeconds) {
      const raw = String((cue && cue.text) || '').trim();
      /* 去掉句末引号 / 括号，避免「真的吗？」被当成无标点 */
      const tail = raw.replace(/[\s"'“”‘’）)】》」』]+$/g, '');
      let gap = 0.22;
      if (/[！!]$/.test(tail)) gap = 0.34;
      else if (/[？?]$/.test(tail)) gap = 0.36;
      else if (/[。]$/.test(tail)) gap = 0.3;
      else if (/(…|\.{3})$/.test(tail)) gap = 0.34;
      else if (/[；;]$/.test(tail)) gap = 0.26;
      else if (/[：:]$/.test(tail)) gap = 0.24;
      else if (/[，,、]$/.test(tail)) gap = 0.15;
      else if (/[—–]$/.test(tail)) gap = 0.28;

      const speech = Math.max(0.2, Number(speechSeconds) || 0);
      const chars = this.spokenCharCount(raw);
      if (chars >= 4) {
        const cps = chars / speech;
        if (cps >= 6.2) gap += 0.04;
        else if (cps <= 3.2) gap -= 0.02;
      }
      if (speech < 1.1) gap += 0.03;
      else if (speech > 7.5) gap -= 0.02;
      return Math.round(Math.max(0.12, Math.min(0.42, gap)) * 1000) / 1000;
    },

    /**
     * v2 统一时间轴：只在这里计算 ns / ne。
     * 页面、字幕、桥接音频都消费同一份结果。
     * 句间停顿遵循旁白节奏：句内紧凑、句间留气口、章节切换留长停顿、片尾留余韵。
     * 实际静音 = TAIL + gap；右下角「校对」会把逐句气口写进 narrationRhythm.gaps 覆盖默认值。
     * 第二参数 { ignoreRhythm:true } 只给校对前后的总时长对比用。
     */
    buildNarrationTimeline(cues, options) {
      const TAIL = 0.08;        /* 句尾音保留：语音结束到本句窗口结束 */
      const GAP_SENTENCE = 0.2; /* 同一章节内两句之间的气口（实际静音约 0.28s） */
      const GAP_CHAPTER = 0.5;  /* 章节切换气口（实际静音约 0.58s） */
      const MIN_SLOT = 0.3;     /* 短句最低窗口：只防 <0.2s 极短句动画放不下，不再放大停顿 */
      const END_PAD = 1.0;      /* 片尾收束：最后一句话音落下后留足余韵 */
      const list = Array.isArray(cues) ? cues : [];
      const chapterStarts = this.getNarrationChapterStarts();
      const ignoreRhythm = !!(options && options.ignoreRhythm);
      const tunedGaps = !ignoreRhythm && this.narrationRhythm && this.narrationRhythm.applied
        ? this.narrationRhythm.gaps || {}
        : null;
      const rows = [];
      let cursor = 0;
      for (let i = 0; i < list.length; i += 1) {
        const cue = list[i] || {};
        const audio = this.dub.audio[cue.id] || {};
        const duration = Number(audio.duration) || 0;
        const leadTrim = Math.max(0, Number(audio.leadTrim) || 0);
        const tailTrim = Math.max(0, Number(audio.tailTrim) || 0);
        const speechDuration = this.cueSpeechSeconds(cue);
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
        /* 校对过的逐句气口优先；否则下一句是章节首句用章节气口，其余用句间气口 */
        const tuned = tunedGaps ? Number(tunedGaps[cue.id]) : NaN;
        const gap = isFinite(tuned) && tuned > 0
          ? Math.max(0.04, Math.min(1.5, tuned))
          : chapterStarts.has(i + 1)
          ? GAP_CHAPTER
          : GAP_SENTENCE;
        cursor = ne + gap;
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
        const tunedGap = Number(this.narrationRhythm && this.narrationRhythm.averageGap);
        try {
          frame.contentWindow.postMessage(
            {
              __microLesson: "narration",
              timelineVersion: 2,
              cues: timeline.cues,
              total: timeline.total,
              /* 旧页面仍可用 retime 自行重排；新页面直接采用 ns / ne。 */
              retime: {
                gap: tunedGap > 0 ? tunedGap : 0.2,
                tail: 0.08,
                minSlot: 0.3,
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

    /* ====================================================================
     * 停顿校对：右下角按钮 + 配音结束后的自动校对
     * --------------------------------------------------------------------
     * 按句末标点给出基础气口，再按语速 / 句长微调；章节首句留更长停顿。
     * 结果写进 narrationRhythm.gaps，由 buildNarrationTimeline 统一消费，
     * 因此重投 narration、切换字幕、录制时都保持同一份节奏。
     * ================================================================== */
    runNarrationProofread(options) {
      const auto = !!(options && options.auto);
      const source = options && options.source;
      if (this.proofreadDisabled) return;
      const cues = this.scriptCues;
      if (!Array.isArray(cues) || cues.length < 2) return;

      this.proofreadBusy = true;
      const chapterStarts = this.getNarrationChapterStarts();
      const gaps = {};
      let sentenceGapSum = 0;
      let sentenceGapCount = 0;
      let chapterGapCount = 0;
      let measuredCount = 0;
      const gapCount = cues.length - 1;

      for (let i = 0; i < gapCount; i += 1) {
        const cue = cues[i] || {};
        if (!cue.id) continue;
        const audio = this.dub.audio[cue.id];
        if (audio && (Number(audio.duration) > 0 || Number(audio.speechDuration) > 0)) {
          measuredCount += 1;
        }
        if (chapterStarts.has(i + 1)) {
          gaps[cue.id] = 0.62;
          chapterGapCount += 1;
          continue;
        }
        const gap = this.naturalPauseForCue(cue, this.cueSpeechSeconds(cue));
        gaps[cue.id] = gap;
        sentenceGapSum += gap;
        sentenceGapCount += 1;
      }

      const averageGap = sentenceGapCount
        ? Math.round((sentenceGapSum / sentenceGapCount) * 100) / 100
        : 0.2;
      const chapterGap = chapterGapCount ? 0.62 : 0.5;
      const baseline = this.buildNarrationTimeline(cues, { ignoreRhythm: true });
      this.commitNarrationRhythm(gaps, {
        averageGap: averageGap,
        chapterGap: chapterGap
      });
      const timeline = this.buildNarrationTimeline(cues);
      const delta = Math.round((timeline.total - baseline.total) * 10) / 10;
      const deltaLabel = (delta > 0 ? '+' : '') + delta.toFixed(1) + 's';
      const avgLabel = sentenceGapCount ? averageGap.toFixed(2) + 's' : '—';
      const chapterLabel = chapterGapCount ? '0.62s' : '—';
      const measuredLabel = measuredCount >= gapCount
        ? '全部按真实配音'
        : measuredCount + ' 句实测 / ' + Math.max(0, gapCount - measuredCount) + ' 句估算';
      const miniLabel = sentenceGapCount
        ? '已校对 · ' + avgLabel
        : '已校对 · 章节 ' + chapterLabel;

      if (auto) {
        /* 配音结束后的自动校对不叠结果卡，只更新按钮 / 提示，避免打扰 */
        this.clearProofreadToastTimer();
        this.narrationRhythm = Object.assign({}, this.narrationRhythm, {
          toastVisible: false,
          toastTitle: '',
          toastBody: '',
          toastMeta: '',
          toastMini: ''
        });
        this.setDubHint(
          (source === 'load' ? '配音已加载' : '配音完成') +
          '，已自动校对 ' + gapCount + ' 处气口：句间约 ' + avgLabel +
          (chapterGapCount ? '、章节约 0.62s' : '') + '。'
        );
        if (this.autoDub.visible && this.autoDub.state === 'done') {
          this.autoDub.message =
            '共 ' + this.scriptCues.length + ' 句，已自动同步到动画并校对停顿。';
        }
      } else {
        this.showProofreadToast(
          '停顿校对完成',
          '句间 ' + avgLabel + ' · 章节 ' + chapterLabel + ' · 片尾 1.00s（' + measuredLabel + '）',
          gapCount + ' 处气口 · 总长 ' + this.formatClock(timeline.total) + '（' + deltaLabel + '）',
          7000,
          miniLabel
        );
        this.setDubHint(
          '已校对 ' + gapCount + ' 处气口：句间约 ' + avgLabel +
          (chapterGapCount ? '、章节约 0.62s' : '') +
          '。画面右下角可重新校对或恢复默认。'
        );
      }
      this.scheduleDubPanelState();
      if (auto) this.scheduleTimelineAudit(0, { source: source || 'auto' });
    },

    /* ====================================================================
     * 初始化配音后的时间轴自动校对
     * --------------------------------------------------------------------
     * 附件 / 自动配音初始化完成后，等 iframe 回执再核对：
     * 1. 每句是否都有实测音频；
     * 2. 画面总长与 buildNarrationTimeline 的总长是否一致；
     * 3. 回执句数是否与字幕数一致；
     * 4. 若已在播放，顺带记录声音相对画面的偏差。
     * 总长 / 回执不一致时重投一次 narration；缺音频只提示，不反复重投。
     * ================================================================== */
    scheduleTimelineAudit(attempt, options) {
      const tries = Number(attempt) || 0;
      if (this._timelineAuditTimer) {
        clearTimeout(this._timelineAuditTimer);
        this._timelineAuditTimer = null;
      }
      if (!Array.isArray(this.scriptCues) || this.scriptCues.length < 2) return;
      this._timelineAuditTimer = setTimeout(() => {
        this._timelineAuditTimer = null;
        if (this.dub.busy || this.isRecording || this.recordingBusy) return;
        if (!this.iframeReady || !this.dub.acked) {
          if (tries < 8) this.scheduleTimelineAudit(tries + 1, options);
          return;
        }
        this.auditNarrationTimeline(options);
      }, tries ? 400 : 700);
    },

    auditNarrationTimeline(options) {
      const cues = Array.isArray(this.scriptCues) ? this.scriptCues : [];
      if (!cues.length) return false;
      const missing = cues.filter((cue) => {
        const audio = this.dub.audio[cue.id];
        return !audio || !(
          Number(audio.speechDuration) > 0 || Number(audio.duration) > 0
        );
      });
      const timeline = this.buildNarrationTimeline(cues);
      const total = Number(timeline.total) || 0;
      const playerTotal = Number(this.playerTotal) || 0;
      const totalDrift = playerTotal > 0 ? Math.abs(playerTotal - total) : 0;
      const ack = Number(this.timelineAudit.ack) || 0;
      const ackDrift = ack > 0 ? Math.abs(ack - cues.length) : 0;
      let lag = null;
      if (this._audioClock &&
        isFinite(this._audioClock.time) &&
        isFinite(this._audioClock.audioTime) &&
        this._audioClock.time > 0.5) {
        lag = Math.round((this._audioClock.time - this._audioClock.audioTime) * 1000) / 1000;
      }
      const totalOk = playerTotal <= 0 || totalDrift <= 0.25;
      const pass = !missing.length && totalOk && !ackDrift;
      this.timelineAudit = {
        pass: pass,
        at: Date.now(),
        cues: cues.length,
        missing: missing.length,
        ack: ack,
        ackVersion: Number(this.timelineAudit.ackVersion) || 0,
        total: Math.round(total * 100) / 100,
        playerTotal: Math.round(playerTotal * 100) / 100,
        totalDrift: Math.round(totalDrift * 100) / 100,
        lag: lag
      };
      if (pass) {
        this._timelineAuditRepaired = false;
        const lagLabel = lag === null
          ? ''
          : Math.abs(lag) >= 0.05
            ? '；声音偏差 ' + (lag > 0 ? '+' : '') + lag.toFixed(2) + 's'
            : '；声音同步';
        this.setDubHint(
          '时间轴已自动校对：' + cues.length + ' 句 / ' +
          this.formatClock(total) + ' / 全部按实测配音' + lagLabel + '。'
        );
        return true;
      }
      const reasons = [];
      if (missing.length) reasons.push(missing.length + ' 句缺实测配音');
      if (totalDrift > 0.25) reasons.push('画面总长差 ' + totalDrift.toFixed(2) + 's');
      if (ackDrift) reasons.push('回执句数 ' + ack + '/' + cues.length);
      this.setDubHint(
        '时间轴校对：' + (reasons.join('、') || '存在偏差') +
        (missing.length ? '；已按可用音频重排。' : '；正在重投一次时间轴。')
      );
      if (!missing.length && options && options.repair !== false && !this._timelineAuditRepaired) {
        this._timelineAuditRepaired = true;
        this.queueNarration();
        this.scheduleTimelineAudit(0, { repair: false, source: options.source });
      }
      return false;
    },

    /**
     * 配音结束（批量 / 自动配音成功）后延迟一小段自动校对一次：
     * 等 narration 回执和 UI 状态稳定，再写入逐句气口；失败 / 取消不触发。
     * iframe 尚未就绪时最多再等 3 秒，避免画布刚重建就错过这次自动校对。
     */
    scheduleAutoProofread(attempt, options) {
      const tries = Number(attempt) || 0;
      if (this._autoProofreadTimer) {
        clearTimeout(this._autoProofreadTimer);
        this._autoProofreadTimer = null;
      }
      if (this.scriptCues.length < 2) return;
      this._autoProofreadTimer = setTimeout(() => {
        this._autoProofreadTimer = null;
        if (this.dub.busy || this.isRecording || this.recordingBusy) return;
        if (this.proofreadBusy) return;
        if (!this.iframeReady) {
          if (tries < 6) this.scheduleAutoProofread(tries + 1, options);
          return;
        }
        this.runNarrationProofread(Object.assign({ auto: true }, options || {}));
      }, tries ? 500 : 450);
    },

    /** 把逐句气口写入时间轴，并在动画页重建后回到原来的那句 */
    commitNarrationRhythm(gaps, options) {
      const opts = options || {};
      const anchor = this.captureNarrationAnchor();
      const wasPlaying = anchor.playing && !!this.iframeReady;
      this.stopDubPreview();
      if (wasPlaying) {
        this.postPreviewMessage({ __microLesson: 'pause' });
        this.playerPlaying = false;
      }

      const nextGaps = gaps && typeof gaps === 'object' ? gaps : {};
      const applied = Object.keys(nextGaps).length > 0;
      this.narrationRhythm = Object.assign({}, this.narrationRhythm, {
        applied: applied,
        gaps: nextGaps,
        averageGap: Number(opts.averageGap) > 0 ? Number(opts.averageGap) : 0.2,
        chapterGap: Number(opts.chapterGap) > 0 ? Number(opts.chapterGap) : 0.5,
        appliedAt: Date.now()
      });
      this.queueNarration();

      const timeline = this.buildNarrationTimeline(this.scriptCues);
      this.playerTotal = timeline.total;
      this.clearProofreadApplyTimers();
      if (!this.iframeReady) {
        this.proofreadBusy = false;
        return;
      }
      this._proofreadApplyTimer = setTimeout(() => {
        this._proofreadApplyTimer = null;
        const nextTimeline = this.buildNarrationTimeline(this.scriptCues);
        const lastIndex = Math.max(0, nextTimeline.cues.length - 1);
        const index = Math.min(Math.max(0, anchor.index), lastIndex);
        const cue = nextTimeline.cues[index];
        const target = cue ? Number(cue.ns) || 0 : 0;
        this.playerTime = target;
        const hostAudio = this._hostTimelineAudio;
        if (hostAudio) {
          try { hostAudio.currentTime = target; } catch (error) { /* 忽略 */ }
        }
        this.postPreviewMessage({ __microLesson: 'seek', time: target });
        if (wasPlaying) {
          this._proofreadResumeTimer = setTimeout(() => {
            this._proofreadResumeTimer = null;
            this.postPreviewMessage({ __microLesson: 'play' });
          }, 90);
        }
        this.proofreadBusy = false;
      }, 260);
    },

    /** 记录当前播到哪一句，校对后按同一句重新定位 */
    captureNarrationAnchor() {
      const timeline = this.buildNarrationTimeline(this.scriptCues);
      const time = Math.max(0, Number(this.playerTime) || 0);
      let index = 0;
      for (let i = 0; i < timeline.cues.length; i += 1) {
        const cue = timeline.cues[i];
        if (!cue) continue;
        if (time >= Number(cue.ns)) index = i;
        else break;
      }
      return {
        time: time,
        playing: this.playerPlaying !== false,
        index: index
      };
    },

    resetNarrationRhythm() {
      if (!this.scriptCues.length) return;
      this.proofreadBusy = true;
      this.commitNarrationRhythm({}, { averageGap: 0.2, chapterGap: 0.5 });
      const timeline = this.buildNarrationTimeline(this.scriptCues);
      this.showProofreadToast(
        '已恢复默认停顿',
        '句间 0.28s · 章节 0.58s · 片尾 1.00s',
        Math.max(0, this.scriptCues.length - 1) + ' 处气口 · 总长 ' + this.formatClock(timeline.total),
        5000,
        '已恢复默认停顿'
      );
      this.setDubHint('已恢复默认停顿：句间约 0.28s、章节约 0.58s。');
      this.scheduleDubPanelState();
    },

    /** 换字幕 / 换结果时静默清空，不重投 narration（由 syncScript 自己处理） */
    resetNarrationRhythmState() {
      this.clearProofreadToastTimer();
      this.clearProofreadApplyTimers();
      if (this._autoProofreadTimer) {
        clearTimeout(this._autoProofreadTimer);
        this._autoProofreadTimer = null;
      }
      this.proofreadBusy = false;
      this.narrationRhythm = {
        applied: false,
        gaps: {},
        averageGap: 0.2,
        chapterGap: 0.5,
        appliedAt: 0,
        toastVisible: false,
        toastTitle: '',
        toastBody: '',
        toastMeta: '',
        toastMini: ''
      };
    },

    showProofreadToast(title, body, meta, duration, mini) {
      this.narrationRhythm = Object.assign({}, this.narrationRhythm, {
        toastVisible: true,
        toastTitle: title,
        toastBody: body,
        toastMeta: meta,
        toastMini: mini || title
      });
      this.scheduleProofreadToastHide(duration || 6500);
    },

    hideProofreadToast() {
      this.clearProofreadToastTimer();
      this.narrationRhythm = Object.assign({}, this.narrationRhythm, {
        toastVisible: false
      });
    },

    scheduleProofreadToastHide(delay) {
      this.clearProofreadToastTimer();
      const wait = Number(delay) > 0 ? Number(delay) : 6500;
      this._proofreadToastTimer = setTimeout(() => {
        this._proofreadToastTimer = null;
        this.narrationRhythm = Object.assign({}, this.narrationRhythm, {
          toastVisible: false
        });
      }, wait);
    },

    clearProofreadToastTimer() {
      if (this._proofreadToastTimer) {
        clearTimeout(this._proofreadToastTimer);
        this._proofreadToastTimer = null;
      }
    },

    clearProofreadApplyTimers() {
      if (this._proofreadApplyTimer) {
        clearTimeout(this._proofreadApplyTimer);
        this._proofreadApplyTimer = null;
      }
      if (this._proofreadResumeTimer) {
        clearTimeout(this._proofreadResumeTimer);
        this._proofreadResumeTimer = null;
      }
    },

    /* ---------------- 真机配音诊断面板 ---------------- */
    startDiagLongPress() {
      this.cancelDiagLongPress();
      this.diagLongPressTimer = setTimeout(() => {
        this.diagLongPressTimer = null;
        this.diagOpen = !this.diagOpen;
        this.diagCopied = false;
      }, 1200);
    },

    cancelDiagLongPress() {
      if (this.diagLongPressTimer) {
        clearTimeout(this.diagLongPressTimer);
        this.diagLongPressTimer = null;
      }
    },

    toggleDiagPanel() {
      this.diagOpen = !this.diagOpen;
      this.diagCopied = false;
    },

    closeDiagPanel() {
      this.diagOpen = false;
      this.diagCopied = false;
    },

    copyDiagText() {
      const text = this.diagLines.join('\n');
      const done = () => {
        this.diagCopied = true;
        setTimeout(() => {
          this.diagCopied = false;
        }, 1600);
      };
      const fallback = () => {
        try {
          if (window.WebTool && typeof window.WebTool.copyString === 'function') {
            window.WebTool.copyString(text);
            done();
            return;
          }
        } catch (error) {
          /* 继续用 textarea 兜底 */
        }
        try {
          const area = document.createElement('textarea');
          area.value = text;
          area.setAttribute('readonly', '');
          area.style.cssText = 'position:fixed;left:-9999px;top:0;';
          document.body.appendChild(area);
          area.select();
          const ok = document.execCommand('copy');
          document.body.removeChild(area);
          if (ok) done();
        } catch (error) {
          /* 忽略 */
        }
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else {
        fallback();
      }
    },

    postPreviewMessage(payload) {
      const frame = this.$refs.previewIframe;
      if (!frame || !frame.contentWindow) return false;
      try {
        /* data:/blob: 预览页没有固定 origin，targetOrigin 只能用 '*'；
           handleMessage 会校验 event.source 是否为当前 previewIframe.contentWindow。 */
        frame.contentWindow.postMessage(payload, '*');
        return true;
      } catch (error) {
        return false;
      }
    },

    toggleStyleMenu() {
      this.styleMenuOpen = !this.styleMenuOpen;
    },

    /** 点画布切换播放控件显示 / 隐藏 */
    togglePlaybackControls() {
      this.controlsVisible = !this.controlsVisible;
    },

    /** 鼠标悬浮画布：显示完整控制条 */
    showPlaybackControls() {
      this.controlsVisible = true;
    },

    /** 鼠标移出画布：隐藏完整控制条 */
    hidePlaybackControls() {
      this.controlsVisible = false;
    },

    toggleMobileBar() {
      /* 画布点击（桌面 / 移动端共用）：直接切换控制条显隐 */
      this.togglePlaybackControls();
    },

    closeStyleMenu() {
      if (this.styleMenuOpen) this.styleMenuOpen = false;
    },

    chooseCanvasTheme(theme) {
      this.styleMenuOpen = false;
      this.setCanvasTheme(theme);
    },

    /** 切换画布风格；只发消息 + 存偏好，不重建 iframe，避免打断播放 / 配音 */
    setCanvasTheme(theme) {
      const next = theme === 'chapel' ? 'chapel' : 'codex';
      if (this.canvasTheme === next) return;
      this.canvasTheme = next;
      this._canvasThemeSaved = true;
      try {
        localStorage.setItem('ml-canvas-theme', next);
      } catch (error) {
        /* 忽略隐私模式 / 存储被禁用 */
      }
      this.postCanvasTheme();
    },

    /** 卡片底色（dark / light）：没有手动偏好时自动选匹配的默认风格，
        避免浅色卡片一打开就被反相成夜色。用户手动选过之后不再自动改。 */
    handleCanvasBaseTheme(base) {
      if (this._canvasThemeSaved) return;
      const normalized = base === 'light' ? 'light' : 'dark';
      const preferred = normalized === 'light' ? 'chapel' : 'codex';
      if (this.canvasTheme === preferred) return;
      this.canvasTheme = preferred;
      this.postCanvasTheme();
    },

    /** 把当前风格投给 iframe；iframe 内的样式只认 data-ml-theme */
    postCanvasTheme() {
      return this.postPreviewMessage({
        __microLesson: 'theme',
        theme: this.canvasTheme === 'chapel' ? 'chapel' : 'codex'
      });
    },

    /**
     * 把画布缩放比投给 iframe：动画按设计尺寸（1080×1440）渲染后整体缩小，
     * iframe 里的「开启配音声音 / 播放」叠层若按 17px 写死，手机上只有 5~6px。
     * 桥接收到后按 1/scale 放大，保证微信里看得清、点得到。
     */
    postViewportScale() {
      /* 舞台尚未量到尺寸时 canvasScale 会兜底成 1（旋屏瞬间会抖动成 1 → 0.1），
         此时下发会把 iframe 叠层来回缩放；等量到真实尺寸再由 watcher 补发。 */
      if (!(this.canvasStageWidth > 0) || !(this.canvasStageHeight > 0)) return false;
      const scale = Number(this.canvasScale) || 1;
      return this.postPreviewMessage({
        __microLesson: 'viewport',
        scale: scale > 0 ? scale : 1
      });
    },

    teardownProofread() {
      this.clearProofreadToastTimer();
      this.clearProofreadApplyTimers();
      if (this._autoProofreadTimer) {
        clearTimeout(this._autoProofreadTimer);
        this._autoProofreadTimer = null;
      }
    },

    async loadSubtitlePermission() {
      /* 请求序号：切号后旧请求晚到也不能覆盖新账号的权限结果 */
      const seq = Number(this._subtitlePermissionSeq || 0) + 1;
      this._subtitlePermissionSeq = seq;
      const apply = (value) => {
        if (seq !== this._subtitlePermissionSeq) return false;
        this.dub.subtitlePermission = value;
        return true;
      };
      apply("checking");
      try {
        const token = localStorage.getItem("transweb-token") || "";
        const folderName = this.accessUserFolderName || localStorage.getItem("folderName") || "";
        if (!token || !folderName) {
          apply("denied");
          return;
        }
        /* gift.html 在挂载 reviewer 前已经把当前记录放进 __VIEWER__；
           作者身份可以直接用 record.folderName 与服务端 / 本地 folderName 比对，
           不依赖 getDataItem 是否及时返回。 */
        try {
          const viewer = typeof window !== "undefined" ? window.__VIEWER__ : null;
          const preloaded = viewer && viewer.record
            ? viewer.record
            : (typeof window !== "undefined" ? window.__ML_CURRENT_RECORD__ : null);
          const ownerFolder = preloaded && preloaded.folderName;
          /* 作品记录已由 app / gift 页预载：folderName 与本地账号一致即可先确认作者，
             不等接口往返；写操作仍由服务端按 folderName 校验。 */
          if (ownerFolder && folderName && String(ownerFolder) === String(folderName)) {
            if (apply("allowed")) this.accessAuthorConfirmed = true;
            return;
          }
        } catch (error) {
          /* 忽略预载记录异常，继续走接口校验 */
        }
        const recordId = this.getCurrentRecordId();
        const api = typeof window !== "undefined" ? window.aigcInterface : null;
        if (!recordId || !api || typeof api.getDataItem !== "function") {
          apply("denied");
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
            apply("denied");
            done();
          }, 8000);
          try {
            api.getDataItem(
              recordId,
              (result, record) => {
                const owner = String((record && record.folderName) || "");
                apply(owner && owner === String(folderName) ? "allowed" : "denied");
                done();
              },
              () => {
                apply("denied");
                done();
              }
            );
          } catch (error) {
            apply("denied");
            done();
          }
        });
      } catch (error) {
        apply("denied");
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
      /* gift.html / viewer.html 会把当前记录挂到 window.__VIEWER__，
         独立贺卡页用 ?id= 传记录 id，不能只认 dataId / recordId。 */
      try {
        const viewer = typeof window !== "undefined" ? window.__VIEWER__ : null;
        if (viewer) {
          const viewerId = viewer.dataId || (viewer.record && viewer.record._id) || "";
          if (viewerId) return String(viewerId);
        }
        const preloaded = typeof window !== "undefined" ? window.__ML_CURRENT_RECORD__ : null;
        if (preloaded && preloaded._id) return String(preloaded._id);
      } catch (error) {
        /* 忽略 */
      }
      try {
        if (
          typeof WebTool !== "undefined" &&
          WebTool &&
          typeof WebTool.urlQuery === "function"
        ) {
          const queryId = WebTool.urlQuery(location.href, "dataId") ||
            WebTool.urlQuery(location.href, "recordId");
          if (queryId) return String(queryId);
        }
      } catch (error) {
        /* 忽略 */
      }
      /* gift.html?id=<questionData._id>：该页的 id 就是记录 id */
      try {
        const path = String((typeof location !== "undefined" && location.pathname) || "");
        if (/\/gift\.html$/i.test(path)) {
          const giftId = (typeof WebTool !== "undefined" && WebTool && typeof WebTool.urlQuery === "function")
            ? WebTool.urlQuery(location.href, "id")
            : new URLSearchParams(location.search).get("id");
          if (giftId) return String(giftId);
        }
      } catch (error) {
        /* 忽略 */
      }
      return "";
    },

    /* ---------- 页眉分享 / 氛围动作 ---------- */
    showCardShareHint(text) {
      this.cardShareHint = text || '';
      if (this._shareHintTimer) clearTimeout(this._shareHintTimer);
      this._shareHintTimer = setTimeout(() => {
        this._shareHintTimer = null;
        this.cardShareHint = '';
      }, 2400);
    },

    copyCardLinkFallback(url) {
      if (typeof WebTool !== 'undefined' && WebTool && typeof WebTool.copyString === 'function') {
        WebTool.copyString(url);
        return true;
      }
      const input = document.createElement('textarea');
      input.value = url;
      input.setAttribute('readonly', 'readonly');
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      document.body.appendChild(input);
      input.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(input);
      return ok;
    },

    async copyCardLink() {
      /* 分享入口统一指向独立贺卡页，而不是当前预览地址 */
      const url = this.buildPosterShareUrl();
      if (!url) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(url);
          this.showCardShareHint('祝福链接已复制');
          return;
        } catch (error) {
          /* 权限 / 非安全上下文时继续走兼容复制 */
        }
      }
      try {
        const ok = this.copyCardLinkFallback(url);
        this.showCardShareHint(ok ? '祝福链接已复制' : '复制失败，请手动复制地址栏链接');
      } catch (error) {
        this.showCardShareHint('复制失败，请手动复制地址栏链接');
      }
    },

    async shareCard() {
      const url = this.buildPosterShareUrl();
      const title = (this.accountData && this.accountData.title) || '一张圣诞贺卡';
      const text = (this.accountData && this.accountData.description) || '拆开这张只写给你的圣诞贺卡。';
      if (navigator.share) {
        try {
          await navigator.share({ title: title, text: text, url: url });
          return;
        } catch (error) {
          if (error && error.name === 'AbortError') return;
        }
      }
      await this.copyCardLink();
    },

    toggleCardVibe() {
      const next = this.canvasTheme === 'chapel' ? 'codex' : 'chapel';
      this.chooseCanvasTheme(next);
      this.showCardShareHint('已切换到' + (next === 'chapel' ? '晨光' : '圣夜') + '氛围');
    },

    /* ---------- 作品访问控制：手机号 / 解锁时间 / 拆开密码 ---------- */
    normalizeAccessPhone(value) {
      let digits = String(value || '').replace(/\D/g, '');
      if (digits.length === 13 && digits.indexOf('86') === 0) digits = digits.slice(2);
      return digits;
    },

    maskAccessPhone(value) {
      const digits = this.normalizeAccessPhone(value);
      if (!digits) return '';
      if (digits.length <= 4) return digits;
      return digits.slice(0, 3) + '****' + digits.slice(-4);
    },

    readAccessAccounts(serverData) {
      const list = [];
      const push = (value) => {
        const phone = this.normalizeAccessPhone(value);
        if (phone && list.indexOf(phone) === -1) list.push(phone);
      };
      const source = serverData && typeof serverData === 'object'
        ? (serverData.data && typeof serverData.data === 'object' ? serverData.data : serverData)
        : null;
      const serverAccountFields = source
        ? [source.account, source.phone, source.mobile, source.username, source.name].filter(Boolean)
        : [];
      if (serverAccountFields.length) {
        /* 服务端登录态是权威来源：有服务端账号时不再混入可能属于上一个账号的本地缓存 */
        push(source.account);
        push(source.phone);
        push(source.mobile);
        push(source.username);
        push(source.name);
        return list;
      }
      try {
        push(localStorage.getItem('account'));
        push(localStorage.getItem('userName'));
      } catch (error) {
        /* 忽略存储异常 */
      }
      try {
        const info = JSON.parse(localStorage.getItem('userInfo') || '{}');
        if (info && typeof info === 'object') {
          push(info.account);
          push(info.phone);
          push(info.mobile);
          push(info.username);
          push(info.name);
        }
      } catch (error) {
        /* userInfo 损坏时只用其他来源 */
      }
      return list;
    },

    readAccessAccount() {
      const list = this.readAccessAccounts();
      this.accessCurrentAccounts = list;
      return list[0] || '';
    },

    /**
     * 从 /user/getLoginInfo 读取当前登录态。
     * gift.html 的登录回调只写 folderName / token，不一定同步 account / userInfo；
     * 仅看 localStorage 会把「刚登录的接收人」误判成旧账号。
     */
    refreshAccessSession() {
      if (this._accessSessionPending) return;
      let token = '';
      try {
        token = localStorage.getItem('transweb-token') || '';
      } catch (error) {
        token = '';
      }
      const api = typeof window !== 'undefined' ? window.aigcInterface : null;
      if (!token || !api || typeof api.getUserInfo !== 'function') return;
      /* 请求序号：连续切号 / 慢网络时只采纳最后一次响应，避免旧账号覆盖新账号 */
      const seq = Number(this._accessSessionSeq || 0) + 1;
      this._accessSessionSeq = seq;
      this._accessSessionPending = true;
      try {
        api.getUserInfo((response) => {
          if (seq !== this._accessSessionSeq) return;
          this._accessSessionPending = false;
          if (!response || Number(response.ret) !== 0 || !response.data) return;
          this.applyAccessSession(response.data);
        });
      } catch (error) {
        if (seq === this._accessSessionSeq) this._accessSessionPending = false;
      }
    },

    applyAccessSession(data) {
      const info = data && data.data && typeof data.data === 'object' ? data.data : (data || {});
      const previous = this.accessCurrentAccounts.join('|');
      const accounts = this.readAccessAccounts(info);
      this.accessCurrentAccounts = accounts;
      this.accessCurrentAccount = accounts[0] || '';
      if (info.folderName) {
        this.accessUserFolderName = String(info.folderName);
        this.accessFolderVerified = true;
      }
      /* 顺手修复 gift.html 登录后 localStorage 中 account / userInfo 未同步的问题 */
      try {
        if (info.account) localStorage.setItem('account', String(info.account));
        const oldInfo = JSON.parse(localStorage.getItem('userInfo') || '{}');
        localStorage.setItem('userInfo', JSON.stringify(Object.assign({}, oldInfo || {}, info)));
      } catch (error) {
        /* 隐私模式 / 存储禁用时忽略 */
      }
      if (accounts.join('|') !== previous) {
        this.accessAuthorConfirmed = false;
        this.accessUnlocked = false;
        this._accessGranted = false;
        this.accessPasswordInput = '';
        this.accessPasswordError = '';
      }
      this.loadSubtitlePermission();
    },

    /**
     * 访问密码哈希：仅作为前端 UI 门禁，不能替代服务端鉴权。
     * 同一输入统一 NFC 规范化，避免组合字符导致「同一密码不同哈希」。
     * MurmurHash 不可用时返回空串，由保存 / 校验流程给出明确错误，绝不降级为明文。
     */
    hashAccessPassword(value) {
      const text = String(value === undefined || value === null ? '' : value);
      if (!text) return '';
      try {
        const hashApi = typeof MurmurHash !== 'undefined' ? MurmurHash : (typeof window !== 'undefined' ? window.MurmurHash : null);
        if (hashApi && typeof hashApi.rule === 'function') {
          const normalized = typeof text.normalize === 'function' ? text.normalize('NFC') : text;
          return String(hashApi.rule(normalized, 31));
        }
      } catch (error) {
        /* 哈希不可用时由保存 / 校验流程给出明确提示 */
      }
      return '';
    },

    formatAccessInput(stamp) {
      const time = Number(stamp) || 0;
      if (!time) return '';
      const date = new Date(time);
      const pad = (value) => String(value).padStart(2, '0');
      return (
        date.getFullYear() + '-' +
        pad(date.getMonth() + 1) + '-' +
        pad(date.getDate()) + 'T' +
        pad(date.getHours()) + ':' +
        pad(date.getMinutes())
      );
    },

    syncAccessConfigFromData() {
      const data = this.accountData || {};
      const raw = data.access && typeof data.access === 'object' ? data.access : {};
      const phone = this.normalizeAccessPhone(
        raw.recipientPhone || raw.phone || data.recipientPhone || data.phone || ''
      );
      const unlockAt = Number(raw.unlockAt || data.unlockAt || 0) || 0;
      const passwordHash = String(raw.passwordHash || data.passwordHash || '').trim();
      if (this.accessConfig && this.accessConfig.passwordHash !== passwordHash) {
        this.accessUnlocked = false;
        this.accessPasswordInput = '';
        this.accessPasswordError = '';
      }
      this.accessConfig = {
        recipientPhone: phone,
        unlockAt: unlockAt,
        passwordHash: passwordHash
      };
      const accounts = this.readAccessAccounts();
      this.accessCurrentAccounts = accounts;
      this.accessCurrentAccount = accounts[0] || '';
      if (!this.accessUserFolderName) {
        this.accessUserFolderName = localStorage.getItem('folderName') || '';
      }
    },

    openAccessSettings() {
      if (!this.canGeneratePoster) return;
      const config = this.accessSettings;
      this.accessForm = {
        phone: config.recipientPhone || '',
        unlockAtText: this.formatAccessInput(config.unlockAt),
        password: '',
        clearPassword: false
      };
      this.accessFormError = '';
      this.accessSaveMessage = '';
      this.accessOpen = true;
    },

    closeAccessSettings() {
      if (this.accessSaving) return;
      this.accessOpen = false;
      this.accessFormError = '';
      this.accessSaveMessage = '';
      this.accessForm.password = '';
    },

    async saveAccessSettings() {
      if (this.accessSaving) return;
      if (!this.canGeneratePoster) {
        this.accessFormError = '只有当前作品记录的创建者可以设置权限。';
        return;
      }
      const phone = this.normalizeAccessPhone(this.accessForm.phone);
      if (phone && phone.length !== 11) {
        this.accessFormError = '接收人手机号需要是 11 位手机号，或留空。';
        return;
      }
      let unlockAt = 0;
      const unlockText = String(this.accessForm.unlockAtText || '').trim();
      if (unlockText) {
        const stamp = new Date(unlockText).getTime();
        if (!isFinite(stamp) || stamp <= 0) {
          this.accessFormError = '解锁时间格式不正确，请重新选择。';
          return;
        }
        unlockAt = stamp;
      }
      let passwordHash = this.accessSettings.passwordHash;
      const password = String(this.accessForm.password || '');
      if (this.accessForm.clearPassword) passwordHash = '';
      if (password.trim()) {
        if (password.trim().length < 4) {
          this.accessFormError = '拆开密码至少需要 4 个字符。';
          return;
        }
        passwordHash = this.hashAccessPassword(password.trim());
        if (!passwordHash) {
          this.accessFormError = '当前环境缺少 MurmurHash，无法加密密码，请刷新后重试。';
          return;
        }
      }
      const recordId = this.getCurrentRecordId();
      if (!recordId) {
        this.accessFormError = '未找到当前作品记录，无法保存权限设置；请从作品页重新打开。';
        return;
      }
      const nextAccess = {
        recipientPhone: phone,
        unlockAt: unlockAt,
        passwordHash: passwordHash
      };
      const nextAccountData = Object.assign({}, this.accountData, {
        access: nextAccess
      });
      this.accessSaving = true;
      this.accessFormError = '';
      this.accessSaveMessage = '';
      try {
        const origin =
          typeof window !== 'undefined' &&
          window.webCpu &&
          window.webCpu.documentPrefix
            ? window.webCpu.documentPrefix
            : location.origin;
        const documentId = (() => {
          try {
            return typeof WebTool !== 'undefined' && WebTool && WebTool.urlQuery
              ? WebTool.urlQuery(location.href, 'id') || ''
              : new URLSearchParams(location.search).get('id') || '';
          } catch (error) {
            return '';
          }
        })();
        const response = await fetch(origin + '/user/updateQuestionData', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'transweb-token': localStorage.getItem('transweb-token') || ''
          },
          body: JSON.stringify({
            id: recordId,
            documentId: documentId,
            result: JSON.stringify(nextAccountData)
          })
        });
        const responseText = await response.text();
        let data = null;
        try {
          data = responseText ? JSON.parse(responseText) : null;
        } catch (error) {
          if (response.status === 404) {
            throw new Error('保存接口返回 404：服务端尚未加载 /user/updateQuestionData，请重启或部署服务后重试。');
          }
          throw new Error('保存接口返回了非 JSON 响应（HTTP ' + response.status + '），请检查服务端是否已加载新路由。');
        }
        if (!data || Number(data.ret) !== 0) {
          throw new Error((data && data.message) || '数据库更新失败');
        }
        this.accessConfig = nextAccess;
        this.accessCurrentAccount = this.readAccessAccount();
        try {
          this.accountData.access = nextAccess;
        } catch (error) {
          /* accountData 被冻结时只更新本地 accessConfig */
        }
        this.accessSaveMessage = '权限设置已保存。';
        this.accessForm.password = '';
        this.accessForm.clearPassword = false;
        if (this._accessCloseTimer) clearTimeout(this._accessCloseTimer);
        this._accessCloseTimer = setTimeout(() => {
          this._accessCloseTimer = null;
          if (!this.accessSaving) this.accessOpen = false;
        }, 900);
      } catch (error) {
        this.accessFormError = (error && error.message) || '权限设置保存失败。';
      } finally {
        this.accessSaving = false;
      }
    },

    submitAccessPassword() {
      const input = String(this.accessPasswordInput || '').trim();
      if (!input) {
        this.accessPasswordError = '请输入拆开密码。';
        return;
      }
      const hash = this.hashAccessPassword(input);
      if (!hash) {
        this.accessPasswordError = '当前环境缺少 MurmurHash，无法校验密码，请刷新后重试。';
        return;
      }
      if (hash === this.accessSettings.passwordHash) {
        this.accessUnlocked = true;
        this.accessPasswordInput = '';
        this.accessPasswordError = '';
        this.onAccessGranted();
      } else {
        this.accessPasswordError = '密码不正确，请再试一次。';
      }
    },

    onAccessGranted() {
      if (this._accessGranted) return;
      this._accessGranted = true;
      this._attachmentChecked = false;
      this.syncScript();
      this.loadMiniMaxConfig();
      this.$nextTick(() => {
        /* 锁卡时 .tl-stage-header 不可见，mounted 阶段可能拿不到 host；
           放行后补挂一次头部操作条与配音面板，作者第二列控件才会出现。 */
        this.mountHeader();
        this.mountDubPanel();
        this.observeCanvasStage();
        this.scheduleLoadNarrationAttachment();
        this.postViewportScale();
      });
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
          this.cacheDubAudio(newSignature, {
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
      this.cancelSubtitlePreviewSync();
      const auto = !!this._autoSaveInFlight;
      if (!blob) {
        this.dub.savingSubtitles = false;
        if (auto) this.finishNarrationAutoSave();
        else this.setDubHint("压缩包内容为空，未保存。");
        return;
      }
      if (this.dub.subtitlePermission !== "allowed") {
        this.dub.savingSubtitles = false;
        this.applyNarration(!auto);
        if (auto) this.finishNarrationAutoSave();
        else this.setDubHint("当前不是作品创建者：未保存附件，仅同步到本次动画。");
        return;
      }
      const recordId = this.getCurrentRecordId();
      if (!recordId) {
        this.dub.savingSubtitles = false;
        this.applyNarration(!auto);
        if (auto) this.finishNarrationAutoSave();
        else this.setDubHint("找不到当前作品记录：未保存附件，仅同步到本次动画。");
        return;
      }
      const token = typeof localStorage !== "undefined"
        ? localStorage.getItem("transweb-token") || ""
        : "";
      if (!token) {
        this.dub.savingSubtitles = false;
        this.applyNarration(!auto);
        if (auto) this.finishNarrationAutoSave();
        else this.setDubHint("登录状态已失效：未保存附件，仅同步到本次动画。");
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
          "已保存字幕、配音与背景音乐 · " + this.dubDoneCount + " 段音频。";
        this.dub.subtitleDirty = false;
        this.dub.subtitleSynced = true;
        this.dub.savingSubtitles = false;
        if (auto) {
          /* 自动保存只在整批生成完后触发一次：同步动画并更新完成文案 */
          this._autoSaveErrorNotified = false;
          this.applyNarration(false);
          this.setDubHint(
            "全部 " + this.dubDoneCount + " 句配音已自动保存并同步（含字幕与背景音乐）。"
          );
          if (this.autoDub.visible) {
            this.autoDub.message =
              "共 " + this.dubDoneCount + " 句，已自动保存并同步到动画（含字幕与背景音乐）。";
          }
          this.finishNarrationAutoSave();
        } else {
          this.applyNarration(true);
          this.setDubHint("已保存字幕、配音与背景音乐附件 " + attachment + "，并同步到动画。");
        }
      } catch (error) {
        this.dub.savingSubtitles = false;
        if (auto) {
          if (!this._autoSaveErrorNotified) {
            this._autoSaveErrorNotified = true;
            this.setDubHint(
              "自动保存失败：" +
                ((error && error.message) || "请稍后重试") +
                "；配音仍保留在当前页面，可稍后点「同步配音&字幕」。"
            );
          }
          this.finishNarrationAutoSave();
        } else {
          this.applyNarration(true);
          this.setDubHint(
            "附件保存失败：" +
              ((error && error.message) || "请稍后重试") +
              "；已仅同步到本次动画。"
          );
        }
      }
    },

    /**
     * 打开作品时读取 questionData.attachment，下载并解压 ZIP：
     * subtitles.json 还原字幕文本，音频文件按序号 / cN / manifest 映射到 cue。
     */
    /**
     * 附件加载要等 iframe / 字幕脚本就绪：画布未挂好时先恢复音频，
     * 随后的 narration postMessage 会丢，且 code 变化还可能把刚恢复的音频清掉。
     */
    scheduleLoadNarrationAttachment(attempt) {
      if (!this.accessAllowed) return;
      if (this._attachmentLoading || this._attachmentChecked) {
        this._attachmentPendingLoad = false;
        return;
      }
      this._attachmentPendingLoad = true;
      const tries = Number(attempt) || 0;
      if (!this.iframeReady && tries < 15) {
        if (!this.dub.dataLoading) {
          this.dub.dataLoading = true;
          this.dub.dataLoadState = 'loading';
          this.dub.dataLoadMessage = '等画面亮起来后加载字幕和配音…';
        }
        this._attachmentScheduleTimer = setTimeout(() => {
          this._attachmentScheduleTimer = null;
          this.scheduleLoadNarrationAttachment(tries + 1);
        }, 400);
        return;
      }
      this._attachmentScheduleTimer = null;
      this._attachmentPendingLoad = false;
      this.loadNarrationAttachment();
    },

    /**
     * 用 XHR 下载二进制附件（responseType=arraybuffer），带 30s 超时。
     * 微信 iOS WKWebView 的 fetch() 拉 application/zip 会挂起且无超时，
     * XHR 兼容性更好、能明确超时/失败，不会让加载流程永远停在「加载中」。
     */
    downloadAttachmentBuffer(url, token) {
      return new Promise((resolve, reject) => {
        let xhr = null;
        try {
          xhr = new XMLHttpRequest();
        } catch (error) {
          reject(new Error("当前浏览器不支持附件下载"));
          return;
        }
        let timer = null;
        let settled = false;
        const finish = (fn, arg) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          fn(arg);
        };
        timer = setTimeout(() => {
          try { xhr.abort(); } catch (error) { /* 忽略 */ }
          finish(reject, new Error("附件下载超时，请检查网络后重试"));
        }, 30000);
        xhr.open("GET", url, true);
        xhr.responseType = "arraybuffer";
        if (token) {
          try { xhr.setRequestHeader("transweb-token", token); } catch (error) { /* 忽略 */ }
        }
        xhr.onload = () => {
          const status = xhr.status || 0;
          if (status >= 200 && status < 300) {
            const buffer = xhr.response;
            if (buffer && buffer.byteLength > 0) {
              finish(resolve, buffer);
            } else {
              finish(reject, new Error("附件内容为空"));
            }
          } else {
            finish(reject, new Error("附件读取失败（HTTP " + status + "）"));
          }
        };
        xhr.onerror = () => {
          finish(reject, new Error("附件下载失败，请检查网络"));
        };
        xhr.onabort = () => {
          finish(reject, new Error("附件下载已取消"));
        };
        try {
          xhr.send();
        } catch (error) {
          finish(reject, error);
        }
      });
    },

    /** app 更新 versionList / 当前版本记录后：刷新作者权限、第一列头部按钮与附件上下文 */
    handleCurrentRecordChanged(event) {
      const detail = event && event.detail;
      if (detail && detail._id) {
        try {
          window.__ML_CURRENT_RECORD__ = Object.assign({}, window.__ML_CURRENT_RECORD__ || {}, detail);
        } catch (error) {
          /* 忽略 */
        }
      }
      /* 让旧的在途附件请求失效；重新开始加载当前记录 */
      this._attachmentLoadSeq = Number(this._attachmentLoadSeq || 0) + 1;
      this._attachmentLoading = false;
      this._attachmentChecked = false;
      this.dub.dataLoading = false;
      this.dub.dataLoadState = 'idle';
      this.dub.dataLoadMessage = '';
      this.scheduleHeaderState();
      this.loadSubtitlePermission();
      this.$nextTick(() => {
        if (this.accessAllowed) this.loadNarrationAttachment();
      });
    },

    async loadNarrationAttachment() {
      if (!this.accessAllowed) {
        this.dub.dataLoadState = 'locked';
        this.dub.dataLoadMessage = '这张贺卡暂时锁着，验证通过后再加载字幕和配音。';
        return;
      }
      if (this._attachmentLoading || this._attachmentChecked) return;
      const loadSeq = Number(this._attachmentLoadSeq || 0) + 1;
      this._attachmentLoadSeq = loadSeq;
      this._attachmentLoading = true;
      this.dub.timelineAudioReady = false;
      this.dub.timelineAudioResolved = false;
      /* 不在这里重置 subtitlePermission：权限由 loadSubtitlePermission 统一维护，
         避免把已经确认的作者身份又压回 checking。 */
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
          /* 版本切换 / 新生成过程中记录 id 可能尚未落地：安静处理，
             不再向界面抛出缺失记录提示；等记录上下文到达后由事件重试。 */
          this._attachmentChecked = true;
          this.dub.dataLoadState = "idle";
          this.dub.dataLoadMessage = "";
          this.dub.dataLoading = false;
          return;
        }
        const origin = typeof location !== "undefined" ? location.origin : "";
        let record = null;
        /* 分享 / 匿名打开时没有 token，也要能读已保存的配音：
           record 优先复用 appCode 或 viewer 已经查到的记录（含 folderName + attachment）。 */
        const preloaded = typeof window !== "undefined"
          ? window.__ML_CURRENT_RECORD__ ||
            (window.__VIEWER__ && window.__VIEWER__.record)
          : null;
        if (preloaded && String(preloaded._id || "") === String(recordId)) {
          record = preloaded;
        } else {
          const condition = encodeURIComponent(JSON.stringify({ _id: recordId }));
          const queryUrl = origin + "/user/queryQuestionData?table=questionData&condition=" +
            condition + "&pageSize=1";
          const headers = token ? { "transweb-token": token } : undefined;
          const response = await fetch(queryUrl, { headers });
          const payload = await response.json();
          record = payload && payload.ret === 0 &&
            Array.isArray(payload.data) ? payload.data[0] : null;
        }
        if (loadSeq !== this._attachmentLoadSeq) return;
        const attachment = record && String(record.attachment || "").trim();
        const ownerFolder = String((record && record.folderName) || "");
        const currentFolder = typeof localStorage !== "undefined"
          ? String(localStorage.getItem("folderName") || "")
          : "";
        /* 免登录只放开「读取」；「同步字幕保存」仍要求创建者登录态。 */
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
        this.dub.dataLoadMessage = "正在下载配音附件…";
        const buffer = await this.downloadAttachmentBuffer(fileUrl, token);
        if (loadSeq !== this._attachmentLoadSeq) return;
        this.dub.dataLoadMessage = "正在解压字幕和配音数据…";
        const JSZip = await this.loadJSZip();
        const zip = await JSZip.loadAsync(buffer);
        const subtitleCues = await this.readAttachmentSubtitles(zip);
        if (loadSeq !== this._attachmentLoadSeq) return;
        const previousCodeHash = this.dub.codeHash;
        const signature = this.applyAttachmentSubtitles(subtitleCues);
        /* 先还原 background-music.*，它不能混进逐句配音列表 */
        const allNames = Object.keys(zip.files || {});
        const musicEntryName = allNames.filter(
          (name) => !zip.files[name].dir && /(^|\/)background-music\.[^/]+$/i.test(name)
        )[0];
        if (!musicEntryName && this._bgmFile) {
          this.clearBackgroundMusic();
        }
        if (musicEntryName) {
          try {
            const musicBlob = await zip.files[musicEntryName].async("blob");
            const musicBase = String(musicEntryName).split("/").pop() || "background-music.mp3";
            const musicExt = (musicBase.split(".").pop() || "mp3").toLowerCase();
            const musicMime = musicExt === "wav" ? "audio/wav"
              : (musicExt === "m4a" || musicExt === "aac") ? "audio/mp4"
              : (musicExt === "ogg" || musicExt === "opus") ? "audio/ogg"
              : musicExt === "webm" ? "audio/webm"
              : musicExt === "flac" ? "audio/flac"
              : "audio/mpeg";
            await this.setBackgroundMusicFile(musicBlob, {
              name: musicBase,
              mime: musicMime,
              quiet: true
            });
          } catch (error) {
            /* 背景音乐损坏不影响字幕 / 配音还原 */
          }
        }
        const names = allNames
          .filter((name) => {
            const entry = zip.files[name];
            return entry && !entry.dir &&
              !/(^|\/)background-music\.[^/]+$/i.test(name) &&
              /\.(mp3|wav|m4a|aac|ogg|opus|webm|flac)$/i.test(name);
          })
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const entries = this.mapAttachmentAudio(names);
        const nextAudio = Object.assign({}, this.dub.audio);
        const nextStatus = Object.assign({}, this.dub.status);
        let count = 0;
        for (let i = 0; i < entries.length; i += 1) {
          if (loadSeq !== this._attachmentLoadSeq) return;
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
        this.scheduleNarrationLevelRefresh();
        if (this.dubAudioCache && this.dub.codeHash) {
          this.cacheDubAudio(this.dub.codeHash, {
            audio: Object.assign({}, nextAudio),
            status: Object.assign({}, nextStatus),
            voice: this.dub.voice
          });
        }
        /* 附件里的字幕文本和当前代码一致时不要再重建 code：
           重写 accountData.code 会触发 codeBase64Url watcher 整页重载 iframe，
           播放中表现为画面黑一下、配音被重置。只有文本/句长真的变了才重载。 */
        if (signature && signature !== previousCodeHash) {
          this.commitAttachmentCode(signature);
        }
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
        if (loadSeq !== this._attachmentLoadSeq) return;
        this.dub.dataLoadState = "loaded";
        this.dub.dataLoadMessage =
          "已加载字幕和配音" + (count ? " · " + count + " 段音频" : "") + "。";
        this.dub.dataLoading = false;
        if (restored && count) {
          this._timelineAuditRepaired = false;
          this.scheduleAutoProofread(0, { source: 'load' });
        }
        /* 移动端加载附件后页面通常是暂停态；显式从 0 秒尝试播放一次，
           被自动播放策略拦截时由桥接显示「开启声音」按钮 */
        if (restored && this.dubDoneCount) this.scheduleLoadedNarrationPlayback();
      } catch (error) {
        if (loadSeq !== this._attachmentLoadSeq) return;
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
        if (loadSeq === this._attachmentLoadSeq) {
          this._attachmentLoading = false;
          this.dub.dataLoading = false;
          this.closeAudioMetaContext();
          if (!restored && !this.dubDoneCount && this.scriptCues.length) {
            this.autoDubStartTimer = setTimeout(() => {
              this.autoDubStartTimer = null;
              this.maybeAutoDub();
            }, 350);
          }
        }
      }
    },

    /**
     * reviewer 的 scoped 样式是否真正生效。
     * 这里同时看根容器自身的 padding / 纸色背景 / align-items——三条规则都只来自
     * 本文件的 <style>，任意两条命中即可确认样式已经应用；只看 .spec-kicker 的
     * letter-spacing 会因 access 门控 / 元素暂缺而误判。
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
        const hits = (padding > 0 ? 1 : 0) + (hasPaper ? 1 : 0) + (aligned ? 1 : 0);
        return hits >= 2;
      } catch (error) {
        return false;
      }
    },

    /**
     * 首屏防闪烁：scoped 样式确认生效前，根节点保持 visibility:hidden，
     * 只让内联样式的 .tl-boot-splash 覆盖显示。
     * 注意：这里没有「轮询若干帧后强行显示」的兜底——慢设备 / 微信 WebView 上样式
     * 晚到时，宁可多显示一会儿加载底，也绝不把无样式正文放出来。
     */
    revealShellWhenStyled(tries) {
      const count = Number(tries) || 0;
      const root = (this.$refs && this.$refs.shellRoot) || this.$el;
      if (!root || !root.style) return;
      if (this.isShellScopedStyleApplied(root)) {
        this.finishShellReveal();
        return;
      }
      /* 前 2s 逐帧检查，之后降频到 200ms；不设「超时即显示」，避免无样式闪烁 */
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
      /* gift 页还盖着拆礼物层时，等它发 tl-gift-open 再让贺卡入场；
         直接打开 viewer / 无 gift 层时立即入场。 */
      const giftLayer = document.getElementById('viewerState');
      const giftCovering = !!(giftLayer &&
        !giftLayer.classList.contains('is-hidden') &&
        giftLayer.getAttribute('aria-hidden') !== 'true');
      if (!giftCovering) this.playShellReveal();
      try {
        window.dispatchEvent(new CustomEvent('tl-shell-ready', { detail: { component: 'christmas-card-reviewer' } }));
      } catch (error) {
        /* 忽略：老浏览器没有 CustomEvent 构造器 */
      }
    },

    playShellReveal() {
      if (!this.shellReady) return;
      this.shellReveal = false;
      if (this._shellRevealClassTimer) {
        clearTimeout(this._shellRevealClassTimer);
        this._shellRevealClassTimer = null;
      }
      /* 下一帧再加 class，确保连续触发时动画能重新开始 */
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          this.shellReveal = true;
          this._shellRevealClassTimer = setTimeout(() => {
            this._shellRevealClassTimer = null;
            this.shellReveal = false;
          }, 720);
        });
      } else {
        this.shellReveal = true;
        this._shellRevealClassTimer = setTimeout(() => {
          this._shellRevealClassTimer = null;
          this.shellReveal = false;
        }, 720);
      }
    },

    isMobileBrowser() {
      try {
        const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
        if (/Android|iPhone|iPad|iPod|Mobile|MicroMessenger|WeChat/i.test(ua)) return true;
        return /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
      } catch (error) {
        return false;
      }
    },

    /**
     * 加载作品保存的字幕 / 配音后，PC / 移动端页面通常都停在暂停态：
     * 等 iframe 就绪、narration 回执后从 0 秒尝试播放一次。
     * 自动播放被浏览器拦截时，桥接会在画布内显示「点击开启配音声音」。
     */
    scheduleLoadedNarrationPlayback(attempt) {
      const tries = Number(attempt) || 0;
      if (!this.iframeReady) {
        if (tries < 15) {
          setTimeout(() => this.scheduleLoadedNarrationPlayback(tries + 1), 400);
        }
        return;
      }
      if (!this.dub.acked && tries < 12) {
        this.queueNarration();
        setTimeout(() => this.scheduleLoadedNarrationPlayback(tries + 1), 500);
        return;
      }
      /* 连续音轨还在解码 / 合成时先等它准备好，避免从 0 秒开始播放却错过开头 */
      if (!this.dub.timelineAudioResolved && tries < 30) {
        setTimeout(() => this.scheduleLoadedNarrationPlayback(tries + 1), 500);
        return;
      }
      /* 默认暂停：加载完配音后停在 0 秒，等用户点播放键（不再自动播放） */
      this.postPlaybackControl('pause');
      this.playerPlaying = false;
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

    /**
     * 字幕输入时防抖自动同步：改完 420ms 没有继续输入就送进 iframe，
     * 不必再等用户点按钮；持久化仍由「同步配音&字幕」保存到作品记录。
     */
    scheduleSubtitlePreviewSync() {
      if (this._subtitlePreviewTimer) {
        clearTimeout(this._subtitlePreviewTimer);
        this._subtitlePreviewTimer = null;
      }
      this._subtitlePreviewTimer = setTimeout(() => {
        this._subtitlePreviewTimer = null;
        this.syncSubtitlePreview();
      }, 420);
    },

    cancelSubtitlePreviewSync() {
      if (this._subtitlePreviewTimer) {
        clearTimeout(this._subtitlePreviewTimer);
        this._subtitlePreviewTimer = null;
      }
    },

    syncSubtitlePreview() {
      if (!this.scriptCues.length) return false;
      if (this.scriptCues.some((cue) => !String(cue.text || '').trim())) {
        return false;
      }
      /* 只改文本时走轻量消息：不重投 narration，避免页面 setNarration
         把播放时间重置到 0 秒；iframe 未就绪才退回完整的 narration 队列。 */
      const cues = this.scriptCues.map((cue) => ({
        id: cue.id,
        text: cue.text
      }));
      if (!this.iframeReady) {
        this.queueNarration();
      } else if (!this.postPreviewMessage({ __microLesson: 'subtitle-text', cues: cues })) {
        this.queueNarration();
      }
      this.dub.subtitleSynced = true;
      this.dub.hint = '最新字幕已自动同步到动画；点「同步配音&字幕」保存到作品记录。';
      this.scheduleDubPanelState();
      return true;
    },

    applyNarration(notify, options) {
      const keepDirty = !!(options && options.keepDirty);
      this.cancelSubtitlePreviewSync();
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
      if (!keepDirty) this.dub.subtitleDirty = false;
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

      /**
       * 拖动进度条：
       * 1. 先暂停动画和宿主配音，避免「播放中的 rAF 渲染」和「seek 重绘」并发；
       * 2. 拖动过程中只更新滑块 / 时间文案，不往 iframe 发 seek（每移动一次都
       *    重绘整张 Leafer 画布会累积渲染压力，弱设备/微信会直接白屏）；
       * 3. 松手只发一次 seek，再按拖动前状态恢复播放。
       */
      onSeekStart(event) {
        if (!this.iframeReady || !this.playerTotal || this.isRecording || this.recordingBusy) return;
        this.seeking = true;
        this.seekWasPlaying = this.playerPlaying !== false;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch (error) {
          /* 忽略 */
        }
        this.pauseHostTimelineAudioForSeek();
        if (this.seekWasPlaying) {
          this.postPreviewMessage({ __microLesson: 'pause' });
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
          /* seek 与 play 走同一个 postMessage 队列，页面先定位再继续，不会丢帧 */
          this.postPreviewMessage({ __microLesson: 'play' });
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

      /** 一次性把最终时间发给动画页，并同步宿主音轨位置 */
      commitSeek(time) {
        const target = Math.max(0, Number(time) || 0);
        this.lastSeekAt = Date.now();
        this.postPreviewMessage({ __microLesson: 'seek', time: target });
        if (this._hostTimelineAudio) {
          try { this._hostTimelineAudio.currentTime = target; } catch (error) { /* 忽略 */ }
        }
        this.syncBackgroundMusic();
      },

      pauseHostTimelineAudioForSeek() {
        if (this._bgmAudio) {
          try { this._bgmAudio.pause(); } catch (error) { /* 忽略 */ }
        }
        if (!this._hostTimelineAudio) return;
        try { this._hostTimelineAudio.pause(); } catch (error) { /* 忽略 */ }
      },

      /**
       * 动画播放 / 暂停二合一：发 toggle 给动画页，等它回推 playback 再切图标。
       * 录制期间按钮是 disabled 的，这里再兜一层，避免误触。
       */
      /**
       * iOS 宿主配音音轨（WebAudio）：iframe 回传 8kHz PCM（Int16），
       * 宿主用手势内创建的 AudioContext + AudioBufferSourceNode 播放。
       * 不碰 blob/data URL（iOS 对 blob 媒体 URL 支持不稳），
       * 8kHz AudioBuffer 仅 ~5.2MB（<audio> 会解成 44.1kHz 内部缓冲 ~14MB）。
       */
      /** 释放上一轮宿主整轨 audio：暂停、清 src、load()，并吊销 blob URL。 */
      destroyHostTimelineAudio() {
        if (this._hostAudioWatchdog) {
          clearInterval(this._hostAudioWatchdog);
          this._hostAudioWatchdog = null;
        }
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
        /* 新整轨到达前先释放旧 audio 和旧 blob，避免反复配音时解码缓冲叠加 */
        this.destroyHostTimelineAudio();
        try {
          const blob = new Blob([bytes], { type: 'audio/wav' });
          this._hostTimelineUrl = URL.createObjectURL(blob);
          const audio = new Audio(this._hostTimelineUrl);
          audio.preload = 'auto';
          audio.setAttribute('playsinline', '');
          audio.setAttribute('webkit-playsinline', '');
          audio.setAttribute('data-ml-host-timeline', '1');
          /* 微信 / iOS 对不在 DOM 里的 <audio> 偶尔会中断播放，挂一个 1px
             不可见元素，既不影响布局也能让 WebView 稳定持有媒体会话。 */
          audio.style.cssText = 'position:fixed;left:-2px;top:-2px;width:1px;height:1px;opacity:0;pointer-events:none;';
          audio.addEventListener('ended', () => {
            /* 单轨提前结束时按当前画面时间补播，避免后几段彻底无声 */
            if (this.playerPlaying && this.playerTime < this._hostTimelineDuration - 0.5) {
              this.syncHostTimelineAudio();
            }
          });
          document.body.appendChild(audio);
          this._hostTimelineAudio = audio;
        } catch (error) {
          this._hostTimelineAudio = null;
        }
        const pcmLevel = this.computePcmLevel(bytes);
        if (pcmLevel && pcmLevel.activeRms > 0) {
          this._narrationLevel = pcmLevel;
          this.syncBackgroundMusic();
        }
        /* 微信偶尔会在播放中暂停/结束底层 <audio>（画面和字幕还在走）；
           1s 看门狗只做「恢复播放 / 按画面时间补播」，不重排时间轴。 */
        if (this._hostAudioWatchdog) clearInterval(this._hostAudioWatchdog);
        this._hostAudioWatchdog = setInterval(() => {
          const current = this._hostTimelineAudio;
          if (!current || !this.playerPlaying) return;
          if (current.ended) {
            const target = Math.min(
              Math.max(0, Number(this.playerTime) || 0),
              Math.max(0, (Number(current.duration) || this._hostTimelineDuration) - 0.2)
            );
            try { current.currentTime = target; } catch (error) { /* 忽略 */ }
            if (current.paused) {
              const p = current.play();
              if (p && typeof p.catch === 'function') p.catch(() => {});
            }
            return;
          }
          if (current.paused) {
            const p = current.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        }, 1000);
        this._hostTimelineRate = sampleRate || 8000;
        this._hostTimelineDuration = Math.max(0, (bytes.byteLength - 44) / 2 / (sampleRate || 8000));
        this.updateHostAudioDebug();
        /* 释放 44 段 base64 data URL（转成 blob URL 供试听用），
           是微信 WKWebView 白屏的最大内存来源（UTF-16 字符串 ~8MB）。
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

      updateHostAudioDebug() {
        /* 播放中每 50ms 都会被 syncHostTimelineAudio 调用；写到非响应式字段，
           避免每次都触发 dubPanelState / 浮窗整棵组件重渲染。 */
        const a = this._hostTimelineAudio;
        this._hostAudioDebug = {
          ready: !!a,
          paused: a ? (a.paused ? 1 : 0) : null,
          currentTime: a ? Math.round((a.currentTime || 0) * 100) / 100 : 0,
          errorCode: a && a.error ? a.error.code : 0,
          playError: this._hostPlayError || ''
        };
      },

      /** 手势内解锁宿主配音 <audio>：一次 play() 连续播完整轨（避开逐句多次 play 被拦）。 */
      unlockHostTimelineAudio() {
        if (!this.narrationHostAudioRuntime) return false;
        const audio = this._hostTimelineAudio;
        if (!audio) return false;
        try {
          if (audio.paused) {
            const p = audio.play();
            if (p && typeof p.catch === 'function') {
              p.catch((err) => {
                this._hostPlayError = (err && err.name) || 'unknown';
                this.updateHostAudioDebug();
              });
            }
          }
        } catch (error) {
          this._hostPlayError = (error && error.name) || 'throw';
          return false;
        }
        this.updateHostAudioDebug();
        return true;
      },

      /** 跟随动画时间同步宿主整轨配音（seek / pause；开场卡期间暂停等动画真正开始）。 */
      syncHostTimelineAudio() {
        /* 背景音乐跟随主时间轴；即使没有宿主配音运行时也要同步 */
        this.syncBackgroundMusic();
        if (!this.narrationHostAudioRuntime) return;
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
          this.updateHostAudioDebug();
          return;
        }
        try {
          /* 只向前跳（音频落后），且只在明显落后时才跳：旧时钟快进会把小阈值打成连续 seek，
             听起来就是「声音被压缩」；绝不 seek 回去（避免同一小段反复重播）。 */
          if (target > (Number(audio.currentTime) || 0) + 2.5) {
            audio.currentTime = target;
            this._hostSeekCount = (this._hostSeekCount || 0) + 1;
          }
        } catch (error) { /* 忽略 */ }
        if (audio.ended && target < (Number(audio.duration) || this._hostTimelineDuration) - 0.2) {
          try { audio.currentTime = target; } catch (error) { /* 忽略 */ }
        }
        if (audio.paused) {
          const p = audio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        this.updateHostAudioDebug();
      },

      togglePlayback() {
        if (this.isRecording || this.recordingBusy) return;
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return;
        /* 动画重新开始时收掉试听音频，和「试听前先暂停动画」成对，避免反向重叠 */
        if (!this.playerPlaying) {
          this.stopDubPreview();
          this.unlockHostTimelineAudio();
          this.unlockBackgroundMusic();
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
        if (this._bgmAudio) {
          try { this._bgmAudio.currentTime = 0; } catch (error) { /* 忽略 */ }
        }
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
        if (this._hostTimelineAudio) {
          try { this._hostTimelineAudio.currentTime = Number(time) || 0; } catch (error) { /* 忽略 */ }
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
        if (this._bgmAudio) {
          try { this._bgmAudio.pause(); } catch (error) { /* 忽略 */ }
        }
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
          try {
            this.dubPreviewAudio.removeAttribute('src');
            this.dubPreviewAudio.load();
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
        if (!this.accessAllowed) return;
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
          ((this.accountData && this.accountData.title) || '贺卡') + '-口播稿.txt';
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

      revokeAudioEntryUrl(entry) {
        if (!entry || typeof entry.url !== 'string') return;
        if (entry.url.indexOf('blob:') !== 0) return;
        try { URL.revokeObjectURL(entry.url); } catch (error) { /* 忽略 */ }
      },

      /** 吊销一组配音条目的 blob URL；keepAudio 中仍引用的 URL 会跳过。 */
      revokeDubAudioUrls(audio, keepAudio) {
        if (!audio) return;
        const keep = new Set();
        if (keepAudio) {
          for (const id in keepAudio) {
            const entry = keepAudio[id];
            if (entry && typeof entry.url === 'string' && entry.url.indexOf('blob:') === 0) {
              keep.add(entry.url);
            }
          }
        }
        for (const id in audio) {
          const entry = audio[id];
          if (!entry || typeof entry.url !== 'string') continue;
          if (entry.url.indexOf('blob:') !== 0 || keep.has(entry.url)) continue;
          try { URL.revokeObjectURL(entry.url); } catch (error) { /* 忽略 */ }
        }
      },

      /**
       * 配音音频缓存只保留最近 4 个版本；淘汰时吊销对应 blob URL，
       * 避免反复生成 / 切版本把几十段音频一直留在内存里。
       */
      cacheDubAudio(signature, payload) {
        if (!signature || !this.dubAudioCache) return;
        this.dubAudioCache.set(signature, payload);
        while (this.dubAudioCache.size > 4) {
          const oldestKey = this.dubAudioCache.keys().next().value;
          if (oldestKey === signature) break;
          const oldest = this.dubAudioCache.get(oldestKey);
          this.dubAudioCache.delete(oldestKey);
          this.revokeDubAudioUrls(oldest && oldest.audio, this.dub.audio);
        }
      },

      teardownDubbing() {
        this.stopDubPreview();
        this.cancelSubtitlePreviewSync();
        this.destroyHostTimelineAudio();
        this.destroyBackgroundMusic();
        this.revokeDubAudioUrls(this.dub && this.dub.audio);
        if (this.dubAudioCache) {
          for (const entry of this.dubAudioCache.values()) {
            this.revokeDubAudioUrls(entry && entry.audio);
          }
          this.dubAudioCache.clear();
        }
        if (this._audioMetaCache) {
          this._audioMetaCache.clear();
          this._audioMetaCache = null;
        }
        if (this._audioMetaInflight) {
          this._audioMetaInflight.clear();
          this._audioMetaInflight = null;
        }
        this.closeAudioMetaContext();
        if (this._releaseUrlTimer) {
          clearTimeout(this._releaseUrlTimer);
          this._releaseUrlTimer = null;
        }
        if (this.dubRetryTimer) {
          clearTimeout(this.dubRetryTimer);
          this.dubRetryTimer = null;
        }
        if (this._autoSaveTimer) {
          clearTimeout(this._autoSaveTimer);
          this._autoSaveTimer = null;
        }
        if (this._autoSaveWatchdogTimer) {
          clearTimeout(this._autoSaveWatchdogTimer);
          this._autoSaveWatchdogTimer = null;
        }
        this._autoSaveInFlight = false;
        this._autoSaveRequested = false;
        this._autoSaveAgain = false;
        if (this.autoDubStartTimer) {
          clearTimeout(this.autoDubStartTimer);
          this.autoDubStartTimer = null;
        }
        if (this.autoDubHideTimer) {
          clearTimeout(this.autoDubHideTimer);
          this.autoDubHideTimer = null;
        }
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

          var canvasTapRelayInstalled = false;

          /**
           * 移动端点画布切换播放控件：画布里任何“非控件”点击都转发给宿主。
           * 兜底音频 / 解锁按钮带 data-capture-ignore，不会误触发切换。
           */
          function installCanvasTapRelay() {
            if (canvasTapRelayInstalled) return;
            canvasTapRelayInstalled = true;
            document.addEventListener('click', function(event) {
              var target = event && event.target;
              try {
                if (target && typeof target.closest === 'function') {
                  if (target.closest('[data-capture-ignore]')) return;
                  if (target.closest('#__ml_narration_unlock__')) return;
                }
              } catch (error) {
                /* 忽略 */
              }
              postToParent('canvas-tap', null, 'tap', {});
            }, true);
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
            var hint = message ? String(message) : '请稍后再试；如果一直打不开，可以刷新页面或换一个浏览器。';
            if (hint.length > 180) hint = hint.slice(0, 180) + '…';
            setInjectedLoadingContent('这张贺卡暂时没有亮起来', hint);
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
                setInjectedLoadingContent('灯亮得慢了一点', '雪还在路上，请稍候…');
              }
            }, 6000);

            window.setTimeout(function() {
              if (sceneReadyNotified || loadingProblemReported) return;
              var firstError = pageErrorHistory && pageErrorHistory.length
                ? pageErrorHistory[0]
                : null;
              if (firstError) {
                loadingProblemReported = true;
                setInjectedLoadingContent(
                  '画面暂时停住了',
                  '点右上角「异常」可以看看发生了什么。'
                );
                return;
              }
              setInjectedLoadingContent(
                '画面还没有亮起来',
                '刷新页面再试一次；也可以点右上角「异常」查看原因。'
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

          var canvasBaseThemeCache = '';
          var canvasBaseThemeInconclusive = false;
          var canvasBaseThemeProbeTimer = null;
          var canvasBaseThemeProbeAttempts = 0;

          /** 卡片自身的底色（生成页通常写在 body 上）：晨光 / 圣夜相对它反转。
              桥接脚本可能在 <head> 里执行，此时还量不到 body 背景；量不到就不要缓存，
              等 DOMContentLoaded / load 后再探测。 */
          function detectCanvasBaseTheme() {
            var html = document.documentElement;
            if (!html) return 'dark';
            if (canvasBaseThemeCache) return canvasBaseThemeCache;
            var cached = html.getAttribute('data-ml-base-theme');
            if (cached === 'light' || cached === 'dark') {
              canvasBaseThemeCache = cached;
              return cached;
            }
            /* 先临时摘掉已应用的主题，量到的才是卡片自己的底色 */
            var applied = html.getAttribute('data-ml-theme');
            if (applied) {
              try { html.removeAttribute('data-ml-theme'); } catch (error) { /* 忽略 */ }
            }
            var color = pageBackgroundColor();
            var match = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(color || '');
            if (!match) {
              if (applied) {
                try { html.setAttribute('data-ml-theme', applied); } catch (error) { /* 忽略 */ }
              }
              canvasBaseThemeInconclusive = true;
              return 'dark';
            }
            canvasBaseThemeInconclusive = false;
            var luminance = (0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3])) / 255;
            var theme = luminance > 0.55 ? 'light' : 'dark';
            canvasBaseThemeCache = theme;
            try { html.setAttribute('data-ml-base-theme', theme); } catch (error) { /* 忽略 */ }
            if (applied) {
              try { html.setAttribute('data-ml-theme', applied); } catch (error) { /* 忽略 */ }
            }
            return theme;
          }

          /** 只有「目标主题与卡片底色相反」时才需要反相画布。 */
          function canvasThemeNeedsInvert() {
            var html = document.documentElement;
            if (!html) return false;
            var base = html.getAttribute('data-ml-base-theme');
            var theme = html.getAttribute('data-ml-theme');
            return (base === 'dark' && theme === 'chapel') ||
              (base === 'light' && theme === 'codex');
          }

          var announcedCanvasBaseTheme = '';

          /** 把卡片底色告诉宿主：没有手动偏好时，浅色卡片默认落到「晨光」。 */
          function announceCanvasBaseTheme() {
            try {
              var base = detectCanvasBaseTheme();
              if (canvasBaseThemeInconclusive) {
                scheduleCanvasBaseThemeProbe();
                return;
              }
              if (base === announcedCanvasBaseTheme) return;
              announcedCanvasBaseTheme = base;
              /* 底色晚到时，按已知主题补建包裹层 / 背景 */
              if (canvasThemeNeedsInvert()) {
                ensureCanvasThemeWrap();
                watchCanvasThemeWrap();
                try { ensurePageBackground(); } catch (error) { /* 忽略 */ }
              }
              postToParent('theme-base', null, 'theme', { base: base });
            } catch (error) {
              /* 忽略 */
            }
          }

          function scheduleCanvasBaseThemeProbe() {
            if (canvasBaseThemeCache || canvasBaseThemeProbeTimer) return;
            canvasBaseThemeProbeAttempts += 1;
            if (canvasBaseThemeProbeAttempts > 25) {
              /* 始终量不到（页面全透明）：按默认夜色处理，避免长期没有主题 */
              canvasBaseThemeCache = 'dark';
              try { document.documentElement.setAttribute('data-ml-base-theme', 'dark'); } catch (error) { /* 忽略 */ }
              announcedCanvasBaseTheme = '';
              announceCanvasBaseTheme();
              return;
            }
            canvasBaseThemeProbeTimer = setTimeout(function() {
              canvasBaseThemeProbeTimer = null;
              announceCanvasBaseTheme();
              if (!canvasBaseThemeCache) scheduleCanvasBaseThemeProbe();
            }, 120);
          }

          /* ------------------------------------------------------------------------
           * 4.1 画布风格滤镜
           * 「圣夜 / 晨光」在预览里由注入 CSS 的 filter 表现；截图 / 录制直接读
           * canvas 像素，不会带上 CSS 滤镜。若这里不补同一条滤镜，晨光会变成
           * 「纸白背景 + 未反相的浅色内容」，成片和网页上看到的画面完全不同。
           * 滤镜值从 canvas 的计算样式读取，保证只有注入 CSS 一处权威定义。
           * ---------------------------------------------------------------------- */
          function canvasThemeFilter(canvas) {
            try {
              if (!canvas || !window.getComputedStyle) return 'none';
              /* 晨光的 filter 挂在包裹层上，优先读包裹层；圣夜 / 无包裹时读 canvas */
              var wrap = canvas.closest ? canvas.closest('#__ml_canvas_theme_wrap__') : null;
              var target = wrap || canvas;
              var style = window.getComputedStyle(target);
              var filter = style && style.filter ? style.filter : 'none';
              if (!filter || filter === 'none') return 'none';
              return filter;
            } catch (error) {
              return 'none';
            }
          }

          var canvasThemeWrapObserver = null;

          /**
           * 微信 / X5 对 canvas 直接套 filter 会出现整块白屏。
           * 把页面里的 canvas 收进一个 fixed 包裹层，只对包裹层做反相；
           * 这样样式仍然生效，但 canvas 本身不再带 filter。
           */
          function ensureCanvasThemeWrap() {
            if (!document.body) return null;
            var wrap = document.getElementById('__ml_canvas_theme_wrap__');
            if (!wrap) {
              wrap = document.createElement('div');
              wrap.id = '__ml_canvas_theme_wrap__';
              wrap.setAttribute('aria-hidden', 'true');
              document.body.insertBefore(wrap, document.body.firstChild);
            }
            var canvases = document.body.querySelectorAll('canvas');
            for (var i = 0; i < canvases.length; i += 1) {
              var canvas = canvases[i];
              if (canvas.parentNode === wrap) continue;
              try {
                wrap.appendChild(canvas);
              } catch (error) {
                /* 忽略 */
              }
            }
            return wrap;
          }

          function watchCanvasThemeWrap() {
            ensureCanvasThemeWrap();
            if (canvasThemeWrapObserver || typeof window.MutationObserver !== 'function' || !document.body) return;
            try {
              canvasThemeWrapObserver = new window.MutationObserver(function() {
                if (canvasThemeNeedsInvert()) {
                  ensureCanvasThemeWrap();
                }
              });
              canvasThemeWrapObserver.observe(document.body, { childList: true, subtree: false });
            } catch (error) {
              canvasThemeWrapObserver = null;
            }
          }

          function canvasContextFilterable(context) {
            try {
              return !!context && typeof context.filter === 'string';
            } catch (error) {
              return false;
            }
          }

          /* 把 canvas 画到导出画布时套用与预览一致的滤镜；不支持 ctx.filter 的
           * 浏览器退回原样绘制，至少不会阻断截图 / 录制。 */
          function drawCanvasMatchingTheme(context, canvas, x, y, width, height) {
            if (!context || !canvas) return;
            var filter = canvasContextFilterable(context) ? canvasThemeFilter(canvas) : 'none';
            var applied = filter !== 'none';
            if (applied) context.filter = filter;
            try {
              context.drawImage(canvas, x, y, width, height);
            } finally {
              if (applied) context.filter = 'none';
            }
          }

          /* ------------------------------------------------------------------------
           * 4.2 页面背景还原
           * 生成页通常把背景写成 body / html 上的 CSS 渐变或纯色，canvas 本身是
           * 透明的。截图与录制只读 canvas 像素，背景会退化成一种纯色，和网页上
           * 的渐变背景对不上。这里让浏览器自己把页面的 CSS 背景渲染成一张图
           * （SVG foreignObject，渐变 / 多层背景都能原样保留），再按画布同一套
           * 缩放铺到成片最底层；换风格（晨光会强制纸白底）或视口尺寸变化时
           * 自动重建。
           * ---------------------------------------------------------------------- */
          var pageBackgroundCache = {
            key: '',
            canvas: null,
            pending: false,
            failed: false
          };

          function pageBackgroundTransparentColor(color) {
            if (!color) return true;
            var value = String(color).replace(/\s+/g, '');
            if (value === 'transparent' || value === 'rgba(0,0,0,0)') return true;
            return /^rgba\([^)]*,0(?:\.0+)?\)$/.test(value);
          }

          function pageBackgroundStyleOf(node) {
            if (!node || !window.getComputedStyle) return null;
            var style = null;
            try { style = window.getComputedStyle(node); } catch (error) { return null; }
            if (!style) return null;
            var image = style.backgroundImage || 'none';
            var color = style.backgroundColor || '';
            var hasImage = !!image && image !== 'none';
            var hasColor = !!color && !pageBackgroundTransparentColor(color);
            if (!hasImage && !hasColor) return null;
            return {
              color: hasColor ? color : 'transparent',
              image: hasImage ? image : 'none',
              size: style.backgroundSize || 'auto',
              position: style.backgroundPosition || '0% 0%',
              repeat: style.backgroundRepeat || 'repeat',
              origin: style.backgroundOrigin || 'padding-box',
              clip: style.backgroundClip || 'border-box',
              blend: style.backgroundBlendMode || 'normal'
            };
          }

          function pageBackgroundCssText(style) {
            return 'background-color:' + style.color + ';'
              + 'background-image:' + style.image + ';'
              + 'background-size:' + style.size + ';'
              + 'background-position:' + style.position + ';'
              + 'background-repeat:' + style.repeat + ';'
              + 'background-origin:' + style.origin + ';'
              + 'background-clip:' + style.clip + ';'
              + 'background-blend-mode:' + style.blend + ';';
          }

          /* html 有背景时：先铺满 html，再在 body 盒内叠 body；
              html 没有背景时：body 背景会传播到整个画布，直接铺满视口。 */
          function pageBackgroundLayers() {
            var viewportWidth = Math.max(1, Math.round(window.innerWidth || 1));
            var viewportHeight = Math.max(1, Math.round(window.innerHeight || 1));
            var htmlStyle = pageBackgroundStyleOf(document.documentElement);
            var bodyStyle = pageBackgroundStyleOf(document.body);
            var layers = [];
            if (htmlStyle) {
              layers.push({ style: htmlStyle, left: 0, top: 0, width: viewportWidth, height: viewportHeight });
              if (bodyStyle && document.body && document.body.getBoundingClientRect) {
                var bodyRect = document.body.getBoundingClientRect();
                if (bodyRect.width > 0 && bodyRect.height > 0) {
                  layers.push({
                    style: bodyStyle,
                    left: bodyRect.left,
                    top: bodyRect.top,
                    width: bodyRect.width,
                    height: bodyRect.height
                  });
                }
              }
            } else if (bodyStyle) {
              layers.push({ style: bodyStyle, left: 0, top: 0, width: viewportWidth, height: viewportHeight });
            }
            return layers;
          }

          function pageBackgroundXmlEscape(value) {
            return String(value)
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;');
          }

          function pageBackgroundSvg(layers, width, height, pixelRatio) {
            if (!layers || !layers.length) return '';
            var parts = [];
            for (var i = 0; i < layers.length; i += 1) {
              var layer = layers[i];
              parts.push(
                '<div xmlns="http://www.w3.org/1999/xhtml" style="position:absolute;'
                + 'left:' + Math.round(layer.left) + 'px;top:' + Math.round(layer.top) + 'px;'
                + 'width:' + Math.max(1, Math.round(layer.width)) + 'px;'
                + 'height:' + Math.max(1, Math.round(layer.height)) + 'px;'
                + pageBackgroundXmlEscape(pageBackgroundCssText(layer.style)) + '"></div>'
              );
            }
            var outputWidth = Math.max(1, Math.round(width * pixelRatio));
            var outputHeight = Math.max(1, Math.round(height * pixelRatio));
            return '<svg xmlns="http://www.w3.org/2000/svg" width="' + outputWidth
              + '" height="' + outputHeight + '" viewBox="0 0 ' + width + ' ' + height + '">'
              + '<foreignObject x="0" y="0" width="' + width + '" height="' + height + '">'
              + '<div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;overflow:hidden;width:'
              + width + 'px;height:' + height + 'px;">'
              + parts.join('')
              + '</div></foreignObject></svg>';
          }

          function pageBackgroundSignature(layers, width, height, pixelRatio, theme) {
            var parts = [theme, pixelRatio, width + 'x' + height];
            for (var i = 0; i < layers.length; i += 1) {
              var layer = layers[i];
              parts.push([
                Math.round(layer.left), Math.round(layer.top),
                Math.round(layer.width), Math.round(layer.height),
                pageBackgroundCssText(layer.style)
              ].join(','));
            }
            return parts.join('|');
          }

          /**
           * 预渲染页面背景；同步返回已就绪的缓存，首次调用后异步生成。
           * 缓存键包含视口尺寸、像素比、风格和背景 CSS，背景变化会自动重建。
           */
          function ensurePageBackground() {
            var width = Math.max(1, Math.round(window.innerWidth || 1));
            var height = Math.max(1, Math.round(window.innerHeight || 1));
            var pixelRatio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
            var theme = 'codex';
            try { theme = document.documentElement.getAttribute('data-ml-theme') || 'codex'; } catch (error) { theme = 'codex'; }
            var layers = pageBackgroundLayers();
            if (!layers.length) {
              pageBackgroundCache.key = '';
              pageBackgroundCache.canvas = null;
              pageBackgroundCache.pending = false;
              pageBackgroundCache.failed = true;
              return null;
            }
            var key = pageBackgroundSignature(layers, width, height, pixelRatio, theme);
            if (pageBackgroundCache.key === key) return pageBackgroundCache.canvas;

            pageBackgroundCache.key = key;
            pageBackgroundCache.canvas = null;
            pageBackgroundCache.pending = true;
            pageBackgroundCache.failed = false;

            try {
              var svg = pageBackgroundSvg(layers, width, height, pixelRatio);
              if (!svg) {
                pageBackgroundCache.pending = false;
                pageBackgroundCache.failed = true;
                return null;
              }
              var image = new window.Image();
              image.onload = function() {
                pageBackgroundCache.pending = false;
                if (pageBackgroundCache.key !== key) return;
                try {
                  var canvas = document.createElement('canvas');
                  canvas.width = Math.max(1, Math.round(width * pixelRatio));
                  canvas.height = Math.max(1, Math.round(height * pixelRatio));
                  var context = canvas.getContext('2d');
                  if (!context) {
                    pageBackgroundCache.failed = true;
                    return;
                  }
                  context.drawImage(image, 0, 0, canvas.width, canvas.height);
                  pageBackgroundCache.canvas = canvas;
                } catch (error) {
                  pageBackgroundCache.failed = true;
                }
              };
              image.onerror = function() {
                pageBackgroundCache.pending = false;
                pageBackgroundCache.failed = true;
              };
              image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
            } catch (error) {
              pageBackgroundCache.pending = false;
              pageBackgroundCache.failed = true;
            }
            return null;
          }

          function paintPageBackground(context, left, top, width, height) {
            if (!context) return false;
            var image = pageBackgroundCache.canvas;
            if (!image || !image.width || !image.height) return false;
            try {
              context.drawImage(image, left, top, width, height);
              return true;
            } catch (error) {
              return false;
            }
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
            } catch (error) { /* 忽略 */ }
            /* 2 秒开场的镜像画布保持隐藏，避免在透明开场层下透出重影；
               录制合成时在这里手动加入，成片开头仍有完整开场。 */
            if (introState && introState.active) {
              var introMirror = document.getElementById('__ml_intro_mirror__');
              if (introMirror && introMirror.width && introMirror.height) {
                result.push({
                  canvas: introMirror,
                  left: 0,
                  top: 0,
                  width: vw,
                  height: vh
                });
              }
            }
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
                drawCanvasMatchingTheme(
                  context,
                  item.canvas,
                  item.left * sx,
                  item.top * sy,
                  item.width * sx,
                  item.height * sy
                );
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

            /* 先铺一层纯色兜底（保证任何情况下都没有透明底），再在上面按
               页面真实的 CSS 渐变 / 多层背景还原；背景图没就绪时只是纯色，
               不会出现半个透明画面。 */
            var explicitBackground = options.background || '';
            var background = explicitBackground || pageBackgroundColor();
            if (background) {
              context.fillStyle = background;
              context.fillRect(0, 0, output.width, output.height);
            }
            if (!explicitBackground) {
              try {
                ensurePageBackground();
                paintPageBackground(
                  context,
                  -minLeft * scale,
                  -minTop * scale,
                  Math.max(1, window.innerWidth || 1) * scale,
                  Math.max(1, window.innerHeight || 1) * scale
                );
              } catch (error) { /* 背景还原失败保留纯色底 */ }
            }

            for (var j = 0; j < items.length; j += 1) {
              var item = items[j];
              var offsetX = (item.rect.left - minLeft) * scale;
              var offsetY = (item.rect.top - minTop) * scale;
              try {
                drawCanvasMatchingTheme(
                  context,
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
            /* 录制只稳定拿到 canvas；这里优先按页面真实的 CSS 背景（含渐变、
               晨光的纸白底）逐帧还原，拿不到时再用纯色兜底，避免成片背景
               和网页上的动画背景不一致。 */
            var background = pageBackgroundColor() || '#08111b';
            try { ensurePageBackground(); } catch (error) { /* 背景预渲染失败走纯色 */ }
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
                try { ensurePageBackground(); } catch (error) { /* 尺寸 / 风格变化时重建 */ }
              }
              try {
                context.clearRect(0, 0, target.width, target.height);
                /* 先铺纯色兜底，再叠页面真实背景（渐变 / 多层背景 / 晨光
                   纸白底），保证任何一帧都不会比网页少一层背景。 */
                if (background) {
                  context.fillStyle = background;
                  context.fillRect(0, 0, target.width, target.height);
                }
                try {
                  paintPageBackground(context, offsetX, offsetY, drawWidth, drawHeight);
                } catch (error) { /* 背景还原失败保留纯色底 */ }
                drawCanvasMatchingTheme(context, sourceCanvas, offsetX, offsetY, drawWidth, drawHeight);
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
              /* BGM 走 WebAudio GainNode 旁路；不能再被 captureStream 按原始音量采一遍。
                 WebAudio 创建失败时不打这个标记，退回 captureStream 至少保证有 BGM。 */
              try {
                if (element.hasAttribute && element.hasAttribute('data-ml-background-music-web-audio')) continue;
              } catch (error) { /* 忽略 */ }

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

          function pickMimeType(preferred, hasAudio) {
            if (!window.MediaRecorder) return '';
            var candidates = [];
            /* 有音频时必须选带音频编解码器的 MIME；只写 video/webm;codecs=vp9
               会让 MediaRecorder 丢掉音频轨，导出就是无声视频。 */
            if (preferred && (!hasAudio || /opus|mp4a|aac/i.test(preferred))) {
              candidates.push(preferred);
            }
            candidates = candidates.concat(hasAudio ? [
              'video/webm;codecs=vp9,opus',
              'video/webm;codecs=vp8,opus',
              'video/webm',
              'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/mp4'
            ] : [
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

            /* 录制器启动前先把动画定格在 0 秒：即使父组件没来得及 seek，
               合成器抓到的首帧也必须是网页从头播放时的第一帧。 */
            try {
              if (window.MICRO && typeof window.MICRO.pause === 'function') {
                window.MICRO.pause();
              }
              if (window.MICRO && typeof window.MICRO.seek === 'function') {
                window.MICRO.seek(0);
              }
            } catch (error) {
              /* 老页面没有 MICRO 时继续录当前帧 */
            }

            /* 录制一律走合成器：即使开始录制的瞬间还没有 DOM 标签，标签也可能在
             * 录制过程中出现 / 更新，只有逐帧合成才能让整段视频都带标签。
             * 合成器不可用时退回直接录制 canvas，保证至少能录到动画本身。 */
            /* 录制成片也保留 2 秒开场：先让开场画面出现，再创建合成器，
               这样合成器的首帧就包含开场展签；开场期间动画保持在 0 秒。 */
            if (introConfig && introConfig.svg) {
              try { startIntro(true); } catch (error) { /* 开场失败不影响录制 */ }
            }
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

            var mimeType = pickMimeType(options.mimeType, !!(audioCapture && audioCapture.track));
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
                  /* 桥接自己创建的兜底音频 / 操作控件不算页面资源错误 */
                  try {
                    if (target.closest && target.closest('[data-capture-ignore]')) return;
                  } catch (error) { /* 忽略 */ }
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
              /* 首帧就绪后生成页的背景样式已经写进 DOM，补一次背景预渲染 */
              try { ensurePageBackground(); } catch (error) { /* 忽略 */ }
              startIntroAfterSceneReady();
              postToParent('scene-ready', null, 'sceneReady', {
                ready: true,
                engine: 'LeaferJS',
                renderer: 'Canvas 2D',
                width: canvas.width,
                height: canvas.height,
                painted: painted
              });
              return;
            }
            /* 极少数生成页在 canvas 创建前就暴露了可用 MICRO（或使用 DOM 渲染）。
             * 只要页面已经完成解析且 MICRO 有时长，就不让遮罩继续挡着。 */
            if (!canvases.length && microSceneReady() &&
              document.readyState !== 'loading') {
              sceneReadyNotified = true;
              hideInjectedLoadingOverlay();
              hideGeneratedStatusLayers();
              /* 首帧就绪后生成页的背景样式已经写进 DOM，补一次背景预渲染 */
              try { ensurePageBackground(); } catch (error) { /* 忽略 */ }
              startIntroAfterSceneReady();
              postToParent('scene-ready', null, 'sceneReady', {
                ready: true,
                engine: 'MICRO',
                renderer: 'DOM',
                width: window.innerWidth,
                height: window.innerHeight,
                painted: false
              });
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
            /* 提前把页面背景渲染成图，录制 / 截图开始时背景已经就绪，
               不会出现开头几帧是纯色、之后才切到渐变背景的跳变。 */
            try { ensurePageBackground(); } catch (error) { /* 背景预渲染失败走纯色 */ }
            postToParent('ready', null, 'ready', {
              ready: true,
              mediaRecorder: !!window.MediaRecorder,
              captureStream: !!(window.HTMLCanvasElement && window.HTMLCanvasElement.prototype.captureStream),
              canvasCount: document.querySelectorAll('canvas').length,
              sceneReady: sceneReadyNotified
            });
          }

          /* ==================================================================
           * 2 秒开场：经句展签 + 动画时钟按住
           * --------------------------------------------------------------------
           * 1. 首帧就绪后，用 iframe 覆盖画面，显示经句出处、经句原文与祝福主题；
           * 2. 开场期间持续把 MICRO 按在 0 秒，配音先缓存，开场结束后再投递；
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
            finished: false,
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
              + '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent}'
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
                + 'z-index:2147483600;overflow:hidden;background:transparent;pointer-events:none;';
              body.appendChild(overlay);
            }
            var frame = document.getElementById(INTRO_FRAME_ID);
            if (!frame) {
              frame = document.createElement('iframe');
              frame.id = INTRO_FRAME_ID;
              frame.title = '经句开场';
              frame.setAttribute('scrolling', 'no');
              frame.style.cssText = 'display:block;width:100%;height:100%;border:0;background:transparent;';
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
                + 'z-index:2147483599;pointer-events:none;display:none;';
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
              mirror.style.display = 'none';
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
            /* 每次开场（含重播 / 录制）都把字幕锁重新关上 */
            introState.finished = false;
            if (introState.active) {
              if (!replay) return true;
              /* 录制在开场中途启动时，重播一次完整 2 秒封面 */
              introState.replay = true;
              introState.startedAt = Date.now();
              hostSubtitleActiveIndex = -1;
              var replaySubtitle = document.getElementById('__ml_host_subtitle__');
              if (replaySubtitle) replaySubtitle.classList.remove('is-visible');
              document.documentElement.classList.add('__ml-intro-playing');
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
              hostSubtitleActiveIndex = -1;
              if (subtitleLayer) subtitleLayer.classList.remove('is-visible');
              document.documentElement.classList.add('__ml-host-subtitle');
              /* 页面自带的 #subtitle 在开场期间也隐藏，避免淡出时透出第一句 */
              document.documentElement.classList.add('__ml-intro-playing');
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
            introState.finished = true;
            document.documentElement.classList.remove('__ml-intro-playing');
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
                if (replay) {
                  if (typeof micro.replay === 'function') micro.replay();
                  else if (typeof micro.seek === 'function') micro.seek(0);
                  if (typeof micro.play === 'function') micro.play();
                } else {
                  /* 首次加载默认暂停：开场收起后停在 0 秒，等用户点画布中央播放键 */
                  if (typeof micro.seek === 'function') micro.seek(0);
                  if (typeof micro.pause === 'function') micro.pause();
                }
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
           * 生成页加载 Leafer 可能超过 2 秒，若从 HTML 解析就开始计时，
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
              /* 从运行时启动就压住页面自带字幕，直到开场收起 */
              document.documentElement.classList.add('__ml-intro-playing');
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
            /* 暂停 / 播放状态驱动画布中央播放键与「开始播放配音」按钮 */
            syncPlaybackOverlays(state);
            var key = (state.playing ? '1' : '0') + '|' + state.time + '|' + state.total;
            if (key === lastPlaybackKey) return;
            lastPlaybackKey = key;
            var payload = state;
            if (narrationFallback && narrationFallback.timelineAudio) {
              var timelineAudio = narrationFallback.timelineAudio;
              payload = {
                playing: state.playing,
                time: state.time,
                total: state.total,
                audioTime: round2(timelineAudio.currentTime || 0),
                audioPaused: !!timelineAudio.paused,
                audioDuration: isFinite(timelineAudio.duration) ? round2(timelineAudio.duration) : 0
              };
            } else if (narrationFallback && narrationFallback.timelineMode === 'webaudio') {
              payload = {
                playing: state.playing,
                time: state.time,
                total: state.total,
                audioTime: round2(webAudioOffsetAt(narrationFallback)),
                audioPaused: !narrationFallback.webPlaying,
                audioDuration: round2(narrationFallback.timelineDuration || 0)
              };
            }
            postToParent('playback', null, 'playback', payload);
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

          /* ------------------------------------------------------------------------
           * 背景音乐桥接：录制时把 BGM 挂进 iframe 的 DOM，MediaRecorder 的
           * captureStream 才会把它和配音一起录进去。平时只预加载、不播放。
           * ---------------------------------------------------------------------- */
          var backgroundMusicElement = null;
          var backgroundMusicObjectUrl = '';
          var backgroundMusicRecording = false;
          var backgroundMusicContext = null;
          var backgroundMusicSource = null;
          var backgroundMusicGain = null;

          function disposeBackgroundMusic() {
            if (backgroundMusicElement) {
              try { backgroundMusicElement.pause(); } catch (error) { /* 忽略 */ }
              try { backgroundMusicElement.removeAttribute('src'); backgroundMusicElement.load(); } catch (error) { /* 忽略 */ }
              try { if (backgroundMusicElement.parentNode) backgroundMusicElement.parentNode.removeChild(backgroundMusicElement); } catch (error) { /* 忽略 */ }
              backgroundMusicElement = null;
            }
            try { if (backgroundMusicSource) backgroundMusicSource.disconnect(); } catch (error) { /* 忽略 */ }
            try { if (backgroundMusicGain) backgroundMusicGain.disconnect(); } catch (error) { /* 忽略 */ }
            backgroundMusicSource = null;
            backgroundMusicGain = null;
            if (backgroundMusicContext) {
              try { backgroundMusicContext.close(); } catch (error) { /* 忽略 */ }
              backgroundMusicContext = null;
            }
            if (backgroundMusicObjectUrl) {
              try { URL.revokeObjectURL(backgroundMusicObjectUrl); } catch (error) { /* 忽略 */ }
              backgroundMusicObjectUrl = '';
            }
          }

          function setBackgroundMusicVolume(volume) {
            var value = Number(volume);
            if (!isFinite(value)) return;
            value = Math.max(0, Math.min(1, value));
            if (backgroundMusicGain) {
              try { backgroundMusicGain.gain.value = value; } catch (error) { /* 忽略 */ }
              if (backgroundMusicElement) {
                try { backgroundMusicElement.volume = 1; } catch (error) { /* 忽略 */ }
              }
              return;
            }
            if (backgroundMusicElement) {
              try { backgroundMusicElement.volume = value; } catch (error) { /* 忽略 */ }
            }
          }

          function playBackgroundMusic(time) {
            if (!backgroundMusicElement) return;
            if (backgroundMusicContext && backgroundMusicContext.state === 'suspended' &&
              typeof backgroundMusicContext.resume === 'function') {
              try {
                var resumeResult = backgroundMusicContext.resume();
                if (resumeResult && typeof resumeResult.catch === 'function') resumeResult.catch(function() {});
              } catch (error) { /* 忽略 */ }
            }
            if (time !== null && time !== undefined && isFinite(Number(time))) {
              try { backgroundMusicElement.currentTime = Math.max(0, Number(time)); } catch (error) { /* 忽略 */ }
            }
            var result = backgroundMusicElement.play();
            if (result && typeof result.catch === 'function') result.catch(function() {});
          }

          function syncBackgroundMusicRecording(action, data) {
            if (!backgroundMusicRecording || !backgroundMusicElement) return;
            if (action === 'play' || action === 'toggle') {
              if (action === 'toggle' && !backgroundMusicElement.paused) {
                try { backgroundMusicElement.pause(); } catch (error) { /* 忽略 */ }
                return;
              }
              playBackgroundMusic(null);
            } else if (action === 'pause') {
              try { backgroundMusicElement.pause(); } catch (error) { /* 忽略 */ }
            } else if (action === 'seek') {
              try {
                var target = Math.max(0, Number(data && data.time) || 0);
                if (backgroundMusicElement.duration) target = target % backgroundMusicElement.duration;
                backgroundMusicElement.currentTime = target;
              } catch (error) { /* 忽略 */ }
            } else if (action === 'replay') {
              playBackgroundMusic(0);
            }
          }

          function applyBackgroundMusicCommand(data) {
            var action = data && data.action;
            if (action === 'clear') {
              backgroundMusicRecording = false;
              disposeBackgroundMusic();
              return;
            }
            if (action === 'load') {
              if (!data.buffer) return;
              disposeBackgroundMusic();
              try {
                var blob = new Blob([data.buffer], { type: data.mime || 'audio/mpeg' });
                backgroundMusicObjectUrl = URL.createObjectURL(blob);
                var audio = new Audio(backgroundMusicObjectUrl);
                audio.loop = true;
                audio.preload = 'auto';
                audio.setAttribute('playsinline', '');
                audio.setAttribute('webkit-playsinline', '');
                audio.setAttribute('data-ml-background-music', '1');
                audio.style.cssText = 'position:fixed;left:-2px;top:-2px;width:1px;height:1px;opacity:0;pointer-events:none;';
                document.body.appendChild(audio);
                backgroundMusicElement = audio;
                audio.volume = 1;
                /* captureStream() 只听源文件、不认 volume；走 WebAudio GainNode 后，
                   录制旁路采到的是衰减后的 BGM，和配音保持真实比例。 */
                try {
                  var AudioCtx = window.AudioContext || window.webkitAudioContext;
                  if (AudioCtx) {
                    var bgmContext = new AudioCtx();
                    var bgmSource = bgmContext.createMediaElementSource(audio);
                    var bgmGain = bgmContext.createGain();
                    bgmGain.gain.value = Math.max(0, Math.min(1, Number(data.volume) || 0));
                    bgmSource.connect(bgmGain);
                    bgmGain.connect(bgmContext.destination);
                    backgroundMusicContext = bgmContext;
                    backgroundMusicSource = bgmSource;
                    backgroundMusicGain = bgmGain;
                    audio.setAttribute('data-ml-background-music-web-audio', '1');
                  }
                } catch (error) {
                  /* WebAudio 不可用时退回元素音量；录制可能听不出衰减 */
                  backgroundMusicContext = null;
                  backgroundMusicSource = null;
                  backgroundMusicGain = null;
                  try { audio.removeAttribute('data-ml-background-music-web-audio'); } catch (error) { /* 忽略 */ }
                }
                try { audio.load(); } catch (error) { /* 忽略 */ }
              } catch (error) {
                disposeBackgroundMusic();
              }
              backgroundMusicRecording = false;
              return;
            }
            if (action === 'volume') {
              setBackgroundMusicVolume(data.volume);
              return;
            }
            if (action === 'record-start') {
              backgroundMusicRecording = true;
              if (backgroundMusicElement) {
                setBackgroundMusicVolume(data.volume);
                playBackgroundMusic(0);
              }
              return;
            }
            if (action === 'record-stop') {
              backgroundMusicRecording = false;
              if (backgroundMusicElement) {
                try { backgroundMusicElement.pause(); } catch (error) { /* 忽略 */ }
                try { backgroundMusicElement.currentTime = 0; } catch (error) { /* 忽略 */ }
              }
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

            /* 画布风格切换只改 html 上的标记，由注入样式接管，不碰页面时间轴 */
            if (action === 'theme') {
              var nextTheme = data.theme === 'chapel' ? 'chapel' : 'codex';
              var baseTheme = detectCanvasBaseTheme();
              var needsInvert = (baseTheme === 'dark' && nextTheme === 'chapel') ||
                (baseTheme === 'light' && nextTheme === 'codex');
              /* 先建包裹层再切主题，避免 canvas 直接吃到 filter 的一瞬间白屏 */
              if (needsInvert) {
                ensureCanvasThemeWrap();
                watchCanvasThemeWrap();
              }
              try {
                document.documentElement.setAttribute('data-ml-theme', nextTheme);
              } catch (error) {
                /* 忽略 */
              }
              if (needsInvert) ensureCanvasThemeWrap();
              /* 目标底色会变化，背景图必须按新风格重建 */
              try { ensurePageBackground(); } catch (error) { /* 忽略 */ }
              return true;
            }

            /* 用户主动播放 / 暂停 / 重播（含宿主中央播放键、底部控制条）时先收起音频解锁按钮：
               它们只服务「已经在无声播放」，刚恢复播放或暂停的瞬间不该露脸；
               若确实仍是无声音播放，syncPlaybackOverlays / syncNarrationPlayback 会再摆出来。 */
            if (action === 'play' || action === 'pause' || action === 'toggle' || action === 'replay') {
              hideNarrationUnlockPrompt();
              if (startDubEl) startDubEl.style.display = 'none';
            }

            /* 开场期间只接受重播；播放 / 暂停 / 拖动先让开场走完 */
            if (introState.active) {
              if (action === 'replay') startIntro(true);
              return true;
            }
            syncBackgroundMusicRecording(action, data);
            /* 每次重播都重新走 2 秒开场，和其他结果查看器一致 */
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
              /* 跳转后页面可能恢复自己的配音，立刻压静音，避免和桥接叠成回音 */
              silencePageNarrationAudio();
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
          /* 移动端自动播放常被系统拦截：桥接改为主动接管配音，并在首次被
             拦截时显示画布内的「开启声音」按钮，用真实手势解锁播放。 */
          var narrationMobileRuntime = (function() {
            try {
              var ua = navigator.userAgent || '';
              if (/Android|iPhone|iPad|iPod|Mobile|MicroMessenger|WeChat/i.test(ua)) return true;
              /* iPadOS 13+ 默认桌面 UA */
              return /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
            } catch (error) {
              return false;
            }
          })();
          var narrationWechatRuntime = (function() {
            try {
              return /MicroMessenger/i.test(navigator.userAgent || '');
            } catch (error) {
              return false;
            }
          })();
          /* iOS 单独判：iPhone Safari / 微信都改走 WebAudio。opaque(data:) iframe 里
             blob:null 在 WebKit 上读不出（<audio> errorCode=4），而 iOS 设备 UA
            不会像 MicroMessenger 那样被改没，判定更稳。 */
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
          var narrationBlobUrls = [];
          /* 微信不带 <audio> 播放大文件（data URL 太大 / 解码受限），
             改用 WebAudio 直接播放 PCM 缓冲区，一次手势即可连续播放。 */
          var narrationTimelinePcm = null;
          var narrationTimelineRate = 0;
          var narrationTimelineDuration = 0;
          var narrationUnlockEl = null;
          var narrationUnlockedPosted = false;
          /* 画布按设计尺寸（如 1080×1440）渲染，再由宿主整体 transform 缩小；
             叠层按钮必须按 1/scale 放大，手机上才是 17px 级、可读可点的真实尺寸。
             宿主通过 {__microLesson:'viewport', scale} 下发当前缩放比。 */
          var narrationViewportScale = 1;

          function narrationOverlayFactor() {
            var scale = Number(narrationViewportScale);
            if (!(scale > 0) || scale >= 1) return 1;
            return 1 / scale;
          }

          function applyNarrationOverlayScale(el, baseTransform) {
            if (!el) return;
            var factor = narrationOverlayFactor();
            el.style.transform = baseTransform + (factor > 1 ? ' scale(' + factor.toFixed(4) + ')' : '');
          }

          function setNarrationViewportScale(scale) {
            var next = Number(scale);
            if (!(next > 0)) return;
            if (Math.abs(next - narrationViewportScale) < 0.001) return;
            narrationViewportScale = next;
            applyNarrationOverlayScale(narrationUnlockEl, 'translateX(-50%)');
            applyNarrationOverlayScale(centerPlayEl, 'translate(-50%,-50%)');
            applyNarrationOverlayScale(startDubEl, 'translateX(-50%)');
          }

          function narrationNumber(value) {
            var n = Number(value);
            return isFinite(n) ? n : 0;
          }

          /** 移动端 Safari / WebView 对大体积 data URL 音频不稳定，转 Blob URL 播放；
           * 微信里 blob:null 在部分 WebView 加载失败，保留原始 data URL。 */
          function narrationPlayableUrl(url) {
            if (!url || !isMobileNarrationDataUrl(url)) return url;
            if (narrationWechatRuntime || narrationIosRuntime) return url;
            try {
              var comma = url.indexOf(',');
              if (comma < 0) return url;
              var meta = url.slice(5, comma);
              var mime = (meta.split(';')[0] || 'audio/mpeg').trim();
              var base64 = /;base64/i.test(meta);
              var body = url.slice(comma + 1);
              var binary = base64 ? atob(body) : decodeURIComponent(body);
              var bytes = new Uint8Array(binary.length);
              for (var i = 0; i < binary.length; i += 1) {
                bytes[i] = binary.charCodeAt(i) & 0xff;
              }
              var blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
              narrationBlobUrls.push(blobUrl);
              return blobUrl;
            } catch (error) {
              return url;
            }
          }

          function isMobileNarrationDataUrl(url) {
            return typeof url === 'string' && /^data:audio\//i.test(url);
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
                leadTrim: narrationNumber(row.leadTrim),
                tailTrim: narrationNumber(row.tailTrim),
                speechDuration: narrationNumber(row.speechDuration),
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
                /* 页面只负责重排时间轴，声音统一由桥接兜底播放；
                   PC / 移动端都静音页面自带的配音 audio，避免双轨或页面播放被拦截 */
                silencePageNarrationAudio();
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
            /* 回执 count 用「段落总数」而不是「当前带 url 的段落数」：
               解码完成后会清空 url 释放 base64 内存（微信 WKWebView 白屏修复），
               若按 url 计数，清空后再回执会变成 0，宿主会误以为无配音、反复重投。 */
            var playable = Array.isArray(cues) ? cues.length : 0;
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

          /** 页面按提示词创建的配音 <audio>（带 data-ml-audio）或 src 与 cue 一致的元素 */
          function isPageNarrationAudio(el) {
            if (!el) return false;
            if (el.parentNode && el.parentNode.id === '__ml_narration_audio__') return false;
            try {
              if (el.getAttribute && el.getAttribute('data-ml-audio') !== null) return true;
            } catch (error) {
              /* 忽略 */
            }
            var src = '';
            try {
              src = el.currentSrc || el.src || el.getAttribute('src') || '';
            } catch (error) {
              src = '';
            }
            if (!src) return false;
            for (var i = 0; i < narrationCues.length; i += 1) {
              if (narrationCues[i].url && src === narrationCues[i].url) return true;
            }
            return false;
          }

          /**
           * 移动端桥接接管声音：页面自带的 <audio> 只保留播放时序，统一静音，
           * 避免和兜底音频叠成两遍，也避免页面阻塞时彻底没有声音。
           */
          function silencePageNarrationAudio() {
            var elements = document.querySelectorAll('audio, video');
            for (var i = 0; i < elements.length; i += 1) {
              var el = elements[i];
              if (!isPageNarrationAudio(el)) continue;
              try {
                el.muted = true;
              } catch (error) {
                /* 忽略 */
              }
            }
          }

          function hideNarrationUnlockPrompt() {
            var el = narrationUnlockEl;
            narrationUnlockEl = null;
            if (el && el.parentNode) {
              try {
                el.parentNode.removeChild(el);
              } catch (error) {
                /* 忽略 */
              }
            }
          }

          /** 是否有一路配音正在出声（页面自带 <audio> 或桥接兜底音轨） */
          function narrationAudibleAudioPlaying() {
            var list = document.querySelectorAll('audio');
            for (var i = 0; i < list.length; i += 1) {
              var audio = list[i];
              try {
                if (!audio.paused && !audio.ended && !audio.muted && Number(audio.volume) > 0) {
                  return true;
                }
              } catch (error) {
                /* 忽略 */
              }
            }
            return false;
          }

          /** 自动播放被系统拦截时，在画布内给一个真实手势入口。
              「开始播放配音」按钮已覆盖「播放中但没声音」的主路径，
              这里只在用户点过一次手势仍未解锁（narrationStarted）时显示兜底，
              避免两个解锁按钮同时出现。 */
          /** 不再显示「点击开启配音声音」按钮：播放中没声音时由手势解锁 + 自动重试兜底，
              避免一个显式按钮打断动画画面。 */
          function showNarrationUnlockPrompt() {
            hideNarrationUnlockPrompt();
          }


          function unlockNarrationAudio() {
            var fallback = narrationFallback;
            if (fallback) {
              for (var i = 0; i < fallback.entries.length; i += 1) {
                var entry = fallback.entries[i];
                entry.blockedAt = 0;
                try {
                  entry.audio.muted = false;
                  entry.audio.volume = 1;
                } catch (error) {
                  /* 忽略 */
                }
              }
            }
            try {
              var micro = window.MICRO;
              if (micro && typeof micro.play === 'function') micro.play();
            } catch (error) {
              /* 忽略 */
            }
            if (fallback && fallback.timelineMode === 'webaudio') {
              /* 点「开启配音声音」是 iframe 内的真实手势：建上下文 → 确认 running → 起播。 */
              if (ensureWebAudioContext(fallback)) {
                buildWebAudioBuffer(fallback);
                resumeWebAudioContext(fallback);
              }
            }
            var state = readPlaybackState();
            if (state) syncNarrationPlayback(state);
          }

          /* ==================================================================
           * 默认暂停 + 显眼播放入口
           * 页面加载后动画保持暂停；暂停时画布中央给一个大播放按钮，
           * 配音就绪时在画布上方给「开始播放配音」按钮。
           * 两个按钮都在 iframe 内，点击属于真实手势，能一次解锁动画 + 配音。
           * ================================================================== */
          var narrationStarted = false;
          var centerPlayEl = null;
          var startDubEl = null;

          function narrationAudioAvailable() {
            if (!narrationFallback || narrationFallback.building) return false;
            /* 微信 / iOS 走 WebAudio 单音轨：没有 timelineAudio 也没有逐句 entries，
               之前这里恒为 false，暂停态就不会出现「开始播放配音」入口。 */
            if (narrationFallback.timelineMode === 'webaudio') {
              return !!(narrationFallback.timelineDuration > 0 || narrationFallback.audioBuffer);
            }
            if (narrationFallback.timelineAudio) return true;
            return !!(narrationFallback.entries && narrationFallback.entries.length > 0);
          }

          /** 配音是否「没在出声」：WebAudio 看 ctx 是否 running，单音轨看是否 pause/ended，逐句看是否有任一在播 */
          function narrationAudioSilent() {
            var fallback = narrationFallback;
            if (!fallback) return true;
            if (fallback.timelineMode === 'webaudio') {
              return !narrationWebAudioRunning(fallback);
            }
            if (fallback.timelineAudio) {
              try {
                return !!(fallback.timelineAudio.paused || fallback.timelineAudio.ended);
              } catch (error) {
                return true;
              }
            }
            for (var i = 0; i < fallback.entries.length; i += 1) {
              var audio = fallback.entries[i] && fallback.entries[i].audio;
              if (!audio) continue;
              try {
                if (!audio.paused && !audio.ended) return false;
              } catch (error) {
                /* 忽略 */
              }
            }
            return true;
          }

          function hidePlaybackOverlays() {
            if (centerPlayEl) centerPlayEl.style.display = 'none';
            if (startDubEl) startDubEl.style.display = 'none';
          }

          function startPlaybackFromGesture(event) {
            if (event && typeof event.preventDefault === 'function') event.preventDefault();
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
            narrationStarted = true;
            hidePlaybackOverlays();
            hideNarrationUnlockPrompt();
            /* 用户手势内彻底解锁兜底音频，避免上一次 blockedAt 残留 */
            var fallback = narrationFallback;
            if (fallback) {
              for (var i = 0; i < fallback.entries.length; i += 1) {
                var entry = fallback.entries[i];
                entry.blockedAt = 0;
                try {
                  entry.audio.muted = false;
                  entry.audio.volume = 1;
                } catch (error) {
                  /* 忽略 */
                }
              }
            }
            var micro = window.MICRO;
            var state = readPlaybackState();
            try {
              if (micro && state && state.total > 0 && state.time >= state.total - 0.05) {
                if (typeof micro.replay === 'function') micro.replay();
              } else if (micro && typeof micro.play === 'function') {
                micro.play();
              }
            } catch (error) {
              /* 忽略 */
            }
            /* iOS host 模式：中央键在手势内点下，同步 postMessage 通知宿主，
               宿主在本消息回调里建 + resume 宿主 AudioContext（统一解锁入口）。 */
            if (fallback && fallback.timelineMode === 'host') {
              postToParent('host-unlock', null, 'narration', {});
            }
            /* 必须在同一个 click 手势里起播，不能等 50ms 轮询 */
            startNarrationFromGesture(state);
            var next = readPlaybackState();
            if (next) syncNarrationPlayback(next);
          }

          function ensureCenterPlayButton() {
            if (centerPlayEl) return centerPlayEl;
            centerPlayEl = document.createElement('button');
            centerPlayEl.type = 'button';
            centerPlayEl.id = '__ml_center_play__';
            centerPlayEl.setAttribute('data-capture-ignore', '');
            centerPlayEl.setAttribute('aria-label', '播放动画');
            centerPlayEl.innerHTML =
              '<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">' +
              '<path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>';
            centerPlayEl.style.cssText =
              'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);' +
              'z-index:2147483646;display:none;align-items:center;justify-content:center;' +
              'width:92px;height:92px;padding:0 0 0 6px;border:2px solid rgba(255,255,255,0.22);border-radius:50%;' +
              'background:rgba(8,16,29,0.78);color:#f4ead6;cursor:pointer;' +
              'box-shadow:0 22px 54px -18px rgba(2,8,23,0.9),0 1px 0 rgba(255,255,255,0.14) inset;' +
              'pointer-events:auto;-webkit-tap-highlight-color:transparent;touch-action:manipulation;';
            applyNarrationOverlayScale(centerPlayEl, 'translate(-50%,-50%)');
            centerPlayEl.addEventListener('click', startPlaybackFromGesture, false);
            document.body.appendChild(centerPlayEl);
            return centerPlayEl;
          }

          function ensureStartDubButton() {
            if (startDubEl) return startDubEl;
            startDubEl = document.createElement('button');
            startDubEl.type = 'button';
            startDubEl.id = '__ml_start_dub__';
            startDubEl.setAttribute('data-capture-ignore', '');
            startDubEl.setAttribute('aria-label', '开始播放配音');
            startDubEl.textContent = '开始播放配音';
            startDubEl.innerHTML =
              '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" ' +
              'style="vertical-align:-4px;margin-right:9px;flex:0 0 auto;">' +
              '<path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>' +
              '<span style="white-space:nowrap;">开始播放配音</span>';
            startDubEl.style.cssText =
              'position:fixed;left:50%;top:14%;transform:translateX(-50%);' +
              'z-index:2147483646;display:none;align-items:center;' +
              'padding:15px 26px;border:1px solid rgba(255,255,255,0.2);border-radius:999px;' +
              'background:rgba(8,16,29,0.92);color:#f4ead6;font:600 17px/1.2 ' +
              '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;' +
              'box-shadow:0 18px 44px -16px rgba(2,8,23,0.9);cursor:pointer;' +
              'pointer-events:auto;-webkit-tap-highlight-color:transparent;touch-action:manipulation;';
            applyNarrationOverlayScale(startDubEl, 'translateX(-50%)');
            startDubEl.addEventListener('click', startPlaybackFromGesture, false);
            document.body.appendChild(startDubEl);
            return startDubEl;
          }

          function syncPlaybackOverlays(state) {
            if (!state || !document.body) return;
            var paused = state.playing === false;
            var introActive = !!(introState && introState.active);
            /* host 模式：配音在宿主 <audio> 里，必须在宿主播放键的真实手势里解锁；
               这里不再显示 iframe 中央播放键，避免用户点它后只有画面没有声音。 */
            var hostMode = !!(narrationFallback && narrationFallback.timelineMode === 'host');
            if (paused && !introActive && !hostMode) {
              ensureCenterPlayButton();
              centerPlayEl.style.display = 'flex';
            } else if (centerPlayEl) {
              centerPlayEl.style.display = 'none';
            }
            /* 「开始播放配音」只在「字幕音频已加载 + 动画在播但没声音」时显示：
               点宿主播放键后动画会先走起来、声音被自动播放策略拦下，此时给出
               真实手势入口解锁配音。暂停态不再显示它（交给中央播放键）。 */
            var silentPlaying = !paused && !introActive &&
              narrationAudioAvailable() && narrationAudioSilent();
            /* 任意一路配音（含页面自带 <audio>）已经在出声时，不能再当作「无声播放」 */
            if (silentPlaying && narrationAudibleAudioPlaying()) silentPlaying = false;
            /* 「点击开启配音声音」也只在无声播放时保留：暂停 / 开场 / 已经出声都收起 */
            if (!silentPlaying) hideNarrationUnlockPrompt();
            if (silentPlaying && !narrationStarted) {
              ensureStartDubButton();
              if (startDubEl.style.display !== 'block') {
                startDubEl.style.display = 'block';
                postToParent('narration-blocked', null, 'narration', {});
              }
            } else if (startDubEl) {
              startDubEl.style.display = 'none';
            }
          }

          function ensureNarrationFallbackHost() {
            var body = document.body || document.documentElement;
            if (!body) return null;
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
            return host;
          }

          /** 播放中但没有声音时自动重试起播（手势 / 媒体互动后浏览器会放行）。 */
          function retryNarrationAudioIfBlocked() {
            var fallback = narrationFallback;
            if (!fallback || fallback.timelineMode === 'host') return;
            var state = readPlaybackState();
            if (!state || state.playing === false) return;
            if (introState && introState.active) return;
            if (!narrationAudioAvailable() || !narrationAudioSilent()) return;
            if (narrationAudibleAudioPlaying()) return;
            var now = Date.now();
            if (fallback.lastRetryAt && now - fallback.lastRetryAt < 1200) return;
            fallback.lastRetryAt = now;
            try {
              if (fallback.timelineMode === 'webaudio' && fallback.audioCtx) {
                var resumed = fallback.audioCtx.resume();
                if (resumed && typeof resumed.catch === 'function') resumed.catch(function() {});
              }
              syncNarrationPlayback(state);
            } catch (error) {
              /* 忽略 */
            }
          }

          function startNarrationSilenceTimer(nonce) {
            if (!narrationFallback || narrationFallback.nonce !== nonce) return;
            if (narrationFallback.silenceTimer) {
              clearInterval(narrationFallback.silenceTimer);
            }
            narrationFallback.silenceTimer = setInterval(function() {
              if (!narrationFallback || narrationFallback.nonce !== nonce) return;
              silencePageNarrationAudio();
              retryNarrationAudioIfBlocked();
            }, 600);
          }

          /**
           * 把全部配音按 ns/ne 串成一条音轨：
           * 每个片段按 leadTrim 跳过开头静音、按 speechDuration 截断，
           * 放到 timeline 的 ns 位置，中间自然形成句间停顿。
           * 这样播放只需要一个 <audio>、一次手势，不会逐句重复 unlock。
           */
          function narrationBlobToDataUrl(blob) {
            return new Promise(function(resolve) {
              try {
                var reader = new FileReader();
                reader.onload = function() {
                  resolve(typeof reader.result === 'string' ? reader.result : null);
                };
                reader.onerror = function() { resolve(null); };
                reader.readAsDataURL(blob);
              } catch (error) {
                resolve(null);
              }
            });
          }

          /* 直接由 ArrayBuffer 生成 data URL，避免额外 Blob / FileReader 复制，
             微信里能省下几 MB 的内存峰值。 */
          function arrayBufferToAudioDataUrl(buffer, mime) {
            var bytes = new Uint8Array(buffer);
            var chunkSize = 0x8000;
            var chunks = [];
            for (var offset = 0; offset < bytes.length; offset += chunkSize) {
              chunks.push(String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunkSize)));
            }
            return 'data:' + mime + ';base64,' + btoa(chunks.join(''));
          }

          /* data: URL 直接 base64 解码，不依赖 fetch：微信部分内核 fetch(data:) 会失败，
             导致整段 PCM 变静音。非 data URL 才退回 fetch。 */
          function narrationDataUrlToArrayBuffer(url) {
            if (typeof url !== 'string' || url.indexOf('data:') !== 0) return null;
            var comma = url.indexOf(',');
            if (comma < 0) return null;
            var meta = url.slice(5, comma);
            var body = url.slice(comma + 1);
            var binary = '';
            try {
              binary = /;base64/i.test(meta) ? atob(body) : decodeURIComponent(body);
            } catch (error) {
              return null;
            }
            var bytes = new Uint8Array(binary.length);
            for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i) & 0xff;
            return bytes.buffer;
          }

          function buildNarrationTimelineAudio(cues, windows) {
            var Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx || typeof fetch !== 'function') return Promise.resolve(null);
            var decodeCtx = null;
            try {
              decodeCtx = new Ctx();
            } catch (error) {
              decodeCtx = null;
            }
            if (!decodeCtx) return Promise.resolve(null);
            /* iOS 无手势创建的 AudioContext 停在 suspended：先尽力 resume，
               避免部分 iOS 版本 decodeAudioData 因 suspended 回调失败而静音。
               resume 无手势时只是 pending（不 reject），decodeAudioData 仍会继续。 */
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
            /* iOS 宿主 <audio> 用 8kHz WAV（减半内存；<audio> 走系统重采样，8kHz 也能正常出声）、
               Android 微信 iframe WebAudio 8kHz、桌面 timeline 16kHz。 */
            var sampleRate = (narrationIosRuntime || narrationWechatRuntime) ? 8000 : 16000;
            var total = 0.5;
            for (var w = 0; w < windows.length; w += 1) {
              total = Math.max(total, narrationNumber(windows[w] && windows[w].end) + 2.0);
            }
            var frameCount = Math.ceil(total * sampleRate);
            /* 20 分钟上限，避免异常时长把内存撑爆 */
            if (!(frameCount > 0) || frameCount > sampleRate * 60 * 20) return Promise.resolve(null);
            /* 直接累积 16k 单声道 PCM：不再把 44 个 decode 结果同时挂在
               OfflineAudioContext 上，微信 WebView 的内存峰值会低很多。 */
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
              /* 硬性检查：PCM 全零说明解码可能全失败，别把静音传给宿主/音源 */
              var pcmPeak = 0;
              for (var pi = 0; pi < frameCount; pi += 1) {
                var pv = pcm[pi] < 0 ? -pcm[pi] : pcm[pi];
                if (pv > pcmPeak) pcmPeak = pv;
              }
              if (pcmPeak === 0) {
                narrationReportError('pcm-silent', 'PCM 全部为零，配音解码可能失败');
                narrationTimelinePcm = null;
                try { decodeCtx.close(); } catch (error) { /* 忽略 */ }
                return null;
              }
              var result = null;
              /* 微信（含 iOS / Android）统一把整轨 WAV 交给宿主 <audio> 播放：
                 opaque(data:) iframe 里的逐句 <audio> / WebAudio 在微信 WebView 中
                 容易只响前几句，宿主 blob URL 单轨一次 play() 更稳。 */
              if (narrationDecodeFailures > 0) {
                narrationReportError('decode-failed', 'failures=' + narrationDecodeFailures);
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
              /* 尽早释放 PCM，避免和 WAV / blob 同时占用内存 */
              pcm = null;
              if (narrationIosRuntime || narrationWechatRuntime) {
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
              /* 解码已完成：释放 44 段 base64 data URL（iframe 里这份和宿主 dub.audio 重复，
                 是微信 WKWebView 播放中白屏的主要内存来源），并关闭只用于解码的 AudioContext。 */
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

          function startNarrationHostFallback(nonce, cues, windows) {
            if (nonce !== narrationNonce) return;
            var fallback = narrationFallback;
            if (!fallback || fallback.nonce !== nonce) return;
            fallback.building = false;
            fallback.timelineMode = 'host';
            fallback.timelineDuration = narrationTimelineDuration || 0;
            fallback.timelineAudioReady = true;
            postToParent('narration-timeline', null, 'narration', {
              ready: true,
              mode: 'host'
            });
            startNarrationSilenceTimer(nonce);
            silencePageNarrationAudio();
            var state = readPlaybackState();
            if (state) syncNarrationPlayback(state);
          }

          function startNarrationTimelineFallback(nonce, cues, windows, url) {
            if (nonce !== narrationNonce) {
              try { URL.revokeObjectURL(url); } catch (error) { /* 忽略 */ }
              return;
            }
            var fallback = narrationFallback;
            if (!fallback || fallback.nonce !== nonce) {
              try { URL.revokeObjectURL(url); } catch (error) { /* 忽略 */ }
              return;
            }
            var host = ensureNarrationFallbackHost();
            if (!host) return;
            var audio = document.createElement('audio');
            audio.preload = 'auto';
            audio.src = url;
            audio.setAttribute('data-ml-narration-timeline', '1');
            audio.style.cssText = 'width:1px;height:1px;opacity:0;';
            var mediaEvents = ['loadedmetadata', 'canplay', 'playing', 'pause', 'ended', 'error', 'stalled', 'waiting'];
            for (var mi = 0; mi < mediaEvents.length; mi += 1) {
              (function(evName) {
                audio.addEventListener(evName, function() {
                  try {
                    postToParent('narration-audio-event', null, 'narration', {
                      event: evName,
                      readyState: audio.readyState,
                      networkState: audio.networkState,
                      duration: isFinite(audio.duration) ? round2(audio.duration) : 0,
                      errorCode: audio.error ? audio.error.code : 0
                    });
                  } catch (error) {
                    /* 忽略 */
                  }
                }, false);
              })(mediaEvents[mi]);
            }
            host.appendChild(audio);
            fallback.timelineAudio = audio;
            fallback.timelineUrl = url;
            fallback.building = false;
            postToParent('narration-timeline', null, 'narration', {
              ready: true,
              mode: 'timeline'
            });
            startNarrationSilenceTimer(nonce);
            armWebAudioGestureUnlock();
            silencePageNarrationAudio();
            var state = readPlaybackState();
            if (state) syncNarrationPlayback(state);
          }

          /* ==================================================================
           * 微信：WebAudio 单缓冲播放
           * 不用 <audio> + 大 data URL，避免「只播第一段就停」。
           * 一次手势 resume AudioContext 后，整段 PCM 由 AudioBufferSourceNode 连续播放。
           * ================================================================== */
          function startNarrationWebAudioFallback(nonce, cues, windows) {
            var fallback = narrationFallback;
            if (!fallback || fallback.nonce !== nonce) return;
            if (!narrationTimelinePcm) {
              startPerCueNarrationFallback(nonce, cues, windows);
              return;
            }
            fallback.timelineMode = 'webaudio';
            /* AudioContext 留到用户手势里再创建：微信 / iOS 对「非手势创建再 resume」
               限制较严，手势内 new AudioContext() 最稳。 */
            fallback.audioCtx = null;
            fallback.audioBuffer = null;
            fallback.webSource = null;
            fallback.webPlaying = false;
            fallback.webOffset = 0;
            fallback.webStartAt = 0;
            fallback.webStartOffset = 0;
            fallback.timelineDuration = narrationTimelineDuration || 0;
            fallback.building = false;
            postToParent('narration-timeline', null, 'narration', {
              ready: true,
              mode: 'webaudio'
            });
            armWebAudioGestureUnlock();
            startNarrationSilenceTimer(nonce);
            silencePageNarrationAudio();
            var state = readPlaybackState();
            if (state) syncNarrationPlayback(state);
          }
          /* 微信 / iOS 只认 iframe 内的真实手势：任意一次触摸都尝试解锁 AudioContext，
             用户点画布、点播放键、点任何地方都能把声音打开，不用反复点同一个按钮。 */
          /* 手势内强制起播：不依赖 50ms 轮询里的 state.playing，
             保证 AudioContext 创建 / resume / source.start 都发生在真实 click 里。 */
          function startNarrationFromGesture(state) {
            var fallback = narrationFallback;
            if (!fallback) return;
            var time = state ? Math.max(0, narrationNumber(state.time)) : 0;
            if (fallback.timelineMode === 'webaudio') {
              if (!ensureWebAudioContext(fallback)) {
                showNarrationUnlockPrompt();
                return;
              }
              buildWebAudioBuffer(fallback);
              var ctx = fallback.audioCtx;
              var resumeResult = null;
              try {
                if (ctx.state === 'suspended') resumeResult = ctx.resume();
              } catch (error) {
                /* 忽略 */
              }
              if (resumeResult && typeof resumeResult.catch === 'function') {
                resumeResult.catch(function(error) {
                  narrationReportError('resume-rejected', error && (error.name || error.message));
                  showNarrationUnlockPrompt();
                });
              }
              if (!narrationWebAudioRunning(fallback)) {
                /* 手势已拿到但上下文还没 running：轮询确认，成功后由回调起播。 */
                resumeWebAudioContext(fallback);
                showNarrationUnlockPrompt();
                postNarrationAudioState(fallback);
                return;
              }
              if (!fallback.webPlaying || !fallback.webSource) {
                startWebAudioSource(fallback, fallback.webOffset || time);
              }
              postNarrationAudioState(fallback);
              return;
            }
            if (fallback.timelineAudio) {
              try {
                var played = fallback.timelineAudio.play();
                if (played && typeof played.catch === 'function') {
                  played.catch(function(error) {
                    narrationReportError('play-rejected', error && (error.name || error.message));
                    showNarrationUnlockPrompt();
                  });
                }
                if (played && typeof played.then === 'function') {
                  played.then(function() {
                    hideNarrationUnlockPrompt();
                    if (!narrationUnlockedPosted) {
                      narrationUnlockedPosted = true;
                      postToParent('narration-unlocked', null, 'narration', {});
                    }
                  }, function(error) {
                    narrationReportError('play-rejected', error && (error.name || error.message));
                    showNarrationUnlockPrompt();
                  });
                }
              } catch (error) {
                narrationReportError('play-rejected', error && (error.name || error.message));
                showNarrationUnlockPrompt();
              }
              postNarrationAudioState(fallback);
              return;
            }
            if (state) syncNarrationPlayback(state);
            postNarrationAudioState(fallback);
          }

          function postNarrationAudioState(fallback) {
            if (!fallback) return;
            var ctx = fallback.audioCtx;
            postToParent('narration-audio-state', null, 'narration', {
              mode: fallback.timelineMode || (fallback.timelineAudio ? 'timeline' : 'per-cue'),
              ctxState: ctx ? ctx.state : 'none',
              started: !!fallback.webPlaying,
              sourceStarted: !!fallback.webSource,
              audioSeconds: round2(fallback.timelineDuration || 0),
              pcmPeak: fallback.pcmPeak !== undefined ? Math.round(fallback.pcmPeak * 1000) / 1000 : 0,
              pcmRms: fallback.pcmRms !== undefined ? Math.round(fallback.pcmRms * 1000) / 1000 : 0,
              decodeFailures: narrationDecodeFailures
            });
          }

          var narrationLastError = null;
          var narrationDecodeFailures = 0;

          /* 把 play()/resume()/decode 的失败原因回传宿主，真机可看是哪种拦截。 */
          function narrationReportError(kind, detail) {
            narrationLastError = {
              kind: kind,
              detail: detail || '',
              at: Date.now()
            };
            try {
              postToParent('narration-error', null, 'narration', narrationLastError);
            } catch (error) {
              /* 忽略 */
            }
          }

          var narrationGestureUnlockArmed = false;

          /**
           * 微信 / iOS 只认 iframe 内的真实手势，任意一次触摸都尝试把声音打开。
           * 微信 webaudio 路径：手势内 resume AudioContext；
           * 非微信 timeline / 逐句 <audio> 路径：直接走 syncNarrationPlayback，
           * 让 play() 也落在真实手势里——iOS Safari 会把 50ms 轮询里那个不在
           * 手势内的 play() 拦成 NotAllowedError（动画照播、配音无声）。
           */
          function armWebAudioGestureUnlock() {
            if (narrationGestureUnlockArmed) return;
            narrationGestureUnlockArmed = true;
            var unlock = function() {
              var fallback = narrationFallback;
              if (!fallback) return;
              if (fallback.timelineMode === 'webaudio') {
                if (!ensureWebAudioContext(fallback)) return;
                try {
                  var resumed = fallback.audioCtx.resume();
                  if (resumed && typeof resumed.then === 'function') resumed.catch(function() {});
                } catch (error) {
                  /* 忽略 */
                }
              }
              var state = readPlaybackState();
              if (state && state.playing !== false) syncNarrationPlayback(state);
              postNarrationAudioState(fallback);
            };
            try {
              document.addEventListener('pointerdown', unlock, true);
              document.addEventListener('touchstart', unlock, true);
              document.addEventListener('click', unlock, true);
            } catch (error) {
              /* 忽略 */
            }
          }

          function ensureWebAudioContext(fallback) {
            if (fallback.audioCtx) return true;
            var Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return false;
            try {
              fallback.audioCtx = new Ctx();
              return true;
            } catch (error) {
              fallback.audioCtx = null;
              return false;
            }
          }

          /* Web Audio 的 resume() 在没有用户手势时不会 reject，只会一直 pending。
             微信 / iOS 上表现为「动画在走、完全没有声音，也没有任何提示」，
             所以能否出声统一看 ctx.state，而不是等 Promise。 */
          function narrationWebAudioRunning(fallback) {
            return !!(fallback && fallback.audioCtx && fallback.audioCtx.state === 'running');
          }

          /**
           * 尝试把 AudioContext 拉到 running，并轮询确认（resume 的 Promise 不可靠）。
           * 成功后才起播，避免「音源挂在 suspended 上下文上」既不响又拖慢画面。
           */
          function resumeWebAudioContext(fallback, done) {
            var ctx = fallback && fallback.audioCtx;
            if (!ctx) return false;
            var waiting = fallback._resumeTry;
            if (waiting && waiting.ctx === ctx) {
              if (typeof done === 'function') waiting.waiters.push(done);
              return false;
            }
            var token = { ctx: ctx, waiters: typeof done === 'function' ? [done] : [], done: false };
            fallback._resumeTry = token;
            var finish = function (ok) {
              if (token.done) return;
              token.done = true;
              if (fallback._resumeTry === token) fallback._resumeTry = null;
              if (ok) {
                hideNarrationUnlockPrompt();
                if (!narrationUnlockedPosted) {
                  narrationUnlockedPosted = true;
                  postToParent('narration-unlocked', null, 'narration', {});
                }
                var state = readPlaybackState();
                if (state) syncNarrationPlayback(state);
              } else {
                showNarrationUnlockPrompt();
              }
              postNarrationAudioState(fallback);
              for (var i = 0; i < token.waiters.length; i += 1) {
                try { token.waiters[i](ok); } catch (error) { /* 忽略 */ }
              }
            };
            var poll = function (attempt) {
              if (token.done) return;
              if (!fallback || fallback.audioCtx !== ctx) { finish(false); return; }
              if (ctx.state === 'running') { finish(true); return; }
              if (attempt >= 20) { finish(false); return; }
              setTimeout(function () { poll(attempt + 1); }, 100);
            };
            try {
              if (ctx.state === 'suspended') {
                var result = ctx.resume();
                if (result && typeof result.then === 'function') {
                  result.then(function () { poll(0); }, function (error) {
                    narrationReportError('resume-rejected', error && (error.name || error.message));
                    finish(false);
                  });
                }
              }
            } catch (error) {
              narrationReportError('resume-rejected', error && (error.name || error.message));
            }
            setTimeout(function () { poll(0); }, 60);
            return true;
          }

          function stopWebAudioSource(fallback) {
            if (!fallback) return;
            var source = fallback.webSource;
            fallback.webSource = null;
            fallback.webPlaying = false;
            if (!source) return;
            try { source.onended = null; } catch (error) { /* 忽略 */ }
            try { source.stop(); } catch (error) { /* 忽略 */ }
            try { source.disconnect(); } catch (error) { /* 忽略 */ }
          }

          function webAudioOffsetAt(fallback) {
            if (!fallback || !fallback.audioCtx) return fallback && fallback.webOffset ? fallback.webOffset : 0;
            var duration = fallback.timelineDuration || 0;
            if (!fallback.webPlaying) {
              return Math.max(0, Math.min(fallback.webOffset || 0, duration));
            }
            var elapsed = fallback.audioCtx.currentTime - fallback.webStartAt;
            return Math.max(0, Math.min(fallback.webStartOffset + elapsed, duration));
          }

          function startWebAudioSource(fallback, offset) {
            var ctx = fallback && fallback.audioCtx;
            var buffer = fallback && fallback.audioBuffer;
            if (!ctx || !buffer) return false;
            /* suspended 时起播只会「时间不走、也没有声音」，还会被轮询反复重建，
               交给 resumeWebAudioContext 确认 running 之后再起。 */
            if (ctx.state !== 'running') return false;
            stopWebAudioSource(fallback);
            var source = null;
            try {
              source = ctx.createBufferSource();
              source.buffer = buffer;
              source.connect(ctx.destination);
            } catch (error) {
              return false;
            }
            var duration = buffer.duration || fallback.timelineDuration || 0;
            var target = Math.max(0, Math.min(offset || 0, Math.max(0, duration - 0.02)));
            try {
              source.start(0, target);
            } catch (error) {
              return false;
            }
            fallback.webSource = source;
            fallback.webPlaying = true;
            fallback.webStartAt = ctx.currentTime;
            fallback.webStartOffset = target;
            fallback.webOffset = target;
            source.onended = function() {
              if (fallback.webSource !== source) return;
              fallback.webSource = null;
              fallback.webPlaying = false;
            };
            return true;
          }

          function buildWebAudioBuffer(fallback) {
            if (!fallback || fallback.audioBuffer || !fallback.audioCtx) return;
            var pcm = narrationTimelinePcm;
            if (!pcm || !pcm.length) return;
            var rate = narrationTimelineRate || 8000;
            try {
              var buffer = fallback.audioCtx.createBuffer(1, pcm.length, rate);
              var channel = buffer.getChannelData(0);
              var peak = 0;
              var sumSq = 0;
              for (var i = 0; i < pcm.length; i += 1) {
                var v = pcm[i] / 32768;
                channel[i] = v;
                var av = v < 0 ? -v : v;
                if (av > peak) peak = av;
                sumSq += v * v;
              }
              fallback.audioBuffer = buffer;
              fallback.timelineDuration = buffer.duration;
              fallback.pcmPeak = peak;
              fallback.pcmRms = pcm.length ? Math.sqrt(sumSq / pcm.length) : 0;
              narrationTimelinePcm = null;
            } catch (error) {
              /* 创建失败时保持静音，交给下次重试 */
            }
          }

          function syncWebAudioNarration(fallback, time, playing) {
            if (!fallback) return;
            var duration = fallback.timelineDuration || 0;
            var target = Math.max(0, Math.min(narrationNumber(time), Math.max(0, duration - 0.05)));
            if (!playing) {
              if (fallback.webPlaying) {
                fallback.webOffset = webAudioOffsetAt(fallback);
                stopWebAudioSource(fallback);
              } else {
                fallback.webOffset = target;
              }
              fallback.lastTime = time;
              return;
            }
            var ctx = fallback.audioCtx;
            if (!ctx) {
              /* 不在 50ms 轮询里 new AudioContext：iOS 会把「无手势创建的
                 AudioContext」锁死在 suspended，之后手势里 resume 也可能解不开。
                 上下文只由手势路径（armWebAudioGestureUnlock 的 unlock /
                 startNarrationFromGesture / unlockNarrationAudio）创建。 */
              return;
            }
            buildWebAudioBuffer(fallback);
            if (!fallback.audioBuffer) {
              showNarrationUnlockPrompt();
              return;
            }
            if (ctx.state !== 'running') {
              /* 没有手势解锁时 resume() 不会 reject，只靠它永远等不到声音；
                 这里停掉已排队的音源并轮询 ctx.state，同时把画布内的解锁入口摆出来。
                 不加这段时每 50ms 会重建一次音源（画面越走越卡，依然无声）。 */
              if (fallback.webPlaying) stopWebAudioSource(fallback);
              resumeWebAudioContext(fallback);
              showNarrationUnlockPrompt();
              return;
            }
            /* 只在动画时间「大跳」时重排音轨（seek / 重播 / 首次对齐），
               正常播放让整段音轨自己走，不每 50ms 按「音轨位置 vs 动画时间」的漂移纠偏。
               移动端 rAF 抖动会让动画时钟短暂落后于音轨，若按漂移回跳，
               就会把同一段配音再播一遍（听感就是“重复播放配音”）。
               这里对齐单音轨 <audio> 的成熟做法：只看动画时钟是否跳变。 */
            var previousTime = fallback.lastTime;
            var jumped = previousTime === undefined || Math.abs(time - previousTime) > 1.0;
            fallback.lastTime = time;
            if (!fallback.webPlaying || !fallback.webSource) {
              startWebAudioSource(fallback, fallback.webOffset || target);
              return;
            }
            if (jumped) {
              startWebAudioSource(fallback, target);
            }
          }

          function startPerCueNarrationFallback(nonce, cues, windows) {
            var fallback = narrationFallback;
            if (!fallback || fallback.nonce !== nonce) return;
            var host = ensureNarrationFallbackHost();
            if (!host) return;
            var entries = [];
            narrationCreatingFallback = true;
            try {
              for (var k = 0; k < cues.length; k += 1) {
                var audio = document.createElement('audio');
                audio.preload = 'auto';
                audio.src = narrationPlayableUrl(cues[k].url);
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
            fallback.entries = entries;
            fallback.building = false;
            postToParent('narration-timeline', null, 'narration', {
              ready: false,
              mode: 'per-cue'
            });
            startNarrationSilenceTimer(nonce);
            armWebAudioGestureUnlock();
            silencePageNarrationAudio();
            var state = readPlaybackState();
            if (state) syncNarrationPlayback(state);
          }

          function startNarrationFallback(nonce, force) {
            if (nonce !== narrationNonce) return;
            if (!force && narrationHandledNonce === nonce) return;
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
            narrationHandledNonce = nonce;
            silencePageNarrationAudio();
            /* 先占位，避免 1.2s 检测定时器在合成期间再次触发 */
            narrationFallback = {
              nonce: nonce,
              cues: cues,
              windows: windows,
              entries: [],
              building: true,
              startedAt: Date.now()
            };
            ackNarration(narrationCues, false);
            postToParent('narration-fallback', null, 'narration', {
              count: cues.length,
              mode: narrationMobileRuntime ? 'mobile' : 'takeover'
            });
            /* 统一合成整课单音轨：微信用 8kHz + 直接 base64 的内存优化路径，
               一次解锁即可连续播放，避免逐句反复点「开启配音声音」。
               合成失败（如个别浏览器无 AudioContext）时自动回退逐句。 */
            buildNarrationTimelineAudio(cues, windows).then(function(result) {
              if (nonce !== narrationNonce) {
                if (result && result !== '__ml_webaudio__' && result !== '__ml_host__') {
                  try { URL.revokeObjectURL(result); } catch (error) { /* 忽略 */ }
                }
                narrationTimelinePcm = null;
                return;
              }
              if (result === '__ml_webaudio__') {
                startNarrationWebAudioFallback(nonce, cues, windows);
              } else if (result === '__ml_host__') {
                startNarrationHostFallback(nonce, cues, windows);
              } else if (result) {
                startNarrationTimelineFallback(nonce, cues, windows, result);
              } else {
                narrationTimelinePcm = null;
                startPerCueNarrationFallback(nonce, cues, windows);
              }
            });
          }

          /**
           * 录制开始前补一次：页面还没接配音时，先把兜底 <audio> 挂进 DOM，
           * 否则 createRecordingAudioCapture 扫不到元素，录出来就是无声视频。
           */
          function ensureNarrationAudioForRecording() {
            hideNarrationUnlockPrompt();
            if (narrationFallback) return;
            if (!narrationCues.length || !narrationNonce) return;
            /* PC / 移动端都由桥接接管，录制前先挂好兜底 <audio> */
            startNarrationFallback(narrationNonce, true);
          }

          function stopNarrationFallback() {
            var fallback = narrationFallback;
            narrationFallback = null;
            hideNarrationUnlockPrompt();
            if (fallback && fallback.silenceTimer) {
              clearInterval(fallback.silenceTimer);
              fallback.silenceTimer = null;
            }
            if (fallback && fallback.timelineMode === 'webaudio') {
              stopWebAudioSource(fallback);
              try { fallback.audioCtx.close(); } catch (error) { /* 忽略 */ }
              fallback.audioCtx = null;
              fallback.audioBuffer = null;
              narrationTimelinePcm = null;
              narrationTimelineRate = 0;
              narrationTimelineDuration = 0;
            }
            if (fallback && fallback.timelineAudio) {
              try { fallback.timelineAudio.pause(); } catch (error) { /* 忽略 */ }
              try {
                fallback.timelineAudio.removeAttribute('src');
                fallback.timelineAudio.load();
              } catch (error) { /* 忽略 */ }
              try {
                if (fallback.timelineAudio.parentNode) {
                  fallback.timelineAudio.parentNode.removeChild(fallback.timelineAudio);
                }
              } catch (error) { /* 忽略 */ }
            }
            if (fallback && fallback.timelineUrl) {
              try { URL.revokeObjectURL(fallback.timelineUrl); } catch (error) { /* 忽略 */ }
            }
            for (var b = 0; b < narrationBlobUrls.length; b += 1) {
              try {
                URL.revokeObjectURL(narrationBlobUrls[b]);
              } catch (error) {
                /* 忽略 */
              }
            }
            narrationBlobUrls = [];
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
            if (!fallback || !state) return;
            if (fallback.building) return;
            var time = narrationNumber(state.time);
            var playing = state.playing !== false;
            if (!playing) hideNarrationUnlockPrompt();
            /* iOS host 模式：音频由宿主播放，iframe 只负责报进度 */
            if (fallback.timelineMode === 'host') {
              return;
            }
            if (fallback.timelineMode === 'webaudio') {
              syncWebAudioNarration(fallback, time, playing);
              return;
            }
            if (fallback.timelineAudio) {
              var timelineAudio = fallback.timelineAudio;
              if (!playing) {
                try { timelineAudio.pause(); } catch (error) { /* 忽略 */ }
                return;
              }
              if (!timelineAudio.ended) {
                var target = Math.max(0, time);
                var previousTime = fallback.lastTime;
                var jumped = previousTime === undefined || Math.abs(time - previousTime) > 1.0;
                /* 只在拖动 / 重播 / 首次对齐时 seek。正常播放让单音轨自己走，
                   避免移动端每 50ms 按画面时间纠偏造成断断续续。 */
                if (jumped && Math.abs(timelineAudio.currentTime - target) > 0.35) {
                  try { timelineAudio.currentTime = target; } catch (error) { /* 忽略 */ }
                }
                fallback.lastTime = time;
                if (timelineAudio.paused) {
                  var timelinePromise = null;
                  try {
                    timelinePromise = timelineAudio.play();
                  } catch (error) {
                    showNarrationUnlockPrompt();
                  }
                  if (timelinePromise && typeof timelinePromise.then === 'function') {
                    timelinePromise.then(function() {
                      hideNarrationUnlockPrompt();
                      if (!narrationUnlockedPosted) {
                        narrationUnlockedPosted = true;
                        postToParent('narration-unlocked', null, 'narration', {});
                      }
                    }, function(error) {
                      narrationReportError('play-rejected', error && (error.name || error.message));
                      showNarrationUnlockPrompt();
                    });
                  }
                }
              }
              return;
            }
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
                  showNarrationUnlockPrompt();
                }
                if (promise && typeof promise.then === 'function') {
                  (function(ref) {
                    promise.then(function() {
                      ref.blockedAt = 0;
                      hideNarrationUnlockPrompt();
                      if (!narrationUnlockedPosted) {
                        narrationUnlockedPosted = true;
                        postToParent('narration-unlocked', null, 'narration', {});
                      }
                    }, function(error) {
                      ref.blockedAt = Date.now();
                      narrationReportError('play-rejected', error && (error.name || error.message));
                      showNarrationUnlockPrompt();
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

          /**
           * 页面只负责重排时间轴，不再自己创建 <audio>：
           * 把 cues 的 url 清空后直接调用 MICRO.setNarration，
           * 避免微信里 44 个 data URL audio 同时解码造成内存峰值 / 白屏。
           */
          function deliverNarrationToPage(cues, meta) {
            var micro = window.MICRO;
            if (!micro || typeof micro.setNarration !== 'function') return false;
            var sanitized = [];
            for (var i = 0; i < cues.length; i += 1) {
              var copy = Object.assign({}, cues[i]);
              copy.url = '';
              sanitized.push(copy);
            }
            var pageMeta = Object.assign({}, meta || {}, { cues: sanitized });
            try {
              micro.setNarration(sanitized, pageMeta.retime, pageMeta);
              return true;
            } catch (error) {
              return false;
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
              ackNarration(cues, false);
              return;
            }

            /* 宿主没收到回执会重投同一份 payload：只补一次转发 / 回执，
               不要重置兜底检测计时，否则永远等不到接管。 */
            if (narrationKey !== null && key === narrationKey) {
              if (narrationFallback) {
                ackNarration(cues, false);
                return;
              }
              remapNarrationCueIds(rawCues, cues);
              startNarrationFallback(narrationNonce, true);
              silencePageNarrationAudio();
              return;
            }

            narrationKey = key;
            narrationNonce += 1;
            narrationHandledNonce = 0;
            narrationCues = cues;
            applyNarrationSubtitleText(cues);
            narrationStarted = false;
            stopNarrationFallback();
            remapNarrationCueIds(rawCues, cues);

            /* 页面自己的监听器（注册在本桥接之后）继续处理同一个事件，
               拿到的是已校正 id 的 cues 和完整的 start / end / sec。 */
            var nonce = narrationNonce;
            /* PC / 移动端统一由桥接接管：页面 audio 经常被自动播放策略拦住，
               或只播了前几句；桥接直接接管并在被拦时给出画布内的解锁按钮。 */
            silencePageNarrationAudio();
            setTimeout(function() {
              if (nonce !== narrationNonce) return;
              startNarrationFallback(nonce, true);
              silencePageNarrationAudio();
            }, 350);
            setTimeout(function() {
              if (nonce !== narrationNonce) return;
              silencePageNarrationAudio();
            }, 1500);
            if (narrationDetectTimer) clearTimeout(narrationDetectTimer);
            narrationDetectTimer = setTimeout(function() {
              narrationDetectTimer = null;
              if (nonce !== narrationNonce) return;
              if (narrationFallback) {
                /* 录制前已经预挂兜底音频，不能把自己的 <audio> 当成页面已接入 */
                ackNarration(cues, false);
                return;
              }
              startNarrationFallback(nonce, true);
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
            /* 字幕被作者改过时，`__ML_HOST_SUBTITLES__` 还是生成时的旧文本；
               最新的 narration 已经带着新文本，长度一致时以它为准。 */
            if (Array.isArray(narrationCues) && narrationCues.length === list.length) {
              for (var j = 0; j < list.length; j += 1) {
                var nextText = narrationCues[j] && narrationCues[j].text;
                if (typeof nextText === 'string' && nextText.trim()) {
                  list[j].text = nextText.trim();
                }
              }
            }
            return list;
          }

          /**
           * 作者改字幕后，宿主字幕层与页面自己的 #subtitle 兜底都要换成新文本。
           * 时间轴仍由 narration 的 ns / ne 决定，这里只替换文本。
           */
          function applyNarrationSubtitleText(list) {
            if (!Array.isArray(list) || !list.length) return;
            if (Array.isArray(hostSubtitleItems) && hostSubtitleItems.length === list.length) {
              for (var i = 0; i < list.length; i += 1) {
                var text = list[i] && typeof list[i].text === 'string'
                  ? list[i].text.trim()
                  : '';
                if (text) hostSubtitleItems[i].text = text;
              }
              /* 强制下一帧重新取当前句文本，避免下标没变时不刷新 */
              hostSubtitleActiveIndex = -1;
            }
            /* 同步一份到 narrationCues：宿主字幕层在页面重建后仍能读到新文本 */
            if (Array.isArray(narrationCues) && narrationCues.length === list.length) {
              for (var k = 0; k < list.length; k += 1) {
                var cueText = list[k] && typeof list[k].text === 'string'
                  ? list[k].text.trim()
                  : '';
                if (cueText) narrationCues[k].text = cueText;
              }
              /* 文本已变，同步更新 payload key：宿主随后重投同一份
                 新文本 / 音频时按「重投」处理，不再重置播放时间。 */
              try {
                narrationKey = narrationPayloadKey(narrationCues);
              } catch (error) {
                /* 忽略 */
              }
            }
            var micro = window.MICRO;
            if (!micro || !Array.isArray(micro.cues) || micro.cues.length !== list.length) return;
            for (var j = 0; j < list.length; j += 1) {
              var pageText = list[j] && typeof list[j].text === 'string'
                ? list[j].text.trim()
                : '';
              if (!pageText) continue;
              try {
                micro.cues[j].text = pageText;
              } catch (error) {
                /* 页面 cues 只读时忽略，宿主字幕层仍会更新 */
              }
            }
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
            /* 开场结束前一律不显示字幕：不仅是 2 秒卡片期间，
               连卡片出现前的加载阶段也不让第一句抢跑。
               开场收起后再按 0 秒显示第一句，等于整条字幕时间轴同步延后。 */
            if (introConfig && introState && !introState.finished) {
              hostSubtitleActiveIndex = -1;
              hostSubtitleLayer.classList.remove('is-visible');
              return;
            }
            /* 开场收起时字幕层可能仍被标记为隐藏；强制重算当前句，
               保证第一句在动画开始的那一帧出现，而不是等下一句。 */
            if (!hostSubtitleLayer.classList.contains('is-visible')) {
              hostSubtitleActiveIndex = -1;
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
              /* 字幕 20ms 独立刷新，不能等 50ms 的播放状态轮询 */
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
              /* 只改字幕文本时走轻量消息，不重投 narration、不重置播放时间 */
              if (data.__microLesson === 'subtitle-text') {
                if (event.source && window.parent && event.source !== window.parent) return;
                try {
                  applyNarrationSubtitleText(data.cues || []);
                } catch (error) {
                  /* 单次字幕文本更新失败不影响动画 */
                }
                return;
              }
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
                var previousNarrationKey = narrationKey;
                handleNarrationMessage(data);
                var isNewNarration = previousNarrationKey !== narrationKey;
                var pageHandled = false;
                if (isNewNarration && narrationCues.length) {
                  /* 页面只接收“无音频 URL”的时间轴副本，音频由桥接单音轨负责 */
                  pageHandled = deliverNarrationToPage(narrationCues, data);
                }
                /* 同一份 narration 重投，或页面已被直接调用：
                   阻止页面自己的 setNarration 再次执行 / 创建 44 个 audio。 */
                if ((previousNarrationKey !== null && narrationKey === previousNarrationKey) || pageHandled) {
                  if (typeof event.stopImmediatePropagation === 'function') {
                    event.stopImmediatePropagation();
                  } else if (typeof event.stopPropagation === 'function') {
                    event.stopPropagation();
                  }
                }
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
              if (data.__microLesson === 'background-music') {
                applyBackgroundMusicCommand(data);
                if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
                return;
              }
              if (data.__microLesson === 'viewport') {
                setNarrationViewportScale(data.scale);
                if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
                return;
              }
              var handled = controlPlayback(data);
              // 桥接认领后阻止页面自己的 message handler 再执行一次，避免 toggle 被翻转两次
              if (handled && typeof event.stopImmediatePropagation === 'function') {
                event.stopImmediatePropagation();
              }
            }, false);

            /* 10Hz 足够刷新宿主进度；50ms 会让父组件在播放中每秒重渲染 20 次。 */
            playbackBridgeTimer = setInterval(pushPlaybackState, 100);
            setTimeout(pushPlaybackState, 300);
            setTimeout(pushPlaybackState, 1200);
          }

          /* 尽早告诉父组件脚本已经执行；微信等环境若拦截 data: URL 内的脚本，
           * 父组件收不到这条消息，会自动切换 iframe 加载方式。 */
          postToParent('bridge-alive', null, 'bridge', {
            ready: true,
            mode: 'iframe'
          });

          announceCanvasBaseTheme();
          try {
            if (document.readyState === 'loading') {
              document.addEventListener('DOMContentLoaded', function() { announceCanvasBaseTheme(); }, { once: true });
            }
            window.addEventListener('load', function() { announceCanvasBaseTheme(); }, { once: true });
          } catch (error) {
            /* 忽略 */
          }

          installLeaferCanvasReadyWatch();
          installViewportWatchdog();
          installPageErrorHandlers();
          installNarrationBridge();
          installCanvasTapRelay();
          installHostSubtitle();
          installIntroOverlay();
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

      introXmlEscape(value) {
        return String(value === undefined || value === null ? '' : value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      },

      /**
       * 按字符宽度估算折行：中文 / 全角按 1 个字宽，西文与数字按 0.54 个字宽。
       * 优先在标点或空格处断行，避免把中文词拆得难看。
       */
      introWrapText(text, fontSize, maxWidth, maxLines) {
        const clean = String(text === undefined || text === null ? '' : text)
          .replace(/\s+/g, ' ')
          .trim();
        if (!clean) return [];
        const limit = Math.max(1, Math.round(Number(maxLines) || 4));
        const width = Math.max(1, Number(maxWidth) || 1);
        const charWidth = (ch) => {
          if (/[\u0000-\u00ff]/.test(ch)) return fontSize * 0.54;
          return fontSize;
        };
        const lines = [];
        let line = '';
        let used = 0;
        let lastBreak = -1;
        const flush = () => {
          if (line) lines.push(line);
          line = '';
          used = 0;
          lastBreak = -1;
        };
        for (let i = 0; i < clean.length; i += 1) {
          const ch = clean[i];
          const w = charWidth(ch);
          if (line && used + w > width) {
            if (lastBreak > 0 && lastBreak < line.length - 1) {
              const carry = line.slice(lastBreak + 1).trim();
              line = line.slice(0, lastBreak + 1).trim();
              lines.push(line);
              line = carry;
              used = 0;
              for (let j = 0; j < line.length; j += 1) used += charWidth(line[j]);
              lastBreak = -1;
            } else {
              flush();
            }
          }
          line += ch;
          used += w;
          if (/[，。；：！？、,.!?;:]/.test(ch) || ch === ' ') lastBreak = line.length - 1;
        }
        flush();
        if (lines.length > limit) {
          const kept = lines.slice(0, limit);
          const last = kept[limit - 1] || '';
          kept[limit - 1] = last.length > 1 ? last.slice(0, -1) + '…' : last + '…';
          return kept;
        }
        return lines;
      },

      /**
       * 2 秒开场的画面：一张「经句展签」。
       * 构图固定为——顶部标识、中央经句原文、下方出处、底部祝福主题与 TO / FROM。
       * 只画在 Safari / Chrome 都能稳定渲染的 SVG 基础元素上，不依赖外部字体与图片。
       */
      buildIntroSvg(meta, animate) {
  const W = Math.max(320, Math.round(Number(meta && meta.width) || 1920));
  const H = Math.max(320, Math.round(Number(meta && meta.height) || 1080));
  const short = Math.min(W, H);
  const portrait = H > W * 1.05;
  const scriptureRef = String(meta && meta.scriptureRef || '').trim();
  const scriptureText = String(meta && meta.scriptureText || '圣诞贺卡').trim();
  const title = String(meta && meta.title || '').trim();
  const cardTo = String(meta && meta.to || '').trim();
  const cardFrom = String(meta && meta.from || '').trim();
  /* 开场只展示经句，寄语太长不进画面；to / from 都为空时整行不画 */
  const signLine = [
    cardTo ? 'TO ' + cardTo : '',
    cardFrom ? 'FROM ' + cardFrom : ''
  ].filter(Boolean).join(' · ');
  const labelText = scriptureRef ? 'SCRIPTURE · 经句' : 'CHRISTMAS · 圣诞贺卡';

  const frameInset = Math.max(10, Math.round(short * 0.026));
  const innerInset = frameInset + Math.max(5, Math.round(short * 0.008));
  const contentW = Math.min(W - short * 0.26, W * (portrait ? 0.84 : 0.72));
  const marginX = (W - contentW) / 2;
  const kickerFont = Math.max(11, Math.round(short * 0.0165));
  const refFont = Math.max(15, Math.round(short * 0.027));
  const titleLabelFont = Math.max(10, Math.round(short * 0.014));
  const titleFont = Math.max(16, Math.round(short * (portrait ? 0.032 : 0.034)));

  let heroFont = Math.round(short * (portrait ? 0.056 : 0.062));
  let heroLines = this.introWrapText(scriptureText, heroFont, contentW, 5);
  while (heroLines.length > (portrait ? 4 : 3) && heroFont > short * 0.038) {
    heroFont = Math.round(heroFont * 0.94);
    heroLines = this.introWrapText(scriptureText, heroFont, contentW, 5);
  }
  if (!heroLines.length) heroLines = ['圣诞贺卡'];
  const heroLineH = heroFont * 1.62;
  const heroH = heroLines.length * heroLineH;
  const kickerBlockH = kickerFont * 3.1;
  const refBlockH = scriptureRef ? refFont * 2.2 : 0;
  const groupH = kickerBlockH + heroH + refBlockH;
  const groupCenterY = H * (portrait ? 0.455 : 0.445);
  const groupTop = groupCenterY - groupH / 2;
  const kickerY = groupTop + kickerFont * 0.95;
  const heroTop = kickerY + kickerFont * 2.15;
  const refY = heroTop + heroH + refFont * 1.5;

  /* 底部题签为 TO / FROM 让出高度，避免小署名压到标题或底框 */
  const signFont = Math.max(9, Math.round(short * 0.0125));
  const signShift = signLine ? signFont * 2.6 : 0;
  const titleRuleY = H * (portrait ? 0.79 : (1 - short * 0.155 / H)) - signShift;
  const titleLabelY = titleRuleY + titleLabelFont * 2.5;
  const titleY = titleLabelY + titleFont * 1.4;
  const signY = titleY + titleFont * 0.58 + signFont * 1.15;

  const serif = 'Songti SC, Noto Serif SC, Source Han Serif SC, STSong, SimSun, serif';
  const sans = 'PingFang SC, Noto Sans SC, Microsoft YaHei, system-ui, sans-serif';
  const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const rootClass = animate ? ' class="ijRoot"' : '';
  const bgClass = animate ? ' class="ijBgMove"' : '';
  const labelClass = animate ? ' class="ijLabel"' : '';
  const verseClass = animate ? ' class="ijVerse"' : '';
  const refClass = animate ? ' class="ijRef"' : '';
  const footClass = animate ? ' class="ijFoot"' : '';
  const parts = [];

  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">');
  if (animate) {
    parts.push('<style>' +
      '.ijRoot{animation:ijFade .5s ease both,ijOut .38s ease 1.62s forwards;}' +
      '.ijBgMove{animation:ijPush 2.2s cubic-bezier(.2,.7,.2,1) both;transform-box:fill-box;transform-origin:center;}' +
      '.ijHalo{animation:ijHalo 1.5s .08s ease-out both;}' +
      '.ijLabel{animation:ijFade .5s .1s ease both;}' +
      '.ijVerse{animation:ijRise .8s .16s cubic-bezier(.2,.8,.2,1) both;}' +
      '.ijRef{animation:ijRise .62s .38s cubic-bezier(.2,.8,.2,1) both;}' +
      '.ijFoot{animation:ijRise .7s .5s cubic-bezier(.2,.8,.2,1) both;}' +
      '.ijVerse,.ijRef,.ijFoot{transform-box:fill-box;transform-origin:center;}' +
      '@keyframes ijFade{from{opacity:0}to{opacity:1}}' +
      '@keyframes ijOut{to{opacity:0}}' +
      '@keyframes ijPush{from{transform:scale(1.035)}to{transform:scale(1)}}' +
      '@keyframes ijHalo{from{opacity:.35}to{opacity:1}}' +
      '@keyframes ijRise{from{opacity:0;transform:translateY(' + Math.round(short * 0.016) + 'px)}to{opacity:1;transform:translateY(0)}}' +
      '</style>');
  }
  parts.push('<defs>' +
    '<linearGradient id="ijBg" x1="0" y1="0" x2="0.7" y2="1">' +
      '<stop offset="0" stop-color="#0b1a25"/>' +
      '<stop offset="0.48" stop-color="#0a1620"/>' +
      '<stop offset="1" stop-color="#050c12"/>' +
    '</linearGradient>' +
    '<radialGradient id="ijKey" cx="26%" cy="6%" r="86%" gradientTransform="rotate(8 0.26 0.06)">' +
      '<stop offset="0" stop-color="#f2d6a2" stop-opacity="0.13"/>' +
      '<stop offset="0.4" stop-color="#e8b86d" stop-opacity="0.045"/>' +
      '<stop offset="1" stop-color="#e8b86d" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="ijRim" cx="82%" cy="80%" r="62%">' +
      '<stop offset="0" stop-color="#7fb3c8" stop-opacity="0.09"/>' +
      '<stop offset="1" stop-color="#7fb3c8" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="ijFoot" cx="50%" cy="94%" r="56%">' +
      '<stop offset="0" stop-color="#e8b86d" stop-opacity="0.055"/>' +
      '<stop offset="1" stop-color="#e8b86d" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="ijHalo" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0" stop-color="#e8b86d" stop-opacity="0.075"/>' +
      '<stop offset="0.55" stop-color="#e8b86d" stop-opacity="0.025"/>' +
      '<stop offset="1" stop-color="#e8b86d" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="ijCool" cx="76%" cy="82%" r="62%">' +
      '<stop offset="0" stop-color="#7fb3c8" stop-opacity="0.07"/>' +
      '<stop offset="1" stop-color="#7fb3c8" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="ijVignette" cx="50%" cy="44%" r="74%">' +
      '<stop offset="0" stop-color="#03090f" stop-opacity="0"/>' +
      '<stop offset="0.66" stop-color="#03090f" stop-opacity="0.18"/>' +
      '<stop offset="1" stop-color="#03090f" stop-opacity="0.66"/>' +
    '</radialGradient>' +
    '<linearGradient id="ijRule" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#e8b86d" stop-opacity="0"/>' +
      '<stop offset="0.5" stop-color="#e8b86d" stop-opacity="0.85"/>' +
      '<stop offset="1" stop-color="#e8b86d" stop-opacity="0"/>' +
    '</linearGradient>' +
    '<linearGradient id="ijRuleV" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#e8b86d" stop-opacity="0"/>' +
      '<stop offset="0.5" stop-color="#e8b86d" stop-opacity="0.55"/>' +
      '<stop offset="1" stop-color="#e8b86d" stop-opacity="0"/>' +
    '</linearGradient>' +
    '<pattern id="ijGrain" width="' + Math.max(3, Math.round(short * 0.016)) + '" height="' + Math.max(3, Math.round(short * 0.016)) + '" patternUnits="userSpaceOnUse">' +
      '<circle cx="1" cy="1" r="0.8" fill="#f4ead6" opacity="0.055"/>' +
    '</pattern>' +
  '</defs>');

  parts.push('<g' + rootClass + '>');
  parts.push('<g' + bgClass + '>');
  parts.push('<rect x="' + (-short * 0.04) + '" y="' + (-short * 0.04) + '" width="' + (W + short * 0.08) + '" height="' + (H + short * 0.08) + '" fill="url(#ijBg)"/>');
  parts.push('<rect x="' + (-short * 0.04) + '" y="' + (-short * 0.04) + '" width="' + (W + short * 0.08) + '" height="' + (H + short * 0.08) + '" fill="url(#ijKey)"/>');
  parts.push('<rect x="' + (-short * 0.04) + '" y="' + (-short * 0.04) + '" width="' + (W + short * 0.08) + '" height="' + (H + short * 0.08) + '" fill="url(#ijRim)"/>');
  parts.push('<ellipse cx="' + Math.round(W / 2) + '" cy="' + Math.round(groupCenterY) + '" rx="' + Math.round(contentW * 0.62) + '" ry="' + Math.round(short * 0.25) + '" fill="url(#ijHalo)"' + (animate ? ' class="ijHalo"' : '') + '/>');
  parts.push('<rect width="' + W + '" height="' + H + '" fill="url(#ijCool)"/>');
  parts.push('<rect width="' + W + '" height="' + H + '" fill="url(#ijFoot)"/>');
  parts.push('<rect width="' + W + '" height="' + H + '" fill="url(#ijGrain)" opacity="0.55"/>');
  parts.push('<rect width="' + W + '" height="' + H + '" fill="url(#ijVignette)"/>');
  parts.push('</g>');

  /* 双线细框 + 四角短线 + 上下中心的菱形 */
  parts.push('<rect x="' + frameInset + '" y="' + frameInset + '" width="' + (W - frameInset * 2) + '" height="' + (H - frameInset * 2) + '" fill="none" stroke="#e8b86d" stroke-opacity="0.28" stroke-width="1.15"/>');
  parts.push('<rect x="' + innerInset + '" y="' + innerInset + '" width="' + (W - innerInset * 2) + '" height="' + (H - innerInset * 2) + '" fill="none" stroke="#f4ead6" stroke-opacity="0.075" stroke-width="0.9"/>');
  parts.push('<rect x="' + Math.round(W * 0.18) + '" y="' + frameInset + '" width="' + Math.round(W * 0.64) + '" height="1" fill="url(#ijRule)" opacity="0.45"/>');
  parts.push('<rect x="' + frameInset + '" y="' + Math.round(H * 0.18) + '" width="1" height="' + Math.round(H * 0.64) + '" fill="url(#ijRuleV)" opacity="0.22"/>');
  const corner = Math.max(16, Math.round(short * 0.034));
  const cornerPad = Math.round(short * 0.046);
  const corners = [[cornerPad, cornerPad, 1, 1], [W - cornerPad, cornerPad, -1, 1], [cornerPad, H - cornerPad, 1, -1], [W - cornerPad, H - cornerPad, -1, -1]];
  for (let c = 0; c < corners.length; c += 1) {
    const item = corners[c];
    parts.push('<path d="M' + item[0] + ' ' + (item[1] + item[3] * corner) + ' L' + item[0] + ' ' + item[1] + ' L' + (item[0] + item[2] * corner) + ' ' + item[1] + '" fill="none" stroke="#e8b86d" stroke-opacity="0.38" stroke-width="1.2"/>');
  }
  const diamond = (x, y, r) => 'M' + (x - r) + ' ' + y + ' L' + x + ' ' + (y - r) + ' L' + (x + r) + ' ' + y + ' L' + x + ' ' + (y + r) + ' Z';
  parts.push('<path d="' + diamond(Math.round(W / 2), frameInset, Math.max(3, Math.round(short * 0.004))) + '" fill="#e8b86d" opacity="0.7"/>');
  parts.push('<path d="' + diamond(Math.round(W / 2), H - frameInset, Math.max(3, Math.round(short * 0.004))) + '" fill="#e8b86d" opacity="0.55"/>');
  parts.push('<line x1="' + Math.round(W / 2) + '" y1="' + (frameInset + 2) + '" x2="' + Math.round(W / 2) + '" y2="' + Math.round(frameInset + short * 0.055) + '" stroke="#e8b86d" stroke-opacity="0.32" stroke-width="1"/>');
  parts.push('<circle cx="' + Math.round(W / 2) + '" cy="' + Math.round(frameInset + short * 0.055) + '" r="' + Math.max(2, Math.round(short * 0.0025)) + '" fill="#e8b86d" opacity="0.65"/>');

  /* 顶部标识 */
  parts.push('<g' + labelClass + '>');
  parts.push('<rect x="' + Math.round(W / 2 - short * 0.042) + '" y="' + Math.round(kickerY - kickerFont * 1.72) + '" width="' + Math.round(short * 0.084) + '" height="1" fill="url(#ijRule)"/>');
  parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(kickerY) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + mono + '" font-size="' + kickerFont + '" font-weight="600" letter-spacing="' + Math.max(1, Math.round(kickerFont * 0.28)) + '" fill="#c9a26b">' + labelText + '</text>');
  parts.push('</g>');

  /* 经句主体 */
  parts.push('<g' + verseClass + '>');
  parts.push('<rect x="' + Math.round(marginX - short * 0.022) + '" y="' + Math.round(heroTop + heroH * 0.1) + '" width="' + Math.max(2, Math.round(short * 0.0024)) + '" height="' + Math.round(heroH * 0.8) + '" fill="#e8b86d" fill-opacity="0.5"/>');
  for (let i = 0; i < heroLines.length; i += 1) {
    const y = heroTop + heroLineH * (i + 0.5);
    parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(y) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + serif + '" font-size="' + heroFont + '" font-weight="500" letter-spacing="' + Math.round(heroFont * 0.018) + '" fill="#f7eedb">' + this.introXmlEscape(heroLines[i]) + '</text>');
  }
  parts.push('</g>');

  /* 出处 */
  if (scriptureRef) {
    const refWidth = Array.from(scriptureRef).reduce((sum, ch) => sum + (/[\u0000-\u00ff]/.test(ch) ? refFont * 0.56 : refFont), 0);
    const refRuleGap = Math.max(14, Math.round(short * 0.018));
    const refRuleW = Math.max(18, Math.round(short * 0.026));
    parts.push('<g' + refClass + '>');
    parts.push('<line x1="' + Math.round(W / 2 - refWidth / 2 - refRuleGap - refRuleW) + '" y1="' + Math.round(refY) + '" x2="' + Math.round(W / 2 - refWidth / 2 - refRuleGap) + '" y2="' + Math.round(refY) + '" stroke="#e8b86d" stroke-opacity="0.55" stroke-width="1.1"/>');
    parts.push('<line x1="' + Math.round(W / 2 + refWidth / 2 + refRuleGap) + '" y1="' + Math.round(refY) + '" x2="' + Math.round(W / 2 + refWidth / 2 + refRuleGap + refRuleW) + '" y2="' + Math.round(refY) + '" stroke="#e8b86d" stroke-opacity="0.55" stroke-width="1.1"/>');
    parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(refY) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + serif + '" font-size="' + refFont + '" font-weight="600" letter-spacing="' + Math.round(refFont * 0.12) + '" fill="#e8b86d">' + this.introXmlEscape(scriptureRef) + '</text>');
    parts.push('</g>');
  }

  /* 底部题签：一条短金线 + 小标签 + 宋体标题 + TO / FROM 小署名 */
  if (title) {
    parts.push('<g' + footClass + '>');
    parts.push('<rect x="' + Math.round(W / 2 - short * 0.075) + '" y="' + Math.round(titleRuleY) + '" width="' + Math.round(short * 0.15) + '" height="1" fill="url(#ijRule)" opacity="0.75"/>');
    parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(titleLabelY) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + mono + '" font-size="' + titleLabelFont + '" font-weight="500" letter-spacing="' + Math.max(1, Math.round(titleLabelFont * 0.3)) + '" fill="#8fa6ad">CARD · 祝福主题</text>');
    parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(titleY) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + serif + '" font-size="' + titleFont + '" font-weight="600" letter-spacing="' + Math.round(titleFont * 0.08) + '" fill="#f1e5cf">' + this.introXmlEscape(title) + '</text>');
    /* 收件人 / 寄件人：标题与底框之间的小号 mono 行；两端都空时整行不画 */
    if (signLine) {
      parts.push('<text x="' + Math.round(W / 2) + '" y="' + Math.round(signY) + '" text-anchor="middle" dominant-baseline="middle" font-family="' + mono + '" font-size="' + signFont + '" font-weight="500" letter-spacing="' + Math.max(1, Math.round(signFont * 0.24)) + '" fill="#8fa6ad" fill-opacity="0.9">' + this.introXmlEscape(signLine) + '</text>');
    }
    parts.push('</g>');
  }

  parts.push('</g>');
  parts.push('</svg>');
  return parts.join('');
},

      buildIntroConfig() {
        const meta = this.introMeta;
        if (!meta || (!meta.scriptureText && !meta.scriptureRef)) return null;
        return {
          seconds: 2,
          width: meta.width,
          height: meta.height,
          svg: this.buildIntroSvg(meta, true),
          snapshot: this.buildIntroSvg(meta, false)
        };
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
        if (Array.isArray(html)) html = html.join('\n');
        if (typeof html !== 'string' || !html.trim()) return html;

        const marker = 'data-leafer-capture';
        if (html.indexOf(marker) !== -1) return html;
        /* 这个查看器只服务圣诞贺卡：只注入必要的运行时 + 极简十字架背景（作为氛围元素），
           不注入 MathJax / 小黑板等数学专用元素。 */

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
        const needMathEngine = false;
        const mathEngineInjection = needMathEngine && window.__ML_MATH_ENGINE__
          ? String(window.__ML_MATH_ENGINE__)
          : '';
        /* 小学版：宿主绘制小黑板背景，页面只负责粉笔色内容 */
        const blackboardInjection = '';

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
        /* 左上角经句出处角标（#banner）与章节块里的出处重复，宿主统一隐藏；
           章节块内的出处、要点编号与章节名保持不变。 */
        const cornerCitationOffStyle = '#banner{display:none!important}';
        /* 画布风格：默认「圣夜」；给 html 加 data-ml-theme="chapel" 时切到纸白现代版（晨光）。
           只用样式注入，不改生成页代码；canvas 统一反相 + 色相旋转，DOM 字幕 / 十字架单独改色。 */
        const canvasThemeStyle = `
#__ml_canvas_theme_wrap__ {
  /* 用 absolute 而不是 fixed：微信 / iOS 对 fixed + filter 的组合更容易白屏 */
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  pointer-events: none;
}
#__ml_canvas_theme_wrap__ canvas {
  position: absolute !important;
  top: 0 !important;
  left: 0 !important;
}
html[data-ml-theme="chapel"] { background: #FAF7F0 !important; }
html[data-ml-theme="chapel"] body { background: #FAF7F0 !important; }
/* 卡片本身可能是纸白底（生成时选了纸色主题），「圣夜」也要把画面翻成夜色；
   反过来，深色卡片的「晨光」翻成纸白。底色由 data-ml-base-theme 记录。 */
html[data-ml-base-theme="light"][data-ml-theme="codex"] { background: #0A1420 !important; }
html[data-ml-base-theme="light"][data-ml-theme="codex"] body {
  background: linear-gradient(166deg, #0A1420 0%, #0B1926 48%, #0F1F1A 100%) !important;
  background-color: #0A1420 !important;
}
/* 微信 WebView 对 canvas 直接套 CSS filter 容易整块白屏：
   把画布移进一个固定定位的包裹层，对包裹层做反相，canvas 本身不再带 filter。
   截图 / 录制仍从包裹层读取同一条 filter，成片保持一致。 */
html[data-ml-base-theme="dark"][data-ml-theme="chapel"] #__ml_canvas_theme_wrap__,
html[data-ml-base-theme="light"][data-ml-theme="codex"] #__ml_canvas_theme_wrap__ {
  -webkit-filter: invert(1) hue-rotate(180deg) brightness(1.03) contrast(0.94);
  filter: invert(1) hue-rotate(180deg) brightness(1.03) contrast(0.94);
}
html[data-ml-theme="chapel"] canvas {
  -webkit-filter: none !important;
  filter: none !important;
}
html[data-ml-theme="chapel"] #__ml_host_subtitle__ {
  background: linear-gradient(
    180deg,
    rgba(250, 247, 240, 0) 0%,
    rgba(250, 247, 240, 0.5) 48%,
    rgba(250, 247, 240, 0.92) 100%
  ) !important;
}
html[data-ml-theme="chapel"] #__ml_host_subtitle_text__ {
  background: transparent !important;
  border: 0 !important;
  color: #1E1B18 !important;
  text-shadow: 0 1px 0 rgba(250, 247, 240, 0.9), 0 6px 20px rgba(250, 247, 240, 0.8) !important;
  box-shadow: none !important;
}
html[data-ml-theme="chapel"] #subtitle {
  background: rgba(250, 247, 240, 0.92) !important;
  color: #1E1B18 !important;
}
html[data-ml-theme="chapel"] #__ml_sermon_crosses__ {
  color: rgba(30, 27, 24, 0.26) !important;
}
html[data-ml-theme="chapel"] #__ml_intro_overlay__ {
  filter: invert(1) hue-rotate(180deg) brightness(1.03) contrast(0.94);
}
html[data-ml-theme="chapel"] #__leafer_loading_overlay__ {
  background: rgba(250, 247, 240, 0.96) !important;
  color: #1E1B18 !important;
}
html[data-ml-theme="chapel"] .__leafer_loading_card__ {
  background: rgba(255, 255, 255, 0.94) !important;
  border-color: rgba(30, 27, 24, 0.12) !important;
  color: #1E1B18 !important;
}
html[data-ml-theme="chapel"] .__leafer_loading_title__ {
  color: #1E1B18 !important;
}
html[data-ml-theme="chapel"] .__leafer_loading_hint__ {
  color: #6B6259 !important;
}
/* 纸白底卡片切到「圣夜」：DOM 字幕 / 十字架同步换成夜色配色 */
html[data-ml-base-theme="light"][data-ml-theme="codex"] #__ml_host_subtitle__ {
  background: linear-gradient(
    180deg,
    rgba(8, 17, 27, 0) 0%,
    rgba(8, 17, 27, 0.55) 48%,
    rgba(8, 17, 27, 0.92) 100%
  ) !important;
}
html[data-ml-base-theme="light"][data-ml-theme="codex"] #__ml_host_subtitle_text__ {
  background: transparent !important;
  border: 0 !important;
  color: #F4EAD6 !important;
  text-shadow: 0 1px 0 rgba(8, 17, 27, 0.9), 0 6px 20px rgba(8, 17, 27, 0.8) !important;
  box-shadow: none !important;
}
html[data-ml-base-theme="light"][data-ml-theme="codex"] #subtitle {
  background: rgba(8, 17, 27, 0.72) !important;
  color: #F4EAD6 !important;
}
html[data-ml-base-theme="light"][data-ml-theme="codex"] #__ml_sermon_crosses__ {
  color: rgba(244, 234, 214, 0.26) !important;
}
html[data-ml-base-theme="light"][data-ml-theme="codex"] #__leafer_loading_overlay__ {
  background: rgba(8, 17, 27, 0.96) !important;
  color: #F4EAD6 !important;
}
html[data-ml-base-theme="light"][data-ml-theme="codex"] .__leafer_loading_card__ {
  background: rgba(15, 26, 38, 0.94) !important;
  border-color: rgba(244, 234, 214, 0.14) !important;
  color: #F4EAD6 !important;
}
html[data-ml-base-theme="light"][data-ml-theme="codex"] .__leafer_loading_title__ {
  color: #F4EAD6 !important;
}
html[data-ml-base-theme="light"][data-ml-theme="codex"] .__leafer_loading_hint__ {
  color: #B8AC97 !important;
}
`;
        const hostSubtitleStyle = `
#__ml_host_subtitle__ {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2147482999;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  box-sizing: border-box;
  width: 100%;
  height: 23vh;
  min-height: 132px;
  max-height: 280px;
  padding: 0 7% calc(4.2vh + 54px);
  pointer-events: none;
  font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  /* 只铺一层从透明到墨色的底部渐隐，字幕像电影字幕落在画面里，
     不再用一个黑色胶囊框压住画面装饰和文案。 */
  background: linear-gradient(
    180deg,
    rgba(5, 10, 18, 0) 0%,
    rgba(5, 10, 18, 0.16) 38%,
    rgba(5, 10, 18, 0.62) 74%,
    rgba(5, 10, 18, 0.78) 100%
  );
}
#__ml_host_subtitle_text__ {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  max-width: 100%;
  max-height: 100%;
  overflow: hidden;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #f6efe2;
  font-size: clamp(18px, 2.9vmin, 40px);
  font-weight: 500;
  line-height: 1.45;
  letter-spacing: 0.015em;
  text-align: center;
  text-wrap: balance;
  text-shadow:
    0 1px 2px rgba(0, 0, 0, 0.62),
    0 6px 22px rgba(0, 0, 0, 0.4);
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

        /* 2 秒开场：经句出处 + 经句原文。
           配置、样式与 iframe 占位一起注入；运行时等首帧就绪后再显示，
           并把动画时钟按住 2 秒，避免开场被加载遮罩吃掉。 */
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
  background: transparent;
  pointer-events: none;
}
#__ml_intro_overlay__ iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
}
html.__ml-intro-playing #subtitle {
  display: none !important;
  visibility: hidden !important;
}
</style>
` : '';
        const introOverlay = introConfig ? [
          '',
          '<!-- 2 秒开场过渡：经句出处 + 经句原文；开场期间动画时钟保持在 0 秒 -->',
          '<div id="__ml_intro_overlay__" aria-hidden="true">',
          '  <iframe id="__ml_intro_frame__" title="经句开场" scrolling="no"></iframe>',
          '</div>',
          ''
        ].join('\n') : '';

        /* 贺卡背景：只有 6 个极简十字架，固定在画布四周的安全边距内，
           不碰顶部经句条、正文、插画和底部字幕区。 */
        /* 不再注入四周的十字架装饰：它们会落在标题 / 字幕附近，
           被误认成画布上的“T”形杂点，也破坏独立作品展的干净感。 */
        const needSermonCrosses = false;
        const sermonCrossStyle = needSermonCrosses ? `
#__ml_sermon_crosses__ {
  position: fixed;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  color: rgba(232, 184, 109, 0.18);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(13px, 2.1vmin, 24px);
  line-height: 1;
}
#__ml_sermon_crosses__ span {
  position: absolute;
  transform: translate(-50%, -50%);
  font-weight: 400;
}
` : '';
        const sermonCrossLayer = needSermonCrosses ? [
          '<div id="__ml_sermon_crosses__" data-ml-sermon-crosses="1" aria-hidden="true">',
          '  <span style="left: 50%; top: 3%;">✝</span>',
          '  <span style="left: 97%; top: 4%;">✝</span>',
          '  <span style="left: 3%; top: 24%;">✝</span>',
          '  <span style="left: 97%; top: 24%;">✝</span>',
          '  <span style="left: 3%; top: 68%;">✝</span>',
          '  <span style="left: 97%; top: 68%;">✝</span>',
          '</div>'
        ].join('') : '';

        const loadingOverlay = [
          '',
          '<!-- leafer loading overlay injected before base64 encoding -->',
          '<div id="__leafer_loading_overlay__" role="status" aria-live="polite">',
          '  <div class="__leafer_loading_card__">',
          '    <span class="__leafer_loading_spinner__" aria-hidden="true"></span>',
          '    <div class="__leafer_loading_copy__">',
          '      <strong id="__leafer_loading_title__" class="__leafer_loading_title__">正在把这张圣诞贺卡展开…</strong>',
          '      <span id="__leafer_loading_hint__" class="__leafer_loading_hint__">雪落下来之前，先把灯点亮…</span>',
          '      <span class="__leafer_loading_wechat__">微信里若等得久，点右上角 ··· 到浏览器里打开这张贺卡。</span>',
          '    </div>',
          '  </div>',
          '</div>',
          sermonCrossLayer,
          introOverlay,
          hostSubtitleLayer,
          ''
        ].join('\n');

        const headInjection = [
          '',
          '<!-- leafer CDN fallback + host subtitle + capture bridge + loading UI injected before base64 encoding -->',
          '<script>(function(){try{Object.defineProperty(window,"devicePixelRatio",{value:1,writable:true,configurable:true});}catch(e){try{window.devicePixelRatio=1;}catch(e2){}}})();<' + '/script>',
          '<style id="__ml_subtitle_safe_style__">' + hostSubtitleSafeStyle + '</style>',
          mathEngineInjection,
          introStyle,
          introConfigScript,
          hostSubtitleData,
          hostSubtitleStyleTag,
          sermonCrossStyle ? '<style id="__ml_sermon_cross_style__">' + sermonCrossStyle + '</style>' : '',
          /* 桥接运行时必须排在 leafer.min.js 之前：leafer 是 220KB 的阻塞脚本，
             首次打开（尤其手机 / 微信冷缓存）下载 + 执行可能超过 3.5s，
             排在它后面的 bridge-alive 会被一起拖慢，宿主误判「脚本无法执行」
             并降级 data → Blob → srcdoc。运行时本身不依赖 Leafer 已加载
             （首帧检测只看 DOM 里的 canvas 像素），提前执行不影响后续能力。
             开场配置 / 字幕数据脚本必须排在桥接之前：运行时启动时会读取
             __ML_INTRO_CONFIG__ 与 __ML_HOST_SUBTITLES__。 */
          '<script ' + marker + '="bridge">',
          this.buildCaptureRuntimeSource(),
          '<' + '/script>',
          '<script src="' + (window.location.origin + '/common/leafer.min.js') + '"><' + '/script>',
          '<style id="__leafer_loading_style__">' + loadingStyle + '</style>',
          '<style id="__ml_cite_corner_off__">' + cornerCitationOffStyle + '</style>',
          '<style id="__ml_canvas_theme_style__">' + canvasThemeStyle + '</style>',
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
        if (!insertAfterTag(/<body(?:\s[^>]*)?>/i, loadingOverlay)) {
          const bodyClose = /<\/body\s*>/i.exec(output);
          if (bodyClose) {
            output = output.slice(0, bodyClose.index) + loadingOverlay + output.slice(bodyClose.index);
          } else {
            const htmlClose = /<\/html\s*>/i.exec(output);
            if (htmlClose) {
              output = output.slice(0, htmlClose.index) + loadingOverlay + output.slice(htmlClose.index);
            } else {
              output += loadingOverlay;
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
        this.positionDubPanel();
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
        if (this._hostAudioGestureHandler) {
          document.removeEventListener('pointerdown', this._hostAudioGestureHandler, true);
          document.removeEventListener('touchstart', this._hostAudioGestureHandler, true);
          document.removeEventListener('click', this._hostAudioGestureHandler, true);
          this._hostAudioGestureHandler = null;
        }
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
        if (!this.accessAllowed) return;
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
        if (!this.accessAllowed) return;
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
        if (!this.accessAllowed) return;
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

      getModalRoot(key) {
        const map = {
          error: '.tl-error-dialog',
          poster: '.tl-poster-dialog',
          posterConfirm: '.tl-poster-confirm',
          edit: '.tl-edit-dialog',
          access: '.tl-access-dialog',
          autoDub: '.tl-dub-confirm',
          cardNote: '.tl-notes-drawer-sheet',
          diag: '.tl-diag'
        };
        if (!map[key] || typeof document === 'undefined') return null;
        return document.querySelector(map[key]);
      },

      focusActiveModal(key) {
        const root = this.getModalRoot(key);
        if (!root) return;
        if (!this._modalReturnFocus) {
          const active = typeof document !== 'undefined' ? document.activeElement : null;
          if (active && active !== document.body && !root.contains(active)) {
            this._modalReturnFocus = active;
          }
        }
        const fieldSelector = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled])';
        const selector = fieldSelector + ', button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
        /* 表单类弹窗优先聚焦第一个输入项；确认 / 错误类弹窗再退到第一个按钮 */
        const focusable = root.querySelector(fieldSelector) || root.querySelector(selector);
        const target = focusable || root;
        if (!focusable && !target.hasAttribute('tabindex')) {
          target.setAttribute('tabindex', '-1');
        }
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          try { target.focus(); } catch (error2) { /* 忽略 */ }
        }
      },

      restoreModalFocus() {
        const target = this._modalReturnFocus;
        this._modalReturnFocus = null;
        if (!target || !target.isConnected || typeof target.focus !== 'function') return;
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          try { target.focus(); } catch (error2) { /* 忽略 */ }
        }
      },

      handleKeydown(event) {
        if (event.key !== 'Escape' && event.key !== 'Esc' && event.keyCode !== 27) return;
        /* 按层级关闭：错误弹窗在最上层，其次是海报 / 编辑 / 权限 / 配音确认 / 寄语 / 诊断 */
        if (this.errorDialogVisible) {
          event.preventDefault();
          this.closeErrorDialog();
          return;
        }
        if (this.posterConfirmOpen) {
          event.preventDefault();
          this.cancelPosterGeneration();
          return;
        }
        if (this.editOpen) {
          event.preventDefault();
          this.closeCardEditor();
          return;
        }
        if (this.accessOpen) {
          event.preventDefault();
          this.closeAccessSettings();
          return;
        }
        if (this.posterOpen) {
          event.preventDefault();
          this.closePosterDialog();
          return;
        }
        if (this.autoDubPromptVisible) {
          event.preventDefault();
          this.declineAutoDub();
          return;
        }
        if (this.cardNoteOpen) {
          event.preventDefault();
          this.closeCardNote();
          return;
        }
        if (this.diagOpen) {
          event.preventDefault();
          this.closeDiagPanel();
        }
      },

      /* ---------- 贺卡寄语：旧版六段式 Markdown（保留解析能力，当前模板不再调用） ---------- */
      normalizeStudyNotes(value) {
        let text = '';
        if (Array.isArray(value)) {
          text = value
            .map((item) => String(item === undefined || item === null ? '' : item))
            .join('\n');
        } else if (value !== undefined && value !== null) {
          text = String(value);
        }
        text = text.replace(/\r\n?/g, '\n');
        /* 模型偶尔把换行二次转义成字面量 \n；只在没有真实换行时展开，避免误伤代码式文本 */
        text = text.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n');
        text = text.replace(/<br\s*\/?>/gi, '\n');
        text = text
          .replace(/^\s*```[a-zA-Z0-9_-]*\s*\n?/, '')
          .replace(/\n?```\s*$/, '');
        return text.trim();
      },

      toggleCardNote() {
        this.cardNoteOpen = !this.cardNoteOpen;
      },

      closeCardNote() {
        this.cardNoteOpen = false;
      },

      /* ---------- 修改贺卡内容：仅作者；写回 accountData 并持久化 ---------- */
      openCardEditor() {
        if (!this.canGeneratePoster) return;
        const data = this.accountData || {};
        this.editForm = {
          title: String(data.title || ''),
          to: String(data.to || ''),
          from: String(data.from || ''),
          greeting: String(data.greeting || ''),
          scriptureText: String(data.scriptureText || ''),
          scriptureRef: String(data.scriptureRef || '')
        };
        this.editError = '';
        this.editMessage = '';
        this.editOpen = true;
      },

      closeCardEditor() {
        if (this.editSaving) return;
        this.editOpen = false;
        this.editError = '';
        this.editMessage = '';
        if (this._editCloseTimer) {
          clearTimeout(this._editCloseTimer);
          this._editCloseTimer = null;
        }
      },

      /** 贺卡文本统一归一：换行统一为 \n、NFC 规范化、首尾空白裁掉 */
      normalizeCardText(value) {
        const raw = value === undefined || value === null ? '' : String(value);
        let text = raw.replace(/\r\n?/g, '\n');
        if (typeof text.normalize === 'function') text = text.normalize('NFC');
        return text.trim();
      },

      async saveCardContent() {
        if (this.editSaving) return;
        if (!this.canGeneratePoster) {
          this.editError = '只有当前作品记录的创建者可以修改贺卡内容。';
          return;
        }
        const title = this.normalizeCardText(this.editForm.title);
        const to = this.normalizeCardText(this.editForm.to);
        const from = this.normalizeCardText(this.editForm.from);
        const greeting = this.normalizeCardText(this.editForm.greeting);
        const scriptureText = this.normalizeCardText(this.editForm.scriptureText);
        const scriptureRef = this.normalizeCardText(this.editForm.scriptureRef);
        if (!title) {
          this.editError = '页面标题不能为空。';
          return;
        }
        if (title.length > 60) {
          this.editError = '页面标题最多 60 个字符。';
          return;
        }
        if (to.length > 24) {
          this.editError = '「写给」最多 24 个字符。';
          return;
        }
        if (from.length > 24) {
          this.editError = '「署名」最多 24 个字符。';
          return;
        }
        if (greeting.length > 1000) {
          this.editError = '寄语最多 1000 个字符，请精简后再保存。';
          return;
        }
        if (scriptureText.length > 300) {
          this.editError = '经文内容最多 300 个字符，请精简后再保存。';
          return;
        }
        if (scriptureRef.length > 40) {
          this.editError = '经文索引最多 40 个字符。';
          return;
        }
        const recordId = this.getCurrentRecordId();
        if (!recordId) {
          this.editError = '未找到当前作品记录，无法保存；请从作品页重新打开。';
          return;
        }
        const patch = {
          title: title,
          to: to,
          from: from,
          greeting: greeting,
          scriptureText: scriptureText,
          scriptureRef: scriptureRef
        };
        const nextAccountData = Object.assign({}, this.accountData, patch);
        this.editSaving = true;
        this.editError = '';
        this.editMessage = '';
        try {
          const origin =
            typeof window !== 'undefined' &&
            window.webCpu &&
            window.webCpu.documentPrefix
              ? window.webCpu.documentPrefix
              : location.origin;
          const documentId = (() => {
            try {
              return typeof WebTool !== 'undefined' && WebTool && WebTool.urlQuery
                ? WebTool.urlQuery(location.href, 'id') || ''
                : new URLSearchParams(location.search).get('id') || '';
            } catch (error) {
              return '';
            }
          })();
          const response = await fetch(origin + '/user/updateQuestionData', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'transweb-token': localStorage.getItem('transweb-token') || ''
            },
            body: JSON.stringify({
              id: recordId,
              documentId: documentId,
              result: JSON.stringify(nextAccountData)
            })
          });
          const responseText = await response.text();
          let data = null;
          try {
            data = responseText ? JSON.parse(responseText) : null;
          } catch (error) {
            if (response.status === 404) {
              throw new Error('保存接口返回 404：服务端尚未加载 /user/updateQuestionData，请重启或部署服务后重试。');
            }
            throw new Error('保存接口返回了非 JSON 响应（HTTP ' + response.status + '），请检查服务端是否已加载新路由。');
          }
          if (!data || Number(data.ret) !== 0) {
            throw new Error((data && data.message) || '数据库更新失败');
          }
          Object.assign(this.accountData, patch);
          try {
            document.title = title + ' · 圣诞贺卡';
          } catch (error) {
            /* 忽略 */
          }
          this.editMessage = '贺卡内容已保存。';
          try {
            window.dispatchEvent(
              new CustomEvent('ml-account-data-updated', {
                detail: { accountData: this.accountData, recordId: recordId }
              })
            );
          } catch (error) {
            /* 忽略 */
          }
          if (this._editCloseTimer) clearTimeout(this._editCloseTimer);
          this._editCloseTimer = setTimeout(() => {
            this._editCloseTimer = null;
            if (!this.editSaving) this.editOpen = false;
          }, 900);
        } catch (error) {
          this.editError = (error && error.message) || '贺卡内容保存失败。';
        } finally {
          this.editSaving = false;
        }
      },

      /* ---------- 生成专属海报：复用 appEditor 的「作品海报」思路，交给海报 Skill 生成 ---------- */

      /**
       * 打开海报生成器：把当前贺卡写成 agentInput（Skill 页面挂载后读取），
       * 再用 auto=true 让 Skill 直接开始生成。
       */
      openPosterDialog() {
        if (this.posterBusy || this.posterOpen || this.posterConfirmOpen || !this.canGeneratePoster) return;
        /* 先提醒积分消耗，用户确认后才真正启动海报 Skill */
        this.posterConfirmOpen = true;
      },

      cancelPosterGeneration() {
        this.posterConfirmOpen = false;
      },

      confirmPosterGeneration() {
        this.posterConfirmOpen = false;
        this.startPosterGeneration();
      },

      startPosterGeneration() {
        if (this.posterBusy || this.posterOpen || !this.canGeneratePoster) return;
        this.posterBusy = true;
        try {
          /* 对话框先以加载态出现；iframe load 后（且至少展示 600ms）再揭示内容 */
          this.posterFrameReady = false;
          this._posterOpenedAt = Date.now();
          if (this._posterReadyTimer) {
            clearTimeout(this._posterReadyTimer);
            this._posterReadyTimer = null;
          }
          if (this._posterFallbackTimer) {
            clearTimeout(this._posterFallbackTimer);
            this._posterFallbackTimer = null;
          }
          const shareUrl = this.buildPosterShareUrl();
          const lines = this.buildPosterPromptLines(shareUrl);
          try {
            sessionStorage.agentInput = lines.join('\n');
          } catch (error) {
            /* 隐私模式 / 存储被禁用时仍可打开 Skill，只是不会自动带入内容 */
          }
          const origin = (typeof window !== 'undefined' && window.webCpu && window.webCpu.documentPrefix)
            ? window.webCpu.documentPrefix
            : location.origin;
          /* Skill：圣诞贺卡海报生成；auto=true 让页面挂载后读取 agentInput 并直接生成 */
          this.posterUrl = origin + '/skill.html?id=5562db870c531076089140a43243d637&solo=true&auto=true&_t=' + Date.now();
          try {
            /* 打开全屏海报浮层时锁住页面滚动，关闭后恢复原值 */
            this._posterBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
          } catch (error) {
            /* 忽略 */
          }
          this.posterOpen = true;
          /* 海报 Skill 较重 / 弱网时 iframe load 可能很晚；兜底放行，避免永远停在等待层 */
          this._posterFallbackTimer = setTimeout(() => {
            this._posterFallbackTimer = null;
            if (this.posterOpen) this.posterFrameReady = true;
          }, 8000);
        } finally {
          this.posterBusy = false;
        }
      },

      handlePosterFrameLoad() {
        if (!this.posterOpen) return;
        const elapsed = Date.now() - (this._posterOpenedAt || 0);
        const wait = Math.max(0, 600 - elapsed);
        if (this._posterReadyTimer) clearTimeout(this._posterReadyTimer);
        if (this._posterFallbackTimer) {
          clearTimeout(this._posterFallbackTimer);
          this._posterFallbackTimer = null;
        }
        this._posterReadyTimer = setTimeout(() => {
          this._posterReadyTimer = null;
          if (this.posterOpen) this.posterFrameReady = true;
        }, wait);
      },

      closePosterDialog() {
        this.posterOpen = false;
        this.posterUrl = '';
        try {
          if (this._posterBodyOverflow !== undefined) {
            document.body.style.overflow = this._posterBodyOverflow;
            this._posterBodyOverflow = undefined;
          }
        } catch (error) {
          /* 忽略 */
        }
      },

      /**
       * 海报二维码指向当前作品：沿用 appEditor 的「作品链接」规则，
       * 保留当前页面的其它参数（例如 viewer.html 的 template），只覆盖 id / dataId / dataView / solo。
       */
      /** 海报二维码指向独立贺卡页：gift.html?id=<作品记录 _id>。
       *  gift.html 与 viewer.html 同源，读取 id / dataId 加载 questionData 并渲染贺卡。 */
      buildPosterShareUrl() {
        const origin = (typeof window !== 'undefined' && window.webCpu && window.webCpu.documentPrefix)
          ? window.webCpu.documentPrefix
          : location.origin;
        const dataId = this.getCurrentRecordId();
        /* 没有作品记录时退回当前页面，保证二维码至少能打开这张贺卡 */
        if (!dataId) {
          return (origin || '') + (location.pathname || '/') + (location.search || '');
        }
        const base = String(origin || '').replace(/\/$/, '');
        return base + '/bucket/assets/html/gift.html?id=' + encodeURIComponent(dataId);
      },

      /** 海报 Skill 的输入：字段口径与 appEditor 一致，并带上贺卡的收件人 / 祝福 / 经句 */
      buildPosterPromptLines(shareUrl) {
        const data = this.accountData || {};
        const to = String(data.to || '').trim();
        let author = '';
        try {
          author = localStorage.getItem('userName') || '';
        } catch (error) {
          author = '';
        }
        const from = String(data.from || '').trim() || author || '匿名';
        const greeting = String(data.greeting || '').trim();
        const scripture = [
          String(data.scriptureRef || '').trim(),
          String(data.scriptureText || '').trim()
        ].filter(Boolean).join(' ');
        const lines = [
          '请为下面这段圣诞卡动画设计一张「未拆封」的动画贺卡海报：画面停在拆开前的瞬间，让对方扫码拆开。',
          '作品标题:\t' + String(data.title || '').trim(),
          '作品描述:\t' + String(data.description || '').trim()
        ];
        if (to) lines.push('接收人:\t致 ' + to);
        if (from) lines.push('发送人:\t来自 ' + from);
        if (greeting) lines.push('主文案/祝福:\t' + greeting);
        if (scripture) lines.push('经句:\t' + scripture);
        lines.push('贺卡链接(二维码显示):\t' + shareUrl);
        return lines;
      },

      /**
       * 把旧版六段式 Markdown 渲染成可读的 HTML（当前模板不再调用，仅保留兼容）。
       * 先转义全部 HTML，再只生成标题 / 列表 / 段落 / 引用 / 分隔线，
       * 不渲染链接、图片、表格、原始 HTML，保证模型输出不会变成 XSS。
       */
      renderStudyMarkdown(markdown) {
        const source = String(markdown || '').replace(/\r\n?/g, '\n').trim();
        if (!source) return '';
        const escapeHtml = (value) => String(value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
        const inline = (value) => {
          const codes = [];
          let text = escapeHtml(value).replace(/`([^`]+)`/g, (match, code) => {
            codes.push('<code>' + code + '</code>');
            return '\u0000' + (codes.length - 1) + '\u0000';
          });
          text = text
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/__([^_]+)__/g, '<strong>$1</strong>');
          text = text.replace(/\u0000(\d+)\u0000/g, (match, index) => codes[Number(index)] || '');
          return text;
        };
        const html = [];
        let listType = '';
        let paragraph = [];
        const flushParagraph = () => {
          if (!paragraph.length) return;
          html.push('<p class="tl-note-p">' + paragraph.map(inline).join('<br>') + '</p>');
          paragraph = [];
        };
        const flushList = () => {
          if (listType === 'ul') html.push('</ul>');
          else if (listType === 'ol') html.push('</ol>');
          listType = '';
        };
        const lines = source.split('\n');
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i].trim();
          if (!line) {
            flushParagraph();
            flushList();
            continue;
          }
          if (/^```/.test(line)) {
            flushParagraph();
            flushList();
            continue;
          }
          if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
            flushParagraph();
            flushList();
            html.push('<hr class="tl-note-rule">');
            continue;
          }
          const heading = /^(#{1,4})\s*(.+)$/.exec(line);
          if (heading) {
            flushParagraph();
            flushList();
            const level = Math.min(4, Math.max(3, heading[1].length + 1));
            html.push('<h' + level + ' class="tl-note-h tl-note-h--' + level + '">' + inline(heading[2]) + '</h' + level + '>');
            continue;
          }
          const quote = /^>\s?(.*)$/.exec(line);
          if (quote) {
            flushParagraph();
            flushList();
            html.push('<blockquote class="tl-note-quote">' + inline(quote[1]) + '</blockquote>');
            continue;
          }
          const bullet = /^[-*+]\s+(.*)$/.exec(line);
          if (bullet) {
            flushParagraph();
            if (listType !== 'ul') {
              flushList();
              html.push('<ul class="tl-note-list">');
              listType = 'ul';
            }
            html.push('<li>' + inline(bullet[1]) + '</li>');
            continue;
          }
          const ordered = /^(\d+)[.、)]\s+(.*)$/.exec(line);
          if (ordered) {
            flushParagraph();
            if (listType !== 'ol') {
              flushList();
              html.push('<ol class="tl-note-list tl-note-list--ordered">');
              listType = 'ol';
            }
            html.push('<li>' + inline(ordered[2]) + '</li>');
            continue;
          }
          if (listType) flushList();
          paragraph.push(line);
        }
        flushParagraph();
        flushList();
        return html.join('');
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
        if (!this.accessAllowed) return;
        /* 没有作品内容时 iframe 是空的，探测必然失败；等内容到达后
           codeBase64Url 的 watcher 会重新排程。 */
        if (!this.hasPreviewSource) return;
        this.sourceFallbackTimer = setTimeout(() => {
          this.sourceFallbackTimer = null;
          if (!this.accessAllowed) return;
          if (!this.hasPreviewSource) return;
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
        if (!this.accessAllowed) return;
        if (!this.hasPreviewSource) return;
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
          message: '这张圣诞贺卡暂时打不开（已尝试几种加载方式），请换一个浏览器或刷新后再试。',
          timestamp: Date.now()
        });
      },

      switchIframeSource(mode) {
        if (!this.accessAllowed) return;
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
        if (!this.accessAllowed) return;
        /* 没有作品内容时 iframe 只是 about:blank：不标就绪、不启动首帧计时、
           不做兼容性探测，避免首次渲染就误报「无法执行预览脚本」。 */
        if (!this.hasPreviewSource) {
          this.iframeReady = false;
          return;
        }
        this.iframeReady = true;
        this.isRecording = false;
        this.isPaused = false;
        this.introActive = false;
        this._initialPauseSent = false;
        this.recordingSeconds = 0;
        this.recordingHasAudio = false;
        this.stopRecordingAutoStopWatch();
        this.rejectPendingCommands('iframe 已重新加载');
        this.requestPageErrors();
        if (!this.sceneReady) this.startSceneLoadingTimers();
        this.requestSceneStatus();
        /* iframe 重新加载后把当前画布风格补发一次；桥接没就绪时 ready 事件会再发 */
        setTimeout(() => {
          this.postCanvasTheme();
          this.postViewportScale();
          if (this._bgmFile && !this._bgmInIframe) this.syncBackgroundMusicToIframe('load');
        }, 80);
        if (this.bridgeAlive) this.clearSourceFallbackCheck();
        else this.scheduleSourceFallbackCheck();
        if (this.accessAllowed) this.scheduleLoadNarrationAttachment();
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

      /* 首次加载默认暂停：开场收起后由 finishIntro 停在 0 秒；没有开场卡的
         页面在这里补一次暂停，避免生成页 startLoop 自动播放。 */
      ensureInitialPaused() {
        if (this._initialPauseSent) return;
        this._initialPauseSent = true;
        this.postPlaybackControl('pause');
        this.playerPlaying = false;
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
        this.stopRecordingAutoStopWatch();
        this.statusMessage = '已到动画结尾，正在收尾录音…';
        /* 有配音时多录 0.8s post-roll，避免 MediaRecorder 在最后一个字结束前截断 */
        var endPad = this.recordingHasAudio ? 1200 : 0;
        setTimeout(() => {
          this.stopRecording().finally(() => {
            this.autoStopAtEndBusy = false;
          });
        }, endPad);
      },

      /**
       * 录制期间的自动收尾兜底：
       * 播放状态消息偶尔只停在 total 前 0.2–0.4 秒，或者最后一次
       * playing:false 没推过来；这里轮询父组件缓存的 playerTime / playerTotal，
       * 到达结尾就主动 stopRecording（内部会转 MP4）。
       */
      startRecordingAutoStopWatch() {
        this.stopRecordingAutoStopWatch();
        this.recordingAutoStopTimer = setInterval(() => {
          if (!this.isRecording || this.recordingBusy || this.autoStopAtEndBusy || this.visibilityPaused) return;
          const total = Number(this.playerTotal);
          const time = Number(this.playerTime);
          const recorded = Number(this.recordingSeconds);
          if (!isFinite(total) || total <= 0) return;
          const timeNearEnd = isFinite(time) && time >= total - 0.45;
          /* 录制时长兜底只在播放位置也接近结尾时生效，
             避免页面中途暂停后录制时长继续增长而误停。 */
          const recordedNearEnd = isFinite(recorded) && recorded >= total - 0.2 &&
            isFinite(time) && time >= total - 1.0;
          const nearEnd = timeNearEnd || recordedNearEnd;
          if (!nearEnd) return;
          this.handleAutoStopAtEnd({
            playing: false,
            time: total,
            total: total
          });
        }, 300);
      },

      stopRecordingAutoStopWatch() {
        if (this.recordingAutoStopTimer) {
          clearInterval(this.recordingAutoStopTimer);
          this.recordingAutoStopTimer = 0;
        }
      },

      handleMessage(event) {
        const message = event && event.data;
        if (!message) return;
        /* iframe 是 data:/blob: 不透明源，发送只能用 '*'；接收侧统一按 contentWindow 校验来源 */
        const previewFrame = this.$refs.previewIframe;
        const fromPreview = !!(previewFrame && previewFrame.contentWindow && event.source === previewFrame.contentWindow);
        if ((message.__microLesson || message.__leaferCapture === true) && !fromPreview) return;
        /* 组件状态初始化异常时也保证消息回执表存在，避免录制指令报 NaN / undefined */
        if (!this.pendingCommands) this.pendingCommands = Object.create(null);

        /* 动画页回推的播放状态：用来切换「暂停 / 播放」图标 */
        if (message.__microLesson === 'playback') {
          this._audioClock = {
            time: Number(message.time),
            audioTime: Number(message.audioTime),
            paused: message.audioPaused === true,
            at: Date.now()
          };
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
            this.timelineAudit.ack = Number(message.count) || 0;
            this.timelineAudit.ackVersion = Number(message.timelineVersion) || 0;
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

        if (message.event === 'canvas-tap') {
          this.toggleMobileBar();
          return;
        }


        /* 2 秒开场卡：画布还停在封面，宿主中央播放键先不露 */
        if (message.event === 'intro-start' || message.event === 'intro-done') {
          this.introActive = message.event === 'intro-start';
          return;
        }

        if (message.event === 'theme-base') {
          this.handleCanvasBaseTheme(message.data && message.data.base);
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
          this.postCanvasTheme();
          this.postViewportScale();
          if (this._bgmFile && !this._bgmInIframe) this.syncBackgroundMusicToIframe('load');
          this.queueNarration();
          this.ensureInitialPaused();
          return;
        }

        if (message.event === 'scene-ready') {
          this.handleBridgeAlive();
          this.markSceneReady();
          this.postCanvasTheme();
          this.postViewportScale();
          if (this._bgmFile && !this._bgmInIframe) this.syncBackgroundMusicToIframe('load');
          this.queueNarration();
          this.ensureInitialPaused();
          return;
        }

        /* 动画页没有接入 narration 消息：桥接已用预览器内的兜底播放器接管，
           这里只更新提示，不再重投配音消息。 */
        if (message.event === 'narration-fallback') {
          const fallbackMode = message.data && message.data.mode;
          this.dub.acked = true;
          if (this.dubRetryTimer) {
            clearTimeout(this.dubRetryTimer);
            this.dubRetryTimer = null;
          }
          if (fallbackMode === 'mobile' || fallbackMode === 'takeover') {
            /* PC / 移动端都是桥接主动接管，不是页面没接入；不提示“页面未接入” */
            this.dub.fallback = false;
            return;
          }
          this.dub.fallback = true;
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

        if (message.event === 'host-unlock') {
          this.unlockHostTimelineAudio();
          return;
        }

        if (message.event === 'narration-audio-state') {
          const info = message.data || {};
          this.dub.audioDebug = {
            mode: info.mode || '',
            ctxState: info.ctxState || '',
            started: info.started === true,
            sourceStarted: info.sourceStarted === true,
            audioSeconds: Number(info.audioSeconds) || 0,
            pcmPeak: Number(info.pcmPeak) || 0,
            pcmRms: Number(info.pcmRms) || 0,
            decodeFailures: Number(info.decodeFailures) || 0,
            at: Date.now()
          };
          return;
        }

        if (message.event === 'narration-error') {
          const info = message.data || {};
          this.dub.audioError = { kind: info.kind || '', detail: info.detail || '', at: Date.now() };
          return;
        }

        if (message.event === 'narration-audio-event') {
          this.dub.audioEvent = message.data || {};
          return;
        }

        if (message.event === 'narration-timeline') {
          this.dub.timelineAudioReady = !!(message.data && message.data.ready);
          this.dub.timelineAudioResolved = true;
          this.dub.timelineAudioMode = (message.data && message.data.mode) || '';
          return;
        }

        if (message.event === 'narration-blocked') {
          this.dub.audioBlocked = true;
          this.setDubHint('浏览器拦截了自动播放：点画面上的「开始播放配音」按钮即可。');
          return;
        }

        if (message.event === 'narration-unlocked') {
          this.dub.audioBlocked = false;
          this.setDubHint('配音声音已开启。');
          return;
        }

        if (message.event === 'playback') {
          const info = message.data || {};
          this._audioClock = {
            time: Number(info.time),
            audioTime: Number(info.audioTime),
            paused: info.audioPaused === true,
            at: Date.now()
          };
          this.playerPlaying = info.playing !== false;
          /* audioTime / audioPaused / audioDuration 目前没有视图消费，
             不再每帧写响应式字段，减少播放期间的无效重渲染。 */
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
            this.stopRecordingAutoStopWatch();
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
          this.stopRecordingAutoStopWatch();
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
      /**
       * 录制前把动画定格在 0 秒：先暂停，再 seek(0)，等第一帧稳定后才开录。
       * 旧顺序是「先开录、再 replay」，导出视频开头会带着上一帧 / 结尾帧，
       * 与网页上看到的从头播放不一致。
       */
      preparePlaybackForRecording() {
        const frame = this.$refs.previewIframe;
        if (frame && frame.contentWindow) {
          try {
            frame.contentWindow.postMessage({ __microLesson: 'pause' }, '*');
            frame.contentWindow.postMessage({ __microLesson: 'seek', time: 0 }, '*');
          } catch (error) {
            /* 忽略 */
          }
        }
        this.playerTime = 0;
        this.playerPlaying = false;
        const hostAudio = this._hostTimelineAudio;
        if (hostAudio) {
          try { hostAudio.pause(); } catch (error) { /* 忽略 */ }
          try { hostAudio.currentTime = 0; } catch (error) { /* 忽略 */ }
        }
      },

      /** 录制器就绪后从 0 秒开始播放，但不能用 replay 再重置一次。 */
      startRecordingPlayback() {
        const frame = this.$refs.previewIframe;
        if (!frame || !frame.contentWindow) return;
        try {
          frame.contentWindow.postMessage({ __microLesson: 'play' }, '*');
        } catch (error) {
          /* 忽略 */
        }
      },

      /** 等动画页确认收下配音，保证 <audio> 元素已经挂进 DOM。 */
      waitForNarrationAck(timeout) {
        return new Promise((resolve) => {
          const deadline = Date.now() + Math.max(200, Number(timeout) || 1200);
          const tick = () => {
            if (this.dub.acked || Date.now() >= deadline) {
              resolve(!!this.dub.acked);
              return;
            }
            setTimeout(tick, 50);
          };
          tick();
        });
      },

      async startRecording() {
        if (!this.iframeReady || !this.sceneReady || this.recordingBusy || this.isRecording) return;

        this.recordingBusy = true;
        this.visibilityPaused = false;
        this.visibilityPausedWasPaused = false;
        this.statusMessage = '正在启动录制…';

        try {
          /* 录制前先把已生成的配音投进页面；没有 <audio> 元素就采不到声音。
             即使之前 ack 过也重投一次，确保当前 iframe 里的 audio 元素是新的。 */
          if (this.dubDoneCount) {
            this.queueNarration();
            await this.waitForNarrationAck(1200);
          }

          if (this._bgmFile) {
            await this.prepareRecordingBackgroundMusic();
          }

          this.preparePlaybackForRecording();
          await new Promise((resolve) => setTimeout(resolve, 180));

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

          /* BGM 跟动画同时从 0 秒开始；录制器已经在采集 iframe 内的音频轨 */
          if (this._bgmInIframe) {
            this._iframeBgmVolume = null;
            this.syncBackgroundMusicToIframe('record-start', {
              volume: this.backgroundMusicGainValue()
            });
          }

          /* 录制器已经录到 0 秒定格帧，现在从 0 秒播放，不再 replay 重置。 */
          this.startRecordingPlayback();
          this.startRecordingAutoStopWatch();
          if (typeof document !== 'undefined' && document.hidden) {
            this.pauseRecordingForHiddenTab();
          }

          this.$emit('capture-recording-start', info || {});
        } catch (error) {
          this.isRecording = false;
          this.isPaused = false;
          this.recordingHasAudio = false;
          this.endRecordingBackgroundMusic();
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
        this.stopRecordingAutoStopWatch();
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
          this.endRecordingBackgroundMusic();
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

  /* 与 gift 页拆礼物 loading 层交叉淡化：贺卡从纸面轻轻浮起 */
  .rootContainerItem.is-shell-revealing {
    animation: tl-shell-enter 0.62s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes tl-shell-enter {
    0% {
      opacity: 0;
      transform: translateY(10px) scale(0.995);
      filter: blur(2px);
    }

    100% {
      opacity: 1;
      transform: translateY(0) scale(1);
      filter: blur(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .rootContainerItem.is-shell-revealing {
      animation: none;
    }
  }

  /* 作品展眉标：细字距 + 细线，替代“预览页”的工具感 */
  .spec-kicker {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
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

  .spec-kicker-line {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  /* 作者预览时的「生成专属海报」：单独一行，位于「圣诞贺卡」眉标上方 */
  .tl-poster-row {
    display: flex;
    justify-content: flex-start;
    width: 100%;
  }

  .spec-kicker i {
    flex: 1 1 auto;
    height: 1px;
    min-width: 24px;
    background: linear-gradient(90deg, rgba(154, 141, 123, 0.42), rgba(154, 141, 123, 0));
  }

  /* 左上角入口：生成专属海报（纸片 + 朱砂顶线，与贺卡寄语按钮同一套触感） */
  .tl-poster-btn {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid #ded7c7;
    border-top: 2px solid #c33a1e;
    border-radius: 0;
    background: #fcfaf3;
    color: #7b2d1c;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.04em;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: 0 10px 24px -20px rgba(58, 47, 32, 0.62);
    -webkit-tap-highlight-color: transparent;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }

  .tl-poster-btn svg {
    flex: 0 0 auto;
    width: 14px;
    height: 14px;
    color: #c33a1e;
  }

  .tl-poster-btn:hover:not(:disabled) {
    background: #f6f0e4;
  }

  .tl-poster-btn:active:not(:disabled) {
    background: #efe4d2;
  }

  .tl-poster-btn:focus-visible {
    outline: 2px solid #c33a1e;
    outline-offset: 2px;
  }

  .tl-poster-btn:disabled {
    opacity: 0.6;
    cursor: progress;
  }

  /* ---------- 访问控制：作者配置入口 / 锁卡 / 设置弹窗 ---------- */
  .tl-poster-row {
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .tl-access-btn {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid #ded7c7;
    border-top: 2px solid #1f5c43;
    border-radius: 0;
    background: #fcfaf3;
    color: #284b3b;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.04em;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: 0 10px 24px -20px rgba(58, 47, 32, 0.62);
    -webkit-tap-highlight-color: transparent;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }

  .tl-access-btn svg {
    flex: 0 0 auto;
    width: 14px;
    height: 14px;
    color: #1f5c43;
  }

  .tl-edit-btn {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid #ded7c7;
    border-top: 2px solid #b08a3e;
    border-radius: 0;
    background: #fcfaf3;
    color: #5c441f;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.04em;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: 0 10px 24px -20px rgba(58, 47, 32, 0.62);
    -webkit-tap-highlight-color: transparent;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }

  .tl-edit-btn svg {
    flex: 0 0 auto;
    width: 14px;
    height: 14px;
    color: #b08a3e;
  }

  .tl-edit-btn:hover {
    background: #f6f0e4;
  }

  .tl-edit-btn:active {
    background: #efe4d2;
  }

  .tl-edit-btn:focus-visible {
    outline: 2px solid #b23a2b;
    outline-offset: 2px;
  }

  .tl-access-btn:hover {
    background: #f2f7f1;
    border-color: #b9cdbd;
  }

  .tl-access-btn:focus-visible {
    outline: 2px solid #1f5c43;
    outline-offset: 2px;
  }

  .tl-access-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    border-radius: 999px;
    background: #1f5c43;
    color: #fffdf8;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 8px;
    font-style: normal;
    line-height: 1;
  }

  .tl-access-gate {
    grid-column: 1 / -1;
    grid-row: 2 / -1;
    align-self: stretch;
    justify-self: center;
    flex: 1 1 0%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 100%;
    max-width: 560px;
    min-height: 320px;
    margin: 8px auto 0;
    padding: clamp(22px, 5vw, 38px) clamp(18px, 5vw, 34px);
    box-sizing: border-box;
    border: 1px solid #ded7c7;
    border-top: 2px solid #c33a1e;
    background:
      radial-gradient(ellipse at 50% 0%, rgba(197, 166, 109, 0.12), transparent 58%),
      #fcfaf3;
    box-shadow: 0 24px 60px -44px rgba(58, 47, 32, 0.7);
    text-align: center;
  }

  .tl-access-gate-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 48px;
    height: 48px;
    margin-bottom: 14px;
    border: 1px solid rgba(195, 58, 30, 0.3);
    border-radius: 50%;
    background: #fff8f0;
    color: #a93720;
  }

  .tl-access-gate-icon svg {
    width: 23px;
    height: 23px;
  }

  .tl-access-gate-eyebrow {
    margin: 0 0 8px;
    color: #9a8d7b;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.2em;
  }

  .tl-access-gate-title {
    margin: 0;
    color: #241d14;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: clamp(21px, 3vw, 26px);
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.01em;
  }

  .tl-access-gate-desc {
    max-width: 34em;
    margin: 10px 0 0;
    color: #6f6252;
    font-size: 12.5px;
    line-height: 1.8;
  }

  .tl-access-gate-checking {
    margin: 16px 0 0;
    color: #9a8d7b;
    font-size: 11px;
    letter-spacing: 0.04em;
  }

  .tl-access-countdown {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin: 18px 0 0;
  }

  .tl-access-clock {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: clamp(56px, 15vw, 68px);
    height: clamp(58px, 15vw, 70px);
    border: 1px solid #e4d9c6;
    background: #fffdf8;
  }

  .tl-access-clock b {
    color: #241d14;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: clamp(20px, 5vw, 26px);
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.04em;
  }

  .tl-access-clock span {
    margin-top: 5px;
    color: #9a8d7b;
    font-size: 9px;
    line-height: 1;
  }

  .tl-access-password {
    width: 100%;
    max-width: 330px;
    margin: 18px auto 0;
    text-align: left;
  }

  .tl-access-password > label {
    display: block;
    margin-bottom: 6px;
    color: #6f6252;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  .tl-access-password-row {
    display: flex;
    gap: 6px;
  }

  .tl-access-password-row input {
    flex: 1 1 auto;
    min-width: 0;
    height: 40px;
    padding: 0 11px;
    box-sizing: border-box;
    border: 1px solid #ded7c7;
    border-radius: 0;
    background: #fffdf8;
    color: #241d14;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 13px;
    outline: none;
  }

  .tl-access-password-row input:focus {
    border-color: #b23a2b;
    box-shadow: 0 0 0 2px rgba(178, 58, 43, 0.14);
  }

  .tl-access-password-row button {
    flex: 0 0 auto;
    height: 40px;
    padding: 0 14px;
    border: 1px solid #1f5c43;
    border-radius: 0;
    background: #1f5c43;
    color: #fffdf8;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .tl-access-password-row button:hover {
    background: #174634;
  }

  .tl-access-password-error {
    margin: 7px 0 0;
    color: #b42318;
    font-size: 11px;
    line-height: 1.5;
  }

  .tl-access-gate-account {
    margin: 14px 0 0;
    color: #6f6252;
    font-size: 11px;
    line-height: 1.6;
  }

  .tl-access-gate-foot {
    margin: 18px 0 0;
    color: #a79b8b;
    font-size: 9.5px;
    line-height: 1.6;
    letter-spacing: 0.04em;
  }

  /* 权限设置弹窗（仅作者可见） */
  /* ---------- 修改贺卡内容 ---------- */
  .tl-edit-mask {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(20, 15, 9, 0.56);
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .tl-edit-dialog {
    display: flex;
    flex-direction: column;
    width: min(600px, 92vw);
    max-width: 600px;
    max-height: 88vh;
    overflow: hidden;
    border: 1px solid #ded7c7;
    border-top: 3px solid #b23a2b;
    background: #fcfaf3;
    box-shadow: 0 30px 80px -24px rgba(20, 15, 9, 0.72);
  }

  .tl-edit-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex: 0 0 auto;
    padding: 15px 18px 13px;
    border-bottom: 1px solid #ece3d3;
  }

  .tl-edit-heading {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .tl-edit-kicker {
    color: #b23a2b;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 8.5px;
    font-weight: 600;
    letter-spacing: 0.18em;
  }

  .tl-edit-heading strong {
    color: #241d14;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 19px;
    font-weight: 600;
    line-height: 1.35;
  }

  .tl-edit-heading > span:last-child {
    color: #9a8d7b;
    font-size: 10.5px;
    line-height: 1.6;
  }

  .tl-edit-close {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid #ded7c7;
    border-radius: 0;
    background: #fcfaf3;
    color: #7b2d1c;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
  }

  .tl-edit-close:hover {
    background: #f6f0e4;
  }

  .tl-edit-close:focus-visible {
    outline: 2px solid #b08a3e;
    outline-offset: 2px;
  }

  .tl-edit-body {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 18px 14px;
    overscroll-behavior: contain;
  }

  .tl-edit-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .tl-edit-label {
    color: #5e5344;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .tl-edit-field input,
  .tl-edit-field textarea {
    width: 100%;
    box-sizing: border-box;
    border: 1px solid #ded7c7;
    border-radius: 0;
    background: #fffdf8;
    color: #241d14;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.55;
    outline: none;
  }

  .tl-edit-field input {
    height: 38px;
    padding: 0 11px;
  }

  .tl-edit-field textarea {
    min-height: 92px;
    padding: 9px 11px;
    resize: vertical;
  }

  .tl-edit-field input:focus,
  .tl-edit-field textarea:focus {
    border-color: #b23a2b;
    box-shadow: 0 0 0 1px rgba(178, 58, 43, 0.22);
  }

  .tl-edit-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 10px;
  }

  .tl-edit-preview {
    margin: 0;
    padding: 9px 12px;
    border-left: 2px solid #b23a2b;
    background: rgba(178, 58, 43, 0.06);
    color: #6b2a22;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 12px;
    line-height: 1.6;
  }

  .tl-edit-error,
  .tl-edit-success {
    margin: 0;
    font-size: 11px;
    line-height: 1.6;
  }

  .tl-edit-error {
    color: #a52f22;
  }

  .tl-edit-success {
    color: #2f6b4d;
  }

  .tl-edit-footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex: 0 0 auto;
    padding: 12px 18px 15px;
    border-top: 1px solid #ece3d3;
    background: #fcfaf3;
  }

  .tl-edit-cancel,
  .tl-edit-save {
    height: 38px;
    padding: 0 15px;
    border-radius: 0;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .tl-edit-cancel {
    border: 1px solid #ded7c7;
    background: #fffdf8;
    color: #5e5344;
  }

  .tl-edit-save {
    border: 1px solid #b23a2b;
    background: #b23a2b;
    color: #fffdf8;
  }

  .tl-edit-save:disabled {
    opacity: 0.6;
    cursor: progress;
  }

  .tl-edit-fade-enter-active,
  .tl-edit-fade-leave-active {
    transition: opacity 0.18s ease;
  }

  .tl-edit-fade-enter,
  .tl-edit-fade-enter-from,
  .tl-edit-fade-leave-to {
    opacity: 0;
  }

  .tl-access-mask {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(20, 15, 9, 0.56);
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .tl-access-dialog {
    display: flex;
    flex-direction: column;
    width: min(600px, 92vw);
    max-width: 600px;
    max-height: 88vh;
    overflow: hidden;
    border: 1px solid #ded7c7;
    border-top: 3px solid #b23a2b;
    background: #fcfaf3;
    box-shadow: 0 30px 80px -24px rgba(20, 15, 9, 0.72);
  }

  .tl-access-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex: 0 0 auto;
    padding: 15px 18px 13px;
    border-bottom: 1px solid #ece3d3;
  }

  .tl-access-heading {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .tl-access-kicker {
    color: #b23a2b;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 8.5px;
    font-weight: 600;
    letter-spacing: 0.18em;
  }

  .tl-access-heading strong {
    color: #1e1a14;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 19px;
    font-weight: 600;
    line-height: 1.35;
  }

  .tl-access-heading > span:last-child {
    color: #9a8d7b;
    font-size: 10.5px;
    line-height: 1.6;
  }

  .tl-access-close {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid #ded7c7;
    border-radius: 0;
    background: #fcfaf3;
    color: #7b2d1c;
    font-size: 19px;
    line-height: 1;
    cursor: pointer;
  }

  .tl-access-body {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 13px;
    min-height: 0;
    overflow-y: auto;
    padding: 15px 18px;
    overscroll-behavior: contain;
  }

  .tl-access-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .tl-access-label {
    color: #4a3b2a;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.03em;
  }

  .tl-access-field input {
    width: 100%;
    height: 38px;
    padding: 0 10px;
    box-sizing: border-box;
    border: 1px solid #ded7c7;
    border-radius: 0;
    background: #fffdf8;
    color: #241d14;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 13px;
    outline: none;
  }

  .tl-access-field input:focus {
    border-color: #1f5c43;
    box-shadow: 0 0 0 3px rgba(31, 92, 67, 0.1);
  }

  .tl-access-field em {
    color: #9a8d7b;
    font-size: 10px;
    font-style: normal;
    line-height: 1.6;
  }

  .tl-access-clear {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: #6f6252;
    font-size: 11px;
    line-height: 1.5;
    cursor: pointer;
  }

  .tl-access-clear input {
    width: 14px;
    height: 14px;
    accent-color: #b23a2b;
  }

  .tl-access-error,
  .tl-access-success {
    margin: 0;
    padding: 8px 10px;
    border: 1px solid;
    font-size: 11px;
    line-height: 1.6;
  }

  .tl-access-error {
    border-color: #f0c9c4;
    background: #faece9;
    color: #8f2318;
  }

  .tl-access-success {
    border-color: #b9d8c5;
    background: #eef7f1;
    color: #1f5c43;
  }

  .tl-access-footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex: 0 0 auto;
    padding: 12px 18px 15px;
    border-top: 1px solid #ece3d3;
    background: #fcfaf3;
  }

  .tl-access-cancel,
  .tl-access-save {
    height: 38px;
    padding: 0 15px;
    border-radius: 0;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .tl-access-cancel {
    border: 1px solid #ded7c7;
    background: #fffdf8;
    color: #6f6252;
  }

  .tl-access-save {
    border: 1px solid #b23a2b;
    background: #b23a2b;
    color: #fffdf8;
  }

  .tl-access-save:disabled {
    opacity: 0.6;
    cursor: progress;
  }

  .tl-access-fade-enter-active,
  .tl-access-fade-leave-active {
    transition: opacity 0.18s ease;
  }

  .tl-access-fade-enter,
  .tl-access-fade-enter-from,
  .tl-access-fade-leave-to {
    opacity: 0;
  }

  /* ---------- 生成海报前确认：积分消耗提醒 ---------- */
  .tl-poster-confirm-mask {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(20, 15, 9, 0.56);
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .tl-poster-confirm {
    display: flex;
    flex-direction: column;
    width: min(520px, 92vw);
    max-width: 520px;
    max-height: 88vh;
    overflow: hidden;
    border: 1px solid #ded7c7;
    border-top: 3px solid #b23a2b;
    background: #fcfaf3;
    box-shadow: 0 30px 80px -24px rgba(20, 15, 9, 0.72);
  }

  .tl-poster-confirm-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex: 0 0 auto;
    padding: 15px 18px 13px;
    border-bottom: 1px solid #ece3d3;
  }

  .tl-poster-confirm-heading {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .tl-poster-confirm-kicker {
    color: #b23a2b;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 8.5px;
    font-weight: 600;
    letter-spacing: 0.18em;
  }

  .tl-poster-confirm-heading strong {
    color: #1e1a14;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 19px;
    font-weight: 600;
    line-height: 1.35;
  }

  .tl-poster-confirm-heading > span:last-child {
    color: #9a8d7b;
    font-size: 10.5px;
    line-height: 1.6;
  }

  .tl-poster-confirm-close {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid #ded7c7;
    border-radius: 0;
    background: #fcfaf3;
    color: #7b2d1c;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
  }

  .tl-poster-confirm-close:hover {
    background: #f6f0e4;
  }

  .tl-poster-confirm-close:focus-visible {
    outline: 2px solid #b23a2b;
    outline-offset: 2px;
  }

  .tl-poster-confirm-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 17px 18px 16px;
  }

  .tl-poster-cost {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 12px 14px;
    border-left: 2px solid #b23a2b;
    background: rgba(178, 58, 43, 0.06);
  }

  .tl-poster-cost b {
    color: #b23a2b;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 30px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.01em;
  }

  .tl-poster-cost span {
    color: #6b2a22;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  .tl-poster-confirm-body p {
    margin: 0;
    color: #9a8d7b;
    font-size: 10.5px;
    line-height: 1.65;
  }

  .tl-poster-confirm-footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex: 0 0 auto;
    padding: 12px 18px 15px;
    border-top: 1px solid #ece3d3;
    background: #fcfaf3;
  }

  .tl-poster-confirm-cancel,
  .tl-poster-confirm-ok {
    height: 38px;
    padding: 0 15px;
    border-radius: 0;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .tl-poster-confirm-cancel {
    border: 1px solid #ded7c7;
    background: #fffdf8;
    color: #6f6252;
  }

  .tl-poster-confirm-ok {
    border: 1px solid #b23a2b;
    background: #b23a2b;
    color: #fffdf8;
  }

  /* ---------- 生成专属海报：内嵌海报 Skill 浮层 ---------- */
  .tl-poster-mask {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(20, 15, 9, 0.56);
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .tl-poster-dialog {
    display: flex;
    flex-direction: column;
    width: min(900px, 94vw);
    max-width: 900px;
    height: min(86vh, 780px);
    max-height: 100%;
    overflow: hidden;
    border: 1px solid #ded7c7;
    border-top: 3px solid #c33a1e;
    background: #fcfaf3;
    box-shadow: 0 30px 80px -24px rgba(20, 15, 9, 0.72);
  }

  .tl-poster-head {
    display: flex;
    flex: 0 0 auto;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    border-bottom: 1px solid #ece3d3;
  }

  .tl-poster-heading {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .tl-poster-heading strong {
    color: #1e1a14;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.4;
    letter-spacing: 0.02em;
  }

  .tl-poster-heading span {
    color: #9a8d7b;
    font-size: 11px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .tl-poster-close {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid #ded7c7;
    border-radius: 0;
    background: #fcfaf3;
    color: #7b2d1c;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
  }

  .tl-poster-close:hover {
    background: #f6f0e4;
  }

  .tl-poster-close:focus-visible {
    outline: 2px solid #c33a1e;
    outline-offset: 2px;
  }

  .tl-poster-stage {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    width: 100%;
    min-height: 0;
    overflow: hidden;
    background: #fbf7ee;
  }

  .tl-poster-frame {
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    min-height: 0;
    border: 0;
    background: #ffffff;
  }

  /* 打开海报浮层后先展示的等待态，iframe load 后至少保留 600ms */
  .tl-poster-loading {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 9px;
    padding: 28px;
    background:
      radial-gradient(ellipse 58% 44% at 50% 34%, rgba(217, 56, 41, 0.055), transparent 70%),
      linear-gradient(180deg, #fcfaf3 0%, #f7f2e7 100%);
    color: #6f6252;
    text-align: center;
  }

  .tl-poster-spinner {
    width: 27px;
    height: 27px;
    margin-bottom: 4px;
    border: 1.5px solid rgba(217, 56, 41, 0.16);
    border-top-color: #d93829;
    border-radius: 50%;
    animation: tl-poster-spin 0.85s linear infinite;
  }

  .tl-poster-loading strong {
    color: #241d14;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.4;
  }

  .tl-poster-loading > span:last-child {
    color: #9a8d7b;
    font-size: 10.5px;
    line-height: 1.6;
    letter-spacing: 0.02em;
  }

  @keyframes tl-poster-spin {
    to { transform: rotate(360deg); }
  }

  .tl-poster-fade-enter-active,
  .tl-poster-fade-leave-active {
    transition: opacity 0.18s ease;
  }

  .tl-poster-fade-enter,
  .tl-poster-fade-enter-from,
  .tl-poster-fade-leave-to {
    opacity: 0;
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

  /* 作品元信息：经句出处 / 段数 / 时长，一条细字距信息带 */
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

  /* ---------- 贺卡寄语：PC 端固定左栏第一列 ---------- */
  .tl-notes-topbar {
    display: none;
  }

  .tl-notes-card {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    width: 100%;
    min-width: 0;
    max-width: 560px;
    margin: 10px auto 0;
    border: 1px solid #ded7c7;
    border-top: 2px solid #c33a1e;
    background: #fcfaf3;
    box-shadow: 0 18px 44px -36px rgba(58, 47, 32, 0.62);
  }

  .tl-notes-card-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex: 0 0 auto;
    gap: 10px;
    padding: 9px 12px 8px;
    border-bottom: 1px solid #ece3d3;
  }

  .tl-notes-card-eyebrow {
    color: #c33a1e;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 9px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0.18em;
  }

  .tl-notes-card-title {
    color: #9a8d7b;
    font-size: 10px;
    line-height: 1.4;
    letter-spacing: 0.04em;
  }

  .tl-notes-scroll {
    min-width: 0;
    max-height: min(54vh, 520px);
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    padding: 10px 12px 12px;
  }

  .tl-notes-scroll::-webkit-scrollbar {
    width: 4px;
  }

  .tl-notes-scroll::-webkit-scrollbar-thumb {
    border-radius: 2px;
    background: rgba(154, 141, 123, 0.42);
  }

  /* ---------- 贺卡寄语正文：寄语 / 经句 / 署名 ---------- */
  .tl-card-greeting {
    margin: 0 0 12px;
    color: #4a4136;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 15px;
    line-height: 1.9;
    letter-spacing: 0.01em;
  }

  .tl-card-verse {
    margin: 0 0 12px;
    padding: 8px 10px 9px 12px;
    border-left: 2px solid #e8b86d;
    background: #faf6ea;
    color: #4d453a;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 13px;
    line-height: 1.8;
    letter-spacing: 0.01em;
  }

  .tl-card-verse cite {
    display: block;
    margin-top: 6px;
    color: #9a8d7b;
    font-size: 12px;
    font-style: normal;
    line-height: 1.5;
    text-align: right;
  }

  .tl-card-sign {
    display: block;
    margin-top: 2px;
    color: #241d14;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 12px;
    line-height: 1.6;
    text-align: right;
  }

  .tl-notes-scroll .tl-note-h {
    margin: 13px 0 6px;
    color: #241d14;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.45;
    letter-spacing: 0.01em;
  }

  .tl-notes-scroll .tl-note-h:first-child {
    margin-top: 0;
  }

  .tl-notes-scroll .tl-note-h--4 {
    color: #4a4136;
    font-size: 12px;
  }

  .tl-notes-scroll .tl-note-p {
    margin: 0 0 8px;
    color: #4d453a;
    font-size: 12px;
    line-height: 1.75;
    letter-spacing: 0.01em;
  }

  .tl-notes-scroll .tl-note-list {
    margin: 0 0 8px;
    padding-left: 16px;
  }

  .tl-notes-scroll .tl-note-list li {
    margin: 3px 0;
    color: #4d453a;
    font-size: 12px;
    line-height: 1.72;
    letter-spacing: 0.01em;
  }

  .tl-notes-scroll .tl-note-list li::marker {
    color: #c33a1e;
  }

  .tl-notes-scroll .tl-note-quote {
    margin: 0 0 8px;
    padding: 6px 10px;
    border-left: 2px solid #c33a1e;
    background: #f6f1e6;
    color: #5a5043;
    font-size: 12px;
    line-height: 1.7;
  }

  .tl-notes-scroll .tl-note-rule {
    margin: 10px 0;
    border: 0;
    border-top: 1px solid #e6dccb;
  }

  .tl-notes-scroll code {
    padding: 1px 4px;
    background: #f0e8d9;
    color: #6b4a2f;
    font-size: 11px;
  }

  .tl-notes-drawer {
    display: none;
  }

  @keyframes tl-notes-drawer-in {
    from {
      opacity: 0;
      transform: translateY(16px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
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
    /* 承载 iframe 外容器的画布工具条（风格切换 / 停顿校对） */
    position: relative;
    /* 小屏把控制条移到画布下方时，JS 用该变量从可用高度里扣掉预留 */
    --tl-bar-reserve: 0px;
    flex: 1 1 0%;
    width: 100%;
    max-width: 560px;
    min-width: 0;
    min-height: 0;
    margin: 20px auto 0;
    overflow: hidden;
  }

  /* 窗口尺寸由 canvasFrameStyle 精确给出，不参与 flex 压缩/拉伸 */
  /* 独立作品页：只展作品，隐藏截图 / 录制 / 风格切换等编辑器控件 */
  .rootContainerItem.is-standalone-viewer .tl-canvas-tools {
    display: none;
  }

  /* 独立 gift 页只对非作者隐藏编辑器工具条；作者登录后仍保留第二列头部操作 */
  .rootContainerItem.is-standalone-viewer:not(.is-card-author) .tl-capture-toolbar {
    display: none;
  }

  /* 晨光风格下画布容器也换成纸白，避免画布边缘露出深色底 */
  .canvas-stage > .iframe-container.is-chapel {
    background-color: #faf7f0;
  }

  /* ---------- 真机配音诊断面板（?diag=1 / 长按标题） ---------- */
  .tl-diag {
    position: fixed;
    left: 8px;
    bottom: calc(8px + env(safe-area-inset-bottom, 0px));
    z-index: 2147483000;
    max-width: calc(100% - 16px);
    max-height: 46vh;
    display: flex;
    flex-direction: column;
    padding: 8px 10px 9px;
    border: 1px solid rgba(148, 163, 184, 0.45);
    border-radius: 8px;
    background: rgba(8, 16, 29, 0.94);
    color: #e2e8f0;
    font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    box-shadow: 0 16px 40px -18px rgba(2, 8, 23, 0.9);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
  }

  .tl-diag-head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 5px;
  }

  .tl-diag-badge {
    flex: 1 1 auto;
    min-width: 0;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: #93c5fd;
  }

  .tl-diag-action {
    flex: 0 0 auto;
    height: 22px;
    padding: 0 8px;
    border: 1px solid rgba(148, 163, 184, 0.5);
    border-radius: 4px;
    background: transparent;
    color: #e2e8f0;
    font: inherit;
    cursor: pointer;
  }

  .tl-diag-close {
    flex: 0 0 auto;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: #94a3b8;
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
  }

  .tl-diag-body {
    min-height: 0;
    overflow: auto;
    -webkit-overflow-scrolling: touch;
  }

  .tl-diag-line {
    white-space: pre-wrap;
    word-break: break-all;
  }

  .canvas-stage > .iframe-container {
    position: relative;
    flex: 0 0 auto;
    border: 1px solid rgba(32, 26, 18, 0.12);
    border-radius: 14px;
    overflow: hidden;
    background-color: #050b18;
    box-shadow:
      0 0 0 6px #fffdf8,
      0 0 0 7px rgba(58, 47, 32, 0.08),
      0 32px 70px -38px rgba(38, 29, 17, 0.55);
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

  /* 用户选择常显控制条：覆盖桌面 hover 才显形的默认行为 */
  .canvas-stage .tl-anim-bar.is-visible:not(.is-idle) {
    opacity: 1;
    transform: translate(-50%, 0);
    pointer-events: auto;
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

  /* 晨光风格下，控制条也换成纸白 + 墨色，避免深色条压在浅色画面上 */
  .tl-anim-bar.is-chapel {
    border-color: rgba(30, 27, 24, 0.14);
    background: linear-gradient(180deg, rgba(252, 249, 242, 0.94) 0%, rgba(244, 238, 227, 0.96) 100%);
    box-shadow: 0 16px 36px -18px rgba(30, 27, 24, 0.3);
    color: #1e1b18;
  }

  .tl-anim-bar.is-chapel .tl-anim-btn {
    color: #3f382f;
  }

  .tl-anim-bar.is-chapel .tl-anim-btn--primary {
    background: #1e1b18;
    color: #faf7f0;
    box-shadow: 0 4px 14px -6px rgba(30, 27, 24, 0.45);
  }

  .tl-anim-bar.is-chapel .tl-anim-btn--primary:hover:not(:disabled) {
    background: #332c25;
  }

  .tl-anim-bar.is-chapel .tl-anim-btn--ghost {
    border-color: rgba(30, 27, 24, 0.16);
    background: rgba(30, 27, 24, 0.03);
    color: rgba(30, 27, 24, 0.78);
  }

  .tl-anim-bar.is-chapel .tl-anim-btn--ghost:hover:not(:disabled) {
    border-color: rgba(30, 27, 24, 0.3);
    background: rgba(30, 27, 24, 0.07);
    color: #1e1b18;
  }

  .tl-anim-bar.is-chapel .tl-anim-time {
    color: rgba(30, 27, 24, 0.72);
  }

  .tl-anim-bar.is-chapel .tl-anim-time-current {
    color: #1e1b18;
  }

  .tl-anim-bar.is-chapel .tl-anim-time-divider {
    color: rgba(30, 27, 24, 0.28);
  }

  .tl-anim-bar.is-chapel .tl-anim-time-total {
    color: rgba(30, 27, 24, 0.45);
  }

  .tl-anim-bar.is-chapel .tl-anim-progress::before {
    background: rgba(30, 27, 24, 0.14);
  }

  .tl-anim-bar.is-chapel .tl-anim-progress i {
    background: linear-gradient(90deg, #a8432b 0%, #c6a15b 100%);
    box-shadow: none;
  }

  .tl-anim-bar.is-chapel .tl-anim-progress:hover::before {
    background: rgba(30, 27, 24, 0.2);
  }

  .tl-anim-bar.is-chapel .tl-anim-thumb {
    border-color: rgba(30, 27, 24, 0.24);
    background: #faf7f0;
    box-shadow: 0 1px 4px rgba(30, 27, 24, 0.3);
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

  /* 拖动进度时：滑块放大、进度条加粗，提示「松手才定位」 */
  .tl-anim-bar.is-seek-preview .tl-anim-progress {
    cursor: grabbing;
  }

  .tl-anim-bar.is-seek-preview .tl-anim-progress::before {
    height: 6px;
    background: rgba(230, 241, 255, 0.26);
  }

  .tl-anim-bar.is-seek-preview .tl-anim-thumb {
    width: 14px;
    height: 14px;
    box-shadow:
      0 1px 5px rgba(2, 8, 23, 0.6),
      0 0 0 5px rgba(56, 189, 248, 0.2);
  }

  /* 播放控件里的风格下拉：自定义浮层，避开微信原生 picker */
  .tl-style-select {
    position: relative;
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    height: 28px;
    min-width: 52px;
    border: 1px solid rgba(230, 241, 255, 0.16);
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.04);
    color: rgba(230, 241, 255, 0.82);
    transition: border-color 0.16s ease, background-color 0.16s ease, color 0.16s ease;
  }

  .tl-style-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    height: 100%;
    padding: 0 7px 0 9px;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 10.5px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    outline: none;
  }

  .tl-style-trigger svg {
    width: 8px;
    height: 5px;
    flex: 0 0 auto;
    pointer-events: none;
    opacity: 0.7;
  }

  .tl-style-select:hover,
  .tl-style-select.is-open {
    border-color: rgba(230, 241, 255, 0.3);
    background: rgba(255, 255, 255, 0.08);
    color: #ffffff;
  }

  .tl-style-select:focus-within {
    outline: 2px solid #b7813f;
    outline-offset: 2px;
  }

  .tl-style-backdrop {
    position: fixed;
    inset: 0;
    z-index: 5;
    background: transparent;
  }

  .tl-style-menu {
    position: absolute;
    right: 0;
    bottom: calc(100% + 8px);
    z-index: 20;
    min-width: 104px;
    padding: 4px;
    border: 1px solid rgba(58, 47, 32, 0.16);
    border-radius: 8px;
    background: #fffdf8;
    box-shadow:
      0 16px 36px -22px rgba(38, 29, 17, 0.55),
      0 1px 0 rgba(255, 255, 255, 0.8) inset;
  }

  .tl-style-menu button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: #4b4236;
    font-family: inherit;
    font-size: 11px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    text-align: left;
  }

  .tl-style-menu button:hover {
    background: #f4ede1;
    color: #1f1a14;
  }

  .tl-style-menu button.is-active {
    background: #f1e7d7;
    color: #1f1a14;
    font-weight: 600;
  }

  .tl-style-check {
    color: #8d5b29;
    font-size: 11px;
    line-height: 1;
  }

  .tl-anim-bar.is-chapel .tl-style-select {
    border-color: rgba(30, 27, 24, 0.16);
    background: rgba(30, 27, 24, 0.03);
    color: rgba(30, 27, 24, 0.78);
  }

  .tl-anim-bar.is-chapel .tl-style-select:hover,
  .tl-anim-bar.is-chapel .tl-style-select.is-open {
    border-color: rgba(30, 27, 24, 0.3);
    background: rgba(30, 27, 24, 0.07);
    color: #1e1b18;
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
    /* 内视口与 iframe 都裁剪圆角，避免 WebKit 里 iframe 替换元素溢出圆角边框 */
    border-radius: 13px;
    overflow: hidden;
  }

  .canvas-viewport iframe {
    border-radius: 12px;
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

  /* 右上角操作 + 提示区：一个外链组件占右侧整列（含操作行与提示行）。 */
  .tl-header-host {
    align-self: stretch;
    width: 100%;
    height: auto;
    max-width: 100%;
    min-width: 0;
  }

  /* 操作区：单列时落在标题信息下方；两列时由 grid 放到第二列头部。
     同时作为配音&字幕浮窗的定位容器：面板右对齐控件区，top 落在操作行下方。 */
  .tl-stage-header {
    position: relative;
    width: 100%;
    max-width: 560px;
    margin: 6px auto 2px;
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

  /* ============================================================
   V2 编辑部 / 深夜声画舱：纸感、刊头、玻璃控制坞
   ============================================================ */
  .rootContainerItem {
    --tl-paper: #faf9f6;
    --tl-ink: #17130f;
    --tl-muted: #6f6a62;
    --tl-line: rgba(31, 27, 24, 0.12);
    --tl-line-strong: rgba(31, 27, 24, 0.2);
    --tl-signal: #d93829;
    --tl-gold: #b78a4b;
    background-color: var(--tl-paper);
    background-image:
      radial-gradient(ellipse 70% 46% at 12% 0%, rgba(217, 56, 41, 0.035), transparent 62%),
      radial-gradient(ellipse 50% 40% at 92% 4%, rgba(183, 138, 75, 0.05), transparent 68%);
    color: var(--tl-ink);
  }

  /* 刊头：一截真正的朱砂装订线，而不是卡片描边 */
  .spec-kicker {
    gap: 10px;
    margin-bottom: 14px;
    color: var(--tl-muted);
  }

  .spec-kicker-line {
    gap: 12px;
  }

  .spec-kicker-cn {
    color: var(--tl-signal);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.24em;
  }

  .spec-kicker i {
    height: 1px;
    min-width: 28px;
    background: linear-gradient(90deg, var(--tl-signal) 0%, rgba(217, 56, 41, 0.34) 46%, rgba(31, 27, 24, 0) 100%);
    opacity: 0.95;
  }

  .spec-kicker-name {
    color: rgba(31, 27, 24, 0.46);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 8.5px;
    font-weight: 500;
    letter-spacing: 0.18em;
  }

  /* 主标题：更大、更紧，形成杂志封面入场 */
  .spec-title {
    color: var(--tl-ink);
    font-size: clamp(31px, 4vw, 45px);
    font-weight: 600;
    line-height: 1.1;
    letter-spacing: -0.038em;
  }

  .spec-summary {
    max-width: 58ch;
    color: var(--tl-muted);
    font-size: 12.5px;
    line-height: 1.82;
    letter-spacing: 0.012em;
  }

  /* 元信息：胶囊组；右侧只保留轻动作 */
  .spec-meta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 9px 12px;
    width: 100%;
    min-width: 0;
    margin-top: 6px;
  }

  .spec-meta {
    flex: 1 1 auto;
    width: auto;
    gap: 12px;
    margin-top: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9px;
    font-weight: 500;
    letter-spacing: 0.08em;
  }

  .spec-meta-item {
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: #615a50;
    box-shadow: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .spec-meta-item + .spec-meta-item::before {
    content: none;
  }

  .spec-meta-state {
    border: 0;
    background: transparent;
    color: #2f6b4d;
  }

  .spec-meta-state i {
    width: 5px;
    height: 5px;
    margin-right: 6px;
    background: #4f9a6d;
    box-shadow: 0 0 0 0 rgba(79, 154, 109, 0.36);
    animation: tl-status-pulse 2.6s ease-out infinite;
  }

  .spec-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
    margin-left: auto;
  }

  .spec-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--tl-line);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.62);
    color: #514940;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
    font-size: 10px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.04em;
    white-space: nowrap;
    cursor: pointer;
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.16s ease;
    -webkit-tap-highlight-color: transparent;
  }

  .spec-action svg {
    width: 12px;
    height: 12px;
    flex: 0 0 auto;
  }

  .spec-action:hover {
    border-color: var(--tl-line-strong);
    background: #fffdf9;
    color: var(--tl-ink);
  }

  .spec-action:active {
    transform: translateY(1px);
  }

  .spec-action:focus-visible {
    outline: 2px solid var(--tl-signal);
    outline-offset: 2px;
  }

  .spec-action--primary {
    border-color: var(--tl-signal);
    background: var(--tl-signal);
    color: #fffaf4;
    box-shadow: 0 6px 18px -10px rgba(217, 56, 41, 0.7);
  }

  .spec-action--primary:hover {
    border-color: #c52f22;
    background: #c52f22;
    color: #fffaf4;
  }

  .spec-action--vibe {
    color: #5a5044;
  }

  .spec-action-vibe-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--tl-gold);
    box-shadow: 0 0 0 3px rgba(183, 138, 75, 0.12);
  }

  .spec-action-vibe-dot.is-chapel {
    background: #c6a15b;
    box-shadow: 0 0 0 3px rgba(198, 161, 91, 0.14);
  }

  .spec-share-hint {
    margin: 7px 0 0;
    color: var(--tl-signal);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 9.5px;
    line-height: 1.4;
    letter-spacing: 0.04em;
  }

  /* 寄语卡：独立出版物摘录卡 */
  .tl-notes-card {
    max-width: 560px;
    margin-top: 14px;
    border: 1px solid var(--tl-line);
    border-top: 2px solid var(--tl-signal);
    border-radius: 18px;
    background: rgba(255, 254, 250, 0.74);
    box-shadow:
      0 24px 60px -46px rgba(38, 29, 17, 0.52),
      0 1px 0 rgba(255, 255, 255, 0.82) inset;
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
    overflow: hidden;
  }

  .tl-notes-card-head {
    padding: 14px 18px 12px;
    border-bottom: 1px solid rgba(31, 27, 24, 0.09);
  }

  .tl-notes-card-eyebrow {
    color: var(--tl-signal);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 8.5px;
    letter-spacing: 0.18em;
  }

  .tl-notes-card-title {
    color: var(--tl-muted);
    font-size: 9.5px;
    letter-spacing: 0.04em;
  }

  .tl-notes-scroll {
    padding: 16px 18px 20px;
  }

  .tl-card-greeting {
    margin-bottom: 16px;
    color: #332d26;
    font-size: 15.5px;
    line-height: 1.96;
    letter-spacing: 0.012em;
  }

  .tl-card-verse {
    margin: 0 0 16px;
    padding: 12px 14px 11px 16px;
    border: 0;
    border-left: 1px solid rgba(217, 56, 41, 0.48);
    border-radius: 0 12px 12px 0;
    background: linear-gradient(90deg, rgba(217, 56, 41, 0.055), rgba(255, 255, 255, 0.28));
    box-shadow: 0 1px 0 rgba(255, 255, 255, 0.52) inset;
    color: #4b443a;
    font-size: 13.5px;
    line-height: 1.9;
    letter-spacing: 0.012em;
  }

  .tl-card-verse cite {
    display: flex;
    justify-content: flex-end;
    margin-top: 9px;
    color: #8d8171;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 9px;
    font-style: normal;
    letter-spacing: 0.12em;
    line-height: 1.5;
  }

  .tl-card-sign {
    margin-top: 4px;
    padding-top: 4px;
    color: #5b493c;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 13px;
    font-style: italic;
    line-height: 1.7;
    letter-spacing: 0.035em;
    text-align: right;
  }

  .tl-notes-card-foot {
    display: flex;
    align-items: center;
    gap: 9px;
    flex: 0 0 auto;
    margin-top: auto;
    padding: 11px 18px 13px;
    border-top: 1px solid rgba(31, 27, 24, 0.08);
    color: rgba(111, 106, 98, 0.72);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 8px;
    font-weight: 500;
    line-height: 1;
    letter-spacing: 0.14em;
  }

  .tl-notes-card-foot i {
    flex: 1 1 auto;
    height: 1px;
    min-width: 16px;
    background: linear-gradient(90deg, rgba(31, 27, 24, 0.14), rgba(31, 27, 24, 0.02));
  }

  /* 移动端氛围抽屉：桌面默认隐藏，保留控制坞内的精致下拉 */
  .tl-style-sheet-mask,
  .tl-style-sheet {
    display: none;
  }

  /* 画布：暗房质感 / 胶片颗粒 / 章节编号 */
  .iframe-container {
    background: #060b13;
    box-shadow:
      0 34px 84px -46px rgba(2, 8, 18, 0.86),
      0 0 0 1px rgba(255, 255, 255, 0.06) inset;
  }

  .tl-stage-atmos {
    position: absolute;
    inset: 0;
    z-index: 2;
    overflow: hidden;
    pointer-events: none;
    background:
      radial-gradient(ellipse 62% 44% at 18% 0%, rgba(246, 220, 168, 0.1), transparent 58%),
      radial-gradient(ellipse 58% 40% at 84% 100%, rgba(92, 126, 190, 0.12), transparent 62%),
      linear-gradient(180deg, rgba(4, 9, 16, 0.01) 0%, rgba(4, 9, 16, 0.16) 100%);
  }

  .tl-stage-atmos::after {
    content: "";
    position: absolute;
    inset: -12%;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.58'/%3E%3C/svg%3E");
    opacity: 0.035;
    mix-blend-mode: soft-light;
  }

  .iframe-container.is-chapel .tl-stage-atmos {
    background:
      radial-gradient(ellipse 62% 44% at 18% 0%, rgba(217, 56, 41, 0.045), transparent 58%),
      radial-gradient(ellipse 58% 40% at 84% 100%, rgba(183, 138, 75, 0.09), transparent 62%),
      linear-gradient(180deg, rgba(255, 255, 255, 0.03), rgba(31, 27, 24, 0.05));
  }

  .iframe-container.is-chapel .tl-stage-atmos::after {
    opacity: 0.016;
  }

  .tl-stage-index {
    position: absolute;
    top: 14px;
    right: 14px;
    z-index: 4;
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    padding: 7px 10px 6px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 999px;
    background: rgba(7, 13, 23, 0.34);
    color: #f1e6d2;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    line-height: 1;
    -webkit-backdrop-filter: blur(12px) saturate(1.2);
    backdrop-filter: blur(12px) saturate(1.2);
    box-shadow: 0 8px 24px -18px rgba(0, 0, 0, 0.8);
    pointer-events: none;
  }

  .tl-stage-index span {
    color: rgba(246, 239, 225, 0.58);
    font-size: 7.5px;
    font-weight: 500;
    letter-spacing: 0.18em;
  }

  .tl-stage-index b {
    color: #f3dfb8;
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0.02em;
  }

  .iframe-container.is-chapel .tl-stage-index {
    border-color: rgba(31, 27, 24, 0.16);
    background: rgba(255, 253, 247, 0.46);
    color: #3f382f;
  }

  .iframe-container.is-chapel .tl-stage-index span {
    color: rgba(31, 27, 24, 0.46);
  }

  .iframe-container.is-chapel .tl-stage-index b {
    color: #8f5a2a;
  }

  /* 中央播放键：呼吸光环 */
  .tl-center-play::before,
  .tl-center-play::after {
    content: "";
    position: absolute;
    inset: -13px;
    border: 1px solid rgba(246, 230, 200, 0.26);
    border-radius: 999px;
    pointer-events: none;
    animation: tl-play-breathe 3.8s cubic-bezier(0.2, 0.7, 0.2, 1) infinite;
  }

  .tl-center-play::after {
    inset: -25px;
    border-color: rgba(246, 230, 200, 0.14);
    animation-delay: 1.25s;
  }

  @keyframes tl-play-breathe {
    0%, 100% { opacity: 0.28; transform: scale(0.96); }
    46% { opacity: 0.8; transform: scale(1.04); }
  }

  @keyframes tl-status-pulse {
    0% { box-shadow: 0 0 0 0 rgba(79, 154, 109, 0.4); }
    70% { box-shadow: 0 0 0 6px rgba(79, 154, 109, 0); }
    100% { box-shadow: 0 0 0 0 rgba(79, 154, 109, 0); }
  }

  /* 悬浮控制坞：更薄、更透、更安静 */
  .tl-anim-bar {
    bottom: 12px;
    padding: 8px 10px 8px 8px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 20px;
    background: linear-gradient(180deg, rgba(17, 25, 38, 0.64) 0%, rgba(7, 12, 21, 0.82) 100%);
    -webkit-backdrop-filter: blur(20px) saturate(1.35);
    backdrop-filter: blur(20px) saturate(1.35);
    box-shadow:
      0 20px 44px -24px rgba(1, 5, 12, 0.9),
      0 1px 0 rgba(255, 255, 255, 0.08) inset;
  }

  .tl-anim-bar.is-chapel {
    border-color: rgba(31, 27, 24, 0.14);
    background: linear-gradient(180deg, rgba(255, 253, 248, 0.74) 0%, rgba(245, 240, 230, 0.88) 100%);
    box-shadow:
      0 18px 40px -26px rgba(31, 27, 24, 0.36),
      0 1px 0 rgba(255, 255, 255, 0.9) inset;
  }

  .tl-anim-progress::before {
    height: 3px;
    background: rgba(230, 241, 255, 0.18);
  }

  .tl-anim-progress i {
    height: 3px;
    background: linear-gradient(90deg, #f0d9ad 0%, #d93829 100%);
    box-shadow: 0 0 14px rgba(217, 56, 41, 0.26);
  }

  .tl-anim-thumb {
    width: 8px;
    height: 8px;
    border: 1px solid rgba(255, 255, 255, 0.62);
    background: #fff9ee;
    box-shadow:
      0 1px 4px rgba(2, 8, 23, 0.48),
      0 0 0 3px rgba(217, 56, 41, 0.12);
  }

  .tl-anim-progress:hover::before {
    height: 4px;
    background: rgba(230, 241, 255, 0.26);
  }

  .tl-anim-progress:hover .tl-anim-thumb {
    width: 11px;
    height: 11px;
  }

  .tl-anim-bar.is-seek-preview .tl-anim-progress::before {
    height: 5px;
  }

  .tl-anim-bar.is-seek-preview .tl-anim-thumb {
    width: 14px;
    height: 14px;
  }

  .tl-style-select {
    height: 29px;
    min-width: 60px;
    border-color: rgba(255, 255, 255, 0.16);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.055);
  }

  .tl-style-trigger {
    padding: 0 10px 0 9px;
    font-size: 10.5px;
    letter-spacing: 0.03em;
  }

  .tl-style-trigger::before {
    content: "";
    width: 5px;
    height: 5px;
    margin-right: 1px;
    border-radius: 50%;
    background: var(--tl-signal);
    box-shadow: 0 0 0 3px rgba(217, 56, 41, 0.12);
  }

  .tl-style-menu {
    min-width: 116px;
    padding: 5px;
    border-color: rgba(31, 27, 24, 0.14);
    border-radius: 14px;
    background: rgba(255, 253, 248, 0.96);
    -webkit-backdrop-filter: blur(16px);
    backdrop-filter: blur(16px);
    box-shadow:
      0 20px 44px -24px rgba(31, 27, 24, 0.5),
      0 1px 0 rgba(255, 255, 255, 0.86) inset;
  }

  .tl-style-menu button {
    height: 34px;
    border-radius: 9px;
    font-size: 11px;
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
    flex-wrap: nowrap;
    margin-left: auto;
  }

  .el-select.tl-dub-select {
    flex: 0 0 100px;
    width: 100px;
    min-width: 100px;
    max-width: 100px;
    font-size: 12px;
  }

  .tl-dub-voice-row {
    display: flex;
    flex: 0 0 auto;
    flex-wrap: nowrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .tl-dub-confirm-voice .tl-dub-voice-row {
    width: 100%;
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

  /* ---------- 画布工具条：iframe 外容器右下角，风格切换 + 停顿校对 ---------- */
  .tl-canvas-tools {
    position: absolute;
    right: 14px;
    bottom: 12px;
    z-index: 9;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 16px);
    pointer-events: none;
  }

  .tl-canvas-tools > * {
    pointer-events: auto;
  }

  .tl-theme-switch {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 34px;
    padding: 3px;
    border: 1px solid rgba(125, 211, 252, 0.24);
    border-radius: 999px;
    background: rgba(8, 16, 29, 0.92);
    box-shadow: 0 12px 30px -18px rgba(2, 8, 23, 0.92);
    -webkit-backdrop-filter: blur(12px) saturate(1.15);
    backdrop-filter: blur(12px) saturate(1.15);
  }

  .tl-theme-option {
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: #94a3b8;
    font-family: inherit;
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.16s ease, color 0.16s ease;
  }

  .tl-theme-option:hover {
    color: #eaf3ff;
  }

  .tl-theme-option.is-active {
    background: rgba(125, 211, 252, 0.16);
    color: #eaf3ff;
  }

  .tl-theme-option:focus-visible {
    outline: 2px solid #7dd3fc;
    outline-offset: 1px;
  }

  .tl-canvas-tools.is-chapel .tl-theme-switch {
    border-color: rgba(30, 27, 24, 0.18);
    background: rgba(250, 247, 240, 0.94);
    box-shadow: 0 12px 30px -18px rgba(30, 27, 24, 0.35);
  }

  .tl-canvas-tools.is-chapel .tl-theme-option {
    color: #6b6259;
  }

  .tl-canvas-tools.is-chapel .tl-theme-option:hover,
  .tl-canvas-tools.is-chapel .tl-theme-option.is-active {
    color: #1e1b18;
  }

  .tl-canvas-tools.is-chapel .tl-theme-option.is-active {
    background: rgba(30, 27, 24, 0.08);
  }

  .tl-canvas-tools.is-chapel .tl-theme-option:focus-visible {
    outline-color: #1e1b18;
  }

  .tl-proofread-btn {
    /* 手动校对入口统一隐藏（自动校对仍在后台执行） */
    display: none;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 34px;
    padding: 0 12px;
    border: 1px solid rgba(125, 211, 252, 0.28);
    border-radius: 999px;
    background: linear-gradient(180deg, rgba(17, 29, 46, 0.92) 0%, rgba(8, 16, 29, 0.95) 100%);
    box-shadow:
      0 12px 30px -18px rgba(2, 8, 23, 0.92),
      0 1px 0 rgba(255, 255, 255, 0.06) inset;
    -webkit-backdrop-filter: blur(12px) saturate(1.15);
    backdrop-filter: blur(12px) saturate(1.15);
    color: #eaf3ff;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    pointer-events: auto;
    transition: background-color 0.16s ease, border-color 0.16s ease,
      color 0.16s ease, transform 0.16s ease, opacity 0.16s ease;
  }

  .tl-proofread-btn:hover:not(:disabled) {
    border-color: rgba(125, 211, 252, 0.58);
    background: linear-gradient(180deg, rgba(24, 42, 68, 0.96) 0%, rgba(12, 24, 42, 0.98) 100%);
    color: #ffffff;
    transform: translateY(-1px);
  }

  .tl-proofread-btn:active:not(:disabled) {
    transform: translateY(0);
  }

  .tl-proofread-btn:focus-visible {
    outline: 2px solid #7dd3fc;
    outline-offset: 2px;
  }

  .tl-proofread-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .tl-proofread-btn.is-applied {
    border-color: rgba(52, 211, 153, 0.42);
    color: #d1fae5;
  }

  .tl-proofread-btn.is-busy .tl-proofread-icon {
    animation: tl-proofread-icon-pulse 0.9s ease-in-out infinite;
  }

  .tl-proofread-icon {
    display: block;
    flex: 0 0 auto;
    width: 15px;
    height: 15px;
    opacity: 0.9;
  }

  .tl-proofread-icon svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .tl-proofread-label {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tl-proofread-dot {
    display: block;
    flex: 0 0 auto;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.16);
  }

  /* 晨光（纸白现代）下的校对控件 */
  .tl-canvas-tools.is-chapel .tl-proofread-btn {
    border-color: rgba(30, 27, 24, 0.18);
    background: linear-gradient(180deg, rgba(250, 247, 240, 0.96) 0%, rgba(242, 236, 224, 0.98) 100%);
    box-shadow: 0 12px 30px -18px rgba(30, 27, 24, 0.35);
    color: #1e1b18;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-btn:hover:not(:disabled) {
    border-color: rgba(30, 27, 24, 0.34);
    background: linear-gradient(180deg, rgba(255, 253, 248, 0.98) 0%, rgba(247, 241, 231, 1) 100%);
    color: #000000;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-btn.is-applied {
    border-color: rgba(15, 118, 110, 0.42);
    color: #0f5f55;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-dot {
    background: #0f766e;
    box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.14);
  }

  .tl-canvas-tools.is-chapel .tl-proofread-toast {
    border-color: rgba(30, 27, 24, 0.14);
    background: rgba(250, 247, 240, 0.98);
    box-shadow: 0 22px 48px -24px rgba(30, 27, 24, 0.3);
    color: #1e1b18;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-toast-badge {
    background: rgba(15, 118, 110, 0.1);
    color: #0f5f55;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-toast-head strong {
    color: #1e1b18;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-toast-body {
    color: #5a524a;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-toast-foot {
    border-top-color: rgba(30, 27, 24, 0.1);
  }

  .tl-canvas-tools.is-chapel .tl-proofread-toast-foot span,
  .tl-canvas-tools.is-chapel .tl-proofread-toast-close {
    color: #7a6f63;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-undo {
    color: #0f766e;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-mini {
    border-color: rgba(15, 118, 110, 0.28);
    background: rgba(250, 247, 240, 0.96);
    box-shadow: 0 12px 30px -18px rgba(30, 27, 24, 0.32);
    color: #0f5f55;
  }

  .tl-canvas-tools.is-chapel .tl-proofread-mini-undo {
    color: #0f766e;
  }

  /* 只有窄屏显示的小状态条；桌面用上方完整结果卡 */
  .tl-proofread-mini {
    display: none;
  }

  @keyframes tl-proofread-icon-pulse {
    0%,
    100% {
      opacity: 0.9;
    }
    50% {
      opacity: 0.4;
    }
  }

  /* ---------- 校对结果：贴在按钮上方，自动收起 ---------- */
  .tl-proofread-toast {
    position: absolute;
    right: 0;
    bottom: calc(100% + 10px);
    z-index: 9;
    box-sizing: border-box;
    width: 272px;
    max-width: calc(100vw - 32px);
    padding: 12px 13px 11px;
    border: 1px solid rgba(148, 197, 255, 0.2);
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(19, 33, 54, 0.97) 0%, rgba(8, 17, 31, 0.98) 100%);
    box-shadow:
      0 22px 48px -24px rgba(2, 8, 23, 0.92),
      0 1px 0 rgba(255, 255, 255, 0.06) inset;
    -webkit-backdrop-filter: blur(14px) saturate(1.15);
    backdrop-filter: blur(14px) saturate(1.15);
    color: #eaf3ff;
    pointer-events: auto;
  }

  .tl-proofread-toast-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .tl-proofread-toast-badge {
    flex: 0 0 auto;
    padding: 2px 6px;
    border-radius: 5px;
    background: rgba(52, 211, 153, 0.14);
    color: #6ee7b7;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.4;
    letter-spacing: 0.08em;
  }

  .tl-proofread-toast-head strong {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: #f8fafc;
    font-size: 12.5px;
    font-weight: 700;
    line-height: 1.45;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tl-proofread-toast-close {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: #94a3b8;
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .tl-proofread-toast-close:hover {
    background: rgba(148, 163, 184, 0.16);
    color: #ffffff;
  }

  .tl-proofread-toast-close:focus-visible {
    outline: 2px solid #7dd3fc;
    outline-offset: 1px;
  }

  .tl-proofread-toast-body {
    margin: 6px 0 0;
    color: #cbd5e1;
    font-size: 11.5px;
    line-height: 1.65;
    font-variant-numeric: tabular-nums;
  }

  .tl-proofread-toast-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(148, 163, 184, 0.16);
  }

  .tl-proofread-toast-foot span {
    min-width: 0;
    color: #94a3b8;
    font-size: 10.5px;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }

  .tl-proofread-undo {
    flex: 0 0 auto;
    padding: 2px 0;
    border: 0;
    background: transparent;
    color: #7dd3fc;
    font-family: inherit;
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.5;
    white-space: nowrap;
    cursor: pointer;
  }

  .tl-proofread-undo:hover {
    color: #bae6fd;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .tl-proofread-undo:focus-visible {
    outline: 2px solid #7dd3fc;
    outline-offset: 2px;
  }

  .tl-proofread-toast-enter-active,
  .tl-proofread-toast-leave-active {
    transition: opacity 0.18s ease, transform 0.18s ease;
  }

  .tl-proofread-toast-enter,
  .tl-proofread-toast-enter-from,
  .tl-proofread-toast-leave-to {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }

  @media (prefers-reduced-motion: reduce) {
    .tl-proofread-btn,
    .tl-proofread-toast-enter-active,
    .tl-proofread-toast-leave-active {
      transition: none;
    }

    .tl-proofread-btn.is-busy .tl-proofread-icon {
      animation: none;
      opacity: 0.7;
    }

    .spec-meta-state i,
    .tl-center-play::before,
    .tl-center-play::after {
      animation: none;
    }

    .spec-action,
    .tl-anim-bar,
    .tl-center-play {
      transition: none;
    }

    .tl-style-sheet {
      animation: none;
    }
  }

  /* 窄画布：工具条压缩一点，避免在画布下方横向溢出 */
  @media (min-width: 641px) {
    .tl-canvas-tools.is-narrow-canvas .tl-theme-option {
      padding: 0 8px;
      font-size: 11px;
    }

    .tl-canvas-tools.is-narrow-canvas .tl-proofread-btn {
      padding: 0 9px;
      font-size: 11px;
    }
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
      align-self: start;
      justify-self: center;
      /* 3:4 画布按视口高度反推宽度，避免页面首屏把画布底部裁掉 */
      max-width: min(var(--tl-showcase-width, 560px), calc((100vh - 154px) * 0.75));
      margin: 0;
      min-height: clamp(420px, 56vh, 720px);
    }

    /* 长寄语 / 长正文滚动时，右侧声画舱保持在视线黄金区 */
    .rootContainerItem.is-canvas-portrait .canvas-stage {
      position: sticky;
      top: 18px;
      align-self: start;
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

    /* 有贺卡寄语时：竖版仍是「左信息 / 右画布」，贺卡寄语接在信息下方；
       横版把标题与操作抬到整行，贺卡寄语落成左栏第一列、画布在右。 */
    .rootContainerItem.has-study-notes.is-canvas-portrait {
      grid-template-columns: minmax(480px, 560px) minmax(0, 1fr);
      grid-template-rows: auto auto minmax(0, 1fr);
      grid-template-areas:
        "kicker stagehead"
        "info   stage"
        "notes  stage";
    }

    .rootContainerItem.has-study-notes.is-canvas-landscape {
      grid-template-columns: minmax(340px, 400px) minmax(0, 1fr);
      grid-template-rows: auto auto minmax(0, 1fr);
      grid-template-areas:
        "kicker stagehead"
        "info   stage"
        "notes  stage";
      max-width: 1400px;
      row-gap: 10px;
    }

    /* 贺卡寄语占满第三行可用高度：卡片自身不越出视口，内部滚动到底也能看全。
       不要再用 54vh 之类的固定高度，否则卡片起点较低时底部会被视口裁掉。 */
    .rootContainerItem.has-study-notes .tl-notes-card {
      grid-area: notes;
      align-self: stretch;
      justify-self: stretch;
      width: 100%;
      max-width: 100%;
      height: 100%;
      min-height: 0;
      max-height: 100%;
      margin: 0;
      overflow: hidden;
    }

    .rootContainerItem.has-study-notes .tl-notes-scroll {
      flex: 1 1 auto;
      min-height: 0;
      max-height: none;
    }

    .rootContainerItem.has-study-notes.is-canvas-landscape .canvas-stage {
      min-height: 300px;
      margin-top: 0;
      align-items: flex-start;
    }

    /* PC 作者态（竖版两列）：操作头部只放作者入口按钮 / 工具栏，等高并各自用细金线收底；
       圣诞贺卡眉标作为内容行移到金线下方，不再占头部操作区。 */
    .rootContainerItem.is-card-author.is-canvas-portrait .spec-kicker {
      display: contents;
    }

    .rootContainerItem.is-card-author.is-canvas-portrait .tl-poster-row {
      grid-area: kicker;
      align-self: stretch;
      align-content: start;
      box-sizing: border-box;
      margin: 0;
      padding-bottom: 10px;
      border-bottom: 1px solid rgba(176, 138, 78, 0.38);
    }

    .rootContainerItem.is-card-author.is-canvas-portrait .tl-stage-header {
      align-self: stretch;
      display: flex;
      align-items: flex-start;
      justify-content: flex-end;
      box-sizing: border-box;
      margin: 0;
      padding-bottom: 10px;
      border-bottom: 1px solid rgba(176, 138, 78, 0.38);
    }

    .rootContainerItem.is-card-author.is-canvas-portrait .spec-kicker-line {
      grid-area: kickerline;
      align-self: start;
    }

    /* 作者态竖版：头部行之下先放眉标内容行，再到标题 / 寄语；右侧画布从眉标行开始跨下去 */
    .rootContainerItem.is-card-author.is-canvas-portrait {
      grid-template-rows: auto auto minmax(0, 1fr);
      grid-template-areas:
        "kicker stagehead"
        "kickerline stage"
        "info stage";
    }

    .rootContainerItem.is-card-author.is-canvas-portrait.has-study-notes {
      grid-template-rows: auto auto auto minmax(0, 1fr);
      grid-template-areas:
        "kicker stagehead"
        "kickerline stage"
        "info stage"
        "notes stage";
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

    /* ---------- 贺卡寄语：仅真实移动设备用顶部按钮 + 浮窗 ---------- */
    .rootContainerItem.is-mobile-device .tl-notes-topbar {
      display: flex;
      justify-content: flex-end;
      width: 100%;
      margin: -2px 0 15px;
    }

    .tl-notes-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 34px;
      padding: 0 12px;
      border: 1px solid #ded7c7;
      border-top: 2px solid #c33a1e;
      border-radius: 0;
      background: #fcfaf3;
      color: #4a3b2a;
      font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
      font-size: 11.5px;
      font-weight: 600;
      line-height: 1;
      letter-spacing: 0.04em;
      box-shadow: 0 10px 24px -20px rgba(58, 47, 32, 0.62);
      -webkit-tap-highlight-color: transparent;
    }

    .tl-notes-toggle:active {
      background: #f6f0e4;
    }

    .tl-notes-toggle svg {
      width: 14px;
      height: 14px;
      color: #c33a1e;
    }

    .tl-notes-toggle-arrow {
      margin-left: 2px;
      color: #c33a1e;
      font-size: 13px;
      line-height: 1;
    }

    /* PC 左栏卡片只在真实移动设备隐藏，窄桌面窗口仍直接展示 */
    .rootContainerItem.is-mobile-device .tl-notes-card {
      display: none;
    }

    .rootContainerItem.is-mobile-device .tl-notes-drawer {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 9998;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      background: rgba(20, 15, 9, 0.46);
      -webkit-backdrop-filter: blur(2px);
      backdrop-filter: blur(2px);
    }

    .tl-notes-drawer-sheet {
      display: flex;
      flex-direction: column;
      width: 100%;
      max-height: 82vh;
      max-height: calc(82vh - env(safe-area-inset-top, 0px));
      border-top: 2px solid #c33a1e;
      border-radius: 14px 14px 0 0;
      background: #fcfaf3;
      box-shadow: 0 -30px 70px -30px rgba(20, 15, 9, 0.72);
      padding-bottom: env(safe-area-inset-bottom, 0px);
      animation: tl-notes-drawer-in 0.22s ease-out;
    }

    .tl-notes-drawer-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex: 0 0 auto;
      padding: 14px 16px 10px;
      border-bottom: 1px solid #ece3d3;
    }

    .tl-notes-drawer-heading {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .tl-notes-drawer-eyebrow {
      color: #c33a1e;
      font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
      font-size: 9px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: 0.18em;
    }

    .tl-notes-drawer-heading strong {
      color: #241d14;
      font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
      font-size: 15px;
      font-weight: 600;
      line-height: 1.35;
    }

    .tl-notes-drawer-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      width: 34px;
      height: 34px;
      margin: -4px -4px 0 0;
      border: 1px solid #ded7c7;
      border-radius: 50%;
      background: #fffdf8;
      color: #6b5c48;
      font-size: 18px;
      line-height: 1;
      -webkit-tap-highlight-color: transparent;
    }

    .tl-notes-drawer-close:active {
      background: #f6f0e4;
    }

    .tl-notes-drawer-body {
      flex: 1 1 auto;
      max-height: none;
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      padding: 6px 18px 22px;
    }

    .tl-notes-drawer-body .tl-note-h {
      margin: 16px 0 7px;
      font-size: 14px;
    }

    .tl-notes-drawer-body .tl-note-h--4 {
      font-size: 13px;
    }

    .tl-notes-drawer-body .tl-note-p,
    .tl-notes-drawer-body .tl-note-list li {
      font-size: 13px;
      line-height: 1.8;
    }

    .tl-notes-drawer-body .tl-note-list {
      padding-left: 18px;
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
      /* 控制条悬浮在画布内，不再预留下方空间 */
      --tl-bar-reserve: 0px;
      flex: 1 1 0%;
      min-height: 140px;
      /* V2 页眉增加了元信息 / 分享动作，画布不再上提，避免压住按钮行 */
      margin-top: 10px;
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
      border-radius: 12px;
      border-color: rgba(32, 26, 18, 0.14);
      overflow: hidden;
      box-shadow:
        0 0 0 4px #fffdf8,
        0 0 0 5px rgba(58, 47, 32, 0.09),
        0 24px 54px -32px rgba(38, 29, 17, 0.6);
    }

    /* 容器放开裁切后，由内部视口继续负责圆角裁切 */
    .canvas-stage > .iframe-container > .canvas-viewport {
      border-radius: 11px;
      overflow: hidden;
    }

    /* 小屏控制条：悬浮在画布底部边沿上方 10px，左右居中；
     * 默认显示，点画布任意位置切换显示 / 隐藏。深色毛玻璃沿用基础样式。 */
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

    /* 触屏无 hover，默认常显；点击画布后加 is-hidden-mobile 隐藏 */
    .canvas-stage .tl-anim-bar:not(.is-idle) {
      opacity: 0.96;
      transform: translateX(-50%);
      pointer-events: auto;
    }

    .canvas-stage .tl-anim-bar.is-hidden-mobile {
      opacity: 0;
      transform: translateX(-50%) translateY(6px);
      pointer-events: none;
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

    /* 移动端只保留画面和状态提示：风格切换 / 校对 / 校对结果全部隐藏 */
    .tl-canvas-tools {
      display: none;
    }

    .tl-theme-switch {
      height: 30px;
      padding: 2px;
    }

    .tl-theme-option {
      height: 24px;
      padding: 0 8px;
      font-size: 11px;
    }

    .tl-proofread-btn {
      height: 30px;
      padding: 0 9px;
      gap: 5px;
      font-size: 11px;
    }

    .tl-proofread-icon {
      width: 13px;
      height: 13px;
    }

    /* 窄屏画面太矮，完整结果卡会盖住大半画面，改用同一行的小状态条 */
    .tl-proofread-toast {
      display: none;
    }

    .tl-proofread-mini {
      position: absolute;
      right: 0;
      bottom: calc(100% + 8px);
      z-index: 9;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 160px;
      height: 32px;
      padding: 0 10px;
      border: 1px solid rgba(52, 211, 153, 0.32);
      border-radius: 999px;
      background: rgba(9, 20, 35, 0.94);
      box-shadow: 0 12px 30px -18px rgba(2, 8, 23, 0.92);
      -webkit-backdrop-filter: blur(12px);
      backdrop-filter: blur(12px);
      color: #d1fae5;
      font-size: 11.5px;
      font-weight: 600;
      line-height: 1;
      pointer-events: auto;
    }

    .tl-proofread-mini span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tl-proofread-mini-undo {
      display: inline-flex;
      flex: 0 0 auto;
      align-self: stretch;
      align-items: center;
      padding: 0 0 0 2px;
      border: 0;
      background: transparent;
      color: #7dd3fc;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
    }

    .tl-proofread-mini-undo:focus-visible {
      outline: 2px solid #7dd3fc;
      outline-offset: 2px;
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

    /* 配音浮窗：窄屏改成整屏浮层，高度铺满视口，面板本体不出滚动条。
       注意：这里与 ai-lesson-dub-panel.vue 是同一份浮层的宿主侧样式，
       bottom 必须同步 28px + 安全区，否则字幕列表最后两行会被手势条压住 */
    .tl-dub-pop {
      position: fixed;
      top: 10px;
      right: 10px;
      bottom: calc(28px + env(safe-area-inset-bottom, 0px));
      left: 10px;
      width: auto;
      max-height: none;
      padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
      border-radius: 16px;
    }

    .tl-dub-controls {
      width: 100%;
      margin-left: 0;
    }

    .tl-dub-confirm-voice .tl-dub-voice-row {
      width: 100%;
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

    /* 左上角海报入口：小屏压缩字号与高度，仍保持一行 */
    .tl-poster-btn {
      height: 28px;
      padding: 0 8px;
      gap: 5px;
      font-size: 10.5px;
    }

    .tl-poster-btn svg,
    .tl-edit-btn svg {
      width: 13px;
      height: 13px;
    }

    /* 海报浮层：移动端铺满整屏 */
    .tl-poster-mask {
      padding: 0;
      align-items: stretch;
    }

    .tl-poster-dialog {
      width: 100%;
      height: 100%;
      max-height: 100%;
      border: 0;
      border-top: 2px solid #c33a1e;
    }

    .tl-poster-head {
      padding: 10px 12px;
    }

    .tl-poster-heading strong {
      font-size: 13px;
    }

    .tl-poster-heading span {
      font-size: 10.5px;
    }

    .tl-poster-close {
      width: 32px;
      height: 32px;
      font-size: 22px;
    }

    .tl-poster-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 7px;
    }

    .tl-poster-btn,
    .tl-access-btn,
    .tl-edit-btn {
      width: 100%;
      height: 34px;
      justify-content: center;
      padding: 0 8px;
      font-size: 10.5px;
    }

    .tl-access-btn svg {
      width: 13px;
      height: 13px;
    }

    .tl-access-gate {
      min-height: 300px;
      margin-top: 2px;
      padding: 24px 16px;
    }

    .tl-access-gate-title {
      font-size: 21px;
    }

    .tl-access-gate-desc {
      font-size: 12px;
      line-height: 1.75;
    }

    .tl-access-countdown {
      gap: 5px;
    }

    .tl-access-clock {
      width: 58px;
      height: 62px;
    }

    .tl-access-clock b {
      font-size: 22px;
    }

    .tl-access-password-row {
      flex-direction: column;
    }

    .tl-access-password-row button {
      width: 100%;
    }

    .tl-access-dialog {
      width: calc(100vw - 24px);
      max-height: 90vh;
    }

    .tl-access-head {
      padding: 13px 14px 11px;
    }

    .tl-access-body {
      padding: 13px 14px;
      gap: 12px;
    }

    .tl-access-footer {
      padding: 11px 14px 13px;
    }

    .tl-access-cancel,
    .tl-access-save {
      flex: 1 1 0;
      height: 40px;
    }

    /* V2 移动端：刊头 / 胶囊动作 / 独立玻璃控制坞 */
    .spec-kicker {
      gap: 8px;
      margin-bottom: 10px;
    }

    .spec-kicker-name {
      font-size: 7.5px;
      letter-spacing: 0.14em;
    }

    .spec-title {
      font-size: clamp(29px, 8.4vw, 37px);
      line-height: 1.1;
      letter-spacing: -0.038em;
    }

    .spec-summary {
      font-size: 12px;
      line-height: 1.78;
    }

    .spec-meta-row {
      gap: 8px;
      margin-top: 4px;
    }

    .spec-meta {
      gap: 5px;
      margin-top: 0;
      font-size: 8.5px;
      letter-spacing: 0.06em;
    }

    .spec-meta-item {
      height: auto;
      padding: 0;
    }

    .spec-actions {
      width: 100%;
      margin-left: 0;
      gap: 5px;
    }

    .spec-action {
      flex: 1 1 0;
      min-width: 0;
      height: 30px;
      padding: 0 7px;
      font-size: 9.5px;
    }

    .spec-action svg {
      width: 11px;
      height: 11px;
    }

    .spec-share-hint {
      margin-top: 5px;
      font-size: 9px;
    }

    .tl-notes-topbar {
      /* 贺卡寄语按钮与主标题之间固定 15px 留白 */
      margin: -2px 0 15px;
    }

    .tl-notes-toggle {
      height: 34px;
      padding: 0 12px;
      font-size: 11px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.7);
      -webkit-backdrop-filter: blur(12px);
      backdrop-filter: blur(12px);
      box-shadow:
        0 10px 26px -18px rgba(38, 29, 17, 0.52),
        0 1px 0 rgba(255, 255, 255, 0.82) inset;
    }

    .tl-notes-drawer-sheet {
      border-radius: 20px 20px 0 0;
      background: var(--tl-paper, #faf9f6);
    }

    .tl-card-greeting {
      font-size: 14.5px;
      line-height: 1.9;
    }

    .tl-stage-index {
      top: 10px;
      right: 10px;
      gap: 5px;
      padding: 6px 8px 5px;
    }

    .tl-stage-index span {
      font-size: 7px;
    }

    .tl-stage-index b {
      font-size: 13px;
    }

    .canvas-stage .tl-anim-bar {
      top: auto;
      bottom: calc(10px + env(safe-area-inset-bottom, 0px));
      left: 50%;
      width: calc(100% - 16px);
      max-width: 420px;
      gap: 6px;
      padding: 8px 9px 8px 7px;
      border-radius: 22px;
      background: linear-gradient(180deg, rgba(18, 27, 41, 0.7) 0%, rgba(7, 12, 21, 0.86) 100%);
      -webkit-backdrop-filter: blur(22px) saturate(1.35);
      backdrop-filter: blur(22px) saturate(1.35);
      box-shadow:
        0 18px 40px -22px rgba(1, 5, 12, 0.92),
        0 1px 0 rgba(255, 255, 255, 0.09) inset;
    }

    .canvas-stage .tl-anim-bar.is-chapel {
      background: linear-gradient(180deg, rgba(255, 253, 248, 0.8) 0%, rgba(245, 240, 230, 0.92) 100%);
    }

    .tl-style-select {
      height: 30px;
      min-width: 58px;
      border-radius: 999px;
    }

    .tl-style-trigger {
      font-size: 10px;
      padding: 0 9px 0 8px;
    }

    .tl-style-menu {
      right: 0;
      bottom: calc(100% + 10px);
      width: 172px;
      padding: 8px;
      border-radius: 18px;
      background: rgba(255, 253, 248, 0.97);
      -webkit-backdrop-filter: blur(20px);
      backdrop-filter: blur(20px);
    }

    .tl-style-menu button {
      height: 42px;
      padding: 0 12px;
      border-radius: 12px;
      font-size: 12px;
    }

    .tl-anim-progress::before,
    .tl-anim-progress i {
      height: 3px;
    }

    .tl-anim-thumb {
      width: 9px;
      height: 9px;
    }

    .tl-center-play {
      width: 88px;
      height: 88px;
    }

    /* 移动端：氛围选择改为底部抽屉，避免控制坞内小浮层难点 */
    .tl-style-menu {
      display: none !important;
    }

    .tl-style-sheet-mask {
      position: fixed;
      inset: 0;
      z-index: 2147483000;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      padding: 0;
      background: rgba(7, 11, 19, 0.46);
      -webkit-backdrop-filter: blur(4px);
      backdrop-filter: blur(4px);
    }

    .tl-style-sheet {
      display: flex;
      flex-direction: column;
      width: 100%;
      max-width: 540px;
      gap: 8px;
      padding: 16px 16px calc(18px + env(safe-area-inset-bottom, 0px));
      border: 1px solid rgba(31, 27, 24, 0.12);
      border-bottom: 0;
      border-radius: 22px 22px 0 0;
      background: rgba(250, 249, 246, 0.98);
      box-shadow: 0 -24px 60px -30px rgba(15, 12, 8, 0.5);
      animation: tl-style-sheet-up 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .tl-style-sheet-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 2px 4px 7px;
    }

    .tl-style-sheet-head > div {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .tl-style-sheet-head span {
      color: var(--tl-signal, #d93829);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 8px;
      font-weight: 600;
      letter-spacing: 0.18em;
    }

    .tl-style-sheet-head strong {
      color: var(--tl-ink, #17130f);
      font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
      font-size: 19px;
      font-weight: 600;
      line-height: 1.3;
    }

    .tl-style-sheet-close {
      flex: 0 0 auto;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 1px solid rgba(31, 27, 24, 0.12);
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.7);
      color: #6f6252;
      font-size: 18px;
      line-height: 1;
    }

    .tl-style-sheet-option {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      min-height: 64px;
      padding: 10px 12px;
      border: 1px solid rgba(31, 27, 24, 0.1);
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.54);
      color: var(--tl-ink, #17130f);
      text-align: left;
    }

    .tl-style-sheet-option.is-active {
      border-color: rgba(217, 56, 41, 0.38);
      background: rgba(217, 56, 41, 0.045);
    }

    .tl-style-sheet-icon {
      flex: 0 0 auto;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.45) inset;
    }

    .tl-style-sheet-icon.is-night {
      background: radial-gradient(circle at 32% 28%, #46617f 0%, #0a1320 58%, #050a12 100%);
    }

    .tl-style-sheet-icon.is-dawn {
      background: radial-gradient(circle at 32% 28%, #fffdf7 0%, #f0e2c8 62%, #d7bf9a 100%);
    }

    .tl-style-sheet-copy {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      gap: 4px;
      min-width: 0;
    }

    .tl-style-sheet-copy b {
      font-size: 13px;
      font-weight: 600;
      line-height: 1.3;
    }

    .tl-style-sheet-copy em {
      color: #7b7164;
      font-size: 10px;
      font-style: normal;
      line-height: 1.5;
    }

    .tl-style-sheet-check {
      flex: 0 0 auto;
      color: var(--tl-signal, #d93829);
      font-size: 16px;
      font-weight: 600;
    }

    @keyframes tl-style-sheet-up {
      from { opacity: 0; transform: translateY(18px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .tl-style-sheet-fade-enter-active,
    .tl-style-sheet-fade-leave-active {
      transition: opacity 0.18s ease;
    }

    .tl-style-sheet-fade-enter,
    .tl-style-sheet-fade-enter-from,
    .tl-style-sheet-fade-leave-to {
      opacity: 0;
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
    flex: 0 0 auto;
    min-width: 42px;
    overflow: visible;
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


  /* ============================================================
     排版润色层 · Layout & Typography Only
     参考移动端截图：居中刊头、短金线、放大标题、留白更舒展。
     只调整字号 / 字重 / 行高 / 字距 / 对齐 / 间距 / 尺寸 / 圆角；
     不声明任何 color、background、border-color、box-shadow，保持原色调。
     ============================================================ */

  /* ---------- 刊头：左侧小标 + 短下划线 + 右侧拉丁字 ---------- */
  .spec-kicker {
    gap: 8px;
    margin-bottom: 12px;
  }

  .spec-kicker-line {
    position: relative;
    justify-content: space-between;
    gap: 0;
    padding-bottom: 12px;
  }

  .spec-kicker-line::before {
    display: none;
  }

  .spec-kicker-cn {
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 14px;
    font-weight: 600;
    letter-spacing: 0.16em;
  }

  .spec-kicker i {
    position: absolute;
    left: 0;
    bottom: 0;
    flex: 0 0 auto;
    width: 46px;
    height: 2px;
    min-width: 0;
  }

  .spec-kicker-name {
    margin-left: auto;
    font-family: "Cormorant Garamond", "EB Garamond", Georgia, serif;
    font-size: 9px;
    letter-spacing: 0.18em;
  }

  /* ---------- 标题区：桌面字号与行高回到编辑排版 ---------- */
  .spec-header {
    gap: 10px;
  }

  .spec-title {
    font-size: 42px;
    line-height: 1.28;
    letter-spacing: -0.012em;
  }

  .spec-summary {
    max-width: 62ch;
    font-size: 14px;
    line-height: 1.7;
    letter-spacing: 0.012em;
  }

  .spec-meta-row {
    margin-top: 8px;
  }

  .spec-meta {
    font-size: 10.5px;
    letter-spacing: 0.1em;
    /* 经文索引 / 时长 / 状态之间留出明显间隔，避免「2:7 01:00」读成一组 */
    column-gap: 20px;
    row-gap: 8px;
  }

  /* ---------- 桌面寄语纸：加大呼吸与正文行高 ---------- */
  .tl-notes-card-head {
    padding: 16px 24px 14px;
  }

  .tl-notes-card-eyebrow {
    font-size: 10px;
    letter-spacing: 0.22em;
  }

  .tl-notes-card-title {
    font-size: 10.5px;
  }

  .tl-notes-scroll {
    padding: 22px 26px 24px;
  }

  .tl-card-greeting {
    margin-bottom: 18px;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 16px;
    line-height: 1.9;
    white-space: pre-line;
  }

  .tl-card-verse {
    margin-bottom: 18px;
    padding: 14px 16px;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
    font-size: 14.5px;
    line-height: 1.9;
    white-space: pre-line;
  }

  .tl-card-sign {
    font-size: 14px;
    line-height: 1.7;
  }

  .tl-notes-card-foot {
    padding: 12px 24px 14px;
    letter-spacing: 0.18em;
  }

  /* ---------- 画框比例与圆角：桌面 16、移动端 20 ---------- */
  .canvas-stage > .iframe-container {
    border-radius: 16px;
  }

  .canvas-stage > .iframe-container > .canvas-viewport {
    border-radius: 15px;
  }

  .canvas-viewport iframe {
    border-radius: 14px;
  }

  /* 收件人视角没有作者工具条：收起空的 stage-header，避免标题与画框之间多出 49px 空档 */
  .rootContainerItem.is-standalone-viewer:not(.is-card-author) .tl-stage-header {
    display: none;
  }

  /* ---------- 移动端：按截图改成居中刊头 ---------- */
  .rootContainerItem.is-mobile-device {
    padding: 20px 22px calc(28px + env(safe-area-inset-bottom, 0px));
  }

  .rootContainerItem.is-mobile-device .tl-access-gate {
    flex: 0 0 auto;
    max-height: 78vh;
    margin: auto 0;
    overflow-y: auto;
  }

  .rootContainerItem.is-mobile-device .spec-kicker {
    margin-bottom: 10px;
  }

  .rootContainerItem.is-mobile-device .spec-kicker-line {
    padding-bottom: 14px;
  }

  .rootContainerItem.is-mobile-device .spec-kicker-cn {
    font-size: 16px;
  }

  .rootContainerItem.is-mobile-device .spec-kicker i {
    width: 54px;
    height: 2px;
  }

  .rootContainerItem.is-mobile-device .spec-kicker-name {
    font-size: 9.5px;
  }

  .rootContainerItem.is-mobile-device .tl-notes-topbar {
    margin: 0 0 16px;
  }

  .rootContainerItem.is-mobile-device .tl-notes-toggle {
    height: 40px;
    padding: 0 14px;
    font-size: 12px;
  }

  .rootContainerItem.is-mobile-device .tl-notes-toggle svg {
    width: 15px;
    height: 15px;
  }

  .rootContainerItem.is-mobile-device .tl-notes-toggle-arrow {
    font-size: 15px;
  }

  .rootContainerItem.is-mobile-device .spec-header {
    align-items: center;
    gap: 10px;
    text-align: center;
  }

  .rootContainerItem.is-mobile-device .spec-title {
    font-size: clamp(33px, 10vw, 41px);
    line-height: 1.22;
    letter-spacing: -0.01em;
    text-align: center;
  }

  .rootContainerItem.is-mobile-device .spec-summary {
    max-width: 30em;
    font-size: 14px;
    line-height: 1.65;
    letter-spacing: 0.01em;
    text-align: center;
  }

  .rootContainerItem.is-mobile-device .spec-meta-row {
    justify-content: center;
    margin-top: 8px;
  }

  .rootContainerItem.is-mobile-device .spec-meta {
    justify-content: center;
    font-size: 10.5px;
    letter-spacing: 0.08em;
    column-gap: 18px;
  }

  .rootContainerItem.is-mobile-device .spec-meta-item + .spec-meta-item::before {
    margin: 0 8px;
  }

  .rootContainerItem.is-mobile-device .canvas-stage {
    margin-top: 16px;
  }

  .rootContainerItem.is-mobile-device .canvas-stage > .iframe-container {
    border-radius: 20px;
  }

  .rootContainerItem.is-mobile-device .canvas-stage > .iframe-container > .canvas-viewport {
    border-radius: 17px;
  }

  .rootContainerItem.is-mobile-device .canvas-viewport iframe {
    border-radius: 16px;
  }

  /* 移动端寄语抽屉：正文行高与内边距 */
  .rootContainerItem.is-mobile-device .tl-notes-drawer-head {
    padding: 16px 20px 12px;
  }

  .rootContainerItem.is-mobile-device .tl-notes-drawer-body {
    padding: 8px 22px 24px;
  }

  .rootContainerItem.is-mobile-device .tl-notes-drawer-body .tl-card-greeting {
    font-size: 15px;
    line-height: 1.9;
  }


  /* ============================================================
     Warm Accents · 克制的圣诞暖色点缀
     米白纸底不动；松绿、暖酒红、做旧香槟金只落在
     画框、寄语按钮、播放控件与细线上，不整片铺色。
     ============================================================ */
  .rootContainerItem {
    --wa-pine: #1f3a30;
    --wa-pine-soft: #2c5142;
    --wa-pine-deep: #162a23;
    --wa-crimson: #8f3b2e;
    --wa-gold: #b08a4e;
    --wa-gold-soft: #d6bf93;
    --wa-paper: #fbf7ef;
    --wa-grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.72' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)' opacity='.028'/%3E%3C/svg%3E");
    background-image:
      var(--wa-grain),
      radial-gradient(ellipse 80% 46% at 50% -8%, rgba(214, 186, 137, 0.16), transparent 64%),
      radial-gradient(ellipse 60% 45% at 92% 8%, rgba(185, 154, 99, 0.07), transparent 70%),
      radial-gradient(ellipse 70% 46% at 12% 0%, rgba(217, 56, 41, 0.022), transparent 62%);
    background-repeat: repeat, no-repeat, no-repeat, no-repeat;
    background-size: 180px 180px, auto, auto, auto;
  }

  /* ---------- 顶部入口：统一的纸片金边胶囊 ---------- */
  .tl-notes-toggle,
  .tl-poster-btn,
  .tl-access-btn,
  .tl-edit-btn {
    border: 1px solid rgba(176, 138, 78, 0.5);
    border-top: 1px solid rgba(176, 138, 78, 0.5);
    border-radius: 999px;
    background: rgba(251, 247, 239, 0.92);
    color: var(--wa-pine);
    box-shadow:
      0 10px 24px -20px rgba(72, 52, 30, 0.55),
      0 1px 0 rgba(255, 255, 255, 0.8) inset;
    transition: background-color 0.22s ease, border-color 0.22s ease, color 0.22s ease, transform 0.22s ease;
  }

  .tl-notes-toggle svg,
  .tl-notes-toggle-arrow,
  .tl-poster-btn svg,
  .tl-access-btn svg,
  .tl-edit-btn svg {
    color: var(--wa-gold);
  }

  .tl-notes-toggle:hover,
  .tl-poster-btn:hover:not(:disabled),
  .tl-access-btn:hover,
  .tl-edit-btn:hover {
    border-color: rgba(143, 59, 46, 0.42);
    background: #fdfaf4;
    color: var(--wa-crimson);
    transform: translateY(-1px);
  }

  .tl-notes-toggle:active,
  .tl-poster-btn:active:not(:disabled),
  .tl-access-btn:active,
  .tl-edit-btn:active {
    background: #f4ecdf;
    transform: translateY(0);
  }

  .tl-notes-toggle:focus-visible,
  .tl-poster-btn:focus-visible,
  .tl-access-btn:focus-visible,
  .tl-edit-btn:focus-visible {
    outline: 2px solid rgba(176, 138, 78, 0.8);
    outline-offset: 2px;
  }

  .tl-access-count {
    background: var(--wa-pine);
    color: var(--wa-gold-soft);
  }

  /* ---------- 主画框：白卡纸 + 香槟金细线 + 暖色双层投影 ---------- */
  .canvas-stage > .iframe-container {
    border: 1px solid rgba(176, 138, 78, 0.55);
    background-color: #0b1512;
    box-shadow:
      0 0 0 6px var(--wa-paper),
      0 0 0 7px rgba(176, 138, 78, 0.38),
      0 34px 64px -38px rgba(62, 44, 24, 0.55),
      0 12px 26px -18px rgba(62, 44, 24, 0.28),
      0 1px 0 rgba(255, 255, 255, 0.55) inset;
  }

  .canvas-stage > .iframe-container::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 3;
    border-radius: inherit;
    pointer-events: none;
    box-shadow: inset 0 0 0 1px rgba(255, 248, 235, 0.32);
  }

  /* ---------- 寄语纸：厚纸、纸纹、暖色内高光 ---------- */
  .tl-notes-card {
    border: 1px solid rgba(176, 138, 78, 0.45);
    border-top: 2px solid var(--wa-crimson);
    border-radius: 20px;
    background-color: #fcfaf3;
    background-image:
      var(--wa-grain),
      radial-gradient(ellipse 80% 40% at 50% 0%, rgba(255, 250, 240, 0.72), transparent 66%);
    background-repeat: repeat, no-repeat;
    background-size: 180px 180px, auto;
    box-shadow:
      0 30px 60px -44px rgba(62, 44, 24, 0.55),
      0 1px 0 rgba(255, 255, 255, 0.8) inset,
      0 0 40px rgba(214, 186, 137, 0.07) inset;
  }

  .tl-notes-card::before {
    content: "";
    position: absolute;
    inset: 6px;
    z-index: 1;
    border: 1px solid rgba(255, 255, 255, 0.38);
    border-radius: 14px;
    pointer-events: none;
  }

  .tl-notes-card-head,
  .tl-notes-scroll,
  .tl-notes-card-foot {
    position: relative;
    z-index: 2;
  }

  .tl-card-verse {
    position: relative;
    padding-left: 30px;
  }

  .tl-card-verse::before {
    content: "\201C";
    position: absolute;
    left: 8px;
    top: 0;
    color: rgba(143, 59, 46, 0.28);
    font-family: "Songti SC", "Noto Serif SC", Georgia, serif;
    font-size: 34px;
    line-height: 1;
    pointer-events: none;
  }

  /* ---------- 底部播放坞：深松绿玻璃 + 香槟金进度 ---------- */
  .canvas-stage .tl-anim-bar {
    border: 1px solid rgba(176, 138, 78, 0.42);
    background: linear-gradient(180deg, rgba(31, 58, 48, 0.92) 0%, rgba(22, 42, 35, 0.96) 100%);
    box-shadow:
      0 20px 44px -24px rgba(22, 42, 35, 0.55),
      0 1px 0 rgba(255, 255, 255, 0.08) inset;
    color: #f5efe3;
  }

  .canvas-stage .tl-anim-btn {
    color: #f5efe3;
  }

  .canvas-stage .tl-anim-btn--primary {
    border: 1px solid rgba(214, 186, 137, 0.7);
    background: radial-gradient(circle at 34% 24%, #2c5142 0%, #162a23 100%);
    color: #f7f1e5;
    box-shadow:
      0 0 0 3px rgba(214, 186, 137, 0.1),
      0 6px 16px -8px rgba(22, 42, 35, 0.6);
  }

  .canvas-stage .tl-anim-btn--primary:hover:not(:disabled) {
    border-color: rgba(230, 209, 163, 0.92);
    background: radial-gradient(circle at 34% 24%, #35604e 0%, #1d362c 100%);
    box-shadow:
      0 0 0 4px rgba(214, 186, 137, 0.14),
      0 6px 18px -8px rgba(22, 42, 35, 0.7);
  }

  .canvas-stage .tl-anim-btn--ghost {
    border-color: rgba(245, 239, 227, 0.18);
    background: rgba(245, 239, 227, 0.04);
    color: rgba(245, 239, 227, 0.8);
  }

  .canvas-stage .tl-anim-btn--ghost:hover:not(:disabled) {
    border-color: rgba(214, 186, 137, 0.42);
    background: rgba(214, 186, 137, 0.08);
    color: #fffaf0;
  }

  .canvas-stage .tl-anim-time {
    color: rgba(245, 239, 227, 0.82);
  }

  .canvas-stage .tl-anim-time-current {
    color: #fffaf0;
  }

  .canvas-stage .tl-anim-time-divider,
  .canvas-stage .tl-anim-time-total {
    color: rgba(245, 239, 227, 0.44);
  }

  .canvas-stage .tl-anim-progress::before {
    background: rgba(245, 239, 227, 0.16);
  }

  .canvas-stage .tl-anim-progress i {
    background: linear-gradient(90deg, #b08a4e 0%, #e0c99a 100%);
  }

  .canvas-stage .tl-anim-thumb {
    background: #f5efe3;
    box-shadow:
      0 0 0 1px rgba(176, 138, 78, 0.9),
      0 2px 8px rgba(22, 42, 35, 0.45);
  }

  /* 晨光画布：同一套松绿/香槟金，但控制坞回到纸白 */
  .canvas-stage .tl-anim-bar.is-chapel {
    border-color: rgba(176, 138, 78, 0.45);
    background: linear-gradient(180deg, rgba(251, 247, 239, 0.96) 0%, rgba(240, 232, 218, 0.98) 100%);
    box-shadow:
      0 18px 40px -24px rgba(62, 44, 24, 0.35),
      0 1px 0 rgba(255, 255, 255, 0.85) inset;
    color: var(--wa-pine);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-btn {
    color: var(--wa-pine);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-btn--primary {
    border: 1px solid rgba(176, 138, 78, 0.62);
    background: radial-gradient(circle at 34% 24%, #2c5142 0%, #162a23 100%);
    color: #f7f1e5;
    box-shadow:
      0 0 0 3px rgba(214, 186, 137, 0.1),
      0 6px 16px -8px rgba(22, 42, 35, 0.5);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-btn--primary:hover:not(:disabled) {
    background: radial-gradient(circle at 34% 24%, #35604e 0%, #1d362c 100%);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-btn--ghost {
    border-color: rgba(31, 58, 48, 0.16);
    background: rgba(31, 58, 48, 0.03);
    color: rgba(31, 58, 48, 0.78);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-btn--ghost:hover:not(:disabled) {
    border-color: rgba(176, 138, 78, 0.5);
    background: rgba(214, 186, 137, 0.12);
    color: var(--wa-pine);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-time {
    color: rgba(31, 58, 48, 0.7);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-time-current {
    color: var(--wa-pine);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-time-divider {
    color: rgba(31, 58, 48, 0.3);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-time-total {
    color: rgba(31, 58, 48, 0.46);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-progress::before {
    background: rgba(31, 58, 48, 0.14);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-progress i {
    background: linear-gradient(90deg, #8f6b39 0%, #d6bf93 100%);
  }

  .canvas-stage .tl-anim-bar.is-chapel .tl-anim-thumb {
    background: #fbf7ef;
    box-shadow:
      0 0 0 1px rgba(176, 138, 78, 0.6),
      0 2px 6px rgba(62, 44, 24, 0.24);
  }

  /* ---------- 中央播放：松绿底 + 香槟金细环 + 进度环 ---------- */
  .tl-center-play {
    border: 1px solid rgba(214, 186, 137, 0.55);
    background: radial-gradient(120% 120% at 32% 22%, #2c5142 0%, #162a23 100%);
    color: #f5efe3;
    box-shadow:
      0 0 0 10px rgba(214, 186, 137, 0.07),
      0 24px 50px -18px rgba(22, 42, 35, 0.65);
  }

  .tl-center-play:hover {
    border-color: rgba(230, 209, 163, 0.95);
    box-shadow:
      0 0 0 14px rgba(214, 186, 137, 0.1),
      0 26px 54px -18px rgba(22, 42, 35, 0.7);
  }

  .tl-center-play:active {
    background: radial-gradient(120% 120% at 32% 22%, #35604e 0%, #1d362c 100%);
  }

  .tl-center-play::before {
    inset: -18px;
    border-color: rgba(214, 186, 137, 0.14);
  }

  .tl-center-play::after {
    inset: -30px;
    border-color: rgba(214, 186, 137, 0.06);
  }

  .tl-center-play .tl-center-play-progress {
    position: absolute;
    inset: -10px;
    width: calc(100% + 20px);
    height: calc(100% + 20px);
    margin: 0;
    overflow: visible;
    pointer-events: none;
    z-index: 0;
  }

  .tl-center-play-track {
    fill: none;
    stroke: rgba(214, 186, 137, 0.16);
    stroke-width: 1.5;
  }

  .tl-center-play-arc {
    fill: none;
    stroke: #e3c98f;
    stroke-width: 2.5;
    stroke-linecap: round;
    transition: stroke-dashoffset 0.22s linear;
  }

  .tl-center-play .tl-center-play-icon {
    position: relative;
    z-index: 1;
    width: 32px;
    height: 32px;
    margin-left: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .tl-center-play-arc {
      transition: none;
    }
  }

</style>
