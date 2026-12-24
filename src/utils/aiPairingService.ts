import type {
  AiServiceConfig,
  Ingredient,
  OfflinePairingIdea,
  PairingDishIdea,
  PairingSuggestionResult,
  PairingTasteFilter,
  PairingToolFilter,
  Recipe,
  RecipeStep
} from '../types/baking';
import { PAIRING_TASTE_OPTIONS, PAIRING_TOOL_OPTIONS } from '../data/ingredientPairings';
import { buildPairingDishIdea, canonicalizeIngredient } from './pairingEngine';
import {
  AiAbortError,
  callDeepSeekCompletion,
  extractJsonObject,
  normalizeAndAuditAiRecipe,
  tryGenerateCoverImage
} from './aiRecipeService';
import { logger } from './logger';

const COOKER_LABEL_MAP: Record<Exclude<PairingToolFilter, 'any'>, string> = {
  wok: '炒锅',
  pot: '电煮锅',
  airfryer: '空气炸锅',
  oven: '烤箱',
  no_fire: '免开火'
};

const VALID_COOKERS: Exclude<PairingToolFilter, 'any'>[] = [
  'wok',
  'pot',
  'airfryer',
  'oven',
  'no_fire'
];

const VALID_TASTES: Exclude<PairingTasteFilter, 'any'>[] = [
  'quick',
  'mild',
  'rice_killer',
  'light'
];

function sanitizeStringList(raw: unknown, maxCount = 8): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const clean = typeof item === 'string' ? item.normalize('NFKC').trim().slice(0, 20) : '';
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= maxCount) break;
  }
  return result;
}

function normalizeCooker(raw: unknown): Exclude<PairingToolFilter, 'any'> {
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase();
    if (VALID_COOKERS.includes(v as Exclude<PairingToolFilter, 'any'>)) {
      return v as Exclude<PairingToolFilter, 'any'>;
    }
    if (v.includes('炸锅')) return 'airfryer';
    if (v.includes('烤箱')) return 'oven';
    if (v.includes('免') || v.includes('凉拌') || v.includes('冷藏')) return 'no_fire';
    if (v.includes('煮') || v.includes('汤') || v.includes('炖') || v.includes('蒸')) return 'pot';
  }
  return 'wok';
}

/**
 * 解析并清洗 AI 返回的「搭配思路 + 吃法卡片」JSON，自动按用户手头食材拆分“已有”与“再补”
 */
export function parsePairingSuggestionsPayload(
  rawContent: string,
  userIngredients: string[],
  mode: 'single' | 'pantry',
  excluded: string[] = []
): PairingSuggestionResult {
  const parsed = extractJsonObject(rawContent);
  const rawFormula = typeof parsed.formula === 'string' ? parsed.formula.trim() : '';
  const formula = (rawFormula || '主味料搭吸味主食和爽口配菜，少放盐更稳').slice(0, 42);

  const rawIdeas = Array.isArray(parsed.ideas) ? parsed.ideas : [];
  const ideas: PairingDishIdea[] = [];
  const keyOf = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  const seenTitles = new Set(excluded.map(t => keyOf(t.trim().slice(0, 18))));

  for (let i = 0; i < rawIdeas.length && ideas.length < 4; i++) {
    const row = rawIdeas[i];
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 18) : '';
    if (!title) continue;
    const titleKey = keyOf(title);
    if (seenTitles.has(titleKey)) continue;
    seenTitles.add(titleKey);

    const cooker = normalizeCooker(rec.cooker ?? rec.cookerLabel);
    const rawMins = Number(rec.minutes);
    const minutes = Number.isFinite(rawMins) && rawMins >= 3 ? Math.min(120, Math.round(rawMins)) : 15;
    const kind = rec.kind === 'baking' ? 'baking' : 'culinary';

    const tasteTags = Array.isArray(rec.tasteTags)
      ? rec.tasteTags.filter((t): t is Exclude<PairingTasteFilter, 'any'> =>
          VALID_TASTES.includes(t as Exclude<PairingTasteFilter, 'any'>)
        )
      : [];

    const coreIngredients = sanitizeStringList(rec.coreIngredients, 8);
    if (coreIngredients.length === 0) {
      coreIngredients.push(...userIngredients.slice(0, 3));
    }

    const oneLineTip =
      typeof rec.oneLineTip === 'string' && rec.oneLineTip.trim()
        ? rec.oneLineTip.trim().slice(0, 36)
        : '家常做法省心，按口味微调咸淡即可';

    const baseIdea: OfflinePairingIdea = {
      id: `ai_pair_${Date.now().toString(36)}_${i}`,
      title,
      kind,
      cooker,
      cookerLabel: COOKER_LABEL_MAP[cooker],
      minutes,
      tasteTags,
      coreIngredients,
      optionalExtras: sanitizeStringList(rec.optionalExtras, 4),
      oneLineTip
    };

    const idea = buildPairingDishIdea(baseIdea, userIngredients);
    if (mode === 'single' || idea.missingIngredients.length <= 2) ideas.push(idea);
  }

  if (ideas.length === 0) {
    throw new Error('这次没整理出合适的搭配，点重试换一组试试');
  }

  return {
    mode,
    source: 'ai',
    formula,
    ideas,
    ingredientsUsed: userIngredients
  };
}

