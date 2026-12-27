import { needsRecipeReview, RECIPE_REVISION, isPreviewSnapshot } from './utils/recipeHistory';
import { RecipeUpgradeReview } from './components/RecipeUpgradeReview';
import type { MealPlan } from './types/baking';
import { PantrySheet, type PantryTarget } from './components/PantrySheet';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, BookOpen, Flame, Sparkles, UtensilsCrossed } from 'lucide-react';
import { createFormula, finishFormula, matchesRecipe } from './utils/formula';
import { prepareRecipe } from './utils/recipeModel';
import { sugarAtScale } from './utils/bakingMath';
import type { FormulaSnapshot } from './types/baking';
import { RECIPES, getRecipeById } from './data/recipes';
import type {
  ActiveTimer,
  AiServiceConfig,
  AppPersistedState,
  BakeWork,
  CookingSession,
  MoldId,
  OvenProfile,
  Recipe,
  TweakLog,
  TweakStatusTag
} from './types/baking';
import { createDefaultAiConfig, createInitialState, usableAiConfig } from './utils/storage';
import { hydrateAppState, persistAppState, type StorageBackend } from './utils/idbStorage';
import {
  REMINDERS_CHANGED,
  claimKitchenAlarm,
  syncKitchenTimers,
  playKitchenAlarmSound,
  primeKitchenAudio,
  setNativeCanHandleBack,
  speakKitchenFeedback,
  stopKitchenAlarmSound
} from './utils/kitchenDevice';
import { logger } from './utils/logger';
import { adjust, begin, tick, timerAlarmKey, timerAlarmPayload, type TimerAction } from './utils/timers';
import { BottomSheet } from './components/BottomSheet';
import { RecipeListView, type RecipeListPosition } from './components/RecipeListView';
import { RecipeDetailView } from './components/RecipeDetailView';
import { CookingModeView } from './components/CookingModeView';
import { OvenProfileView } from './components/OvenProfileView';
import { RagKnowledgeView } from './components/RagKnowledgeView';
import { PairingView } from './components/PairingView';
import { RecordsView, type RecordsSubTab } from './components/RecordsView';
import { OnboardingModal, type OnboardingChoice } from './components/OnboardingModal';
import { GuideSheet, type GuideQuickAction } from './components/GuideSheet';
import { AiRecipeCreatorSheet } from './components/AiRecipeCreatorSheet';
import { getActiveBottomSheetCount, SHEET_STACK_EVENT } from './components/BottomSheet';
import type { RecipeFilterKey } from './utils/recipeSearch';

type ActiveTab = 'recipes' | 'pairing' | 'records' | 'rag' | 'oven';

