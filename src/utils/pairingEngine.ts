import { OFFLINE_INGREDIENT_PAIRINGS } from '../data/ingredientPairings';
import type {
  OfflineIngredientEntry,
  OfflinePairingIdea,
  PairingDishIdea,
  PairingSuggestionResult,
  PairingTasteFilter,
  PairingToolFilter
} from '../types/baking';

export const MAX_SELECTED_INGREDIENTS = 8;

const PANTRY_STAPLES = new Set([
  '油',
  '食用油',
  '植物油',
  '盐',
  '食盐',
  '水',
  '清水',
  '开水',
  '温水',
  '葱',
  '小葱',
  '葱花',
  '姜',
  '蒜',
  '蒜末',
  '生抽',
  '酱油',
  '老抽',
  '醋',
  '料酒',
  '淀粉',
  '黑胡椒',
  '胡椒粉',
  '香油',
  '白芝麻'
]);

function norm(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase();
}

const ALIAS_MAP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const entry of OFFLINE_INGREDIENT_PAIRINGS) {
    map.set(norm(entry.name), entry.name);
    for (const alias of entry.aliases ?? []) {
      map.set(norm(alias), entry.name);
    }
  }
  return map;
})();

/**
 * 将用户输入的单个食材名称做清洗与常见别名归一（如 “牛油底料” -> “火锅底料”）
 */
export function canonicalizeIngredient(raw: string): string {
  const clean = raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const key = clean.toLowerCase();
  return ALIAS_MAP.get(key) ?? clean;
}

/**
 * 解析输入栏中可能包含多个食材的文本（支持中英文逗号、顿号、分号、空格分隔）
 */
export function parseIngredientInput(raw: string, existing: string[] = []): string[] {
  const safe = raw.normalize('NFKC').slice(0, 240);
  const parts = safe
    .split(/[,，、;；\s\n]+/)
    .map((item) => canonicalizeIngredient(item))
    .filter((item) => item.length > 0 && item.length <= 24);

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const item of [...existing.map(canonicalizeIngredient), ...parts]) {
    if (!item) continue;
    const key = norm(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= MAX_SELECTED_INGREDIENTS) break;
  }
  return merged;
}

export function isPantryStaple(ingredientName: string): boolean {
  return PANTRY_STAPLES.has(norm(ingredientName));
}

function sameFood(a: string, b: string): boolean {
  if (a === b) return true;
  // 调味品、加工品和原料不能仅凭子串相互满足。
  if (/(酱|沙司|汁|油|粉|糖浆|罐头|干|泥|汤底|底料|调料|饮料|奶茶)$/.test(a) ||
      /(酱|沙司|汁|油|粉|糖浆|罐头|干|泥|汤底|底料|调料|饮料|奶茶)$/.test(b)) return false;
  return (a.length >= 2 && b.includes(a)) || (b.length >= 2 && a.includes(b));
}

/**
 * 判断一条菜谱里的食材标签是否被用户手头食材命中（支持 “肥牛或丸子” 这类或关系与部分包含）
 */
export function ingredientMatchesUser(recipeIngredient: string, userIngredients: string[]): boolean {
  const candidates = recipeIngredient
    .split(/[或/]/)
    .map((s) => canonicalizeIngredient(s))
    .filter(Boolean);

  for (const cand of candidates) {
    const cNorm = norm(cand);
    for (const u of userIngredients) {
      const uNorm = norm(canonicalizeIngredient(u));
      if (!uNorm) continue;
      if (sameFood(cNorm, uNorm)) return true;
    }
  }
  return false;
}

/**
 * 计算一道吃法相对用户手头食材的“已有”与“再补”列表
 */
export function buildPairingDishIdea(
  idea: OfflinePairingIdea,
  userIngredients: string[]
): PairingDishIdea {
  const have: string[] = [];
  const missing: string[] = [];
  const seenHave = new Set<string>();
  const seenMissing = new Set<string>();

  for (const item of idea.coreIngredients) {
    const clean = item.trim();
    if (!clean) continue;
    if (ingredientMatchesUser(clean, userIngredients)) {
      const key = norm(clean);
      if (!seenHave.has(key)) {
        seenHave.add(key);
        have.push(clean);
      }
    } else if (!isPantryStaple(clean)) {
      const key = norm(clean);
      if (!seenMissing.has(key)) {
        seenMissing.add(key);
        missing.push(clean);
      }
    }
  }

  for (const extra of idea.optionalExtras ?? []) {
    const clean = extra.trim();
    if (!clean) continue;
    if (ingredientMatchesUser(clean, userIngredients)) {
      const key = norm(clean);
      if (!seenHave.has(key)) {
        seenHave.add(key);
        have.push(clean);
      }
    }
  }

  return {
    ...idea,
    haveIngredients: have,
    missingIngredients: missing
  };
}

