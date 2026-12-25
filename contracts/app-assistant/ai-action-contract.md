# TransWeb 应用助手 v1：AI 动作接口

> 状态：已定稿 · 2026-12-22  
> 基础路径：`/appAssistant/v1/actions`  
> 对象与版本语义见 [README.md](README.md)；请求体机器校验见 [actions.schema.json](v1/actions.schema.json)

本文件定义 AI 技能、Web 工作台和网页内 AI 修改面板共同调用的动作层。动作层不直接暴露数据库或页面内部接口，只暴露有稳定语义的产品操作。

## 1. 一个入口

所有动作使用同一个 JSON 动作入口：

```http
POST /appAssistant/v1/actions
Authorization: Bearer ak_live_...
Content-Type: application/json
Idempotency-Key: <调用方生成的唯一值>     # 写动作必需
Confirmation-Token: <用户确认后取得的短期 token>  # 仅确认重试时
```

请求体：

```json
{
  "action": "works.revise",
  "params": {
    "workId": "work_q4_report",
    "baseRevisionId": "wrev_q4_report_2",
    "request": "把标题改短，其余内容不变。"
  },
  "reason": "用户明确要求只修改这一份作品，不改工具。"
}
```

- `action` 必须是动作清单中的名字。
- `params` 的结构由对应动作定义；未知字段必须被拒绝。
- `reason` 可选，用于审计和后续解释，不参与业务判断。

动作结果使用统一响应包装：

```json
{
  "ok": true,
  "data": {},
  "meta": {
    "requestId": "req_...",
    "apiVersion": "v1",
    "replayed": false
  }
}
```

失败时使用：

```json
{
  "ok": false,
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "该工具草稿已更新，请先读取最新版本。",
    "retryable": false,
    "details": {
      "toolId": "tool_quarterly_report",
      "expectedDraftVersionId": "tver_1",
      "actualDraftVersionId": "tver_2"
    }
  },
  "meta": {
    "requestId": "req_...",
    "apiVersion": "v1"
  }
}
```

对象字段使用 camelCase；时间使用 UTC RFC 3339 字符串；ID 是不透明字符串。新接口不得复用旧记录里的 `_time`、字符串 `"true"` 布尔值或页面字段名。

## 2. 鉴权与 scope

调用者身份与权限始终以其 API Key 所属账号为准。动作不能使用“工具所有者”的权限代替调用者执行。

| Scope | 允许 |
| --- | --- |
| `tools:read` | 搜索、查看工具与工具版本 |
| `tools:write` | 创建草稿、修改工具、发布 / 取消发布 |
| `tools:run` | 运行工具并产生属于调用者的作品 |
| `works:read` | 查看作品与作品修订 |
| `works:write` | 修改作品、分叉作品、恢复作品修订 |

`works.fork` 同时需要源作品的 `works:read` 和目标写入的 `works:write`。`operations.get` 需要原动作所要求的 scope。旧 scope 在迁移期可以由兼容层映射，但迁移完成后 AI 写路径必须使用上表 scope。“登录 Cookie 即可操作”不得成为新动作接口的授权方式。

当前兼容层对已有 API Key 临时接受这些旧 scope：读工具 / 作品用 `doc:read`，运行工具和修改作品用 `ai:chat`。新 scope 已加入 API Key 白名单；等 AI 技能和密钥完成迁移后，应变更为只接受上表 scope。

## 3. 动作清单

`读` 动作不改变领域状态；`写` 动作带状态变更，必须带 `Idempotency-Key`，且可能消耗积分。所有写动作都可能返回 `CONFIRMATION_REQUIRED`，由服务端按风险与费用策略决定。

