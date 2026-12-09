# 甜帮帮 项目汇报文档（v1.6.2）

> **项目定位**：面向烘焙新手与普通居家甜品爱好者的轻量化实用工具（独立安卓 APK + PWA，兼容一加 ColorOS、iQOO OriginOS 及 Android 7.0~15 全机型）。**内置默认智谱大模型（优先 `glm-5.3-flash` 深度思考联网，额度耗尽/限流/超时自动无缝切换免费模型 `glm-4-flash-250414` → `glm-4-flash`）与封面生图接口，任何人下载即用**；并已通过 `gpt-6.2-sol (medium)` 完成 8 个核心后端与原生文件全面审查与加固。  
> **视觉风格**：温暖治愈奶油日系风（`#FBF6EE` 鲜奶油暖纸底 + `#2B1F17` 深烘浓缩主字，对比度 14.3:1 AAA，统一 30 张日系暖光微距美食 WebP 封面）。

---

## 1. 项目架构图

```mermaid
flowchart TD
  AndroidShell["安卓原生壳 MainActivity.java (WindowInsets避让 / 侧滑返回 / 音量键翻页 / 原生常亮 / 闹钟通道响铃+强震动)"] --> WebView["Capacitor 6 本地离线 WebView"]
  WebView --> App["全局状态与 5 Tab 导航容器 App.tsx"]

  subgraph UI["精简界面层 src/components/"]
    Tab1["配方画册首页 RecipeListView.tsx (精准跨分类搜索)"]
    Detail["换算/备料与跟做成品上传 RecipeDetailView.tsx"]
    Cook["厨房实操模式 CookingModeView.tsx (含响动测试+完成拍成品)"]
    Tab2["成品作品区 WorksView.tsx"]
    Tab3["纯净微调本 TweaksView.tsx"]
    Tab4["全中文智库 RagKnowledgeView.tsx (离线+专家陈师傅直达)"]
    Tab5["烤箱/常备模具/AI设置 OvenProfileView.tsx"]
    Overlays["首次引导 OnboardingModal / 独立指南 GuideSheet / 主厨暖暖双模式抽屉 AiRecipeCreatorSheet"]
  end

  subgraph Domain["核心数据与引擎层"]
    Data["30款结构化配方 / 30张WebP封面 / 28篇纯中文RAG智库"]
    Search["精准配方搜索过滤 src/utils/recipeSearch.ts"]
    AiSvc["DeepSeek 角色主厨/专家引擎 src/utils/aiRecipeService.ts (自动调用本地RAG)"]
    Math["内置+自定义模具与温差引擎 src/utils/bakingMath.ts"]
    Rag["本地离线RAG与DeepSeek上下文构建 src/utils/ragEngine.ts"]
    ImgUtil["前端轻量照片压缩 src/utils/imageUtils.ts"]
    Device["原生闹钟响铃震动与设备桥接 src/utils/kitchenDevice.ts"]
    Storage["脱敏本地持久化 src/utils/storage.ts (Schema v3)"]
    Logger["运行日志 src/utils/logger.ts"]
  end

  App --> Tab1
  App --> Detail
  App --> Cook
  App --> Tab2
  App --> Tab3
  App --> Tab4
  App --> Tab5
  App --> Overlays

  Tab1 --> Search
  Overlays --> AiSvc
  AiSvc --> Rag
  Detail --> Math
  Detail --> ImgUtil
  Cook --> Math
  Cook --> Device
  Cook --> ImgUtil
  Tab2 --> ImgUtil
  Tab3 --> Math
  Tab4 --> Rag
  Tab4 --> AiSvc
  Tab5 --> Math
  Tab5 --> Storage
  Tab5 --> Logger
  Rag --> Data
  App --> Data
  App --> Storage
```

---

## 2. 文件职责说明

