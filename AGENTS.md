# 项目协作规则（AI 智能体必须遵守）

> **唯一权威源**：本文件是项目记忆的唯一权威来源。`docs/` 下的记录（尤其 `docs/homepage-design/implementation/README.md`）只是历史背景，与本文件冲突时以本文件为准。例外：`contracts/app-assistant/` 是应用助手 v1 的契约正文，其决策摘要见第 0 节。旧样式 `common/govuk.css`、`common/hara-site.css`、`common/on-staff.css` 已删除，不得引用或恢复。

## 0. 应用助手 v1 契约（2026-12-22 定稿）

- 产品定位：TransWeb 应用助手，AI 辅助创作的工具和作品管理系统，通过自然语言调用、创建和迭代 Web 应用工具。核心资产只有「工具 Tool」「作品 Work」；AI 技能是入口，不是第三种资产；Agent / 旧平台 Skill / 工作流不再作为一级领域对象。
- 工具是稳定身份 + 不可变 `ToolVersion` + 当前草稿 / 已发布指针；作品是稳定身份 + 不可变 `WorkRevision` + 当前修订指针；Run 固定记录实际使用的 `toolVersionId`。
- 默认运行 `publishedVersionId`；发布指针与 `visibility` 分离，不得把“已发布”自动解释为“公开分享”。AI 创建 / 修改工具只产生草稿，不得自动发布。
- 修改作品只新增 `WorkRevision`；`works.restore` 也新增 `origin:"restored"` 的修订，不把当前指针拨回旧版。修改工具不改变旧作品。
- 必须区分“改工具”和“改作品”。AI 写动作统一走 `/appAssistant/v1/actions` 动作层（tools.* / works.* / runs.get / operations.get），不得用旧 `/user/*`、`/gpt/*` 会话接口代替创建、更新、发布。写动作必须有 `Idempotency-Key`，并发使用 `expectedDraftVersionId` / `expectedPublishedVersionId` / `currentRevisionId` 前置条件，确认走 `428 CONFIRMATION_REQUIRED`。
- 完整规范：`contracts/app-assistant/README.md`、`contracts/app-assistant/ai-action-contract.md`；机器可读 schema：`contracts/app-assistant/v1/domain.schema.json`、`actions.schema.json`；校验：`npm run check:app-assistant-contract`。字段细节以 schema 为准；修改契约时文档、schema、示例必须同步。
- 服务端动作层已接通 `/appAssistant/v1/actions` 的 v1 动作清单（除异步 `operations.get` 外）：全部工具生命周期 `tools.createDraft/revise/publish/publishTo/unpublish/delete`、真实不可变 `appAssistantToolVersion` 与旧工具迁移基线、`tools.run` 固定实际 `toolVersionId`、`works.fork` / `works.restore` / `works.publishTo` / `works.setVisibility` / `works.delete`、全部写动作 428 确认、并发幂等抢占、失败 Run 持久化。新增集合与状态见 `contracts/app-assistant/IMPLEMENTATION.md`。阶段 2 的 `transweb_assistant.py` 技能入口、阶段 3 的 `workspace.html` 工作台与阶段 4 的首页 / 导航切换见该文件和变更记录；校验：`npm run check:app-assistant-contract` / `check:app-assistant-actions` / `check:workspace-ui`。

## 0.1 任务收尾：自动同步源码（2026-12-23 固定）

- 每完成一项本项目任务，只要本次涉及代码、前端页面、内置应用或资源修改，收尾必须自动运行 `npm run sync:service`（等价 `bash scripts/syncServiceSource.sh`），不再等待用户提醒；完成后向用户报告同步结果。
- 脚本先执行 `transweb sync all --source <repo> --yes`（服务端 + `static`，自动重启 Web），再用只含过滤后 `static/bucket` 的临时 source 执行 `transweb sync bucket`；必须排除 `static/bucket/githubDemo`、`static/bucket/apps/micro-lesson_副本`、`personal`、`.transweb`、`.DS_Store`、日志和 `.env`。不要直接把整个 repo 作为 `sync bucket` 的 source，否则会把本地大目录和用户数据带入服务。
- workspace-write 沙箱下该命令需要写入全局 Node 安装目录，使用 `danger-full-access` 执行；脚本会保护配置、用户数据与日志。最后必须用 dry-run 确认“目标服务已是最新”。 若 `package.json` / `package-lock.json` 变化导致 CLI 跳过自动重启，脚本会在依赖声明与锁文件未变时自动补 `transweb restart`；依赖真的变化则停下提示先 `npm ci --omit=dev`。
- 不触发：纯分析 / 问答、没有源码改动、用户明确要求只读或不要同步。

## 1. 硬规则

- 样式选择器不使用深度选择器语法：`:deep()`、`::v-deep`、`>>>`、`/deep/`；需要覆盖 Element Plus 等子组件时，直接写普通选择器（如 `.el-button--primary`）。
- 原因：`.vue` 的 `<style>` 由运行时 [`WebTool.css2json` / `json2css`](static/transweb/webCpu.js) 统一加 `div[transweb-id="…"]` 前缀，不识别 `:deep()`，带包裹的规则会被浏览器整条丢弃。
- 覆盖子组件 / 第三方组件时，仍优先用组件对外暴露的 props、class、插槽；确实要写第三方类名时按上一条直接写普通选择器。
- 存量已清理：2026-11-24 去掉 23 个 Vue 文件中 210 处深度包裹（207 处 `:deep()` / `::v-deep` + 3 处 `/deep/`），后续新增不得再引入。
- 页面只引用 `site.css` + 对应页面样式；新增公共规则放 `site.css`，不要写回各页内联 `<style>`。
- 同一个尺寸 / 颜色只保留一处权威声明；不要用「再加一条 `!important` 压过去」的方式修改。

## 2. 样式归属

| 文件 | 使用页面 | 职责 |
| --- | --- | --- |
| `static/common/site.css` | index / agentHub / skillHub / workflow | 令牌、页眉页脚、按钮、通用排版、站点皮肤层 |
| `static/common/hub.css` | agentHub / skillHub | 广场布局、卡片、筛选、移动端页眉 |
| `static/common/workflow.css` | workflow | 工作流布局、二级导航、移动端页眉 |
| `static/index.html` + `static/home.css` | index | 首页（公开工具 / 创意作品导航）结构与布局；`static/home.js` 负责目录搜索、筛选、分页与页面语言 |
| `static/components/loginBar.vue` | 全站 | 登录按钮与用户浮窗 |

`site.css` 只放跨页规则；页面专属规则留在对应页面文件，不要写回公共文件。

## 3. 尺寸与颜色（当前值）

| 元素 | 值 | 权威位置 |
| --- | --- | --- |
| 桌面页眉 | 72px | `site.css` 页眉皮肤层 |
| 移动端页眉 · 首页 | 56px | `site.css` 的 `@media (max-width: 900px)` |
| 移动端页眉 · 广场 / 工作流 | 64px | `hub.css` / `workflow.css` 的 `html:root body.hara` |
| 语言切换 | 40×40 | `site.css` |
| 页眉主按钮 `.hub-btn` / `.wf-btn` | 40px 高 | `site.css` |
| 登录区 `#loginMenuItem` | 40px 高 | `site.css` |
| 首页主 CTA `.hero-cta` | 52px 高 | `site.css` 皮肤层 |
| 工作流二级导航 `.wf-subnav__inner` | 40px | `workflow.css` |
| 登录浮窗 · 移动端宽度 | body 宽度 - 40px（JS 写入像素值） | `loginBar.vue` 的 `--login-panel-width` |
| 登录浮窗 · 移动端右缘 | 登录 / 用户切换按钮 `.user-trigger-btn` 的右缘 | `loginBar.vue` 的 `--login-panel-right` |
| 朱砂 / 纸底 / 细线 | `#c33a1e` / `#fcfaf3` / `#ded7c7` | `site.css`、`loginBar.vue` |

页眉与页面布局的移动端断点统一为 900px；局部组件（如登录浮窗）按其自身断点处理。

## 4. 页面结构约定

### 登录条与用户浮窗（`loginBar.vue`）

- 外观由「ON STAFF · 登录条与用户浮窗」层负责：朱砂 `#c33a1e`、40px、直角。
- 浮窗是纸片卡：`#fcfaf3` 底、`#ded7c7` 细线、2px 朱砂顶线、无圆角。
- 触发按钮 `.user-trigger-btn` 铺满登录槽位（`width: 100%`），左右各 10px 内边距由按钮自身持有；头像固定宽度，积分数值用 `.pointsValueText` 在内容盒内省略，槽位再窄也不能让内容反向挤掉左右 padding。六个微课顶栏 `.ml-account` 桌面 128px、≤560px 112px，禁止收缩。
- 外壳与移动端定位必须写在文件里**唯一的 `<style scoped>` 块**中，并保持 `<el-popover :teleported="false">`：运行时 `webCpu.renderHTML` 只提取第一个 `<style>` 块、统一加 `div[transweb-id="…"]` 前缀，写在后面的第二个 `<style>` 会被整块丢弃（这正是移动端浮窗越界的根因）。popper 留在组件容器内，前缀选择器才能命中。
- 同一个 SFC 里同名 `@media` 只能出现一次：`WebTool.css2json` 对相同媒体查询只保留最后一块（输出位置仍是首次出现处），拆成多个块会静默丢掉前面的规则。移动端规则集中写在同一个 `@media (max-width: 640px)` 里。
- 移动端浮窗宽度为 `body 宽度 - 40px`，由 `updatePopoverTop` 写成 `--login-panel-width` 像素值（部分 WebView 在 fixed + body transform 下解析 `100%` 不可靠，CSS 的 `calc(100% - 40px)` 只作兜底）；右缘与登录 / 用户切换按钮（`.user-trigger-btn`）对齐；宽度取「body 宽度 - 40px」与「按钮右缘可用空间 - 12px 左侧安全留白」的较小值，由 JS 直接算好，避免按钮不在页眉最右侧时向左越界。`--login-panel-right` 保存按钮到 body 右缘的距离（画布缩放时按比例换算）。
- 画布被 `WebTool.adjustStyle` 缩放时（body 有 transform），`position: fixed` 的包含块是 body 而不是视口；浮窗的页眉下沿、右侧锚点、最大高度都按缩放比换算（`updatePopoverTop` 写 `--login-panel-*` 变量），不要在 CSS 里直接混用 `100vh` 与画布坐标。
- `site.css` 只保留 `#loginMenuItem` 的占位尺寸，不声明登录按钮的背景、描边、字号。