export interface GeneratePairingIdeasParams {
  ingredients: string[];
  toolFilter?: PairingToolFilter;
  tasteFilter?: PairingTasteFilter;
  excludeTitles?: string[];
}

/**
 * 调用内置 AI 实时生成「1 句短公式 + 3~4 道不同风格的吃法卡片」
 */
export async function generatePairingIdeasWithAi(
  params: GeneratePairingIdeasParams,
  aiConfig: AiServiceConfig,
  signal?: AbortSignal
): Promise<PairingSuggestionResult> {
  const cleaned = params.ingredients.map(canonicalizeIngredient).filter(Boolean);
  if (cleaned.length === 0) {
    throw new Error('请先输入或点选至少 1 样食材');
  }

  const mode: 'single' | 'pantry' = cleaned.length === 1 ? 'single' : 'pantry';
  const toolFilter = params.toolFilter ?? 'any';
  const tasteFilter = params.tasteFilter ?? 'any';
  const toolLabel = PAIRING_TOOL_OPTIONS.find((t) => t.key === toolFilter)?.label ?? '不限厨具';
  const tasteLabel = PAIRING_TASTE_OPTIONS.find((t) => t.key === tasteFilter)?.label ?? '不限口味';
  const excludeList = (params.excludeTitles ?? []).filter(Boolean).slice(0, 12);

  const systemPrompt = [
    '你是「甜帮帮」里接地气的居家料理搭配师，面向中国普通家庭和新手。',
    '核心要求：',
    '1. 不限甜品，家常菜、快手面饭、小吃、甜品都可以，只要和手头材料真正搭、普通人家里能做出来。',
    '2. 全程纯简体中文，禁止英文词和专业术语；文字极致精简。',
    '3. formula（搭配公式）严格控制在 24 字以内，一句大白话点透搭配窍门。',
    '4. ideas 返回 3～4 道风格/厨具尽量拉开差异的吃法；coreIngredients 写具体中文主料（不要把水/盐/食用油/葱姜蒜写进主料）。',
    mode === 'single'
      ? '5. 当前是【单品找搭档】模式：围绕这 1 样材料，给出 3～4 种反差大、常见超市就能补齐配菜的吃法。'
      : '5. 当前是【清冰箱凑一顿】模式：优先把用户手头已有的材料尽量都用上，能不额外买菜尽量不买，最多补 1～2 样常见配菜。',
    '6. 仅输出合法 JSON，不要 Markdown 代码块，不要任何多余解释。',
    '输出格式：',
    '{',
    '  "formula": "24字以内的搭配公式",',
    '  "ideas": [',
    '    {',
    '      "title": "菜名(<=14字)",',
    '      "kind": "culinary或baking",',
    '      "cooker": "wok|pot|airfryer|oven|no_fire",',
    '      "minutes": 15,',
    '      "tasteTags": ["quick", "mild", "rice_killer", "light"的子集],',
    '      "coreIngredients": ["核心食材1", "核心食材2"],',
    '      "oneLineTip": "18字以内一句卖点或窍门"',
    '    }',
    '  ]',
    '}'
  ].join('\n');

  const userLines = [
    `我手头有的材料：${cleaned.join('、')}`,
    toolFilter !== 'any' ? `限定厨具：${toolLabel}` : '厨具偏好：不限',
    tasteFilter !== 'any' ? `口味/时间偏好：${tasteLabel}` : '口味偏好：不限',
    excludeList.length > 0 ? `以下吃法已经看过了，请换一批新思路，不要重复：${excludeList.join('、')}` : ''
  ].filter(Boolean);

  logger.info('AiPairing', `发起 AI 食材搭配（${mode}）`, cleaned.join(','));
  const completion = await callDeepSeekCompletion(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userLines.join('\n') }
    ],
    aiConfig,
    { temperature: 0.7, preferJson: true, disableWebSearch: true, signal }
  );

  return parsePairingSuggestionsPayload(completion.content, cleaned, mode, excludeList);
}

