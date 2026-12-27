import { readPlans } from './mealPlan';
import { readPantry } from './pantry';
import type { CookingSession, FormulaSnapshot, LegacyProgress, Recipe, TimerPreset } from '../types/baking';
import { matchesRecipe } from './formula';
import { isPreviewSnapshot, legacyChecks, recipeHistory, RECIPE_REVISION } from './recipeHistory';
import { prepareRecipe } from './recipeModel';
import type { AiServiceConfig, AppPersistedState, OvenProfile, RecipeTweakRecord } from '../types/baking';
import { readTimers } from './timers';
import { RECIPES } from '../data/recipes';
import { BUILTIN_MOLD_IDS, SERVING_IDS } from './bakingMath';
import { logger } from './logger';
import { MAX_IMAGE_DATA_URL_LENGTH } from './imageUtils';

export const STORAGE_KEY = 'bakelite_app_state_v2';
export const CURRENT_SCHEMA_VERSION = 4;
export const MAX_BACKUP_BYTES = 200 * 1024 * 1024;

export function createDefaultOvenProfile(): OvenProfile {
  return {
    name: '我的家用烤箱',
    offsetC: 0,
    calibrated: false,
    autoCalibrate: true,
    traits: [],
    ownedMoldIds: ['round_6'],
    customMolds: [],
    defaultMoldId: 'round_6',
    prefs: {
      keepAwake: true,
      volumeFlip: true,
      voiceReady: true
    },
    colorosBatteryChecked: false
  };
}

export const DEFAULT_ZHIPU_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
export const DEFAULT_ZHIPU_MODEL = 'glm-5.3-flash';
export const DEFAULT_ZHIPU_FREE_MODELS = ['glm-4-flash-250414', 'glm-4-flash'] as const;
export const DEFAULT_IMAGE_BASE_URL = '';
export const DEFAULT_IMAGE_MODEL = 'gpt-image-2.6-flare';

export function createDefaultAiConfig(): AiServiceConfig {
  return {
    baseUrl: DEFAULT_ZHIPU_BASE_URL,
    apiKey: '',
    model: DEFAULT_ZHIPU_MODEL,
    enableWebSearch: true,
    imageBaseUrl: DEFAULT_IMAGE_BASE_URL,
    imageApiKey: '',
    imageModel: DEFAULT_IMAGE_MODEL
  };
}

// 旧版本没有记录凭据来源。只在设置页保留原值，逐项确认前所有联网入口都拿不到密钥。
export function usableAiConfig(config: AiServiceConfig): AiServiceConfig {
  return {
    ...config,
    apiKey: config.chatKeyConfirmed ? config.apiKey : '',
    imageApiKey: config.imageKeyConfirmed ? config.imageApiKey : ''
  };
}

export function mergeAiConfigWithDefaults(saved?: Partial<AiServiceConfig> | null): AiServiceConfig {
  const defaults = createDefaultAiConfig();
  if (!saved || typeof saved !== 'object') return defaults;

  const apiKey = str(saved.apiKey).trim();
  const imageApiKey = str(saved.imageApiKey).trim();
  const baseUrl = str(saved.baseUrl).trim();
  const imageBaseUrl = str(saved.imageBaseUrl).trim();
  const model = str(saved.model).trim();
  const builtin = !baseUrl || baseUrl === defaults.baseUrl;
  return {
    baseUrl: baseUrl || defaults.baseUrl,
    apiKey,
    chatKeyConfirmed: apiKey && saved.chatKeyConfirmed === true ? true : undefined,
    model: builtin && (!model || (model === 'glm-4-flash' && (!apiKey || apiKey === defaults.apiKey)))
      ? defaults.model : model || 'deepseek-chat',
    enableWebSearch: bool(saved.enableWebSearch, defaults.enableWebSearch),
    imageBaseUrl: imageBaseUrl || defaults.imageBaseUrl,
    imageApiKey,
    imageKeyConfirmed: imageApiKey && saved.imageKeyConfirmed === true ? true : undefined,
    imageModel: str(saved.imageModel).trim() || defaults.imageModel
  };
}

/** 首次安装保持 100% 干净空态，绝不预置虚假个人制作记录 */
export function createDefaultTweaks(): Record<string, RecipeTweakRecord> {
  return {};
}

