/**
 * 只对受信任的本地旧源码副本执行。用旧版实际函数生成合成数据，不连接任何用户数据库。
 * node scripts/legacy_formulas.mjs <含 src/ 的旧源码根目录>
 */
import assert from 'node:assert/strict';
import { realpath } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const current = await realpath(fileURLToPath(new URL('..', import.meta.url)));
if (process.argv.length !== 3) throw new Error('请提供受信任的旧源码根目录');
const previous = await realpath(process.argv[2]);
assert.notEqual(previous, current, '需要独立的旧版副本，不能用当前版本自己验证自己');

async function modules(root) {
  // 只用 Vite 转换本地 TypeScript。关闭项目配置、环境文件、文件监听和网络监听。
  const server = await createServer({
    root, configFile:false, envFile:false, envDir:false, envPrefix:'BAKELITE_QA_UNUSED_',
    publicDir:false, server:{middlewareMode:true, hmr:false, watch:null},
    optimizeDeps:{noDiscovery:true,include:[]}, logLevel:'error'
  });
  try {
    const data = await server.ssrLoadModule('/src/data/recipes.ts');
    const formula = existsSync(join(root,'src/utils/formula.ts'))
      ? await server.ssrLoadModule('/src/utils/formula.ts') : null;
    const storage = await server.ssrLoadModule('/src/utils/storage.ts');
    return { data,formula,storage };
  } finally {
    await server.close();
  }
}

