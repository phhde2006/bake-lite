<div align="center">
  <img src="./public/icon-192.png" alt="甜帮帮图标" width="96" height="96" />
  <h1>甜帮帮</h1>
  <p><strong>轻量、离线优先、满手面粉也能轻松用的居家烘焙与料理助手</strong></p>
  <p>
    Android APK（Android 7.0–15）· PWA · 离线可查 · 零社区 · 零广告 · 零强制注册
  </p>
  <p>
    <a href="https://github.com/phhde2006/bake-lite/releases/latest"><strong>下载正式版安卓安装包（v2.0.0）</strong></a>
    ·
    <a href="./CHANGELOG.md"><strong>更新日志</strong></a>
    ·
    <a href="./PROJECT_REPORT.md"><strong>项目汇报文档</strong></a>
  </p>
</div>

---

## 最新正式版 v2.0.0

`v2.0.0`（`versionCode: 17`）正式版已发布，包含 500 款扩展配方全量安全清零、备料试算、上桌倒排、历史成功复刻、Android 后台计时提醒与 Schema v4 无损升级保护。接手开发或排查请先读 [最新交接](./HANDOFF.md)、[架构说明](./PROJECT_CONTEXT.md)、[待办与验收标准](./TODO.md) 和 [审查问题对照表](./docs/REGRESSION.md)。

- **搭一搭 → 备料试算** 支持 30 款精选配方。输入库存，查看能做的模具和采购缺口。空白表示尚未盘点，填 0 表示没有。勾选采购单只记录进度。
- **配方详情或制作中 → 几点能吃** 可从上桌时间倒排开工时间，确认放凉等空缺时长，勾选完成项后重排。
- **记录 → 微调本 → 复刻这一炉** 可从保存了用量的成功记录恢复当时的模具、用量和计时。旧记录缺少的实测数据不会自动补造。
- **制作与配料** 跨步使用的同一份食材标为「总量」，勾选表示备齐。换模后遇到原文中的固定用量，按本次总表核对。500 款扩展库已完成全量配料归属、熟制步骤与计时核对（0 缺口、0 安全告警、0 烤时冲突），详见[逐条核对清单](./docs/DATA_REVIEW.md)。
- **安卓后台计时** 在「烤箱 → 后台计时提醒」或计时调节页主动开启，按系统提示授权。拒绝后仍可前台计时。应用升级或重启设备后会自动重排未到期闹钟；系统可能延迟通知，强制停止或厂商深度省电可能影响唤醒，回到应用后会按截止时间重算，已由系统通知的计时不重复响铃。
- **旧版数据升级** 正式包采用与 `v1.8.1` 相同的正式签名证书，可直接覆盖安装无损保留照片、微调本、库存、计划与自建配方。续做保留已保存的秒数和用量，补充新版增加的计时按钮。

## 这是什么？

**甜帮帮**（原名：轻焙 BakeLite → 甜圈圈 → 甜帮帮）是一款专为**烘焙新手与普通居家做饭爱好者**打造的实用工具。  
没有社区论坛、没有短视频信息流、没有卖货推荐，也不要求注册登录——打开就能查配方、算模具、搭食材、跟着大字做、记微调、存成品。

---

## 五大核心功能

### 1. 配方（首页）
- 内置 **530 款离线甜品与烘焙配方**（30 款精选和 500 款全量审核清零的扩展配方）及 **「家常料理」** 分类，断网即查即做。
- 分类扩充至 **10 大甜品烘焙分类**（含新增 **中式糕点 / 中式糖水 / 糖果小吃**）与渐进分页懒加载（每次追加 36 款，大库滑动丝滑不卡顿）；同时移除卡片右上角 `AI` 提示角标，画册更清爽。
- 跨全分类精准搜索（完整兼容安卓中文输入法），搜「焦糖」只出焦糖相关配方，不再混淆。
- 支持 **适用范围内的模具自动换算**（圆模/方模/吐司模及自主添加常备模具），家常料理自动切换为 **`1人食 / 2人份 / 4人份`**。
- 配置对话服务后，点击 **「写新配方」** 可与「暖暖」多轮讨论并生成结构化教程，封面生图需单独配置。

