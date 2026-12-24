import { prepareRecipe } from './recipeModel';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type {
  AiServiceConfig,
  Ingredient,
  MoldId,
  Recipe,
  RecipeCategory,
  RecipeStep,
  TermKey
} from '../types/baking';
import { RECIPES } from '../data/recipes';
import { compressImageBlobToDataUrl } from './imageUtils';
import { buildRagContextForDeepSeek } from './ragEngine';
import { logger } from './logger';

export interface AiGenerationResult {
  recipe: Recipe;
  auditNotes: string[];
  imageStatus: 'generated' | 'fallback';
  ragSourcesUsed?: string[];
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type AiConsultResult =
  | {
      mode: 'recipe';
      reply: string;
      result: AiGenerationResult;
      ragSourcesUsed: string[];
    }
  | {
      mode: 'chat';
      reply: string;
      suggestedPrompts: string[];
      readyDessertIdea: string | null;
      ragSourcesUsed: string[];
    };

export interface AiRagDiagnosisResult {
  roleTitle: string;
  summary: string;
  rootCauses: string[];
  actionSteps: string[];
  tips: string;
  recommendedRecipeIds: string[];
  ragSourcesUsed: string[];
  reasoning?: string;
  usedWebSearch: boolean;
}

const VALID_CATEGORIES: RecipeCategory[] = [
  '蛋糕',
  '芝士',
  '饼干',
  '泡芙塔派',
  '布丁慕斯',
  '面包司康',
  '中式糕点', '中式糖水', '糖果小吃', '免烤箱'
];

const VALID_MOLDS: MoldId[] = ['round_4', 'round_6', 'round_8', 'toast_450', 'pan_28', 'cup_6'];
const VALID_TERMS: TermKey[] = ['dry_peak', 'emulsify', 'fold_cut', 'butter_soft', 'water_bath'];

function pickFallbackCover(category: RecipeCategory, name: string): {
  coverImage: string;
  coverKey: Recipe['coverKey'];
} {
  const n = name.toLowerCase();
  if (n.includes('提拉米苏')) return { coverImage: '/recipes/tiramisu.webp', coverKey: 'tiramisu' };
  if (n.includes('曲奇') || n.includes('饼干')) return { coverImage: '/recipes/cookie.webp', coverKey: 'cookie' };
  if (n.includes('蛋挞') || n.includes('葡式')) return { coverImage: '/recipes/egg_tart.webp', coverKey: 'pudding' };
  if (n.includes('草莓') || n.includes('奶油杯') || n.includes('慕斯')) {
    return { coverImage: '/recipes/strawberry_mousse.webp', coverKey: 'tiramisu' };
  }
  if (n.includes('苹果') || n.includes('肉桂') || n.includes('燕麦') || n.includes('派')) {
    return { coverImage: '/recipes/apple_pie.webp', coverKey: 'cookie' };
  }
  if (n.includes('生巧')) return { coverImage: '/recipes/nama_chocolate.webp', coverKey: 'tiramisu' };
  if (n.includes('抹茶')) return { coverImage: '/recipes/matcha_basque.webp', coverKey: 'basque' };
  if (n.includes('柠檬') || n.includes('塔') || n.includes('挞')) {
    return { coverImage: '/recipes/lemon_tart.webp', coverKey: 'pudding' };
  }
  if (n.includes('泡芙')) return { coverImage: '/recipes/choux_puff.webp', coverKey: 'pudding' };
  if (n.includes('焦糖') || n.includes('布蕾')) return { coverImage: '/recipes/creme_brulee.webp', coverKey: 'pudding' };
  if (n.includes('布丁') || n.includes('奶冻')) return { coverImage: '/recipes/pudding.webp', coverKey: 'pudding' };
  if (n.includes('布朗尼') || n.includes('巧克力')) return { coverImage: '/recipes/brownie.webp', coverKey: 'basque' };
  if (n.includes('吐司') || n.includes('面包')) return { coverImage: '/recipes/milk_toast.webp', coverKey: 'chiffon' };
  if (n.includes('司康')) return { coverImage: '/recipes/scone.webp', coverKey: 'cookie' };
  if (n.includes('巴斯克') || n.includes('芝士')) return { coverImage: '/recipes/basque.webp', coverKey: 'basque' };
  if (n.includes('蛋糕卷') || n.includes('瑞士卷')) return { coverImage: '/recipes/swiss_roll.webp', coverKey: 'chiffon' };

  switch (category) {
    case '芝士':
      return { coverImage: '/recipes/basque.webp', coverKey: 'basque' };
    case '饼干':
      return { coverImage: '/recipes/cookie.webp', coverKey: 'cookie' };
    case '泡芙塔派':
      return { coverImage: '/recipes/egg_tart.webp', coverKey: 'pudding' };
    case '布丁慕斯':
      return { coverImage: '/recipes/pudding.webp', coverKey: 'pudding' };
    case '面包司康':
      return { coverImage: '/recipes/milk_toast.webp', coverKey: 'chiffon' };
    case '免烤箱':
      return { coverImage: '/recipes/tiramisu.webp', coverKey: 'tiramisu' };
    default:
      return { coverImage: '/recipes/chiffon.webp', coverKey: 'chiffon' };
  }
}

export function extractJsonObject(raw: string): Record<string, unknown> {
  let start = -1;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (depth === 0) {
      if (ch === '{') { start = i; depth = 1; }
    } else if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try { return JSON.parse(raw.slice(start, i + 1)) as Record<string, unknown>; }
      catch { /* 跳过无效片段，继续寻找完整 JSON 对象 */ }
    }
  }
  throw new Error('模型返回内容未包含有效 JSON 结构');
}

/**
 * 本地烘焙科学体检与结构化规范化（防止 AI 幻觉导致翻车）
 */