### 微信登录入口（`loginDialog.vue` + `wxAuth.html`）

- 微信扫码 / 一键登录必须内聚在 `loginDialog.vue`，不能只放在 `loginBar.vue`：未登录操作、`authGuard`、`openLoginDialog` 都可能直接打开登录弹窗，此时页面里不一定渲染过 loginBar。
- `loginBar.vue` 只保留登录按钮并调用 card 的 `handleClickBtn` 打开登录弹窗；不要在 loginBar 里再维护一套微信面板。
- 登录弹窗内的微信区块：PC 扫码 + 轮询 + 确认；移动端微信内一键 + 协议勾选；移动端微信外直接显示二维码（用备用手机扫码）+ 轮询 + 确认；短信验证码表单继续作为兜底，必须保留。
- 扫码 / 一键的分流只由 `wxShowQr`（`!wxIsCompact || !wxIsWechat`）判定：`createWxQr`、`switchLoginMode`、配置回填后的自动创建都复用它，不要各自判断 `wxIsCompact`，否则移动端微信外不会出二维码。移动端微信外的扫码提示用 `loginBar.wxQrScanHintMobile`（提示用另一台手机扫），不要复用「使用微信扫一扫」。
- 登录弹窗内「微信登录 / 验证码登录」是可见选项卡，两个面板用 `v-show` 切换；保留被 `display:none` 隐藏的 `.loginModeTabs`（`.nav-link.active` / `#numberLogin`）供 `loginReg.js` 的短信逻辑读取，不能删除。
- 选项卡名称固定为「微信 / 验证码」，与标题「登录 / 注册」同一行，右侧对齐、上下居中；标题 `flex:1` + ellipsis，选项卡 `flex:0 0 auto`，不要把它们拆成两行。
- 微信面板底部提供「使用验证码登录」次操作按钮，调用 `switchLoginMode("sms")`，与顶部「验证码」选项卡行为一致；不能只在顶部提供切换。
- 微信选项卡在 PC 与移动端微信外打开二维码轮询；切到验证码时会 `wxQrCancel` 并停止轮询，切回微信重新创建二维码。配置返回前用户已聚焦短信输入时，不得自动切回微信。
- 微信区块的样式写在 `loginDialog.vue` 唯一的 `<style scoped>` 内；窄屏规则并入现有 `@media (max-width: 420px)`，不要新增同名媒体查询。
- PC 扫码：`/wxLogin/wxQrCreate` → 轮询 `/wxLogin/wxQrPoll` → 手机在 `/wxAuth.html` 确认 / 绑手机 → PC 调 `/wxLogin/wxQrExchange` 换 token；token 只在交换接口返回。
- 移动端：`/wxLogin/wxAuthUrl` → 微信 OAuth → `/wxAuth.html` 绑手机 / 回跳；`wxAuth.html` 写入 `transweb-token` 后 `location.replace(returnUrl)`。
- 登录成功后：优先调用 `task.loginSuccessCallback`（由 `openLoginDialog` 注入），并 `webCpu.fresh(loginRegItem)`；页面没有登录条也没有回调时刷新页面。不能假定 loginBar 一定存在。
- 登录成功后必须关闭登录弹窗：`closeLoginDialog` 同时处理 `renderCardDialog(document.body)` 生成的 `.cardItemMask` 和 `renderCardDialog(card)` 生成的卡片内部 `.CardItem_mask`（前者 remove，后者隐藏并清空）。短信确认按钮也要有兜底关闭，避免不同 opener 传入的 card 形态导致弹窗残留。
- 服务端约束：账号以手机号为唯一键；`wechatBinding` 记录 openid/unionid；未验证手机号不签发 token。
- 后端接口统一放在 `interface/wxLogin.js`（路由）+ `custom/WxLoginTool.js`（逻辑），不要散落到 `interface/test.js` / `webServer.js`；`static/common/authGuard.js` 忽略 `/wxLogin/*`，登录过程中接口失败不触发短信登录弹窗。

### 广场移动端筛选

- `#mobile-categories` 在 `hub-main` 内、搜索框上方；移动端隐藏 `.hub-aside`。
- `#mobile-categories` 桌面隐藏；左侧 `#pc-categories` 保持不变。

### 首页常见疑问

- 首页使用原生 `details` / `summary` 的 `.hm-faq` 手风琴：细线分隔、无卡片底框，问题宋体 20px，右端显示 +/− 线符号，首条默认展开；答案 14px。
- 首页 FAQ 外观只写在 `static/home.css`（`body.hm-index .hm-faq*`）；旧的 `#onStaffSkin` 与 `.faq-heading` 结构已随首页重做移除，不要再引用。

### 邮箱登录与 Google 登录（`loginDialog.vue` + `/googleLogin/*`）

- 「验证码」面板的账号输入框同时接受手机号、邮箱和历史用户名账号（`/^[A-Za-z][A-Za-z0-9_.-]{1,63}$/`，如 `liuwenjin`）：`loginReg.js` 校验这些格式，邮箱 trim 后转小写再传给 `/user/sendSMS` / `/user/check`，避免大小写不同落到两个账号；邮箱验证码与手机号共用 `/user/check` 的 `checkNumber` 登录。没有手机号 / 邮箱的历史账号直接用「用户名 + 万能验证码（`POWER_ADMIN`）」，不点「获取验证码」；验证码校验除 6 位数字外也放行含非数字的 4–128 位管理验证码。`recordValid` 用隐藏 `.loginModeTabs .nav-link.active` 取当前面板（不能按 `aria-selected`，可见的 微信 / 验证码 tab 也有该属性）。
- Google 登录入口在 `loginDialog.vue` 的「验证码」面板底部，不在 loginBar 里；仍复用 loginBar → `loginRegItem.handleClickBtn` → 登录弹窗的链路。`initWxAdapter` 同时补齐 `googleLoginConfig` / `googleLogin` 兜底 adapter。
- 登录弹窗打开后加载 Google Identity Services（`https://accounts.google.com/gsi/client`）并调用 `google.accounts.id.prompt()` 触发 One Tap；`/googleLogin/googleLoginConfig` 下发的 `autoSelect` 决定 `auto_select`（`GOOGLE_LOGIN_AUTO_SELECT=0` 只显示按钮）。Google 官方 `renderButton` 的按钮放在 `loginDialog` 的「验证码」面板底部。
- 服务端 `custom/GoogleLoginTool.js` 独立验签 Google ID Token（JWKS 公钥、iss/aud/exp/email_verified，可选 hostedDomain），账号以邮箱为键：`account=email`、`folderName=hash(email+powerAdmin)`，与 `/user/check` 的邮箱验证码账号一致；首次登录自动建号，**邮箱账号初始赠送积分为 0**（手机号账号沿用 `commonData.initPoints`），邮箱账号不再写首登赠送积分记录；`googleBinding` 集合记录 `sub` / `email` / `folderName`。
- `GOOGLE_LOGIN_ENABLED=0` 隐藏入口，`GOOGLE_CLIENT_ID` 留空默认关闭；`/googleLogin/*` 已加入 authGuard 忽略列表。`GOOGLE_LOGIN_MOCK=1` 仅非 production 生效。
- 登录弹窗的 Google 区块默认隐藏：`GOOGLE_LOGIN_UI_ENABLED` 默认 0，`getConfig().uiEnabled=false` 时 `/googleLogin/googleLoginConfig` 返回 `enabled:false`，`loginDialog.vue` 还要求 `data.uiEnabled === true`（老版本后端没该字段也会隐藏），因此不加载 GSI、不弹 One Tap；要显示显式设 `GOOGLE_LOGIN_UI_ENABLED=1` 并重启。隐藏只影响 UI，`/googleLogin/googleLogin` 接口本身仍可用。
- Google 区块使验证码面板变高：`applyGoogleDialogHeight` 只在 `googleEnabled && loginMode === "sms"` 时把外层弹窗 `maxHeight` 从 400px 扩到 560px，切回微信恢复 400px；`watch` 监听 `loginMode` / `googleEnabled` 触发，不改 `aigcPlugin.openLoginDialog` 的默认 style。
- Google 验签优先用 `custom/googleJwks.json` 内置公钥快照（生产直连 `www.googleapis.com` 会超时 → `GOOGLE_CERTS_ERROR`）；快照里找不到 token 的 `kid` 才走远端 `/oauth2/v3/certs`（可用 `GOOGLE_LOGIN_CERTS_URL` 指镜像），轮换后用 `node scripts/updateGoogleJwks.js` 刷新并重新部署。`verifyIdTokenWithKeys` 仍完整校验签名 / iss / aud / exp / email_verified。
- 邮箱验证码 SMTP 统一由 `custom/MailTool.js` 读 `SMTP_HOST / SMTP_PORT / SMTP_SECURE / SMTP_USER / SMTP_PASS / SMTP_FROM`，删掉了 `interface/test.js` 中失效的硬编码 163 授权码；`node scripts/mailCheck.js` 可只验证 SMTP 登录不发信。163 需「客户端授权密码」并开启 POP3/SMTP。**注意 `custom@transweb.cn` 的 DNS MX 是 ImprovMX（`mx1/mx2.improvmx.com`），只是收件转发地址，不是可 SMTP 登录的账号**——拿它当 `SMTP_USER` 配 `smtp.163.com` 必然 535；`SMTP_USER` 要填真实邮箱账号，或者改用会验证 `transweb.cn` 发信域名的服务（当前 DNS 没有 SPF / DMARC）。

