import { describe, expect, it } from 'vitest';
import { getRecipeById } from '../../data/recipes';
import { createFormula, formulaForCooking } from '../formula';
import { hasBakeStages } from '../recipeModel';
import { createDefaultOvenProfile } from '../storage';
import { arrangeTasks, defaultPlan, planTasks } from '../mealPlan';

const oven = createDefaultOvenProfile();
const recipe = (n: number) => getRecipeById('lib_' + String(n).padStart(3,'0'))!;

// 独立核对正文后固定逐步秒数，预热、翻面、先后两次相同时长也须各有入口。
const cases: [number, number, number[]][] = [
  [1,4,[300,1800]], [17,4,[300,1080]], [27,5,[30]], [37,3,[14400,900]],
  [38,3,[]], [38,4,[14400]], [38,5,[21600]], [39,4,[1800,21600]], [46,4,[21600]],
  [47,3,[21600]], [49,1,[1200]], [52,1,[30,1200]], [53,5,[21600]], [54,3,[21600]],
  [58,3,[21600]], [63,3,[1800,720]], [68,1,[600]], [80,1,[]], [80,3,[1800]], [81,1,[600]],
  [85,4,[1800,720,480]], [93,3,[180]], [98,1,[1800]], [98,4,[7200]],
  [108,1,[]], [108,2,[3600]], [111,3,[3600,1800]], [116,1,[]], [116,3,[1800,3600]],
  [117,3,[1200,1200]], [126,4,[1800]], [126,5,[1500]], [148,1,[]], [148,2,[1800,3600]],
  [152,4,[14400]], [155,1,[600]], [160,3,[14400]], [161,3,[14400]], [164,3,[14400,7200]],
  [190,4,[1800,3600]], [191,4,[600,1800]], [200,4,[900,900]], [205,2,[900]], [207,1,[30]], [209,4,[600]],
  [217,1,[]], [217,3,[3600,1800]],
  [243,1,[14400,7200]], [244,2,[3600]], [244,3,[600]], [245,4,[3600]], [248,1,[14400]],
  [255,1,[14400]], [256,3,[600]], [263,1,[21600]], [264,4,[21600]], [265,3,[60,1200]],
  [268,4,[300]], [269,1,[14400,600]], [271,2,[180]], [272,4,[1800]], [274,2,[]],
  [274,3,[1800]], [274,4,[3600]], [276,3,[14400]], [283,5,[60]], [284,2,[30]],
  [295,3,[120,120]], [300,3,[120,120]], [301,4,[300,1500]], [315,4,[300,1080]],
  [324,5,[21600]], [335,1,[1800]], [337,4,[21600]], [338,3,[21600]], [340,3,[21600]],
  [351,5,[600,720,600]], [353,5,[300,720]], [401,4,[14400]], [403,4,[600,14400]],
  [406,1,[300]], [408,1,[1800]], [409,1,[14400,1800]], [411,1,[14400]],
  [416,5,[21600]], [418,3,[21600]], [420,1,[]], [420,4,[600,14400]], [430,1,[600,1800]], [430,2,[1200]],
  [433,3,[1800,720]], [435,3,[1800]], [439,4,[1800,1800]], [445,1,[300,1800]],
  [449,1,[600,600]], [456,4,[1800,1500]], [459,4,[600,1800]],
  [461,1,[900,600]], [463,1,[600]], [464,1,[14400]], [466,1,[14400,3600]], [466,3,[600]],
  [467,1,[900]], [470,3,[1500]], [470,4,[14400]], [474,3,[900]], [475,2,[3600]], [475,4,[7200]],
  [476,3,[600]], [478,3,[600]], [488,4,[1800]], [492,1,[]], [492,2,[180]], [492,3,[]],
  [492,4,[1800]], [495,1,[1800]],
];