| 动作 | 类 | Scope | 作用与成功结果 `data` |
| --- | --- | --- | --- |
| `tools.search` | 读 | `tools:read` | 搜索可访问工具，返回 `{items, nextCursor}` |
| `tools.get` | 读 | `tools:read` | 读取 Tool 与当前草稿 / 已发布版本摘要，返回 `{tool, draftVersion, publishedVersion}` |
| `tools.getVersion` | 读 | `tools:read` | 读取指定版本，返回 `ToolVersionSummary` 或带 `implementation` 的 `ToolVersion` |
| `tools.listVersions` | 读 | `tools:read` | 返回版本摘要分页 `{items, nextCursor}` |
| `tools.createDraft` | 写 | `tools:write` | 创建新 Tool 及第一个草稿版本，返回 `{tool, draftVersion}`；不发布 |
| `tools.revise` | 写 | `tools:write` | 基于已有版本创建新草稿版本，返回 `{tool, draftVersion}`；不改变已发布版本 |
| `tools.publish` | 写 | `tools:write` | 切换默认已发布版本，返回更新后的 Tool |
| `tools.publishTo` | 写 | `tools:write` | 将指定工具版本发布（覆盖）到目标工具，为目标新增版本并设置草稿 / 已发布指针，返回更新后的目标 Tool |
| `tools.unpublish` | 写 | `tools:write` | 取消默认已发布版本，返回更新后的 Tool；不删除版本或作品 |
| `tools.delete` | 写 | `tools:write` | 删除工具及其全部版本，返回 `{id, deleted:true}`；不删除已生成的作品 |
| `tools.run` | 写 | `tools:run` | 运行已发布版本，返回 Run；成功后产生 Work 与一条 generated WorkRevision |
| `works.list` | 读 | `works:read` | 列出作品，返回 `{items, nextCursor}` |
| `works.get` | 读 | `works:read` | 读取作品与指定 / 当前修订，返回 `{work, revision}` |
| `works.listRevisions` | 读 | `works:read` | 列出修订摘要，返回 `{items, nextCursor}` |
| `works.revise` | 写 | `works:write` | 基于当前修订生成新修订，返回 `{work, revision}`；不改工具 |
| `works.fork` | 写 | `works:read` + `works:write` | 基于作品的一个修订创建新作品，返回 `{work, revision}`；原作品不变 |
| `works.restore` | 写 | `works:write` | 用旧修订内容创建一条 restored 新修订，返回 `{work, revision}`；不删除任何修订 |
| `works.publishTo` | 写 | `works:write` | 将源作品的指定修订发布（覆盖）到目标作品，新增一条 published 当前修订，返回 `{work, revision}`；旧修订仍保留 |
| `works.setVisibility` | 写 | `works:write` | 设置作品是否公开可访问（`private` / `public`），返回更新后的 `{work}`；不新增修订，不改内容 |
| `works.delete` | 写 | `works:write` | 删除作品及其全部修订，返回 `{id, deleted:true, revisionCount}` |
| `runs.get` | 读 | `tools:read` | 读取 Run 状态、实际使用的工具版本与产出 |
| `operations.get` | 读 | 原动作所需 scope | 读取长耗时动作状态；成功后 `result` 与原动作的 `data` 同形 |

所有请求参数以 [actions.schema.json](v1/actions.schema.json) 为准。下文只补充参数之外、Schema 无法表达的行为。

## 4. 读取语义

### 工具

- `tools.search` 默认 `scope:"all"`、`callableOnly:true`、`includeArchived:false`、`limit:20`。`all` 只能包含调用者自己的工具与可访问的公开工具。可选 `agent`（≤128 字）按工具的 `appAgent` 字段精确过滤，用于只看某个 agent 名下的工具；可选 `appName`（≤128 字）按 `appName` 字段精确过滤（如 `appGenerator`）。两者可同时使用。
- 搜索结果的每一项至少提供：`id / name / summary / tags / ownership("mine"|"public") / visibility("private"|"unlisted"|"public") / callable / publishedVersionId / whenToUse / outputKind / updatedAt`。`visibility` 是工具的公开状态，不能把已发布且私有 / 未列出的工具误判为已公开。`whenToUse` 来自当前已发布版本的 manifest；没有可发布版本时可以省略。所有者自己看到的条目还带 `draftVersionId`（用于快捷发布），非所有者该字段为 `null`。
- `callable` 表示当前调用者是否能运行这个工具：**草稿版本也可以运行**，所有者只要 `draftVersionId` 或 `publishedVersionId` 任一存在，`callable` 就是 `true`；非所有者只有已发布且可访问的版本才算可运行。`callableOnly` 过滤按这个 `callable` 值执行。
- 游标是服务端生成的不透明字符串；客户端不得从 ID 或页码制造游标。`nextCursor:null` 表示结束。
- 没有 `query` 时按 `updatedAt` 倒序；有 `query` 时按相关度排序，再以 `updatedAt` 倒序和 ID 作稳定次序。
- `tools.get` 返回当前 `Tool` 和两个当前指针所指版本的摘要；版本摘要不包含实现代码。需要代码时调用 `tools.getVersion` 并显式传 `includeImplementation:true`。
- `tools.listVersions` 按版本号倒序，返回摘要；不返回 `implementation`。历史版本不会因为被替换而消失。

