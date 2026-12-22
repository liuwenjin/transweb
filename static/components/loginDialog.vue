<template>
  <div class="loginRegItemArea">
    <!-- 顶部标题 -->
    <div class="loginHeader">
      <span class="loginTitle">{{
        isIframe ? t("login.titleVerify") : t("login.titleLogin")
      }}</span>
      <!-- 登录方式：与标题同一行，右侧对齐；名称仅保留“微信 / 验证码” -->
      <div
        v-if="wxEnabled"
        class="loginTabBar"
        role="tablist"
        :aria-label="wxLabel('loginBar.wxTabAria', '登录方式')"
        @keydown.stop
      >
        <button
          id="wechatLoginTab"
          type="button"
          class="loginTabBtn"
          :class="{ 'is-active': loginMode === 'wechat' }"
          role="tab"
          :aria-selected="loginMode === 'wechat'"
          aria-controls="wechatLoginPanel"
          @click="switchLoginMode('wechat')"
        >
          {{ wxLabel("loginBar.wxTab", "微信") }}
        </button>
        <button
          id="smsLoginTab"
          type="button"
          class="loginTabBtn"
          :class="{ 'is-active': loginMode === 'sms' }"
          role="tab"
          :aria-selected="loginMode === 'sms'"
          aria-controls="smsLoginPanel"
          @click="switchLoginMode('sms')"
        >
          {{ wxLabel("loginBar.smsTab", "验证码") }}
        </button>
      </div>
    </div>

    <!-- 微信登录：PC 扫码 / 移动端微信内一键 / 移动端微信外扫码。
         登录弹窗可能由未登录操作、authGuard、openLoginDialog 直接打开，
         此时页面里不一定渲染过 loginBar，因此微信登录必须内聚在本组件内。 -->
    <div
      v-if="wxEnabled"
      v-show="loginMode === 'wechat'"
      id="wechatLoginPanel"
      class="wechatLoginBlock"
      role="tabpanel"
      aria-labelledby="wechatLoginTab"
      @keydown.stop
    >
      <!-- 扫码 + 轮询 + 确认：PC 与「移动端非微信内」共用，
           移动端非微信内（wxShowQr）直接出二维码，方便用备用手机扫描 -->
      <div
        v-if="wxShowQr"
        class="wechatQrRow"
        :class="{ 'is-compact': wxIsCompact }"
      >
        <div class="wechatQrBox" :data-status="wxState">
          <div
            ref="wxQrTarget"
            class="wechatQrTarget"
            role="img"
            :aria-label="wxLabel('loginBar.wxQrAria', '微信扫码登录二维码')"
          ></div>
          <div v-if="wxState === 'creating'" class="wechatQrMask">
            <span class="wechatSpinner" aria-hidden="true"></span>
            <span class="wechatQrMaskText">{{
              wxLabel("loginBar.wxLoading", "正在获取二维码…")
            }}</span>
          </div>
          <div
            v-else-if="wxState === 'expired'"
            class="wechatQrMask wechatQrExpiredMask"
          >
            <span class="wechatQrMaskText">{{
              wxLabel("loginBar.wxExpired", "二维码已过期")
            }}</span>
            <button type="button" class="wechatMiniBtn" @click="createWxQr">
              {{ wxLabel("loginBar.wxRefresh", "刷新二维码") }}
            </button>
          </div>
          <div
            v-else-if="wxState === 'error' && !wxQrText"
            class="wechatQrMask"
          >
            <span class="wechatQrMaskText">{{ wxError }}</span>
            <button type="button" class="wechatMiniBtn" @click="createWxQr">
              {{ wxLabel("loginBar.wxRefresh", "刷新二维码") }}
            </button>
          </div>
        </div>
        <div class="wechatQrMeta">
          <p class="wechatStatus" aria-live="polite">{{ wxStatusText }}</p>
          <p
            v-if="
              wxState === 'approved' &&
              wxPanelProfile &&
              wxPanelProfile.phoneMasked
            "
            class="wechatPhone"
          >
            {{ wxPanelProfile.phoneMasked }}
          </p>
          <el-button
            v-if="wxState === 'approved'"
            class="wechatPrimaryBtn wechatPrimaryBtn--inline"
            type="primary"
            :loading="wxBusy"
            :disabled="wxBusy"
            @click="confirmWxExchange"
            >{{
              wxBusy
                ? wxLabel("loginBar.wxLoading", "处理中…")
                : wxLabel("loginBar.wxConfirmSubmit", "确认登录")
            }}</el-button
          >
          <p class="wechatHint">{{ wxQrHint }}</p>
          <a
            v-if="wxQrFallback && wxQrText"
            class="wechatFallbackLink"
            :href="wxQrText"
            target="_blank"
            rel="noopener"
            >{{ wxLabel("loginBar.wxOpenLink", "打开登录链接") }}</a
          >
        </div>
      </div>

      <!-- 移动端微信内：一键登录（首次登录在 wxAuth.html 绑手机号） -->
      <div v-else class="wechatMobileRow">
        <p class="wechatHint">{{ wxMobileHint }}</p>
        <el-button
          class="wechatPrimaryBtn"
          type="primary"
          :loading="wxBusy"
          :disabled="wxBusy || !wxEnabled || !wxCanWechatLogin"
          @click="startWxMobileLogin"
          >{{ wxLabel("loginBar.wxOneClick", "微信一键登录") }}</el-button
        >
        <label class="wechatAgreeRow">
          <input
            v-model="wxAgreementChecked"
            type="checkbox"
            class="wechatAgreeInput"
          />
          <span>
            {{ wxLabel("loginBar.wxAgreePrefix", "我已阅读并同意") }}
            <a
              class="wechatAgreementLink"
              :href="wxAgreementHref"
              target="_blank"
              rel="noopener"
              @click.stop
              >{{ wxLabel("loginBar.wxViewAgreement", "《用户协议》") }}</a
            >
          </span>
        </label>
      </div>

      <p v-if="wxError" class="wechatError" role="alert">{{ wxError }}</p>

      <!-- 微信面板底部：备用切换到验证码面板（顶部选项卡之外的次操作） -->
      <div class="wechatSwitchRow">
        <button
          type="button"
          class="wechatSwitchBtn"
          @click="switchLoginMode('sms')"
        >
          {{ wxLabel("loginBar.wxSwitchToSms", "使用验证码登录") }}
        </button>
      </div>
    </div>

    <div
      v-show="!wxEnabled || loginMode === 'sms'"
      id="smsLoginPanel"
      class="loginSmsPanel"
      role="tabpanel"
      :aria-labelledby="wxEnabled ? 'smsLoginTab' : null"
      :aria-label="wxLabel('codeLogin', '验证码登录')"
      @focusin="onSmsInteract"
    >
    <!-- 登录方式锚点：保留单一面板供外部逻辑读取 .nav-link.active / #numberLogin（始终隐藏，
         移除后验证码登录逻辑将失效，故不可删除） -->
    <ul class="nav nav-tabs loginModeTabs" id="pills-tab" role="tablist">
      <li class="nav-item" role="presentation">
        <a
          class="nav-link active"
          id="numberLogin-tab"
          data-toggle="pill"
          href="#numberLogin"
          role="tab"
          aria-controls="numberLogin"
          aria-selected="true"
          >{{ t("codeLogin") }}</a
        >
      </li>
    </ul>

    <div class="tab-content" id="pills-tabContent">
      <!-- ───────── 验证码登录 ───────── -->
      <div
        class="tab-pane fade show active"
        id="numberLogin"
        role="tabpanel"
        aria-labelledby="numberLogin-tab"
      >
        <div class="loginRegInput">
          <div class="fieldControl">
            <svg
              class="fieldIcon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"
              />
            </svg>
            <input
              id="loginPhone"
              class="mobileInput"
              type="text"
              :placeholder="t('phonePlaceholder')"
              :aria-label="t('phonePlaceholder')"
              aria-describedby="loginPhoneError"
              autocomplete="username"
              inputmode="email"
              maxlength="254"
              spellcheck="false"
              enterkeyhint="next"
              required
            />
          </div>
          <div class="text-danger" id="loginPhoneError" role="alert">
            {{ t("phoneErrorTips") }}
          </div>
        </div>

        <div class="loginRegInput integratedInput">
          <div class="fieldControl">
            <svg
              class="fieldIcon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
              />
            </svg>
            <input
              id="loginCode"
              class="numberInput"
              type="text"
              :placeholder="t('codePlaceholder')"
              :aria-label="t('codePlaceholder')"
              aria-describedby="loginCodeError"
              inputmode="numeric"
              autocomplete="one-time-code"
              autocapitalize="off"
              spellcheck="false"
              enterkeyhint="done"
              required
            />
            <el-button round type="primary" class="getCodeBtn">{{
              t("getCodeTips")
            }}</el-button>
            <label class="gettingCodetips" aria-live="polite"
              ><span class="countTimerSpan"></span>s
              {{ t("waitCodeTips") }}</label
            >
          </div>
          <div class="text-danger" id="loginCodeError" role="alert">
            {{ t("codeErrorTips") }}
          </div>
        </div>

        <p class="agreementArea">
          <span class="agreeCheck">
            <input
              id="loginAgree"
              v-model="agreementChecked"
              type="checkbox"
              class="agreeInput"
            />
            <label class="agreeLabel" for="loginAgree">{{ t("login.agree") }}</label>
          </span>
          <button type="button" class="btn btn-sm btn-link agreementLink">
            {{ t("agreementButton") }}
          </button>
          <span v-if="!agreementChecked" class="agreeHint"
            >{{ t("login.agreeHint") }}</span
          >
        </p>

        <div class="confirmBtnArea">
          <el-button
            type="success"
            round
            :loading="isLogining"
            :disabled="isLogining"
            class="confirmBtn"
            @click="onSmsConfirmClick"
          >
            {{ isIframe ? t("login.confirm") : t("confirmBtn") }}
          </el-button>
        </div>
      </div>
    </div>

    <!-- Google 邮箱登录：Google Identity Services 的 ID Token 由服务端验签 -->
    <div
      v-if="googleEnabled"
      class="googleLoginBlock"
      :class="{ 'is-busy': googleBusy }"
      @keydown.stop
    >
      <div class="googleDivider" aria-hidden="true">
        <span>{{ wxLabel("loginBar.googleOr", "或") }}</span>
      </div>
      <p class="googleTitle">
        {{ wxLabel("loginBar.googleTitle", "Google 邮箱自动登录") }}
      </p>
      <div class="googleButtonSlot">
        <div ref="googleButtonTarget" class="googleButtonTarget"></div>
        <span v-if="googleLoading" class="googleLoadingText">
          {{ wxLabel("loginBar.googleLoading", "正在加载 Google 登录…") }}
        </span>
      </div>
      <p class="googleHint">{{ googleHint }}</p>
      <p class="googleAgreement">
        <span>{{
          wxLabel("loginBar.googleAgreementPrefix", "继续即表示同意")
        }}</span>
        <a
          class="googleAgreementLink"
          :href="wxAgreementHref"
          target="_blank"
          rel="noopener"
          >{{ wxLabel("loginBar.googleAgreementLink", "《用户协议》") }}</a
        >
      </p>
      <p v-if="googleBusy" class="googleBusyText" aria-live="polite">
        {{ wxLabel("loginBar.googleBusy", "正在验证 Google 账号…") }}
      </p>
      <p v-if="googleError" class="googleError" role="alert">
        {{ googleError }}
      </p>
    </div>
    </div>
  </div>
