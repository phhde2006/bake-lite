# 甜帮帮 项目汇报文档（v2.0.1）

> **项目定位** 甜帮帮面向居家烘焙与料理，提供 Android APK 与 PWA。`v2.0.1` 正式包为 `com.bakelite.kitchen`，版本码 18，30.56 MiB。预览包使用独立的 `com.bakelite.kitchen.preview`。支持 530 款离线配方、食材搭配、30 款精选备料试算、倒排计划、制作快照与可选的 Android 后台提醒。
> **视觉风格**：温暖治愈奶油日系风（`#FBF6EE` 鲜奶油暖纸底 + `#2B1F17` 深烘浓缩主字，对比度 14.3:1 AAA，深焦糖主按钮 `#9E4615` 对比度 ~6.3:1）。

---

## 1. 项目架构图

```mermaid
flowchart TD
  AndroidShell["安卓原生壳 MainActivity.java + KitchenReminders.java + KitchenTimerReceiver.java (WindowInsets避让 / 后台精确闹钟与锁屏可见通知 / 升级与重启恢复 / 音量键翻页 / 分块备份导出)"] --> WebView["Capacitor 6 本地离线 WebView"]
  WebView --> App["全局状态与 5 Tab 导航容器 App.tsx"]

  subgraph UI["精简界面层 src/components/"]
    Tab1["配方画册首页 RecipeListView.tsx (精准搜索 + 10大甜品与家常分类 + 渐进分页)"]
    Tab2["搭一搭食材搭配专区 PairingView.tsx (单品找搭档 + 清冰箱)"]
    Tab3["记录合并容器 RecordsView.tsx (成品相册 WorksView + 微调本 TweaksView)"]
    Detail["换算/备料与跟做成品上传 RecipeDetailView.tsx (烘焙模具 / 料理1-2-4人份)"]
    Cook["厨房实操模式 CookingModeView.tsx (含响动测试+完成拍成品)"]
    Tab4["全中文智库 RagKnowledgeView.tsx (离线+专家陈师傅直达)"]
    Tab5["烤箱/常备模具/AI设置 OvenProfileView.tsx"]
    Overlays["首次引导 OnboardingModal / 独立指南 GuideSheet / 主厨暖暖抽屉 AiRecipeCreatorSheet"]
  end

  subgraph Domain["核心数据与引擎层"]
    Data["530款全离线实拍甜品配方 / 20组离线食材搭配库 / 28篇纯中文RAG智库"]
    Search["精准配方搜索过滤 src/utils/recipeSearch.ts"]
    PairEng["离线食材搭配打分引擎 src/utils/pairingEngine.ts"]
    AiPair["AI实时搭配与家常教程生成 src/utils/aiPairingService.ts"]
    AiSvc["AI主厨暖暖/专家陈师傅引擎 src/utils/aiRecipeService.ts (自动调用本地RAG)"]
    Math["模具/家常人份与温差引擎 src/utils/bakingMath.ts + formula.ts + recipeModel.ts + timers.ts"]
    Plan["库存盘点与倒排计划 src/utils/pantry.ts + mealPlan.ts"]
    Rag["本地离线RAG与上下文构建 src/utils/ragEngine.ts"]
    ImgUtil["前端轻量照片压缩 src/utils/imageUtils.ts"]
    Device["原生闹钟响铃震动与设备桥接 src/utils/kitchenDevice.ts"]
    Storage["脱敏序列化与兼容校验 src/utils/storage.ts (Schema v4 / v1.8.1 平滑升级)"]
    IdbStore["大容量分离持久化 src/utils/idbStorage.ts (IndexedDB kv+media / 无损迁移)"]
    NativeBk["跨端分块导出与系统分享 src/utils/nativeBackup.ts"]
    SwCache["PWA 离线双桶缓存 public/sw.js (壳缓存 + 独立食谱配图缓存)"]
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
  Detail --> Plan
  Detail --> ImgUtil
  Cook --> Math
  Cook --> Plan
  Cook --> Device
  Cook --> ImgUtil
  Tab3 --> ImgUtil
  Tab3 --> Math
  Tab4 --> Rag
  Tab4 --> AiSvc
  Tab5 --> Math
  Tab5 --> Storage
  Tab5 --> IdbStore
  Tab5 --> NativeBk
  Tab5 --> Logger
  IdbStore --> Storage
  Rag --> Data
  App --> Data
  App --> IdbStore
```