| 目录 / 文件 | 核心职责 |
| :--- | :--- |
| `release/TianBangBang-v1.6.2-universal-release.apk` | 已签名通用安卓 Release 安装包（`versionCode=11`，正式更名为「甜帮帮」，并合入 ChatGPT 第二轮全部 8 个后端核心文件安全/取消/并发加固，保留原包名无损覆盖升级） |
| `SOL_BACKEND_REVIEW_BRIEF.md` | 供 `gpt-6.2-sol (medium)` 执行后端引擎与原生桥接审查整改的任务书（已脱敏，不含密钥） |
| `android/app/src/main/java/com/bakelite/kitchen/MainActivity.java` | 原生 `WindowInsets` 避让状态栏/刘海、系统边缘侧滑返回、物理音量键翻页、屏幕常亮，以及**原生闹钟通道响铃 (`RingtoneManager` `USAGE_ALARM` + `ToneGenerator` 兜底) 与硬件马达持续波形震动 (`VibratorManager`/`Vibrator`)** |
| `src/utils/kitchenDevice.ts` | 桥接 `BakeLiteNative.triggerKitchenAlarm` / `stopKitchenAlarm`，并在 Web 端预解锁共享 `AudioContext` 循环蜂鸣与震动 |
| `src/utils/recipeSearch.ts` & `src/components/RecipeListView.tsx` | 独立精准搜索过滤函数（输入关键词跨全分类精准匹配名称/副标题/原料/工具，彻底杜绝搜索“焦糖”时返回无关配方），完整兼容安卓中文输入法（`onChange`/`onInput`/`onCompositionEnd`）并配显式「搜索」与清空键 |
| `src/utils/ragEngine.ts` & `src/data/ragKnowledgeBase.ts` | 28 篇 100% 纯中文大白话离线烘焙智库（零英文单词与英文单位）；新增 `buildRagContextForDeepSeek()` 供 DeepSeek 在生成教程与联网诊断时自动检索作为 RAG 知识依据 |
| `src/utils/aiRecipeService.ts` | 智能兼容智谱 BigModel（`resolveChatEndpoint` + 原生 `tools: [{ type: 'web_search' }]`）与 DeepSeek/OpenAI 协议；定制双专业角色提示词：**首席居家甜品主厨「暖暖」**与**资深烘焙诊断与选品专家「陈师傅」**，全链路自动注入本地智库 RAG 与站内 30 款配方目录，并调用封面生图接口为新教程配图 |
| `src/components/AiRecipeCreatorSheet.tsx` | 输入框右侧新增显式「发送」按钮，无需猜按回车；展示 DeepSeek 本次自动检索命中的本地智库依据；支持未填 Key 时弹窗内快捷保存 |
| `src/components/RagKnowledgeView.tsx` | 搜索如“新手推荐”等本地未高匹配命中内容时，点击「查一查」直接呼唤「专家陈师傅」联网思考并给出建议与可点击推荐配方，绝不阻拦查询；未配 Key 时页内一键快捷补填 |
| `src/components/WorksView.tsx` & `src/utils/imageUtils.ts` | 「成品区」作品画廊、本地轻量图片压缩，与配方详情页及实操完成页跟做上传打通 |
| `src/utils/bakingMath.ts` & `src/components/OvenProfileView.tsx` | 内置 + 用户自主添加常备模具换算引擎、烤箱温差自动校准与 AI 密钥脱敏备份 |

---

## 3. 核心功能调用链

### 3.1 配方页精准搜索链路
1. 用户在「配方」搜索框输入 `"焦糖"`（中文输入法合成中/提交/点右侧「搜索」均实时同步 `query`）。
2. `filterRecipesByQuery(recipes, query, filter)` 检测到非空搜索词，自动跨全部分类精准匹配名称、副标题、分类、原料名与工具，只保留焦糖相关配方，并在顶部显示 `搜索「焦糖」共找到 X 款相关配方` 与 `返回全部`。

### 3.2 计时器到期原生响铃与持续震动链路
1. 启动计时或点「测 3 秒响动」时调用 `primeKitchenAudio()` 预解锁音频上下文。
2. `App.tsx` 全局计时器归零 → 弹出醒目提醒条并调用 `playKitchenAlarmSound(label)` → 安卓端直调 `BakeLiteNative.triggerKitchenAlarm()`，通过 `USAGE_ALARM` 闹钟通道播系统响铃并启动硬件马达循环强震动（15 秒自动超时保护），同时语音播报「XX时间到」。
3. 用户点击「知道了」→ `handleDismissAlarm()` 调用 `stopKitchenAlarmSound()` → 原生 `stopKitchenAlarm()` 立即止铃停震。

