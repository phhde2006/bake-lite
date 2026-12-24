import { describe, expect, it } from 'vitest';
import { EXTENDED_RECIPES, getRecipeById } from '../../data/recipes';
import type { FormulaSnapshot } from '../../types/baking';
import { createFormula, formulaForCooking } from '../formula';
import { planTasks } from '../mealPlan';
import { scaleIngredient } from '../bakingMath';
import { groupIngredients, hasWrittenAmount, ingredientUseSteps, recipeDurationHint } from '../recipeModel';
import { createDefaultOvenProfile, createInitialState, exportBackupJson, parseBackupJson } from '../storage';
import { filterRecipesByQuery } from '../recipeSearch';

const oven = { ...createDefaultOvenProfile(), autoCalibrate: true, offsetC: 15, traits: ['slow_preheat' as const] };
const get = (id: string) => getRecipeById(id)!;
const refs = (id: string) => get(id).steps.map(s => s.ingredientIds.slice().sort());

describe('同一份原料分步使用', () => {
  it('已取肉但稍后还要用的果肉列在后续，不能误标为已经用完', () => {
    const r = get('lib_278');
    const fruit = r.ingredients[0];
    const groups = groupIngredients(r,2);
    expect(groups.future).toContain(fruit);
    expect(groups.past).not.toContain(fruit);
    expect(ingredientUseSteps(r).get(fruit.id)).toEqual([1,4]);
    expect(groupIngredients(r,4).current).toContain(fruit);
  });

  it('两份同名细砂糖各有归属，不按名称合并，也不重复计算同一步', () => {
    const r = get('lib_176');
    const uses = ingredientUseSteps(r);
    expect(uses.get('i5')?.[0]).toBe(2);
    expect(uses.get('i9')?.[0]).toBe(4);
    expect(uses.get('i9')).not.toContain(2);
    expect(ingredientUseSteps(get('lib_022')).has('i6')).toBe(false);
  });

  it.each(['30g面糊','加 0.5 克盐','4个鸡蛋','2枚蛋黄','用 50 ml 水','半片吉利丁','1/2 汤匙糖'])(
    '换模后标注原文用量 %s', text => expect(hasWrittenAmount(text)).toBe(true));
  it.each(['冷藏2个小时','搅打3分钟','切1.5厘米厚片','180℃烘烤','分3次加入'])(
    '温度、厚度、操作和时长不当作用量 %s', text => expect(hasWrittenAmount(text)).toBe(false));
});

it('分蛋配方的按个鸡蛋缩放时不能用假定的整蛋重量让人改称混合蛋液', () => {
  const recipes = EXTENDED_RECIPES.filter(r => r.steps.some(s => /分蛋|蛋黄|蛋白|蛋清/.test(s.instruction)));
  const eggs = recipes.flatMap(r => r.ingredients.filter(i => i.name === '鸡蛋' && i.discrete));
  expect(eggs).toContain(get('lib_288').ingredients.find(i => i.name === '鸡蛋'));
  for (const egg of eggs) {
    const scaled = scaleIngredient(egg, 1.5 / egg.amount);
    expect(scaled.hint).toContain('原算 1.5');
    expect(scaled.hint).toContain('分蛋');
    expect(scaled.hint).not.toMatch(/\d+g 蛋液/);
  }
});

