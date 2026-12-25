<template>
  <div
    ref="rechargeContainer"
    style="position: relative; float: left; width: 100%"
    class="tw-w-full tw-h-full tw-bg-white tw-p-5 tw-rounded-2xl tw-shadow-sm tw-flex tw-flex-col tw-overflow-hidden"
  >
    <div class="recharge-scroll">
    <!-- 顶部服务信息 -->
    <div class="tw-space-y-3 tw-text-gray-700 tw-leading-relaxed">
      <div class="tw-text-lg tw-font-semibold">
        {{ serviceName }}
      </div>
      <div>
        {{ serviceDesc || serviceDescription }}
      </div>
    </div>

    <!-- 加载完成后显示 -->
    <slot v-if="inited">
      <div class="tw-mt-6 tw-font-semibold tw-text-gray-800 tw-text-base">
        {{ $t("rechargeItemTips") }}：
      </div>
      <el-row :gutter="10" class="tw-mt-4">
        <slot v-for="(item, index) in productList">
          <el-col
            :xs="12"
            :sm="6"
            :md="6"
            :lg="6"
            class="tw-mb-2"
          >
            <el-card
              shadow="hover"
              :active="selected === index"
              @click="handleClickCard(index)"
              class="recharge-card tw-relative tw-cursor-pointer tw-transition tw-duration-200 hover:tw-scale-[1.02]"
              :class="{ 'tw-ring-2 tw-ring-green-500': selected === index }"
            >
              <h3 v-if="item.title" class="tw-text-xs tw-text-gray-500 tw-mt-2">
                {{ item.title }}
              </h3>

              <!-- 积分信息强调显示 -->
              <div
                class="recharge-amount tw-text-2xl tw-font-extrabold tw-text-green-600 tw-mb-1"
              >
                {{
                  Math.floor(item.tokens / tokenRate).toLocaleString("en-US")
                }}
                <span
                  class="recharge-amount-unit tw-text-sm tw-font-medium tw-text-gray-500 tw-ml-1"
                >
                  {{ unit2 }}
                </span>
              </div>

              <div v-if="item.description || item.tips" class="tw-text-xs tw-text-gray-500 tw-mt-2">
                {{ item.description || item.tips }}
              </div>

              <!-- 价格信息次要显示 -->
              <div class="tw-text-lg tw-font-semibold tw-text-gray-700 tw-mt-1">
                ¥ {{ formatYuan(item.price) }}
                <span
                  class="tw-text-sm tw-font-medium tw-text-gray-500 tw-ml-1"
                  >{{ unit }}</span
                >
              </div>
              <span class="tw-absolute tw-right-2 tw-top-2 tw-text-lg">
                <i
                  v-if="selected === index"
                  class="bi bi-check-circle-fill tw-text-green-500"
                ></i>
                <i v-else class="bi bi-circle tw-text-gray-400"></i>
              </span>
            </el-card>
          </el-col>
        </slot>
      </el-row>

      <!-- PC端：支付提示 + 二维码 -->
      <template v-if="!isMobile">
        <div
          class="tw-mt-6 tw-border-t tw-border-dashed tw-border-gray-300 tw-pt-3 tw-text-sm tw-font-semibold tw-text-gray-700"
        >
          {{ $t("scanTips") }}
          <i class="bi bi-qr-code-scan tw-ml-2 tw-text-gray-600"></i>
          <span class="tw-ml-5 tw-text-green-600">{{ $t("depositTips") }}</span>
        </div>

        <!-- 支付区域 - PC端 -->
        <div
          class="tw-relative tw-mt-4 tw-flex tw-flex-col md:tw-flex-row tw-items-start tw-gap-4"
          style="padding-left: 180px; height: 160px"
        >
          <!-- 二维码区 -->
          <div
            style="width: 150px; height: 150px"
            class="tw-absolute tw-left-0 tw-top-0 tw-border tw-border-gray-300 tw-rounded-lg tw-overflow-hidden tw-bg-white tw-shadow-sm"
          >
            <div ref="qrCodeContainer" class="tw-w-full tw-h-full tw-p-3"></div>
            <div
              v-if="payLoading || (!billDealLink && !orderState)"
              class="recharge-qr-loading"
            >
              <span>正在生成支付二维码...</span>
            </div>
          </div>

          <!-- 积分与价格信息 -->
          <div class="tw-w-full tw-space-y-2 tw-text-gray-800">
            <!-- 积分信息强调 -->
            <h3 v-if="productList[selected].title" class="tw-text-lg tw-font-bold tw-text-gray-800">
              {{ productList[selected].title }}
            </h3>
            <div class="tw-text-xl tw-font-extrabold tw-text-green-600 tw-mt-2">
              {{ $t("scanTips2") }}：
              <span class="tw-text-2xl tw-font-extrabold tw-text-green-700">
                {{
                  Math.floor(
                    productList[selected].tokens / tokenRate
                  ).toLocaleString("en-US")
                }}
              </span>
              <span class="tw-text-sm tw-ml-1">{{ unit2 }}</span>
            </div>
            <div v-if="productList[selected].description" class="tw-text-sm tw-text-gray-500 tw-mt-2">
              {{ productList[selected].description }}
            </div>
            <!-- 价格信息次要显示 -->
            <div class="tw-text-base tw-font-semibold tw-text-gray-700">
              {{ $t("scanTips1") }}：
              <span class="tw-text-lg tw-font-bold tw-text-green-600">
                ¥{{ formatYuan(productList[selected].price) }}
              </span>
              <span class="tw-text-sm tw-ml-1">{{ unit }}</span>
            </div>

            <div
              class="tw-flex tw-items-center tw-text-sm tw-text-gray-500 tw-mt-2"
            >
              <i class="bi bi-wechat tw-text-green-500 tw-mr-2"></i>
              {{ $t("scanTips3") }}
            </div>
          </div>
        </div>
      </template>

      <!-- 移动端：H5支付按钮 / 微信JSAPI支付按钮 -->
      <template v-else>
        <div
          class="tw-mt-6 tw-border-t tw-border-dashed tw-border-gray-300 tw-pt-4"
        >
          <!-- 订单信息 -->
          <div class="tw-bg-gray-50 tw-rounded-lg tw-p-4 tw-mb-4">
            <div class="tw-flex tw-justify-between tw-items-center tw-mb-2">
              <span class="tw-text-gray-600">充值积分</span>
              <span class="tw-text-xl tw-font-extrabold tw-text-green-600">
                {{
                  Math.floor(
                    productList[selected].tokens / tokenRate
                  ).toLocaleString("en-US")
                }}
                {{ unit2 }}
              </span>
            </div>
            <div class="tw-flex tw-justify-between tw-items-center">
              <span class="tw-text-gray-600">支付金额</span>
              <span class="tw-text-lg tw-font-bold tw-text-gray-800">
                ¥{{ formatYuan(productList[selected].price) }}
                {{ unit }}
              </span>
            </div>
          </div>

          <!-- 支付状态提示 -->
          <div v-if="orderState" class="tw-mb-4 tw-text-center">
            <el-alert
              :title="payTipMap[orderState] || orderState"
              :type="
                orderState === 'SUCCESS'
                  ? 'success'
                  : orderState === 'PAYERROR'
                  ? 'error'
                  : 'warning'
              "
              :closable="false"
              show-icon
            />
          </div>

          <!-- 微信JSAPI专用提示（如果正在加载SDK） -->
          <div
            v-if="isWechat && !wxReady && !isMiniProgram"
            class="tw-mb-3 tw-text-center"
          >
            <el-alert
              title="正在加载微信支付环境，请稍后..."
              type="info"
              :closable="false"
              show-icon
            />
          </div>

        </div>
      </template>
    </slot>

    <!-- 加载中状态 -->
    <div v-else class="tw-text-center tw-mt-10 tw-w-full tw-text-gray-500">
      <el-button
        size="large"
        text
        plain
        type="success"
        loading
        class="tw-text-gray-600"
      >
        加载中...
      </el-button>
    </div>
    </div>

    <!-- 移动端底部支付栏：内容区滚动，按钮始终固定在对话框底部可见 -->
    <div v-if="inited && isMobile" class="recharge-paybar">
      <el-button
        type="success"
        size="large"
        :disabled="payDisabled"
        class="tw-w-full tw-font-bold tw-rounded-lg tw-py-4 tw-text-lg"
        @click="handleMobilePay"
      >
        <i class="bi bi-wechat tw-mr-2"></i>
        {{
          orderState === "SUCCESS"
            ? "支付成功"
            : isMiniProgram
            ? "小程序支付"
            : isWechat
            ? "微信支付"
            : "立即支付"
        }}
      </el-button>

      <div class="tw-mt-3 tw-text-xs tw-text-gray-500 tw-text-center">
        {{
          isMiniProgram
            ? "将在小程序内调起支付"
            : isWechat
            ? "将在微信内调起支付"
            : "点击按钮将跳转至微信支付页面完成支付"
        }}
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: "RechargeComponent",
  data() {
    return {
      // 首屏直接用品目内置的兜底套餐渲染，不等 /wxProducts 和首笔订单返回，
      // 避免对话框弹出后先出现一段空白 / 仅有加载态的时间。
      inited: true,
      selected: 0,
      unit: webCpu.messages[lang]["moneyUnit"],
      unit2: webCpu.messages[lang]["points"],
      payTipMap: {
        NOTPAY: "待支付",
        NOTSUPPORT: "暂不支持微信外支付",
        SUCCESS: "支付成功",
        USERPAYING: "支付中",
        PAYERROR: "支付失败",
        ACCEPT: "等待扣款",
        TIMEOUT: "订单超时",
        CLOSED: "订单已关闭",
      },
      orderState: "",
      tradeNo: "",
      // 设备检测：true为移动端，false为PC端（首屏先按同样的规则判断一次，
      // 避免 mounted 前第一帧误用 PC 模板闪一下）
      isMobile:
        /iphone|ipad|ipod|android|mobile|micromessenger/i.test(
          navigator.userAgent.toLowerCase()
        ) || window.innerWidth < 768,
      // 仅用于套餐目录 tokens 数值的展示换算：当前价目表的 tokens 字段就是到账积分，故为 1。
      // 真实入账以服务端 /wxOrder 返回的 order.tokens 为准，不依赖该字段。
      tokenRate: 1,
      serviceName: "TransWeb 智能生成服务",
      serviceDesc:
        "按 AI 算力消耗计费：1 元 = 1000 积分，1 积分 = 1000 token（基准），不同大语言模型按各自倍率计费。购买积分即可使用全部服务。",
      // 以下为接口不可用时的兜底价目表，price 单位为分，须与 custom/PaymentOrder.js 的 PRODUCTS 保持一致
      // （计费基准 1 元 = 1000 积分，套餐按档位略有优惠，具体以服务端价目表为准）。
      productList: [
        { price: 500, tokens: 5000, id: "tokens_5000", tips: "5,000积分" },
        {
          price: 2900,
          tokens: 30000,
          id: "tokens_30000",
          tips: "3万积分",
        },
        {
          price: 8500,
          tokens: 90000,
          id: "tokens_90000",
          tips: "9万积分",
        },
        { price: 28000, tokens: 300000, id: "tokens_300000", tips: "30万积分" },
      ],
      interface: {
        getProducts: {
          url: webCpu.documentPrefix + "/wxProducts",
          requestType: "get",
          dataType: "json",
          timeout: 8000,
        },
        getWxOrder: {
          url: webCpu.documentPrefix + "/wxOrder",
          requestType: "post",
          dataType: "json",
        },
        checkWxPay: {
          url: webCpu.documentPrefix + "/checkPay",
          requestType: "get",
          dataType: "json",
        },
        cancleOrder: {
          url: webCpu.documentPrefix + "/cancleOrder",
          requestType: "get",
          dataType: "json",
        },
        getWxSignature: {
          url: webCpu.documentPrefix + "/wxSignature",
          requestType: "get",
          dataType: "json",
        },
        getOpenid: {
          url: webCpu.documentPrefix + "/wxGetOpenid",
          requestType: "get",
          dataType: "json",
        },
      },
      timer: null,
      billDealLink: "", // MWEB支付链接（H5非微信环境）
      mwebUrl: "", // 同billDealLink，保留兼容
      // 初始化完成前保持 true：首屏已渲染，但按钮 / 二维码操作要等套餐目录和订单就绪
      payLoading: true,
      // 微信JSAPI相关
      isWechat: false, // 是否微信浏览器
      wxReady: false, // 微信SDK是否配置成功
      wxConfigError: false, // 配置失败标志（用于降级）
      wxPayParams: null, // 存储JSAPI支付参数
      openid: "", // 用户openid
      pendingPay: false, // 是否有待继续的支付
      pendingProductId: null, // 待支付的套餐索引
      autoPayAfterAuth: false, // 授权后是否自动支付

      // 小程序环境相关
      isMiniProgram: false, // 是否在小程序 webview 中
      miniProgramReady: false, // 小程序 JSSDK 是否就绪
    };
  },
  computed: {
    // 支付按钮是否禁用
    payDisabled() {
      if (this.orderState === "SUCCESS") return true;
      if (this.payLoading) return true;
      // 不再因 wx SDK 尚未 ready 而禁用按钮：
      // 禁用态点击无任何反馈，用户会以为“支付对话框起不来”；
      // 未就绪时由 handleMobilePay 提示“微信支付环境初始化中，请稍后再试”，
      // 配置失败则由它走 fallbackToMwebPay / 提示。
      return false;
    },
  },
  created() {
    // 首屏 inited 直接为 true，渲染模板前先确保 selected 不越界
    this.selected = Number(this.selected) || 0;
    if (this.selected >= this.productList.length) {
      this.selected = this.productList.length - 1;
    }
  },
  mounted() {
    this.selected = Number(this.selected) || 0;
    if (this.selected >= this.productList.length) {
      this.selected = this.productList.length - 1;
    }
    this.adapter = webCpu.initAdapter(this.interface);
    // 检测小程序环境（需在检测微信环境之前）
    this.checkMiniProgramEnv(() => {
      // 检测微信环境（仅当非小程序时，小程序内不需要公众号 JSAPI 初始化）
      if (!this.isMiniProgram) {
        this.checkWechatEnv(() => {
          this.checkDeviceType();
          this.handleUrlCodeAndInit();
        });
      } else {
        this.checkDeviceType();
        this.handleUrlCodeAndInit();
      }
    });
    if (typeof gtag === 'function') {
        gtag('event', 'open_recharge_order');
      }
  },
  beforeDestroy() {
    clearTimeout(this.timer);
    window.removeEventListener("resize", this.checkDeviceType);
  },
  methods: {
    // 分 → 元展示：保留两位小数（499 分 = ¥4.99，避免此前的整数四舍五入）
    formatYuan(price) {
      const yuan = Number(price) / 100;
      if (!isFinite(yuan)) return "0.00";
      return yuan.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    },

    // 检测是否在小程序 webview 中
    checkMiniProgramEnv(callback) {
      if (
        window.__wxjs_environment === "miniprogram" ||
        /miniProgram/i.test(navigator.userAgent)
      ) {
        this.isMiniProgram = true;
        // 加载小程序 JSSDK（复用公众号的 SDK 文件）
        if (!window.wx || !window.wx.miniProgram) {
          const script = document.createElement("script");
          script.src = "https://res.wx.qq.com/open/js/jweixin-1.6.0.js";
          script.onload = () => {
            this.miniProgramReady = true;
            // 监听小程序发来的消息
            if (
              window.wx &&
              window.wx.miniProgram &&
              typeof window.wx.miniProgram.onMessage === "function"
            ) {
              window.wx.miniProgram.onMessage((data) => {
                this.$message("pay result feedback!");
                if (data.type === "payResult") {
                  this.handleMiniProgramPayResult(data);
                }
              });
            }
            if (typeof callback === "function") callback();
          };
          script.onerror = (e) => {
            console.error("小程序 JSSDK 加载失败");
            this.$message({
              type: "warning",
              message: e,
            });
            this.isMiniProgram = false; // 降级为普通 H5
            if (typeof callback === "function") callback();
          };
          document.head.appendChild(script);
        } else {
          this.miniProgramReady = true;
          if (
            window.wx &&
            window.wx.miniProgram &&
            typeof window.wx.miniProgram.onMessage === "function"
          ) {
            window.wx.miniProgram.onMessage((data) => {
              this.$message("pay result feedback!");
              if (data.type === "payResult")
                this.handleMiniProgramPayResult(data);
            });
          }

          if (typeof callback === "function") callback();
        }
      } else {
        if (typeof callback === "function") callback();
      }
    },

    // 处理 URL 中的 code 和初始化
    handleUrlCodeAndInit() {
      const code = WebTool.urlQuery(location.href, "code");
      // 复用已拿到的 openid：上级组件传入 / URL / agent.vue 存的 localStorage.openid /
      // 本组件 OAuth 后存的 sessionStorage.wechat_openid。有了 openid 就不必再走授权，
      // 避免重复用 code 换取被微信拒绝，也避免 replaceState 改 URL 后 wx.config 签名失效。
      let storedOpenid = "";
      try {
        storedOpenid =
          localStorage.getItem("openid") ||
          sessionStorage.getItem("wechat_openid") ||
          "";
      } catch (e) {}
      this.openid =
        this.openid ||
        WebTool.urlQuery(location.href, "openid") ||
        storedOpenid ||
        "";
      if (code && this.isWechat && !this.isMiniProgram && !this.openid) {
        this.getOpenidByCode(code);
      } else {
        if (this.openid) {
          try {
            localStorage.setItem("openid", this.openid);
          } catch (e) {}
        }
        this.initComponent();
      }
      window.addEventListener("resize", this.checkDeviceType);
    },

    // 初始化组件（显示内容、创建订单等）
    initComponent() {
      // 先从服务端拉取套餐目录，保证下发的 product_id 与后端价目表一致
      this.loadProducts(() => {
        // 如果有 pending 信息（从 sessionStorage 恢复）
        const pendingIndex = sessionStorage.getItem("pendingProductIndex");
        if (pendingIndex !== null) {
          this.selected = parseInt(pendingIndex);
          if (this.selected >= this.productList.length) {
            this.selected = this.productList.length - 1;
          }
          sessionStorage.removeItem("pendingProductIndex");
          this.pendingPay = true;
          this.autoPayAfterAuth = true;
        }

        // 若是从 MWEB 收银台等外跳返回，sessionStorage 里可能还有一笔待支付订单：
        // 优先恢复并轮询该订单，避免重新进入页面又创建新单、把旧单覆盖掉。
        if (pendingIndex === null && this.checkPendingOrder()) {
          this.inited = true;
          this.payLoading = false;
          return;
        }

        // 如果是 PC 端，直接创建订单；移动端微信环境如果没有 openid，则等待用户点击支付时授权
        if (!this.isMobile) {
          this.updateProductBill();
        } else if (this.isWechat && !this.openid && !this.isMiniProgram) {
          // 微信环境且无 openid，显示卡片但不自动创建订单
          this.inited = true;
          this.payLoading = false;
        } else {
          // 其他情况：非微信移动端或有 openid 的微信环境，正常创建订单
          this.inited = true;
          this.updateProductBill();
        }
      });
    },

    // 拉取服务端套餐目录；接口不可用或返回异常时保留组件内置价目表
    loadProducts(callback) {
      const done = () => {
        if (typeof callback === "function") callback();
      };
      if (!this.adapter || typeof this.adapter.getProducts !== "function") {
        done();
        return;
      }
      const onSuccess = (res) => {
        const list = this.normalizeProductList(res);
        if (list.length) {
          const currentId = (this.productList[this.selected] || {}).id;
          this.productList = list;
          const index = list.findIndex((item) => item.id === currentId);
          this.selected = index > -1 ? index : 0;
        }
        done();
      };
      const onError = (err) => {
        console.warn("获取充值套餐失败，使用本地价目表:", err);
        done();
      };
      try {
        // adapter 方法签名是 (query, callback, params, errCallback)，
        // 第 3 个参数是路径模板 bindData 用的 params，错误回调必须放第 4 个位置。
        this.adapter.getProducts({}, onSuccess, undefined, onError);
      } catch (err) {
        onError(err);
      }
    },

    // 将服务端目录统一成 { id, price, tokens }，并过滤掉缺少关键字段的脏数据
    normalizeProductList(res) {
      const raw = Array.isArray(res)
        ? res
        : res && (Array.isArray(res.data) ? res.data : res.products || res.list);
      if (!Array.isArray(raw)) return [];
      return raw
        .map((item) => {
          const id = item && (item.id || item.product_id || item.productId);
          const price = Number(item && item.price);
          const tokens = Number(item && item.tokens);
          if (
            !id ||
            !isFinite(price) ||
            price <= 0 ||
            !isFinite(tokens) ||
            tokens <= 0
          ) {
            return null;
          }
          return {
            id: String(id),
            price: price,
            tokens: tokens,
            title: item.title || "",
            description: item.description || "",
            tips: this.formatProductTips(tokens),
          };
        })
        .filter(Boolean);
    },

    // 套餐副标题：与组件内置文案保持一致（按积分数量生成）
    formatProductTips(tokens) {
      if (tokens >= 100000000) {
        return Number((tokens / 100000000).toFixed(2)) + "亿积分";
      }
      if (tokens >= 10000) {
        return Number((tokens / 10000).toFixed(2)) + "万积分";
      }
      return tokens.toLocaleString("en-US") + "积分";
    },

    // 兼容旧调用方：套餐项没有 id 时，按价格 + 积分匹配服务端目录
    findProductId(product) {
      if (!product) return "";
      const matched = this.productList.find(
        (item) =>
          Number(item.tokens) === Number(product.tokens) &&
          Number(item.price) === Number(product.price)
      );
      return matched ? String(matched.id) : "";
    },

    // 通过 code 换取 openid（仅公众号环境使用）
    getOpenidByCode(code) {
      this.adapter.getOpenid(
        { code },
        (res) => {
          if (res.openid) {
            this.openid = res.openid;
            try {
              localStorage.setItem("openid", this.openid);
              sessionStorage.setItem("wechat_openid", this.openid);
            } catch (e) {}
            // 不在这里 history.replaceState 清掉 URL 里的 code：wx.config 签名的是
            // 当前完整 URL，中途改 URL 会让部分微信客户端后续 chooseWXPay 因签名 URL
            // 不一致而拉不起支付弹窗。openid 会存进 localStorage / sessionStorage，
            // 下次进入页面直接复用，不会再次用 code 换取。
            // 统一走 initComponent：先拉服务端套餐目录，再按 pendingProductIndex
            // 恢复选中的套餐并自动下单（这里不能直接 updateProductBill，否则会用
            // 本地兜底价目表去下服务端不认的旧套餐）。
            this.initComponent();
          } else {
            this.$message.error("获取用户信息失败，请重试");
            this.initComponent();
          }
        },
        undefined,
        (err) => {
          console.error("获取 openid 失败", err);
          this.$message.error("获取用户信息失败，请重试");
          this.initComponent();
        }
      );
    },

    // 跳转微信授权页面（仅公众号环境）
    redirectToAuth() {
      sessionStorage.setItem("pendingProductIndex", this.selected);
      // 授权后要回到一个加载了 main.js 的页面（agent.html / skill.html），
      // 只有它们的 payEntry 处理会调用 agent.vue.rechargeAccount 用 code 换 openid
      // 并重新打开充值弹窗。首页 `/` 现在是落地页，只加载 index.js、没有 payEntry
      // 处理逻辑，回首页会停在主页而不是续付。
      // 若当前已经在 agent.html / skill.html 上，就保留 id / solo 等参数回本页，
      // 这样应用上下文不会丢；其它入口统一回 skill.html。
      let payEntryUrl;
      try {
        const onMainPage = /^\/(?:agent|skill)\.html$/i.test(location.pathname);
        const url = new URL(onMainPage ? location.href : location.origin + "/skill.html");
        url.searchParams.delete("code");
        url.searchParams.delete("state");
        url.searchParams.set("payEntry", "true");
        url.searchParams.set("planId", String(this.selected));
        url.hash = "";
        payEntryUrl = url.toString();
      } catch (e) {
        payEntryUrl =
          location.origin + "/skill.html?payEntry=true&planId=" + this.selected;
      }
      const redirectUri = encodeURIComponent(payEntryUrl);
      const appId = "wxfd4f37f3f8ca5dca"; // 公众号 AppID
      const authUrl = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${appId}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_base&state=PAY#wechat_redirect`;
      window.location.href = authUrl;
    },

    // 检测是否微信浏览器（仅用于公众号环境）
    checkWechatEnv(callback) {
      const ua = navigator.userAgent.toLowerCase();
      this.isWechat = /micromessenger/i.test(ua);
      if (this.isWechat && !this.isMiniProgram) {
        this.loadWxSdkAndConfig(callback);
      } else {
        if (typeof callback === "function") callback();
      }
    },

    // 动态加载微信JS-SDK并完成配置（仅公众号环境）
    loadWxSdkAndConfig(callback) {
      if (window.wx) {
        this.configWxSdk(callback);
        return;
      }
      const script = document.createElement("script");
      script.src = "https://res.wx.qq.com/open/js/jweixin-1.6.0.js";
      script.onload = () => {
        this.configWxSdk(callback);
      };
      script.onerror = () => {
        console.error("微信JS-SDK加载失败");
        this.wxConfigError = true;
        this.$message.error("加载微信支付环境失败，将使用H5支付方式");
        // 失败也要继续初始化，否则 mounted 的回调链会断在 checkWechatEnv，
        // 组件会一直停在“加载中”（inited 永远为 false）。
        if (typeof callback === "function") callback();
      };
      document.head.appendChild(script);
    },

    // 配置wx.config（仅公众号环境）
    configWxSdk(callback) {
      const url = window.location.href.split("#")[0];
      let type = "";
      this.adapter.getWxSignature(
        { url, type },
        (res) => {
          if (res && res.appId && res.signature) {
            wx.config({
              debug: false,
              appId: res.appId,
              timestamp: res.timestamp,
              nonceStr: res.nonceStr,
              signature: res.signature,
              jsApiList: ["chooseWXPay"],
            });
            wx.ready(() => {
              this.wxReady = true;
              console.log("微信SDK配置成功");
              if (typeof callback === "function") {
                callback();
              }
            });
            wx.error((err) => {
              console.error("微信SDK配置失败", err);
              this.wxConfigError = true;
              this.$message.warning("微信支付初始化失败，将使用H5支付方式");
              if (typeof callback === "function") {
                callback();
              }
            });
          } else {
            console.error("微信签名接口返回数据异常:", res);
            this.wxConfigError = true;
            this.$message.warning("获取支付签名失败，将使用H5支付方式");
            if (typeof callback === "function") callback();
          }
        },
        undefined,
        (err) => {
          console.error("获取微信签名失败", err);
          this.wxConfigError = true;
          this.$message.warning("获取支付签名失败，将使用H5支付方式");
          if (typeof callback === "function") callback();
        }
      );
    },

    // 检测设备类型（移动端/PC端）
    checkDeviceType() {
      const userAgent = navigator.userAgent.toLowerCase();
      const isMobileDevice =
        /iphone|ipad|ipod|android|mobile|micromessenger/i.test(userAgent);
      const isSmallScreen = window.innerWidth < 768;
      this.isMobile = isMobileDevice || isSmallScreen;
    },

    handleClickCard(index) {
      if (this.selected === index) return;
      this.selected = index;
      if ((!this.isWechat || this.openid) && !this.isMiniProgram) {
        this.updateProductBill();
      } else if (this.isMiniProgram && this.openid) {
        // 小程序环境下，有 openid 时可以直接更新订单
        this.updateProductBill();
      }
    },

    successCallback() {
      this.$message.success("充值成功！");
      this.$emit("recharge-success");
    },

    // 创建订单（根据环境选择不同支付类型）
    updateProductBill(d) {
      const _self = this;
      d = d || this.productList[this.selected];
      // 只允许使用服务端目录中的 product_id：价格与积分由后端价目表决定
      const productId = d && d.id ? String(d.id) : this.findProductId(d);
      if (!productId) {
        this.payLoading = false;
        this.inited = true;
        this.$message.error("套餐信息异常，请刷新页面后重试");
        return;
      }
      this.payLoading = true;
      this.orderState = "";
      this.wxPayParams = null;

      // 确定交易类型
      let tradeType = "NATIVE"; // 默认PC扫码
      if (this.isMiniProgram) {
        // 小程序内使用 JSAPI 支付（后端使用小程序 openid）
        tradeType = "JSAPI";
      } else if (this.isWechat) {
        tradeType = "JSAPI";
      } else if (this.isMobile) {
        tradeType = "MWEB";
      }

      // 请求参数与后端 /wxOrder 接口保持一致：只传 product_id，价格/积分为服务端权威数据
      const query = {
        product_id: productId,
        trade_type: tradeType,
        type: this.isMiniProgram ? "wxApp" : "wxService",
        folderName: localStorage.folderName,
      };

      // JSAPI 支付需要传递 openid
      if (tradeType === "JSAPI") {
        if (!this.openid) {
          this.$message.error("未获取到微信用户标识，请重新进入页面");
          this.payLoading = false;
          this.inited = true; // 让界面显示
          return;
        }
        query.openid = this.openid;
      }

      this.adapter.getWxOrder(
        query,
        function (tData) {
          const code = tData && tData.code;
          const failed =
            code !== undefined &&
            code !== 0 &&
            String(code) !== "0" &&
            String(code) !== "SUCCESS";
          if (failed || !tData || !tData.out_trade_no) {
            _self.payLoading = false;
            _self.inited = true;
            _self.orderState = "PAYERROR";
            _self.$message.error(
              (tData && (tData.msg || tData.message)) ||
                "创建订单失败，请刷新页面后重试"
            );
            return;
          }
          _self.tradeNo = tData.out_trade_no;
          _self.inited = true;
          _self.payLoading = false;

          if (tradeType === "JSAPI") {
            _self.wxPayParams = {
              appId: tData.appId,
              timeStamp: tData.timeStamp,
              nonceStr: tData.nonceStr,
              package: tData.package,
              signType: tData.signType || "MD5",
              paySign: tData.paySign,
            };
            _self.billDealLink = "";
            _self.mwebUrl = "";

            // 小程序环境：发送支付参数给小程序
            if (_self.isMiniProgram) {
              if (_self.autoPayAfterAuth) {
                _self.autoPayAfterAuth = false;
                setTimeout(() => {
                  _self.handleMiniProgramPay();
                }, 100);
              }
            } else {
              // 公众号环境：如果授权后需要自动支付，则直接调起
              if (_self.autoPayAfterAuth) {
                _self.autoPayAfterAuth = false;
                setTimeout(() => {
                  _self.handleJSAPIPay();
                }, 100);
              }
            }
          } else if (tradeType === "MWEB") {
            _self.mwebUrl = tData.mweb_url;
            _self.billDealLink = _self.mwebUrl;
          } else if (tradeType === "NATIVE") {
            _self.billDealLink = tData.payUrl;
            if (tData.payUrl) {
              setTimeout(() => {
                _self.updateQrCode(tData.payUrl);
              }, 100);
            }
          }

          _self.checkWxPay(tData.out_trade_no);
        },
        undefined,
        function (error) {
          _self.payLoading = false;
          _self.inited = true;
          _self.$message.error(
            "创建订单失败：" + (error.message || "未知错误")
          );
        }
      );
    },

    // 移动端支付入口（根据环境调用JSAPI、跳转MWEB或小程序支付）
    handleMobilePay() {
      if (this.orderState === "SUCCESS") {
        this.$message.info("订单已完成支付");
        return;
      }

      // 小程序环境
      if (this.isMiniProgram) {
        if (!this.wxPayParams) {
          // 还没创建订单，先创建
          this.$message("create bill");
          this.updateProductBill();
        } else {
          this.handleMiniProgramPay();
        }
        return;
      }

      // 公众号微信环境
      if (this.isWechat) {
        if (!this.openid) {
          this.pendingPay = true;
          this.pendingProductId = this.selected;
          this.redirectToAuth();
          return;
        }
        if (!this.wxReady && !this.wxConfigError) {
          this.$message.warning("微信支付环境初始化中，请稍后再试");
          return;
        }
        if (this.wxConfigError) {
          this.fallbackToMwebPay();
          return;
        }
        this.handleJSAPIPay();
      } else {
        // 非微信移动端：跳转MWEB支付
        if (!this.billDealLink && !this.mwebUrl) {
          this.$message.error("支付链接无效，请重新选择套餐");
          return;
        }
        const payUrl = this.mwebUrl || this.billDealLink;
        sessionStorage.setItem("pendingOrderNo", this.tradeNo);
        sessionStorage.setItem("pendingOrderTime", Date.now());
        window.location.href = payUrl;
      }
    },

    // 小程序支付处理
    handleMiniProgramPay() {
      if (!this.wxPayParams) {
        this.$message.error("支付参数缺失，请重新选择套餐");
        return;
      }
      if (!this.miniProgramReady) {
        this.$message.warning("小程序通信环境未就绪，请稍后再试");
        return;
      }
      this.payLoading = true;
      this.sendPayParamsToMiniProgram(this.wxPayParams);
    },

    // 发送支付参数给小程序
    sendPayParamsToMiniProgram(params) {
      if (!window.wx || !window.wx.miniProgram) {
        console.error("小程序 JSSDK 未就绪");
        this.payLoading = false;
        this.$message.error("无法调起支付，请重试");
        return;
      }

      window.wx.miniProgram.postMessage({
        data: {
          type: "pay",
          params: params,
        },
      });

      let queryString = new URLSearchParams(params).toString();

      try {
        wx.miniProgram.navigateTo({
          url: `/pages/pay/pay?${queryString}`,
          success: function (res) {
            console.log("跳转成功", res);
            this.$message("跳转成功");
          },
          fail: function (err) {
            console.log("跳转失败", err);
            // 可以在这里处理失败逻辑，比如提示用户
            this.$message("跳转失败 " + err);
          },
        });
      } catch (e) {
        this.$message("failed to  pay.js: " + e.toString());
      }
    },

    // 处理小程序返回的支付结果
    handleMiniProgramPayResult(data) {
      this.$message("get feedback: ", data.result);
      if (data.result === "success") {
        // 轮询确认订单状态（后端通知可能延迟）
        this.checkWxPay(this.tradeNo, 500);
        this.$message.success("支付成功");
        if (typeof gtag === 'function') {
          gtag('event', 'recharge_success');
        }
      } else {
        this.payLoading = false;
        this.$message.error(data.errMsg || "支付失败");
        if (data.errMsg && data.errMsg.indexOf("cancel") !== -1) {
          this.$message.info("用户取消支付");
        }
      }
    },

    // JSAPI支付（公众号环境）
    handleJSAPIPay() {
      if (!this.wxPayParams) {
        this.$message.error("支付参数缺失，请重新选择套餐");
        return;
      }
      if (!window.wx) {
        this.$message.error("微信支付SDK未加载");
        return;
      }
      if (!this.wxReady) {
        this.$message.warning("微信支付环境未就绪，请稍后再试");
        return;
      }

      this.payLoading = true;
      const params = this.wxPayParams;
      wx.chooseWXPay({
        timestamp: params.timeStamp,
        nonceStr: params.nonceStr,
        package: params.package,
        signType: params.signType,
        paySign: params.paySign,
        success: (res) => {
          console.log("JSAPI支付成功", res);
          this.checkWxPay(this.tradeNo, 500);
        },
        fail: (err) => {
          console.error("JSAPI支付失败", err);
          this.payLoading = false;
          if (err.errMsg && err.errMsg.indexOf("cancel") !== -1) {
            this.$message.info("用户取消支付");
          } else {
            this.$message.error("支付失败：" + (err.errMsg || "未知错误"));
            if (confirm("微信支付调起失败，是否尝试使用H5支付？")) {
              this.fallbackToMwebPay();
            }
          }
        },
        cancel: () => {
          this.payLoading = false;
          this.$message.info("取消支付");
        },
      });
    },

    // 降级到H5支付（MWEB）
    fallbackToMwebPay() {
      if (!this.billDealLink && !this.mwebUrl) {
        this.$message.info("正在切换支付方式，请稍后");
        const originalWechatFlag = this.isWechat;
        this.isWechat = false;
        this.updateProductBill();
        setTimeout(() => {
          this.isWechat = originalWechatFlag;
        }, 500);
      } else {
        const payUrl = this.mwebUrl || this.billDealLink;
        sessionStorage.setItem("pendingOrderNo", this.tradeNo);
        sessionStorage.setItem("pendingOrderTime", Date.now());
        window.location.href = payUrl;
      }
    },

    cancleOrder() {
      if (!this.tradeNo) return;
      this.adapter.cancleOrder({ tradeNo: this.tradeNo }, function (tData) {
        console.log("取消订单成功", tData);
      });
    },

    updateQrCode(content) {
      const el = this.$refs.qrCodeContainer;
      if (!el) return;
      $(el).html("");
      const size = Math.min(el.clientWidth - 23, el.clientHeight - 23);
      if (typeof $(el).qrcode === "function") {
        $(el).qrcode({
          render: "canvas",
          text: content,
          width: size,
          height: size,
          background: "#ffffff",
          foreground: "#000000",
        });
      } else {
        console.error("QRCode plugin not loaded");
        el.innerHTML =
          '<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:12px;color:#999;">请刷新重试</div>';
      }
    },

    checkWxPay(tradeNo, interval = 3000) {
      if (!tradeNo) return;
      clearTimeout(this.timer);
      const _self = this;
      this.adapter.checkWxPay({ out_trade_no: tradeNo }, function (d) {
        d = d || {};
        _self.orderState = d.tradeState;

        if (d.tradeState === "SUCCESS") {
          // 后端在认领订单时就把 tradeState 置为 SUCCESS，随后才把积分入账
          // （status: crediting → credited）。未 credited 时先继续轮询几百毫秒，
          // 等积分真正入账后再回调 successCallback，避免刷新右上角时拿到旧余额。
          if (d.status && d.status !== "credited" && !d.timeout) {
            _self.timer = setTimeout(() => {
              _self.checkWxPay(tradeNo, 500);
            }, 500);
            return;
          }
          if (typeof _self.successCallback === "function") {
            _self.successCallback(d);
          }
          clearTimeout(_self.timer);
          _self.payLoading = false;
          sessionStorage.removeItem("pendingOrderNo");
          sessionStorage.removeItem("pendingOrderTime");
        } else if (d.tradeState === "CLOSED" || d.tradeState === "PAYERROR") {
          clearTimeout(_self.timer);
          _self.payLoading = false;
        } else if (!d.timeout) {
          _self.timer = setTimeout(() => {
            _self.checkWxPay(tradeNo, interval);
          }, interval);
        } else {
          _self.orderState = "TIMEOUT";
          _self.payLoading = false;
        }
      });
    },

    checkPendingOrder() {
      const pendingNo = sessionStorage.getItem("pendingOrderNo");
      const pendingTime = sessionStorage.getItem("pendingOrderTime");
      if (
        pendingNo &&
        pendingTime &&
        Date.now() - parseInt(pendingTime) < 30 * 60 * 1000
      ) {
        this.tradeNo = pendingNo;
        this.checkWxPay(pendingNo, 2000);
        this.$message.info("检测到未完成的订单，正在查询支付状态...");
        return true;
      } else {
        sessionStorage.removeItem("pendingOrderNo");
        sessionStorage.removeItem("pendingOrderTime");
        return false;
      }
    },
  },

  activated() {
    this.checkPendingOrder();
  },
};
</script>

