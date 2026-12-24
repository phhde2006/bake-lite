import { ShoppingBasket } from 'lucide-react';
import { createDefaultAiConfig } from '../utils/storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  HelpCircle,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  X
} from 'lucide-react';
import type {
  AiServiceConfig,
  PairingDishIdea,
  PairingIngredientGroup,
  PairingSuggestionResult,
  PairingTasteFilter,
  PairingToolFilter,
  Recipe
} from '../types/baking';
import {
  OFFLINE_INGREDIENT_PAIRINGS,
  PAIRING_GROUP_LABELS,
  PAIRING_TASTE_OPTIONS,
  PAIRING_TOOL_OPTIONS,
  POPULAR_PANTRY_COMBOS,
  QUICK_PICK_INGREDIENTS
} from '../data/ingredientPairings';
import {
  MAX_SELECTED_INGREDIENTS,
  canonicalizeIngredient,
  matchOfflinePairings,
  parseIngredientInput
} from '../utils/pairingEngine';
import {
  generatePairingIdeasWithAi,
  generatePairingRecipeWithAi,
  toFriendlyPairingError
} from '../utils/aiPairingService';
import { AiAbortError } from '../utils/aiRecipeService';

interface PairingViewProps {
  aiConfig: AiServiceConfig;
  existingRecipes: Recipe[];
  onSaveRecipe: (recipe: Recipe) => void;
  onPantry: () => void;
  onOpenRecipe: (recipeId: string) => void;
  onResetAiDefault: () => void;
  onOpenGuide: () => void;
  onToast: (msg: string) => void;
}

const PAIRING_STAGE_TIPS = [
  '看看手头材料怎么配最香…',
  '挑几种不同厨具的吃法…',
  '帮你算清已有和要补的材料…',
  '马上整理好卡片…'
];

const RECIPE_STAGE_TIPS = [
  '按 2 人份核对用料和火候…',
  '把步骤拆成一看就懂的短句…',
  '标上计时和翻车提醒…',
  '快好了，正在配成品封面…'
];

const GROUP_ORDER: PairingIngredientGroup[] = ['seasoning', 'pantry', 'baking_leftover'];

