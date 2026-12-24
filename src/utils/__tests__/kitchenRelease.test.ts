import { applyMeasurements } from '../../components/FinishDetails';
import { matchOfflinePairings } from '../pairingEngine';
import { OFFLINE_INGREDIENT_PAIRINGS } from '../../data/ingredientPairings';
import { restoreLocalServices } from '../storage';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { StateIllustrationSvg } from '../../components/RecipeIllustration';
import { RECIPES } from '../../data/recipes';
import type { TweakLog, ActiveTimer, TimerPreset } from '../../types/baking';
import { createFormula, finishFormula, matchesRecipe } from '../formula';
import { prepareRecipe, groupIngredients, recipeDurationHint } from '../recipeModel';
import { createDefaultOvenProfile, createInitialState, exportBackupJson, parseBackupJson } from '../storage';
import { getMoldScaleFactor, sugarAtScale, computeCustomMoldFactor } from '../bakingMath';
import { readTimers, tick, adjust, begin, presetText } from '../timers';
import { parseVoiceTranscript } from '../kitchenDevice';
import { stockOptions, emptyPantry, studyStock, validStock, shoppingText } from '../pantry';
import { planTasks, arrangeTasks, defaultPlan, minuteString } from '../mealPlan';

const oven = createDefaultOvenProfile();
const recipe = (id: string) => RECIPES.find(r => r.id === id)!;
const chiffon = recipe('chiffon');
const basque = recipe('basque');
const log: TweakLog = {
  id:'log1', runNo: 1, date: '12-24', statusTag:'完美定版', isPerfect: true,
  moldId: 'round_8', sugarDelta: -5, sugarScale: 1.78, sugarId: 'sugar', actualTemp: 145, actualMins: 47, note: '顺利'
};

