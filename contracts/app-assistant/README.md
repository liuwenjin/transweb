# TransWeb 应用助手 v1：对象与版本规范

> 状态：已定稿 · 2026-12-22  
> 契约版本：`appAssistant/v1`  
> 配套文档：[AI 动作接口](ai-action-contract.md) · [实现状态](IMPLEMENTATION.md) · [领域 JSON Schema](v1/domain.schema.json) · [动作 JSON Schema](v1/actions.schema.json)

本文件确定 TransWeb 应用助手的最小领域模型。后续实现、数据迁移、页面改造和 AI 技能改造都以这组对象与语义为准。

“必须”“不得”是硬约束；“应该”是实现时优先遵守的规则。

## 1. 边界

**工具（Tool）**是可以反复调用、有输入、有版本、可发布的 Web 应用能力。  
**作品（Work）**是一次具体运行或创作产生的可保存结果。

两者不能混用：

- “做一个能根据季度数据生成汇报页的工具”是在创建 **工具**。
- “用这个工具做一份 2026 Q4 的汇报”是在生成 **作品**。
- “把这份汇报标题改短”是在修改 **作品**。
- “以后所有汇报都改用蓝色封面”是在修改 **工具**。

**AI 技能**是外部 AI 客户端调用上述对象的一种产品入口，不是第三种资产。AI 技能、Web 工作台和后续的网页内 AI 修改面板，必须调用同一套服务端动作，不得各自维护一套状态或业务规则。

本版不把 Agent、旧平台内的 Skill、Workflow 当作新的领域对象。它们只作为旧数据的迁移来源或工具的内部实现能力。

## 2. 对象关系

```text
Tool 1 ─────── n ToolVersion
  │                    │
  │                    └──── n Run ──────── 0..1 WorkRevision
  │
  └───── n Work ─────── n WorkRevision

Operation 只表示长耗时动作的执行状态，不是用户资产。
```

- **Tool**：稳定身份和目录信息；持有“当前草稿版本”和“当前已发布版本”的指针。
- **ToolVersion**：一次不可变的工具定义快照，包含能力清单、实现、校验结果和创建信息。
- **Work**：稳定身份和目录信息；持有“当前修订”的指针。
- **WorkRevision**：一次不可变的产出快照，记录内容、输入、来源工具版本和来源运行。
- **Run**：一次工具运行。成功时关联产出的一条 WorkRevision；失败时也保留，但不产生作品。
- **Operation**：异步动作的轮询凭据，动作结束后返回与该动作相同的成功结果。

字段的机器可读定义见 [domain.schema.json](v1/domain.schema.json)。`ToolVersionSummary` 是读取视图，不包含实现代码，不是另一种存储对象。

## 3. 不可违背的语义

1. **版本不可变。** 一个 ToolVersion 或 WorkRevision 创建后，内容不得被原地改写。修改工具或作品的唯一方式是创建新版本；删除、回滚不是改写旧记录。
2. **ID 稳定且不透明。** 工具的 ID 不随版本变化；作品的 ID 不随修订变化；版本和修订各有独立 ID。调用方不得解析 ID 的格式，也不得从标题、位置或时间推导 ID。
3. **指针与版本同事务。** Tool 的 `draftVersionId`、`publishedVersionId` 和 Work 的 `currentRevisionId` 必须指向同一父对象下真实存在的版本或修订；创建新版本并更新指针必须原子完成。
4. **默认运行已发布版本。** `tools.run` 未指定版本时只能使用 `publishedVersionId`。运行开始后，Run 必须固定记录实际使用的 `toolVersionId`；之后发布新版本不得改变历史 Run。
5. **草稿不对外生效。** AI 创建或修改工具只产生草稿版本，不自动发布，不自动改变线上可运行版本。
6. **成功运行才产生作品。** 成功的 Run 必须关联一条 `origin:"generated"` 的作品修订；失败的 Run 保留错误和费用记录，但不得留下 Work 或 WorkRevision。
7. **修改或发布（覆盖）作品只增加修订。** `works.revise`、`works.restore`、`works.publishTo` 都新增 WorkRevision 并把 `currentRevisionId` 指向新修订；旧修订必须保留。恢复不是把当前指针拨回过去，而是基于旧内容创建一条 `origin:"restored"` 的新修订。
8. **修改工具不改变旧作品。** 新 ToolVersion 只影响之后按新版本运行的产物；已有 Work 的当前修订和内容不得因为工具更新而变化。
9. **发布与可见性是两件事。** `publishedVersionId` 决定默认运行的版本，`visibility` 决定谁能发现和访问。不得把“发布了版本”自动解释为“公开分享”。
10. **版本号不复用。** 同一工具内的 `versionNumber` 必须唯一且递增；被弃用、被替换的版本仍保留原编号。
11. **归属不随分叉丢失。** 工具归创建者所有；一次运行产生的作品归调用者所有。`works.fork` 复制的是内容，不转移原作品或原运行的归属。
12. **所有写入可审计。** 每次写动作必须能追溯调用者、来源（Web / AI 技能 / API）、动作名、目标对象、基础版本、产生的版本和费用。AI 修改不能绕过版本与确认规则。