---

## 2. 文件职责说明

| 目录 / 文件 | 核心职责 |
| :--- | :--- |
| `docs/superpowers/specs/2026-12-10-ingredient-pairing-design.md` | 「搭一搭」食材搭配专区完整设计规范（导航、交互、离线库、AI 闭环与异常兜底） |
| `src/data/ingredientPairings.ts` & `src/utils/pairingEngine.ts` | 20 组（6/8/6 双列对称）高频居家食材/调料/烘焙余料离线搭配库、3 组一键清冰箱热门组合与纯函数打分匹配引擎（支持别名归一、单品找搭档、多食材清冰箱、基础底料过滤与厨具/口味筛选） |
| `src/utils/aiPairingService.ts` | 独立 AI 食材搭配与一键生成完整教程服务（默认免多余联网检索提速、支持换一批去重、`AbortController` 取消、大白话错误映射，并按甜品/家常料理自动区分模具与 `1/2/4人份` 归一化） |
| `src/components/PairingView.tsx` & `src/components/RecordsView.tsx` | 独立一级「搭一搭」页面（离线可逛、轻盈吃法卡片、吸底悬浮加载/报错条、一键生成/直达教程）及「记录」单顶栏合并容器（顶部切换成品相册与微调本，老数据零迁移） |
| `release/TianBangBang-v2.0.0-universal-release.apk` | 已签名公开零密钥通用安卓 Release 安装包（`versionCode=17 / v2.0.0`，`30.55 MB` / `32,032,832` 字节，SHA-256 `48db14e855a78dbae961c62597470f3dafd7c88178ac0383ba6f7bb3a2c82420`，含 530 款全离线实拍图与清零教程，零内置密钥，通过 `apksigner verify` 与 `:app:lintVitalRelease`，同证书支持从 `v1.8.1` 无损覆盖升级）；本机另独立保留含本地默认 AI 的好友私发包 `TianBangBang-v2.0.0-friends-release.apk`（不上传公开仓库） |
| `src/data/recipes_500.json` & `public/recipes/library_singles/dessert_001..500.webp` | 扩充 500 款常见中西日式甜品纯中文结构化教程（`recipes-library` 独立拆包，已实现全库 0 配料缺口、0 食品安全告警、0 烤时冲突、0 未匹配定时）与对应 500 张暖奶油日系自然光 `720×450` 实拍单图 |
| `src/utils/formula.ts`、`recipeModel.ts`、`timers.ts`、`pantry.ts`、`mealPlan.ts` | 配方快照（支持历史成功复刻）、分步配料归组与总量提示、按截止时刻运行的计时器与停用旧预设隔离、30 款精选库存反算/采购单、以及上桌倒排计划 |
| `android/app/src/main/java/com/bakelite/kitchen/KitchenReminders.java` & `KitchenTimerReceiver.java` | Android 后台厨房计时通知引擎（幂等重建 `kitchen_timers` 通道、锁屏公开显示 `VISIBILITY_PUBLIC`、精确闹钟与回退调度、以及 `MY_PACKAGE_REPLACED`/`BOOT_COMPLETED` 自动重建） |
| `public/sw.js` | PWA 离线 Service Worker：分离 `bakelite-shell-__BUILD__` 应用壳缓存与 `bakelite-recipes-media-v1` 独立配方配图缓存，发版更新不清空已缓存离线食谱图 |
| `docs/甜帮帮_500种常见甜品素材库.xlsx` | 500 款新增甜品全量台账（含总览公式统计、500 种甜品清单、125 张四宫格生图计划、原 30 款去重基准，全量同步 `500/500 已出图` 与 `500/500 已完成教程`） |
| `src/utils/idbStorage.ts` | IndexedDB 大容量持久化引擎（`bakelite_kitchen_db`：`kv` 轻量元数据表 + `media` 独立图片表），支持旧版 `localStorage` 回读校验后无损自动迁移、双 32 位指纹增量写盘、删除成品自动清理孤儿图片与串行合并写队列，突破 5 MB 上限 |
| `src/utils/nativeBackup.ts` | 跨平台备份导出封装：安卓端通过 `BakeLiteNative` 按 256 KB 分块流式写入（低内存支持百兆级备份），支持免权限直存 `下载/甜帮帮`、Android 7~9 SAF 兜底与系统分享面板；Web 端回退 Web Share / Blob 下载 |
| `android/app/src/main/java/com/bakelite/kitchen/MainActivity.java` | 原生 Android 15 Edge-to-Edge 双色系统栏（顶 `#FBF6EE` / 底 `#FFFFFF`）与 `WindowInsets` 软键盘 (`Type.ime()`) 避让、系统边缘侧滑返回、物理音量键翻页、屏幕常亮、原生闹钟通道响铃与持续震动，以及**分块备份导出（Android 10+ `MediaStore.Downloads` 免权限直存、Android 7~9 `ACTION_CREATE_DOCUMENT` 兜底、`FileProvider` + `ACTION_SEND` 系统分享）** |
| `src/utils/kitchenDevice.ts` | 桥接 `BakeLiteNative.triggerKitchenAlarm` / `stopKitchenAlarm`，并在 Web 端预解锁共享 `AudioContext` 循环蜂鸣与震动 |
| `src/utils/recipeSearch.ts` & `src/components/RecipeListView.tsx` | 独立精准搜索过滤函数（输入关键词跨全分类精准匹配名称/副标题/原料/工具，彻底杜绝搜索“焦糖”时返回无关配方），完整兼容安卓中文输入法（`onChange`/`onInput`/`onCompositionEnd`）并配显式「搜索」与清空键 |
| `src/utils/ragEngine.ts` & `src/data/ragKnowledgeBase.ts` | 28 篇 100% 纯中文大白话离线烘焙智库（零英文单词与英文单位）；新增 `buildRagContextForDeepSeek()` 供 DeepSeek 在生成教程与联网诊断时自动检索作为 RAG 知识依据 |
| `src/utils/aiRecipeService.ts` | 智能兼容智谱 BigModel（`resolveChatEndpoint` + 原生 `tools: [{ type: 'web_search' }]`）与 DeepSeek/OpenAI 协议；定制双专业角色提示词：**首席居家甜品主厨「暖暖」**与**资深烘焙诊断与选品专家「陈师傅」**，全链路自动注入本地智库 RAG 与按需动态筛选的站内 530 款配方目录摘要，并调用封面生图接口为新教程配图 |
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
1. 用户进入底部「搭一搭」Tab：未选食材时直接展示 20 组离线精选单品（压箱底调料 / 冰箱常备 / 烘焙余料），点击即秒出搭配思路与吃法卡片。
2. 用户输入或快捷点选 1～8 样食材（支持折叠偏好筛选厨具/口味）并点击「帮我搭一搭」→ `matchOfflinePairings()` 先执行离线匹配（1 样走单品找搭档，≥2 样走清冰箱打分并拆分「已有 / 再补」，自动过滤油盐葱姜蒜等基础底料）。
3. 离线未命中或用户点击「换一批（AI 现配）」→ `generatePairingIdeasWithAi()` 复用内置默认模型回退链实时返回 1 句短公式 + 3～4 张不重复吃法卡片（支持取消与 45 秒慢网提示）。
4. 点击任意卡片的「生成教程 →」→ 若配方库已有同名教程直接跳转详情；否则 `generatePairingRecipeWithAi()` 生成完整分步教程（家常菜自动归入 `家常料理` 分类、`1/2/4人份` 换算与 `savory` 兜底插画，甜品走烘焙模具审计），自动存入本地配方库并打开详情页，点返回无缝回到搭配卡片。