describe('配方库的制作约束', () => {
  it('所有步骤的总表无遗漏无重复，挂起和备份使用可定位的食材与计时器 ID', () => {
    expect(RECIPES).toHaveLength(530);
    expect(new Set(RECIPES.map(r => r.id)).size).toEqual(530);
    for (const r of RECIPES) {
      const ids = r.ingredients.map(i => i.id).sort();
      expect(new Set(ids).size, r.id).toBe(ids.length);
      expect(r.ingredients.filter(i => i.isSugar).length, r.id).toBeLessThanOrEqual(1);
      expect(r.ingredients.filter(i => i.isSugar).every(i => i.unit === 'g' || i.unit === '克')).toBe(true);
      const formula = createFormula(r, r.baseMoldId, oven);
      expect(matchesRecipe(formula,r), r.id).toBe(true);
      expect(new Set(formula.timers.map(t => t.id)).size, r.id).toBe(formula.timers.length);
      const edited = createFormula(r, r.baseMoldId, oven, log);
      for (const [index, step] of r.steps.entries()) {
        expect(step.index).toBe(index+1);
        const rows = Object.values(groupIngredients(r, step.index)).flat();
        expect(rows.map(i => i.id).sort(), r.id).toEqual(ids);
        expect(step.ingredientIds.filter(id => !ids.includes(id)), r.id).toEqual([]);
        const presets: TimerPreset[] = [...(step.timerPreset ? [step.timerPreset] : []), ...(step.additionalTimers ?? [])];
        for (const t of presets) {
          const id = step.index + ':' + t.id;
          expect(formula.timers.find(a => a.id === id)?.seconds, r.id).toBe(t.seconds);
          if (t.role !== 'main') expect(edited.timers.find(a => a.id === id)?.seconds, r.id).toBe(t.seconds);
        }
      }
    }
  });
  it('预热、打发、翻面和冷藏都不替换为主烤计时', () => {
    const formula = createFormula(chiffon,'round_8',{ ...oven, traits:['slow_preheat'] },log);
    expect(formula.timers.map(t => t.seconds)).toEqual([900,300,180,47*60,2700]);
    expect(createFormula(recipe('lib_001'),'round_6',oven).timers.find(t => t.step === 2)?.seconds).toBe(300);
    expect(recipe('lib_242').steps[0].timerPreset?.seconds).toBe(14400);
    expect(recipe('lib_317').steps.some(s => s.timerPreset?.seconds === 30)).toBe(true);
    expect(recipe('lib_142').steps[1].additionalTimers?.[0].seconds).toBe(10);
    expect(presetText(90)).toBe('1 分钟 30 秒');
    expect(recipeDurationHint(recipe('tiramisu'))).toContain('至少');
  });
  it('缺失图示只使用文字判据，显式的分蛋键仍有插图', () => {
    function render(svgKey:string) { return renderToStaticMarkup(React.createElement(StateIllustrationSvg,{svgKey})); }
    expect(render('split_egg')).toContain('svg');
    expect(render('unknown')).toBe('');
    const keys = new Set(RECIPES.flatMap(r => r.steps.map(s => s.visual.illustrationKey)));
    for (const key of keys) if (key !== 'split_egg') expect(render(key)).not.toContain('蛋清蛋黄分开');
  });
  it('57 份分段烘烤逐段取时，总时长累加，翻面不会重复套用整段时长', () => {
    const recipes = RECIPES.filter(r=>r.steps.some(s=>[s.timerPreset,...s.additionalTimers??[]].some(t=>t?.role === 'stage')));
    expect(recipes).toHaveLength(57);
    expect(recipes.filter(r=>!['lib_072','lib_111','lib_433'].includes(r.id))).toHaveLength(54);
    expect(createFormula(recipe('lib_072'),'round_6',oven).timers.filter(t=>t.role==='stage').map(t=>t.seconds))
      .toEqual([720,600]);
    for (const r of recipes) {
      const times = createFormula(r,r.baseMoldId,oven).timers.filter(t=>t.role==='stage');
      expect(times.length,r.id).toBeGreaterThanOrEqual(2);
      expect(times.reduce((sum,t)=>sum+t.seconds,0), r.id).toBe(r.baseBakeMinutes! * 60);
    }
    const first = recipe('lib_061');
    const base=createFormula(first,first.baseMoldId,oven);
    const stages=base.timers.filter(t=>t.role==='stage');
    expect(stages.map(t=>t.seconds)).toEqual([600,480]);
    const snapshot = applyMeasurements(base, { ['t:'+stages[1].id]:'510' })!;
    const next=createFormula(first,first.baseMoldId,oven,{...log,snapshot});
    expect(next.minutes).toBe(18.5);
    expect(next.timers.filter(t=>t.role==='stage').map(t=>t.seconds)).toEqual([600,510]);
    const juice = createFormula(chiffon,'round_8',oven).quantities.find(i=>i.unit==='滴');
    expect(juice?.amount).toBe(5);
  });
  it('三份吐司甜品按份数换算，红豆汤不出现空气炸锅', () => {
    for (const id of ['lib_142','lib_300','lib_500']) {
      const r = recipe(id);
      expect(r.portionBased).toBe(true);
      expect(r.ingredients.some(i => i.name === '吐司' && i.unit === '片')).toBe(true);
      expect(r.steps.some(s => s.ingredientIds.includes('toast'))).toBe(true);
    }
    expect(recipe('lib_242').steps.some(s => /空气炸/.test(s.instruction))).toBe(false);
  });
  it('不把复合糖、液体和第二项糖当作主糖', () => {
    const copy = prepareRecipe(recipe('lib_006'));
    expect(copy.ingredients.filter(i => i.isSugar).map(i => i.name)).toEqual(['细砂糖']);
    expect(sugarAtScale(recipe('lib_077'),1)).toBeUndefined();
  });
});
describe('续做、操作和微调', () => {
  const timer: ActiveTimer = { id:'1:x', label:'静置', theme:'rest', remaining:90, total:90, running:true };
  it('恢复后按真实结束时刻计算，暂停、加时、另开和到期正确', () => {
    const saved = begin([],timer,1000);
    const [t] = readTimers(JSON.parse(JSON.stringify(saved)));
    expect(tick(t,20000).remaining).toBe(71);
    const paused = adjust(saved,t.id,'toggle',20000);
    expect(tick(paused[0],91000).remaining).toBe(71);
    const resumed = adjust(paused,t.id,'toggle',101000);
    const added = adjust(resumed,t.id,'add60',104000);
    expect(tick(added[0],105000).remaining).toBe(127);
    expect(tick(added[0],300000)).toMatchObject({ remaining:0,running:false });
    expect(adjust(added,t.id,'delete',105000)).toEqual([]);
    expect(begin(saved,timer,6000)).toHaveLength(1);
    expect(readTimers([null,t,t,{ ...t,id:'bad',endsAt:undefined }])).toHaveLength(1);
  });
  it('明确区分暂停、停止、继续和否定指令', () => {
    for (const [cmd,action] of Object.entries({
      开始计时:'timer',暂停计时:'pauseTimer',继续计时:'resumeTimer',停止计时:'stopTimer',
      关闭计时器:'stopTimer',不要计时:null,别下一步:null,知道了关闭提醒:'dismiss'
    })) expect(parseVoiceTranscript(cmd)).toEqual(action);
  });
  it('超范围的自定义模具不能静默截断', () => {
    expect(computeCustomMoldFactor('round',{diameterCm:40}).error).toBeTruthy();
    expect(computeCustomMoldFactor('round',{}).error).toBeTruthy();
    expect(computeCustomMoldFactor('round',{diameterCm:18}).factor).toBe(1.44);
  });
  it('8 寸减 5g 不会再乘一次倍率，切回 6 寸按比例调整', () => {
    expect(sugarAtScale(chiffon,1.78,log)).toMatchObject({base:80.1,actual:75.1,delta:-5});
    expect(sugarAtScale(chiffon,1,log)?.actual).toBe(42.19);
    expect(sugarAtScale(chiffon,1.78,{...log, sugarScale:undefined})?.actual).toBe(71.2);
    expect(sugarAtScale(chiffon,1.78,null)?.delta).toBe(0);
    const result=finishFormula(chiffon,createFormula(chiffon,'round_8',oven),log,'work');
    expect(result.timers.map(t=>t.seconds)).toEqual([600,300,180,2820,2700]);
    expect(result.quantities.find(q=>q.id==='sugar')?.amount).toBe(75.1);
    expect(result.workId).toBe('work');
  });
  it('备份往返保留库存、已选进度、倒排计划、复刻用量和计时', () => {
    const s = createInitialState();
    const snapshot = createFormula(chiffon,'round_8',oven,log);
    s.oven.ownedMoldIds = [];
    s.pantry = {stock:{'奶油奶酪|g':180},bought:['a']};
    s.plans = {chiffon:{...defaultPlan(Date.now()),done:['plate'],minutes:{plate:5}}};
    s.tweaks.chiffon = {recipeId:'chiffon',activeLogId:'log1',logs:[{...log,snapshot}],status:'finalized'};
    s.session = { recipeId:'chiffon',moldId:'round_8',useMyTweak:true,stepIdx:0,startedAt:'2026-12-24',suspended:true,
      timers:begin([],timer,1000),checkedIngredientIds:['sugar'],snapshot,replay:true,sourceLogId:'log1' };
    const res = parseBackupJson(exportBackupJson(s));
    if (!res.ok) throw Error(res.error);
    expect(res.incomplete).toBe(false);
    expect(res.state.session).toEqual(s.session);
    expect(res.state.oven.ownedMoldIds).toEqual([]);
    expect(res.state.pantry).toEqual(s.pantry);
    expect(res.state.plans).toEqual(s.plans);
    expect(res.state.tweaks.chiffon.logs[0].snapshot).toEqual(snapshot);
  });
});

