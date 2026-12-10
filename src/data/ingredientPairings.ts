import type {
  OfflineIngredientEntry,
  PairingIngredientGroup,
  PairingTasteFilter,
  PairingToolFilter
} from '../types/baking';

export const PAIRING_GROUP_LABELS: Record<PairingIngredientGroup, string> = {
  seasoning: '压箱底调料',
  pantry: '冰箱常备',
  baking_leftover: '烘焙余料'
};

export const PAIRING_TOOL_OPTIONS: { key: PairingToolFilter; label: string }[] = [
  { key: 'any', label: '不限厨具' },
  { key: 'wok', label: '炒锅' },
  { key: 'pot', label: '电煮锅/汤锅' },
  { key: 'airfryer', label: '空气炸锅' },
  { key: 'oven', label: '烤箱' },
  { key: 'no_fire', label: '免开火' }
];

export const PAIRING_TASTE_OPTIONS: { key: PairingTasteFilter; label: string }[] = [
  { key: 'any', label: '不限口味' },
  { key: 'quick', label: '15分快手' },
  { key: 'mild', label: '不辣' },
  { key: 'rice_killer', label: '下饭' },
  { key: 'light', label: '少油清爽' }
];

export const QUICK_PICK_INGREDIENTS: string[] = [
  '火锅底料',
  '鸡蛋',
  '土豆',
  '剩米饭',
  '淡奶油',
  '吐司',
  '午餐肉',
  '番茄',
  '剩蛋黄',
  '剩蛋清',
  '老干妈',
  '年糕',
  '方便面',
  '熟香蕉'
];

export const POPULAR_PANTRY_COMBOS: { label: string; ingredients: string[] }[] = [
  { label: '火锅底料 + 土豆 + 午餐肉', ingredients: ['火锅底料', '土豆', '午餐肉'] },
  { label: '淡奶油 + 剩蛋黄', ingredients: ['淡奶油', '剩蛋黄'] },
  { label: '番茄 + 鸡蛋 + 方便面', ingredients: ['番茄', '鸡蛋', '方便面'] }
];

/**
 * 20 组高频居家食材/调料/烘焙余料离线搭配库（6 / 8 / 6 对称双列）
 * 文案原则：公式 ≤ 25 字，吃法拉开厨具与风味差异，纯简体中文。
 */