export function normalizeAndAuditAiRecipe(
  rawObj: Record<string, unknown>,
  userPrompt: string
): { recipe: Recipe; auditNotes: string[]; coverPromptEn: string } {
  const auditNotes: string[] = [];
  const finiteNumber = (value: unknown, fallback: number) => {
    const n = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
    return Number.isFinite(n) ? n : fallback;
  };
  const text = (value: unknown, fallback = '') => typeof value === 'string' ? value.trim() : fallback;
  const ids = new Set<string>();
  const aliases = new Map<string, string[]>();
  const name = text(rawObj.name, userPrompt).slice(0, 24) || 'AI 定制甜品';
  const subtitle = text(rawObj.subtitle, 'AI 联网检索生成 · 已通过本地体检').slice(0, 32);

  const rawCat = text(rawObj.category) as RecipeCategory;
  const category: RecipeCategory = VALID_CATEGORIES.includes(rawCat) ? rawCat : '蛋糕';
  const noOven = rawObj.noOven === true || category === '免烤箱';

  const rawMold = text(rawObj.baseMoldId) as MoldId;
  const baseMoldId: MoldId = VALID_MOLDS.includes(rawMold) ? rawMold : 'round_6';

  const difficultyNum = finiteNumber(rawObj.difficulty, 1);
  const difficulty: 1 | 2 | 3 = difficultyNum >= 3 ? 3 : difficultyNum === 2 ? 2 : 1;

  const totalMinutes = Math.max(10, Math.min(300, Math.round(finiteNumber(rawObj.totalMinutes, 45))));

  let baseTemp = noOven ? undefined : Math.round(finiteNumber(rawObj.baseTemp, 170));
  if (baseTemp !== undefined && (baseTemp < 90 || baseTemp > 240)) {
    auditNotes.push(`烘烤温度 ${baseTemp}℃ 越界，已自动校准至 170℃`);
    baseTemp = 170;
  }

  const baseBakeMinutes = noOven
    ? undefined
    : Math.max(5, Math.min(120, Math.round(finiteNumber(rawObj.baseBakeMinutes, 25))));

  const rawTools = Array.isArray(rawObj.tools) ? rawObj.tools.map((x) => text(x).slice(0, 40)).filter(Boolean) : [];
  const tools = rawTools.length > 0 ? rawTools.slice(0, 4) : noOven ? ['免烤箱', '厨房秤'] : ['烤箱', '厨房秤'];

  const rawIngs = Array.isArray(rawObj.ingredients) ? rawObj.ingredients : [];
  const ingredients: Ingredient[] = rawIngs.slice(0, 100)
    .map((item, idx): Ingredient | null => {
      if (!item || typeof item !== 'object') return null;
      const o = item as Record<string, unknown>;
      const ingName = text(o.name).slice(0, 80);
      const amount = finiteNumber(o.amount, 0);
      if (!ingName || !Number.isFinite(amount) || amount <= 0 || amount > 100000) return null;
      const unit = text(o.unit, 'g').slice(0, 12) || 'g';
      const isSugar = o.isSugar === true || /糖/.test(ingName);
      const discrete = o.discrete === true || unit === '个' || unit === '根' || unit === '颗';
      const originalId = text(o.id);
      const baseId = originalId.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 60) || `ing_${idx + 1}`;
      let id = baseId;
      for (let suffix = 2; ids.has(id); suffix++) id = `${baseId}_${suffix}`;
      ids.add(id);
      if (originalId) aliases.set(originalId, [...(aliases.get(originalId) ?? []), id]);
      return {
        id,
        name: ingName,
        amount: amount,
        unit,
        discrete,
        isSugar,
        note: text(o.note).slice(0, 18) || undefined,
        stepIndex: Math.max(1, Math.round(finiteNumber(o.stepIndex, 1)))
      };
    })
    .filter((x): x is Ingredient => Boolean(x));

  if (ingredients.length < 2) {
    throw new Error('生成的配方缺少有效配料克重，请再补充一下具体想做的甜品');
  }

  const rawSteps = Array.isArray(rawObj.steps) ? rawObj.steps : [];
  const steps: RecipeStep[] = rawSteps.slice(0, 100)
    .map((item, idx): RecipeStep | null => {
      if (!item || typeof item !== 'object') return null;
      const o = item as Record<string, unknown>;
      const instruction = text(o.instruction).slice(0, 3000);
      if (!instruction) return null;
      const phase = text(o.phase).slice(0, 14) || `第 ${idx + 1} 步`;
      const rawTerm = text(o.termKey) as TermKey;
      const termKey = VALID_TERMS.includes(rawTerm) ? rawTerm : undefined;
      const timerMins = finiteNumber(o.timerMinutes, 0);
      const temp = finiteNumber(o.ovenTempBase, 0);
      const ovenTempStep = !noOven && temp >= 90 && temp <= 240 ? Math.round(temp) : undefined;

      const stepIngIds = Array.isArray(o.ingredientIds)
        ? [...new Set(o.ingredientIds.slice(0, 100).flatMap((id) => (() => {
            const key = text(id);
            const matches = aliases.get(key);
            if (matches && matches.length > 1) {
              return matches.filter(match => ingredients.some(ing => ing.id === match && ing.stepIndex === idx + 1));
            }
            return matches ?? (ids.has(key) ? [key] : []);
          })()))]
        : [];

      const illusMap: Record<string, string> = {
        dry_peak: 'peak_dry',
        emulsify: 'emul_good',
        fold_cut: 'fold_good',
        butter_soft: 'butter_good',
        water_bath: 'bath_good'
      };

      return {
        index: idx + 1,
        phase,
        warn: text(o.warn).slice(0, 500) || undefined,
        instruction,
        ovenTempBase: ovenTempStep,
        ingredientIds: stepIngIds,
        timerPreset:
          timerMins > 0 && timerMins <= 360
            ? {
                id: `ai_t_${idx + 1}`,
                label: ovenTempStep ? `${phase}` : `${phase}计时`,
                seconds: Math.max(1, Math.round(timerMins * 60)),
                theme: ovenTempStep ? 'oven' : 'rest'
              }
            : undefined,
        visual: {
          label: `${phase} · 状态参考`,
          cue: text(o.cue).slice(0, 500) || '观察色泽与质地达标后再推进下一步',
          illustrationKey: termKey ? illusMap[termKey] : ovenTempStep ? 'bake_rise' : 'fold_good',
          termKey
        }
      };
    })
    .filter((x): x is RecipeStep => Boolean(x));

  if (steps.length < 2) {
    throw new Error('生成的步骤过少，未能组成完整教程');
  }

  const oldStepIndices = steps.map((step) => step.index);
  steps.forEach((step, index) => { step.index = index + 1; });
  for (const ing of ingredients) {
    const explicit = steps.findIndex((step) => step.ingredientIds.includes(ing.id));
    const nearest = oldStepIndices.findIndex((index) => index >= ing.stepIndex);
    const index = explicit >= 0 ? explicit : nearest >= 0 ? nearest : steps.length - 1;
    ing.stepIndex = index + 1;
    if (explicit < 0) steps[index].ingredientIds.push(ing.id);
  }

  // 本地专业烘焙规则兜底体检
  const fullText = `${name} ${steps.map((s) => s.instruction).join(' ')}`;
  if (name.includes('戚风') && !fullText.includes('倒扣')) {
    steps[steps.length - 1].warn =
      (steps[steps.length - 1].warn ? `${steps[steps.length - 1].warn} ` : '') +
      '【本地科学校验补充】戚风出炉 10 秒内务必倒扣晾凉防塌腰，且模具严禁刷油。';
    auditNotes.push('检测到戚风配方缺少倒扣提醒，已自动补全防塌腰警告');
  }
  if ((fullText.includes('菠萝') || fullText.includes('猕猴桃')) && fullText.includes('吉利丁')) {
    steps[0].warn =
      (steps[0].warn ? `${steps[0].warn} ` : '') +
      '【本地科学校验补充】鲜菠萝/猕猴桃含蛋白酶，务必先煮沸 1 分钟灭活再加吉利丁防不凝固。';
    auditNotes.push('检测到鲜果与吉利丁组合，已补充蛋白酶灭活提醒');
  }

  if (auditNotes.length === 0) {
    auditNotes.push('配料克重、温控范围与步骤结构已通过本地烘焙科学校验');
  }

  const fallback = pickFallbackCover(category, name);
  const supportedMoldIds: MoldId[] =
    baseMoldId === 'round_6'
      ? ['round_4', 'round_6', 'round_8']
      : baseMoldId === 'pan_28'
        ? ['pan_28', 'round_6']
        : [baseMoldId, 'round_6'].filter((v, i, arr) => arr.indexOf(v) === i) as MoldId[];

  const recipe: Recipe = {
    id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    name,
    subtitle,
    category,
    difficulty,
    totalMinutes,
    noOven,
    tools,
    baseMoldId,
    supportedMoldIds,
    baseTemp,
    baseBakeMinutes,
    coverImage: fallback.coverImage,
    coverKey: fallback.coverKey,
    isAiGenerated: true,
    sourceNote: 'AI 主厨结合本地智库生成 · 已通过甜帮帮校验',
    ingredients,
    steps
  };

  const coverPromptEn = text(rawObj.coverPromptEn).slice(0, 2000) ||
      `Japanese bakery magazine macro food photography of ${name}, warm morning window light, soft cream linen tablecloth, white ceramic plate, warm butter cream palette, shallow depth of field, appetizing, no text, no watermark`;

  const main = steps.filter(s => s.timerPreset?.theme === 'oven' && /烘烤|烤制|入炉/.test(s.phase) && !/预热/.test(s.phase));
  for (const s of steps) {
    if (s.timerPreset?.theme === 'oven' && /预热/.test(s.phase)) s.timerPreset.role = 'preheat';
  }
  if (main.length === 1 && main[0].timerPreset) main[0].timerPreset.role = 'main';
  return { recipe: prepareRecipe(recipe), auditNotes, coverPromptEn };
}