describe('扩展库明示计时与操作顺序', () => {
  it('旧吐司进度续做可以启动新增的末步烘烤，历史快照和实测秒数不被改写', () => {
    const r=recipe(192);
    const fresh=createFormula(r,r.baseMoldId,oven);
    const old={...fresh,timers:fresh.timers.filter(t=>t.step!==6).map(t=>({...t,seconds:t.step===3 ? 3521 : t.seconds}))};
    const current=formulaForCooking(r,old,fresh);
    expect(current.timers.filter(t=>t.step===6).map(t=>t.seconds)).toEqual([1800]);
    expect(current.timers.find(t=>t.step===3)?.seconds).toBe(3521);
    expect(old.timers.some(t=>t.step===6)).toBe(false);
    expect(planTasks(r,current).filter(t=>t.kind==='烘烤').map(t=>t.minutes)).toEqual([30]);
  });

  it('旧快照补上遗漏的冷藏时要排在烘烤之前，新预设不重复，保留开工时的用量', () => {
    const r=recipe(85);
    const fresh=createFormula(r,r.baseMoldId,oven);
    const old={...fresh,timers:fresh.timers.filter(t=>t.step!==4||t.role==='stage'),
      quantities:fresh.quantities.map(q=>({...q,amount:q.amount/2}))};
    const current=formulaForCooking(r,old,fresh);
    expect(current.timers.filter(t=>t.step===4).map(t=>t.seconds)).toEqual([1800,720,480]);
    expect(current.quantities).toEqual(old.quantities);
    expect(formulaForCooking(r,current,fresh)).toEqual(current);
  });

  it('旧版对空气炸锅误扣烤箱温差，只纠正自动建议，复刻的实测设温与原始记录保留', () => {
    const r=recipe(288);
    const fresh=createFormula(r,r.baseMoldId,{...oven,offsetC:15});
    const old={...fresh,temperature:165};
    expect(formulaForCooking(r,old,fresh).temperature).toBe(180);
    expect(formulaForCooking(r,old,fresh,true).temperature).toBe(165);
    expect(old.temperature).toBe(165);
  });

  it.each([[21,1],[23,2],[29,1],[75,5],[102,1],[103,3],[107,1],[115,1],[125,2],[133,4],
    [201,1],[206,3],[218,1],[236,1],[348,1],[361,1],[362,1],[369,1],[378,1],[380,1]])(
    'lib_%i 备料、转动面团、装饰或摆盘时不显示烤箱温控（步骤 %i）', (n,k)=>{
      expect(recipe(n).steps[k-1].ovenTempBase).toBeUndefined();
    });

  it.each([71,110,126,137,138,183,200,397,433])('lib_%i 详情的基础温度与首次主烤正文一致', n=>{
    const r=recipe(n);
    const first=r.steps.find(s=>[s.timerPreset,...s.additionalTimers??[]].some(t=>t && ['main','stage'].includes(t.role!)))!;
    expect(r.baseTemp).toBe(first.ovenTempBase);
    expect(first.instruction).toContain(r.baseTemp+'℃');
  });

  it('烘烤和填馅分开计时，不能漏算首次烘烤或在摆料时多烤一次', () => {
    for (const [n,expected] of [[111,[1500,900]],[433,[720,480]]] as const) {
      const r=recipe(n);
      const f=createFormula(r,r.baseMoldId,oven);
      expect(f.timers.filter(t=>t.role==='stage').map(t=>t.seconds)).toEqual(expected);
      expect(f.minutes).toBe((expected[0]+expected[1])/60);
    }
    expect(recipe(23).steps[1].timerPreset).toBeUndefined();
    expect(recipe(23).steps[2].timerPreset?.seconds).toBe(2100);
    expect(recipe(433).steps[3].ingredientIds).toEqual(['i7']);
    expect(recipe(433).steps[4].ingredientIds).toEqual(['i8','i9']);
  });

  it.each([225,226])('lib_%i 保留 12–15 分钟，计时到下限只提醒检查', n => {
    const s=recipe(n).steps[4];
    expect(s.instruction).toContain('12-15分钟');
    expect(s.timerPreset?.seconds).toBe(720);
    expect(s.timerPreset?.label).toContain('检查');
  });

  it.each(cases)('lib_%i 第 %i 步，按实际操作排列 %j 秒', (id, step, seconds) => {
    const r=recipe(id);
    const f=createFormula(r,r.baseMoldId,oven);
    const timers=f.timers.filter(t=>t.step===step);
    expect(timers.map(t=>t.seconds)).toEqual(seconds);
    expect(new Set(timers.map(t=>t.id)).size).toBe(timers.length);
    const plan=planTasks(r,f);
    expect(plan.filter(t=>t.step===step && t.source==='计时').map(t=>t.minutes))
      .toEqual(seconds.map(v=>Math.ceil(v/60)));
  });

  it('预热缓慢只延长预热，冷藏排在分段烤制之前，不影响分段识别', () => {
    const r=recipe(1);
    const f=createFormula(r,r.baseMoldId,{...oven,traits:['slow_preheat']});
    expect(f.timers.filter(t=>t.step===4).map(t=>[t.role,t.seconds])).toEqual([['preheat',600],['main',1800]]);
    const cookie=recipe(85);
    expect(hasBakeStages(cookie)).toBe(true);
    const plan=planTasks(cookie,createFormula(cookie,cookie.baseMoldId,oven));
    expect(plan.filter(t=>t.step===4).map(t=>t.kind)).toEqual(['操作','等待','预热','烘烤','烘烤','摆盘']);
  });

  it('绿豆与海带分开浸泡，可同时开始，只计较长一项，关闭并行后按顺序累加', () => {
    const r=recipe(243);
    const timers=planTasks(r,createFormula(r,r.baseMoldId,oven)).filter(t=>t.step===1 && t.source==='计时');
    const p=defaultPlan(0);
    const together=arrangeTasks(timers,p,0);
    expect(together.rows.map(t=>t.offset)).toEqual([0,0]);
    expect(together.minutes).toBe(240);
    expect(arrangeTasks(timers,{...p,parallel:false},0).minutes).toBe(360);
    expect(arrangeTasks(timers,{...p,done:[timers[0].id]},0).minutes).toBe(120);
    expect(arrangeTasks(timers,{...p,minutes:{[timers[1].id]:300}},0).minutes).toBe(300);
  });

  it('蒸好放凉和冷藏须分开，眼前的预热不可受烘烤微调影响', () => {
    const r=recipe(403);
    const tasks=planTasks(r,createFormula(r,r.baseMoldId,oven)).filter(t=>t.step===4);
    expect(tasks.map(t=>t.minutes)).toEqual([undefined,10,undefined,240]);
    expect(tasks[2].label).toMatch(/放凉/);
    expect(hasBakeStages(recipe(351))).toBe(true);
    expect(recipe(351).steps[4].timerPreset?.role).toBe('preheat');
  });

  it('4 至 6 小时、15 至 20 分钟、25 至 30 分钟的下限只作查看状态提醒', () => {
    for (const [n,k] of [[464,1],[467,1],[470,3]]) {
      expect(recipe(n).steps[k-1].timerPreset?.label).toMatch(/检查|查看/);
    }
    expect(recipe(466).steps[0].additionalTimers?.[0].label).toContain('可选');
    expect(recipe(461).steps[0].additionalTimers?.[0].label).toContain('静置');
    expect(recipe(478).steps[2].timerPreset?.label).toContain('每层');
  });

  it('花生糖已剔除生粉生蛋，草莓奶酪碱水球已补齐干酵母发酵与安全小苏打水烫煮', () => {
    expect(recipe(459).heatWarning).toBeUndefined();
    expect(recipe(459).ingredients.some(i => /低筋面粉|鸡蛋/.test(i.name))).toBe(false);
    expect(recipe(430).heatWarning).toBeUndefined();
    expect(recipe(430).ingredients.some(i => i.name.includes('酵母'))).toBe(true);
    expect(recipe(430).steps[2].instruction).toMatch(/小苏打.*烫/);
  });

  it('草莓雪媚娘已消除歧义冷藏时长，蒸熟冰皮并明确冷藏 2 小时定型', () => {
    const r = recipe(179);
    expect(r.reviewNote).toBeUndefined();
    expect(r.steps[0].timerPreset?.seconds).toBe(900);
    expect(r.steps[3].timerPreset?.seconds).toBe(7200);
    expect(planTasks(r,createFormula(r,r.baseMoldId,oven)).some(t=>t.step===4 && t.minutes===120)).toBe(true);
  });

  it('法式柠檬蛋白霜挞与开心果脆皮泡芙在「几点能吃」排程中不再出现重复冷藏或过时待确认项', () => {
    const tart = recipe(135);
    const tartStep2 = planTasks(tart, createFormula(tart, tart.baseMoldId, oven)).filter(t => t.step === 2);
    expect(tartStep2.some(t => t.label.includes('冷藏过夜'))).toBe(false);
    expect(tartStep2.filter(t => t.label.includes('冷藏')).map(t => t.minutes)).toEqual([120]);

    const puff = recipe(381);
    const puffPlan = planTasks(puff, createFormula(puff, puff.baseMoldId, oven));
    const puffStep2 = puffPlan.filter(t => t.step === 2);
    expect(puffStep2.filter(t => t.label.includes('冷藏')).map(t => t.minutes)).toEqual([10]);
    expect(puffPlan.some(t => t.step === 3 && t.label === '泡芙壳放凉')).toBe(true);
  });
});
