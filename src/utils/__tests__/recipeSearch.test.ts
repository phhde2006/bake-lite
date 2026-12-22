import { describe, expect, it } from 'vitest';
import { RECIPES } from '../../data/recipes';
import { filterRecipesByQuery } from '../recipeSearch';

describe('recipeSearch 配方搜索精准过滤', () => {
  it('搜索“焦糖”时只返回与焦糖相关的配方，绝不返回无关甜品', () => {
    const res = filterRecipesByQuery(RECIPES, '焦糖', 'all');
    expect(res.length).toBeGreaterThan(0);
    expect(res.length).toBeLessThan(RECIPES.length / 4);
    expect(res.some((r) => r.name.includes('焦糖'))).toBe(true);
    for (const r of res) {
      const text = `${r.name} ${r.subtitle} ${r.category} ${r.tools.join(' ')} ${r.ingredients
        .map((i) => i.name)
        .join(' ')}`;
      expect(text).toContain('焦糖');
    }
  });

  it('存在关键词搜索时自动跨全部分类匹配，不受之前点选的窄分类影响', () => {
    const underCake = filterRecipesByQuery(RECIPES, '焦糖', '饼干');
    expect(underCake.some((r) => r.id === 'pudding')).toBe(true);
  });

  it('无搜索词时正常按分类胶囊筛选', () => {
    const noOvenOnly = filterRecipesByQuery(RECIPES, '', 'no_oven');
    expect(noOvenOnly.length).toBeGreaterThan(0);
    expect(noOvenOnly.every((r) => r.noOven)).toBe(true);
  });
});
