import type { MoldId, Recipe, RecipeCategory, RecipeStep, TermKey } from '../types/baking';

interface CompactStepSeed {
  phase: string;
  instruction: string;
  warn?: string;
  termInline?: { text: string; key: TermKey };
  ovenTempBase?: number;
  ingredientIds: string[];
  timer?: { id: string; label: string; mins: number; theme: 'oven' | 'rest' };
  cue: string;
  illus: string;
  termKey?: TermKey;
}

interface CompactRecipeSeed {
  id: string;
  name: string;
  subtitle: string;
  category: RecipeCategory;
  difficulty: 1 | 2 | 3;
  totalMinutes: number;
  noOven?: boolean;
  tools: string[];
  baseMoldId: MoldId;
  supportedMoldIds: MoldId[];
  baseTemp?: number;
  baseBakeMinutes?: number;
  coverKey: Recipe['coverKey'];
  sourceNote: string;
  ingredients: Recipe['ingredients'];
  steps: CompactStepSeed[];
}

function buildRecipe(seed: CompactRecipeSeed): Recipe {
  const steps: RecipeStep[] = seed.steps.map((s, idx) => ({
    index: idx + 1,
    phase: s.phase,
    warn: s.warn,
    instruction: s.instruction,
    termInline: s.termInline,
    ovenTempBase: s.ovenTempBase,
    ingredientIds: s.ingredientIds,
    timerPreset: s.timer
      ? {
          id: s.timer.id,
          label: s.timer.label,
          seconds: Math.round(s.timer.mins * 60),
          theme: s.timer.theme
        }
      : undefined,
    visual: {
      label: `${s.phase} · 状态参考`,
      cue: s.cue,
      illustrationKey: s.illus,
      termKey: s.termKey
    }
  }));

  return {
    id: seed.id,
    name: seed.name,
    subtitle: seed.subtitle,
    category: seed.category,
    difficulty: seed.difficulty,
    totalMinutes: seed.totalMinutes,
    noOven: seed.noOven,
    tools: seed.tools,
    baseMoldId: seed.baseMoldId,
    supportedMoldIds: seed.supportedMoldIds,
    baseTemp: seed.baseTemp,
    baseBakeMinutes: seed.baseBakeMinutes,
    coverImage: `/recipes/${seed.id}.webp`,
    coverKey: seed.coverKey,
    sourceNote: seed.sourceNote,
    ingredients: seed.ingredients,
    steps
  };
}

/**
 * 经过烘焙科学校验的 25 款精选扩展配方（结合核心 5 款组成 30 款完整配方库）
 * 配方配比参考开源食谱集（HowToCook / Wikibooks Cookbook）及经典西点黄金比例审核整理
 */