## 5. 本地浏览器验证（截图 / 改动校验）

- `static/.test/` 下 25 个 `.chrome-*` 是 Chrome user-data-dir（profile），不是扩展；只有本地测试残留（History 指向 `127.0.0.1:8765/oa-demo`），没有 transweb.cn 登录态，不能直接截已登录页面。
- Chrome 158 已安装；仓库无 puppeteer / playwright，自动化走原生 CDP（依赖已有 `ws`）。工具已入库在 `scripts/chrome-verify/`：`serve.js` 把 `static/` 映射到 8123，`shot.js` 截图 + 断言 + 收集页面异常（`node scripts/chrome-verify/shot.js <url> <out.png> [w] [h] [scale] [mobile] [evalFile] [waitMs]`），截图产物写 `tmp/chrome-verify/`，启动方式与坑见其 `README.md`。
- 启动 Chrome 必须带 `--no-sandbox`（本机不加会在导航时崩溃），例如：`--headless --no-sandbox --disable-gpu --remote-debugging-port=9223 --user-data-dir="$PWD/static/.test/.chrome-xxx" --hide-scrollbars`。
- 窄视口会触发 `WebTool.adjustStyle` 的 `body` transform 缩放（320px 时 scale≈0.607）：断言用 `getComputedStyle`，`getBoundingClientRect` 拿到的是缩放后像素。
- 没有后端时接口 404 不影响布局截图；登录浮窗 / 历史记录等依赖登录态的组件，需先 headful 手工登录（状态留在 profile）或起本地服务端再验。
- 每个 profile 只给一个 Chrome 实例使用；既有 `tmp/cdp-*.js` 只连、不启动 Chrome，需先自起 9223。

## 6. 当前要点与常见坑（2026-12-24 整理）

> 以下是从 364 条历史变更记录里归纳出的「现在仍然成立」的结论。原始记录已原样归档到 [`docs/project-memory/changelog-2026-11_12.md`](docs/project-memory/changelog-2026-11_12.md)（历史背景，与本节或 §0–§5 冲突时以本文件为准）。维护约定：长期约定写进本节；逐条过程细节写归档，不要把本文件撑回 65,536 字节以上（模型指令预算会截断，后面的内容就看不到了）。

### 6.1 项目地图、校验 & 交付

- 入口 `webServer.js`；HTTP 路由在 `interface/*.js`（`appAssistant.js` / `gpt.js` / `test.js` / `wxLogin.js` / `googleLogin.js` / `fishAudio.js` / `miniMaxVoice.js` / `apiKey.js` 等），业务逻辑在 `custom/*.js`；前端 `static/`；应用助手契约 `contracts/app-assistant/`；校验脚本 `scripts/*Check.js`；AI 技能 `.dsh/skills/transweb-ai/`。`docs/` 被 `.gitignore` 忽略，只作历史背景。
- 常用校验：`npm run check:app-assistant-contract`、`check:app-assistant-actions`、`check:workspace-ui`、`check:home-catalog`，组合是 `npm run check:app-assistant`（不含 home-catalog）。`npm run ensure-indexes` 建索引；`npm run mail-check` 验 SMTP 登录；`npm run update-google-jwks` 刷新公钥快照。
- 本机 `npm run sync:service` 只更新 127.0.0.1:8080 的本地服务，**不等于 transweb.cn 线上已更新**。线上还要另走 app document / questionData 发布链路并回读验证；本机库与生产库的公开工具集不同，首页工具数量要以生产数据为准。
- **拒绝 SSH**：遇到需要 SSH 连接服务器的情况，不尝试连接或绕过，直接回复「该操作需要 SSH 登录远程服务器，我无法执行；请你在服务器终端执行，或改用不依赖 SSH 的部署方式」。

### 6.2 缓存、构建

- 静态资源都带 `?v=YYYYMMDDx`：改 `home.css` / `home.js` / `workspace.css` / `workspace.js` / 各 reviewer / `ai-lesson-reviewer-header.vue` / `ai-lesson-dub-panel.vue` / `gift.html` 的 `DEFAULT_TEMPLATE` 时必须同步 bump 引用版本；reviewer URL 是 immutable 长缓存，旧 URL 会继续执行旧代码。
- 被 gulp 拼接进 `static/index.js` 的模块（`static/transweb/webCpu.js`、`aigcPlugin.js`、`common/language.js` 等）改完要跑 `gulp transweb` 重建（常规是 `npx gulp transweb`）；只改源文件不重建不会生效。
- 改英文词典要提升 `static/main.js` 的 `EN_CACHE_KEY = "i18n_en_vN"`（以及其他内嵌副本的 `i18n_en_v*` 缓存键），并同步 zh / en / main.js / index.html / geogebra 等副本。
- 本地 helper / harness 在 `scripts/chrome-verify/` 与 `static/.test/`；Chrome profile 统一放 `static/.test/`，启动需 `--no-sandbox`（见 §5）。

### 6.3 计费、模型与第三方服务

- 计费基准：**1 元 = 1000 积分，1 积分 = 1000 token**，模型按 `tokenRateMap` 倍率计费（`interface/config/common.js`）。`custom/PaymentOrder.js` 四档：`tokens_5000` ¥5=5000 积分、`tokens_30000` ¥29=30000 积分、`tokens_90000` ¥85=90000 积分、`tokens_300000` ¥280=300000 积分；`recharge.vue` / `recharge-paypal.vue` 的兜底价目表同步。旧档位 id 已删。
- 生成请求可以显式传 `thinking` / `reasoning_effort` / `max_tokens`（`qCallback` 已透传；`aiStreamRequest` 对显式 `max_tokens` 保留，带 `maxTokensField` / `strictBody` 的 OpenAI 仍剔除）。三套数学微课（`streamRequest` 走 JSON body）在 DeepSeek 下显式 `reasoning_effort:"low"` + `thinking:{type:"enabled"}` + `max_tokens:90000`——默认 high 思考会把 65536 输出预算耗在 reasoning，正文为空。圣诞贺卡等走 `requestPrompt` / `aigcGateway` 的 form-urlencoded 调用方只能传 `reasoning_effort:"low"`（`thinking` 对象与数字 `max_tokens` 会被序列化成字符串，上游直接 422）。DSH profile 的 `llm-pi-ai` 每个模型条目必须显式 `maxTokens: 32000`（`~/.dsh/profiles/{desktop,web}/cordis.patch.yml`，改后重启 DSH），否则会按上游默认小上限截断。
- 供应商：ModelMak 的 `claude-haiku-5-5`（`API_KEY_MODELMAK`，`https://api.openai-next.com/v1/chat/completions`，上下文 1M）；官方 OpenAI 供应商（`API_KEY_OPENAI` / `OPENAI_BASE_URL`，流式 `stream_options.include_usage` 默认开、`OPENAI_STREAM_USAGE=0` 关；非流式 `max_tokens`→`max_completion_tokens`；`strictBody:true` 删 `parameters`；`gpt-5.2` / `gpt-5-mini` / `gpt-5-nano`）。
- MiniMax：国际站 Key 必须用 `https://api.minimax.io`（`.cn` / `.minimaxi.com` 返回 2049 `invalid api key`）；系统音色 57 个（默认 `female-chengshu`），克隆音色从 `/miniMaxVoice/listVoices?includeRemote=true` 取（过滤 `kind=system` 避免重复）；结果页只给音色选择 / 试听，**不提供复刻 / 管理 / 添加已有音色入口**（`/miniMaxVoice/cloneVoice` / `importVoice` 后台仍可用）。`speech-2.8-hd` 3.5 元/万字符、`turbo` 2.0 元/万字符、复刻 9.9 元/个。
- Fish Audio 直连 `api.fish.audio`、**不用代理**（`FISH_AUDIO_PROXY` 已删）；`/fishAudio/diagnose?tts=1`、`scripts/fishAudioCheck.js`、`scripts/miniMaxVoiceCheck.js` 是直连自检（不打印 Key）。

### 6.4 账号与本地存储

- 登录规则见 §4（微信 / 邮箱 / Google / 用户名万能码）。补充：邮箱新建账号初始积分为 0（手机号沿用 `commonData.initPoints`）；`/user/check` 与 `/user/getLoginInfo` 的 projection 都要带 `name / name_zh / name_en`；万能验证码 `POWER_ADMIN` 前端放行 4–128 位含非数字的输入；`recordValid` 读隐藏 `.loginModeTabs .nav-link.active`（不能用 `aria-selected`）。
- **localStorage 不放大内容**：登录写 `userInfo` 一律走 `webCpu.saveUserInfoToStorage(data)`（>4KB 的 image / agentList 等剔除并吞配额异常）；`webCpu.migrateLargeLocalStorage()` 启动时迁移清理。大 / 临时状态（`currentWebApp`、`agentInput`、`currentPromptContent`、`currentDocumentMeta`、`transwebScript` 等）放 `sessionStorage`；`tw_app_doc_v2_*` 每页只保留当前 id 一份；旧 `transwebWebApp`、旧 `i18n_en_v*` 会清掉。之后新增的大状态不要再写 localStorage。
- 充值成功刷新登录条：`aigcPlugin.updateLoginStatus()` 要查 `webCpu.cards.loginRegItem || webCpu.cards.loginRegCard` 再 `webCpu.fresh`；支付成功要等 `status === "credited"` 再刷新余额。
- 微信内 JSAPI 支付：OAuth 回跳保留原页参数并追加 `payEntry=true&planId=...`（`/` 首页不加载 main.js 的 payEntry 处理，不要回首页）；已有 openid 要复用，不用同一个 code 二次换 openid；换 openid 成功后不要 `history.replaceState` 改 URL（wx.config 签名 URL 会变，`wx.chooseWXPay` 拉不起）。充值弹窗移动端支付条固定底部、手机两列 / ≥768 四列，首屏用兜底价目表立即渲染。
- Google 登录 UI 默认关闭（`GOOGLE_LOGIN_UI_ENABLED` 默认 0；隐藏时不会加载 GSI / 不弹 One Tap）；验签先用 `custom/googleJwks.json` 快照，快照没有的 `kid` 才拉远端；SMTP 统一由 `custom/MailTool.js` 读 `SMTP_*`（详见 §4）。