### 3.5 大容量离线存储迁移与安卓原生备份导出/恢复链路
1. **启动水合与无损迁移**：`App.tsx` 启动时先展示 `#FBF6EE` 暖纸底壳并阻塞写入，等待 `hydrateAppState()` 完成；若首次从旧版（v1.0~v1.7.1）覆盖升级，自动读取旧 `localStorage['bakelite_app_state_v2']`，将内联图片拆入 IndexedDB `media` 表、轻量元数据存入 `kv` 表，**回读核验照片与自定义配方条数 100% 一致后**才释放旧 5 MB `localStorage` 空间；任何异常均原样保留旧数据不丢失。
2. **增量持久化与空间回收**：用户每次操作触发 `persistAppState()` → 串行合并队列在单次 `readwrite` 原子事务中仅写入指纹发生变化的图片，并同步删除已移除成品/配方的孤儿媒体记录。
3. **原生分块导出与系统分享**：用户在「烤箱 → 导出备份」查看脱敏摘要与体积后，点「保存到手机「下载/甜帮帮」」或「分享给微信 / 网盘保存」→ `exportBackupFile()` 按 256 KB 分块流式调用 `MainActivity` 原生桥写入缓存文件 → Android 10+ 免权限通过 `MediaStore.Downloads` 写入 `下载/甜帮帮/甜帮帮_备份_*.json`（Android 7~9 自动拉起系统保存选择器），或通过 `FileProvider` + `ACTION_SEND` 调起系统分享面板。
4. **安全恢复确认**：点击「恢复备份」（兼容微信/网盘的 `.json`/`text/plain`/`octet-stream` MIME 类型）→ `parseBackupJson()` 校验清洗后弹出「确认恢复这份备份？」摘要弹窗，确认后无损写入 IndexedDB。