export function createInitialState(): AppPersistedState {
  return {
    version: CURRENT_SCHEMA_VERSION,
    onboardingDone: false,
    oven: createDefaultOvenProfile(),
    tweaks: createDefaultTweaks(),
    customRecipes: [],
    works: [],
    aiConfig: createDefaultAiConfig(),
    session: null
  };
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const str = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const bool = (value: unknown, fallback = false) => typeof value === 'boolean' ? value : fallback;
const num = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const pos = (value: unknown) => num(value, 0) > 0;
const rows = (value: unknown) => Array.isArray(value) ? value.flatMap(item => { const row = record(item); return row ? [row] : []; }) : [];
const strings = (value: unknown): string[] => Array.isArray(value)
  ? [...new Set(value.filter((item): item is string => typeof item === 'string' && !!item.trim()))] : [];
const tags = ['完美定版', '略甜', '烤色偏深', '内部偏湿', '略干偏硬', '翻车复盘'] as const;
const isTag = (value: unknown): value is typeof tags[number] => tags.some(tag => tag === value);

function readPreset(raw: unknown, index: number, phase: string): TimerPreset | undefined {
  const t = record(raw);
  if (!t || !pos(t.seconds) || !Number.isSafeInteger(t.seconds)) return undefined;
  return {
    id: str(t.id) || String(index + 1), label: str(t.label) || phase, seconds: num(t.seconds, 0),
    theme: t.theme === 'oven' ? 'oven' : 'rest',
    role: t.role === 'preheat' || t.role === 'main' || t.role === 'stage' ? t.role : 'step'
  };
}

function readSnapshot(value: unknown, recipe: Recipe | undefined): FormulaSnapshot | undefined {
  const s = record(value);
  if (!recipe || !s || !pos(s.scale) || !str(s.moldName) || !Array.isArray(s.quantities) || !Array.isArray(s.timers)) return;
  const quantities = rows(s.quantities).flatMap(i => {
    if (!str(i.id) || !str(i.name) || !str(i.unit) || num(i.amount, -1) < 0) return [];
    return [{ id: str(i.id), name: str(i.name), unit: str(i.unit), amount: num(i.amount, 0) }];
  });
  const timers = rows(s.timers).flatMap((t, index) => {
    if (!Number.isSafeInteger(t.seconds)) return [];
    const preset = readPreset(t, index, '');
    return preset && pos(t.step) && Number.isInteger(t.step) && str(t.id) ? [{ ...preset, step: num(t.step, 1) }] : [];
  });
  if (!quantities.length || quantities.length !== s.quantities.length || timers.length !== s.timers.length ||
    new Set(quantities.map(i => i.id)).size !== quantities.length || new Set(timers.map(t => t.id)).size !== timers.length) return;
  const snapshot = { scale: num(s.scale, 1), moldName: str(s.moldName), quantities, timers,
    temperature: pos(s.temperature) ? num(s.temperature, 0) : undefined,
    minutes: pos(s.minutes) ? num(s.minutes, 0) : undefined,
    sugarDelta: num(s.sugarDelta, 0), workId: str(s.workId) || undefined };
  return matchesRecipe(snapshot,recipe) || isPreviewSnapshot(snapshot,recipe) ? snapshot : undefined;
}

function readLegacyProgress(raw: unknown, recipe: Recipe): LegacyProgress | undefined {
  const data = record(raw);
  const history = recipeHistory(recipe.id);
  if (!data || !history || (data.revision !== '1.8.1' && data.revision !== '2.0.0-rc') ||
      !Number.isInteger(data.stepIdx) || num(data.stepIdx,-1) < 0 || num(data.stepIdx,-1) >= history.steps ||
      !Array.isArray(data.checkedIngredientIds)) return;
  const checkedIngredientIds = strings(data.checkedIngredientIds);
  if (checkedIngredientIds.length !== data.checkedIngredientIds.length ||
      !checkedIngredientIds.every(id => history.ingredients.some(row => row[0] === id))) return;
  const snapshot = readSnapshot(data.snapshot,recipe);
  if (data.revision === '2.0.0-rc'
    ? !snapshot || !isPreviewSnapshot(snapshot,recipe)
    : data.snapshot != null) return;
  return { revision:data.revision, stepIdx:num(data.stepIdx,0), checkedIngredientIds, snapshot };
}

function isImageDataUrl(value: string): boolean {
  if (value.length > MAX_IMAGE_DATA_URL_LENGTH ||
      !/^data:image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/]+={0,2}$/i.test(value)) return false;
  const length = value.length - value.indexOf(',') - 1;
  return value.endsWith('=') ? length % 4 === 0 : length % 4 !== 1;
}

