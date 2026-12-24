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
    snapshot.timers.every(t => r.steps.some(s => s.index === t.step));
}