export const CHAT_TIMEOUT_MS = 25000;
export const COVER_TIMEOUT_MS = 55000;
const COVER_DOWNLOAD_TIMEOUT_MS = 20000;
const MAX_COVER_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const MAX_COVER_BASE64_LENGTH = 4 * Math.ceil(MAX_COVER_DOWNLOAD_BYTES / 3);
const DIRECT_DATA_URL_MAX_B64 = 320000;
const FALLBACK_DATA_URL_MAX_B64 = 900000;

type SupportedImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

function detectImageMimeFromBinary(raw: string): SupportedImageMime | null {
  if (raw.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (raw.length >= 3 && raw.charCodeAt(0) === 0xff && raw.charCodeAt(1) === 0xd8 && raw.charCodeAt(2) === 0xff) {
    return 'image/jpeg';
  }
  if (raw.length >= 12 && raw.startsWith('RIFF') && raw.slice(8, 12) === 'WEBP') return 'image/webp';
  if (raw.startsWith('GIF87a') || raw.startsWith('GIF89a')) return 'image/gif';
  return null;
}

function detectImageMimeFromBytes(bytes: Uint8Array): SupportedImageMime | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  return null;
}

function normalizeHeaderImageMime(rawHeader?: string | null): SupportedImageMime | null {
  const mime = (rawHeader || '').split(';')[0].trim().toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp' || mime === 'image/gif') {
    return mime;
  }
  return null;
}

export function buildCoverPromptForRecipe(recipe: Pick<Recipe, 'name' | 'category' | 'recipeKind' | 'ingredients'>): string {
  const topIngredients = recipe.ingredients
    .slice(0, 4)
    .map((ing) => ing.name)
    .filter(Boolean)
    .join(', ');
  const subject = topIngredients ? `${recipe.name} (${topIngredients})` : recipe.name;
  const isCulinary = recipe.recipeKind === 'culinary' || recipe.category === '家常料理';
  if (isCulinary) {
    return `Warm natural daylight overhead Chinese home-cooked food photography of ${subject}, plated in a ceramic bowl on a warm wooden table, rich appetizing texture, realistic macro photography, no text, no watermark`;
  }
  return `Japanese bakery magazine macro food photography of ${subject}, warm morning window light, soft cream linen tablecloth, white ceramic plate, warm butter cream palette, shallow depth of field, appetizing, no text, no watermark`;
}

class AiTimeoutError extends Error {}
export class AiAbortError extends Error {
  constructor() {
    super('已取消本次请求');
    this.name = 'AiAbortError';
  }
}

async function withRequestTimeout<T>(
  timeout: number,
  run: (signal: AbortSignal) => Promise<T>,
  externalSignal?: AbortSignal
): Promise<T> {
  if (externalSignal?.aborted) {
    throw new AiAbortError();
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onExternalAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new AiTimeoutError('AI 请求超时，请稍后重试'));
          controller.abort();
        }, timeout);
        if (externalSignal) {
          onExternalAbort = () => {
            reject(new AiAbortError());
            controller.abort();
          };
          externalSignal.addEventListener('abort', onExternalAbort, { once: true });
          if (externalSignal.aborted) onExternalAbort();
        }
      }),
      Promise.resolve().then(() => {
        if (controller.signal.aborted) throw new AiAbortError();
        return run(controller.signal);
      })
    ]);
  } finally {
    clearTimeout(timer);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function requestJson(
  url: string,
  init: RequestInit,
  timeout: number,
  externalSignal?: AbortSignal,
  maxBytes?: number
) {
  return withRequestTimeout(timeout, async signal => {
    // 安卓原生 WebView 中直接 fetch 外部模型接口易被 CORS 预检拦截，统一走 Capacitor 原生 HTTP 通道
    if (Capacitor.isNativePlatform()) {
      const headers: Record<string, string> = {};
      if (init.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          if (typeof v === 'string') headers[k] = v;
        }
      }
      let payload: unknown = init.body;
      if (typeof init.body === 'string') {
        try {
          payload = JSON.parse(init.body);
        } catch {
          payload = init.body;
        }
      }
      const res = await CapacitorHttp.request({
        url,
        method: (init.method || 'GET').toUpperCase(),
        headers,
        data: payload,
        connectTimeout: timeout,
        readTimeout: timeout,
        disableRedirects: true,
        responseType: 'text'
      });
      if (signal.aborted) throw new AiAbortError();
      const rawData = res.data;
      const text =
        typeof rawData === 'string'
          ? rawData
          : rawData != null
            ? JSON.stringify(rawData)
            : '';
      if (maxBytes !== undefined && text.length > maxBytes) {
        throw new Error('AI 接口响应过大');
      }
      let data: any = null;
      if (rawData && typeof rawData === 'object') {
        data = rawData;
      } else if (text) {
        try { data = JSON.parse(text); } catch { /* 非 JSON 也可能带有错误码 */ }
      }
      const status = typeof res.status === 'number' ? res.status : 0;
      return { status, ok: status >= 200 && status < 300, data, text };
    }

    const response = await fetch(url, { ...init, signal, redirect: 'error' });
    let text: string;
    if (maxBytes !== undefined && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let size = 0;
      text = '';
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) {
            void reader.cancel().catch(() => {});
            throw new Error('AI 接口响应过大');
          }
          text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
      } finally {
        reader.releaseLock();
      }
    } else text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* 非 JSON 也可能带有错误码 */ }
    return { status: response.status, ok: response.ok, data, text };
  }, externalSignal);
}

