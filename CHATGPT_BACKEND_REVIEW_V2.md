# 甜圈圈（原轻焙 BakeLite）v1.6.1 第二轮后端代码深度审查与修复任务书（供 ChatGPT / Sol 执行）

> **项目根目录**：`C:\Users\smart\.gemini\antigravity\scratch\bake-lite`  
> **当前版本**：`v1.6.1`（品牌已更名为「甜圈圈」，保留原包名 `com.bakelite.kitchen` 与本地存储键以兼容无损升级）  
> **上一轮基线**：`v1.5.0` 已通过第一轮 Sol 审查与 30/30 Vitest 单测。本轮聚焦 **`v1.5.1` → `v1.6.1` 新增改动引入的潜在风险** 以及 **全后端工具层的深层边界、内存、并发、取消信号、存储配额与异常处理缺陷**。  
> **硬性要求**：直接就地修复发现的真实问题、补充针对性 Vitest 单元测试，并确保 `npm test` 与 `npm run build` 全部零报错通过。**严禁读取、打印、记录或提交 `.env.local`、`android/keystore.properties` 或任何 API Key 明文**。

---

## 1. 本轮后端文件盘点与改动摘要

| 批次 | 文件路径 | 自 v1.5.0 后的主要变动 / 当前职责 |
| :---: | :--- | :--- |
| **批次 A（高优先）** | `src/utils/aiRecipeService.ts` | 新增外部 `AbortSignal` 与 `AiAbortError` 取消透传；`COVER_TIMEOUT_MS` 调整至 `30000`；`tryGenerateCoverImage` 放宽下载上限至 `10MB` 并调用 `compressImageBlobToDataUrl` 压缩大图；更新品牌提示词与断网实拍封面匹配规则 |
| **批次 A（高优先）** | `src/utils/imageUtils.ts` | 新增通用 `compressImageBlobToDataUrl(blob, maxEdge, quality)` 供成品拍照与 AI 生图复用 |
| **批次 A（高优先）** | `src/utils/storage.ts` | 默认智谱/生图配置改为通过 `import.meta.env.VITE_BAKELITE_*` 注入；备份 `app` 字段由 `轻焙 BakeLite` 更新为 `甜圈圈` |
| **批次 B（深度回归）** | `src/utils/ragEngine.ts` | 28 篇纯中文离线 RAG 检索引擎与 `buildRagContextForDeepSeek` |
| **批次 B（深度回归）** | `src/utils/recipeSearch.ts` | 配方跨分类精准搜索过滤 |
| **批次 B（深度回归）** | `src/utils/bakingMath.ts` | 内置+自定义模具倍率换算、小数保位、三级温控优先级、温差反推与漂移检测 |
| **批次 B（深度回归）** | `src/utils/kitchenDevice.ts`、`src/utils/logger.ts` | 原生/Web 闹钟响铃止铃、WakeLock、语音口令、侧滑返回桥接与滚动日志 |

---

## 2. 本轮重点排查清单（请逐项深挖并修复真实隐患）

### 批次 A：AI 引擎、图片压缩与持久化存储
1. **`aiRecipeService.ts` 取消信号与内存安全漏洞**：
   - `tryGenerateCoverImage` 中对 `first.b64_json` 执行 `atob()` 前**缺少字符串长度上限保护**（只检查了 `> 0` 和正则），若上游返回超长 base64（数十 MB）会导致正则回溯卡死或主线程 OOM！请补充明确长度上限与安全解码。
   - `tryGenerateCoverImage` 调用 `compressImageBlobToDataUrl` 时**未传入 `externalSignal`**，用户点「取消」后 Canvas 解码压缩仍在后台继续跑，甚至可能产生未捕获异步状态；此外请检查 `withRequestTimeout` 在超时和外部 `abort` 竞态下是否有 listener 泄漏或 unhandled rejection。
   - `diagnoseBakingWithDeepSeek` 目前尚未支持可选 `signal?: AbortSignal`，请评估是否补齐，以便专家诊断也具备规范的取消/防竞态能力。
   - `callDeepSeekCompletion` 中：当 `response.data?.error` 触发重试或模型降级时、`isZhipuQuotaOrLimitError` 对智谱错误码/HTTP 状态码判断、`extractJsonObject` 对含多段 JSON/嵌套代码块/注释文本的健壮性、`normalizeAndAuditAiRecipe` 在部分字段异常时的防御是否无死角。
   - `consultOrGenerateDessertWithAi` 当模型返回 `mode: "recipe"` 但配方步骤/原料缺损导致 `normalizeAndAuditAiRecipe` 抛错时，是否应有清晰报错或稳健容错。
