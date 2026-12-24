/**
 * Read-only structural audit of the 500 imported recipes. Run with --json
 * for a full worklist. The 30 TypeScript recipes are outside this dataset.
 * A missing reference requires a human check, not automatic assignment.
 */
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const data = new URL('../src/data/recipes_500.json', import.meta.url);
const recipes = JSON.parse(await readFile(data, 'utf8'));
const items = [];
const invalidReferences = [];
const warnings = [];
const structureErrors = [];
const ids = new Set();

// 只核对正文中带单位的数字。每个时钟只能匹配一次，不能用同一个 10 分钟匹配两次操作。
// 时间范围取下限作检查点，文字“过夜”、未写时长、跨步骤重述和食用安全仍需人工判断。
function timingReview(rows) {
  const unmatched = [];
  const ranges = [];
  const bakeConflicts = [];
  let mentions = 0;
  let presets = 0;
  for (const r of rows) {
    let heat = 0;
    for (const s of r.steps) {
      const unused = [s.timerPreset,...(s.additionalTimers ?? [])].filter(Boolean);
      presets += unused.length;
      heat += unused.filter(t=>t.role === 'stage' || t.role === 'main').reduce((sum,t)=>sum+t.seconds,0);
      const pattern = /(\d+(?:\.\d+)?)\s*(?:[-~～至–—]\s*(\d+(?:\.\d+)?)\s*)?(小时|分钟|秒钟?|分半)/g;
      for (const [text,amount,upper,unit] of s.instruction.matchAll(pattern)) {
        mentions++;
        const seconds = +(amount) * (unit === '小时' ? 3600 : unit.startsWith('秒') ? 1 : 60) + (unit === '分半' ? 30 : 0);
        const pos = unused.findIndex(t=>t.seconds === seconds);
        const point = {id:r.id, step:s.index, text, seconds};
        if (upper) ranges.push({...point, label:unused[pos]?.label ?? null});
        if (pos < 0) unmatched.push({...point, reason:r.reviewNote ?? null});
        else unused.splice(pos,1);
      }
    }
    if (r.baseTemp && heat !== r.baseBakeMinutes * 60) {
      bakeConflicts.push({id:r.id, baseMinutes:r.baseBakeMinutes, seconds:heat, reason:r.heatWarning ?? null});
    }
  }
  return {mentions,presets,ranges,unmatched,bakeConflicts};
}
const timing = timingReview(recipes);
for (const recipe of recipes) {
  if (ids.has(recipe.id)) structureErrors.push({ recipe:recipe.id, error:'配方 ID 重复' });
  ids.add(recipe.id);
  const declared = new Set(recipe.ingredients.map(i => i.id));
  if (declared.size !== recipe.ingredients.length) structureErrors.push({ recipe:recipe.id, error:'配料 ID 重复' });
  const used = new Set();
  for (const [index, step] of recipe.steps.entries()) {
    const timers = [step.timerPreset, ...(step.additionalTimers ?? [])].filter(Boolean);
    if (step.index !== index + 1 || new Set(step.ingredientIds).size !== step.ingredientIds.length ||
        new Set(timers.map(t => t.id)).size !== timers.length ||
        timers.some(t => !t.id || !Number.isSafeInteger(t.seconds) || t.seconds < 1)) {
      structureErrors.push({ recipe:recipe.id, step:step.index, error:'检查步骤编号、重复引用或计时参数' });
    }
    for (const id of step.ingredientIds) {
      used.add(id);
      if (!declared.has(id)) invalidReferences.push({ recipe: recipe.id, step: step.index, id });
    }
  }
  const missing = recipe.ingredients.filter(i => !used.has(i.id)).map(({ id, name }) => ({ id, name }));
  if (missing.length) items.push({ id: recipe.id, name: recipe.name, missing, reason: recipe.reviewNote ?? null });
  if (recipe.heatWarning) warnings.push({ id:recipe.id, name:recipe.name, reason:recipe.heatWarning });
}

// 可选的交接基线核对，不访问网络，不读运行时配置或用户记录。
const position = process.argv.indexOf('--baseline');
let comparison;
if (position >= 0) {
  const revision = process.argv[position + 1];
  if (!/^(?:HEAD|[0-9a-f]{7,40})$/i.test(revision ?? '')) throw new Error('请提供基线提交 SHA 或 HEAD');
  const source = execFileSync('git', ['show', revision + ':src/data/recipes_500.json'], {
    cwd:fileURLToPath(new URL('..', import.meta.url)), maxBuffer:32 * 1024 * 1024, encoding:'utf8'
  });
  const original = JSON.parse(source);
  const signature = r => [r.id, r.ingredients.map(i => [i.id, i.name, i.amount, i.unit])];
  const unchanged = JSON.stringify(original.map(signature)) === JSON.stringify(recipes.map(signature));
  const gaps = rows => new Set(rows.flatMap(r => r.ingredients.filter(i =>
    !r.steps.some(s => s.ingredientIds.includes(i.id))).map(i => r.id + ':' + i.id)));
  const before = gaps(original);
  const after = gaps(recipes);
  const oldTiming = timingReview(original);
  comparison = { revision, unchanged, originalMissing:before.size,
    changedRecipes:recipes.filter((r,i)=>JSON.stringify(r)!==JSON.stringify(original[i])).map(r=>r.id),
    originalPresets:oldTiming.presets, originalUnmatched:oldTiming.unmatched.length,
    originalBakeConflicts:oldTiming.bakeConflicts.length,
    resolved:[...before].filter(id => !after.has(id)), exposed:[...after].filter(id => !before.has(id)) };
}
items.sort((a, b) => b.missing.length - a.missing.length || a.id.localeCompare(b.id));
const summary = {
  recipes: recipes.length,
  steps: recipes.reduce((sum, recipe) => sum + recipe.steps.length, 0),
  recipesWithSharedIngredients: recipes.filter(r => r.ingredients.some(i =>
    r.steps.filter(s => s.ingredientIds.includes(i.id)).length > 1)).length,
  recipesWithGaps: items.length,
  ingredientsWithoutStep: items.reduce((sum, r) => sum + r.missing.length, 0),
  invalidReferences: invalidReferences.length,
  structuralErrors: structureErrors.length,
  withoutReviewReason: items.filter(i => !i.reason).length,
  safetyWarnings: warnings.length,
  reviewNotes: recipes.filter(r=>r.reviewNote).length,
  timerPresets: timing.presets,
  retiredPresets: recipes.reduce((sum,r)=>sum+(r.retiredTimerIds?.length ?? 0),0),
  explicitTimes: timing.mentions,
  rangeChecks: timing.ranges.length,
  unmatchedTimes: timing.unmatched.length,
  bakeConflicts: timing.bakeConflicts.length
};
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ summary, items, invalidReferences, structureErrors, warnings, timing, comparison }, null, 2));
} else {
  console.log(summary);
  for (const { id, name, missing } of items.slice(0, 10)) {
    console.log(id, name, missing.map(i => i.name).join('、'));
  }
  if (items.length > 10) console.log('使用 --json 查看全部条目。');
  if (invalidReferences.length) console.log(invalidReferences);
  if (structureErrors.length) console.log(structureErrors);
  if (timing.unmatched.length) console.log('未匹配的明示时长',timing.unmatched);
  if (timing.bakeConflicts.length) console.log('基础烤时与主烤计时差异',timing.bakeConflicts);
  if (comparison) console.log('基线核对', { ...comparison, changedRecipes:comparison.changedRecipes.length,
    resolved:comparison.resolved.length });
}
if (invalidReferences.length || structureErrors.length || comparison?.unchanged === false) process.exitCode = 1;