</template>

<script>
export default {
  data() {
    return {
      isLogining: false,
      isIframe: window.parent !== window,
      agreementChecked: false,
      // 微信 / 验证码两个选项卡；默认微信，配置未就绪时短信面板仍可见
      loginMode: "wechat",
      loginModeTouched: false,
      // 当前语言：由父页面 creator.html 的 window.__APP_LANG__ / applangchange 驱动
      lang: window.__APP_LANG__ === "en" ? "en" : "zh",

      // ===== 微信登录（PC 扫码 / 移动端一键）=====
      wxConfigLoaded: false,
      wxEnabled: false,
      wxMode: "self",
      wxPcConfirm: true,
      // idle | creating | pending | scanned | needPhone | approved | expired | cancelled | error
      wxState: "idle",
      wxQrText: "",
      wxSid: "",
      wxPollToken: "",
      wxPollTimer: null,
      wxQrExpireTimer: null,
      wxPollErrors: 0,
      wxBusy: false,
      wxError: "",
      wxAgreementChecked: false,
      wxAgreementVersion: 1,
      wxIsWechat: false,
      wxIsMiniProgram: false,
      wxIsIframe: window.parent !== window,
      wxViewportWidth: 0,
      wxQrLibPromise: null,
      wxPanelProfile: {},
      wxQrFallback: false,

      // ===== Google 邮箱登录（Google Identity Services）=====
      googleConfigLoaded: false,
      googleEnabled: false,
      googleClientId: "",
      googleAutoSelect: true,
      googleHostedDomain: "",
      googleLoading: false,
      googleButtonReady: false,
      googleBusy: false,
      googleError: "",
      googlePrompted: false,
    };
  },
  computed: {
    wxIsCompact() {
      if (typeof WebTool !== "undefined" && WebTool.adjustSize) {
        if (WebTool.adjustSize([false, false, true])) return true;
      }
      if (
        this.wxIsWechat &&
        /mobile|android|iphone|ipad|ipod/i.test(navigator.userAgent || "")
      ) {
        return true;
      }
      return false;
    },
    // 是否走「扫码」形态：桌面端始终扫码；移动端仅在微信外才扫码
    // （微信内无法扫自己屏幕，走一键登录）。移动端非微信内出二维码，
    // 方便用备用手机扫码完成登录。
    wxShowQr() {
      return !this.wxIsCompact || !this.wxIsWechat;
    },
    wxCanWechatLogin() {
      return this.wxIsWechat && !this.wxIsMiniProgram && !this.wxIsIframe;
    },
    wxStatusText() {
      switch (this.wxState) {
        case "creating":
          return this.wxLabel("loginBar.wxLoading", "正在获取二维码…");
        case "pending":
          return this.wxLabel("loginBar.wxWaiting", "等待扫码…");
        case "scanned":
          return this.wxLabel(
            "loginBar.wxScanned",
            "已扫码，请在手机上确认"
          );
        case "needPhone":
          return this.wxLabel(
            "loginBar.wxPhoneOnPhone",
            "请在手机上完成手机号绑定"
          );
        case "approved":
          return this.wxLabel(
            "loginBar.wxApproved",
            "已确认，请点击下方完成登录"
          );
        case "expired":
          return this.wxLabel("loginBar.wxExpired", "二维码已过期");
        case "cancelled":
          return this.wxLabel("loginBar.wxCancelled", "登录已取消");
        default:
          return "";
      }
    },
    wxQrHint() {
      // 移动端非微信内：二维码在本机屏幕上，需要用另一台手机扫
      if (this.wxIsCompact) {
        return this.wxLabel(
          "loginBar.wxQrScanHintMobile",
          "请用另一台手机打开微信「扫一扫」，扫描后回到本页确认登录"
        );
      }
      return this.wxLabel(
        "loginBar.wxScanHint",
        "使用微信扫一扫，登录后自动跳转"
      );
    },
    wxMobileHint() {
      if (!this.wxEnabled) {
        return this.wxLabel("loginBar.wxDisabled", "微信登录暂未开放");
      }
      if (this.wxIsIframe) {
        return this.wxLabel(
          "loginBar.wxIframeHint",
          "当前嵌入环境不支持微信登录，请使用手机号验证码登录"
        );
      }
      if (this.wxIsMiniProgram) {
        return this.wxLabel(
          "loginBar.wxMiniProgramHint",
          "请在小程序内使用手机号登录，或使用验证码登录"
        );
      }
      if (!this.wxIsWechat) {
        return this.wxLabel(
          "loginBar.wxNotInWechat",
          "请在微信中打开本页，或使用手机号验证码登录"
        );
      }
      return this.wxLabel(
        "loginBar.wxMobileHint",
        "首次登录需绑定手机号，之后一键登录"
      );
    },
    googleHint() {
      if (this.googleHostedDomain) {
        return this.wxLabel(
          "loginBar.googleDomainHint",
          "仅支持 @{domain} 的 Google 邮箱"
        ).replace("{domain}", this.googleHostedDomain);
      }
      return this.wxLabel(
        "loginBar.googleHint",
        "使用已验证的 Google 邮箱登录；首次登录自动创建账号"
      );
    },
    wxAgreementHref() {
      return this.lang === "en"
        ? "/assets/agreement_en.md"
        : "/assets/agreement.md";
    },
  },
  watch: {
    loginMode() {
      this.$nextTick(() => this.applyGoogleDialogHeight());
    },
    googleEnabled() {
      this.$nextTick(() => this.applyGoogleDialogHeight());
    },
  },
  mounted() {
    window.addEventListener("applangchange", this.onLangChange);
    this.initWxLoginEnv();
    this.loadGoogleConfig();
  },
  beforeUnmount() {
    window.removeEventListener("applangchange", this.onLangChange);
    this.stopWxPolling();
    if (this.wxQrExpireTimer) {
      clearTimeout(this.wxQrExpireTimer);
      this.wxQrExpireTimer = null;
    }
    this.cancelWxQr();
    this.cancelGooglePrompt();
  },
  methods: {
    // 文案翻译：优先读取父页面 creator.html 注入的全局词表（单一数据源）
    t(key, vars) {
      const i18n = window.__I18N__ || {};
      const dict = i18n[this.lang] || i18n.zh || {};
      let str = dict[key] !== undefined ? dict[key] : key;
      if (vars) {
        Object.keys(vars).forEach((k) => {
          str = str.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
        });
      }
      return str;
    },
    onLangChange(e) {
      this.lang = e && e.detail && e.detail.lang === "en" ? "en" : "zh";
    },

    // ===== 微信登录（PC 扫码 / 移动端一键）=====
    // 登录弹窗可能由页面操作直接打开，此时 loginBar 不一定存在，
    // 所以 adapter、轮询、登录收尾都必须在本组件内自洽。
    wxLabel(key, zh) {
      const v = this.t(key);
      return v === key ? zh : v;
    },
    wxErrorText(d) {
      const code = (d && (d.code || (d.data && d.data.code))) || "";
      const map = {
        WX_DISABLED: ["loginBar.wxDisabled", "微信登录暂未开放"],
        WX_MODE_UNSUPPORTED: ["loginBar.wxDisabled", "微信登录暂未开放"],
        WX_STATE_INVALID: ["loginBar.wxExpiredState", "登录已过期，请重试"],
        WX_STATE_EXPIRED: ["loginBar.wxExpiredState", "登录已过期，请重试"],
        WX_STATE_USED: ["loginBar.wxExpiredState", "登录状态已使用，请重试"],
        WX_CODE_INVALID: ["loginBar.wxExpiredState", "微信授权已失效，请重试"],
        WX_QR_EXPIRED: ["loginBar.wxExpired", "二维码已过期"],
        WX_QR_CANCELLED: ["loginBar.wxCancelled", "登录已取消"],
        WX_QR_ALREADY_DONE: ["loginBar.wxAlreadyDone", "该二维码已完成登录"],
        WX_TOKEN_INVALID: ["loginBar.wxExpiredState", "登录已过期，请重试"],
        WX_PHONE_INVALID: ["loginBar.wxPhoneInvalid", "请输入正确的手机号"],
        WX_PHONE_MISMATCH: [
          "loginBar.wxCodeInvalid",
          "手机号与验证码不匹配，请重新获取验证码",
        ],
        WX_SMS_TOO_FREQUENT: [
          "loginBar.wxSmsTooFrequent",
          "验证码发送过于频繁，请稍后再试",
        ],
        WX_SMS_LIMIT: ["loginBar.wxSmsLimit", "今日验证码次数已达上限"],
        WX_SMS_INVALID: ["loginBar.wxCodeInvalid", "验证码不正确"],
        WX_SMS_EXPIRED: [
          "loginBar.wxCodeInvalid",
          "验证码已过期，请重新获取",
        ],
        WX_SMS_ATTEMPTS: [
          "loginBar.wxSmsAttempts",
          "验证码错误次数过多，请重新获取",
        ],
        WX_SMS_REQUIRED: ["loginBar.wxSmsRequired", "请先获取验证码"],
        WX_SMS_UNAVAILABLE: [
          "loginBar.wxSmsSendFailed",
          "短信服务暂不可用，请稍后重试",
        ],
        WX_SMS_SEND_FAILED: [
          "loginBar.wxSmsSendFailed",
          "验证码发送失败，请稍后重试",
        ],
        WX_PHONE_BOUND_OTHER: [
          "loginBar.wxPhoneBoundOther",
          "该手机号已绑定其他微信，请联系客服",
        ],
        WX_WECHAT_BOUND_OTHER: [
          "loginBar.wxWechatBoundOther",
          "该微信已绑定其他手机号，请联系客服",
        ],
        WX_AGREEMENT_REQUIRED: [
          "loginBar.wxAgreeRequired",
          "请先勾选同意《用户协议》",
        ],
        WX_RATE_LIMIT: [
          "loginBar.wxSmsTooFrequent",
          "请求过于频繁，请稍后再试",
        ],
        WX_SERVER_ERROR: [
          "loginBar.wxNetwork",
          "服务暂时不可用，请稍后重试",
        ],
        WX_WECHAT_API_ERROR: [
          "loginBar.wxNetwork",
          "微信服务暂时不可用，请稍后重试",
        ],
        WX_ORIGIN_INVALID: ["loginBar.wxNetwork", "请求来源不合法"],
        WX_RETURN_INVALID: ["loginBar.wxNetwork", "回跳地址不合法"],
        WX_PARAM_INVALID: ["loginBar.wxGenericError", "登录参数不完整，请重试"],
        WX_ACCOUNT_NOT_FOUND: [
          "loginBar.wxGenericError",
          "账号不存在，请重新扫码",
        ],
      };
      const hit = map[code];
      if (hit) return this.wxLabel(hit[0], hit[1]);
      return (
        (d && (d.message || d.msg)) ||
        this.wxLabel("loginBar.wxGenericError", "登录失败，请稍后重试")
      );
    },
    // ===== Google 邮箱登录（Google Identity Services / Google One Tap）=====
    googleErrorText(d) {
      const code = (d && (d.code || (d.data && d.data.code))) || "";
      const map = {
        GOOGLE_DISABLED: [
          "loginBar.googleDisabled",
          "Google 登录暂未开放",
        ],
        GOOGLE_TOKEN_INVALID: [
          "loginBar.googleTokenInvalid",
          "Google 登录凭证无效，请重新登录",
        ],
        GOOGLE_TOKEN_EXPIRED: [
          "loginBar.googleTokenExpired",
          "Google 登录已过期，请点击按钮重试",
        ],
        GOOGLE_EMAIL_UNVERIFIED: [
          "loginBar.googleEmailUnverified",
          "该 Google 邮箱尚未验证，无法登录",
        ],
        GOOGLE_DOMAIN_NOT_ALLOWED: [
          "loginBar.googleDomainNotAllowed",
          "该 Google 邮箱不在允许的域名内",
        ],
        GOOGLE_RATE_LIMIT: [
          "loginBar.googleRateLimit",
          "请求过于频繁，请稍后再试",
        ],
        GOOGLE_CERTS_ERROR: [
          "loginBar.googleCertsError",
          "Google 登录验证服务暂时不可用，请稍后重试",
        ],
        GOOGLE_NETWORK: [
          "loginBar.googleNetwork",
          "网络异常，请稍后重试",
        ],
        GOOGLE_SERVER_ERROR: [
          "loginBar.googleServerError",
          "登录失败，请稍后重试",
        ],
      };
      const hit = map[code];
      if (hit) return this.wxLabel(hit[0], hit[1]);
      return (
        (d && (d.message || d.msg)) ||
        this.wxLabel("loginBar.googleError", "Google 登录失败，请稍后重试")
      );
    },
    loadGoogleConfig() {
      if (this.googleConfigLoaded) return;
      this.googleConfigLoaded = true;
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.googleLoginConfig;
      if (typeof fn !== "function") {
        this.googleEnabled = false;
        return;
      }
      fn(
        {},
        (d) => {
          if (this.$el && this.$el.isConnected === false) return;
          if (
            !d ||
            d.ret !== 0 ||
            !d.data ||
            !d.data.enabled ||
            !d.data.clientId ||
            // 服务端未下发 uiEnabled（老版本后端）或显式关闭时都隐藏整个
            // Google 区块；隐藏后不加载 GSI，也不会触发 One Tap 自动登录。
            d.data.uiEnabled !== true
          ) {
            this.googleEnabled = false;
            return;
          }
          this.googleEnabled = true;
          this.googleClientId = String(d.data.clientId);
          this.googleAutoSelect = d.data.autoSelect !== false;
          this.googleHostedDomain = String(d.data.hostedDomain || "");
          this.applyGoogleDialogHeight();
          this.googleLoading = true;
          this.googleError = "";
          this.loadGoogleScript()
            .then(() => {
              if (this.$el && this.$el.isConnected === false) return;
              this.setupGoogleIdentity();
            })
            .catch(() => {
              this._googleScriptPromise = null;
              this.googleLoading = false;
              this.googleButtonReady = false;
              this.googleError = this.wxLabel(
                "loginBar.googleScriptError",
                "Google 登录加载失败，请检查网络后重试"
              );
            });
        },
        null,
        () => {
          this.googleEnabled = false;
        }
      );
    },
    applyGoogleDialogHeight() {
      // 登录弹窗默认 maxHeight 400px（只有微信 / 验证码面板时正好）。
      // Google 区块只在「验证码」面板里多出约 140px：切到验证码时把默认 400px
      // 的外层弹窗放宽到 560px，切回微信 / 未启用 Google 时恢复 400px，
      // 避免微信扫码界面底部留出大片空白。
      try {
        const expand = !!(this.googleEnabled && this.loginMode === "sms");
        const targets = [];
        let node = this.$el;
        for (let i = 0; node && i < 20; i++, node = node.parentElement) {
          targets.push(node);
        }
        const mask =
          this.$el.closest &&
          (this.$el.closest(".cardItemMask") ||
            this.$el.closest(".CardItem_mask"));
        if (mask && mask.querySelectorAll) {
          targets.push.apply(targets, mask.querySelectorAll("*"));
        }
        for (let j = 0; j < targets.length; j++) {
          const el = targets[j];
          if (!el || !el.style) continue;
          if (expand && el.style.maxHeight === "400px") {
            el.style.maxHeight = "560px";
          } else if (!expand && el.style.maxHeight === "560px") {
            el.style.maxHeight = "400px";
          }
        }
      } catch (e) { }
    },
    loadGoogleScript() {
      if (
        window.google &&
        window.google.accounts &&
        window.google.accounts.id
      ) {
        return Promise.resolve();
      }
      if (this._googleScriptPromise) return this._googleScriptPromise;
      this._googleScriptPromise = new Promise((resolve, reject) => {
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          clearInterval(poll);
          if (ok) resolve();
          else reject(new Error("google gsi unavailable"));
        };
        const check = () => {
          if (
            window.google &&
            window.google.accounts &&
            window.google.accounts.id
          ) {
            finish(true);
          }
        };
        const poll = setInterval(check, 150);
        check();
        let script = document.getElementById("google-gsi-client");
        if (!script) {
          script = document.createElement("script");
          script.id = "google-gsi-client";
          script.src = "https://accounts.google.com/gsi/client";
          script.async = true;
          script.defer = true;
          script.onload = check;
          script.onerror = () => finish(false);
          document.head.appendChild(script);
        }
        // 已有脚本仍在加载、或者被网络 / 插件拦截时，避免一直等待。
        setTimeout(() => finish(false), 15000);
      });
      return this._googleScriptPromise;
    },
    setupGoogleIdentity() {
      const google = window.google;
      if (!google || !google.accounts || !google.accounts.id) {
        this.googleLoading = false;
        this.googleError = this.wxLabel(
          "loginBar.googleUnavailable",
          "Google 登录暂不可用"
        );
        return;
      }
      try {
        google.accounts.id.initialize({
          client_id: this.googleClientId,
          callback: (response) => this.handleGoogleCredential(response),
          auto_select: this.googleAutoSelect === true,
          cancel_on_tap_outside: true,
          ux_mode: "popup",
          context: "signin",
          itp_support: true,
        });
        this.googleLoading = false;
        this.googleButtonReady = true;
        this.$nextTick(() => {
          this.renderGoogleButton();
          // Google One Tap：仅在开启 autoSelect 时自动提示 / 自动登录；
          // 关闭时只保留 Google 官方登录按钮，不主动弹 One Tap。
          if (this.googleAutoSelect) this.promptGoogleOnce();
        });
      } catch (e) {
        this.googleLoading = false;
        this.googleButtonReady = false;
        this.googleError = this.wxLabel(
          "loginBar.googleUnavailable",
          "Google 登录暂不可用"
        );
      }
    },
    renderGoogleButton() {
      const target = this.$refs.googleButtonTarget;
      const google = window.google;
      if (
        !target ||
        !google ||
        !google.accounts ||
        !google.accounts.id ||
        typeof google.accounts.id.renderButton !== "function"
      ) {
        return;
      }
      try {
        target.innerHTML = "";
        // googleButtonTarget 自身宽度随内容（初始为 0），应按 .googleButtonSlot 的
        // 可用宽度计算，否则窄屏会退回 280px 造成横向溢出。
        const slot = target.parentElement;
        const available =
          (slot && slot.clientWidth) || target.clientWidth || 280;
        const width = Math.max(200, Math.min(300, Math.round(available)));
        google.accounts.id.renderButton(target, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "signin_with",
          shape: "rectangular",
          logo_alignment: "left",
          width: width,
        });
      } catch (e) { }
    },
    promptGoogleOnce() {
      if (this.googlePrompted) return;
      this.googlePrompted = true;
      const google = window.google;
      if (
        !google ||
        !google.accounts ||
        !google.accounts.id ||
        typeof google.accounts.id.prompt !== "function"
      ) {
        return;
      }
      try {
        google.accounts.id.prompt();
      } catch (e) { }
    },
    handleGoogleCredential(response) {
      if (this.googleBusy) return;
      const credential = response && response.credential;
      if (!credential) {
        this.googleError = this.wxLabel(
          "loginBar.googleError",
          "Google 登录失败，请稍后重试"
        );
        return;
      }
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.googleLogin;
      if (typeof fn !== "function") {
        this.googleError = this.wxLabel(
          "loginBar.googleUnavailable",
          "Google 登录暂不可用"
        );
        return;
      }
      this.googleBusy = true;
      this.googleError = "";
      const meta = this.readWxDocMeta();
      fn(
        {
          credential: credential,
          agreed: true,
          lang: this.lang,
          rootAccount: meta.rootAccount,
          root: meta.root,
          documentId: meta.documentId,
        },
        (d) => {
          this.googleBusy = false;
          if (d && d.ret === 0 && d.data && d.data.login) {
            this.applyWxLogin(d.data.login);
          } else {
            this.googleError = this.googleErrorText(d);
          }
        },
        null,
        () => {
          this.googleBusy = false;
          this.googleError = this.wxLabel(
            "loginBar.googleNetwork",
            "网络异常，请稍后重试"
          );
        }
      );
    },
    cancelGooglePrompt() {
      try {
        const google = window.google;
        if (
          google &&
          google.accounts &&
          google.accounts.id &&
          typeof google.accounts.id.cancel === "function"
        ) {
          google.accounts.id.cancel();
        }
      } catch (e) { }
    },
    onSmsConfirmClick() {
      // 兜底：短信登录成功后，无论 openLoginDialog 传入的是 body 还是 card，
      // 都确保登录弹窗被关闭。验证码错误时这些存储不会变化，因此不会误关。
      const snapshot = () => {
        try {
          return ["transweb-token", "account", "folderName", "logined"]
            .map((key) => localStorage.getItem(key) || "")
            .join("\u0001");
        } catch (e) {
          return "";
        }
      };
      const before = snapshot();
      const checkClosed = () => {
        if (snapshot() !== before) {
          this.closeLoginDialog();
        }
      };
      setTimeout(checkClosed, 1000);
      setTimeout(checkClosed, 2500);
    },
    switchLoginMode(mode) {
      if (mode !== "wechat" && mode !== "sms") return;
      if (mode === "wechat" && !this.wxEnabled) return;
      this.loginModeTouched = true;
      this.loginMode = mode;
      if (mode === "sms") {
        this.stopWxPolling();
        if (this.wxQrExpireTimer) {
          clearTimeout(this.wxQrExpireTimer);
          this.wxQrExpireTimer = null;
        }
        this.cancelWxQr();
        this.wxState = "idle";
        this.wxError = "";
        this.wxQrText = "";
        this.wxPanelProfile = {};
        this.wxQrFallback = false;
        this.$nextTick(() => {
          if (this.googleButtonReady) this.renderGoogleButton();
        });
        return;
      }
      if (this.wxShowQr && !this.wxSid && this.wxState !== "creating") {
        this.createWxQr();
      }
    },
    onSmsInteract() {
      // 用户在配置返回前已经开始操作短信面板，不要自动切回微信。
      this.loginModeTouched = true;
      if (this.loginMode !== "sms") {
        this.switchLoginMode("sms");
      }
    },
    initWxLoginEnv() {
      this.wxViewportWidth =
        window.innerWidth || document.documentElement.clientWidth || 0;
      const ua = navigator.userAgent || "";
      this.wxIsWechat = /micromessenger/i.test(ua);
      this.wxIsMiniProgram =
        window.__wxjs_environment === "miniprogram" ||
        /miniProgram/i.test(ua);
      this.wxIsIframe = window.parent !== window;
      try {
        this.wxAgreementChecked =
          localStorage.getItem("wxAgreementVersion") ===
          String(this.wxAgreementVersion);
      } catch (e) { }
      this.initWxAdapter();
      this.loadWxConfig();
    },
    initWxAdapter() {
      if (!window.webCpu || typeof webCpu.initAdapter !== "function") return;
      const adapter = webCpu.adapter || {};
      const cfg = {};
      if (typeof adapter.wxLoginConfig !== "function") {
        cfg.wxLoginConfig = {
          url: "/wxLogin/wxLoginConfig",
          method: "get",
          dataType: "json",
        };
        cfg.wxQrCreate = {
          url: "/wxLogin/wxQrCreate",
          method: "post",
          dataType: "json",
        };
        cfg.wxQrPoll = {
          url: "/wxLogin/wxQrPoll",
          method: "get",
          dataType: "json",
        };
        cfg.wxQrCancel = {
          url: "/wxLogin/wxQrCancel",
          method: "post",
          dataType: "json",
        };
        cfg.wxQrExchange = {
          url: "/wxLogin/wxQrExchange",
          method: "post",
          dataType: "json",
        };
        cfg.wxAuthUrl = {
          url: "/wxLogin/wxAuthUrl",
          method: "post",
          dataType: "json",
        };
      }
      if (typeof adapter.googleLoginConfig !== "function") {
        cfg.googleLoginConfig = {
          url: "/googleLogin/googleLoginConfig",
          method: "get",
          dataType: "json",
        };
      }
      if (typeof adapter.googleLogin !== "function") {
        cfg.googleLogin = {
          url: "/googleLogin/googleLogin",
          method: "post",
          dataType: "json",
        };
      }
      // 页面没有渲染 loginBar 时，短信兜底所需的 adapter 也可能不存在。
      if (typeof adapter.login !== "function") {
        cfg.login = { url: "/user/check", method: "get", dataType: "json" };
      }
      if (typeof adapter.sendSMS !== "function") {
        cfg.sendSMS = {
          url: "/user/sendSMS",
          method: "get",
          dataType: "json",
        };
      }
      if (Object.keys(cfg).length) {
        webCpu.initAdapter(cfg);
      }
    },
    loadWxConfig() {
      if (this.wxConfigLoaded) return;
      this.wxConfigLoaded = true;
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.wxLoginConfig;
      if (typeof fn !== "function") {
        this.wxEnabled = false;
        return;
      }
      fn(
        {},
        (d) => {
          if (d && d.ret === 0 && d.data && d.data.enabled) {
            this.wxEnabled = true;
            this.wxMode = d.data.mode || "self";
            this.wxPcConfirm = d.data.pcConfirm !== false;
            if (!this.loginModeTouched) {
              this.loginMode = "wechat";
            }
            this.$nextTick(() => {
              if (
                this.$el &&
                this.$el.isConnected !== false &&
                this.wxEnabled &&
                this.loginMode === "wechat" &&
                this.wxShowQr
              ) {
                this.createWxQr();
              }
            });
          } else {
            this.wxEnabled = false;
            this.loginMode = "sms";
          }
        },
        null,
        () => {
          this.wxEnabled = false;
          this.loginMode = "sms";
        }
      );
    },
    readWxDocMeta() {
      let meta = {};
      try {
        meta = JSON.parse(sessionStorage.currentDocumentMeta || "{}") || {};
      } catch (e) {
        meta = {};
      }
      return {
        rootAccount: meta.rootAccount || "",
        root: meta.root || "",
        documentId: meta.documentId || "",
      };
    },
    wxReturnUrl() {
      try {
        const url = new URL(location.href);
        ["code", "state", "wxlogin", "wxscan", "mock"].forEach((k) => {
          url.searchParams.delete(k);
        });
        return url.toString();
      } catch (e) {
        return String(location.href || "").split("#")[0];
      }
    },
    startWxQrExpiry(seconds) {
      if (this.wxQrExpireTimer) {
        clearTimeout(this.wxQrExpireTimer);
        this.wxQrExpireTimer = null;
      }
      const ms = Math.max(30, Number(seconds) || 600) * 1000;
      this.wxQrExpireTimer = setTimeout(() => {
        if (this.$el && this.$el.isConnected === false) return;
        if (this.loginMode !== "wechat") return;
        if (
          ["pending", "scanned", "needPhone", "creating"].indexOf(
            this.wxState
          ) !== -1
        ) {
          this.stopWxPolling();
          this.wxState = "expired";
        }
      }, ms);
    },
    createWxQr() {
      if (!this.wxEnabled || !this.wxShowQr) return;
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.wxQrCreate;
      if (typeof fn !== "function") {
        this.wxState = "error";
        this.wxError = this.wxLabel(
          "loginBar.wxGenericError",
          "登录服务未就绪，请刷新页面重试"
        );
        return;
      }
      this.stopWxPolling();
      if (this.wxQrExpireTimer) {
        clearTimeout(this.wxQrExpireTimer);
        this.wxQrExpireTimer = null;
      }
      this.cancelWxQr();
      this.wxState = "creating";
      this.wxError = "";
      this.wxQrText = "";
      this.wxQrFallback = false;
      this.wxPanelProfile = {};
      const meta = this.readWxDocMeta();
      fn(
        {
          rootAccount: meta.rootAccount,
          root: meta.root,
          documentId: meta.documentId,
        },
        (d) => {
          if (this.$el && this.$el.isConnected === false) return;
          if (this.loginMode !== "wechat") {
            // 用户已切到验证码面板：丢弃/取消这次迟到的二维码会话
            if (d && d.data && d.data.sid && d.data.pollToken) {
              this.wxSid = d.data.sid;
              this.wxPollToken = d.data.pollToken;
              this.cancelWxQr();
            }
            return;
          }
          if (
            !d ||
            d.ret !== 0 ||
            !d.data ||
            !d.data.sid ||
            !d.data.qrText
          ) {
            this.wxState = "error";
            this.wxError = this.wxErrorText(d);
            return;
          }
          this.wxSid = d.data.sid;
          this.wxPollToken = d.data.pollToken;
          this.wxQrText = d.data.qrText;
          this.wxPcConfirm = d.data.pcConfirm !== false;
          this.wxState = "pending";
          this.$nextTick(() => {
            this.renderWxQr();
          });
          this.startWxPolling();
          this.startWxQrExpiry(d.data.expiresIn);
        },
        null,
        () => {
          if (this.$el && this.$el.isConnected === false) return;
          this.wxState = "error";
          this.wxError = this.wxLabel(
            "loginBar.wxNetwork",
            "网络异常，请稍后重试"
          );
        }
      );
    },
    loadWxQrLib() {
      if (window.QRCodeStyling) {
        return Promise.resolve(window.QRCodeStyling);
      }
      if (this.wxQrLibPromise) return this.wxQrLibPromise;
      this.wxQrLibPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const prefix = String(
          (window.webCpu && webCpu.documentPrefix) || ""
        ).replace(/\/+$/, "");
        script.src = prefix + "/common/qr-code-styling.js";
        script.async = true;
        script.onload = () => {
          if (window.QRCodeStyling) resolve(window.QRCodeStyling);
          else reject(new Error("QRCodeStyling not found"));
        };
        script.onerror = () => reject(new Error("QR lib load failed"));
        document.head.appendChild(script);
      });
      return this.wxQrLibPromise;
    },
    renderWxQr() {
      const target = this.$refs.wxQrTarget;
      if (!target || !this.wxQrText) return;
      target.innerHTML = "";
      this.loadWxQrLib()
        .then((QRCodeStyling) => {
          if (!QRCodeStyling || !this.wxQrText) {
            this.wxQrFallback = true;
            return;
          }
          try {
            const qr = new QRCodeStyling({
              width: 180,
              height: 180,
              type: "svg",
              data: this.wxQrText,
              margin: 0,
              qrOptions: { errorCorrectionLevel: "M" },
              dotsOptions: { color: "#191817", type: "square" },
              backgroundOptions: { color: "#fcfaf3" },
              cornersSquareOptions: { color: "#191817", type: "square" },
              cornersDotOptions: { color: "#c33a1e", type: "square" },
            });
            qr.append(target);
          } catch (e) {
            this.wxQrFallback = true;
            this.wxError = this.wxLabel(
              "loginBar.wxQrLoadFailed",
              "二维码加载失败，请刷新重试"
            );
          }
        })
        .catch(() => {
          this.wxQrLibPromise = null;
          this.wxQrFallback = true;
          this.wxError = this.wxLabel(
            "loginBar.wxQrLoadFailed",
            "二维码加载失败，请刷新重试"
          );
        });
    },
    startWxPolling() {
      this.stopWxPolling();
      this.wxPollErrors = 0;
      this.scheduleWxPoll(1200);
    },
    scheduleWxPoll(delay) {
      if (this.wxPollTimer) clearTimeout(this.wxPollTimer);
      this.wxPollTimer = setTimeout(() => {
        this.pollWxQr();
      }, delay || 2000);
    },
    stopWxPolling() {
      if (this.wxPollTimer) {
        clearTimeout(this.wxPollTimer);
        this.wxPollTimer = null;
      }
    },
    pollWxQr() {
      if (!this.$el || this.$el.isConnected === false) {
        this.stopWxPolling();
        this.cancelWxQr();
        return;
      }
      if (this.loginMode !== "wechat") {
        this.stopWxPolling();
        this.cancelWxQr();
        return;
      }
      if (!this.wxSid || !this.wxPollToken) return;
      if (
        ["approved", "expired", "cancelled", "error", "idle"].indexOf(
          this.wxState
        ) !== -1
      ) {
        return;
      }
      if (document.hidden) {
        this.scheduleWxPoll(4000);
        return;
      }
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.wxQrPoll;
      if (typeof fn !== "function") return;
      fn(
        { sid: this.wxSid, pollToken: this.wxPollToken, _t: Date.now() },
        (d) => {
          if (!d || d.ret !== 0 || !d.data) {
            const code = (d && d.code) || "";
            if (code === "WX_QR_EXPIRED") {
              this.stopWxPolling();
              this.wxState = "expired";
              return;
            }
            this.wxPollErrors += 1;
            if (this.wxPollErrors >= 5) {
              this.stopWxPolling();
              this.wxState = "error";
              this.wxError = this.wxErrorText(d);
            } else {
              this.scheduleWxPoll(3000);
            }
            return;
          }
          this.wxPollErrors = 0;
          const status = d.data.status;
          if (status === "approved") {
            this.stopWxPolling();
            this.wxState = "approved";
            this.wxPanelProfile = d.data.profile || {};
            if (this.wxPcConfirm === false) {
              this.confirmWxExchange();
            }
            return;
          }
          if (status === "expired") {
            this.stopWxPolling();
            this.wxState = "expired";
            return;
          }
          if (status === "cancelled") {
            this.stopWxPolling();
            this.wxState = "cancelled";
            return;
          }
          if (status === "scanned" || status === "needPhone") {
            this.wxState = status;
            this.wxPanelProfile = d.data.profile || {};
            this.scheduleWxPoll(2000);
            return;
          }
          this.wxState = "pending";
          this.scheduleWxPoll(2000);
        },
        null,
        () => {
          this.wxPollErrors += 1;
          if (this.wxPollErrors >= 5) {
            this.stopWxPolling();
            this.wxState = "error";
            this.wxError = this.wxLabel(
              "loginBar.wxNetwork",
              "网络异常，请稍后重试"
            );
          } else {
            this.scheduleWxPoll(3000);
          }
        }
      );
    },
    cancelWxQr() {
      const sid = this.wxSid;
      const pollToken = this.wxPollToken;
      this.wxSid = "";
      this.wxPollToken = "";
      if (!sid || !pollToken) return;
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.wxQrCancel;
      if (typeof fn !== "function") return;
      try {
        fn({ sid, pollToken }, () => { }, null, () => { });
      } catch (e) { }
    },
    confirmWxExchange() {
      if (this.wxBusy || !this.wxSid || !this.wxPollToken) return;
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.wxQrExchange;
      if (typeof fn !== "function") {
        this.wxError = this.wxLabel(
          "loginBar.wxGenericError",
          "登录服务未就绪，请刷新页面重试"
        );
        return;
      }
      this.wxBusy = true;
      this.wxError = "";
      fn(
        { sid: this.wxSid, pollToken: this.wxPollToken },
        (d) => {
          this.wxBusy = false;
          if (d && d.ret === 0 && d.data && d.data.login) {
            this.applyWxLogin(d.data.login);
          } else {
            this.wxState = "error";
            this.wxError = this.wxErrorText(d);
          }
        },
        null,
        () => {
          this.wxBusy = false;
          this.wxState = "error";
          this.wxError = this.wxLabel(
            "loginBar.wxNetwork",
            "网络异常，请稍后重试"
          );
        }
      );
    },
    startWxMobileLogin() {
      if (this.wxBusy) return;
      if (!this.wxEnabled) {
        this.wxError = this.wxLabel(
          "loginBar.wxDisabled",
          "微信登录暂未开放"
        );
        return;
      }
      if (!this.wxCanWechatLogin) {
        this.wxError = this.wxMobileHint;
        return;
      }
      if (!this.wxAgreementChecked) {
        this.wxError = this.wxLabel(
          "loginBar.wxAgreeRequired",
          "请先勾选同意《用户协议》"
        );
        return;
      }
      const adapter = window.webCpu && webCpu.adapter;
      const fn = adapter && adapter.wxAuthUrl;
      if (typeof fn !== "function") {
        this.wxError = this.wxLabel(
          "loginBar.wxGenericError",
          "登录服务未就绪，请刷新页面重试"
        );
        return;
      }
      this.wxBusy = true;
      this.wxError = "";
      try {
        localStorage.setItem(
          "wxAgreementVersion",
          String(this.wxAgreementVersion)
        );
      } catch (e) { }
      const returnUrl = this.wxReturnUrl();
      try {
        sessionStorage.setItem("wxLoginReturnUrl", returnUrl);
      } catch (e) { }
      const meta = this.readWxDocMeta();
      fn(
        {
          kind: "mobile",
          returnUrl: returnUrl,
          agreed: true,
          rootAccount: meta.rootAccount,
          root: meta.root,
          documentId: meta.documentId,
        },
        (d) => {
          if (d && d.ret === 0 && d.data && d.data.authUrl) {
            window.location.href = d.data.authUrl;
            return;
          }
          this.wxBusy = false;
          this.wxError = this.wxErrorText(d);
        },
        null,
        () => {
          this.wxBusy = false;
          this.wxError = this.wxLabel(
            "loginBar.wxNetwork",
            "网络异常，请稍后重试"
          );
        }
      );
    },
    applyWxLogin(data) {
      if (!data || !data.token) {
        this.wxState = "error";
        this.wxError = this.wxLabel(
          "loginBar.wxGenericError",
          "登录失败，请稍后重试"
        );
        return;
      }
      this.wxBusy = false;
      try {
        if (window.webCpu) webCpu.transwebToken = data.token;
        if (window.webCpu && webCpu.saveUserInfoToStorage) {
          webCpu.saveUserInfoToStorage(data);
        }
        localStorage.setItem("transweb-token", data.token);
        localStorage.logined = "true";
        if (data.folderName) localStorage.folderName = data.folderName;
        localStorage.account = data.account || "";
        localStorage.setItem(
          "userName",
          data["name_" + this.lang] || data.name || ""
        );
      } catch (e) { }

      const cb = this._parent && this._parent.loginSuccessCallback;
      const card =
        window.webCpu && webCpu.cards ? webCpu.cards.loginRegItem : null;
      const hasUi = !!(
        card &&
        card.task &&
        card.task.vueItem &&
        card.task.vueItem.$el &&
        card.task.vueItem.$el.isConnected !== false
      );

      this.closeLoginDialog();

      if (hasUi && typeof card.updateLoginStatus === "function") {
        try {
          card.updateLoginStatus(data);
        } catch (e) { }
      }
      if (hasUi && window.webCpu && typeof webCpu.fresh === "function") {
        try {
          webCpu.fresh(card);
        } catch (e) { }
      }
      if (typeof cb === "function") {
        try {
          cb(data);
        } catch (e) { }
      } else if (!hasUi) {
        // 页面没有渲染登录条，也没有调用方回调：刷新页面让业务重新初始化。
        setTimeout(() => {
          try {
            location.reload();
          } catch (e) { }
        }, 300);
      }

      if (typeof this.$message === "function") {
        this.$message({
          type: "success",
          message: this.wxLabel("loginBar.wxSuccess", "登录成功"),
        });
      }
      try {
        if (window.webCpu && webCpu.mitt) {
          webCpu.mitt.emit("wxLoginSuccess", data);
          webCpu.mitt.emit("loginSuccess", data);
        }
      } catch (e) { }
    },
    closeLoginDialog() {
      this.stopWxPolling();
      this.cancelGooglePrompt();
      if (this.wxQrExpireTimer) {
        clearTimeout(this.wxQrExpireTimer);
        this.wxQrExpireTimer = null;
      }
      this.cancelWxQr();
      let bodyMask = null;
      let cardMask = null;
      try {
        if (this.$el && this.$el.closest) {
          // renderCardDialog(document.body) → .cardItemMask
          // renderCardDialog(card) → 卡片内部的 .CardItem_mask
          bodyMask = this.$el.closest(".cardItemMask");
          cardMask = this.$el.closest(".CardItem_mask");
        }
      } catch (e) {
        bodyMask = null;
        cardMask = null;
      }
      if (bodyMask && bodyMask.parentNode) {
        bodyMask.parentNode.removeChild(bodyMask);
        return;
      }
      if (cardMask) {
        // 卡片内部遮罩不能 remove（下次 switchMask 还要复用），隐藏并清空即可。
        cardMask.style.display = "none";
        cardMask.innerHTML = "";
        return;
      }
      if (window.webCpu && webCpu.CardItem) {
        try {
          webCpu.CardItem.dismissMask(document.body);
        } catch (e) { }
      }
    },
  },
};
</script>

