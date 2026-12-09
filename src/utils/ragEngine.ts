import { RAG_KNOWLEDGE_BASE, type RagCategory, type RagChunk } from '../data/ragKnowledgeBase';

/** 烘焙领域中文同义词/口语映射表，用于本地 Query Expansion */
const BAKING_SYNONYMS: Record<string, string[]> = {
  塌了: ['塌腰', '回缩', '塌陷', '扁了'],
  塌腰: ['回缩', '塌陷', '戚风'],
  回缩: ['塌腰', '塌陷', '戚风'],
  缩腰: ['塌腰', '回缩', '戚风'],
  死面: ['布丁层', '沉底', '湿粘', '乳化'],
  布丁层: ['沉底', '乳化', '底火'],
  开裂: ['裂口', '爆裂', '裂纹', '温差'],
  豆渣: ['打发过头', '渣化', '豆腐渣', '油水分离'],
  豆腐渣: ['打发过头', '渣化', '油水分离'],
  水油分离: ['油水分离', '乳化', '打发过头'],
  油水分离: ['水油分离', '乳化', '奶油', '黄油'],
  低粉: ['低筋面粉', '中筋面粉', '玉米淀粉', '替代'],
  没有低筋面粉: ['低筋面粉', '中筋面粉', '玉米淀粉', '替代'],
  没低粉: ['低筋面粉', '中筋面粉', '玉米淀粉', '替代'],
  淡奶油: ['鲜奶油', '打发', '乳脂', '替代'],
  打不发: ['淡奶油', '蛋白', '温度', '无水无油'],
  硬性发泡: ['干性发泡', '直立', '尖角'],
  干性发泡: ['硬性发泡', '蛋白霜', '尖角'],
  湿性发泡: ['大弯钩', '蛋白霜'],
  摊成饼: ['摊平', '曲奇', '没花纹', '黄油'],
  变扁: ['摊平', '曲奇', '黄油'],
  不凝固: ['吉利丁', '慕斯', '菠萝', '猕猴桃'],
  没冻住: ['吉利丁', '慕斯', '不凝固'],
  太甜: ['减糖', '少放糖', '代糖'],
  少放糖: ['减糖', '太甜'],
  蜂窝: ['气孔', '布丁', '水浴', '老了'],
  几寸: ['模具换算', '6寸转8寸', '面积公式'],
  换算: ['模具换算', '烘焙百分比', '1杯多少克', '量杯'],
  cup: ['1杯多少克', '量杯', '换算'],
  量杯: ['1杯多少克', '换算', '大勺', '小勺'],
  tbsp: ['大勺', '小勺', '换算'],
  tsp: ['小勺', '大勺', '换算'],
  华氏: ['华氏度', '换算'],
  甘纳许: ['巧克力', '淡奶油比例', '淋面', '生巧'],
  发白: ['调温', '起霜', '巧克力结晶'],
  反砂: ['焦糖', '熬糖', '糖浆温度']
};

const MAX_QUERY_LENGTH = 2048;

export interface RagSearchHit {
  chunk: RagChunk;
  score: number;
  confidence: '高匹配' | '相关参考';
  matchedTerms: string[];
}

export interface RagQueryResult {
  query: string;
  expandedTerms: string[];
  hits: RagSearchHit[];
  synthesizedAnswer: string;
  topActionSteps: string[];
  latencyMs: number;
}

/**
 * 中英混合轻量分词器：保留英文/数字词元，对中文提取 2-gram 与关键单/多字词
 */
export function tokenizeBakingText(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase().trim();
  if (!normalized) return [];

  const tokens = new Set<string>();

  // 英文词、数字、温度比例（如 150℃, 2:1, 6寸）
  const asciiMatches = normalized.match(/[a-z0-9]+(?:[:.][a-z0-9]+)?/g);
  if (asciiMatches) {
    asciiMatches.forEach((m) => tokens.add(m));
  }

  // 提取连续中文段，生成 2-gram 和 3-gram
  const zhSegments = normalized.match(/[\u4e00-\u9fa5]+/g);
  if (zhSegments) {
    zhSegments.forEach((seg) => {
      if (seg.length <= 4) {
        tokens.add(seg);
      }
      for (let i = 0; i < seg.length; i++) {
        if (i + 2 <= seg.length) tokens.add(seg.slice(i, i + 2));
        if (i + 3 <= seg.length) tokens.add(seg.slice(i, i + 3));
      }
    });
  }

  return Array.from(tokens);
}

