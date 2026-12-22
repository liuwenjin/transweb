<template>
  <div class="agentCreatorRoot appleRoot" data-edit-id="1">
    <div class="appleShell" data-edit-id="72">
      <!-- 1. 状态提示框（跨状态复用） -->
      <div
        v-if="statusMessage && step !== 'result'"
        class="appleNotice"
        :role="statusType === 'error' ? 'alert' : 'status'"
        aria-live="polite"
        :class="{
          'appleNotice--success': statusType === 'success',
          'appleNotice--error': statusType === 'error',
          'appleNotice--info': statusType === 'info',
        }"
        data-edit-id="7"
      >
        <i
          :class="{
            'el-icon-circle-check': statusType === 'success',
            'el-icon-warning': statusType === 'error',
            'el-icon-info': statusType === 'info',
          }"
          class="appleNotice__icon"
          data-edit-id="8"
        ></i>
        <span data-edit-id="9">{{ statusMessage }}</span>
      </div>

      <!-- 2. 主内容展示区（占用剩余所有空间） -->
      <main class="appleBody" data-edit-id="10">
        <!-- 视图 A：初始化状态 -->
        <div v-if="step === 'init'" class="appleStage" data-edit-id="11">
          <div class="appleCard" data-edit-id="12">
            <!-- 文档选择区 -->
            <div class="appleField" data-edit-id="16">
              <div
                class="appleDropzone"
                :class="{
                  'appleDropzone--active': !!selectedDoc,
                  'appleDropzone--invalid': !!selectedDoc && !!docIssue,
                  'appleDropzone--dragging': dragDepth > 0,
                }"
                role="button"
                tabindex="0"
                :aria-label="dropzoneAriaLabel"
                @click="triggerFilePicker"
                @keydown.enter.prevent="triggerFilePicker"
                @keydown.space.prevent="triggerFilePicker"
                @dragenter.prevent="onDragEnter"
                @dragover.prevent
                @dragleave.prevent="onDragLeave"
                @drop.prevent="onDrop"
                data-edit-id="17"
              >
                <div class="appleDropzone__glyph" data-edit-id="18">
                  <i
                    class="el-icon-upload2"
                    :class="selectedDoc ? 'is-active' : ''"
                    data-edit-id="92"
                  ></i>
                </div>

                <!-- 文件解析中：加载提示 -->
                <div
                  v-if="parsingFile"
                  class="appleDropzone__parsing"
                  data-edit-id="118"
                >
                  <div
                    class="appleSpinner appleSpinner--sm"
                    data-edit-id="119"
                  ></div>
                  <p class="appleDropzone__action" data-edit-id="120">
                    {{ t("drop.parsing") }}
                  </p>
                  <p class="appleDropzone__hint" data-edit-id="121">
                    {{ t("drop.parsingHint") }}
                  </p>
                </div>

                <div
                  v-else-if="!selectedDoc"
                  class="appleDropzone__empty"
                  data-edit-id="19"
                >
                  <p class="appleDropzone__action" data-edit-id="94">
                    <span class="appleDropzone__link" data-edit-id="20">{{
                      t("drop.click")
                    }}</span>
                    {{ t("drop.or") }}
                  </p>
                  <p class="appleDropzone__hint" data-edit-id="21">
                    {{ t("drop.hint") }}
                  </p>
                  <p class="appleDropzone__limits" data-edit-id="122">
                    {{
                      t("drop.limitsInline", {
                        size: formatSize(limits.fileBytes),
                        chars: formatNumber(limits.maxDocChars),
                      })
                    }}
                  </p>
                </div>

                <div v-else class="appleDropzone__file" data-edit-id="22">
                  <div class="appleDropzone__row" data-edit-id="23">
                    <i
                      class="el-icon-document appleDropzone__fileIcon"
                      data-edit-id="24"
                    ></i>
                    <span class="appleDropzone__name" data-edit-id="25">{{
                      selectedDoc.name
                    }}</span>
                    <span class="appleDropzone__size" data-edit-id="26">
                      ({{ formatSize(selectedDoc.size) }})
                    </span>
                  </div>

                  <!--
                    上传结果：成功只确认「已上传 + 文件信息」，
                    不预报任何进度，生成必须由用户点击下方按钮触发。
                  -->
                  <div
                    class="appleUploadState"
                    :class="{ 'appleUploadState--error': !!docIssue }"
                    :role="docIssue ? 'alert' : 'status'"
                    :aria-live="docIssue ? 'assertive' : 'polite'"
                    data-edit-id="128"
                  >
                    <i
                      class="appleUploadState__icon"
                      :class="
                        docIssue ? 'el-icon-warning' : 'el-icon-circle-check'
                      "
                      data-edit-id="129"
                    ></i>
                    <span class="appleUploadState__text" data-edit-id="130">
                      {{ docIssue ? docIssueMessage : t("drop.uploaded") }}
                    </span>
                  </div>

                  <p class="appleDocInfo" data-edit-id="131">
                    <span data-edit-id="132">{{
                      t("drop.fileSize", {
                        size: formatSize(selectedDoc.size),
                      })
                    }}</span>
                    <span class="appleDocInfo__sep" aria-hidden="true">·</span>
                    <span data-edit-id="133">{{
                      t("drop.textChars", {
                        chars: formatNumber(selectedDoc.chars),
                      })
                    }}</span>
                  </p>

                  <p class="appleDropzone__hint" data-edit-id="27">
                    {{ t("drop.repick") }}
                  </p>

                  <p
                    v-if="!docIssue"
                    class="appleDropzone__hint appleDropzone__hint--next"
                    data-edit-id="134"
                  >
                    {{ t("drop.uploadedHint") }}
                  </p>
                  <p
                    v-else
                    class="appleDropzone__hint appleDropzone__hint--fix"
                    data-edit-id="135"
                  >
                    {{ t("drop.fixHint") }}
                  </p>
                </div>
              </div>

              <!-- 隐藏的原生文件输入 -->
              <input
                ref="fileInput"
                type="file"
                class="appleHiddenInput"
                accept=".md,.txt,.pdf,.docx"
                @change="handleFileChange"
                data-edit-id="28"
              />
            </div>

            <!-- 确认创建按钮 + 信任计费微文案 -->
            <el-button
              type="primary"
              class="appleBtn appleBtn--primary appleBtn--block"
              :disabled="!canGenerate"
              :title="canGenerate ? '' : docIssueMessage || t('status.needDoc')"
              @click="handleCreate"
              data-edit-id="29"
            >
              <i class="el-icon-magic-stick" data-edit-id="30"></i>
              {{ ctaLabel }}
            </el-button>

            <p class="appleTrustNote" data-edit-id="115">
              {{ t("trust.note") }}
            </p>
          </div>
        </div>

        <!-- 视图 B：等待状态 -->
        <div
          v-else-if="step === 'waiting'"
          class="appleStage"
          data-edit-id="31"
        >
          <div class="appleWait" data-edit-id="32">
            <!-- generateProgressApp 挂载容器：始终存在，供 webCpu.updateView 注入 -->
            <div
              ref="waitingStepArea"
              class="appleWait__app"
              data-edit-id="116"
            ></div>

            <!-- 加载等待提示：generateProgressApp 加载渲染前与过程中显示 -->
            <transition name="appleWaitFade">
              <div
                v-if="!progressAppReady"
                class="appleWait__loading"
                data-edit-id="117"
              >
                <div class="appleSpinner" data-edit-id="33"></div>
                <h3 class="appleWait__title" data-edit-id="35">
                  {{ t("wait.title") }}
                </h3>
                <p class="appleWait__desc" data-edit-id="36">
                  {{ t("wait.desc") }}
                </p>

                <!-- 进度提示条 -->
                <div class="appleProgress" data-edit-id="37">
                  <el-progress
                    :percentage="progress"
                    :stroke-width="8"
                    color="#00703c"
                    :show-text="false"
                    data-edit-id="38"
                  ></el-progress>
                  <p class="appleProgress__text" data-edit-id="39">
                    {{ progressText }}
                  </p>
                </div>
              </div>
            </transition>
          </div>
        </div>

        <!-- 视图 C：结果显示 -->
        <div v-else class="appleStage" data-edit-id="40">
          <div class="appleCard appleCard--result" data-edit-id="41">
            <!-- 成功标识 + Agent 名称 / 一句话描述 -->
            <div
              class="appleCard__intro appleCard__intro--center"
              data-edit-id="42"
            >
              <div class="appleResultHead" data-edit-id="137">
                <div class="appleBadge appleBadge--success" data-edit-id="43">
                  <svg
                    class="appleBadge__check"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    focusable="false"
                    data-edit-id="44"
                  >
                    <path
                      d="M5 12.4 10.2 17.6 19 7.2"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.4"
                      stroke-linecap="square"
                    />
                  </svg>
                </div>
                <button
                  type="button"
                  class="appleBackBtn"
                  @click="handleBack"
                  data-edit-id="69"
                >
                  <i
                    class="el-icon-refresh-left"
                    aria-hidden="true"
                    data-edit-id="70"
                  ></i>
                  <span>{{ t("result.back") }}</span>
                </button>
              </div>
              <h2 class="appleTitle appleTitle--sm" data-edit-id="45">
                {{ agentName || t("result.created") }}
              </h2>
              <p class="appleSubtitle" data-edit-id="46">
                {{ agentIdentity || t("result.ready") }}
              </p>
            </div>

            <!-- URL + 二维码 双栏 -->
            <div class="appleResult" data-edit-id="47">
              <!-- 左：URL 展示与操作 -->
              <div class="appleResult__main" data-edit-id="48">
                <span class="appleLabel" data-edit-id="49">{{
                  t("result.urlLabel")
                }}</span>
                <div class="appleUrl" data-edit-id="50">{{ shareUrl }}</div>

                <div class="appleBtnRow" data-edit-id="51">
                  <el-button
                    class="appleBtn appleBtn--secondary"
                    @click="handleCopyUrl"
                    data-edit-id="52"
                  >
                    <i class="el-icon-document-copy" data-edit-id="53"></i>
                    {{ t("result.copy") }}
                  </el-button>
                  <a
                    :href="shareUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="appleBtn appleBtn--link"
                    data-edit-id="54"
                  >
                    <span class="appleBtn__label" data-edit-id="55">{{
                      t("result.open")
                    }}</span>
                  </a>
                </div>
              </div>

              <!-- 右：二维码 -->
              <div class="appleResult__side" data-edit-id="56">
                <span class="appleLabel" data-edit-id="57">{{
                  t("result.qrLabel")
                }}</span>
                <div class="appleQr" data-edit-id="58">
                  <div
                    v-if="qrCodeDataUrl"
                    class="appleQr__img"
                    data-edit-id="59"
                  >
                    <img
                      :src="qrCodeDataUrl"
                      alt="Agent QR Code"
                      data-edit-id="60"
                    />
                  </div>
                  <div v-else class="appleQr__empty" data-edit-id="61">
                    <i class="el-icon-picture-outline" data-edit-id="62"></i>
                  </div>
                </div>
                <span class="appleQr__hint" data-edit-id="63">{{
                  t("result.qrHint")
                }}</span>
              </div>
            </div>

            <!-- 本次生成消耗：点击唤起气泡浮窗 -->
            <div class="appleUsageWrap" ref="usageWrap" data-edit-id="95">
              <button
                class="appleUsageTrigger"
                type="button"
                :aria-expanded="showUsage ? 'true' : 'false'"
                aria-controls="usagePopover"
                @click="toggleUsage"
                data-edit-id="96"
              >
                <i class="el-icon-info" data-edit-id="97"></i>
                <span data-edit-id="98">{{ t("usage.trigger") }}</span>
              </button>

              <transition name="appleFade">
                <div
                  v-show="showUsage"
                  ref="usagePopover"
                  id="usagePopover"
                  class="appleUsagePopover"
                  :class="{ 'appleUsagePopover--up': popoverUp }"
                  role="dialog"
                  :aria-label="t('usage.title')"
                  data-edit-id="99"
                >
                  <div class="appleUsagePopover__head" data-edit-id="100">
                    <span data-edit-id="101">{{ t("usage.title") }}</span>
                    <button
                      class="appleUsagePopover__close"
                      type="button"
                      :aria-label="t('usage.close')"
                      @click="closeUsage"
                      data-edit-id="102"
                    >
                      <span data-edit-id="103"></span>
                      <span data-edit-id="104"></span>
                    </button>
                  </div>

                  <div class="appleUsagePopover__list" data-edit-id="105">
                    <div class="appleUsagePopover__row" data-edit-id="106">
                      <span class="appleUsagePopover__label" data-edit-id="107"
                        >{{ t("usage.points")
                        }}<small>{{ t("usage.pointsUnit") }}</small></span
                      >
                      <strong
                        class="appleUsagePopover__value"
                        data-edit-id="108"
                        >{{ formatNumber(pointsCost) }}</strong
                      >
                    </div>

                    <div class="appleUsagePopover__row" data-edit-id="109">
                      <span class="appleUsagePopover__label" data-edit-id="110"
                        >{{ t("usage.output")
                        }}<small>{{ t("usage.outputUnit") }}</small></span
                      >
                      <strong
                        class="appleUsagePopover__value"
                        data-edit-id="111"
                        >{{ formatNumber(completion_tokens) }}</strong
                      >
                    </div>

                    <div class="appleUsagePopover__row" data-edit-id="112">
                      <span class="appleUsagePopover__label" data-edit-id="113"
                        >{{ t("usage.input")
                        }}<small>{{ t("usage.inputUnit") }}</small></span
                      >
                      <strong
                        class="appleUsagePopover__value"
                        data-edit-id="114"
                        >{{ formatNumber(prompt_tokens) }}</strong
                      >
                    </div>
                  </div>
                </div>
              </transition>
            </div>

            <!-- 底部操作 -->
            <div class="appleBtnRow appleBtnRow--footer" data-edit-id="64">
              <el-button
                class="appleBtn appleBtn--secondary appleQrDownloadBtn"
                :disabled="!qrCodeDataUrl"
                @click="handleDownloadQrCode"
                data-edit-id="65"
              >
                <i class="el-icon-picture-outline" data-edit-id="66"></i>
                {{ t("result.downloadQr") }}
              </el-button>
              <el-button
                class="appleBtn appleBtn--secondary"
                :loading="downloadingAgent"
                @click="handleDownloadAgentPage"
                data-edit-id="67"
              >
                <i class="el-icon-download" data-edit-id="68"></i>
                {{ t("result.downloadPage") }}
              </el-button>
            </div>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