### 作品

- `works.list` 默认 `scope:"mine"`、`includeArchived:false`、`limit:20`。列表项至少包含 `id / title / description / outputKind / mediaType / ownerId / source.toolId / currentRevisionId / revisionCount / visibility / updatedAt`。`description` 是作品介绍（≤600 字，可为空字符串）：优先读取记录的 `description` / `introduce` 字段，否则从 JSON 结果的 `description` / `introduce` / `summary` 中提取。`source.toolName` 是可选展示名（≤120 字，服务端按当前账号可访问的工具补充），不参与权限判断，也不作为分组依据；缺失时调用方回退工具 ID。
- `works.list` 不返回由 `appConfig.aigcAppFlow` / `webCpu.appConfig.aigcWorkflow` 中间工具以及 `appConfig.vueCodeEditor` / `appConfig.promptEditor` 工具（`documentId` 命中这些 ID）生成的过程作品；过滤在数据接口层完成，调用方无需再按工具 ID 二次筛选。
- `works.get` 不传 `revisionId` 时返回 `currentRevisionId` 指向的修订；传 `revisionId` 时返回指定修订，供查看历史与准备恢复。作品与修订必须属于同一 Work。
- `works.listRevisions` 只返回修订摘要（ID、修订号、父修订、origin、创建时间、创建者、changeSummary、contentHash），不内联大段内容。
- 读取单份作品内容必须走 `works.get`，不要从列表响应里猜测或拼装内容。

## 5. 写入语义

### 工具创建与迭代

- `tools.createDraft` 必须返回新建的 Tool 和它的第一个 ToolVersion。创建动作不得自动发布，也不得在未给出明确发布请求时改 `publishedVersionId`；新工具的 `visibility` 初始为 `private`。
- `tools.revise` 的 `baseVersionId` 决定内容基础，`expectedDraftVersionId` 决定并发前置条件。二者可以相同，也可以不同：允许从旧版本重新起草，但当前草稿指针必须仍是调用者看到的那个值。成功时：
  - 新 `ToolVersion.versionNumber` 大于该工具已有最大版本号；
  - `parentVersionId = baseVersionId`；
  - `Tool.draftVersionId` 指向新版本；
  - `publishedVersionId` 不变，线上调用不受影响。
- `tools.publish` 只能指向同一 Tool 且 `validation.status === "passed"` 的版本。`expectedPublishedVersionId` 必须等于调用时的当前指针（可为 `null`）。`visibility` 省略时保持当前值。成功只改变发布指针和可见性，不改变历史 Run、Work 或 WorkRevision。
- `tools.publishTo` 只能由源工具与目标工具的所有者调用。`versionId` 必须是源工具已有且 `validation.status === "passed"` 的版本；`targetToolId` 必须不等于源工具。`expectedTargetDraftVersionId` / `expectedTargetPublishedVersionId` 必须等于调用时目标工具的当前指针（可为 `null`），不一致返回 `VERSION_CONFLICT`。成功时在目标工具下新增一个不可变 ToolVersion（内容与校验结果取自源版本），同时把目标的 `draftVersionId` 与 `publishedVersionId` 指向它，并把目标工具的 `name` / `summary` / `tags` / 展示更新时间同步为源工具当前版本（只覆盖这些展示元数据）；不修改源工具，不修改目标可见性，旧版本仍保留。返回更新后的目标 Tool。
- `tools.unpublish` 的 `expectedPublishedVersionId` 可以是 `null`；若当前已为 `null`，按幂等成功返回当前 Tool。取消发布不影响已生成的作品。
- 发布、取消发布和修改草稿指针必须是原子操作；不能出现指针指向不存在版本的中间状态。

