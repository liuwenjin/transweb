# TransWeb 应用助手

**AI 辅助创作的工具与作品管理系统。** 通过自然语言调用、创建和迭代 Web 应用工具；工具可以反复运行，每一次具体产出都沉淀为可继续修改、可回溯的作品。

- 在线使用：[transweb.cn](https://transweb.cn)
- 我的工作台：[transweb.cn/workspace.html](https://transweb.cn/workspace.html)
- 动作接口：`POST /appAssistant/v1/actions`
- 领域模型与契约：[contracts/app-assistant/](contracts/app-assistant/)

---

## 目录

- [它是什么](#它是什么)
- [核心概念](#核心概念)
- [产品入口](#产品入口)
- [动作接口](#动作接口)
- [技术架构](#技术架构)
- [快速开始](#快速开始)
- [开发与校验](#开发与校验)
- [当前边界与兼容](#当前边界与兼容)
- [相关文档](#相关文档)

---

## 它是什么

TransWeb 把「做一次内容」和「把做法变成可重复使用的能力」分开：

- **工具（Tool）**：一份可以反复调用、有输入、有版本、可发布的 Web 应用能力。
- **作品（Work）**：一次具体运行或创作产生的可保存结果。

| 你想做的事 | 操作对象 | 对应动作 |
| --- | --- | --- |
| 做一个能根据季度数据生成汇报页的工具 | **工具** | `tools.createDraft` |
| 用这个工具做一份 2026 Q4 的汇报 | **作品** | `tools.run` |
| 把这份汇报的标题改短 | **作品**（新增修订） | `works.revise` |
| 以后所有汇报都改用蓝色封面 | **工具**（新增版本） | `tools.revise` |

核心资产只有 **工具** 和 **作品**。AI 技能和工作台是访问这套系统的两个入口，不是第三种资产；旧平台里的 Agent / Skill / Workflow 不再作为 v1 的领域对象，仅作为旧数据来源或工具的内部实现能力保留。

一条典型的使用路径：

```text
自然语言描述需求
        │
        ▼
  tools.createDraft ──► 工具草稿（不自动发布）
        │
        ├── tools.run（试运行 / 调试） ──► Run ──► 作品 + 生成修订
        │
        ├── tools.revise ──► 新草稿版本（已发布版本不受影响）
        │
        └── tools.publish ──► 发布版本 ──► 反复运行 ──► 新作品
                                                         │
                         works.revise / restore / fork ◄─┘
```

---

## 核心概念

| 概念 | 说明 |
| --- | --- |
| **Tool** | 稳定身份与目录信息（名称、简介、标签、所有人、可见性），持有「当前草稿版本」和「当前已发布版本」两个指针。 |
| **ToolVersion** | 一次不可变的工具定义快照：能力清单（manifest）、实现（提示词 / 组件代码 / 依赖）、校验结果与创建信息。 |
| **Work** | 稳定身份与目录信息，持有「当前修订」指针。 |
| **WorkRevision** | 一次不可变的产出快照：内容、输入、来源工具版本与来源运行、修订来源（generated / edited / restored / forked / published 等）。 |
| **Run** | 一次工具运行，固定记录实际使用的 `toolVersionId`；成功后关联一条作品修订，失败时也保留错误与费用记录。 |
| **Operation** | 长耗时动作的轮询凭据。当前尚未启用，见[当前边界](#当前边界与兼容)。 |

### 不可违背的语义

1. **版本不可变。** 修改工具或作品只能新增版本 / 修订；删除、恢复、覆盖发布都不是改写旧记录。
2. **默认运行已发布版本。** `tools.run` 未指定版本时使用 `publishedVersionId`，并把实际版本固定写入 Run；之后发布新版本不改变历史作品。所有者可以用显式版本试运行草稿。
3. **草稿不对外生效。** AI 创建或修改工具只产生草稿版本，**不自动发布**；发布必须由用户明确触发并确认。
4. **发布 ≠ 公开。** `publishedVersionId` 决定默认运行哪个版本，`visibility` 决定谁能发现和访问（`private` / `unlisted` / `public`）。新工具默认 `private`，新作品默认 `public`。
5. **修改作品只新增修订。** `works.revise`、`works.restore`、`works.publishTo` 都新增 `WorkRevision` 并移动当前修订指针；`restore` 新增 `origin:"restored"` 的修订，不会把指针拨回旧版本。
6. **修改工具不改变旧作品。** 新 `ToolVersion` 只影响之后的运行；已有作品的内容与当前修订保持不变。
7. **写动作必须可确认、可重试、可防并发。** 所有写动作要求 `Idempotency-Key`，先返回 `428 CONFIRMATION_REQUIRED`；涉及版本或指针的动作必须带对应的 `expected*` 前置条件，冲突时拒绝写入。
8. **所有写入可审计。** 每次写动作都能追溯到调用者、来源（Web / AI 技能 / API）、动作名、目标对象、基础版本和产生的版本。

---

## 产品入口

### 1. 首页：找工具，做作品

`/`，对应 [static/index.html](static/index.html)、[static/home.css](static/home.css)、[static/home.js](static/home.js)。

- 只做**公开工具目录**：请求 `GET /appAssistant/publicCatalog?type=tools&agent=4140329349&appName=appGenerator`，只列出公开可用的工具，不请求公开作品接口，也不显示作品数。
- 支持搜索、分类筛选、URL 深链、骨架屏 / 空态 / 错误态，以及中英文切换。
- 下方「作品橱窗」是 6 件人工精选，数据固定在 [static/home-showcase.json](static/home-showcase.json)，不在首页分页加载公开作品。
- 主 CTA 进入我的工作台。

### 2. 工作台：管理、预览、确认与回溯

`/workspace.html`，对应 [static/workspace.html](static/workspace.html)、[static/workspace.css](static/workspace.css)、[static/workspace.js](static/workspace.js)。

- **工作台首页**：最近作品、最近工具（均只含当前账号自己的资产）与「＋ 新建工具」。
- **工具**：默认查看「我的」工具，支持搜索、按范围筛选、按需展开的新建工具面板、调试运行（草稿也可试运行）、版本查看、修改工具、发布 / 取消发布、发布（覆盖）到目标工具、删除。别人的公开工具只读。
- **作品**：按所属工具分组，支持「我的所有 / 已公开 / 未公开」筛选、两级滚动分页、版本选择与沙箱 iframe 预览、继续修改、分叉、恢复旧版、公开 / 仅自己可见切换、发布（覆盖）到目标作品、删除。
- **连接 AI**：在工作台内创建 / 轮换 / 删除 API Key，并给出 WorkBuddy、Claude Code、OpenClaw、DSH 等客户端的安装步骤与可复制话术。
- 工作台使用当前登录 Cookie 调用同一套 `/appAssistant/v1/actions`，不另用旧 `/user/*` 写接口维护状态。写动作在页面上展示确认摘要，用户确认后才带确认 token 重试；删除使用页内轻量确认浮层，不使用浏览器原生弹窗。

### 3. AI 技能：自然语言入口

AI 技能 **transweb-ai** 让支持 `SKILL.md` 的 Agent 客户端通过自然语言使用上述能力。它会为一个写动作自动生成幂等键，遇到 428 时把确认摘要交还给用户，等用户明确同意后再带确认 token 执行。

- 技能源目录：`.dsh/skills/transweb-ai/`（本地工作区，不随仓库提交）；安装方式（WorkBuddy 技能页搜索安装，或手动放入 Claude Code / OpenClaw / DSH 的 skills 目录）和 API Key 创建入口都在工作台「连接 AI」页面。
- 使用前先准备 API Key（`ak_live_...`），或执行 `python3 scripts/transweb_ai.py configure --api-key ... --verify`。
- v1 动作通过 `scripts/transweb_assistant.py` 调用：

```bash
python3 scripts/transweb_assistant.py action tools.search \
  --params-json '{"query":"季度汇报","scope":"all"}' --json

python3 scripts/transweb_assistant.py action tools.run \
  --params-json '{"toolId":"<toolId>","input":{"context":"生成 2026 Q4 汇报"}}' \
  --idempotency-key run-q4-001 --json
```

- 第一次写动作通常返回 `CONFIRMATION_REQUIRED`（CLI 退出码 3）。向用户展示确认摘要并得到明确同意后，用 `--confirmation-token <token>` 重试；**不要自动确认**。
- 网络错误或响应不确定后重试同一请求，必须复用同一个 `--idempotency-key`；用户改需求后才换新 key。
- 旧的 `list` / `run` / `skill` / `agent` 等命令保留给旧版服务和旧应用链接，新流程优先走 `/appAssistant/v1/actions`。

---

## 动作接口

AI 技能、Web 工作台和后续网页内 AI 修改面板共用同一个服务端入口：

```http
POST /appAssistant/v1/actions
Authorization: Bearer ak_live_...
Content-Type: application/json
Idempotency-Key: <调用方生成的唯一值>          # 写动作必需
Confirmation-Token: <用户确认后的短期 token>   # 仅确认重试时
X-AppAssistant-Stream: 1                    # 可选：tools.run 调试过程以 SSE 返回
```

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

成功响应为 `{ ok: true, data, meta: { requestId, apiVersion: "v1", replayed } }`；失败响应为 `{ ok: false, error: { code, message, retryable, details }, meta }`。所有字段使用 camelCase，时间使用 UTC RFC 3339，ID 是不透明字符串。

### 鉴权与 scope

调用者身份与权限始终以 API Key 所属账号为准；工作台使用当前登录 Cookie。v1 不暴露数据库字段或页面内部接口。

| Scope | 允许 |
| --- | --- |
| `tools:read` | 搜索、查看工具与工具版本 |
| `tools:write` | 创建草稿、修改工具、发布 / 取消发布 / 覆盖发布、删除工具 |
| `tools:run` | 运行工具并产生属于调用者的作品 |
| `works:read` | 查看作品与作品修订 |
| `works:write` | 修改作品、分叉、恢复、设置可见性、覆盖发布、删除作品 |

迁移期兼容层仍临时接受旧 scope（`doc:read`、`ai:chat`）；工作台当前创建的 API Key 默认带这两个兼容 scope，v1 动作可以正常调用。新接入请优先使用上表 scope。

### 动作清单

契约共 22 个动作，当前已接通除 `operations.get` 外的 21 个：

| 分组 | 动作 |
| --- | --- |
| 工具读取 | `tools.search`、`tools.get`、`tools.getVersion`、`tools.listVersions` |
| 工具写入 / 运行 | `tools.createDraft`、`tools.revise`、`tools.publish`、`tools.publishTo`、`tools.unpublish`、`tools.delete`、`tools.run` |
| 作品读取 | `works.list`、`works.get`、`works.listRevisions` |
| 作品写入 | `works.revise`、`works.fork`、`works.restore`、`works.publishTo`、`works.setVisibility`、`works.delete` |
| 运行 / 异步 | `runs.get`、`operations.get`（当前返回 `501 NOT_IMPLEMENTED`） |

参数以 [actions.schema.json](contracts/app-assistant/v1/actions.schema.json) 为准；行为细节见 [ai-action-contract.md](contracts/app-assistant/ai-action-contract.md)。

### 写入规则

- **幂等。** 写动作必须带 `Idempotency-Key`。同一个 key + 同一个请求体重放返回第一次结果；同一个 key 配不同请求体返回 `409 IDEMPOTENCY_CONFLICT`；并发的同 key 请求返回 `409 IDEMPOTENCY_IN_PROGRESS`。幂等记录保留 7 天。
- **确认。** 写动作第一次调用返回 `428 CONFIRMATION_REQUIRED`，`error.details.confirmation` 里给出 `token`、`expiresAt`、`summary` 等。用户确认后带 `Confirmation-Token` 重试。token 一次性、通常 10 分钟过期，绑定账号 + 动作 + 请求体哈希；无效或过期返回 `CONFIRMATION_INVALID`。
- **并发前置条件。** `tools.revise` 带 `expectedDraftVersionId`；`tools.publish` / `unpublish` 带 `expectedPublishedVersionId`；`tools.publishTo` 带目标工具的 `expectedTargetDraftVersionId` / `expectedTargetPublishedVersionId`；`works.revise` 的 `baseRevisionId` 必须等于当前修订；`works.restore` 带 `expectedCurrentRevisionId`；`works.publishTo` 带 `expectedTargetRevisionId`。冲突分别返回 `VERSION_CONFLICT` / `REVISION_CONFLICT`。
- **运行与作品。** `tools.run` 成功才产生作品与 `generated` 修订；失败或取消只保留 Run，不产生作品。非所有者只能运行已发布版本，所有者可以指定自己的任意版本（包括草稿）复现或试运行。
- **DEBUG 流。** `tools.run` 带 `X-AppAssistant-Stream: 1` 时，在确认与鉴权通过后以 `text/event-stream` 依次返回 `prompt`、`reasoning`、`content` 增量及最终 `result`；不带该头时仍是普通 JSON 响应。最终作品仍以 `works.get` 的修订内容为准。
- **删除是软删除。** `tools.delete` / `works.delete` 只有所有者可调用，删除后读接口不再返回。删除工具不级联删除已生成的作品；删除作品会连同它的全部修订一起变为不可见。
- **可见性独立于版本。** `works.setVisibility` 只改 `private` / `public`，不新增修订、不改内容。`tools.publish` 可同时设置工具可见性，但发布指针与可见性始终是两个字段。

### 读取约定

- 游标是服务端生成的不透明字符串，`nextCursor: null` 表示结束；不得从 ID 或页码制造游标。
- `tools.search` 的 `scope` 只有 `mine` / `public` / `all`；`all` 只合并调用者自己的工具与可访问的公开工具，不得泄露他人的 `private` 工具。
- `works.list` 默认 `scope: "mine"`；「我的作品」与「发现公开作品」是两种意图。
- 版本摘要不包含实现代码；需要代码时用 `tools.getVersion` 并显式传 `includeImplementation: true`。作品内容统一通过 `works.get` 读取，不要从列表项拼装。

---

## 技术架构

**技术栈**

- **后端**：Node.js + Express，入口 [webServer.js](webServer.js)；HTTP 路由在 `interface/*.js`，业务逻辑在 `custom/*.js`；Session、限流、上传、HTTPS SNI 多证书。
- **数据层**：MongoDB。工具身份仍存于 `pptItem`，不可变工具版本存于 `appAssistantToolVersion`；作品与修订复用 `questionData`，Run 存于 `appAssistantRun`；幂等与确认分别存于 `appAssistantRequest` / `appAssistantConfirmation`。
- **前端**：`static/` 下的纯 HTML + Vue 3（运行时编译 SFC），按需加载；工作台与首页使用独立 CSS / JS；`static/transweb/` 是运行时核心，`static/webApps/` 是 Vue 组件，`static/bucket/` 放内置应用与素材。
- **构建**：Gulp（[gulpfile.js](gulpfile.js)），把被拼接进 `static/index.js` 的模块重新压缩合并。
- **模型接入**：`interface/config/` 统一适配多家模型与图片 / 语音供应商，支持自定义算力与 BYO-Key；计费由 `tokenRateMap` 配置。
- **AI 技能**：Python 3，仅依赖标准库（创建应用上传代码时另需 `curl`），通过 HTTP 调用动作接口。
- **部署**：`transweb-service` 安装包（npm / GitHub Releases），`transweb` CLI 负责初始化、启停、配置与同步。

**目录速览**

```text
transweb/
├── webServer.js                 # 服务端入口
├── contracts/app-assistant/     # v1 领域模型、动作契约、JSON Schema 与示例
├── interface/                   # HTTP 路由（appAssistant.js、config/ 等）
├── custom/                      # 领域逻辑：AppAssistantTool / AppAssistantModel 等
├── static/
│   ├── index.html / home.css / home.js       # 首页：公开工具目录
│   ├── workspace.html / .css / .js           # 工作台
│   ├── skill.html                            # 工具运行 / 作品查看页面
│   ├── transweb/                             # 运行时核心（webCpu / aigcPlugin 等）
│   ├── webApps/                              # Vue 组件（生成器、reviewer 等）
│   └── bucket/                               # 内置应用、素材、个人空间
├── scripts/                     # 初始化、索引、校验、同步脚本
├── .dsh/skills/transweb-ai/     # AI 技能源（本地工作区，不随仓库提交）
├── dist/                        # 发布包与校验文件
├── .env.example                 # 环境变量样例
├── AGENTS.md                    # 项目协作规则与当前约定（权威源）
└── package.json
```

---

## 快速开始

### 方式一：安装包（推荐，自托管）

```bash
npm install -g transweb-service   # 或使用 GitHub Release 的 .tgz
transweb init                     # 初始化数据库（会清空数据，需确认）
transweb start                    # 启动 MongoDB 与 Web 服务
transweb status                   # 查看地址、局域网访问、初始化状态
```

- 服务目录默认 `~/.transweb-service`，配置、数据库、日志、证书都在这里；升级 npm 包不丢数据。
- 首次初始化会安装应用依赖并下载 MongoDB 6.0.x。
- 常用运维命令：`transweb config`、`transweb env`、`transweb logs`、`transweb api` / `model`、`transweb default`、`transweb admin hide`、`transweb sync`。完整命令可用 `transweb --help` 查看。

### 方式二：源码开发

```bash
npm install            # 安装依赖
npm run init           # 创建运行时目录 + 从 .env.example 生成 .env
# 编辑 .env：填写 SESSION_SECRET、MongoDB 连接、ADMIN_ACCOUNT / POWER_ADMIN 等必填项
node webServer.js      # HTTP: PORT（默认 80）；HTTPS: SSLPORT（默认 443）
npm run test           # （可选）gulp 压缩合并组件脚本
```

- 全新 clone 后务必先执行 `npm run init`，否则会因缺少 `interface/config/logined.js` 等运行时文件报错。
- 已有数据库首次部署 v1 动作时执行 `npm run ensure-indexes`，补齐版本、Run、幂等、确认等索引（动作层首次使用也会自动确保）。
- ⚠️ **上线前安全必做**：后台页面 `static/admin.html`、`static/initAdmin.html` 不能暴露到公网。安装包用户执行 `transweb admin hide`；源码部署请手动删除或加访问控制。

### 配置 AI 能力

服务启动后不会自动具备 AI 能力，至少要配置 **1 个算力供应方（apiName）** 和 **1 个模型（model）**。建议用安装包的 `transweb` 命令：

```bash
transweb api add dmxapi \
  --url https://api.example.com/v1/chat/completions \
  --key sk-xxxx

transweb model add <model-name> \
  --api-name dmxapi \
  --input 0.05 --output 0.25 \
  --context 200000 \
  --from 国外

transweb default model --model <model-name>
```

- `--url` 填 Chat Completions 接口地址；`--key` 会写入 `.env` 的 `API_KEY_<API名>`，配置文件只保留引用，不落明文。不想让 Key 进 shell 历史时省略 `--key` 按提示输入，或用 `--key-stdin`。
- `--input` / `--output` 是每 1 token 的积分数；前端按「每百万 token」展示，存储值始终是每 1 token。
- **计费基准**：1 元 = 1000 积分，1 积分 = 1000 token（基准费率 0.001 积分 / token）；`tokenRateMap` 的 `input` / `output` 是相对基准的倍率换算值，未配置的模型按 0.001 积分 / token 兜底。
- 充值套餐以 `custom/PaymentOrder.js` 的 `PRODUCTS` 为准：5000 积分 ¥5、30000 积分 ¥29、90000 积分 ¥85、300000 积分 ¥280。
- 图片生成 / 图片输入模型分别用 `transweb default image` / `transweb default image-input` 配置。
- 以上命令默认会在服务运行时自动重启；加 `--no-restart` 只改配置。

其他按需配置（完整变量见 [.env.example](.env.example)）：

| 能力 | 关键变量 / 说明 |
| --- | --- |
| 数据库 / 会话 | `MONGO_*`、`SESSION_SECRET` |
| 管理员 | `ADMIN_ACCOUNT`、`POWER_ADMIN`、`ADMIN_KEY` |
| 短信 / 邮箱验证码 | `SEND_MESSAGE_API_KEY`；`SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` |
| 微信登录 | `WX_LOGIN_*`、`WX_MP_APP_ID` / `WX_MP_APP_SECRET`（扫码、公众号 OAuth） |
| Google 登录 | `GOOGLE_CLIENT_ID`、`GOOGLE_LOGIN_*`（UI 默认隐藏，需显式开启） |
| 微信支付 | `WX_PAY_*` |
| 语音能力 | `API_KEY_FISH_AUDIO`、`MINIMAX_API_KEY`、`MINIMAX_TTS_MODEL` 等 |
| 模型 Key | `API_KEY_*`（如 `API_KEY_DEEPSEEK`、`API_KEY_OPENAI`、`API_KEY_MODELMAK` 等） |

> 密钥统一由 `custom/env.js` 从环境变量读取；生产部署请轮换默认值并妥善保管 `.env`。

---

## 开发与校验

```bash
# 契约（对象 / 版本 / 示例 / 动作清单）
npm run check:app-assistant-contract

# 动作层：临时 mongod，覆盖工具生命周期、作品修订 / 分叉 / 恢复、
# Run、确认 token、幂等并发、scope 兼容与 v1 schema 校验
npm run check:app-assistant-actions

# 工作台：jsdom + mock fetch，覆盖首页、工具 / 作品列表分页、确认流程、预览与 API Key
npm run check:workspace-ui

# 首页公开目录
npm run check:home-catalog

# 前三个的组合（不含首页目录）
npm run check:app-assistant

# AI 技能自检
python3 -m unittest discover -s .dsh/skills/transweb-ai/tests -v
```

- 修改静态资源后如要让已安装的本机服务生效，可运行 `npm run sync:service`（等价于 `bash scripts/syncServiceSource.sh`）。它只更新本机已安装的服务，**不等于线上已发布**；线上还要走对应发布链路并回读验证。
- 修改 `static/index.js` 中拼接的模块后要执行 `npx gulp transweb` 重建；新增 `static/` 资源引用时请按现有约定更新 `?v=...` 版本号。
- 更多约定与常见坑见 [AGENTS.md](AGENTS.md)；`docs/` 下的文档是历史背景，与 AGENTS.md 冲突时以 AGENTS.md 为准。

---

## 当前边界与兼容

- **旧页面仍可访问。** Agent 广场、Skill 广场、工作流等旧页面和历史链接保留兼容入口，避免外部链接 404；但它们不再是首页一级导航，也不再是 v1 的一级领域对象，新流程统一使用工具 / 作品语义。
- **`operations.get` 尚未实现。** 当前没有异步 `Operation`，不会返回 `202`；所有已接通动作同步完成，`tools.run` / 工具定义生成可能耗时较长。调试过程可用 `X-AppAssistant-Stream: 1` 的 SSE 观察。
- **写事务不是跨集合强事务。** 工具版本、指针与生成记录写入不在单个 MongoDB 事务里，失败时会尽量清理已写入内容，但不保证强原子性。
- **列表可调用性过滤发生在读取当前页之后。** 大量不可调用工具时可能返回不足一页，继续用游标读取即可。
- **新提示词型工具没有旧 `skill.html` document。** `tools.createDraft` 生成的新工具在旧页面打开时只能进入生成器页；旧工具 / skillCreator 生成的工具才有完整 document 页面。
- **首页数据以线上为准。** 本机数据库与生产数据库的公开工具集可能不同，页面上的工具数量应从线上公开目录读取，不要在代码里写死。

---

## 相关文档

- [应用助手 v1：对象与版本规范](contracts/app-assistant/README.md)
- [应用助手 v1：AI 动作接口](contracts/app-assistant/ai-action-contract.md)
- [应用助手 v1：动作层实现状态与边界](contracts/app-assistant/IMPLEMENTATION.md)
- [领域模型 JSON Schema](contracts/app-assistant/v1/domain.schema.json)
- [动作请求 JSON Schema](contracts/app-assistant/v1/actions.schema.json)
- [项目协作规则（AGENTS.md，当前权威源）](AGENTS.md)
- [环境变量样例](.env.example)
- [安全说明](SECURITY.md)

---

## License

[ISC](LICENSE)
