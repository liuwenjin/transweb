# Chrome 截图 / 代码改动验证工具（本机实测可用）

## 结论（2026-12-04 实测）

- `static/.test/` 里的 25 个目录是 **Chrome user-data-dir（浏览器 profile）**，不是 Chrome 扩展；
  只有 Chrome 自带组件（`nmmhkkegccagdldgiimedpiccmgmieda` = 网上应用店支付），没有业务插件。
- 这些 profile 是本地零散测试残留（History 指向 `http://127.0.0.1:8765/oa-demo/...`），
  **没有 transweb.cn 登录态**（Cookies 表 0 行），不能直接用于「已登录页面」的截图。
- Chrome 158 可以直接用这些 profile 启动；`SingletonLock` 是上次异常退出留下的死锁，
  Chrome 会自行清理，不影响启动。
- 仓库没有 puppeteer / playwright；自动化走原生 CDP，`ws` 已在 `node_modules` 中，
  `tmp/cdp-*.js` 可直接复用。
- 本机环境需要 `--no-sandbox`，否则浏览器在导航时崩溃（报 `sandbox initialization failed`）。

## 一键用法

```bash
cd <repo>

# 1) 起静态服务（把 static/ 映射到 8123）
node scripts/chrome-verify/serve.js &

# 2) 启动 headless Chrome（profile 可换成 static/.test/.chrome-* 中任意一个）
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --no-sandbox --disable-setuid-sandbox --disable-gpu --disable-dev-shm-usage \
  --remote-debugging-port=9223 \
  --user-data-dir="$PWD/static/.test/.chrome-member-supply" \
  --hide-scrollbars --window-size=1440,900 about:blank &

# 3) 截图 + 断言：node shot.js <url> <out.png> [w] [h] [scale] [mobile 0|1] [evalFile] [waitMs]
node scripts/chrome-verify/shot.js "http://127.0.0.1:8123/index.html" tmp/chrome-verify/index-390.png 390 844 2 1 "" 3000

# 4) 带断言（evalFile 内 return 的对象会打印为 EVAL_RESULT）
node scripts/chrome-verify/shot.js "http://127.0.0.1:8123/index.html" tmp/chrome-verify/index-1440.png 1440 900 1 0 scripts/chrome-verify/probe-desktop.js
```

## 实测结果

| 检查 | 结果 |
| --- | --- |
| 390×844 @2x 首页截图 | 正常，780×1688 PNG，字体/样式完整 |
| 1440×900 首页截图 | 正常 |
| 桌面页眉 72px、语言键 40×40、`.hero-cta` 52px、`#loginMenuItem` 40px | 与 AGENTS.md 规格一致 |
| agentHub.html 390 宽 | 正常渲染（无后端 → 列表为空） |
| 生产 https://transweb.cn/ | 可加载；profile 未登录 |
| 注入 `html:root body.hara .header{height:99px}` | computed height 72→99，styleRules 1253→1254 |
| 截图像素 diff（改前/改后） | 差异 17.77%，变化带从 y=71 开始，符合预期 |
| 修改磁盘上的 HTML/CSS 后重载 | `#box` 高度 40→80，改动被真实拾取 |

## 坑

1. **必须加 `--no-sandbox`**（本机 DSH 沙箱下否则崩）。
2. **窄视口会触发画布缩放**：`WebTool.adjustStyle` 给 `body` 加 `transform: scale()`，
   320px 时 scale≈0.607，`getBoundingClientRect()` 拿到的是缩放后像素（页眉显示 34px）。
   断言用 `getComputedStyle(el).height`，或按 `body` 的 scale 换算。
3. **没有后端**：`fetch` 接口 404，控制台会有 `❌ 请求失败: 404`，不影响布局截图；
   依赖登录态的组件（用户浮窗、历史记录）无法在没有服务端/登录态时验证。
4. 想验证已登录页面：先 headful 打开一次 `--user-data-dir=static/.test/.chrome-xxx` 手工登录，
   登录态会留在该 profile，再 headless 复用；或者起本地服务端（需 mongo 等依赖）。
5. 每个 profile 只给一个 Chrome 实例用，并发会抢 `SingletonLock`。