<style scoped>
/* ==========================================================================
   GOV.UK 服务设计规范（GDS）登录面板
   - 19px 正文、44px 表单控件、黄色键盘焦点
   - 单层描边：输入框、按钮、复选框各只保留一道边框，聚焦时只叠加焦点环，
     不再用内阴影把描边加粗成双层
   - 样式边界：所有规则以 :where(.loginRegItemArea) 收敛，且不增加选择器权重；
     动画名统一加 loginDialog 前缀，避免污染页面其他组件
   - 错误提示始终位于输入框下方，不参与输入框内部布局
   ========================================================================== */
.loginRegItemArea {
  --gds-black: #0b0c0c;
  --gds-blue: #1d70b8;
  --gds-green: #00703c;
  --gds-green-hover: #005a30;
  --gds-green-shadow: #002d18;
  --gds-red: #d4351c;
  --gds-yellow: #ffdd00;
  --gds-grey: #f3f2f1;
  --gds-border: #b1b4b6;
  --gds-secondary: #505a5f;
  --gds-font: "GDS Transport", Arial, "Noto Sans SC", "Source Han Sans SC",
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --gds-ease: cubic-bezier(0.2, 0.7, 0.2, 1);

  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 100%;
  padding: 24px 24px 20px;
  background: #ffffff;
  color: var(--gds-black);
  font-family: var(--gds-font);
  font-size: 1.1875rem;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;

  --el-color-primary: var(--gds-green);
  --el-color-primary-light-3: var(--gds-green-hover);
  --el-color-primary-dark-2: var(--gds-green-shadow);
  --el-border-radius-base: 0;
  --el-border-color: var(--gds-border);
  --el-text-color-primary: var(--gds-black);
  --el-font-size-base: 1.1875rem;
  --el-component-size: 44px;
}

