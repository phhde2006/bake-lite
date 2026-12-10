import { describe, expect, it } from 'vitest';
import { OFFLINE_INGREDIENT_PAIRINGS } from '../../data/ingredientPairings';
import {
  MAX_SELECTED_INGREDIENTS,
  canonicalizeIngredient,
  isPantryStaple,
  matchOfflinePairings,
  parseIngredientInput
} from '../pairingEngine';

describe('pairingEngine 离线食材搭配引擎', () => {
  it('支持常见别名归一与多分隔符输入解析，且限制上限', () => {
    expect(canonicalizeIngredient('牛油底料')).toBe('火锅底料');
    expect(canonicalizeIngredient('鲜奶油')).toBe('淡奶油');
    expect(canonicalizeIngredient('西红柿')).toBe('番茄');

    const parsed = parseIngredientInput('牛油底料、土豆，鸡蛋 午餐肉;番茄,年糕,吐司,泡面,多余材料');
    expect(parsed.length).toBe(MAX_SELECTED_INGREDIENTS);
    expect(parsed[0]).toBe('火锅底料');
    expect(parsed).toContain('方便面');
  });

  it('单品找搭档模式：输入「火锅底料」离线秒出短公式与多款吃法卡片', () => {
    const out = matchOfflinePairings(['牛油底料']);
    expect(out.hit).toBe(true);
    expect(out.result?.mode).toBe('single');
    expect(out.result?.source).toBe('offline');
    expect(out.result?.formula.length).toBeLessThanOrEqual(30);
    expect((out.result?.ideas.length ?? 0)).toBeGreaterThanOrEqual(3);
    expect(out.result?.ideas[0].haveIngredients).toContain('火锅底料');
    expect(out.result?.ideas[0].missingIngredients.length).toBeGreaterThan(0);
  });

  it('多食材清冰箱模式：命中多款手头材料时优先排全齐/少补买的吃法', () => {
    const out = matchOfflinePairings(['火锅底料', '土豆', '午餐肉']);
    expect(out.hit).toBe(true);
    expect(out.result?.mode).toBe('pantry');
    const first = out.result!.ideas[0];
    expect(first.title).toContain('土豆');
    expect(first.haveIngredients).toEqual(expect.arrayContaining(['火锅底料', '土豆', '午餐肉']));
    expect(first.missingIngredients).toEqual([]);
  });

  it('支持厨具与口味偏好过滤，严苛筛选或冷门食材返回未命中以便切 AI', () => {
    const filtered = matchOfflinePairings(['淡奶油'], { toolFilter: 'no_fire' });
    expect(filtered.hit).toBe(true);
    expect(filtered.result?.ideas.every((i) => i.cooker === 'no_fire')).toBe(true);

    const cold = matchOfflinePairings(['榴莲皮', '螺蛳粉汤']);
    expect(cold.hit).toBe(false);
    expect(cold.result).toBeNull();
  });

  it('识别油盐葱姜蒜等家常基础底料，不误判为需额外补买', () => {
    expect(isPantryStaple('食用油')).toBe(true);
    expect(isPantryStaple('葱花')).toBe(true);
    expect(isPantryStaple('土豆')).toBe(false);
  });

  it('离线 20 组食材库按三组均保持双列对称（偶数项），且新增番茄酱与酸奶均可秒命中', () => {
    expect(OFFLINE_INGREDIENT_PAIRINGS).toHaveLength(20);
    for (const group of ['seasoning', 'pantry', 'baking_leftover'] as const) {
      const count = OFFLINE_INGREDIENT_PAIRINGS.filter((i) => i.group === group).length;
      expect(count % 2).toBe(0);
    }
    expect(matchOfflinePairings(['番茄酱']).hit).toBe(true);
    expect(matchOfflinePairings(['酸奶']).hit).toBe(true);
  });
});