/**
 * 烘焙领域同义词查询扩展
 */
export function expandBakingQuery(query: string): string[] {
  const q = query.slice(0, MAX_QUERY_LENGTH).normalize('NFKC').toLowerCase().trim();
  const extra = new Set<string>();
  const asciiWords = new Set(q.match(/[a-z]+/g) ?? []);

  for (const [trigger, syns] of Object.entries(BAKING_SYNONYMS)) {
    if (/^[a-z]+$/.test(trigger) ? asciiWords.has(trigger) : q.includes(trigger)) {
      syns.forEach((s) => extra.add(s));
    }
  }
  return Array.from(extra);
}

// 预计算 IDF 表，毫秒级离线 BM25 检索
const DOC_COUNT = RAG_KNOWLEDGE_BASE.length;
const DOC_TOKENS: Map<string, { title: Set<string>; keywords: Set<string>; body: Set<string>; len: number }> = new Map();
const DOC_FREQ: Map<string, number> = new Map();
let AVG_DOC_LEN = 1;

(function buildInvertedIndex() {
  let totalLen = 0;
  for (const chunk of RAG_KNOWLEDGE_BASE) {
    const titleSet = new Set(tokenizeBakingText(chunk.title));
    const kwSet = new Set(tokenizeBakingText(chunk.keywords.join(' ')));
    const bodySet = new Set(
      tokenizeBakingText(`${chunk.summary} ${chunk.content} ${chunk.actionSteps.join(' ')}`)
    );
    const union = new Set([...titleSet, ...kwSet, ...bodySet]);
    DOC_TOKENS.set(chunk.id, {
      title: titleSet,
      keywords: kwSet,
      body: bodySet,
      len: union.size
    });
    totalLen += union.size;
    for (const tok of union) {
      DOC_FREQ.set(tok, (DOC_FREQ.get(tok) ?? 0) + 1);
    }
  }
  AVG_DOC_LEN = totalLen / Math.max(1, DOC_COUNT);
})();

function idf(term: string): number {
  const df = DOC_FREQ.get(term) ?? 0;
  return Math.log(1 + (DOC_COUNT - df + 0.5) / (df + 0.5));
}

/**
 * 本地离线混合 RAG 检索与回答合成
 */