describe('从重复引用反查操作与配料', () => {
  it('名称不能承诺无糖、无油或不存在的全麦配料，旧 ID 和实际数量保留', () => {
    const bun = get('lib_191'), cookie = get('lib_353');
    expect(bun.ingredients[8]).toMatchObject({ name:'白砂糖',amount:25,unit:'g' });
    expect(cookie.ingredients[5]).toMatchObject({ name:'无盐黄油',amount:30,unit:'g' });
    expect(bun.name).toBe('全麦紫薯包');
    expect(cookie.name).toBe('香蕉燕麦黄油脆饼');
    expect(cookie.subtitle).not.toMatch(/低脂|全麦|无油/);
    expect(filterRecipesByQuery([bun,cookie],'无糖','all')).toEqual([]);
    expect(filterRecipesByQuery([bun,cookie],'无油','all')).toEqual([]);
    expect(refs(bun.id)[0]).not.toContain('i9');
    expect(refs(bun.id)[1]).toEqual(['i3','i9']);
    expect(refs(cookie.id)[0]).toEqual(['i2','i3']);
    expect(cookie.steps[2].instruction).toContain('低筋面粉');
    expect(refs(cookie.id)[2]).toContain('i1');
    expect(refs(cookie.id)[3]).toEqual(['i9']);
  });

  it('草莓盒子在蛋糕放凉后组装，不重复称整份面糊，不擅自合并两份奶油', () => {
    const r = get('lib_001');
    expect(r.steps[4].instruction).toMatch(/放凉.*草莓.*淡奶油.*冷藏1小时/);
    expect(refs(r.id)[3]).toEqual([]);
    expect(refs(r.id)[4]).toEqual(['i8','i9']);
    expect(r.reviewNote).toContain('动物奶油');
  });

  it('橙汁酱与橙皮不能变成原料表没有的焦糖橙片，未说明的奶油留在总表', () => {
    const r = get('lib_020');
    expect(r.steps[4].instruction).not.toMatch(/抹上冷却的焦糖橙片|对折卷起/);
    expect(groupIngredients(r,5).unspecified.map(i=>i.name)).toContain('淡奶油');
    expect(r.reviewNote).toMatch(/焦糖橙片.*淡奶油/);
    expect(r.subtitle).not.toContain('焦糖橙片');
  });

  it('百香果冻的淋面没有剩余果汁，步骤引用不能暗示重新称一份糖、果汁和吉利丁', () => {
    const r = get('lib_047');
    expect(refs(r.id)).toEqual([['i2','i4','i5'], ['i6','i7','i8','i9'], [], []]);
    expect(r.reviewNote).toMatch(/淡奶油.*百香果汁.*不足|百香果汁.*不足.*淡奶油/);
    expect(r.steps[3].warn).toContain('用量');
  });

  it('抹茶冻与奶油的两份糖分开，泡吉利丁不提前加入抹茶粉', () => {
    expect(refs('lib_176')).toEqual([['i2','i3'],['i1','i2','i4','i5'],['i6','i7'],['i8','i9'],['i6','i7','i8']]);
    expect(get('lib_176').steps[0].timerPreset).toMatchObject({seconds:600,label:'泡软吉利丁'});
  });

  it('雪媚娘按原有蒸制定时复核冰皮，牛奶同时涉及两步，冷藏不直接加成十小时', () => {
    const r = get('lib_179');
    expect(r.steps[0].instruction).toMatch(/蒸.*熟透/);
    expect(r.steps[0].timerPreset?.seconds).toBe(600);
    expect(r.steps[1].ingredientIds).toContain('i2');
    expect(r.reviewNote).toMatch(/牛奶.*动物奶油.*淡奶油/);
    expect(r.steps[3].timerPreset).toBeUndefined();
    expect(r.reviewNote).toContain('累计');
  });

  it('软糖加玉米淀粉后缺熟制和定型信息，只提示核对', () => {
    const r = get('lib_278');
    expect(r.heatWarning).toMatch(/玉米淀粉.*定型/);
    expect(recipeDurationHint(r)).toBe('仅供核对');
  });

  it('煎松饼时还没浇糖浆，华夫饼中的盐不能作为珍珠糖装饰', () => {
    expect(get('lib_150').steps[3].phase).toContain('煎');
    expect(refs('lib_150')[3]).not.toContain('i8');
    expect(refs('lib_150')[4]).toEqual(['i8','i9']);
    expect(get('lib_149').reviewNote).toContain('珍珠糖');
    expect(refs('lib_149')[4]).toEqual(['i7']);
    expect(refs('lib_149')[0]).not.toContain('i7');
    expect(get('lib_149').steps[2].timerPreset?.label).not.toContain('珍珠');
  });

  it.each([149,190,192,486,498])('lib_%i 备料或拌粉时不应出现没有原文支持的冷藏计时', n => {
    const r = get('lib_'+n), first = '1:'+r.id+'_t1';
    expect(r.steps[0].timerPreset).toBeUndefined();
    expect(r.retiredTimerIds).toContain(first);
    const fresh = createFormula(r,r.baseMoldId,oven);
    const historical = {...fresh,timers:[...fresh.timers, {id:first, step:1, label:'冷藏定型', seconds:7200, role:'step' as const,theme:'rest' as const}]};
    expect(formulaForCooking(r,historical).timers).toEqual(fresh.timers);
    expect(historical.timers.at(-1)?.id).toBe(first);
  });

  it('保留正文中的实际冷藏和发酵，和面时的软化黄油不再提示冷藏至发硬', () => {
    expect(get('lib_486').steps[3].timerPreset?.seconds).toBe(14400);
    expect(get('lib_498').steps[2].timerPreset?.seconds).toBe(1800);
    expect(get('lib_192').steps[1].warn).not.toContain('发硬');
    expect(get('lib_192').steps[4].ingredientIds).toContain('i7');
    expect(get('lib_192').reviewNote).toContain('刷面');
  });
});