function normalizeCoverImage(value: unknown): string | undefined {
  const cover = str(value);
  if (isImageDataUrl(cover)) return cover;
  if (cover.length > 4096) return undefined;
  if (/^\/recipes\/[a-z0-9_-]+\.(?:webp|jpe?g|png|gif|avif)$/i.test(cover)) return cover;
  if (/^https:\/\//i.test(cover)) {
    try {
      const url = new URL(cover);
      if (url.hostname && !url.username && !url.password) return cover;
    } catch { /* 非法 URL 使用默认封面 */ }
  }
  return undefined;
}

function normalizeState(data: Record<string, unknown>, oven: Record<string, unknown>): AppPersistedState {
  const defaults = createDefaultOvenProfile();
  const prefs = record(oven.prefs);
  const moldIds = new Set<string>(BUILTIN_MOLD_IDS);
  const reservedServingIds = new Set<string>(SERVING_IDS);
  const customMolds: OvenProfile['customMolds'] = [];
  for (const m of rows(oven.customMolds)) {
    const id = str(m.id);
    const factor = num(m.factorFrom6Inch, 0);
    if (!id.trim() || moldIds.has(id) || reservedServingIds.has(id) || Object.hasOwn(Object.prototype, id) || !str(m.name).trim() || factor <= 0) continue;
    moldIds.add(id);
    customMolds.push({ id, name: str(m.name), spec: str(m.spec), factorFrom6Inch: factor, isCustom: true,
      shape: m.shape === 'round' || m.shape === 'rect' || m.shape === 'custom' ? m.shape : undefined });
  }
  const recipeMoldIds = new Set<string>([...moldIds, ...SERVING_IDS]);
  const ownedMoldIds = strings(oven.ownedMoldIds).filter(id => moldIds.has(id));
  if (!ownedMoldIds.length && !(Array.isArray(oven.ownedMoldIds) && oven.ownedMoldIds.length === 0)) ownedMoldIds.push('round_6');
  const defaultMoldId = str(oven.defaultMoldId);
  const customRecipes: AppPersistedState['customRecipes'] = [];
  const recipes = new Map(RECIPES.map(recipe => [recipe.id, recipe]));
  for (const r of rows(data.customRecipes)) {
    const id = str(r.id);
    const ingredientIds = new Set<string>();
    const missingUnits: string[] = [];
    const ingredients = rows(r.ingredients).flatMap(i => {
      const ingredientId = str(i.id);
      if (!ingredientId.trim() || !str(i.name).trim() || !pos(i.amount)) return [];
      let uniqueId = ingredientId;
      let suffix = 2;
      while (ingredientIds.has(uniqueId)) uniqueId = ingredientId + '_' + suffix++;
      ingredientIds.add(uniqueId);
      const unit = str(i.unit);
      if (!unit.trim()) missingUnits.push(str(i.name));
      return [{ ...i, id: uniqueId, name: str(i.name), unit: unit.trim() ? unit : '单位待核对', amount: num(i.amount, 0) }];
    });
    const steps = rows(r.steps).filter(step => str(step.instruction).trim()).map((step, index) => {
      const visual = record(step.visual);
      const timer = record(step.timerPreset);
      const phase = str(step.phase) || String(index + 1);
      return { ...step, index: index + 1, phase, warn: str(step.warn) || undefined,
        ovenTempBase: pos(step.ovenTempBase) ? num(step.ovenTempBase,0) : undefined,
        ingredientIds: strings(step.ingredientIds).filter(key => ingredientIds.has(key)),
        timerPreset: readPreset(timer, index, phase),
        additionalTimers: rows(step.additionalTimers).flatMap((t, n) => readPreset(t, n, phase) ?? []),
        visual: { label: str(visual?.label, phase), cue: str(visual?.cue),
          illustrationKey: str(visual?.illustrationKey, 'text'), termKey: str(visual?.termKey) || undefined },
        termInline: record(step.termInline) && typeof record(step.termInline)?.text === 'string' &&
          typeof record(step.termInline)?.key === 'string' ? step.termInline : undefined };
    });
    if (!id.trim() || recipes.has(id) || Object.hasOwn(Object.prototype, id) || !str(r.name).trim() || !ingredients.length || !steps.length) continue;
    const category = ['蛋糕','芝士','饼干','泡芙塔派','布丁慕斯','面包司康','中式糕点','中式糖水','糖果小吃','免烤箱','家常料理'].includes(str(r.category))
      ? r.category
      : '蛋糕';
    const recipeKind = r.recipeKind === 'culinary' ? 'culinary'
      : r.recipeKind === 'baking' ? 'baking'
      : category === '家常料理' ? 'culinary' : undefined;
    const defaultBaseMold = recipeKind === 'culinary' ? 'serving_2' : 'round_6';
    const baseMoldId = recipeMoldIds.has(str(r.baseMoldId)) ? str(r.baseMoldId) : defaultBaseMold;
    const recipe = { ...r, id, name: str(r.name), subtitle: str(r.subtitle), sourceNote: str(r.sourceNote) || undefined,
      reviewNote: [str(r.reviewNote), missingUnits.length ? missingUnits.join('、') + '缺少单位，请先核对原方。' : '']
        .filter(Boolean).join(' ') || undefined, heatWarning: str(r.heatWarning) || undefined,
      baseTemp: pos(r.baseTemp) ? num(r.baseTemp,0) : undefined,
      baseBakeMinutes: pos(r.baseBakeMinutes) ? num(r.baseBakeMinutes,0) : undefined,
      retiredTimerIds: Array.isArray(r.retiredTimerIds) ? strings(r.retiredTimerIds) : undefined,
      heatSource: r.heatSource === 'airFryer' ? 'airFryer' : undefined,
      category,
      ...(recipeKind ? { recipeKind } : {}),
      difficulty: r.difficulty === 2 || r.difficulty === 3 ? r.difficulty : 1, totalMinutes: pos(r.totalMinutes) ? r.totalMinutes : 45,
      coverImage: normalizeCoverImage(r.coverImage), noOven: bool(r.noOven), isAiGenerated: bool(r.isAiGenerated),
      coverKey: ['chiffon','basque','cookie','pudding','tiramisu','savory'].includes(str(r.coverKey))
        ? r.coverKey
        : (recipeKind === 'culinary' ? 'savory' : 'chiffon'),
      tools: strings(r.tools), baseMoldId, supportedMoldIds: [...new Set([baseMoldId, ...strings(r.supportedMoldIds).filter(key => recipeMoldIds.has(key))])],
      ingredients: ingredients.map(i => { const fields = i as Record<string, unknown>; return { ...i,
        note: str(fields.note) || undefined, discrete: bool(fields.discrete), isSugar: bool(fields.isSugar),
        stepIndex: fields.stepIndex === 0 ? 0 : Math.min(steps.length, Math.max(1, Math.trunc(num(fields.stepIndex, 1)))) }; }), steps
    } as AppPersistedState['customRecipes'][number];
    const prepared = prepareRecipe(recipe);
    recipes.set(id, prepared);
    customRecipes.push(prepared);
  }
  const tweaks: AppPersistedState['tweaks'] = {};
  for (const [id, value] of Object.entries(record(data.tweaks) ?? {})) {
    const entry = record(value);
    if (!recipes.has(id)) continue;
    const logIds = new Set<string>();
    const logs: RecipeTweakRecord['logs'] = rows(entry?.logs).flatMap(log => {
      const logId = str(log.id);
      if (!logId.trim() || logIds.has(logId) || !isTag(log.statusTag)) return [];
      logIds.add(logId);
      const snapshot = readSnapshot(log.snapshot, recipes.get(id));
      return [{ id: logId, date: str(log.date), runNo: Math.max(1, Math.trunc(num(log.runNo, 1))),
        statusTag: log.statusTag, isPerfect: bool(log.isPerfect), moldId: (snapshot && str(log.moldId)) || recipeMoldIds.has(str(log.moldId)) ? str(log.moldId) : 'round_6',
        snapshot, sugarId: str(log.sugarId) || undefined, sugarScale: pos(log.sugarScale) ? num(log.sugarScale, 1) : undefined,
        sugarDelta: num(log.sugarDelta, 0), actualTemp: pos(log.actualTemp) ? num(log.actualTemp, 0) : undefined,
        actualMins: pos(log.actualMins) ? num(log.actualMins, 0) : undefined, note: str(log.note), hasPhoto: bool(log.hasPhoto) }];
    });
    const active = logs.find(log => log.id === entry?.activeLogId) ?? logs[0];
    if (active) Object.defineProperty(tweaks, id, { enumerable: true, configurable: true, writable: true,
      value: { recipeId: id, status: entry?.status === 'finalized' ? 'finalized' : 'tuning', activeLogId: active.id, logs } });
  }
  const workIds = new Set<string>();
  const works: AppPersistedState['works'] = rows(data.works).flatMap(work => {
    const id = str(work.id);
    const photoDataUrl = str(work.photoDataUrl);
    if (!id.trim() || workIds.has(id) || !str(work.title).trim() || !isImageDataUrl(photoDataUrl)) return [];
    workIds.add(id);
    return [{ id, title: str(work.title), photoDataUrl, createdAt: str(work.createdAt), note: str(work.note),
      rating: Math.min(5, Math.max(1, Math.round(num(work.rating, 3)))) as 1 | 2 | 3 | 4 | 5,
      recipeId: str(work.recipeId) || undefined, recipeName: str(work.recipeName) || undefined,
      moldName: str(work.moldName) || undefined, statusTag: isTag(work.statusTag) ? work.statusTag : undefined }];
  });
  const savedSession = record(data.session);
  const isLegacyVersion = typeof data.version === 'number' && Number.isInteger(data.version) &&
    data.version >= 1 && data.version < CURRENT_SCHEMA_VERSION;
  const builtinRecipeIds = new Set(RECIPES.map(r => r.id));
  const recipe = recipes.get(str(savedSession?.recipeId));
  const rawStepIdx = num(savedSession?.stepIdx, -1);
  const snapshot = readSnapshot(savedSession?.snapshot, recipe);
  const history = recipe && builtinRecipeIds.has(recipe.id) ? recipeHistory(recipe.id) : undefined;
  // v2.0.0 升级过的无快照进度也可能已写成 v4，不能只看外层版本。
  const preview = !!(recipe && snapshot && isPreviewSnapshot(snapshot,recipe));
  const pending = !!history && (preview || savedSession?.snapshot == null);
  const original = recipe && readLegacyProgress(savedSession?.legacyProgress,recipe);
  const legacyProgress = original ?? (pending && recipe ? readLegacyProgress({
    revision: preview ? '2.0.0-rc' : '1.8.1', snapshot,
    stepIdx:rawStepIdx, checkedIngredientIds:savedSession?.checkedIngredientIds ?? []
  }, recipe) : undefined);
  const recipeRevision = pending ? legacyProgress?.revision :
    savedSession?.recipeRevision === RECIPE_REVISION ? RECIPE_REVISION : undefined;
  const stepIdx = recipe && (isLegacyVersion || (pending && !!legacyProgress)) && builtinRecipeIds.has(recipe.id) &&
    Number.isInteger(rawStepIdx) && rawStepIdx >= recipe.steps.length
    ? recipe.steps.length - 1
    : rawStepIdx;
  const session: CookingSession | null = recipe && savedSession && (recipeMoldIds.has(str(savedSession.moldId)) || (snapshot && str(savedSession.moldId))) &&
    Number.isInteger(stepIdx) && stepIdx >= 0 && stepIdx < recipe.steps.length ? {
      recipeId: recipe.id, moldId: str(savedSession.moldId), stepIdx, recipeRevision, legacyProgress,
      useMyTweak: bool(savedSession.useMyTweak),
      suspended: bool(savedSession.suspended), startedAt: str(savedSession.startedAt),
      snapshot, sourceLogId: str(savedSession.sourceLogId) || undefined, replay: bool(savedSession.replay) && !!snapshot,
      timers: readTimers(savedSession.timers),
      checkedIngredientIds: pending ? legacyChecks(recipe, strings(savedSession.checkedIngredientIds))
        : strings(savedSession.checkedIngredientIds).filter(id => recipe.ingredients.some(i => i.id === id))
    } : null;
  return { version: CURRENT_SCHEMA_VERSION, onboardingDone: bool(data.onboardingDone), pantry: readPantry(data.pantry), plans: readPlans(data.plans, recipes), tweaks, customRecipes, works, session,
    aiConfig: mergeAiConfigWithDefaults(record(data.aiConfig)), oven: {
      name: str(oven.name).trim() || defaults.name, offsetC: Math.max(-30, Math.min(30, num(oven.offsetC, 0))),
      calibrated: bool(oven.calibrated), autoCalibrate: bool(oven.autoCalibrate, defaults.autoCalibrate), customMolds, ownedMoldIds,
      defaultMoldId: ownedMoldIds.includes(defaultMoldId) ? defaultMoldId : ownedMoldIds[0] ?? '',
      traits: strings(oven.traits).filter((trait): trait is OvenProfile['traits'][number] =>
        ['top_hot', 'dual_control', 'convection', 'slow_preheat'].includes(trait)),
      prefs: { keepAwake: bool(prefs?.keepAwake, defaults.prefs.keepAwake), volumeFlip: bool(prefs?.volumeFlip, defaults.prefs.volumeFlip),
        voiceReady: bool(prefs?.voiceReady, defaults.prefs.voiceReady) }, colorosBatteryChecked: bool(oven.colorosBatteryChecked)
    }
  };
}

