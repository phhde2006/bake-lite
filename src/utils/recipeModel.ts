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
  return recipe.steps.some(s => s.timerPreset?.role === 'stage' || s.additionalTimers?.some(t=>t.role==='stage'));
}

// 只在明确可分别浸泡时允许重叠，不能将同一步的两次冷藏或两段烘烤合并。
export function parallelSoak(id: string, step: number) {
  return step === 1 && (id === 'lib_243' || id === 'lib_466');
}

export function recipeDurationHint(r: Recipe) {
  if (r.heatWarning) return '仅供核对';
  if (r.reviewNote) return '待核对';
  const seconds = r.steps.reduce((sum, s) => {
    const durations = [s.timerPreset, ...(s.additionalTimers ?? [])].map(t =>
      t && t.role !== 'preheat' && !t.label.includes('可选') ? t.seconds : 0);
    return sum + durations.reduce((a,b)=>parallelSoak(r.id,s.index) ? Math.max(a,b) : a+b,0);
  },0);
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

// 同名的两份糖可以有不同用途。以配料 ID 为准，保留所有使用环节。
export function ingredientUseSteps(recipe: Recipe) {
  const uses = new Map<string,number[]>();
  for (const s of recipe.steps) for (const id of new Set(s.ingredientIds)) {
    const indices = uses.get(id);
    if (indices) indices.push(s.index);
    else uses.set(id, [s.index]);
  }
  return uses;
}

// 正文还可能有每个面团的分量、泡发用水，不能把所有数字都乘模具倍率。
export function hasWrittenAmount(text: string) {
  return /(?:\d|半)\s*(?:[毫千公]?克|[毫公]?升|[mk]?g(?![a-z])|m?l(?![a-z])|个(?!\s*(?:小时|钟头))|枚|颗|片|张|根|滴|杯|袋|只|块|[茶汤大小]?[勺匙])/i.test(text);
}

export function groupIngredients(recipe: Recipe, step: number, uses = ingredientUseSteps(recipe)) {
  const groups = { current: [] as Ingredient[], past: [] as Ingredient[],
    future: [] as Ingredient[], unspecified: [] as Ingredient[] };
  for (const i of recipe.ingredients) {
    const indices = uses.get(i.id);
    if (!indices) groups.unspecified.push(i);
    else if (indices.includes(step)) groups.current.push(i);
    else if (indices.some(n => n > step)) groups.future.push(i);
    else groups.past.push(i);
  }
  return groups;
}
