# 轻焙 BakeLite 后端引擎与原生桥接代码审查及修复任务书（供 Sol 执行）

> **项目根目录**：`C:\Users\smart\.gemini\antigravity\scratch\bake-lite`  
> **技术栈**：React 19 + TypeScript 5 + Vite 6 + Tailwind CSS v4 + Capacitor 6 (Android 7.0–15) + Vitest  
> **任务目标**：全面审查本项目「后端核心引擎层（AI 协议与模型降级、RAG 检索引擎、持久化存储与备份、数学换算引擎、图片压缩、搜索过滤、设备/音频桥接）」以及「安卓原生壳 (`MainActivity.java` / `AndroidManifest.xml`)」中潜在的真实 Bug、边界异常、并发/超时风险、内存/存储溢出风险与逻辑漏洞，并**直接就地修改代码 + 补充单元测试 + 通过 `npm test` 与 `npm run build`**。

---

## 1. 本次重点审查目录与文件清单

| 模块 | 文件路径 | 核心职责 |
| :--- | :--- | :--- |
| AI 引擎与协议适配 | `src/utils/aiRecipeService.ts` | 智谱 BigModel（优先 `glm-5.3-flash`，额度用完/限流自动切 `glm-4-flash-250414` → `glm-4-flash`）、DeepSeek/OpenAI 兼容调用、双角色提示词（主厨暖暖 / 专家陈师傅）、JSON 解析、烘焙科学校验、封面生图 |
| 本地离线 RAG 引擎 | `src/utils/ragEngine.ts`、`src/data/ragKnowledgeBase.ts` | 28 篇 100% 纯中文烘焙智库、分词与同义词扩展、BM25 打分、`buildRagContextForDeepSeek()` |
| 持久化与脱敏备份 | `src/utils/storage.ts` | `localStorage` 状态读写、Schema v3 升级合并、内置默认智谱/生图配置回落、JSON 脱敏导出与导入恢复 |
| 配方搜索与换算引擎 | `src/utils/recipeSearch.ts`、`src/utils/bakingMath.ts` | 跨分类精准搜索、内置+自定义常备模具面积倍率换算、离散鸡蛋取整、三级温控优先级、烤箱温差反推与漂移检测 |
| 图片压缩与作品存储 | `src/utils/imageUtils.ts` | 前端 Canvas 压缩实拍成品照为本地 DataURL |
| 设备与音频桥接 | `src/utils/kitchenDevice.ts`、`src/utils/logger.ts` | 原生/Web 闹钟响铃止铃、WakeLock 常亮、语音口令、系统返回键桥接、滚动日志 |
| 安卓原生壳 | `android/app/src/main/java/com/bakelite/kitchen/MainActivity.java`、`android/app/src/main/AndroidManifest.xml` | Android 15 `WindowInsets` 安全区避让、边缘侧滑返回、物理音量键翻页、原生闹钟通道响铃与马达震动 |

---

## 2. 请重点排查的 7 类高价值风险点

1. **AI 请求超时、网络中断与智谱降级闭环 (`aiRecipeService.ts`)**：
   - `fetch()` 是否有合理的 `AbortController` 超时保护（防止弱网或 `glm-5.3-flash` 推理卡死导致界面无限转圈；超时时是否也能自动降级到 `glm-4-flash`）？
   - 智谱返回 HTTP `200` 但内含 `{ error: { code: ... } }` 或 `content` 为空、或因 `tools: [web_search]` 触发 400/500、或 `tryGenerateCoverImage` 超时拖慢整个配方生成时，是否处理稳妥？
   - 封面生图返回的临时外链 URL 如果后续过期，或请求慢时，是否有超时兜底（如 12~15 秒内未返回即降级本地封面，不拖垮整体体验）？
   - `normalizeAndAuditAiRecipe` 中对 AI 返回的异常字段（如负数、NaN、重复 `id`、越界 `stepIndex`、空 `ingredientIds`）是否全部安全防御？
2. **本地存储配额溢出与状态并发 (`storage.ts` / `imageUtils.ts` / `App.tsx`)**：
   - 用户在「成品区」上传多张照片后，`localStorage`（通常 5MB 上限）可能抛出 `QuotaExceededError`：`saveAppState` 失败时前端是否能感知并给出友好提示，而不是静默丢失数据？
   - `loadAppState` / `parseBackupJson` 对历史脏数据、缺失嵌套字段（如 `oven.prefs`、`oven.ownedMoldIds`、`oven.traits`）、非法 `works` 条目、非法 `session`（例如指向已删除的自定义配方）是否做了深度清洗校验？
   - `mergeAiConfigWithDefaults` 在用户想主动清空/切换 DeepSeek 或覆盖升级时的逻辑是否无死角？
3. **RAG 检索引擎与中文匹配 (`ragEngine.ts`)**：
   - 中文单字/短词查询、标点干扰、英文大小写、同义词循环或冗余打分是否存在误召回或漏召回？
   - `ragKnowledgeBase.ts` 严格约束：**用户可见字段必须 100% 纯中文，禁止任何 2 字母以上英文单词或英文单位**（已有正则单测守门）。
4. **数学换算与自定义模具边界 (`bakingMath.ts`)**：
   - `scaleIngredient` 在极小倍率或小数食材（如 `0.5` 或 `1` 滴柠檬汁 / `2g` 盐）时是否会出现舍入失真或意外归零？
   - `calculateRecommendedBakeParams` / `detectOvenDriftSuggestion` / `computeCustomMoldFactor` 对非法数值（`NaN`、`0`、负数）是否完全防御？
5. **安卓原生闹钟与生命周期 (`MainActivity.java` & `kitchenDevice.ts`)**：
   - `startNativeAlarm` / `stopNativeAlarm` 在快速连续触发、切后台、锁屏、或无闹钟铃声设备上是否有资源泄漏（`ToneGenerator` / `Ringtone`）或空指针风险？
   - `dispatchKeyEvent` 拦截音量键与 `WebView` 销毁时的状态安全。
6. **全局计时器状态更新 (`App.tsx`)**：
   - React `StrictMode` 或 `setTimers` updater 函数内直接触发副作用（`setAlarmTimer` / `playKitchenAlarmSound` / `speakKitchenFeedback`）是否存在双触发隐患？请重点检查并改成无副作用纯更新 + `useEffect` 或 `ref` 精确触发！
7. **类型与安全合规**：
   - **严禁在任何日志、导出备份 JSON、报错文本或文档中泄露/打印任何 API Key 明文**。
   - **禁止改动产品边界**（不做社区/电商/账号登录），禁止在内置微调本预置假数据，保持现有中文 UI 风格与交互体验。

---

## 3. 交付验收标准（Done Definition）

1. **直接修复代码**：发现的每一个高/中优先级问题均直接完成最小且干净的代码修改（不要只给建议不动手）。
2. **补充单元测试**：为本次修复的每个关键 Bug/边界场景补充 Vitest 单测（如智谱超时降级、存储配额/脏数据校验、计时器防重复副作用、AI 异常字段清洗等）。
3. **验证全部通过**：
   - `npm test` 全部通过（0 failed）
   - `npm run build`（`tsc -b && vite build`）零报错通过
   - 若改动了 `MainActivity.java`，确认 Java 语法完全兼容 Android SDK 35 + JDK 17。
4. **简洁回报**：回复中按「发现的问题 → 已做的修改（含文件与行号）→ 新增测试与验证结果」三段清晰汇报，无需客套。
