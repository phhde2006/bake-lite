# DATA-01 预览修订的复测记录

2026-12-24 · 甜帮帮 v2.0.0-rc.1 · Android 版本码 17 · 未发布

## 环境与接手基线

远端默认分支和 `main` 在接手及复查时均为 `ad399601e5ad3b3e96216e74226df03268ecd317`。干净副本先按交接顺序读文档和许可，再在独立工作分支 `fix/data-01-handoff` 修改。正式版 v1.8.1、正式包名和签名未改动。

本轮验证对应提交 `9b7f32cc3a748353af91ae302cbee1ea46d8e6da`。该提交的 Git 目录树为 `48c987e2fce348bb93a49479c406f027a667b7c4`，与在两份干净副本应用交接补丁后得到的目录树一致。后续分支交接说明单独提交。

本轮用 Windows、Node.js 24.13.0、npm 11.19.1、Vitest 3.2.7、Vite 6.4.6、Python 3.12.10、Playwright 1.66.1 和 Microsoft Edge Beta 160.0.4443.35。Android 使用 JDK 21.0.11、Gradle Wrapper 8.10.2、SDK 35。首次构建补齐缺少的 Gradle 依赖，后续离线构建通过。未加载正式签名或真实 AI 密钥。

| 检查 | 接手时 | 本轮结果 |
|---|---|---|
| 单测 | 11 文件，105 项通过 | 16 文件，534 项通过 |
| 预览构建 | TypeScript 和 Vite 通过 | 再次通过，打入原始 LICENSE 文本 |
| 结构审查 | 500 款，2,205 步，85 款 135 项无引用 | 500 款，2,207 步，41 款 56 项无引用，反向无效引用与结构错误均为 0 |
| 原浏览器脚本 | 3 组冒烟和 36 处计时通过 | 同一套检查再次通过，36 处均实际点击并读取 IndexedDB 的启动秒数 |
| Android | 独立包名的基线预览包构建并安装 | 同签名的修订预览包覆盖安装，APK v2 签名、已安装文件哈希及静态资源逐项比对通过 |

## 复现入口

在干净副本执行以下命令。仅在初始化依赖时运行 `npm ci`。浏览器脚本用临时本机站点、独立浏览器上下文和合成数据，拦截任何外部请求。不可用 Python 的 `-O` 跳过断言。

```powershell
npm ci
npm test -- --maxWorkers=2
npm run build:preview
node scripts/audit_recipe_steps.mjs --baseline ad399601e5ad3b3e96216e74226df03268ecd317 --json
python -m pip install playwright
python scripts/preview_smoke.py --channel msedge-beta --timers
python scripts/handoff_smoke.py --channel msedge-beta
python scripts/recipe_review_smoke.py --channel msedge-beta lib_288 lib_451 lib_381
python scripts/recipe_review_smoke.py --channel msedge-beta --all --jobs 3
```

只有 Chromium 时先运行 `python -m playwright install chromium`，去掉浏览器脚本的 `--channel msedge-beta`。全库复查过程中不要覆盖 `dist`。资源较少时用 `--jobs 1`。

### 合成历史数据

原版和新版分开加载本地 TypeScript。验证脚本只接受受信任的源码副本，执行时停用 Vite 项目配置、环境文件和网络监听。以下命令把已核实的旧提交的 `src/` 单独导出至新的临时目录，不改工作树。

```powershell
$qa = Join-Path ([IO.Path]::GetTempPath()) ('bake-lite-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $qa
git archive --format=zip --output="$qa/base.zip" ad399601e5ad3b3e96216e74226df03268ecd317 src
Expand-Archive -LiteralPath "$qa/base.zip" -DestinationPath "$qa/old"
node scripts/legacy_formulas.mjs "$qa/old"
python scripts/qa_backup.py --write "$qa/qa_v3.json"
```