const old = await modules(previous);
const latest = await modules(current);
const plain = v => JSON.parse(JSON.stringify(v));
const seen = new Set();
let count = 0, active = 0, retired = 0, added = 0, reviews = 0;
for (const recipe of old.data.RECIPES) {
  const id = recipe.id;
  assert(!seen.has(id), id);
  seen.add(id);
  const now = latest.data.getRecipeById(id);
  assert(now, '缺少历史配方 ' + id);
  const molds = new Set([recipe.baseMoldId, ...(recipe.supportedMoldIds ?? [])]);
  for (const moldId of molds) {
    const label = id + ' / ' + moldId;
    const state = old.storage.createInitialState();
    Object.assign(state.oven,{offsetC:15,calibrated:true,traits:['slow_preheat']});
    assert(!state.aiConfig.apiKey && !state.aiConfig.imageApiKey, '基线应为空配置');
    const safe = recipe.ingredients.filter(i=>now.ingredients.some(n=>n.id===i.id && n.unit===i.unit &&
      (n.name===i.name || (id==='lib_037' && i.name==='消化饼' && n.name==='消化饼干')))).map(i=>i.id);
    if (!old.formula) {
      assert.equal(state.version,3,label + ' 无快照基线必须是 v3');
      state.session = {recipeId:id,moldId,stepIdx:recipe.steps.length-1,checkedIngredientIds:recipe.ingredients.map(i=>i.id),
        useMyTweak:false, suspended:true, startedAt:'2026-12-20T10:00:00Z'};
      const backup = old.storage.exportBackupJson(state);
      const before = old.storage.parseBackupJson(backup);
      const after = latest.storage.parseBackupJson(backup);
      assert(before.ok && !before.incomplete && after.ok && !after.incomplete,label + ' 无快照旧进度应可恢复');
      const restored = after.state.session;
      assert.deepEqual(restored.checkedIngredientIds,safe,label + ' 勾选对应食材变更');
      assert.equal(restored.stepIdx,Math.min(recipe.steps.length,now.steps.length)-1,label + ' 步骤越界');
      const changed = safe.length !== recipe.ingredients.length || recipe.ingredients.length !== now.ingredients.length ||
        recipe.steps.length !== now.steps.length;
      if (changed) {
        assert.equal(restored.recipeRevision,'1.8.1',label + ' 旧进度需核对');
        assert.deepEqual(restored.legacyProgress.checkedIngredientIds,state.session.checkedIngredientIds,label + ' 原始勾选丢失');
        assert.equal(restored.legacyProgress.stepIdx,state.session.stepIdx,label + ' 原始步骤丢失');
        reviews++;
      }
      const again = latest.storage.parseBackupJson(latest.storage.exportBackupJson(after.state));
      assert(again.ok && !again.incomplete,label + ' 旧进度再次恢复失败');
      assert.deepEqual(plain(again.state.session),plain(restored),label + ' 无快照旧进度往返不一致');
      count++;
      continue;
    }
    const snapshot = old.formula.createFormula(recipe,moldId,state.oven);
    const timers = snapshot.timers.map((t,i) => ({
      id:t.id, label:t.label, theme:t.theme, total:t.seconds, remaining:Math.min(30,t.seconds),
      running:i % 2 === 0, endsAt:i % 2 === 0 ? 1800000000000 + i * 1000 : undefined
    }));
    state.session = {
      recipeId:id,moldId,stepIdx:recipe.steps.length - 1,checkedIngredientIds:recipe.ingredients.map(i=>i.id),
      useMyTweak:false,replay:false,suspended:true,startedAt:'2026-12-24T12:00:00Z',snapshot,timers
    };
    state.tweaks[id] = {recipeId:id,activeLogId:'qa',status:'finalized',logs:[
      {id:'qa',date:'2026-12-24',runNo:1,statusTag:'完美定版',isPerfect:true,moldId,
        sugarDelta:0,snapshot,note:'历史合成样本'}
    ]};
    const backup = old.storage.exportBackupJson(state);
    const before = old.storage.parseBackupJson(backup);
    assert(before.ok && !before.incomplete, label + ' 基线无法回读');
    const parsed = latest.storage.parseBackupJson(backup);
    assert(parsed.ok && !parsed.incomplete, label + ' 历史备份被拒绝');
    const restored = parsed.state.session;
    // 旧读入器也把没写角色的计时补成 step。分别验证原始字段与旧读入结果。
    const expected = plain({...snapshot,timers:snapshot.timers.map(t=>({role:'step', ...t}))});
    const needsReview = recipe.steps.length !== now.steps.length ||
      recipe.ingredients.length !== now.ingredients.length ||
      recipe.ingredients.some(i=>!now.ingredients.some(n=>i.id===n.id && i.name===n.name && i.unit===n.unit));
    const expectedSession = {...state.session,snapshot:expected};
    assert.deepEqual(plain(before.state.session),plain(expectedSession),label + ' 历史基线');
    if (needsReview) {
      reviews++;
      assert.equal(restored.recipeRevision, '2.0.0-rc', label + ' 缺少核对提示');
      assert.deepEqual(plain(restored.legacyProgress), {
        revision:'2.0.0-rc',stepIdx:state.session.stepIdx,checkedIngredientIds:state.session.checkedIngredientIds,
        snapshot:expected
      },label + ' 旧版原始记录');
      assert.deepEqual(plain(restored), plain({...expectedSession, checkedIngredientIds:safe,
        recipeRevision:'2.0.0-rc', legacyProgress:restored.legacyProgress,
        stepIdx:Math.min(now.steps.length-1,expectedSession.stepIdx)}),label + ' 旧计时或安全勾选变化');
      const again = latest.storage.parseBackupJson(latest.storage.exportBackupJson(parsed.state));
      assert(again.ok && !again.incomplete,label + ' 旧快照再次恢复失败');
      assert.deepEqual(plain(again.state.session),plain(restored),label + ' 旧快照往返不一致');
    } else {
      assert.deepEqual(plain(restored),plain(before.state.session),label + ' 新旧读入器不同');
      assert.deepEqual(plain(restored),plain(expectedSession),label + ' 进度或计时变化');
    }
    assert.deepEqual(plain(parsed.state.tweaks[id].logs[0].snapshot),expected,label + ' 微调变化');
    const currentFormula = latest.formula.createFormula(now,moldId,state.oven);
    // 配方修订时须先核对，确认后使用新版原方。已启动的计时仍由上面的完整会话断言逐项比较。
    const advice = latest.formula.formulaForCooking(now,needsReview ? currentFormula : restored.snapshot,currentFormula);
    assert.deepEqual(advice.timers.map(t=>t.id),currentFormula.timers.map(t=>t.id),label + ' 续做计时顺序');
    for (const t of currentFormula.timers) {
      const previousTimer = needsReview ? undefined : snapshot.timers.find(oldTimer=>oldTimer.id === t.id);
      if (!previousTimer) added++;
      const suggested = advice.timers.find(timer=>timer.id === t.id);
      assert.equal(suggested.seconds,previousTimer?.seconds ?? t.seconds,label + ' 续做秒数 ' + t.id);
      assert.equal(suggested.label,t.label,label + ' 续做名称 ' + t.id);
    }
    for (const t of snapshot.timers) {
      const kept = currentFormula.timers.some(next=>next.id === t.id);
      if (!kept) {
        if (!needsReview) assert(now.retiredTimerIds?.includes(t.id),label + ' 未声明的预设计时消失 ' + t.id);
        retired++;
      }
      assert.equal(advice.timers.some(next=>next.id === t.id),kept,label + ' 旧预设过滤错误 ' + t.id);
    }
    assert.deepEqual(plain(restored.snapshot),expected,label + ' 操作提示污染原快照');
    active += timers.length;
    count++;
  }
}
assert.equal(seen.size,530,'交接基线应包括精选 30 款与扩展 500 款');
assert.equal(count,1685,'交接基线模具数');
console.log('PASS',seen.size,'款，',count,'组模具及历史记录，',active,'条计时，',retired,'次撤销建议，',added,'次补入新预设，',reviews,'组须核对');