describe('DATA-01 · 有烤温但只有预热、冷却或漏掉主烤的配方', () => {
  it.each([[14,1,12],[72,4,22],[100,4,25],[106,4,15],[123,3,15],[130,5,15],[302,4,35],
    [319,5,35],[367,2,15],[394,3,20],[458,5,15]])('lib_%i 在第 %i 步烤 %i 分钟', (n,step,mins) => {
    const r = get('lib_' + String(n).padStart(3,'0'));
    const s = r.steps[step - 1];
    const f = createFormula(r,r.baseMoldId,oven);
    const heat = f.timers.filter(t => t.role === 'main' || t.role === 'stage');
    expect(heat.reduce((a,t)=>a+t.seconds,0)).toBe(mins * 60);
    expect(heat.every(t=>t.step === step)).toBe(true);
    expect(s.ovenTempBase).toBe(r.baseTemp);
    expect(s.instruction).toContain(r.baseTemp + '℃');
    expect(s.instruction).toMatch(/烤.{0,8}\d+\s*分钟/);
  });

  it('有烤温的配方主烤秒数等于原文总时长，缺少烤制对象时不能展示建议或补计时', () => {
    const pending: string[] = [];
    for (const r of EXTENDED_RECIPES.filter(r=>!!r.baseTemp)) {
      const f = createFormula(r,r.baseMoldId,oven);
      const heat = f.timers.filter(t => t.role === 'main' || t.role === 'stage');
      if (heat.length) expect(heat.reduce((a,t)=>a+t.seconds,0),r.id).toBe(r.baseBakeMinutes! * 60);
      else {
        pending.push(r.id);
        expect(r.heatWarning,r.id).toBeTruthy();
        expect(f.temperature,r.id).toBeUndefined();
        expect(f.minutes,r.id).toBeUndefined();
      }
    }
    expect(pending).toEqual(['lib_329']);
  });

  it('虎皮和泡芙的主烤与预热分开，打发、和面、冷藏不推荐烤温', () => {
    for (const id of ['lib_014','lib_123']) {
      const r=get(id);
      expect(createFormula(r,r.baseMoldId,oven).timers.filter(t=>t.theme==='oven').map(t=>t.role))
        .toEqual(['preheat','main']);
    }
    for (const id of ['lib_072','lib_123','lib_367','lib_458']) expect(get(id).steps[0].ovenTempBase).toBeUndefined();
    expect(get('lib_072').steps[0].ingredientIds).toContain('i1');
    expect(get('lib_072').steps[0].instruction).toContain('低筋面粉');
    expect(get('lib_123').steps[2].instruction).toMatch(/蛋.*挤.*烤/);
  });

  it('蛋糕放凉再抹奶油和草莓，不能把两种糖、鲜果和奶油都塞进烤盘', () => {
    const r=get('lib_302');
    expect(r.steps[3].ingredientIds).toEqual([]);
    expect(r.steps[4].ingredientIds).toEqual(['i7','i8','i9']);
    expect(r.steps[4].instruction).toMatch(/放凉.*淡奶油.*草莓/);
    expect(r.steps[4].timerPreset).toBeUndefined();
    expect(r.steps[4].ovenTempBase).toBeUndefined();
  });
});

