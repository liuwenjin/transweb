# 应用助手 v1：动作层实现状态

> 更新：2026-12-22  
> 入口：`POST /appAssistant/v1/actions`  
> 契约正文：[README.md](README.md) · [ai-action-contract.md](ai-action-contract.md)

本文件记录当前兼容实现的范围、复用方式与尚未收口的地方。

## 1. 已接通的动作

除 `operations.get` 外，v1 动作清单已接通：

```text
tools.search / get / getVersion / listVersions
tools.createDraft / revise / publish / publishTo / unpublish
tools.run
works.list / get / listRevisions / revise / fork / restore / publishTo / setVisibility
runs.get
```

`operations.get` 仍返回 `501 NOT_IMPLEMENTED`。当前所有动作同步完成，没有写
`Operation` 记录，也不会返回 `202`；这里不伪造异步结果。

## 2. 存储与真实版本

### 工具（`pptItem` + `appAssistantToolVersion`）

`pptItem` 仍是工具的稳定身份与宿主表。版本化字段：

- `appAssistantVersioned`
- `appAssistantDraftVersionId`
- `appAssistantPublishedVersionId`
- `appAssistantLatestVersionNumber`
- `appAssistantVisibility`（`private|unlisted|public`）
- `appAssistantBaselineVersionId`

每个不可变版本在 `appAssistantToolVersion`：

```js
{
  id,                    // tver_<24 hex>
  toolId, folderName, versionNumber, parentVersionId,
  manifest,              // whenToUse / whenNotToUse / inputSchema / output / examples
  implementation: { runtime: "transweb-web-app", prompt, componentCode, dependencies },
  validation: { status, checks },
  contentHash, createdAt, createdBy, changeSummary
}
```

- `tools.createDraft` 通过现有 gateway 生成系统提示词与清单，创建 Tool + v1 草稿；**不发布**。
- `tools.revise` 只移动 `appAssistantDraftVersionId`，旧版本不变；不改变已发布版本。
- `tools.publish` 验证版本属于该工具且 `validation.status === "passed"`，再修改已发布指针；`visibility` 独立保存，`publishStatus` 只在 `visibility === "public"` 时兼容置为真，避免旧列表泄露 private / unlisted 工具。
- `tools.publishTo` 把源工具版本复制为目标的第 N+1 个不可变 ToolVersion：源 / 目标都必须是调用者所有，源版本必须已校验通过，目标的两项指针必须与调用前读到的 `expectedTargetDraftVersionId` / `expectedTargetPublishedVersionId` 一致。成功后目标草稿与已发布指针同时指向新版本，`publishStatus` 按目标原可见性联动；目标展示名称 / 简介 / 标签 / 更新时间同步为源工具当前值（列表能直接看到覆盖结果），源工具与目标可见性不变，旧版本保留；返回更新后的目标 Tool。
- `tools.unpublish` 只清空已发布指针；不删除版本、作品或 Run。
- `tools.delete` 只有所有者可以调用：给 `pptItem` 写 `_delete:true`、`appAssistantDeletedAt` 与 `appAssistantDeletedBy`，不级联删除作品，也不物理删除 `appAssistantToolVersion`；`findTool` / `tools.search` / `tools.listVersions` 等读取不再返回。重复删除（新幂等键）返回 `NOT_FOUND`。
- `tools.run` 默认固定 `selectedVersion = publishedVersionId`；**草稿版本也可以运行**，所有者可以用显式 `versionId` 试运行草稿（`tools.search` 的 `callable` 对所有者把草稿也算可运行）。Run、WorkRevision、Work 的 `source.toolVersionId` 都记录实际版本，后续修改工具不影响旧作品。
- `works.list / get / revise / fork / restore / setVisibility` 与幂等重放会在工具对调用者可见时补充 `source.toolName`（仅展示用，≤120 字）；`source.toolId` 仍是作品归组与授权的唯一依据。
- 发布后同步 `pptItem.prompt` 为当前已发布版本的提示词，作为旧调用路径的兼容镜像；新动作仍以版本记录为权威。