## 4. 工具生命周期

### 创建与迭代

```text
tools.createDraft(需求)
        │  生成 Tool + 第 1 个草稿 ToolVersion
        ▼
   draftVersionId = v1
        │
        ├─ tools.revise(baseVersionId, expectedDraftVersionId)
        │        └─ 新增草稿版本，更新 draftVersionId；publishedVersionId 不变
        │
        └─ tools.publish(versionId, expectedPublishedVersionId)
                 └─ 只更新 publishedVersionId 与可选 visibility
```

- 只有通过校验的 ToolVersion 才能被发布。未通过时返回 `VALIDATION_FAILED`。
- `tools.revise` 必须带 `expectedDraftVersionId`。它不是提示信息，而是乐观并发前置条件：当前草稿指针已变化时返回 `VERSION_CONFLICT`，不得默默覆盖别人的草稿。
- `tools.publish` / `tools.unpublish` 必须带 `expectedPublishedVersionId`，用于防止两个写者互相覆盖发布指针。
- `tools.publishTo` 把一个自己拥有的工具版本发布（覆盖）到另一个自己拥有的目标工具：源版本必须已通过校验，目标工具新增一个不可变 ToolVersion，并同时成为目标的当前草稿与已发布版本；目标的展示名称、简介、标签与更新时间同步为源工具当前版本。必须带 `expectedTargetDraftVersionId` / `expectedTargetPublishedVersionId`；冲突时不得覆盖。目标的 `visibility` 保持不变，旧版本仍保留。
- 草稿可以有多个历史版本，但只有一个当前草稿指针；发布过的版本在被替换后仍可查看，并可被所有者用于复现。
- 本版支持 `tools.delete` / `works.delete` 软删除：只有所有者可以调用，必须按写动作走 `Idempotency-Key` 与 `CONFIRMATION_REQUIRED` 确认。删除工具不会级联删除已生成的作品；删除作品会同时删除它的全部修订。删除后的对象不再被读取动作返回，页面无法撤销（内部以 `_delete:true` 标记并记录删除时间 / 操作者）。`lifecycle` 字段仍保留用于兼容历史归档数据。

### 运行与作品

```text
tools.run(toolId, input)
        │  固定 toolVersionId = 当前已发布版本（或所有者显式指定的版本）
        ▼
      Run
        ├─ failed/cancelled：只留下 Run 记录，不产生作品
        └─ succeeded：产生 Work + 第 1 条 generated WorkRevision

works.revise / works.restore → 新 WorkRevision，更新 currentRevisionId
works.fork                  → 新 Work + 初始 forked WorkRevision
```

- 非所有者只能运行当前 `publishedVersionId`；所有者可以显式指定自己的某个版本做复现或测试。
- 当 `tools.run` 成功返回时，作品 `visibility` 默认为 `public`（公开可访问，有链接的人可读）；`works.fork` 新建的作品同样默认 `public`。可用 `works.setVisibility` 改成 `private`（不共享，仅所有者可见），或再改回 `public`。
- `works.revise` 只能基于当前修订继续修改。`baseRevisionId` 与当前 `currentRevisionId` 不一致时返回 `REVISION_CONFLICT`，不得在旧版本上偷偷继续写。
- `works.restore` 必须带 `expectedCurrentRevisionId`；新修订的 `parentRevisionId` 指向恢复时的当前修订，`source.restoredFromRevisionId` 指向被恢复的内容来源。
- `works.publishTo` 把源作品的一个修订发布（覆盖）到另一个自己拥有的目标作品：目标新增一条 `origin:"published"` 的 WorkRevision 并移动 `currentRevisionId`，必须带 `expectedTargetRevisionId`；旧修订保留，源作品不变。新修订的标题、简介、标签取自源当前修订（工作台列表可直接看到覆盖结果），目标的可见性保持不变。`targetWorkId` 可以传 Work ID 或该作品任一修订 ID（例如作品链接的 `dataId`），两者都定位到同一个 Work。
- `works.fork` 不复制原 Run 的归属关系。分叉出的 Work / 初始修订可以保留原 `toolId`、`toolVersionId` 作为来源，但不得把原 `runId` 继续当作新作品的产出运行。
- 删除作品只允许所有者调用；`works.delete` 会把同一作品的全部修订一起软删除，之后 `works.get` / `works.listRevisions` / `works.fork` / `works.restore` / `works.revise` 都返回 `NOT_FOUND`。