<script>
export default {
  name: "AgentCreator",
  data: function () {
    return {
      // 流程状态机：init -> waiting -> result
      step: "init",
      // 当前语言：zh / en（由父页面 creator.html 通过 window.__APP_LANG__ 与 applangchange 事件驱动）
      lang: "zh",
      // 上传约束：最终以「文件大小」和「正文字符数」两个具体数值限定。
      // 文件大小 20MB 是浏览器本地解析上限（FileReader / pdf.js / mammoth），
      // 文件不会整份上传，因此这不是 HTTP 上传限制。
      // 正文 100,000 字符：128K 上下文预留提示词/输出后约 104K tokens，
      // 按最保守的 1 token/字符折算并向下取整；10 万字符经 URL 编码后
      // 最坏约 900KB，低于服务端 3MB 请求上限，requestBytes 仅作防御性兜底。
      UPLOAD_LIMITS: {
        // 浏览器本地解析的文件大小上限（不代表 HTTP 上传限制）
        fileBytes: 20 * 1024 * 1024,
        // 最终对用户生效的正文长度上限：按字符数计算
        maxDocChars: 100000,
        // 服务端 express.json / express.urlencoded 的真实上限，仅作防御性兜底
        requestBytes: 3 * 1024 * 1024,
        requestHeadroomBytes: 8 * 1024,
      },
      COPY: {
        zh: {
          "drop.click": "点击选择文档",
          "drop.or": "或将文件拖拽到此处",
          "drop.hint":
            "支持 .md / .txt / .pdf / .docx",
          "drop.repick": "点击可重新选择文档",
          "drop.parsing": "正在解析文档…",
          "drop.parsingHint": "正在读取并解析文档内容，请稍候…",
          "drop.ariaEmpty":
            "选择或拖拽文档到此处；支持 md、txt、pdf、docx，单个文件 ≤ {size}，正文 ≤ {chars} 字符",
          "drop.ariaSelected":
            "上传成功：{name}，正文 {chars} 字符，点击可重新选择",
          "drop.limitsInline":
            "上传限制：文件 ≤ {size} · 正文 ≤ {chars} 字符",
          "drop.uploaded": "上传成功",
          "drop.uploadedHint": "文件已就绪，点击下方按钮开始生成",
          "drop.fileSize": "文件 {size}",
          "drop.textChars": "正文 {chars} 字符",
          "drop.fixHint":
            "建议按章节拆分为多份资料，或删除图片 / 附件后重新导出 PDF / DOCX。",
          "cta.generate": "立即一键生成 AI 助教",
          "cta.selectFirst": "请先选择文档",
          "cta.fixDoc": "请调整文档后重试",
          "trust.note":
            "按实际用量计费 · 闲置零成本 · 生成后展示积分与用量明细",
          "wait.title": "Agent 正在创建中",
          "wait.desc":
            "正在解析文档并生成智能体，请稍候，完成后将自动展示结果…",
          "result.created": "Agent 创建成功",
          "result.ready": "智能体已就绪，可通过以下方式访问与分发",
          "result.urlLabel": "Agent 访问地址",
          "result.copy": "复制链接",
          "result.open": "打开预览",
          "result.qrLabel": "扫码访问",
          "result.qrHint": "手机扫码即可体验",
          "usage.trigger": "查看本次消耗",
          "usage.title": "本次生成消耗",
          "usage.close": "关闭",
          "usage.points": "消费积分",
          "usage.pointsUnit": "POINTS",
          "usage.output": "输出 Token",
          "usage.outputUnit": "COMPLETION",
          "usage.input": "输入 Token",
          "usage.inputUnit": "PROMPT",
          "result.downloadQr": "下载二维码",
          "result.downloadPage": "下载 Agent 网页",
          "result.back": "返回重新创建",
          "status.unsupported": "不支持的文件类型：{ext}",
          "status.docLegacy": "旧版 .doc 暂不支持，请另存为 .docx 后重试",
          "status.tooLarge": "文件 {size}，超过 {limit} 上限",
          "status.tooLong":
            "正文 {chars} 字符，超过 {limit} 字符上限，请拆分或精简",
          "status.tooManyBytes":
            "正文编码后约 {size}，超过服务端 {limit} 请求上限，请拆分文档",
          "status.emptyDoc":
            "未从文档中提取到文字，可能是扫描版 PDF；请换用可复制文字的文档，或先做 OCR",
          "status.selected": "已选择文档：{name} · {chars} 字符",
          "status.needDoc": "请先选择一份文档",
          "status.parseFail": "文档解析失败，请确认文件可正常打开后重试",
          "progress.parsing": "解析文档...",
          "progress.done": "创建完成",
          "copy.ok": "Agent URL 已成功复制到剪贴板",
          "copy.okShort": "Agent URL 已复制",
          "copy.fail": "复制失败，请手动选择复制",
          "copy.failShort": "复制失败",
          "download.fail": "下载失败，请重试",
          "step.title": "正在构建你的Agent…",
          "step.s1": "构建知识库",
          "step.s2": "生成基础信息",
          "step.s3": "生成人设信息",
          "step.s4": "加载Agent模板",
          "step.s5": "合成Agent应用",
        },
        en: {
          "drop.click": "Choose a document",
          "drop.or": "or drag a file here",
          "drop.hint":
            "Supports .md / .txt / .pdf / .docx",
          "drop.repick": "Click to choose another document",
          "drop.parsing": "Parsing document…",
          "drop.parsingHint": "Reading and parsing the document, please wait…",
          "drop.ariaEmpty":
            "Choose or drag a document here. Supports md, txt, pdf and docx, up to {size} per file and {chars} characters of text",
          "drop.ariaSelected":
            "Uploaded: {name}, {chars} characters. Click to choose another document",
          "drop.limitsInline":
            "Limits: {size} per file · {chars} characters",
          "drop.uploaded": "Upload complete",
          "drop.uploadedHint":
            "Your document is ready — click the button below to start generating",
          "drop.fileSize": "File {size}",
          "drop.textChars": "{chars} characters",
          "drop.fixHint":
            "Split the document by chapter, or remove images/attachments and export again as PDF / DOCX.",
          "cta.generate": "Generate your AI assistant now",
          "cta.selectFirst": "Choose a document first",
          "cta.fixDoc": "Adjust the document to continue",
          "trust.note":
            "Pay only for actual usage · Zero cost when idle · Usage breakdown shown after creation",
          "wait.title": "Creating your agent…",
          "wait.desc":
            "Parsing your document and building the agent. This only takes a moment — results appear automatically.",
          "result.created": "Agent created",
          "result.ready": "Your agent is ready. Access and share it below.",
          "result.urlLabel": "Agent URL",
          "result.copy": "Copy link",
          "result.open": "Open preview",
          "result.qrLabel": "Scan to access",
          "result.qrHint": "Scan with your phone to try it",
          "usage.trigger": "View usage",
          "usage.title": "Usage for this build",
          "usage.close": "Close",
          "usage.points": "Points",
          "usage.pointsUnit": "POINTS",
          "usage.output": "Output tokens",
          "usage.outputUnit": "COMPLETION",
          "usage.input": "Input tokens",
          "usage.inputUnit": "PROMPT",
          "result.downloadQr": "Download QR code",
          "result.downloadPage": "Download agent page",
          "result.back": "Create another",
          "status.unsupported": "Unsupported file type: {ext}",
          "status.docLegacy":
            "Legacy .doc is not supported. Save it as .docx and try again",
          "status.tooLarge": "File is {size}, over the {limit} limit",
          "status.tooLong":
            "The text is {chars} characters, over the {limit}-character limit. Split or shorten it",
          "status.tooManyBytes":
            "The encoded text is about {size}, over the {limit} server request limit. Please split the document",
          "status.emptyDoc":
            "No text could be extracted — this may be a scanned PDF. Use a text-based document or run OCR first",
          "status.selected": "Selected: {name} · {chars} characters",
          "status.needDoc": "Please choose a document first",
          "status.parseFail":
            "Failed to parse the document — check that it opens correctly and try again",
          "progress.parsing": "Parsing document…",
          "progress.done": "Done",
          "copy.ok": "Agent URL copied to clipboard",
          "copy.okShort": "Agent URL copied",
          "copy.fail": "Copy failed — please copy manually",
          "copy.failShort": "Copy failed",
          "download.fail": "Download failed — please try again",
          "step.title": "Building your agent…",
          "step.s1": "Building knowledge base",
          "step.s2": "Generating profile",
          "step.s3": "Creating persona",
          "step.s4": "Loading agent template",
          "step.s5": "Assembling agent app",
        },
      },
      selectedDoc: null,
      // { name, size, rawFile, content, chars, payloadBytes, blank }
      // 文件是否正在解析（true 时显示加载提示并禁用生成按钮）
      parsingFile: false,
      agentUrl: "",
      agentId: "",
      // Agent 名称与一句话描述（来自 roleProfile）
      agentName: "",
      agentIdentity: "",
      qrCodeDataUrl: "",
      downloadingAgent: false,
      statusMessage: "",
      // 消耗明细气泡浮窗的展开状态与朝向（下方空间不足时上翻）
      showUsage: false,
      popoverUp: false,
      pointsCost: 0,
      completion_tokens: 0,
      prompt_tokens: 0,
      statusType: "info",
      // 等待状态模拟进度
      progress: 0,
      progressText: "解析文档...",
      // generateProgressApp 是否已完成加载渲染（false 时显示加载等待提示）
      progressAppReady: false,
      // 拖拽悬停深度（用于高亮拖放区）
      dragDepth: 0,
      title: "Agent Creator",
      icon: "聊",
      introduce: "输入文档，生成相应的 Agent。",
      query: { documentId: "9fa4dfa60f9844cfe3d1d78a89b6028f" },
      defaultTemplate: "",
    };
  },
  computed: {
    // 运行时限制：用户最终看到的只有文件大小与正文字符数
    limits: function () {
      return {
        fileBytes: this.UPLOAD_LIMITS.fileBytes,
        maxDocChars: this.UPLOAD_LIMITS.maxDocChars,
        // 防御性兜底：正常情况下 10 万字符编码后远小于 3MB
        maxPayloadBytes:
          this.UPLOAD_LIMITS.requestBytes -
          this.UPLOAD_LIMITS.requestHeadroomBytes,
      };
    },
    // 文档超限原因：empty / chars / bytes（空字符串表示可生成）
    docIssue: function () {
      const doc = this.selectedDoc;
      if (!doc) return "";
      if (doc.blank) return "empty";
      if (doc.chars > this.limits.maxDocChars) return "chars";
      if (doc.payloadBytes > this.limits.maxPayloadBytes) return "bytes";
      return "";
    },
    docIssueMessage: function () {
      const doc = this.selectedDoc;
      if (!doc || !this.docIssue) return "";
      if (this.docIssue === "empty") return this.t("status.emptyDoc");
      if (this.docIssue === "chars") {
        return this.t("status.tooLong", {
          chars: this.formatNumber(doc.chars),
          limit: this.formatNumber(this.limits.maxDocChars),
        });
      }
      return this.t("status.tooManyBytes", {
        size: this.formatSize(doc.payloadBytes),
        limit: this.formatSize(this.limits.maxPayloadBytes, 2),
      });
    },
    canGenerate: function () {
      return !!this.selectedDoc && !this.parsingFile && !this.docIssue;
    },
    // 按钮文案随状态变化，避免禁用时仍显示“立即生成”造成误解
    ctaLabel: function () {
      if (this.parsingFile) return this.t("drop.parsing");
      if (!this.selectedDoc) return this.t("cta.selectFirst");
      if (this.docIssue) return this.t("cta.fixDoc");
      return this.t("cta.generate");
    },
    dropzoneAriaLabel: function () {
      if (!this.selectedDoc) {
        return this.t("drop.ariaEmpty", {
          size: this.formatSize(this.limits.fileBytes),
          chars: this.formatNumber(this.limits.maxDocChars),
        });
      }
      // 超限文档不播报「上传成功」，直接给出原因与修复方向
      if (this.docIssue) {
        return this.selectedDoc.name + " · " + this.docIssueMessage;
      }
      return this.t("drop.ariaSelected", {
        name: this.selectedDoc.name,
        chars: this.formatNumber(this.selectedDoc.chars),
      });
    },
    // 分享地址单一数据源：展示、复制链接、打开预览、二维码、下载网页均读取该值，保证完全一致
    shareUrl: function () {
      return (this.agentUrl || "").trim();
    },
  },
  watch: {
    // 地址变化时重新生成二维码，确保二维码始终与展示地址一致
    agentUrl: function (val) {
      if (val) {
        this.generateQrCode(this.shareUrl);
      } else {
        this.qrCodeDataUrl = "";
      }
    },
  },
  beforeUnmount: function () {
    document.removeEventListener("mousedown", this.handleGlobalClick);
    document.removeEventListener("keydown", this.handleGlobalKey);
    window.removeEventListener("resize", this.onWindowResize);
    window.removeEventListener("applangchange", this.onLangChange);
  },
  mounted: function () {
    // 与父页面 creator.html 的语言状态保持一致（默认中文）
    this.lang = window.__APP_LANG__ === "en" ? "en" : "zh";
    this.progressText = this.t("progress.parsing");
    window.addEventListener("applangchange", this.onLangChange);

    webCpu.mitt.on("generatePanelClosed", () => {
      this.resetState();
    });
    // 气泡浮窗：点击外部 / 按 ESC 关闭，窗口变化时重算朝向
    document.addEventListener("mousedown", this.handleGlobalClick);
    document.addEventListener("keydown", this.handleGlobalKey);
    window.addEventListener("resize", this.onWindowResize);
  },
  methods: {
    t: function (key, vars) {
      // 优先读取父页面 creator.html 注入的全局词表（单一数据源，含中英文），
      // 未注入时回退到组件内置 this.COPY，保证脱离 creator.html 也能独立渲染。
      var i18n = window.__I18N__ || {};
      var dict = i18n[this.lang] || this.COPY[this.lang] || this.COPY.zh;
      var str =
        dict[key] !== undefined
          ? dict[key]
          : this.COPY[this.lang] && this.COPY[this.lang][key] !== undefined
          ? this.COPY[this.lang][key]
          : this.COPY.zh[key] !== undefined
          ? this.COPY.zh[key]
          : key;
      if (vars) {
        Object.keys(vars).forEach(function (k) {
          str = str.replace(
            new RegExp("\\{" + k + "\\}", "g"),
            String(vars[k])
          );
        });
      }
      return str;
    },
    onLangChange: function (e) {
      this.lang = e && e.detail && e.detail.lang === "en" ? "en" : "zh";
      this.progressText = this.t("progress.parsing");
    },
    triggerFilePicker: function () {
      if (this.parsingFile) return;
      this.$refs.fileInput && this.$refs.fileInput.click();
    },
    handleFileChange: function (e) {
      const file = e.target.files && e.target.files[0];
      if (file) this.validateAndSelect(file);
      // 允许重复选择同一文件
      e.target.value = "";
    },
    handleDrop: function (e) {
      const file = e.dataTransfer && e.dataTransfer.files[0];
      if (file) this.validateAndSelect(file);
    },
    onDragEnter: function () {
      this.dragDepth += 1;
    },
    onDragLeave: function () {
      this.dragDepth = Math.max(0, this.dragDepth - 1);
    },
    onDrop: function (e) {
      this.dragDepth = 0;
      this.handleDrop(e);
    },
    validateAndSelect: async function (file) {
      // 解析期间忽略新的选择，避免两次解析结果互相覆盖
      if (this.parsingFile) return;
      const allowed = [".md", ".txt", ".pdf", ".docx"];
      const name = String(file.name || "");
      const dot = name.lastIndexOf(".");
      const ext = dot > -1 ? name.slice(dot).toLowerCase() : "";
      const limits = this.limits;

      // .doc 是 Word 97-2003 二进制格式，mammoth / pdf.js 无法解析，
      // 与其让用户等到解析失败，不如在入口就给出可执行的提示。
      if (ext === ".doc") {
        this.setStatus(this.t("status.docLegacy"), "error");
        return;
      }
      if (!allowed.includes(ext)) {
        this.setStatus(this.t("status.unsupported", { ext: ext || name }), "error");
        return;
      }
      if (file.size > limits.fileBytes) {
        this.setStatus(
          this.t("status.tooLarge", {
            size: this.formatSize(file.size),
            limit: this.formatSize(limits.fileBytes),
          }),
          "error"
        );
        return;
      }

      this.parsingFile = true;
      this.setStatus(this.t("drop.parsing"), "info");

      try {
        let content = "";
        if (ext === ".txt" || ext === ".md") {
          // 文本类文件：按 UTF-8 读取
          content = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = () => reject(new Error("read fail"));
            reader.readAsText(file, "utf-8");
          });
        } else {
          content = await WebTool.extractTextFromFile(file);
        }

        const metrics = this.measureDoc(content);
        const doc = {
          name: name,
          size: file.size,
          rawFile: file,
          content: content,
          chars: metrics.chars,
          payloadBytes: metrics.payloadBytes,
          blank: metrics.blank,
        };
        // 先落盘再判定：超限文档也要展示文件信息与修复建议，而不是只闪一条错误
        this.selectedDoc = doc;
        // 上传结果（成功 / 超限原因）统一由文档卡片内的状态行呈现，
        // 顶部提示条不再重复；生成必须由用户点击下方按钮触发。
        this.setStatus("", "info");
      } catch (e) {
        this.setStatus(this.t("status.parseFail"), "error");
      } finally {
        this.parsingFile = false;
      }
    },
    // 统计正文字符数，并计算表单编码后的请求体字节数（防御性兜底）
    measureDoc: function (content) {
      const text = String(content == null ? "" : content);
      const chars = text.length;
      // 字符数已超限时无需再构造编码字符串；正常文档最多 10 万字符，编码开销可控
      const payloadBytes =
        chars > this.limits.maxDocChars
          ? 0
          : this.utf8Bytes(this.encodeRequestBody(text));
      return {
        chars: chars,
        payloadBytes: payloadBytes,
        blank: text.trim().length === 0,
      };
    },
    // 模拟浏览器发送表单时的序列化结果；URLSearchParams 与 WebRequest 一致
    encodeRequestBody: function (text) {
      try {
        if (typeof URLSearchParams !== "undefined") {
          const params = new URLSearchParams();
          params.append("context", text);
          return params.toString();
        }
      } catch (e) {}
      try {
        return "context=" + encodeURIComponent(text);
      } catch (e) {
        return text;
      }
    },
    utf8Bytes: function (text) {
      try {
        if (typeof TextEncoder !== "undefined") {
          return new TextEncoder().encode(text).length;
        }
      } catch (e) {}
      try {
        return new Blob([text]).size;
      } catch (e) {
        // 兜底：按最坏情况估算，宁可提前拦截也不把超限请求发出去
        return text.length * 3;
      }
    },
    formatSize: function (bytes, fractionDigits) {
      const num = Number(bytes) || 0;
      if (num < 1024) return `${num} B`;
      if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
      const digits =
        typeof fractionDigits === "number" ? fractionDigits : 1;
      return `${(num / 1024 / 1024).toFixed(digits)} MB`;
    },
    formatNumber: function (value) {
      const num = Number(value);
      if (!isFinite(num)) return "0";
      return num.toLocaleString(this.lang === "en" ? "en-US" : "zh-CN");
    },
    toggleUsage: function () {
      this.showUsage = !this.showUsage;
      if (this.showUsage) {
        this.$nextTick(() => this.positionUsage());
      }
    },
    closeUsage: function () {
      this.showUsage = false;
    },
    positionUsage: function () {
      const pop = this.$refs.usagePopover;
      const wrap = this.$refs.usageWrap;
      if (!pop || !wrap) return;

      const popRect = pop.getBoundingClientRect();
      const wrapRect = wrap.getBoundingClientRect();
      const margin = 8;

      // 气泡挂在上一个滚动窗口（首页 .generator 创建器窗口）里，会被它裁切；
      // 只量 window.innerHeight 不够，边界要取「视口」与「滚动窗口」更靠内的那条
      let host = wrap.parentElement;
      let hostRect = null;
      while (host && host !== document.body) {
        if (/(auto|scroll)/.test(getComputedStyle(host).overflowY)) {
          hostRect = host.getBoundingClientRect();
          break;
        }
        host = host.parentElement;
      }

      const boundsTop = hostRect ? Math.max(0, hostRect.top) : 0;
      const boundsBottom = hostRect
        ? Math.min(window.innerHeight, hostRect.bottom)
        : window.innerHeight;

      const fitsBelow = popRect.bottom <= boundsBottom - margin;
      const roomAbove = wrapRect.top - boundsTop >= popRect.height + 10 + margin;

      // 下方放不下、且上方更宽裕时，改为向上弹出
      this.popoverUp = !fitsBelow && roomAbove;
    },
    onWindowResize: function () {
      if (this.showUsage) this.positionUsage();
    },
    handleGlobalClick: function (e) {
      if (!this.showUsage) return;
      const wrap = this.$refs.usageWrap;
      if (wrap && !wrap.contains(e.target)) this.showUsage = false;
    },
    handleGlobalKey: function (e) {
      if (e.key === "Escape" && this.showUsage) this.showUsage = false;
    },
    handleCreate: function () {
      if (!this.selectedDoc) {
        this.setStatus(this.t("status.needDoc"), "error");
        return;
      }
      // 二次校验：解析完成后限制可能随模型配置变化，避免发出超限请求
      if (this.docIssue) {
        this.setStatus(this.docIssueMessage, "error");
        return;
      }
      this.step = "waiting";
      this.progressAppReady = false;
      this.setStatus("", "info");
      this.$nextTick(() => {
        this.startWaiting();
        aigcInterface.createAgentItem(this.selectedDoc.content, (params) => {
          this.finishCreating(params);
        }, ()=>{
          this.finishStepLoading();
          this.handleBack();
        });
      });
    },
    startWaiting: function () {
      this.startStepLoading();
    },
    finishCreating: async function (params) {
      this.agentId = params.documentId;
      this.agentUrl = params.agent;

      // 汇总两份 rawData 的用量（原写法受运算符优先级影响，`a || 0 + b || 0` 实为 `a || (0 + b) || 0`，无法真正求和）
      const usageA = params.rawData?.[0] || {};
      const usageB = params.rawData?.[1] || {};
      this.pointsCost = (usageA.pointsCost || 0) + (usageB.pointsCost || 0);
      this.completion_tokens =
        (usageA.completion_tokens || 0) + (usageB.completion_tokens || 0);
      this.prompt_tokens =
        (usageA.prompt_tokens || 0) + (usageB.prompt_tokens || 0);

      // 读取 Agent 名称与一句话描述
      const profile = params.roleProfile || {};
      this.agentName = profile.name || "";
      this.agentIdentity = profile.identity || "";

      this.progress = 100;
      this.progressText = this.t("progress.done");

      // 使用 jquery.qrcode 插件生成二维码（统一使用 shareUrl，与展示地址保持一致）
      this.generateQrCode(this.shareUrl);

      this.step = "result";
      this.$emit("created", {
        id: this.agentId,
        url: this.shareUrl,
      });
    },
    generateQrCode: function (text) {
      if (!text || typeof $ === "undefined" || !$.fn || !$.fn.qrcode) {
        this.qrCodeDataUrl = "";
        return;
      }
      try {
        // 渲染到离屏容器，随后从 canvas 提取 dataURL
        const offscreen = document.createElement("div");
        $(offscreen).qrcode({
          width: 256,
          height: 256,
          text: text,
          // 纠错级别，保证扫码成功率
          correctLevel: QRErrorCorrectLevel.M,
        });
        const canvas = offscreen.querySelector("canvas");
        this.qrCodeDataUrl = canvas ? canvas.toDataURL("image/png") : "";
      } catch (e) {
        this.qrCodeDataUrl = "";
      }
    },
    handleCopyUrl: function () {
      const url = this.shareUrl;
      if (!url) return;
      const done = () => {
        this.$message?.success
          ? this.$message.success(this.t("copy.ok"))
          : alert(this.t("copy.okShort"));
      };
      const fail = () => {
        this.$message?.error
          ? this.$message.error(this.t("copy.fail"))
          : alert(this.t("copy.failShort"));
      };
      // 优先使用 WebTool.copyString（兼容非安全上下文），其次 Clipboard API，最后 execCommand 兜底
      if (WebTool && typeof WebTool.copyString === "function") {
        try {
          WebTool.copyString(url);
          done();
          return;
        } catch (e) {}
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(url).then(done).catch(fail);
        return;
      }
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, url.length);
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        ok ? done() : fail();
      } catch (e) {
        fail();
      }
    },
    handleDownloadQrCode: function () {
      if (!this.qrCodeDataUrl) return;
      const link = document.createElement("a");
      link.href = this.qrCodeDataUrl;
      link.download = `agent-qr-${this.agentId || "code"}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    },
    handleDownloadAgentPage: function () {
      if (!this.shareUrl || this.downloadingAgent) return;
      this.downloadingAgent = true;
      try {
        // 生成包裹 iframe 的独立网页文件，src 指向 Agent 访问地址
        const html = this.buildAgentPageHtml(this.shareUrl, this.agentName);
        const blob = new Blob([html], {
          type: "text/html;charset=utf-8",
        });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `agent-${this.agentId || "page"}.html`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
      } catch (e) {
        this.$message?.error
          ? this.$message.error(this.t("download.fail"))
          : alert(this.t("download.fail"));
      } finally {
        this.downloadingAgent = false;
      }
    },
    buildAgentPageHtml: function (url, name) {
      const title = (name || "Agent")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      const safeUrl = (url || "").replace(/"/g, "&quot;");
      return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
    .agent-frame { display: block; width: 100%; height: 100%; border: none; }
  </style>
</head>
<body>
  <iframe class="agent-frame" src="${safeUrl}" allow="clipboard-read; clipboard-write" allowfullscreen></iframe>
</body>
</html>`;
    },
    finishStepLoading: function (callback) {
      let app = webCpu.appConfig.generateProgressApp;
      if (app.card && app.card.task && app.card.task.vueItem) {
        app.card.task.vueItem.done(callback);
      }
    },
    startStepLoading: function () {
      let tData = {
        title: this.t("step.title"),
        expectedDuration: 60 * 1000,
        enabled: true,
        showPercentInline: true,
        steps: [
          this.t("step.s1"),
          this.t("step.s2"),
          this.t("step.s3"),
          this.t("step.s4"),
          this.t("step.s5"),
        ],
      };
      let stepData = {};
      stepData = webCpu.attachAttribute(stepData, tData);
      let elem = this.$refs.waitingStepArea;
      let app = webCpu.appConfig.generateProgressApp;
      app.cardName = "generateProgressPanelCard";
      app.dsl = app.dsl || {};
      app.dsl.data = app.dsl.data || {};
      app.dsl.data.content = stepData || {};
      webCpu.updateView(elem, app, () => {
        // generateProgressApp 加载渲染完成，隐藏加载等待提示
        this.progressAppReady = true;
      });
    },
    handleBack: function () {
      this.resetState();
      this.step = "init";
      this.$emit("back");
    },
    resetState: function () {
      this.agentUrl = "";
      this.step = "init";
      this.agentId = "";
      this.agentName = "";
      this.agentIdentity = "";
      this.qrCodeDataUrl = "";
      this.downloadingAgent = false;
      this.statusMessage = "";
      this.statusType = "info";
      this.showUsage = false;
      this.popoverUp = false;
      this.progressAppReady = false;
    },
    setStatus: function (msg, type = "info") {
      this.statusMessage = msg;
      this.statusType = type;
    },
  },
};
</script>