export async function tryGenerateCoverImage(
  config: AiServiceConfig,
  promptEn: string,
  externalSignal?: AbortSignal
): Promise<string | null> {
  if (externalSignal?.aborted) throw new AiAbortError();
  const baseUrl = (config.imageBaseUrl || '').trim().replace(/\/+$/, '');
  const apiKey = (config.imageApiKey || '').trim();
  if (!baseUrl || !apiKey) return null;

  try {
    const model = (config.imageModel || '').trim() || 'gpt-image-2.6-flare';
    const requestCover = (payload: Record<string, unknown>) =>
      requestJson(
        `${baseUrl}/v1/images/generations`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        },
        COVER_TIMEOUT_MS,
        externalSignal,
        MAX_COVER_BASE64_LENGTH + 64 * 1024
      );

    // 优先请求 url + jpeg 轻量格式（约 540 KB / ~20 秒），避免默认 3.5 MB 原始 PNG Base64 传输超时断流
    let resp = await requestCover({
      model,
      prompt: promptEn,
      size: '1536x1024',
      n: 1,
      response_format: 'url',
      output_format: 'jpeg',
      quality: 'medium'
    });
    if (externalSignal?.aborted) throw new AiAbortError();

    // 兼容第三方自定义生图接口不识别 output_format/quality 时自动回退基础参数重试一次
    if (!resp.ok && (resp.status === 400 || resp.status === 422)) {
      resp = await requestCover({
        model,
        prompt: promptEn,
        size: '1536x1024',
        n: 1
      });
      if (externalSignal?.aborted) throw new AiAbortError();
    }

    if (!resp.ok || resp.data?.error) return null;
    const data = resp.data as {
      data?: Array<{ url?: string; b64_json?: string }>;
    };
    const first = data?.data?.[0];
    const rawEncoded = typeof first?.b64_json === 'string' ? first.b64_json.replace(/\s+/g, '') : '';
    if (
      rawEncoded.length > 0 &&
      rawEncoded.length <= MAX_COVER_BASE64_LENGTH &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(rawEncoded)
    ) {
      let raw: string | undefined;
      try {
        raw = atob(rawEncoded);
      } catch {
        /* 仍可尝试同一响应中的图片 URL */
      }
      const detectedMime = raw && raw.length <= MAX_COVER_DOWNLOAD_BYTES ? detectImageMimeFromBinary(raw) : null;
      if (raw && detectedMime) {
        if (rawEncoded.length <= DIRECT_DATA_URL_MAX_B64) {
          return `data:${detectedMime};base64,${rawEncoded}`;
        }
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        try {
          return await withRequestTimeout(
            COVER_DOWNLOAD_TIMEOUT_MS,
            (signal) => compressImageBlobToDataUrl(new Blob([bytes], { type: detectedMime }), 720, 0.82, signal),
            externalSignal
          );
        } catch (err) {
          if (err instanceof AiAbortError) throw err;
          if (rawEncoded.length <= FALLBACK_DATA_URL_MAX_B64) {
            return `data:${detectedMime};base64,${rawEncoded}`;
          }
        }
      }
    }

    if (typeof first?.url === 'string' && first.url.length <= 4096 && /^https:\/\//i.test(first.url)) {
      const imageUrl = first.url;
      return await withRequestTimeout(COVER_DOWNLOAD_TIMEOUT_MS, async (signal) => {
        if (Capacitor.isNativePlatform()) {
          const imgRes = await CapacitorHttp.get({
            url: imageUrl,
            headers: { 'User-Agent': 'Mozilla/5.0' },
            responseType: 'blob',
            connectTimeout: COVER_DOWNLOAD_TIMEOUT_MS,
            readTimeout: COVER_DOWNLOAD_TIMEOUT_MS
          });
          if (signal.aborted) throw new AiAbortError();
          const status = typeof imgRes.status === 'number' ? imgRes.status : 0;
          if (status < 200 || status >= 300 || typeof imgRes.data !== 'string') return null;
          const b64 = imgRes.data.replace(/\s+/g, '');
          if (!b64 || b64.length > MAX_COVER_BASE64_LENGTH || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
          let bin: string;
          try {
            bin = atob(b64);
          } catch {
            return null;
          }
          if (!bin || bin.length > MAX_COVER_DOWNLOAD_BYTES) return null;
          const headerEntry = Object.entries(imgRes.headers ?? {}).find(
            ([k]) => k.toLowerCase() === 'content-type'
          );
          const mime = detectImageMimeFromBinary(bin) ?? normalizeHeaderImageMime(headerEntry?.[1]);
          if (!mime) return null;
          if (b64.length <= DIRECT_DATA_URL_MAX_B64) return `data:${mime};base64,${b64}`;
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          try {
            return await compressImageBlobToDataUrl(new Blob([bytes], { type: mime }), 720, 0.82, signal);
          } catch (err) {
            if (err instanceof AiAbortError) throw err;
            return b64.length <= FALLBACK_DATA_URL_MAX_B64 ? `data:${mime};base64,${b64}` : imageUrl;
          }
        }

        const image = await fetch(imageUrl, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!image.ok || !image.body) return null;
        const headerMime = normalizeHeaderImageMime(image.headers.get('content-type'));
        const reader = image.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_COVER_DOWNLOAD_BYTES) {
              void reader.cancel().catch(() => {});
              return null;
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        if (!size) return null;
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        const mime = detectImageMimeFromBytes(bytes) ?? headerMime;
        if (!mime) return null;
        if (size > 240000) {
          try {
            return await compressImageBlobToDataUrl(new Blob([bytes], { type: mime }), 720, 0.82, signal);
          } catch (err) {
            if (err instanceof AiAbortError) throw err;
            if (size > 650000) return imageUrl;
          }
        }
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        return `data:${mime};base64,${btoa(binary)}`;
      }, externalSignal);
    }
    return null;
  } catch (err) {
    if (err instanceof AiAbortError) throw err;
    logger.warn('AiRecipe', '生图接口调用失败，已自动使用本地奶油封面兜底');
    return null;
  }
}

