export type BuiltinMoldId = 'round_4' | 'round_6' | 'round_8' | 'toast_450' | 'pan_28' | 'cup_6';
export type ServingMoldId = 'serving_1' | 'serving_2' | 'serving_4';
export type MoldId = BuiltinMoldId | ServingMoldId | (string & {});
export type RecipeKind = 'baking' | 'culinary';

export interface MoldOption {
  id: MoldId;
  name: string;
  spec: string;
  /** 相对于 6寸圆模的面积/容积换算系数 */
  factorFrom6Inch: number;
  /** 是否为用户自主添加的常备模具 */
  isCustom?: boolean;
  /** 模具形状，便于编辑与展示 */
  shape?: 'round' | 'rect' | 'custom';
}

export interface Ingredient {
  id: string;
  name: string;
  amount: number;
  unit: string;
  /** 是否为鸡蛋等离散食材（需取整提示） */
  discrete?: boolean;
  /** 是否属于可微调甜度的主糖项 */
  isSugar?: boolean;
  /** 备注（如“分3次加入”“提前过筛”） */
  note?: string;
  /** 首次使用该配料的步骤序号，从 1 开始。生成结果未指明时为 0。 */
  stepIndex: number;
}

export type TermKey = 'dry_peak' | 'emulsify' | 'fold_cut' | 'butter_soft' | 'water_bath';

export interface TimerPreset {
  id: string;
  label: string;
  seconds: number;
  theme: 'oven' | 'rest';
  /** 仅明确标注的主烘烤可以引用个人烘烤时间。 */
  role?: 'preheat' | 'main' | 'stage' | 'step';
}

export interface RecipeStep {
  index: number;
  phase: string;
  warn?: string;
  instruction: string;
  /** 句中可点击高亮术语 */
  termInline?: {
    text: string;
    key: TermKey;
  };
  /** 涉及烤箱温度的标准原方值（℃） */
  ovenTempBase?: number;
  /** 本步所用到的配料 ID 列表 */
  ingredientIds: string[];
  /** 可一键启动的计时器预设 */
  timerPreset?: TimerPreset;
  additionalTimers?: TimerPreset[];
  /** 状态参考图卡片信息 */
  visual: {
    label: string;
    cue: string;
    illustrationKey: string;
    termKey?: TermKey;
  };
}

export type RecipeCategory =
  | '蛋糕'
  | '芝士'
  | '饼干'
  | '泡芙塔派'
  | '布丁慕斯'
  | '面包司康'
  | '中式糕点'
  | '中式糖水'
  | '糖果小吃'
  | '免烤箱'
  | '家常料理';

export interface Recipe {
  id: string;
  name: string;
  subtitle: string;
  category: RecipeCategory;
  /** 配方类型：烘焙甜品按模具换算；家常料理按 1/2/4 人份换算 */
  recipeKind?: RecipeKind;
  portionBased?: boolean;
  difficulty: 1 | 2 | 3;
  totalMinutes: number;
  noOven?: boolean;
  /** 仅明确使用空气炸锅时标注，避免套用家用烤箱的温差和预热设置。 */
  heatSource?: 'airFryer';
  /** 原方存在未确认的配比或操作时，制作前和续做时均需提示。 */
  reviewNote?: string;
  /** 缺少必要熟制依据或存在其他原料安全疑点时，原文仅供核对，排除在自动推荐之外。 */
  heatWarning?: string;
  /** 旧版已撤销的计时建议。保留历史记录与正在运行的倒计时。 */
  retiredTimerIds?: string[];
  tools: string[];
  baseMoldId: MoldId;
  supportedMoldIds: MoldId[];
  baseTemp?: number;
  baseBakeMinutes?: number;
  /** 静态封面图片路径（如 /recipes/chiffon.webp）或 AI 生成/网络封面 URL */
  coverImage?: string;
  /** 兜底矢量封面键 */
  coverKey: 'chiffon' | 'basque' | 'cookie' | 'pudding' | 'tiramisu' | 'savory';
  /** 是否为 AI 自主搜索创建的自定义教程 */
  isAiGenerated?: boolean;
  /** 开源来源或 AI 检索参考标注 */
  sourceNote?: string;
  ingredients: Ingredient[];
  steps: RecipeStep[];
}

export type TweakStatusTag = '完美定版' | '略甜' | '烤色偏深' | '内部偏湿' | '略干偏硬' | '翻车复盘';

export interface FormulaSnapshot {
  moldName: string;
  scale: number;
  quantities: { id: string; name: string; unit: string; amount: number }[];
  timers: (TimerPreset & { step: number })[];
  temperature?: number;
  minutes?: number;
  sugarDelta: number;
  workId?: string;
}

export interface TweakLog {
  id: string;
  date: string;
  runNo: number;
  statusTag: TweakStatusTag;
  isPerfect: boolean;
  moldId: MoldId;
  sugarDelta: number;
  /** v4 起为本模具的实际糖量差。旧记录按原方克数换算。 */
  sugarScale?: number;
  sugarId?: string;
  snapshot?: FormulaSnapshot;
  actualTemp?: number;
  actualMins?: number;
  note: string;
  hasPhoto?: boolean;
}