### 2. 搭一搭（全品类食材搭配）
- 冰箱里有剩菜、压箱底火锅底料或烘焙余料，不知道怎么做好吃？
- 内置 **20 组高频离线食材/调料/烘焙余料**（6/8/6 双列对称排布）与 **3 组一键清冰箱组合**，点选即出搭配思路。
- 离线未命中或想换口味时，可实时 **AI 现配** 并去重换一批；点击任意吃法卡片 **一键生成完整分步教程**，自动归入本地配方库直接开做。

### 3. 记录（成品相册 & 微调本）
- 单顶栏切换 **「成品相册」** 与 **「微调本」**，界面清爽不占地。
- **成品相册**：跟做完成或独立上传自己做的甜品/家常菜，前端自动轻量压缩保存。
- **微调本**：首次安装纯净空态，记录减糖比例、实测烤温与口感反馈，方便下次复刻越来越稳。

### 4. 智库（纯中文离线知识库 + 专家问答）
- 内置 **28 篇 100% 纯中文大白话烘焙知识与翻车诊断**，所有英文单位均已换算为日常克重与摄氏度，断网也能秒查。
- 搜不到（例如「新手推荐」或冷门翻车问题）时，点 **「查一查」** 即可请资深专家「陈师傅」联网思考解答，并直接推荐可一键点开的站内配方。

### 5. 烤箱（温差档案、大容量存储 & 备份）
- 管理自家烤箱实测温差与常备模具（内置 + 自定义），全站配方自动换算与校准。
- **大容量本地存储（v1.7.2）**：采用 IndexedDB 分离存储（元数据 `kv` + 独立图片 `media` 表），彻底突破传统 5 MB 限制；迁移完成后回读校验，检测到损坏时保留旧数据并提示处理。
- **原生一键备份与恢复**：
  - 安卓 10+ 免权限直存到手机 **`下载/甜帮帮/`**（Android 7–9 自动唤起系统保存选择器）；
  - 一键通过系统分享发到 **微信文件传输助手 / 网盘** 保存；
  - 导出自动脱敏隐藏任何个人密钥；恢复时提供摘要预览与二次确认，防误覆盖。
- 高级设置中可按需切换为自己的 AI 服务（默认设置需保存后生效）。

---

## 厨房实操体验亮点

- **温暖治愈奶油日系风**：`#FBF6EE` 暖纸底 + `#2B1F17` 深烘字（14.3:1 高对比度），深焦糖主按钮 `#9E4615`（约 6.3:1，满足 WCAG AA/强光清晰可读）。
- **50–80cm 远距离可读**：单步大字卡片 + 大字双编码状态判断图（`✓ 刚好` / `✗ 过头` / `… 还不够`），家常料理自动切换为「完成判断标准」卡。
- **脏手友好**：屏幕常亮、物理音量键免触屏翻页、防误触水滴锁、双计时器并行（应用运行时可调用安卓原生响铃与震动）。
- **原生级安卓适配**：Android 15 Edge-to-Edge 双色系统栏、软键盘动态避让、系统边缘侧滑返回优先关闭抽屉或回首页；全站触控目标统一 ≥ 44px。

---

## 下载与安装（重要：升级必读）

