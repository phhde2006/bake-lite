import { describe, expect, it } from 'vitest';
import { normalizeAndAuditAiRecipe } from '../aiRecipeService';
import { normalizeCulinaryAiRecipe } from '../aiPairingService';
import { matchOfflinePairings } from '../pairingEngine';
import { groupIngredients } from '../recipeModel';
import { createDefaultOvenProfile, createInitialState, exportBackupJson, parseBackupJson } from '../storage';
import { calculateRecommendedBakeParams, scaleIngredient } from '../bakingMath';
import { createFormula } from '../formula';

const idea = matchOfflinePairings(['鸡蛋']).result!.ideas[0];
const ingredients = [
  {id:'dry',name:'测试粉',amount:100,unit:'g'},
  {id:'wet',name:'测试液',amount:50,unit:'ml'}
];
const steps = [{instruction:'混合',ingredientIds:['dry']},{instruction:'加热',ingredientIds:['wet']}];
const oven = {...createDefaultOvenProfile(), autoCalibrate:true, offsetC:15};

describe.each([
  ['烘焙', (raw: Record<string, unknown>) => normalizeAndAuditAiRecipe(raw, '合成测试').recipe],
  ['搭一搭', (raw: Record<string, unknown>) => normalizeCulinaryAiRecipe(raw, idea)]
] as const)('%s AI 配方完整性', (_name, normalize) => {
  it('原方只有半个或八分之一克，按原份数显示时不得擅自进位', () => {
    const r=normalize({ingredients:[{...ingredients[0],amount:0.5,unit:'个'},
      {...ingredients[1],amount:0.125,unit:'g'}],steps});
    expect(createFormula(r,r.baseMoldId,oven).quantities.map(i=>i.amount)).toEqual([0.5,0.125]);
    expect(scaleIngredient(r.ingredients[0],0.5).display).toBe('0.25个');
    expect(scaleIngredient(r.ingredients[0],2).display).toBe('1个');
  });

  it('过长的烘烤步骤或缺少结尾的教程不能静默截断后保存', () => {
    expect(()=>normalize({ingredients,steps:Array.from({length:101},()=>steps[0])})).toThrow(/过长|过多/);
    expect(()=>normalize({ingredients,steps:[steps[0],{instruction:'加'.repeat(3010)+'最后确认熟透'}]})).toThrow(/过长/);
  });

  it('模糊的热源不自动套用烤箱温差，也不列为免烤箱', () => {
    const r=normalize({ingredients,steps,tools:['烤箱','空气炸锅'],baseTemp:180,baseBakeMinutes:15});
    expect(r.reviewNote).toContain('热源');
    expect(r.noOven).toBe(false);
    expect(calculateRecommendedBakeParams(r,oven)).toBeNull();
  });

  it.each([{}, {baseTemp:320,baseBakeMinutes:20}, {baseTemp:170}, {baseTemp:170,baseBakeMinutes:-3},
    {baseTemp:170,baseBakeMinutes:10000}, {baseTemp:true,baseBakeMinutes:'20'}])(
    '不把缺失或越界的烘烤参数换成默认值 %j', raw => {
      const r = normalize({ingredients,steps,noOven:false,...raw});
      expect(r.reviewNote).toMatch(/温度|时长/);
      expect(calculateRecommendedBakeParams(r,oven)).toBeNull();
      expect(createFormula(r, r.baseMoldId, oven)).toMatchObject({temperature:undefined,minutes:undefined});
    });

  it('合法参数保持原值，针对烤箱应用个人实测偏差', () => {
    const r = normalize({ingredients,steps,noOven:false,tools:['烤箱'],baseTemp:170,baseBakeMinutes:24});
    expect(r.baseTemp).toBe(170);
    expect(calculateRecommendedBakeParams(r,oven)).toMatchObject({recommendedTemp:155,recommendedMins:24});
  });

  it('明确使用空气炸锅时不套用烤箱偏差，备份往返保持热源', () => {
    const r = normalize({ingredients,steps,tools:['空气炸锅','厨房秤'],noOven:true,baseTemp:180,baseBakeMinutes:15});
    const parsed = parseBackupJson(exportBackupJson({...createInitialState(), customRecipes:[r]}));
    if (!parsed.ok) throw new Error(parsed.error);
    for (const current of [r,parsed.state.customRecipes[0]]) {
      expect(current.heatSource).toBe('airFryer');
      expect(calculateRecommendedBakeParams(current,oven)).toMatchObject({recommendedTemp:180,recommendedMins:15,source:'base'});
    }
  });

  it('免烤做法不显示孤立的烤箱温度，仍保留明确给出的计时', () => {
    const r = normalize({ingredients,noOven:true,tools:['蒸锅'],steps:[steps[0],{...steps[1],ovenTempBase:150,timerMinutes:5}]});
    expect(r.steps[1].ovenTempBase).toBeUndefined();
    expect(r.steps[1].timerPreset?.seconds).toBe(300);
  });

  it.each([{amount:true},{amount:[20]},{amount:0},{amount:' '},{amount:'12g'},{unit:''},{unit:null}])(
    '不猜测用量、单位或静默跳过单个错误原料 %j', bad => {
      const malformed = {id:'bad',name:'第三项',amount:1,unit:'份',...bad};
      expect(()=>normalize({ingredients:[...ingredients,malformed],steps})).toThrow(/配料|单位|用量/);
    });

  it('题外字段不参与数值转换，明确的数字字符串和小数分钟保留', () => {
    const r = normalize({ingredients,steps:[{...steps[0],timerMinutes:true},{...steps[1],timerMinutes:'0.5'}]});
    expect(r.steps[0].timerPreset).toBeUndefined();
    expect(r.steps[1].timerPreset?.seconds).toBe(30);
  });

  it('空步骤过滤后重新编号。明确引用优先，其余只接受仍存在的原始步骤号', () => {
    const r = normalize({ingredients:[{...ingredients[0],stepIndex:1},{...ingredients[1],stepIndex:3},
      {id:'missing',name:'被过滤',amount:1,unit:'份',stepIndex:2},
      {id:'extra',name:'越界',amount:1,unit:'份',stepIndex:90}],
      steps:[{instruction:'预备'},null,{instruction:'混合',ingredientIds:['dry','unknown']}]});
    expect(r.steps.map(s=>s.index)).toEqual([1,2]);
    expect(r.steps.map(s=>s.ingredientIds)).toEqual([[],['dry','wet']]);
    expect(r.ingredients.map(i=>i.stepIndex)).toEqual([2,2,0,0]);
    expect(r.reviewNote).toContain('被过滤');
    expect(r.reviewNote).toContain('越界');
  });

  it('不把缺少步骤说明的配料绑到第一步，重载后仍列在总表待核对区', () => {
    const result = normalize({ingredients,steps:[steps[0],{instruction:'继续'}]});
    const parsed = parseBackupJson(exportBackupJson({ ...createInitialState(),customRecipes:[result] }));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.incomplete).toBe(false);
    for (const r of [result,parsed.state.customRecipes[0]]) {
      expect(r.steps[0].ingredientIds).toEqual(['dry']);
      expect(groupIngredients(r,1).unspecified.map(i=>i.name)).toEqual(['测试液']);
      expect(r.ingredients[1].stepIndex).toBe(0);
    }
  });

  it('重复的外部编号按原始步骤提示区分，无法消歧时留下核对项', () => {
    const dup = ingredients.map((i,index)=>({...i,id:'same',stepIndex:index+1}));
    const rawSteps = steps.map(s=>({...s,ingredientIds:['same']}));
    const r = normalize({ingredients:dup,steps:rawSteps});
    expect(r.steps.map(s=>s.ingredientIds)).toEqual(r.ingredients.map(i=>[i.id]));
    const ambiguous = normalize({ingredients:ingredients.map(i=>({...i,id:'same'})),steps:rawSteps});
    expect(groupIngredients(ambiguous,1).unspecified).toHaveLength(2);
  });
});

it('按空气炸锅条件生成家常料理时，即便模型省略工具仍沿用已选设备', () => {
  const r=normalizeCulinaryAiRecipe({ingredients,steps,baseTemp:180,baseBakeMinutes:15},
    {...idea,cooker:'airfryer',cookerLabel:'空气炸锅'});
  expect(r.heatSource).toBe('airFryer');
  expect(calculateRecommendedBakeParams(r,oven)?.recommendedTemp).toBe(180);
});