### 运行工具

- `tools.run` 默认使用 `Tool.publishedVersionId`。非所有者不得显式传 `versionId`；所有者可以为复现 / 测试指定自己的任意版本。Run 必须记录实际固定的 `toolVersionId`。
- 成功返回的 Run 可能仍为 `queued` / `running`；调用方应使用 `runs.get` 或原动作返回的 `operationId` 查询，直到达到终态。不要把 `queued` 当作已经生成作品。
- 只有 `status:"succeeded"` 的 Run 才能有 `workId` 和 `workRevisionId`；失败或取消时二者必须为 `null`，错误保留在 Run.error 中。
- 调试运行时 Run 可选带 `prompt` / `reasoning` / `result`：`prompt` 是实际发送给模型的完整提示文本（含绑定后的输入），`reasoning` 是模型返回的推理过程文本（模型不支持时为空串），`result` 是模型输出原文。三者只用于调试展示，不作为作品内容或输入的唯一来源；作品内容仍以 `works.get` 的修订 `content` 为准。
- `tools.run` 调试请求可带请求头 `X-AppAssistant-Stream: 1`：确认、鉴权等前置错误仍按普通 JSON 返回；通过确认并开始执行后响应 `text/event-stream`，逐条发送 `data:` JSON 事件 `{type:"prompt",text}`、若干 `{type:"reasoning",text,delta}`（`text` 为累积全文）、若干 `{type:"content",text,delta}`（执行结果原文的累积增量，`text` 为累积全文），以及最终的 `{type:"result",ok:true,data:<Run>,meta}`（或 `{type:"error",error,meta}`）。不带该请求头时响应格式与之前完全一致。SSE 只用于调试过程展示，最终作品仍以 Run 与 `works.get` 为准。
- 重试同一个运行意图必须复用同一个 `Idempotency-Key`。新的输入或新的运行意图必须换新 key。

### 作品迭代、分叉与恢复

- `works.revise` 的 `baseRevisionId` 必须等于调用时的 `Work.currentRevisionId`，否则返回 `REVISION_CONFLICT`。成功后新增 `origin:"edited"` 的修订并把当前指针移到它；旧修订仍然存在。
- `works.revise` 不得隐式修改源工具、源工具版本或其他作品。用户若说“以后都用这个风格”，AI 必须将其识别为“修改工具”并走 `tools.revise`，不能偷偷把它做成作品修订。
- `works.restore` 只复制指定 `sourceRevisionId` 的内容，不把 `currentRevisionId` 直接改回旧值。新修订必须：
  - `origin:"restored"`；
  - `parentRevisionId` 指向恢复时的当前修订；
  - `source.restoredFromRevisionId` 指向被恢复的来源修订；
  - 仍保留原来的 Work ID，并增加 revisionNumber。
- `works.publishTo` 只能由源作品与目标作品的所有者调用，且源 / 目标不能是同一个作品。`revisionId` 必须是源作品已有的修订；`targetWorkId` 可以是目标 Work ID，也可以是其任一修订 ID（如作品链接里的 `dataId`），两种情况都按该修订所属 Work 定位目标。`expectedTargetRevisionId` 必须等于目标作品当前 `currentRevisionId`，否则返回 `REVISION_CONFLICT`。成功时在目标作品下新增 `origin:"published"` 的 WorkRevision，`parentRevisionId` 指向目标原当前修订，并把 `currentRevisionId` 指向新修订；源作品不变，新修订的标题、简介、标签取自源当前修订（这样工作台列表可直接看到覆盖结果），目标可见性保持不变，旧修订仍保留。返回 `{work, revision}`（目标作品与新修订）。
- `works.fork` 创建新 Work ID 与第 1 条修订。新修订 `origin:"forked"`、`parentRevisionId:null`。可以保留来源 `toolVersionId`，但不得复制原 `runId`，因为原 Run 产出的是原作品，不是新作品。原作品和原工具都不变。
- `works.fork` 只产生作品，不产生“另存为工具”。把作品升级为可复用工具不属于 v1 动作。

### 作品可见性