/**
 * 将 AI 生成的家常料理原始 JSON 归一化为合法的 Recipe（默认 2人份，支持 1/2/4人份换算）
 */
export function normalizeCulinaryAiRecipe(
  raw: Record<string, unknown>,
  idea: PairingDishIdea,
  coverImage?: string
): Recipe {
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 18)
      : idea.title;
  const subtitle =
    typeof raw.subtitle === 'string' && raw.subtitle.trim()
      ? raw.subtitle.trim().slice(0, 22)
      : idea.oneLineTip;

  const rawIngredients = Array.isArray(raw.ingredients) ? raw.ingredients : [];
  const ingredients: Ingredient[] = rawIngredients
    .map((item, idx): Ingredient | null => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const ingName = typeof rec.name === 'string' ? rec.name.trim().slice(0, 18) : '';
      if (!ingName) return null;
      const rawAmount = Number(rec.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 100000) return null;
      const amount = rawAmount;
      const unit =
        typeof rec.unit === 'string' && rec.unit.trim()
          ? rec.unit.trim().slice(0, 6)
          : '克';
      const stepIndex = Number.isInteger(Number(rec.stepIndex))
        ? Math.max(1, Number(rec.stepIndex))
        : 1;
      return {
        id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `ing_${idx + 1}`,
        name: ingName,
        amount,
        unit,
        discrete: Boolean(rec.discrete) || ['个', '颗', '块', '片', '包', '根', '盒'].includes(unit),
        isSugar: false,
        note: typeof rec.note === 'string' && rec.note.trim() ? rec.note.trim().slice(0, 24) : undefined,
        stepIndex
      };
    })
    .filter((item): item is Ingredient => item !== null);

  if (!ingredients.length || ingredients.length !== rawIngredients.length) {
    throw new Error('生成的配料或用量不完整，请重新生成，避免按错误份量制作');
  }
  const used = new Set<string>();
  const aliases = new Map<string, string[]>();
  for (const i of ingredients) {
    const original = i.id;
    for (let n = 2; used.has(i.id); n++) i.id = original + '_' + n;
    used.add(i.id);
    aliases.set(original, [...(aliases.get(original) ?? []), i.id]);
  }
  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  const steps: RecipeStep[] = rawSteps
    .map((step, idx): RecipeStep | null => {
      if (!step || typeof step !== 'object') return null;
      const rec = step as Record<string, unknown>;
      const instruction = typeof rec.instruction === 'string' ? rec.instruction.trim() : '';
      if (!instruction) return null;
      const phase =
        typeof rec.phase === 'string' && rec.phase.trim()
          ? rec.phase.trim().slice(0, 10)
          : `第 ${idx + 1} 步`;
      const warn = typeof rec.warn === 'string' && rec.warn.trim() ? rec.warn.trim().slice(0, 48) : undefined;
      const cue =
        typeof rec.cue === 'string' && rec.cue.trim()
          ? rec.cue.trim().slice(0, 36)
          : '炒香熟透、色泽均匀即可进入下一步';
      const rawStepIngs = Array.isArray(rec.ingredientIds) ? rec.ingredientIds : [];
      const ingredientIds = [...new Set(rawStepIngs.flatMap(id =>
        typeof id === 'string' ? aliases.get(id.trim()) ?? [] : []))];
      const timerMinutes = Number(rec.timerMinutes);
      const timerPreset =
        Number.isFinite(timerMinutes) && timerMinutes > 0 && timerMinutes <= 180
          ? {
              id: `timer_pair_${idx + 1}`,
              label: phase,
            seconds: Math.max(1, Math.round(timerMinutes * 60)),
              theme: (idea.cooker === 'oven' || idea.cooker === 'airfryer' ? 'oven' : 'rest') as 'oven' | 'rest'
            }
          : undefined;

      const rawOvenTemp = Number(rec.ovenTempBase);
      const ovenTempBase =
        Number.isFinite(rawOvenTemp) && rawOvenTemp >= 80 && rawOvenTemp <= 250
          ? Math.round(rawOvenTemp)
          : undefined;

      return {
        index: idx + 1,
        phase,
        instruction,
        warn,
        ovenTempBase,
        ingredientIds,
        timerPreset,
        visual: {
          label: phase,
          cue,
          illustrationKey: 'fold_good'
        }
      };
    })
    .filter((s): s is RecipeStep => s !== null);

  if (steps.length === 0) {
    throw new Error('教程步骤生成不完整，请点重试再试一次');
  }

  for (const ing of ingredients) {
    const ref = steps.find(s => s.ingredientIds.includes(ing.id));
    ing.stepIndex = ref?.index ?? Math.min(ing.stepIndex, steps.length);
    if (!ref) steps[ing.stepIndex - 1].ingredientIds.push(ing.id);
  }

  const tools = sanitizeStringList(raw.tools, 6);
  if (tools.length === 0) tools.push(idea.cookerLabel);

  const noOven = idea.cooker !== 'oven' && raw.noOven !== false;
  const rawBaseTemp = Number(raw.baseTemp);
  const baseTemp =
    !noOven && Number.isFinite(rawBaseTemp) && rawBaseTemp >= 80 && rawBaseTemp <= 250
      ? Math.round(rawBaseTemp)
      : undefined;
  const rawBaseMins = Number(raw.baseBakeMinutes);
  const baseBakeMinutes =
    !noOven && Number.isFinite(rawBaseMins) && rawBaseMins > 0
      ? Math.round(rawBaseMins)
      : undefined;

  const rawTotal = Number(raw.totalMinutes);
  const totalMinutes =
    Number.isFinite(rawTotal) && rawTotal >= 5 && rawTotal <= 240
      ? Math.round(rawTotal)
      : idea.minutes;

  const difficulty = raw.difficulty === 2 || raw.difficulty === 3 ? raw.difficulty : 1;

  return {
    id: `ai_pair_recipe_${Date.now().toString(36)}`,
    name,
    subtitle,
    category: '家常料理',
    recipeKind: 'culinary',
    difficulty,
    totalMinutes,
    noOven,
    tools,
    baseMoldId: 'serving_2',
    supportedMoldIds: ['serving_1', 'serving_2', 'serving_4'],
    baseTemp,
    baseBakeMinutes,
    coverImage: coverImage || undefined,
    coverKey: 'savory',
    isAiGenerated: true,
    sourceNote: `搭一搭现配 · 2人份基准`,
    ingredients,
    steps
  };
}

