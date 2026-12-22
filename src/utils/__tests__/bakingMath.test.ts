import { describe, expect, it } from 'vitest';
import { RECIPES } from '../../data/recipes';
import {
  calculateRecommendedBakeParams,
  calibrateStepOvenTemp,
  computeCustomMoldFactor,
  computeMeasuredOvenOffset,
  detectOvenDriftSuggestion,
  formatMMSS,
  getMoldOption,
  getMoldScaleFactor,
  isCulinaryRecipe,
  scaleIngredient
} from '../bakingMath';
import { createDefaultOvenProfile } from '../storage';

describe('bakingMath 核心换算与烤箱温差校准引擎', () => {
  const chiffon = RECIPES.find((r) => r.id === 'chiffon')!;
  const calibratedOven = { ...createDefaultOvenProfile(), offsetC: 15, calibrated: true };

  it('内置精选配方库达到 530 款且每款包含完整原料、步骤与 WebP 封面路径', () => {
    expect(RECIPES.length).toBe(530);
    const seenIds = new Set<string>();
    for (const r of RECIPES) {
      expect(seenIds.has(r.id)).toBe(false);
      seenIds.add(r.id);
      expect(r.ingredients.length).toBeGreaterThanOrEqual(2);
      expect(r.steps.length).toBeGreaterThanOrEqual(2);
      if (r.id.startsWith('lib_')) {
        const num = r.id.slice(4);
        expect(r.coverImage).toBe(`/recipes/library_singles/dessert_${num}.webp`);
      } else {
        expect(r.coverImage).toBe(`/recipes/${r.id}.webp`);
      }
    }
  });

  it('能够准确计算 6寸到 8寸、4寸的模具换算倍率', () => {
    expect(getMoldScaleFactor('round_6', 'round_8')).toBe(1.78);
    expect(getMoldScaleFactor('round_6', 'round_4')).toBe(0.45);
    expect(getMoldScaleFactor('round_6', 'round_6')).toBe(1);
  });

  it('支持用户自主添加自定义常备模具并精准换算克重倍率', () => {
    const round7 = computeCustomMoldFactor('round', { diameterCm: 18 });
    expect(round7.factor).toBe(1.44);
    expect(round7.spec).toContain('18厘米');

    const rect18 = computeCustomMoldFactor('rect', { lengthCm: 18, widthCm: 18 });
    expect(rect18.factor).toBeGreaterThan(1.7);
    expect(rect18.factor).toBeLessThan(1.9);

    const customMolds = [
      { id: 'custom_7', name: '7寸圆模', spec: round7.spec, factorFrom6Inch: round7.factor, isCustom: true }
    ];
    expect(getMoldScaleFactor('round_6', 'custom_7', customMolds)).toBe(1.44);
    expect(getMoldOption('custom_7', customMolds).name).toBe('7寸圆模');
    expect(getMoldOption('deleted_mold', customMolds).name).toBe('自定义模具');
  });

  it('鸡蛋等离散食材换算后给出合理取整与蛋液克重提示', () => {
    const eggYolk = chiffon.ingredients.find((i) => i.id === 'egg_yolk')!;
    const res8 = scaleIngredient(eggYolk, 1.78);
    expect(res8.amount).toBe(5);
    expect(res8.display).toBe('5个');
    expect(res8.hint).toContain('原算 5.3');
    expect(res8.hint).toContain('蛋液');
  });

  it('启用微调版时按模具倍率叠加主糖调整量', () => {
    const sugar = chiffon.ingredients.find((i) => i.id === 'sugar')!;
    const res6 = scaleIngredient(sugar, 1, {
      id: 't1',
      date: '12-09',
      runNo: 1,
      statusTag: '完美定版',
      isPerfect: true,
      moldId: 'round_6',
      sugarDelta: -10,
      actualTemp: 135,
      actualMins: 52,
      note: '减糖刚好'
    });
    expect(res6.amount).toBe(35);
    expect(res6.tweakDeltaLabel).toBe('-10g');
  });

  it('烘烤参数严格遵循优先级：微调版 > 烤箱全局温差 > 原方标准', () => {
    const byOven = calculateRecommendedBakeParams(chiffon, calibratedOven, null, true)!;
    expect(byOven.source).toBe('oven');
    expect(byOven.recommendedTemp).toBe(135);
    expect(byOven.recommendedMins).toBe(50);

    const byTweak = calculateRecommendedBakeParams(
      chiffon,
      calibratedOven,
      {
        id: 't2',
        date: '12-09',
        runNo: 2,
        statusTag: '完美定版',
        isPerfect: true,
        moldId: 'round_6',
        sugarDelta: -10,
        actualTemp: 130,
        actualMins: 54,
        note: '低温慢烤'
      },
      true
    )!;
    expect(byTweak.source).toBe('tweak');
    expect(byTweak.recommendedTemp).toBe(130);
    expect(byTweak.recommendedMins).toBe(54);

    const byBase = calculateRecommendedBakeParams(
      chiffon,
      { ...calibratedOven, autoCalibrate: false },
      null,
      false
    )!;
    expect(byBase.source).toBe('base');
    expect(byBase.recommendedTemp).toBe(150);
  });

  it('单步烤箱预热温度同步跟随校准偏移量', () => {
    expect(calibrateStepOvenTemp(150, chiffon, calibratedOven, null, true)).toBe(135);
  });

  it('防绕晕温差反推器按 5℃ 步进正确推导偏高/偏低并限幅 [-30, 30]', () => {
    expect(computeMeasuredOvenOffset(150, 165)).toBe(15);
    expect(computeMeasuredOvenOffset(150, 140)).toBe(-10);
    expect(computeMeasuredOvenOffset(150, 195)).toBe(30);
    expect(computeMeasuredOvenOffset(150, 100)).toBe(-30);
  });

  it('能够识别微调实测温度相对烤箱档案的持续漂移', () => {
    const cookie = RECIPES.find((r) => r.id === 'cookie')!;
    const suggested = detectOvenDriftSuggestion(cookie, calibratedOven, {
      id: 'k1',
      date: '12-09',
      runNo: 2,
      statusTag: '烤色偏深',
      isPerfect: false,
      moldId: 'pan_28',
      sugarDelta: -5,
      actualTemp: 150,
      actualMins: 16,
      note: '偏焦'
    });
    expect(suggested).toBe(20);
  });

  it('时间格式化 MM:SS 准确补零且防负数', () => {
    expect(formatMMSS(605)).toBe('10:05');
    expect(formatMMSS(0)).toBe('00:00');
    expect(formatMMSS(-12)).toBe('00:00');
  });

  it('小克重或小数配料在缩小倍率下保留精确小数不意外归零', () => {
    const salt = { id: 'salt', name: '细盐', amount: 1.5, unit: 'g', stepIndex: 1 };
    const scaled = scaleIngredient(salt, 0.45);
    expect(scaled.amount).toBe(0.68);
    expect(scaled.display).toBe('0.68g');
  });

  it('家常料理 1人食 / 2人份 / 4人份 换算倍率准确且可正确识别料理类型', () => {
    expect(getMoldScaleFactor('serving_2', 'serving_1')).toBe(0.5);
    expect(getMoldScaleFactor('serving_2', 'serving_4')).toBe(2);
    expect(isCulinaryRecipe({ category: '家常料理' })).toBe(true);
    expect(isCulinaryRecipe({ category: '蛋糕', recipeKind: 'baking' })).toBe(false);
  });
});