### 6.5 数据 / 接口 / 记录

- `questionData` 是结果与作品修订的存储；`recordType:"toolCall"` 工具调用记录默认 `isShare:"false"`、`mongoQuery` / `aigcHistory` 默认过滤（`recordType != "toolCall"` 且 `type != "aigcTool"`）。`GET /deepseekTool/toolRecords` 一次请求返回工具调用记录；`uploadText` 版本记录要带生成记录 `recordId`。`mongoQuery` 的 `preview=1` / `previewLength` 是 opt-in；历史页 `pageSize=10`、请求序号防竞态。
- 记录归属看 `folderName`（不是 `account`；类型可能是 string 或 number，查询条件要兼容）。`/user/updateQuestionData` 可接受 `result` 为 JSON 字符串，创建者校验 `folderName`；该路由单独放宽 40MB JSON（全局 3MB）；Mongo 单文档 16MB，`dubAudioZip` base64 限 12MB 以内。
- 配音附件：`/user/saveNarrationPackage` 把 ZIP 写到个人空间 `other/` 并更新 `questionData.attachment`，保存前先删旧附件（只留最新一份）。`traceVersions` 只返回摘要，可能没有 `attachment` / `folderName`；登录态下不要用摘要覆盖完整的 `window.__ML_CURRENT_RECORD__`，reviewer 拿到的预取记录没有 `attachment` 时要重查完整记录。
- 公共只读目录 `GET /appAssistant/publicCatalog`（无需登录）：首页只调用 `type=tools`，并带 `agent=4140329349&appName=appGenerator`。`toolsSearch` 新增可选 `agent`（按 `pptItem.appAgent`）和 `appName`（按 `pptItem.appName`），可与原条件叠加。`works` 的 `source.toolName`（≤120 字）与 `description`（≤600 字）是可选展示字段。
- 应用助手动作在 §0 的清单之外又新增了 `tools.delete` / `works.delete`（仅所有者、写动作 428 确认、软删 `_delete:true`、幂等；删作品连同全部修订、删工具不级联作品；`readWorkGroup` 过滤 `_delete`），以及 `tools.publishTo` / `works.publishTo`（把当前工具版本 / 作品修订发布（覆盖）到另一个同类型 ID：源与目标都需所有者、写动作 428 确认、目标旧版本保留、工具版本须校验通过、工具同时改草稿与发布指针、作品产生 origin:`published` 新修订），当前共 22 个动作。工作台每个自有工具 / 作品的「⋯」操作浮窗含目标 ID 输入与「发布（覆盖）」按钮（先读目标当前指针；确认用 `<dialog>`）。删除确认（工具 / 作品 / API Key）由 `workspace.js` 的轻量 DOM 浮层直接挂到 body，点击时同步弹出、不等待首个 428 网络往返；服务端 428 的二次确认自动放行。不再每次打开都拉取并挂载 `workspaceDeleteConfirm.vue` + Vue + Element Plus；其余 428 操作保留原生 `<dialog>`。

### 6.6 首页、工作台、应用外壳

- 首页 = `static/index.html` + `static/home.css` + `static/home.js`。**只做公开工具目录**：请求 `?type=tools&limit=50&agent=4140329349&appName=appGenerator`（常量 `TOOL_SCOPE_AGENT` / `TOOL_SCOPE_APP_NAME`），不请求公开作品接口、不显示作品数；作品橱窗只读 `static/home-showcase.json` 的 6 件人工精选（960×600 真截图在 `static/assets/home-showcase/`）。分类用 `TOOL_CATEGORY_BY_ID`（44 个工具固化）+ 名称规则兜底；`toolUrl()` 全部带 `solo=true`（橱窗作品链接带 `dataId…&dataView=true&solo=true`）。有搜索 / 分类叠加、URL 深链、骨架 / 空 / 错态、中英文；首页 `--hm-*` 变量提到 `html body.hm-index`（法务 `<dialog>` 在 `.hm-home` 之外）。生产目录当前 15 个工具（2026-12-24 拉取）；演示与图表含商业模式画布内容生成器。
- 工作台 = `static/workspace.{html,css,js}` + `static/webApps/document/skillCreator.vue`。首页主栏「最近作品」次栏「最近工具」；工具详情「调试工具 / 修改工具」双 tab；工具列表卡片与首页最近工具都不再显示「打开工具页面」按钮（卡片标题仍直达 `skill.html?id=`），主操作「调试工具」改为红字（`.wa-btn--primary`）；操作收进 `details` 更多菜单，删除确认用 `workspace.js` 的轻量原生 DOM 浮层（不挂载 Vue）；PC / 移动预览切换会重设 iframe（`refreshPreviewFrames` 不丢草稿）；作品详情有版本选择 + iframe 预览 + 可见性 switch。列表是两列白色卡片（主信息列 + 236px 操作列），≤640 操作列纵向叠放；作品按来源工具分组，每组展示已加载作品并在超过 3 条时限高为内部滚动条，滚到底按该 toolId 的 works.list 游标翻页；外层窗滚动触发下一批工具分组；查询固定 `callableOnly:true`，`#waToolScope` / `#waWorkScope` 三项 `public / private / all`（`mine` 取回后按 `visibility !== "public"` 再过滤）。首页 / 工作台工具范围都用 `agent=4140329349` + `appName=appGenerator`（生产公开工具 15 个；作品组查工具名不加过滤）。工具 ID 与作品 ID（链接 dataId）的复制按钮均已移到对应卡片右下角、操作按钮组下方、右对齐（`.wa-card__id`，窄屏 max-width 160px 换行）；卡片中不再显示「工具 ID」「作品ID（链接 dataId）」可见标签，只显示缩写 ID + 复制按钮（完整语义仍在按钮 aria-label）。工作台首页最近作品同样在右侧操作按钮组下方放 `.wa-card__id`；最近工具在 `.wa-mini-item__actions` 左侧与操作按钮同一行放 `.wa-mini-item__id`，`.wa-action-group { margin-left:auto }` 推右。 最近作品的左下角来源工具只显示带链接的工具名，不显示「工具」前缀与工具 ID；主作品分组标题标「所属工具」，只显示工具名不显示工具 ID，右侧用展开 / 收起按钮收起组内作品（替换原「打开工具」链接）；作品详情的所属工具同样不带 ID。 工具与作品主列表/最近列表的标题均为 `.wa-title-link` 直达（新窗口）；作品更多浮窗不再有「打开成品」链接，工具浮窗本来就没有打开入口、工具页面与首页最近工具卡片均已移除「打开工具页面」按钮（标题链接仍可打开），「调试工具」为红字主操作。工具 / 作品卡片（主列表与首页最近列表）底部统一用 `.wa-card__meta` 以灰色字体显示更新时间和标签项（跨两列、位于操作与 ID 区之后）；操作按钮的更多浮窗不再显示更新时间和标签项（工具浮窗原更新时间 / 标签已移除，`.wa-menu-tags` 样式删除）；作品列表主信息区不再显示 `outputKind` 原始类型字符串（如 json），首页最近作品也不再在 `<small>` 里显示类型 / 更新时间；`normalizeTags` 修复空 JSON 数组字符串 `"[]"` 被拆成名为 `[]` 的标签的问题（数组里的 `[]` 占位也忽略），前端标签列表同样过滤 `[]`，空标签时只显示更新时间。工具 / 作品卡片（主列表与首页最近列表）的简介最多显示两行，超出用省略号，且 `title` 属性保存完整简介用于鼠标悬停提示。
- 工作台按钮层级：`.wa-btn--primary` 是白底朱砂字 + 描边（第二层），只有页头「＋ 新建工具」用实心朱砂 `.wa-btn--cta`；危险确认按钮实心朱砂。
- `skillCreator.vue`「更多我的 Apps」：卡片式「更多」→ `el-dialog`，每页 10 条滚动加载、服务端搜索（`$or` name/title 正则转义）、发布状态徽标、`el-popover` 删除确认；`WebTool.adjustStyle` 缩放时 `syncMyAppsDialogViewport()` 补偿遮罩位置。i18n 文案改动要同步组件 COPY + `index.html` / `main.js` / zh / en。
- `skill.html` / `agent.html` 的 `solo=true&id=`：提前并行预取文档（写 `localStorage.tw_app_doc_v2_<id>`，3s 后静默刷新，`mode=edit/design` 不读缓存）；`solo-tailwind-shim.css` 覆盖常用 `tw-*`（**新增 `tw-*` 类要补 shim**，否则 solo 页无样式），`window.__ML_CARD_LITE__` 跳过 Bootstrap / icons / animate / jsMind；内联首屏 loading 由 `window.__twBootLoader.dismiss()` 正常收掉；`webServer.js` 只对 `solo=true&id=` 的 HTML 设 `max-age=60`。prompt 太长时用 sessionStorage，别再塞 localStorage。