- 新作品（`tools.run` 成功产出、`works.fork`）默认 `visibility:"public"`，即有链接的人可以打开作品；`works.revise`、`works.restore` 继承当前作品的可见性。需要仅自己可见时调用 `works.setVisibility`，传 `visibility:"private"`。
- `works.setVisibility` 只改访问权限：不新增 WorkRevision，不改 `currentRevisionId`，也不改任何修订的内容。它会把同一作品各修订的 `isShare` 统一设为对应的 `"true"` / `"false"`（兼容旧数据存储）。
- 只有作品所有者可以调用 `works.setVisibility`；非所有者返回 `FORBIDDEN`。
- 作品列表里的「不共享」开关就是 `works.setVisibility({workId, visibility:"private"})`；再打开时传 `public`。

### 删除

- `tools.delete` 只有工具所有者可以调用；删除后 `tools.search`、`tools.get`、`tools.listVersions`、`tools.getVersion` 等读取动作都不再返回该工具或其版本，接口返回 `NOT_FOUND`。已生成的作品仍然保留（`works.list` 可见），但 `works.revise` 会因为源工具不存在而返回 `NOT_EDITABLE`。
- `works.delete` 只有作品所有者可以调用；它会用同一次操作删除该作品的全部修订。删除后 `works.list` 不再包含该作品，`works.get`、`works.listRevisions`、`works.revise`、`works.fork`、`works.restore`、`works.setVisibility` 都返回 `NOT_FOUND`。
- 删除采用软删除（内部写 `_delete:true` 并记录删除时间与操作者），页面无法撤销；不要把它描述成“可在产品内恢复”。删除工具不得级联删除作品，删除作品也不得修改它的源工具。
- 删除是不可逆的终态写入，必须按写动作的幂等规则携带 `Idempotency-Key`，并以 `CONFIRMATION_REQUIRED` 的确认摘要向用户明确说明影响范围后再执行。

## 6. 并发、幂等与确认

### 6.1 乐观并发

写动作必须让调用者先看到当前指针，再以指针作为前置条件：

| 动作 | 必须匹配的当前值 | 失败码 |
| --- | --- | --- |
| `tools.revise` | `Tool.draftVersionId` | `VERSION_CONFLICT` |
| `tools.publish` / `tools.unpublish` | `Tool.publishedVersionId` | `VERSION_CONFLICT` |
| `tools.publishTo` | 目标 `Tool.draftVersionId` + `Tool.publishedVersionId` | `VERSION_CONFLICT` |
| `works.revise` | `Work.currentRevisionId` | `REVISION_CONFLICT` |
| `works.restore` | `Work.currentRevisionId` | `REVISION_CONFLICT` |
| `works.publishTo` | 目标 `Work.currentRevisionId` | `REVISION_CONFLICT` |

发生冲突时，调用方必须重新读取目标并把新的差异展示给用户；**不得自动替换前置条件、重试覆盖**。

### 6.2 幂等

- 所有写动作必须携带 `Idempotency-Key`。同一个 key 在至少 24 小时内：完全相同请求返回第一次结果（`meta.replayed:true`），不同请求体返回 `409 IDEMPOTENCY_CONFLICT`。
- 请求体指纹至少包含 `action + params`；`reason` 不改变业务结果，但它是请求体的一部分，调用方不应复用 key 去试不同原因。
- 长耗时动作返回 202 后，继续轮询不是新的写动作，不需要新 key。网络错误后的写重试必须先复用原 key。
- 读动作不要求 `Idempotency-Key`；服务端可以忽略它。

### 6.3 确认

任何写动作都可能返回：

```http
428 Precondition Required
```

```json
{
  "ok": false,
  "error": {
    "code": "CONFIRMATION_REQUIRED",
    "message": "该操作会发布新版本，请用户确认后继续。",
    "retryable": true,
    "details": {
      "confirmation": {
        "token": "conf_...",
        "expiresAt": "2026-12-22T15:40:00Z",
        "summary": "发布工具「季度汇报生成器」第 2 版，可见性改为 unlisted，预计消耗 0 积分。",
        "estimatedPoints": 0
      }
    }
  },
  "meta": { "requestId": "req_...", "apiVersion": "v1" }
}
```