<style scoped>
/* ============================================================
     原研哉「白与空」设计系统（仅重写样式，未改动模板与交互逻辑）
     ------------------------------------------------------------
     类名沿用 apple* 以保持模板 / :class 绑定 / 编辑锚点不变，
     此处仅替换视觉语言：
     - 纸白 #fafafc / 墨色 #1a1a1e / 淡墨 #6e6e73 / 细线 #e7e7eb
     - 标题思源宋体 + 宽字距；正文 Inter / 无衬线
     - 直角特种纸卡片；主按钮墨色水滴微光；点击 1px 下沉
     ============================================================ */
.appleRoot {
  /* 色彩令牌 */
  --apple-bg: #fafafc;
  --apple-card: #ffffff;
  --apple-text: #1a1a1e;
  --apple-text-2: #6e6e73;
  --apple-text-3: #a5a5aa;

  --apple-blue: #1a1a1e; /* 主色：松烟墨 */
  --apple-blue-hover: #2b2b31;
  --apple-blue-active: #000000;
  --apple-blue-soft: rgba(26, 26, 30, 0.04);
  --apple-blue-ring: rgba(26, 26, 30, 0.16);

  --apple-green: #1a1a1e; /* 成功态收敛为墨色 */
  --apple-green-soft: #f3f3f5;
  --apple-red: #a0554a; /* 印章朱砂，仅用于错误 */
  --apple-red-soft: #f8f3f2;

  --apple-border: #d9d9de;
  --apple-separator: #e7e7eb;
  --apple-field: #f8f8fa;
  --apple-card-border: #ebebef; /* 卡片外框（设计稿 1px solid #EBEBEF） */
  --apple-border-strong: #9999a0; /* 交互悬停时更深的描边 */
  --apple-field-hover: #f4f4f6; /* 悬停 / 选中态的纸面 */
  --apple-line-soft: #c9c9cf; /* 链接下划线等软线条 */
  --apple-card-pad-y: 60px; /* 初始化卡片上下留白（移动端收紧） */

  --apple-shadow-card: 0 20px 70px rgba(20, 20, 30, 0.055),
    0 2px 8px rgba(20, 20, 30, 0.025);
  --apple-shadow-hover: 0 10px 30px rgba(0, 0, 0, 0.13);

  /* 圆角：直角印刷感 */
  --radius-card: 0px;
  --radius-field: 0px;
  --radius-pill: 2px;
  --radius-icon: 0px;

  /* 动效 */
  --dur-fast: 0.2s;
  --dur-base: 0.3s;
  --ease-out: cubic-bezier(0.2, 0.7, 0.2, 1);

  /* 字体 */
  --font-apple: Inter, -apple-system, BlinkMacSystemFont, "Helvetica Neue",
    Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --font-serif: "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong",
    serif;
}

