# 甜帮帮项目背景

2026-12-27 · `v2.0.1`（`versionCode=18`）

## 长期目标

甜帮帮曾用名轻焙 BakeLite、甜圈圈。它帮家庭用户查配方、按模具备料、跟做、记录实际参数和再次复刻。主要环境是手机厨房操作，手上有面粉、网络不稳定、进程可能被系统回收。关键操作须可离线完成，失败时优先保留原始数据。对话、图像和联网问答是按需使用的外部服务。

## 版本与架构

- 当前版本 `v2.0.1`，Android 版本码 `18`（公开 Release 为零密钥正式签名包，与 `v1.8.1` 同正式证书）。本地开发调试仍保留隔离预览变体 `com.bakelite.kitchen.preview`（后缀 `-preview`）。
- 前端为 React 19、TypeScript 5.8、Vite 6、Tailwind CSS 4，单元测试为 Vitest 3。使用 npm 锁文件。Android 为 Capacitor 6、Gradle 8.10.2、SDK 35，最低 API 24。工程 Java 兼容级别 17，本次使用 JDK 21 构建。
- 主要业务逻辑在本地 TypeScript 与 Android 原生桥中。仓库没有常驻应用服务器。远端 AI 接口由客户端按配置调用，测试使用模拟响应。

## 升级与发布约束

- 应用版本 `2.0.1`、配方结构修订 `2.0.0`、备份 v4 与 IndexedDB v1 分别演进。`scripts/generate_recipe_history.mjs` 固定读取 v1.8.1、预览提交 `ad39960` 和 v2.0.0，生成 137 款有结构变化的旧配方签名。后续改变食材身份、单位或步骤时保留这些基线并增加新修订。
- `legacyProgress` 保存旧步骤与勾选，预览版另存原始快照。仅在用户核对后按新版原方重算。历史计时独立按截止时间工作，旧版微调快照不直接用于新版复刻。
- `usableAiConfig` 只向联网入口提供已由用户确认的密钥。确认状态只在本机有效。外部备份无法开启服务或替换本机凭据。客户端不再内置默认密钥。
- 正式 Web 构建拒绝非空旧密钥配置，生成 `public-build.json`。同步至 Android 后由 `verifyPublicWeb` 核对 HTML 和脚本摘要。预览资源与旧版资源不能直接打正式包。

## 目录与职责

```text
src/
  App.tsx                         启动恢复、页面切换、制作会话、保存队列
  components/                     配方、跟做、库存、计划、微调本、烤箱和问答
  data/recipes.ts                 30 款精选与扩展库入口
  data/recipes_500.json           500 款扩展配方
  types/baking.ts                 会话、快照、计时、库存与备份类型
  utils/                          计算、验证、持久化、离线检索和外部服务
  utils/__tests__/                单元与回归测试
public/sw.js                      网页离线缓存模板
vite.config.ts                    构建时写入实际资源路径与缓存版本
android/app/                      主 Activity、备份桥、计时调度与接收器、预览包标识
scripts/                          扩展库审查、合成备份、跨版快照与浏览器复测
docs/REGRESSION.md                两轮审查的旧编号、处理方式、验证边界
docs/DATA_REVIEW.md               扩展配方逐条待核实清单
docs/HANDOFF_QA.md                本地复现、环境与按证据分层的复测记录
```

## 数据流与关键接口