### 兼容旧工具：写入时生成基线版本

旧的、尚未版本化的 `pptItem` 只在任何写动作需要时通过 `ensureBaselineVersion`
生成真实 v1 基线并设置指针，原来的 `ltv_<toolId>` 只作为这一轮的映射别名：

- `tools.getVersion` 仍能读取未迁移旧工具的兼容摘要；
- 迁移后的 `ltv_<toolId>` 由对应动作映射到基线，不能继续修改旧影子版本；
- 旧 `publishStatus:"true"` 迁移为可见性 `public`，否则 `private`。

### 作品（`questionData`）与 Run（`appAssistantRun`）

- `questionData` 记录仍是 Work 的修订存储。组由 `workId` 聚合，当前指向最大
  `revisionNumber` 的记录；新修订追加记录，不改写旧记录。
- `works.revise` 产生 `origin:"edited"` 修订；`works.restore` 产生
  `origin:"restored"` 并要求传 `expectedCurrentRevisionId`；`works.fork`
  产生新 `workId` 的 `origin:"forked"` 修订。
- `works.publishTo` 把源作品的指定修订复制到目标作品，新增 `origin:"published"`
  修订并把目标的 `currentRevisionId` 移到新修订；需传 `expectedTargetRevisionId`
  作为目标前置条件，源 / 目标都必须是调用者所有且不是同一作品。新修订的标题、简介、
  标签取自源当前修订，使工作台列表可见内容与覆盖结果一致；目标可见性、旧修订与源作品不变。
- 每个 Run 新建 `appAssistantRun`，记录状态、`toolVersionId`、`workId`、
  `workRevisionId`、输入、错误等。失败 Run 持久化为 `failed`，没有 Work。
- 新作品（`tools.run`、`works.fork`）默认 `isShare:"true"` → `visibility:"public"`（公开可访问）；`works.setVisibility` 可在 `private` / `public` 间切换，更新同一作品全部修订的 `isShare`，不新增修订。
- `runs.get` 优先读 `appAssistantRun`；旧记录仍可回退到 `questionData` 兼容读取。
- `works.delete` 只有所有者可以调用：给该作品全部修订写 `_delete:true`、`appAssistantDeletedAt` 与 `appAssistantDeletedBy`；`readWorkGroup` 与 `workBaseMatch` 都过滤 `_delete:true`，删除后作品从列表消失，读取 / 修订 / 分叉 / 恢复 / 可见性操作返回 `NOT_FOUND`。`works.revise` 改为通过 `findTool` 检查源工具，删除工具后其作品不能再被 AI 修改。

## 3. 幂等、准备与确认

- 新集合 `appAssistantRequest` 保存 `{folderName, idempotencyKey, requestHash, status, resultRef}`；
  unique index 用于原子抢占。状态为 `pending|succeeded|failed`，TTL 7 天。
- 顺序重试成功 / 失败都返回第一次结果；`pending` 返回
  `409 IDEMPOTENCY_IN_PROGRESS`；同一个 key 的不同请求体返回
  `409 IDEMPOTENCY_CONFLICT`。
- 所有写动作（createDraft / revise / publish / publishTo / unpublish / delete / run /
  works.revise / fork / restore / publishTo / setVisibility）先要求确认。无有效
  `Confirmation-Token` 时写
  `appAssistantConfirmation`（只存 tokenHash，10 分钟 TTL）并返回
  `428 CONFIRMATION_REQUIRED`；`error.details.confirmation` 含 `token`、`expiresAt`、
  `summary`、`estimatedPoints:null`、`billing:"metered"`。
- token 一次性，绑定 `folderName + action + requestHash`；错误 / 过期 / 复用返回
  `CONFIRMATION_INVALID`。428 响应不占用幂等键，所以确认后的重试可以复用
  原 Idempotency-Key。
- 先查已有账本再发确认：成功的同 key 重放不会再次要求确认；失败同 key 不再次
  调模型；并发同 key 只有一个请求真正执行。