- 调用方必须把 `summary` 展示给用户并等待明确同意；AI 技能不得自动点击、自动重试或绕过确认。
- 用户同意后，重新提交原请求，并带 `Confirmation-Token`。token 一次性有效、通常不超过 10 分钟。428 响应不会占用幂等键，因此可以复用原 `Idempotency-Key`；若确认后的请求发生网络错误，必须复用同一个 key 重试，避免重复执行。客户端也可以使用新 key，但必须针对同一组 `action + params`。
- 用户拒绝或改变了需求，必须丢弃 token，从新的读取 / 计划开始；不得把旧 token 复用到新请求。
- `Confirmation-Token` 失效或与请求不匹配时返回 `CONFIRMATION_INVALID`。调用方应重新发起原写请求以获得新摘要，不得直接重复使用旧 token。

## 7. 长耗时动作

`tools.createDraft`、`tools.revise`、`tools.run`、`works.revise` 可能因为模型生成而超过普通请求时长。服务端可以返回 `202 Accepted`：

```json
{
  "ok": true,
  "data": { "operationId": "op_...", "status": "queued" },
  "meta": { "requestId": "req_...", "apiVersion": "v1" }
}
```

- 以 202 返回时，客户端只能通过 `operations.get` 查询，不重复提交原写动作。
- Operation 到达 `succeeded` 后，`Operation.result` 与原动作的成功 `data` 同形；到达 `failed` 后，`error` 使用相同错误结构。
- 读动作不返回 202。若客户端没收到 202 而是普通成功响应，则 `data` 直接是动作结果。
- 长耗时动作也需要 `Idempotency-Key`；使用同一个 key 重试会得到同一个 `operationId`。

## 8. 错误码

错误码是稳定契约；`message` 只用于向人解释，不用于程序判断。

| code | HTTP | 含义与调用方动作 |
| --- | --- | --- |
| `INVALID_REQUEST` | 400 | 参数、动作名或内容形状不合法；修正请求，不要重试原样 |
| `UNAUTHENTICATED` | 401 | 缺少 / 失效凭据 |
| `FORBIDDEN` | 403 | scope 不足或没有对象访问权 |
| `NOT_FOUND` | 404 | 对象不存在或当前调用者不可见 |
| `NOT_PUBLISHED` | 409 | 工具没有可运行版本；提示用户发布草稿，不得自动发布 |
| `VERSION_CONFLICT` | 409 | 工具草稿 / 发布指针已变化；重新读取并重新确认 |
| `REVISION_CONFLICT` | 409 | 作品当前修订已变化；重新读取并重新确认 |
| `IDEMPOTENCY_CONFLICT` | 409 | 同一个 Idempotency-Key 被用于不同请求；换新 key 并确认新意图 |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | 同一个 Idempotency-Key 持有的请求尚未完成；不要换 key 或并发执行，稍后用原请求重试 / 查询 |
| `VALIDATION_FAILED` | 422 | 版本校验失败或不可编辑 / 不可发布；返回校验项让用户修正 |
| `NOT_EDITABLE` | 422 | 作品缺少可编辑的上下文或来源；解释原因，不猜测工具 |
| `CONFIRMATION_REQUIRED` | 428 | 需要用户确认；展示确认摘要并等待 |
| `CONFIRMATION_INVALID` | 428 | 确认 token 失效或不匹配；重新发起原写请求后确认 |
| `INSUFFICIENT_POINTS` | 402 | 积分不足；告知所需积分与当前余额，不重试 |
| `RATE_LIMITED` | 429 | 限流；读可退避重试，写必须使用原 idempotency key 退避重试 |
| `INTERNAL_ERROR` | 500 | 服务端错误；读可有限重试，写用原 key 重试并保留 requestId |
| `NOT_IMPLEMENTED` | 501 | 动作已在契约中但尚未接入当前服务端实现；不要换用内部接口绕过 |

所有错误响应都必须返回 `meta.requestId`。`retryable:true` 只表示协议上可以重试，不代表可以跳过用户确认或改变前置条件。

当前兼容实现的已接通动作、旧数据映射和暂未实现项见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。

## 9. AI 技能必须遵守的操作协议