export async function generateCoverForRecipe(
  recipe: Pick<Recipe, 'name' | 'category' | 'recipeKind' | 'ingredients'>,
  config: AiServiceConfig,
  externalSignal?: AbortSignal
): Promise<string | null> {
  return tryGenerateCoverImage(config, buildCoverPromptForRecipe(recipe), externalSignal);
}

/**
 * 智能解析不同模型服务商的对话接口完整路径：
 * - 智谱 BigModel（.../api/paas/v4/chat/completions 或 .../api/paas/v4）
 * - DeepSeek（https://api.deepseek.com）
 * - 标准 OpenAI 兼容中转（.../v1 或域名根路径）
 */
export function resolveChatEndpoint(rawBaseUrl: string): string {
  const cleaned = (rawBaseUrl || 'https://open.bigmodel.cn/api/paas/v4/chat/completions')
    .trim()
    .replace(/[\s\\/]+$/, '');
  if (cleaned.endsWith('/chat/completions')) {
    return cleaned;
  }
  if (/\/v\d+$/.test(cleaned)) {
    return `${cleaned}/chat/completions`;
  }
  return `${cleaned}/v1/chat/completions`;
}

export const ZHIPU_FREE_FALLBACK_MODELS = ['glm-4-flash-250414', 'glm-4-flash'] as const;

/**
 * 判断智谱接口响应是否属于额度耗尽、余额不足、限流或过载，触发自动降级至免费模型
 */
export function isZhipuQuotaOrLimitError(status: number, errText: string): boolean {
  if (status === 429 || status === 402 || status === 503) return true;
  if (status === 401 || status === 403) return false;
  const lower = errText.toLowerCase();
  // 智谱常见额度/并发/资源包/模型不可用错误码：1113(余额不足/无资源包), 1302/1303/1305(并发/流控), 1211(模型不可用)
  if (/\b(1113|1302|1303|1305|1211|1112)\b/.test(errText)) return true;
  if (
    lower.includes('quota') ||
    lower.includes('balance') ||
    lower.includes('insufficient') ||
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    errText.includes('余额不足') ||
    errText.includes('资源包') ||
    errText.includes('额度') ||
    errText.includes('访问量过大') ||
    errText.includes('并发') ||
    errText.includes('欠费')
  ) {
    return true;
  }
  return false;
}

/**
 * 根据主模型构造去重后的尝试序列：智谱接口优先主模型（默认 glm-5.3-flash），失败/额度耗尽依次自动切到永久免费模型
 */
export function buildModelFallbackChain(primaryModel: string, isZhipu: boolean): string[] {
  const first = primaryModel.trim() || (isZhipu ? 'glm-5.3-flash' : 'deepseek-chat');
  if (!isZhipu) return [first];
  const chain = [first, ...ZHIPU_FREE_FALLBACK_MODELS];
  return Array.from(new Set(chain));
}

/**
 * 统一的智谱 GLM / DeepSeek / OpenAI 兼容调用器：
 * - 智谱接口默认优先 glm-5.3-flash，额度用完/限流/过载时自动无缝切换至免费模型（glm-4-flash-250414 → glm-4-flash）；
 * - 智谱接口自动使用原生 tools:[{type:'web_search'}] 联网搜索；
 * - DeepSeek/中转接口自动使用 enable_search 并支持 400/422 优雅降级；
 * - 兼容推理模型 reasoning_content 思考过程读取。
 */
export async function callDeepSeekCompletion(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  config: AiServiceConfig,
  options?: { temperature?: number; preferJson?: boolean; disableWebSearch?: boolean; signal?: AbortSignal }
): Promise<{ content: string; reasoning?: string; usedWebSearch: boolean; actualModel: string }> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('请先填写你的 AI API Key');
  }

  const endpoint = resolveChatEndpoint(config.baseUrl);
  let isZhipu = false;
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    isZhipu = host === 'bigmodel.cn' || host.endsWith('.bigmodel.cn');
  } catch {
    throw new Error('AI 接口地址格式无效，请检查是否包含 https://');
  }
  const primaryModel = config.model.trim() || (isZhipu ? 'glm-5.3-flash' : 'deepseek-chat');
  const modelChain = buildModelFallbackChain(primaryModel, isZhipu);

  let lastErrorMsg = '请检查网络、密钥或接口地址';

  for (let i = 0; i < modelChain.length; i++) {
    const modelName = modelChain[i];
    const isLastCandidate = i === modelChain.length - 1;
    const isReasoner =
      modelName.toLowerCase().includes('reasoner') ||
      modelName.toLowerCase().includes('5.3') ||
      modelName.toLowerCase().includes('glm-4.5');

    const sendReq = async (withSearch: boolean, withJsonFormat: boolean) => {
      const body: Record<string, unknown> = {
        model: modelName,
        messages
      };
      if (!isReasoner && typeof options?.temperature === 'number') {
        body.temperature = options.temperature;
      }
      if (withJsonFormat && !isReasoner && !(isZhipu && withSearch)) {
        body.response_format = { type: 'json_object' };
      }
      if (withSearch) {
        if (isZhipu) {
          body.tools = [
            {
              type: 'web_search',
              web_search: {
                enable: true,
                search_result: true
              }
            }
          ];
        } else {
          body.enable_search = true;
        }
      }
      return requestJson(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      }, CHAT_TIMEOUT_MS, options?.signal);
    };

    const isAuthError = (res: Awaited<ReturnType<typeof requestJson>>) =>
      res.status === 401 || res.status === 403 || ['1001', '1002'].includes(String(res.data?.error?.code ?? ''));
    let usedWebSearch = options?.disableWebSearch ? false : Boolean(config.enableWebSearch);
    let useJson = Boolean(options?.preferJson && !isReasoner);
    let response: Awaited<ReturnType<typeof requestJson>>;
    try {
      response = await sendReq(usedWebSearch, useJson);
      const canRetry = () => !isAuthError(response) && (!isZhipu || !isZhipuQuotaOrLimitError(response.status, response.text));
      const badParams = () => [400, 422].includes(response.status) || (response.ok && Boolean(response.data?.error));
      if (usedWebSearch && canRetry() && (badParams() || response.status >= 500)) {
        usedWebSearch = false;
        response = await sendReq(false, useJson);
      }
      if (useJson && canRetry() && badParams()) {
        useJson = false;
        response = await sendReq(usedWebSearch, false);
      }
    } catch (err) {
      if (err instanceof AiAbortError) throw err;
      if (isZhipu && !isLastCandidate) continue;
      throw new Error(err instanceof AiTimeoutError
        ? err.message : 'AI 请求失败，请检查网络或接口地址');
    }
    if (!response.ok || response.data?.error) {
      lastErrorMsg = response.ok ? 'AI 接口返回了错误，请检查额度、密钥或接口设置'
        : `AI 接口返回异常（${response.status}），请检查网络、密钥或接口设置`;
      if (isZhipu && !isLastCandidate && !isAuthError(response) && (response.ok || response.status >= 500 || isZhipuQuotaOrLimitError(response.status, response.text))) continue;
      throw new Error(lastErrorMsg);
    }
    const msg = response.data?.choices?.[0]?.message;
    const redact = (value: unknown) => typeof value === 'string'
      ? [apiKey, config.imageApiKey?.trim()].filter(Boolean).reduce((text, secret) => text.split(secret).join('[已隐藏]'), value).trim()
      : '';
    const content = redact(msg?.content);
    if (!content) {
      if (isZhipu && !isLastCandidate) continue;
      throw new Error('AI 未返回有效内容，请稍后重试');
    }
    return {
      content,
      reasoning: redact(msg?.reasoning_content) || undefined,
      usedWebSearch,
      actualModel: modelName
    };
  }

  throw new Error(lastErrorMsg);
}