export const PairingView: React.FC<PairingViewProps> = ({
  aiConfig,
  existingRecipes,
  onSaveRecipe,
  onPantry,
  onOpenRecipe,
  onResetAiDefault,
  onOpenGuide,
  onToast
}) => {
  const [selected, setSelected] = useState<string[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [toolFilter, setToolFilter] = useState<PairingToolFilter>('any');
  const [tasteFilter, setTasteFilter] = useState<PairingTasteFilter>('any');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [result, setResult] = useState<PairingSuggestionResult | null>(null);
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const [generatingIdeaId, setGeneratingIdeaId] = useState<string | null>(null);
  const [generatingTitle, setGeneratingTitle] = useState<string>('');
  const [stageIdx, setStageIdx] = useState(0);
  const [slowHint, setSlowHint] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needResetHint, setNeedResetHint] = useState(false);
  const [lastRetryAction, setLastRetryAction] = useState<(() => void) | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isBusy = loadingIdeas || generatingIdeaId !== null;
  const activeFilterCount = (toolFilter !== 'any' ? 1 : 0) + (tasteFilter !== 'any' ? 1 : 0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isBusy) {
      setStageIdx(0);
      setSlowHint(false);
      return;
    }
    const stageTimer = window.setInterval(() => {
      setStageIdx((prev) => (prev + 1) % 4);
    }, 4000);
    const slowTimer = window.setTimeout(() => {
      setSlowHint(true);
    }, 45000);
    return () => {
      window.clearInterval(stageTimer);
      window.clearTimeout(slowTimer);
    };
  }, [isBusy]);

  const groupedOffline = useMemo(() => {
    return GROUP_ORDER.map((group) => ({
      group,
      label: PAIRING_GROUP_LABELS[group],
      items: OFFLINE_INGREDIENT_PAIRINGS.filter((item) => item.group === group)
    }));
  }, []);

  const availableQuickPicks = useMemo(() => {
    const selectedSet = new Set(selected.map((s) => s.toLowerCase()));
    return QUICK_PICK_INGREDIENTS.filter((name) => !selectedSet.has(name.toLowerCase()));
  }, [selected]);

  const findExistingRecipeByTitle = (title: string): Recipe | undefined => {
    const clean = title.normalize('NFKC').trim().toLowerCase();
    return existingRecipes.find((r) => r.name.normalize('NFKC').trim().toLowerCase() === clean);
  };

  const cancelInFlight = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setLoadingIdeas(false);
    setGeneratingIdeaId(null);
    setGeneratingTitle('');
    setSlowHint(false);
  };

  const syncInput = (val: string) => {
    if (val !== inputValue) {
      cancelInFlight();
      setErrorMsg(null);
      setLastRetryAction(null);
    }
    setInputValue((prev) => (prev === val ? prev : val));
  };

  /**
   * 食材或偏好变化时即时刷新离线结果；离线未命中则清空过期卡片提示点「帮我搭一搭」走 AI
   */
  const syncOfflinePreview = (
    nextIngredients: string[],
    nextTool: PairingToolFilter,
    nextTaste: PairingTasteFilter
  ) => {
    cancelInFlight();
    setLastRetryAction(null);
    setErrorMsg(null);
    setNeedResetHint(false);
    if (nextIngredients.length === 0) {
      setResult(null);
      return;
    }
    const offline = matchOfflinePairings(nextIngredients, {
      toolFilter: nextTool,
      tasteFilter: nextTaste
    });
    if (offline.hit && offline.result) {
      setResult(offline.result);
    } else {
      setResult(null);
    }
  };

  const handleAddFromInput = () => {
    const raw = inputRef.current?.value ?? inputValue;
    if (!raw.trim()) {
      onToast('先输个食材名，如：火锅底料');
      inputRef.current?.focus();
      return;
    }
    const next = parseIngredientInput(raw, selected);
    setSelected(next);
    setInputValue('');
    if (inputRef.current) inputRef.current.value = '';
    syncOfflinePreview(next, toolFilter, tasteFilter);
  };

  const addQuickIngredient = (name: string) => {
    const canon = canonicalizeIngredient(name);
    if (selected.some((s) => s.toLowerCase() === canon.toLowerCase())) return;
    if (selected.length >= MAX_SELECTED_INGREDIENTS) {
      onToast(`最多选 ${MAX_SELECTED_INGREDIENTS} 样食材`);
      return;
    }
    const next = [...selected, canon];
    setSelected(next);
    syncOfflinePreview(next, toolFilter, tasteFilter);
  };

  const removeIngredient = (name: string) => {
    const next = selected.filter((s) => s !== name);
    setSelected(next);
    syncOfflinePreview(next, toolFilter, tasteFilter);
  };

  const handleToolChange = (nextTool: PairingToolFilter) => {
    setToolFilter(nextTool);
    if (selected.length > 0) {
      syncOfflinePreview(selected, nextTool, tasteFilter);
    }
  };

  const handleTasteChange = (nextTaste: PairingTasteFilter) => {
    setTasteFilter(nextTaste);
    if (selected.length > 0) {
      syncOfflinePreview(selected, toolFilter, nextTaste);
    }
  };

  const runAiPairing = async (
    ingredients: string[],
    nextTool: PairingToolFilter,
    nextTaste: PairingTasteFilter,
    excludeTitles: string[] = []
  ) => {
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingIdeas(true);
    setErrorMsg(null);
    setNeedResetHint(false);
    setLastRetryAction(() => () => {
      void runAiPairing(ingredients, nextTool, nextTaste, excludeTitles);
    });

    try {
      const aiResult = await generatePairingIdeasWithAi(
        {
          ingredients,
          toolFilter: nextTool,
          tasteFilter: nextTaste,
          excludeTitles
        },
        aiConfig,
        controller.signal
      );
      if (controller.signal.aborted || abortRef.current !== controller) return;
      setResult(aiResult);
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (controller.signal.aborted || abortRef.current !== controller || err instanceof AiAbortError) return;
      const friendly = toFriendlyPairingError(err) || '这次没整理好，点重试再试试。';
      setErrorMsg(friendly);
      onToast(friendly);
      const rawMsg = err instanceof Error ? err.message : '';
      setNeedResetHint(/401|403|密钥|api key/i.test(rawMsg));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoadingIdeas(false);
      }
    }
  };

  const runPairing = (
    overrideIngredients?: string[],
    overrideTool?: PairingToolFilter,
    overrideTaste?: PairingTasteFilter
  ) => {
    const rawTyped = inputRef.current?.value ?? inputValue;
    let ingredients = overrideIngredients ?? selected;
    if (!overrideIngredients && rawTyped.trim()) {
      ingredients = parseIngredientInput(rawTyped, selected);
      setSelected(ingredients);
      setInputValue('');
      if (inputRef.current) inputRef.current.value = '';
    }
    inputRef.current?.blur();

    if (ingredients.length === 0) {
      onToast('先点选或输入 1 样食材');
      inputRef.current?.focus();
      return;
    }

    const nextTool = overrideTool ?? toolFilter;
    const nextTaste = overrideTaste ?? tasteFilter;

    setErrorMsg(null);
    setNeedResetHint(false);

    const offline = matchOfflinePairings(ingredients, {
      toolFilter: nextTool,
      tasteFilter: nextTaste
    });

    if (offline.hit && offline.result) {
      cancelInFlight();
      setResult(offline.result);
      return;
    }

    void runAiPairing(ingredients, nextTool, nextTaste, []);
  };

  const handleQuickBrowseOffline = (ingredients: string[]) => {
    const next = ingredients.map(canonicalizeIngredient).filter(Boolean);
    setSelected(next);
    setInputValue('');
    if (inputRef.current) inputRef.current.value = '';
    setToolFilter('any');
    setTasteFilter('any');
    setFiltersOpen(false);
    runPairing(next, 'any', 'any');
  };

  const handleRefreshAiIdeas = () => {
    if (selected.length === 0) return;
    const excludeTitles = result?.ideas.map((i) => i.title) ?? [];
    void runAiPairing(selected, toolFilter, tasteFilter, excludeTitles);
  };

  const handleGenerateOrOpenRecipe = async (idea: PairingDishIdea) => {
    const existing = findExistingRecipeByTitle(idea.title);
    if (existing) {
      onOpenRecipe(existing.id);
      return;
    }

    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    setGeneratingIdeaId(idea.id);
    setGeneratingTitle(idea.title);
    setErrorMsg(null);
    setNeedResetHint(false);
    setLastRetryAction(() => () => {
      void handleGenerateOrOpenRecipe(idea);
    });

    try {
      const { recipe, imageStatus } = await generatePairingRecipeWithAi(
        idea,
        selected.length > 0 ? selected : result?.ingredientsUsed ?? idea.coreIngredients,
        aiConfig,
        controller.signal
      );
      if (controller.signal.aborted || abortRef.current !== controller) return;
      onSaveRecipe(recipe);
      onOpenRecipe(recipe.id);
      onToast(
        imageStatus === 'generated'
          ? `已生成「${recipe.name}」并存入配方`
          : `已生成「${recipe.name}」，可点封面补配实拍图`
      );
    } catch (err) {
      if (controller.signal.aborted || abortRef.current !== controller || err instanceof AiAbortError) return;
      const friendly = toFriendlyPairingError(err) || '教程生成没成功，点重试再试试。';
      setErrorMsg(friendly);
      onToast(friendly);
      const rawMsg = err instanceof Error ? err.message : '';
      setNeedResetHint(/401|403|密钥|api key/i.test(rawMsg));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setGeneratingIdeaId(null);
        setGeneratingTitle('');
      }
    }
  };

  const modeBadgeText =
    selected.length >= 2
      ? `清冰箱 · ${selected.length} 样`
      : selected.length === 1
        ? '单品找搭档'
        : '选食材即搭';

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-bake-bg">
      {/* 固定精简标题栏（标题与指南永远吸顶，操作与推荐区整体平滑滚动不挤占小屏空间） */}
      <header className="px-4 pt-3 pb-2.5 border-b border-bake-border bg-bake-bg shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-bake-ink">搭一搭</h1>
          <span className="text-xs font-bold text-bake-muted truncate">{modeBadgeText}</span>
        </div>
        <button
          type="button"
          onClick={onOpenGuide}
          aria-label="使用指南"
          className="min-h-11 min-w-11 rounded-xl bg-bake-card border border-bake-border text-bake-muted flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
        </button>
      </header>

      {/* 可滚动主内容区：选食材 + 偏好 + 搭配方案 */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-4 pt-3 pb-28 space-y-3"
      >
        <button type="button" onClick={onPantry} className="plan-entry">
          <ShoppingBasket size={20} />
          <span>备料试算</span>
          <span className="flex-1 text-xs text-bake-muted font-normal">看库存能做多大</span>
          <ChevronRight size={16} />
        </button>
        {/* 选食材交互区 */}
        <div className="space-y-2.5">
          {/* 已选食材胶囊 */}
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {selected.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => removeIngredient(item)}
                  aria-label={`移除 ${item}`}
                  className="min-h-10 px-3 py-1 rounded-full bg-bake-ink text-white text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95"
                >
                  <span>{item}</span>
                  <X className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  cancelInFlight();
                  setSelected([]);
                  setResult(null);
                  setErrorMsg(null);
                }}
                className="min-h-10 px-2.5 text-xs font-bold text-bake-muted cursor-pointer"
              >
                清空
              </button>
            </div>
          )}

          {/* 自由输入 + 添加 */}
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="done"
              value={inputValue}
              onChange={(e) => syncInput(e.target.value)}
              onInput={(e) => syncInput((e.target as HTMLInputElement).value)}
              onCompositionEnd={(e) => syncInput((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                const native = e.nativeEvent as KeyboardEvent;
                if (e.key === 'Enter' && !native.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  handleAddFromInput();
                }
              }}
              placeholder="输食材或调料（如：火锅底料、土豆）"
              className="flex-1 min-h-11 px-3.5 rounded-xl bg-bake-card border border-bake-border text-sm text-bake-ink placeholder:text-bake-muted outline-none focus:border-bake-primary"
            />
            <button
              type="button"
              onClick={handleAddFromInput}
              className="min-h-11 px-3.5 rounded-xl bg-bake-oat text-bake-ink text-sm font-extrabold flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>添加</span>
            </button>
          </div>

          {/* 1 行常用食材快捷点选（已选时自动引导叠加进清冰箱） */}
          {availableQuickPicks.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {selected.length > 0 && (
                <span className="text-xs font-bold text-bake-muted shrink-0 pr-0.5">+ 再加</span>
              )}
              {availableQuickPicks.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => addQuickIngredient(name)}
                  className="min-h-10 px-3.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 border bg-bake-card border-bake-border text-bake-ink active:scale-95"
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          {/* 偏好筛选折叠栏 + 主操作按钮 */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
              className={`min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeFilterCount > 0
                  ? 'bg-bake-primary-soft border-bake-primary text-bake-primary-deep'
                  : 'bg-bake-card border-bake-border text-bake-ink'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>偏好{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${filtersOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => runPairing()}
              className="flex-1 min-h-11 px-4 rounded-xl bg-bake-primary-deep text-white text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{selected.length > 0 && !result ? 'AI 现配方案' : '帮我搭一搭'}</span>
            </button>
          </div>

          {/* 展开的厨具/口味偏好 */}
          {filtersOpen && (
            <div className="p-3 rounded-2xl bg-bake-card border border-bake-border space-y-2.5">
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-bake-muted">厨具</div>
                <div className="flex flex-wrap gap-1.5">
                  {PAIRING_TOOL_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleToolChange(opt.key)}
                      className={`min-h-10 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                        toolFilter === opt.key
                          ? 'bg-bake-ink text-white'
                          : 'bg-bake-oat text-bake-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-bake-muted">口味</div>
                <div className="flex flex-wrap gap-1.5">
                  {PAIRING_TASTE_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleTasteChange(opt.key)}
                      className={`min-h-10 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                        tasteFilter === opt.key
                          ? 'bg-bake-ink text-white'
                          : 'bg-bake-oat text-bake-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
        {/* 已选但离线未命中时的极简引导 */}
        {selected.length > 0 && !result && !loadingIdeas && (
          <div className="p-4 rounded-2xl bg-bake-card border border-bake-border text-center space-y-2.5">
            <p className="text-sm font-extrabold text-bake-ink">
              「{selected.join(' + ')}」暂无离线现成搭配
            </p>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void runAiPairing(selected, toolFilter, tasteFilter, [])}
              className="min-h-11 px-5 rounded-xl bg-bake-primary-deep text-white text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>让大厨现配 3～4 种吃法 →</span>
            </button>
          </div>
        )}

        {/* 搭配结果态 */}
        {result && !loadingIdeas && (
          <div className="space-y-3">
            {/* 1 句搭配公式 */}
            <div className="p-3.5 rounded-2xl bg-bake-honey-soft border border-bake-honey-border space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-bake-honey">搭配思路</span>
                <span className="text-[11px] font-bold text-bake-honey/80">
                  {result.source === 'offline' ? '离线秒出' : 'AI 现配'}
                </span>
              </div>
              <p className="text-[15px] font-extrabold text-bake-ink leading-snug">
                {result.formula}
              </p>
            </div>

            {/* 3~4 张清爽吃法卡（轻盈按钮层级 + 一句话卖点） */}
            <div className="space-y-2.5">
              {result.ideas.map((idea) => {
                const existing = findExistingRecipeByTitle(idea.title);
                const isGeneratingThis = generatingIdeaId === idea.id;
                const allReady = idea.missingIngredients.length === 0;

                return (
                  <article
                    key={idea.id}
                    className="p-3.5 rounded-2xl bg-bake-card border border-bake-border shadow-card space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-extrabold text-bake-ink leading-snug">
                        {idea.title}
                      </h2>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="px-2 py-0.5 rounded-lg bg-bake-oat text-bake-ink text-xs font-bold">
                          {idea.cookerLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-bake-oat text-bake-muted text-xs font-bold inline-flex items-center gap-0.5 tabular-nums">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {idea.minutes}分
                        </span>
                      </div>
                    </div>

                    {idea.oneLineTip && (
                      <p className="text-xs text-bake-muted line-clamp-1">{idea.oneLineTip}</p>
                    )}

                    <div className="pt-1 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs min-w-0 flex-1">
                        {idea.haveIngredients.length > 0 && (
                          <span className="px-2 py-0.5 rounded-lg bg-bake-matcha-soft text-bake-matcha font-bold">
                            已有：{idea.haveIngredients.join('、')}
                          </span>
                        )}
                        {allReady ? (
                          <span className="px-2 py-0.5 rounded-lg bg-bake-matcha text-white font-bold">
                            手头全齐 ✓
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-bake-oat text-bake-ink font-bold">
                            再补：{idea.missingIngredients.join('、')}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleGenerateOrOpenRecipe(idea)}
                        className={`min-h-11 px-3.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer active:scale-95 shrink-0 disabled:opacity-60 border ${
                          existing
                            ? 'bg-bake-matcha-soft border-bake-matcha/35 text-bake-matcha'
                            : 'bg-bake-primary-soft border-bake-primary/35 text-bake-primary-deep'
                        }`}
                      >
                        {isGeneratingThis ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            <span>生成中</span>
                          </>
                        ) : (
                          <>
                            <span>{existing ? '打开教程' : '生成教程'}</span>
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* 底部换一批按钮 */}
            <button
              type="button"
              disabled={isBusy}
              onClick={handleRefreshAiIdeas}
              className="w-full min-h-11 px-4 rounded-2xl bg-bake-card border border-bake-border text-bake-ink text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.99] disabled:opacity-60"
            >
              <RefreshCw className="w-4 h-4 text-bake-primary" aria-hidden="true" />
              <span>换一批（AI 现配）</span>
            </button>
          </div>
        )}

        {/* 默认离线逛一逛（未选食材时） */}
        {selected.length === 0 && !result && !loadingIdeas && (
          <div className="space-y-3.5">
            {/* 热门清冰箱 1 键组合 */}
            <section className="space-y-1.5">
              <h2 className="text-xs font-extrabold text-bake-muted px-0.5">一键试试清冰箱</h2>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {POPULAR_PANTRY_COMBOS.map((combo) => (
                  <button
                    key={combo.label}
                    type="button"
                    onClick={() => handleQuickBrowseOffline(combo.ingredients)}
                    className="min-h-10 px-3 rounded-xl bg-bake-primary-soft border border-bake-primary/25 text-bake-primary-deep text-xs font-extrabold whitespace-nowrap cursor-pointer shrink-0 active:scale-95"
                  >
                    {combo.label} →
                  </button>
                ))}
              </div>
            </section>

            <div className="flex items-center gap-1.5 text-xs font-bold text-bake-muted px-0.5">
              <Utensils className="w-3.5 h-3.5 text-bake-primary" aria-hidden="true" />
              <span>或点手头单个食材，马上看怎么搭</span>
            </div>

            {groupedOffline.map((section) => (
              <section key={section.group} className="space-y-2">
                <h2 className="text-xs font-extrabold text-bake-muted px-0.5">
                  {section.label}
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  {section.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleQuickBrowseOffline([item.name])}
                      className="min-h-14 p-3 rounded-2xl bg-bake-card border border-bake-border text-left flex flex-col justify-between gap-1 cursor-pointer active:scale-[0.98]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-extrabold text-bake-ink">
                          {item.name}
                        </span>
                        <span className="text-xs font-bold text-bake-primary-deep">
                          {item.ideas.length} 种
                        </span>
                      </div>
                      <span className="text-xs text-bake-muted line-clamp-1">
                        {item.ideas.map((i) => i.title).slice(0, 2).join(' / ')}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* 吸底悬浮状态/报错条（无论滚到哪张卡片都清晰可见，不盲点） */}
      {(isBusy || errorMsg) && (
        <div className="fixed bottom-[76px] inset-x-0 z-30 flex justify-center px-4 pointer-events-none">
          <div className="w-full max-w-[448px] pointer-events-auto">
            {isBusy ? (
              <div
                role="status"
                aria-live="polite"
                className="p-3.5 rounded-2xl bg-bake-ink text-white shadow-sheet space-y-2"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-4 h-4 text-[#F2C9A8] animate-spin shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      {generatingTitle && (
                        <div className="text-[11px] text-[#E5CFC0] truncate">
                          正在生成「{generatingTitle}」
                        </div>
                      )}
                      <div className="text-xs font-extrabold truncate">
                        {generatingIdeaId
                          ? RECIPE_STAGE_TIPS[stageIdx]
                          : PAIRING_STAGE_TIPS[stageIdx]}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={cancelInFlight}
                    className="min-h-10 px-3 rounded-xl bg-white/15 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    取消
                  </button>
                </div>
                {slowHint && (
                  <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-xs text-[#E5CFC0]">
                    <span>网络有点慢，可以再等等或重试</span>
                    {lastRetryAction && (
                      <button
                        type="button"
                        onClick={lastRetryAction}
                        className="min-h-9 px-3 rounded-lg bg-bake-primary-deep text-white font-bold cursor-pointer shrink-0"
                      >
                        重试
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              errorMsg && (
                <div
                  role="alert"
                  className="p-3.5 rounded-2xl bg-bake-card border-2 border-bake-berry/40 shadow-sheet space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-bake-berry leading-snug">{errorMsg}</p>
                    <button
                      type="button"
                      onClick={() => setErrorMsg(null)}
                      aria-label="关闭提示"
                      className="p-1 text-bake-muted cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {lastRetryAction && (
                      <button
                        type="button"
                        onClick={lastRetryAction}
                        className="min-h-10 px-3.5 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold cursor-pointer active:scale-95"
                      >
                        重试
                      </button>
                    )}
                    {needResetHint && !!createDefaultAiConfig().apiKey && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetAiDefault();
                          setErrorMsg(null);
                          setNeedResetHint(false);
                        }}
                        className="min-h-10 px-3.5 rounded-xl bg-bake-oat text-bake-ink text-xs font-bold cursor-pointer"
                      >
                        恢复默认服务
                      </button>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};