### 3.3 DeepSeek 双角色提示词 + 本地智库自动 RAG 检索链路
1. **AI 创建教程（主厨暖暖）**：用户输入需求点「发送」→ `consultOrGenerateDessertWithAi()` 自动调用 `buildRagContextForDeepSeek()` 从 28 篇本地智库召回相关烘焙科学铁律并注入 `buildRecipeChefSystemPrompt()` → 明确甜品直出体检后的结构化教程，非甜品自动进入灵感对话共创。
2. **智库专家直达（专家陈师傅）**：用户在「智库」输入 `"新手推荐"` 或任意疑难杂症点「查一查」→ 若本地未高匹配命中，立即调用 `diagnoseBakingWithDeepSeek()`，自动将本地智库 RAG 结果与站内 30 款真实配方目录注入 `buildRagExpertSystemPrompt()` → 输出专家角色标签、纯中文诊断/选品建议、智库引用标注与可一键点开的站内配方按钮。

---

## 4. 测试用例与 APK 校验结果

### 执行命令
```powershell
npm test
npm run build
npx cap sync android
gradle assembleRelease --no-daemon
apksigner verify --verbose release\BakeLite-v1.3.0-universal-release.apk
```

### 实测结果
- **单元测试（Vitest：6 个测试文件，45 / 45 全部通过）**：
  - `src/utils/__tests__/recipeSearch.test.ts`（3/3 通过）：验证搜索 `"焦糖"` 只返回焦糖相关配方、跨分类不受旧筛选胶囊干扰、无搜索词正常按分类筛选。
  - `src/utils/__tests__/ragEngine.test.ts`（5/5 通过）：28 篇 100% 纯中文无英文单词/英文单位正则硬校验、同义词召回、量杯换算命中、未命中引导与 `buildRagContextForDeepSeek` 自动上下文构建。
  - `src/utils/__tests__/aiRecipeService.test.ts`（12/12 通过）：AI 教程结构化体检、甜品/对话双模式解析、主厨暖暖与专家陈师傅角色提示词 + RAG/配方目录注入、多服务商接口地址解析、智谱优先 `glm-5.3-flash` 自动降级免费模型，以及 **复杂嵌套 JSON 提取、缺损配方拦截、超长 base64 OOM 防护、诊断取消/超时定时器与监听器零泄漏、图片压缩取消与格式校验**。
  - `src/utils/__tests__/bakingMath.test.ts`（11/11 通过）：30 款配方完整性、内置与自主添加圆形/方形模具换算、小克重/小数配料精准保位不归零、三级温控优先级、测温反推与漂移检测。
  - `src/utils/__tests__/storage.test.ts`（10/10 通过）：纯净空态与环境变量默认智谱/生图初始化、脱敏备份导出与新旧品牌（`轻焙 BakeLite`/`甜圈圈`）无损兼容恢复、非法图片与脏微调深度清洗、无生图 URL 不注入孤立凭据、`QuotaExceededError`/`SecurityError` 安全兜底与语音口令解析。
  - `src/utils/__tests__/batchB.test.ts`（4/4 通过）：RAG/配方搜索超长输入与全角规范化护栏、步骤独立温控校准夹紧、WakeLock 切后台防竞态释放与恢复重申、日志敏感信息剥离与配额自动折半收缩。
- **前端构建与安卓 Release APK 校验**：
  - 前端构建：`tsc -b && vite build` 零报错通过（1.82s）。
  - 安卓编译：`BUILD SUCCESSFUL in 1m 10s`。
  - 安装包：`release/BakeLite-v1.5.1-universal-release.apk`（`4.42 MB`，`versionCode=7`，`versionName=1.5.1`）。
  - 签名与兼容：`apksigner verify` 通过（v2 正式签名），`minSdk=24` / `targetSdk=35` 通用架构，适配一加 ColorOS、iQOO OriginOS 及主流安卓机型。

---

## 5. 运行日志说明

- **存放位置**：本机 `localStorage` 键 `bakelite_runtime_logs_v1`（滚动保存最新 80 条），可在软件内 **「烤箱 → 日志」** 直接查看或清空。
- **日志级别**：
  - `INFO`：`Alarm` 安卓原生闹钟响铃与震动触发记录、`AiRecipe` 主厨暖暖调用与自动 RAG 命中数、`AiRag` 专家陈师傅调用与 RAG 命中数、`LocalRAG` 离线检索记录。
  - `WARN`：`enable_search` 或 `response_format` 参数自动降级重试、生图失败回退内置封面。
  - `ERROR`：本地存储异常或 DeepSeek 接口网络/鉴权失败。
