import type { AiServiceConfig, AppPersistedState, OvenProfile, RecipeTweakRecord } from '../types/baking';
import { RECIPES } from '../data/recipes';
import { BUILTIN_MOLD_IDS, SERVING_IDS } from './bakingMath';
import { logger } from './logger';
import { MAX_IMAGE_DATA_URL_LENGTH } from './imageUtils';

export const STORAGE_KEY = 'bakelite_app_state_v2';
export const CURRENT_SCHEMA_VERSION = 3;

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
export const DEFAULT_IMAGE_BASE_URL = (import.meta.env.VITE_BAKELITE_IMAGE_BASE_URL || '').trim();
export const DEFAULT_IMAGE_MODEL = (import.meta.env.VITE_BAKELITE_IMAGE_MODEL || '').trim() || 'gpt-image-2.6-flare';

export function createDefaultAiConfig(): AiServiceConfig {
  const imageBaseUrl = (import.meta.env.VITE_BAKELITE_IMAGE_BASE_URL || '').trim();
  const imageModel = (import.meta.env.VITE_BAKELITE_IMAGE_MODEL || '').trim() || 'gpt-image-2.6-flare';
  return {
    baseUrl: DEFAULT_ZHIPU_BASE_URL,
    apiKey: (import.meta.env.VITE_BAKELITE_ZHIPU_KEY || '').trim(),
    model: DEFAULT_ZHIPU_MODEL,
    enableWebSearch: true,
    imageBaseUrl,
    imageApiKey: imageBaseUrl ? (import.meta.env.VITE_BAKELITE_IMAGE_KEY || '').trim() : '',
    imageModel
  };
}

/**
 * 合并用户本地保存的 AI 配置与内置开箱即用默认配置：
 * - 若用户未填写对话或生图密钥，自动回落至内置智谱 + 封面生图默认配置（覆盖升级也开箱即用）；
 * - 若用户已手动填入自己的 DeepSeek 或其它密钥，则完整保留用户配置。
 */