<style scoped>
/* 充值弹窗：内容区独立滚动，支付栏固定在对话框底部 */
.recharge-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

.recharge-paybar {
  flex: 0 0 auto;
  margin-top: 12px;
  padding-top: 12px;
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
  border-top: 1px solid #e5e7eb;
  background: #ffffff;
  position: relative;
  z-index: 2;
}

.recharge-qr-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: #ffffff;
  color: #9ca3af;
  font-size: 12px;
  text-align: center;
}

/* 移动端适配样式 */
@media (max-width: 768px) {
  .tw-p-5 {
    padding: 1rem;
  }

  .tw-text-2xl {
    font-size: 1.25rem;
  }

  .tw-text-lg {
    font-size: 1rem;
  }

  /* 移动端两列套餐卡：收窄内边距，积分数字随屏宽缩放，避免 320px 下换行 */
  .recharge-card .el-card__body {
    padding: 12px 10px;
  }

  .recharge-amount {
    display: flex;
    align-items: baseline;
    flex-wrap: nowrap;
    white-space: nowrap;
    font-size: clamp(15px, 4.4vw, 20px);
    line-height: 1.25;
  }

  .recharge-amount-unit {
    flex: 0 0 auto;
    margin-left: 2px;
    font-size: 0.75rem;
  }
}

/* 选中卡片样式优化 */
.el-card[active="true"] {
  border-color: #10b981;
}
</style>