- 运行失败也会把 `appAssistantRun` 置为 `failed`，错误 details 带 `runId`；
  幂等重放不会重新调用 gateway。
- 服务端新增错误码：`IDEMPOTENCY_IN_PROGRESS`（409）、`CONFIRMATION_INVALID`（428）。

工具生成调用（createDraft / revise）通过现有 gateway 执行，并写入一条
`recordType:"toolCall"`、`type:"aigcTool"` 的生成记录。它会被现有历史 / 作品查询
默认过滤，不会误出现在作品列表。

## 4. 复用与兼容映射

- 工具主体复用 `pptItem`；作品和修订复用 `questionData`，不建第二份作品表。
- `tools.run` / `works.revise` 进程内调用现有 `aiGatewayRequest` handler（fake
  req/res 捕获响应），不做 HTTP 回环；完整复用模型配置、计费与生成记录。
- `tools.run` 的调试运行会在 Run 上带可选 `prompt` / `reasoning` / `result`（gateway 请求带 `__appAssistantDebug` 标记时回传）；工作台调试结果区展示执行结果原文、推理过程文本、完整过程提示，并保留作品 iframe 预览。调试请求带 `X-AppAssistant-Stream: 1` 时动作接口以 SSE 先发 `prompt`、增量 `reasoning`、增量 `content`，最后 `result`（走 `aiStreamRequest` 的流式解析，不阻塞模型生成）；执行结果文本与推理文本都会实时上屏。不带该头时仍是原有 JSON 响应。普通生成调用不开启调试标记，不增加响应体积。
- `isShare:"true"` 兼容映射为 `visibility:"public"`；旧工具 `publishStatus`
  只用于未版本化工具。
- 新 scope：`tools:read / tools:write / tools:run / works:read / works:write`。
  旧 `doc:read`、`ai:chat` 在迁移期仍按动作兼容接受。
- 旧 Agent / Skill / Workflow 数据不迁移为第三领域对象；它们只能作为旧工具
  入口的兼容数据。

## 5. 最小 Web 工作台

- `static/workspace.html` + `static/workspace.css` + `static/workspace.js`：
  同一 `POST /appAssistant/v1/actions`，只使用当前登录 Cookie，不调用旧
  `/user/*` 写接口。
- 工作台首页：以「最近作品」为主栏、「最近工具」为次栏，主按钮分别是「继续修改 / 查看详情」与「打开工具页面 / 调试工具」；标题使用「{用户名}的工作台」。`skillCreator.vue`（`webCpu.updateView` 挂载）收进默认隐藏的 `#waCreatorPanel`，由「＋ 新建工具」按需展开、`#create` 可直达，展开后才挂载；创建成功后刷新当前视图。`waOpenCreator` 维护 `aria-expanded`，创建器页头复用工作台的「新建工具」标题。列表行使用分段式 `.wa-action-group`（主按钮 + `⋯` 更多菜单）；工具与作品的列表/最近列表标题都是直达 `skill.html` 的 `.wa-title-link`（新窗口打开），状态标签等更多操作收在更多菜单里。
- 工具：搜索（带结果计数）、详情、运行、版本列表、修改工具（新增草稿）、发布 / 取消发布。卡片主操作仍为「打开工具页面」(`skill.html?id=<toolId>`)；「调试工具」打开工作台详情；「修改工具」与状态等更多操作收在默认收起的更多菜单（其中不再提供打开工具页入口）。
- 作品：列表按来源工具分组（一个工具一张卡片，卡片内列出该工具的作品；作品条目全部来自
  `works.list` 查询的 `questionData`，按作品自身的 `source.toolId` 归组，不用 `pptItem`
  工具列表反推作品），搜索、详情、修订切换、内容预览（HTML 使用 `sandbox` iframe）、
  修改当前作品、分叉、恢复。作品行主按钮是「继续修改」（非所有者「查看详情」）；作品标题本身就是
  `skill.html?id=<toolId>&dataId=<revisionId>&dataView=true&solo=true` 的直达链接（新窗口打开），
  更多菜单不再提供「打开成品」按钮。
  每份作品有唯一可见性 switch（`role="switch"`；`aria-checked=true` 显示「公开可访问」，
  `false` 显示「仅自己可见」，调用 `works.setVisibility`），同样收在更多菜单中；列表顶部用默认收起的
  `details.wa-privacy-hint` 提示新作品默认公开。
  分组标题的工具名由 `tools.search` 补充显示，取不到时回退工具 ID。
  每张工具卡片展示该工具当前已加载的全部作品；超过 3 条时把 `.wa-work-list` 限高到 3 行（内部滚动条，
  `tabindex=0` 可键盘滚动）。组内滚动到底部按当前 `toolId` 发 `works.list({toolId, cursor, limit:50})`，
  独立维护该组的 `serverCursor` / `hasMore` / `loading` 并把新作品合并回同一分组；不同组互不影响该游标。
  组页脚有「向下滚动加载本工具更多作品」提示与「加载更多作品」按钮兜底；没有下一页但可滚动时提示
  「组内滚动查看全部作品」。
  卡片标题区弱化为小号灰字的工具眉标（工具名 / 作品数 / 打开工具），作品标题与列表保持视觉中心。
