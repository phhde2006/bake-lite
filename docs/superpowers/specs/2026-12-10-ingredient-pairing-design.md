# 「搭一搭」食材搭配专区设计规范

- **日期**：2026-12-10
- **适用版本**：甜帮帮（`com.bakelite.kitchen`）v1.7.0
- **定位**：独立于甜品配方的一级专区，不限甜品，只要是居家食物、食材、调料或烘焙余料都能用来找搭配、清冰箱并一键生成分步教程。

---

## 1. 目标与边界

### 核心目标
1. **单品找搭档**：用户手里只有某一样食材/调料（如半块火锅底料、半盒淡奶油、剩蛋黄），立刻给出 1 句搭配公式 + 3～4 种不同风格吃法，并标明需要补充的配菜。
2. **多食材清冰箱**：用户输入/点选 2 样及以上手头材料（如火锅底料 + 土豆 + 鸡蛋），优先把已有材料用完、尽量不额外买菜，明确列出「已有 / 再补」。
3. **离线可逛 + AI 兜底**：内置约 18 种高频食材/调料/烘焙余料的离线搭配库，刚进页或断网均可直接浏览使用；离线未覆盖或想换思路时自动调用内置 AI 实时定制。
4. **一键闭环进厨房**：选中任意吃法卡片可一键生成完整大字分步教程，自动保存进本地配方库，支持勾选配料、多计时器、音量键翻页与成品打卡。

### 明确边界（本次不做）
- 不做社区/评论/推荐流。
- 不做独立搭配收藏夹（生成教程即存入配方库，避免重复概念）。
- 不做拍照识别食材。
- 界面全程纯简体中文，不暴露英文单位、原始英文报错或模型/密钥等技术词。

---

## 2. 信息架构与导航

### 底部 5 栏导航（维持 5 格，不拥挤）
`配方` ｜ `搭一搭` ｜ `记录` ｜ `智库` ｜ `烤箱`

- **「记录」Tab（`RecordsView.tsx`）**：轻量合并容器，顶部提供大号分段切换 **`成品相册`｜`微调本`**，内部直接复用现有 `WorksView` 与 `TweaksView`。
  - 既有持久化数据 `works`、`tweaks` 的存储键与数据结构完全不变，老版本升级零迁移风险。
  - 进入具体某道配方的微调详情时，继续隐藏底部导航并保留顶部安全区。
- **引导与使用指南同步**：`GuideSheet` 新增「手头有食材怎么搭？」条目及直达「搭一搭」快捷按钮；原有跳 `works`/`tweaks` 的快捷入口平滑路由至 `records` 对应子标签。

---

## 3. 「搭一搭」页面交互设计（极简短文案）

延续温暖奶油纸色（`#FBF6EE`）、深焦糖高对比主按钮（`#9E4615`）、主字 `#2B1F17` 与 `≥44px` 触控目标。

### 上半区：输入与筛选
1. **已选食材胶囊区**：展示当前选中的食材（最多 8 个），点 `×` 移除；右上角有「清空」。
2. **自由输入框 + `+添加` 按钮**：
   - 兼容安卓中文输入法合成（`onChange` + `onInput` + `onCompositionEnd`），不锁死添加键；防输入法回车上屏误触。
   - 支持逗号/顿号/空格一次添加多个食材（如输入 `火锅底料 土豆`）。
3. **1 行高频快捷点选**：横向滑动胶囊，按「调料 / 家常 / 烘焙余料」快速勾选或取消（如 `火锅底料`、`老干妈`、`鸡蛋`、`土豆`、`剩米饭`、`淡奶油`、`剩蛋黄`、`吐司`）。
4. **折叠式「偏好筛选」按钮**：默认收起，保持首屏清爽；点开后展示 2 组可选胶囊（不选也能直接生成）：
   - 厨具：`不限` / `炒锅` / `电煮锅` / `空气炸锅` / `烤箱` / `免开火`
   - 口味：`不限` / `15分快手` / `不辣` / `下饭` / `少油`
   - 有选中筛选时在折叠按钮上显示小角标（如 `偏好筛选 · 2`）。
5. **主操作按钮**：`帮我搭一搭`（自动根据已选数量提示「单品找搭档」或「多食材清冰箱」；若输入框内有尚未点添加的文字，点主按钮时自动一并纳入食材列表）。