export interface RecipeTweakRecord {
  recipeId: string;
  status: 'finalized' | 'tuning';
  activeLogId: string;
  logs: TweakLog[];
}

export type OvenTraitId = 'top_hot' | 'dual_control' | 'convection' | 'slow_preheat';

export interface OvenProfile {
  name: string;
  /** 正数表示炉内实测比表盘偏高（例：+15 表示设135℃实测150℃，配方自动减15℃） */
  offsetC: number;
  calibrated: boolean;
  autoCalibrate: boolean;
  traits: OvenTraitId[];
  ownedMoldIds: MoldId[];
  /** 用户自主添加的常备模具 */
  customMolds: MoldOption[];
  defaultMoldId: MoldId;
  prefs: {
    keepAwake: boolean;
    volumeFlip: boolean;
    voiceReady: boolean;
  };
  colorosBatteryChecked: boolean;
}

export interface BakeWork {
  id: string;
  title: string;
  /** 关联的配方 ID（自由上传时可为空） */
  recipeId?: string;
  /** 冗余保存配方名，防止自定义配方删除后丢失展示名称 */
  recipeName?: string;
  /** 使用的模具名称 */
  moldName?: string;
  /** 制作日期 YYYY-MM-DD */
  createdAt: string;
  /** 1~5 星自评 */
  rating: 1 | 2 | 3 | 4 | 5;
  /** 本地压缩后的实拍图 DataURL */
  photoDataUrl: string;
  /** 心得与口感记录 */
  note: string;
  /** 可选状态标签 */
  statusTag?: TweakStatusTag;
}

export interface AiServiceConfig {
  chatKeyConfirmed?: boolean;
  imageKeyConfirmed?: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  enableWebSearch: boolean;
  imageBaseUrl: string;
  imageApiKey: string;
  imageModel: string;
}

export interface ActiveTimer {
  id: string;
  label: string;
  remaining: number;
  total: number;
  running: boolean;
  endsAt?: number;
  theme: 'oven' | 'rest';
}

export interface LegacyProgress {
  revision: '1.8.1' | '2.0.0-rc';
  stepIdx: number;
  checkedIngredientIds: string[];
  snapshot?: FormulaSnapshot;
}

export interface CookingSession {
  /** 只有核对新版后才更新修订号。旧勾选和旧快照留作核对，不能直接参与换算。 */
  recipeRevision?: '1.8.1' | '2.0.0-rc' | '2.0.0';
  legacyProgress?: LegacyProgress;
  recipeId: string;
  moldId: MoldId;
  useMyTweak: boolean;
  stepIdx: number;
  checkedIngredientIds: string[];
  suspended: boolean;
  startedAt: string;
  timers?: ActiveTimer[];
  snapshot?: FormulaSnapshot;
  sourceLogId?: string;
  replay?: boolean;
}

export interface MealPlan {
  target: string;
  minutes: Record<string, number>;
  done: string[];
  parallel: boolean;
}

export interface Pantry {
  stock: Record<string, number>;
  bought: string[];
  lastRecipeId?: string;
  lastMoldId?: string;
}

export interface AppPersistedState {
  version: number;
  onboardingDone: boolean;
  oven: OvenProfile;
  tweaks: Record<string, RecipeTweakRecord>;
  customRecipes: Recipe[];
  /** 成品/作品记录区 */
  works: BakeWork[];
  aiConfig: AiServiceConfig;
  session: CookingSession | null;
  pantry?: Pantry;
  plans?: Record<string, MealPlan>;
}

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  module: string;
  message: string;
  meta?: string;
}

export type PairingToolFilter = 'any' | 'wok' | 'pot' | 'airfryer' | 'oven' | 'no_fire';
export type PairingTasteFilter = 'any' | 'quick' | 'mild' | 'rice_killer' | 'light';
export type PairingIngredientGroup = 'seasoning' | 'pantry' | 'baking_leftover';

export interface OfflinePairingIdea {
  id: string;
  title: string;
  kind: RecipeKind;
  cooker: Exclude<PairingToolFilter, 'any'>;
  cookerLabel: string;
  minutes: number;
  tasteTags: Exclude<PairingTasteFilter, 'any'>[];
  coreIngredients: string[];
  optionalExtras?: string[];
  oneLineTip: string;
}

export interface OfflineIngredientEntry {
  id: string;
  name: string;
  aliases?: string[];
  group: PairingIngredientGroup;
  formula: string;
  ideas: OfflinePairingIdea[];
}

export interface PairingDishIdea extends OfflinePairingIdea {
  haveIngredients: string[];
  missingIngredients: string[];
}

export interface PairingSuggestionResult {
  mode: 'single' | 'pantry';
  source: 'offline' | 'ai';
  formula: string;
  ideas: PairingDishIdea[];
  ingredientsUsed: string[];
}
