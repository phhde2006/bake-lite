import React, { useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  Globe,
  HelpCircle,
  KeyRound,
  Loader2,
  Search,
  Settings,
  Sparkles,
  UserCheck,
  X
} from 'lucide-react';
import { RAG_KNOWLEDGE_BASE, type RagCategory, type RagChunk } from '../data/ragKnowledgeBase';
import type { AiServiceConfig, Recipe } from '../types/baking';
import { queryLocalBakingRag } from '../utils/ragEngine';
import {
  diagnoseBakingWithDeepSeek,
  type AiRagDiagnosisResult
} from '../utils/aiRecipeService';
import { logger } from '../utils/logger';

interface RagKnowledgeViewProps {
  aiConfig: AiServiceConfig;
  recipes: Recipe[];
  onOpenRecipe: (recipeId: string) => void;
  onGoConfigureAi: () => void;
  onQuickSaveApiKey: (apiKey: string, baseUrl?: string) => void;
  onOpenGuide: () => void;
}

const CATEGORIES: (RagCategory | '全部')[] = [
  '全部',
  '翻车诊断',
  '打发与乳化',
  '巧克力与糖艺',
  '吉利丁与慕斯',
  '食材替代与换算',
  '烤箱与基础工艺'
];

const QUICK_QUESTIONS = [
  '新手推荐做什么甜品',
  '戚风塌腰回缩',
  '没低筋面粉怎么替',
  '淡奶油油水分离',
  '一满杯面粉多少克',
  '慕斯加菠萝不凝固'
];