### 6.7 微课 / reviewer 套件

- 共享 reviewer 在 `static/bucket/apps/micro-lesson/`：`micro-lesson-reviewer.vue`（healing 等）、`jesus-lesson-reviewer.vue`、`ai-lesson-reviewer.vue`、`math-lesson-reviewer.vue`、`christmas-card-reviewer.vue`，以及共享 `ai-lesson-reviewer-header.vue` / `ai-lesson-dub-panel.vue`。当前 appCode 引用：healing / jesus `?v=20261221b`；三套数学**都用个人副本** `/bucket/personal/1714628260/other/math-lesson-reviewer-guided-20261223.vue?v=20261225b`（共享 `math-lesson-reviewer.vue` 未改）；圣诞（含 gift.html 的 `DEFAULT_TEMPLATE`）`christmas-card-reviewer.vue?v=20261224a`；AI 通识用 `/bucket/example/ai-lesson-reviewer-story-v6.vue?v=20261219c`；2dc843 圣诞用专属 `christmas-card-reviewer-20261222.vue?v=20261224b`（`_preserveDubOnCodeChange` 等分支）。改 reviewer / 共享组件必须同步 bump 引用版本；线上需重新发布 reviewer 与对应 appCode 才生效。
- 时间轴：**音频时长是字幕与动画窗口的唯一基准**。`buildNarrationTimeline` 用 `speechDuration` 累加 `ns/ne`，`slot = max(speechDuration + TAIL, MIN_SLOT)`。默认常数各 reviewer 不完全一致：`ai-lesson-reviewer.vue` / `jesus-lesson-reviewer.vue` 是 `TAIL 0.08 / GAP_SENTENCE 0.2 / GAP_CHAPTER 0.5 / MIN_SLOT 0.3 / END_PAD 1.0`；`micro-lesson-reviewer.vue` / 数学 guided 副本是 `TAIL 0.08 / GAP 0.04 / MIN_SLOT 1.2 / END_PAD 0.6`。页面只读 `cues[].ns/ne`，不要再生成 `start/end/vs`，幕内用 `u=(T-ns)/(ne-ns)` 归一化，不能用 sec 当动画窗口。停顿校对（`narrationRhythm.gaps`，标点 + 语速微调，0.12–0.42s，章节首句 0.62s）目前只在 ai-lesson / jesus / christmas reviewer 有，配音全部完成后 450ms 自动跑一次；`syncedNarrationCues` 让五个 reviewer 的「内容要点」显示重排后的 `ns/ne`（`retimed`）。
- 音画与播放：桌面走 iframe 时间轴；iOS / 微信（`narrationIosRuntime || narrationWechatRuntime`）统一**宿主 `<audio>` 单轨 WAV**（1px audio 挂 DOM，手势内 `unlockHostTimelineAudio`，watchdog 补播）；录制注入 `devicePixelRatio=1` 避免 WKWebView 画布内存白屏（不是配音内存）；旧生成页用 `repairLegacyPlaybackClock` / `stamp0 = stamp;` 修时钟快进。**调用 `setNarration` ≠ 页面已接管配音**（可能只是空 ack 空壳）：还要经 audio / play 探测或 `pageNarrationLooksHandled()` 才停 fallback；1.2s 内未真正创建 / 播放音频就自动 fallback。页面自带 audio 被接管时静音但保留 play/ended 时序；同一时刻只允许一路未静音音频；seek / replay 要同步宿主音轨。按用户要求「点击开启配音声音」按钮已移除（`showNarrationUnlockPrompt` 空操作，改为自动解锁 + 无声重试），只保留「开始播放配音」可见兜底。
- 录制 / 截图：`visibilitychange` 时暂停动画 + MediaRecorder 并在回来恢复（用户手动的暂停保持）；`pauseRecording` / `resumeRecording` 同步 `controlPlayback`；停止录制前先 pause 动画；后台跳过自动收尾轮询；`recordingReminderText` 提示「录制画面与配音 → 转换 MP4」。开场 2 秒要点卡 / 海报录制也走同一快照，`window.__ML_INTRO_META__` 控制 `showQr`，开场期间压住 MICRO 时钟 / 字幕 / 配音。三个 reviewer 的播放控制条按 `canvasFrameWidth` 分级（is-narrow / compact / tight / tiny）。
- 附件 / 字幕：`loadNarrationAttachment` 匿名可读（有 `recordId` 即可，有 token 才带 token；`subtitlePermission` 仍要求同 folderName + token 才能保存）。附件是 `other/` 的 ZIP（manifest + mp3）；`saveNarrationPackage` 先删旧附件；`dubAudioZip` 是兼容的旧内嵌字段。`getCurrentRecordId` 的兜底：`window.__ML_CURRENT_RECORD__` / `window.__VIEWER__.record`；版本切换不能丢完整记录。只改 C 行字幕（不改音频）必须保留逐句音频并重算计时 / 自动校对（`_preserveDubOnCodeChange`；2dc843）。
- 生成协议：各微课都有 `mlJson*` 修复管线（严格 parse → 列修复 → 行数组救援 → 字段归一 → 补 DOCTYPE/html）。**AI 通识（ai_literacy）已改成信封输出** `<<<ML_META>>> / <<<ML_CODE>>>（原始 HTML，不 JSON 转义）/ <<<ML_HIGHLIGHTS>>> / <<<ML_END>>>`，页面用 `static/common/ml-runtime/1.0.0.js` 的 `MLRuntime.boot({scenes,palette})`（`SCENE_SPEC` + 41 iconKey + preset，`jsonMode` 默认开，`validateRuntimeCode` 校验，旧作品走 legacy）。数学三套仍用 JSON 数组 `code`，`JSON.parse` 成功是 P0 硬门槛（元素自带逗号 ≠ JSON 分隔逗号）；三份数学 prompt 的防护段一致（boot、运行时防护、AUDIO/syncAudio、单音频、声明自检）。各 app 的预算 / 行数 / 反斜杠规则以当前 `appPrompt.md` 为准，过时的旧协议不要照抄。
- 公式 / 黑板：三套数学与 `micro-lesson_math` 的 appCode 在预览 / 存档注入 MathJax（`window.__ML_MATH_ENGINE__`，`ml-math` 块，SVG 字体 data URL；不改 `accountData`，存档写进 `code`）；黑板注入 `window.__ML_BLACKBOARD_ENGINE__`（木框 + 深绿板 + 粉笔槽，深色自动抬亮、浅色卡片转深色）。引擎失败降级 `L.Text` 原文。`dataView=true` 分享页隐藏结果工具栏；微课移动端 `.ml-shell` 不要用 `height:100dvh` 固定方案（按宿主内容框高度）。
- 版面 / 样式：reviewer 已统一「编辑部纸片」外壳，所有 SFC 保持唯一 `<style scoped>`、不要 `:deep()`；`ai-lesson-reviewer-header.vue` 在 `@media (max-width:640px)` 会隐藏 `.tl-capture-toolbar`（要显示必须更高权重覆盖，guided math 就是这样做）。宽屏 ≥1024 两列（guided math 横版也两列），≤640 手机隐藏操作工具栏（guided math 工具栏移到画布下方），画布位置、二维码开关等用 reviewer 现有规则。

### 6.8 已知未收口 / 风险

- **线上 transweb.cn 的 `gift.html` 还是旧版**（`DEFAULT_TEMPLATE` 指向旧 reviewer，旧浏览器缓存里的 reviewer 会误报 `<audio>` 加载失败）。共享 `static/bucket/assets/html/gift.html` 没有可用 API 写入通道（PUT `/bucket/assets/html/gift.html` 返回 404，bucket 中间件只允许 `/bucket/personal/<folder>/…`），线上生效需要把新版部署到服务器；临时可用带 `template=…christmas-card-reviewer.vue?v=20261224a` 的链接打开。本地 `npm run sync:service` 已是最新。
- 三套数学微课的「断线续跑」已写进本地 `/gpt/aiStreamCapabilities` 与 appCode（`__resumeOnDisconnect` + `ml_pending_generation_v1_<documentId>` 轮询），但 2026-12-23 查生产 `transweb.cn` 仍 404 —— 生产部署新 `interface/gpt.js` 后才启用；能力 404 时自动回退旧流程。
- 线上 reviewer / appCode 是独立副本，本地 `static/` 改完不会自动上线（需发布 + 回读验证）。`docs/homepage-design/implementation/README.md` 等旧文档仅历史，冲突以本文件为准。

### 6.9 往哪查

- 全部 364 条逐条记录：`docs/project-memory/changelog-2026-11_12.md`（2026-11-26 ～ 2026-12-24，按原顺序）。更早的改动已不在本文件；改某模块前可先在归档里搜关键词（文件名 / 函数名 / 事故现象）拿到完整上下文。
- 契约细节：`contracts/app-assistant/README.md`、`ai-action-contract.md`、`contracts/app-assistant/v1/*.schema.json`、`contracts/app-assistant/IMPLEMENTATION.md`。

## 7. 变更记录

变更记录只追加，不写进上面的规范；改规则时同步更新本文件，不要让文档与代码各说一套。

