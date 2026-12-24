import type { Ingredient, RecipeStep } from '../types/baking';

// 模型可能返回数字字符串。布尔值、数组和带单位的字符串都不能当作数值使用。
export function aiNumber(raw: unknown, fallback = NaN) {
  if (typeof raw === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw.trim())) return fallback;
  if (typeof raw !== 'number' && typeof raw !== 'string') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function stepHint(raw: unknown) {
  const n = aiNumber(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

// 烤箱与空气炸锅使用各自的设定。模型未给出完整参数时，保留有效字段供复核。
export function generatedHeat(raw: Record<string, unknown>, tools: string[], skipOven: boolean, culinary = false) {
  const fryer = tools.some(t => /空气炸锅|空炸锅|air\s*fryer/i.test(t));
  const mixed = fryer && tools.some(t => /烤箱|\boven\b/i.test(t) && !/免烤箱|不用烤箱/.test(t));
  const heatSource = fryer && !mixed ? 'airFryer' as const : undefined;
  const noOven = !mixed && !heatSource && skipOven;
  const canUseHeat = !mixed && !noOven;
  const temp = aiNumber(raw.baseTemp);
  const minutes = aiNumber(raw.baseBakeMinutes);
  const baseTemp = canUseHeat && temp >= (culinary ? 80 : 90) && temp <= (culinary ? 250 : 240)
    ? Math.round(temp) : undefined;
  const baseBakeMinutes = canUseHeat && minutes >= 1 && minutes <= 360 ? minutes : undefined;
  const missing = [!baseTemp && '温度', !baseBakeMinutes && '时长'].filter(Boolean);
  const heatNote = mixed ? '同时列出空气炸锅和烤箱，请先确认每一步的热源及设定。'
    : !noOven && missing.length ? '烘烤' + missing.join('、') + '缺失或越界，未给出统一设定，请核对原方。' : undefined;
  return { heatSource, noOven, canUseHeat, baseTemp, baseBakeMinutes, heatNote };
}

export function generatedSteps(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 100) throw new Error('生成的步骤过多，请精简后重新生成');
  for (const item of raw) {
    if (typeof item?.instruction === 'string' && item.instruction.trim().length > 3000) {
      throw new Error('生成的步骤过长，请拆分后重新生成，避免遗漏操作');
    }
  }
  return raw;
}

export function ingredientReferences(raw: unknown, index: number, aliases: Map<string,string[]>, ingredients: Ingredient[]) {
  if (!Array.isArray(raw)) return [];
  const refs = new Set<string>();
  for (const value of raw) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const key = value.trim();
    const matches = aliases.get(key) ?? (ingredients.some(i => i.id === key) ? [key] : []);
    for (const id of matches) {
      if (matches.length === 1 || ingredients.some(i => i.id === id && i.stepIndex === index)) refs.add(id);
    }
  }
  return Array.from(refs);
}

/** 过滤空步骤后只沿用仍能定位的原始编号，禁止把缺失或越界引用移给相邻步骤。 */
export function alignGeneratedSteps(ingredients: Ingredient[], steps: RecipeStep[]): string | undefined {
  const original = new Map(steps.map(s => [s.index,s]));
  steps.forEach((s,idx) => { s.index = idx + 1; });
  const unknown: string[] = [];
  for (const i of ingredients) {
    const explicit = steps.find(s => s.ingredientIds.includes(i.id));
    const target = explicit ?? original.get(i.stepIndex);
    if (target && !explicit) target.ingredientIds.push(i.id);
    i.stepIndex = target?.index ?? 0;
    if (!target) unknown.push(i.name);
  }
  return unknown.length ? '生成结果未明确这些配料的使用步骤，请先核对原方。' + unknown.join('、') : undefined;
}