describe('计划中单独列出未标时的放凉、过夜和反复擀折', () => {
  const tasks = (n: number) => {
    const r = get('lib_' + String(n).padStart(3,'0'));
    return planTasks(r, createFormula(r,r.baseMoldId,oven));
  };
  it.each([2,6,7,8,10,14,21,29,43,82,91,103,106,123,130,132,133,134,302,303,314,320,
    321,367,375,378,381,384,394,396,425])('lib_%i 只在最后一段烘烤后放凉，不挤占冷藏时间', n => {
    const rows = tasks(n);
    const last = rows.map(t=>t.kind).lastIndexOf('烘烤');
    expect(last).toBeGreaterThan(-1);
    expect(rows[last+1]).toMatchObject({kind:'等待',source:'待确认',minutes:undefined});
    expect(rows[last+1].label).toMatch(/凉|降温|冷却/);
    expect(new Set(rows.map(t=>t.id)).size).toBe(rows.length);
    if (n===91 || n===103) expect(rows[last+2]).toMatchObject({kind:'等待',source:'计时',minutes:240});
  });
  it('酥皮反复冷藏在预热之前，过夜、蒸后放凉均不填虚构分钟数', () => {
    for (const [n,step] of [[100,3],[103,2],[367,2]]) {
      const rows=tasks(n);
      const wait=rows.findIndex(t=>t.step===step && t.label.includes('重复'));
      expect(wait).toBeGreaterThan(0);
      expect(rows[wait-1]).toMatchObject({source:'计时',minutes:20});
      expect(rows[wait]).toMatchObject({source:'待确认',kind:'等待'});
      expect(rows.findIndex(t=>t.kind==='预热')).toBeGreaterThan(wait);
    }
    for (const [n,term] of [[135,'冷藏过夜'],[451,'放凉']] as const) {
      expect(tasks(n).find(t=>t.label.includes(term))).toMatchObject({source:'待确认',kind:'等待',minutes:undefined});
    }
  });
});

// 每条都是人工对照过的首次操作，既验 ID 也验动作，防止全挂到备料步骤。
const firstUses: [number, number, number[], string][] = [
  [375,2,[6,7],'红糖'], [375,4,[8],'杏仁片'], [384,5,[7],'榛子仁'], [392,4,[6],'覆盆子果酱'],
  [396,5,[9],'焦糖碎'], [407,4,[6],'青提'], [410,2,[5],'炼乳'], [425,5,[8,9],'酸奶奶酪'],
  [447,1,[4],'鸡蛋'], [467,2,[5],'淡奶油'], [480,4,[7],'熟黄豆粉'], [491,2,[8],'香草精'],
  [187,1,[6,7],'无盐黄油'], [198,1,[7],'橄榄油'], [239,5,[7],'白芝麻'],
  [257,4,[4],'红糖'], [262,2,[8],'香草精'], [303,5,[5,6],'炼乳'],
  [314,4,[6,7,8,9],'杏仁片'], [321,5,[9],'焦糖酱'], [331,2,[5],'牛奶'],
  [82,3,[8],'焦糖酱'], [83,4,[8],'雪白糖粉'], [88,1,[8],'鸡蛋'], [109,5,[9],'杏仁片'],
  [114,1,[5],'无盐黄油'], [132,5,[8,9],'草莓果酱'], [133,5,[7,8,9],'覆盆子果粒'],
  [134,5,[8,9],'淡奶油'], [169,3,[9],'盐'], [174,5,[9],'水果丁'],
  [2,5,[9],'奶油霜'], [6,1,[4],'细砂糖'], [6,3,[9],'糖粉'], [10,5,[5,7],'淡奶油'],
  [21,4,[9],'柠檬糖霜'], [27,4,[5],'淡奶油'], [29,5,[9],'鲜奶油'], [31,2,[6],'牛奶'],
  [49,5,[8],'镜面果胶粉'], [59,5,[8,9],'黑松露碎'],
  [35,2,[4],'黑芝麻酱'], [50,2,[8],'牛奶'], [89,1,[7,8],'泡打粉'], [89,2,[6],'细砂糖'],
  [89,3,[5],'鸡蛋'], [91,1,[2],'黄油'], [103,1,[4],'蛋液'], [168,2,[4],'冰水'],
  [211,1,[1,2,3,4],'转化糖浆'], [211,3,[8],'熟面粉'], [214,1,[4],'水'], [216,3,[6],'芝麻'],
  [221,4,[9],'芝麻'], [223,2,[8],'食用油'], [224,3,[7],'食用油'], [233,1,[4],'水'],
  [234,1,[1],'低筋面粉'], [241,5,[8],'淡奶油'], [248,3,[2],'鸡蛋'], [265,2,[3],'温水'],
  [266,3,[6],'食用油'], [270,3,[9],'冷水'], [291,2,[7],'冷水'], [333,1,[6],'冷开水'],
  [360,1,[4,5],'肉桂粉'], [376,1,[3],'黄油'], [487,1,[5],'朗姆酒']
];