前往 [GitHub Releases](https://github.com/phhde2006/bake-lite/releases) 下载最新正式版安装包 **`TianBangBang-v2.0.0-universal-release.apk`**（`30.55 MB`，零密钥正式签名版）。

> **安装和数据说明**
> 1. **直接无损覆盖升级**：`v2.0.0` 与 `v1.8.1` 及历史正式版使用同一正式签名证书（包名 `com.bakelite.kitchen`），请**勿先卸载旧版**，直接覆盖安装即可无损保留照片、微调本、模具和自建配方；升级前也建议先通过「烤箱 → 导出备份」留存一份本地副本。
> 2. **公开零密钥安全说明**：公开 GitHub Release 安装包不包含任何内置个人 AI API Key。全部核心离线能力（530 款实拍配方、模具换算、备料反算、上桌倒排、搭一搭离线搭配、成品相册、微调本复刻与 28 篇纯中文智库）均开箱即用；如需使用 AI 对话建教程或封面生图，可在「烤箱 → 高级」按需配置自己的服务。
> 3. **隔离预览包**：开发调试用的预览包名为 `com.bakelite.kitchen.preview`（`甜帮帮·预览`），与正式版数据完全隔离，不覆盖正式版数据。
> 4. **备份兼容性**：支持读取通过校验的轻焙、甜圈圈和甜帮帮历史备份；`v2.0.0` 新导出备份采用版本 4（旧版可能无法向下读取）。导出自动剔除 AI 密钥，恢复保留当前设备的服务配置。

---

## 技术栈

- **前端**：React 19 · TypeScript 5.8 · Vite 6 · Tailwind CSS v4 · Lucide Icons
- **数据与持久化**：IndexedDB（`kv` + `media` 分离存储，兼容降级 `localStorage`）· 本地离线 RAG · JSON 脱敏备份
- **安卓原生**：Capacitor 6（`CapacitorHttp` 原生通道绕过 WebView CORS）· 自定义 `MainActivity.java`（WindowInsets / IME 避让、双色系统栏、音量键翻页、闹钟响铃震动、256 KB 分块流式备份导出与 `FileProvider` 系统分享）
- **测试** 使用 Vitest、Playwright 和独立 Android 预览包，实测范围与限制见[交接验证记录](./docs/HANDOFF_QA.md)。

---

## 本地开发与构建

在干净的工作副本中使用 Node.js 与 npm。Android 另需 JDK 17、Android SDK 35 和已配置的 SDK 路径。本轮使用 Node.js 24 和仓库里的 Gradle 8.10.2 Wrapper。

```bash
npm ci
npm test -- --maxWorkers=2
npm run build:preview
# 可选，本地开发服务
npm run dev
```

### 复测预览包

`build:preview` 生成 `dist/`，对话与生图服务密钥留空。可直接试用离线功能。需联网服务时在应用内「烤箱 → 高级」自行设置。环境变量打包到客户端后可以被读取，勿用私密凭证构建分发包。

```powershell
# Windows，从已构建 dist 的仓库根目录执行
npx cap sync android
cd android
.\gradlew.bat :app:assemblePreview :app:lintVitalPreview
```

预览文件位于 `android/app/build/outputs/apk/preview/app-preview.apk`。macOS 或 Linux 从 `android/` 运行 `sh gradlew :app:assemblePreview :app:lintVitalPreview`。同步前请确认当前副本没有需要保留的未提交原生资源。

可选的无头浏览器测试在仓库根目录运行，使用隔离的本地站点和模拟数据。

```bash
python -m pip install playwright
python -m playwright install chromium
python scripts/preview_smoke.py --timers
python scripts/handoff_smoke.py
python scripts/recipe_review_smoke.py --all --jobs 3
node scripts/audit_recipe_steps.mjs --json
```

已有 Microsoft Edge Beta 时，三个浏览器脚本均可加 `--channel msedge-beta`，无需另装 Chromium。全库脚本逐步点击「下一步」并核对操作卡。`preview_smoke.py --timers` 实际启动 36 处代表性计时并读取 IndexedDB。`handoff_smoke.py` 还会关停独立测试站点，断网刷新并检查离线续做。

### 构建签名版 Android Release APK

正式发布另行确认。先运行 `npm run build` 和 `npx cap sync android`，再复制 `android/keystore.properties.example` 为 `android/keystore.properties`，填入你的正式签名库路径与口令后执行：

```bash
cd android
gradle assembleRelease --no-daemon
```

> 安全提醒：`.env.local`、`android/keystore.properties`、`*.keystore` 与 `release/*.apk` 均已加入 `.gitignore`，请勿提交任何明文密钥、私钥或安装包到 Git 仓库。

---

## 相关文档

- [接手提示词](./docs/NEXT_AI.md) — 交给下一位开发者或符合仓库许可的 AI
- [扩展配方审查](./docs/DATA_REVIEW.md) — 已处理与待核实的食材、操作和计时
- [复测与设备证据](./docs/HANDOFF_QA.md) — 旧快照、浏览器、模拟器安装与实测边界
- [扩展库步骤引用检查](./scripts/audit_recipe_steps.mjs) — 运行 `node scripts/audit_recipe_steps.mjs --json` 查看待核对条目
- [CHANGELOG.md](./CHANGELOG.md) — 版本更新与当前开发进度
- [PROJECT_REPORT.md](./PROJECT_REPORT.md) — 历史项目汇报，当前进度以 HANDOFF.md 为准
- [搭一搭功能设计规范](./docs/superpowers/specs/2026-12-10-ingredient-pairing-design.md) — 独立食材搭配专区设计文档

## 许可 / License

本仓库中由 phhde2006 持有版权的原创内容采用 [MITNC-1.0](LICENSE)（MIT + NO CLAUDE）。第三方代码、依赖、数据和素材仍按原许可使用，原有署名与声明保留。