/* ============ 根容器 & 背景（纸白画布） ============ */
.appleRoot {
  position: relative;
  width: 100%;
  min-height: 100%;
  margin: 0 auto;
  padding: 20px 24px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  font-family: var(--font-apple);
  color: var(--apple-text);
  background-color: var(--apple-bg);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* 重磅特种纸卡片：如平铺于桌面的一张纸 */
.appleShell {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  background: var(--apple-card);
  border: 1px solid var(--apple-card-border);
  box-shadow: var(--apple-shadow-card);
  padding: 32px 38px 38px;
  box-sizing: border-box;
}

/* 组件可能被放在 flex 容器（如输入页 .aiGenerateArea）中：
   禁止纵向压缩，内容多少就占多少高度，避免溢出到后续区块 */
.agentCreatorRoot,
.agentCreatorRoot .appleShell,
.agentCreatorRoot .appleBody,
.agentCreatorRoot .appleStage {
  flex: none;
}

/* ============ 状态提示 ============ */
.appleNotice {
  flex: none;
  margin-bottom: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border: 1px solid var(--apple-separator);
  background: var(--apple-field);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

.appleNotice__icon {
  font-size: 15px;
  flex: none;
  color: var(--apple-text-2);
}

.appleNotice--success {
  color: var(--apple-text);
}
.appleNotice--success .appleNotice__icon {
  color: var(--apple-text);
}

.appleNotice--error {
  border-color: rgba(160, 85, 74, 0.22);
  background: var(--apple-red-soft);
  color: var(--apple-red);
}
.appleNotice--error .appleNotice__icon {
  color: var(--apple-red);
}

.appleNotice--info {
  color: var(--apple-text-2);
}

/* ============ 主内容区 ============ */
.appleBody {
  display: flex;
  flex-direction: column;
}

.appleStage {
  width: 100%;
  min-height: 560px; /* 三态内容区最小高度：内容少时上下居中，内容多时自然增高，顶部不被裁切 */
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 0;
  box-sizing: border-box;
}

/* ============ 卡片（内层容器：不再重复描边） ============ */
.appleCard {
  width: 100%;
  padding-top: var(--apple-card-pad-y, 60px) !important;
  padding-bottom: var(--apple-card-pad-y, 60px) !important;
}

.appleCard--result {
  width: 100%;
}

.appleCard__intro {
  margin-bottom: 26px;
}

.appleCard__intro--center {
  text-align: center;
}

/* 标题（宋体，宽字距） */
.appleTitle {
  margin: 0 0 10px;
  font-family: var(--font-serif);
  font-size: 28px;
  font-weight: 400;
  letter-spacing: 0.05em;
  line-height: 1.3;
  color: var(--apple-text);
}

.appleTitle--sm {
  font-size: 24px;
}

.appleSubtitle {
  margin: 0;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.9;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

/* ============ 文档选择区 ============ */
.appleField {
  margin-bottom: 26px;
}

.appleDropzone {
  position: relative;
  min-height: 250px;
  padding: 34px 24px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: linear-gradient(
    135deg,
    rgba(245, 245, 248, 0.7),
    rgba(250, 250, 252, 0.4)
  );
  border: 1px dashed var(--apple-border);
  /* 微凹陷质感（设计稿：内阴影） */
  box-shadow: inset 0 1px 3px rgba(20, 20, 30, 0.03);
  cursor: pointer;
  text-align: center;
  transition: border-color 0.35s ease, background 0.35s ease,
    transform 0.35s ease, box-shadow 0.35s ease;
}

.appleDropzone:hover {
  border-color: var(--apple-border-strong);
  background: var(--apple-field-hover);
}

.appleDropzone--active {
  border-style: solid;
  border-color: var(--apple-border-strong);
  background: var(--apple-field-hover);
}

/* 点击按压：1px 下沉（触觉反馈） */
.appleDropzone:active {
  transform: translateY(1px);
}

/* 拖拽悬停：描边转实线并加深 */
.appleDropzone--dragging {
  border-style: solid;
  border-color: var(--apple-text-2);
  background: var(--apple-field-hover);
}

.appleDropzone:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

/* 纸张图标（拟物折角 + 内文线） */
.appleDropzone__glyph {
  width: 44px;
  height: 56px;
  margin-bottom: 20px;
  border: 1px solid #cfcfd4;
  background: #ffffff;
  position: relative;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.035);
}

.appleDropzone__glyph::before {
  content: "";
  position: absolute;
  right: -1px;
  top: -1px;
  width: 14px;
  height: 14px;
  border-left: 1px solid #cfcfd4;
  border-bottom: 1px solid #cfcfd4;
  background: #f6f6f8;
}

.appleDropzone__glyph::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  top: 27px;
  height: 1px;
  background: #d7d7db;
  box-shadow: 0 6px #dedee2, 0 12px #e5e5e8;
}

.appleDropzone__glyph i {
  display: none;
}

.appleDropzone__empty,
.appleDropzone__file,
.appleDropzone__parsing {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.appleDropzone__action {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 18px;
  letter-spacing: 0.05em;
  color: var(--apple-text);
}

.appleDropzone__link {
  color: var(--apple-text);
  text-decoration: underline;
  text-underline-offset: 4px;
  text-decoration-color: var(--apple-line-soft);
  text-decoration-thickness: 1px;
}

.appleDropzone__hint {
  margin: 9px 0 0;
  font-size: 12px;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
}

/* 已选文档后的下一步引导：比「重新选择」更醒目，明确生成要点击按钮 */
.appleDropzone__hint--next {
  font-size: 13px;
  color: var(--apple-text);
}

.appleDropzone__hint--fix {
  color: var(--apple-text-2);
}

.appleDropzone__row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 15px;
  color: var(--apple-text);
}

.appleDropzone__fileIcon {
  font-size: 18px;
  color: var(--apple-text-2);
}

.appleDropzone__name {
  font-weight: 500;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.appleDropzone__size {
  font-size: 13px;
  color: var(--apple-text-3);
}

/* 超限文档：保留文件名与用量，同时用描边提示需要处理 */
.appleDropzone--invalid {
  border-style: solid;
  border-color: var(--apple-red);
  background: var(--apple-red-soft);
}

/* 上传限制：放进文件选择区，字号小于主提示 */
.appleDropzone__limits {
  margin: 8px 0 0;
  max-width: 460px;
  font-size: 12px;
  line-height: 1.6;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
}

/* ============ 已选文档：上传成功状态 + 文件信息（嵌在拖放区内） ============ */
/* 上传结果只做「成功 / 超限」确认，不再用进度条或百分比暗示生成进度 */
.appleUploadState {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  margin-top: 14px;
  padding: 6px 12px;
  border: 1px solid var(--apple-separator);
  background: var(--apple-field);
  font-size: 13px;
  line-height: 1.5;
  letter-spacing: 0.02em;
  color: var(--apple-text);
}

/* 超限态嵌在已带红底的拖放区里：去掉底色与描边，只保留朱砂文字与图标 */
.appleUploadState--error {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--apple-red);
}

.appleUploadState__icon {
  font-size: 15px;
  flex: 0 0 auto;
}

.appleUploadState__text {
  text-align: left;
}

.appleDocInfo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px 8px;
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.6;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

.appleDocInfo__sep {
  color: var(--apple-text-3);
}

.appleHiddenInput {
  display: none;
}

/* ============ 按钮 ============ */
.appleBtn.el-button {
  border-radius: var(--radius-pill);
  font-family: var(--font-apple);
  font-weight: 500;
  letter-spacing: 0.1em;
  padding: 0 20px;
  height: 42px;
  font-size: 13px;
  line-height: 1;
  border-width: 1px;
  transition: background-color 0.3s ease, border-color 0.3s ease,
    color 0.3s ease, box-shadow 0.3s ease, transform 0.25s ease;
}

.appleBtn.el-button i {
  margin-right: 6px;
}

.appleBtn.el-button + .appleBtn.el-button {
  margin-left: 0;
}

/* 主按钮（墨色，水滴微光） */
.appleBtn--primary.el-button--primary {
  --el-button-bg-color: var(--apple-blue);
  --el-button-border-color: var(--apple-blue);
  --el-button-hover-bg-color: var(--apple-blue-hover);
  --el-button-hover-border-color: var(--apple-blue-hover);
  --el-button-active-bg-color: var(--apple-blue-active);
  --el-button-active-border-color: var(--apple-blue-active);
  --el-button-text-color: #ffffff;
  position: relative;
  overflow: hidden;
  height: 52px;
  letter-spacing: 0.14em;
}

.appleBtn--primary.el-button--primary::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.13);
  transform: translate(-50%, -50%);
  transition: width 0.7s ease, height 0.7s ease;
  pointer-events: none;
}

