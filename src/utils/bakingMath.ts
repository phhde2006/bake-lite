import { canAdjustSugar, hasBakeStages } from './recipeModel';
import type {
  BuiltinMoldId,
  Ingredient,
  MoldId,
  MoldOption,
  OvenProfile,
  Recipe,
  ServingMoldId,
  TweakLog
} from '../types/baking';

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const validTemp = (value: unknown): value is number => positive(value) && value >= 80 && value <= 250;
const positiveOr = (value: unknown, fallback: number) => positive(value) ? value : fallback;

export const BUILTIN_MOLD_IDS: BuiltinMoldId[] = [
  'round_4',
  'round_6',
  'round_8',
  'toast_450',
  'pan_28',
  'cup_6'
];

export const MOLD_CATALOG: Record<BuiltinMoldId, MoldOption> = {
  round_4: { id: 'round_4', name: '4寸活底圆模', spec: '直径 10厘米', factorFrom6Inch: 0.45, shape: 'round' },
  round_6: { id: 'round_6', name: '6寸活底圆模', spec: '直径 15厘米', factorFrom6Inch: 1.0, shape: 'round' },
  round_8: { id: 'round_8', name: '8寸活底圆模', spec: '直径 20厘米', factorFrom6Inch: 1.78, shape: 'round' },
  toast_450: { id: 'toast_450', name: '450克吐司盒', spec: '20×11×11厘米', factorFrom6Inch: 1.35, shape: 'rect' },
  pan_28: { id: 'pan_28', name: '28×28 金盘', spec: '蛋糕卷/曲奇烤盘', factorFrom6Inch: 1.5, shape: 'rect' },
  cup_6: { id: 'cup_6', name: '6连马芬/布丁杯', spec: '标准杯 6 个', factorFrom6Inch: 1.0, shape: 'custom' }
};

export const SERVING_IDS: ServingMoldId[] = ['serving_1', 'serving_2', 'serving_4'];

export const SERVING_CATALOG: Record<ServingMoldId, MoldOption> = {
  serving_1: { id: 'serving_1', name: '1人食', spec: '独享小份', factorFrom6Inch: 0.5, shape: 'custom' },
  serving_2: { id: 'serving_2', name: '2人份', spec: '标准家常份', factorFrom6Inch: 1.0, shape: 'custom' },
  serving_4: { id: 'serving_4', name: '4人份', spec: '家庭分享份', factorFrom6Inch: 2.0, shape: 'custom' }
};

export function isCulinaryRecipe(recipe: Pick<Recipe, 'recipeKind' | 'category'>): boolean {
  return recipe.recipeKind === 'culinary' || recipe.category === '家常料理';
}

export function isPortionRecipe(recipe: Recipe) {
  return isCulinaryRecipe(recipe) || !!recipe.portionBased;
}

/**
 * 合并内置模具、家常份量与用户自定义常备模具
 */
export function getAllMoldCatalog(customMolds: MoldOption[] = []): Record<string, MoldOption> {
  const map: Record<string, MoldOption> = Object.assign(
    Object.create(null),
    MOLD_CATALOG,
    SERVING_CATALOG
  );
  for (const m of customMolds) {
    if (m?.id && !map[m.id] && positive(m.factorFrom6Inch) && m.factorFrom6Inch >= 0.15 && m.factorFrom6Inch <= 5) {
      map[m.id] = m;
    }
  }
  return map;
}

/**
 * 安全获取任意模具详情（支持自定义模具，且在模具被删除时优雅兜底）
 */
export function getMoldOption(moldId: MoldId, customMolds: MoldOption[] = []): MoldOption {
  const all = getAllMoldCatalog(customMolds);
  return (
    all[moldId] ?? {
      id: moldId,
      name: '自定义模具',
      spec: '按 6寸基准',
      factorFrom6Inch: 1.0,
      isCustom: true
    }
  );
}