### 下半区：默认态与结果态
- **未选食材默认态（离线逛一逛）**：展示分类精简卡（`压箱底调料`、`冰箱常备`、`烘焙余料`），点击任意食材直接选中并秒出结果。
- **搭配结果态**：
  1. **1 句万能搭配公式**（控制在 25 字以内，如：`底料重油咸香 → 配土豆/粉条吸味 + 脆菜解腻，少放盐`）。
  2. **3～4 张精简吃法卡**，每张卡片仅展示 4 项核心信息：
     - **菜名** + 轻标签（如 `炒锅 · 20分`、`甜品 · 免烤箱`）
     - `已有`：命中手头材料清单
     - `再补`：还需补充的材料（若多食材全部凑齐则高亮显示 `手头全齐 ✓`）
     - 操作按钮：**`生成教程 →`**（若配方库已有同名教程，按钮文案直接显示 `打开教程 →`）
  3. **底部切换区**：`换一批（AI 现配）` 按钮（可随时跳出离线默认结果，让内置 AI 按当前食材与筛选现配新思路）。

---

## 4. 数据模型与混合匹配机制

### 4.1 类型扩展（`src/types/baking.ts`）
- `RecipeCategory` 新增 `'家常料理'`。
- `Recipe` 新增可选字段：
  - `recipeKind?: 'baking' | 'culinary'`（省略时默认 `'baking'`，完全向后兼容老数据）。
  - `coverKey` 扩展 `'savory'` 作为家常菜暖色料理插画兜底。
- 新增搭配领域类型：
  - `PairingToolFilter = 'any' | 'wok' | 'pot' | 'airfryer' | 'oven' | 'no_fire'`
  - `PairingTasteFilter = 'any' | 'quick' | 'mild' | 'rice_killer' | 'light'`
  - `OfflinePairingIdea`（静态库条目）：`{ id, title, kind: 'culinary' | 'baking', cooker, minutes, tasteTags, coreIngredients, optionalExtras, oneLineTip }`
  - `PairingDishIdea`（返回给页面的卡片项）：在 `OfflinePairingIdea` 基础上携带计算好的 `haveIngredients: string[]`、`missingIngredients: string[]`
  - `PairingSuggestionResult`：`{ mode: 'single' | 'pantry', source: 'offline' | 'ai', formula: string, ideas: PairingDishIdea[], ingredientsUsed: string[] }`

### 4.2 离线搭配库与匹配引擎
- **`src/data/ingredientPairings.ts`**：
  - 内置 **18 个核心单品**（压箱底调料：火锅底料、老干妈、豆瓣酱、咖喱块、花生酱；家常食材：鸡蛋、土豆、剩米饭、吐司、午餐肉、年糕、方便面、番茄；烘焙余料：淡奶油、剩蛋黄、剩蛋清、熟香蕉、奶油奶酪）。
  - 每个单品附带 1 句 ≤25 字短公式 + 3～4 道覆盖不同厨具/口味的吃法；同时支持常见别名归一（如 `牛油底料`→`火锅底料`、`鲜奶油/动物奶油`→`淡奶油`、`蛋白`→`剩蛋清`）。
- **`src/utils/pairingEngine.ts`**（纯函数，无副作用）：
  - 输入标准化（NFKC、去空白、去重、长度上限保护、别名归一）。
  - **单品模式（1 样食材）**：精确命中核心单品后，按厨具/口味筛选返回（若筛选过严无结果，返回空命中以触发 AI 现配）。
  - **清冰箱模式（2 样及以上食材）**：汇总全部离线吃法并打分——`命中手头食材数 × 3 - 额外需补买数`，仅保留至少命中 2 样（或涵盖全部已选食材）的候选，自动拆分 `haveIngredients` 与 `missingIngredients`（默认忽略家里常备的油、盐、清水、葱姜蒜等基础底料，不计入“需补买”）。
  - 返回 `hit: boolean`：离线未命中时由页面自动无缝衔接 AI 现配。

### 4.3 AI 混合调用与教程生成闭环（`src/utils/aiPairingService.ts`）
复用 `aiRecipeService.ts` 已加固的底层模型通道（智谱 `glm-5.3-flash` 优先 → 免费模型自动回退，或用户自定义配置）、`extractJsonObject`、`AbortError` 与封面生图压缩能力：
1. **`generatePairingIdeasWithAi(params, aiConfig, signal)`**：
   - 输入已选食材列表、模式（`single` / `pantry`）、厨具与口味偏好、可选「排除已有菜名列表」（用于“换一批”不重复）。
   - 系统提示词要求纯简体中文、短句公式（≤25字）、3～4 道风格差异明显的菜品、严格 JSON 输出。
   - 对返回数据做字段清洗、已有/补买自动重算与条数截断（最多 4 张）。