export interface GeneratedPairingRecipeResult {
  recipe: Recipe;
  imageStatus: 'generated' | 'fallback';
}

/**
 * 按选中的「搭一搭」吃法卡片，一键生成完整的分步实操教程（自动区分甜品与家常料理）
 */
export async function generatePairingRecipeWithAi(
  idea: PairingDishIdea,
  userIngredients: string[],
  aiConfig: AiServiceConfig,
  signal?: AbortSignal
): Promise<GeneratedPairingRecipeResult> {
  const isBaking = idea.kind === 'baking';

  const systemPrompt = isBaking
    ? [
        '你是「甜帮帮」烘焙主厨暖暖，面向居家新手写零失败分步甜品教程。',
        '要求：纯简体中文；所有食材用克(g)/毫升(ml)/个；每步 1~2 句清晰动作 + 1 句避坑提示 + 肉眼完成标准；只输出合法 JSON。',
        'JSON 字段：name, subtitle, category(蛋糕|芝士|饼干|泡芙塔派|布丁慕斯|面包司康|中式糕点|中式糖水|糖果小吃|免烤箱), difficulty(1|2|3), totalMinutes, noOven, tools[], baseMoldId(round_4|round_6|round_8|toast_450|pan_28|cup_6), baseTemp, baseBakeMinutes, coverPromptEn(英文暖色甜品实拍图提示词), ingredients[{id,name,amount,unit,isSugar,discrete,note,stepIndex}], steps[{phase,instruction,warn,ovenTempBase,ingredientIds,timerMinutes,cue,termKey}]'
      ].join('\n')
    : [
        '你是「甜帮帮」家常菜主厨，面向普通家庭和新手写一看就懂的分步料理教程（默认按 2 人份设计）。',
        '要求：',
        '1. 纯简体中文，不用英文单位（不用 cup/tbsp/oz/g 也尽量用中文「克/勺/个/块/根/瓣」）。',
        '2. 明确交代火候（小火/中火/大火）、下锅顺序、肉眼熟度判断标准，3～6 个清晰步骤，每步动作不啰嗦。',
        '3. 若步骤有焖煮/烤制/煮面等待，填写 timerMinutes（分钟整数）方便厨房倒计时。',
        '4. 仅输出合法 JSON，不要 Markdown 代码块。',
        'JSON 字段：',
        '{',
        '  "name": "菜名(<=14字)",',
        '  "subtitle": "一句话卖点(<=18字)",',
        '  "difficulty": 1或2,',
        '  "totalMinutes": 预计总耗时分钟整数,',
        '  "noOven": true或false,',
        '  "tools": ["炒锅"],',
        '  "baseTemp": 用烤箱时填摄氏度否则省略,',
        '  "baseBakeMinutes": 用烤箱时填分钟否则省略,',
        '  "coverPromptEn": "Warm natural light overhead Chinese home-cooked food photography of this dish on ceramic plate, appetizing, realistic, no text",',
        '  "ingredients": [{ "id": "ing1", "name": "土豆", "amount": 300, "unit": "克", "discrete": false, "note": "切薄片", "stepIndex": 1 }],',
        '  "steps": [{ "phase": "切配备料", "instruction": "具体动作", "warn": "1句避坑", "ingredientIds": ["ing1"], "timerMinutes": 0, "cue": "完成状态标准" }]',
        '}'
      ].join('\n');

  const userPrompt = [
    `请帮我把「${idea.title}」写成完整分步教程。`,
    `推荐厨具：${idea.cookerLabel}；预计约 ${idea.minutes} 分钟。`,
    `用户手头已有食材：${userIngredients.join('、') || '无指定'}。`,
    `这道菜核心材料：${idea.coreIngredients.join('、')}。`,
    `核心要点：${idea.oneLineTip}`
  ].join('\n');

  logger.info('AiPairing', `一键生成搭一搭教程：${idea.title}`);
  const completion = await callDeepSeekCompletion(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    aiConfig,
    { temperature: 0.45, preferJson: true, disableWebSearch: true, signal }
  );

  const parsed = extractJsonObject(completion.content);

  if (isBaking) {
    const normalized = normalizeAndAuditAiRecipe(parsed, idea.title);
    const coverPromptEn =
      typeof parsed.coverPromptEn === 'string' && parsed.coverPromptEn.trim()
        ? parsed.coverPromptEn.trim()
        : normalized.coverPromptEn;
    const generatedCover = await tryGenerateCoverImage(aiConfig, coverPromptEn, signal);
    const recipe: Recipe = {
      ...normalized.recipe,
      recipeKind: 'baking',
      coverImage: generatedCover || normalized.recipe.coverImage,
      sourceNote: '搭一搭现配'
    };
    return {
      recipe,
      imageStatus: generatedCover ? 'generated' : 'fallback'
    };
  }

  const coverPromptEn =
    typeof parsed.coverPromptEn === 'string' && parsed.coverPromptEn.trim()
      ? parsed.coverPromptEn.trim()
      : `Warm natural daylight home-cooked Chinese dish photography of ${idea.title}, appetizing, ceramic bowl on wood table, no text`;

  const generatedCover = await tryGenerateCoverImage(aiConfig, coverPromptEn, signal);
  const recipe = normalizeCulinaryAiRecipe(parsed, idea, generatedCover || undefined);
  return {
    recipe,
    imageStatus: generatedCover ? 'generated' : 'fallback'
  };
}

/**
 * 将底层网络/限流/解析错误转换为面向新手的大白话中文提示
 */
export function toFriendlyPairingError(err: unknown): string {
  if (err instanceof AiAbortError) return '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('offline')
  ) {
    return '现在没连上网，离线常见食材依然可以点选，联网后再点重试。';
  }
  if (lower.includes('timeout') || msg.includes('超时')) {
    return '响应有点慢，稍等一下点「重试」再试试。';
  }
  if (lower.includes('429') || msg.includes('限流') || msg.includes('额度')) {
    return '当前问的人有点多，过一分钟再点「重试」。';
  }
  if (lower.includes('401') || lower.includes('403') || msg.includes('密钥') || lower.includes('api key')) {
    return '请到「烤箱 → 高级」检查对话服务地址和密钥。';
  }
  if (msg && /^[\u4e00-\u9fa5\d，。！？、：「」\s·~～]+$/.test(msg) && !msg.includes('JSON') && !msg.includes('AI')) {
    return msg;
  }
  return '这次没整理好，换个食材说法或点「重试」再试试。';
}
