# 甜帮帮 项目汇报文档（v1.7.1）

> **项目定位**：面向烘焙新手与居家料理爱好者的轻量化实用工具（独立安卓 APK + PWA，兼容一加 ColorOS、iQOO OriginOS 及 Android 7.0~15 全机型）。在甜品烘焙主线基础上新增独立**「搭一搭」**全品类食材搭配专区（不限甜品，火锅底料/剩菜/烘焙余料均支持单品找搭档、清冰箱与一键生成分步教程）。**内置默认智谱大模型（优先 `glm-5.3-flash` 深度思考联网，额度耗尽/限流/超时自动无缝切换免费模型 `glm-4-flash-250414` → `glm-4-flash`）与封面生图接口，任何人下载即用**。  
> **视觉风格**：温暖治愈奶油日系风（`#FBF6EE` 鲜奶油暖纸底 + `#2B1F17` 深烘浓缩主字，对比度 14.3:1 AAA，深焦糖主按钮 `#9E4615` 对比度 ~6.3:1）。

---

## 1. 项目架构图

```mermaid
flowchart TD
  AndroidShell["安卓原生壳 MainActivity.java (WindowInsets避让 / 侧滑返回 / 音量键翻页 / 原生常亮 / 闹钟通道响铃+强震动)"] --> WebView["Capacitor 6 本地离线 WebView"]
  WebView --> App["全局状态与 5 Tab 导航容器 App.tsx"]

  subgraph UI["精简界面层 src/components/"]
    Tab1["配方画册首页 RecipeListView.tsx (精准搜索 + 含家常料理分类)"]
    Tab2["搭一搭食材搭配专区 PairingView.tsx (单品找搭档 + 清冰箱)"]
    Tab3["记录合并容器 RecordsView.tsx (成品相册 WorksView + 微调本 TweaksView)"]
    Detail["换算/备料与跟做成品上传 RecipeDetailView.tsx (烘焙模具 / 料理1-2-4人份)"]
    Cook["厨房实操模式 CookingModeView.tsx (含响动测试+完成拍成品)"]
    Tab4["全中文智库 RagKnowledgeView.tsx (离线+专家陈师傅直达)"]
    Tab5["烤箱/常备模具/AI设置 OvenProfileView.tsx"]
    Overlays["首次引导 OnboardingModal / 独立指南 GuideSheet / 主厨暖暖抽屉 AiRecipeCreatorSheet"]
  end

  subgraph Domain["核心数据与引擎层"]
    Data["30款结构化配方 / 20组离线食材搭配库 / 28篇纯中文RAG智库"]
    Search["精准配方搜索过滤 src/utils/recipeSearch.ts"]
    PairEng["离线食材搭配打分引擎 src/utils/pairingEngine.ts"]
    AiPair["AI实时搭配与家常教程生成 src/utils/aiPairingService.ts"]
    AiSvc["AI主厨暖暖/专家陈师傅引擎 src/utils/aiRecipeService.ts (自动调用本地RAG)"]
    Math["模具/家常人份与温差引擎 src/utils/bakingMath.ts"]
    Rag["本地离线RAG与上下文构建 src/utils/ragEngine.ts"]
    ImgUtil["前端轻量照片压缩 src/utils/imageUtils.ts"]
    Device["原生闹钟响铃震动与设备桥接 src/utils/kitchenDevice.ts"]
    Storage["脱敏本地持久化 src/utils/storage.ts (Schema v3)"]
    Logger["运行日志 src/utils/logger.ts"]
  end

  App --> Tab1
  App --> Tab2
  App --> Tab3
  App --> Detail
  App --> Cook
  App --> Tab4
  App --> Tab5
  App --> Overlays

  Tab1 --> Search
  Tab2 --> PairEng
  Tab2 --> AiPair
  AiPair --> AiSvc
  PairEng --> Data
  Overlays --> AiSvc
  AiSvc --> Rag
  Detail --> Math
  Detail --> ImgUtil
  Cook --> Math
  Cook --> Device
  Cook --> ImgUtil
  Tab3 --> ImgUtil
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
| `docs/superpowers/specs/2026-12-10-ingredient-pairing-design.md` | 「搭一搭」食材搭配专区完整设计规范（导航、交互、离线库、AI 闭环与异常兜底） |
| `src/data/ingredientPairings.ts` & `src/utils/pairingEngine.ts` | 20 组（6/8/6 双列对称）高频居家食材/调料/烘焙余料离线搭配库、3 组一键清冰箱热门组合与纯函数打分匹配引擎（支持别名归一、单品找搭档、多食材清冰箱、基础底料过滤与厨具/口味筛选） |
| `src/utils/aiPairingService.ts` | 独立 AI 食材搭配与一键生成完整教程服务（默认免多余联网检索提速、支持换一批去重、`AbortController` 取消、大白话错误映射，并按甜品/家常料理自动区分模具与 `1/2/4人份` 归一化） |
| `src/components/PairingView.tsx` & `src/components/RecordsView.tsx` | 独立一级「搭一搭」页面（离线可逛、轻盈吃法卡片、吸底悬浮加载/报错条、一键生成/直达教程）及「记录」单顶栏合并容器（顶部切换成品相册与微调本，老数据零迁移） |
| `release/TianBangBang-v1.7.1-universal-release.apk` | 已签名通用安卓 Release 安装包（`versionCode=13 / v1.7.1`，已通过 `apksigner verify` v2 验签，含 Android 15 软键盘避让、双色系统栏无缝衔接、全站吸顶内滚动与 100% WCAG AA 对比度达标） |
| `SOL_BACKEND_REVIEW_BRIEF.md` | 供 `gpt-6.2-sol (medium)` 执行后端引擎与原生桥接审查整改的任务书（已脱敏，不含密钥） |
| `android/app/src/main/java/com/bakelite/kitchen/MainActivity.java` | 原生 Android 15 Edge-to-Edge 双色系统栏（顶 `#FBF6EE` / 底 `#FFFFFF`）与 `WindowInsets` 软键盘 (`Type.ime()`) 避让、系统边缘侧滑返回、物理音量键翻页、屏幕常亮，以及**原生闹钟通道响铃 (`RingtoneManager` `USAGE_ALARM` + `ToneGenerator` 兜底) 与硬件马达持续波形震动 (`VibratorManager`/`Vibrator`)** |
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