export function queryLocalBakingRag(
  query: string,
  options?: { category?: RagCategory | '全部'; topK?: number }
): RagQueryResult {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const requestedTopK = options?.topK;
  const topK = typeof requestedTopK === 'number' && Number.isFinite(requestedTopK)
    ? Math.max(0, Math.floor(requestedTopK)) : 4;
  const cleanQuery = query.trimStart().slice(0, MAX_QUERY_LENGTH).trimEnd();

  const pool =
    options?.category && options.category !== '全部'
      ? RAG_KNOWLEDGE_BASE.filter((c) => c.category === options.category)
      : RAG_KNOWLEDGE_BASE;

  if (!cleanQuery) {
    return {
      query: '',
      expandedTerms: [],
      hits: pool.slice(0, topK).map((chunk) => ({
        chunk,
        score: 1,
        confidence: '相关参考',
        matchedTerms: []
      })),
      synthesizedAnswer: '',
      topActionSteps: [],
      latencyMs: 0
    };
  }

  const rawTokens = tokenizeBakingText(cleanQuery);
  const rawTokenSet = new Set(rawTokens);
  const expanded = expandBakingQuery(cleanQuery);
  const expandedTokens = tokenizeBakingText(expanded.join(' '));
  const queryLower = cleanQuery.normalize('NFKC').toLowerCase();

  const k1 = 1.2;
  const b = 0.75;

  const scored: RagSearchHit[] = [];

  for (const chunk of pool) {
    const idx = DOC_TOKENS.get(chunk.id);
    if (!idx) continue;

    let score = 0;
    const matched = new Set<string>();

    // 1. 关键词精确命中强加权
    for (const kw of chunk.keywords) {
      const kwLower = kw.toLowerCase();
      const direct = queryLower.includes(kwLower);
      if (direct || expanded.includes(kwLower)) {
        score += direct ? 5.5 : 2;
        matched.add(kw);
      }
    }

    // 2. 原始查询词 BM25 加权打分
    const normFactor = 1 - b + b * (idx.len / AVG_DOC_LEN);
    for (const tok of rawTokens) {
      let tf = 0;
      if (idx.title.has(tok)) tf += 3.0;
      if (idx.keywords.has(tok)) tf += 2.5;
      if (idx.body.has(tok)) tf += 1.0;
      if (tf > 0) {
        const termIdf = idf(tok);
        score += termIdf * ((tf * (k1 + 1)) / (tf + k1 * normFactor));
        if (tok.length >= 2) matched.add(tok);
      }
    }

    // 3. 同义词扩展柔和补充打分
    for (const tok of expandedTokens) {
      if (rawTokenSet.has(tok)) continue;
      let tf = 0;
      if (idx.title.has(tok)) tf += 1.4;
      if (idx.keywords.has(tok)) tf += 1.2;
      if (idx.body.has(tok)) tf += 0.5;
      if (tf > 0) {
        score += idf(tok) * ((tf * (k1 + 1)) / (tf + k1 * normFactor)) * 0.65;
      }
    }

    if (score > 0.6) {
      scored.push({
        chunk,
        score: Number(score.toFixed(2)),
        confidence: score >= 6.5 ? '高匹配' : '相关参考',
        matchedTerms: Array.from(matched).slice(0, 5)
      });
    }
  }

  scored.sort((aHit, bHit) => bHit.score - aHit.score);
  const hits = scored.slice(0, topK);

  // 基于召回证据自动合成结构化回答（纯本机确定性抽取，零幻觉）
  let synthesizedAnswer = '';
  const topActionSteps: string[] = [];

  if (hits.length > 0) {
    const primary = hits[0].chunk;
    const secondary = hits[1] && hits[1].score >= hits[0].score * 0.55 ? hits[1].chunk : null;
    synthesizedAnswer = secondary
      ? `${primary.summary} 另外可同步排查：${secondary.summary}`
      : primary.summary;

    primary.actionSteps.forEach((step) => {
      if (topActionSteps.length < 4) topActionSteps.push(step);
    });
    if (secondary && topActionSteps.length < 4 && secondary.actionSteps[0]) {
      topActionSteps.push(`补充建议（${secondary.title.slice(0, 12)}…）：${secondary.actionSteps[0]}`);
    }
  } else {
    synthesizedAnswer =
      '本地离线智库暂未查到相关条目，可以直接点击下方让已配置好的 DeepSeek 联网搜索并深度思考诊断。';
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    query: cleanQuery,
    expandedTerms: expanded.slice(0, 6),
    hits,
    synthesizedAnswer,
    topActionSteps,
    latencyMs: Math.max(0.1, Number((end - start).toFixed(1)))
  };
}

export interface DeepSeekRagContext {
  contextText: string;
  usedTitles: string[];
  relatedRecipeIds: string[];
}

/**
 * 供 DeepSeek 在生成教程或联网诊断时自动调用的本地智库 RAG 检索器：
 * 按查询自动召回最相关的本地烘焙科学分块并整理成高密度中文参考上下文，
 * 让 DeepSeek 在需要时自动遵循轻焙本地智库的精准配比、温控与防翻车铁律。
 */
export function buildRagContextForDeepSeek(query: string, topK = 3): DeepSeekRagContext {
  const boundedQuery = query.trimStart().slice(0, MAX_QUERY_LENGTH);
  if (!tokenizeBakingText(boundedQuery).length) return { contextText: '', usedTitles: [], relatedRecipeIds: [] };
  const res = queryLocalBakingRag(boundedQuery, { topK });
  if (res.hits.length === 0) {
    return { contextText: '', usedTitles: [], relatedRecipeIds: [] };
  }

  const usedTitles: string[] = [];
  const relatedIds = new Set<string>();
  const blocks: string[] = [];

  res.hits.forEach((hit, idx) => {
    const c = hit.chunk;
    usedTitles.push(c.title);
    if (c.relatedRecipeId) relatedIds.add(c.relatedRecipeId);
    blocks.push(
      `[智库参考 ${idx + 1}]《${c.title}》（分类：${c.category}）\n` +
        `核心结论：${c.summary}\n` +
        `原理细节：${c.content.slice(0, 260)}\n` +
        `关键做法：${c.actionSteps.join('；')}`
    );
  });

  return {
    contextText: blocks.join('\n\n'),
    usedTitles,
    relatedRecipeIds: Array.from(relatedIds)
  };
}