/**
 * 根据形状与尺寸自动计算自定义模具相对 6寸圆模（直径 15 厘米，底面积约 176.71 平方厘米）的换算倍率
 */
export function computeCustomMoldFactor(
  shape: 'round' | 'rect' | 'custom',
  params: { diameterCm?: number; lengthCm?: number; widthCm?: number; manualFactor?: number }
): { factor: number; spec: string; error?: string } {
  const baseArea = Math.PI * 7.5 * 7.5;
  const raw = shape === 'round' ? ((params.diameterCm ?? 0) / 15) ** 2
    : shape === 'rect' ? (params.lengthCm ?? 0) * (params.widthCm ?? 0) / baseArea : params.manualFactor;
  const edge = (v: number | undefined, max: number) => positive(v) && v >= 5 && v <= max;
  const invalid = shape === 'round' ? !edge(params.diameterCm, 40)
    : shape === 'rect' ? !edge(params.lengthCm, 50) || !edge(params.widthCm, 50)
    : !positive(params.manualFactor) || params.manualFactor < 0.2;
  const error = invalid ? '请填写有效尺寸或倍率。圆模 5–40cm，方模边长 5–50cm，手填 0.2–5 倍。'
    : !positive(raw) || raw < 0.15 || raw > 5 ? '此规格超出换算范围（0.15–5 倍），请分批制作或调整尺寸。' : undefined;
  if (shape === 'round') {
    const d = Math.max(5, Math.min(40, positiveOr(params.diameterCm, 15)));
    const factor = Number(((d / 15) * (d / 15)).toFixed(2));
    return {
      error, factor: Math.max(0.15, Math.min(5, factor)),
      spec: `直径 ${d}厘米圆模`
    };
  }
  if (shape === 'rect') {
    const l = Math.max(5, Math.min(50, positiveOr(params.lengthCm, 18)));
    const w = Math.max(5, Math.min(50, positiveOr(params.widthCm, 18)));
    const factor = Number(((l * w) / baseArea).toFixed(2));
    return {
      error, factor: Math.max(0.15, Math.min(5, factor)),
      spec: `${l}×${w}厘米方模`
    };
  }
  const manual = Math.max(0.15, Math.min(5, positiveOr(params.manualFactor, 1)));
  const rounded = Number(manual.toFixed(2));
  return {
    error, factor: rounded,
    spec: `相对6寸 ×${rounded}`
  };
}

export interface ScaledIngredientResult {
  ingredient: Ingredient;
  amount: number;
  display: string;
  hint: string;
  tweakDeltaLabel?: string;
}

/**
 * 计算目标模具相对配方基准模具的换算倍率（支持用户自定义常备模具）
 */
export function getMoldScaleFactor(
  baseMoldId: MoldId,
  targetMoldId: MoldId,
  customMolds: MoldOption[] = []
): number {
  const catalog = getAllMoldCatalog(customMolds);
  const base = catalog[baseMoldId]?.factorFrom6Inch ?? 1;
  const target = catalog[targetMoldId]?.factorFrom6Inch ?? 1;
  const ratio = target / base;
  return positive(ratio) ? Number(ratio.toFixed(3)) || ratio : 1;
}

/**
 * 换算单条食材用量（支持离散食材如鸡蛋的智能取整提示，以及微调版糖量叠加）
 */
