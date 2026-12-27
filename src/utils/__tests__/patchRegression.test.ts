import { createFormula } from '../formula';
import { needsRecipeReview, recipeHistory, RECIPE_REVISION } from '../recipeHistory';
import { describe, expect, it, vi } from 'vitest';
import { getRecipeById } from '../../data/recipes';
import { createDefaultAiConfig, createInitialState, exportBackupJson, parseBackupJson, mergeAiConfigWithDefaults, restoreLocalServices, usableAiConfig } from '../storage';

const parse = (value: unknown) => {
  const result = parseBackupJson(JSON.stringify(value));
  if (!result.ok) throw new Error(result.error);
  return result;
};

describe('公开构建与恢复保护', () => {
  it('任何环境均不把本机凭据写入客户端默认值', () => {
    try {
      vi.stubEnv('VITE_BAKELITE_ZHIPU_KEY', 'synthetic-chat');
      vi.stubEnv('VITE_BAKELITE_IMAGE_BASE_URL', 'https://image.invalid');
      vi.stubEnv('VITE_BAKELITE_IMAGE_KEY', 'synthetic-image');
      expect(createDefaultAiConfig()).toMatchObject({apiKey:'', imageApiKey:''});
    } finally { vi.unstubAllEnvs(); }
  });

  it.each(['works','customRecipes','tweaks'])('v4 的 %s 必须显式存在且类型正确', field => {
    const backup = JSON.parse(exportBackupJson(createInitialState()));
    expect(parse(backup).incomplete).toBe(false);
    for (const bad of [undefined, null, 0, field === 'tweaks' ? [] : {}]) {
      backup.data[field] = bad;
      expect(parse(backup).incomplete).toBe(true);
    }
    delete backup.data[field];
    delete backup.data.version;
    expect(parse(backup).incomplete).toBe(true);
    backup.data.version = 3;
    expect(parse(backup).incomplete).toBe(true);
  });

  it.each([3,4])('v%i 无快照蓝莓进度不把鸡蛋、冷开水转为淡奶油和柠檬汁', version => {
    const input = { ...createInitialState(), version, session: {
      recipeId:'lib_037', moldId:'round_6', checkedIngredientIds:['i1','i4','i6','i8'],
      stepIdx:0, suspended:false, startedAt:'2026-12-23', useMyTweak:false
    }};
    const result = parse(input);
    expect(result.incomplete).toBe(false);
    expect(result.state.session?.checkedIngredientIds).toEqual(['i1','i4']);
    const again = parse(JSON.parse(exportBackupJson(result.state)));
    expect(again.incomplete).toBe(false);
    expect(again.state.session).toEqual(result.state.session);
  });
});

it.each([['lib_020',1],['lib_105',3],['lib_265',1],['lib_328',3]] as const)(
  '%s 第 %i 步保留判断标准，不显示翻拌图', (id, step) => {
    const visual = getRecipeById(id)!.steps[step - 1].visual;
    expect(visual.cue).toBeTruthy();
    expect(visual.illustrationKey).toBe('text');
  });

it('升级后两项旧密钥分别暂停，确认与清除互不影响，导入只保留本机确认状态', () => {
  const saved = mergeAiConfigWithDefaults({apiKey:'synthetic-chat', imageApiKey:'synthetic-image',
    imageBaseUrl:'https://example.invalid/image'});
  expect(usableAiConfig(saved)).toMatchObject({apiKey:'', imageApiKey:''});
  const local = mergeAiConfigWithDefaults({...saved, chatKeyConfirmed:true});
  expect(usableAiConfig(local)).toMatchObject({apiKey:'synthetic-chat',imageApiKey:''});
  const incoming = createInitialState();
  incoming.aiConfig = {...saved, imageKeyConfirmed:true};
  const restored = restoreLocalServices(incoming, local);
  expect(restored.aiConfig).toEqual(local);
  expect(exportBackupJson(restored)).not.toMatch(/synthetic-|KeyConfirmed/);
  const cleared = mergeAiConfigWithDefaults({...local, imageApiKey:''});
  expect(usableAiConfig(cleared)).toMatchObject({apiKey:'synthetic-chat', imageApiKey:''});
  expect(cleared.imageApiKey).toBe('');
});