describe('新增数据的兼容性', () => {
  it('190 对内置食材中，承诺最多两项缺口的组合都符合范围', () => {
    let pairs = 0;
    for (const [n,a] of OFFLINE_INGREDIENT_PAIRINGS.entries()) {
      for (const b of OFFLINE_INGREDIENT_PAIRINGS.slice(n+1)) {
        const match = matchOfflinePairings([a.name,b.name]);
        ++pairs;
        for (const idea of match.result?.ideas ?? []) expect(idea.missingIngredients.length).toBeLessThanOrEqual(2);
      }
    }
    expect(pairs).toBe(190);
  });
  it('分段实测值可独立修改，同时保持原版和主烤时间完整', () => {
    const base = createFormula(chiffon, 'round_8', oven);
    const result = applyMeasurements(base, { 'q:oil':'60.75', ['t:' + base.timers[0].id]:'831' })!;
    const final = finishFormula(chiffon, result, log);
    expect(final.quantities.find(q=>q.id==='oil')?.amount).toBe(60.75);
    expect(final.timers[0].seconds).toBe(831);
    expect(final.timers.find(t=>t.role==='main')?.seconds).toBe(2820);
    expect(base.timers[0].seconds).toBe(600);
    expect(applyMeasurements(base, { 'q:oil':'-20' })).toBeNull();
  });
  it('恢复备份不会用外来服务地址覆盖本机已就绪的配图和对话', () => {
    const incoming = createInitialState();
    const local = { ...incoming.aiConfig, baseUrl:'https://one.invalid', imageBaseUrl:'https://two.invalid', apiKey:'synthetic', imageApiKey:'test-only' };
    incoming.aiConfig = {...incoming.aiConfig,baseUrl:'https://old.invalid',imageBaseUrl:'https://old.invalid'};
    const result = restoreLocalServices(incoming, local);
    expect(result.aiConfig).toEqual(local);
    expect(exportBackupJson(result)).not.toMatch(/synthetic|test-only/);
  });
  it('损坏的计划、库存、配方快照或计时应阻止覆盖', () => {
    const state = createInitialState();
    for (const invalid of [
      {pantry:{stock:{'牛奶|g':-3}}},
      {plans:{chiffon:{target:'no time',minutes:{},done:[]}}},
      {session:{recipeId:'chiffon',moldId:'round_6',stepIdx:0,timers:[{running:true}]}},
      {session:{recipeId:'chiffon',moldId:'round_6',stepIdx:0,snapshot:{}}}
    ]) {
      const res = parseBackupJson(JSON.stringify({...state, ...invalid}));
      expect(!res.ok || res.incomplete).toBe(true);
    }
  });
});