## 5. 所有权、可见性和访问

| `visibility` | 搜索 / 发现 | 凭 ID 读取 | 非所有者运行 |
| --- | --- | --- | --- |
| `private` | 否 | 仅所有者 | 否 |
| `unlisted` | 否 | 可以 | 工具已发布才可 |
| `public` | 可以 | 可以 | 工具已发布才可 |

- `visibility` 独立于 `publishedVersionId`：`public` 但未发布版本的工具可被查看但不能运行。
- 新工具默认 `visibility:"private"`，只能通过 `tools.publish` 的 `visibility` 参数修改；**新作品默认 `visibility:"public"`**，可通过 `works.setVisibility` 在 `private` / `public` 间切换（不改内容，也不新增修订）。
- 被调用工具必须处于 `lifecycle:"active"` 且有 `publishedVersionId`，否则返回 `NOT_PUBLISHED`。
- 每次动作都按**调用者**执行：运行别人的公开工具，产生的 Work 归调用者；修改工具或发布工具只允许所有者。
- `tools.search` 的 `scope` 只有 `mine / public / all`。`all` 只合并调用者自己的工具与可访问的公开工具，不得泄露其他人的 `private` 工具。
- `works.list` 默认 `scope:"mine"`，因为“我的作品”与“发现公开作品”是两种意图。

## 6. ToolManifest：AI 选择与传参的依据

ToolVersion 必须包含 `manifest`，而不是让 AI 从名称或整段提示词猜：

- `whenToUse` / `whenNotToUse`：明确适用与不适用情形；
- `inputSchema`：JSON Schema 形式的输入约定；
- `output.kind` 与 `output.description`：输出什么；
- `examples`：至少一个输入示例，供选择和调用时参考。

清单属于版本，随 ToolVersion 一起不可变。能力变化必须进入新版本。不能把“工具标题改了”当成能力语义已经更新。

## 7. 迁移约束

旧平台不是按这组对象存储，迁移时必须遵守以下规则：

1. **用户语言先改，内部类型后改。** `documentType:"agent"` / `"skill"` 等旧字段在兼容期内可以保留，但页面和 AI 对外只能说“工具”，不得再把旧 Skill 叫作“AI 技能”。
2. **旧 ID 和公开链接继续有效。** 旧工具的 32 位十六进制 ID 可以直接作为新契约的 `id`；不要因为迁移改 ID，也不要让新代码依赖 ID 前缀判断类型。
3. **旧应用映射为 Tool + 至少一个 ToolVersion。** 首次迁移可把当前已配置内容保存为基线版本；没有历史记录时不要伪造多个版本。
4. **旧生成记录映射为 Work + WorkRevision。** 工具调用记录、模型回合记录不能直接当作作品；它们属于 Run / 调用日志语义。 
5. **旧发布状态拆成两个事实。** `publishStatus` / 发布链接 / `isShare` 等旧字段要分别映射到 `publishedVersionId` 与 `visibility`，不得继续用单个布尔值混合表达“可运行”和“可公开访问”。
6. **先兼容读取，再逐项切换写入。** 迁移期采用旧接口到新动作的适配层；不要让 AI 技能一边调新契约，一边仍依赖旧会话 Cookie 和页面内部接口写数据。
7. **分享链接和已有作品不能丢。** 任何回填或双写都要先用真实旧 ID 验证旧链接可打开，再切换入口。

## 8. 对下阶段实现的直接约束

- 先实现本文定义的对象和动作，再做新首页、导航或大批量页面重命名。
- 工作台至少要有“工具详情 / 作品详情 / 版本链”三个可用落点；没有版本链接的列表不算管理能力。
- AI 技能只能通过动作接口改状态；创建或修改默认只到草稿，发布必须由用户明确触发。
- “改工具”和“改作品”必须是两个不同动作，不能靠一个“优化一下”动作内部猜。
- 所有列表读取要能返回稳定 ID 和当前指针版本；AI 不得凭标题猜对象。

## 9. 契约验收

契约文件自身已具备可执行校验：

```bash
npm run check:app-assistant-contract
```

通过条件：领域示例全部通过 JSON Schema；18 个 AI 动作各有合法请求示例且与动作清单一一对应；版本指针、来源链、成功运行产出等跨对象不变量通过；缺少并发前置条件、同时给出两种内容承载方式的错误输入会被拒绝。

校验通过只表示“契约本身自洽”，不表示服务端已经实现。下一步实现应以 `appAssistant/v1` 动作接口为服务端入口，先打通“查工具 → 运行 → 看作品 → 改作品 → 看版本”的纵向闭环。