- **常见排查方式**：
  - **测试计时器响铃与震动**：进入任意配方开始制作 → 点步骤中的「一键启动计时」→ 点顶部计时胶囊 → 点「测 3 秒响动」，3 秒后手机会通过闹钟通道响铃并持续震动，点「知道了」立刻停止。
  - **智库或 AI 专家提示未配密钥**：可在当前弹窗或智库页内直接粘贴 DeepSeek 密钥并一键继续，无需跳转丢失已输入的关键词。

---

## 6. 修改记录

| 日期 | 改动内容 | 涉及文件 | 变更原因 |
| :--- | :--- | :--- | :--- |
| 2026-12-09 | **v1.6.2 更名为「甜帮帮」+ 合入第二轮后端全量加固发布**：1) 全局面向用户应用名统一更名为「甜帮帮」（涵盖安卓桌面名、PWA 清单、网页标题、引导与指南、后台保活指引、AI 主厨/专家提示词与备份标识），保留原包名与存储键确保无损覆盖升级，备份导入向下兼容「轻焙 BakeLite」「甜圈圈」「甜帮帮」；2) 合入 ChatGPT 第二轮全量后端修复与 46 项单测；3) 升级至 `versionCode=11 / v1.6.2` 签发 `TianBangBang-v1.6.2-universal-release.apk`，推送安装到手机并同步更新 GitHub | `android/app/src/main/res/values/strings.xml`, `android/app/build.gradle`, `capacitor.config.ts`, `index.html`, `public/manifest.webmanifest`, `README.md`, `src/components/GuideSheet.tsx`, `src/components/OnboardingModal.tsx`, `src/components/OvenProfileView.tsx`, `src/utils/aiRecipeService.ts`, `src/utils/storage.ts`, `src/utils/__tests__/storage.test.ts`, `PROJECT_REPORT.md` | 按用户指令将应用名更新为「甜帮帮」，并将第二轮后端加固一并发布至手机与 GitHub |
| 2026-12-09 | **ChatGPT (`gpt-6.2-sol`) 第二轮全量后端深度审查与修复**：编写脱敏任务书 `CHATGPT_BACKEND_REVIEW_V2.md` 并分两批调度 ChatGPT 审查修复 8 个后端工具文件：1) `aiRecipeService.ts` 增加超长 `b64_json` 解码 OOM 防护、重写防括号/围栏误切的 JSON 提取器、缺损配方显式报错、`diagnoseBakingWithDeepSeek` 补齐 `AbortSignal` 取消与定时器零泄漏；2) `imageUtils.ts` 支持 `AbortSignal` 取消立即清理 `URL.revokeObjectURL`、MIME 白名单与像素/宽高比/DataURL 体积上限保护；3) `storage.ts` 修复无内置生图 URL 时孤立凭据注入边界、强化新旧品牌备份兼容与非法封面清洗；4) `bakingMath.ts` 限制自定义模具倍率 `[0.15, 5]` 与修正步骤温控独立夹紧；5) `ragEngine.ts`/`recipeSearch.ts` 增加 2048 字长度护栏与 NFKC 全角规范化；6) `kitchenDevice.ts` 修复切后台 WakeLock 竞态泄漏、`logger.ts` 脱敏防泄露与配额折半收缩；单测扩充至 6 文件 45/45 全部通过，`tsc -b && vite build` 零报错 | `CHATGPT_BACKEND_REVIEW_V2.md`, `src/utils/aiRecipeService.ts`, `src/utils/imageUtils.ts`, `src/utils/storage.ts`, `src/utils/bakingMath.ts`, `src/utils/ragEngine.ts`, `src/utils/recipeSearch.ts`, `src/utils/kitchenDevice.ts`, `src/utils/logger.ts`, `src/utils/__tests__/aiRecipeService.test.ts`, `src/utils/__tests__/storage.test.ts`, `src/utils/__tests__/batchB.test.ts`, `PROJECT_REPORT.md` | 深度排查并修复 `v1.5.1`–`v1.6.1` 新增改动与全后端在取消信号、内存安全、配额与并发边界上的潜在缺陷 |
| 2026-12-09 | **v1.6.1 修复主厨暖暖安卓输入法发送拦截 BUG**：1) 移除 `AiRecipeCreatorSheet` 发送按钮空态 `disabled={!canSend}` 锁死逻辑（仅在请求进行中禁用），恢复安卓中文输入法 `onChange` + 去重 `onInput` + `onCompositionEnd` 同步，并在点击发送/回车时实时读取 `textareaRef.current.value` 并自动收起软键盘，彻底解决真机手动输入任意甜品名点不动发送键、只有预设词可发送的问题；2) 顺手将配方搜索空态入口文案统一为「让主厨暖暖帮你写教程」；升级至 `versionCode=10 / v1.6.1` 重新打包安装并同步 GitHub | `src/components/AiRecipeCreatorSheet.tsx`, `src/components/RecipeListView.tsx`, `android/app/build.gradle`, `PROJECT_REPORT.md` | 修复安卓真机中文输入法组合态下主厨暖暖发送按钮灰死不可点的交互 BUG |
| 2026-12-09 | **v1.6.0 品牌升级为「甜圈圈」+ 全套定制焦糖奶油桌面图标**：1) 全局面向用户名称正式更名为「甜圈圈」（保留原包名与本地存储键，保证覆盖安装无损继承用户记录）；2) 采用 `gpt-image-2.6-sunburst` 生成的风格 1（焦糖奶油裱花一笔连圆「甜」字）生成全套 5 级 DPI Android 自适应桌面图标（含安全区留白防切边、`#FEF4E2` 暖奶油底色）、圆形/传统图标、11 张横竖屏暖奶油启动屏及 PWA 图标；3) 升级至 `versionCode=9 / v1.6.0` 编译验签通用 APK，推送手机并同步更新 GitHub 仓库 | `android/app/src/main/res/mipmap-*/*`, `android/app/src/main/res/drawable*/splash.png`, `android/app/src/main/res/values/ic_launcher_background.xml`, `android/app/src/main/res/values/strings.xml`, `android/app/build.gradle`, `capacitor.config.ts`, `index.html`, `public/manifest.webmanifest`, `public/icon-*.png`, `src/components/OnboardingModal.tsx`, `src/components/GuideSheet.tsx`, `src/components/OvenProfileView.tsx`, `src/utils/storage.ts`, `src/utils/aiRecipeService.ts`, `README.md`, `PROJECT_REPORT.md` | 按用户选定的品牌名「甜圈圈」与风格 1 焦糖奶油图标完成品牌换装并交付手机与 GitHub |
| 2026-12-09 | **v1.5.2 修复成品实拍图展示与 AI 高清生图压缩**：1) 修复 `RecipeCover.tsx` 初次挂载 `useEffect` 重置 `loaded=false` 导致所有本地 `.webp` / Base64 实拍封面被 `opacity-0` 隐藏而露出底层抽象 SVG 的回归 BUG，改为本地成品图直接不透明渲染；2) 放宽 `aiRecipeService.ts` 生图超时至 30s，并将大尺寸真实生图通过 `compressImageBlobToDataUrl` 自动压为 720px 高清 JPEG 持久化，不再被 262KB 限额误拦，同时完善断网实拍封面匹配规则；重打 `v1.5.2` 签名 APK 并覆盖推送至手机与 GitHub | `src/components/RecipeCover.tsx`, `src/utils/imageUtils.ts`, `src/utils/aiRecipeService.ts`, `android/app/build.gradle`, `PROJECT_REPORT.md` | 解决真机首页配方卡片展示抽象矢量图而非真实甜品成品图的问题 |
| 2026-12-09 | **v1.5.1 手机直推与 GitHub 开源安全发布**：1) 将默认智谱/生图密钥外置至本地 `.env.local`（通过 `import.meta.env` 注入，本机打包依然开箱即用，源码零硬编码密钥），签名密码外置至 `android/keystore.properties`；2) 新增 `.gitignore`、`.env.example`、`android/keystore.properties.example` 与 `README.md`；3) 升级至 `versionCode=7 / v1.5.1` 编译验签通用 APK，经 ADB 推送至 iQOO 手机；4) 脱敏校验通过后初始化并推送 GitHub 仓库 | `.gitignore`, `.env.example`, `README.md`, `src/vite-env.d.ts`, `src/utils/storage.ts`, `src/utils/__tests__/storage.test.ts`, `src/components/OvenProfileView.tsx`, `android/app/build.gradle`, `android/keystore.properties.example`, `PROJECT_REPORT.md` | 交付最新版至手机并安全发布源码到 GitHub，防止任何密钥或签名私钥泄漏 |
| 2026-12-09 | **Overlays 与全局样式 UX 深度整改（按 Claude 审阅落地）**：1) `index.css` 接入 Tailwind v4 `@theme` 语义令牌、白字按钮统一改用 `#9E4615`（约 6.3:1）、新增国产安卓字体栈、`prefers-reduced-motion` 兜底、`pb-safe`/`pt-safe` 与 44px 触控滑块，`index.html` 补齐 `interactive-widget=resizes-content`；2) 重构 `BottomSheet`（Portal、进出场过渡、分层返回键栈、`visualViewport` 软键盘与安全区留白、`footer` 底槽、44px 关闭键、无障碍属性）；3) 重构 `OnboardingModal` 为 2 屏行动引导（直达「新手」配方筛选）；4) 全面改造 `AiRecipeCreatorSheet` 与 `aiRecipeService`（移除行内密钥框与 DeepSeek/API 技术词、新增 `AbortSignal` 取消、4 秒分阶段等待 + 45 秒慢网提示、大白话错误映射与重试/恢复默认、固定底槽输入、修复中文输入法回车误发、单层滚动大字气泡、防误关二次确认）；5) 改写 `GuideSheet` 为纯大白话问句指南与厨房速查卡；6) 升级 `RecipeCover` 切换复位/占位淡入与 `RecipeIllustration` 通用兜底封面及大字 HTML 双编码状态图 | `index.html`, `src/index.css`, `src/utils/aiRecipeService.ts`, `src/components/BottomSheet.tsx`, `src/components/OnboardingModal.tsx`, `src/components/AiRecipeCreatorSheet.tsx`, `src/components/GuideSheet.tsx`, `src/components/RecipeCover.tsx`, `src/components/RecipeIllustration.tsx`, `src/components/CookingModeView.tsx`, `src/components/RecipeListView.tsx`, `src/components/OvenProfileView.tsx`, `src/App.tsx`, `PROJECT_REPORT.md` | 落地 Claude 面向“新手、满手面粉、50~80cm 距离”场景的 overlays 与样式层全量 P0/P1/P2 UX 审阅建议 |
| 2026-12-09 | **新增供 Claude 审阅的前端优化交接包**：整理并编写脱敏版项目总结文档 `CLAUDE_FRONTEND_REVIEW_SUMMARY.md`（含产品红线、奶油日系设计 Token、信息架构图、逐页职责与自查前端痛点、后端契约约束及可直接复用的审查提示词），并将全部 8 个核心页面/容器、6 个弹窗与视觉组件、样式及类型文件统一归档至 `claude-frontend-review/` | `claude-frontend-review/**`, `PROJECT_REPORT.md` | 方便用户将前端页面源码与项目总结直接交由 Claude 给出前端 UI/UX 与组件重构修改建议 |
| 2026-12-09 | **v1.5.0 智谱 5.3-flash 优先自动降级 + Sol 全面后端与原生加固**：1) 默认切换至智谱 `glm-5.3-flash`（自动平滑升级老版本默认），并在额度耗尽/余额不足(`1113`)/并发限流(`1302/1305`/429)/超时时自动无缝降级免费模型（`glm-4-flash-250414` → `glm-4-flash`）；2) 编写任务书 `SOL_BACKEND_REVIEW_BRIEF.md` 并调用 `gpt-6.2-sol (medium)` 审查修复 8 个核心文件：AI 请求与生图 `AbortController` 超时、响应密钥脱敏、封面流式限额本地化、`storage.ts` 深度脏数据/原型污染/失效 session 清洗与 `QuotaExceededError` 友好提示、`App.tsx` 计时器到期事件队列化（杜绝 StrictMode 重复响铃）、`bakingMath.ts` 小克重小数保位、`imageUtils.ts` 像素/文件上限与 Canvas 内存释放、`kitchenDevice.ts` 与 `MainActivity.java` 闹钟/WakeLock/WebView 销毁防泄漏；重新打包验签 `v1.5.0` APK | `SOL_BACKEND_REVIEW_BRIEF.md`, `src/utils/aiRecipeService.ts`, `src/utils/storage.ts`, `src/utils/bakingMath.ts`, `src/utils/ragEngine.ts`, `src/utils/imageUtils.ts`, `src/utils/kitchenDevice.ts`, `src/App.tsx`, `MainActivity.java`, `android/app/build.gradle`, `src/utils/__tests__/*`, `release/BakeLite-v1.5.0-universal-release.apk`, `PROJECT_REPORT.md` | 实现 `glm-5.3-flash` 优先 + 免费兜底，并借助 `gpt-6.2-sol (medium)` 完成全面后端健壮性加固 |
| 2026-12-09 | **v1.4.0 朋友分享开箱即用版**：1) 将智谱大模型（`glm-4-flash`，已实测支持原生 `web_search` 联网与秒级响应）与 `gpt-image-2.6-flare` 封面生图设为内置默认配置，任何人下载安装或老版本空密钥覆盖升级均可免配即用；2) 新增 `resolveChatEndpoint()` 与智谱原生联网参数适配，同时保留切换自定义 DeepSeek 与一键「恢复默认」能力；3) 备份导出继续自动脱敏密钥；重新打包验签 `v1.4.0` APK | `src/utils/storage.ts`, `src/utils/aiRecipeService.ts`, `src/components/OvenProfileView.tsx`, `src/components/GuideSheet.tsx`, `android/app/build.gradle`, `src/utils/__tests__/*`, `release/BakeLite-v1.4.0-universal-release.apk`, `PROJECT_REPORT.md` | 让用户分享给朋友安装后无需配置任何 API Key 即可开箱使用全部 AI 创建、智库专家与封面生图能力 |
| 2026-12-09 | **v1.3.0 深度体验优化**：1) 修复配方搜索过滤与安卓中文输入法同步，新增显式「搜索」/清空按钮与结果计数条，确保搜“焦糖”只出焦糖相关配方；2) 原生安卓层 (`MainActivity.java`) 接入 `USAGE_ALARM` 闹钟通道响铃 + 持续强震动及「知道了」一键止铃；3) 为 DeepSeek 配方生成（首席主厨暖暖）与联网诊断（诊断与选品专家陈师傅）定制专业角色提示词；4) DeepSeek 生成教程与诊断全链路自动检索本地 28 篇智库作为 RAG 依据并展示引用来源；5) AI 创建输入框右侧新增显式「发送」键；6) 智库搜不到（如“新手推荐”）点「查一查」直接转交专家陈师傅联网解答并给出可点击推荐配方；重新打包验签 `v1.3.0` APK | `MainActivity.java`, `src/utils/kitchenDevice.ts`, `src/utils/recipeSearch.ts`, `src/utils/ragEngine.ts`, `src/utils/aiRecipeService.ts`, `src/components/RecipeListView.tsx`, `src/components/AiRecipeCreatorSheet.tsx`, `src/components/RagKnowledgeView.tsx`, `src/components/CookingModeView.tsx`, `src/App.tsx`, `android/app/build.gradle`, `src/utils/__tests__/*`, `release/BakeLite-v1.3.0-universal-release.apk`, `PROJECT_REPORT.md` | 响应用户针对真机搜索、计时器响动、AI 角色提示词、自动 RAG、显式发送键与智库专家直达的 6 项实测反馈 |
| 2026-12-09 | **v1.2.0 体验与能力升级**：AI 甜品判定与 DeepSeek 多轮自由对话、自主添加常备模具、智库 DeepSeek 联网诊断、新增「成品区」与教程跟做上传、智库 100% 纯中文化 | `src/components/WorksView.tsx`, `src/data/ragKnowledgeBase.ts`, `src/utils/imageUtils.ts`, `release/BakeLite-v1.2.0-universal-release.apk` | 落实用户 5 项产品能力与大众易读性需求 |
| 2026-12-09 | **v1.1.0 全面升级**：自填 DeepSeek 联网建教程、30 款审核配方与统一 WebP 封面、纯净空态微调本、极简 UI + 独立使用指南、原生 `WindowInsets` 避让 Android 15 刘海遮挡 | `MainActivity.java`, `public/recipes/*.webp`, `src/data/recipes*.ts`, `release/BakeLite-v1.1.0-universal-release.apk` | 解决真机安全区遮挡与核心内容生态扩充 |
| 2026-12-09 | **v1.0.0**：28 篇本地离线甜品 RAG 知识库与 Capacitor 6 独立安卓包 | `src/data/ragKnowledgeBase.ts`, `src/utils/ragEngine.ts`, `android/**` | 首次实现本地离线 RAG 与独立安卓打包 |