2. **`imageUtils.ts` Blob 压缩健壮性与资源释放**：
   - `compressImageBlobToDataUrl` 应支持可选 `signal?: AbortSignal`（中止时立即清理 timeout / `onload` / `onerror` / `URL.revokeObjectURL` 并 reject）；
   - 对非图片 MIME（例如后端误返回 HTML/JSON 文本）或极端宽高比图片的防御、以及 Canvas 压缩后产出的 DataURL 体积兜底（防止极端图压缩后仍过大撑爆 `localStorage`）。
3. **`storage.ts` 环境变量缺省、配额与跨版本兼容**：
   - 当 `.env.local` 未配置（如开源克隆或无生图 URL 时 `DEFAULT_IMAGE_BASE_URL === ''`），`mergeAiConfigWithDefaults` 中 `builtinImage = !imageBaseUrl || imageBaseUrl === defaults.imageBaseUrl` 是否会导致意外覆盖或边界异常？请仔细核实！
   - `parseBackupJson` 必须同时无损兼容旧版 `轻焙 BakeLite` 与新版 `甜圈圈` 备份；检查 `normalizeState` 对 `customRecipes` 中超大/非法 `coverImage` DataURL、非法 `works`、`tweaks` 的防御。
   - 检查 `saveAppState` 在存储异常（含隐私模式 `SecurityError`、配额超限 `QuotaExceededError`）下的返回值和日志安全。

### 批次 B：RAG、搜索、换算、设备桥接与日志
4. **`ragEngine.ts` & `recipeSearch.ts`**：
   - 检查分词、正则特殊字符、空/纯空白/超长查询、同义词展开与打分排序是否有边界 bug 或性能隐患；严守 `ragKnowledgeBase.ts` 100% 纯中文红线（不得引入英文单词或单位）。
5. **`bakingMath.ts`**：
   - 检查自定义模具极端尺寸、负值/0/`Infinity`/`NaN`、小数克重换算、温度校准下限/上限边界、以及 `detectOvenDriftSuggestion` 在多条日志顺序错乱时的稳健性。
6. **`kitchenDevice.ts` & `logger.ts`**：
   - 检查 `Web Speech` / `AudioContext` / `WakeLock` 在页面隐藏切换（`visibilitychange`）、重复启停闹钟、无权限环境下的资源释放与异常处理；
   - 检查 `logger.ts` 在 `localStorage` 满额、并发写入或超长 `meta`（防止意外记录敏感信息或撑爆配额）时的截断与防御。

---

## 3. 约束与验收标准

1. **禁止破坏现有公开函数签名与既有 30 项单测契约**（可以向后兼容地增加可选参数如 `signal?: AbortSignal`）。
2. **禁止改动产品红线**：不引入社区/电商/登录、不预置虚假微调记录、不暴露真实 API Key（严禁读取或打印 `.env.local` / `keystore.properties`）。
3. **直接修改代码并补充新单元测试**，验证 `npm test` 全部通过且 `npm run build`（`tsc -b && vite build`）零报错。
4. **回报格式**：按「发现的问题 → 已做的修改（文件与关键改动）→ 新增测试与验证结果」简明输出。