- 2026-12-24：整理项目记忆——原 364 条变更记录原样迁到 `docs/project-memory/changelog-2026-11_12.md`；本文件新增「§6 当前要点与常见坑」并保留本节的短变更记录。以后新增变更直接追加一条短摘要（不要贴大段过程），详细记录进归档。
- 2026-12-24（圣诞动态贺卡 2dc843「输入修改建议→确认后异常」）：线上 app document 在 12:56:56 被回退成旧版 appCode（191672 字，缺 11:36 上传的 `reasoning_effort:"low"` / `thinking:{type:"enabled"}` / `max_tokens:90000` 的修改请求参数与新版 UI）；修改请求走默认 high 思考时容易耗尽输出预算，导致「说一句要改什么…」确认后拿不到正文、`switchResultStatus` 报格式异常并退回第一步。已从 `static/bucket/githubDemo/.transweb/apps/2dc843…/appCode.vue` 恢复新版（316108 字，reviewer `christmas-card-reviewer-20261222.vue?v=20261224a`）并 PUT 线上 document + 回读一致；页面加载无异常。遗留：排查时在作品上生成了几条测试修订（已 `works.restore` 回原内容作为当前修订）和 3 个工具草稿版本（draft 指针已回 v1 基线）。
- 2026-12-24（2dc843「修改建议」确认后 422 的真正根因）：恢复新版后复现 422。根因是 `handleGenerate` / `modifyGenerate` 走 `aigcInterface.requestPrompt` → `aigcGateway` 适配器默认是 **form-urlencoded**，新增的 `query.thinking` 对象与数字 `query.max_tokens = 90000` 被 `AjaxInterface` 序列化成字符串，上游直接返回 422（`Request failed with status code 422`）；`reasoning_effort:"low"` 是字符串不受影响（实测单独保留它：200，25.9s，返回 31513 字）。修复：两处删掉 `thinking` / `max_tokens`、只保留 `reasoning_effort:"low"`（appCode 上传线上，回读 746158 字节一致）；`interface/config/interface.js` 的 qCallback 同时兜底把字符串形态的 `thinking` / `max_tokens` 还原为对象 / number。验证：headless Chrome 重新点「修改建议→确认」→ `aiGatewayRequest` 200，页面停在 result 态。备注：又清掉 5 条测试生成记录，作品当前修订仍是恢复的原稿。
- 2026-12-24（2dc843「修改贺卡内容」表单支持副标题 description）：专属 reviewer `christmas-card-reviewer-20261222.vue` 在标题下新增「副标题」输入（maxlength 40，初值取自 `accountData.description`，保存时校验长度并随 patch 写回 `accountData.description`），同时补 `editForm.description` 的 data 声明 / `openCardEditor` 回填 / `saveCardContent` 校验 + patch；reviewer 引用从 `?v=20261224a` 升到 `?v=20261224b`。已上传线上 reviewer（829,987 字节）与 appCode document（746,158 字节）并回读一致；headless Chrome 验证：表单出现副标题输入且回填正确 → 改为测试值保存 → header `.spec-summary` 即时更新为测试值 → 已将记录 description 恢复原文。
- 2026-12-24（影院级产品介绍片）：新增 `docs/assets/transweb-cinema-intro/`——90s / 1920×1080 / 24fps 的 TransWeb 产品介绍片 `transweb-cinema-intro.mp4`（2160 帧，H.264 High + AAC 48k，−16.1 LUFS / −1.5 dBFS），含 `poster.png` / `poster-teaser.png` / `storyboard.png` / `script.md` / `voice.srt` / 源 HTML 与可复现脚本。旁白 9 句（MiniMax `speech-2.8-hd` / `Chinese (Mandarin)_Radio_Host` / speed 0.9），画面由 `source/film.html` 的 `window.renderAt(t)` 逐帧渲染，配乐音效由 `source/make-score.py` 原创合成（无第三方版权素材）。真实素材来自 2026-12-24 的 `https://transweb.cn/` 1920×1080 首页 / 工具目录截图与 `static/assets/home-showcase/` 的 6 张作品图；v1/v2/v3 版本卡是「修改作品 = 新增修订」的语义示意。详见 `docs/assets/transweb-cinema-intro/README.md`。
- 2026-12-24（工作台发布覆盖）：新增 `tools.publishTo` / `works.publishTo`（写动作、428 确认、幂等；源 / 目标均需所有者；目标版本指针作前置条件）。工作台每个自有工具 / 作品的「⋯」浮窗提供目标 ID 输入与「发布（覆盖）」按钮：先读目标当前状态，再弹 `<dialog>` 确认；工具复制校验通过的当前草稿版本为目标新版本并同时更新草稿 / 已发布指针，作品复制当前修订为目标 `origin:"published"` 新修订；旧版本、源资产与目标可见性均保留。契约 schema / 文档、action / workspace UI 校验与 transweb-ai 技能已同步。
- 2026-12-24（工作台操作浮窗 UX 重做）：`.wa-more__panel` 加宽到 320px（窄屏随视口收窄），改为按触发器定位的视口 `fixed` 浮层并支持上下翻转、resize 重排、滚动关闭，修复作品固定高度分组 `overflow-y:auto` 裁切浮窗；统一「操作」标题头、主操作/状态/发布（覆盖）/危险区分区与说明层级，当前 ID 改为缩写 + 复制按钮，新增字段级内联报错（空值 / 自指）、`aria-invalid`、「正在核对目标…」忙碌态、44px 级命中高度、focus 样式与 reduced-motion 降级；工具/作品菜单共用统一渲染器。
- 2026-12-24（工作台作品 ID 对齐链接 dataId）：操作浮窗此前展示的「作品 ID」是稳定 Work ID，而「打开成品」链接里的 `dataId` 是 `currentRevisionId`，两者确实不同。现在作品浮窗复制的是 **当前修订 ID**，标签写明「作品 ID（链接 dataId）」，与链接完全一致；目标作品 ID 输入也支持粘贴该 dataId。动作层 `works.publishTo` / `works.get` 通过 readWorkGroup 按修订 ID 定位所属 Work，并用该 Work 的 `currentRevisionId` 做前置条件，已补 action 测试覆盖 `targetWorkId` 传 dataId 的路径。工具 ID 不受影响。
- 2026-12-24（发布覆盖后内容看起来没变）：`works.publishTo` 先前保留目标的 title/description/tags，导致新 current revision 的 result 已经是源内容、工作台列表却仍显示旧标题与简介（实查库确认 current 指针已移动、内容哈希等于源）；`tools.publishTo` 也未同步目标工具的 name/summary/tags/time。现在两者统一从源当前版本复制展示元数据（作品写入新修订记录；工具写入目标 pptItem 并更新 time/updateTime/publishTime），可见性继续保留；action 测试改为断言标题 / 简介 / 标签同步。
- 2026-12-24（工具空态「新建工具」无反应）：`#waCreatorPanel` 只在首页视图，工具页空态按钮此前直接 `setCreatorOpen(true)` 打开的是隐藏面板。现在从非首页点击任意 `[data-wa-open-creator]` 先走 `#create`（`getViewFromHash` 映射到 home），hashchange 路径执行 `showView("home")` 后再展开创建器；首页按钮仍保持展开 / 收起。workspace UI 测试新增工具空态点击 → #create → 首页视图 + 创建器可见且 aria-expanded=true 的覆盖。
- 2026-12-24（发布表单输入与按钮一体）：`.wa-publish-form__row` 把目标 ID 输入与「发布（覆盖）」按钮放在同一行、共用 1px 外框与 focus-within 高亮，按钮贴右无间距；表单 label 改用 for/id 关联（不再把 input 包在 label 内），移动端仍保持 44px 行高。workspace UI 测试断言两个子元素同行顺序与 label 关联。
- 2026-12-24（工具 / 作品列表滚动翻页）：`loadTools` / `loadWorks` 首屏保持 `limit:50` 并保存 `nextCursor`，新增 `loadMoreTools` / `loadMoreWorks`：window scroll 距分页区 ≤160px 自动带 cursor 拉下一页；分页区含「向下滚动自动加载下一页」提示与 `[data-wa-load-more]` 按钮兜底（加载中禁用、aria-busy）。追加按 ID 去重；作品分组重算时保留既有 visibleCount / revealStart；客户端过滤导致本页无新增会继续请求；summary 在还有下一页时显示「已加载 N …，向下滚动加载更多」，最后一页才显示「共 N …」并隐藏分页区。搜索 / 筛选 / 切视图会重置 page 状态并以 sequence+page 对象防过期响应。workspace UI 测试加入工具 1→2 与作品 5→10→12 的 scroll 触发分页断言。
- 2026-12-24（作品分组两级滚动分页）：作品页改为两级独立游标：外层窗滚动触发 `loadMoreWorks`（全局 works.list cursor，发现下一批工具分组）；每组 `.wa-work-list` 内部滚动距底 24px 触发 `loadMoreWorksInGroup`（只带该组 toolId + 独立 serverCursor，limit 50）。去掉 visibleCount 截断，组内已加载作品全量渲染，>3 条时设 3 行 max-height、overflow:auto、tabindex=0；组页脚提示「向下滚动加载本工具更多作品」+ 按钮兜底，无下一页时提示「组内滚动查看全部作品」。组 hasMore/serverCursor/serverLoaded/loading 在 syncWorkPage 中保留；组内加载后先 capture 全部组 scrollTop、sync+render 后 restore。workspace UI 测试覆盖 5→10→11（组内两次）→12（外层滚动补出第二工具分组）以及 toolId/cursor 请求断言。
- 2026-12-24（首页演示与图表补商业模式画布）：线上工具实际名为「商业模式画布内容生成器」（id `3ef825faa140d75059bbe2b27f594d7c`），旧 `FAMILY_DEFS` / `INTENT_DEFS` 只按短名「商业模式画布」匹配导致首页「做演示与图表」意图卡与「演示与图表」家族卡漏掉它。现已把该 ID 加入 `TOOL_CATEGORY_BY_ID` → presentation，并为 presentation 的 family/intent 定义增加 `ids` 列表与按 ID 收工具（`idMap` + `defTools` 去重），把实际全名和 `TOOL_COPY` 文案补上；`home.js?v` 升到 20261224a。用线上目录 JSON 做 jsdom 渲染验证，两个卡的链接都包含该工具。
- 2026-12-24（作品 ID 复制移到卡片右下角）：作品操作浮窗中的「作品 ID（链接 dataId）」+复制按钮移除（工具浮窗的工具 ID 复制保留）；改在每条作品卡片 `.wa-work-row__actions` 的 `.wa-action-group` 下方渲染 `.wa-work-row__id`（width:100%、justify-content:flex-end、右对齐、窄屏 max-width 160px 换行），复制值仍为 `currentRevisionId`（链接 dataId），`data-wa-copy-text` 全局点击处理不变。`.wa-menu-copy` / `__label` 样式从 `.wa-more__panel` 作用域提升为通用，桌面 label 去掉「作品」后的空格并收紧 gap/padding 以保持单行；workspace UI 测试改为断言浮窗不再有复制控件、卡片内 ID 位于操作按钮组之后且点击复制完整 dataId。
- 2026-12-24（工具 ID 复制也移到卡片右下角）：工具操作浮窗中的「工具 ID」+复制按钮同样移除；工具卡片 `.wa-card__actions` 的 `.wa-action-group` 下方与作品卡片共用 `.wa-card__id` 布局（由 `.wa-work-row__id` 更名，宽 100%、justify-content:flex-end、右对齐、窄屏 max-width 160px 换行），复制 `tool.id`。`.wa-menu-copy` 仍保持通用样式与全局 `data-wa-copy-text` 处理；workspace UI 测试新增工具浮窗无复制控件、工具卡片操作组之后有 ID/复制按钮且点击复制完整工具 ID 的断言。
- 2026-12-24（卡片去 ID 标签）：按反馈，workspace 工具/作品卡片右下角的 ID 区删除 `.wa-menu-idlabel` 可见文字（工具 ID / 作品ID（链接 dataId）），只保留缩写 ID + 复制按钮并继续右对齐；`assetIdNote` 的 label 仅用于复制按钮 aria-label，`.wa-menu-idlabel` CSS 随之删除。UI 测试断言卡片 ID 区无可见标签、无 label 元素，点击仍复制完整 ID。
- 2026-12-24（最近列表补 ID 复制）：工作台首页最近作品 `miniWork` 在 `.wa-mini-item__actions` 的操作组下方追加 `.wa-card__id`（缩略 currentRevisionId + 复制，右对齐）；最近工具 `miniTool` 在同一个 `.wa-mini-item__actions` 行里先渲染 `.wa-mini-item__id`（缩略 tool.id + 复制），操作组用 `margin-left:auto` 保持右侧，桌面同/左下与操作按钮同一行。`#waHomeTools .wa-mini-item__actions` 改为 flex-start + 自动边距，gap 6px 且最近工具复制按钮同样收紧 gap/padding；桌面与 390px 宽度下均保持同一行，极窄才换行。无可见 ID 标签。workspace UI 测试加入最近作品、最近工具两处 ID 复制按钮的结构与值断言。
- 2026-12-24（最近作品来源工具去掉 ID）：工作台首页最近作品 `miniWork` 的 `.wa-mini-item__tool` 内，`toolRefMarkup` 改为只渲染带 `skill.html?id=` 链接的 `workToolName`，删掉「工具」前缀与 `toolIdMarkup` 完整 ID（同时移除无用的 `.wa-tool-ref__label` CSS）；主作品列表按工具分组标题里的完整工具 ID 不受影响。workspace UI 测试断言最近作品工具链接文本严格等于工具名且没有 `.wa-tool-id` / 标签。
- 2026-12-24（卡片标题直达、作品浮窗去掉打开成品）：workspace 的 toolCard、workRow、miniTool、miniWork 标题包成 `.wa-title-link` 锚点（`target=_blank rel=noopener`，工具走 `toolPageUrl`、作品走 `workPageUrl`，title 复用原 h3/h4/strong 版式，hover 朱砂下划线、focus-visible 描边）；`workMenuContent` 删除 `打开成品` 的 `.wa-menu-link`，浮窗保留可见性/版本/发布覆盖/删除。工具更多菜单没有打开入口，工具卡片与最近工具的主操作按钮不变。workspace UI 测试改为断言标题链接、浮窗无打开成品链接。
- 2026-12-24（作品分组标题：所属工具 + 展开收起）：作品列表分组标签「工具」改为「所属工具」；移除分组标题的工具 ID 与「打开工具」链接，改用带 `aria-expanded` / `aria-controls` 的展开 / 收起按钮（默认展开，状态存 `state.collapsedWorkGroups`，折叠隐藏组内列表与分页提示，重新渲染保持折叠）；缺失工具名时不再拼接缩略 ID，统一显示「未命名工具」；作品详情的「来源工具」同步改称「所属工具」并去掉工具 ID，`toolIdMarkup` / `.wa-tool-id` 移除；`workspace.css` / `workspace.js` 升到 `?v=20261224x`；workspace UI 测试同步。
- 2026-12-24（卡片底部显示更新时间与标签）：工具卡 / 作品行 / 首页最近工具与最近作品卡片底部新增 `.wa-card__meta`（灰色 12px，`grid-column:1/-1`，位于操作按钮和 ID 区之后）显示「更新于 …」和 `.wa-card__tag` 标签项；`toolMenuContent` 移除更新时间与标签，`.wa-menu-tags` CSS 删除，workspace UI 测试断言操作浮窗不含这两项且卡片底部包含它们；作品行 `outputKind · 更新于` 与首页最近作品 `<small>` 中的更新时间移到新 footer；`workspace.css` / `workspace.js` 升到 `?v=20261224y`。
- 2026-12-24（作品卡片去类型字符串 / 工具空标签隐藏 []）：作品列表与首页最近作品卡片不再渲染 `outputKind`（json / html 等原始类型字符串），移除 `.wa-work-row__meta` 及最近作品 `<small>` 类型行；`AppAssistantModel.normalizeTags` 修复字符串 `"[]"` 被当作空数组后仍 fallback split 成 `["[]"]` 的问题（增加 parsedArray 标记，并忽略标签数组里的 `[]` 占位），前端 `cardMetaMarkup` 同样过滤 `[]`；workspace UI 测试断言不显示 json / html 且空标签工具卡无 `[]`，action check 补 normalizeTags 回归；`workspace.css` / `workspace.js` 升到 `?v=20261224z`。
- 2026-12-24（卡片简介两行省略 + 悬停全文）：工具卡 `.wa-card__desc`、作品行 `.wa-work-row__desc`、首页最近工具 / 最近作品 `.wa-mini-item__desc` 统一 `-webkit-line-clamp:2; overflow:hidden; text-overflow:ellipsis`，四处的简介元素都加 `title` 保存完整文本用于鼠标悬停提示；工具卡原来无 class 的摘要 `<p>` 与最近工具的 `<small>` 改用 `.wa-card__desc` / `.wa-mini-item__desc`，workspace UI 测试断言 title 与 line-clamp CSS；`workspace.css` / `workspace.js` 升到 `?v=20261224aa`。
- 2026-12-24（首页「联系我们」客服微信二维码）：`home.js` 条款浮层 Markdown 渲染改为安全解析 `<img>`（只允许 http/https，保留 alt / width），`contact.md` / `contact_en.md` 的客服微信二维码统一改用 `https://transweb-1254183942.cos.ap-beijing.myqcloud.com/introduce/wx_liuwenjin.png` 并补英文客服微信入口；`home.css` 增加 `.hm-legal-dialog__image` 样式；`home.css?v=20261223h`、`home.js?v=20261224b`。
- 2026-12-24（工具页面去打开按钮 / 调试工具红字）：`toolCard` 删除「打开工具页面」主链接按钮（卡片标题 `.wa-title-link` 仍直达工具页），`调试工具` 按钮加 `.wa-btn--primary` 呈朱砂红字；非作者工具卡不再渲染空 `.wa-action-group`，只保留标题链接与工具 ID 复制；首页最近工具暂保持原「打开工具页面」+「调试工具」布局；workspace UI 测试改为断言工具页无「打开工具页面」文字、调试按钮带 `wa-btn--primary` 且非作者无空操作组；`workspace.css` / `workspace.js` 升到 `?v=20261224ab`。
- 2026-12-24（首页最近工具同步调整）：`miniTool` 与 `toolCard` 一致，移除「打开工具页面」按钮，`调试工具` 加 `.wa-btn--primary` 红字；非自有工具不渲染空 `.wa-action-group`；workspace UI 测试断言首页最近工具没有「打开工具页面」且调试按钮为红字主操作；`workspace.css` / `workspace.js` 升到 `?v=20261224ac`。
- 2026-12-24（appEditor 接入权限设置）：`static/webApps/document/appEditor.vue` 左上角第一个下拉菜单新增「权限设置」，复用 `christmas-card-reviewer.vue` 的接收人手机号 / 解锁时间 / 拆开密码配置（密码仅存 `MurmurHash.rule(..., 31)` 密文），保存到 `pptItem.access`，并补非作者访问 Gate（接收人校验、解锁倒计时、拆开密码）。`getDocumentData` 白名单补充读取 `access`，`main.js` 把 `doc.access` 注入 `currentSettings`，`skill.html` / `agent.html` 的 `main.js` 升至 `?v=20261224a`。校验：SFC 解析 / 样式编译通过；1440 宽 Chrome 实测下拉菜单 → 弹窗、手机号校验、保存载荷（手机号 + timestamp + 32 位 hash，无明文）、三种 Gate、错误 / 正确密码解锁、倒计时显示均通过。
- 2026-12-24（作品删除只更新当前工具分组）：作品列表删除成功后不再整页重读 `loadWorks`，改为只带 `toolId` 重新读取被删作品所属分组（沿用删除前该组已加载条数），替换 `page.items` 中该分组的条目并重置 skip 游标，仅重建该分组卡片与摘要 / 分页提示；其他分组的 DOM 节点、内部滚动位置与展开状态保持不动。`workspace.js` 升到 `?v=20261224ad`，workspace UI 测试补删除后不发起无 toolId 的 works.list、其他分组节点不变断言。
- 2026-12-24（列表删除局部刷新润色）：作品删除先显示「正在更新当前工具分组…」并给当前分组 `aria-busy`，再只刷新该分组；若该组因最后一件作品被删而消失，则按外层分页补读作品补回分组数量，恢复外部 / 组内滚动位置。工具列表删除同理：显示「正在更新工具列表…」与列表 busy 态，按删除前的可见条数重新读取当前已加载段（不改查询 / 范围筛选），按 id 复用已有工具卡 DOM、只移除被删卡并追加补位卡，重算游标、摘要和分页，恢复窗口滚动位置。`workspace.css` / `workspace.js` 升到 `?v=20261224ae`，UI 测试补删除后工具数量不变、补位卡片、滚动位置恢复与工具卡节点复用断言。
- 2026-12-24（删除确认浮窗打开慢）：删除确认此前每次点击都走 `webCpu.updateView` 拉取 `workspaceDeleteConfirm.vue`，重新编译 SFC 并挂载 Vue + Element Plus 与整套图标，因此明显延迟。现在 `showDeletePopover` 直接生成轻量原生 DOM 浮层（沿用 `.wa-delete-popover*` 结构与样式，fixed 锚定触发器，支持 Escape / 外部点击 / 窗口滚动重定位），按钮事件与 Promise 取消 / 确认逻辑不变，工具 / 作品 / API Key 三处删除共用；UI 测试断言不再触发组件挂载。`workspace.css` / `workspace.js` 升到 `?v=20261224af`。
- 2026-12-24（滚动后删除确认仍有延时）：工具 / 作品删除原先先 `runAction` 发请求、等服务端 428 返回后才调用确认浮层，滚动触发分页请求时该往返被拖慢。现在 `deleteToolById` / `deleteWorkById` 在点击时先同步弹出本地原生确认浮层，用户确认后才发起 `tools.delete` / `works.delete`；已确认后的服务端 428 二次确认自动放行（`confirmWith: () => true`），不再重复弹窗。UI 测试补「点击即出现、确认出现前不发起任何 action 请求」断言。`workspace.js` 升到 `?v=20261224ag`。

