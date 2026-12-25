(function () {
  "use strict";

  // 首页工具目录的归属约束：只展示 appAgent=4140329349 且 appName=appGenerator 的公开工具。
  var TOOL_SCOPE_AGENT = "4140329349";
  var TOOL_SCOPE_APP_NAME = "appGenerator";

  /* ------------------------------------------------------------------------
     1. 文案
     首页只读公开工具目录；作品橱窗只展示 /home-showcase.json 中的人工精选。
     ------------------------------------------------------------------------ */
  var I18N = {
    zh: {
      "seo.title": "TransWeb 应用助手｜找工具，做作品",
      "seo.description": "TransWeb 应用助手汇集公开的 AI 创作工具，数学微课、3D创意作品、节日贺卡、2D/3D 小游戏、演示与图表都有。按用途找工具，选一个开始做，也可以看看编辑挑出的作品样例。",
      "skip.link": "跳到主要内容",
      "logo.sub": "AI 工具与作品",
      "nav.aria": "主导航",
      "nav.home": "首页",
      "nav.workspace": "工作台",
      "nav.tools": "工具",
      "nav.works": "作品",
      "nav.connect": "连接 AI",
      "nav.catalogTools": "工具目录",
      "nav.catalogWorks": "作品橱窗",
      "subnav.aria": "页面目录",
      "subnav.start": "开始做",
      "subnav.flow": "怎么用",
      "subnav.faq": "常见疑问",
      "subnav.workspace": "进入我的工作台",
      "hero.eyebrow": "TRANSWEB · 公开工具目录",
      "hero.title.1": "想做内容，",
      "hero.title.2": "从一个",
      "hero.title.3": "工具",
      "hero.title.4": "开始。",
      "hero.sub": "数学微课、3D创意作品、节日贺卡、2D/3D 小游戏、演示图表，都有现成的工具可用。选一个，写清要求，就能做出作品。",
      "hero.cta": "打开我的工作台",
      "hero.secondary": "按想做的事找",
      "ledger.aria": "公开工具目录概览",
      "ledger.kicker": "PUBLIC TOOLBOX / 公开工具",
      "ledger.status": "开放浏览",
      "ledger.tools": "公开工具",
      "ledger.categories": "用途分类",
      "ledger.note": "公开的工具都会列在这里。挑一个，直接用。",
      "search.label": "搜索工具",
      "search.placeholder.tools": "搜索工具或用途：数学微课、3D创意作品、节日贺卡、2D/3D 小游戏…",
      "search.submit": "搜索",
      "search.tip": "搜工具名、用途、分类或标签",
      "search.quickAria": "试试这些搜索",
      "search.quickLabel": "试试：",
      "search.quick.math": "数学微课",
      "search.quick.3d": "3D创意作品",
      "search.quick.card": "节日贺卡",
      "search.quick.game": "2D/3D 小游戏",
      "search.quick.slides": "演示文稿",
      "search.applied": "当前：{value}",
      "search.category": "分类「{value}」",
      "common.all": "全部",
      "common.updated": "更新于 {date}",
      "intents.eyebrow": "01 / START HERE · 想做什么",
      "intents.title": "按想做的事找工具。",
      "intents.desc": "不知道工具叫什么也没关系。下面按常见的几类事分组，点进去就能看到能做的工具。",
      "intents.math.title": "做数学微课",
      "intents.math.desc": "输入一个知识点，生成两分钟动画微课。",
      "intents.visual.title": "做 3D、贺卡与海报",
      "intents.visual.desc": "做一张会动的贺卡、一张海报，或者一件 3D 礼物。",
      "intents.presentation.title": "做演示与图表",
      "intents.presentation.desc": "把大纲做成演示，把文字里的数据画成图表。",
      "intents.toolCount": "{n} 个工具",
      "families.eyebrow": "02 / TOOL FAMILIES · 同类工具",
      "families.title": "同类工具，放在一起挑。",
      "families.desc": "做同一件事，常常不止一个工具可用。这里是常用的几组，完整清单在下面的工具目录里。",
      "families.mathLessons.title": "数学微课动画",
      "families.mathLessons.desc": "高中、初中、小学的数学知识点，都能做成两分钟动画。",
      "families.gift.title": "3D 礼物",
      "families.gift.desc": "写一句想法、一个场景，或者想送的人，做一件 3D 礼物。",
      "families.card.title": "圣诞动态贺卡",
      "families.card.desc": "写给指定的人，一张可以慢慢看的动态圣诞贺卡。",
      "families.leafer.title": "海报、动画与小游戏",
      "families.leafer.desc": "用一句话做海报、动画或小游戏。",
      "families.presentation.title": "演示与图表",
      "families.presentation.desc": "把大纲做成演示，把文字里的数据做成图表。",
      "families.mathVisual.title": "数形与几何",
      "families.mathVisual.desc": "拖动参数，看函数图像和几何图形怎么变。",
      "tools.eyebrow": "03 / TOOL DIRECTORY · 工具目录",
      "tools.title": "按要做的事，找工具。",
      "tools.desc": "按类别筛选，或者搜工具名和用途。打开一个工具，说清楚要做什么就能开始。",
      "tools.manage": "管理我的工具",
      "tools.filterAria": "按用途筛选工具",
      "tools.more": "显示更多工具",
      "tools.moreWithCount": "显示更多工具（还剩 {n} 个）",
      "tools.cta": "打开工具",
      "tools.openAria": "打开工具：{name}",
      "tools.summary.loading": "正在读取工具…",
      "tools.summary.all": "共 {n} 个公开工具",
      "tools.summary.filtered": "找到 {n} 个工具",
      "tools.summary.none": "没有匹配的工具",
      "tools.summary.zero": "暂时没有公开工具",
      "tools.summary.error": "工具目录读取失败",
      "tools.state.empty.title": "这里还没有公开工具",
      "tools.state.empty.desc": "把工具发布并设为公开，它就会出现在这里。",
      "tools.state.empty.btn": "去工作台创建工具",
      "tools.state.noresult.title": "没有找到匹配的工具",
      "tools.state.noresult.desc": "换个关键词或类别，或者清空筛选再看。",
      "tools.state.noresult.btn": "清空筛选",
      "tools.state.error.title": "工具目录暂时没能加载",
      "tools.state.error.desc": "可能是网络不稳，稍后再试一次。",
      "tools.state.error.btn": "重新加载",
      "toolCategory.math": "数学与学习",
      "toolCategory.visual": "海报与动画",
      "toolCategory.visual3d": "3D创意作品",
      "toolCategory.card": "节日贺卡",
      "toolCategory.game": "2D/3D 小游戏",
      "toolCategory.presentation": "演示与图表",
      "toolCategory.media": "音频、视频小工具",
      "toolCategory.efficiency": "日常小工具",
      "toolCategory.other": "其他工具",
      "tool.fallbackSummary": "打开工具，说清楚要做什么，就能生成作品。",
      "showcase.eyebrow": "04 / SHOWCASE · 作品橱窗",
      "showcase.title": "看看工具能做出什么。",
      "showcase.desc": "每个类型挑了一件作品，不是全部公开作品。点开看看，也可以找个工具做自己的。",
      "showcase.manage": "查看我的作品",
      "showcase.badge": "编辑精选",
      "showcase.open": "打开作品",
      "showcase.from": "来自 {name}",
      "showcase.openAria": "打开作品：{title}",
      "showcase.empty.title": "精选作品筹备中",
      "showcase.empty.desc": "这里只放编辑挑出的少量作品。先选个工具，做一件自己的。",
      "flow.eyebrow": "TOOL → WORK · 怎么用",
      "flow.title": "从选工具，到留下作品。",
      "flow.desc": "工具可以反复用，作品可以接着改。每次改动都会留下新版本，旧的内容不会被覆盖。",
      "flow.cta1": "进入工作台",
      "flow.cta2": "连接 AI",
      "flow.step1.title": "选一个工具",
      "flow.step1.desc": "从工具目录打开一个工具，输入问题或要用的资料，就可以运行。",
      "flow.step2.title": "得到一件作品",
      "flow.step2.desc": "每次运行都会存成一件作品。改工具不会动到以前的作品。",
      "flow.step3.title": "接着改，或者公开分享",
      "flow.step3.desc": "每次修改都会留下一个新版本。满意了，可以把工具或作品设为公开；好的作品还有机会被放进上面的作品橱窗。",
      "makers.eyebrow": "FOR TOOL MAKERS · 给做工具的人",
      "makers.title": "做了工具？也可以放到这里。",
      "makers.cta": "去工作台发布工具",
      "faq.eyebrow": "FIELD NOTES · 常见疑问",
      "faq.title": "关于工具与作品",
      "faq.desc": "几个常见问题，先说清楚工具、作品和版本。",
      "faq.q1": "工具和作品有什么区别？",
      "faq.a1": "工具可以反复用，也能接着改；作品是工具某一次运行或修改后存下来的内容。改工具不会动到以前的作品，改作品会多出一份修订。",
      "faq.q2": "不登录也能浏览吗？",
      "faq.a2": "可以。首页能浏览公开工具和编辑挑出的作品样例；运行工具、创建工具、保存作品和接着修改需要登录。",
      "faq.q3": "怎样把自己的工具放到首页？",
      "faq.a3": "把工具发布并设为公开，它就会进工具目录。精选工具和作品橱窗由编辑挑选。",
      "faq.q4": "首页的作品从哪里来？",
      "faq.a4": "作品橱窗只放编辑挑出的少量样例，不会自动收录全部公开作品；自己的作品、修订和版本都在工作台里。",
      "footer.quote": "想做的事，用工具做出来。",
      "footer.explore": "探索",
      "footer.begin": "开始做",
      "footer.tools": "工具目录",
      "footer.works": "作品橱窗",
      "footer.flow": "怎么用",
      "footer.faq": "常见疑问",
      "footer.start": "开始",
      "footer.support": "支持",
      "footer.contact": "联系我们",
      "footer.notice": "用户须知",
      "footer.company": "北京津度科技有限责任公司",
      "footer.address": "北京市海淀区建材城中路 3 号 N618",
      "footer.privacy": "隐私政策",
      "footer.terms": "服务条款",
      "footer.accessibility": "无障碍声明",
      "legal.close": "关闭",
      "legal.loading": "正在读取内容…",
      "legal.error": "内容暂时无法读取，请稍后重试。",
      "legal.privacy": "隐私政策",
      "legal.terms": "服务条款",
      "legal.notice": "用户须知",
      "legal.contact": "联系我们",
      "legal.accessibility": "无障碍声明",
      "legal.accessibilityText": "本页面使用语义化结构、可键盘操作的链接与按钮，并提供清晰的焦点样式与可缩放文字。如果你在浏览或使用中遇到障碍，欢迎写信到 support@transweb.cn，我们会尽快改进。",
      "menu.open": "打开菜单",
      "menu.close": "关闭菜单",
      "lang.switchToEn": "切换到英文",
      "lang.switchToZh": "Switch to Chinese"
    },
    en: {
      "seo.title": "TransWeb App Assistant | Find a tool, make a work",
      "seo.description": "TransWeb App Assistant brings together public AI tools for maths lessons, 3D creations, holiday cards, 2D/3D mini games, slides and charts. Browse by use, pick a tool to start, or look at a few works chosen by our editors.",
      "skip.link": "Skip to main content",
      "logo.sub": "AI tools & works",
      "nav.aria": "Main navigation",
      "nav.home": "Home",
      "nav.workspace": "Workspace",
      "nav.tools": "Tools",
      "nav.works": "Works",
      "nav.connect": "Connect AI",
      "nav.catalogTools": "Tool directory",
      "nav.catalogWorks": "Showcase",
      "subnav.aria": "On this page",
      "subnav.start": "Start here",
      "subnav.flow": "How it works",
      "subnav.faq": "FAQ",
      "subnav.workspace": "Open my workspace",
      "hero.eyebrow": "TRANSWEB · PUBLIC TOOL DIRECTORY",
      "hero.title.1": "Got something to make?",
      "hero.title.2": " Start with ",
      "hero.title.3": "a tool",
      "hero.title.4": ".",
      "hero.sub": "Maths lessons, 3D creations, holiday cards, 2D/3D mini games, slides and charts — there’s a tool for each. Pick one, say what you need, and make a work.",
      "hero.cta": "Open my workspace",
      "hero.secondary": "Browse by what you want to do",
      "ledger.aria": "Public tool directory overview",
      "ledger.kicker": "PUBLIC TOOLBOX / OPEN",
      "ledger.status": "Open to browse",
      "ledger.tools": "Public tools",
      "ledger.categories": "Use categories",
      "ledger.note": "Every public tool is listed here. Pick one and start.",
      "search.label": "Search tools",
      "search.placeholder.tools": "Search tools or uses: maths, 3D creations, holiday cards, mini games…",
      "search.submit": "Search",
      "search.tip": "Search tool names, uses, categories and tags",
      "search.quickAria": "Try these searches",
      "search.quickLabel": "Try:",
      "search.quick.math": "Maths lessons",
      "search.quick.3d": "3D creations",
      "search.quick.card": "Holiday cards",
      "search.quick.game": "2D/3D mini games",
      "search.quick.slides": "Slides",
      "search.applied": "Now showing: {value}",
      "search.category": "category “{value}”",
      "common.all": "All",
      "common.updated": "Updated {date}",
      "intents.eyebrow": "01 / START HERE · WHAT DO YOU WANT TO DO?",
      "intents.title": "Find a tool by what you want to do.",
      "intents.desc": "No need to know the tool’s name. The common tasks are grouped below — open one to see the tools that can do it.",
      "intents.math.title": "Make a maths micro-lesson",
      "intents.math.desc": "Enter a topic and get a two-minute animated lesson.",
      "intents.visual.title": "Make 3D, cards and posters",
      "intents.visual.desc": "Make an animated card, a poster or a 3D gift.",
      "intents.presentation.title": "Make slides and charts",
      "intents.presentation.desc": "Turn an outline into slides, or text into charts.",
      "intents.toolCount": "{n} tools",
      "families.eyebrow": "02 / TOOL FAMILIES · SIMILAR TOOLS",
      "families.title": "Similar tools, side by side.",
      "families.desc": "There is often more than one tool for the same job. Here are a few common groups; the full list is below.",
      "families.mathLessons.title": "Maths micro-lesson animations",
      "families.mathLessons.desc": "High school, middle school and primary topics, made into two-minute animations.",
      "families.gift.title": "3D gifts",
      "families.gift.desc": "Give a line, a scene or a person, and get a 3D gift back.",
      "families.card.title": "Animated Christmas cards",
      "families.card.desc": "An animated Christmas card for someone to read slowly.",
      "families.leafer.title": "Posters, animations and games",
      "families.leafer.desc": "Make a poster, an animation or a small game from one line.",
      "families.presentation.title": "Slides and charts",
      "families.presentation.desc": "Turn an outline into slides, or text into charts.",
      "families.mathVisual.title": "Numbers in motion",
      "families.mathVisual.desc": "Move the parameters and watch functions and shapes change.",
      "tools.eyebrow": "03 / TOOL DIRECTORY · ALL TOOLS",
      "tools.title": "Find a tool by what you need to do.",
      "tools.desc": "Filter by category, or search by name and use. Open a tool, say what you need, and start.",
      "tools.manage": "Manage my tools",
      "tools.filterAria": "Filter tools by use",
      "tools.more": "Show more tools",
      "tools.moreWithCount": "Show more tools ({n} remaining)",
      "tools.cta": "Open tool",
      "tools.openAria": "Open tool: {name}",
      "tools.summary.loading": "Loading tools…",
      "tools.summary.all": "{n} public tools",
      "tools.summary.filtered": "{n} tools found",
      "tools.summary.none": "No matching tools",
      "tools.summary.zero": "No public tools yet",
      "tools.summary.error": "Could not load the tool directory",
      "tools.state.empty.title": "No public tools yet",
      "tools.state.empty.desc": "Publish a tool and set it to public, and it will show up here.",
      "tools.state.empty.btn": "Create a tool in Workspace",
      "tools.state.noresult.title": "No matching tools",
      "tools.state.noresult.desc": "Try another keyword or category, or clear the filter and look again.",
      "tools.state.noresult.btn": "Clear filters",
      "tools.state.error.title": "The tool directory could not load",
      "tools.state.error.desc": "The network may be having a moment. Try again shortly.",
      "tools.state.error.btn": "Try again",
      "toolCategory.math": "Maths & learning",
      "toolCategory.visual": "Posters & animation",
      "toolCategory.visual3d": "3D creations",
      "toolCategory.card": "Holiday cards",
      "toolCategory.game": "2D/3D mini games",
      "toolCategory.presentation": "Slides & charts",
      "toolCategory.media": "Audio, video & small tools",
      "toolCategory.efficiency": "Everyday tools",
      "toolCategory.other": "Other tools",
      "tool.fallbackSummary": "Open the tool and say what you need to get a work.",
      "showcase.eyebrow": "04 / SHOWCASE · SELECTED WORKS",
      "showcase.title": "See what the tools can make.",
      "showcase.desc": "One work for each type, picked by our editors — not every public work. Open one, or find a tool and make your own.",
      "showcase.manage": "View my works",
      "showcase.badge": "Editor’s pick",
      "showcase.open": "Open work",
      "showcase.from": "Made with {name}",
      "showcase.openAria": "Open work: {title}",
      "showcase.empty.title": "Selected works coming soon",
      "showcase.empty.desc": "Only a small selection of editor-picked works appears here. Start with a tool above and make your first piece.",
      "flow.eyebrow": "TOOL → WORK · HOW IT WORKS",
      "flow.title": "From picking a tool to keeping a work.",
      "flow.desc": "Tools are reusable, and works can be edited again. Every edit leaves a new version, so older content stays put.",
      "flow.cta1": "Open Workspace",
      "flow.cta2": "Connect AI",
      "flow.step1.title": "Pick a tool",
      "flow.step1.desc": "Open a tool from the directory, enter your question or material, and run it.",
      "flow.step2.title": "Get a work",
      "flow.step2.desc": "Every run is saved as its own work. Editing a tool never changes earlier works.",
      "flow.step3.title": "Keep editing, or share it",
      "flow.step3.desc": "Every edit creates a new version. When it is ready, make the tool or work public; good works may also be added to the showcase above.",
      "makers.eyebrow": "FOR TOOL MAKERS · MADE A TOOL?",
      "makers.title": "Made a tool? You can list it here too.",
      "makers.cta": "Publish a tool in Workspace",
      "faq.eyebrow": "FIELD NOTES · FAQ",
      "faq.title": "About tools and works",
      "faq.desc": "A few common questions about tools, works and versions.",
      "faq.q1": "What is the difference between a tool and a work?",
      "faq.a1": "A tool can be run again and again, and edited when needed. A work is what one run or edit of a tool saves. Editing a tool does not touch earlier works; editing a work adds a new revision.",
      "faq.q2": "Can I browse without signing in?",
      "faq.a2": "Yes. You can browse public tools and editor-picked works on the home page. Running a tool, creating a tool, saving a work and editing it further require signing in.",
      "faq.q3": "How do I put my tool on the homepage?",
      "faq.a3": "Publish a tool and set it to public to list it in the tool directory. Featured tools and the works showcase are chosen by editors.",
      "faq.q4": "Where do the works in the showcase come from?",
      "faq.a4": "The works showcase only holds a small set of editor-picked samples; it does not automatically include every public work. All your own works, revisions and versions live in Workspace.",
      "footer.quote": "Make what you want with a tool.",
      "footer.explore": "Explore",
      "footer.begin": "Start here",
      "footer.tools": "Tool directory",
      "footer.works": "Works showcase",
      "footer.flow": "How it works",
      "footer.faq": "FAQ",
      "footer.start": "Start",
      "footer.support": "Support",
      "footer.contact": "Contact us",
      "footer.notice": "User notice",
      "footer.company": "Beijing Jindu Technology Co., Ltd.",
      "footer.address": "N618, 3 Jiancaicheng Middle Road, Haidian District, Beijing",
      "footer.privacy": "Privacy",
      "footer.terms": "Terms",
      "footer.accessibility": "Accessibility",
      "legal.close": "Close",
      "legal.loading": "Loading…",
      "legal.error": "This content could not be loaded. Please try again later.",
      "legal.privacy": "Privacy policy",
      "legal.terms": "Terms of service",
      "legal.notice": "User notice",
      "legal.contact": "Contact us",
      "legal.accessibility": "Accessibility",
      "legal.accessibilityText": "This page uses semantic structure, keyboard-operable links and buttons, visible focus styles and scalable text. If you run into an obstacle while browsing or using it, email support@transweb.cn and we will work on it.",
      "menu.open": "Open menu",
      "menu.close": "Close menu",
      "lang.switchToEn": "Switch to English",
      "lang.switchToZh": "Switch to Chinese"
    }
  };

  var CATEGORY_DEFS = [
    { id: "math", icon: "hm-g-data" },
    { id: "visual3d", icon: "hm-g-image" },
    { id: "card", icon: "hm-g-image" },
    { id: "game", icon: "hm-g-mixed" },
    { id: "visual", icon: "hm-g-image" },
    { id: "presentation", icon: "hm-g-slides" },
    { id: "media", icon: "hm-g-video" },
    { id: "efficiency", icon: "hm-g-mixed" },
    { id: "other", icon: "hm-g-mixed" }
  ];

// 2026-12-23 用 transweb-ai tools.search 拉取的公开工具，逐个归入首页类目；
// 2026-12-24 追加商业模式画布内容生成器（3ef825faa140d75059bbe2b27f594d7c）。
// 工具改名或换 id 后走下面的名称规则兜底。
var TOOL_CATEGORY_BY_ID = {
  // math
  "ebbb050b9c86276c4f824e00e0709617": "math",
  "7ccab230b80a47604331c8742588aea4": "math",
  "bf08e5caf7f3ad4d41dc9eaf97b3387e": "math",
  "b51aceeeae68e12582b645fbf748d5fb": "math",
  "28e55cff1a46d1d7cf66c4aa6a898460": "math",
  "25a31ccc9b05b55c2763fcfed2cff0c2": "math",
  "bd7e9c63c1b7fee957f93e64abf34182": "math",
  "aa9fc8e14fde5bdc32ee6b9ac3db9d60": "math",
  "fe696e6723dfdd7e2a3774873dcd231a": "math",
  "87b7549e0e3baae0f772b1a8aff0cdc0": "math",
  "e31f458f99a943c540ea38168225beab": "math",
  "96beed164dcd459a601454469335a552": "math",
  "0fd3548a73cacc462cd0a5653954cefb": "math",
  "3c3f95ed7f42a71d12b8461988fbb97e": "math",
  "ad7b40b947a39336d3d125132e188ab4": "math",
  "d74ee259b94480e4b01f09273c390cfc": "math",
  "c90c680c74a6334d15e4c300172de62c": "math",
  "ae0c768166d33bd430169196ac80b924": "math",
  "9acf21cfb25cfaa891b2a06c3a6ffdb3": "math",
  "7af1aee05f99240a40de6c138125011b": "math",
  "498bafd818b371b547ac615025d09830": "math",
  "d2a68791cd8e402cec6507724c6f5dfb": "math",
  // visual3d
  "8263b859440381d97c64bb2e295734dd": "visual3d",
  "f41d77d0148b617266bb80662f78c216": "visual3d",
  "83cdc4b78a49d0b4e53cc9990f300b22": "visual3d",
  // card
  "2dc843f844366f6f33959e0949a05548": "card",
  // game
  "ac531ed5783afaa1bd0590a357539e5d": "game",
  "2eda83b7d58021d94160d28f87291316": "game",
  // visual
  "c19fca2dd60e295a12948cd241fb5b23": "visual",
  "1bb714f792cb885ffbfd3611e8b69dc3": "visual",
  "868226226e8bbc786bf25d3b17c39e8a": "visual",
  // presentation
  "76f7de9504bad022a8978e9fe084df0f": "presentation",
  "ec2bdd5d40cfaab61884c5edb170aeb9": "presentation",
  "b722eee71dc0d03a00127deac3d7882e": "presentation",
  "3ef825faa140d75059bbe2b27f594d7c": "presentation",
  // media
  "9c3954b7481e7b0c5cb603b8f61435f0": "media",
  "3703e635341587de5bdafa6c5b8a7532": "media",
  "c282fd07e588e03955042fc9c21d373f": "media",
  "ece0413e14662061e8ad13b468076248": "media",
  // efficiency
  "e6b5e7df9f1bc0cfaa542c42ef88277e": "efficiency",
  "d4b2b9af1eda856a4531e2dbb525801b": "efficiency",
  "26997690bbd68205d8d8574e2491f318": "efficiency",
  "b531c294751d36822107ab72094ada15": "efficiency",
  "608dd101c47c09e70e0837a902c77563": "efficiency",
};

  /* 工具标题和用途在真实环境里缺少稳定的 tags / outputKind：已确认的 43 个工具按上面的 id 表归类，未知新工具按标题与已知用途兜底。 */
  var FAMILY_DEFS = [
    {
      key: "mathLessons",
      names: ["高中数学两分钟微课动画", "初中数学两分钟微课动画", "小学数学两分钟微课动画"]
    },
    { key: "gift", names: ["3D 灵感礼物工坊"] },
    { key: "card", names: ["圣诞动态贺卡生成器"] },
    {
      key: "leafer",
      names: ["LeaferJS 海报生成器", "LeaferJS 动画生成器", "LeaferJS 游戏生成器"]
    },
    {
      key: "presentation",
      names: ["演示文稿", "文本转图表助理", "商业模式画布", "商业模式画布内容生成器"],
      ids: ["3ef825faa140d75059bbe2b27f594d7c"]
    },
    {
      key: "mathVisual",
      names: ["数形实验台", "动态几何交互助理", "二次函数胖瘦变化演示"]
    }
  ];

  var INTENT_DEFS = [
    {
      key: "math",
      tone: "math",
      names: ["高中数学两分钟微课动画", "初中数学两分钟微课动画", "小学数学两分钟微课动画"]
    },
    {
      key: "visual",
      tone: "visual",
      names: ["3D 灵感礼物工坊", "圣诞动态贺卡生成器", "LeaferJS 海报生成器"]
    },
    {
      key: "presentation",
      tone: "presentation",
      names: ["演示文稿", "文本转图表助理", "商业模式画布", "商业模式画布内容生成器"],
      ids: ["3ef825faa140d75059bbe2b27f594d7c"]
    }
  ];

  /* 首页卡片上可人工校对的重点工具文案；其余工具从原始摘要安全降级。 */
  var TOOL_COPY = {
    "高中数学两分钟微课动画": { zh: "输入一个高中数学知识点，做成两分钟微课动画。", en: "Enter a high-school maths topic and get a two-minute animated lesson." },
    "初中数学两分钟微课动画": { zh: "输入一个初中数学知识点，做成两分钟微课动画。", en: "Enter a middle-school maths topic and get a two-minute animated lesson." },
    "小学数学两分钟微课动画": { zh: "输入一个小学数学知识点，做成两分钟微课动画。", en: "Enter a primary-school maths topic and get a two-minute animated lesson." },
    "3D 灵感礼物工坊": { zh: "写一句想法、一个场景或想送的人，做一件 3:4 竖版 3D 礼物。", en: "Give a line, a scene or a person, and get a 3:4 portrait 3D gift." },
    "圣诞动态贺卡生成器": { zh: "写给指定的人，一张可以慢慢看的动态圣诞贺卡。", en: "An animated Christmas card for someone specific, made to be read slowly." },
    "LeaferJS 海报生成器": { zh: "给一个主题，做一张可以直接分享的海报。", en: "Give a topic and get a shareable poster." },
    "LeaferJS 动画生成器": { zh: "写一句话，做成一段能播放的 LeaferJS 动画。", en: "Write a line and get a playable LeaferJS animation." },
    "LeaferJS 游戏生成器": { zh: "写一个小玩法，做成能直接玩的 LeaferJS 游戏。", en: "Describe a small game and get something you can play right away." },
    "3D 动画网页": { zh: "写一句想法，做成可以交互的 3D 动画网页。", en: "Take a line and make an interactive 3D animation page." },
    "3D 模型交互网页": { zh: "做一个可以查看、旋转的 3D 模型网页。", en: "Make a 3D model page you can inspect and rotate." },
    "演示文稿": { zh: "把大纲做成结构清楚的演示文稿。", en: "Turn an outline into a clear slide deck." },
    "文本转图表助理": { zh: "把文字里的数据和关系画成图表。", en: "Turn the data and relationships in a text into charts." },
    "商业模式画布": { zh: "把产品想法整理成一页商业模式画布。", en: "Shape a product idea into a one-page business model canvas." },
    "商业模式画布内容生成器": { zh: "把产品想法整理成一页商业模式画布。", en: "Shape a product idea into a one-page business model canvas." },
    "数形实验台": { zh: "拖动图形，看看数和形之间怎么对应。", en: "Drag the figure and see how numbers and shapes relate." },
    "动态几何交互助理": { zh: "拖动图形，看几何关系怎么变。", en: "Drag a figure and watch the geometry change." },
    "二次函数胖瘦变化演示": { zh: "调一调参数，看二次函数图像怎么变胖变瘦。", en: "Change the parameters and watch a quadratic graph widen or narrow." },
    "今天吃什么": { zh: "不知道吃什么？让它替你选一顿。", en: "Not sure what to eat? Let it choose for you." },
    "国际象棋": { zh: "打开一局可以玩的国际象棋。", en: "Open a playable game of chess." },
    "海报文案生成器": { zh: "为海报写一句更抓人的文案。", en: "Write a sharper line of copy for a poster." }
  };

  var state = {
    lang: "zh",
    tools: [],
    total: 0,
    loading: true,
    error: false,
    query: "",
    inputDraft: "",
    category: "",
    visibleCount: 12,
    showcase: [],
    showcaseLoaded: false,
    menuOpen: false,
    legalRequestId: 0
  };

  var elements = {};

  function byId(id) {
    return document.getElementById(id);
  }

  function qsa(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function icon(id) {
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "hm-icon");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var use = document.createElementNS(NS, "use");
    use.setAttribute("href", "#" + id);
    svg.appendChild(use);
    return svg;
  }

  function t(key, vars) {
    var lang = state.lang === "en" ? "en" : "zh";
    var text =
      (I18N[lang] && I18N[lang][key] !== undefined && I18N[lang][key]) ||
      I18N.zh[key] ||
      key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        text = text.split("{" + name + "}").join(String(vars[name]));
      });
    }
    return text;
  }

  function formatNumber(value) {
    var number = Number(value) || 0;
    try {
      return new Intl.NumberFormat(state.lang === "en" ? "en-US" : "zh-CN").format(number);
    } catch (error) {
      return String(number);
    }
  }

  function formatDate(value) {
    if (!value) return "";
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(state.lang === "en" ? "en-US" : "zh-CN", {
        year: "numeric",
        month: "short",
        day: "numeric"
      }).format(date);
    } catch (error) {
      return String(value).slice(0, 10);
    }
  }

  function clipText(value, max) {
    var chars = Array.from(String(value || "").trim());
    if (chars.length <= max) return chars.join("");
    return chars.slice(0, Math.max(1, max - 1)).join("") + "…";
  }

  function toolUrl(tool) {
    return tool && tool.id
      ? "/skill.html?id=" + encodeURIComponent(tool.id) + "&solo=true"
      : "/workspace.html#tools";
  }

  function pickLocalized(value) {
    if (!value) return "";
    if (typeof value === "string") return value;
    return value[state.lang] || value.zh || value.en || "";
  }

  /* ------------------------------------------------------------------------
     2. 工具分类与查询
     ------------------------------------------------------------------------ */

  function toolCategoryId(tool) {
    var id = String((tool && tool.id) || "");
    if (TOOL_CATEGORY_BY_ID[id]) return TOOL_CATEGORY_BY_ID[id];
    var name = String((tool && tool.name) || "");
    if (/贺卡/.test(name)) return "card";
    if (/游戏|国际象棋/.test(name)) return "game";
    if (/3D|模型|灵感礼物/.test(name)) return "visual3d";
    if (/数学|函数|抛物线|方程|三角|概率|摩擦力|等式|几何|数形|数列|分数|乘法|勾股|小数|变量、关系|转盘|抽球|文具|七年级|一年级数学|Python|荣格/.test(name)) return "math";
    if (/Leafer|海报|动画/.test(name)) return "visual";
    if (/演示|图表|商业|幻灯片/.test(name)) return "presentation";
    if (/音频|视频|Mtv|文本输入/.test(name)) return "media";
    if (/今天吃什么|定时器|健身计划|TodoList/.test(name)) return "efficiency";
    return "other";
  }

  function categoryDef(id) {
    for (var i = 0; i < CATEGORY_DEFS.length; i += 1) {
      if (CATEGORY_DEFS[i].id === id) return CATEGORY_DEFS[i];
    }
    return CATEGORY_DEFS[CATEGORY_DEFS.length - 1];
  }

  function categoryLabel(id) {
    return t("toolCategory." + (categoryDef(id).id));
  }

  function categoryCounts() {
    var counts = {};
    state.tools.forEach(function (tool) {
      var id = toolCategoryId(tool);
      counts[id] = (counts[id] || 0) + 1;
    });
    return counts;
  }

  function categoriesPresent() {
    var counts = categoryCounts();
    return CATEGORY_DEFS.filter(function (def) {
      return counts[def.id] > 0;
    }).map(function (def) {
      return { id: def.id, count: counts[def.id] };
    });
  }

  function cleanTags(tool) {
    var list = Array.isArray(tool && tool.tags) ? tool.tags : [];
    return list.filter(function (tag) {
      if (typeof tag !== "string") return false;
      tag = tag.trim();
      return tag && tag !== "[]" && tag !== "未定义" && !/^\[.*\]$/.test(tag);
    }).slice(0, 4);
  }

  function safeSummary(tool) {
    var curated = TOOL_COPY[tool && tool.name];
    if (curated) return curated[state.lang] || curated.zh;
    var name = String((tool && tool.name) || "");
    var raw = String((tool && tool.summary) || "").trim();
    if (!raw || raw === name) return t("tool.fallbackSummary");
    if (/用户.{0,8}(需求|要求)|用户表面|提示词|系统提示|最终交付|结构严谨|请扮演|语言模型|You are|prompt/i.test(raw)) {
      return t("tool.fallbackSummary");
    }
    return clipText(raw, 120);
  }

  function tokenizeQuery(query) {
    var tokens = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
    var output = [];
    tokens.forEach(function (token) {
      var pieces = token.match(/[a-z0-9]+|[\u4e00-\u9fff]+/g) || [];
      pieces.forEach(function (piece) {
        if (piece.length <= 2) output.push(piece);
        else output.push(piece); // keep the phrase; word match is checked inside matchPiece
      });
    });
    return output;
  }

  function matchPiece(haystack, piece) {
    if (haystack.indexOf(piece) !== -1) return true;
    if (!/[\u4e00-\u9fff]{3,}/.test(piece)) return false;
    var bigrams = [];
    for (var i = 0; i < piece.length - 1; i += 1) bigrams.push(piece.slice(i, i + 2));
    var hits = bigrams.filter(function (bg) {
      return haystack.indexOf(bg) !== -1;
    }).length;
    return hits >= Math.max(1, Math.ceil(bigrams.length * 0.6));
  }

  function haystackForTool(tool) {
    var id = toolCategoryId(tool);
    return [
      tool && tool.name,
      tool && tool.summary,
      cleanTags(tool).join(" "),
      categoryLabel(id),
      toolCategoryId(tool)
    ].join(" ").toLowerCase();
  }

  function queryMatchesTool(tool, tokens) {
    if (!tokens.length) return true;
    var hay = haystackForTool(tool);
    return tokens.every(function (token) {
      return matchPiece(hay, token);
    });
  }

  function filteredTools() {
    var tokens = tokenizeQuery(state.query);
    var base = state.tools.filter(function (tool) {
      return !state.category || toolCategoryId(tool) === state.category;
    });
    var all = base.filter(function (tool) {
      return queryMatchesTool(tool, tokens);
    });
    if (all.length || !tokens.length) return all;
    // 允许“3D 创意”这类跨词查询退化为任一命中，避免早期工具搜索太脆。
    return base.filter(function (tool) {
      var hay = haystackForTool(tool);
      return tokens.some(function (token) {
        return matchPiece(hay, token);
      });
    });
  }

  function nameMap() {
    var map = Object.create(null);
    state.tools.forEach(function (tool) {
      if (tool && tool.name) map[tool.name] = tool;
    });
    return map;
  }

  function idMap() {
    var map = Object.create(null);
    state.tools.forEach(function (tool) {
      if (tool && tool.id) map[String(tool.id)] = tool;
    });
    return map;
  }

  // 「做演示与图表」意图卡与工具家族既支持名称也支持稳定 ID 收录：
  // 工具改名后仍能命中，避免只在分类计数里出现、却漏掉首页快捷入口。
  function defTools(def, map, byId) {
    var tools = [];
    var seen = Object.create(null);
    (def.names || []).forEach(function (name) {
      var tool = map[name];
      if (tool && !seen[String(tool.id)]) {
        seen[String(tool.id)] = true;
        tools.push(tool);
      }
    });
    (def.ids || []).forEach(function (id) {
      var tool = byId[String(id)];
      if (tool && !seen[String(tool.id)]) {
        seen[String(tool.id)] = true;
        tools.push(tool);
      }
    });
    return tools;
  }

  /* ------------------------------------------------------------------------
     3. 静态文案与 URL
     ------------------------------------------------------------------------ */

  function applyStaticLanguage() {
    document.documentElement.lang = state.lang === "en" ? "en" : "zh-CN";
    document.title = t("seo.title");
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", t("seo.description"));
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", t("seo.title"));
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute("content", t("seo.description"));
    var twTitle = document.querySelector('meta[name="twitter:title"]');
    if (twTitle) twTitle.setAttribute("content", t("seo.title"));
    var twDesc = document.querySelector('meta[name="twitter:description"]');
    if (twDesc) twDesc.setAttribute("content", t("seo.description"));

    qsa("[data-i18n]").forEach(function (node) {
      node.textContent = t(node.getAttribute("data-i18n"));
    });
    qsa("[data-i18n-aria]").forEach(function (node) {
      node.setAttribute("aria-label", t(node.getAttribute("data-i18n-aria")));
    });
    qsa("[data-i18n-placeholder]").forEach(function (node) {
      node.setAttribute("placeholder", t(node.getAttribute("data-i18n-placeholder")));
    });
    qsa("[data-i18n-title]").forEach(function (node) {
      node.setAttribute("title", t(node.getAttribute("data-i18n-title")));
    });

    if (elements.langToggle) {
      elements.langToggle.textContent = state.lang === "en" ? "中文" : "EN";
      elements.langToggle.setAttribute("aria-label", t(state.lang === "en" ? "lang.switchToZh" : "lang.switchToEn"));
    }
    if (elements.menuToggle) {
      elements.menuToggle.setAttribute("aria-label", t(state.menuOpen ? "menu.close" : "menu.open"));
    }
  }

  function readUrlState() {
    var params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (error) {
      return;
    }
    state.query = (params.get("q") || "").trim().slice(0, 80);
    state.inputDraft = state.query;
    var cat = (params.get("category") || "").trim();
    state.category = CATEGORY_DEFS.some(function (def) { return def.id === cat; }) ? cat : "";
  }

  function syncUrl() {
    var url;
    try {
      url = new URL(window.location.href);
    } catch (error) {
      return;
    }
    ["view", "tag", "kind", "q", "category"].forEach(function (key) {
      url.searchParams.delete(key);
    });
    if (state.query) url.searchParams.set("q", state.query);
    if (state.category) url.searchParams.set("category", state.category);
    if (state.lang === "en") url.searchParams.set("lang", "en");
    else url.searchParams.delete("lang");
    try {
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch (error) {}
  }

  function updateSearchApplied() {
    if (!elements.searchApplied) return;
    var parts = [];
    if (state.query) parts.push("“" + state.query + "”");
    if (state.category) {
      parts.push(t("search.category", { value: categoryLabel(state.category) }));
    }
    if (!parts.length) {
      elements.searchApplied.hidden = true;
      elements.searchApplied.textContent = "";
      return;
    }
    elements.searchApplied.hidden = false;
    elements.searchApplied.textContent = t("search.applied", { value: parts.join(" · ") });
  }

  function updateSearchInput() {
    if (!elements.searchInput) return;
    elements.searchInput.value = state.inputDraft;
  }

  function updateSearchUi() {
    if (elements.searchInput) {
      elements.searchInput.setAttribute(
        "placeholder",
        t("search.placeholder.tools")
      );
      elements.searchInput.value = state.inputDraft;
    }
    updateSearchApplied();
  }

  function scrollToTopOf(id) {
    var node = byId(id);
    if (!node) return;
    var reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (error) {}
    try {
      node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    } catch (error) {
      node.scrollIntoView();
    }
  }

  /* ------------------------------------------------------------------------
     4. 公开工具加载
     ------------------------------------------------------------------------ */

  function loadTools() {
    state.loading = true;
    state.error = false;
    renderAll();
    fetch("/appAssistant/publicCatalog?type=tools&limit=50&agent=" + encodeURIComponent(TOOL_SCOPE_AGENT) + "&appName=" + encodeURIComponent(TOOL_SCOPE_APP_NAME), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (payload) {
        if (!payload || payload.ret !== 0) {
          throw new Error((payload && payload.message) || "catalog error");
        }
        var data = payload.data || {};
        state.tools = Array.isArray(data.items) ? data.items : [];
        // overview.stats 没有 agent 维度；以受约束的返回列表为准，避免数字仍是 43。
        state.total = state.tools.length;
        state.loading = false;
        state.error = false;
        renderAll();
      })
      .catch(function () {
        state.loading = false;
        state.error = true;
        state.tools = [];
        renderAll();
      });
  }

  function loadShowcase() {
    fetch("/home-showcase.json", { credentials: "same-origin", cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (payload) {
        state.showcase = Array.isArray(payload && payload.items) ? payload.items : [];
        state.showcaseLoaded = true;
        renderShowcase();
      })
      .catch(function () {
        state.showcase = [];
        state.showcaseLoaded = true;
        renderShowcase();
      });
  }

  /* ------------------------------------------------------------------------
     5. 渲染：首屏、直达入口与工具族
     ------------------------------------------------------------------------ */

  function renderAll() {
    renderCounts();
    renderChips();
    renderTools();
    renderSummary();
    renderIntents();
    renderFamilies();
    updateSearchApplied();
  }

  function renderCounts() {
    if (!elements.toolCount) return;
    if (state.loading && !state.tools.length) {
      elements.toolCount.textContent = "—";
      if (elements.categoryCount) elements.categoryCount.textContent = "—";
      return;
    }
    elements.toolCount.textContent = state.error ? "—" : formatNumber(state.total || state.tools.length);
    var present = categoriesPresent().filter(function (item) { return item.id !== "other"; });
    if (!present.length) present = categoriesPresent();
    if (elements.categoryCount) elements.categoryCount.textContent = state.error ? "—" : String(present.length);
  }

  function updateStartLinks(hasIntents) {
    (elements.startLinks || []).forEach(function (link) {
      if (!link.hasAttribute("data-hm-start-href")) {
        link.setAttribute("data-hm-start-href", link.getAttribute("href") || "");
      }
      var original = link.getAttribute("data-hm-start-href") || "";
      // 只有存在真实直达入口时才跳 #intents；目录中没有匹配作品时落到始终存在的工具目录。
      link.setAttribute("href", hasIntents ? original : original.replace(/#intents$/, "#tools"));
    });
  }

  function renderChips() {
    if (!elements.toolsChips) return;
    elements.toolsChips.replaceChildren();
    var categories = state.loading ? [] : categoriesPresent();
    var all = make("button", "hm-chip", t("common.all"));
    all.type = "button";
    all.setAttribute("data-category", "");
    all.setAttribute("aria-pressed", state.category ? "false" : "true");
    elements.toolsChips.appendChild(all);
    categories.forEach(function (item) {
      var button = make(
        "button",
        "hm-chip",
        categoryLabel(item.id) + " " + formatNumber(item.count)
      );
      button.type = "button";
      button.setAttribute("data-category", item.id);
      button.setAttribute("aria-pressed", state.category === item.id ? "true" : "false");
      elements.toolsChips.appendChild(button);
    });
  }

  function skeletonTool() {
    var card = make("article", "hm-skeleton hm-skeleton--tool");
    for (var i = 0; i < 5; i += 1) card.appendChild(make("span", "hm-skeleton__line"));
    return card;
  }

  function renderTools() {
    var grid = elements.toolsGrid;
    if (!grid) return;
    var list = filteredTools();
    var hasFilter = !!(state.query || state.category);
    grid.setAttribute("aria-busy", state.loading ? "true" : "false");

    if (state.loading && !state.tools.length) {
      hideState();
      grid.hidden = false;
      grid.replaceChildren();
      for (var i = 0; i < 6; i += 1) grid.appendChild(skeletonTool());
      if (elements.toolsMore) elements.toolsMore.hidden = true;
      return;
    }

    if (state.error && !state.tools.length) {
      grid.hidden = true;
      grid.replaceChildren();
      showState("error");
      if (elements.toolsMore) elements.toolsMore.hidden = true;
      return;
    }

    if (!state.tools.length) {
      grid.hidden = true;
      grid.replaceChildren();
      showState("empty");
      if (elements.toolsMore) elements.toolsMore.hidden = true;
      return;
    }

    if (!list.length) {
      grid.hidden = true;
      grid.replaceChildren();
      showState("noresult");
      if (elements.toolsMore) elements.toolsMore.hidden = true;
      return;
    }

    hideState();
    grid.hidden = false;
    grid.replaceChildren();
    var visible = Math.min(list.length, Math.max(1, state.visibleCount));
    list.slice(0, visible).forEach(function (tool, index) {
      grid.appendChild(toolCard(tool, index));
    });
    if (elements.toolsMore) {
      var remaining = list.length - visible;
      var label = elements.toolsMore.querySelector("span");
      elements.toolsMore.hidden = remaining <= 0;
      if (label) {
        label.textContent = remaining > 0
          ? t("tools.moreWithCount", { n: formatNumber(remaining) })
          : t("tools.more");
      }
    }
    updateStateCopy(hasFilter, list.length);
  }

  function updateStateCopy(hasFilter, count) {
    if (hasFilter) return;
    // No-op hook reserved for future state refinements.
  }

  function showState(kind) {
    if (!elements.toolsState) return;
    elements.toolsState.hidden = false;
    elements.toolsStateMark.textContent = kind === "error" ? "!" : kind === "noresult" ? "?" : "∅";
    elements.toolsStateTitle.textContent = t("tools.state." + kind + ".title");
    elements.toolsStateDesc.textContent = t("tools.state." + kind + ".desc");
    elements.toolsStateBtn.textContent = t("tools.state." + kind + ".btn");
    state.stateKind = kind;
  }

  function hideState() {
    if (elements.toolsState) elements.toolsState.hidden = true;
    state.stateKind = "";
  }

  function renderSummary() {
    if (!elements.toolsSummary) return;
    var list = filteredTools();
    var hasFilter = !!(state.query || state.category);
    if (state.loading) {
      elements.toolsSummary.textContent = t("tools.summary.loading");
    } else if (state.error) {
      elements.toolsSummary.textContent = t("tools.summary.error");
    } else if (!state.tools.length) {
      elements.toolsSummary.textContent = t("tools.summary.zero");
    } else if (!list.length) {
      elements.toolsSummary.textContent = t("tools.summary.none");
    } else if (hasFilter) {
      elements.toolsSummary.textContent = t("tools.summary.filtered", { n: formatNumber(list.length) });
    } else {
      elements.toolsSummary.textContent = t("tools.summary.all", { n: formatNumber(state.total || state.tools.length) });
    }
  }

  function tagRow(tags) {
    var row = make("div", "hm-tags");
    tags.forEach(function (tag) {
      row.appendChild(make("span", "hm-tag", tag));
    });
    return row;
  }

  function toolCard(tool, index) {
    var card = make("article", "hm-tool-card");
    var id = toolCategoryId(tool);
    var top = make("div", "hm-tool-card__top");
    top.appendChild(make("span", "hm-index", index + 1 < 10 ? "0" + (index + 1) : String(index + 1)));
    var glyph = make("span", "hm-tool-glyph");
    glyph.setAttribute("aria-hidden", "true");
    glyph.appendChild(icon(categoryDef(id).icon));
    top.appendChild(glyph);
    card.appendChild(top);

    card.appendChild(make("div", "hm-tool-card__kind", categoryLabel(id)));
    card.appendChild(make("h3", "hm-tool-card__title", tool.name || "—"));
    card.appendChild(make("p", "hm-tool-card__summary", safeSummary(tool)));
    card.appendChild(tagRow(cleanTags(tool)));

    var foot = make("div", "hm-tool-card__foot");
    foot.appendChild(make("span", "", t("common.updated", { date: formatDate(tool.updatedAt) })));
    var cta = make("span", "hm-tool-card__cta", t("tools.cta"));
    cta.appendChild(icon("hm-i-arrow"));
    foot.appendChild(cta);
    card.appendChild(foot);

    var hit = make("a", "hm-hit");
    hit.href = toolUrl(tool);
    hit.target = "_blank";
    hit.rel = "noopener";
    hit.setAttribute("aria-label", t("tools.openAria", { name: tool.name || "" }));
    card.appendChild(hit);
    return card;
  }

  function renderIntents() {
    var host = elements.intents;
    if (!host) return;
    host.replaceChildren();
    if (!state.tools.length) {
      updateStartLinks(false);
      if (elements.intentsSection) elements.intentsSection.hidden = true;
      return;
    }
    var map = nameMap();
    var byId = idMap();
    var count = 0;
    INTENT_DEFS.forEach(function (def) {
      var tools = defTools(def, map, byId);
      if (!tools.length) return;
      count += 1;
      var card = make("article", "hm-intent-card hm-intent-card--" + def.tone);
      var top = make("div", "hm-intent-card__top");
      top.appendChild(make("span", "hm-intent-card__count", t("intents.toolCount", { n: tools.length })));
      card.appendChild(top);
      card.appendChild(make("h3", "hm-intent-card__title", t("intents." + def.key + ".title")));
      card.appendChild(make("p", "hm-intent-card__desc", t("intents." + def.key + ".desc")));
      var links = make("div", "hm-intent-card__links");
      tools.forEach(function (tool) {
        var a = make("a", "hm-intent-link");
        a.href = toolUrl(tool);
        a.target = "_blank";
        a.rel = "noopener";
        a.appendChild(make("span", "", tool.name));
        a.appendChild(icon("hm-i-arrow"));
        links.appendChild(a);
      });
      card.appendChild(links);
      host.appendChild(card);
    });
    updateStartLinks(count > 0);
    if (elements.intentsSection) elements.intentsSection.hidden = count === 0;
  }

  function familyCard(def, map, byId) {
    var tools = defTools(def, map, byId);
    if (!tools.length) return null;
    var card = make("article", "hm-family-card");
    card.appendChild(make("div", "hm-family-card__eyebrow", "TOOL FAMILY / " + String(tools.length).padStart(2, "0")));
    card.appendChild(make("h3", "hm-family-card__title", t("families." + def.key + ".title")));
    card.appendChild(make("p", "hm-family-card__desc", t("families." + def.key + ".desc")));
    var links = make("div", "hm-family-card__links");
    tools.forEach(function (tool) {
      var a = make("a", "hm-family-link");
      a.href = toolUrl(tool);
      a.target = "_blank";
      a.rel = "noopener";
      a.appendChild(make("span", "", tool.name));
      a.appendChild(icon("hm-i-arrow"));
      links.appendChild(a);
    });
    card.appendChild(links);
    return card;
  }

  function renderFamilies() {
    var host = elements.families;
    if (!host) return;
    host.replaceChildren();
    if (!state.tools.length) {
      if (elements.familiesSection) elements.familiesSection.hidden = true;
      return;
    }
    var map = nameMap();
    var byId = idMap();
    var count = 0;
    FAMILY_DEFS.forEach(function (def) {
      var card = familyCard(def, map, byId);
      if (!card) return;
      count += 1;
      host.appendChild(card);
    });
    if (elements.familiesSection) elements.familiesSection.hidden = count === 0;
  }

  /* ------------------------------------------------------------------------
     6. 人工精选作品橱窗
     ------------------------------------------------------------------------ */

  function renderShowcase() {
    var host = elements.showcaseGrid;
    var section = elements.showcaseSection;
    if (!host) return;
    host.replaceChildren();
    var items = state.showcase.filter(function (item) {
      return item && item.image && item.url && item.title;
    });
    if (!items.length) {
      if (section) section.hidden = false;
      var box = make("div", "hm-state hm-showcase-empty");
      box.appendChild(make("span", "hm-state__mark", "∅"));
      box.appendChild(make("h3", "hm-state__title", t("showcase.empty.title")));
      box.appendChild(make("p", "hm-state__desc", t("showcase.empty.desc")));
      host.appendChild(box);
      return;
    }
    items.forEach(function (item) {
      var title = pickLocalized(item.title);
      var desc = pickLocalized(item.description);
      var kind = pickLocalized(item.kind);
      var toolName = pickLocalized(item.toolName);
      var card = make("a", "hm-showcase-card");
      card.href = item.url;
      card.target = "_blank";
      card.rel = "noopener";
      card.setAttribute("aria-label", t("showcase.openAria", { title: title }));

      var media = make("div", "hm-showcase-card__media");
      var image = make("img");
      image.src = item.image;
      image.alt = title;
      image.loading = "lazy";
      image.decoding = "async";
      media.appendChild(image);
      var badge = make("span", "hm-showcase-card__badge", t("showcase.badge"));
      media.appendChild(badge);
      card.appendChild(media);

      var body = make("div", "hm-showcase-card__body");
      var top = make("div", "hm-showcase-card__top");
      top.appendChild(make("span", "hm-showcase-card__kind", kind));
      top.appendChild(make("span", "hm-showcase-card__open", t("showcase.open")));
      body.appendChild(top);
      body.appendChild(make("h3", "hm-showcase-card__title", title));
      body.appendChild(make("p", "hm-showcase-card__desc", desc));
      body.appendChild(make("p", "hm-showcase-card__meta", t("showcase.from", { name: toolName })));
      card.appendChild(body);
      host.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     7. 菜单、语言、法务与登录条
     ------------------------------------------------------------------------ */

  function setLanguage(next) {
    state.lang = next === "en" ? "en" : "zh";
    try {
      localStorage.setItem("appLang", state.lang);
    } catch (error) {}
    window.__APP_LANG__ = state.lang;
    window.lang = state.lang;

    applyStaticLanguage();
    updateSearchUi();
    renderAll();
    renderShowcase();
    syncUrl();

    try {
      window.dispatchEvent(new CustomEvent("applangchange", { detail: { lang: state.lang } }));
    } catch (error) {}
    try {
      if (window.webCpu && window.webCpu.mitt) {
        window.webCpu.mitt.emit("langChanged", state.lang);
      }
    } catch (error) {}
    updateLoginBar();
  }

  function setMenu(open) {
    state.menuOpen = !!open;
    if (elements.nav) elements.nav.classList.toggle("open", state.menuOpen);
    if (elements.header) elements.header.classList.toggle("nav-open", state.menuOpen);
    if (elements.menuToggle) {
      elements.menuToggle.classList.toggle("open", state.menuOpen);
      elements.menuToggle.setAttribute("aria-expanded", state.menuOpen ? "true" : "false");
      elements.menuToggle.setAttribute("aria-label", t(state.menuOpen ? "menu.close" : "menu.open"));
    }
  }

  function legalImageFromTag(tag) {
    var srcMatch = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (!srcMatch) return null;
    var src = srcMatch[1] || srcMatch[2] || "";
    try {
      var url = new URL(src, window.location.href);
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      src = url.href;
    } catch (error) {
      return null;
    }
    var altMatch = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    var widthMatch = /\bwidth\s*=\s*(?:"(\d+)(?:px)?"|'(\d+)(?:px)?'|(\d+))/i.exec(tag);
    var width = widthMatch ? parseInt(widthMatch[1] || widthMatch[2] || widthMatch[3], 10) : 0;
    return {
      src: src,
      alt: altMatch ? (altMatch[1] || altMatch[2] || "") : "",
      width: width > 0 ? Math.min(width, 640) : 0
    };
  }

  function renderLegalText(body, text) {
    var images = [];
    var cleaned = String(text || "")
      .replace(/^\uFEFF/, "")
      .replace(/<img\b[^>]*>/gi, function (tag) {
        var image = legalImageFromTag(tag);
        if (!image) return "";
        images.push(image);
        return "\uFFFC" + (images.length - 1) + "\uFFFC";
      })
      .replace(/^#{1,6}\s*/gm, "")
      .replace(/\*\*/g, "")
      .replace(/^\s*[-*]\s+/gm, "· ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (!cleaned) {
      body.textContent = t("legal.error");
      return;
    }
    body.textContent = "";
    var parts = cleaned.split(/\uFFFC(\d+)\uFFFC/);
    for (var index = 0; index < parts.length; index++) {
      if (index % 2 === 0) {
        if (parts[index]) body.appendChild(document.createTextNode(parts[index]));
        continue;
      }
      var image = images[Number(parts[index])];
      if (!image) continue;
      var img = document.createElement("img");
      img.className = "hm-legal-dialog__image";
      img.src = image.src;
      img.alt = image.alt;
      img.loading = "lazy";
      img.decoding = "async";
      if (image.width) img.width = image.width;
      body.appendChild(img);
    }
  }

  function openLegal(key) {
    var item = LEGAL[key];
    if (!item) return;
    var dialog = elements.legalDialog;
    var body = elements.legalBody;
    if (!dialog || !body) return;
    var requestId = ++state.legalRequestId;
    elements.legalTitle.textContent = t(item.title);
    body.textContent = t("legal.loading");
    try {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    } catch (error) {
      dialog.setAttribute("open", "");
    }
    if (item.text) {
      body.textContent = t(item.text);
      return;
    }
    var fileName = state.lang === "en" ? item.enFile : item.file;
    fetch("/assets/" + fileName, { credentials: "same-origin" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.text();
      })
      .then(function (text) {
        if (requestId !== state.legalRequestId) return;
        renderLegalText(body, text);
      })
      .catch(function () {
        if (requestId !== state.legalRequestId) return;
        body.textContent = t("legal.error");
      });
  }

  function closeLegal() {
    var dialog = elements.legalDialog;
    if (!dialog) return;
    try {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
    } catch (error) {
      dialog.removeAttribute("open");
    }
  }

  var LEGAL = {
    privacy: { title: "legal.privacy", file: "privacy.md", enFile: "privacy_en.md" },
    terms: { title: "legal.terms", file: "terms.md", enFile: "terms_en.md" },
    notice: { title: "legal.notice", file: "user_notice.md", enFile: "user_notice_en.md" },
    contact: { title: "legal.contact", file: "contact.md", enFile: "contact_en.md" },
    accessibility: { title: "legal.accessibility", text: "legal.accessibilityText" }
  };

  function updateLoginBar() {
    var slot = byId("loginMenuItem");
    if (!slot || !window.aigcInterface || typeof window.aigcInterface.updateLoginBar !== "function") return;
    try {
      window.aigcInterface.updateLoginBar(slot);
    } catch (error) {
      console.warn("[home] login bar update failed:", error && error.message ? error.message : error);
    }
  }

  function bootRuntime() {
    try {
      if (window.aigcInterface && typeof window.aigcInterface.init === "function") {
        window.aigcInterface.init();
        if (window.webCpu) {
          window.webCpu.componentPath = "https://transweb.cn/transweb/components/";
        }
        updateLoginBar();
      }
    } catch (error) {
      console.warn("[home] runtime init failed:", error && error.message ? error.message : error);
    }
  }

  function initRuntime() {
    // loginBar / loginDialog 读取 window.__I18N__，加载站点中英词典后再初始化。
    var dictionaries = [
      fetch("/i18n/zh.json", { credentials: "same-origin" })
        .then(function (response) { return response.ok ? response.json() : null; })
        .catch(function () { return null; }),
      fetch("/i18n/en.json", { credentials: "same-origin" })
        .then(function (response) { return response.ok ? response.json() : null; })
        .catch(function () { return null; })
    ];
    Promise.all(dictionaries).then(function (dicts) {
      window.__I18N__ = {
        zh: Object.assign({ regLogin: "登录 / 注册", anonymous: "未命名" }, dicts[0] || {}),
        en: Object.assign({ regLogin: "Log in", anonymous: "Unnamed" }, dicts[1] || {})
      };
      window.__I18N__.en.regLogin = "Log in";
      bootRuntime();
    });
  }

  /* ------------------------------------------------------------------------
     8. 事件与启动
     ------------------------------------------------------------------------ */

  function applyInputQuery(triggerScroll) {
    if (!elements.searchInput) return;
    state.query = elements.searchInput.value.trim().slice(0, 80);
    state.inputDraft = state.query;
    state.visibleCount = 12;
    updateSearchApplied();
    syncUrl();
    renderTools();
    renderSummary();
    renderChips();
    if (triggerScroll) scrollToTopOf("tools");
  }

  function setCategory(category) {
    state.category = category || "";
    state.visibleCount = 12;
    updateSearchApplied();
    syncUrl();
    renderChips();
    renderTools();
    renderSummary();
  }

  function clearFilters() {
    state.query = "";
    state.inputDraft = "";
    state.category = "";
    state.visibleCount = 12;
    if (elements.searchInput) elements.searchInput.value = "";
    updateSearchApplied();
    syncUrl();
    renderAll();
  }

  function bindEvents() {
    if (elements.searchForm) {
      elements.searchForm.addEventListener("submit", function (event) {
        event.preventDefault();
        applyInputQuery(true);
      });
    }
    if (elements.searchInput) {
      elements.searchInput.addEventListener("input", function () {
        state.inputDraft = elements.searchInput.value;
      });
      elements.searchInput.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && elements.searchInput.value) {
          elements.searchInput.value = "";
          state.inputDraft = "";
        }
      });
    }
    if (elements.searchQuick) {
      elements.searchQuick.addEventListener("click", function (event) {
        var button = event.target.closest("[data-search-quick]");
        if (!button) return;
        var value = button.getAttribute("data-search-quick") || "";
        if (elements.searchInput) elements.searchInput.value = value;
        state.inputDraft = value;
        applyInputQuery(true);
      });
    }
    if (elements.toolsChips) {
      elements.toolsChips.addEventListener("click", function (event) {
        var button = event.target.closest("[data-category]");
        if (!button) return;
        setCategory(button.getAttribute("data-category") || "");
      });
    }
    if (elements.toolsMore) {
      elements.toolsMore.addEventListener("click", function () {
        state.visibleCount += 12;
        renderTools();
      });
    }
    if (elements.toolsStateBtn) {
      elements.toolsStateBtn.addEventListener("click", function () {
        if (state.stateKind === "noresult") {
          clearFilters();
        } else if (state.stateKind === "error") {
          loadTools();
        } else {
          window.location.href = "/workspace.html#tools";
        }
      });
    }
    if (elements.langToggle) {
      elements.langToggle.addEventListener("click", function () {
        setLanguage(state.lang === "en" ? "zh" : "en");
      });
    }
    if (elements.menuToggle) {
      elements.menuToggle.addEventListener("click", function (event) {
        event.stopPropagation();
        setMenu(!state.menuOpen);
      });
    }
    if (elements.nav) {
      elements.nav.addEventListener("click", function (event) {
        if (event.target.closest("a")) setMenu(false);
      });
    }
    document.addEventListener("click", function (event) {
      if (!state.menuOpen) return;
      if (elements.header && !elements.header.contains(event.target)) setMenu(false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && state.menuOpen) setMenu(false);
    });
    window.addEventListener("resize", function () {
      try {
        if (window.innerWidth > 900 && state.menuOpen) setMenu(false);
      } catch (error) {}
    });

    qsa("[data-legal]").forEach(function (link) {
      link.addEventListener("click", function (event) {
        var key = link.getAttribute("data-legal");
        if (!LEGAL[key]) return;
        event.preventDefault();
        openLegal(key);
      });
    });
    if (elements.legalClose) elements.legalClose.addEventListener("click", closeLegal);
    if (elements.legalDialog) {
      elements.legalDialog.addEventListener("click", function (event) {
        if (event.target === elements.legalDialog) closeLegal();
      });
    }
  }

  function cacheElements() {
    elements.header = document.querySelector(".header");
    elements.nav = byId("nav");
    elements.menuToggle = byId("menuToggle");
    elements.langToggle = byId("langToggle");
    elements.searchForm = byId("hmSearch");
    elements.searchInput = byId("hmSearchInput");
    elements.searchApplied = byId("hmSearchApplied");
    elements.searchQuick = byId("hmSearchQuick");
    elements.toolCount = byId("hmToolCount");
    elements.categoryCount = byId("hmCategoryCount");
    elements.toolsChips = byId("hmToolsChips");
    elements.toolsSummary = byId("hmToolsSummary");
    elements.toolsGrid = byId("hmToolsGrid");
    elements.toolsMore = byId("hmToolsMore");
    elements.toolsState = byId("hmToolsState");
    elements.toolsStateMark = byId("hmToolsStateMark");
    elements.toolsStateTitle = byId("hmToolsStateTitle");
    elements.toolsStateDesc = byId("hmToolsStateDesc");
    elements.toolsStateBtn = byId("hmToolsStateBtn");
    elements.intents = byId("hmIntents");
    elements.intentsSection = byId("intents");
    elements.startLinks = qsa('a[href="#intents"], a[href="/#intents"]');
    elements.families = byId("hmFamilies");
    elements.familiesSection = byId("families");
    elements.showcaseGrid = byId("hmShowcaseGrid");
    elements.showcaseSection = byId("showcase");
    elements.legalDialog = byId("hmLegalDialog");
    elements.legalTitle = byId("hmLegalTitle");
    elements.legalBody = byId("hmLegalBody");
    elements.legalClose = document.querySelector("[data-legal-close]");
  }

  function detectLanguage() {
    var fromUrl = "";
    var fromStore = "";
    try {
      fromUrl = new URLSearchParams(window.location.search).get("lang") || "";
      fromStore = localStorage.getItem("appLang") || "";
    } catch (error) {}
    return (fromUrl || fromStore || "zh") === "en" ? "en" : "zh";
  }

  function boot() {
    cacheElements();
    state.lang = detectLanguage();
    window.__APP_LANG__ = state.lang;
    window.lang = state.lang;
    window.transformRadio = 1;
    readUrlState();
    bindEvents();
    applyStaticLanguage();
    updateSearchUi();
    renderShowcase();
    loadTools();
    loadShowcase();
    initRuntime();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