---

## 4. 测试用例与校验结果

### 执行命令
```powershell
node scripts/audit_recipe_steps.mjs
npm test -- --maxWorkers=2
npm run build:preview
gradle :app:compilePreviewJavaWithJavac :app:compileReleaseJavaWithJavac :app:lintVitalPreview --no-daemon
```

### v2.0.1 复测（2026-12-27）

17 个测试文件共 565 项通过。浏览器交接回归 7 组通过，预览场景 39 项通过。扩展库 500 款共 2,156 步逐步核对，3 个历史基线各有 1,685 组可导入。Android 15 隔离环境验证了覆盖升级、旧配置确认、历史快照和后台通知后的连续提醒。未做厂商真机、实体扬声器、线上 AI 服务或实物试烤验证。复测方法见[回归对照](docs/REGRESSION.md)。

### 实测结果（2026-12-25）
- **500 款扩展库全量结构与安全审计（`audit_recipe_steps.mjs`）**：
  - `recipes: 500`、`steps: 2,156`、`timerPresets: 1,516`、`explicitTimes: 1,097`
  - **`recipesWithGaps: 0`**（由 41 清零）、**`ingredientsWithoutStep: 0`**（由 56 清零）、**`invalidReferences: 0`**、**`structuralErrors: 0`**、**`safetyWarnings: 0`**（由 94 清零）、**`unmatchedTimes: 0`**、**`bakeConflicts: 0`**（由 1 清零）。
- **单元测试（Vitest：16 个测试文件，551 / 551 全部通过）**：
  - `recipeReview.test.ts`（208/208 通过）：覆盖全库 500 款零未分配配料、零食品安全告警、全免烤箱食谱生料熟制断言、全部带烤温配方主烤秒数零冲突、分步用量提示、冷却排程与旧泡芙快照向后兼容。
  - `timingReview.test.ts`（158/158 通过）：逐条锁定扩展库步骤计时顺序、分段烘烤累加、旧快照补齐、空气炸锅独立温控，以及 `lib_135`/`lib_381` 排程无重复冷藏等待断言。
  - `backupIntegrity.test.ts`（18/18 通过）与 `idbAndBackup.test.ts`（18/18 通过）：含 **`v1.8.1`（Schema v3）覆盖升级全场景回归用例**（孤儿微调、AI 搭菜重名配料 ID、内置配方会话升级、删除自建配方/模具后残留悬空 `session` 平滑清理），以及 `localStorage` 降级模式下导入完好备份解锁只读验证（Schema v4 仍维持严格防损拦截）。
  - 其余 12 组测试（`generatedRecipeIntegrity` 47、`kitchenRelease` 19、`aiRecipeService` 16、`review` 13、`bakingMath` 13、`storage` 12、`aiPairingService` 6、`pairingEngine` 6、`ragEngine` 5、`timerDelivery` 5、`batchB` 4、`recipeSearch` 3）全部通过。
- **浏览器回归、双 APK 验签与 Android 15 模拟器实测**：
  - `npm run build:preview` 零报错；Playwright `python scripts/preview_smoke.py --timers` 全部 **39/39 项通过**（含 36 处定时点击与零密钥隔离验证）。
  - Android Gradle（JDK 17 / SDK 35 / Gradle 8.10.2）：`:app:assembleRelease`（含缺失 `keystore.properties` 防无签名构建门禁）与 `:app:lintVitalRelease` 均 `BUILD SUCCESSFUL`；公开零密钥正式包 `TianBangBang-v2.0.0-universal-release.apk`（`32,032,832` 字节，SHA-256 `48db14e855a78dbae961c62597470f3dafd7c88178ac0383ba6f7bb3a2c82420`）与本机好友专用包 `TianBangBang-v2.0.0-friends-release.apk` 均通过 `apksigner verify` 正式验签（证书指纹 `96b8eace...85b2e94` 与 `v1.8.1` 一致）；APK 内全文件扫描确认公开包零个人密钥泄露（0 命中），`LICENSE.txt` 与 `sw.js` 注册完整打入。
  - Android 15 隔离模拟器（`TianBangBang_API35`）已完成 `v1.8.1 → v2.0.0` 同证书覆盖升级实测（0 崩溃、0 白屏、0 只读锁死、`KitchenTimerReceiver` 实测收到 `MY_PACKAGE_REPLACED` 广播）及 Preview 并存验证。