- 视觉层级：状态标签为无边框文本（`.wa-badge` 无底色 / 描边），卡片 / 面板去掉外框、阴影和行间分隔线，仅保留面板标题和卡片顶部各一条细线；操作浮窗 `.wa-more__panel` 宽 320px（视口窄时收窄），打开后按触发器位置以视口 `fixed` 定位（避开作品固定高度分组的 `overflow-y:auto` 裁切，空间不足时上翻），展开 / 收起不改变行高、卡片高度或文档流；点击外部 / Esc / 滚动收起，resize 重新定位。
- 作品详情：预览 / 版本选择与「继续修改这份作品 / 基于这个版本」双栏排列；历史版本提供
  「回到当前版本」；切换版本时保留尚未提交的修改要求（回到当前版本后恢复）。对话框去掉标题底线、
  分栏竖线、段落分隔线与版本行边框；发布 / 取消发布与分叉 / 恢复使用组合按钮。
- 工具草稿也可以运行：详情里可选已发布 / 草稿版本（不同时显示 `运行版本` 下拉），运行成功后直接打开作品的 `skill.html` 页面。
- 连接 AI：01「准备 API Key」直接复用登录条目的 `/apiKey/listApiKeys` / `createApiKey` / `rotateApiKey` / `revokeApiKey`（`transweb-token` + 同源凭据，默认 scope `doc:read` + `ai:chat`），卡片内完成列表、创建、一次性明文展示、复制、确认轮换、确认删除和失败重试；02 给出 WorkBuddy 与 Claude Code / OpenClaw / DSH 的安装步骤及可复制确认话术；03 用聊天窗口样式示范「用 transweb-ai 提炼“Q4 数据”生成幻灯片 → 找到 PPT 工具「演示文稿」→ 直接生成作品并给出作品链接」，含会话顶栏、双方头像与时间、消息气泡、工具标签、结果预览卡和输入栏（确认要求仅作脚注说明）。桌面 01 / 02 并排、03 占通栏，≤900px 单列。
- 写动作在页面上用确认对话框展示 `summary`，用户确认后才带 token 重试；
  token 不缓存。工具 / 作品 / API Key 的删除使用 Vue + Element Plus 的
  `el-popover` 气泡确认（`static/webApps/document/workspaceDeleteConfirm.vue`，锚定在
  操作按钮或「⋯」菜单按钮上，`showDeletePopover`）；其余写动作 428 与 API Key
  重新生成使用工作台自己的 `<dialog>` 确认框。所有确认都不使用 `window.confirm`
  等浏览器原生弹窗。