.appleBtn--primary.el-button--primary:hover::after {
  width: 420px;
  height: 420px;
}

.appleBtn--primary.el-button--primary:hover {
  background: var(--apple-blue-hover);
  border-color: var(--apple-blue-hover);
  color: #ffffff;
  box-shadow: var(--apple-shadow-hover);
}

.appleBtn--primary.el-button--primary:not(.is-disabled):active {
  background: var(--apple-blue-active);
  border-color: var(--apple-blue-active);
  transform: translateY(1px);
}

.appleBtn--primary.el-button--primary.is-disabled,
.appleBtn--primary.el-button--primary.is-disabled:hover {
  background: var(--apple-blue);
  border-color: var(--apple-blue);
  color: #ffffff;
  opacity: 0.4;
  box-shadow: none;
}

/* 次级按钮（白底细线） */
.appleBtn--secondary.el-button {
  --el-button-bg-color: transparent;
  --el-button-border-color: var(--apple-border);
  --el-button-hover-bg-color: var(--apple-field);
  --el-button-hover-border-color: var(--apple-text-3);
  --el-button-active-bg-color: var(--apple-field);
  --el-button-active-border-color: var(--apple-text-3);
  --el-button-text-color: var(--apple-text);
  background: transparent;
  color: var(--apple-text);
  border-color: var(--apple-border);
  height: 40px;
}

.appleBtn--secondary.el-button:hover {
  background: var(--apple-field);
  border-color: var(--apple-text-3);
  color: var(--apple-text);
}

.appleBtn--secondary.el-button:not(.is-disabled):active {
  transform: translateY(1px);
}

/* 链接态按钮（墨色下划线） */
.appleBtn--link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 4px;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.08em;
  text-decoration: none;
  color: var(--apple-text);
  border-bottom: 1px solid var(--apple-line-soft);
  transition: border-color 0.3s ease, transform 0.2s ease;
}

.appleBtn--link i {
  margin-right: 6px;
}

.appleBtn--link:hover {
  color: var(--apple-text);
  border-color: var(--apple-text);
}

.appleBtn--link:active {
  transform: translateY(1px);
}

/* 块级按钮（居中） */
.appleBtn--block.el-button {
  width: min(330px, 100%);
  margin: 0 auto;
  display: flex;
  justify-content: center;
}

/* 信任计费微文案（按钮正下方，淡灰小字） */
.appleTrustNote {
  max-width: 460px;
  margin: 14px auto 0;
  text-align: center;
  font-size: 12px;
  line-height: 1.7;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
  text-wrap: balance;
}

/* ============ 等待状态 ============ */
.appleWait {
  position: relative;
  width: 100%;
  height: 450px;
}

/* generateProgressApp 挂载容器：铺满等待区，供进度面板以 100% 高度渲染 */
.appleWait__app {
  width: 100%;
  height: 100%;
}

/* 加载等待提示：generateProgressApp 加载渲染前与过程中覆盖显示 */
.appleWait__loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  background: var(--apple-card);
  z-index: 5;
}

/* 加载等待提示淡出过渡 */
.appleWaitFade-enter-active,
.appleWaitFade-leave-active {
  transition: opacity 0.25s var(--ease-out);
}
.appleWaitFade-enter,
.appleWaitFade-leave-to {
  opacity: 0;
}

