import type { Recipe, RecipeCategory } from '../types/baking';

export type RecipeFilterKey = 'all' | 'ai' | 'easy' | 'no_oven' | RecipeCategory;

/**
 * 精准检索与筛选配方列表：
 * - 当存在搜索关键词时，跨全部分类精准匹配名称、副标题、分类、原料名与工具，
 *   确保搜索“焦糖”等关键词时只返回真正相关的配方，不会被旧分类状态干扰或全量返回。
 */
export function filterRecipesByQuery(
  recipes: Recipe[],
  rawQuery: string,
  filter: RecipeFilterKey
): Recipe[] {
  const clean = rawQuery.trim().toLowerCase();
  const terms = clean ? clean.split(/\s+/).filter(Boolean) : [];

  return recipes.filter((r) => {
    // 非搜索态下才按顶部分类胶囊过滤；输入关键词搜索时全库精准查找
    if (terms.length === 0) {
      if (filter === 'ai' && !r.isAiGenerated) return false;
      if (filter === 'easy' && r.difficulty !== 1) return false;
      if (filter === 'no_oven' && !r.noOven) return false;
      if (
        filter !== 'all' &&
        filter !== 'ai' &&
        filter !== 'easy' &&
        filter !== 'no_oven' &&
        r.category !== filter
      ) {
        return false;
      }
      return true;
    }

    const haystack = [
      r.name,
      r.subtitle,
      r.category,
      ...r.tools,
      ...r.ingredients.map((i) => i.name)
    ]
      .join(' ')
      .toLowerCase();

    return terms.every((term) => haystack.includes(term));
  });
}