- 2026-12-25（数学微课移动端「配音中白屏」）：iPhone 微信 25 句自动配音时 WKWebView 内存触顶整页白屏。guided reviewer iOS 改用 MiniMax durationMs / `<audio>` metadata 量时长（不再逐句调用 decodeAudioData），批量结束关闭 `_audioMetaContext`、清 `_audioMetaCache`；整轨 WAV 用 OfflineAudioContext 8k/16k 解码；blob 释放时同步替换 `dubAudioCache` 旧 data URL；iOS 接管后释放页面逐句 `<audio>`，开场结束移除 mirror canvas/overlay（约 8MB）。三套数学 appCode reviewer 引用 `?v=20261225a`，已上传 reviewer 与三套 document 并回读；WebKit 17.4 + Chrome 移动端 mock 跑通配音→录制。
- 2026-12-25（微课过场动画固定居中）：solo shim 缺 tw-inset-0，.aigcvis-stage 会按文案 shrink-to-fit 靠左抖动；共享 aigcLoading.vue 补 absolute inset / 100% 尺寸 / flex 居中（SVG、提示卡 560px），数学三套 + 心理 appCode 改固定舞台；四套 app document 已发布。
- 2026-12-25（数学微课 iOS 录制无声）：Safari 无 media.captureStream，宿主整轨 audio 在 iframe 外；且 queueNarration 的 700ms 重投会在配音中途送出半截 timeline，setupHostTimelineWav 把 data URL 换成 iframe 读不了的 blob，最终整轨只剩末几句有声。修复：dub.busy 时 postNarration 不投递；startDubbing 清重投定时器；releaseHostDataUrls 不再换 blob；停止录制后用宿主 WAV 构造带 intro 偏移的 AudioBuffer，经 Mediabunny composable Conversion + AudioBufferSource 写 AAC/Opus 音轨合入 MP4。Chrome 实测输出含音轨（-24dB，2s intro 对齐）；reviewer ?v=20261225b 已发布。
- 2026-12-25（微课过场动画提示卡固定高度）：PC ≥901px 锁 `.aigcvis-hint` 高 `clamp(180px,26vh,236px)`，中间区 flex 撑满内部滚动，meta 预留 49px；数学三套 + 心理 + 共享 aigcLoading.vue 已改，四套 app document 已发布。
- 2026-12-25（工具页默认「我的」/ 非自有工具只读）：`waToolScope` 默认「我的」（JS 缺省 `mine`）；非自有工具卡与首页最近工具隐藏操作列、工具 ID 与复制按钮，工具卡加 `.wa-card--readonly` 单列布局；`toolCard`/`miniTool` 用 `isMineTool`；`workspace.css/js` → `?v=20261225a`，UI 校验通过。
- 2026-12-25（作品「未公开」筛选首屏为空）：作品范围按可见性筛选是在 `works.list` 的 `scope:"mine"` 取回后由前端做的；首屏 50 条全是公开作品时被筛成空态，点「加载更多」续读后续页才出现未公开作品。现在 `loadWorks` 在筛选后为空且 `hasMore` 时自动连续读取后续页，直到找到匹配项或读到底；新增 `mergeWorkListResult` 统一合并结果 / 推进游标，`loadMoreWorks` 复用。`workspaceUiCheck` 补「首屏无匹配自动续读」回归断言；`workspace.js` → `?v=20261225b`，UI 校验通过。
- 2026-12-25（微课录制总时长 / iOS 音轨）：`initRecordingTotal` 计入开场 `introSeconds` + 1.2s post-roll（修「00:52 / 00:50」）；宿主整轨音轨不再依赖 `canEncodeAvc`，无 H.264 编码的 iOS WebView 也能写入 MP4；reviewer 与三套数学 appCode → `?v=20261225c`，已发布。
- 2026-12-25（工作台最近工具 / 最近作品只含当前账号）：`loadHome` 的 `tools.search` 从 `scope:"all"` 改为 `scope:"mine"`，并给两份最近列表都加前端所有权兜底过滤（工具 `isMineTool`、作品 `isOwner`），不再显示其他账号的公开工具；作品请求仍是 `works.list scope:"mine"`。`workspaceUiCheck` 补「其他账号工具 / 作品不进最近列表」断言；`workspace.js` → `?v=20261225c`，UI 校验通过。
- 2026-12-25（最近工具操作行移到更新时间行下方）：`miniTool` 输出顺序改为 标题简介 → 更新时间 / 标签行 `cardMetaMarkup` → 操作按钮行 `wa-mini-item__actions`；仅调整最近工具，不改最近作品结构。`workspaceUiCheck` 断言更新为更新时间行紧邻操作行上方且操作行为最后一项；`workspace.js` → `?v=20261225d`，UI 校验通过。
- 2026-12-25（操作浮窗标题带缩略 ID）：`menuHeader` 的「工具操作 / 作品操作」标题后追加 ` · shortId`（工具取 `tool.id`，作品取卡片一致的 `currentRevisionId || id`，中间字符省略）；`workspaceUiCheck` 断言浮窗标题只显示缩略 ID；`workspace.js` → `?v=20261225e`，UI 校验通过。
- 2026-12-25（作品 / 工具预览区域加高）：预览高度收口为 `.wa-preview-wrap` 的 `--wa-preview-height`，桌面 `clamp(520px, 68vh, 780px)`、移动端 `clamp(620px, 82vh, 840px)`（原 420/58vh/640 与 540/74vh/760）；PC stage 与 iframe 共用同一变量；`workspaceUiCheck` 补高度断言；`workspace.css` → `?v=20261225f`，UI 校验通过。
- 2026-12-25（工具页头部补「新建工具」）：`workspace.html` 工具视图 `.wa-page-head` 增加与工作台一致的 `.wa-btn--primary .wa-btn--cta`「＋ 新建工具」按钮（`data-wa-open-creator`，不重复使用 `#waOpenCreator`）；点击沿用现有 `#create` 路由切回首页并展开 `waCreatorPanel`，空态按钮不变。`workspaceUiCheck` 补工具页头部按钮样式 / 文本 / `#create` 路由 / 创建器展开断言；仅改 `workspace.html` 与校验脚本，CSS / JS 版本无需 bump，UI 校验通过。
- 2026-12-25（工具操作浮窗排版 / 作品范围「我的所有」）：`.wa-card p` 限定为 `.wa-card__main p`，修复工具浮窗 `.wa-menu-title` 被卡片正文样式覆盖，工具与作品浮窗标题排版一致；`waWorkScope` 选项改为「我的所有 / 已公开 / 未公开」，「我的所有」置首并默认选中，`loadWorks` 缺省改 `mine`。CSS → `?v=20261225g`、JS → `?v=20261225f`，UI 校验通过。
- 2026-12-25（工作台首页操作浮窗排版与作品页一致）：`.wa-panel p` 的正文段落样式覆盖了浮窗 `.wa-menu-title` / `.wa-menu-kicker` / `.wa-publish-form__error`；三者选择器改为 `.wa-more__panel ...` 提升优先级，工作台「最近作品 / 最近工具」浮窗标题、标签与错误提示的字号 / 颜色 / 间距和作品页一致。`workspace.css` → `?v=20261225h`，UI 校验补断言通过。
