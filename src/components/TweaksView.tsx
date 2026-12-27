import { isPreviewSnapshot } from '../utils/recipeHistory';
import { hasBakeStages } from '../utils/recipeModel';
import React, { useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, HelpCircle, PenLine, Plus, Search } from 'lucide-react';
import type {
  BakeWork,
  MoldId,
  OvenProfile,
  Recipe,
  RecipeTweakRecord,
  TweakStatusTag
} from '../types/baking';
import { getMoldOption, getMoldScaleFactor, getAllMoldCatalog, hasBakeSettings, isPortionRecipe, sugarAtScale, SERVING_IDS } from '../utils/bakingMath';
import { presetText } from '../utils/timers';
import { BottomSheet } from './BottomSheet';
import { RecipeCover } from './RecipeCover';

interface TweaksViewProps {
  embedded?: boolean;
  recipes: Recipe[];
  tweaks: Record<string, RecipeTweakRecord>;
  oven: OvenProfile;
  selectedRecipeId: string | null;
  onSelectRecipeId: (id: string | null) => void;
  onAddTweakLog: (payload: {
    recipeId: string;
    statusTag: TweakStatusTag;
    moldId: MoldId;
    sugarDelta: number;
    actualTemp?: number;
    actualMins?: number;
    note: string;
    setAsDefault: boolean;
  }) => void;
  onSetDefaultLog: (recipeId: string, logId: string) => void;
  works: BakeWork[];
  onCookWithTweak: (recipeId: string, moldId: MoldId, logId?: string) => void;
  onGoRecipesTab: () => void;
  onOpenGuide: () => void;
}