function formatShortDate(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}-${dd}`;
}

export const App: React.FC = () => {
  const [persisted, setPersisted] = useState<AppPersistedState>(() => createInitialState());
  const [hydrated, setHydrated] = useState(false);
  const [storageBackend, setStorageBackend] = useState<StorageBackend>('indexeddb');
  const hydratedStateRef = useRef<AppPersistedState | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('recipes');
  const [recordsSubTab, setRecordsSubTab] = useState<RecordsSubTab>('works');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [selectedTweakRecipeId, setSelectedTweakRecipeId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [aiCreatorOpen, setAiCreatorOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string>('');
  const [autoOpenAiSettings, setAutoOpenAiSettings] = useState(false);
  const [pantryTarget, setPantryTarget] = useState<PantryTarget | null>(null);
  const listPosition = useRef<RecipeListPosition | null>(null);
  const [recipeFilterPreset, setRecipeFilterPreset] = useState<RecipeFilterKey | null>(null);
  const [openSheetCount, setOpenSheetCount] = useState<number>(() => getActiveBottomSheetCount());

  const [now, setNow] = useState(() => Date.now());
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [pendingSession, setPendingSession] = useState<CookingSession | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const serviceConfig = useMemo(() => usableAiConfig(persisted.aiConfig), [persisted.aiConfig]);
  const savedTimers = persisted.session?.timers;
  const timers = useMemo(() => (savedTimers ?? []).map(t => tick(t, now)), [savedTimers, now]);
  // 新到期的先展示。声音按每个截止时间独立去重，不能由当前展示的卡片决定。
  const dueTimers = useMemo(() => timers.filter(t => t.remaining === 0)
    .sort((a,b) => (b.endsAt ?? 0) - (a.endsAt ?? 0)), [timers]);
  const alarmTimer = dueTimers[0] ?? null;
  const announced = useRef(new Set<string>());
  const sounding = useRef(new Set<string>());
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const allRecipes = useMemo(
    () => [...persisted.customRecipes, ...RECIPES],
    [persisted.customRecipes]
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2400);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    let active = true;
    void hydrateAppState().then((res) => {
      if (!active) return;
      hydratedStateRef.current = res.state;
      setPersisted(res.state);
      setStorageBackend(res.backend);
      setStorageWarning(res.warning ?? null);
      setNow(Date.now());
      setHydrated(true);
      if (res.migratedFromLocalStorage) {
        showToast('已升级为大容量本地存储，原有记录与照片全部保留');
      }
    });
    return () => {
      active = false;
    };
  }, [showToast]);

  useEffect(() => {
    if (!hydrated || persisted === hydratedStateRef.current) return;
    void persistAppState(persisted).then((result) => {
      if (!result.ok) {
        setStorageWarning(result.error);
        showToast(result.error);
      } else setStorageWarning(null);
    });
  }, [hydrated, persisted, showToast]);

  useEffect(() => {
    const onSheetStackChange = () => setOpenSheetCount(getActiveBottomSheetCount());
    window.addEventListener(SHEET_STACK_EVENT, onSheetStackChange);
    return () => window.removeEventListener(SHEET_STACK_EVENT, onSheetStackChange);
  }, []);

  // 同步通知安卓原生壳当前是否处于深层页面/抽屉（用于接管系统边缘侧滑返回）
  const activeSession = persisted.session;
  const isCookingFullscreen = Boolean(activeSession && !activeSession.suspended);
  const reviewingRecipe = !!activeSession && needsRecipeReview(activeSession);
  const startedAt = activeSession?.startedAt;
  const alarmPayload = useMemo(() => timerAlarmPayload(startedAt, savedTimers), [startedAt, savedTimers]);

  useEffect(() => {
    // 读取失败时不能用临时空状态清除系统已登记的提醒。
    if (hydrated && !storageWarning) syncKitchenTimers(alarmPayload);
  }, [hydrated, storageWarning, alarmPayload]);

  const canHandleBack = Boolean(
    !persisted.onboardingDone ||
      openSheetCount > 0 ||
      guideOpen ||
      aiCreatorOpen ||
      selectedRecipeId ||
      selectedTweakRecipeId ||
      isCookingFullscreen ||
      activeTab !== 'recipes'
  );

  useEffect(() => {
    setNativeCanHandleBack(canHandleBack);
  }, [canHandleBack]);

  useEffect(() => {
    const onNativeBack = () => {
      if (guideOpen) {
        setGuideOpen(false);
        return;
      }
      if (aiCreatorOpen) {
        setAiCreatorOpen(false);
        return;
      }
      if (selectedTweakRecipeId) {
        setSelectedTweakRecipeId(null);
        return;
      }
      if (selectedRecipeId) {
        setSelectedRecipeId(null);
        return;
      }
      if (isCookingFullscreen) {
        showToast('实操防误退：请点击左上角「暂停」退出');
        return;
      }
      if (activeTab !== 'recipes') {
        setActiveTab('recipes');
      }
    };
    window.addEventListener('bakelite-android-back', onNativeBack);
    return () => window.removeEventListener('bakelite-android-back', onNativeBack);
  }, [guideOpen, aiCreatorOpen, selectedTweakRecipeId, selectedRecipeId, isCookingFullscreen, activeTab, showToast]);

  // 页面计时只重算读数，不每秒重写数据库或整张照片。
  const ticking = timers.some(t => t.running);
  useEffect(() => {
    if (!ticking) return;
    const update = () => setNow(Date.now());
    const id = window.setInterval(update, 500);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
    };
  }, [ticking]);

  useEffect(() => {
    const due = new Map(dueTimers.map(t => [timerAlarmKey(startedAt, t), t]));
    for (const key of announced.current) if (!due.has(key)) announced.current.delete(key);
    if (sounding.current.size) {
      for (const key of sounding.current) if (!due.has(key)) sounding.current.delete(key);
      if (!sounding.current.size) stopKitchenAlarmSound();
    }
    if (!due.size) return;
    const announce = () => {
      const fresh = new Map<string,string>();
      for (const [key, timer] of due) {
        if (announced.current.has(key)) continue;
        const claim = claimKitchenAlarm(key);
        if (claim === 'wait') continue;
        announced.current.add(key);
        if (claim === 'play') fresh.set(key, timer.label);
      }
      if (!fresh.size) return;
      // 同一轮同时到期只启动一次音频，避免后一声立即打断前一声。
      sounding.current = new Set(fresh.keys());
      const labels = [...fresh.values()].join('、');
      playKitchenAlarmSound(labels);
      speakKitchenFeedback(labels + '时间到');
      logger.info('Timer', '计时器到期：' + labels);
    };
    announce();
    document.addEventListener('visibilitychange', announce);
    window.addEventListener(REMINDERS_CHANGED, announce);
    return () => {
      document.removeEventListener('visibilitychange', announce);
      window.removeEventListener(REMINDERS_CHANGED, announce);
    };
  }, [dueTimers, startedAt]);

  const importState = async (state: AppPersistedState) => {
    if (restoring) return false;
    setRestoring(true);
    const result = await persistAppState(state, true);
    setRestoring(false);
    if (!result.ok) {
      setStorageWarning(result.error);
      showToast(result.error);
      return false;
    }
    stopKitchenAlarmSound();
    announced.current.clear();
    sounding.current.clear();
    hydratedStateRef.current = state;
    setStorageWarning(null);
    setNow(Date.now());
    setPersisted(state);
    return true;
  };

  const updateOven = useCallback((patch: Partial<OvenProfile>) => {
    setPersisted((prev) => ({
      ...prev,
      oven: { ...prev.oven, ...patch }
    }));
  }, []);

  const updateAiConfig = useCallback((patch: Partial<AiServiceConfig>) => {
    setPersisted((prev) => ({
      ...prev,
      aiConfig: { ...prev.aiConfig, ...patch }
    }));
  }, []);

  const addCustomRecipe = useCallback(
    (recipe: Recipe) => {
      setPersisted((prev) => ({
        ...prev,
        customRecipes: [prepareRecipe(recipe), ...prev.customRecipes]
      }));
      setActiveTab('recipes');
      setSelectedRecipeId(recipe.id);
      showToast(`已保存「${recipe.name}」到本地配方库`);
    },
    [showToast]
  );

  const deleteCustomRecipe = (id: string) => {
    if (persisted.session?.recipeId === id) {
      showToast('这份配方还在制作中，请先继续做或结束制作，再删除。');
      return;
    }
    setDeleteId(id);
  };

  const confirmDelete = () => {
    if (!deleteId) return;
    setPersisted(prev => {
      if (prev.session?.recipeId === deleteId) return prev;
      const tweaks = { ...prev.tweaks };
      const plans = { ...prev.plans };
      delete plans[deleteId];
      delete tweaks[deleteId];
      return { ...prev, tweaks, plans, customRecipes: prev.customRecipes.filter(r => r.id !== deleteId) };
    });
    setSelectedRecipeId(null);
    setDeleteId(null);
    showToast('已删除配方，成品照片仍在相册中');
  };

  const updateCustomRecipeCover = useCallback((recipeId: string, coverImage: string) => {
    setPersisted((prev) => ({
      ...prev,
      customRecipes: prev.customRecipes.map((r) =>
        r.id === recipeId ? { ...r, coverImage } : r
      )
    }));
  }, []);

  const addBakeWork = useCallback(
    (work: BakeWork) => {
      setPersisted((prev) => ({
        ...prev,
        works: [work, ...(prev.works ?? [])]
      }));
      showToast(`已保存成品「${work.title}」到成品区`);
    },
    [showToast]
  );

  const deleteBakeWork = useCallback(
    (workId: string) => {
      setPersisted((prev) => ({
        ...prev,
        works: (prev.works ?? []).filter((w) => w.id !== workId)
      }));
      showToast('已删除该成品记录');
    },
    [showToast]
  );

  const addTweakLog = useCallback(
    (payload: {
      recipeId: string;
      statusTag: TweakStatusTag;
      moldId: MoldId;
      sugarDelta: number;
      actualTemp?: number;
      actualMins?: number;
      note: string;
      setAsDefault: boolean;
      snapshot?: FormulaSnapshot;
      workId?: string;
    }) => {
      setPersisted((prev) => {
        const existing = prev.tweaks[payload.recipeId];
        const nextRunNo = (existing?.logs.length ?? 0) + 1;
        const recipe = getRecipeById(payload.recipeId, prev.customRecipes);
        if (!recipe) return prev;
        const initial = payload.snapshot ?? createFormula(recipe, payload.moldId, prev.oven);
        const sugar = sugarAtScale(recipe, initial.scale);
        const newLog: TweakLog = {
          id: `log_${Date.now()}`,
          date: formatShortDate(),
          runNo: nextRunNo,
          statusTag: payload.statusTag,
          isPerfect: payload.statusTag === '完美定版',
          moldId: payload.moldId,
          sugarScale: initial.scale, sugarId: sugar?.id,
          sugarDelta: sugar ? Math.max(-sugar.base, payload.sugarDelta) : 0,
          hasPhoto: Boolean(payload.workId),
          actualTemp: payload.actualTemp,
          actualMins: payload.actualMins,
          note: payload.note
        };
        newLog.snapshot = finishFormula(recipe, initial, newLog, payload.workId);
        newLog.sugarDelta = newLog.snapshot.sugarDelta;
        const logs = [newLog, ...(existing?.logs ?? [])];
        const activeLogId = payload.setAsDefault || !existing ? newLog.id : existing.activeLogId;
        const activeLog = logs.find((l) => l.id === activeLogId) ?? newLog;

        return {
          ...prev,
          tweaks: {
            ...prev.tweaks,
            [payload.recipeId]: {
              recipeId: payload.recipeId,
              status: activeLog.isPerfect ? 'finalized' : 'tuning',
              activeLogId,
              logs
            }
          }
        };
      });
      showToast('已保存到微调本');
    },
    [showToast]
  );

  const setDefaultTweakLog = useCallback(
    (recipeId: string, logId: string) => {
      setPersisted((prev) => {
        const rec = prev.tweaks[recipeId];
        if (!rec) return prev;
        const target = rec.logs.find((l) => l.id === logId);
        if (!target) return prev;
        return {
          ...prev,
          tweaks: {
            ...prev.tweaks,
            [recipeId]: {
              ...rec,
              activeLogId: logId,
              status: target.isPerfect ? 'finalized' : 'tuning'
            }
          }
        };
      });
      showToast('已设为默认版本');
    },
    [showToast]
  );

  const openSession = useCallback((session: CookingSession) => {
    stopKitchenAlarmSound();
    announced.current.clear();
    sounding.current.clear();
    setPendingSession(null);
    setNow(Date.now());
    setPersisted(prev => ({ ...prev, session }));
    setSelectedRecipeId(null);
    setSelectedTweakRecipeId(null);
  }, []);

  const startCooking = useCallback(
    (recipeId: string, moldId: MoldId, useMyTweak: boolean, checkedIds: string[] = [], logId?: string) => {
      const recipe = getRecipeById(recipeId, persisted.customRecipes);
      if (!recipe) return;
      const record = persisted.tweaks[recipeId];
      const log = useMyTweak ? record?.logs.find(l => l.id === (logId ?? record.activeLogId)) : undefined;
      if ((logId && !log?.snapshot) || (log?.snapshot &&
        (!matchesRecipe(log.snapshot, recipe) || isPreviewSnapshot(log.snapshot, recipe)))) {
        showToast('配方内容已变更，请核对用量后重新开始');
        return;
      }
      const session: CookingSession = {
        recipeRevision: RECIPE_REVISION,
        recipeId,
        moldId,
        useMyTweak,
        snapshot: logId && log?.snapshot ? log.snapshot : createFormula(recipe, moldId, persisted.oven, log),
        sourceLogId: log?.id, replay: Boolean(logId),
        stepIdx: 0,
        checkedIngredientIds: checkedIds,
        suspended: false,
        startedAt: new Date().toISOString()
      };
      if (persisted.session) setPendingSession(session);
      else openSession(session);
    },
    [persisted.session, persisted.customRecipes, persisted.oven, persisted.tweaks, openSession, showToast]
  );

  const updateSession = useCallback((patch: Partial<CookingSession>) => {
    setPersisted((prev) => {
      if (!prev.session) return prev;
      return { ...prev, session: { ...prev.session, ...patch } };
    });
  }, []);

  const updateTimers = useCallback((fn: (timers: ActiveTimer[], time: number) => ActiveTimer[]) => {
    const time = Date.now();
    setNow(time);
    setPersisted(prev => prev.session ? { ...prev, session: {
      ...prev.session, timers: fn(prev.session.timers ?? [], time)
    }} : prev);
  }, []);

  const handleStartTimer = useCallback((timer: ActiveTimer) => {
    primeKitchenAudio();
    updateTimers((list, time) => begin(list, timer, time));
  }, [updateTimers]);

  const handleAdjustTimer = useCallback((id: string, action: TimerAction) =>
    updateTimers((list, time) => adjust(list, id, action, time)), [updateTimers]);

  const handleDismissAlarm = useCallback(() => {
    if (!alarmTimer) return;
    handleAdjustTimer(alarmTimer.id, 'delete');
  }, [alarmTimer, handleAdjustTimer]);

  const cookingRecipe = activeSession
    ? getRecipeById(activeSession.recipeId, persisted.customRecipes)
    : undefined;
  const detailRecipe = selectedRecipeId
    ? getRecipeById(selectedRecipeId, persisted.customRecipes)
    : undefined;

  const savePlan = (id: string) => (plan: MealPlan) => {
    setPersisted(prev => ({ ...prev, plans: { ...prev.plans, [id]: plan } }));
    showToast('已记录完成时间和进度');
  };

  if (!hydrated) {
    return (
      <div className="h-dvh w-full bg-[#EFE7DB] flex justify-center overflow-hidden">
        <div className="w-full max-w-[480px] h-full bg-[#FBF6EE]" />
      </div>
    );
  }

  return (
    <div className="h-dvh w-full bg-[#EFE7DB] flex justify-center overflow-hidden">
      <div className="w-full max-w-[480px] h-full bg-[#FBF6EE] text-[#2B1F17] flex flex-col relative shadow-xl overflow-hidden">
        {storageWarning && (
          <div role="alert" className="shrink-0 px-4 py-2 bg-[#ffedce] text-xs text-[#81370d] leading-5">
            {storageWarning} <button type="button" className="font-bold underline" onClick={() => window.location.reload()}>重新加载</button>
          </div>
        )}
        {pantryTarget && <PantrySheet recipes={RECIPES.filter(r => !r.id.startsWith('lib_'))}
            target={pantryTarget} pantry={persisted.pantry} oven={persisted.oven} tweaks={persisted.tweaks}
            onSave={pantry => setPersisted(prev => ({ ...prev, pantry }))}
            onClose={() => setPantryTarget(null)} onStart={startCooking} />}
          <BottomSheet open={!!pendingSession} title="还有一份制作进度" onClose={() => setPendingSession(null)}>
          <p className="text-sm">「{cookingRecipe?.name}」做到第 {(activeSession?.stepIdx ?? 0) + 1} 步。开始新的制作会结束旧进度和它的 {timers.length} 个计时器。</p>
          <div className="mt-4 flex gap-3">
            <button className="flex-1 min-h-12 rounded-xl bg-[#F3EAE0]" onClick={() => setPendingSession(null)}>保留原进度</button>
            <button className="flex-1 min-h-12 rounded-xl bg-bake-primary-deep text-white" onClick={() => pendingSession && openSession(pendingSession)}>结束并开始新的</button>
          </div>
        </BottomSheet>
        <BottomSheet open={!!deleteId} title="删除这份配方？" onClose={() => setDeleteId(null)}>
          <p className="text-sm">删除「{detailRecipe?.name}」和关联的 {deleteId ? persisted.tweaks[deleteId]?.logs.length ?? 0 : 0} 条心得及该配方的倒排计划。成品照片会保留。</p>
          <div className="mt-4 flex gap-3">
            <button className="flex-1 min-h-12 rounded-xl bg-[#F3EAE0]" onClick={() => setDeleteId(null)}>取消</button>
            <button className="flex-1 min-h-12 rounded-xl bg-[#9e3918] text-white" onClick={confirmDelete}>确认删除</button>
          </div>
        </BottomSheet>
        {alarmTimer && (!isCookingFullscreen || reviewingRecipe) && (
          <div className="shrink-0 z-40 mx-3 mt-3 p-3.5 rounded-2xl bg-[#2B1F17] text-[#FFF8F0] border-2 border-[#F59E0B] shadow-xl timer-alert-pulse flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#FCD34D]">⏰ 计时器到期{dueTimers.length > 1 && ' · 共 ' + dueTimers.length + ' 项'}</div>
              <div className="text-sm font-extrabold line-clamp-2 break-all">{alarmTimer.label}</div>
            </div>
            <button
              type="button"
              onClick={handleDismissAlarm}
              className="min-h-11 px-4 py-2 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold cursor-pointer shrink-0"
            >
              知道了
            </button>
          </div>
        )}

        {toastMsg && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed inset-x-0 z-50 flex justify-center pointer-events-none px-4 ${
              isCookingFullscreen ? 'bottom-[118px]' : 'bottom-[82px]'
            }`}
          >
            <div className="max-w-[420px] px-4 py-2.5 rounded-2xl bg-[#2B1F17]/94 text-[#FFF8F0] text-xs font-bold shadow-lg text-center">
              {toastMsg}
            </div>
          </div>
        )}

        {isCookingFullscreen && activeSession && cookingRecipe && reviewingRecipe ? (
          <RecipeUpgradeReview recipe={cookingRecipe} session={activeSession} oven={persisted.oven} onUpdate={updateSession} />
        ) : isCookingFullscreen && activeSession && cookingRecipe ? (
          <CookingModeView plan={persisted.plans?.[cookingRecipe.id]} onPlan={savePlan(cookingRecipe.id)}
            recipe={cookingRecipe}
            session={activeSession}
            oven={persisted.oven}
            tweakRecord={persisted.tweaks[cookingRecipe.id]}
            timers={timers}
            alarmTimer={alarmTimer}
            alarmCount={dueTimers.length}
            onUpdateSession={updateSession}
            onStartTimer={handleStartTimer}
            onAdjustTimer={handleAdjustTimer}
            onFreezeAllTimers={() => updateTimers((list, time) => list.map(saved => {
              const t = tick(saved, time);
              return t.running ? { ...t, running:false, endsAt:undefined } : t;
            }))}
            onDismissAlarm={handleDismissAlarm}
            onSuspendKeepTimers={() => {
              updateSession({ suspended: true });
              setActiveTab('recipes');
              showToast('已挂起，计时器后台继续运行');
            }}
            onExitSession={(clearSession) => {
              if (clearSession) {
                setPersisted((prev) => ({ ...prev, session: null }));
                stopKitchenAlarmSound();
                announced.current.clear();
                sounding.current.clear();
              }
            }}
            onSaveFinishTweak={addTweakLog}
            onSaveFinishWork={addBakeWork}
            onToast={showToast}
          />
        ) : detailRecipe ? (
          <RecipeDetailView plan={persisted.plans?.[detailRecipe.id]} onPlan={savePlan(detailRecipe.id)}
              onPantry={RECIPES.includes(detailRecipe) && !detailRecipe.id.startsWith('lib_') ? setPantryTarget : undefined}
            recipe={detailRecipe}
            oven={persisted.oven}
            aiConfig={serviceConfig}
            tweakRecord={persisted.tweaks[detailRecipe.id]}
            recipeWorks={(persisted.works ?? []).filter((w) => w.recipeId === detailRecipe.id)}
            onBack={() => setSelectedRecipeId(null)}
            onDeleteCustomRecipe={deleteCustomRecipe}
            onUpdateCustomRecipeCover={updateCustomRecipeCover}
            onAddWork={addBakeWork}
            onGoWorksTab={() => {
              setSelectedRecipeId(null);
              setRecordsSubTab('works');
              setActiveTab('records');
            }}
            onStartCooking={(moldId, useMyTweak, checkedIds) =>
              startCooking(detailRecipe.id, moldId, useMyTweak, checkedIds)
            }
            onToast={showToast}
          />
        ) : (
          <>
            {activeTab === 'recipes' && (
              <RecipeListView position={listPosition}
                recipes={allRecipes}
                tweaks={persisted.tweaks}
                suspendedSession={activeSession?.suspended ? activeSession : null}
                timers={timers}
                presetFilter={recipeFilterPreset}
                onConsumedPresetFilter={() => setRecipeFilterPreset(null)}
                onSelectRecipe={(id) => setSelectedRecipeId(id)}
                onResumeSession={() => updateSession({ suspended: false })}
                onOpenAiCreator={(initialPrompt) => {
                  setAiInitialPrompt(initialPrompt ?? '');
                  setAiCreatorOpen(true);
                }}
                onGoPairingTab={() => setActiveTab('pairing')}
                onOpenGuide={() => setGuideOpen(true)}
              />
            )}

            {activeTab === 'pairing' && (
              <PairingView
                onPantry={() => setPantryTarget({})}
                aiConfig={serviceConfig}
                existingRecipes={allRecipes}
                onSaveRecipe={(recipe) => {
                  setPersisted((prev) => ({
                    ...prev,
                    customRecipes: [prepareRecipe(recipe), ...prev.customRecipes]
                  }));
                }}
                onOpenRecipe={(recipeId) => setSelectedRecipeId(recipeId)}
                onResetAiDefault={() => {
                  updateAiConfig(createDefaultAiConfig());
                  showToast('已恢复默认服务');
                }}
                onOpenGuide={() => setGuideOpen(true)}
                onToast={showToast}
              />
            )}

            {activeTab === 'records' && (
              <RecordsView
                subTab={recordsSubTab}
                onChangeSubTab={setRecordsSubTab}
                works={persisted.works ?? []}
                recipes={allRecipes}
                tweaks={persisted.tweaks}
                oven={persisted.oven}
                selectedTweakRecipeId={selectedTweakRecipeId}
                onSelectTweakRecipeId={setSelectedTweakRecipeId}
                onAddWork={addBakeWork}
                onDeleteWork={deleteBakeWork}
                onAddTweakLog={addTweakLog}
                onSetDefaultLog={setDefaultTweakLog}
                onCookWithTweak={(recipeId, moldId, logId) => startCooking(recipeId, moldId, true, [], logId)}
                onOpenRecipe={(recipeId) => {
                  setActiveTab('recipes');
                  setSelectedRecipeId(recipeId);
                }}
                onGoRecipesTab={() => setActiveTab('recipes')}
                onOpenGuide={() => setGuideOpen(true)}
                onToast={showToast}
              />
            )}

            {activeTab === 'rag' && (
              <RagKnowledgeView
                aiConfig={serviceConfig}
                recipes={allRecipes}
                onOpenRecipe={(recipeId) => {
                  setActiveTab('recipes');
                  setSelectedRecipeId(recipeId);
                }}
                onResetAiDefault={() => {
                  updateAiConfig(createDefaultAiConfig());
                  showToast('已恢复默认服务');
                }}
                onOpenGuide={() => setGuideOpen(true)}
              />
            )}

            {activeTab === 'oven' && (
              <OvenProfileView
                oven={persisted.oven}
                aiConfig={persisted.aiConfig}
                fullState={persisted}
                storageBackend={storageBackend}
                autoOpenAiSheet={autoOpenAiSettings}
                onConsumedAutoOpenAi={() => setAutoOpenAiSettings(false)}
                onUpdateOven={updateOven}
                onUpdateAiConfig={updateAiConfig}
                onImportState={importState}
                onOpenGuide={() => setGuideOpen(true)}
                onToast={showToast}
              />
            )}

            {/* 底部固定 5 Tab 导航 */}
            {!selectedTweakRecipeId && (
              <nav className="fixed bottom-0 inset-x-0 z-20 flex justify-center pointer-events-none">
                <div className="w-full max-w-[480px] min-h-[66px] px-1 pt-1 pb-safe bg-white/95 backdrop-blur border-t border-bake-border grid grid-cols-5 items-center pointer-events-auto">
                  {[
                    { key: 'recipes' as const, label: '配方', Icon: BookOpen },
                    { key: 'pairing' as const, label: '搭一搭', Icon: UtensilsCrossed },
                    { key: 'records' as const, label: '记录', Icon: BookMarked },
                    { key: 'rag' as const, label: '智库', Icon: Sparkles },
                    { key: 'oven' as const, label: '烤箱', Icon: Flame }
                  ].map(({ key, label, Icon }) => {
                    const active = activeTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveTab(key)}
                        className={`min-h-12 flex flex-col items-center justify-center gap-1 py-1 cursor-pointer ${
                          active ? 'text-bake-primary-deep' : 'text-[#6E5E52]'
                        }`}
                      >
                        <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 2} />
                        <span className={`text-xs ${active ? 'font-extrabold' : 'font-medium'}`}>
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </nav>
            )}
          </>
        )}

        {/* 首次启动 2 屏行动引导 */}
        <OnboardingModal
          open={!persisted.onboardingDone}
          onFinish={(choice: OnboardingChoice) => {
            setPersisted((prev) => ({ ...prev, onboardingDone: true }));
            if (choice === 'beginner') {
              setSelectedRecipeId(null);
              setSelectedTweakRecipeId(null);
              setActiveTab('recipes');
              setRecipeFilterPreset('easy');
            }
          }}
        />

        {/* 独立功能使用指南 */}
        <GuideSheet
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          onQuickAction={(action: GuideQuickAction) => {
            setSelectedRecipeId(null);
            setSelectedTweakRecipeId(null);
            if (action === 'ai') {
              setActiveTab('recipes');
              setAiCreatorOpen(true);
            } else if (action === 'works' || action === 'tweaks') {
              setRecordsSubTab(action);
              setActiveTab('records');
            } else {
              setActiveTab(action);
            }
          }}
        />

        {/* 主厨暖暖建教程 / 灵感对话抽屉 */}
        <AiRecipeCreatorSheet
          open={aiCreatorOpen}
          initialPrompt={aiInitialPrompt}
          aiConfig={serviceConfig}
          existingRecipes={allRecipes}
          onClose={() => {
            setAiCreatorOpen(false);
            setAiInitialPrompt('');
          }}
          onResetAiDefault={() => {
            updateAiConfig(createDefaultAiConfig());
            showToast('已恢复默认服务');
          }}
          onOpenExistingRecipe={(recipeId) => {
            setActiveTab('recipes');
            setSelectedRecipeId(recipeId);
          }}
          onSaveRecipe={addCustomRecipe}
        />
      </div>
    </div>
  );
};

export default App;