1. `recipes.ts → prepareRecipe → groupIngredients` 规范主糖、计时角色和状态图。制作总表从完整配料列表分组，步骤未引用的原料单列。模型给出的 ID、数量、单位、步骤引用需要校验。不要仅为消除警告添加没有事实依据的引用。
2. `bakingMath → createFormula → CookingSession.snapshot` 按模具、烤箱与微调生成本次快照。快照保存实际模具名称和倍率、各项用量、温度与逐项秒数。运行时计时另存至 `session.timers`。主烤、分段、预热与其他步骤采用不同计时规则。
3. `PantrySheet → studyStock / stockOptions` 按原料名称和单位管理库存，计算能做的尺寸和当前目标的缺口。整件向上取整，复合原料提示人工核对。采购勾选与库存更新分开，避免自动扣减用户物资。
4. `MealPlanner → planTasks / arrangeTasks` 从本次配方建立任务。已有秒数按分钟向上取整，操作时间为可编辑预留，缺少关键时间时先保存草稿。已完成的任务可跳过，预热可与相邻操作重叠。每款配方只保存一份计划。
5. `FinishDetails → applyMeasurements → TweakLog.snapshot → 复刻这一炉` 保留实际参数，用户主动记录的数值优先。旧记录缺少明细，不能推断为真实称量结果。点击历史成功版本不会自动改写默认版本。
6. `idbStorage.ts` 使用 `bakelite_kitchen_db` 的 `kv` 和 `media`。写入时比较 `revision`，冲突提示重新加载。旧 `localStorage` 键为 `bakelite_app_state_v2`。迁移后回读校验，异常时保留旧来源。备份格式版本 4 与 IndexedDB 数据库版本 1 分开管理。
7. `storage.ts → nativeBackup.ts → MainActivity.java` 处理导出和恢复。备份移除服务密钥，保留用户照片等个人内容。导入先校验再确认，等待写成功才更新结果。分块时不能拆开 UTF-16 代理对。

## 本轮新增的约束

- `ingredientUseSteps` 按 ID 记录全部使用环节。跨步原料只记一份总量，分组优先顺序是当前、后续、过去。无引用时进入待核对组。旧自建记录缺单位用「单位待核对」。不要对正文中的每份用量、时间和尺寸统一换算。
- `reviewNote` 解释配方疑点，`heatWarning` 在详情和制作页提示先核实工艺，阻止给出未经核实的整方温度建议。`heatSource: 'airFryer'` 跳过烤箱温差、慢预热和顶管提示。制作页、总表与计时改动要连同倒排、复刻、旧会话一起验证。
- `formulaForCooking` 以步骤号和预设 ID 对齐当前顺序。已记录秒数优先，新增预设按当前配方补入。只有列入 `retiredTimerIds` 的建议会被移除。不要改动已启动的 `session.timers` 或直接覆盖原始快照。
- `timerAlarmPayload → kitchenDevice → MainActivity → KitchenReminders` 以会话开工时间、计时 ID、截止时刻标识一次到期。原生端私有偏好仅保存调度所需的键、标签、截止时刻、通知标识和投递状态等，不搬运整份业务记录。只登记最近的闹钟，`KitchenTimerReceiver` 重新核对当下条目。前台与后台共享投递状态。设置入口见 `TimerReminders.tsx`，授权和调度状态不随业务备份迁移。
- `idbStorage.inspectIdbState` 检查元数据与实际图片行的对应关系。损坏、缺行、孤立行或版本冲突时保护原存储并提示。恢复前 `hasIncompleteRecords` 校验数量、步骤、计时与快照关联。导出剔除服务密钥和带凭据、查询参数或片段的服务地址，恢复保留已配置的本机服务。
- `generatedIngredients.ts` 是两条 AI 建方路径共用的数值、热源、步骤及配料归属校验。缺失的步骤映射用 0 表示待核对。缺少必要数量或单位时拒绝生成，烤温或烤时不完整时不生成默认烘烤建议。模拟响应通过后仍需独立验证外部服务。

## 使用边界

- 数据主键与 `recipeId`、配料 ID、步骤号、模具 ID 关联。重排、删除或重命名前先考虑旧进度、计时和历史快照。保留可读的历史回退路径。
- 预览包 `com.bakelite.kitchen.preview` 与正式包 `com.bakelite.kitchen` 各自存储。预览版使用本地调试证书，关闭调试开关。更换构建机可能无法覆盖旧预览包。勿用正式签名测试。
- Web 首次成功缓存后支持离线刷新。Android 内置资源与网页按需缓存图片是两套机制。联网能力的配置状态不能代表真实服务已连通。
- 遵守 [LICENSE](LICENSE)。密钥、签名、照片、日志、备份和本地构建产物不得随代码提交。

## 环境与验收

从仓库根目录用 `npm ci`、`npm test -- --maxWorkers=2`、`npm run build:preview` 建立基线。日常调试可运行 `npm run dev`。浏览器和安卓步骤见 [README](README.md)。「后端」相关变更需同时检查函数返回、落库结果、重开后的页面和备份往返。跨版本变更用合成旧数据，正式升级需单独验证。验收例子和未验证项见 [HANDOFF](HANDOFF.md) 和 [TODO](TODO.md)。