2. **`generatePairingRecipeWithAi(idea, userIngredients, aiConfig, signal)`**：
   - 基于选中的 `PairingDishIdea` + 用户手头食材，生成完整分步 `Recipe`：
     - 若 `idea.kind === 'culinary'`：`category = '家常料理'`、`recipeKind = 'culinary'`、`baseMoldId = 'serving_2'`、`supportedMoldIds = ['serving_1', 'serving_2', 'serving_4']`、按克/勺/个给出接地气中式用量；非烤箱菜置 `noOven = true`。
     - 若 `idea.kind === 'baking'`：沿用标准烘焙分类、模具与克重审计流程。
   - 封面优先调用现有生图通道压缩落本地 DataURL；失败时，甜品走现有真实甜品图兜底，家常菜走 `coverKey = 'savory'` 暖色料理插画兜底。

### 4.4 家常菜份量换算与持久化兼容（`bakingMath.ts` + `storage.ts` + `RecipeDetailView.tsx`）
- `bakingMath.ts` 新增 `SERVING_IDS` 与 `SERVING_CATALOG`（`serving_1`: 1人食 `0.5`、`serving_2`: 2人份 `1.0`、`serving_4`: 4人份 `2.0`），合并入 `getAllMoldCatalog()`（**不加入 `BUILTIN_MOLD_IDS`**，因此不会污染「烤箱 → 常备模具」设置页）。
- `storage.ts` 持久化归一化同步放行：
  - `customRecipes` 保留 `category: '家常料理'`、`coverKey: 'savory'`、`recipeKind: 'culinary' | 'baking'`；
  - `customRecipes`、`tweaks` 与挂起实操 `session` 的 `moldId` 校验集放行 `SERVING_IDS`（`oven.ownedMoldIds` / `defaultMoldId` 仍仅允许烘焙模具与用户自定义模具）。
- `RecipeDetailView.tsx` 根据 `recipe.recipeKind === 'culinary' || recipe.category === '家常料理'` 自动切换：
  - 将「模具换算」区域展示为 **`1人食｜2人份｜4人份`** 切换按钮，复用同一套 `getMoldScaleFactor` 与 `scaleIngredient` 计算逻辑。
  - 当 `noOven === true` 时隐藏烤箱温差提示卡；无糖类配料时隐藏烘焙甜度微调提示。
- `RecipeListView.tsx` 分类筛选新增 **`家常料理`** 胶囊，与原有甜品分类清晰分开。

---

## 5. 异常兜底与交互细节

| 场景 | 处理策略 |
| --- | --- |
| AI 请求等待中 | 展示分阶段中文提示（4 秒轮换）+ `取消` 按钮（`AbortController`）+ 45 秒慢网提示（`再等等 / 重试`） |
| 断网 / 超时 / 限流 | 转成大白话提示 + `重试` 按钮；断网时仍可随时点击离线食材库浏览 |
| AI 输出非规范 JSON | `extractJsonObject` 容错提取 + 必填字段校验；结构无效时提示友好重试，不写入残缺配方 |
| 重复生成同一道菜 | 点击卡片「生成教程」前先比对现有配方名，已存在则直接打开详情页 |
| 切换食材/离开页面 | 正在进行的搭配/生教程请求自动 `abort()`，避免竞态覆盖旧状态 |
| 安卓返回键与输入框 | 兼容 `bakelite-android-back`；输入框在 `isComposing` 期间不触发回车提交 |

---

## 6. 测试与验证计划

1. **新增单测 `src/utils/pairingEngine.test.ts`**：
   - 单品命中（含别名归一如 `牛油底料` → `火锅底料`）。
   - 多食材清冰箱打分排序、已有与再补自动拆分（排除葱姜蒜油盐基础料）。
   - 厨具与口味过滤、超长输入/空输入边界保护。
2. **新增单测 `src/utils/aiPairingService.test.ts`**：
   - AI 搭配 JSON 解析与清洗、换一批去重提示词构建、`AbortController` 取消链路。
   - 家常菜教程生成归一化（`recipeKind: 'culinary'`、`serving_2` 默认份量、无图回退 `'savory'`）。
   - 断网/异常响应的友好中文错误映射。
3. **回归与构建验证**：
   - 补充 `src/utils/bakingMath.test.ts`（`serving_1 / serving_2 / serving_4` 份量换算）与 `src/utils/storage.test.ts`（`家常料理` 分类、`savory` 封面键、`recipeKind` 及 `serving_2` 挂起会话重载不丢失）。
   - 全量运行 `npm test`（Vitest）与 `npm run build`（`tsc -b && vite build`），确保零错误。
   - 交付前同步更新 `PROJECT_REPORT.md` 的 6 个必选章节。