export const OFFLINE_INGREDIENT_PAIRINGS: OfflineIngredientEntry[] = [
  // ================= 压箱底调料（5） =================
  {
    id: 'ing_hotpot_base',
    name: '火锅底料',
    aliases: ['牛油底料', '麻辣底料', '清油底料', '牛油火锅底料'],
    group: 'seasoning',
    formula: '重油咸香 → 配土豆/粉条吸味 + 脆菜解腻，少放盐',
    ideas: [
      {
        id: 'hp_dry_potato',
        title: '麻辣干锅土豆片',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 20,
        tasteTags: ['rice_killer'],
        coreIngredients: ['火锅底料', '土豆', '午餐肉'],
        optionalExtras: ['青椒', '洋葱'],
        oneLineTip: '土豆片煎到微焦再下底料，外脆里糯超下饭'
      },
      {
        id: 'hp_dorm_maocai',
        title: '一锅出懒人冒菜',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 15,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['火锅底料', '土豆', '肥牛或丸子'],
        optionalExtras: ['青菜', '粉条'],
        oneLineTip: '底料炒香加开水或牛奶，想吃啥烫啥'
      },
      {
        id: 'hp_fried_rice',
        title: '浓香火锅底料炒饭',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 12,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['火锅底料', '剩米饭', '鸡蛋'],
        optionalExtras: ['午餐肉'],
        oneLineTip: '一小块底料就能让隔夜饭香到舔盘'
      },
      {
        id: 'hp_dry_noodle',
        title: '麻辣拌方便面',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 10,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['火锅底料', '方便面', '鸡蛋'],
        optionalExtras: ['青菜', '芝麻酱'],
        oneLineTip: '面饼煮八分熟捞出，拌热油化开的底料更筋道'
      }
    ]
  },
  {
    id: 'ing_laoganma',
    name: '老干妈',
    aliases: ['油辣椒', '豆豉辣酱', '风味豆豉', '辣椒酱'],
    group: 'seasoning',
    formula: '焦香带油 → 搭蛋/饭/豆腐借香，小火激香别炒糊',
    ideas: [
      {
        id: 'lgm_egg_rice',
        title: '老干妈焦香蛋炒饭',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['老干妈', '剩米饭', '鸡蛋'],
        optionalExtras: ['午餐肉'],
        oneLineTip: '先炒散蛋和米饭，关小火下老干妈裹匀最香'
      },
      {
        id: 'lgm_potato_air',
        title: '空气炸锅焦香辣土豆块',
        kind: 'culinary',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 18,
        tasteTags: ['rice_killer'],
        coreIngredients: ['老干妈', '土豆'],
        optionalExtras: ['孜然粉'],
        oneLineTip: '切滚刀块拌一勺老干妈直烤，不用另加油'
      },
      {
        id: 'lgm_cold_tofu',
        title: '5分钟老干妈拌嫩豆腐',
        kind: 'culinary',
        cooker: 'no_fire',
        cookerLabel: '免开火',
        minutes: 5,
        tasteTags: ['quick', 'light'],
        coreIngredients: ['老干妈', '内酯豆腐'],
        optionalExtras: ['皮蛋', '香菜'],
        oneLineTip: '豆腐沥水划块，淋一勺老干妈和生抽直接吃'
      }
    ]
  },
  {
    id: 'ing_douban',
    name: '豆瓣酱',
    aliases: ['郫县豆瓣酱', '辣豆瓣', '川味豆瓣酱'],
    group: 'seasoning',
    formula: '咸鲜微辣 → 小火炒红油再放菜，配豆腐/茄子最吸味',
    ideas: [
      {
        id: 'db_mapo_tofu',
        title: '家常快手麻婆豆腐',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 15,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['豆瓣酱', '嫩豆腐', '肉末'],
        optionalExtras: ['花椒粉'],
        oneLineTip: '豆腐先焯盐水不易碎，勾薄芡最挂汁'
      },
      {
        id: 'db_egg_sauce',
        title: '酱香豆瓣滑蛋',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['豆瓣酱', '鸡蛋'],
        optionalExtras: ['青椒'],
        oneLineTip: '一勺豆瓣酱炒出红油倒蛋液，配白米饭绝杀'
      },
      {
        id: 'db_potato_stew',
        title: '红烧酱香焖土豆',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 20,
        tasteTags: ['rice_killer'],
        coreIngredients: ['豆瓣酱', '土豆', '午餐肉'],
        optionalExtras: ['宽粉'],
        oneLineTip: '小火焖到土豆起沙，汤汁拌饭一流'
      }
    ]
  },
  {
    id: 'ing_curry',
    name: '咖喱块',
    aliases: ['咖喱', '日式咖喱', '黄咖喱'],
    group: 'seasoning',
    formula: '浓稠温润 → 配土豆/胡萝卜增甜，加少许牛奶更丝滑',
    ideas: [
      {
        id: 'cur_potato_rice',
        title: '经典浓香土豆鸡肉咖喱饭',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 25,
        tasteTags: ['mild', 'rice_killer'],
        coreIngredients: ['咖喱块', '土豆', '鸡腿肉'],
        optionalExtras: ['胡萝卜', '剩米饭'],
        oneLineTip: '最后淋两勺牛奶或淡奶油，顺滑像餐厅味'
      },
      {
        id: 'cur_egg_rice',
        title: '滑蛋厚切午餐肉咖喱饭',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 15,
        tasteTags: ['quick', 'mild', 'rice_killer'],
        coreIngredients: ['咖喱块', '鸡蛋', '午餐肉'],
        optionalExtras: ['剩米饭'],
        oneLineTip: '滑蛋铺在米饭上再浇热咖喱，新手零翻车'
      },
      {
        id: 'cur_noodle',
        title: '浓汤咖喱泡面锅',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 10,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['咖喱块', '方便面', '鸡蛋'],
        optionalExtras: ['芝士片'],
        oneLineTip: '咖喱块替掉调料包，加片芝士更浓郁'
      }
    ]
  },
  {
    id: 'ing_peanut_butter',
    name: '花生酱',
    aliases: ['芝麻酱', '麻酱', '颗粒花生酱'],
    group: 'seasoning',
    formula: '浓香厚重 → 咸吃温水澥开拌面，甜吃搭香蕉/吐司',
    ideas: [
      {
        id: 'pb_noodle',
        title: '沙县风味花生酱拌面',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 10,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['花生酱', '挂面或方便面'],
        optionalExtras: ['鸡蛋', '青菜'],
        oneLineTip: '两勺热面汤把花生酱澥顺滑，拌面不坨'
      },
      {
        id: 'pb_banana_toast',
        title: '爆浆花生酱香蕉烤吐司',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 10,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['花生酱', '吐司', '熟香蕉'],
        optionalExtras: ['鸡蛋'],
        oneLineTip: '180℃ 烤 6 分钟，外酥里糯当早餐超满足'
      },
      {
        id: 'pb_cookie',
        title: '三原料花生酱酥饼',
        kind: 'baking',
        cooker: 'oven',
        cookerLabel: '烤箱',
        minutes: 25,
        tasteTags: ['mild'],
        coreIngredients: ['花生酱', '鸡蛋', '白糖'],
        optionalExtras: ['低筋面粉'],
        oneLineTip: '搅匀压扁叉出网格就能烤，酥到掉渣'
      }
    ]
  },
  {
    id: 'ing_ketchup',
    name: '番茄酱',
    aliases: ['茄汁', '番茄沙司'],
    group: 'seasoning',
    formula: '酸甜挂汁 → 加少许水与糖调成茄汁，裹蛋/土豆/虾仁百搭',
    ideas: [
      {
        id: 'ket_omurice',
        title: '酸甜茄汁厚蛋包饭',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 15,
        tasteTags: ['quick', 'mild', 'rice_killer'],
        coreIngredients: ['番茄酱', '剩米饭', '鸡蛋'],
        optionalExtras: ['午餐肉'],
        oneLineTip: '米饭先拌番茄酱炒香，盖上滑嫩蛋皮超治愈'
      },
      {
        id: 'ket_crispy_potato',
        title: '糖醋茄汁焦脆土豆丁',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 18,
        tasteTags: ['mild', 'rice_killer'],
        coreIngredients: ['番茄酱', '土豆'],
        optionalExtras: ['白芝麻'],
        oneLineTip: '土豆煎到金黄再裹茄汁，酸甜脆糯小孩抢着吃'
      },
      {
        id: 'ket_shrimp_egg',
        title: '快手茄汁滑蛋豆腐',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 12,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['番茄酱', '鸡蛋', '嫩豆腐'],
        optionalExtras: ['青豆'],
        oneLineTip: '嫩豆腐煎微黄浇浓茄汁蛋液，不辣又开胃'
      }
    ]
  },

  // ================= 冰箱常备（8） =================
  {
    id: 'ing_egg',
    name: '鸡蛋',
    aliases: ['土鸡蛋', '蛋'],
    group: 'pantry',
    formula: '百搭粘合 → 配番茄酸甜、配剩饭变炒饭、配奶变布丁',
    ideas: [
      {
        id: 'egg_tomato',
        title: '浓汁番茄炒滑蛋',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 12,
        tasteTags: ['quick', 'mild', 'rice_killer'],
        coreIngredients: ['鸡蛋', '番茄'],
        optionalExtras: ['剩米饭'],
        oneLineTip: '番茄炒出红汁再回倒嫩蛋，酸甜下饭'
      },
      {
        id: 'egg_custard',
        title: '水嫩无蜂窝蒸蛋羹',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 15,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['鸡蛋'],
        optionalExtras: ['虾仁', '香油'],
        oneLineTip: '蛋液与温水按 1:1.5 过筛盖盘，像布丁一样嫩'
      },
      {
        id: 'egg_milk_pudding',
        title: '焦糖牛奶鸡蛋布丁',
        kind: 'baking',
        cooker: 'oven',
        cookerLabel: '烤箱',
        minutes: 35,
        tasteTags: ['mild'],
        coreIngredients: ['鸡蛋', '纯牛奶', '白糖'],
        optionalExtras: ['淡奶油'],
        oneLineTip: '蛋奶液过筛两次水浴烤，入口即化'
      }
    ]
  },
  {
    id: 'ing_potato',
    name: '土豆',
    aliases: ['马铃薯', '洋芋'],
    group: 'pantry',
    formula: '吸味神器 → 烤炸出焦脆，炖煮起沙挂满重口酱汁',
    ideas: [
      {
        id: 'pot_air_wedges',
        title: '空气炸锅蒜香脆薯角',
        kind: 'culinary',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 20,
        tasteTags: ['mild', 'light'],
        coreIngredients: ['土豆'],
        optionalExtras: ['蒜末', '黑胡椒'],
        oneLineTip: '泡水洗掉表面淀粉再烤，外壳嘎嘣脆'
      },
      {
        id: 'pot_mash_bacon',
        title: '奶香黑椒土豆泥',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 20,
        tasteTags: ['mild', 'light'],
        coreIngredients: ['土豆', '纯牛奶'],
        optionalExtras: ['淡奶油', '午餐肉'],
        oneLineTip: '蒸熟压泥拌热奶和黄油，像餐厅配菜'
      },
      {
        id: 'pot_egg_pancake',
        title: '外酥里嫩土豆丝鸡蛋饼',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 15,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['土豆', '鸡蛋'],
        optionalExtras: ['午餐肉', '胡萝卜'],
        oneLineTip: '土豆擦细丝不洗淀粉，加蛋煎定型就脆'
      }
    ]
  },
  {
    id: 'ing_rice',
    name: '剩米饭',
    aliases: ['米饭', '隔夜饭', '冷饭'],
    group: 'pantry',
    formula: '颗粒分明 → 配蛋液炒黄金饭，或配番茄/芝士烤焗饭',
    ideas: [
      {
        id: 'rice_golden_egg',
        title: '粒粒分明黄金蛋炒饭',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'mild', 'rice_killer'],
        coreIngredients: ['剩米饭', '鸡蛋', '午餐肉'],
        optionalExtras: ['玉米粒'],
        oneLineTip: '蛋黄先拌匀冷米饭再下锅，每粒都金黄'
      },
      {
        id: 'rice_tomato_cheese',
        title: '拉丝番茄芝士焗饭',
        kind: 'culinary',
        cooker: 'oven',
        cookerLabel: '烤箱',
        minutes: 20,
        tasteTags: ['mild', 'rice_killer'],
        coreIngredients: ['剩米饭', '番茄', '马苏里拉芝士'],
        optionalExtras: ['午餐肉', '鸡蛋'],
        oneLineTip: '番茄炒软拌米饭铺芝士烤化，空气炸锅也行'
      },
      {
        id: 'rice_crust',
        title: '空气炸锅脆香锅巴饭团',
        kind: 'culinary',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 15,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['剩米饭', '海苔碎'],
        optionalExtras: ['午餐肉', '照烧汁'],
        oneLineTip: '拌酱油压成三角刷薄油烤 12 分钟，外脆里香'
      }
    ]
  },
  {
    id: 'ing_toast',
    name: '吐司',
    aliases: ['吐司片', '切片面包', '白吐司'],
    group: 'pantry',
    formula: '复烤回酥 → 浸蛋奶变法式布丁，铺蛋肠变披萨/三明治',
    ideas: [
      {
        id: 'toast_egg_pudding',
        title: '爆浆岩烧乳酪吐司',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 12,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['吐司', '淡奶油', '芝士片'],
        optionalExtras: ['鸡蛋'],
        oneLineTip: '奶油奶酪酱厚抹表面烤出焦斑，甜咸上头'
      },
      {
        id: 'toast_french',
        title: '10分钟奶香法式西多士',
        kind: 'baking',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['吐司', '鸡蛋', '纯牛奶'],
        optionalExtras: ['花生酱', '熟香蕉'],
        oneLineTip: '两面吸饱蛋奶液小火煎金黄，软嫩像舒芙蕾'
      },
      {
        id: 'toast_pizza',
        title: '快手午餐肉番茄吐司披萨',
        kind: 'culinary',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 12,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['吐司', '番茄', '午餐肉'],
        optionalExtras: ['芝士片'],
        oneLineTip: '涂番茄酱铺满料 180℃ 烤 8 分钟搞定一餐'
      }
    ]
  },
  {
    id: 'ing_spam',
    name: '午餐肉',
    aliases: ['火腿肠', '培根', '火腿'],
    group: 'pantry',
    formula: '自带咸鲜 → 煎到两面微焦出油，配蛋/面/米饭最省心',
    ideas: [
      {
        id: 'spam_egg_bowl',
        title: '港式焦香午餐肉滑蛋饭',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'mild', 'rice_killer'],
        coreIngredients: ['午餐肉', '鸡蛋', '剩米饭'],
        optionalExtras: ['甜酱油'],
        oneLineTip: '午餐肉厚切煎脆，余油滑蛋浇在热饭上'
      },
      {
        id: 'spam_budae_pot',
        title: '宿舍快手年糕部队锅',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 15,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['午餐肉', '年糕', '方便面'],
        optionalExtras: ['火锅底料', '鸡蛋'],
        oneLineTip: '一锅乱炖 10 分钟出锅，热乎管饱'
      },
      {
        id: 'spam_sandwich',
        title: '5分钟免开火厚蛋午餐肉三明治',
        kind: 'culinary',
        cooker: 'no_fire',
        cookerLabel: '免开火',
        minutes: 8,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['午餐肉', '吐司', '鸡蛋'],
        optionalExtras: ['番茄', '生菜'],
        oneLineTip: '保鲜膜包紧对半切，带着当午餐方便不散'
      }
    ]
  },
  {
    id: 'ing_rice_cake',
    name: '年糕',
    aliases: ['韩式年糕', '年糕条', '年糕片'],
    group: 'pantry',
    formula: '软糯吸汁 → 辣酱/番茄汁裹匀挂汁，甜吃可烤脆蘸黄豆粉',
    ideas: [
      {
        id: 'rc_spicy_cheese',
        title: '甜辣芝士炒年糕',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 15,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['年糕', '午餐肉', '韩式辣酱或火锅底料'],
        optionalExtras: ['方便面', '芝士片'],
        oneLineTip: '先煮软年糕再收汁，裹满酱汁糯叽叽'
      },
      {
        id: 'rc_tomato_soup',
        title: '酸甜番茄鸡蛋年糕汤',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 15,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['年糕', '番茄', '鸡蛋'],
        optionalExtras: ['青菜'],
        oneLineTip: '不吃辣首选，汤汁浓稠暖胃又顶饱'
      },
      {
        id: 'rc_air_puff',
        title: '空气炸锅爆浆红糖脆年糕',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 12,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['年糕', '红糖'],
        optionalExtras: ['黄豆粉', '花生酱'],
        oneLineTip: '刷薄油 180℃ 烤鼓包，外脆里空心沾糖吃'
      }
    ]
  },
  {
    id: 'ing_instant_noodle',
    name: '方便面',
    aliases: ['泡面', '拉面饼'],
    group: 'pantry',
    formula: '筋道耐煮 → 换番茄汤底或奶汤，升级配蛋肉秒变大餐',
    ideas: [
      {
        id: 'in_tomato_egg',
        title: '浓汤番茄鸡蛋泡面',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 10,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['方便面', '番茄', '鸡蛋'],
        optionalExtras: ['午餐肉'],
        oneLineTip: '先炒出番茄红汁再加水煮面，酸甜不油腻'
      },
      {
        id: 'in_milk_cheese',
        title: '奶香芝士拉面锅',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 10,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['方便面', '纯牛奶', '鸡蛋'],
        optionalExtras: ['午餐肉', '芝士片'],
        oneLineTip: '半水半奶煮泡面，汤头浓白顺滑超治愈'
      },
      {
        id: 'in_stir_fry',
        title: '焦香铁板炒方便面',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 12,
        tasteTags: ['quick', 'rice_killer'],
        coreIngredients: ['方便面', '鸡蛋', '午餐肉'],
        optionalExtras: ['老干妈', '青菜'],
        oneLineTip: '面饼煮散立刻捞出沥干，大火翻炒根根分明'
      }
    ]
  },
  {
    id: 'ing_tomato',
    name: '番茄',
    aliases: ['西红柿', '圣女果'],
    group: 'pantry',
    formula: '酸甜提鲜 → 炒出沙做万能红汤底，炖土豆/煮面都不踩雷',
    ideas: [
      {
        id: 'tom_potato_beef',
        title: '浓汁番茄土豆炖午餐肉',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 20,
        tasteTags: ['mild', 'rice_killer'],
        coreIngredients: ['番茄', '土豆', '午餐肉'],
        optionalExtras: ['剩米饭'],
        oneLineTip: '一锅连菜带汤，酸甜开胃拌米饭能吃两碗'
      },
      {
        id: 'tom_egg_noodle',
        title: '快手番茄鸡蛋汤面',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 12,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['番茄', '鸡蛋', '方便面'],
        optionalExtras: ['青菜'],
        oneLineTip: '番茄加一点盐更易出汁，10 分钟暖心一碗'
      },
      {
        id: 'tom_cold_sugar',
        title: '冰镇雪花糖拌番茄',
        kind: 'culinary',
        cooker: 'no_fire',
        cookerLabel: '免开火',
        minutes: 5,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['番茄', '白糖'],
        optionalExtras: ['话梅'],
        oneLineTip: '冷藏 10 分钟撒白糖，解腻清爽零门槛'
      }
    ]
  },

  // ================= 烘焙余料（5） =================
  {
    id: 'ing_whipping_cream',
    name: '淡奶油',
    aliases: ['鲜奶油', '动物奶油', '稀奶油', '剩淡奶油'],
    group: 'baking_leftover',
    formula: '奶香顺滑 → 50g做蛋挞/奶冻，100g+做巴斯克或奶油杯',
    ideas: [
      {
        id: 'wc_milk_pudding',
        title: '免烤箱丝滑焦糖奶冻',
        kind: 'baking',
        cooker: 'no_fire',
        cookerLabel: '免开火',
        minutes: 15,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['淡奶油', '纯牛奶', '吉利丁片'],
        optionalExtras: ['白糖'],
        oneLineTip: '微温融化冷藏定型，最省事消剩奶油'
      },
      {
        id: 'wc_egg_tart',
        title: '空气炸锅葡式蛋挞',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 20,
        tasteTags: ['mild'],
        coreIngredients: ['淡奶油', '剩蛋黄', '纯牛奶'],
        optionalExtras: ['蛋挞皮'],
        oneLineTip: '一次同时消耗剩奶油和剩蛋黄，焦斑拉满'
      },
      {
        id: 'wc_basque',
        title: '流心原味巴斯克芝士蛋糕',
        kind: 'baking',
        cooker: 'oven',
        cookerLabel: '烤箱',
        minutes: 35,
        tasteTags: ['mild'],
        coreIngredients: ['淡奶油', '奶油奶酪', '鸡蛋'],
        optionalExtras: ['白糖'],
        oneLineTip: '所有材料拌匀直接烤，新手最难失败的蛋糕'
      },
      {
        id: 'wc_pasta_soup',
        title: '奶香蘑菇土豆浓汤',
        kind: 'culinary',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 20,
        tasteTags: ['mild'],
        coreIngredients: ['淡奶油', '土豆', '纯牛奶'],
        optionalExtras: ['午餐肉', '吐司'],
        oneLineTip: '淡奶油咸吃也超绝，配烤吐司像西餐厅'
      }
    ]
  },
  {
    id: 'ing_egg_yolk',
    name: '剩蛋黄',
    aliases: ['蛋黄'],
    group: 'baking_leftover',
    formula: '醇厚增香 → 搭淡奶油做蛋挞/布蕾，搭淀粉做玛格丽特饼干',
    ideas: [
      {
        id: 'ey_brulee',
        title: '脆壳焦糖烤布蕾',
        kind: 'baking',
        cooker: 'oven',
        cookerLabel: '烤箱',
        minutes: 35,
        tasteTags: ['mild'],
        coreIngredients: ['剩蛋黄', '淡奶油', '纯牛奶'],
        optionalExtras: ['白糖'],
        oneLineTip: '只用蛋黄更醇厚丝滑，空气炸锅也能烤'
      },
      {
        id: 'ey_cookie',
        title: '入口即化蛋黄溶豆小饼干',
        kind: 'baking',
        cooker: 'oven',
        cookerLabel: '烤箱',
        minutes: 25,
        tasteTags: ['mild'],
        coreIngredients: ['剩蛋黄', '奶粉', '白糖'],
        optionalExtras: ['玉米淀粉'],
        oneLineTip: '打发至发白画圆烤，奶香酥脆小孩超爱'
      },
      {
        id: 'ey_golden_rice',
        title: '纯蛋黄黄金裹米炒饭',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'mild', 'rice_killer'],
        coreIngredients: ['剩蛋黄', '剩米饭'],
        optionalExtras: ['午餐肉'],
        oneLineTip: '纯蛋黄拌冷饭比全蛋更干爽金黄，咸口消耗最快'
      }
    ]
  },
  {
    id: 'ing_egg_white',
    name: '剩蛋清',
    aliases: ['蛋清', '蛋白', '剩蛋白'],
    group: 'baking_leftover',
    formula: '轻盈蓬松 → 拌坚果烤薄脆，加牛奶蒸双皮奶零浪费',
    ideas: [
      {
        id: 'ew_double_milk',
        title: '滑嫩免烤箱顺德双皮奶',
        kind: 'baking',
        cooker: 'pot',
        cookerLabel: '电煮锅',
        minutes: 20,
        tasteTags: ['mild', 'light'],
        coreIngredients: ['剩蛋清', '纯牛奶', '白糖'],
        optionalExtras: ['蜜红豆'],
        oneLineTip: '两颗蛋白配一盒全脂奶，蒸 12 分钟嫩滑不腥'
      },
      {
        id: 'ew_almond_crisp',
        title: '香酥杏仁蛋白薄脆瓦片',
        kind: 'baking',
        cooker: 'oven',
        cookerLabel: '烤箱',
        minutes: 25,
        tasteTags: ['mild'],
        coreIngredients: ['剩蛋清', '杏仁片', '低筋面粉'],
        optionalExtras: ['黄油'],
        oneLineTip: '不用打发拌匀抹薄烤脆，一口一片停不下来'
      },
      {
        id: 'ew_milk_stir',
        title: '顺德大良嫩炒鲜奶',
        kind: 'culinary',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['剩蛋清', '纯牛奶', '玉米淀粉'],
        optionalExtras: ['午餐肉', '虾仁'],
        oneLineTip: '小火轻推凝成云朵状，咸香滑嫩配饭绝了'
      }
    ]
  },
  {
    id: 'ing_banana',
    name: '熟香蕉',
    aliases: ['香蕉', '黑皮香蕉', '熟透香蕉'],
    group: 'baking_leftover',
    formula: '自带甜糯 → 压泥代替部分糖油，搭燕麦/吐司/蛋零负担',
    ideas: [
      {
        id: 'ban_oat_cup',
        title: '无糖空气炸锅香蕉燕麦烤碗',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 20,
        tasteTags: ['mild', 'light'],
        coreIngredients: ['熟香蕉', '鸡蛋', '燕麦片'],
        optionalExtras: ['纯牛奶', '坚果'],
        oneLineTip: '越熟越甜不用另放糖，低卡早餐一勺挖着吃'
      },
      {
        id: 'ban_pancake',
        title: '10分钟香蕉鸡蛋松饼',
        kind: 'baking',
        cooker: 'wok',
        cookerLabel: '炒锅',
        minutes: 10,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['熟香蕉', '鸡蛋', '面粉'],
        optionalExtras: ['花生酱'],
        oneLineTip: '压泥搅匀不粘锅煎两面，软乎乎奶香足'
      },
      {
        id: 'ban_milkshake',
        title: '免开火香蕉可可燕麦杯',
        kind: 'baking',
        cooker: 'no_fire',
        cookerLabel: '免开火',
        minutes: 8,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['熟香蕉', '纯牛奶', '酸奶'],
        optionalExtras: ['可可粉', '坚果'],
        oneLineTip: '压泥分层装杯冷藏，零油零糖像甜品店'
      }
    ]
  },
  {
    id: 'ing_cream_cheese',
    name: '奶油奶酪',
    aliases: ['奶酪', '芝士', '马斯卡彭', 'Kiri'],
    group: 'baking_leftover',
    formula: '咸香绵密 → 室温软化易拌匀，抹吐司、烤巴斯克、做奶盖全能',
    ideas: [
      {
        id: 'cc_toast_roll',
        title: '空气炸锅爆浆奶酪烤吐司',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 12,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['奶油奶酪', '吐司', '淡奶油'],
        optionalExtras: ['熟香蕉'],
        oneLineTip: '加少许糖拌匀厚涂吐司，180℃ 烤 8 分钟爆浆'
      },
      {
        id: 'cc_no_bake_cup',
        title: '免烤箱奥利奥芝士慕斯杯',
        kind: 'baking',
        cooker: 'no_fire',
        cookerLabel: '免开火',
        minutes: 15,
        tasteTags: ['quick', 'mild'],
        coreIngredients: ['奶油奶酪', '淡奶油', '奥利奥饼干'],
        optionalExtras: ['纯牛奶'],
        oneLineTip: '拌匀装杯冷藏即可，不用吉利丁也能成型'
      },
      {
        id: 'cc_basque_mini',
        title: '迷你4寸流心巴斯克',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 25,
        tasteTags: ['mild'],
        coreIngredients: ['奶油奶酪', '淡奶油', '鸡蛋'],
        optionalExtras: ['白糖'],
        oneLineTip: '100克剩奶酪刚好烤一整个小巴斯克，零浪费'
      }
    ]
  },
  {
    id: 'ing_yogurt',
    name: '酸奶',
    aliases: ['浓稠酸奶', '希腊酸奶', '老酸奶'],
    group: 'baking_leftover',
    formula: '酸甜解腻 → 拌蛋烤布丁吐司，或铺水果冷藏变轻乳酪碗',
    ideas: [
      {
        id: 'yog_toast_pudding',
        title: '空气炸锅爆浆酸奶吐司',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 12,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['酸奶', '吐司', '鸡蛋'],
        optionalExtras: ['熟香蕉'],
        oneLineTip: '吐司压个坑倒酸奶蛋液烤 10 分钟，像岩烧布丁'
      },
      {
        id: 'yog_basque_cake',
        title: '低卡无油酸奶巴斯克',
        kind: 'baking',
        cooker: 'airfryer',
        cookerLabel: '空气炸锅',
        minutes: 25,
        tasteTags: ['mild', 'light'],
        coreIngredients: ['酸奶', '鸡蛋', '玉米淀粉'],
        optionalExtras: ['白糖'],
        oneLineTip: '不用淡奶油也能烤出焦糖表皮，冷藏后更绵密'
      },
      {
        id: 'yog_oat_bowl',
        title: '免开火隔夜香蕉酸奶燕麦杯',
        kind: 'baking',
        cooker: 'no_fire',
        cookerLabel: '免开火',
        minutes: 5,
        tasteTags: ['quick', 'mild', 'light'],
        coreIngredients: ['酸奶', '熟香蕉', '燕麦片'],
        optionalExtras: ['可可粉', '坚果'],
        oneLineTip: '搅拌装杯冷藏，当明早甜品早餐超省心'
      }
    ]
  }
];
