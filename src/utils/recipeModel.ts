import type { Ingredient, Recipe, TermKey } from '../types/baking';

export function isTermKey(value: unknown): value is TermKey {
  return typeof value === 'string' && ['dry_peak','emulsify','fold_cut','butter_soft','water_bath'].includes(value);
}

export function canAdjustSugar(i: Ingredient): boolean {
  return !!i.isSugar && /^(g|克)$/i.test(i.unit.trim()) && !i.discrete &&
    /^(?:细砂糖|砂糖|白砂糖|糖粉|白糖|糖|粗砂糖|粗颗粒白砂糖|红糖|冰糖粉?|黑糖|雪白糖粉|红糖\+细砂糖|细砂糖\/糖粉|黄糖\/细砂糖)$/.test(i.name.trim());
}

// 精选配方中写在正文或判断标准里的独立等待阶段。顺序与制作说明一致。
const extraWaits: Record<string, [number, string, number][]> = {
  basque: [[4, '放凉后冷藏', 240]],
  matcha_basque: [[3, '放凉后冷藏', 240]],
  japanese_cheesecake: [[3, '关火焖', 20], [3, '冷藏（可选）', 240]],
  ny_cheesecake: [[3, '虚掩门焖', 45]],
  cookie: [[3, '出炉放凉', 10]],
  choc_chip_cookie: [[3, '烤盘放凉', 5]],
  creme_brulee: [[2, '出炉后冷藏', 240]],
  panna_cotta: [[1, '吉利丁冰水泡发', 5]]
};

export function hasBakeStages(recipe: Recipe) {
  return recipe.steps.some(s => s.timerPreset?.role === 'stage');
}

export function recipeDurationHint(r: Recipe) {
  const seconds = r.steps.reduce((sum, s) => sum + [s.timerPreset, ...(s.additionalTimers ?? [])]
    .reduce((total, timer) => total + (timer && timer.role !== 'preheat' && !timer.label.includes('可选') ? timer.seconds : 0), 0), 0);
  const minimum = Math.ceil(seconds / 60);
  return minimum > r.totalMinutes ? '至少' + minimum + '分' : '约' + r.totalMinutes + '分';
}

export function prepareRecipe(r: Recipe, curated = false): Recipe {
  const sugar = r.ingredients.find(canAdjustSugar);
  const ingredients = r.ingredients.map(i => ({
    ...i, isSugar: i === sugar, discrete: i.unit === '滴' || i.discrete,
    stepIndex: r.steps.find(s => s.ingredientIds.includes(i.id))?.index ?? i.stepIndex
  }));
  const steps = r.steps.map(s => {
    const timer = s.timerPreset;
    const role = timer?.role ?? (curated && timer?.theme === 'oven'
      ? timer.label.includes('预热') ? 'preheat' : 'main' : 'step');
    const additionalTimers = curated ? extraWaits[r.id]?.filter(([step]) => step === s.index)
      .map(([,label, minutes], i) => ({ id: 'wait_' + i, label, seconds: minutes * 60, theme: 'rest' as const, role: 'step' as const })) : s.additionalTimers;
    return { ...s, additionalTimers, timerPreset: timer ? { ...timer, role } : undefined,
      termInline: isTermKey(s.termInline?.key) ? s.termInline : undefined,
      visual: { ...s.visual, termKey: isTermKey(s.visual.termKey) ? s.visual.termKey : undefined } };
  });
  return { ...r, ingredients, steps };
}

export function groupIngredients(recipe: Recipe, step: number) {
  const ids = new Set(recipe.steps.find(s => s.index === step)?.ingredientIds);
  const firstUse = new Map<string, number>();
  for (const s of recipe.steps) for (const id of s.ingredientIds) {
    if (!firstUse.has(id)) firstUse.set(id, s.index);
  }
  const groups = { current: [] as Ingredient[], past: [] as Ingredient[],
    future: [] as Ingredient[], unspecified: [] as Ingredient[] };
  for (const i of recipe.ingredients) {
    const first = firstUse.get(i.id);
    if (ids.has(i.id)) groups.current.push(i);
    else if (first == null) groups.unspecified.push(i);
    else if (first < step) groups.past.push(i);
    else groups.future.push(i);
  }
  return groups;
}