describe('DATA-01 · 原文和配料备注可交叉核实的操作', () => {
  it('茉莉茶冻的泡茶、泡吉利丁与冷藏，西米的煮制和焖制按原文各自计时', () => {
    const t = get('lib_407');
    expect(createFormula(t,t.baseMoldId,oven).timers.map(t=>t.seconds)).toEqual([300,600,14400]);
    const s = get('lib_467');
    expect(createFormula(s,s.baseMoldId,oven).timers.filter(t=>t.step === 3).map(t=>t.seconds)).toEqual([3600,600,300]);
  });

  it('糯米糍的静置和冷藏不能替代熟制，吐司与提拉米苏不把不明用途的面粉塞进液体', () => {
    expect(get('lib_480').heatWarning).toMatch(/糯米粉.*熟/);
    expect(get('lib_494').steps[1].ingredientIds).not.toContain('i1');
    expect(get('lib_045').steps[1].ingredientIds).not.toContain('i1');
  });

  it('每款仍缺引用的配方都列出具体待核实事项，未知项保留在总表', () => {
    for (const r of EXTENDED_RECIPES) {
      const unknown = groupIngredients(r,1).unspecified;
      if (!unknown.length) continue;
      expect(r.reviewNote, r.id).toBeTruthy();
      for (const i of unknown) expect(r.reviewNote, r.id).toContain(i.name);
    }
  });

  it('芋圆加木薯粉后要单独煮熟，豆类浸泡和熬煮不能共用倒计时', () => {
    const r = get('lib_252');
    expect(r.steps[3].instruction).toMatch(/芋圆.*煮熟.*仙草冻/);
    const timers = createFormula(r,r.baseMoldId,oven).timers.filter(t=>t.step === 3);
    expect(timers.map(t=>t.seconds)).toEqual([14400,3600]);
  });

  it('马蹄爽分开蒸与冷藏，冰粉冷藏计时不在调粉时触发', () => {
    const r = get('lib_262');
    expect(createFormula(r,r.baseMoldId,oven).timers.filter(t=>t.step === 4).map(t=>t.seconds)).toEqual([900,14400]);
    const p = get('lib_257');
    expect(p.steps[1].timerPreset).toBeUndefined();
    expect(p.steps[2].timerPreset?.seconds).toBe(1800);
    expect(p.steps[3].timerPreset?.seconds).toBe(14400);
  });

  it('芝士奶盖烤熟后再装饰，翻转蛋糕按倒扣法组装', () => {
    const r = get('lib_314');
    expect(r.steps[2].instruction).toMatch(/剩余蛋白霜.*170℃.*30 分钟.*放凉/);
    expect(r.steps[3].ingredientIds).not.toContain('i4');
    expect(get('lib_320').steps[1].instruction).toMatch(/香蕉.*倒入面糊/);
    expect(get('lib_320').steps[3].instruction).not.toContain('卷起');
  });

  it('未给出食用碱水规格时不要求直接和面，未加热蛋液的风险同时保留', () => {
    expect(get('lib_198').heatWarning).toContain('碱水');
    expect(get('lib_198').steps[0].instruction).not.toContain('糖、碱水混合');
    expect(get('lib_331').heatWarning).toMatch(/面粉.*鸡蛋/);
  });

  it('马卡龙冷却后夹馅，达克瓦兹的两份细砂糖各有用途，不把黄油加入蛋白', () => {
    for (const n of [132,133]) expect(get('lib_' + n).steps[4].instruction).toMatch(/放凉.*果酱/);
    const r = get('lib_134');
    expect(r.steps[1].ingredientIds).toEqual(['i3','i4']);
    expect(r.steps[4].ingredientIds).toEqual(['i8','i9']);
    expect(groupIngredients(r,2).unspecified.map(i=>i.id)).toEqual(['i6','i7']);
  });

  it('冷藏过夜没有足够信息换算成两小时，两次独立冷藏不能漏掉第二次', () => {
    expect(get('lib_135').steps[1].timerPreset).toBeUndefined();
    const s = get('lib_180').steps[3];
    expect([s.timerPreset, ...(s.additionalTimers ?? [])].map(t=>t?.seconds)).toEqual([14400,14400]);
  });

  it('先冷却再抹霜，不重复配糖，筛粉和抹馅没有多余的冷藏计时', () => {
    expect(get('lib_002').steps[4].instruction).toMatch(/放凉.*奶油霜/);
    expect(get('lib_006').steps[2].timerPreset).toBeUndefined();
    expect(get('lib_021').steps[3].ingredientIds).toEqual(['i9']);
    expect(get('lib_021').steps[3].timerPreset).toBeUndefined();
    expect(get('lib_027').steps[4].instruction).toMatch(/放凉.*甘纳许/);
    expect(get('lib_029').steps[0].timerPreset).toBeUndefined();
    expect(get('lib_049').steps[4].timerPreset?.seconds).toBe(21600);
    expect(get('lib_059').steps[4].timerPreset?.seconds).toBe(21600);
  });

  it('双层芝士先烤底再冷藏，未明确用途的鸡蛋不加入冷食层', () => {
    const r = get('lib_043');
    expect(r.steps[0].instruction).toMatch(/180℃.*25 分钟.*放凉/);
    expect(r.steps[0].timerPreset).toMatchObject({ role:'main', seconds:1500 });
    expect(groupIngredients(r, 4).unspecified.map(i => i.id)).toEqual(['i8']);
    expect(r.reviewNote).toContain('鸡蛋');
  });

  it.each(firstUses)('配方 %i 第 %i 步使用指定配料', (n,k,ids,action) => {
    const r = get('lib_' + String(n).padStart(3, '0'));
    const s = r.steps[k-1];
    expect(s.instruction).toContain(action);
    for (const i of ids) {
      const id = 'i' + i;
      expect(s.ingredientIds, r.id).toContain(id);
      expect(r.ingredients.find(i => i.id === id)?.stepIndex).toBe(k);
      expect(groupIngredients(r,k).current.map(i => i.id)).toContain(id);
    }
  });

  it('冷藏、静置和发酵按原文区分，没有凭空出现的浸泡与重复烘烤', () => {
    expect(get('lib_050').steps[3].timerPreset?.seconds).toBe(6 * 3600);
    expect(get('lib_089').steps[0].timerPreset).toBeUndefined();
    expect(get('lib_103').steps[2].timerPreset).toBeUndefined();
    expect(get('lib_221').steps[2].timerPreset?.label).toContain('发酵');
    const mix = get('lib_265').steps[2];
    expect(mix.timerPreset?.label).toContain('搅拌');
    expect(mix.additionalTimers?.[0].label).toContain('静置');
    expect(mix.additionalTimers?.[0].seconds).toBe(1200);
    expect(get('lib_487').steps[0].timerPreset?.seconds).toBe(3600);
    expect(get('lib_487').steps[4].timerPreset?.seconds).toBe(7200);
  });
});

