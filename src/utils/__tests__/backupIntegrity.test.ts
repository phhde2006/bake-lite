import { describe, expect, it } from 'vitest';
import { getRecipeById } from '../../data/recipes';
import { createFormula } from '../formula';
import { createInitialState, exportBackupJson, parseBackupJson, restoreLocalServices } from '../storage';

const recipe = getRecipeById('chiffon')!;
const check = (value: unknown) => {
  const parsed = parseBackupJson(JSON.stringify(value));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed;
};
const session = { recipeId:'chiffon', moldId:'round_6', stepIdx:0, checkedIngredientIds:['sugar'],
  suspended:true, startedAt:'2026-12-24', useMyTweak:false };

describe('备份数据关联检查', () => {
  it('旧配方没写单位仍可读取，数量不自动标成克，提示长期保留', () => {
    const source = {version:3,oven:{},customRecipes:[{id:'old',name:'合成旧方',ingredients:[{id:'m',name:'牛奶',amount:60}],
      steps:[{instruction:'混合',ingredientIds:['m']}]}]};
    const parsed=check(source);
    expect(parsed.incomplete).toBe(false);
    for(const result of [parsed,check(JSON.parse(exportBackupJson(parsed.state)))]) {
      expect(result.state.customRecipes[0].ingredients[0]).toMatchObject({amount:60,unit:'单位待核对'});
      expect(result.state.customRecipes[0].reviewNote).toMatch(/牛奶.*单位/);
    }
  });

  it('拒绝会被页面当成正常用量、建议烤温或计时使用的损坏字段', () => {
    const base = {id:'custom',name:'合成',ingredients:[{id:'m',name:'牛奶',amount:60,unit:'ml'}],
      steps:[{instruction:'操作',ingredientIds:['m']}]};
    for (const changes of [{baseTemp:{value:180}},{baseBakeMinutes:'5分钟'},
      {steps:[{...base.steps[0],ovenTempBase:'180℃'}]},
      {steps:[{...base.steps[0],timerPreset:{id:'a',seconds:1.3}}]},
      {ingredients:[{...base.ingredients[0],unit:''}]}]) {
      const result=check({version:4,oven:{},customRecipes:[{...base,...changes}]});
      expect(result.incomplete,JSON.stringify(changes)).toBe(true);
    }
  });

  it('独立备份内不接受仅在某个设备上有效的封面存储引用', () => {
    const custom = {...recipe,id:'qa_cover',coverImage:'idb-media://cover:qa_cover'};
    expect(check({oven:{},customRecipes:[custom]}).incomplete).toBe(true);
  });
  it.each([1,2,3])('版本 %i 的无快照制作进度和旧应用名仍可恢复', version => {
    const parsed = check({ app:version === 3 ? '甜圈圈' : '轻焙', schemaVersion:version,
      data:{ version, oven:{}, session, customRecipes:[], works:[] } });
    expect(parsed.incomplete).toBe(false);
    expect(parsed.state.session).toMatchObject(session);
  });
  it.each(['少一项食材','换单位','换名称','计时步骤越界','同一时钟错放步骤','非整数计时'])('%s 时不采用损坏快照，保护原始进度与微调', kind => {
    const state = createInitialState();
    const snapshot = createFormula(recipe, 'round_6', state.oven);
    if (kind === '少一项食材') snapshot.quantities.pop();
    if (kind === '换单位') snapshot.quantities[0].unit = '错误单位';
    if (kind === '换名称') snapshot.quantities[0].name = '错误名称';
    if (kind === '计时步骤越界') snapshot.timers[0].step = 999;
    if (kind === '同一时钟错放步骤') snapshot.timers[0].step = 2;
    if (kind === '非整数计时') snapshot.timers[0].seconds = 3.7;
    const parsed = check({ ...state, session:{ ...session, snapshot }, tweaks:{ chiffon:{
      logs:[{ id:'log', statusTag:'完美定版',snapshot }] } } });
    expect(parsed.incomplete).toBe(true);
    expect(parsed.state.session?.snapshot).toBeUndefined();
    expect(parsed.state.tweaks.chiffon.logs[0].snapshot).toBeUndefined();
    expect(parsed.state.session?.checkedIngredientIds).toEqual(['sugar']);
  });

  it('入库前识别制作勾选和自建步骤的引用丢失、同名 ID、计时丢失', () => {
    const bad = { ...session, checkedIngredientIds:['sugar','unknown'] };
    expect(check({ oven:{}, session:bad }).incomplete).toBe(true);
    const input = { id:'x', name:'合成配方', ingredients:[{id:'milk', name:'牛奶', unit:'ml', amount:50}] };
    for (const fields of [
      {ingredientIds:['unknown']}, {ingredientIds:['milk','milk']}, {timerPreset:{seconds:0}},
      {additionalTimers:[{ seconds:15 },null]},
      {timerPreset:{id:'x',seconds:12},additionalTimers:[{id:'x',seconds:30}]}
    ]) {
      const customRecipes = [{...input,steps:[{instruction:'混合',...fields}]}];
      expect(check({ oven:{}, customRecipes }).incomplete, JSON.stringify(fields)).toBe(true);
    }
    const dup = { ...input, ingredients:[...input.ingredients, ...input.ingredients], steps:[{instruction:'混合'}] };
    expect(check({ oven:{}, customRecipes:[dup] }).incomplete).toBe(true);
  });

  it('计时增量与实测零用量仍合法，未给引用的旧自建配方不强行指定步骤', () => {
    const state = createInitialState();
    const snapshot = createFormula(recipe,'round_6',state.oven);
    snapshot.quantities[0].amount = 0;
    snapshot.timers[0].seconds = 831;
    const customRecipes = [{id:'old',name:'旧配方',ingredients:[{id:'i',name:'牛奶',amount:100,unit:'ml'}],
      steps:[{instruction:'原步骤'}]}];
    const res = check({ ...state, session:{ ...session, snapshot }, customRecipes });
    expect(res.incomplete).toBe(false);
    expect(res.state.session?.snapshot).toEqual(snapshot);
    expect(res.state.customRecipes[0].steps[0].ingredientIds).toEqual([]);
  });

  it('含凭据或查询串的服务地址不写入备份，普通路径完整保留', () => {
    const state = createInitialState();
    state.aiConfig.baseUrl = 'https://user:synthetic-pass@example.invalid/v1';
    state.aiConfig.imageBaseUrl = 'https://images.invalid/v2?key=synthetic-query#synthetic-fragment';
    expect(exportBackupJson(state)).not.toMatch(/synthetic-/);
    state.aiConfig.baseUrl = 'https://example.invalid/compatible/v1';
    expect(JSON.parse(exportBackupJson(state)).data.aiConfig.baseUrl).toBe(state.aiConfig.baseUrl);
  });

  it('导入外部配置不会随本机密钥开启联网搜索', () => {
    const state = createInitialState();
    const current = { ...state.aiConfig, apiKey:'synthetic', enableWebSearch:false };
    state.aiConfig.enableWebSearch = true;
    expect(restoreLocalServices(state,current).aiConfig).toEqual(current);
  });

  it('v1.8.1 覆盖升级：兼容已删自建配方的孤儿微调、AI 搭菜重名配料 ID 与已优化内置配方会话，不锁死只读', () => {
    const legacyV3 = {
      app: '甜帮帮',
      schemaVersion: 3,
      data: {
        version: 3,
        oven: { name: '老烤箱', offsetC: 10 },
        customRecipes: [
          {
            id: 'pair_legacy_1',
            name: '旧版香锅',
            category: '家常料理',
            recipeKind: 'culinary',
            ingredients: [
              { id: 'ing_1', name: '土豆', amount: 200, unit: '克' },
              { id: 'ing_1', name: '莲藕', amount: 150, unit: '克' }
            ],
            steps: [{ instruction: '翻炒均匀', ingredientIds: ['ing_1', 'ing_1'] }]
          }
        ],
        tweaks: {
          chiffon: {
            recipeId: 'chiffon',
            status: 'finalized',
            activeLogId: 'l1',
            logs: [{ id: 'l1', date: '12-20', runNo: 1, statusTag: '完美定版', isPerfect: true, moldId: 'round_6', sugarDelta: -5, note: '正好' }]
          },
          deleted_custom_v181: {
            recipeId: 'deleted_custom_v181',
            status: 'tuning',
            activeLogId: 'old_l1',
            logs: [{ id: 'old_l1', date: '12-19', runNo: 1, statusTag: '略甜', isPerfect: false, moldId: 'round_6', sugarDelta: 0, note: '历史孤儿' }]
          }
        },
        session: {
          recipeId: 'lib_037',
          moldId: 'round_6',
          stepIdx: 4, // v1.8.1 时 lib_037 有 5 步，优化后为 4 步
          useMyTweak: false,
          suspended: true,
          startedAt: '2026-12-20',
          checkedIngredientIds: ['i1', 'i3'] // i3 低筋面粉已在 v2.0.0 中移除
        },
        works: []
      }
    };
    const parsed = check(legacyV3);
    expect(parsed.incomplete).toBe(false);
    expect(parsed.state.tweaks.chiffon?.logs).toHaveLength(1);
    expect(parsed.state.tweaks.deleted_custom_v181).toBeUndefined();
    expect(parsed.state.customRecipes[0].ingredients.map(i => i.id)).toEqual(['ing_1', 'ing_1_2']);
    expect(parsed.state.customRecipes[0].steps[0].ingredientIds).toEqual(['ing_1']);
    expect(parsed.state.session?.stepIdx).toBe(3);
    expect(parsed.state.session?.checkedIngredientIds).toEqual(['i1']);

    // 同样的异常如果出现在当前 Schema v4 备份中仍应严格拦截，防止掩盖新版本损坏
    const corruptV4 = check({
      ...legacyV3.data,
      version: 4,
      session: null
    });
    expect(corruptV4.incomplete).toBe(true);
  });

  it('v1.8.1 覆盖升级：兼容删除自建配方或自建模具后残留的悬空挂起会话，Schema v4 仍严格拦截', () => {
    const deletedRecipeV3 = check({
      app: '甜帮帮',
      schemaVersion: 3,
      data: {
        version: 3,
        oven: { name: '老烤箱', offsetC: 0 },
        customRecipes: [],
        tweaks: {},
        works: [],
        session: {
          recipeId: 'deleted_ai_recipe_v181',
          moldId: 'round_6',
          stepIdx: 1,
          useMyTweak: false,
          suspended: true,
          startedAt: '2026-12-20',
          checkedIngredientIds: ['ing_1']
        }
      }
    });
    expect(deletedRecipeV3.incomplete).toBe(false);
    expect(deletedRecipeV3.state.session).toBeNull();

    const deletedMoldV3 = check({
      app: '甜帮帮',
      schemaVersion: 3,
      data: {
        version: 3,
        oven: { name: '老烤箱', offsetC: 0, customMolds: [] },
        customRecipes: [],
        tweaks: {},
        works: [],
        session: {
          recipeId: 'chiffon',
          moldId: 'custom_mold_deleted_123',
          stepIdx: 2,
          useMyTweak: false,
          suspended: true,
          startedAt: '2026-12-20',
          checkedIngredientIds: ['sugar']
        }
      }
    });
    expect(deletedMoldV3.incomplete).toBe(false);
    expect(deletedMoldV3.state.session).toBeNull();

    // Schema v4 出现悬空 session 时必须继续严格拦截
    const corruptSessionV4 = check({
      version: 4,
      oven: { name: '新烤箱', offsetC: 0 },
      customRecipes: [],
      tweaks: {},
      works: [],
      session: {
        recipeId: 'deleted_ai_recipe_v4',
        moldId: 'round_6',
        stepIdx: 0,
        useMyTweak: false,
        suspended: true,
        startedAt: '2026-12-25',
        checkedIngredientIds: []
      }
    });
    expect(corruptSessionV4.incomplete).toBe(true);
  });
});
