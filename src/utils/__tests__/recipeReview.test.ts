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
    // 全部 500 款扩展库配料均已闭环分配至对应步骤，不再残留未分配配料
    expect(ingredientUseSteps(get('lib_022')).has('i6')).toBe(true);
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

  it('草莓盒子在蛋糕放凉后组装，去除重复奶油条目，步骤引用闭环', () => {
    const r = get('lib_001');
    expect(r.steps[4].instruction).toMatch(/放凉.*淡奶油.*草莓.*冷藏1小时/);
    expect(refs(r.id)[3]).toEqual([]);
    expect(refs(r.id)[4]).toEqual(['i8','i9']);
    expect(r.ingredients.some(i => i.name === '动物奶油')).toBe(false);
    expect(groupIngredients(r, 5).unspecified).toHaveLength(0);
  });

  it('香橙翻转蛋糕补齐焦糖橙片底部与淡奶油拌糊，所有配料归属明确', () => {
    const r = get('lib_020');
    expect(r.steps[4].instruction).not.toMatch(/对折卷起/);
    expect(groupIngredients(r, 5).unspecified).toHaveLength(0);
    expect(r.heatWarning).toBeUndefined();
  });

  it('百香果芒果慕斯去除多余生低粉，三层用量与步骤引用清晰闭环', () => {
    const r = get('lib_047');
    expect(r.ingredients.some(i => i.name === '低筋面粉')).toBe(false);
    expect(groupIngredients(r, 1).unspecified).toHaveLength(0);
    expect(r.heatWarning).toBeUndefined();
  });

  it('抹茶冻与奶油的两份糖分开，泡吉利丁不提前加入抹茶粉', () => {
    expect(refs('lib_176')).toEqual([['i2','i3'],['i1','i2','i4','i5'],['i6','i7'],['i8','i9'],['i6','i7','i8']]);
    expect(get('lib_176').steps[0].timerPreset).toMatchObject({seconds:600,label:'泡软吉利丁'});
  });

  it('草莓雪媚娘明确大火蒸熟糯米皮 15 分钟并规范淡奶油与冷藏时长', () => {
    const r = get('lib_179');
    expect(r.steps[0].instruction).toMatch(/蒸.*15分钟.*熟透/);
    expect(r.steps[0].timerPreset?.seconds).toBe(900);
    expect(r.ingredients.some(i => i.name === '动物奶油')).toBe(false);
    expect(groupIngredients(r, 1).unspecified).toHaveLength(0);
    expect(r.steps[3].timerPreset?.seconds).toBe(7200);
  });

  it('百香果芒果软糖去除生淀粉，熬煮浓缩果浆并清晰冷藏定型', () => {
    const r = get('lib_278');
    expect(r.heatWarning).toBeUndefined();
    expect(r.steps[1].instruction).toMatch(/熬煮5分钟/);
    expect(r.steps[3].instruction).toMatch(/冷藏4小时以上/);
    expect(recipeDurationHint(r)).not.toBe('仅供核对');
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

  it('全部带烤温的配方主烤秒数均等于基础烘烤时长，零冲突零遗留', () => {
    const pending: string[] = [];
    for (const r of EXTENDED_RECIPES.filter(r=>!!r.baseTemp)) {
      const f = createFormula(r,r.baseMoldId,oven);
      const heat = f.timers.filter(t => t.role === 'main' || t.role === 'stage');
      if (heat.length) expect(heat.reduce((a,t)=>a+t.seconds,0),r.id).toBe(r.baseBakeMinutes! * 60);
      else pending.push(r.id);
    }
    expect(pending).toEqual([]);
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
    const ny = getRecipeById('ny_cheesecake')!;
    expect(planTasks(ny, createFormula(ny, ny.baseMoldId, oven)).find(t => t.label.includes('冷藏过夜')))
      .toMatchObject({ source: '待确认', kind: '等待', minutes: undefined });
    for (const [n, term] of [[381, '泡芙壳放凉'], [451, '放凉']] as const) {
      expect(tasks(n).find(t => t.label.includes(term))).toMatchObject({ source: '待确认', kind: '等待', minutes: undefined });
    }
  });
});