### 3.4 「搭一搭」食材搭配与一键建教程闭环链路
1. 用户进入底部「搭一搭」Tab：未选食材时直接展示 18 组离线精选单品（压箱底调料 / 冰箱常备 / 烘焙余料），点击即秒出搭配思路与吃法卡片。
2. 用户输入或快捷点选 1～8 样食材（支持折叠偏好筛选厨具/口味）并点击「帮我搭一搭」→ `matchOfflinePairings()` 先执行离线匹配（1 样走单品找搭档，≥2 样走清冰箱打分并拆分「已有 / 再补」，自动过滤油盐葱姜蒜等基础底料）。
3. 离线未命中或用户点击「换一批（AI 现配）」→ `generatePairingIdeasWithAi()` 复用内置默认模型回退链实时返回 1 句短公式 + 3～4 张不重复吃法卡片（支持取消与 45 秒慢网提示）。
4. 点击任意卡片的「生成教程 →」→ 若配方库已有同名教程直接跳转详情；否则 `generatePairingRecipeWithAi()` 生成完整分步教程（家常菜自动归入 `家常料理` 分类、`1/2/4人份` 换算与 `savory` 兜底插画，甜品走烘焙模具审计），自动存入本地配方库并打开详情页，点返回无缝回到搭配卡片。

---

## 4. 测试用例与 APK 校验结果

### 执行命令
```powershell
npm test
npm run build
npx cap sync android
gradle assembleDebug --no-daemon
```