describe('DATA-01 · 手工核对冷制配方与缺少的烘烤环节', () => {
  it.each([47,55,58,153,160,240,255,340,413])('lib_%i 没有面粉用法，不能把面粉挂到果冻、浸泡或成品装饰上', n => {
    const r=get('lib_' + String(n).padStart(3,'0'));
    const flour=r.ingredients.find(i=>i.name==='低筋面粉')!;
    expect(r.steps.every(s=>!s.ingredientIds.includes(flour.id))).toBe(true);
    expect(groupIngredients(r,1).unspecified).toContain(flour);
    expect(r.reviewNote).toContain('低筋面粉');
  });

  it.each([166,175,212,281,338,418,479,486,490,497])('lib_%i 前面煮过牛奶、蒸过薯块或烤过坚果，后加的生粉和鸡蛋仍要核对', n => {
    const r=get('lib_' + String(n).padStart(3,'0'));
    expect(r.heatWarning).toMatch(/面粉|蛋黄|糯米粉/);
    expect(recipeDurationHint(r)).toBe('仅供核对');
  });

  it('白玉圆子按原料备注提前煮熟。紫薯蒸熟不等于外皮熟，椰蓉留在最后裹', () => {
    const r=get('lib_255');
    expect(r.steps[3].instruction).toMatch(/煮熟.*白玉.*枸杞/);
    expect(get('lib_479').steps[2].ingredientIds).toEqual(['i7']);
    expect(get('lib_479').steps[3].ingredientIds).toEqual(['i5']);
    expect(get('lib_087').steps[4].instruction).toMatch(/翻面.*熟透/);
    expect(get('lib_463').steps[3].instruction).toContain('熟透');
  });
  it.each(['lib_046','lib_049','lib_059','lib_099','lib_146','lib_167','lib_267','lib_294',
    'lib_298','lib_331','lib_410','lib_487','lib_488','lib_489'])('%s 须标明原方缺少熟制依据', id => {
    const r = get(id);
    expect(r.heatWarning).toMatch(/面粉|面糊|面团|面皮|蛋液|鸡蛋/);
    expect(recipeDurationHint(r)).toBe('仅供核对');
  });

  it('不按免烤箱一刀切，实际煎、蒸、烤的配方仍可照常展示', () => {
    for (const id of ['lib_024','lib_142','lib_221','lib_288','lib_300','lib_451']) {
      expect(get(id).heatWarning, id).toBeUndefined();
    }
  });

  it('有明确烘烤参数但原文停在入模时，从本方回填操作，再检查计时一致性', () => {
    for (const n of [5,28,73,101,127,186,192,389,422,436,438,440,495]) {
      const r = EXTENDED_RECIPES.find(r => r.id === 'lib_' + String(n).padStart(3, '0'))!;
      const s = r.steps.find(s => s.timerPreset?.role === 'main');
      expect(s?.instruction, r.id).toContain(r.baseTemp + '℃');
      expect(s?.instruction, r.id).toContain(r.baseBakeMinutes + ' 分钟');
      expect(s?.ovenTempBase, r.id).toBe(r.baseTemp);
      expect(s?.timerPreset?.seconds, r.id).toBe(r.baseBakeMinutes! * 60);
    }
  });
});