AI 技能不是另一套业务逻辑。它负责把自然语言意图转换为读取、澄清、确认和动作调用。

### 9.1 意图路由

| 用户意图 | 先读 | 应调用 |
| --- | --- | --- |
| “用那个工具帮我做一份……” | `tools.search` → `tools.get` → `tools.getVersion` | `tools.run` |
| “做一个能把……的 Web 工具” | 可先搜索是否已有同类工具 | `tools.createDraft` |
| “给这个工具加一个……功能 / 以后都改成……” | `tools.get` → `tools.listVersions` / `tools.getVersion` | `tools.revise`，之后由用户单独决定发布 |
| “把这一份作品改成……” | `works.get` → `works.listRevisions`（必要时） | `works.revise` |
| “回到上一版” | `works.listRevisions` → `works.get(旧修订)` | `works.restore`，并说明会新增一条修订 |
| “基于这份另做一份” | `works.get` | `works.fork` |
| “把这个工具发布 / 停用” | `tools.get` | `tools.publish` / `tools.unpublish` |
| “看看我的工具 / 作品 / 版本” | 对应列表动作 | 不写 |

### 9.2 目标必须先解析，不能猜

- 先用 `tools.search` / `works.list` 找到候选，再展示名称、摘要与 `whenToUse`；不要只根据标题相似度直接写。
- 有多个同等候选时，先问用户选哪个。向用户展示对象时必须同时说明是**工具**还是**作品**，并带版本号 / 修订号。
- 不得从 URL、标题或自然语言中拼造 ID。所有写动作目标必须来自前一次读取返回的 `id`。
- 用户说“它 / 这个东西”时，如果上下文里同时存在相关工具和作品，必须确认要在哪一层修改。

### 9.3 写入前说明，写入后交付

写入前必须能说清：

1. 将要改的是哪个工具 / 作品，当前是哪个版本 / 修订；
2. 是创建草稿、修改工具，还是只修改作品；
3. 线上已发布版本是否保持不变；
4. 是否产生新版本、新作品或新修订；
5. 预计会消耗多少积分，是否需要发布 / 分享确认。

写入成功后必须交付：对象类型 + 名称 + ID + 版本号 / 修订号 + 结果页或预览链接；若动作为异步，先交付 operationId，等完成后再返回最终对象。不得只回复“已完成”而没有可继续操作的 ID 和版本信息。

### 9.4 默认值和禁止项

- 创建 / 修改工具默认停在草稿；不得因为用户说“做一个工具”就顺手发布。
- 不得为“提高效率”自动执行 `tools.publish`、`works.fork` 或 `works.restore`；这些都需要用户明确的改变范围。
- 用户要求“只改这一份”时，不得调用 `tools.revise`；用户要求“以后都这样”时，不得只调用 `works.revise`。
- 发生 `VERSION_CONFLICT` / `REVISION_CONFLICT` 时，不得盲目重试或覆盖最新版本；必须重新读取并让用户确认新计划。
- 不得用旧 `/user/*`、`/gpt/*` 等页面 / 会话接口代替动作接口完成本契约内的创建、更新、发布和删除。

## 10. 从旧能力到 v1 的对应

| 旧能力 | v1 位置 |
| --- | --- |
| 按 `documentId` 改应用并覆盖同一文档 | `tools.revise` + 新 ToolVersion；旧版保留，`tools.publish` 另走一步 |
| 修改 `questionData.result` 原地更新 | `works.revise` 新 WorkRevision；旧修订保留 |
| `--new-version` 另建记录 | `works.fork`（新作品）或 `works.revise`（同作品新修订），按用户语义选择 |
| 列出 / 运行现有应用 | `tools.search` / `tools.get` / `tools.run` |
| 模型调用与工具调用日志 | Run、Operation 与后续审计日志；不要再当作 Works 列表 |
| `publishStatus` / `isShare` | 拆成 `publishedVersionId` 和 `visibility`，迁移期兼容读取 |

v1 不包含团队协作、评论、标签管理、归档、删除、公开作品分享设置、把作品保存为工具等动作。这些需求出现时必须新增显式动作，不得塞进 `tools.revise` 或 `works.revise` 的隐式副作用。