.appleSpinner {
  width: 40px;
  height: 40px;
  margin-bottom: 24px;
  border-radius: 50%;
  border: 1px solid var(--apple-border);
  border-top-color: var(--apple-text);
  animation: appleSpin 1s linear infinite;
}

/* 小号 spinner：用于文档解析等内嵌加载态 */
.appleSpinner--sm {
  width: 32px;
  height: 32px;
  margin-bottom: 16px;
}

@keyframes appleSpin {
  to {
    transform: rotate(360deg);
  }
}

.appleWait__title {
  margin: 0 0 8px;
  font-family: var(--font-serif);
  font-size: 22px;
  font-weight: 400;
  letter-spacing: 0.04em;
  color: var(--apple-text);
}

.appleWait__desc {
  margin: 0 0 28px;
  font-size: 13px;
  line-height: 1.8;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

.appleProgress {
  width: 320px;
  max-width: 100%;
}

.appleProgress__text {
  margin: 10px 0 0;
  font-size: 11px;
  letter-spacing: 0.04em;
  color: var(--apple-text-3);
}

/* ============ 结果视图 ============ */
.appleBadge {
  width: 52px;
  height: 52px;
  margin: 0 auto 16px;
  background: var(--apple-text);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 结果页头部：成功对钩 + 返回按钮组合为一体，整组居中 */
.appleResultHead {
  display: flex;
  align-items: stretch;
  justify-content: center;
  margin: 0 0 18px;
}

.appleBackBtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  margin: 0;
  padding: 0 14px;
  border: 1px solid var(--apple-border-strong);
  border-left: 0;
  border-radius: 0;
  background: transparent;
  color: var(--apple-text-2);
  font-family: var(--font-apple);
  font-size: 13px;
  line-height: 1;
  letter-spacing: 0.04em;
  white-space: nowrap;
  box-sizing: border-box;
  cursor: pointer;
  appearance: none;
  transition: color 0.2s ease, border-color 0.2s ease,
    background-color 0.2s ease;
}

.appleBackBtn i {
  font-size: 14px;
}

.appleBackBtn:hover {
  border-color: var(--apple-text);
  color: var(--apple-text);
  background: var(--apple-field);
}

.appleBackBtn:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

.appleBadge--success i {
  font-size: 26px;
}

.appleResult {
  display: flex;
  align-items: stretch;
  gap: 28px;
  margin: 32px 0;
  padding-top: 32px;
  border-top: 1px solid var(--apple-separator);
}

.appleResult__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.appleResult__side {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.appleLabel {
  display: block;
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.14em;
  color: var(--apple-text-3);
  text-transform: uppercase;
}

.appleUrl {
  background: var(--apple-field);
  border: 1px solid var(--apple-separator);
  padding: 14px 16px;
  font-size: 13px;
  font-family: ui-monospace, "SF Mono", "Menlo", "Monaco", monospace;
  color: var(--apple-text);
  word-break: break-all;
  user-select: all;
  margin-bottom: 16px;
  min-height: 20px;
}

.appleBtnRow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.appleBtnRow--footer {
  padding-top: 24px;
  border-top: 1px solid var(--apple-separator);
  justify-content: flex-end;
}

/* ============ 二维码 ============ */
.appleQr {
  width: 128px;
  height: 128px;
  border: 1px solid var(--apple-separator);
  padding: 8px;
  background: var(--apple-card);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
}

.appleQr__img,
.appleQr__img img {
  width: 100%;
  height: 100%;
  display: block;
}

.appleQr__empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.appleQr__empty i {
  font-size: 20px;
  color: var(--apple-text-3);
}

.appleQr__hint {
  margin-top: 10px;
  font-size: 11px;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
}

/* ============ 消耗明细：点击唤起气泡浮窗 ============ */
.appleUsageWrap {
  position: relative;
  display: flex;
  justify-content: center;
  margin: 28px 0 0;
  padding-top: 22px;
  border-top: 1px solid var(--apple-separator);
}

/* 触发入口：低调的文字链接，hover 时墨色加深 */
.appleUsageTrigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px 3px;
  border: 0;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: var(--apple-text-2);
  font-family: var(--font-apple);
  font-size: 12px;
  letter-spacing: 0.04em;
  line-height: 1;
  cursor: pointer;
  transition: color 0.3s ease, border-color 0.3s ease;
}

.appleUsageTrigger i {
  font-size: 14px;
  line-height: 1;
}

.appleUsageTrigger:hover {
  color: var(--apple-text);
  border-bottom-color: var(--apple-text-3);
}

.appleUsageTrigger:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

/* 气泡浮窗：锚定于触发按钮下方，纸白卡片 + 指向箭头 */
.appleUsagePopover {
  position: absolute;
  z-index: 20;
  top: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%);
  width: 264px;
  max-width: calc(100vw - 24px);
  background: var(--apple-card);
  border: 1px solid var(--apple-separator);
  box-shadow: 0 18px 48px rgba(20, 20, 30, 0.14),
    0 2px 8px rgba(20, 20, 30, 0.06);
}

.appleUsagePopover::before {
  content: "";
  position: absolute;
  top: -6px;
  left: 50%;
  width: 12px;
  height: 12px;
  transform: translateX(-50%) rotate(45deg);
  background: var(--apple-card);
  border-left: 1px solid var(--apple-separator);
  border-top: 1px solid var(--apple-separator);
}

/* 下方空间不足时上翻：浮窗置于触发按钮上方，箭头指向下 */
.appleUsagePopover--up {
  top: auto;
  bottom: calc(100% + 10px);
}

.appleUsagePopover--up::before {
  top: auto;
  bottom: -6px;
  border-left: 0;
  border-top: 0;
  border-right: 1px solid var(--apple-separator);
  border-bottom: 1px solid var(--apple-separator);
}

.appleUsagePopover__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--apple-separator);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--apple-text);
}

.appleUsagePopover__close {
  position: relative;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.appleUsagePopover__close span {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 10px;
  height: 1px;
  background: var(--apple-text-3);
  transition: background 0.3s ease;
}

.appleUsagePopover__close span:first-child {
  transform: translate(-50%, -50%) rotate(45deg);
}

.appleUsagePopover__close span:last-child {
  transform: translate(-50%, -50%) rotate(-45deg);
}

.appleUsagePopover__close:hover span {
  background: var(--apple-text);
}

.appleUsagePopover__close:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 2px;
}

.appleUsagePopover__list {
  padding: 6px 0;
}

.appleUsagePopover__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 16px;
}

.appleUsagePopover__label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  letter-spacing: 0.04em;
  color: var(--apple-text-2);
}

.appleUsagePopover__label small {
  font-size: 9px;
  letter-spacing: 0.16em;
  color: var(--apple-text-3);
}

/* 数值：宋体 + 等宽数字，多位数纵向对齐 */
.appleUsagePopover__value {
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 400;
  line-height: 1.2;
  color: var(--apple-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* 浮窗淡入淡出（叠加 translateX 保持居中不抖） */
.appleFade-enter-active,
.appleFade-leave-active {
  transition: opacity 0.2s var(--ease-out), transform 0.2s var(--ease-out);
}

.appleFade-enter,
.appleFade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-6px);
}

/* ============ 视图切换过渡（纸画轴舒展） ============ */
.appleStage {
  animation: appleStageIn 0.5s var(--ease-out);
}

@keyframes appleStageIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}



/* ============ 无障碍 ============ */
.appleBtn:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .appleRoot *,
  .appleRoot *::before,
  .appleRoot *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
  .appleSpinner {
    animation: none;
  }
}

/* ==========================================================================
   GOV.UK 服务设计规范适配层
   - 19px 正文、GDS 绿主按钮、白色输入面板、黄色键盘焦点
   - 直角、1px 描边、无阴影；错误 / 成功使用 GDS 红绿
   ========================================================================== */
.agentCreatorRoot {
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

  --apple-bg: #ffffff;
  --apple-card: #ffffff;
  --apple-text: var(--gds-black);
  --apple-text-2: var(--gds-secondary);
  --apple-text-3: #6f777b;
  --apple-blue: var(--gds-green);
  --apple-blue-hover: var(--gds-green-hover);
  --apple-blue-active: var(--gds-green-shadow);
  --apple-blue-soft: var(--gds-grey);
  --apple-blue-ring: var(--gds-border);
  --apple-green: var(--gds-green);
  --apple-green-soft: #e8f2ec;
  --apple-red: var(--gds-red);
  --apple-red-soft: #fbe9e7;
  --apple-border: var(--gds-border);
  --apple-separator: var(--gds-border);
  --apple-field: #ffffff;
  --apple-card-border: var(--gds-border);
  --apple-border-strong: var(--gds-black);
  --apple-field-hover: var(--gds-grey);
  --apple-line-soft: var(--gds-border);
  --apple-shadow-card: none;
  --apple-shadow-hover: none;
  --font-apple: var(--gds-font);
  --font-serif: var(--gds-font);

  padding: 20px;
  background: transparent;
  color: var(--gds-black);
  font-family: var(--gds-font);
  font-size: 1.1875rem;
  line-height: 1.5;

  --el-color-primary: var(--gds-green);
  --el-color-primary-light-3: var(--gds-green-hover);
  --el-border-radius-base: 0;
  --el-border-color: var(--gds-border);
  --el-text-color-primary: var(--gds-black);
  --el-font-size-base: 1.1875rem;
  --el-component-size-large: 44px;
}

.agentCreatorRoot .appleShell {
  max-width: 760px;
  border: 0;
  box-shadow: none;
  background: transparent;
  padding: 0;
  border-radius: 0;
}

.agentCreatorRoot .appleNotice {
  margin-bottom: 20px;
  padding: 15px;
  border: 0;
  border-left: 10px solid var(--gds-border);
  background: transparent;
  color: var(--gds-black);
  font-size: 1rem;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0;
}

.agentCreatorRoot .appleNotice--success {
  border-left-color: var(--gds-green);
}

.agentCreatorRoot .appleNotice--error {
  border-left-color: var(--gds-red);
  background: transparent;
  color: var(--gds-red);
}

.agentCreatorRoot .appleNotice--info {
  border-left-color: var(--gds-blue);
}

.agentCreatorRoot .appleNotice__icon {
  color: inherit;
}

.agentCreatorRoot .appleStage {
  min-height: 420px;
}

.agentCreatorRoot .appleTitle {
  margin: 0 0 15px;
  font-family: var(--gds-font);
  font-size: 2.25rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0;
  color: var(--gds-black);
}

.agentCreatorRoot .appleTitle--sm {
  font-size: 1.75rem;
}

.agentCreatorRoot .appleField {
  margin-bottom: 20px;
  padding-top: 25px;
  paddiing-bottom: 25px;
}

