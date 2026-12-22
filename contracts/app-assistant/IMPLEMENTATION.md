# 应用助手 v1：动作层实现状态

> 更新：2026-12-22  
> 入口：`POST /appAssistant/v1/actions`  
> 契约正文：[README.md](README.md) · [ai-action-contract.md](ai-action-contract.md)

本文件记录当前兼容实现的范围、复用方式与尚未收口的地方。

## 1. 已接通的动作

除 `operations.get` 外，v1 动作清单已接通：

```text
tools.search / get / getVersion / listVersions
tools.createDraft / revise / publish / unpublish
tools.run
works.list / get / listRevisions / revise / fork / restore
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
- `tools.unpublish` 只清空已发布指针；不删除版本、作品或 Run。
- `tools.run` 默认固定 `selectedVersion = publishedVersionId`；所有者可以用显式 `versionId` 试运行草稿。Run、WorkRevision、Work 的 `source.toolVersionId` 都记录实际版本，后续修改工具不影响旧作品。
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
- 每个 Run 新建 `appAssistantRun`，记录状态、`toolVersionId`、`workId`、
  `workRevisionId`、输入、错误等。失败 Run 持久化为 `failed`，没有 Work。
- `runs.get` 优先读 `appAssistantRun`；旧记录仍可回退到 `questionData` 兼容读取。

## 3. 幂等、准备与确认

- 新集合 `appAssistantRequest` 保存 `{folderName, idempotencyKey, requestHash, status, resultRef}`；
  unique index 用于原子抢占。状态为 `pending|succeeded|failed`，TTL 7 天。
- 顺序重试成功 / 失败都返回第一次结果；`pending` 返回
  `409 IDEMPOTENCY_IN_PROGRESS`；同一个 key 的不同请求体返回
  `409 IDEMPOTENCY_CONFLICT`。
- 所有写动作（createDraft / revise / publish / unpublish / run / works.revise /
  fork / restore）先要求确认。无有效 `Confirmation-Token` 时写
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
- 工作台：最近工具 / 作品、自然语言创建工具草稿。
- 工具：搜索、详情、运行、版本列表、修改工具（新增草稿）、发布 / 取消发布。
- 作品：搜索、详情、修订切换、内容预览（HTML 使用 `sandbox` iframe）、
  修改当前作品、分叉、恢复。
- 连接 AI：API Key 与 transweb-ai skill 的接入说明。
- 写动作在页面上用确认对话框展示 `summary`，用户确认后才带 token 重试；
  token 不缓存。
- 工作台不提供新提示词型工具的旧 `skill.html?id=...` 链接。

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
5. 新提示词型工具没有旧的 `skill.html` document 文件；工作台与动作层是主要入口。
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
fetch 验证工作台启动、列表、工具详情、作品详情与沙箱预览。

首次在已有数据库部署时执行 `npm run ensure-indexes`，补齐
`appAssistantRequest`、`appAssistantConfirmation`、`appAssistantRun`、
`appAssistantToolVersion` 及作品修订索引；动作层也会在首次使用时确保这些索引。