export const RagKnowledgeView: React.FC<RagKnowledgeViewProps> = ({
  aiConfig,
  recipes,
  onOpenRecipe,
  onGoConfigureAi,
  onQuickSaveApiKey,
  onOpenGuide
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<RagCategory | '全部'>('全部');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // 陈师傅（烘焙诊断与选品专家）联网诊断状态
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDiagnosis, setAiDiagnosis] = useState<AiRagDiagnosisResult | null>(null);
  const [aiDiagnosisQuery, setAiDiagnosisQuery] = useState<string>('');
  const [showReasoning, setShowReasoning] = useState(false);

  // 未配置 Key 时点击「查一查」可在当前页直接展开快捷填写，不阻拦用户
  const [showInlineKeyBox, setShowInlineKeyBox] = useState(false);
  const [inlineKey, setInlineKey] = useState(aiConfig.apiKey);
  const [inlineBaseUrl, setInlineBaseUrl] = useState(aiConfig.baseUrl || 'https://api.deepseek.com');

  const inputRef = useRef<HTMLInputElement | null>(null);
  const expertCardRef = useRef<HTMLDivElement | null>(null);
  const hasAiKey = aiConfig.apiKey.trim().length > 0;

  const ragResult = useMemo(() => {
    const res = queryLocalBakingRag(query, { category, topK: 6 });
    if (query.trim()) {
      logger.info('LocalRAG', `离线检索「${query.trim()}」命中 ${res.hits.length} 条`, `${res.latencyMs}毫秒`);
    }
    return res;
  }, [query, category]);

  const browseChunks: RagChunk[] = useMemo(() => {
    if (category === '全部') return RAG_KNOWLEDGE_BASE;
    return RAG_KNOWLEDGE_BASE.filter((c) => c.category === category);
  }, [category]);

  const isSearching = query.trim().length > 0;
  const noLocalHit = isSearching && ragResult.hits.length === 0;

  const triggerDeepSeekExpert = async (targetQuery?: string, overrideConfig?: AiServiceConfig) => {
    const q = (targetQuery ?? inputRef.current?.value ?? query).trim();
    const activeCfg = overrideConfig ?? aiConfig;
    if (!q) {
      setAiError('请先输入想问的问题或想让专家推荐的内容（例如：新手推荐）');
      return;
    }

    if (!activeCfg.apiKey.trim()) {
      setInlineKey('');
      setInlineBaseUrl(activeCfg.baseUrl || 'https://api.deepseek.com');
      setShowInlineKeyBox(true);
      setAiError('填写 DeepSeek 密钥后，陈师傅即可立刻为你联网诊断并给出专属建议');
      return;
    }

    setShowInlineKeyBox(false);
    setAiError(null);
    setAiDiagnosis(null);
    setShowReasoning(false);
    setAiDiagnosisQuery(q);
    setAiLoading(true);

    window.setTimeout(() => {
      expertCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);

    try {
      const res = await diagnoseBakingWithDeepSeek(q, activeCfg, recipes);
      setAiDiagnosis(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiLoading(false);
    }
  };

  /**
   * 点击「查一查」或按回车：
   * - 只要本地智库未高匹配命中（如搜索“新手推荐”），或者用户再次点击「查一查」，
   *   直接转交「烘焙诊断与选品专家 · 陈师傅（DeepSeek + 自动本地 RAG）」深度作答，绝不阻拦！
   */
  const handleSubmitSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = (inputRef.current?.value ?? query).trim();
    if (!q) {
      setAiError('请先输入你想查的烘焙问题或推荐需求');
      return;
    }
    if (q !== query) setQuery(q);
    inputRef.current?.blur();

    const latest = queryLocalBakingRag(q, { category, topK: 6 });
    const needExpert =
      latest.hits.length === 0 ||
      latest.hits[0].confidence !== '高匹配' ||
      !aiDiagnosis;

    if (needExpert && !aiLoading) {
      void triggerDeepSeekExpert(q);
    }
  };

  const handleSaveInlineKeyAndAsk = () => {
    const k = inlineKey.trim();
    const u = inlineBaseUrl.trim() || 'https://api.deepseek.com';
    if (!k) {
      setAiError('请输入有效的 DeepSeek 密钥（通常以 sk- 开头）');
      return;
    }
    onQuickSaveApiKey(k, u);
    const merged: AiServiceConfig = { ...aiConfig, apiKey: k, baseUrl: u };
    setShowInlineKeyBox(false);
    void triggerDeepSeekExpert(query, merged);
  };

  const handleQueryChange = (val: string) => {
    setQuery(val);
    if (val.trim() !== aiDiagnosisQuery) {
      setAiDiagnosis(null);
      setAiError(null);
    }
  };

  const recommendedRecipes = useMemo(() => {
    if (!aiDiagnosis?.recommendedRecipeIds?.length) return [];
    return aiDiagnosis.recommendedRecipeIds
      .map((id) => recipes.find((r) => r.id === id))
      .filter((r): r is Recipe => Boolean(r));
  }, [aiDiagnosis, recipes]);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="px-4 pt-3.5 pb-3 border-b border-[#E8DDD0] space-y-2.5 bg-[#FBF6EE] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight">智库</h1>
            <span className="px-2 py-0.5 rounded-full bg-[#E7F4ED] text-[#2D7452] text-xs font-bold">
              全中文 · {RAG_KNOWLEDGE_BASE.length} 篇
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenGuide}
            aria-label="使用指南"
            className="p-2 rounded-xl bg-white border border-[#E8DDD0] text-[#6E5E52] cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmitSearch} className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#C45D22] absolute left-3 top-2.5" />
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onInput={(e) => handleQueryChange((e.target as HTMLInputElement).value)}
              onCompositionEnd={(e) => handleQueryChange((e.target as HTMLInputElement).value)}
              placeholder="搜翻车诊断、材料替代或“新手推荐”…"
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-[#E8DDD0] text-xs font-medium text-[#2B1F17] placeholder:text-[#9A8A7D] outline-none focus:border-[#C45D22]"
            />
            {query && (
              <button
                type="button"
                onClick={() => handleQueryChange('')}
                aria-label="清空"
                className="p-1 rounded-full bg-[#F3EAE0] text-[#6E5E52] absolute right-2 top-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={aiLoading}
            className="px-3.5 py-2 rounded-xl bg-[#C45D22] text-white text-xs font-extrabold shrink-0 cursor-pointer active:scale-95 disabled:opacity-55"
          >
            {aiLoading ? '咨询中…' : '查一查'}
          </button>
        </form>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border cursor-pointer ${
                category === cat
                  ? 'bg-[#2B1F17] text-[#FFF8F0] border-[#2B1F17]'
                  : 'bg-white text-[#6E5E52] border-[#E8DDD0]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-3 space-y-3 pb-24">
        {!isSearching && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  setCategory('全部');
                  handleQueryChange(q);
                  const res = queryLocalBakingRag(q, { category: '全部', topK: 6 });
                  if (res.hits.length === 0 || res.hits[0].confidence !== '高匹配') {
                    void triggerDeepSeekExpert(q);
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl bg-[#FDF0E5] text-[#9E4615] text-xs font-bold cursor-pointer active:scale-95"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* 快捷填 Key 卡（若用户点查一查但还没配 DeepSeek Key，直接在当前页完成不跳转丢词） */}
        {showInlineKeyBox && !hasAiKey && (
          <div className="p-3.5 rounded-2xl bg-[#FFF4DB] border border-[#F0CE82] text-[#8A4F08] text-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>填入 DeepSeek 密钥，立即请专家陈师傅解答</span>
              </span>
              <button
                type="button"
                onClick={onGoConfigureAi}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#E8DDD0] text-[#8A4F08] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Settings className="w-3 h-3" />
                <span>完整设置</span>
              </button>
            </div>
            <input
              type="password"
              value={inlineKey}
              onChange={(e) => setInlineKey(e.target.value)}
              placeholder="粘贴 DeepSeek API Key（sk-...，仅存本机）"
              className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8DDD0] text-[#2B1F17] font-mono outline-none"
            />
            <input
              type="url"
              value={inlineBaseUrl}
              onChange={(e) => setInlineBaseUrl(e.target.value)}
              placeholder="接口地址，默认 https://api.deepseek.com"
              className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E8DDD0] text-[#2B1F17] font-mono outline-none"
            />
            <button
              type="button"
              onClick={handleSaveInlineKeyAndAsk}
              className="w-full py-2.5 rounded-xl bg-[#C45D22] text-white font-extrabold cursor-pointer"
            >
              保存密钥并立刻问专家 →
            </button>
          </div>
        )}

        {isSearching ? (
          <div className="space-y-3">
            {/* 专家诊断 / 选品建议卡片锚点（本地搜不到时置顶直达！） */}
            <div ref={expertCardRef} className="space-y-2.5">
              {aiLoading && (
                <section className="p-4 rounded-2xl bg-white border-2 border-[#2D7452]/40 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#2D7452]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>烘焙诊断与选品专家「陈师傅」正在联网思考并检索智库…</span>
                  </div>
                  <p className="text-xs text-[#6E5E52]">
                    针对「{aiDiagnosisQuery || query}」正在结合本地智库与 30 款站内配方整理通俗方案
                  </p>
                </section>
              )}

              {aiError && (
                <div className="p-3 rounded-2xl bg-[#FDECEC] text-[#B83227] text-xs font-semibold leading-relaxed">
                  {aiError}
                </div>
              )}

              {aiDiagnosis && (
                <section className="p-4 rounded-2xl bg-white border-2 border-[#2D7452]/50 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[#2D7452] flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 shrink-0" />
                      <span>{aiDiagnosis.roleTitle}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#E7F4ED] text-[#2D7452] font-bold shrink-0">
                      {aiDiagnosis.usedWebSearch ? '已联网检索' : '深度推理'}
                    </span>
                  </div>

                  {aiDiagnosis.ragSourcesUsed.length > 0 && (
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-[11px] text-[#6E5E52] font-semibold flex items-center gap-1.5">
                      <BookOpenCheck className="w-3.5 h-3.5 text-[#C45D22] shrink-0" />
                      <span className="truncate">
                        已自动检索本地智库：{aiDiagnosis.ragSourcesUsed.slice(0, 2).join('、')}
                      </span>
                    </div>
                  )}

                  <p className="text-sm font-extrabold leading-relaxed text-[#2B1F17]">
                    {aiDiagnosis.summary}
                  </p>

                  {aiDiagnosis.rootCauses.length > 0 && (
                    <div className="p-3 rounded-xl bg-[#FFF4DB] space-y-1 text-xs text-[#8A4F08] leading-relaxed">
                      <div className="font-extrabold">核心要点 / 原因排查：</div>
                      {aiDiagnosis.rootCauses.map((cause, idx) => (
                        <div key={idx} className="flex items-start gap-1.5">
                          <span className="font-bold shrink-0">•</span>
                          <span>{cause}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {aiDiagnosis.actionSteps.length > 0 && (
                    <div className="p-3 rounded-xl bg-[#E7F4ED] space-y-1.5 text-xs text-[#2B1F17] leading-relaxed">
                      <div className="font-extrabold text-[#2D7452]">专家建议 / 照着这样做：</div>
                      {aiDiagnosis.actionSteps.map((step, idx) => (
                        <div key={idx} className="flex items-start gap-1.5">
                          <span className="font-extrabold text-[#2D7452] shrink-0">{idx + 1}.</span>
                          <span>{step}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 专家推荐的站内真实可点击配方 */}
                  {recommendedRecipes.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-extrabold text-[#9E4615]">
                        专家推荐 · 点一下直接照着做：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recommendedRecipes.map((rec) => (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => onOpenRecipe(rec.id)}
                            className="px-3 py-1.5 rounded-xl bg-[#C45D22] text-white text-xs font-bold cursor-pointer active:scale-95"
                          >
                            {rec.name} →
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {aiDiagnosis.tips && (
                    <div className="text-xs text-[#6E5E52] leading-relaxed bg-[#FBF6EE] p-2.5 rounded-xl">
                      <strong className="text-[#9E4615]">陈师傅叮嘱：</strong>
                      {aiDiagnosis.tips}
                    </div>
                  )}

                  {aiDiagnosis.reasoning && (
                    <div className="pt-1 border-t border-[#F0E7DB]">
                      <button
                        type="button"
                        onClick={() => setShowReasoning((v) => !v)}
                        className="text-xs font-bold text-[#6E5E52] flex items-center gap-1 cursor-pointer"
                      >
                        <span>{showReasoning ? '收起专家思考过程' : '查看专家思考过程'}</span>
                        {showReasoning ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {showReasoning && (
                        <div className="mt-2 p-2.5 rounded-xl bg-[#FBF6EE] text-xs text-[#6E5E52] leading-relaxed whitespace-pre-line">
                          {aiDiagnosis.reasoning}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* 本地离线智库结果卡片 */}
            <section className="p-4 rounded-2xl bg-white border-2 border-[#C45D22]/35 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-[#C45D22] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{noLocalHit ? '本地智库未查到，可直达专家解答' : '本地离线解答'}</span>
                </span>
                <span className="text-[#6E5E52] tabular-nums">离线秒查</span>
              </div>

              <p className="text-sm font-bold leading-relaxed text-[#2B1F17]">
                {ragResult.synthesizedAnswer}
              </p>

              {ragResult.topActionSteps.length > 0 && (
                <ul className="p-3 rounded-xl bg-[#E7F4ED] space-y-1.5 text-xs text-[#2B1F17] leading-relaxed">
                  {ragResult.topActionSteps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="font-extrabold text-[#2D7452] shrink-0">{idx + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              )}

              {!aiDiagnosis && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void triggerDeepSeekExpert()}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.99] disabled:opacity-60 ${
                      noLocalHit
                        ? 'bg-[#C45D22] text-white shadow'
                        : 'bg-[#FDF0E5] border border-[#F2C9A8] text-[#9E4615]'
                    }`}
                  >
                    {aiLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>陈师傅正在思考诊断…</span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5" />
                        <span>
                          {noLocalHit
                            ? '请专家陈师傅联网解答 / 给建议 →'
                            : '想要更多建议？请专家陈师傅深度解答'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>

            {ragResult.hits.map(({ chunk, confidence }) => renderChunkCard(chunk, confidence))}
          </div>
        ) : (
          <div className="space-y-2.5">{browseChunks.map((chunk) => renderChunkCard(chunk))}</div>
        )}
      </div>
    </div>
  );

  function renderChunkCard(chunk: RagChunk, confidence?: '高匹配' | '相关参考') {
    const expanded = expandedId === chunk.id || (isSearching && ragResult.hits[0]?.chunk.id === chunk.id);
    return (
      <article key={chunk.id} className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2">
        <button
          type="button"
          onClick={() => setExpandedId(expanded ? null : chunk.id)}
          className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-[#F3EAE0] text-[#6E5E52] text-[11px] font-bold">
                {chunk.category}
              </span>
              {confidence && (
                <span className="px-2 py-0.5 rounded-full bg-[#FDF0E5] text-[#9E4615] text-[11px] font-bold">
                  {confidence}
                </span>
              )}
            </div>
            <h2 className="text-sm font-extrabold leading-snug">{chunk.title}</h2>
          </div>
          <span className="p-1 text-[#6E5E52] shrink-0">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {!expanded && <p className="text-xs text-[#6E5E52] line-clamp-2">{chunk.summary}</p>}

        {expanded && (
          <div className="pt-2 border-t border-[#F0E7DB] space-y-2.5 text-xs leading-relaxed">
            <div className="p-3 rounded-xl bg-[#FBF6EE] whitespace-pre-line">{chunk.content}</div>
            <div className="space-y-1">
              {chunk.actionSteps.map((s, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <span className="font-bold text-[#C45D22] shrink-0">•</span>
                  <span>{s}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[#6E5E52] flex items-center gap-1">
                <BookMarked className="w-3.5 h-3.5 shrink-0" />
                <span>{chunk.source}</span>
              </span>
              {chunk.relatedRecipeId && (
                <button
                  type="button"
                  onClick={() => onOpenRecipe(chunk.relatedRecipeId!)}
                  className="px-3 py-1 rounded-xl bg-[#C45D22] text-white font-bold cursor-pointer"
                >
                  打开配方 →
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  }
};