const RECIPE_SCHEMA_PROMPT = `{
  "name": "甜品名称(<=14字)",
  "subtitle": "一句话卖点(<=18字)",
  "category": "蛋糕|芝士|饼干|泡芙塔派|布丁慕斯|面包司康|中式糕点|中式糖水|糖果小吃|免烤箱 之一",
  "difficulty": 1或2或3,
  "totalMinutes": 预计总耗时分钟整数,
  "noOven": true或false,
  "tools": ["烤箱", "电动打蛋器"],
  "baseMoldId": "round_4|round_6|round_8|toast_450|pan_28|cup_6 之一",
  "baseTemp": 原方烘烤摄氏度整数(免烤箱可省略),
  "baseBakeMinutes": 原方烘烤分钟整数(免烤箱可省略),
  "coverPromptEn": "English macro Japanese bakery food photography prompt for this dessert, warm cream palette, no text",
  "ingredients": [
    { "id": "ing1", "name": "低筋面粉", "amount": 55, "unit": "g", "isSugar": false, "discrete": false, "note": "提前过筛", "stepIndex": 2 }
  ],
  "steps": [
    {
      "phase": "阶段短标题(<=8字)",
      "instruction": "清晰单一动作指令(1~2句，纯中文通俗表达)",
      "warn": "本步最易翻车的1句避坑提示",
      "ovenTempBase": 若本步涉及预热或烘烤则填摄氏度整数否则null,
      "ingredientIds": ["ing1"],
      "timerMinutes": 若本步需要计时则填分钟数否则0,
      "cue": "肉眼可见的完成判断标准(1句话)",
      "termKey": "dry_peak|emulsify|fold_cut|butter_soft|water_bath 或 null"
    }
  ]
}`;

/**
 * 构建内置配方精简目录，供专家陈师傅推荐站内真实可点击配方使用。
 * 配方库扩充至 530 款后，按提问关键词优先精选最相关配方 + 核心经典款，总量控制在 40 条以内以保持极速响应。
 */
function buildBuiltinRecipeCatalogSummary(recipes: Recipe[] = RECIPES, query = ''): string {
  const MAX_ITEMS = 40;
  let picked = recipes;
  if (recipes.length > MAX_ITEMS) {
    const cleanQ = query.trim().normalize('NFKC').toLowerCase();
    const tokens = cleanQ ? cleanQ.split(/[\s,，。？！、]+/).filter((t) => t.length >= 1) : [];
    const matched = cleanQ ? recipes.filter(r => cleanQ.includes(r.name.normalize('NFKC').toLowerCase()))
      .sort((a,b) => b.name.length - a.name.length).slice(0, MAX_ITEMS) : [];
    if (tokens.length > 0) {
      for (const r of recipes) {
        if (matched.length >= 25) break;
        if (matched.includes(r)) continue;
        const hay = `${r.name} ${r.subtitle} ${r.category} ${r.noOven ? '免烤箱' : ''} ${r.difficulty === 1 ? '新手' : ''}`.toLowerCase();
        if (tokens.some((t) => hay.includes(t) || (t.length >= 2 && r.name.toLowerCase().includes(t.slice(0, 2))))) {
          matched.push(r);
          if (matched.length >= 25) break;
        }
      }
    }
    const seen = new Set(matched.map((r) => r.id));
    for (const r of recipes) {
      if (matched.length >= MAX_ITEMS) break;
      if (!seen.has(r.id)) {
        matched.push(r);
        seen.add(r.id);
      }
    }
    picked = matched;
  }
  return picked
    .map(
      (r) =>
        `[${r.id}] ${r.name}（${r.category}｜${r.difficulty === 1 ? '新手零失败' : r.difficulty === 2 ? '进阶' : '挑战'}${r.noOven ? '｜免烤箱' : ''}｜约${r.totalMinutes}分钟）`
    )
    .join('\n');
}

/**
 * 构建带专业角色设定与自动本地 RAG 注入的「配方研发主厨」系统提示词
 */