- 工具 / 作品更多菜单：所有者可以快捷切换工具「发布 / 取消发布」（`tools.publish` 使用
  `draftVersionId`，`tools.unpublish` 使用当前 `publishedVersionId`，均带前置版本指针），
  作品保留公开 / 仅自己可见开关（`works.setVisibility`）；菜单还提供删除入口并在确认后调用
  `tools.delete` / `works.delete`。`tools.search` 的所有者结果新增 `draftVersionId` 供快捷发布使用。
- 工具 / 作品更多菜单还提供「发布（覆盖）」表单：输入目标 ID 后读取目标当前状态，再到 428
  确认对话框确认；工具调用 `tools.publishTo`（源取当前草稿，退化为已发布版本），作品调用
  `works.publishTo`（源取当前修订）。目标旧版本仍保留，这两个操作都不会消耗模型积分。
- 操作浮窗的 UX 层次：顶部为「工具操作 / 作品操作」+ 当前标题；主操作与状态开关带说明文案；
  工具 ID（`tool.id`）与作品 ID（链接 dataId）的复制按钮都不再放在浮窗里，改为分别放在对应卡片
  右下角、操作按钮组下方并右对齐（`.wa-card__id`，窄屏 max-width 160px 可换行）；卡片上不显示
  「工具 ID」或「作品ID（链接 dataId）」可见标签，只保留缩写 ID 与复制按钮（完整语义在 btn 的 aria-label）：
  工具复制完整 `tool.id`；作品复制当前修订 `currentRevisionId`，与实际「打开成品」链接中的
  `dataId` 一致。工作台首页的最近作品列表沿用同一 `.wa-card__id`（右侧操作按钮组下方）；
  最近工具列表在 `.wa-mini-item__actions` 左侧渲染 `.wa-mini-item__id`，与右侧
  `.wa-action-group` 同一行（操作组 `margin-left:auto` 推到右边），不显示可见 ID 标签。
  最近作品左下角的来源工具只显示带 `skill.html?id=` 链接的工具名称，不再显示「工具」前缀与
  `toolIdMarkup` 的完整工具 ID（主作品列表的按工具分组标题仍保留完整工具 ID）。
  该值可直接粘贴到「发布到其他作品」的目标字段，UI 用 `works.get` 解析出规范
  Work ID 后再调用 `works.publishTo`。动作层同样接受把修订 ID 当作 `targetWorkId`，按它定位所属 Work。
  「发布到其他工具 / 作品」分区提供分组说明、目标 ID 输入与「发布（覆盖）」按钮同行
  联体组合（`.wa-publish-form__row`，共用边框 / focus-within，label 用 for/id 关联；
  空值 / 自指在字段旁 `aria-invalid` 内联报错，不发请求）、
  自动恢复的「发布（覆盖）」确认按钮与「正在核对目标…」忙碌态；删除项独立在底部危险区。
  浮窗面板带 `role="group"` 与包含当前标题的 `aria-label`，交互行有 40px（移动端 44px）命中高度、可见
  focus 样式和 prefers-reduced-motion 降级。
- 工具页空态「新建工具」按钮与首页共用 `[data-wa-open-creator]`：非 home 视图点击时先设为 `#create`，由 hashchange 的 `#create` 分支切到首页并展开 `#waCreatorPanel`；不能只调 `setCreatorOpen(true)`（面板在隐藏的首页里）。
- 首页 / 工具 / 作品读取使用请求序号丢弃过期响应，列表容器维护 `aria-busy`，并提供结果计数和失败重试按钮。
- 工具 / 作品列表支持滚动分页：首屏 `limit:50`，把返回的 `nextCursor` 存在各自的 `toolsPage` / `worksPage` state；页面滚动到分页区附近（阈值 160px）自动按同一搜索 / 筛选条件带 `cursor` 拉下一页，`[data-wa-load-more]` 按钮与「向下滚动自动加载」提示作为可访问兜底。追加时按 ID 去重；客户端可见性过滤后本页无新增会继续取下一页直到有内容或游标耗尽；summary 在有下一页时写「已加载 N …，向下滚动加载更多」，最后一页才写「共 N …」并隐藏分页区。加载中会禁用按钮 / `aria-busy`，过期响应按请求序号与 page 对象双重丢弃。
- 作品列表是**两级滚动分页**：外层窗滚动触发 `loadMoreWorks`（全局 `works.list` + `worksPage.nextCursor`）加载下一批工具分组 / 发现新组；每组的 `.wa-work-list` 自身滚动条到距底 24px 内触发 `loadMoreWorksInGroup`，只按该组 `toolId` + 自己的 `serverCursor` 翻该工具作品页，互不影响。组状态 `hasMore` / `serverCursor` / `serverLoaded` / `loading` 在重分组时保留；首次下一个全局页有 `nextCursor` 时新组带可继续加载标记。加载后重新分组前 `captureWorkGroupScroll` 保存各内层 scrollTop、渲染后恢复；不做 `visibleCount` 截断，只有 >3 条时给列表设置 3 行 max-height 并启用组内滚动。
- 工作台统一把工具 / 作品打开为 `skill.html` 页面；没有旧 `document` 的 v1 提示词型工具会落到生成器页（见边界 5）。