export function scaleIngredient(
  ing: Ingredient,
  factor: number,
  activeTweakLog?: TweakLog | null
): ScaledIngredientResult {
  const safeFactor = factor === 0 ? 0 : positiveOr(factor, 1);
  const base = positiveOr(ing.amount, 0);
  const product = base * safeFactor;
  const rawScaled = Number.isFinite(product) ? product || (base > 0 && safeFactor > 0 ? Number.MIN_VALUE : 0) : base;
  const roundAmount = (value: number) => Number(value.toFixed(2)) || (value > 0 ? Number(value.toPrecision(2)) : 0);
  // 明确写了半个、半片的配方本来就允许分取。原倍数不应改变小数精度。
  const wholeUnits = ing.discrete && Number.isInteger(base);
  let finalAmount = safeFactor === 1 ? base :
    wholeUnits && rawScaled > 0 ? Math.max(1, Math.round(rawScaled)) : roundAmount(rawScaled);
  let hint = ing.note ?? '';
  if (safeFactor !== 1 && /[0-9一二两三四五六七八九十半]\s*(?:个|枚|颗|片|条|勺|张|克|g|毫升|ml|只|根)/i.test(hint)) {
    hint = hint.split(/[，,；;。]/).filter(p => !/[0-9一二两三四五六七八九十半]\s*(?:个|枚|颗|片|条|勺|张|克|g|毫升|ml|只|根)/i.test(p)).join('，');
  }
  let tweakDeltaLabel: string | undefined;

  if (wholeUnits && rawScaled > 0 && Math.abs(rawScaled - finalAmount) >= 0.15) {
    const eggWeightHint = /蛋清|蛋白|蛋黄/.test(ing.name) ? '分蛋单独取用，不按全蛋液折重' :
      /^(鸡蛋|全蛋)$/.test(ing.name) ? '按实际蛋重换算，分蛋做法请分别称取蛋白和蛋黄' : '';
    hint = `原算 ${rawScaled.toFixed(1)} → 取 ${finalAmount}${ing.unit}${eggWeightHint ? `（${eggWeightHint}）` : ''}`;
  }

  if (canAdjustSugar(ing) && activeTweakLog && (!activeTweakLog.sugarId || ing.id === activeTweakLog.sugarId) && rawScaled > 0) {
    const delta = Math.max(-rawScaled, activeTweakLog.sugarDelta * safeFactor / positiveOr(activeTweakLog.sugarScale, 1));
    const adjusted = rawScaled + delta;
    if (Number.isFinite(adjusted) && Number.isFinite(delta) && delta !== 0) {
      finalAmount = roundAmount(Math.max(0, adjusted));
      const displayedDelta = Math.sign(delta) * roundAmount(Math.abs(delta));
      tweakDeltaLabel = displayedDelta > 0 ? `+${displayedDelta}g` : `${displayedDelta}g`;
    }
  }

  return {
    ingredient: ing,
    amount: finalAmount,
    display: `${finalAmount}${ing.unit}`,
    hint,
    tweakDeltaLabel
  };
}

export function sugarAtScale(recipe: Recipe, factor: number, log?: TweakLog | null) {
  const sugar = recipe.ingredients.find(canAdjustSugar);
  if (!sugar) return undefined;
  const base = scaleIngredient(sugar, factor).amount;
  const actual = scaleIngredient(sugar, factor, log).amount;
  return { id: sugar.id, name: sugar.name, base, actual, delta: Number((actual - base).toFixed(2)) };
}

export interface CalibratedBakeParams {
  recommendedTemp: number;
  baseTemp: number;
  recommendedMins: number;
  baseMins: number;
  source: 'tweak' | 'oven' | 'base';
  explanation: string;
}

export function hasBakeSettings(r: Recipe) {
  return !r.noOven && !r.heatWarning && validTemp(r.baseTemp) && (!r.isAiGenerated || positive(r.baseBakeMinutes));
}

/**
 * 计算实际建议烘烤温度与时长
 * 优先级：个人微调版实测温度 > 我的烤箱全局温差自动校准 > 原方标准温度
 */