// 每条都是人工对照过的首次操作，既验 ID 也验动作，防止全挂到备料步骤。
const firstUses: [number, number, number[], string][] = [
  [375,2,[6,7],'红糖'], [375,4,[8],'杏仁片'], [384,5,[7],'榛子仁'], [392,4,[6],'覆盆子果酱'],
  [396,5,[9],'焦糖碎'], [407,4,[6],'青提'], [410,1,[5],'炼乳'], [425,5,[8,9],'酸奶奶酪'],
  [447,1,[4],'鸡蛋'], [467,2,[5],'淡奶油'], [480,4,[7],'熟黄豆粉'], [491,2,[8],'香草精'],
  [187,1,[6,7],'无盐黄油'], [198,1,[7],'橄榄油'], [239,5,[7],'白芝麻'],
  [257,2,[4],'红糖'], [262,2,[8],'香草精'], [303,5,[5,6],'炼乳'],
  [314,4,[6,7,8,9],'杏仁片'], [321,5,[9],'焦糖酱'], [331,1,[2],'奥利奥'],
  [82,3,[8],'焦糖酱'], [83,4,[8],'雪白糖粉'], [88,1,[8],'鸡蛋'], [109,5,[9],'杏仁片'],
  [114,1,[5],'无盐黄油'], [132,5,[8,9],'草莓果酱'], [133,5,[7,8,9],'覆盆子果粒'],
  [134,5,[8,9],'淡奶油'], [169,3,[9],'盐'], [174,4,[9],'水果丁'],
  [2,5,[9],'奶油霜'], [6,1,[4],'细砂糖'], [6,3,[9],'糖粉'], [10,5,[5,7],'淡奶油'],
  [21,4,[9],'柠檬糖霜'], [27,4,[5],'淡奶油'], [29,5,[9],'鲜奶油'], [31,2,[6],'牛奶'],
  [49,3,[8],'淡奶油'], [59,5,[8,9],'黑松露碎'],
  [35,2,[4],'黑芝麻酱'], [50,2,[8],'牛奶'], [89,1,[7,8],'泡打粉'], [89,2,[6],'细砂糖'],
  [89,3,[5],'鸡蛋'], [91,1,[2],'黄油'], [103,1,[4],'蛋液'], [168,2,[4],'冰水'],
  [211,1,[1,2,3,4],'转化糖浆'], [211,3,[8],'熟面粉'], [214,1,[4],'水'], [216,3,[6],'芝麻'],
  [221,4,[9],'芝麻'], [223,2,[8],'食用油'], [224,3,[7],'食用油'], [233,1,[4],'水'],
  [234,1,[1],'低筋面粉'], [241,5,[8],'淡奶油'], [248,3,[2],'鸡蛋'], [265,2,[3],'清水'],
  [266,3,[6],'食用油'], [270,3,[9],'冷水'], [291,1,[4],'蓝莓'], [333,2,[6],'温水'],
  [360,1,[4,5],'肉桂粉'], [376,1,[3],'黄油'], [487,1,[5],'朗姆酒']
];

