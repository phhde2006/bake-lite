# 甜帮帮开发交接

2026-12-27（UTC+8）· 甜帮帮 `v2.0.1` · Android `versionCode=18`

## 本次交接

交接基线为 `main` 的 `6519fb0`（`v2.0.0`）。编写本节时补丁、测试和交接文档尚在本地工作树。发布提交请以 `git rev-parse "v2.0.1^{commit}"` 和 [Release](https://github.com/phhde2006/bake-lite/releases/tag/v2.0.1) 核对。安装包为 `TianBangBang-v2.0.1-universal-release.apk`，32,042,855 字节，SHA-256 `01e1de7869e03ef7caf09e02c99187004cfc9290e86b3efd802ccd2235bdf49f`。

| 本轮问题 | 处理入口与验证 |
|---|---|
| 旧包带默认凭据 | `vite.config.ts` 拦截旧配置，`android/app/build.gradle` 校验正式资源清单。三个历史附件按原标签无密钥重建，旧下载地址均为 404，新包公开下载摘要匹配。旧配置由 `OvenProfileView` 逐项确认，导出不携带凭据。 |
| 旧版错勾与预览版快照 | `recipeHistory.ts` 和固定版本的 `recipe_history.json` 校验食材和计时。`RecipeUpgradeReview.tsx` 让用户核对用量、选择步骤再续做。历史快照只读，已有计时保留。三个来源共 5,055 组均可读。 |
| 多计时遗漏 | `App.tsx` 逐个领取到期事件，同轮合并播报，单独确认。Android 15 模拟器回收后台进程后第一条由系统送达，未确认时第二条触发前台振动。 |
| 缺字段覆盖 | `storage.ts` 拦截 v4 缺失、空值或类型错误的作品、配方和微调集合。合成照片测试核对 IndexedDB 版本、作品和媒体行数。 |
| 图示与过期断言 | 四步保留判断标准，移除翻拌图。浏览器分别验证换模、真实无警告入口与合成警告，逐项汇报失败。 |

本轮验证包括 565 项单测、7 组交接回归、39 个预览场景、500 款配方共 2,156 步、生产与预览构建、签名核对和 Android 15 隔离升级。复测命令和限制见[本轮对照](docs/REGRESSION.md)。服务商侧轮换与历史账单核查仍需凭据所有者完成。勿再分发以往带有默认服务的包。

以下按时间保留早期记录。构建、版本与待办以本节和 [TODO](TODO.md) 为准。

## 上一版修订和验收（2026-12-25）

| 范围 | 可复现的原因与处理 | 验证结果 |
|---|---|---|
| DATA-01 全量清零 | 修复全部 41 款缺引用 + 94 款 `heatWarning` 配方（并集 126 款）及 `lib_451`、`lib_381`，另清除全库扫描检出的 6 款隐性生低粉与 4 款漏网未熟免烤配方，合计升级 **138 款** | `node scripts/audit_recipe_steps.mjs` 输出 **0 缺口、0 无效引用、0 结构错、0 安全告警、0 烤时冲突、0 未匹配时长**；`recipeReview.test.ts` 新增全库零缺口与免烤箱熟制守卫断言 |
| P0 升级防锁死与降级恢复 | 修复 `v1.8.1` 遗留孤儿 `tweaks`、重名配料 ID、内置配方变化会话及**删自建配方/模具后悬空 `session`** 在 Schema v4 迁移时锁死只读的问题；同步修复 `idbStorage.ts` 在 `localStorage` 降级模式下导入合法备份无法解除 `incomplete` 只读锁的问题（Schema v4 仍维持严格校验） | `backupIntegrity.test.ts`（18/18）与 `idbAndBackup.test.ts`（18/18）全绿；Android 15 模拟器 `v1.8.1 → v2.0.0` 同证书覆盖升级零崩溃、零白屏、零只读锁死 |
| P1 安卓后台提醒 | 解决 `allowBackup="true"` 恢复后缺失 `kitchen_timers` 通道导致静默丢通知、锁屏隐私隐藏文案、以及升级/重启后闹钟丢失 | `KitchenReminders.java` 增加幂等 `ensureChannel()` 并切为 `VISIBILITY_PUBLIC`；`AndroidManifest.xml` 增加 `MY_PACKAGE_REPLACED`、`BOOT_COMPLETED` 与 `RECEIVE_BOOT_COMPLETED`；模拟器覆盖升级瞬间 logcat 实测触发 `KitchenTimerReceiver` |
| P2 排程、缓存与签名门禁 | 清除 `mealPlan.ts` 中 `lib_381` S2 重复冷藏与 `lib_135` 过时「冷藏过夜」硬编码；`public/sw.js` 拆出独立 `bakelite-recipes-media-v1` 桶；`android/app/build.gradle` 将 `-rc.1` 隔离至 `preview` 并新增缺失 `keystore.properties` 阻断无签名 Release 门禁；`OvenProfileView.tsx` 无默认密钥时显示「重置地址」；同步修正 `README.md` 过时缺口描述 | Vitest **16 文件 551/551 通过**；Playwright `preview_smoke.py --timers` **39/39 通过**；Preview 与 Release 双 APK 打包与 `apksigner verify` 通过 |

## 上一阶段修订和验收（2026-12-24，已合入 `d857e465`）

| 范围 | 可复现的原因与处理 | 验证或限制 |
|---|---|---|
| DATA-01 | 原表和步骤脱节，已有引用也可能对应错误工序。先处理 `lib_288`、`lib_451`、`lib_381`，再按操作、原料、时长与状态反查。总量与实际分次使用分开提示 | 500 款 2,207 步，85/135 降到 41/56。配方与原料 ID、原料名、用量、单位未变。具体缺口及两处计时疑问见[逐条清单](docs/DATA_REVIEW.md) |
| 计时与计划 | 原来只保存截止时间，过期加时也可能保持停止。增加可关闭的安卓通知、精确设置和延迟回退。复刻保留已有秒数并按新版顺序补入按钮。区分预热、并行浸泡、冷藏、放凉与重复等待 | Android 13 模拟器完成预览包覆盖安装。进程回收后、重开之前观察到两条独立系统通知，逐项确认撤销。手动强停没有通知，重开补报。厂商真机未验 |
| 数据保护 | 错误引用、图片行缺失、截断的数量快照等可能被部分读取后重新保存。加强元数据及图片行校验，异常时保留旧来源并提示。恢复保留本机已配置服务，导出过滤凭据 | 接手提交和新版共对比 530 款、1,685 组模具及历史记录、4,709 条计时。浏览器和模拟器均完成甜圈圈 v3 合成备份到 v4 往返。正式升级另验 |
| AI 与小屏 | 防止无效数量被跳过、单位默认为克、原份量分数被取整、删除空步骤后错位和无依据的烤温烤时。多计时托盘可滚动，配料步骤及总量可核对 | Vitest 共 16 文件 534 项通过。Edge Beta 验证窄屏、备份、续做及无密钥行为。AI 响应和语音依赖模拟，未调用真实服务 |

完整命令、设备条件、重试记录和证据边界见 [HANDOFF_QA](docs/HANDOFF_QA.md)。开发时先看 `git status --short --branch`，核对当前分支是否已包含上述修订。接手基线有 105 项单测，本轮修订有 534 项。

## 本轮文件入口

- [扩展库](src/data/recipes_500.json)、[配料归组](src/utils/recipeModel.ts)、[换算](src/utils/bakingMath.ts)、[快照](src/utils/formula.ts)、[排程](src/utils/mealPlan.ts) 和 [秒数](src/utils/timers.ts) 共同决定配方显示与续做。风险提示见 `RecipeNotice.tsx`、`RecipeDetailView.tsx`、`CookingModeView.tsx`。
- [应用状态](src/App.tsx)、`kitchenDevice.ts`、`TimerReminders.tsx` 与 [Android 原生层](android/app/src/main/java/com/bakelite/kitchen/) 管理计时、权限、调度、撤销及前后台去重。预览权限声明见 `android/app/src/main/AndroidManifest.xml`。
- [恢复校验](src/utils/storage.ts)、[图片持久化](src/utils/idbStorage.ts)、[建方输入](src/utils/generatedIngredients.ts) 及两条 AI 服务有对应的 [Vitest 用例](src/utils/__tests__/) 和[独立复测脚本](scripts/)。

## 上一轮工作记录

以下两节保留 `c01bcdf` 的历史证据。Android 15 和 Chromium 147 的数字来自上次交接，本次使用 Android 13 和 Edge Beta。

- 应用代码从 v1.8.1 的 `5b0e42a` 起步，合入上游 `32c1dd3` 的许可与文档，应用提交为 `c01bcdfcf6cf646c5c0c5305a5c528107cce9b39`。未改动现有许可和生产包名。
- 修正做饭时最容易误导实际操作的逻辑，包括主烤覆盖其他步骤、配料表漏项、重复减糖、换模后旧提示、语音使用旧步骤、换配方仍沿用旧计时。
- 恢复前验证数据、照片与版本，迁移失败保护旧来源。多窗口过期写入会被拦截。导出移除密钥，支持旧备份升级和 Unicode 分块。
- 已接入库存试算与采购单、倒推开工时间、保存实际用量与复刻历史成功记录。预览构建不预置对话和生图密钥。

### 上一轮验证矩阵

| 能力 | 实现范围 | 验证状态与证据 |
|---|---|---|
| 单元与构建 | 已实现 | 本轮通过。干净副本 `npm ci`，Vitest 11 文件 105 项，TypeScript、Vite 预览构建、Capacitor 同步、Gradle `assemblePreview` 和 `lintVitalPreview` |
| 库存与购物 | 已实现，限 30 款精选 | 本轮通过。64 组模具、352 项用量断言。模拟器填奶油奶酪 180g，6 寸巴斯克显示缺 70g，覆盖安装预览包后仍已勾选 1/1 |
| 排程与复刻 | 已实现，未给出时长需要确认 | 本轮通过。提拉米苏次日 01:00 上桌倒推至前日 20:35，跳过做完的 8 分钟后变成 20:43。带图成功记录可恢复 8 寸、玉米油 60.75g、主糖 75.1g、预热 831 秒 |
| 浏览器逻辑 | 已实现 | 本轮通过。Chromium 147 完成 32 个回归场景，另验活动 AI 配方删除保护、到期确认、36 处按钮和实际落库秒数。语音、模型响应、写入中止均用模拟条件 |
| Android 15 / API 35 | 已实现独立预览包 | 本轮通过。预览包版本码 17，签名 v2 校验通过。安装包中的 542 个 Web 文件与测试产物逐项一致，另有 Capacitor 生成的两个 Cordova 文件。按 SHA-256 核对已安装包 |
| 到期提醒 | 部分实现 | 本轮通过。进程回收后戚风恢复第 2/6 步与剩余时间。最终包马芬 30 秒计时自然结束，重开补报，确认后再次回收和重开无重复。未测试真机音量与震动，尚未实现关闭进程时原生调度，见 AND-01 |
| 备份往返 | 已实现预览内验证 | 本轮通过。Android 15 导入合成版本 3 备份，导出版本 4。在 UTF-16 偏移 262142、524287、786432 处的三个表情完整，照片与备注一致，两个密钥字段为空 |
| 配方语义 | 部分实现 | 本轮通过结构与总表检查。扩展库有 85 款共 135 条配料缺少步骤引用，界面保留未指明分组。未逐方试做，见 DATA-01 和 UX-01 |
| 正式升级与外部能力 | 尚未验收 | v1.8.1 正式 APK 的旧版问题复现仅历史验证。未测试新版生产签名原地升级、厂商真机保活、付费模型及麦克风识别质量，见 DATA-02 和 AI-01 |

上表仅代表上一轮执行的样本和环境，最新状态见本文开头。

### 上一轮文件变化

| 文件或目录 | 变化 |
|---|---|
| `src/types/baking.ts`、`src/data/recipes.ts`、`recipes_500.json` | 增加快照、时间和计划类型，整理计时角色、分段与部分配方 |
| `src/utils/recipeModel.ts`、`bakingMath.ts`、`formula.ts`、`timers.ts` | 原料归组、换算、快照、截止时刻与按钮秒数 |
| `src/utils/pantry.ts`、`mealPlan.ts` | 盘点、整件采购、模具反算、并行预热、重排 |
| `src/components/PantrySheet.tsx`、`MealPlanner.tsx`、`FinishDetails.tsx`、`planning.css` | 备料、计划、实测记录界面 |
| `src/App.tsx`、配方列表、详情、制作、记录、微调本与设置组件 | 会话切换、搜索与历史恢复、计时、反馈和服务配置 |
| `src/utils/idbStorage.ts`、`storage.ts`、`nativeBackup.ts` | 读写冲突、降级保存、迁移校验、恢复门槛、分块边界 |
| `aiRecipeService.ts`、`aiPairingService.ts`、`pairingEngine.ts`、`kitchenDevice.ts` 及相关界面 | 生成校验、请求取消、离线命中、指令解析 |
| `public/sw.js`、`vite.config.ts`、`src/main.tsx`、Android 工程、npm 清单 | 离线入口、隔离预览、版本与原生集成 |
| `src/utils/__tests__/`、`scripts/` | 单测、浏览器复现与配料引用扫描。复查完整文件清单可运行 `git show --stat c01bcdfcf6cf` |

## 已验证方案与适用范围

- 测试时用独立根目录、无真实密钥的预览构建和合成数据。浏览器使用本地临时站点。实际模拟器与浏览器分开记录，不能用模拟结果证明真实模型或设备有效。
- 复查步骤使用 `node scripts/audit_recipe_steps.mjs --json`，只读取扩展库。首批 30 款和扩展库的全量总表约束另有单测覆盖。
- 测试包用本机调试证书，无法替代既有正式包。不要为安装测试而先卸载用户应用。

## 尚未解决的问题与优先顺序

- **SEC-01 · P0** 由凭据所有者轮换曾随旧版安装包分发的密钥，核查历史调用和账单。替换安装包无法使已下载的副本失效。

1. **AND-01**：在真实厂商机型（一加 ColorOS / iQOO OriginOS / 多 Android 版本）抽检 `v2.0.1` 覆盖升级后的闹钟恢复、锁屏显示、渠道关闭与深度省电表现。
2. **AI-01 / UX-01**：真实外部 AI 服务与生图联调、扩展库存试算至更多配方与补全状态插画。明确验收条件见 [TODO](TODO.md)。

## 尝试失败的方案、修复与重试条件

- 新补的错误映射断言一度失败。原始错误含大写 `API Key`，已改用小写化输入匹配，复测 105 项通过。
- 模拟器安装后曾退出，继续读取屏幕会得到空截图。重新启动隔离 AVD 后，核对安装包哈希并等到页面实际出现再断言。冷启动阶段仅有 WebView 容器，不能判定业务页面已加载。
- 普通网页刷新不能模拟系统回收。须在独立设备切到后台并确认旧进程已结束，之后检查未重开时的系统通知及新进程。首次 `am kill` 可能仍保留旧进程，不能算通过。强制停止须作为另一种情形测试。

## 接手注意事项与可转交说明

请先读 [项目背景](PROJECT_CONTEXT.md) 与 [待办](TODO.md)，按[复测记录](docs/HANDOFF_QA.md)重建证据。记录远端 SHA 和本地实际状态，保留历史 ID 与快照。正式发布、个人数据与服务凭证需要独立处理。
