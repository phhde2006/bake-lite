# 甜帮帮接手清单

2026-12-25 · `v2.0.0` 正式版已发布（`versionCode=17`，公开零密钥正式签名包已上架 GitHub Release）

优先级沿用 P0 阻塞、P1 重要、P2 体验优化。以下任务 ID 用于后续迭代与复测，旧审查编号见 [对照表](docs/REGRESSION.md)。`v2.0.0` 全部发布阻断项已清零并正式发版，后续进入真机厂商兼容抽检与能力扩展阶段。

## 已完成

| ID | 优先级 | 已交付范围 | 证据与依赖 |
|---|---|---|---|
| FIX-01 | P1 | 配料总表兜底、主糖和模具换算、计时角色与截止时间、挂起恢复 | `kitchenRelease.test.ts`、36 个步骤启动检查、Android 15 进程回收复测，原生唤醒另见 AND-01 |
| FIX-02 | P1 | 数据迁移保护、旧窗口拦截、恢复失败处理、备份版本 4 与 Unicode 分块 | `idbAndBackup.test.ts`、`review.test.ts`、模拟故障、模拟器版本 3 备份往返 |
| FIX-03 | P1 | 离线缓存、搜索还原、指令处理、AI 生成校验与陈旧请求取消 | 浏览器隔离测试与模拟服务，真实服务另见 AI-01 |
| FEAT-01 | P1 | 30 款精选的备料反算、采购单、上桌倒排、成功记录复刻 | 64 组模具与 352 项用量断言，跨夜排程与非默认记录复刻，依赖 FIX-01 和 FIX-02 |
| QA-01 | P1 | 独立安装的预览包和可复用的浏览器复测入口 | `npm run build:preview`、`scripts/preview_smoke.py --timers`、`:app:assemblePreview` |
| QA-02 | P1 | 原版与当前代码的合成快照对照、全库逐步页面、窄屏、旧备份与故障模拟 | 运行入口及限制见[本轮验证](docs/HANDOFF_QA.md) |
| FIX-04 | P1 | 分步原料总量、换模数字、已到期加时、旧版续做缺少按钮、图片与快照恢复检查、AI 数量和温度兜底 | `recipeReview`、`timingReview`、`timerDelivery`、`backupIntegrity`、`generatedRecipeIntegrity` 及浏览器复测 |
| DATA-01 | P1 | 500 款扩展库全量操作链、配料归属、食品安全与烤时清零（共升级 138 款，0 缺口、0 `heatWarning`、0 烤时冲突、0 未匹配定时） | `audit_recipe_steps.mjs`、`recipeReview.test.ts`（208 项）、`timingReview.test.ts`（157 项）与 [DATA_REVIEW](docs/DATA_REVIEW.md) |
| FIX-05 | P0 | `v1.8.1` 覆盖升级与备份恢复防只读锁死（含删自建配方/模具残留悬空 `session`）、`localStorage` 降级模式导入备份解锁、Android 后台提醒加固、`mealPlan.ts` 排程去重、SW 双桶缓存与 Release 无签名门禁 | `backupIntegrity.test.ts`（18）、`idbAndBackup.test.ts`（18）、`timingReview.test.ts`（158）、`preview_smoke.py --timers`（39/39）及 Android 15 模拟器 `v1.8.1 → v2.0.0` 覆盖升级实测 |
| REL-01 | P0 | `v2.0.0` 正式版收口与安全发版：统一版本号 `2.0.0`、分离构建公开零密钥正式包（0 密钥泄露）与本机好友私发包、通过 `:app:lintVitalRelease` 与 `apksigner` 验签并发布 GitHub Release `v2.0.0` | Vitest 551/551、Playwright 39/39、公开包 SHA-256 `48db14e855a78dbae961c62597470f3dafd7c88178ac0383ba6f7bb3a2c82420` 与证书指纹 `96b8eace...85b2e94` |

## 进行中

### AND-01 · P1 · 关闭进程时的计时提醒（实机兼容验收）

- 已完成主动开启、通知授权、精确调度及普通调度回退，并已补齐幂等通道创建（防备份恢复丢通知）、锁屏可见性 `VISIBILITY_PUBLIC` 及 `MY_PACKAGE_REPLACED` / `BOOT_COMPLETED` 自动重建闹钟。
- 待用独立 Android 7–12、14–15 设备及厂商真机（一加 / iQOO）验证渠道关闭、深度省电、精确授权变更、设备重启、音量与震动表现。分别记录期望时间、通知出现时间、是否重响和取消结果。

## 待处理

### DATA-02 · P2 · 厂商真机覆盖升级与边缘故障抽检

- Android 15 隔离模拟器已完成 `v1.8.1 → v2.0.0` 同正式签名原地覆盖升级实测（0 崩溃、0 白屏、0 只读锁死，历史状态完好保留）。
- 后续接入一加 / iQOO 等真机时，继续抽检带大体积真实照片覆盖升级、导出中断、空间不足与跨窗口冲突等极端场景（操作前先通过「烤箱 → 导出备份」留底）。

### AI-01 · P2 · 真实环境联调

- 目前以合成响应验证 AI 对话建方与搭配建方的缺项、数值、单位、同名配料、步骤索引、热源和烤温。仍需逐项验证真实麦克风、中文连续口令、权限拒绝、断网恢复、真实生成与生图。外部费用和真实数据传输须另行确认。验收要求无密钥不发送调用，失效配置给出正确入口，取消后旧回复不会覆盖当前问题。

### UX-01 · P2 · 扩展可试算配方与状态说明

- 依赖 DATA-01。库存试算仍限 30 款精选。完成单位、份数、复合原料与操作时长复核再扩展。优先完善只有文字的步骤图。浏览器已覆盖 320 像素窄屏和大字号多计时，仍需在真机复查软键盘与长配料名。不能计量的项保持「待核对」。