.agentCreatorRoot .appleSubtitle {
  font-size: 1.1875rem;
  line-height: 1.5;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleDropzone {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  min-height: 220px;
  padding: 30px 24px;
  border: 2px dashed var(--gds-border);
  border-radius: 0;
  background: #ffffff;
  box-shadow: none;
}

.agentCreatorRoot .appleDropzone:hover,
.agentCreatorRoot .appleDropzone--active,
.agentCreatorRoot .appleDropzone--dragging {
  border-color: var(--gds-black);
  background: var(--gds-grey);
}

.agentCreatorRoot .appleDropzone:focus-visible {
  outline: 4px solid var(--gds-yellow);
  outline-offset: 0;
  box-shadow: 0 0 0 2px var(--gds-black);
}

.agentCreatorRoot .appleDropzone:active {
  transform: none;
}

.agentCreatorRoot .appleDropzone__glyph {
  margin-bottom: 16px;
  border: 1px solid var(--gds-border);
  background: #ffffff;
  box-shadow: none;
}

.agentCreatorRoot .appleDropzone__glyph::before {
  border-color: var(--gds-border);
  background: var(--gds-grey);
}

.agentCreatorRoot .appleDropzone__glyph::after {
  background: var(--gds-border);
  box-shadow: 0 6px var(--gds-border), 0 12px var(--gds-border);
}

.agentCreatorRoot .appleDropzone__action {
  font-family: var(--gds-font);
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0;
}

.agentCreatorRoot .appleDropzone__hint {
  margin-top: 8px;
  font-size: 0.875rem;
  line-height: 1.6;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleDropzone__limits {
  margin-top: 6px;
  max-width: 460px;
  font-size: 0.8125rem;
  line-height: 1.6;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleDropzone__row {
  font-size: 1.1875rem;
}

.agentCreatorRoot .appleDropzone__size {
  font-size: 1rem;
  color: var(--gds-secondary);
}

/* 超限文档与上传结果：沿用 GDS 的 1px 描边、直角与红绿语义 */
.agentCreatorRoot .appleDropzone--invalid {
  border-color: var(--gds-red);
  background: #fbe9e7;
}

.agentCreatorRoot .appleUploadState {
  padding: 6px 12px;
  font-size: 0.875rem;
  line-height: 1.5;
  letter-spacing: 0;
}

.agentCreatorRoot .appleUploadState--error {
  padding: 0;
}

.agentCreatorRoot .appleUploadState__icon {
  font-size: 1rem;
}

.agentCreatorRoot .appleDocInfo {
  gap: 4px 8px;
  margin-top: 10px;
  font-size: 0.875rem;
  line-height: 1.5;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleDropzone__hint--next {
  color: var(--gds-black);
}

.agentCreatorRoot .appleBtn.el-button {
  height: 44px;
  padding: 8px 15px 7px;
  border-width: 2px;
  border-radius: 0;
  font-family: var(--gds-font);
  font-size: 1.1875rem;
  font-weight: 400;
  letter-spacing: 0;
}

.agentCreatorRoot .appleBtn--primary.el-button--primary {
  height: 48px;
  border-color: transparent;
  background: var(--gds-green);
  color: #ffffff;
  box-shadow: 0 2px 0 var(--gds-green-shadow);
}

.agentCreatorRoot .appleBtn--primary.el-button--primary::after {
  display: none;
}

.agentCreatorRoot .appleBtn--primary.el-button--primary:hover {
  background: var(--gds-green-hover);
  border-color: var(--gds-green-hover);
  color: #ffffff;
  box-shadow: 0 2px 0 var(--gds-green-shadow);
  transform: none;
}

.agentCreatorRoot .appleBtn--primary.el-button--primary:not(.is-disabled):active {
  background: var(--gds-green-hover);
  border-color: var(--gds-green-hover);
  box-shadow: none;
  transform: none;
}

.agentCreatorRoot .appleBtn--primary.el-button--primary:focus-visible {
  background: var(--gds-yellow);
  border-color: var(--gds-yellow);
  color: var(--gds-black);
  outline: 3px solid transparent;
  outline-offset: 0;
  box-shadow: 0 2px 0 var(--gds-black);
}

.agentCreatorRoot .appleBtn--primary.el-button--primary.is-disabled,
.agentCreatorRoot .appleBtn--primary.el-button--primary.is-disabled:hover {
  background: var(--gds-grey);
  border-color: var(--gds-grey);
  color: var(--gds-secondary);
  box-shadow: none;
  opacity: 1;
}

.agentCreatorRoot .appleBtn--secondary.el-button {
  background: var(--gds-grey);
  border-color: transparent;
  color: var(--gds-black);
  box-shadow: 0 2px 0 #929191;
}

.agentCreatorRoot .appleBtn--secondary.el-button:hover {
  background: #dbdad9;
  border-color: transparent;
  color: var(--gds-black);
}

.agentCreatorRoot .appleBtn--link {
  height: 44px;
  font-size: 1.1875rem;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--gds-blue);
  text-decoration: underline;
  border-bottom: 0;
  text-underline-offset: 0.1578em;
}

.agentCreatorRoot .appleBtn--link:hover {
  color: var(--gds-blue);
  text-decoration-thickness: 3px;
}

.agentCreatorRoot .appleBtn--block.el-button {
  width: min(560px, 100%);
}

.agentCreatorRoot .appleTrustNote {
  max-width: 460px;
  margin: 12px auto 0;
  font-size: 0.875rem;
  line-height: 1.7;
  letter-spacing: 0;
  color: var(--gds-secondary);
  text-wrap: balance;
}

.agentCreatorRoot .appleWait__title {
  font-family: var(--gds-font);
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: 0;
  color: var(--gds-black);
}

.agentCreatorRoot .appleWait__desc {
  font-size: 1.1875rem;
  line-height: 1.5;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleProgress__text {
  margin-top: 10px;
  font-size: 1rem;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleLabel {
  font-size: 1rem;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleUrl {
  font-size: 1.1875rem;
  color: var(--gds-black);
  word-break: break-all;
}

.agentCreatorRoot .appleQr__hint {
  font-size: 1rem;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleUsageTrigger {
  min-height: 44px;
  font-size: 1rem;
  color: var(--gds-blue);
  text-decoration: underline;
}

.agentCreatorRoot .appleUsagePopover__head,
.agentCreatorRoot .appleUsagePopover__label {
  font-size: 1rem;
  color: var(--gds-black);
}

.agentCreatorRoot .appleUsagePopover__label small {
  font-size: 0.875rem;
  color: var(--gds-secondary);
}

.agentCreatorRoot .appleUsagePopover__value {
  font-family: var(--gds-font);
  font-size: 1.5rem;
  color: var(--gds-black);
}

.agentCreatorRoot .appleBadge {
  border-radius: 0;
  background: var(--gds-green);
  color: #ffffff;
}

.agentCreatorRoot .el-button:focus-visible {
  outline: 3px solid transparent;
  outline-offset: 0;
  background: var(--gds-yellow);
  color: var(--gds-black);
  box-shadow: 0 2px 0 var(--gds-black);
}





/* ON STAFF · 创建器 */
.appleShell { background: #f7f4ec; color: #191817; }
.appleCard,
.appleCard--result { background: #fcfaf3; }
.appleBtn, .appleBtn--primary, .appleBtn--secondary { border-radius: 0 !important; box-shadow: none !important; }
.appleBtn--primary {
  background: #c33a1e !important; border: 1px solid #c33a1e !important; color: #faf7ef !important;
}
.appleBtn--secondary {
  background: transparent !important; border: 1px solid #191817 !important; color: #191817 !important;
}
.appleDropzone {
  border: 1px dashed #cfc7b7 !important; border-radius: 0 !important; background: #fbf8f1 !important;
}
.appleDropzone:hover,
.appleDropzone--active,
.appleDropzone--dragging { border-color: #191817 !important; background: #f5efe3 !important; }
.appleLabel {
  font-family: var(--mono, "SF Mono", monospace); font-size: 12px;
  letter-spacing: .14em; color: #6e6a60;
}
.appleStage { background: transparent; }

/* ON STAFF · 超限态与禁用态（覆盖皮肤层对拖放区的 !important 规则） */
.appleShell .appleDropzone--invalid {
  border: 1px solid var(--apple-red) !important;
  background: var(--apple-red-soft) !important;
}

.agentCreatorRoot .appleBtn--primary.el-button--primary.is-disabled,
.agentCreatorRoot .appleBtn--primary.el-button--primary.is-disabled:hover {
  background: #f1ece1 !important;
  border-color: #d7cfbf !important;
  color: #6e6a60 !important;
  opacity: 1 !important;
  cursor: not-allowed !important;
  box-shadow: none !important;
}

/* 拖放区内的限制提示：纸片细线、字号略小 */
.appleShell .appleDropzone__limits,
.appleShell .appleTrustNote {
  color: #6e6a60;
}

/* 上传成功状态与文件信息：底色 / 描边沿用纸片变量，这里只补暖灰与墨色 */
.appleShell .appleDocInfo {
  color: #6e6a60;
}

.appleShell .appleDropzone__hint--next {
  color: #191817;
}


/* ON STAFF · 活字皮肤（创建器） */
.appleShell {
  --apple-bg: #f7f4ec;
  --apple-card: #fcfaf3;
  --apple-text: #191817;
  --apple-border: #ded7c7;
  --apple-card-border: #ded7c7;
  --apple-separator: #e7e1d4;
  --apple-field: #f7f4ec;
  --apple-field-hover: #efeadd;
  --apple-blue: #c33a1e;
  --apple-blue-hover: #a62f17;
  --apple-blue-active: #8c2f23;
  --apple-blue-soft: rgba(195, 58, 30, .06);
  --apple-blue-ring: rgba(195, 58, 30, .2);
  --apple-green: #191817;
  --apple-red: #c33a1e;
  --apple-red-soft: #f7e9e4;
  --apple-border-strong: #191817;
  --apple-line-soft: #c9c2b1;
  --apple-shadow-card: none;
  --apple-shadow-hover: none;
  background: #fcfaf3;
}

.appleShell h2,
.appleShell h3,
.appleShell .appleCard__title {
  font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", serif !important;
  font-weight: 700 !important;
  letter-spacing: .01em !important;
}

.appleShell .appleBtn--primary.el-button--primary {
  height: 48px;
  letter-spacing: .08em;
}

/* ==========================================================================
   ON STAFF · 结果窗口（创建完成）
   - 左右留白：桌面 64px、平板 40px、手机 20px，与创建 / 等待窗口同一呼吸感
   - 版式语言：宋体标题 + 等宽小标签 + 细线分隔 + 朱砂主操作，
     与首页纸片卡、登录浮窗保持一致；不再使用 GDS 蓝链接 / 绿徽章
   ========================================================================== */

/* 纸片内边距：覆盖 .appleCard 的上下 60px 与 0 左右留白。
   上下留白与「成功徽章 44 / 底部按钮 44」对齐，结果页在 675px 创建器窗口内
   不需要再出现滚动条；卡片随内容自然增高，滚动只留给外层 .generator。 */
.appleCard--result {
  width: 100%;
  box-sizing: border-box;
  padding: 40px 64px 28px !important;
}

/* 成功徽章：墨色印章 + 白色对勾（成功态收敛为墨色，朱砂只留给主操作） */
.agentCreatorRoot .appleCard--result .appleBadge {
  width: 48px;
  height: 48px;
  margin: 0 auto 18px;
  background: #191817;
  color: #faf7ef;
}

.agentCreatorRoot .appleCard--result .appleResultHead .appleBadge {
  width: 44px;
  height: 44px;
  margin: 0;
}

/* 对勾用内联 SVG 绘制：不依赖图标字体，跨页面渲染更稳定 */
.appleCard--result .appleBadge__check {
  display: block;
  width: 24px;
  height: 24px;
}

/* 标题与一句话描述 */
.agentCreatorRoot .appleCard--result .appleCard__intro {
  margin-bottom: 28px;
}

.agentCreatorRoot .appleCard--result .appleTitle {
  margin: 0 0 10px;
  font-size: 26px;
  line-height: 1.35;
  letter-spacing: .02em;
}

.agentCreatorRoot .appleCard--result .appleSubtitle {
  max-width: 460px;
  margin: 0 auto;
  font-size: 15px;
  line-height: 1.8;
  letter-spacing: .02em;
  color: #6e6a60;
}

/* URL + 二维码：上下留白收紧，左右与卡片内边距对齐 */
.agentCreatorRoot .appleCard--result .appleResult {
  margin: 0;
  padding-top: 28px;
  gap: 32px;
}

/* 小标签：等宽、疏字距，作为分区的「栏目名」 */
.agentCreatorRoot .appleCard--result .appleLabel {
  margin-bottom: 10px;
  font-family: "SF Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas,
    monospace;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: .14em;
  color: #6e6a60;
}

/* 访问地址：纸面浅凹，等宽字展示 */
.agentCreatorRoot .appleCard--result .appleUrl {
  margin-bottom: 18px;
  padding: 12px 14px;
  border: 1px solid #e7e1d4;
  background: #f7f4ec;
  font-size: 14px;
  line-height: 1.6;
  color: #191817;
}

/* 二维码：纸白底、细线框，不再继承 GDS 的字号 */
.agentCreatorRoot .appleCard--result .appleQr {
  width: 128px;
  height: 128px;
  padding: 8px;
  border: 1px solid #e7e1d4;
  background: #ffffff;
}

.agentCreatorRoot .appleCard--result .appleQr__hint {
  margin-top: 10px;
  font-size: 12px;
  letter-spacing: .04em;
  color: #6e6a60;
}

/* 按钮：结果页统一为 44px / 15px，与创建窗口保持同一触感 */
.agentCreatorRoot .appleCard--result .appleBtn.el-button {
  height: 44px;
  padding: 0 18px;
  font-size: 15px;
  letter-spacing: .04em;
}

.agentCreatorRoot .appleCard--result .appleBtn--primary.el-button--primary {
  height: 44px;
  letter-spacing: .08em;
}

.agentCreatorRoot .appleCard--result .appleBtn--primary.el-button--primary:hover {
  background: #a62f17 !important;
  border-color: #a62f17 !important;
}

.agentCreatorRoot .appleCard--result .appleBtn--secondary.el-button {
  background: transparent;
  border-color: #191817;
  color: #191817;
}

.agentCreatorRoot .appleCard--result .appleBtn--secondary.el-button:hover {
  background: #efeadd;
  border-color: #191817;
  color: #191817;
}

/* 链接态按钮：墨色文字，下划线只由内层 span 的伪元素绘制一条；
   不用 border-bottom / text-decoration，避免叠加出第二条线 */
.agentCreatorRoot .appleCard--result .appleBtn--link {
  height: 44px;
  padding: 0 2px;
  font-size: 15px;
  font-weight: 500;
  letter-spacing: .04em;
  color: #191817;
  border-bottom: 0;
  text-decoration: none;
}

.agentCreatorRoot .appleCard--result .appleBtn--link:hover {
  color: #191817;
}

/* 打开预览 / 查看本次消耗：共用一条下划线，hover 加粗并加深为墨色 */
.agentCreatorRoot .appleCard--result .appleBtn__label,
.agentCreatorRoot .appleCard--result .appleUsageTrigger span {
  position: relative;
  text-decoration: none;
}

.agentCreatorRoot .appleCard--result .appleBtn__label::after,
.agentCreatorRoot .appleCard--result .appleUsageTrigger span::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: calc(100% + 4px);
  height: 1px;
  background: rgba(25, 24, 23, .28);
  transition: height .18s var(--ease-out),
    background-color .18s var(--ease-out);
  pointer-events: none;
}

.agentCreatorRoot .appleCard--result .appleBtn--link:hover .appleBtn__label::after,
.agentCreatorRoot .appleCard--result .appleUsageTrigger:hover span::after {
  height: 2px;
  background: #191817;
}

/* 消耗明细入口：与标签同一档小字，弱化为辅助信息 */
.agentCreatorRoot .appleCard--result .appleUsageWrap {
  margin: 0;
  padding: 18px 0 20px;
}

.agentCreatorRoot .appleCard--result .appleUsageTrigger {
  min-height: 36px;
  border: 0;
  text-decoration: none;
  font-size: 13px;
  letter-spacing: .04em;
  color: #6e6a60;
  transition: color .18s var(--ease-out);
}

.agentCreatorRoot .appleCard--result .appleUsageTrigger:hover {
  color: #191817;
}

/* 底部操作：右对齐、细线上分隔，与上方信息区留出呼吸 */
.agentCreatorRoot .appleCard--result .appleBtnRow--footer {
  justify-content: flex-end;
  gap: 12px;
  padding-top: 22px;
}

/* 平板：卡片开始收窄，留白同步收小，避免 URL 列被挤成多行。
   与下方的手机断点写成互斥区间：webCpu 的样式处理会把同条件的
   @media 合并到首次出现的位置，若两段重叠，780px 的规则可能压过 640px。 */
@media (min-width: 641px) and (max-width: 780px) {
  .appleCard--result {
    padding: 40px 40px 32px !important;
  }

  .agentCreatorRoot .appleCard--result .appleResult {
    gap: 26px;
  }
}

/* 手机：创建 / 等待 / 结果三态的移动端布局。
   WebTool.css2json 对同名 @media 只保留最后一块，因此所有 640px
   规则集中在这里，避免被后面的桌面样式覆盖。 */
@media (max-width: 640px) {
  .appleRoot {
    padding: 12px;
    -webkit-tap-highlight-color: transparent;
  }
  .appleShell {
    padding: 22px 18px 24px;
  }
  /* 移动端改为自然流式布局，取消桌面端的固定内容区高度 */
  .appleStage {
    height: auto; /* 覆盖桌面端固定 560px，避免结果态内容溢出重叠 */
    min-height: 0;
    padding: 0;
  }
  .appleTitle {
    font-size: 23px;
  }
  .appleTitle--sm {
    font-size: 21px;
  }
  .appleDropzone {
    min-height: 200px;
    padding: 26px 16px;
  }
  .appleDropzone__action {
    font-size: 16px;
  }
  .appleDropzone__row {
    flex-wrap: wrap;
    justify-content: center;
  }
  .appleDropzone__name {
    max-width: 180px;
  }
  /* 结果视图：上下堆叠，二维码居中并加分隔线 */
  .appleResult {
    flex-direction: column;
    gap: 24px;
    margin: 24px 0;
    padding-top: 24px;
  }
  .appleResult__side {
    width: 100%;
    padding-top: 24px;
    border-top: 1px solid var(--apple-separator);
  }
  .appleResult__main .appleBtnRow .appleBtn {
    flex: 1 1 auto;
    justify-content: center;
  }
  .appleBadge {
    width: 48px;
    height: 48px;
  }
  .appleQr {
    width: 136px;
    height: 136px;
  }
  /* 消耗明细入口：移动端上边距略收紧 */
  .appleUsageWrap {
    margin-top: 20px;
    padding-top: 18px;
  }
  .appleUsagePopover {
    width: 240px;
  }
  /* 底部操作按钮：纵向铺满，触控友好 */
  .appleBtnRow--footer {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }
  .appleBtnRow--footer .appleBtn {
    width: 100%;
    justify-content: center;
  }
  .agentCreatorRoot {
    padding: 15px;
  }

  .agentCreatorRoot .appleShell {
    padding: 20px 15px;
    border: 0;
  }

  .agentCreatorRoot .appleStage {
    min-height: 420px;
  }

  .agentCreatorRoot .appleTitle {
    font-size: 2rem;
  }
  /* 初始化卡片收紧上下留白，让标题与上传区间距更自然 */
  .agentCreatorRoot {
    --apple-card-pad-y: 8px;
    padding: 12px;
  }

  /* 外壳也融入页面，避免在卡片之外再出现一层纸片底 */
  .agentCreatorRoot .appleShell {
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
  }

  /* 移动端内容卡片直接融入页面，不再显示边框、阴影与背景 */
  .agentCreatorRoot .appleCard,
  .agentCreatorRoot .appleCard--result {
    background: transparent;
    border: 0;
    box-shadow: none;
  }

  .agentCreatorRoot .appleStage {
    min-height: 0;
  }

  .agentCreatorRoot .appleField {
    padding-top: 0;
    margin-bottom: 16px;
  }

  .agentCreatorRoot .appleNotice {
    margin-bottom: 12px;
    padding: 10px 12px;
    border-left-width: 6px;
    font-size: 0.875rem;
    line-height: 1.5;
  }

  .agentCreatorRoot .appleDropzone {
    min-height: 220px;
    padding: 26px 18px;
  }

  .agentCreatorRoot .appleDropzone__glyph {
    margin-bottom: 14px;
  }

  .agentCreatorRoot .appleDropzone__row {
    flex-wrap: wrap;
    font-size: 1rem;
  }

  .agentCreatorRoot .appleDropzone__name {
    max-width: 220px;
  }

  .agentCreatorRoot .appleDropzone__size {
    font-size: 0.875rem;
  }

  .agentCreatorRoot .appleUploadState {
    padding: 5px 10px;
    font-size: 0.8125rem;
  }

  .agentCreatorRoot .appleUploadState--error {
    padding: 0;
  }

  .agentCreatorRoot .appleDocInfo {
    font-size: 0.8125rem;
  }

  .appleCard--result {
    padding: 30px 20px 26px !important;
  }

  .agentCreatorRoot .appleCard--result .appleCard__intro {
    margin-bottom: 22px;
  }

  .appleResultHead {
    margin-bottom: 16px;
  }

  .appleBackBtn {
    height: 44px;
    margin: 0;
    padding: 0 12px;
    gap: 4px;
    font-size: 12px;
  }

  .appleBackBtn i {
    font-size: 12px;
  }

  .agentCreatorRoot .appleCard--result .appleTitle {
    font-size: 22px;
  }

  .agentCreatorRoot .appleCard--result .appleSubtitle {
    font-size: 14px;
    line-height: 1.7;
  }

  .agentCreatorRoot .appleCard--result .appleResult {
    flex-direction: column;
    gap: 22px;
    margin: 0;
    padding-top: 22px;
  }

  .agentCreatorRoot .appleCard--result .appleResult__main {
    width: 100%;
  }

  /* 移动端不展示二维码，避免占据整屏高度 */
  .agentCreatorRoot .appleCard--result .appleResult__side {
    display: none;
  }

  /* 二维码展示区隐藏后，对应的下载按钮也一并隐藏 */
  .agentCreatorRoot .appleCard--result .appleQrDownloadBtn {
    display: none;
  }

  .agentCreatorRoot .appleCard--result .appleResult__main .appleBtnRow .appleBtn {
    flex: 1 1 auto;
    justify-content: center;
  }

  .agentCreatorRoot .appleCard--result .appleUrl {
    font-size: 13px;
  }

  .agentCreatorRoot .appleCard--result .appleQr {
    width: 120px;
    height: 120px;
  }

  .agentCreatorRoot .appleCard--result .appleUsageWrap {
    padding: 16px 0 18px;
  }

  .agentCreatorRoot .appleCard--result .appleBtnRow--footer {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    padding-top: 18px;
  }

  .agentCreatorRoot .appleCard--result .appleBtnRow--footer .appleBtn {
    width: 100%;
    justify-content: center;
  }

  .agentCreatorRoot .appleCard--result .appleBtn.el-button {
    height: 44px;
    font-size: 15px;
  }
}

</style>