## 6. 对外入口

- 首页与页脚导航已切换到 `/workspace.html#home / #tools / #works / #connect`；
  旧 Agent 广场 / Skill 广场 / 工作流从首页一级导航移除。旧页面仍可访问，
  避免外部链接 404。
- 首页标题、meta、hero 已切换为「AI 辅助创作的工具和作品管理系统」叙事。
  页面下方旧版数字员工文案尚属存量内容，后续可单独清理，不影响 v1 动作。
- `transweb-ai` 技能新增 `scripts/transweb_assistant.py`，所有新流程都走动作层：
  自动生成 Idempotency-Key、428 时返回退出码 3 与确认摘要、
  支持 `--confirmation-token`、`--idempotency-key`。旧 `transweb_ai.py`
  命令保留给旧服务；SKILL.md 已把新路径置顶。

## 7. 当前边界

1. `operations.get` 未实现，当前没有异步 Operation，也不返回 202。
2. 所有动作同步等待，`tools.run` / 工具定义生成可能需要较长连接时间。
3. 工具版本、草稿指针与 generation 记录写入不是跨集合事务；失败时尽量清理
   已写入的版本，但没有 MongoDB transaction 的强保证。
4. `tools.search` 的 `callableOnly` 过滤在读取当前页之后执行，大量不可调用
   工具时可能返回不足一页；游标仍可继续。
5. 新提示词型工具（`tools.createDraft`）没有旧的 `skill.html` document 文件；工作台「打开工具 / 打开作品」统一跳 `skill.html?id=…` 对这类工具只能进入生成器页（旧工具 / skillCreator 生成的 Skill 工具才有可打开的 document）。
6. 首页下方旧版「数字员工」段落、AgentHub / SkillHub / Workflow 页面尚未删除。

## 8. 验证

```bash
npm run check:app-assistant-contract
npm run check:app-assistant-actions
npm run check:workspace-ui
python3 -m unittest discover -s .dsh/skills/transweb-ai/tests -v
```

`check:app-assistant-actions` 在需要时启动临时 `mongod`，覆盖工具搜索 / 版本、
工具生命周期与迁移基线、作品修订 / 分叉 / 恢复、Run 与失败 Run、确认 token、
并发幂等、scope 兼容和 v1 schema 校验。`check:workspace-ui` 使用 jsdom + mock
fetch 验证工作台启动、按需创建器、首页最近工作、工具运行入口、按工具分组的
作品列表与分页、更多菜单默认收起与外部点击收起、可见性 switch、作品双栏详情、
版本切换保留草稿与沙箱预览，以及连接 AI 的 API Key 创建 / 复制 / 轮换 / 删除
与 WorkBuddy 安装步骤、图形化使用示范。

首次在已有数据库部署时执行 `npm run ensure-indexes`，补齐
`appAssistantRequest`、`appAssistantConfirmation`、`appAssistantRun`、
`appAssistantToolVersion` 及作品修订索引；动作层也会在首次使用时确保这些索引。