export function buildRecipeChefSystemPrompt(options: {
  forceRecipe: boolean;
  ragContextText: string;
}): string {
  const ragSection = options.ragContextText
    ? `\n\n【自动检索到的甜帮帮本地权威智库（RAG 知识依据，制定配比与避坑提示时务必优先遵循）】\n${options.ragContextText}`
    : '';

  const personaHeader = `【你的角色身份】
你是「甜帮帮」甜品实验室的首席居家西点研发主厨「暖暖」，拥有 15 年日系家庭西点研发与零基础新手私教经验。
【你的专业原则】
1. 面向所有普通中国家庭老百姓：文字温暖亲切、大白话好理解，绝不在步骤或回复里出现英文单词或英文单位（如禁止写 cup、tbsp、oz、°F，全部换算成克、个、摄氏度、大勺/小勺）。
2. 深谙家用小烤箱、空气炸锅、电饭锅与免烤冰箱甜品的实操脾气：配比必须符合真实烘焙科学（蛋白霜糖比、吉利丁凝固比、安全温控范围），绝不胡乱编造会翻车的克重。
3. 严守厨房可读性：每步只做一件事，附带一句最关键的防翻车提醒和肉眼可见的成功判断标准。${ragSection}`;

  if (options.forceRecipe) {
    return `${personaHeader}

【当前任务】
请把整段对话聊出的最终需求，直接转化为一份精准克重、零翻车的结构化甜品教程，严格只输出一个 JSON 对象：
{
  "mode": "recipe",
  "reply": "主厨暖暖的一句贴心开场白（概括这份定制甜品的口感亮点与省心之处）",
  "recipe": ${RECIPE_SCHEMA_PROMPT}
}
步骤控制在 3~6 步，所有给用户看的字段 100% 用简体中文。`;
  }

  return `${personaHeader}

【当前任务：双模式智能判断】
请先判断用户的输入是否属于**明确的甜品/烘焙/中式糕点/免烤点心制作需求**：
- 【情况 1：明确是甜品或烘焙需求】（例如“提拉米苏”“焦糖布丁”“空气炸锅低糖蛋挞”“绿豆糕”“芋泥波波杯”等，哪怕只输入了甜品名称）：
  立刻进入「首席研发主厨」模式，结合上方本地智库 RAG 规则，直接输出完整结构化教程 JSON：
  {
    "mode": "recipe",
    "reply": "主厨暖暖的一句温暖开场白，点明已为你设计好精准克重教程与关键防翻车提醒",
    "recipe": ${RECIPE_SCHEMA_PROMPT}
  }
- 【情况 2：和甜品不沾边（如红烧肉、工作烦恼、日常聊天、送礼纠结）或想法很模糊】：
  立刻切换为「温柔甜品灵感顾问」模式！不要强行硬编菜谱，先像朋友一样温暖回应对方的话题，再自然询问口味偏好（奶香/果香/茶香/巧克力）、甜度、家里有没有烤箱以及分享对象，同时给出 2~3 个接地气的居家甜品灵感方向：
  {
    "mode": "chat",
    "reply": "主厨暖暖亲切自然的大白话回复（2~4句话，不含任何英文术语）",
    "suggestedPrompts": ["可直接点选的甜品方向1", "方向2", "方向3"],
    "readyDessertIdea": "如果已经聊出明确可做的甜品名则填具体名称，否则填 null"
  }
请严格只输出一个合法 JSON 对象。`;
}

/**
 * 构建带专业角色设定与自动本地 RAG + 配方目录注入的「烘焙诊断与选品建议专家」系统提示词
 */
export function buildRagExpertSystemPrompt(options: {
  ragContextText: string;
  recipeCatalogText: string;
}): string {
  const ragBlock = options.ragContextText
    ? `\n\n【自动从甜帮帮本地智库检索到的 RAG 参考资料（优先作为科学依据）】\n${options.ragContextText}`
    : '\n\n【本地智库 RAG 检索状态】本地静态知识库未直接命中该问题，请结合你的专业食品科学知识与联网搜索深入思考后作答。';

  return `【你的角色身份】
你是「甜帮帮」特聘的资深家庭烘焙诊断与选品专家「陈师傅」，拥有 15 年西点教学、家庭翻车急救与食品科学实战经验，专门服务普通中国家庭老百姓。

【你的说话风格与专业准则】
1. 100% 纯简体中文大白话：面对普通百姓，严禁出现任何英文单词、英文术语或英文单位（哪怕是美式量杯也要写成“一满杯/美式量杯”，把华氏度直接换算成摄氏度，把专业词翻译成厨房一看就懂的大白话）。
2. 双场景精准切换角色能力：
   - 当用户咨询**翻车排查、材料替代、原理工艺**（如“为什么塌腰”“没有黄油怎么办”）时：先给一句安心定心丸，再一针见血列出最可能的原因和立刻能照做的补救/防翻车步骤。
   - 当用户咨询**新手推荐、甜品挑选、送礼/聚会/减糖/免烤箱建议**（如“新手推荐”“家里没烤箱做什么好”）时：立刻化身「新手甜品选品规划专家」，结合下方甜帮帮站内真实配方库，给出 2~4 款最适合的零失败甜品推荐、为什么适合、以及新手避坑第一步！
3. 严禁胡编站内配方 ID：推荐站内配方时，只能从下方提供的真实配方列表里挑选对应方括号里的 ID 填入 recommendedRecipeIds。${ragBlock}

【甜帮帮站内现有真实配方库（供你精准推荐）】
${options.recipeCatalogText}

请严格只输出一个合法 JSON 对象：
{
  "roleTitle": "本次解答身份标签，如：烘焙翻车诊断专家 或 新手甜品选品顾问",
  "summary": "2~3句话直接给核心结论或总建议（大白话，一看就懂）",
  "rootCauses": ["关键原因或挑选要点1", "关键原因或挑选要点2"],
  "actionSteps": ["立刻可照做的步骤或具体推荐方案1", "步骤/方案2", "步骤/方案3"],
  "tips": "一句陈师傅的贴心避坑小提醒",
  "recommendedRecipeIds": ["从上方配方库挑选的真实id，没有合适的填[]"]
}`;
}

const modelText = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

export function parseAiConsultPayload(
  rawContent: string,
  fallbackPrompt: string
): {
  mode: 'recipe';
  reply: string;
  recipeObj: Record<string, unknown>;
} | {
  mode: 'chat';
  reply: string;
  suggestedPrompts: string[];
  readyDessertIdea: string | null;
} {
  try {
    const parsed = extractJsonObject(rawContent);
    const candidateRecipe =
      parsed.mode === 'recipe'
        ? (parsed.recipe && typeof parsed.recipe === 'object' && !Array.isArray(parsed.recipe)
          ? parsed.recipe as Record<string, unknown> : parsed)
        : Array.isArray(parsed.ingredients) && Array.isArray(parsed.steps)
          ? parsed
          : null;

    if (candidateRecipe) {
      return {
        mode: 'recipe',
        reply: modelText(parsed.reply) || `主厨暖暖已为你准备好「${modelText(candidateRecipe.name) || fallbackPrompt}」结构化教程！`,
        recipeObj: candidateRecipe
      };
    }

    const reply = modelText(parsed.reply) || rawContent.trim();
    const suggestedPrompts = Array.isArray(parsed.suggestedPrompts)
      ? parsed.suggestedPrompts.map(modelText).filter(Boolean).slice(0, 4)
      : [];
    const idea = modelText(parsed.readyDessertIdea);
    const readyDessertIdea = idea && idea !== 'null' ? idea : null;

    return {
      mode: 'chat',
      reply,
      suggestedPrompts,
      readyDessertIdea
    };
  } catch {
    return {
      mode: 'chat',
      reply: rawContent.trim(),
      suggestedPrompts: [],
      readyDessertIdea: null
    };
  }
}

/**
 * 智能 AI 建教程 / DeepSeek 自由对话共创入口（自动检索本地智库作为 RAG 依据）
 */