describe('备料与计划', () => {
  it('30 款精选 64 组的用量与实际制作一致，整件采购向上取整', () => {
    let count=0, items=0;
    for (const r of RECIPES.filter(r=>!r.id.startsWith('lib_'))) for (const mid of r.supportedMoldIds) {
      const p = studyStock(r,mid,oven,emptyPantry());
      const f = createFormula(r,mid,oven);
      count++; items+=r.ingredients.length;
      expect(p.scale).toBe(getMoldScaleFactor(r.baseMoldId,mid));
      for (const row of p.rows) {
        const target=f.quantities.filter(q => q.name === row.name && q.unit===row.unit).reduce((v,q)=>v+q.amount,0);
        expect(row.need).toBeCloseTo(target,2);
        if (row.count) expect(row.min).toBeGreaterThanOrEqual(row.exact);
      }
      expect(p.ready).toBe(false);
    }
    expect([count,items]).toEqual([64,352]);
  });
  it('空白是未盘点，0 是缺货，跨单位不共用，采购量按目标模具计算', () => {
    const p={ stock:{'奶油奶酪|g':180,'细砂糖|g':65,'全蛋液|个':2,'动物淡奶油|g':100,'玉米淀粉|g':12},bought:[] };
    const six=studyStock(basque,'round_6',oven,p);
    expect(six.gaps.map(i=>i.missing)).toEqual([70,50]);
    expect(stockOptions(basque,oven,p).find(i=>i.ready)?.mid).toBe('round_4');
    expect(shoppingText('巴斯克','6寸',six)).toContain('奶油奶酪 70g');
    const sparse=studyStock(basque,'round_6',oven,{stock:{'奶油奶酪|ml':220,'细砂糖|g':0},bought:[]});
    expect(sparse.unknown).toHaveLength(4);
    expect(sparse.gaps[0].missing).toBe(65);
    for(const v of ['-1','1a','1e3','NaN','100000','0.012']) expect(validStock(v,false)).toBe(false);
    expect(validStock('2.5',true)).toBe(false);
  });
  it('跨夜倒推，已完成的 8 分钟不再加入重排', () => {
    const r=recipe('tiramisu');
    const tasks=planTasks(r,createFormula(r,r.baseMoldId,oven));
    const now=new Date('2026-12-24T21:00').getTime();
    const plan={ ...defaultPlan(now),target:'2026-12-25T01:00' };
    const full=arrangeTasks(tasks,plan,now);
    expect(full.minutes).toBe(265);
    expect(full.late).toBe(true);
    expect(minuteString(new Date(full.start!))).toBe('2026-12-24T20:35');
    const rest=arrangeTasks(tasks,{...plan,done:[tasks[0].id]},now);
    expect(minuteString(new Date(rest.earliest!))).toBe('2026-12-25T01:17');
  });
  it('缺少放凉时间禁止给出确定开工点，确认后并行预热不会重复计时', () => {
    const now=Date.now();
    const tasks=planTasks(basque,createFormula(basque,'round_6',oven));
    const plan=defaultPlan(now);
    expect(arrangeTasks(tasks,plan,now).start).toBeUndefined();
    plan.minutes['wait:4']=30;
    expect(arrangeTasks(tasks,plan,now).minutes).toBe(313);
    expect(arrangeTasks(tasks,{...plan,parallel:false},now).minutes).toBe(323);
  });
});