export function mergeAiConfigWithDefaults(saved?: Partial<AiServiceConfig> | null): AiServiceConfig {
  const defaults = createDefaultAiConfig();
  if (!saved || typeof saved !== 'object') return defaults;

  const apiKey = str(saved.apiKey).trim();
  const imageApiKey = str(saved.imageApiKey).trim();
  const baseUrl = str(saved.baseUrl).trim();
  const imageBaseUrl = str(saved.imageBaseUrl).trim();
  const model = str(saved.model).trim();
  const builtin = !baseUrl || baseUrl === defaults.baseUrl;
  const builtinImage = !!defaults.imageBaseUrl && (!imageBaseUrl || imageBaseUrl === defaults.imageBaseUrl);
  return {
    baseUrl: baseUrl || defaults.baseUrl,
    apiKey: apiKey || (builtin ? defaults.apiKey : ''),
    model: builtin && (!model || (model === 'glm-4-flash' && (!apiKey || apiKey === defaults.apiKey)))
      ? defaults.model : model || 'deepseek-chat',
    enableWebSearch: bool(saved.enableWebSearch, defaults.enableWebSearch),
    imageBaseUrl: imageBaseUrl || defaults.imageBaseUrl,
    imageApiKey: imageApiKey || (builtinImage ? defaults.imageApiKey : ''),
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
  if (!ownedMoldIds.length) ownedMoldIds.push('round_6');
  const defaultMoldId = str(oven.defaultMoldId);
  const customRecipes: AppPersistedState['customRecipes'] = [];
  const recipes = new Map(RECIPES.map(recipe => [recipe.id, recipe]));
  for (const r of rows(data.customRecipes)) {
    const id = str(r.id);
    const ingredientIds = new Set<string>();
    const ingredients = rows(r.ingredients).flatMap(i => {
      const ingredientId = str(i.id);
      if (!ingredientId.trim() || ingredientIds.has(ingredientId) || !str(i.name).trim() || !pos(i.amount)) return [];
      ingredientIds.add(ingredientId);
      return [{ ...i, id: ingredientId, name: str(i.name), unit: str(i.unit, 'g'), amount: num(i.amount, 0) }];
    });
    const steps = rows(r.steps).filter(step => str(step.instruction).trim()).map((step, index) => {
      const visual = record(step.visual);
      const timer = record(step.timerPreset);
      const phase = str(step.phase) || String(index + 1);
      return { ...step, index: index + 1, phase, warn: str(step.warn) || undefined,
        ingredientIds: strings(step.ingredientIds).filter(key => ingredientIds.has(key)),
        timerPreset: timer && pos(timer.seconds) ? { id: str(timer.id) || String(index + 1), label: str(timer.label, phase),
          seconds: num(timer.seconds, 0), theme: timer.theme === 'oven' ? 'oven' : 'rest' } : undefined,
        visual: { label: str(visual?.label, phase), cue: str(visual?.cue),
          illustrationKey: str(visual?.illustrationKey, 'fold_good'), termKey: str(visual?.termKey) || undefined },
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
        stepIndex: Math.min(steps.length, Math.max(1, Math.trunc(num(fields.stepIndex, 1)))) }; }), steps
    } as AppPersistedState['customRecipes'][number];
    recipes.set(id, recipe);
    customRecipes.push(recipe);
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
      return [{ id: logId, date: str(log.date), runNo: Math.max(1, Math.trunc(num(log.runNo, 1))),
        statusTag: log.statusTag, isPerfect: bool(log.isPerfect), moldId: recipeMoldIds.has(str(log.moldId)) ? str(log.moldId) : 'round_6',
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
  const recipe = recipes.get(str(savedSession?.recipeId));
  const stepIdx = num(savedSession?.stepIdx, -1);
  const session = recipe && savedSession && recipeMoldIds.has(str(savedSession.moldId)) &&
    Number.isInteger(stepIdx) && stepIdx >= 0 && stepIdx < recipe.steps.length ? {
      recipeId: recipe.id, moldId: str(savedSession.moldId), stepIdx, useMyTweak: bool(savedSession.useMyTweak),
      suspended: bool(savedSession.suspended), startedAt: str(savedSession.startedAt),
      checkedIngredientIds: strings(savedSession.checkedIngredientIds).filter(id => recipe.ingredients.some(i => i.id === id))
    } : null;
  return { version: CURRENT_SCHEMA_VERSION, onboardingDone: bool(data.onboardingDone), tweaks, customRecipes, works, session,
    aiConfig: mergeAiConfigWithDefaults(record(data.aiConfig)), oven: {
      name: str(oven.name).trim() || defaults.name, offsetC: Math.max(-30, Math.min(30, num(oven.offsetC, 0))),
      calibrated: bool(oven.calibrated), autoCalibrate: bool(oven.autoCalibrate, defaults.autoCalibrate), customMolds, ownedMoldIds,
      defaultMoldId: ownedMoldIds.includes(defaultMoldId) ? defaultMoldId : ownedMoldIds[0],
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

export type SaveAppStateResult = { ok: true } | { ok: false; reason: 'quota' | 'unavailable'; error: string };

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

export function exportBackupJson(state: AppPersistedState): string {
  // 导出备份时主动脱敏，不把 API Key 明文写进分享备份文件
  const sanitized: AppPersistedState = {
    ...state,
    aiConfig: {
      ...state.aiConfig,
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
): { ok: true; state: AppPersistedState } | { ok: false; error: string } {
  try {
    const parsed = record(JSON.parse(rawJson));
    const data = record(parsed?.data ?? parsed);
    const oven = record(data?.oven);
    if (!data || !oven) return { ok: false, error: '备份文件格式不正确，缺少有效的烤箱档案字段' };
    return { ok: true, state: normalizeState({ ...data, onboardingDone: true }, oven) };
  } catch {
    return { ok: false, error: 'JSON 解析失败，请确认选择的是甜帮帮导出的备份文件' };
  }
}