export function calculateRecommendedBakeParams(
  recipe: Recipe,
  oven: OvenProfile,
  activeTweakLog?: TweakLog | null,
  useMyTweak = true
): CalibratedBakeParams | null {
  if (!hasBakeSettings(recipe) || !validTemp(recipe.baseTemp)) return null;

  const baseTemp = recipe.baseTemp;
  const baseMins = positiveOr(recipe.baseBakeMinutes, 30);

  if (useMyTweak && validTemp(activeTweakLog?.actualTemp) && activeTweakLog) {
    const stageSec = activeTweakLog.snapshot?.timers
      .filter(t => t.role === 'stage' && !recipe.retiredTimerIds?.includes(t.id))
      .reduce((sum,t) => sum + t.seconds, 0) ?? 0;
    const mins = hasBakeStages(recipe) ? (stageSec ? Number((stageSec / 60).toFixed(2)) : baseMins) :
      positiveOr(activeTweakLog.actualMins, baseMins);
    const diff = activeTweakLog.actualTemp - baseTemp;
    const diffStr = diff === 0 ? '同原方' : (diff > 0 ? `+${diff}℃` : `${diff}℃`);
    return {
      recommendedTemp: activeTweakLog.actualTemp,
      baseTemp,
      recommendedMins: mins,
      baseMins,
      source: 'tweak',
      explanation: `采用你的微调版（原方 ${baseTemp}℃，设温调整 ${diffStr}）`
    };
  }

  if (recipe.heatSource !== 'airFryer' && oven.autoCalibrate && Number.isFinite(oven.offsetC) && oven.offsetC !== 0) {
    const calibrated = Math.max(80, Math.min(250, baseTemp - oven.offsetC));
    const offsetDesc = oven.offsetC > 0 ? `偏高 ${oven.offsetC}℃ 自动减温` : `偏低 ${Math.abs(oven.offsetC)}℃ 自动升温`;
    return {
      recommendedTemp: calibrated,
      baseTemp,
      recommendedMins: baseMins,
      baseMins,
      source: 'oven',
      explanation: `原方 ${baseTemp}℃ · 按「${oven.name}」${offsetDesc}`
    };
  }

  return {
    recommendedTemp: baseTemp,
    baseTemp,
    recommendedMins: baseMins,
    baseMins,
    source: 'base',
    explanation: `使用原方标准温度 ${baseTemp}℃`
  };
}

/**
 * 针对单步烤箱温度做同样的优先级校准（例如预热温度）
 */
export function calibrateStepOvenTemp(
  stepBaseTemp: number,
  recipe: Recipe,
  oven: OvenProfile,
  activeTweakLog?: TweakLog | null,
  useMyTweak = true
): number {
  const params = calculateRecommendedBakeParams(recipe, oven, activeTweakLog, useMyTweak);
  if (!validTemp(stepBaseTemp)) return params?.recommendedTemp ?? 170;
  if (!params) return stepBaseTemp;
  const delta = params.source === 'oven' ? -oven.offsetC : params.recommendedTemp - params.baseTemp;
  return Math.max(80, Math.min(250, stepBaseTemp + delta));
}

/**
 * 防绕晕测温反推器：输入旋钮设定温度与温度计实测温度，返回标准 5℃ 步进温差值
 * 正数 = 炉内实测偏高；负数 = 炉内实测偏低
 */
export function computeMeasuredOvenOffset(dialTemp: number, measuredTemp: number): number {
  if (!positive(dialTemp) || !positive(measuredTemp)) return 0;
  const rawDiff = measuredTemp - dialTemp;
  const rounded = Math.round(rawDiff / 5) * 5;
  return Math.max(-30, Math.min(30, rounded));
}

/**
 * 仅在明确提供温度计读数时，计算与旋钮实设温度之间的差异。
 */
export function detectOvenDriftSuggestion(
  recipe: Recipe, oven: OvenProfile, activeLog?: TweakLog | null, measuredTemp?: number
): number | null {
  if (recipe.noOven || recipe.heatSource === 'airFryer' || !validTemp(activeLog?.actualTemp) || !validTemp(measuredTemp)) return null;
  const offset = computeMeasuredOvenOffset(activeLog.actualTemp, measuredTemp);
  return offset === oven.offsetC ? null : offset;
}

export function formatMMSS(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