export function normalizePersistedRecord(raw: unknown): AppPersistedState | null {
  const data = record(raw);
  if (!data) return null;
  return normalizeState(data, record(data.oven) ?? {});
}

export function loadAppState(): AppPersistedState {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    const data = raw ? record(JSON.parse(raw)) : undefined;
    return data ? normalizeState(data, record(data.oven) ?? {}) : createInitialState();
  } catch {
    logger.error('Storage', '读取本地状态失败，已安全回退');
    return createInitialState();
  }
}

export type SaveAppStateResult = { ok: true } | { ok: false; reason: 'quota' | 'unavailable' | 'conflict'; error: string };

export function saveAppState(state: AppPersistedState): SaveAppStateResult {
  try {
    if (typeof localStorage === 'undefined') return { ok: false, reason: 'unavailable', error: '本地存储不可用' };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    const name = record(err)?.name;
    const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
    const error = quota ? '本地存储空间已满，本次更改未保存。请删除部分成品照片后重试。' : '本次更改未能写入本地存储。';
    logger.error('Storage', error);
    return { ok: false, reason: quota ? 'quota' : 'unavailable', error };
  }
}

/** 如果规范化会跳过记录，禁止自动迁移覆盖原始数据。 */
export function hasIncompleteRecords(raw: unknown, state: AppPersistedState): boolean {
  const data = record(raw);
  if (!data || !record(data.oven) || (data.version != null &&
      (!Number.isInteger(data.version) || num(data.version,0) < 1 || num(data.version,0) > CURRENT_SCHEMA_VERSION))) return true;
  // 正常 v4 总会写入三类集合。缺失或 null 不能解释为用户主动清空。
  if (data.version === CURRENT_SCHEMA_VERSION &&
    (!Array.isArray(data.works) || !Array.isArray(data.customRecipes) || !record(data.tweaks))) return true;
  const isLegacy = typeof data.version === 'number' && data.version < CURRENT_SCHEMA_VERSION;
  const builtinIds = new Set(RECIPES.map(r => r.id));
  const knownRecipeIds = new Set([...builtinIds, ...state.customRecipes.map(r => r.id)]);
  const knownMoldIds = new Set<string>([...BUILTIN_MOLD_IDS, ...SERVING_IDS, ...state.oven.customMolds.map(m => m.id)]);
  const mismatch = (a: unknown, n: number) =>
    a != null && (!Array.isArray(a) || a.length !== n);
  const recipes = rows(data.customRecipes);
  const logs = record(data.tweaks);
  const session = record(data.session);
  const plans = record(data.plans);
  const pantry = record(data.pantry);
  if (data.pantry != null && (!pantry || !record(pantry.stock) ||
      Object.keys(record(pantry.stock) ?? {}).length !== Object.keys(state.pantry?.stock ?? {}).length ||
      mismatch(pantry.bought, state.pantry?.bought.length ?? 0))) return true;
  if (data.plans != null && (!plans || Object.keys(plans).length !== Object.keys(state.plans ?? {}).length ||
    Object.entries(plans).some(([id, value]) => {
      const plan = record(value);
      const parsed = state.plans?.[id];
      return !plan || !parsed || !record(plan.minutes) || mismatch(plan.done, parsed.done.length) ||
        Object.keys(record(plan.minutes) ?? {}).length !== Object.keys(parsed.minutes).length;
    }))) return true;
  // 只允许已知旧配方中存在的勾选被安全撤下。未知 ID、重复项、异常快照均阻止覆盖。
  const progress = state.session?.legacyProgress;
  const history = recipeHistory(str(session?.recipeId));
  const pending = !!history && (session?.snapshot == null ||
    (state.session?.recipeRevision !== RECIPE_REVISION && !!progress));
  if (session?.legacyProgress != null) {
    const recipe = RECIPES.find(r => r.id === session.recipeId);
    if (!recipe || !readLegacyProgress(session.legacyProgress, recipe)) return true;
  }
  if (session && state.session && history && pending && (!progress ||
    (session.snapshot != null && progress.revision !== '2.0.0-rc') ||
    (session.snapshot == null && progress.revision !== '1.8.1') ||
    num(session.stepIdx,-1) >= history.steps)) return true;
  const legacyCheckedOk = history && pending && !!progress && Array.isArray(session?.checkedIngredientIds) &&
    strings(session.checkedIngredientIds).length === session.checkedIngredientIds.length &&
    strings(session.checkedIngredientIds).every(id => history.ingredients.some(i => i[0] === id));
  // v1.8.1 删除自建配方或自建模具时未同步清理挂起会话；旧版本升级时若悬空 session 结构合法、
  // 仅因对应配方或模具已被删而置空，允许平滑丢弃，避免覆盖升级后永久锁死只读。
  const legacyOrphanSession = isLegacy && !!session && !state.session &&
    !!str(session.recipeId).trim() && !!str(session.moldId).trim() &&
    Number.isInteger(session.stepIdx) && num(session.stepIdx, -1) >= 0 &&
    session.snapshot == null &&
    (session.timers == null || Array.isArray(session.timers)) &&
    (session.checkedIngredientIds == null ||
      (Array.isArray(session.checkedIngredientIds) &&
        session.checkedIngredientIds.every(item => typeof item === 'string' && !!item.trim()))) &&
    (!knownRecipeIds.has(str(session.recipeId)) || !knownMoldIds.has(str(session.moldId)));
  if (session && !legacyOrphanSession && (mismatch(session.timers, state.session?.timers?.length ?? 0) ||
    (!legacyCheckedOk && mismatch(session.checkedIngredientIds, state.session?.checkedIngredientIds.length ?? 0)) ||
    (session.snapshot != null && !state.session?.snapshot))) return true;
  return mismatch(data.works, state.works.length) ||
    mismatch(data.customRecipes, state.customRecipes.length) ||
    mismatch(record(data.oven)?.customMolds, state.oven.customMolds.length) ||
    Boolean(data.session && !state.session && !legacyOrphanSession) ||
    Boolean(data.tweaks != null && !logs) ||
    Object.entries(logs ?? {}).some(([id, t]) => {
      const entry = record(t);
      const saved = entry?.logs;
      if (!entry) return true;
      // v1.8.1 删除自建配方时未同步清理 tweaks[id]，升级旧版本时允许丢弃已删配方的孤儿微调记录，避免永久锁死只读
      if (isLegacy && !knownRecipeIds.has(id) && (saved == null || Array.isArray(saved))) return false;
      return mismatch(saved, state.tweaks[id]?.logs?.length ?? 0) ||
        rows(saved).some((l, i) => l.snapshot != null && !state.tweaks[id]?.logs[i]?.snapshot);
    }) ||
    rows(data.works).some((w, i) => w.photoDataUrl !== state.works[i]?.photoDataUrl) ||
    recipes.some((r, i) => {
      const target = state.customRecipes[i];
      return !target || mismatch(r.ingredients, target.ingredients.length) ||
        (r.baseTemp != null && r.baseTemp !== target.baseTemp) ||
        (r.baseBakeMinutes != null && r.baseBakeMinutes !== target.baseBakeMinutes) ||
        rows(r.ingredients).some((item,n) => {
          const actualId = target.ingredients[n]?.id;
          const legacyDedupRename = isLegacy && typeof item.id === 'string' && !!item.id.trim() &&
            typeof actualId === 'string' && actualId.startsWith(item.id + '_');
          return (item.id !== actualId && !legacyDedupRename) ||
            (data.version === CURRENT_SCHEMA_VERSION && !str(item.unit).trim());
        }) ||
        mismatch(r.steps, target.steps.length) ||
        rows(r.steps).some((source,n) => {
          const step = target.steps[n];
          if (!step) return true;
          const legacyStepIdsOk = isLegacy && Array.isArray(source.ingredientIds) &&
            source.ingredientIds.every(item => typeof item === 'string' && !!item.trim()) &&
            strings(source.ingredientIds).length === step.ingredientIds.length;
          if ((!legacyStepIdsOk && mismatch(source.ingredientIds,step.ingredientIds.length)) ||
              (source.ovenTempBase != null && source.ovenTempBase !== step.ovenTempBase) ||
              (source.timerPreset != null && !step.timerPreset) ||
              mismatch(source.additionalTimers,step.additionalTimers?.length ?? 0)) return true;
          const ids = [step.timerPreset, ...(step.additionalTimers ?? [])].flatMap(t => t ? [t.id] : []);
          return ids.length !== new Set(ids).size;
        }) ||
        (/^(data:|idb-media:\/\/)/i.test(str(r.coverImage)) && target.coverImage !== r.coverImage);
    });
}