.loginRegItemArea,
.loginRegItemArea *,
.loginRegItemArea *::before,
.loginRegItemArea *::after {
  box-sizing: border-box;
}

.loginRegItemArea::-webkit-scrollbar {
  width: 4px;
}

.loginRegItemArea::-webkit-scrollbar-thumb {
  background: var(--gds-border);
}

.loginRegItemArea::-webkit-scrollbar-track {
  background: transparent;
}

/* ==========================================================================
   标题
   ========================================================================== */
:where(.loginRegItemArea) .loginHeader {
  display: flex;
  flex: none;
  align-items: center;
  width: 100%;
  max-width: 480px;
  margin: 0 0 18px;
}

/* 宽屏对话框中把表单限制在更易读的宽度内 */
.loginRegItemArea .tab-content {
  flex: none;
  width: 100%;
  max-width: 480px;
}

:where(.loginRegItemArea) .loginTitle {
  display: block;
  width: 100%;
  margin: 0;
  color: var(--gds-black) !important;
  font-family: var(--gds-font);
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0;
  white-space: normal;
}

/* 登录方式锚点：保留单一面板供外部逻辑读取 .nav-link.active / #numberLogin */
:where(.loginRegItemArea) .loginModeTabs {
  display: none !important;
}

/* ==========================================================================
   面板显隐
   ========================================================================== */