export const TweaksView: React.FC<TweaksViewProps> = ({
  embedded = false,
  recipes,
  tweaks,
  oven,
  selectedRecipeId,
  onSelectRecipeId,
  onAddTweakLog,
  onSetDefaultLog,
  works,
  onCookWithTweak,
  onGoRecipesTab,
  onOpenGuide
}) => {
  const [filter, setFilter] = useState<'all' | 'finalized' | 'tuning'>('all');
  const [query, setQuery] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(true);
  const [demoPreviewOpen, setDemoPreviewOpen] = useState(false);

  const [recordOpen, setRecordOpen] = useState(false);
  const [draftRecipeId, setDraftRecipeId] = useState<string>(recipes[0]?.id ?? 'chiffon');
  const [draftTag, setDraftTag] = useState<TweakStatusTag>('完美定版');
  const [draftSugarDelta, setDraftSugarDelta] = useState(0);
  const [draftTemp, setDraftTemp] = useState(150);
  const [draftMins, setDraftMins] = useState(50);
  const [draftMoldId, setDraftMoldId] = useState<MoldId>('round_6');
  const [draftNote, setDraftNote] = useState('');
  const [draftDefault, setDraftDefault] = useState(true);

  const allRecs = Object.values(tweaks);
  const tweakedList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRecs
      .map((rec) => {
        const recipe = recipes.find((r) => r.id === rec.recipeId);
        if (!recipe) return null;
        const activeLog = rec.logs.find((l) => l.id === rec.activeLogId) ?? rec.logs[0];
        return { rec, recipe, activeLog };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .filter(({ rec, recipe }) => {
        if (filter !== 'all' && rec.status !== filter) return false;
        if (!q) return true;
        return (
          recipe.name.toLowerCase().includes(q) ||
          rec.logs.some(l => l.note.toLowerCase().includes(q) || l.statusTag.toLowerCase().includes(q))
        );
      });
  }, [allRecs, recipes, filter, query]);

  const openQuickRecord = (preselectId?: string) => {
    const targetId = preselectId ?? selectedRecipeId ?? recipes[0].id;
    const recipe = recipes.find((r) => r.id === targetId) ?? recipes[0];
    const existing = tweaks[recipe.id];
    const active = existing?.logs.find((l) => l.id === existing.activeLogId) ?? existing?.logs[0];

    setDraftRecipeId(recipe.id);
    setDraftTag('完美定版');
    const mid = active && Object.hasOwn(getAllMoldCatalog(oven.customMolds), active.moldId) ? active.moldId : recipe.baseMoldId;
    setDraftMoldId(mid);
    setDraftSugarDelta(sugarAtScale(recipe, getMoldScaleFactor(recipe.baseMoldId, mid, oven.customMolds), active)?.delta ?? 0);
    setDraftTemp(
      active?.actualTemp ??
        (recipe.baseTemp
          ? oven.autoCalibrate && recipe.heatSource !== 'airFryer'
            ? recipe.baseTemp - oven.offsetC
            : recipe.baseTemp
          : 150)
    );
    setDraftMins((hasBakeStages(recipe) ? recipe.baseBakeMinutes : active?.actualMins) ?? recipe.baseBakeMinutes ?? 30);
    setDraftNote('');
    setDraftDefault(true);
    setRecordOpen(true);
  };

  const handleRecipeSelectInDraft = (nextId: string) => openQuickRecord(nextId);

  const handleSaveDraft = () => {
    const r = recipes.find((x) => x.id === draftRecipeId);
    if (!r) return;
    onAddTweakLog({
      recipeId: r.id,
      statusTag: draftTag,
      moldId: draftMoldId,
      sugarDelta: draftSugar ? draftSugarDelta : 0,
      actualTemp: hasBakeSettings(r) ? draftTemp : undefined,
      actualMins: hasBakeSettings(r) ? draftMins : undefined,
      note:
        draftNote.trim() ||
        `${draftTag}${hasBakeSettings(r) ? ` · ${draftTemp}℃ · ${draftMins}分` : ''}`,
      setAsDefault: draftDefault
    });
    setRecordOpen(false);
    onSelectRecipeId(r.id);
  };

  const draftRecipe = recipes.find((r) => r.id === draftRecipeId) ?? recipes[0];
  const draftSugar = sugarAtScale(draftRecipe, getMoldScaleFactor(draftRecipe.baseMoldId, draftMoldId, oven.customMolds));
  const draftMolds = isPortionRecipe(draftRecipe) ? SERVING_IDS :
    [...new Set([...draftRecipe.supportedMoldIds, ...(oven.customMolds ?? []).map(m => m.id)])];

  // ==================== 单品详情 Diff 视图 ====================
  if (selectedRecipeId && tweaks[selectedRecipeId]) {
    const rec = tweaks[selectedRecipeId];
    const recipe = recipes.find((r) => r.id === selectedRecipeId);
    if (!recipe) return null;
    const activeLog = rec.logs.find((l) => l.id === rec.activeLogId) ?? rec.logs[0];
    const scale = activeLog.snapshot?.scale ?? getMoldScaleFactor(recipe.baseMoldId, activeLog.moldId, oven.customMolds);
    const sugar = sugarAtScale(recipe, scale, activeLog);
    const historyOnly = !!activeLog.snapshot && isPreviewSnapshot(activeLog.snapshot, recipe);
    const savedMoldExists = Object.hasOwn(getAllMoldCatalog(oven.customMolds), activeLog.moldId);

    const diffRows = [
      !recipe.noOven && recipe.baseTemp && typeof activeLog.actualTemp === 'number'
        ? {
            label: '烘烤温度',
            base: `${recipe.baseTemp}℃`,
            mine: `${activeLog.actualTemp}℃`,
            delta: `${activeLog.actualTemp - recipe.baseTemp > 0 ? '+' : ''}${activeLog.actualTemp - recipe.baseTemp}℃`,
            changed: activeLog.actualTemp !== recipe.baseTemp
          }
        : null,
      !recipe.noOven && recipe.baseBakeMinutes && typeof activeLog.actualMins === 'number'
        ? {
            label: '烘烤时长',
            base: `${recipe.baseBakeMinutes}分`,
            mine: `${activeLog.actualMins}分`,
            delta: `${activeLog.actualMins - recipe.baseBakeMinutes > 0 ? '+' : ''}${activeLog.actualMins - recipe.baseBakeMinutes}分`,
            changed: activeLog.actualMins !== recipe.baseBakeMinutes
          }
        : null,
      sugar
        ? {
            label: sugar.name,
            base: sugar.base + 'g',
            mine: sugar.actual + 'g',
            delta: (sugar.delta > 0 ? '+' : '') + sugar.delta + 'g',
            changed: sugar.delta !== 0
          }
        : null,
      {
        label: isPortionRecipe(recipe) ? '份量' : '模具',
        base: getMoldOption(recipe.baseMoldId, oven.customMolds).name.replace('活底', ''),
        mine: activeLog.snapshot?.moldName ?? getMoldOption(activeLog.moldId, oven.customMolds).name.replace('活底', ''),
        delta: '已换',
        changed: activeLog.moldId !== recipe.baseMoldId
      }
    ].filter((x): x is NonNullable<typeof x> => Boolean(x));

    const visibleRows = onlyDiff ? diffRows.filter((r) => r.changed) : diffRows;

    return (
      <div className="flex-1 flex flex-col min-h-0">
        <header className="px-4 py-2.5 border-b border-[#E8DDD0] flex items-center justify-between gap-2 shrink-0 bg-[#FBF6EE]">
          <button
            type="button"
            onClick={() => onSelectRecipeId(null)}
            className="min-h-11 px-3.5 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>微调本</span>
          </button>
          <h1 className="text-sm font-extrabold truncate flex-1 text-center">{recipe.name}</h1>
          <button
            type="button"
            onClick={() => openQuickRecord(recipe.id)}
            className="min-h-11 px-3.5 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold cursor-pointer shrink-0 active:scale-95"
          >
            + 记一次
          </button>
        </header>

        <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-3.5 space-y-3 pb-28">
          <div className="p-4 rounded-2xl bg-white border border-[#E8DDD0] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold">我的版本 vs 原版</span>
              <button
                type="button"
                onClick={() => setOnlyDiff((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-[#F3EAE0] text-[#9E4615] text-xs font-bold cursor-pointer"
              >
                {onlyDiff ? '看全部' : '仅看改动'}
              </button>
            </div>

            <div className="rounded-xl border border-[#E8DDD0] bg-[#FBF6EE] divide-y divide-[#EAE0D2] overflow-hidden">
              {(visibleRows.length > 0 ? visibleRows : diffRows).map((row) => (
                <div key={row.label} className="px-3 py-2.5 flex items-center justify-between text-xs gap-2">
                  <span className="font-semibold text-[#6E5E52]">{row.label}</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    {row.changed ? (
                      <>
                        <span className="line-through opacity-50">{row.base}</span>
                        <span className="font-extrabold text-sm text-[#9E4615]">{row.mine}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#FDF0E5] text-[#9E4615] font-bold">
                          {row.delta}
                        </span>
                      </>
                    ) : (
                      <span className="font-bold">{row.mine}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold text-[#6E5E52] px-1">历次记录（{rec.logs.length}）</div>
            {rec.logs.map((log) => {
              const isCurrent = log.id === rec.activeLogId;
              const saved = log.snapshot;
              const archived = !!saved && isPreviewSnapshot(saved, recipe);
              const work = saved?.workId ? works.find(w => w.id === saved.workId) : null;
              const other = isCurrent ? null : activeLog.snapshot;
              return (
                <div
                  key={log.id}
                  className={`p-3.5 rounded-2xl bg-white border space-y-2 ${
                    isCurrent ? 'border-[#C45D22]' : 'border-[#E8DDD0]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold">第 {log.runNo} 次</span>
                      <span className="text-xs text-[#6E5E52] tabular-nums">{log.date}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          log.isPerfect
                            ? 'bg-[#E7F4ED] text-[#2D7452]'
                            : 'bg-[#F3EAE0] text-[#2B1F17]'
                        }`}
                      >
                        {log.statusTag}
                      </span>
                    </div>
                    {archived ? <span className="text-xs font-bold text-[#754008]">旧版快照 · 仅供核对</span> : isCurrent ? (
                      <span className="text-xs font-extrabold text-[#C45D22]">★ 默认</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSetDefaultLog(recipe.id, log.id)}
                        className="text-xs font-semibold underline text-[#6E5E52] cursor-pointer"
                      >
                        设默认
                      </button>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-[#2B1F17]">{log.note}</p>
                  {saved && <>
                    <div className="flex gap-3 items-start">
                      {work && <a href={work.photoDataUrl} download={work.title + '.jpg'} aria-label="保存本炉照片"><img alt={work.title} src={work.photoDataUrl} className="w-16 h-16 rounded-xl object-cover" /></a>}
                      <details className="flex-1 min-w-0 text-xs leading-6 text-[#685548]">
                        <summary className="font-bold cursor-pointer">{saved.moldName}{saved.temperature ? ' · ' + saved.temperature + '℃ · ' + saved.minutes + ' 分钟' : ''} · 用量与计时</summary>
                        {other && <p className="font-bold">括号内为与默认记录的差值</p>}
                        {saved.quantities.map(q => {
                          const ref = other?.quantities.find(i => i.id === q.id && i.unit === q.unit);
                          const diff = ref && Number((q.amount - ref.amount).toFixed(2));
                          return <div key={q.id} className="flex justify-between gap-3"><span>{q.name}</span><span>{q.amount}{q.unit}{!!diff && '（' + (diff > 0 ? '+' : '') + diff + q.unit + '）'}</span></div>;
                        })}
                        {saved.timers.map(t => {
                          const ref = other?.timers.find(i => i.id === t.id);
                          const diff = ref && t.seconds - ref.seconds;
                          return <div key={t.id}>第 {t.step} 步 · {t.label} {presetText(t.seconds)}
                            {!!diff && '（' + (diff > 0 ? '+' : '') + diff + ' 秒）'}</div>;
                        })}
                      </details>
                    </div>
                    {log.isPerfect && !archived && <button type="button" className="w-full py-2.5 text-sm font-bold rounded-xl bg-[#E7F4ED] text-[#245D42]" onClick={() => onCookWithTweak(recipe.id, log.moldId, log.id)}>复刻这一炉</button>}
                  </>}
                </div>
              );
            })}
          </div>
        </div>

        <div className="fixed bottom-0 inset-x-0 z-20 flex justify-center pointer-events-none">
          <div className="w-full max-w-[480px] px-4 pt-2.5 pb-4 bg-white/95 border-t border-[#E8DDD0] flex items-center gap-2.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => openQuickRecord(recipe.id)}
              className="px-4 h-[52px] rounded-2xl bg-[#FBF6EE] border-2 border-[#E8DDD0] text-xs font-extrabold cursor-pointer"
            >
              再微调
            </button>
            <button
              type="button"
              disabled={historyOnly}
              onClick={() => onCookWithTweak(recipe.id, savedMoldExists ? activeLog.moldId : recipe.baseMoldId, savedMoldExists ? undefined : activeLog.id)}
              className="flex-1 h-[52px] rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold shadow cursor-pointer"
            >
              {historyOnly ? '旧配方已变更，请从配方页开始' : '用此版开始做 →'}
            </button>
          </div>
        </div>

        {renderQuickRecordSheet()}
      </div>
    );
  }

  function renderQuickRecordSheet() {
    const quickPhrases = ['最后盖锡纸', '甜度刚好', '下次减3分钟', '打发到位'];
    return (
      <BottomSheet
        open={recordOpen}
        title="记一笔微调"
        closeLabel="取消"
        onClose={() => setRecordOpen(false)}
      >
        <div className="space-y-3.5">
          <select
            value={draftRecipeId}
            onChange={(e) => handleRecipeSelectInDraft(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold outline-none"
          >
            {recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap gap-1.5">
            {(['完美定版', '略甜', '烤色偏深', '内部偏湿', '略干偏硬', '翻车复盘'] as TweakStatusTag[]).map(
              (tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setDraftTag(tag)}
                  className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    draftTag === tag
                      ? tag === '完美定版'
                        ? 'bg-[#2D7452] text-white border-[#2D7452]'
                        : 'bg-bake-primary-deep text-white border-bake-primary-deep'
                      : 'bg-white text-[#2B1F17] border-[#E8DDD0]'
                  }`}
                >
                  {tag}
                </button>
              )
            )}
          </div>

          <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5 text-xs">
            <label className="flex items-center justify-between font-bold">{isPortionRecipe(draftRecipe) ? '份量' : '本次模具'}
              <select value={draftMoldId} onChange={e => { setDraftMoldId(e.target.value); setDraftSugarDelta(0); }} className="bg-[#FBF5EC] rounded-xl p-2 max-w-[65%]">
                {draftMolds.map(mid => <option key={mid} value={mid}>{getMoldOption(mid, oven.customMolds).name}</option>)}
              </select>
            </label>
            {draftSugar && (<div className="flex items-center justify-between">
              <span className="font-bold">
                {draftSugar.name}（实放 {Number((draftSugar.base + draftSugarDelta).toFixed(2))}g）
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraftSugarDelta((v) => Math.max(-draftSugar.base, Number((v - 5).toFixed(2))))}
                  className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                >
                  −5
                </button>
                <span className="w-11 text-center font-extrabold text-[#9E4615] tabular-nums">
                  {draftSugarDelta > 0 ? `+${draftSugarDelta}g` : `${draftSugarDelta}g`}
                </span>
                <button
                  type="button"
                  onClick={() => setDraftSugarDelta((v) => Number((v + 5).toFixed(2)))}
                  className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                >
                  +5
                </button>
              </div>
            </div>)}

            {hasBakeSettings(draftRecipe) && (
              <>
                <div className="flex items-center justify-between pt-2 border-t border-[#F0E7DB]">
                  <span className="font-bold">实设温度</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftTemp((v) => Math.max(80, v - 5))}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      −5
                    </button>
                    <span className="w-11 text-center font-extrabold text-[#9E4615] tabular-nums">
                      {draftTemp}℃
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftTemp((v) => Math.min(250, v + 5))}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      +5
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#F0E7DB]">
                  <span className="font-bold">实烤时长</span>
                  {hasBakeStages(draftRecipe) ? <span>分段合计 {draftMins} 分 · 跟做后可分段调整</span> :
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftMins((v) => Math.max(5, v - 2))}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      −2
                    </button>
                    <span className="w-11 text-center font-extrabold text-[#9E4615] tabular-nums">
                      {draftMins}分
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftMins((v) => v + 2)}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      +2
                    </button>
                  </div>}
                </div>
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {quickPhrases.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setDraftNote((prev) => (prev.trim() ? `${prev.trim()}；${p}` : p))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#E8DDD0] text-xs text-[#6E5E52] cursor-pointer"
                >
                  + {p}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={draftNote}
              onChange={(e) => setDraftNote(e.target.value)}
              placeholder="一句下次提醒（选填）"
              className="w-full p-2.5 rounded-xl bg-white border border-[#E8DDD0] text-xs outline-none resize-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={draftDefault}
              onChange={(e) => setDraftDefault(e.target.checked)}
              className="accent-[#C45D22]"
            />
            <span>设为默认版本</span>
          </label>

          <button
            type="button"
            onClick={handleSaveDraft}
            className="w-full min-h-12 py-3.5 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold shadow cursor-pointer"
          >
            保存
          </button>
        </div>
      </BottomSheet>
    );
  }

  // ==================== 微调本列表页（含纯净空态） ====================
  const finalizedCount = allRecs.filter((r) => r.status === 'finalized').length;
  const tuningCount = allRecs.filter((r) => r.status === 'tuning').length;

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {(!embedded || allRecs.length > 0) && (
        <header className="px-4 pt-3 pb-2.5 border-b border-[#E8DDD0] space-y-2.5 bg-[#FBF6EE] shrink-0">
          {!embedded && (
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-xl font-extrabold tracking-tight">微调本</h1>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openQuickRecord()}
                  className="min-h-10 px-3 py-1.5 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>记一笔</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenGuide}
                  aria-label="使用指南"
                  className="p-2 rounded-xl bg-white border border-[#E8DDD0] text-[#6E5E52] cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {allRecs.length > 0 && (
            <>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#6E5E52] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜菜名或心得…"
                    className="w-full min-h-10 pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E8DDD0] text-xs outline-none focus:border-[#C45D22]"
                  />
                </div>
                {embedded && (
                  <button
                    type="button"
                    onClick={() => openQuickRecord()}
                    className="min-h-10 px-3 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>记一笔</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  { key: 'all' as const, label: `全部 ${allRecs.length}` },
                  { key: 'finalized' as const, label: `已定版 ${finalizedCount}` },
                  { key: 'tuning' as const, label: `调优中 ${tuningCount}` }
                ].map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setFilter(c.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap cursor-pointer ${
                      filter === c.key
                        ? 'bg-[#2B1F17] text-[#FFF8F0] border-[#2B1F17]'
                        : 'bg-white text-[#6E5E52] border-[#E8DDD0]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </header>
      )}

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-4 space-y-3 pb-24">
        {allRecs.length === 0 ? (
          /* 纯净零假数据空态引导 */
          <div className="mt-8 p-6 rounded-3xl bg-white border border-[#E8DDD0] text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-[#FDF0E5] text-[#C45D22] mx-auto flex items-center justify-center">
              <PenLine className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-extrabold">你的私人烘焙本还是空的</h2>
              <p className="text-xs text-[#6E5E52] leading-relaxed">
                烤完甜品记下减糖或温差，这里就会自动沉淀成你的专属版本。
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onGoRecipesTab}
                className="min-h-12 py-3 rounded-2xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>去挑配方</span>
              </button>
              <button
                type="button"
                onClick={() => openQuickRecord()}
                className="min-h-12 py-3 rounded-2xl bg-[#FBF6EE] border border-[#E8DDD0] text-[#2B1F17] text-xs font-extrabold cursor-pointer active:scale-95"
              >
                记已有经验
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDemoPreviewOpen(true)}
              className="min-h-11 px-3 text-xs text-[#6E5E52] underline cursor-pointer"
            >
              看看记录后的示例效果（不保存）
            </button>
          </div>
        ) : tweakedList.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#6E5E52]">没有匹配的微调记录</div>
        ) : (
          tweakedList.map(({ rec, recipe, activeLog }) => {
            const isFinal = rec.status === 'finalized';
            return (
              <div
                key={recipe.id}
                onClick={() => onSelectRecipeId(recipe.id)}
                className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5 cursor-pointer active:scale-[0.99]"
              >
                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-2xl overflow-hidden border border-[#E8DDD0] shrink-0">
                    <RecipeCover recipe={recipe} className="w-full h-full" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <h2 className="text-sm font-extrabold truncate">{recipe.name}</h2>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                          isFinal
                            ? 'bg-[#E7F4ED] text-[#2D7452]'
                            : 'bg-[#FFF4DB] text-[#8A4F08]'
                        }`}
                      >
                        {isFinal ? '已定版' : '调优中'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2 tabular-nums">
                      {recipe.ingredients.some(i => i.isSugar) && <span className="px-2 py-0.5 rounded-lg bg-[#FDF0E5] text-[#9E4615] text-xs font-bold">
                        {activeLog.sugarDelta === 0
                          ? '原糖'
                          : activeLog.sugarDelta > 0
                            ? `糖 +${activeLog.sugarDelta}g`
                            : `糖 ${activeLog.sugarDelta}g`}
                      </span>}
                      {typeof activeLog.actualTemp === 'number' && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#FDF0E5] text-[#9E4615] text-xs font-bold">
                          {activeLog.actualTemp}℃ · {activeLog.actualMins ?? recipe.baseBakeMinutes}分
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#6E5E52] line-clamp-2">{activeLog.note}</p>
              </div>
            );
          })
        )}
      </div>

      {/* 只读示例效果弹窗（绝不写入用户数据） */}
      <BottomSheet
        open={demoPreviewOpen}
        title="微调本示例（只读预览）"
        closeLabel="关闭"
        onClose={() => setDemoPreviewOpen(false)}
      >
        <div className="p-4 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold">零失败原味戚风蛋糕</span>
            <span className="px-2 py-0.5 rounded-full bg-[#E7F4ED] text-[#2D7452] font-bold">
              已定版
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 tabular-nums">
            <span className="px-2 py-0.5 rounded-lg bg-[#FDF0E5] text-[#9E4615] font-bold">
              糖 -10g（45g → 35g）
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-[#FDF0E5] text-[#9E4615] font-bold">
              135℃ · 52分
            </span>
          </div>
          <p className="text-[#6E5E52] leading-relaxed">
            “最后 8 分钟盖锡纸不上色过深，甜度刚好不塌腰。”
          </p>
        </div>
      </BottomSheet>

      {renderQuickRecordSheet()}
    </div>
  );
};
