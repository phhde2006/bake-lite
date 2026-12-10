import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, BookOpen, Flame, Sparkles, UtensilsCrossed } from 'lucide-react';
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
import { createDefaultAiConfig, createInitialState } from './utils/storage';
import { hydrateAppState, persistAppState, type StorageBackend } from './utils/idbStorage';
import {
  playKitchenAlarmSound,
  primeKitchenAudio,
  setNativeCanHandleBack,
  speakKitchenFeedback,
  stopKitchenAlarmSound
} from './utils/kitchenDevice';
import { logger } from './utils/logger';
import { RecipeListView } from './components/RecipeListView';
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
  const [recipeFilterPreset, setRecipeFilterPreset] = useState<RecipeFilterKey | null>(null);
  const [openSheetCount, setOpenSheetCount] = useState<number>(() => getActiveBottomSheetCount());

  const [timerState, setTimerState] = useState<{ timers: ActiveTimer[]; alarms: ActiveTimer[] }>({ timers: [], alarms: [] });
  const { timers, alarms } = timerState;
  const alarmTimer = alarms[0] ?? null;
  const announcedAlarm = useRef<ActiveTimer | null>(null);
  const setTimers = useCallback((update: (timers: ActiveTimer[]) => ActiveTimer[]) => {
    setTimerState(prev => ({ ...prev, timers: update(prev.timers) }));
  }, []);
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
      if (!result.ok) showToast(result.error);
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

  // 倒计时与到期队列一起提交；响铃只消费已提交的队首事件。
  useEffect(() => {
    const id = window.setInterval(() => {
      setTimerState(prev => {
        if (!prev.timers.some(t => t.running && t.remaining > 0)) return prev;
        const finished: ActiveTimer[] = [];
        const timers = prev.timers.map(t => {
          if (!t.running || t.remaining <= 0) return t;
          const remaining = Math.max(0, t.remaining - 1);
          const next = { ...t, remaining, running: remaining > 0 };
          if (remaining === 0) finished.push(next);
          return next;
        });
        return { timers, alarms: finished.length ? [...prev.alarms, ...finished] : prev.alarms };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!alarmTimer || announcedAlarm.current === alarmTimer) return;
    announcedAlarm.current = alarmTimer;
    playKitchenAlarmSound(alarmTimer.label);
    speakKitchenFeedback(`${alarmTimer.label}时间到`);
    logger.info('Timer', `计时器到期：${alarmTimer.label}`);
  }, [alarmTimer]);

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
        customRecipes: [recipe, ...prev.customRecipes]
      }));
      setActiveTab('recipes');
      setSelectedRecipeId(recipe.id);
      showToast(`已保存「${recipe.name}」到本地配方库`);
    },
    [showToast]
  );

  const deleteCustomRecipe = useCallback(
    (recipeId: string) => {
      setPersisted((prev) => ({
        ...prev,
        customRecipes: prev.customRecipes.filter((r) => r.id !== recipeId)
      }));
      setSelectedRecipeId(null);
      showToast('已删除该 AI 配方');
    },
    [showToast]
  );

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
      showToast(`已上传成品「${work.title}」到成品区`);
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
    }) => {
      setPersisted((prev) => {
        const existing = prev.tweaks[payload.recipeId];
        const nextRunNo = (existing?.logs.length ?? 0) + 1;
        const newLog: TweakLog = {
          id: `log_${Date.now()}`,
          date: formatShortDate(),
          runNo: nextRunNo,
          statusTag: payload.statusTag,
          isPerfect: payload.statusTag === '完美定版',
          moldId: payload.moldId,
          sugarDelta: payload.sugarDelta,
          actualTemp: payload.actualTemp,
          actualMins: payload.actualMins,
          note: payload.note
        };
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

  const startCooking = useCallback(
    (recipeId: string, moldId: MoldId, useMyTweak: boolean, checkedIds: string[] = []) => {
      const session: CookingSession = {
        recipeId,
        moldId,
        useMyTweak,
        stepIdx: 0,
        checkedIngredientIds: checkedIds,
        suspended: false,
        startedAt: new Date().toISOString()
      };
      setPersisted((prev) => ({ ...prev, session }));
      setSelectedRecipeId(null);
    },
    []
  );

  const updateSession = useCallback((patch: Partial<CookingSession>) => {
    setPersisted((prev) => {
      if (!prev.session) return prev;
      return { ...prev, session: { ...prev.session, ...patch } };
    });
  }, []);

  const handleStartTimer = useCallback((timer: ActiveTimer) => {
    primeKitchenAudio();
    setTimers((prev) => {
      const exists = prev.find((t) => t.id === timer.id);
      if (exists) return prev.map(t => t.id !== timer.id ? t : t.remaining > 0 ? { ...t, running: true } : timer);
      return [...prev, timer];
    });
  }, [setTimers]);

  const handleAdjustTimer = useCallback(
    (id: string, action: 'toggle' | 'add60' | 'fast3' | 'delete') => {
      setTimers((prev) => {
        if (action === 'delete') return prev.filter((t) => t.id !== id);
        return prev.map((t) => {
          if (t.id !== id) return t;
          if (action === 'toggle') return { ...t, running: t.remaining > 0 && !t.running };
          if (action === 'add60') {
            const nextRem = t.remaining + 60;
            return { ...t, remaining: nextRem, total: Math.max(t.total, nextRem) };
          }
          if (action === 'fast3') return { ...t, remaining: 3, running: true };
          return t;
        });
      });
    },
    [setTimers]
  );

  const handleDismissAlarm = useCallback(() => {
    stopKitchenAlarmSound();
    setTimerState(prev => prev.alarms[0] !== alarmTimer ? prev : {
      alarms: prev.alarms.slice(1),
      timers: prev.timers.filter(t => t !== alarmTimer)
    });
  }, [alarmTimer]);

  const cookingRecipe = activeSession
    ? getRecipeById(activeSession.recipeId, persisted.customRecipes)
    : undefined;
  const detailRecipe = selectedRecipeId
    ? getRecipeById(selectedRecipeId, persisted.customRecipes)
    : undefined;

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
        {alarmTimer && !isCookingFullscreen && (
          <div className="shrink-0 z-40 mx-3 mt-3 p-3.5 rounded-2xl bg-[#2B1F17] text-[#FFF8F0] border-2 border-[#F59E0B] shadow-xl timer-alert-pulse flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#FCD34D]">⏰ 计时器到期</div>
              <div className="text-sm font-extrabold">{alarmTimer.label}</div>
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

        {isCookingFullscreen && activeSession && cookingRecipe ? (
          <CookingModeView
            recipe={cookingRecipe}
            session={activeSession}
            oven={persisted.oven}
            tweakRecord={persisted.tweaks[cookingRecipe.id]}
            timers={timers}
            alarmTimer={alarmTimer}
            onUpdateSession={updateSession}
            onStartTimer={handleStartTimer}
            onAdjustTimer={handleAdjustTimer}
            onFreezeAllTimers={() => setTimers((prev) => prev.map(t => t.running ? { ...t, running: false } : t))}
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
                setTimerState({ timers: [], alarms: [] });
              }
            }}
            onSaveFinishTweak={addTweakLog}
            onSaveFinishWork={addBakeWork}
            onToast={showToast}
          />
        ) : detailRecipe ? (
          <RecipeDetailView
            recipe={detailRecipe}
            oven={persisted.oven}
            aiConfig={persisted.aiConfig}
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
              <RecipeListView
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
                aiConfig={persisted.aiConfig}
                existingRecipes={allRecipes}
                onSaveRecipe={(recipe) => {
                  setPersisted((prev) => ({
                    ...prev,
                    customRecipes: [recipe, ...prev.customRecipes]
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
                onSyncOvenOffset={(newOffset) => {
                  updateOven({ offsetC: newOffset, calibrated: true, autoCalibrate: true });
                  showToast(`已同步烤箱偏高 ${newOffset}℃`);
                }}
                onCookWithTweak={(recipeId, moldId) => startCooking(recipeId, moldId, true, [])}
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
                aiConfig={persisted.aiConfig}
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
                onImportState={(nextState) => setPersisted(nextState)}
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
          aiConfig={persisted.aiConfig}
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