function matchesFilters(
  idea: OfflinePairingIdea,
  toolFilter: PairingToolFilter,
  tasteFilter: PairingTasteFilter
): boolean {
  if (toolFilter !== 'any' && idea.cooker !== toolFilter) return false;
  if (tasteFilter !== 'any' && !idea.tasteTags.includes(tasteFilter)) return false;
  return true;
}

function findOfflineEntry(ingredient: string): OfflineIngredientEntry | null {
  const canon = canonicalizeIngredient(ingredient);
  const target = norm(canon);
  if (!target) return null;

  for (const entry of OFFLINE_INGREDIENT_PAIRINGS) {
    if (norm(entry.name) === target) return entry;
    if ((entry.aliases ?? []).some((a) => norm(a) === target)) return entry;
  }
  if (target.length >= 2) {
    for (const entry of OFFLINE_INGREDIENT_PAIRINGS) {
      if (sameFood(norm(entry.name), target)) {
        return entry;
      }
    }
  }
  return null;
}

export interface MatchOfflineOptions {
  toolFilter?: PairingToolFilter;
  tasteFilter?: PairingTasteFilter;
}

export interface OfflineMatchOutcome {
  hit: boolean;
  result: PairingSuggestionResult | null;
}

/**
 * 离线本地搭配匹配引擎：
 * - 单品模式（1 样食材）：命中离线单品库后返回专属搭配公式与按偏好过滤后的吃法卡片；
 * - 清冰箱模式（≥2 样食材）：跨全库检索至少命中 2 样手头材料的菜品，按“命中率高、补买少”排序；
 * - 若未命中（冷门食材、严苛过滤或跨界混搭），返回 hit: false 交由 AI 实时搭配兜底。
 */
export function matchOfflinePairings(
  rawIngredients: string[],
  options: MatchOfflineOptions = {}
): OfflineMatchOutcome {
  const toolFilter = options.toolFilter ?? 'any';
  const tasteFilter = options.tasteFilter ?? 'any';

  const ingredients: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawIngredients) {
    const clean = canonicalizeIngredient(raw);
    if (!clean || clean.length > 24) continue;
    const key = norm(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    ingredients.push(clean);
    if (ingredients.length >= MAX_SELECTED_INGREDIENTS) break;
  }

  if (ingredients.length === 0) {
    return { hit: false, result: null };
  }

  // 模式 1：单品找搭档
  if (ingredients.length === 1) {
    const entry = findOfflineEntry(ingredients[0]);
    if (!entry) return { hit: false, result: null };
    const matchedIdeas = entry.ideas
      .filter((idea) => matchesFilters(idea, toolFilter, tasteFilter))
      .map((idea) => buildPairingDishIdea(idea, ingredients));

    if (matchedIdeas.length === 0) {
      return { hit: false, result: null };
    }

    return {
      hit: true,
      result: {
        mode: 'single',
        source: 'offline',
        formula: entry.formula,
        ideas: matchedIdeas.slice(0, 4),
        ingredientsUsed: ingredients
      }
    };
  }

  // 模式 2：多食材清冰箱
  const dedupedIdeas = new Map<string, OfflinePairingIdea>();
  for (const entry of OFFLINE_INGREDIENT_PAIRINGS) {
    for (const idea of entry.ideas) {
      if (!dedupedIdeas.has(idea.id)) {
        dedupedIdeas.set(idea.id, idea);
      }
    }
  }

  const scored: { dish: PairingDishIdea; score: number; matchedUserCount: number }[] = [];
  for (const idea of dedupedIdeas.values()) {
    if (!matchesFilters(idea, toolFilter, tasteFilter)) continue;

    const allIdeaIngredients = [...idea.coreIngredients, ...(idea.optionalExtras ?? [])];
    let matchedUserCount = 0;
    for (const u of ingredients) {
      if (allIdeaIngredients.some((ri) => ingredientMatchesUser(ri, [u]))) {
        matchedUserCount += 1;
      }
    }
    if (matchedUserCount < 2) continue;

    const dish = buildPairingDishIdea(idea, ingredients);
    if (dish.missingIngredients.length > 2) continue;
    const score = matchedUserCount * 4 + dish.haveIngredients.length * 2 - dish.missingIngredients.length * 2;
    scored.push({ dish, score, matchedUserCount });
  }

  if (scored.length === 0) {
    return { hit: false, result: null };
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.dish.missingIngredients.length !== b.dish.missingIngredients.length) {
      return a.dish.missingIngredients.length - b.dish.missingIngredients.length;
    }
    return a.dish.minutes - b.dish.minutes;
  });

  const topIdeas = scored.slice(0, 4).map((s) => s.dish);
  const allReadyCount = topIdeas.filter((d) => d.missingIngredients.length === 0).length;
  const formula =
    allReadyCount > 0
      ? `已凑出 ${allReadyCount} 道手头全齐吃法，直接下锅不买菜`
      : `优先用掉手头材料，最多补 1～2 样就能开饭`;

  return {
    hit: true,
    result: {
      mode: 'pantry',
      source: 'offline',
      formula,
      ideas: topIdeas,
      ingredientsUsed: ingredients
    }
  };
}
