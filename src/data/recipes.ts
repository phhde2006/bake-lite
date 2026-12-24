import { prepareRecipe } from '../utils/recipeModel';
import type { Recipe } from '../types/baking';
import { EXTRA_RECIPES } from './recipesCatalog';
import extendedRecipesData from './recipes_500.json';

const CORE_RECIPES: Recipe[] = [
  {
    id: 'chiffon',
    name: '零失败原味戚风蛋糕',
    subtitle: '云朵般柔软绵密 · 新手必攻克第一课',
    category: '蛋糕',
    difficulty: 2,
    totalMinutes: 75,
    tools: ['烤箱', '电动打蛋器', '活底圆模'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_4', 'round_6', 'round_8', 'cup_6'],
    baseTemp: 150,
    baseBakeMinutes: 50,
    coverImage: '/recipes/chiffon.webp',
    coverKey: 'chiffon',
    sourceNote: 'King Arthur & 日式经典戚风审核版',
    ingredients: [
      { id: 'egg_yolk', name: '鸡蛋黄', amount: 3, unit: '个', discrete: true, note: '带壳约60g/个', stepIndex: 1 },
      { id: 'egg_white', name: '鸡蛋清', amount: 3, unit: '个', discrete: true, note: '提前冷藏易打发', stepIndex: 3 },
      { id: 'oil', name: '玉米油', amount: 35, unit: 'g', note: '无味植物油', stepIndex: 2 },
      { id: 'milk', name: '纯牛奶', amount: 45, unit: 'g', stepIndex: 2 },
      { id: 'flour', name: '低筋面粉', amount: 55, unit: 'g', note: '提前过筛', stepIndex: 2 },
      { id: 'sugar', name: '细砂糖', amount: 45, unit: 'g', isSugar: true, note: '分3次加蛋白', stepIndex: 3 },
      { id: 'lemon', name: '柠檬汁', amount: 3, unit: '滴', note: '去腥稳泡', stepIndex: 3 }
    ],
    steps: [
      {
        index: 1,
        phase: '分蛋与预热',
        warn: '蛋白盆务必无水无油，分蛋时不能混入哪怕一丝蛋黄，否则无法打发。',
        instruction: '分离蛋黄与蛋白，蛋白盖保鲜膜放冰箱冷藏；同时启动烤箱提前预热。',
        ovenTempBase: 150,
        ingredientIds: ['egg_yolk', 'egg_white'],
        timerPreset: { id: 'chiffon_preheat', label: '烤箱预热', seconds: 600, theme: 'oven' },
        visual: {
          label: '分蛋与预热检查',
          cue: '蛋白清澈无蛋黄残丝，空烤预热至少 10 分钟',
          illustrationKey: 'split_egg'
        }
      },
      {
        index: 2,
        phase: '制作蛋黄糊',
        warn: '加低筋面粉后请用 Z 字轻拌，切勿画圈搅拌起筋导致蛋糕缩腰。',
        instruction: '玉米油与纯牛奶快速搅打至「充分乳化」，过筛低筋面粉 Z 字拌匀，加入蛋黄拌至顺滑后静置 5 分钟。',
        termInline: { text: '充分乳化', key: 'emulsify' },
        ingredientIds: ['oil', 'milk', 'flour', 'egg_yolk'],
        timerPreset: { id: 'chiffon_rest', label: '面糊静置消泡', seconds: 300, theme: 'rest' },
        visual: {
          label: '蛋黄糊目标状态',
          cue: '提起刮刀面糊呈顺滑缎带滴落，无干粉颗粒与油花',
          illustrationKey: 'emul_good',
          termKey: 'emulsify'
        }
      },
      {
        index: 3,
        phase: '蛋白霜打发',
        warn: '细砂糖分 3 次加入（鱼眼泡 → 细腻白泡 → 出现纹路），一次全倒极难打发。',
        instruction: '冷藏蛋白滴入柠檬汁，电动打蛋器中高速打发，分 3 次加糖打至「干性发泡」。',
        termInline: { text: '干性发泡', key: 'dry_peak' },
        ingredientIds: ['egg_white', 'sugar', 'lemon'],
        timerPreset: { id: 'chiffon_whip', label: '高速打发提醒', seconds: 180, theme: 'rest' },
        visual: {
          label: '干性发泡三态对比（点开放大）',
          cue: '提起打蛋头呈直立短小尖角，倒扣打蛋盆蛋白不滑落',
          illustrationKey: 'peak_dry',
          termKey: 'dry_peak'
        }
      },
      {
        index: 4,
        phase: '混合翻拌',
        warn: '切忌画圈！从混合到入模尽量 2 分钟内完成，动作轻快防消泡。',
        instruction: '取 1/3 蛋白霜入蛋黄糊用「J 字切拌手法」混匀，再倒回剩余蛋白霜中快速翻拌至色泽均一。',
        termInline: { text: 'J 字切拌手法', key: 'fold_cut' },
        ingredientIds: [],
        visual: {
          label: 'J 字切拌手法与完成状态',
          cue: '看不到白色蛋白结块、面糊轻盈蓬松即停手',
          illustrationKey: 'fold_good',
          termKey: 'fold_cut'
        }
      },
      {
        index: 5,
        phase: '入模烘烤',
        warn: '烘烤前 30 分钟请勿开烤箱门，冷空气涌入极易造成蛋糕瞬间塌陷。',
        instruction: '面糊从 15cm 高处倒入活底模具，轻震 2 下消大气泡，立即送入烤箱中下层烘烤。',
        ovenTempBase: 150,
        ingredientIds: [],
        timerPreset: { id: 'chiffon_bake', label: '戚风烘烤', seconds: 3000, theme: 'oven' },
        visual: {
          label: '烘烤膨胀定型参考',
          cue: '前 25 分钟稳步长高，后 25 分钟轻微回落定型、表皮呈焦糖金黄',
          illustrationKey: 'bake_rise'
        }
      },
      {
        index: 6,
        phase: '出炉震热倒扣',
        warn: '出炉后 10 秒内必须倒扣！热蛋糕结构尚软，正放会被自身重量压塌。',
        instruction: '戴隔热手套取出模具，离台面 15cm 轻震 1 下震出热气，立刻倒扣在烤网上彻底凉透再脱模。',
        ingredientIds: [],
        timerPreset: { id: 'chiffon_cool', label: '倒扣彻底晾凉', seconds: 2700, theme: 'rest' },
        visual: {
          label: '倒扣悬空晾凉示意',
          cue: '彻底凉至室温（约 45 分钟）再徒手脱模，组织最干爽完整',
          illustrationKey: 'cool_flip'
        }
      }
    ]
  },
  {
    id: 'basque',
    name: '巴斯克焦香芝士蛋糕',
    subtitle: '不用打发零门槛 · 搅一搅就能烤出流心',
    category: '芝士',
    difficulty: 1,
    totalMinutes: 40,
    tools: ['烤箱', '手动打蛋器', '油纸'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_4', 'round_6', 'round_8'],
    baseTemp: 220,
    baseBakeMinutes: 25,
    coverImage: '/recipes/basque.webp',
    coverKey: 'basque',
    sourceNote: '西班牙圣塞巴斯蒂安经典巴斯克审核版',
    ingredients: [
      { id: 'cheese', name: '奶油奶酪', amount: 250, unit: 'g', note: '提前室温软化', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 65, unit: 'g', isSugar: true, stepIndex: 2 },
      { id: 'eggs', name: '全蛋液', amount: 2, unit: '个', discrete: true, note: '常温鸡蛋防油水分离', stepIndex: 2 },
      { id: 'cream', name: '动物淡奶油', amount: 150, unit: 'g', stepIndex: 3 },
      { id: 'starch', name: '玉米淀粉', amount: 12, unit: 'g', note: '过筛更顺滑', stepIndex: 3 }
    ],
    steps: [
      {
        index: 1,
        phase: '预热与铺纸',
        warn: '巴斯克需要高温快烤出焦糖顶，烤箱务必提前充分预热到位。',
        instruction: '把油纸揉皱再铺进模具（自然褶皱更好看）；同时启动高温预热，奶油奶酪放盆中压软。',
        ovenTempBase: 220,
        ingredientIds: ['cheese'],
        timerPreset: { id: 'basque_preheat', label: '高温预热', seconds: 600, theme: 'oven' },
        visual: {
          label: '奶酪软化与铺纸状态',
          cue: '刮刀一按奶油奶酪如柔滑膏状，油纸高出模具边缘 2cm',
          illustrationKey: 'butter_good',
          termKey: 'butter_soft'
        }
      },
      {
        index: 2,
        phase: '拌匀芝士糊',
        warn: '鸡蛋一定要分次加入，每次搅匀再加下一个，避免结颗粒。',
        instruction: '奶油奶酪加细砂糖搅至顺滑无颗粒，分两次加入常温全蛋液彻底拌匀。',
        ingredientIds: ['sugar', 'eggs'],
        visual: {
          label: '顺滑芝士糊状态',
          cue: '细腻无白色奶酪疙瘩，呈浓稠炼乳质地',
          illustrationKey: 'emul_good'
        }
      },
      {
        index: 3,
        phase: '加淡奶油过筛入模',
        warn: '入模前过筛一遍芝士糊，成品切面才会像冰淇淋一样丝滑。',
        instruction: '倒入淡奶油和过筛玉米淀粉轻柔拌匀，过筛倒入铺好油纸的模具，轻震 2 下消泡。',
        ingredientIds: ['cream', 'starch'],
        visual: {
          label: '过筛入模状态',
          cue: '表面平整无大气泡，静置 1 分钟即可入炉',
          illustrationKey: 'fold_good'
        }
      },
      {
        index: 4,
        phase: '高温快烤出焦顶',
        warn: '最后 5 分钟盯紧上色！烤成深琥珀焦糖色、晃动模具中心微微颤动立刻出炉。',
        instruction: '送入已预热烤箱中上层高温烘烤，出炉常温放凉后冷藏 4 小时以上再切块。',
        ovenTempBase: 220,
        ingredientIds: [],
        timerPreset: { id: 'basque_bake', label: '巴斯克烘烤', seconds: 1500, theme: 'oven' },
        visual: {
          label: '出炉流心抖动判断',
          cue: '顶面呈诱人焦糖褐，轻晃模具中心像布丁一样微微晃动即成功',
          illustrationKey: 'bake_rise'
        }
      }
    ]
  },
  {
    id: 'cookie',
    name: '蔓越莓黄油曲奇',
    subtitle: '奶香酥松入口即化 · 30 分钟出炉的下午茶',
    category: '饼干',
    difficulty: 1,
    totalMinutes: 45,
    tools: ['烤箱', '手动打蛋器', '油纸'],
    baseMoldId: 'pan_28',
    supportedMoldIds: ['pan_28', 'round_6'],
    baseTemp: 170,
    baseBakeMinutes: 18,
    coverImage: '/recipes/cookie.webp',
    coverKey: 'cookie',
    sourceNote: '居家黄油曲奇黄金酥脆比审核版',
    ingredients: [
      { id: 'butter', name: '无盐黄油', amount: 75, unit: 'g', note: '切小块室温软化', stepIndex: 1 },
      { id: 'sugar', name: '糖粉', amount: 50, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'egg_liq', name: '全蛋液', amount: 15, unit: 'g', note: '约 1/3 个鸡蛋', stepIndex: 2 },
      { id: 'cranberry', name: '蔓越莓干', amount: 35, unit: 'g', note: '切碎更易切片', stepIndex: 2 },
      { id: 'flour', name: '低筋面粉', amount: 115, unit: 'g', stepIndex: 2 }
    ],
    steps: [
      {
        index: 1,
        phase: '黄油软化拌糖',
        warn: '黄油千万不要融化成液态油，否则烤出来的曲奇会摊成一片。',
        instruction: '确认黄油达到「黄油室温软化」状态，加入糖粉用刮刀压拌至无干粉、微发白顺滑即可（无需过度打发）。',
        termInline: { text: '黄油室温软化', key: 'butter_soft' },
        ingredientIds: ['butter', 'sugar'],
        visual: {
          label: '黄油软化三态对比（点开放大）',
          cue: '手指轻按轻松出坑但仍保持固体膏状',
          illustrationKey: 'butter_good',
          termKey: 'butter_soft'
        }
      },
      {
        index: 2,
        phase: '揉团冷冻定型',
        warn: '面团成团即可停止揉捏，揉太久面粉起筋会导致饼干发硬不酥脆。',
        instruction: '加入全蛋液拌匀，再倒入切碎蔓越莓干与低筋面粉压拌成团；整成长方条放冷冻室定型 25 分钟。',
        ingredientIds: ['egg_liq', 'cranberry', 'flour'],
        timerPreset: { id: 'cookie_freeze', label: '面团冷冻定型', seconds: 1500, theme: 'rest' },
        visual: {
          label: '切块厚度参考',
          cue: '冷冻至微硬不粘刀，切成均匀 7mm 厚片（太薄易焦）',
          illustrationKey: 'fold_good'
        }
      },
      {
        index: 3,
        phase: '预热与烘烤',
        warn: '最后 3 分钟一定要在烤箱前守着！曲奇边缘刚泛微黄即可出炉，余温会继续变酥。',
        instruction: '烤箱预热到位，曲奇片间隔 2cm 摆入烤盘，送入中层烘烤至边缘微金黄。',
        ovenTempBase: 170,
        ingredientIds: [],
        timerPreset: { id: 'cookie_bake', label: '曲奇烘烤', seconds: 1080, theme: 'oven' },
        visual: {
          label: '出炉上色判断',
          cue: '边缘浅金黄、中心仍浅乳黄，放凉 10 分钟后立刻变酥脆',
          illustrationKey: 'bake_rise'
        }
      }
    ]
  },
  {
    id: 'pudding',
    name: '法式焦糖嫩布丁',
    subtitle: '入口即化无气孔 · 消耗剩余蛋黄与牛奶神器',
    category: '布丁慕斯',
    difficulty: 1,
    totalMinutes: 50,
    tools: ['烤箱', '深烤盘', '滤网'],
    baseMoldId: 'cup_6',
    supportedMoldIds: ['cup_6', 'round_6'],
    baseTemp: 160,
    baseBakeMinutes: 35,
    coverImage: '/recipes/pudding.webp',
    coverKey: 'pudding',
    sourceNote: '经典法式水浴蛋黄布丁审核版',
    ingredients: [
      { id: 'milk', name: '纯牛奶', amount: 240, unit: 'g', stepIndex: 1 },
      { id: 'cream', name: '动物淡奶油', amount: 120, unit: 'g', stepIndex: 1 },
      { id: 'sugar', name: '细砂糖', amount: 40, unit: 'g', isSugar: true, stepIndex: 1 },
      { id: 'yolk', name: '鸡蛋黄', amount: 4, unit: '个', discrete: true, note: '只用蛋黄更嫩滑', stepIndex: 2 }
    ],
    steps: [
      {
        index: 1,
        phase: '温热奶液与预热',
        warn: '牛奶加热到边缘微冒小泡（约 60℃）立刻关火，切勿煮沸，否则冲蛋黄会变蛋花汤。',
        instruction: '牛奶、淡奶油与细砂糖小火加热至糖融化、微微温热后离火；同时预热烤箱。',
        ovenTempBase: 160,
        ingredientIds: ['milk', 'cream', 'sugar'],
        timerPreset: { id: 'pudding_preheat', label: '烤箱预热', seconds: 600, theme: 'oven' },
        visual: {
          label: '温热奶液状态',
          cue: '手指探边缘温热不烫手，砂糖完全融化',
          illustrationKey: 'emul_good'
        }
      },
      {
        index: 2,
        phase: '混合过筛装杯',
        warn: '布丁液务必过筛 2 遍并撇掉表面浮沫，成品才会像镜面一样嫩滑。',
        instruction: '蛋黄轻轻搅散（不要打出大泡），缓缓倒入温热奶液搅匀，过筛 2 遍后倒入布丁杯。',
        ingredientIds: ['yolk'],
        visual: {
          label: '镜面布丁液参考',
          cue: '表面无泡沫杂质，用厨房纸轻点可吸走残余气泡',
          illustrationKey: 'emul_good'
        }
      },
      {
        index: 3,
        phase: '水浴慢烤',
        warn: '务必用 50℃ 温水注入深烤盘，且水位达到杯身 1/3 处，防止烤出蜂窝气孔。',
        instruction: '布丁杯放入深烤盘，采用「水浴烘烤法」注入温水后送入烤箱中下层慢烤。',
        termInline: { text: '水浴烘烤法', key: 'water_bath' },
        ovenTempBase: 160,
        ingredientIds: [],
        timerPreset: { id: 'pudding_bake', label: '水浴慢烤', seconds: 2100, theme: 'oven' },
        visual: {
          label: '水浴水位与熟度参考',
          cue: '轻晃杯身，边缘凝固、中心像嫩豆腐微微颤动即出炉冷藏',
          illustrationKey: 'bath_good',
          termKey: 'water_bath'
        }
      }
    ]
  },
  {
    id: 'tiramisu',
    name: '免烤箱经典提拉米苏',
    subtitle: '无烤箱租房党福音 · 20 分钟搞定高颜值甜品',
    category: '免烤箱',
    difficulty: 1,
    totalMinutes: 25,
    noOven: true,
    tools: ['免烤箱', '电动打蛋器', '保鲜盒'],
    baseMoldId: 'round_6',
    supportedMoldIds: ['round_4', 'round_6', 'round_8'],
    coverImage: '/recipes/tiramisu.webp',
    coverKey: 'tiramisu',
    sourceNote: '传统马斯卡彭免烤提拉米苏审核版',
    ingredients: [
      { id: 'mascarpone', name: '马斯卡彭奶酪', amount: 250, unit: 'g', note: '提前回温防油水分离', stepIndex: 1 },
      { id: 'cream', name: '冷藏淡奶油', amount: 200, unit: 'g', stepIndex: 2 },
      { id: 'sugar', name: '细砂糖', amount: 40, unit: 'g', isSugar: true, stepIndex: 2 },
      { id: 'coffee', name: '黑咖啡液', amount: 80, unit: 'g', note: '放凉使用', stepIndex: 3 },
      { id: 'ladyfinger', name: '手指饼干', amount: 14, unit: '根', discrete: true, stepIndex: 3 },
      { id: 'cocoa', name: '无糖可可粉', amount: 10, unit: 'g', note: '吃前再筛不返潮', stepIndex: 3 }
    ],
    steps: [
      {
        index: 1,
        phase: '顺滑马斯卡彭',
        warn: '马斯卡彭千万别高速久打，用刮刀按压顺滑即可，打过头会立刻油水分离成豆腐渣。',
        instruction: '将回温后的马斯卡彭奶酪放入碗中，用硅胶刮刀轻柔按压搅拌至顺滑无颗粒。',
        ingredientIds: ['mascarpone'],
        visual: {
          label: '顺滑奶酪状态',
          cue: '呈现柔和细腻的冰淇淋膏状，不可过度搅打',
          illustrationKey: 'butter_good'
        }
      },
      {
        index: 2,
        phase: '淡奶油打发混合',
        warn: '淡奶油打至 6 分发（有纹路但还能缓慢流动）就停，太硬拌不匀。',
        instruction: '冷藏淡奶油加细砂糖中速打发至 6 分发出现清晰纹路，分两次拌入马斯卡彭中混匀。',
        ingredientIds: ['cream', 'sugar'],
        timerPreset: { id: 'tira_whip', label: '淡奶油打发提醒', seconds: 120, theme: 'rest' },
        visual: {
          label: '6 分发淡奶油状态',
          cue: '提起打蛋头呈缓慢滴落的软弯钩，慕斯糊细腻轻盈',
          illustrationKey: 'peak_wet',
          termKey: 'dry_peak'
        }
      },
      {
        index: 3,
        phase: '蘸咖啡铺层冷藏',
        warn: '手指饼干在咖啡液里只需“蘸一下（1 秒）”立刻拿出，泡久会烂成泥！',
        instruction: '手指饼干快速蘸凉咖啡液铺底，盖一半慕斯糊；重复铺第二层抹平，冷藏 4 小时以上，吃前筛可可粉。',
        ingredientIds: ['coffee', 'ladyfinger', 'cocoa'],
        timerPreset: { id: 'tira_chill', label: '冰箱冷藏定型', seconds: 14400, theme: 'rest' },
        visual: {
          label: '分层组装与筛粉参考',
          cue: '饼干微润不滴水，吃前 1 分钟筛可可粉最干爽不结块',
          illustrationKey: 'fold_good'
        }
      }
    ]
  }
];

export const EXTENDED_RECIPES: Recipe[] = (extendedRecipesData as unknown as Recipe[]).map(r => prepareRecipe(r));

export const RECIPES: Recipe[] = [...[...CORE_RECIPES, ...EXTRA_RECIPES].map(r => prepareRecipe(r, true)), ...EXTENDED_RECIPES];

export function getRecipeById(id: string, customRecipes: Recipe[] = []): Recipe | undefined {
  return [...customRecipes, ...RECIPES].find((r) => r.id === id);
}