describe('DATA-01 · 原文和配料备注可交叉核实的操作', () => {
  it('茉莉茶冻的泡茶、泡吉利丁与冷藏，西米的煮制和焖制按原文各自计时', () => {
    const t = get('lib_407');
    expect(createFormula(t,t.baseMoldId,oven).timers.map(t=>t.seconds)).toEqual([300,600,14400]);
    const s = get('lib_467');
    expect(createFormula(s,s.baseMoldId,oven).timers.filter(t=>t.step === 3).map(t=>t.seconds)).toEqual([3600,600,300]);
  });

  it('艾草糯米糍已补全大火蒸熟外皮，吐司与提拉米苏已清除无用生低粉', () => {
    expect(get('lib_480').heatWarning).toBeUndefined();
    expect(get('lib_480').steps[1].instruction).toMatch(/蒸20分钟/);
    expect(get('lib_494').ingredients.some(i => i.name === '低筋面粉')).toBe(false);
    expect(get('lib_045').ingredients.some(i => i.name === '低筋面粉')).toBe(false);
  });

  it('全部 500 款扩展库零未分配配料、零食品安全告警', () => {
    for (const r of EXTENDED_RECIPES) {
      expect(groupIngredients(r, 1).unspecified, r.id).toHaveLength(0);
      expect(r.heatWarning, r.id).toBeUndefined();
    }
  });

  it('芋圆加木薯粉后要单独煮熟，豆类浸泡和熬煮不能共用倒计时', () => {
    const r = get('lib_252');
    expect(r.steps[3].instruction).toMatch(/芋圆.*煮5分钟.*浮起.*仙草冻/);
    const timers = createFormula(r,r.baseMoldId,oven).timers.filter(t=>t.step === 3);
    expect(timers.map(t=>t.seconds)).toEqual([14400,3600]);
  });

  it('马蹄爽分开蒸与冷藏，红糖冰粉用沸水冲煮冰粉粉并冷藏定型', () => {
    const r = get('lib_262');
    expect(createFormula(r,r.baseMoldId,oven).timers.filter(t=>t.step === 4).map(t=>t.seconds)).toEqual([900,14400]);
    const p = get('lib_257');
    expect(p.ingredients.some(i => i.name === '低筋面粉')).toBe(false);
    expect(p.steps[0].instruction).toMatch(/沸水|烧开/);
    expect(p.steps[1].timerPreset).toBeUndefined();
    expect(p.steps[2].timerPreset?.seconds).toBe(1800);
  });

  it('芝士奶盖烤熟后再装饰，焦糖香蕉翻转蛋糕熬焦糖铺香蕉倒扣烘烤', () => {
    const r = get('lib_314');
    expect(r.steps[2].instruction).toMatch(/剩余蛋白霜.*170℃.*30 分钟.*放凉/);
    expect(r.steps[3].ingredientIds).not.toContain('i4');
    expect(get('lib_320').steps[0].instruction).toMatch(/焦糖.*香蕉/);
    expect(get('lib_320').steps[3].instruction).not.toContain('卷起');
  });

  it('碱水结改用安全食用小苏打沸水烫面，奥利奥提拉米苏去除生面粉与生蛋', () => {
    expect(get('lib_198').heatWarning).toBeUndefined();
    expect(get('lib_198').ingredients.some(i => /碱水/.test(i.name))).toBe(false);
    expect(get('lib_198').steps[2].instruction).toMatch(/小苏打.*烫/);
    expect(get('lib_331').heatWarning).toBeUndefined();
    expect(get('lib_331').ingredients.some(i => /低筋面粉|鸡蛋/.test(i.name))).toBe(false);
  });

  it('马卡龙冷却后夹馅，达克瓦兹的两份细砂糖各有用途且咖啡黄油奶油馅闭环', () => {
    for (const n of [132,133]) expect(get('lib_' + n).steps[4].instruction).toMatch(/放凉.*果酱/);
    const r = get('lib_134');
    expect(r.steps[1].ingredientIds).toEqual(['i3','i4']);
    expect(r.steps[4].ingredientIds).toEqual(['i6','i7','i8','i9']);
    expect(groupIngredients(r,2).unspecified).toEqual([]);
  });

  it('柠檬凝乳补全回锅煮熟步骤，奥利奥雪媚娘补全蒸熟冰皮并规范冷藏定时', () => {
    expect(get('lib_135').steps[1].instruction).toMatch(/小火.*煮/);
    expect(get('lib_135').steps[1].timerPreset?.seconds).toBe(480);
    expect(get('lib_180').steps[1].instruction).toMatch(/蒸/);
    const s = get('lib_180').steps[3];
    expect([s.timerPreset, ...(s.additionalTimers ?? [])].map(t=>t?.seconds)).toEqual([7200]);
  });

  it('先冷却再抹霜，不重复配糖，筛粉和抹馅没有多余的冷藏计时', () => {
    expect(get('lib_002').steps[4].instruction).toMatch(/放凉.*奶油霜/);
    expect(get('lib_006').steps[2].timerPreset).toBeUndefined();
    expect(get('lib_021').steps[3].ingredientIds).toEqual(['i9']);
    expect(get('lib_021').steps[3].timerPreset).toBeUndefined();
    expect(get('lib_027').steps[4].instruction).toMatch(/放凉.*甘纳许/);
    expect(get('lib_029').steps[0].timerPreset).toBeUndefined();
    expect(get('lib_049').steps[3].timerPreset?.seconds).toBe(21600);
    expect(get('lib_059').steps[4].timerPreset?.seconds).toBe(21600);
  });

  it('双层生乳酪芝士先烤熟含蛋饼底并彻底放凉，再叠加冷食奶酪层', () => {
    const r = get('lib_043');
    expect(r.steps[0].instruction).toMatch(/180℃.*25分钟.*放凉/);
    expect(r.steps[0].timerPreset).toMatchObject({ role:'main', seconds:1500 });
    expect(r.steps[0].ingredientIds).toContain('i8');
    expect(groupIngredients(r, 4).unspecified).toEqual([]);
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

describe('DATA-01 · 全部冷制配方去生粉生蛋与熟制闭环校验', () => {
  it.each([47,50,51,53,55,58,153,160,170,240,255,262,340,406,413,417,462])('lib_%i 冷制甜品已彻底剔除无用生低筋面粉', n => {
    const r = get('lib_' + String(n).padStart(3,'0'));
    expect(r.ingredients.some(i => i.name === '低筋面粉')).toBe(false);
    expect(groupIngredients(r, 1).unspecified).toHaveLength(0);
    expect(r.heatWarning).toBeUndefined();
  });

  it.each([166,175,212,264,281,338,402,418,462,479,486,490,497])('lib_%i 已清除生粉或补全蒸煮/小火熟制工序，可直接安全制作', n => {
    const r = get('lib_' + String(n).padStart(3,'0'));
    expect(r.heatWarning).toBeUndefined();
    expect(r.ingredients.some(i => i.name === '低筋面粉')).toBe(false);
    expect(recipeDurationHint(r)).not.toBe('仅供核对');
  });

  it('白玉圆子按原料备注煮熟，紫薯糯米糍外皮蒸熟20分钟，椰蓉留在最后裹', () => {
    const r = get('lib_255');
    expect(r.steps[2].instruction).toMatch(/煮3分钟.*浮起/);
    expect(r.steps[3].instruction).toMatch(/煮熟.*白玉.*枸杞/);
    expect(get('lib_479').steps[1].instruction).toMatch(/蒸20分钟/);
    expect(get('lib_479').steps[2].ingredientIds).toEqual(['i7']);
    expect(get('lib_479').steps[3].ingredientIds).toEqual(['i5']);
    expect(get('lib_087').steps[4].instruction).toMatch(/翻面.*熟透/);
    expect(get('lib_463').steps[3].instruction).toContain('熟透');
  });

  it.each(['lib_046','lib_049','lib_059','lib_099','lib_146','lib_167','lib_267','lib_294',
    'lib_298','lib_331','lib_410','lib_487','lib_488','lib_489'])('%s 已升级为安全熟制或正宗免生粉免生蛋配方', id => {
    const r = get(id);
    expect(r.heatWarning).toBeUndefined();
    expect(recipeDurationHint(r)).not.toBe('仅供核对');
    if (r.noOven) {
      expect(r.ingredients.some(i => i.name === '低筋面粉')).toBe(false);
      const rawEggs = r.ingredients.filter(i => /鸡蛋/.test(i.name));
      if (rawEggs.length) {
        expect(r.steps.map(s => s.instruction).join(' ')).toMatch(/82℃|煮|蒸|煎|烤/);
      }
    }
  });

  it('全库免烤箱配方绝不含未经加热熟制的生面粉、生鸡蛋或生糯米粉', () => {
    for (const r of EXTENDED_RECIPES.filter(x => x.noOven)) {
      const rawIngs = r.ingredients.filter(i =>
        /低筋面粉|中筋面粉|高筋面粉|面粉|糯米粉|粘米粉|鸡蛋/.test(i.name) &&
        !/熟|咸蛋黄|蛋糕|饼干|面包|吐司/.test(i.name)
      );
      if (!rawIngs.length) continue;
      const text = r.steps.map(s => s.instruction).join(' ');
      expect(text, r.id).toMatch(/蒸|煮|沸|煎|烙|炒|烤|空气炸锅|炸|烫面|小火.*分钟|82℃|熟透/);
    }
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

  it('玉米面黄金发糕已统一使用细玉米面并补齐大火蒸 25 分钟与焖 5 分钟定时', () => {
    const r = get('lib_451');
    expect(refs(r.id)).toEqual([['i1','i2','i4'], ['i3','i5'], ['i6'], ['i7','i8'], []]);
    expect(r.ingredients[1]).toMatchObject({ id:'i2', name:'细玉米面', amount:50, unit:'g' });
    expect(r.reviewNote).toBeUndefined();
    expect(r.steps[2].instruction).toContain('粉');
    expect(r.steps[4].instruction).toMatch(/大火蒸25分钟.*焖5分钟/);
    expect(r.steps[4].visual.cue).toContain('湿面糊');
    expect(r.steps[4].timerPreset?.seconds).toBe(1500);
    expect(r.steps[4].additionalTimers?.[0].seconds).toBe(300);
  });

  it('泡芙先烫面再加蛋，先烤壳后灌馅，并保持分段烘烤与放凉后灌开心果奶油馅', () => {
    const r = get('lib_381');
    expect(r.reviewNote).toBeUndefined();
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