function preview() {
  const state = createInitialState();
  const old = recipeHistory('lib_037')!;
  const snapshot = { scale:1, moldName:'六寸', sugarDelta:0,
    quantities:old.ingredients.map(([id,name,unit]) => ({id,name,unit,amount:1})),
    timers:old.previewTimers!.map(id => ({id,step:Number(id.split(':')[0]),theme:'rest' as const,
      role:'step' as const, seconds:60,label:'原有计时'})) };
  const session = {recipeId:'lib_037', moldId:'round_6', stepIdx:4, checkedIngredientIds:['i1','i3','i6','i7','i8'],
    suspended:true, startedAt:'2026-12-23', useMyTweak:false, snapshot,
    timers:[{id:'old',label:'保留计时',running:false,remaining:20,total:60,theme:'rest' as const}]};
  return {...state,session};
}

it('旧版快照先核对，确认后重启只使用新版，旧快照和计时独立保留', () => {
  const value = preview();
  const restored = parse(value);
  expect(restored.incomplete).toBe(false);
  const active = restored.state.session!;
  expect(needsRecipeReview(active)).toBe(true);
  expect(active.checkedIngredientIds).toEqual(['i1','i7']);
  expect(active.legacyProgress).toMatchObject({stepIdx:4,revision:'2.0.0-rc',
    checkedIngredientIds:value.session.checkedIngredientIds,snapshot:value.session.snapshot});
  expect(active.stepIdx).toBe(3);
  active.recipeRevision = RECIPE_REVISION;
  active.snapshot = createFormula(getRecipeById(active.recipeId)!, active.moldId, value.oven);
  active.checkedIngredientIds.push('i6');
  active.stepIdx = 1;
  const again = parse(JSON.parse(exportBackupJson(restored.state)));
  expect(again.incomplete).toBe(false);
  expect(needsRecipeReview(again.state.session!)).toBe(false);
  expect(again.state.session!.checkedIngredientIds).toEqual(['i1','i7','i6']);
  expect(again.state.session!.legacyProgress?.snapshot).toEqual(value.session.snapshot);
  expect(again.state.session!.timers).toEqual(value.session.timers);
});

it('拒绝错误的历史签名、错步计时、缺项、重复和未知勾选', () => {
  for (const damage of [
    (v:ReturnType<typeof preview>) => { v.session.snapshot.quantities[0].name = '错误'; },
    (v:ReturnType<typeof preview>) => { v.session.snapshot.quantities[0].unit = '错误'; },
    (v:ReturnType<typeof preview>) => { v.session.snapshot.quantities.pop(); },
    (v:ReturnType<typeof preview>) => { v.session.snapshot.timers[0].step += 1; },
    (v:ReturnType<typeof preview>) => { v.session.snapshot.timers[0].id = 'unknown'; },
    (v:ReturnType<typeof preview>) => { v.session.snapshot.timers.pop(); },
    (v:ReturnType<typeof preview>) => { v.session.checkedIngredientIds.push('unknown'); },
    (v:ReturnType<typeof preview>) => { v.session.checkedIngredientIds.push('i6'); },
    (v:ReturnType<typeof preview>) => { v.session.stepIdx = 99; }
  ]) {
    const value = preview();
    damage(value);
    expect(parse(value).incomplete).toBe(true);
  }
});

it('正常新版勾选不经过旧版迁移', () => {
  const input = preview();
  const value = {...input,session:{...input.session,stepIdx:1,checkedIngredientIds:['i6','i8'],
    snapshot:createFormula(getRecipeById('lib_037')!,'round_6',input.oven)}};
  const result = parse(value);
  expect(result.incomplete).toBe(false);
  expect(result.state.session?.checkedIngredientIds).toEqual(['i6','i8']);
  expect(needsRecipeReview(result.state.session!)).toBe(false);
});