.loginRegItemArea .tab-pane {
  display: none;
}

.loginRegItemArea .tab-pane.show.active {
  display: block;
  animation: loginDialogPaneIn 0.35s var(--gds-ease);
}

@keyframes loginDialogPaneIn {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* ==========================================================================
   输入框：外层只负责纵向排列，描边与焦点统一交给 .fieldControl
   ========================================================================== */
:where(.loginRegItemArea) .loginRegInput {
  position: relative;
  width: 100%;
  margin: 0;
  padding: 0;
}

:where(.loginRegItemArea) .loginRegInput + .loginRegInput {
  margin-top: 14px;
}

:where(.loginRegItemArea) .fieldControl {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: 44px;
  padding: 0;
  background: #ffffff;
  border: 1px solid var(--gds-black);
  transition: border-color 0.2s ease;
}

/* 聚焦只保留一道黄色焦点环，取消原先叠加的内描边 */
:where(.loginRegItemArea) .fieldControl:focus-within {
  outline: 3px solid var(--gds-yellow);
  outline-offset: 0;
}

/* 错误态只改描边颜色，不再额外叠一层内阴影 */
:where(.loginRegItemArea) .loginRegInput.is-invalid-field .fieldControl {
  border-color: var(--gds-red) !important;
}

:where(.loginRegItemArea) .loginRegInput.is-invalid-field .fieldControl:focus-within {
  border-color: var(--gds-red) !important;
}

/* 输入框内嵌图标 */
:where(.loginRegItemArea) .fieldIcon {
  position: absolute;
  left: 14px;
  top: 50%;
  z-index: 1;
  width: 18px;
  height: 18px;
  color: var(--gds-secondary);
  pointer-events: none;
  transform: translateY(-50%);
  transition: color 0.2s ease;
}

:where(.loginRegItemArea) .fieldControl:focus-within .fieldIcon {
  color: var(--gds-black);
}

:where(.loginRegItemArea) .loginRegInput input {
  width: 100%;
  height: 40px;
  margin: 0;
  padding: 0 16px 0 44px;
  color: var(--gds-black) !important;
  font-family: var(--gds-font);
  font-size: 1.1875rem !important;
  line-height: 1.25;
  letter-spacing: 0;
  background: transparent !important;
  border: 0;
  border-radius: 0;
  outline: none;
  box-shadow: none;
}

:where(.loginRegItemArea) .loginRegInput input::placeholder {
  color: var(--gds-secondary);
  font-size: 1.1875rem;
  opacity: 1;
}

:where(.loginRegItemArea) .loginRegInput input:focus,
:where(.loginRegItemArea) .loginRegInput input:focus-visible {
  outline: none;
  box-shadow: none;
}

/* ==========================================================================
   验证码输入：按钮回到文档流，输入框宽度随按钮文本自适应
   ========================================================================== */
:where(.loginRegItemArea) .integratedInput .fieldControl {
  padding-right: 4px;
}

:where(.loginRegItemArea) .integratedInput input.numberInput {
  flex: 1;
  min-width: 0;
  padding: 0 8px 0 44px;
}

:where(.loginRegItemArea) .getCodeBtn.el-button {
  position: static !important;
  flex: none;
  min-width: 44px;
  height: 34px !important;
  margin: 0 0 0 4px !important;
  padding: 0 12px !important;
  color: #ffffff !important;
  font-family: var(--gds-font);
  font-size: 1rem !important;
  font-weight: 400 !important;
  line-height: 1 !important;
  letter-spacing: 0 !important;
  background: var(--gds-green) !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  cursor: pointer;
  transition: background-color 0.2s ease !important;
}

:where(.loginRegItemArea) .getCodeBtn.el-button:hover {
  background: var(--gds-green-hover) !important;
}

:where(.loginRegItemArea) .getCodeBtn.el-button:active {
  transform: translateY(1px) !important;
}

:where(.loginRegItemArea) .getCodeBtn.el-button:focus-visible {
  color: var(--gds-black) !important;
  background: var(--gds-yellow) !important;
  outline: 3px solid transparent;
  outline-offset: 0;
}

/* 倒计时提示 */
:where(.loginRegItemArea) .gettingCodetips {
  position: absolute;
  right: 12px;
  top: 50%;
  display: none;
  margin: 0;
  color: var(--gds-secondary);
  font-size: 0.875rem;
  line-height: 1.25;
  letter-spacing: 0;
  white-space: nowrap;
  transform: translateY(-50%);
  pointer-events: none;
}

/* ==========================================================================
   错误提示：位于输入框下方，独立成行，不挤压输入框
   ========================================================================== */
:where(.loginRegItemArea) .text-danger {
  display: none;
  width: 100%;
  margin: 6px 0 0;
  color: var(--gds-red) !important;
  font-size: 1.1875rem;
  font-weight: 700;
  line-height: 1.35;
  white-space: normal;
  overflow-wrap: anywhere;
}

/* ==========================================================================
   协议区
   ========================================================================== */
:where(.loginRegItemArea) .agreementArea {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  width: 100%;
  margin: 16px 0 20px !important;
  padding: 0;
  color: var(--gds-secondary);
  font-size: 1rem;
  line-height: 1.5;
}

:where(.loginRegItemArea) .agreementArea label {
  margin-bottom: 0;
}

:where(.loginRegItemArea) .agreeCheck {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  cursor: pointer;
}

:where(.loginRegItemArea) .agreeInput {
  position: relative;
  appearance: none;
  -webkit-appearance: none;
  flex: none;
  width: 24px;
  height: 24px;
  margin: 0;
  background: #ffffff;
  border: 1px solid var(--gds-black);
  border-radius: 0;
  cursor: pointer;
}

:where(.loginRegItemArea) .agreeInput:checked {
  background: var(--gds-black);
}

:where(.loginRegItemArea) .agreeInput:checked::after {
  content: "";
  position: absolute;
  left: 8px;
  top: 3px;
  width: 6px;
  height: 12px;
  border: solid #ffffff;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

:where(.loginRegItemArea) .agreeInput:focus-visible {
  outline: 3px solid var(--gds-yellow);
  outline-offset: 0;
}

:where(.loginRegItemArea) .agreeLabel {
  color: var(--gds-secondary);
  font-size: 1rem;
  line-height: 1.5;
  cursor: pointer;
}

:where(.loginRegItemArea) .agreementLink {
  min-height: 24px;
  margin: 0 !important;
  padding: 0 !important;
  color: var(--gds-blue) !important;
  font-family: var(--gds-font);
  font-size: 1rem !important;
  line-height: 1.5 !important;
  text-decoration: underline !important;
  text-underline-offset: 0.1578em;
  background: transparent !important;
  border: 0 !important;
  box-shadow: none !important;
  cursor: pointer;
}

:where(.loginRegItemArea) .agreementLink:hover {
  color: var(--gds-blue) !important;
  text-decoration-thickness: 3px !important;
}

:where(.loginRegItemArea) .agreementLink:focus-visible {
  color: var(--gds-black) !important;
  background: var(--gds-yellow) !important;
  outline: 3px solid transparent;
  outline-offset: 0;
}

:where(.loginRegItemArea) .agreeHint {
  color: var(--gds-secondary);
  font-size: 1rem;
  line-height: 1.5;
}

/* ==========================================================================
   主提交按钮
   ========================================================================== */
:where(.loginRegItemArea) .confirmBtnArea {
  position: relative;
  width: 100%;
}

:where(.loginRegItemArea) .confirmBtnArea .el-button {
  width: 100% !important;
  height: 44px !important;
  padding: 8px 10px 7px !important;
  color: #ffffff !important;
  font-family: var(--gds-font);
  font-size: 1.1875rem !important;
  font-weight: 400 !important;
  line-height: 1.2 !important;
  letter-spacing: 0 !important;
  background: var(--gds-green) !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  transition: background-color 0.2s ease !important;
}

:where(.loginRegItemArea) .confirmBtnArea .el-button:hover {
  color: #ffffff !important;
  background: var(--gds-green-hover) !important;
}

:where(.loginRegItemArea) .confirmBtnArea .el-button:active {
  transform: translateY(1px) !important;
}

:where(.loginRegItemArea) .confirmBtnArea .el-button:focus-visible {
  color: var(--gds-black) !important;
  background: var(--gds-yellow) !important;
  outline: 3px solid transparent;
  outline-offset: 0;
}

:where(.loginRegItemArea) .confirmBtnArea .el-button.is-disabled,
:where(.loginRegItemArea) .confirmBtnArea .el-button.is-loading {
  color: var(--gds-secondary) !important;
  background: var(--gds-grey) !important;
  opacity: 1 !important;
}

/* ==========================================================================
   微信登录（登录弹窗内）
   - PC：扫码 + 轮询 + 确认
   - 移动端微信内：一键登录（首次在 wxAuth.html 绑手机号）
   - 移动端微信外：直接出二维码（用备用手机扫码）+ 轮询 + 确认
   样式只在本文件唯一的 <style scoped> 内维护，不依赖 loginBar。
   ========================================================================== */
/* 标题与选项卡同一行：标题占满剩余空间，选项卡靠右并垂直居中 */
.loginHeader .loginTitle {
  flex: 1 1 auto;
  width: auto;
  min-width: 0;
  margin-right: 12px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.loginTabBar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: flex-end;
  width: auto;
  max-width: none;
  margin: 0 0 0 auto;
  border-bottom: 0;
}

.loginTabBtn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  min-height: 32px;
  margin: 0;
  padding: 0 8px;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background: transparent;
  color: #6e6a60;
  font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.02em;
  line-height: 1;
  cursor: pointer;
  transition: color 0.2s ease, border-color 0.2s ease;
}

.loginTabBtn + .loginTabBtn {
  margin-left: 2px;
}

.loginTabBtn:hover {
  color: #191817;
}

.loginTabBtn.is-active {
  color: #c33a1e;
  border-bottom-color: #c33a1e;
}

.loginTabBtn:focus-visible {
  outline: 2px solid #191817;
  outline-offset: -2px;
}

.loginSmsPanel {
  width: 100%;
  max-width: 480px;
  margin: 0;
}

.wechatLoginBlock {
  width: 100%;
  max-width: 480px;
  margin: 0;
  text-align: left;
}

.wechatQrRow {
  display: flex;
  align-items: flex-start;
  gap: 18px;
}

/* 移动端非微信内出二维码：窄屏改为上下排列，二维码居中，
   状态与操作铺满整行，避免 190px 二维码挤扁右侧文案 */
.wechatQrRow.is-compact {
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.wechatQrRow.is-compact .wechatQrMeta {
  width: 100%;
  padding-top: 0;
  text-align: center;
}

.wechatQrRow.is-compact .wechatQrMeta .wechatPrimaryBtn.el-button {
  width: 100%;
  min-width: 0;
}

.wechatQrBox {
  position: relative;
  flex: 0 0 auto;
  width: 190px;
  height: 190px;
  padding: 4px;
  border: 1px solid #ded7c7;
  background: #fcfaf3;
  box-sizing: border-box;
}

.wechatQrTarget {
  width: 180px;
  height: 180px;
}

.wechatQrTarget svg,
.wechatQrTarget canvas {
  display: block;
  width: 100% !important;
  height: 100% !important;
}

.wechatQrMask {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px;
  background: rgba(252, 250, 243, 0.94);
  color: #6e6a60;
  font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas,
    monospace;
  font-size: 10.5px;
  line-height: 1.5;
  letter-spacing: 0.06em;
  text-align: center;
}

.wechatQrMaskText {
  max-width: 100%;
}

.wechatSpinner {
  width: 20px;
  height: 20px;
  border: 2px solid #ded7c7;
  border-top-color: #c33a1e;
  border-radius: 50%;
  animation: wechatLoginSpin 0.8s linear infinite;
}

@keyframes wechatLoginSpin {
  to {
    transform: rotate(360deg);
  }
}

.wechatMiniBtn {
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid #191817;
  border-radius: 0;
  background: #191817;
  color: #fcfaf3;
  font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 11.5px;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.wechatMiniBtn:hover {
  background: #2b2b31;
  border-color: #2b2b31;
}

.wechatQrMeta {
  flex: 1 1 auto;
  min-width: 0;
  padding-top: 2px;
}

.wechatStatus {
  min-height: 18px;
  margin: 0;
  color: #191817;
  font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas,
    monospace;
  font-size: 11px;
  line-height: 1.5;
  letter-spacing: 0.06em;
}

.wechatPhone {
  margin: 6px 0 0;
  color: #c33a1e;
  font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas,
    monospace;
  font-size: 13px;
  letter-spacing: 0.08em;
}

.wechatPrimaryBtn.el-button {
  width: 100%;
  height: 44px;
  margin: 10px 0 0;
  padding: 0 14px;
  border: 1px solid #c33a1e;
  border-radius: 0;
  background: #c33a1e;
  color: #ffffff;
  font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.04em;
  box-shadow: none;
}

.wechatPrimaryBtn.el-button:hover {
  background: #a62f17;
  border-color: #a62f17;
  color: #ffffff;
}

.wechatPrimaryBtn.el-button.is-disabled,
.wechatPrimaryBtn.el-button.is-loading {
  background: #e6e0d3;
  border-color: #ded7c7;
  color: #8a857b;
}

.wechatQrMeta .wechatPrimaryBtn.el-button {
  width: auto;
  min-width: 120px;
  margin-top: 8px;
}

.wechatHint {
  margin: 10px 0 0;
  color: #6e6a60;
  font-size: 12px;
  line-height: 1.6;
}

.wechatFallbackLink {
  display: inline-block;
  margin: 8px 0 0;
  color: #c33a1e;
  font-size: 11.5px;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.wechatMobileRow {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.wechatAgreeRow {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-height: 40px;
  margin: 8px 0 0;
  color: #6e6a60;
  font-size: 12.5px;
  line-height: 1.5;
  cursor: pointer;
}

.wechatAgreeInput {
  position: relative;
  appearance: none;
  -webkit-appearance: none;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  margin: 2px 0 0;
  border: 1px solid #191817;
  border-radius: 0;
  background: #fcfaf3;
  cursor: pointer;
}

.wechatAgreeInput:checked {
  background: #191817;
}

.wechatAgreeInput:checked::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 6px;
  width: 4px;
  height: 9px;
  border: solid #fcfaf3;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.wechatAgreementLink {
  color: #191817;
  text-decoration: underline;
  text-decoration-color: rgba(110, 106, 96, 0.35);
  text-underline-offset: 3px;
}

.wechatAgreementLink:hover {
  color: #c33a1e;
  text-decoration-color: currentColor;
}

.wechatError {
  margin: 10px 0 0;
  color: #c33a1e;
  font-size: 12px;
  line-height: 1.6;
}

.wechatSwitchRow {
  margin: 14px 0 0;
  padding: 12px 0 0;
  border-top: 1px solid #ded7c7;
  text-align: center;
}

.wechatSwitchBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  margin: 0;
  padding: 0 10px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #6e6a60;
  font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 12.5px;
  letter-spacing: 0.02em;
  line-height: 1.4;
  text-decoration: underline;
  text-decoration-color: rgba(110, 106, 96, 0.35);
  text-underline-offset: 3px;
  cursor: pointer;
  transition: color 0.2s ease, text-decoration-color 0.2s ease;
}

.wechatSwitchBtn:hover {
  color: #c33a1e;
  text-decoration-color: currentColor;
}

.wechatSwitchBtn:focus-visible {
  outline: 2px solid #191817;
  outline-offset: 2px;
}

/* ==========================================================================
   Google 邮箱登录（Google Identity Services）
   - 按钮由 Google 官方 renderButton 渲染，宽度按容器取 200–300px
   - One Tap 自动提示 / 自动登录由脚本自动触发，失败时仍可点官方按钮
   ========================================================================== */
.googleLoginBlock {
  width: 100%;
  max-width: 480px;
  margin: 16px 0 0;
  text-align: center;
}

.googleDivider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: #8a8375;
  font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 11px;
  letter-spacing: 0.12em;
  line-height: 1.4;
}

.googleDivider::before,
.googleDivider::after {
  content: "";
  flex: 1 1 auto;
  height: 1px;
  background: #ded7c7;
}

.googleTitle {
  margin: 10px 0 8px;
  color: #6e6a60;
  font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.5;
}

.googleButtonSlot {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
}

.googleButtonTarget {
  display: inline-flex;
  justify-content: center;
  min-height: 40px;
}

.googleLoadingText {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6e6a60;
  font-size: 12px;
  line-height: 1.5;
}

.googleHint {
  margin: 8px 0 0;
  color: #6e6a60;
  font-size: 12px;
  line-height: 1.6;
}

.googleAgreement {
  margin: 4px 0 0;
  color: #6e6a60;
  font-size: 11.5px;
  line-height: 1.6;
}

.googleAgreementLink {
  color: #c33a1e;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.googleAgreementLink:hover {
  text-decoration-color: currentColor;
}

.googleBusyText {
  margin: 6px 0 0;
  color: #6e6a60;
  font-size: 12px;
  line-height: 1.5;
}

.googleError {
  margin: 8px 0 0;
  color: #c33a1e;
  font-size: 12px;
  line-height: 1.6;
}

.googleLoginBlock.is-busy .googleButtonTarget {
  opacity: 0.55;
}

/* ==========================================================================
   窄屏适配
   ========================================================================== */
@media (max-width: 420px) {
  .loginRegItemArea {
    padding: 22px 18px 18px;
  }

  :where(.loginRegItemArea) .loginTitle {
    font-size: 1.75rem;
  }

  :where(.loginRegItemArea) .agreementArea {
    gap: 6px 8px;
  }

  :where(.loginRegItemArea) .gettingCodetips {
    right: 8px;
  }

  .loginTabBtn {
    min-height: 30px;
    padding: 0 6px;
    font-size: 12px;
  }

  .loginHeader .loginTitle {
    margin-right: 8px;
  }

  .wechatPrimaryBtn.el-button {
    height: 46px;
    font-size: 14px;
  }

  .wechatAgreeRow {
    font-size: 13px;
  }

  .wechatHint {
    font-size: 12.5px;
  }

  .wechatSwitchBtn {
    min-height: 44px;
    font-size: 13px;
  }

  .googleLoginBlock {
    margin-top: 14px;
  }

  .googleTitle {
    font-size: 12px;
  }

  .googleHint,
  .googleAgreement {
    font-size: 11.5px;
  }
}

/* ==========================================================================
   动效敏感用户降级
   ========================================================================== */
@media (prefers-reduced-motion: reduce) {
  .loginRegItemArea .tab-pane.show.active {
    animation: none !important;
  }

  .loginRegItemArea *,
  .loginRegItemArea *::before,
  .loginRegItemArea *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}


/* ON STAFF · 登录弹窗 */
.loginRegItemArea {
  --el-color-primary: #c33a1e;
  --el-border-radius-base: 0;
  background: #fcfaf3;
  color: #191817;
}
.loginRegItemArea .loginTitle {
  font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", serif;
  font-weight: 700; font-size: 28px; letter-spacing: .02em; color: #191817;
}
.loginRegItemArea .loginModeTabs .nav-link {
  border-radius: 0; font-family: var(--mono, "SF Mono", monospace);
  font-size: 11px; letter-spacing: .14em; color: #6e6a60;
}
.loginRegItemArea .loginModeTabs .nav-link.active { color: #c33a1e; border-color: #c33a1e; }
.loginRegItemArea .fieldControl {
  border: 1px solid #ded7c7; border-radius: 0; background: #f7f4ec; box-shadow: none;
}
.loginRegItemArea .fieldControl:focus-within { border-color: #191817; box-shadow: none; }
.loginRegItemArea .mobileInput,
.loginRegItemArea .numberInput { background: transparent; font-size: 15px; color: #191817; }
.loginRegItemArea .getCodeBtn.el-button {
  border-radius: 0; color: #c33a1e; border-color: #c33a1e; background: transparent;
}
.loginRegItemArea .text-danger { color: #c33a1e; }



/* ON STAFF · 弹窗精修 */
.loginRegItemArea .loginHeader {
  padding-bottom: 14px;
  border-bottom: 1px solid #ded7c7;
}
.loginRegItemArea .loginTitle { font-size: 28px; }
.loginRegItemArea .loginRegInput { margin-top: 14px; }
.loginRegItemArea .fieldControl { min-height: 48px; }
.loginRegItemArea .el-button--primary {
  background: #c33a1e;
  border-color: #c33a1e;
  border-radius: 0;
  height: 46px;
  letter-spacing: .06em;
}
.loginRegItemArea .el-button--primary:hover {
  background: #a62f17;
  border-color: #a62f17;
}
.loginRegItemArea .agreementLink { color: #6e6a60; }

</style>