### 实测结果
- **单元测试（Vitest：8 个测试文件，63 / 63 全部通过）**：
  - `src/utils/__tests__/pairingEngine.test.ts`（6/6 通过）：验证别名归一、20 组三分类双列对称性（含 `番茄酱`、`酸奶`）、单品找搭档、多食材清冰箱排序与「已有/再补」拆分、基础底料排除、厨具/口味筛选与冷门食材未命中回退。
  - `src/utils/__tests__/aiPairingService.test.ts`（6/6 通过）：验证 AI 搭配 JSON 清洗、换一批去重传参与 `AbortController` 取消、家常料理归一化（`家常料理` / `serving_2` / `savory`）、烘焙余料甜品教程归一化及大白话中文错误映射。
  - `src/utils/__tests__/recipeSearch.test.ts`（3/3 通过）：验证搜索 `"焦糖"` 只返回焦糖相关配方、跨分类不受旧筛选胶囊干扰、无搜索词正常按分类筛选。
  - `src/utils/__tests__/ragEngine.test.ts`（5/5 通过）：28 篇 100% 纯中文无英文单词/英文单位正则硬校验、同义词召回、量杯换算命中、未命中引导与 `buildRagContextForDeepSeek` 自动上下文构建。
  - `src/utils/__tests__/aiRecipeService.test.ts`（15/15 通过）：覆盖安卓原生端 `CapacitorHttp.request` 绕过 WebView CORS、**`gpt-image-2.6-flare` 轻量 `url+jpeg` 请求与原生魔数识别、内联 JPEG `b64_json` 及第三方接口 400 自动降级重试**、AI 教程体检、双模式解析、主厨暖暖与专家陈师傅提示词 + RAG 注入、智谱自动降级与嵌套 JSON/取消/OOM 防护。
  - `src/utils/__tests__/bakingMath.test.ts`（12/12 通过）：30 款配方完整性、内置与自定义模具换算、家常料理 `1/2/4人份` 换算与类型识别、小克重保位、三级温控优先级、测温反推与漂移检测。
  - `src/utils/__tests__/storage.test.ts`（12/12 通过）：纯净空态、默认智谱/生图初始化、脱敏备份导入导出、新旧品牌兼容、非法封面清洗、`家常料理`/`savory`/`serving_4` 挂起会话持久化放行（且不污染烘焙常备模具）及配额安全兜底。
  - `src/utils/__tests__/batchB.test.ts`（4/4 通过）：RAG/配方搜索超长输入与全角规范化护栏、步骤独立温控校准夹紧、WakeLock 切后台防竞态释放与恢复重申、日志敏感信息剥离与配额自动折半收缩。
- **前端构建、安卓编译与 Android 15 模拟器全链路实测**：
  - 前端构建：`tsc -b && vite build` 零报错通过。
  - 安卓编译：`gradle assembleDebug assembleRelease --no-daemon` 双包编译成功（`MainActivity.java` 零过时 API 警告），正式包 `release/TianBangBang-v1.7.1-universal-release.apk` 通过 `apksigner verify`（v2 正式签名）。
  - Android 15 模拟器（`TianBangBang_API35`, Pixel 7 1080×2400）实机验收通过：
    1. **12 项全页面自动化与截图复测**：0 JS 控制台报错、0 横向溢出、0 破图、**全站 12 屏 WCAG AA 对比度异常 `lowCR = 0`**；
    2. **吸顶内滚动与原生系统栏验收**：`配方`/`详情`/`搭一搭`/`记录`/`智库`/`烤箱` 全站顶栏 100% 吸顶不随内容滑走，底部纯白手势条与 5-Tab 栏无缝衔接；
    3. **实操与返回键验收**：物理音量下键翻页 + Toast 置于底栏上方不再压挡顶栏、开防误触锁自动关闭已开抽屉防层叠、3 秒测试计时器准时响动与「知道了」一键止铃、非首页 Tab 侧滑返回先回「配方」首页；
    4. **AI 与生图链路验收**：原生 `CapacitorHttp` 联网生成家常菜教程并实时落地 `gpt-image-2.6-flare` 实拍封面（~19–23s）。

---

## 5. 运行日志说明

- **存放位置**：本机 `localStorage` 键 `bakelite_runtime_logs_v1`（滚动保存最新 80 条），可在软件内 **「烤箱 → 日志」** 直接查看或清空。
- **日志级别**：
  - `INFO`：`Alarm` 安卓原生闹钟响铃与震动触发记录、`AiPairing` 食材搭配与一键建教程调用记录、`AiRecipe` 主厨暖暖调用与自动 RAG 命中数、`AiRag` 专家陈师傅调用与 RAG 命中数、`LocalRAG` 离线检索记录。
  - `WARN`：`enable_search` 或 `response_format` 参数自动降级重试、生图失败回退内置封面。
  - `ERROR`：本地存储异常或 DeepSeek 接口网络/鉴权失败。
- **常见排查方式**：
  - **测试计时器响铃与震动**：进入任意配方开始制作 → 点步骤中的「一键启动计时」→ 点顶部计时胶囊 → 点「测 3 秒响动」，3 秒后手机会通过闹钟通道响铃并持续震动，点「知道了」立刻停止。
  - **智库或 AI 专家提示未配密钥**：可在当前弹窗或智库页内直接粘贴 DeepSeek 密钥并一键继续，无需跳转丢失已输入的关键词。