---

## 5. 运行日志说明

- **存放位置**：本机 `localStorage` 键 `bakelite_runtime_logs_v1`（滚动保存最新 80 条），可在软件内 **「烤箱 → 日志」** 直接查看或清空。
- **日志级别**：
  - `INFO`：`Storage` 旧数据迁入大容量存储记录、`Backup` 原生导出保存与系统分享记录、`Alarm` 安卓原生闹钟响铃与震动触发记录、`AiPairing` 食材搭配与一键建教程调用记录、`AiRecipe` 主厨暖暖调用与自动 RAG 命中数、`AiRag` 专家陈师傅调用与 RAG 命中数、`LocalRAG` 离线检索记录。
  - `WARN`：`enable_search` 或 `response_format` 参数自动降级重试、生图失败回退内置封面。
  - `ERROR`：本地存储异常或 DeepSeek 接口网络/鉴权失败。
- **常见排查方式**：
  - **测试计时器响铃与震动**：进入任意配方开始制作 → 点步骤中的「一键启动计时」→ 点顶部计时胶囊 → 点「测 3 秒响动」，3 秒后手机会通过闹钟通道响铃并持续震动，点「知道了」立刻停止。
  - **智库或 AI 专家提示未配密钥**：可在当前弹窗或智库页内直接粘贴 DeepSeek 密钥并一键继续，无需跳转丢失已输入的关键词。

---

## 6. 修改记录

