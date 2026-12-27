import { needsRecipeReview } from '../utils/recipeHistory';
import { recipeDurationHint } from '../utils/recipeModel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, HelpCircle, Search, Sparkles, X } from 'lucide-react';
import type {
  ActiveTimer,
  CookingSession,
  Recipe,
  RecipeTweakRecord
} from '../types/baking';
import { formatMMSS } from '../utils/bakingMath';
import { filterRecipesByQuery, type RecipeFilterKey } from '../utils/recipeSearch';
import { RecipeCover } from './RecipeCover';

export type RecipeListPosition = { query: string; filter: RecipeFilterKey; visibleCount: number; top: number };

interface RecipeListViewProps {
  position: React.RefObject<RecipeListPosition | null>;
  recipes: Recipe[];
  tweaks: Record<string, RecipeTweakRecord>;
  suspendedSession: CookingSession | null;
  timers: ActiveTimer[];
  presetFilter?: RecipeFilterKey | null;
  onConsumedPresetFilter?: () => void;
  onSelectRecipe: (recipeId: string) => void;
  onResumeSession: () => void;
  onOpenAiCreator: (initialPrompt?: string) => void;
  onGoPairingTab?: () => void;
  onOpenGuide: () => void;
}

export const RecipeListView: React.FC<RecipeListViewProps> = ({
  position,
  recipes,
  tweaks,
  suspendedSession,
  timers,
  presetFilter,
  onConsumedPresetFilter,
  onSelectRecipe,
  onResumeSession,
  onOpenAiCreator,
  onGoPairingTab,
  onOpenGuide
}) => {
  const PAGE_SIZE = 36;
  const [query, setQuery] = useState(position.current?.query ?? '');
  const [filter, setFilter] = useState<RecipeFilterKey>(position.current?.filter ?? 'all');
  const [visibleCount, setVisibleCount] = useState(position.current?.visibleCount ?? PAGE_SIZE);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);

  const last = useRef({ query, filter });
  React.useLayoutEffect(() => {
    const list = listScrollRef.current;
    if (list && position.current && !presetFilter) list.scrollTop = position.current.top;
  }, []);
  React.useLayoutEffect(() => {
    const list = listScrollRef.current;
    if (last.current.query !== query || last.current.filter !== filter) {
      setVisibleCount(PAGE_SIZE);
      if (list) list.scrollTop = 0;
      last.current = { query, filter };
    }
    return () => { position.current = { query, filter, visibleCount, top: list?.scrollTop ?? 0 }; };
  }, [query, filter, visibleCount, position]);

  useEffect(() => {
    if (presetFilter) {
      setFilter(presetFilter);
      setQuery('');
      listScrollRef.current?.scrollTo({ top: 0 });
      onConsumedPresetFilter?.();
    }
  }, [presetFilter, onConsumedPresetFilter]);

  const suspendedRecipe = suspendedSession
    ? recipes.find((r) => r.id === suspendedSession.recipeId)
    : null;

  const hasAiRecipes = recipes.some((r) => r.isAiGenerated);
  const trimmedQuery = query.trim();

  const filtered = useMemo(
    () => filterRecipesByQuery(recipes, query, filter),
    [recipes, query, filter]
  );

  const syncInputValue = (val: string) => {
    setQuery(val);
    listScrollRef.current?.scrollTo({ top: 0 });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const domVal = inputRef.current?.value ?? query;
    setQuery(domVal);
    listScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    inputRef.current?.blur();
  };

  const filterChips: { key: RecipeFilterKey; label: string }[] = [
    { key: 'all', label: `全部 ${recipes.length}` },
    ...(hasAiRecipes ? [{ key: 'ai' as const, label: '我新建的' }] : []),
    { key: 'easy', label: '新手' },
    { key: 'no_oven', label: '免烤箱' },
    { key: '蛋糕', label: '蛋糕' },
    { key: '芝士', label: '芝士' },
    { key: '饼干', label: '饼干' },
    { key: '泡芙塔派', label: '泡芙塔派' },
    { key: '布丁慕斯', label: '布丁慕斯' },
    { key: '面包司康', label: '面包司康' },
    { key: '中式糕点', label: '中式糕点' },
    { key: '中式糖水', label: '中式糖水' },
    { key: '糖果小吃', label: '糖果小吃' },
    { key: '家常料理', label: '家常料理' }
  ];

  const displayedRecipes = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );
  const hasMore = visibleCount < filtered.length;

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!hasMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 360) {
      setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_SIZE));
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* 极简顶栏 */}
      <header className="px-4 pt-3.5 pb-3 border-b border-[#E8DDD0] space-y-2.5 bg-[#FBF6EE] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold tracking-tight">配方</h1>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenAiCreator()}
              className="min-h-11 px-3.5 py-2 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>写新配方</span>
            </button>
            <button
              type="button"
              onClick={onOpenGuide}
              aria-label="使用指南"
              className="min-h-11 min-w-11 rounded-xl bg-white border border-[#E8DDD0] text-[#6E5E52] flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 挂起恢复横幅 */}
        {suspendedSession && suspendedRecipe && (
          <button
            type="button"
            onClick={onResumeSession}
            className="w-full text-left p-3 rounded-2xl bg-[#2B1F17] text-[#FFF8F0] shadow-sm cursor-pointer active:scale-[0.99]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs text-[#E5CFC0] flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#F59E0B] animate-pulse" />
                  {needsRecipeReview(suspendedSession)
                    ? <span>配方有变 · 续做前请核对</span>
                    : <span>制作中 · 第 {suspendedSession.stepIdx + 1}/{suspendedRecipe.steps.length} 步</span>}
                </div>
                <div className="text-sm font-extrabold truncate mt-0.5">{suspendedRecipe.name}</div>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-bake-primary-deep text-white text-xs font-bold shrink-0">
                继续做
              </span>
            </div>
            {timers.length > 0 && (
              <div className="mt-2 pt-1.5 border-t border-white/15 flex flex-wrap gap-1.5 text-xs text-[#FDE6D2] tabular-nums">
                {timers.map((t) => (
                  <span key={t.id} className="px-2 py-0.5 rounded-lg bg-white/10">
                    {t.theme === 'oven' ? '🔥' : '⏳'} {t.label} {formatMMSS(t.remaining)}
                  </span>
                ))}
              </div>
            )}
          </button>
        )}

        {/* 搜索栏（完整兼容安卓中文输入法合成 + 显式搜索与清空按钮） */}
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6E5E52] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => syncInputValue(e.target.value)}
              onInput={(e) => syncInputValue((e.target as HTMLInputElement).value)}
              onCompositionEnd={(e) => syncInputValue((e.target as HTMLInputElement).value)}
              placeholder="搜甜品（如：戚风、蛋挞、免烤箱）"
              className="w-full min-h-11 pl-9 pr-10 py-2 rounded-xl bg-white border border-[#E8DDD0] text-sm text-[#2B1F17] placeholder:text-[#9A8A7D] outline-none focus:border-[#C45D22]"
            />
            {query && (
              <button
                type="button"
                onClick={() => syncInputValue('')}
                aria-label="清空搜索"
                className="w-8 h-8 rounded-full bg-[#F3EAE0] text-[#6E5E52] absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-11 px-4 rounded-xl bg-[#2B1F17] text-[#FFF8F0] text-xs font-bold shrink-0 cursor-pointer active:scale-95"
          >
            搜索
          </button>
        </form>

        {/* 搜索结果状态条或横向分类胶囊 */}
        {trimmedQuery ? (
          <div className="flex items-center justify-between px-1 text-xs">
            <span className="font-bold text-[#9E4615]">
              搜索「{trimmedQuery}」共找到 {filtered.length} 款相关配方
            </span>
            <button
              type="button"
              onClick={() => syncInputValue('')}
              className="min-h-9 px-2 font-bold text-[#6E5E52] underline cursor-pointer"
            >
              返回全部
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {filterChips.map((chip) => {
              const active = filter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setFilter(chip.key)}
                  className={`min-h-10 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#2B1F17] text-[#FFF8F0] border-[#2B1F17]'
                      : 'bg-white text-[#6E5E52] border-[#E8DDD0]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* 清爽双列甜品画册网格 */}
      <div
        ref={listScrollRef}
        onScroll={handleListScroll}
        className="flex-1 overflow-y-auto no-scrollbar px-4 py-3 pb-24"
      >
        {filtered.length === 0 ? (
          <div className="py-14 text-center space-y-3">
            {trimmedQuery ? (
              <>
                <div className="text-sm font-bold">配方库暂未收录「{trimmedQuery}」</div>
                <button
                  type="button"
                  onClick={() => onOpenAiCreator(trimmedQuery)}
                  className="min-h-11 px-4 py-2.5 rounded-xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer active:scale-95"
                >
                  让主厨暖暖帮你写「{trimmedQuery}」教程 →
                </button>
              </>
            ) : filter === '家常料理' ? (
              <>
                <div className="text-sm font-bold">还没有保存过家常料理</div>
                <p className="text-xs text-bake-muted">去「搭一搭」挑手头食材，看中一键就能生成教程</p>
                {onGoPairingTab && (
                  <button
                    type="button"
                    onClick={onGoPairingTab}
                    className="min-h-11 px-4 py-2.5 rounded-xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer active:scale-95"
                  >
                    去「搭一搭」找搭配 →
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="text-sm font-bold">这个分类暂时还没有配方</div>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="min-h-11 px-4 py-2.5 rounded-xl bg-bake-oat text-bake-ink text-sm font-bold cursor-pointer active:scale-95"
                >
                  查看全部配方
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {displayedRecipes.map((recipe) => {
              const tweak = tweaks[recipe.id];
              return (
                <button
                  key={recipe.id}
                  type="button"
                  onClick={() => onSelectRecipe(recipe.id)}
                  className="text-left rounded-2xl bg-white border border-[#E8DDD0] overflow-hidden shadow-xs cursor-pointer active:scale-[0.98] transition-transform flex flex-col"
                >
                  <div className="relative w-full">
                    <RecipeCover recipe={recipe} className="w-full h-28" />
                    {recipe.noOven && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#2D7452]/90 text-white">
                        免烤箱
                      </span>
                    )}
                    {tweak && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FDF0E5] text-[#9E4615]">
                        已微调
                      </span>
                    )}
                  </div>
                  <div className="w-full p-2.5 space-y-1 flex-1 flex flex-col justify-between">
                    <h2 className="text-sm font-extrabold leading-snug line-clamp-1">
                      {recipe.name}
                    </h2>
                    <div className="flex items-center justify-between text-xs text-[#6E5E52] tabular-nums">
                      <span>{recipe.difficulty === 1 ? '新手' : recipe.difficulty === 2 ? '进阶' : '挑战'}</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="w-3 h-3" />
                        {recipeDurationHint(recipe)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
            </div>
            {hasMore && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_SIZE))}
                  className="min-h-11 px-5 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold text-[#6E5E52] cursor-pointer active:scale-95"
                >
                  再看 36 款（还有 {filtered.length - visibleCount} 款）
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