---

## 6. 修改记录

| 日期 | 改动内容 | 涉及文件 | 变更原因 |
| :--- | :--- | :--- | :--- |
| 2026-12-10 | **v1.7.1 Android Studio / Android 15 模拟器深度调试与原生/UI 系统优化**：1) **原生软键盘避让与双色系统栏（P0）**：`AndroidManifest.xml` 增加 `windowSoftInputMode="adjustResize"`；`MainActivity.java` 监听 `Type.systemBars() | Type.displayCutout() | Type.ime()` 并在键盘弹起时动态调整底部内边距（不吞掉未消耗 insets），新增 `EdgeToEdgeBarDrawable` 让顶部状态栏保持 `#FBF6EE`、底部手势栏与白底导航无缝衔接为 `#FFFFFF`，同时消除 API 35 编译过时警告；2) **修复全站内滚动与顶栏吸顶（P0）**：`App.tsx` 容器由 `min-h-dvh` 升级为 `h-dvh overflow-hidden`，修复 `配方`/`详情`/`搭一搭`/`记录`/`智库`/`烤箱` 滑动时顶栏和「← 返回」被滚出屏幕的问题，并在非首页 Tab 侧滑返回时先平滑回「配方」首页；3) **厨房实操细节修复（P0）**：全局 Toast 下移至底栏正上方彻底不遮挡实操顶栏；开启防误触锁时自动关闭已打开抽屉防止遮罩层叠冲突；内联术语按钮改为自然行内流；4) **全站对比度 100% 达标与 44px 湿手热区升级（P1）**：清零全站残留的 `#C45D22` 低对比度白字按钮与底栏激活色（全部升级为 `#9E4615`），统一所有顶栏操作按钮/指南键/搜索框/配料打勾胶囊/温差加减键至 44px 触控标准；首页新建按钮更名「写新配方」（避免与「我新建的」筛选重名），烤箱主界面隐藏模型英文代号改为大白话「暖暖与陈师傅 · 已就绪」；升级至 `versionCode=13 / v1.7.1` 并完成 63/63 单测与模拟器 12 项全量复测 | `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/java/com/bakelite/kitchen/MainActivity.java`, `android/app/build.gradle`, `src/App.tsx`, `src/components/PairingView.tsx`, `src/components/RecipeListView.tsx`, `src/components/RecipeDetailView.tsx`, `src/components/CookingModeView.tsx`, `src/components/OvenProfileView.tsx`, `src/components/RagKnowledgeView.tsx`, `src/components/RecordsView.tsx`, `src/components/WorksView.tsx`, `src/components/TweaksView.tsx`, `release/TianBangBang-v1.7.1-universal-release.apk`, `PROJECT_REPORT.md` | 响应用户在 Android Studio 模拟器中继续深度调试优化的要求，彻底根治实机软键盘遮挡、顶栏随滚动滑走、底栏双色割裂、Toast 遮挡与全站对比度/触控热区短板 |
| 2026-12-10 | **v1.7.0 修复 `gpt-image-2.6-flare` 封面生图超时回退矢量碗图 BUG + 详情页 AI 实拍补配**：1) **根因修复**：定位到生图接口未传 `response_format: 'url'` 与 `output_format: 'jpeg'` 时默认返回 3.5 MB 原始 PNG Base64，传输耗时 42~75s 极易断流超时而回退到代码绘制的 `savory` 碗图；改为优先请求轻量 `url + jpeg`（约 540 KB / ~20s 完成，第三方接口不识别时自动降级基础参数重试），超时提升至 55s + 独立 20s 下载压缩预算，并按图片魔数兼容 PNG/JPEG/WebP/GIF；2) **补配与重绘**：`RecipeDetailView` 为 AI 配方新增「AI 配实拍图 / 换封面图」悬浮按钮与 `generateCoverForRecipe()`，支持随时为存量无图配方补配实拍成品图并持久化；3) **卡片满宽修复**：补齐 `RecipeListView` 卡片封面外层 `w-full`，消除 3:2 实拍图右侧窄白边；63/63 单测与模拟器实机验收通过 | `src/utils/aiRecipeService.ts`, `src/components/RecipeDetailView.tsx`, `src/components/RecipeListView.tsx`, `src/components/PairingView.tsx`, `src/App.tsx`, `src/utils/__tests__/aiRecipeService.test.ts`, `release/TianBangBang-v1.7.0-universal-release.apk`, `PROJECT_REPORT.md` | 解决用户反馈「麻辣干锅土豆片」展示丑陋代码矢量碗图而非 `image-2.6` 真实实拍成品图的问题 |
| 2026-12-10 | **v1.7.0 Android 15 模拟器实机深度实测与 P0/P1 自主优化**：1) **修复安卓真机 AI 致命 CORS 拦截（P0）**：在 `aiRecipeService.ts` 对原生安卓端统一改走 Capacitor 6 官方内置 `CapacitorHttp` 通道（含大模型对话与远端封面下载），彻底打通真机/模拟器上的「搭一搭」AI 现配、一键生成教程、主厨暖暖与智库陈师傅，并为搭一搭场景关闭多余联网检索提速且为生图下载单独预留 15s 缓冲；2) **「搭一搭」视觉降噪与交互升级**：扩充离线库至 20 组（6/8/6 双列对称，补齐 `番茄酱`/`酸奶`）+ 顶部 3 组「一键试试清冰箱」胶囊、吃法卡去“深棕砖墙”压迫感并补充一句卖点、加载/报错条升级为吸底悬浮（彻底解决滚到下方点击看不到报错的盲区）、增删食材与切偏好实时刷新离线卡片；3) **家常料理实操页深度适配**：`CookingModeView` 为家常菜隐藏无关的烘焙面糊图改用大字「完成判断标准」卡、总表切「1/2/4人份」、完成抽屉隐藏减糖条并适配家常文案；4) **全站细节打磨**：合并「记录」页单顶栏省下 65px 首屏高度、修复 `OvenProfileView` 温差滑块 `box-sizing: content-box` 轨道不可见 BUG、修复 `RecipeListView` 选空「家常料理」出现 `「」` 的边界 BUG、`RagKnowledgeView` 接入 `AbortController` 取消与去 DeepSeek/密钥技术词、全站主按钮统一 `#9E4615` 高对比度；完成 61/61 单测、签发验签 `TianBangBang-v1.7.0-universal-release.apk` 并在模拟器二轮实机联调通过 | `src/utils/aiRecipeService.ts`, `src/utils/aiPairingService.ts`, `src/data/ingredientPairings.ts`, `src/components/PairingView.tsx`, `src/components/CookingModeView.tsx`, `src/components/RecipeDetailView.tsx`, `src/components/RecipeListView.tsx`, `src/components/RecordsView.tsx`, `src/components/WorksView.tsx`, `src/components/TweaksView.tsx`, `src/components/RagKnowledgeView.tsx`, `src/components/OnboardingModal.tsx`, `src/index.css`, `src/utils/__tests__/*`, `release/TianBangBang-v1.7.0-universal-release.apk`, `PROJECT_REPORT.md` | 响应用户指示在安卓模拟器实机排查并自主修复真机 CORS 阻塞及多项视觉、交互与家常菜实操细节短板 |
| 2026-12-10 | **v1.7.0 新增「搭一搭」全品类食材搭配专区 + 导航优化**：1) 底部导航调整为 `配方｜搭一搭｜记录｜智库｜烤箱`，新增 `RecordsView` 顶部切换成品相册与微调本（老数据零迁移）；2) 新增离线搭配库与 `pairingEngine` 打分匹配引擎；3) 新增 `aiPairingService` 实现离线未命中自动 AI 现配与一键生成完整分步教程；4) 扩展 `家常料理` 分类、`savory` 兜底插画与 `1人食/2人份/4人份` 换算及 `storage.ts` 持久化兼容 | `docs/superpowers/specs/2026-12-10-ingredient-pairing-design.md`, `src/types/baking.ts`, `src/utils/bakingMath.ts`, `src/utils/storage.ts`, `src/data/ingredientPairings.ts`, `src/utils/pairingEngine.ts`, `src/utils/aiRecipeService.ts`, `src/utils/aiPairingService.ts`, `src/components/PairingView.tsx`, `src/components/RecordsView.tsx`, `src/components/RecipeIllustration.tsx`, `src/components/RecipeDetailView.tsx`, `src/components/RecipeListView.tsx`, `src/components/GuideSheet.tsx`, `src/App.tsx`, `src/utils/__tests__/*`, `android/app/build.gradle`, `PROJECT_REPORT.md` | 落地用户提出的“手头有食材/调料不知如何搭配好吃”的独立专区需求，覆盖从找搭配到进厨房实操的完整闭环 |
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