| 日期 | 改动内容 | 涉及文件 | 变更原因 |
| :--- | :--- | :--- | :--- |
| 2026-12-27 | **v2.0.1** 修复配方迁移、快照恢复、缺损备份覆盖、多计时提醒和四处图示。取消默认凭据，替换历史附件，更新构建校验与回归测试。 |
| 2026-12-25 | **v2.0.0 正式版发布（公开零密钥签名包 + 本机好友专用包分离分发）**：1) 将 `package.json`、`package-lock.json` 版本号由 `2.0.0-rc.1` 正式提升为 `2.0.0`，`android/app/build.gradle` 中预览后缀收口为 `-preview`（正式包保持 `com.bakelite.kitchen`、`versionCode=17`、`versionName="2.0.0"`）；2) 执行全量复验：`audit_recipe_steps.mjs` 全 0 告警、Vitest 16 文件 **551/551 通过**、Playwright `preview_smoke.py --timers` **39/39 通过**、Gradle `:app:assembleRelease` 与 `:app:lintVitalRelease` 零报错；3) 严格分离构建并验签两份同证书正式安装包：公开零密钥版 `TianBangBang-v2.0.0-universal-release.apk`（`30.55 MB`，APK 内零个人密钥扫描 0 命中，用于 GitHub Release 公开发布）与本机好友私发版 `TianBangBang-v2.0.0-friends-release.apk`（仅留本机，不上传公开仓库）；4) 同步全站发版与交接文档，推送 `main`、打 Tag `v2.0.0` 并发布 GitHub Release | `package.json`, `package-lock.json`, `android/app/build.gradle`, `CHANGELOG.md`, `README.md`, `PROJECT_REPORT.md`, `HANDOFF.md`, `PROJECT_CONTEXT.md`, `TODO.md`, `docs/NEXT_AI.md`, `release/TianBangBang-v2.0.0-universal-release.apk`, `release/TianBangBang-v2.0.0-friends-release.apk` | 完成 `v2.0.0` 正式版本收口与 GitHub Release 公开安全发布 |
| 2026-12-25 | **第二轮预发布只读审查阻断项收口（悬空会话防锁死 + 降级备份解锁 + 排程去重 + 签名门禁）**：1) **P0 `storage.ts`**：针对 `v1.8.1` 删除自建配方/自建模具残留的合法结构悬空 `session`，在 `hasIncompleteRecords` 中按 `version < 4` 平滑放行清理，消除升级后误锁只读或拒收旧备份的风险（Schema v4 仍严格拦截）；2) **P1 `idbStorage.ts`**：放开 `localStorage` 降级模式下显式导入合法备份解锁 `incomplete` 只读状态，并在写盘成功后重置 `locked = null`；3) **P2 `mealPlan.ts`**：移除 `lib_381` S2 重复冷藏等待与 `lib_135` 过时「冷藏过夜」硬编码项，与 `923cad2` 新定时对齐；4) **P2 `android/app/build.gradle`**：为 `packageRelease`/`assembleRelease`/`bundleRelease` 增加缺失 `keystore.properties` fail-fast 门禁，杜绝误产未签名正式包；5) 修正 `README.md` 过时数据缺口描述，扩充单测至 **551/551 通过**，通过 `preview_smoke.py --timers` 全量回归并重打验签双 APK | `src/utils/storage.ts`, `src/utils/idbStorage.ts`, `src/utils/mealPlan.ts`, `android/app/build.gradle`, `src/utils/__tests__/backupIntegrity.test.ts`, `src/utils/__tests__/idbAndBackup.test.ts`, `src/utils/__tests__/timingReview.test.ts`, `src/utils/__tests__/recipeReview.test.ts`, `README.md`, `PROJECT_REPORT.md`, `HANDOFF.md`, `TODO.md`, `CHANGELOG.md` | 解决第二轮只读预发布审查中所有确定性 P0/P1/P2 代码、构建与文档缺陷 |
| 2026-12-25 | **v2.0.0-rc.1 预发布评审阻断项全量清零（138 款食谱安全闭环 + 存储升级防锁死 + Android 后台提醒与 SW 缓存加固）**：1) **配方数据全量清零（共升级 138 款）**：修复 41 款缺引用与 94 款 `heatWarning` 配方（并集 126 款 + `lib_451`/`lib_381`），另顺手清除全库扫描发现的 6 款隐性生低粉（`lib_050/051/053/262/406/417`）与 4 款漏网未熟制免烤配方（`lib_170/264/402/462`）；剔除冷食中错误混入的生低粉与生鸡蛋、补齐糯米糍/冰皮/团子/烤大福/发糕/柠檬凝乳/卡仕达/巴斯克的蒸煮煎烤熟制步骤、将不明碱水替换为安全食用小苏打沸水烫煮；`audit_recipe_steps.mjs` 实现 **0 缺口、0 食品安全告警、0 烤时冲突、0 未匹配定时**；2) **修复 P0 `v1.8.1` 升级只读锁死 Bug**：更新 `storage.ts`（`normalizeState` 与 `hasIncompleteRecords`），在升级 `version < 4` 旧数据时平滑兼容 `v1.8.1` 已删自建配方遗留的孤儿 `tweaks`、`aiPairingService` 重名配料 ID/步骤重复引用及内置配方升级后的会话步骤与勾选列表，避免升级后锁死只读或拒收合法旧备份（同时保持 Schema v4 严格校验不变）；3) **修复 P1 Android 后台计时缺陷**：`KitchenReminders.java` 抽取 `ensureChannel()` 在 `setEnabled`/`refresh`/`notifyDue` 幂等建通道防备份恢复静默丢通知，将锁屏可见性改为 `VISIBILITY_PUBLIC`；`AndroidManifest.xml` 为 `KitchenTimerReceiver` 增加 `MY_PACKAGE_REPLACED` 与 `BOOT_COMPLETED`（含 `RECEIVE_BOOT_COMPLETED` 权限）实现升级/重启自动重排闹钟；4) **修复 P2 缓存/版本/设置细节**：`public/sw.js` 拆分独立 `bakelite-recipes-media-v1` 图片缓存防止壳更新清空离线食谱图；`android/app/build.gradle` 将 `-rc.1` 移入 `preview` 的 `versionNameSuffix`，保证 Release `versionName` 为 `2.0.0`；`OvenProfileView.tsx` 在未预置密钥时改显示「重置地址」（保留已填密钥）防误清；5) 同步强化全部测试至 **16 文件 547/547 通过**，并通过 `build:preview` 与 Android Preview/Release Java 编译及 `lintVitalPreview` 校验 | `src/data/recipes_500.json`, `src/utils/storage.ts`, `src/components/OvenProfileView.tsx`, `public/sw.js`, `android/app/build.gradle`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/java/com/bakelite/kitchen/KitchenReminders.java`, `src/utils/__tests__/recipeReview.test.ts`, `src/utils/__tests__/timingReview.test.ts`, `src/utils/__tests__/aiRecipeService.test.ts`, `src/utils/__tests__/backupIntegrity.test.ts`, `src/utils/__tests__/idbAndBackup.test.ts`, `scripts/preview_smoke.py`, `PROJECT_REPORT.md`, `docs/DATA_REVIEW.md`, `HANDOFF.md`, `TODO.md`, `CHANGELOG.md` | 落地发布前只读审查识别的全部高优数据安全缺口与 P0/P1/P2 工程缺陷，扫清 `v2.0.0` 正式发版前阻断项 |
| 2026-12-22 | **v1.8.1 全量 500 份新增食谱计量深度审计热修 + 自动化防线**：1) 逐条核对原方与步骤，精准修正 **44 张蛋类离散异常**（36 张全蛋液 `50/100个` → `50g/100g` + 新手颗数备注，3 张分蛋配方 `lib_005/136/315` → `2个`，2 张蛋黄 `lib_040/059` → `100g`，2 张咸蛋黄 `lib_069/445` → `50g/30g`，移除 `lib_330` 步骤未使用的多余鸡蛋）；2) 同步清零同源“克重误标为离散单位”隐患：127 处吉利丁片 `5/10/15片` → `5/10/15g`、90 处盐/香草精/炼乳等 `勺` 异常 → `g/ml`、16 处奥利奥/栗子/草莓/棉花糖等 `个/颗` → `g`、9 处模糊单位修正、14 处非食材工具移入 `tools`、5 处步骤正文内部编号（`i1..i8`）泄露与 9 处步骤数量描述同步修正；3) 在 `bakingMath.test.ts` 新增全量 530 款配方计量合理性单测防线（73/73 全绿）；4) 升级 `versionCode=16 / v1.8.1`，签发验签 `TianBangBang-v1.8.1-universal-release.apk` 并发布 GitHub Release | `src/data/recipes_500.json`, `src/utils/__tests__/bakingMath.test.ts`, `android/app/build.gradle`, `README.md`, `CHANGELOG.md`, `PROJECT_REPORT.md`, `release/TianBangBang-v1.8.1-universal-release.apk` | 响应用户发现新增 500 份食谱中 42 张鸡蛋写为 50/100 个的问题，顺藤摸瓜根治全部同源离散单位误标与步骤残留，杜绝误导烘焙新手 |
| 2026-12-22 | **v1.8.0 530 款全离线实拍甜品大全集正式发布**：1) 在首批 300 款基础上再扩充 200 款常见甜品，形成总计 **500 款新增常见甜品**（10 大类 × 50 款，与原 30 款零重复、全库零重名，合计 **530 款全离线内置配方**），完成 125 张四宫格与 **500/500 张 `720×450` 实拍单图 WebP**（`23.45 MB`，零水印、零白边，四宫格原图仅归档 D 盘不占安装包体积）及 4 表联动 Excel 台账同步；2) 为全部 500 款甜品生成并通过全量体检审计的纯中文结构化教程 `src/data/recipes_500.json`（含模具基准、克重原料、步骤温度计时与防翻车要点）；3) 扩展 `中式糕点 / 中式糖水 / 糖果小吃` 三大分类与持久化白名单，配方画册接入渐进分页（36 款/页）并移除卡片 `AI` 角标，优化专家陈师傅动态检索 40 款相关配方摘要，Vite 将大配方库拆分为独立 `recipes-library` chunk；4) 升级至 `versionCode=15 / v1.8.0`，72/72 单测全绿，签发并通过 `apksigner` v2 验签 `release/TianBangBang-v1.8.0-universal-release.apk`（`30.46 MB`），更新文档并发布 GitHub Release `v1.8.0` | `src/data/recipes_500.json`, `src/data/recipes.ts`, `src/types/baking.ts`, `src/utils/storage.ts`, `src/utils/aiRecipeService.ts`, `src/components/RecipeListView.tsx`, `src/components/GuideSheet.tsx`, `src/components/AiRecipeCreatorSheet.tsx`, `vite.config.ts`, `public/recipes/library_singles/dessert_001.webp..dessert_500.webp`, `docs/甜帮帮_500种常见甜品素材库.xlsx`, `android/app/build.gradle`, `src/utils/__tests__/bakingMath.test.ts`, `src/utils/__tests__/recipeSearch.test.ts`, `README.md`, `CHANGELOG.md`, `PROJECT_REPORT.md`, `release/TianBangBang-v1.8.0-universal-release.apk` | 满足用户扩充 500 款常见甜品实拍图与对应完整教程、打包新版本安卓正式安装包并发布至 GitHub 的需求 |
| 2026-12-22 | **移除配方卡片右上角 `AI` 提示角标 + 扩充 300 种常见甜品素材库（75 张四宫格 + 300 张单图）**：1) 修改 `RecipeListView.tsx` 移除卡片右上角黑底 `AI` 角标（同时所有已微调配方正常显示「已微调」），通过 `tsc --noEmit` 与 72/72 单元测试；2) 梳理与现有 30 款零重复的 300 种常见甜品（10 大类 × 30 款），生成带动态统计公式的 Excel 记录表并双份存档；3) 按甜帮帮暖奶油日系自然光实拍风与无文字无水印规范，通过 `gpt-image-2.6-flare` 分批（每批 ≤ 10 次请求）完成全部 75 张 2×2 四宫格 WebP（`1536×1024`，共 19.41 MB）双份落盘并回写 Excel 出图状态；4) 智能检测中缝白线并去白边，将 75 张四宫格无损裁切为 300 张 `720×450` 单图 WebP（共 15.02 MB，0 白边告警）并附带 `单图索引.csv` 双份归档 | `src/components/RecipeListView.tsx`, `docs/甜帮帮_300种常见甜品素材库.xlsx`, `public/recipes/library_grid/grid_01.webp..grid_75.webp`, `public/recipes/library_singles/dessert_001.webp..dessert_300.webp`, `PROJECT_REPORT.md` | 满足用户扩充 300 种常见甜品统一风格视觉素材库、切回单图并去除界面 `AI` 提示角标的需求 |
| 2026-12-10 | **v1.7.2 大容量本地存储（IndexedDB 媒体分离）+ 安卓原生备份导出与系统分享**：1) **突破 5 MB 照片存储上限**：新增 `src/utils/idbStorage.ts`，将成品照片与自建配方实拍封面剥离至 IndexedDB 独立 `media` 表、`kv` 表仅留轻量元数据；覆盖升级首次启动自动将旧版 `localStorage` 数据与照片无损迁入 IndexedDB 并校验回读，确认零丢失后再释放旧 5 MB 空间；写盘采用串行合并队列 + 双 32 位指纹增量更新 + 原子孤儿图片回收，避免高频操作卡顿与磁盘泄漏；2) **安卓原生备份保存与系统分享**：`MainActivity.java` 与 `src/utils/nativeBackup.ts` 实现 256 KB 分块流式导出（百兆备份低内存不 OOM），Android 10+ 通过 `MediaStore.Downloads` 免权限直存「下载/甜帮帮」、Android 7~9 自动兼容 SAF 系统保存选择器，并通过已有 `FileProvider` + `ACTION_SEND` 一键调起系统分享（发微信文件传输助手/网盘）；3) **烤箱页备份与恢复体验升级**：展示「大容量本地存储 · 照片 X 张 · 约 Y MB」状态条，移除导出抽屉内直接渲染大 JSON `<pre>` 的卡顿隐患改为清晰摘要卡片，恢复入口兼容微信/网盘 MIME 类型并增加恢复前二次确认抽屉防误覆盖；4) 升级至 `versionCode=14 / v1.7.2`，通过 72/72 单元测试、`apksigner` 正式签名校验及 Android 15 模拟器 6.16 MB 照片压测与原生保存/分享实机验证 | `src/utils/idbStorage.ts`, `src/utils/nativeBackup.ts`, `src/utils/storage.ts`, `src/App.tsx`, `src/components/OvenProfileView.tsx`, `android/app/src/main/java/com/bakelite/kitchen/MainActivity.java`, `android/app/build.gradle`, `src/utils/__tests__/idbAndBackup.test.ts`, `release/TianBangBang-v1.7.2-universal-release.apk`, `PROJECT_REPORT.md` | 彻底消除长期存图触碰 5 MB `localStorage` 上限及安卓 WebView 内网页 `blob:` 导出备份失效的两项数据安全隐患 |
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
