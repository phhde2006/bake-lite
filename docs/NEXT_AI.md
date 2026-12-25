# 交给下一个 AI 的提示词

请接手甜帮帮（旧称甜圈圈、BakeLite），直接在仓库里修复可复现的问题并做针对性优化。用中文交流。

仓库为 https://github.com/phhde2006/bake-lite 。先确认你能读取代码，遵守仓库 LICENSE。检查远端默认分支最新 SHA、本地 HEAD 和未提交改动。保留已有工作，在最新源码的独立工作分支开发。若无法访问仓库，请明确说明并向我索取源码压缩包。不要据旧版文档猜测现状。

按顺序读 README.md、HANDOFF.md、PROJECT_CONTEXT.md、TODO.md、docs/REGRESSION.md、docs/NEXT_AI.md 和 CHANGELOG.md。随后核对 [配方清单](DATA_REVIEW.md) 与 [证据和命令](HANDOFF_QA.md)。了解正式版与开发版的区别。以当前代码、测试和实际操作为准，勿把旧版 44 项重复当作现存问题。

当前已正式发布 `v2.0.0`（Tag `v2.0.0`，Android `versionCode=17`，公开 GitHub Release 为零密钥正式签名包）。500 款扩展库的 41 款 56 项缺口与 94 款食品安全告警已全部清零，预发布两轮审查阻断项亦已修复并验证通过。后续接手先检查 `git status --short --branch` 和远端 `main` 最新提交，从最新基线继续开发，无需重复旧版修复。

1. 在干净副本里运行 `npm ci`、`npm test -- --maxWorkers=2`、`npm run build:preview` 和 `node scripts/audit_recipe_steps.mjs --json`，确认全库 0 缺口、0 安全告警与 551 项单测基线。浏览器环境可用时运行 `python scripts/preview_smoke.py --timers`。
2. 后续重点按 [TODO.md](../TODO.md) 推进：真机厂商后台闹钟抽检（`AND-01`）、真实 AI 服务与语音联调（`AI-01`）以及扩展备料试算覆盖面与状态插画完善（`UX-01`）。
3. 任何改动历史备份、计时、模具换算、减糖、复刻与采购单的代码，须保留既有配方和食材 ID，撤下计时建议时标记 `retiredTimerIds`，并复跑全量单测、审计脚本与浏览器冒烟验证。
4. Android 仅在独立测试设备使用预览包和合成数据。保护用户记录、正式包和签名。请勿读取、上传或写入真实密钥，不调用收费服务，不自行推送、发版、改许可或删除用户数据。
5. 完成后更新交接文档。用中文给出基线 SHA、复现步骤、根因、改动文件、实测结果、失败或未验证项和下一步。区分代码检查、模拟故障、浏览器、模拟器和真机证据。请实际动手修改与测试，不要只提交建议清单。
