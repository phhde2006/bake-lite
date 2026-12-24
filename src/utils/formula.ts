import type { FormulaSnapshot, MoldId, OvenProfile, Recipe, TweakLog } from '../types/baking';
import { calculateRecommendedBakeParams, getMoldOption, getMoldScaleFactor, scaleIngredient, sugarAtScale } from './bakingMath';
import { timerForStep } from './timers';

export function createFormula(recipe: Recipe, moldId: MoldId, oven: OvenProfile, log?: TweakLog | null): FormulaSnapshot {
  const scale = getMoldScaleFactor(recipe.baseMoldId, moldId, oven.customMolds);
  const bake = calculateRecommendedBakeParams(recipe, oven, log);
  return {
    scale,
    moldName: getMoldOption(moldId, oven.customMolds).name,
    quantities: recipe.ingredients.map(i => ({
      id: i.id, name: i.name, unit: i.unit, amount: scaleIngredient(i, scale, log).amount
    })),
    timers: recipe.steps.flatMap(s => [
      ...(s.timerPreset ? [s.timerPreset] : []), ...(s.additionalTimers ?? [])
    ].map(t => timerForStep(recipe, s.index, t, oven, log))),
    temperature: bake?.recommendedTemp,
    minutes: bake?.recommendedMins,
    sugarDelta: sugarAtScale(recipe, scale, log)?.delta ?? 0
  };
}

// 只调整续做时的可选操作，不修改开工快照、已启动的计时或微调记录。
export function formulaForCooking(
  recipe: Recipe, snapshot: FormulaSnapshot, current?: FormulaSnapshot, recordedHeat = false
): FormulaSnapshot {
  const retired = new Set(recipe.retiredTimerIds ?? []);
  const saved = new Map(snapshot.timers.filter(t => !retired.has(t.id)).map(t => [t.id,t]));
  const timers: FormulaSnapshot['timers'] = [];
  for (const s of recipe.steps) {
    // 按当前操作顺序补入旧版本没有的预设。原来已有的秒数可能来自用户实测。
    for (const preset of [s.timerPreset, ...(s.additionalTimers ?? [])]) {
      if (!preset) continue;
      const id = s.index + ':' + preset.id;
      const old = saved.get(id);
      const timer = old ?? current?.timers.find(t => t.id === id);
      if (timer) timers.push({ ...timer, label:preset.label, role:preset.role ?? timer.role });
      saved.delete(id);
    }
    // 旧版本可能使用另一种计时 ID，只有明确标记为停用的才可移除。
    for (const t of saved.values()) if (t.step === s.index) timers.push(t);
  }
  const sumStages = (list: FormulaSnapshot['timers']) =>
    list.reduce((sum,t) => sum + (t.role === 'stage' ? t.seconds : 0), 0);
  const stages = sumStages(timers);
  const minutes = stages && stages !== sumStages(snapshot.timers)
    ? Number((stages / 60).toFixed(2)) : snapshot.minutes;
  const temperature = recipe.heatSource === 'airFryer' && !recordedHeat && current?.temperature
    ? current.temperature : snapshot.temperature;
  return { ...snapshot, timers, minutes, temperature };
}

// 保留开工时的预热、分段计时和模具数据。完成时只更新用户实际调整的数值。
export function finishFormula(recipe: Recipe, initial: FormulaSnapshot, log: TweakLog, workId?: string): FormulaSnapshot {
  const sugar = sugarAtScale(recipe, initial.scale, log);
  return {
    ...initial, workId, temperature: log.actualTemp ?? initial.temperature,
    minutes: log.actualMins ?? initial.minutes, sugarDelta: sugar?.delta ?? 0,
    quantities: initial.quantities.map(i => sugar?.id === i.id ? { ...i, amount: sugar.actual } : i),
    timers: initial.timers.map(t => t.role === 'main' && log.actualMins
      ? { ...t, seconds: Math.round(log.actualMins * 60) } : t)
  };
}

export function matchesRecipe(snapshot: FormulaSnapshot, r: Recipe) {
  return snapshot.quantities.length === r.ingredients.length &&
    r.ingredients.every(i => snapshot.quantities.some(q => i.id === q.id && i.name === q.name && i.unit === q.unit)) &&
    snapshot.timers.every(t => {
      // 历史预设可能已撤销，仍允许旧 ID。带步骤前缀的 ID 不能移到另一环节。
      const prefix = /^(\d+):/.exec(t.id);
      return (!prefix || Number(prefix[1]) === t.step) && r.steps.some(s => s.index === t.step);
    });
}