- [跨版脚本](../scripts/legacy_formulas.mjs) 用原代码计算和导出旧快照，再用两版读取同一份合成数据。覆盖 530 款、1,685 种配方与模具组合、4,709 条暂停或运行计时，校验原料 ID、数量、单位、最后一步、勾选、截止时刻及微调快照。旧读入器本来会将省略的计时角色补成 `step`，因此同时对照旧版回读结果及原始有效字段。
- 续做时另查建议顺序及秒数。各模具合计 122 次过滤已撤销预设、453 次补入新预设。原始记录和已开计时均未被建议改写。数字按配方和模具的组合计数，去重后的停用预设有 37 个。
- [旧备份样本](../scripts/qa_backup.py) 使用仓库图标、合成茶冻、中文和表情、微调、模具、挂起步骤、三个暂停计时、计划和库存。用系统选择器恢复后立即导出，运行 `python scripts/qa_backup.py --verify "导出文件路径"`。样本生成时不会覆盖同名文件，不能拿个人备份跑样本比对。
- 模拟故障覆盖无效版本、残缺快照、失效配料引用、异常截止时刻、图片缺失、孤立行、长度错误、错误关联、迁移失败与服务地址脱敏。AI 使用合成响应检查建方和搭配两条入口，包括半个食材、0.125g、缺单位、空步骤、同名配料、重复 ID、混合热源、错误烤温和步骤截断。

### 浏览器

- 原脚本核对空配置不外呼、修改服务地址后清除原密钥、库存缺口与购物勾选、跨夜倒排，以及 36 处启动值。
- [交接脚本](../scripts/handoff_smoke.py) 设定 320×568、20px 根字号、8 个长标签计时，实点下一步和最后一项移除。再验证 8 寸香橙皮原文 30g 与总量 53.4g 可区分、跨步勾选保留、旧吐司新增 30 分钟烘烤可启动，刷新后仍有旧暂停计时。检查空气炸锅旧版 165℃ 自动建议恢复为原方 180℃，已有冷藏时长与当前建议分别显示。
- 安卓桥由浏览器模拟，检查已通知不重复响铃、暂停、加时、移除、权限入口及换方确认。浏览器另实改测试数据库的图片长度字段，重开后保护原记录，确认恢复合法备份后恢复正常读写。以上均与真实系统通知分开统计。
- 离线回归单独启站并启用真实 Service Worker。等首页和配方分包写入缓存后，在 `lib_288` 勾选杏仁片并暂停 15 分钟计时。关闭该站点、确认端口不可连接，再将浏览器设为离线。刷新响应来自 Service Worker，勾选、暂停状态、900 秒总时长和 180℃ 均保留，能退回上一步和打开总表。未访问过的配方图片不保证离线可用。
- [逐步页面脚本](../scripts/recipe_review_smoke.py) 在 320×640 下为每款配方建立独立会话，查看完整总表，再逐步点击下一步，核对原文、配料顺序、基准用量、跨步总量提示、计时按钮文字和时长、温度建议、核对提示及横向溢出。最终运行 500 款、2,207 步全部通过。全库比较的是页面与数据文件的一致性，不代表逐方试做，也没有逐个实际启动 1,502 个计时。

### Android 独立预览包

只在隔离测试设备上使用预览包和合成数据。将 `$serial` 设为已确认的专用测试模拟器序列号，核实目标为 `com.bakelite.kitchen.preview`。先检查是否存在正式签名配置，避免在含生产凭据的环境中操作。

```powershell
npx cap sync android
Push-Location android
.\gradlew.bat :app:assemblePreview :app:lintVitalPreview --max-workers=3
Pop-Location
$apk = 'android/app/build/outputs/apk/preview/app-preview.apk'
Get-FileHash -Algorithm SHA256 $apk
adb -s $serial install -r $apk
adb -s $serial shell pm path com.bakelite.kitchen.preview
```

本轮使用独立 Android 13 / API 33 模拟器，720×1520、320 dpi。未使用个人设备。检查 `apksigner verify --verbose`、设备 `pm path` 返回的安装文件的 SHA-256，以及 APK 的 `assets/public/`。最终预览包 32,056,400 字节，SHA-256 为 `defd777d3676636869afc319ae09786660967f31c0ad24f3af9416e43b045f2f`。本地文件与实际安装包相同。543 个构建文件逐字节一致，另有 Capacitor 生成的 `cordova.js` 和 `cordova_plugins.js`。解压索引按 UTF-8 读取中文文件名。包内 `LICENSE.txt` 与仓库 [LICENSE](../LICENSE) 一致。不同构建机的调试签名和 APK 哈希可不同。