/** 备份只带服务地址与偏好，恢复时使用本设备配置，绝不将本机密钥移到其他地址。 */
export function restoreLocalServices(incoming: AppPersistedState, current: AiServiceConfig): AppPersistedState {
  const saved = incoming.aiConfig;
  const baseUrl = current.apiKey ? current.baseUrl : saved.baseUrl;
  const imageBaseUrl = current.imageApiKey ? current.imageBaseUrl : saved.imageBaseUrl;
  return { ...incoming, aiConfig: mergeAiConfigWithDefaults({
    ...saved, baseUrl, imageBaseUrl,
    enableWebSearch: current.apiKey ? current.enableWebSearch : saved.enableWebSearch,
    model: current.apiKey ? current.model : saved.model,
    imageModel: current.imageApiKey ? current.imageModel : saved.imageModel,
    apiKey: current.apiKey, imageApiKey: current.imageApiKey,
    chatKeyConfirmed: current.chatKeyConfirmed, imageKeyConfirmed: current.imageKeyConfirmed
  }) };
}

// 服务地址可能包含登录信息、临时签名或令牌。可疑地址整体省略，避免截断后指向另一接口。
function backupEndpoint(raw: unknown): string {
  const value = str(raw).trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return '';
    return value;
  } catch { return ''; }
}

