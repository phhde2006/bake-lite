import type { MoldId, OvenProfile, Pantry, Recipe, TweakLog } from '../types/baking';
import { getMoldScaleFactor, scaleIngredient } from './bakingMath';

export const emptyPantry = (): Pantry => ({ stock: {}, bought: [] });
export const stockKey = (item: { name: string; unit: string }) => item.name + '|' + item.unit;
export const roundStock = (v: number) => Number(v.toFixed(2));
export function validStock(raw: string, counted: boolean) {
  return raw === '' || (counted ? /^\d{1,5}$/ : /^\d{1,5}(?:\.\d{1,2})?$/).test(raw);
}

export function readPantry(value: unknown): Pantry | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const p = value as Partial<Pantry>;
  const stock = Object.fromEntries(Object.entries(p.stock ?? {}).filter(([k, v]) => {
    const [name, unit, extra] = k.split('|');
    return !!name && !!unit && extra === undefined && typeof v === 'number' && validStock(String(v), !/^(g|克|ml|毫升)$/.test(unit));
  }));
  return { stock, bought: Array.isArray(p.bought) ? [...new Set(p.bought.filter(k => typeof k === 'string'))] : [],
    lastRecipeId: typeof p.lastRecipeId === 'string' ? p.lastRecipeId : undefined,
    lastMoldId: typeof p.lastMoldId === 'string' ? p.lastMoldId : undefined };
}

export function studyStock(recipe: Recipe, mid: MoldId, oven: OvenProfile, p: Pantry, log?: TweakLog | null) {
  const scale = getMoldScaleFactor(recipe.baseMoldId, mid, oven.customMolds);
  const items = new Map<string, { key: string; name: string; unit: string; count: boolean; need: number; exact: number; manual: boolean }>();
  for (const ing of recipe.ingredients) {
    const key = stockKey(ing);
    const row = items.get(key) ?? {
      key, name: ing.name, unit: ing.unit, count: !/^(g|克|ml|毫升)$/.test(ing.unit),
      need: 0, exact: 0, manual: /[+\/或]/.test(ing.name)
    };
    const used = scaleIngredient(ing, scale, log).amount;
    row.need = roundStock(row.need + used);
    row.exact = roundStock(row.exact + (ing.discrete ? ing.amount * scale : used));
    items.set(key, row);
  }
  const rows = [...items.values()].map(item => {
    const { key, count, need, exact } = item;
    const min = count ? Math.ceil(Math.max(need, exact)) : need;
    const have = p.stock[key];
    const missing = have == null ? (min > 0 ? null : 0) : Math.max(0, roundStock(min - have));
    const checkId = [recipe.id, mid, key, missing].join('|');
    return { ...item, min, have, missing, checkId, bought: p.bought.includes(checkId) };
  });
  const unknown = rows.filter(i => i.missing === null);
  const gaps = rows.filter(i => i.missing !== null && i.missing > 0);
  const manual = rows.filter(i => i.manual);
  const ready = gaps.length + unknown.length + manual.length === 0;
  const limit = rows.filter(i => i.have != null && i.min > 0).sort((a,b) => a.have / a.min - b.have / b.min)[0];
  return { mid, scale, rows, gaps, unknown, manual, ready, limit };
}

export function stockOptions(recipe: Recipe, oven: OvenProfile, p: Pantry, log?: TweakLog | null) {
  return [...new Set([...recipe.supportedMoldIds, ...(oven.customMolds ?? []).map(m => m.id)])]
    .map(mid => studyStock(recipe, mid, oven, p, log)).sort((a, b) => b.scale - a.scale);
}

export function shoppingText(name: string, mold: string, plan: ReturnType<typeof studyStock>) {
  return [name + ' · ' + mold, ...plan.gaps.map(i => (i.bought ? '☑ ' : '☐ ') + i.name + ' ' + i.missing + i.unit),
    ...plan.unknown.map(i => '待盘点 · ' + i.name + '（需备 ' + i.min + i.unit + '）'),
    ...plan.manual.map(i => '需拆分核对 · ' + i.name)
  ].join('\n');
}