describe('DATA-01 · 首批操作链与旧进度', () => {
  it('香蕉只分一次蛋，蛋白回到面糊，焦糖与盐有去处', () => {
    const r = get('lib_288');
    expect(refs(r.id)).toEqual([['i1'], ['i2','i3'], ['i4','i5'], ['i6','i7','i8']]);
    expect(r.steps[0].instruction).not.toContain('去核');
    expect(r.steps[1].instruction).toMatch(/蛋白.*翻拌/);
    expect(r.steps[2].instruction).not.toContain('蛋黄');
    expect(r.steps[3].instruction).toMatch(/盐.*焦糖/);
    expect(groupIngredients(r, 3).unspecified).toHaveLength(0);
  });

  it('空气炸锅不继承烤箱温差或预热设备名，保留原有 15 分钟', () => {
    for (const id of ['lib_288','lib_494']) {
      const r = get(id);
      const f = createFormula(r, r.baseMoldId, oven);
      expect(f.temperature, id).toBe(180);
      expect(f.timers.find(t => t.role === 'main')?.seconds).toBe(900);
      expect(planTasks(r, f).filter(t => t.kind === '预热').map(t => t.label)).toEqual(['预热空气炸锅']);
    }
    expect(createFormula(get('chiffon'), 'round_6', oven).temperature).toBe(get('chiffon').baseTemp! - 15);
  });

  it('发糕按原表保留玉米淀粉，补齐拌粉和蒸熟判断，蒸制时间留待确认', () => {
    const r = get('lib_451');
    expect(refs(r.id)).toEqual([['i1','i2','i4'], ['i3','i5'], ['i6'], ['i7','i8'], []]);
    expect(r.ingredients[1]).toMatchObject({ id:'i2', name:'玉米淀粉', amount:50, unit:'g' });
    expect(r.reviewNote).toMatch(/玉米面.*玉米淀粉/);
    expect(r.steps[2].instruction).toContain('粉');
    expect(r.steps[4].instruction).toContain('蒸');
    expect(r.steps[4].visual.cue).toContain('湿面糊');
    expect(r.steps[4].timerPreset).toBeUndefined();
    expect(recipeDurationHint(r)).toContain('待核对');
    const tasks = planTasks(r, createFormula(r, r.baseMoldId, oven));
    expect(tasks.find(t => t.step === 5)).toMatchObject({ source: '待确认', minutes: undefined });
  });

  it('泡芙先烫面再加蛋，先烤壳后灌馅，不凭空补卡仕达或酥皮', () => {
    const r = get('lib_381');
    expect(r.reviewNote).toMatch(/酥皮.*卡仕达/);
    expect(r.steps[0].instruction).toMatch(/水.*黄油.*糖.*面粉.*蛋/);
    expect(r.steps[1].instruction).toMatch(/淡奶油.*炼乳.*吉利丁/);
    expect(r.steps[2].instruction).not.toMatch(/翻面|擀开|切条/);
    expect(r.steps[3].instruction).toMatch(/放凉.*奶油馅.*开心果碎/);
    expect(r.steps[3].instruction).not.toMatch(/卡仕达|烘烤|℃/);
    expect(r.steps[3].timerPreset).toBeUndefined();
    expect(r.steps[3].ovenTempBase).toBeUndefined();
    expect(r.baseBakeMinutes).toBe(25);
    expect(createFormula(r, r.baseMoldId, oven).timers.filter(t => t.role === 'stage')
      .map(t => [t.id, t.seconds])).toEqual([['3:lib_381_t3', 900], ['3:lib_381_t3_part2', 600]]);
  });

  it('旧泡芙快照及已开始的计时往返不丢，续做时不再推荐灌馅后烤或翻面', () => {
    const r = get('lib_381');
    const f = createFormula(r, r.baseMoldId, oven);
    const old: FormulaSnapshot = { ...f, minutes: 35, timers: [
      ...f.timers.filter(t => t.step < 4).map(t => t.id.endsWith('part2') ? { ...t, label:'翻面后烤' } : t),
      { step:4, id:'4:lib_381_t4', label:'二次烘烤', theme:'oven', role:'stage', seconds:600 }
    ] };
    const s = createInitialState();
    s.session = { recipeId:r.id, moldId:r.baseMoldId, useMyTweak:false, stepIdx:3, checkedIngredientIds:['i7'],
      suspended:true, replay:false, startedAt:'2026-12-20', snapshot:old, timers:[{ id:'4:lib_381_t4', label:'二次烘烤',
        theme:'oven', total:600, remaining:60, running:true, endsAt:1800000000000 }] };
    const res = parseBackupJson(exportBackupJson(s));
    if (!res.ok) throw new Error(res.error);
    expect(res.incomplete).toBe(false);
    expect(res.state.session).toEqual(s.session);
    const active = formulaForCooking(r, res.state.session!.snapshot!);
    expect(active.minutes).toBe(25);
    expect(active.timers.some(t => /翻面|二次烘烤/.test(t.label))).toBe(false);
    expect(planTasks(r, active).some(t => t.id === 'time:4:lib_381_t4')).toBe(false);
    expect(res.state.session!.snapshot).toEqual(old);
  });
});