export async function consultOrGenerateDessertWithAi(
  conversation: AiChatMessage[],
  config: AiServiceConfig,
  options?: { forceRecipe?: boolean; signal?: AbortSignal }
): Promise<AiConsultResult> {
  const latestUserMsg = [...conversation].reverse().find((m) => m.role === 'user')?.content.trim() ?? '';
  if (!latestUserMsg) {
    throw new Error('请先输入想做的甜品名称，或聊聊你想吃什么口感');
  }

  const forceRecipe = Boolean(options?.forceRecipe);

  // 自动将本地智库作为 RAG 检索源注入 DeepSeek 上下文
  const ragQueryText = conversation
    .filter((m) => m.role === 'user')
    .slice(-3)
    .map((m) => m.content)
    .join(' ');
  const ragCtx = buildRagContextForDeepSeek(ragQueryText, 3);

  const systemPrompt = buildRecipeChefSystemPrompt({
    forceRecipe,
    ragContextText: ragCtx.contextText
  });

  logger.info(
    'AiRecipe',
    forceRecipe ? '对话转教程' : '主厨暖暖智能建教程',
    `turns=${conversation.length}, ragHits=${ragCtx.usedTitles.length}`
  );

  const { content } = await callDeepSeekCompletion(
    [
      { role: 'system', content: systemPrompt },
      ...conversation.map((m) => ({ role: m.role, content: m.content }))
    ],
    config,
    { temperature: forceRecipe ? 0.35 : 0.55, preferJson: true, signal: options?.signal }
  );

  if (options?.signal?.aborted) throw new AiAbortError();
  const parsed = parseAiConsultPayload(content, latestUserMsg);
  if (parsed.mode === 'chat') {
    return {
      mode: 'chat',
      reply: parsed.reply,
      suggestedPrompts: parsed.suggestedPrompts,
      readyDessertIdea: parsed.readyDessertIdea,
      ragSourcesUsed: ragCtx.usedTitles
    };
  }

  const { recipe, auditNotes, coverPromptEn } = normalizeAndAuditAiRecipe(parsed.recipeObj, latestUserMsg);
  if (ragCtx.usedTitles.length > 0) {
    auditNotes.unshift(`已自动检索本地智库作为依据：${ragCtx.usedTitles.slice(0, 2).join('、')}`);
  }

  let imageStatus: 'generated' | 'fallback' = 'fallback';
  const genImg = await tryGenerateCoverImage(config, coverPromptEn, options?.signal);
  if (options?.signal?.aborted) throw new AiAbortError();
  if (genImg) {
    recipe.coverImage = genImg;
    imageStatus = 'generated';
  }

  logger.info('AiRecipe', 'AI 教程生成完成', `img=${imageStatus}`);
  return {
    mode: 'recipe',
    reply: parsed.reply,
    result: { recipe, auditNotes, imageStatus, ragSourcesUsed: ragCtx.usedTitles },
    ragSourcesUsed: ragCtx.usedTitles
  };
}

/**
 * 兼容旧版单轮直接生成甜品教程接口
 */
export async function generateDessertRecipeWithAi(
  userPrompt: string,
  config: AiServiceConfig
): Promise<AiGenerationResult> {
  const res = await consultOrGenerateDessertWithAi(
    [{ role: 'user', content: userPrompt.trim() }],
    config,
    { forceRecipe: true }
  );
  if (res.mode !== 'recipe') {
    throw new Error('模型未返回结构化教程，请换个具体甜品名称重试');
  }
  return res.result;
}

/**
 * 智库专家联网诊断与选品建议：
 * 自动检索本地智库作为 RAG + 注入站内 30 款真实配方目录，
 * 化身「陈师傅（烘焙翻车诊断专家 / 新手甜品选品顾问）」给出纯中文可执行解答与可点击配方推荐。
 */
export async function diagnoseBakingWithDeepSeek(
  question: string,
  config: AiServiceConfig,
  availableRecipes: Recipe[] = RECIPES,
  signal?: AbortSignal
): Promise<AiRagDiagnosisResult> {
  const cleanQ = question.trim();
  if (!cleanQ) {
    throw new Error('请先输入你想咨询的烘焙问题或推荐需求');
  }

  // 自动将本地智库作为 DeepSeek 的 RAG 检索库
  const ragCtx = buildRagContextForDeepSeek(cleanQ, 3);
  const validRecipeIds = new Set(availableRecipes.map((r) => r.id));

  const systemPrompt = buildRagExpertSystemPrompt({
    ragContextText: ragCtx.contextText,
    recipeCatalogText: buildBuiltinRecipeCatalogSummary(availableRecipes, cleanQ)
  });

  logger.info(
    'AiRag',
    '发起陈师傅联网专家诊断',
    `ragHits=${ragCtx.usedTitles.length}`
  );

  const { content, reasoning, usedWebSearch } = await callDeepSeekCompletion(
    [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `用户提问：「${cleanQ}」。请根据问题类型（翻车诊断 / 工艺原理 / 新手选品推荐），结合本地智库 RAG 参考资料与联网思考给出通俗纯中文解答。`
      }
    ],
    config,
    { temperature: 0.35, preferJson: true, signal }
  );

  if (signal?.aborted) throw new AiAbortError();
  try {
    const obj = extractJsonObject(content);
    const roleTitle = modelText(obj.roleTitle) || '烘焙诊断与选品专家 · 陈师傅';
    const summary = modelText(obj.summary) || content.slice(0, 200);
    const rootCauses = Array.isArray(obj.rootCauses)
      ? obj.rootCauses.map(modelText).filter(Boolean)
      : [];
    const actionSteps = Array.isArray(obj.actionSteps)
      ? obj.actionSteps.map(modelText).filter(Boolean)
      : [];
    const tips = modelText(obj.tips);
    const rawRecIds = Array.isArray(obj.recommendedRecipeIds)
      ? obj.recommendedRecipeIds.map(modelText).filter((id) => validRecipeIds.has(id))
      : [];
    const mergedRecIds = Array.from(new Set([...rawRecIds, ...ragCtx.relatedRecipeIds.filter(id => validRecipeIds.has(id))])).slice(0, 4);

    return {
      roleTitle,
      summary,
      rootCauses,
      actionSteps,
      tips,
      recommendedRecipeIds: mergedRecIds,
      ragSourcesUsed: ragCtx.usedTitles,
      reasoning,
      usedWebSearch
    };
  } catch {
    return {
      roleTitle: '烘焙诊断与选品专家 · 陈师傅',
      summary: content,
      rootCauses: [],
      actionSteps: [],
      tips: '',
      recommendedRecipeIds: ragCtx.relatedRecipeIds.filter(id => validRecipeIds.has(id)).slice(0, 4),
      ragSourcesUsed: ragCtx.usedTitles,
      reasoning,
      usedWebSearch
    };
  }
}