export function exportBackupJson(state: AppPersistedState): string {
  // 导出备份时主动脱敏，不把 API Key 明文写进分享备份文件
  const sanitized: AppPersistedState = {
    ...state,
    aiConfig: {
      baseUrl: backupEndpoint(state.aiConfig.baseUrl), model: state.aiConfig.model,
      imageBaseUrl: backupEndpoint(state.aiConfig.imageBaseUrl), imageModel: state.aiConfig.imageModel,
      enableWebSearch: state.aiConfig.enableWebSearch,
      apiKey: '',
      imageApiKey: ''
    }
  };
  return JSON.stringify(
    {
      app: '甜帮帮',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: sanitized
    },
    null,
    2
  );
}

export function parseBackupJson(
  rawJson: string
): { ok: true; state: AppPersistedState; incomplete: boolean } | { ok: false; error: string } {
  try {
    const parsed = record(JSON.parse(rawJson));
    if (!parsed || (parsed.app !== undefined && !['轻焙 BakeLite', '轻焙', 'BakeLite', '甜圈圈', '甜帮帮'].includes(str(parsed.app)))) {
      return { ok: false, error: '请选择甜帮帮或旧版轻焙、甜圈圈导出的备份' };
    }
    const data = record('data' in parsed ? parsed.data : parsed);
    if (data?.app !== undefined && !['轻焙 BakeLite', '轻焙', 'BakeLite', '甜圈圈', '甜帮帮'].includes(str(data.app))) {
      return { ok: false, error: '备份应用标记不匹配' };
    }
    for (const v of [parsed.schemaVersion, data?.version]) {
      if (v !== undefined && (!Number.isInteger(v) || num(v, 0) < 1 || num(v, 0) > CURRENT_SCHEMA_VERSION))
        return { ok: false, error: '备份版本不受支持，请先确认应用版本' };
    }
    if (!['works', 'tweaks', 'customRecipes', 'onboardingDone', 'session', 'plans', 'pantry'].some(k => data && k in data)) {
      return { ok: false, error: '缺少可识别的甜帮帮数据' };
    }
    const oven = record(data?.oven);
    if (!data || !oven) return { ok: false, error: '备份文件格式不正确，缺少有效的烤箱档案字段' };
    const config = record(data.aiConfig);
    const state = normalizeState({ ...data, aiConfig: { ...config, apiKey: '', imageApiKey: '',
      baseUrl: backupEndpoint(config?.baseUrl), imageBaseUrl: backupEndpoint(config?.imageBaseUrl) }, onboardingDone: true }, oven);
    const mismatchedVersion = parsed.schemaVersion !== undefined && data.version !== undefined &&
      parsed.schemaVersion !== data.version;
    return { ok: true, state, incomplete: mismatchedVersion ||
      hasIncompleteRecords({ ...data, version: data.version ?? parsed.schemaVersion }, state) };
  } catch {
    return { ok: false, error: 'JSON 解析失败，请确认选择的是甜帮帮导出的备份文件' };
  }
}
