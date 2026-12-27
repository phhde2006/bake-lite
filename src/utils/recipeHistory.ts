import history from '../data/recipe_history.json';
import type { FormulaSnapshot, LegacyProgress, Recipe } from '../types/baking';

// 配方数据的结构版本，与补丁版的应用版本分开维护。
export const RECIPE_REVISION = '2.0.0';
type History = { steps: number; ingredients: string[][]; previewTimers?: string[] };

export function recipeHistory(id: string): History | undefined {
  return Object.hasOwn(history, id) ? history[id as keyof typeof history] : undefined;
}

// 只承认已知版本的完整签名。用量和秒数可因换模、微调变化，ID、名称、单位与计时所属步骤必须吻合。
export function isPreviewSnapshot(snapshot: FormulaSnapshot, recipe: Recipe): boolean {
  const old = recipeHistory(recipe.id);
  if (!old?.previewTimers || old.ingredients.length !== snapshot.quantities.length ||
      old.previewTimers.length !== snapshot.timers.length) return false;
  return old.ingredients.every(([id,name,unit]) =>
    snapshot.quantities.some(q => q.id === id && q.name === name && q.unit === unit)) &&
    old.previewTimers.every(id => snapshot.timers.some(t => t.id === id && t.step === Number(id.split(':')[0])));
}

export function legacyChecks(recipe: Recipe, checked: string[]): string[] {
  const old = recipeHistory(recipe.id);
  return checked.filter(id => {
    const item = recipe.ingredients.find(i => i.id === id);
    if (!item) return false;
    if (!old) return true;
    const prior = old.ingredients.find(i => i[0] === id);
    if (!prior || prior[2] !== item.unit) return false;
    // 仅接受逐项核对过的同义名称。
    return prior[1] === item.name || (recipe.id === 'lib_037' && id === 'i1' &&
      prior[1] === '消化饼' && item.name === '消化饼干');
  });
}

export function needsRecipeReview(session: { legacyProgress?: LegacyProgress; recipeRevision?: string }) {
  return !!session.legacyProgress && session.recipeRevision !== RECIPE_REVISION;
}