| 操作 | 观察与判据 |
|---|---|
| 覆盖安装 | 接手基线预览包先保存戚风、校准、勾选和预热暂停 08:57。覆盖到首个修订包后均保留。后续修订覆盖时再查自定义圆模、校准 140℃ 及暂停 09:53。最终包覆盖后保留茶冻第 2 步、两项勾选和暂停 01:30。未卸载，首次安装时间未变 |
| 通知与锁屏 | 默认不开启。手动开启后拒绝通知，前台仍能到期提示，加一分钟从新截止时刻起算。随后授权，锁屏时收到系统通知。续跑、暂停、加时以及保留或确认更换配方时核对系统调度 |
| 精确提醒 | 收回隔离预览包的精确权限后重开，页面提示可能推迟，系统登记了带时间窗口的闹钟。经页面打开系统设置并授权，回到应用后同一截止时间变为零窗口。未把普通调度登记成功当作准点证明 |
| 进程回收 | 先回桌面，确认原进程经 `am kill` 消失，仍有待触发的闹钟。最终包对到期的两只计时分别加一分钟，各自约 60.5 秒、62.1 秒时观察到通知，应用未重开且已有新进程。回到应用后通知标识不变，依次确认只撤销对应一条，最后清零。这是轮询观察时间，包含检查间隔 |
| 手动强停 | 对独立预览包用 `am force-stop` 时，原闹钟被取消，3 秒测试计时结束后无后台通知。重开后前台按截止时间显示到期。当前没有开机后重建调度的接收器 |
| 真实文件往返 | 安卓系统选择器导入 `qa_v3.json`，查看摘要并确认。通过系统下载目录导出 v4，共 990,711 字节。逐项比较配方、中文、表情、照片、模具、微调、计划、库存和挂起计时。图片数据 URL 的 SHA-256 为 `ce0d850f8ee047721691fb08c2838a6de4ba43123a12f6984a02af308cd8f565`，两个密钥字段均空 |
| 三款优先配方 | 用合成旧会话分别进入指定步骤。烤箱偏高 10℃ 时，香蕉空气炸锅显示 180℃ 和 15 分钟。发糕从葡萄干、红枣入模进入蒸制判断，未显示无依据的计时。泡芙烤壳校准为 170℃，15 和 10 分钟分别可启动、暂停。冷却填馅步骤无再次烘烤 |
| 损坏备份 | 向合成 v4 的已勾选列表插入不存在的配料 ID。系统选择器导入后显示停止覆盖，冷启动及继续制作仍为泡芙第 3 步，暂停 14:58 和 09:59。再次导出核实两只计时的总秒数为 900、600，余量 898、599 |

系统行为参照 Android 官方的[通知运行时权限](https://developer.android.com/develop/ui/views/notifications/notification-permission)、[精确与非精确闹钟](https://developer.android.com/develop/background-work/services/alarms/schedule)和[通知渠道](https://developer.android.com/develop/ui/views/notifications/channels)。授权、空闲策略及用户对渠道的设置都会影响提醒。不能据此承诺锁屏准点、真机声音或震动效果。

### 重试及尚未覆盖的情形

- 首次隔离模拟器冷启动曾退出，重新启动并确认业务页面加载后再继续。一次回收测试中 `am kill` 后旧进程仍在，此轮只计普通后台通知。重试时确认旧进程消失、新进程和通知出现后才计为回收验证。统计时只计实际计时通知，排除系统自动分组。
- 安卓首页部分无障碍树抓取为空。用屏幕截图确认目标，再进入制作页读取控件、重开及导出文件复核，不能以抓到 WebView 容器为验收结果。
- 本轮没有使用正式签名做 v1.8.1 原地升级，未在厂商真机验证声音、震动、深度省电或跨 Android 版本通知，未联调真实语音、对话和生图，未实际试烤。历史 Android 15 的记录见 [HANDOFF](../HANDOFF.md)，不能代替本轮实测。下一步按 [TODO](../TODO.md) 执行。