const EXTRA_SEEDS: CompactRecipeSeed[] = [
  // === 蛋糕类补充（5款） ===
  {
    id: 'swiss_roll',
    name: '原味奶油瑞士卷',
    subtitle: '毛巾面不开裂 · 绵软卷心',
    category: '蛋糕',
    difficulty: 2,
    totalMinutes: 60,
    tools: ['烤箱', '28×28金盘', '电动打蛋器'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28', 'round_6'],
    baseTemp: 165,
    baseBakeMinutes: 20,
    coverKey: 'chiffon',
    sourceNote: '经典开源戚风卷配方审核版',
    ingredients: [
      { id: 'eggs', name: '鸡蛋', amount: 4, unit: '个', discrete: true, note: '分蛋冷藏', stepIndex: 1 },
      { id: 'oil', name: '玉米油', amount: 40, unit: 'g', stepIndex: 1 },
      { id: 'milk', name: '纯牛奶', amount: 55, unit: 'g', stepIndex: 1 },
      { id: 'flour', name: '低筋面粉', amount: 50, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 45, unit: 'g', isSugar: true, note: '打蛋白用', stepIndex: 2 },
      { id: 'cream', name: '动物淡奶油', amount: 180, unit: 'g', note: '夹心打发', stepIndex: 4 }
    ],
    steps: [
      {
        phase: '蛋黄糊与预热',
        warn: '玉米油和牛奶必须充分乳化，面粉 Z 字拌匀防起筋。',
        instruction: '烤箱预热；油奶搅打至「充分乳化」，筛入低粉 Z 字拌匀再加蛋黄拌顺。',
        termInline: { text: '充分乳化', key: 'emulsify' },
        ovenTempBase: 165,
        ingredientIds: ['oil', 'milk', 'flour', 'eggs'],
        timer: { id: 'sr_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '蛋黄糊呈顺滑细腻缎带状',
        illus: 'emul_good',
        termKey: 'emulsify'
      },
      {
        phase: '湿性发泡蛋白',
        warn: '瑞士卷蛋白只需打到湿性大弯钩！打太硬卷起来必开裂。',
        instruction: '蛋白分 3 次加糖打至大弯钩湿性发泡，与蛋黄糊「J 字切拌手法」混匀。',
        termInline: { text: 'J 字切拌手法', key: 'fold_cut' },
        ingredientIds: ['sugar'],
        cue: '提起打蛋头呈柔软大弯钩，不要打成干性直立尖',
        illus: 'peak_wet',
        termKey: 'dry_peak'
      },
      {
        phase: '烘烤出炉晾温',
        warn: '出炉立刻震模拖出烤盘撕开四边油纸散热，切忌捂在热烤盘里。',
        instruction: '倒入铺油布的 28×28 金盘刮平震泡，中层烘烤 20 分钟至轻按有弹性。',
        ovenTempBase: 165,
        ingredientIds: [],
        timer: { id: 'sr_bake', label: '瑞士卷烘烤', mins: 20, theme: 'oven' },
        cue: '表面金黄干燥，轻拍有沙沙弹性',
        illus: 'bake_rise'
      },
      {
        phase: '抹奶油卷起定型',
        warn: '蛋糕胚彻底凉透再抹奶油，否则奶油瞬间融化滑出。',
        instruction: '淡奶油打至 8 分硬挺，起步端堆厚、收尾端抹薄，借助擀面杖卷紧冷藏 1 小时切块。',
        ingredientIds: ['cream'],
        timer: { id: 'sr_chill', label: '冷藏定型', mins: 60, theme: 'rest' },
        cue: '卷心饱满紧实不露缝，热刀切面最干净',
        illus: 'fold_good'
      }
    ]
  },
  {
    id: 'sponge_cake',
    name: '日式全蛋海绵蛋糕',
    subtitle: '蛋香浓郁 · 扎实百搭奶油胚',
    category: '蛋糕',
    difficulty: 2,
    totalMinutes: 60,
    tools: ['烤箱', '电动打蛋器', '活底圆模'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_4', 'round_6', 'round_8'],
    baseTemp: 160,
    baseBakeMinutes: 35,
    coverKey: 'chiffon',
    sourceNote: '经典全蛋海绵配比审核版',
    ingredients: [
      { id: 'eggs', name: '全蛋', amount: 3, unit: '个', discrete: true, note: '常温蛋', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 75, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'flour', name: '低筋面粉', amount: 90, unit: 'g', note: '过筛2次', stepIndex: 2 },
      { id: 'butter', name: '无盐黄油', amount: 25, unit: 'g', note: '融化保温', stepIndex: 3 },
      { id: 'milk', name: '纯牛奶', amount: 30, unit: 'g', stepIndex: 3 }
    ],
    steps: [
      {
        phase: '隔温水打发全蛋',
        warn: '盆底坐 40℃ 温水最易起泡，水温切勿太高烫熟鸡蛋。',
        instruction: '全蛋加细砂糖坐 40℃ 温水高速打发至发白浓稠，提起蛋糊画“8”字 5 秒不消失，低速整理气泡 1 分钟。',
        ovenTempBase: 160,
        ingredientIds: ['eggs', 'sugar'],
        timer: { id: 'sp_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '蛋糊像浓稠炼乳，插一根牙签能稳稳立住 2 秒',
        illus: 'emul_good'
      },
      {
        phase: '切拌低粉',
        warn: '分两次筛入低粉并贴盆底大动作翻拌，防止干粉沉底。',
        instruction: '过筛低筋面粉采用「J 字切拌手法」快速翻拌至看不见干粉。',
        termInline: { text: 'J 字切拌手法', key: 'fold_cut' },
        ingredientIds: ['flour'],
        cue: '面糊依然轻盈有光泽，无白色面粉疙瘩',
        illus: 'fold_good',
        termKey: 'fold_cut'
      },
      {
        phase: '混入温热奶黄油烘烤',
        warn: '黄油牛奶液需保持 50℃ 温热，沿刮刀淋入防止直接沉底消泡。',
        instruction: '融化黄油与牛奶混合保温，淋在刮刀上快速翻拌 20 下入模震泡，中下层烘烤 35 分钟。',
        ovenTempBase: 160,
        ingredientIds: ['butter', 'milk'],
        timer: { id: 'sp_bake', label: '海绵烘烤', mins: 35, theme: 'oven' },
        cue: '顶部微隆金黄，牙签扎入中心拔出干爽即熟',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'pound_cake',
    name: '柠檬糖霜磅蛋糕',
    subtitle: '黄油醇香酸甜 · 回油两天更绝',
    category: '蛋糕',
    difficulty: 1,
    totalMinutes: 65,
    tools: ['烤箱', '磅蛋糕模/吐司盒', '电动打蛋器'],
    baseMoldId: 'toast_450',
    supportedMoldIds: ['toast_450', 'round_6'],
    baseTemp: 170,
    baseBakeMinutes: 42,
    coverKey: 'chiffon',
    sourceNote: '经典四分之一磅蛋糕平衡版',
    ingredients: [
      { id: 'butter', name: '无盐黄油', amount: 120, unit: 'g', note: '室温软化', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 100, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'eggs', name: '常温全蛋', amount: 2, unit: '个', discrete: true, stepIndex: 2 },
      { id: 'flour', name: '低筋面粉', amount: 120, unit: 'g', stepIndex: 2 },
      { id: 'bp', name: '无铝泡打粉', amount: 3, unit: 'g', stepIndex: 2 },
      { id: 'lemon', name: '柠檬皮屑与汁', amount: 15, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '打发黄油与预热',
        warn: '黄油必须软化至一戳出坑但未化油，否则打不蓬松。',
        instruction: '烤箱预热；「黄油室温软化」后加细砂糖中速打发至体积略蓬松发白。',
        termInline: { text: '黄油室温软化', key: 'butter_soft' },
        ovenTempBase: 170,
        ingredientIds: ['butter', 'sugar'],
        timer: { id: 'pd_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '黄油霜发白轻盈呈羽毛状',
        illus: 'butter_good',
        termKey: 'butter_soft'
      },
      {
        phase: '分次加蛋与拌粉',
        warn: '鸡蛋必须是常温且分 4 次加入，一次倒太多会油水分离。',
        instruction: '分 4 次加蛋液搅匀，筛入低粉、泡打粉并加柠檬皮屑与汁拌至无干粉。',
        ingredientIds: ['eggs', 'flour', 'bp', 'lemon'],
        cue: '呈细腻浓稠光泽面糊，填入垫油纸的模具',
        illus: 'fold_good'
      },
      {
        phase: '烘烤自然开裂',
        warn: '烤至第 15 分钟可迅速在中间划一刀，裂口更笔直漂亮。',
        instruction: '送入中下层烘烤 42 分钟，出炉刷少许柠檬糖水趁温保鲜膜包紧冷藏回油 1 晚。',
        ovenTempBase: 170,
        ingredientIds: [],
        timer: { id: 'pd_bake', label: '磅蛋糕烘烤', mins: 42, theme: 'oven' },
        cue: '顶部自然金黄爆裂，竹签插入无湿糊',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'brownie',
    name: '脆皮核桃布朗尼',
    subtitle: '零技巧搅一搅 · 浓郁爆浆巧克力',
    category: '蛋糕',
    difficulty: 1,
    totalMinutes: 40,
    tools: ['烤箱', '手动打蛋器', '油纸'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_6', 'round_8', 'pan_28'],
    baseTemp: 175,
    baseBakeMinutes: 22,
    coverKey: 'basque',
    sourceNote: '美式经典裂纹脆皮布朗尼审核版',
    ingredients: [
      { id: 'choc', name: '65%黑巧克力', amount: 120, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '无盐黄油', amount: 75, unit: 'g', stepIndex: 1 },
      { id: 'eggs', name: '常温全蛋', amount: 2, unit: '个', discrete: true, stepIndex: 2 },
      { id: 'sugar', name: '细砂糖', amount: 75, unit: 'g', isSugar: true, stepIndex: 2 },
      { id: 'flour', name: '低筋面粉', amount: 55, unit: 'g', stepIndex: 2 },
      { id: 'walnut', name: '熟核桃仁', amount: 50, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '融化巧克力黄油',
        warn: '隔热水温度不超过 60℃ 且严防进水，否则巧克力结块。',
        instruction: '黑巧与黄油隔温水融化拌匀至镜面顺滑，离火晾温至 45℃；同步预热烤箱。',
        ovenTempBase: 175,
        ingredientIds: ['choc', 'butter'],
        timer: { id: 'br_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '巧克力黄油液乌黑发亮无颗粒',
        illus: 'emul_good'
      },
      {
        phase: '溶糖拌粉入模',
        warn: '蛋与糖充分搅至糖融化，是烤出亮面纸脆皮的秘诀。',
        instruction: '全蛋加细砂糖快速搅匀 1 分钟，倒入温巧克力液拌匀，筛入低粉与核桃切拌至无干粉。',
        ingredientIds: ['eggs', 'sugar', 'flour', 'walnut'],
        cue: '浓稠深棕巧克力面糊，铺进油纸模抹平',
        illus: 'fold_good'
      },
      {
        phase: '短时快烤留湿润',
        warn: '切忌烤过头！布朗尼烤太干会像硬蛋糕，留微湿心最好吃。',
        instruction: '送入中层烘烤 22 分钟，出炉彻底放凉再切方块。',
        ovenTempBase: 175,
        ingredientIds: [],
        timer: { id: 'br_bake', label: '布朗尼烘烤', mins: 22, theme: 'oven' },
        cue: '表面泛亮纸脆皮微裂，牙签插入带少量湿润碎屑即可出炉',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'madeleine',
    name: '法式香草玛德琳',
    subtitle: '经典大肚脐贝壳 · 下午茶绝配',
    category: '蛋糕',
    difficulty: 1,
    totalMinutes: 45,
    tools: ['烤箱', '玛德琳/马芬模', '手动打蛋器'],
    baseMoldId: 'cup_6',
    supportedMoldIds: ['cup_6', 'pan_28'],
    baseTemp: 185,
    baseBakeMinutes: 13,
    coverKey: 'cookie',
    sourceNote: '法式冷藏鼓肚玛德琳审核版',
    ingredients: [
      { id: 'eggs', name: '全蛋', amount: 2, unit: '个', discrete: true, stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 70, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'flour', name: '低筋面粉', amount: 90, unit: 'g', stepIndex: 1 },
      { id: 'bp', name: '无铝泡打粉', amount: 3, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '融化无盐黄油', amount: 85, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '拌匀基础面糊',
        warn: '无需打发鸡蛋，轻轻搅匀即可避免烤出粗糙大气孔。',
        instruction: '全蛋加细砂糖手动搅匀，筛入低筋面粉与泡打粉拌至顺滑无干粉。',
        ingredientIds: ['eggs', 'sugar', 'flour', 'bp'],
        cue: '顺滑粘稠淡黄色面糊',
        illus: 'emul_good'
      },
      {
        phase: '加黄油冷藏醒面',
        warn: '冷藏温差是烤出高高“大肚脐”的关键，至少冷藏 30 分钟！',
        instruction: '倒入温热融化黄油拌匀至有光泽，装入裱花袋放冰箱冷藏醒面 30 分钟。',
        ingredientIds: ['butter'],
        timer: { id: 'md_chill', label: '面糊冷藏醒面', mins: 30, theme: 'rest' },
        cue: '冷藏后面糊变稠，挤入涂油模具 8 分满',
        illus: 'butter_good'
      },
      {
        phase: '高温快烤鼓肚',
        warn: '模具需提前充分预热烤箱，温差大肚脐最高。',
        instruction: '挤入模具 8 分满，送入预热好的 185℃ 烤箱中层烤 13 分钟。',
        ovenTempBase: 185,
        ingredientIds: [],
        timer: { id: 'md_bake', label: '玛德琳烘烤', mins: 13, theme: 'oven' },
        cue: '中心高高鼓起肚脐、边缘金黄微脆即出炉',
        illus: 'bake_rise'
      }
    ]
  },

  // === 芝士类补充（3款） ===
  {
    id: 'japanese_cheesecake',
    name: '日式轻乳酪蛋糕',
    subtitle: '入口即化云朵芝士 · 水浴不开裂',
    category: '芝士',
    difficulty: 3,
    totalMinutes: 90,
    tools: ['烤箱', '深烤盘', '电动打蛋器'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_6', 'round_8'],
    baseTemp: 145,
    baseBakeMinutes: 60,
    coverKey: 'basque',
    sourceNote: '日式水浴轻芝士标准版',
    ingredients: [
      { id: 'cheese', name: '奶油奶酪', amount: 120, unit: 'g', stepIndex: 1 },
      { id: 'milk', name: '纯牛奶', amount: 80, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '无盐黄油', amount: 25, unit: 'g', stepIndex: 1 },
      { id: 'eggs', name: '鸡蛋', amount: 3, unit: '个', discrete: true, note: '分蛋', stepIndex: 2 },
      { id: 'flour', name: '低筋面粉', amount: 30, unit: 'g', stepIndex: 2 },
      { id: 'sugar', name: '细砂糖', amount: 45, unit: 'g', isSugar: true, stepIndex: 3 }
    ],
    steps: [
      {
        phase: '隔水融化奶酪',
        warn: '奶酪糊一定要隔热水搅到完全无颗粒，或过筛 1 遍。',
        instruction: '奶油奶酪、牛奶与黄油隔热水搅匀至丝滑，离火晾温；同时预热烤箱。',
        ovenTempBase: 145,
        ingredientIds: ['cheese', 'milk', 'butter'],
        timer: { id: 'jc_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '细腻无奶酪颗粒的温热奶酪液',
        illus: 'emul_good'
      },
      {
        phase: '拌蛋黄与过筛低粉',
        instruction: '分蛋，蛋黄加入奶酪糊搅匀，筛入低筋面粉拌顺备用。',
        ingredientIds: ['eggs', 'flour'],
        cue: '奶酪蛋黄糊柔滑挂勺',
        illus: 'fold_good'
      },
      {
        phase: '蛋白湿性打发与水浴烤',
        warn: '轻芝士蛋白只需打到湿性大弯钩！打太干表面必大裂。',
        instruction: '蛋白分 3 次加糖打至湿性大弯钩，切拌入奶酪糊，采用「水浴烘烤法」145℃ 烤 60 分钟，关火焖 20 分钟出炉。',
        termInline: { text: '水浴烘烤法', key: 'water_bath' },
        ovenTempBase: 145,
        ingredientIds: ['sugar'],
        timer: { id: 'jc_bake', label: '水浴慢烤', mins: 60, theme: 'oven' },
        cue: '表皮金黄平整无裂纹，冷藏 4 小时口感最棉润',
        illus: 'bath_good',
        termKey: 'water_bath'
      }
    ]
  },
  {
    id: 'ny_cheesecake',
    name: '经典纽约重芝士蛋糕',
    subtitle: '浓醇绵密乳酪 · 酥脆饼干底',
    category: '芝士',
    difficulty: 2,
    totalMinutes: 85,
    tools: ['烤箱', '深烤盘', '活底圆模'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_6', 'round_8'],
    baseTemp: 155,
    baseBakeMinutes: 55,
    coverKey: 'basque',
    sourceNote: 'Sally\'s Baking Addiction 经典水浴重芝士审核版',
    ingredients: [
      { id: 'biscuit', name: '消化饼干碎', amount: 80, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '融化黄油', amount: 35, unit: 'g', stepIndex: 1 },
      { id: 'cheese', name: '奶油奶酪', amount: 300, unit: 'g', note: '室温软化', stepIndex: 2 },
      { id: 'sugar', name: '细砂糖', amount: 65, unit: 'g', isSugar: true, stepIndex: 2 },
      { id: 'eggs', name: '常温全蛋', amount: 2, unit: '个', discrete: true, stepIndex: 2 },
      { id: 'cream', name: '酸奶油/淡奶油', amount: 100, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '压实饼干底',
        warn: '活底模外部务必包紧 2 层加厚锡纸防进水。',
        instruction: '饼干碎与融化黄油拌匀，倒入模底用杯底用力压实，放冷藏定型 15 分钟；同步预热烤箱。',
        ovenTempBase: 155,
        ingredientIds: ['biscuit', 'butter'],
        timer: { id: 'ny_pre', label: '预热与饼底定型', mins: 15, theme: 'oven' },
        cue: '饼干底紧实平整不松散',
        illus: 'butter_good'
      },
      {
        phase: '低速拌匀芝士糊',
        warn: '加鸡蛋后全程低速轻搅，切忌打进过多空气导致烘烤开裂。',
        instruction: '软化奶酪加细砂糖搅顺，逐个加入常温鸡蛋拌匀，最后拌入淡奶油倒入模具。',
        ingredientIds: ['cheese', 'sugar', 'eggs', 'cream'],
        cue: '顺滑无大气泡，轻震 2 下消泡',
        illus: 'emul_good'
      },
      {
        phase: '水浴慢烤焖凉',
        warn: '烤完千万别立刻拿出来！烤箱门开条缝焖 45 分钟防热冲击开裂。',
        instruction: '采用「水浴烘烤法」155℃ 烤 55 分钟至中心微晃，关火虚掩门焖 45 分钟后冷藏过夜。',
        termInline: { text: '水浴烘烤法', key: 'water_bath' },
        ovenTempBase: 155,
        ingredientIds: [],
        timer: { id: 'ny_bake', label: '重芝士水浴烤', mins: 55, theme: 'oven' },
        cue: '边缘定型、中心 5cm 微微颤动即可关火',
        illus: 'bath_good',
        termKey: 'water_bath'
      }
    ]
  },
  {
    id: 'matcha_basque',
    name: '宇治抹茶流心巴斯克',
    subtitle: '微苦茶香融乳酪 · 搅匀快烤',
    category: '芝士',
    difficulty: 1,
    totalMinutes: 40,
    tools: ['烤箱', '手动打蛋器', '油纸'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_4', 'round_6', 'round_8'],
    baseTemp: 215,
    baseBakeMinutes: 23,
    coverKey: 'basque',
    sourceNote: '日式宇治抹茶巴斯克配方审核版',
    ingredients: [
      { id: 'cheese', name: '奶油奶酪', amount: 250, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 60, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'eggs', name: '常温全蛋', amount: 2, unit: '个', discrete: true, stepIndex: 2 },
      { id: 'matcha', name: '宇治抹茶粉', amount: 10, unit: 'g', note: '先用热奶油化开', stepIndex: 2 },
      { id: 'cream', name: '动物淡奶油', amount: 150, unit: 'g', stepIndex: 2 },
      { id: 'starch', name: '玉米淀粉', amount: 10, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '预热与化开抹茶',
        warn: '抹茶粉直接倒容易结颗粒，先取 30g 温热淡奶油调成顺滑茶糊再混合。',
        instruction: '烤箱高温预热；奶酪加细砂糖压拌顺滑，另取少许温奶油将抹茶粉化开无颗粒。',
        ovenTempBase: 215,
        ingredientIds: ['cheese', 'sugar'],
        timer: { id: 'mb_pre', label: '高温预热', mins: 10, theme: 'oven' },
        cue: '抹茶糊墨绿顺滑无小黑点',
        illus: 'emul_good'
      },
      {
        phase: '混合过筛入模',
        instruction: '奶酪糊分次加全蛋搅匀，倒入抹茶糊、剩余淡奶油和淀粉拌匀，过筛倒入揉皱油纸模。',
        ingredientIds: ['eggs', 'matcha', 'cream', 'starch'],
        cue: '细腻翠绿芝士糊，无干粉颗粒',
        illus: 'fold_good'
      },
      {
        phase: '高温快烤留流心',
        warn: '烤满 20 分钟守炉观察，顶部焦糖褐、中心明显晃动即出炉。',
        instruction: '中上层 215℃ 烘烤 23 分钟，放凉后冷藏 4 小时以上切块享用。',
        ovenTempBase: 215,
        ingredientIds: [],
        timer: { id: 'mb_bake', label: '抹茶巴斯克烤', mins: 23, theme: 'oven' },
        cue: '出炉像嫩布丁般轻晃，冷藏后呈现醇厚抹茶流心',
        illus: 'bake_rise'
      }
    ]
  },

  // === 饼干小点类补充（4款） ===
  {
    id: 'danish_butter_cookie',
    name: '珍妮风挤花黄油曲奇',
    subtitle: '入口即化酥松 · 清晰立体花纹',
    category: '饼干',
    difficulty: 2,
    totalMinutes: 45,
    tools: ['烤箱', '电动打蛋器', '8齿裱花嘴'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28', 'round_6'],
    baseTemp: 155,
    baseBakeMinutes: 22,
    coverKey: 'cookie',
    sourceNote: '经典港式珍妮曲奇配比审核版',
    ingredients: [
      { id: 'butter', name: '发酵无盐黄油', amount: 110, unit: 'g', note: '室温软化', stepIndex: 1 },
      { id: 'sugar', name: '糖粉', amount: 40, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'salt', name: '细盐', amount: 1, unit: 'g', stepIndex: 1 },
      { id: 'flour', name: '低筋面粉', amount: 100, unit: 'g', stepIndex: 2 },
      { id: 'starch', name: '玉米淀粉', amount: 35, unit: 'g', note: '酥松秘诀', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '充分打发黄油',
        warn: '黄油必须软化到位再打发至发白蓬松，否则挤花极费力且纹路不酥。',
        instruction: '确认「黄油室温软化」，加糖粉和盐中速打发 2 分钟至体积蓬松发白如冰淇淋状。',
        termInline: { text: '黄油室温软化', key: 'butter_soft' },
        ovenTempBase: 155,
        ingredientIds: ['butter', 'sugar', 'salt'],
        timer: { id: 'db_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '黄油霜发白轻盈、提起呈尖峰',
        illus: 'butter_good',
        termKey: 'butter_soft'
      },
      {
        phase: '压拌筛粉挤花',
        warn: '若室温较高面糊变软，挤好后连烤盘冷藏 10 分钟再烤，花纹绝不塌。',
        instruction: '过筛低筋面粉与玉米淀粉，刮刀压拌至无干粉，装入双层裱花袋垂直挤出立体花纹。',
        ingredientIds: ['flour', 'starch'],
        cue: '曲奇糊细腻可顺滑挤出，花纹棱角分明',
        illus: 'fold_good'
      },
      {
        phase: '低温慢烤保酥脆',
        instruction: '送入预热好的 155℃ 中层烘烤 22 分钟至边缘微金黄，烤盘凉透再取下。',
        ovenTempBase: 155,
        ingredientIds: [],
        timer: { id: 'db_bake', label: '珍妮曲奇烘烤', mins: 22, theme: 'oven' },
        cue: '底面浅焦糖色、整体乳黄酥松不发黑',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'choc_chip_cookie',
    name: '美式软心巧克力豆曲奇',
    subtitle: '外脆内软拉丝 · 焦香红糖风味',
    category: '饼干',
    difficulty: 1,
    totalMinutes: 35,
    tools: ['烤箱', '手动打蛋器', '油纸'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28', 'round_6'],
    baseTemp: 175,
    baseBakeMinutes: 12,
    coverKey: 'cookie',
    sourceNote: 'Serious Eats 美式软曲奇审核版',
    ingredients: [
      { id: 'butter', name: '软化黄油', amount: 85, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '红糖+细砂糖', amount: 75, unit: 'g', isSugar: true, note: '红糖多更软糯', stepIndex: 1 },
      { id: 'egg', name: '常温全蛋', amount: 1, unit: '个', discrete: true, stepIndex: 1 },
      { id: 'flour', name: '中筋/低筋面粉', amount: 135, unit: 'g', stepIndex: 2 },
      { id: 'soda', name: '小苏打', amount: 2, unit: 'g', stepIndex: 2 },
      { id: 'choc', name: '耐烤巧克力豆', amount: 90, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '拌匀黄油红糖蛋',
        instruction: '烤箱预热；软化黄油与红糖、细砂糖搅匀，打入常温全蛋搅至顺滑。',
        ovenTempBase: 175,
        ingredientIds: ['butter', 'sugar', 'egg'],
        timer: { id: 'cc_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '呈焦糖色顺滑浓糊',
        illus: 'butter_good'
      },
      {
        phase: '拌入面粉与巧克力豆',
        warn: '搓成约 40g 大圆球，相互间隔 5cm 以上留足延展空间。',
        instruction: '加入面粉、小苏打与巧克力豆拌至无干粉，分成圆球摆盘（表面可再按几颗巧克力豆）。',
        ingredientIds: ['flour', 'soda', 'choc'],
        cue: '面团成团不粘手，间距充足防烤连片',
        illus: 'fold_good'
      },
      {
        phase: '快烤 12 分钟出炉',
        warn: '出炉时中心摸起来偏软是正常的！在热烤盘静置 5 分钟余温定型就是完美软心。',
        instruction: '中层 175℃ 烘烤 12 分钟至边缘金黄定型，出炉晾 5 分钟享用。',
        ovenTempBase: 175,
        ingredientIds: [],
        timer: { id: 'cc_bake', label: '软曲奇烘烤', mins: 12, theme: 'oven' },
        cue: '边缘脆黄、中心微鼓柔软，掰开有融化巧克力',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'financier',
    name: '焦化黄油杏仁费南雪',
    subtitle: '臻果焦香金砖 · 消耗剩余蛋清',
    category: '饼干',
    difficulty: 1,
    totalMinutes: 40,
    tools: ['烤箱', '费南雪/马芬模', '小奶锅'],
    baseMoldId: 'cup_6',
    supportedMoldIds: ['cup_6', 'pan_28'],
    baseTemp: 185,
    baseBakeMinutes: 15,
    coverKey: 'cookie',
    sourceNote: '法式榛果焦化黄油费南雪审核版',
    ingredients: [
      { id: 'butter', name: '无盐黄油', amount: 75, unit: 'g', note: '熬至榛果色', stepIndex: 1 },
      { id: 'egg_white', name: '鸡蛋清', amount: 2, unit: '个', discrete: true, note: '不需打发', stepIndex: 2 },
      { id: 'sugar', name: '细砂糖/糖粉', amount: 65, unit: 'g', isSugar: true, stepIndex: 2 },
      { id: 'almond', name: '杏仁粉', amount: 45, unit: 'g', stepIndex: 2 },
      { id: 'flour', name: '低筋面粉', amount: 35, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '熬焦化榛果黄油',
        warn: '黄油冒泡转为琥珀茶色并散发出浓郁坚果香立刻离火坐冷水降温，多熬 10 秒就会焦苦！',
        instruction: '小奶锅中小火煮沸黄油至底部出现浅褐色沉淀、散发榛果香立刻关火，晾至 50℃ 过滤杂质；同步预热烤箱。',
        ovenTempBase: 185,
        ingredientIds: ['butter'],
        timer: { id: 'fn_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '过滤后的黄油呈透亮琥珀茶色，坚果香扑鼻',
        illus: 'emul_good'
      },
      {
        phase: '蛋白拌粉混黄油',
        instruction: '蛋清加糖搅至微起粗泡（无需打发），筛入杏仁粉与低粉拌匀，分两次加入温焦化黄油拌至丝滑。',
        ingredientIds: ['egg_white', 'sugar', 'almond', 'flour'],
        cue: '丝滑光泽面糊，挤入模具 8 分满',
        illus: 'fold_good'
      },
      {
        phase: '高温烤出酥边',
        instruction: '中层 185℃ 烘烤 15 分钟至四周焦糖脆边、中心微鼓，出炉立刻脱模晾温。',
        ovenTempBase: 185,
        ingredientIds: [],
        timer: { id: 'fn_bake', label: '费南雪烘烤', mins: 15, theme: 'oven' },
        cue: '外圈微焦香脆、内里湿润松软',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'palmier',
    name: '酥脆千层蝴蝶酥',
    subtitle: '现成手抓饼/酥皮快手版 · 焦糖脆',
    category: '饼干',
    difficulty: 1,
    totalMinutes: 30,
    tools: ['烤箱', '烤盘', '油纸'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28'],
    baseTemp: 195,
    baseBakeMinutes: 18,
    coverKey: 'cookie',
    sourceNote: '居家零失败酥皮蝴蝶酥版',
    ingredients: [
      { id: 'pastry', name: '冷冻千层酥皮', amount: 200, unit: 'g', note: '略解冻勿太软', stepIndex: 1 },
      { id: 'sugar', name: '粗颗粒白砂糖', amount: 35, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'butter', name: '融化黄油', amount: 15, unit: 'g', note: '刷表面增香', stepIndex: 1 }
    ],
    steps: [
      {
        phase: '撒糖对折冷冻切片',
        warn: '操作期间酥皮变软发粘就放冷冻 5 分钟，冷酥皮层次才最脆。',
        instruction: '烤箱预热；酥皮双面刷薄黄油均匀擀压进粗白糖，两边向中心对折两次卷起，冷冻 10 分钟切成 1cm 厚片。',
        ovenTempBase: 195,
        ingredientIds: ['pastry', 'sugar', 'butter'],
        timer: { id: 'pm_pre', label: '预热与冷冻定型', mins: 10, theme: 'oven' },
        cue: '切面爱心纹路清晰，摆烤盘间隔 4cm 防涨连',
        illus: 'butter_good'
      },
      {
        phase: '高温起酥翻面烤',
        warn: '烤到第 10 分钟迅速翻面一次，两面焦糖才都酥脆不糊底。',
        instruction: '送入 195℃ 中层烘烤 18 分钟（第 10 分钟翻面），出炉彻底凉透立刻变酥脆。',
        ovenTempBase: 195,
        ingredientIds: [],
        timer: { id: 'pm_bake', label: '蝴蝶酥烘烤', mins: 18, theme: 'oven' },
        cue: '层层绽开成金色焦糖爱心状',
        illus: 'bake_rise'
      }
    ]
  },

  // === 泡芙与塔派类（4款） ===
  {
    id: 'choux_puff',
    name: '香草卡仕达大泡芙',
    subtitle: '零泡打粉蒸汽空心 · 爆浆冰乳馅',
    category: '泡芙塔派',
    difficulty: 2,
    totalMinutes: 65,
    tools: ['烤箱', '小奶锅', '裱花袋'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28', 'cup_6'],
    baseTemp: 200,
    baseBakeMinutes: 28,
    coverKey: 'pudding',
    sourceNote: 'Serious Eats 蒸汽空心泡芙科学版',
    ingredients: [
      { id: 'water', name: '水/牛奶', amount: 100, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '无盐黄油', amount: 45, unit: 'g', stepIndex: 1 },
      { id: 'flour', name: '中筋/低筋面粉', amount: 60, unit: 'g', stepIndex: 1 },
      { id: 'eggs', name: '常温全蛋液', amount: 2, unit: '个', discrete: true, note: '分次加看状态', stepIndex: 2 },
      { id: 'cream', name: '冷藏淡奶油', amount: 150, unit: 'g', note: '打发做馅', stepIndex: 4 },
      { id: 'sugar', name: '细砂糖', amount: 15, unit: 'g', isSugar: true, note: '奶油馅用', stepIndex: 4 }
    ],
    steps: [
      {
        phase: '烫面糊化与预热',
        warn: '水和黄油必须彻底煮沸再倒面粉，并小火炒至锅底出现一层薄膜才算糊化成功。',
        instruction: '烤箱预热 200℃；水与黄油煮沸离火一次性倒入面粉拌成团，回小火翻炒 40 秒至锅底起薄膜。',
        ovenTempBase: 200,
        ingredientIds: ['water', 'butter', 'flour'],
        timer: { id: 'cp_pre', label: '高温预热', mins: 12, theme: 'oven' },
        cue: '面团光滑抱团不粘锅，锅底现一层薄白膜',
        illus: 'butter_good'
      },
      {
        phase: '分次加蛋看倒三角',
        warn: '蛋液绝对不要一次全倒！看刮刀状态决定是否继续加，太稀烤不起来。',
        instruction: '面团晾温至 60℃（不烫手），分 4 次少量加蛋液拌匀，至刮刀提起呈 4cm 光滑倒三角不滴落。',
        ingredientIds: ['eggs'],
        cue: '刮刀倒挂光滑“倒三角”尖端微弯不滑落',
        illus: 'emul_good'
      },
      {
        phase: '先高后低烤定型',
        warn: '前 20 分钟严禁开烤箱门！冷风灌入泡芙瞬间瘪塌。',
        instruction: '挤核桃大小面糊（间距 4cm），200℃ 烤 15 分钟涨大后转 175℃ 再烤 13 分钟烤干外壳。',
        ovenTempBase: 200,
        ingredientIds: [],
        timer: { id: 'cp_bake', label: '泡芙烘烤(15分后降25℃)', mins: 28, theme: 'oven' },
        cue: '裂纹缝隙也呈均匀金黄色且外壳干挺再出炉',
        illus: 'bake_rise'
      },
      {
        phase: '凉透挤入冰奶油馅',
        instruction: '泡芙壳彻底晾凉后底部戳小孔，淡奶油加糖打发至 8 分挺立挤满即可享用。',
        ingredientIds: ['cream', 'sugar'],
        cue: '拿在手里沉甸甸的满心爆浆感',
        illus: 'peak_dry'
      }
    ]
  },
  {
    id: 'egg_tart',
    name: '葡式焦糖嫩蛋挞',
    subtitle: '5 分钟调液 · 酥皮嫩滑布丁心',
    category: '泡芙塔派',
    difficulty: 1,
    totalMinutes: 30,
    tools: ['烤箱/空气炸锅', '滤网'],
    baseMoldId: 'cup_6',
    supportedMoldIds: ['cup_6', 'pan_28'],
    baseTemp: 205,
    baseBakeMinutes: 20,
    coverKey: 'pudding',
    sourceNote: '经典葡式蛋挞液黄金比例版',
    ingredients: [
      { id: 'shells', name: '冷冻蛋挞皮', amount: 6, unit: '个', discrete: true, stepIndex: 1 },
      { id: 'milk', name: '纯牛奶', amount: 80, unit: 'g', stepIndex: 1 },
      { id: 'cream', name: '动物淡奶油', amount: 90, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 22, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'yolks', name: '鸡蛋黄', amount: 2, unit: '个', discrete: true, note: '全用蛋黄最香嫩', stepIndex: 1 }
    ],
    steps: [
      {
        phase: '调蛋挞液与预热',
        warn: '蛋挞液务必过筛 2 遍，烤出来才会像镜面一样嫩滑无气泡。',
        instruction: '烤箱预热 205℃；牛奶、淡奶油、细砂糖与蛋黄轻柔搅匀至糖融化，过筛 2 遍倒入蛋挞皮 8.5 分满。',
        ovenTempBase: 205,
        ingredientIds: ['shells', 'milk', 'cream', 'sugar', 'yolks'],
        timer: { id: 'et_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '挞液淡黄丝滑无浮沫，不要倒太满防溢出',
        illus: 'emul_good'
      },
      {
        phase: '高温烤出焦糖斑',
        warn: '最后 3 分钟盯住表面，出现诱人焦糖虎皮斑立刻出炉防烤老。',
        instruction: '送入中层 205℃ 烘烤 20 分钟，出炉微晾 3 分钟防烫嘴。',
        ovenTempBase: 205,
        ingredientIds: [],
        timer: { id: 'et_bake', label: '葡式蛋挞烘烤', mins: 20, theme: 'oven' },
        cue: '酥皮层层起酥、中心鼓起泛焦糖斑点',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'apple_pie',
    name: '肉桂焦糖苹果派',
    subtitle: '满屋暖暖苹果肉桂香 · 酥香派底',
    category: '泡芙塔派',
    difficulty: 2,
    totalMinutes: 75,
    tools: ['烤箱', '派盘/圆模', '平底锅'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_6', 'round_8'],
    baseTemp: 185,
    baseBakeMinutes: 30,
    coverKey: 'cookie',
    sourceNote: 'King Arthur 经典家庭苹果派精简版',
    ingredients: [
      { id: 'flour', name: '低筋面粉', amount: 140, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '冰冷黄油丁', amount: 70, unit: 'g', note: '切小丁保持冰硬', stepIndex: 1 },
      { id: 'ice_water', name: '冰水', amount: 35, unit: 'g', stepIndex: 1 },
      { id: 'apple', name: '苹果丁', amount: 300, unit: 'g', note: '去皮切1cm丁', stepIndex: 2 },
      { id: 'sugar', name: '黄糖/细砂糖', amount: 35, unit: 'g', isSugar: true, stepIndex: 2 },
      { id: 'cinnamon', name: '肉桂粉+玉米淀粉', amount: 8, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '搓冰黄油派皮冷藏',
        warn: '黄油一定要冰冷切丁搓成粗沙砾，绝不能揉融化，烤完才起酥。',
        instruction: '冰黄油丁与面粉搓成粗玉米渣状，加冰水抓成团按扁冷藏松弛 25 分钟。',
        ingredientIds: ['flour', 'butter', 'ice_water'],
        timer: { id: 'ap_chill', label: '派皮冷藏松弛', mins: 25, theme: 'rest' },
        cue: '面团成团不粘手，可见点状小黄油块',
        illus: 'butter_hard'
      },
      {
        phase: '炒香焦糖肉桂苹果馅',
        instruction: '平底锅中火炒苹果丁与糖至变软出汁，拌入肉桂粉和少许淀粉收浓彻底晾凉；同步预热烤箱。',
        ovenTempBase: 185,
        ingredientIds: ['apple', 'sugar', 'cinnamon'],
        timer: { id: 'ap_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '苹果晶莹微软、汤汁浓稠不稀流',
        illus: 'emul_good'
      },
      {
        phase: '擀皮铺馅编网烘烤',
        instruction: '派皮擀开铺底叉小孔，填入晾凉苹果馅，剩余面皮切条编网刷蛋液，185℃ 烤 30 分钟。',
        ovenTempBase: 185,
        ingredientIds: [],
        timer: { id: 'ap_bake', label: '苹果派烘烤', mins: 30, theme: 'oven' },
        cue: '网状酥皮金黄鼓泡、苹果馅滋滋冒泡',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'lemon_tart',
    name: '法式清新柠檬挞',
    subtitle: '酸甜丝滑凝乳 · 解腻高级感',
    category: '泡芙塔派',
    difficulty: 2,
    totalMinutes: 65,
    tools: ['烤箱', '挞模/圆模', '小奶锅'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_6', 'cup_6'],
    baseTemp: 175,
    baseBakeMinutes: 18,
    coverKey: 'pudding',
    sourceNote: '经典法式柠檬凝乳挞审核版',
    ingredients: [
      { id: 'flour', name: '低筋面粉', amount: 110, unit: 'g', note: '挞壳用', stepIndex: 1 },
      { id: 'butter_crust', name: '软化黄油(挞壳)', amount: 55, unit: 'g', stepIndex: 1 },
      { id: 'lemon_juice', name: '鲜榨柠檬汁', amount: 75, unit: 'g', stepIndex: 2 },
      { id: 'sugar', name: '细砂糖', amount: 75, unit: 'g', isSugar: true, stepIndex: 2 },
      { id: 'eggs', name: '全蛋', amount: 2, unit: '个', discrete: true, stepIndex: 2 },
      { id: 'butter_curd', name: '冷黄油(凝乳)', amount: 60, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '盲烤酥脆挞壳',
        warn: '挞底务必用叉子扎满小孔并压重物（或干豆），防止底面鼓包。',
        instruction: '烤箱预热 175℃；低粉与软化黄油加少许糖抓匀压入挞模，扎孔后烤 18 分钟至金黄放凉。',
        ovenTempBase: 175,
        ingredientIds: ['flour', 'butter_crust'],
        timer: { id: 'lt_bake', label: '挞壳盲烤', mins: 18, theme: 'oven' },
        cue: '挞壳干爽金黄酥脆',
        illus: 'bake_rise'
      },
      {
        phase: '熬制丝滑柠檬凝乳',
        warn: '小火不停搅拌至 82℃ 微微挂勺浓稠立刻离火，切勿煮沸变蛋花。',
        instruction: '柠檬汁、细砂糖与全蛋小火不停搅至浓稠离火，晾至 50℃ 拌入冷黄油丁至丝滑，过筛倒入挞壳冷藏 3 小时。',
        ingredientIds: ['lemon_juice', 'sugar', 'eggs', 'butter_curd'],
        timer: { id: 'lt_chill', label: '冷藏凝固', mins: 180, theme: 'rest' },
        cue: '柠檬凝乳如丝绸镜面，冷藏后清爽定型',
        illus: 'emul_good'
      }
    ]
  },

  // === 布丁与慕斯类补充（3款） ===
  {
    id: 'creme_brulee',
    name: '法式脆皮烤布蕾',
    subtitle: '勺背敲开焦糖脆壳 · 冰火香草心',
    category: '布丁慕斯',
    difficulty: 1,
    totalMinutes: 55,
    tools: ['烤箱', '深烤盘', '喷枪/小汤勺'],
    baseMoldId: 'cup_6',
    supportedMoldIds: ['cup_6'],
    baseTemp: 150,
    baseBakeMinutes: 35,
    coverKey: 'pudding',
    sourceNote: '经典法式焦糖烤布蕾标准版',
    ingredients: [
      { id: 'cream', name: '动物淡奶油', amount: 300, unit: 'g', stepIndex: 1 },
      { id: 'milk', name: '纯牛奶', amount: 80, unit: 'g', stepIndex: 1 },
      { id: 'yolks', name: '鸡蛋黄', amount: 4, unit: '个', discrete: true, stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 40, unit: 'g', isSugar: true, note: '另备表面撒糖', stepIndex: 1 }
    ],
    steps: [
      {
        phase: '温热奶油与过筛',
        warn: '淡奶油微温溶糖即可，绝不煮沸；过筛 2 次保证无蜂窝。',
        instruction: '淡奶油、牛奶与糖微热融化离火，缓缓冲入搅散的蛋黄搅匀，过筛 2 遍倒入浅烤碗。',
        ovenTempBase: 150,
        ingredientIds: ['cream', 'milk', 'yolks', 'sugar'],
        timer: { id: 'cb_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '布蕾液浓滑无泡沫',
        illus: 'emul_good'
      },
      {
        phase: '水浴慢烤冷藏炙糖',
        instruction: '采用「水浴烘烤法」150℃ 烤 35 分钟至中心轻颤，冷藏 4 小时后表面撒薄糖烧出琥珀脆壳。',
        termInline: { text: '水浴烘烤法', key: 'water_bath' },
        ovenTempBase: 150,
        ingredientIds: [],
        timer: { id: 'cb_bake', label: '水浴慢烤', mins: 35, theme: 'oven' },
        cue: '敲开脆焦糖壳，内里如冰激凌般嫩滑',
        illus: 'bath_good',
        termKey: 'water_bath'
      }
    ]
  },
  {
    id: 'panna_cotta',
    name: '意式香草牛奶奶冻',
    subtitle: '免烤箱 10 分钟搞定 · 嫩滑 Q 弹',
    category: '免烤箱',
    difficulty: 1,
    totalMinutes: 15,
    noOven: true,
    tools: ['免烤箱', '小奶锅', '布丁杯'],
    baseMoldId: 'cup_6',
    supportedMoldIds: ['cup_6', 'round_6'],
    coverKey: 'pudding',
    sourceNote: '意式 1.8% 吉利丁黄金嫩奶冻版',
    ingredients: [
      { id: 'cream', name: '动物淡奶油', amount: 200, unit: 'g', stepIndex: 1 },
      { id: 'milk', name: '纯牛奶', amount: 200, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 32, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'gelatin', name: '吉利丁片', amount: 7, unit: 'g', note: '提前冰水泡软', stepIndex: 1 }
    ],
    steps: [
      {
        phase: '冰水泡发吉利丁',
        warn: '吉利丁片必须用冰水泡 5 分钟挤干，加热融化温度切勿超过 60℃（煮沸会失去凝固力）。',
        instruction: '吉利丁片浸冰水泡软；牛奶、淡奶油与细砂糖小火加热至 55℃ 溶糖离火。',
        ingredientIds: ['gelatin', 'cream', 'milk', 'sugar'],
        cue: '奶液温热冒微汽但不沸腾，放入挤干吉利丁搅匀融化',
        illus: 'emul_good'
      },
      {
        phase: '过筛装杯冷藏定型',
        instruction: '奶液过筛 1 遍倒入杯中撇去气泡，放冰箱冷藏 4 小时以上即可搭配果酱享用。',
        ingredientIds: [],
        timer: { id: 'pc_chill', label: '冰箱冷藏定型', mins: 240, theme: 'rest' },
        cue: '摇晃杯身如白玉布丁般 DuangDuang 颤动',
        illus: 'bath_good'
      }
    ]
  },
  {
    id: 'strawberry_mousse',
    name: '酸奶草莓云朵慕斯',
    subtitle: '免烤箱粉嫩高颜值 · 清爽不腻',
    category: '免烤箱',
    difficulty: 2,
    totalMinutes: 35,
    noOven: true,
    tools: ['免烤箱', '电动打蛋器', '活底圆模'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_4', 'round_6', 'round_8'],
    coverKey: 'tiramisu',
    sourceNote: '标准 2.2% 吉利丁酸奶慕斯审核版',
    ingredients: [
      { id: 'biscuit', name: '奥利奥/消化饼底', amount: 80, unit: 'g', note: '配35g融化黄油', stepIndex: 1 },
      { id: 'strawberry', name: '新鲜草莓泥', amount: 150, unit: 'g', stepIndex: 2 },
      { id: 'yogurt', name: '浓稠酸奶', amount: 120, unit: 'g', stepIndex: 2 },
      { id: 'gelatin', name: '吉利丁片', amount: 10, unit: 'g', note: '冰水泡软', stepIndex: 2 },
      { id: 'cream', name: '冷藏淡奶油', amount: 200, unit: 'g', stepIndex: 3 },
      { id: 'sugar', name: '细砂糖', amount: 35, unit: 'g', isSugar: true, stepIndex: 3 }
    ],
    steps: [
      {
        phase: '压实饼干底',
        instruction: '饼干碎与融化黄油拌匀压实于 6 寸模底，进冰箱冷藏定型；吉利丁片泡冰水。',
        ingredientIds: ['biscuit'],
        cue: '模底平整紧实，可贴一圈草莓片装饰侧壁',
        illus: 'butter_good'
      },
      {
        phase: '调匀草莓吉利丁糊',
        warn: '吉利丁融化后草莓酸奶糊需保持在 28~32℃ 微温状态，太冷会结块、太热会化掉奶油。',
        instruction: '取 40g 草莓泥微温至 50℃ 融化挤干的吉利丁片，再与剩余草莓泥、酸奶拌匀。',
        ingredientIds: ['strawberry', 'yogurt', 'gelatin'],
        cue: '粉嫩丝滑果泥酸奶糊，无吉利丁小疙瘩',
        illus: 'emul_good'
      },
      {
        phase: '拌 6 分发淡奶油冷藏',
        instruction: '冷藏淡奶油加糖打发至 6 分发有纹路仍可缓慢流动，与草莓糊翻拌均匀入模冷藏 4 小时以上。',
        ingredientIds: ['cream', 'sugar'],
        timer: { id: 'sm_chill', label: '慕斯冷藏定型', mins: 240, theme: 'rest' },
        cue: '吹风机绕模具外圈吹 15 秒即可完美光滑脱模',
        illus: 'peak_wet'
      }
    ]
  },

  // === 面包与司康类（4款） ===
  {
    id: 'milk_toast',
    name: '手揉松软牛奶吐司',
    subtitle: '拉丝奶香早餐 · 70% 柔软含水',
    category: '面包司康',
    difficulty: 3,
    totalMinutes: 160,
    tools: ['烤箱', '450g吐司盒', '厨房秤'],
    baseMoldId: 'toast_450',
    supportedMoldIds: ['toast_450'],
    baseTemp: 180,
    baseBakeMinutes: 32,
    coverKey: 'chiffon',
    sourceNote: 'King Arthur 经典牛奶吐司烘焙百分比版',
    ingredients: [
      { id: 'flour', name: '高筋面粉', amount: 250, unit: 'g', stepIndex: 1 },
      { id: 'milk', name: '纯牛奶', amount: 165, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 25, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'yeast', name: '耐高糖干酵母', amount: 3, unit: 'g', stepIndex: 1 },
      { id: 'salt', name: '细盐', amount: 3, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '软化黄油', amount: 22, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '揉面与后油法出膜',
        warn: '先不放黄油把面团揉光滑出粗膜，再加黄油揉至拉出不易破的手套膜，吐司才会拉丝。',
        instruction: '高粉、牛奶、糖、酵母与盐揉成光滑面团，再揉入软化黄油至拉出坚韧薄膜。',
        ingredientIds: ['flour', 'milk', 'sugar', 'yeast', 'salt', 'butter'],
        cue: '扯开面团呈半透明薄膜，戳洞边缘光滑',
        illus: 'butter_good'
      },
      {
        phase: '一发整形与二发',
        warn: '发酵看状态不死盯时间！二发发至吐司盒 8~9 分满立刻烘烤，发过头会发酸塌顶。',
        instruction: '28℃ 发酵 60 分钟至 2 倍大，排气分 3 份擀卷入吐司盒，35℃ 温暖湿润处二发至 8.5 分满。',
        ingredientIds: [],
        timer: { id: 'mt_ferm', label: '一发定时参考', mins: 60, theme: 'rest' },
        cue: '面团轻按缓慢回弹，达吐司盒 8.5 分满',
        illus: 'bake_rise'
      },
      {
        phase: '下层烘烤震热脱模',
        instruction: '提前预热 180℃，下层烘烤 32 分钟（上色后盖锡纸），出炉轻震 1 下立刻倒出侧放晾凉。',
        ovenTempBase: 180,
        ingredientIds: [],
        timer: { id: 'mt_bake', label: '吐司烘烤', mins: 32, theme: 'oven' },
        cue: '满屋麦香、四壁金黄不缩腰，凉至手温装袋密封',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'scone',
    name: '英式黄油蔓越莓司康',
    subtitle: '免发酵 30 分钟出炉 · 外酥内松',
    category: '面包司康',
    difficulty: 1,
    totalMinutes: 35,
    tools: ['烤箱', '烤盘', '刮板'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28', 'round_6'],
    baseTemp: 190,
    baseBakeMinutes: 18,
    coverKey: 'cookie',
    sourceNote: '经典英式叠被子司康审核版',
    ingredients: [
      { id: 'flour', name: '低筋/中筋面粉', amount: 180, unit: 'g', stepIndex: 1 },
      { id: 'bp', name: '无铝泡打粉', amount: 6, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 25, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'butter', name: '冰冷黄油丁', amount: 50, unit: 'g', stepIndex: 1 },
      { id: 'milk', name: '冰牛奶/淡奶油', amount: 85, unit: 'g', stepIndex: 2 },
      { id: 'cranberry', name: '蔓越莓干', amount: 35, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '冰黄油搓沙与预热',
        warn: '全程严禁像揉馒头一样揉搓面团！用叠压法才能烤出标志性开口笑层次。',
        instruction: '烤箱预热 190℃；面粉、泡打粉、糖与冰黄油丁搓成粗沙砾状。',
        ovenTempBase: 190,
        ingredientIds: ['flour', 'bp', 'sugar', 'butter'],
        timer: { id: 'sc_pre', label: '烤箱预热', mins: 10, theme: 'oven' },
        cue: '呈松散粗面包糠状，保留绿豆大冰黄油颗粒',
        illus: 'butter_hard'
      },
      {
        phase: '叠压切块刷蛋液烤',
        instruction: '倒入冰奶与蔓越莓抓合成团，按扁对折叠压 3 次后切 6 块，表面刷牛奶，190℃ 烤 18 分钟。',
        ovenTempBase: 190,
        ingredientIds: ['milk', 'cranberry'],
        timer: { id: 'sc_bake', label: '司康烘烤', mins: 18, theme: 'oven' },
        cue: '侧面裂开漂亮“狼嘴”层次，温热掰开配果酱绝佳',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'bagel',
    name: '韧香低油原味贝果',
    subtitle: '少油低糖健身党最爱 · 煮糖水有嚼劲',
    category: '面包司康',
    difficulty: 2,
    totalMinutes: 90,
    tools: ['烤箱', '煮锅', '漏勺'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28'],
    baseTemp: 200,
    baseBakeMinutes: 18,
    coverKey: 'cookie',
    sourceNote: '经典一次发酵水煮贝果版',
    ingredients: [
      { id: 'flour', name: '高筋面粉', amount: 250, unit: 'g', stepIndex: 1 },
      { id: 'water', name: '温水', amount: 145, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 12, unit: 'g', isSugar: true, note: '另备煮水糖', stepIndex: 1 },
      { id: 'yeast', name: '干酵母', amount: 2.5, unit: 'g', stepIndex: 1 },
      { id: 'salt', name: '细盐', amount: 4, unit: 'g', stepIndex: 1 }
    ],
    steps: [
      {
        phase: '揉光面团整形醒发',
        warn: '贝果只需揉光滑不必揉手套膜，整形收口务必捏死防煮水散开。',
        instruction: '所有材料揉成光滑紧实面团，分 4 份擀长卷成条首尾相包捏紧，温暖处发酵 30 分钟至 1.5 倍大。',
        ingredientIds: ['flour', 'water', 'sugar', 'yeast', 'salt'],
        timer: { id: 'bg_ferm', label: '贝果醒发', mins: 30, theme: 'rest' },
        cue: '面团微胖有弹性，不要过度发酵',
        illus: 'butter_good'
      },
      {
        phase: '煮糖水与高温快烤',
        warn: '糖水保持 90℃ 锅底冒微泡不沸腾，每面煮 30 秒表皮才光滑有钻石纹。',
        instruction: '烤箱预热 200℃；1L 水加 30g 糖微沸，贝果每面煮 30 秒捞出沥干，200℃ 中层烤 18 分钟。',
        ovenTempBase: 200,
        ingredientIds: [],
        timer: { id: 'bg_bake', label: '贝果烘烤', mins: 18, theme: 'oven' },
        cue: '表皮红棕发亮，外脆里韧有嚼劲',
        illus: 'bake_rise'
      }
    ]
  },
  {
    id: 'garlic_bun',
    name: '韩式爆浆蒜香乳酪包',
    subtitle: '外酥蒜香浓 · 甜咸芝士夹心',
    category: '面包司康',
    difficulty: 1,
    totalMinutes: 30,
    tools: ['烤箱/空气炸锅', '烤盘'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_6', 'pan_28'],
    baseTemp: 180,
    baseBakeMinutes: 12,
    coverKey: 'basque',
    sourceNote: '快手居家蒜香乳酪包版',
    ingredients: [
      { id: 'buns', name: '原味圆餐包', amount: 4, unit: '个', discrete: true, stepIndex: 1 },
      { id: 'cheese', name: '奶油奶酪', amount: 120, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 18, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'butter', name: '融化黄油', amount: 55, unit: 'g', stepIndex: 2 },
      { id: 'garlic', name: '蒜末+欧芹碎', amount: 25, unit: 'g', stepIndex: 2 },
      { id: 'egg_liq', name: '全蛋液+少许炼乳', amount: 30, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '切米字口挤奶酪馅',
        instruction: '烤箱预热 180℃；软化奶油奶酪加细砂糖搅顺装袋，餐包切“米”字（底部不切断）挤入厚奶酪馅。',
        ovenTempBase: 180,
        ingredientIds: ['buns', 'cheese', 'sugar'],
        timer: { id: 'gb_pre', label: '烤箱预热', mins: 8, theme: 'oven' },
        cue: '每条缝隙都挤满顺滑乳酪酱',
        illus: 'butter_good'
      },
      {
        phase: '蘸蒜香黄油液烘烤',
        instruction: '融化黄油、蒜末、欧芹碎与蛋液拌匀刷满面包表面，180℃ 中层烘烤 12 分钟。',
        ovenTempBase: 180,
        ingredientIds: ['butter', 'garlic', 'egg_liq'],
        timer: { id: 'gb_bake', label: '蒜香包烘烤', mins: 12, theme: 'oven' },
        cue: '表面微脆蒜香四溢、趁热掰开爆浆拉丝',
        illus: 'bake_rise'
      }
    ]
  },

  // === 免烤箱快手类补充（2款） ===
  {
    id: 'snow_crisp',
    name: '奶香蔓越莓雪花酥',
    subtitle: '免烤箱 15 分钟年货王 · 酥脆拉丝',
    category: '免烤箱',
    difficulty: 1,
    totalMinutes: 20,
    noOven: true,
    tools: ['免烤箱', '不粘平底锅', '28×28金盘'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28', 'round_6'],
    coverKey: 'tiramisu',
    sourceNote: '经典不粘锅零失败雪花酥版',
    ingredients: [
      { id: 'butter', name: '无盐黄油', amount: 45, unit: 'g', stepIndex: 1 },
      { id: 'marshmallow', name: '白色棉花糖', amount: 150, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'milk_powder', name: '全脂奶粉', amount: 45, unit: 'g', stepIndex: 1 },
      { id: 'cracker', name: '小奇福饼干', amount: 160, unit: 'g', stepIndex: 2 },
      { id: 'nuts', name: '坚果+蔓越莓干', amount: 110, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '最小火融化棉花糖',
        warn: '全程用最小火！棉花糖刚融化 90% 就立刻关火放奶粉，炒太久冷却后会硬得咬不动。',
        instruction: '不粘锅最小火融化黄油，倒入棉花糖翻炒至刚融化立刻关火，拌入全脂奶粉。',
        ingredientIds: ['butter', 'marshmallow', 'milk_powder'],
        cue: '糖糊柔软拉丝不焦黄',
        illus: 'emul_good'
      },
      {
        phase: '趁温折叠压盘切块',
        instruction: '迅速倒入饼干与坚果蔓越莓，戴防粘手套趁温拉扯折叠包裹均匀，压进撒奶粉的金盘放凉切块。',
        ingredientIds: ['cracker', 'nuts'],
        cue: '每块饼干裹满奶丝，凉透切块不碎渣',
        illus: 'fold_good'
      }
    ]
  },
  {
    id: 'nama_chocolate',
    name: '丝滑日式生巧克力',
    subtitle: '免烤箱 2 样核心材料 · 入口即融',
    category: '免烤箱',
    difficulty: 1,
    totalMinutes: 20,
    noOven: true,
    tools: ['免烤箱', '小奶锅', '方模/保鲜盒'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_6', 'round_4'],
    coverKey: 'tiramisu',
    sourceNote: 'Royce 风 2:1 甘纳许生巧审核版',
    ingredients: [
      { id: 'choc', name: '65%~70%黑巧克力', amount: 200, unit: 'g', note: '切碎更易乳化', stepIndex: 1 },
      { id: 'cream', name: '动物淡奶油', amount: 100, unit: 'g', stepIndex: 1 },
      { id: 'butter', name: '无盐黄油', amount: 15, unit: 'g', note: '增顺滑光泽', stepIndex: 1 },
      { id: 'cocoa', name: '无糖可可粉', amount: 15, unit: 'g', note: '切块防粘用', stepIndex: 2 }
    ],
    steps: [
      {
        phase: '乳化甘纳许核心',
        warn: '淡奶油加热到 85℃（边缘冒细泡）立刻关火，切忌煮沸！搅拌从中心画小圈乳化防油水分离。',
        instruction: '淡奶油加热至微沸边缘离火，冲入切碎黑巧静置 1 分钟，从中心小圈搅至镜面顺滑，再拌入软化黄油。',
        ingredientIds: ['choc', 'cream', 'butter'],
        cue: '乌黑如丝缎镜面，完全无油星与未融巧块',
        illus: 'emul_good'
      },
      {
        phase: '冷藏定型热刀切块',
        instruction: '倒入铺油纸的模具抹平，冰箱冷藏 4 小时以上；刀用热水烫热擦干切方块，裹满无糖可可粉。',
        ingredientIds: ['cocoa'],
        timer: { id: 'nc_chill', label: '生巧冷藏定型', mins: 240, theme: 'rest' },
        cue: '切面棱角利落，入口 3 秒丝滑化开',
        illus: 'fold_good'
      }
    ]
  }
];

export const EXTRA_RECIPES: Recipe[] = EXTRA_SEEDS.map(buildRecipe);
