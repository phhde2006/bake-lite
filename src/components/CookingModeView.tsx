import { FinishDetails, applyMeasurements } from './FinishDetails';
import { RecipeNotice } from './RecipeNotice';
import { TimerReminders } from './TimerReminders';
import { MealPlanner, type PlanProps } from './MealPlanner';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Flame,
  Lock,
  Mic,
  MicOff,
  Pause,
  Timer,
  Unlock
} from 'lucide-react';
import type {
  ActiveTimer,
  BakeWork,
  FormulaSnapshot,
  CookingSession,
  MoldId,
  OvenProfile,
  Recipe,
  RecipeTweakRecord,
  TermKey,
  TweakStatusTag
} from '../types/baking';
import { BAKING_TERMS } from '../data/terms';
import {
  SERVING_IDS,
  isPortionRecipe, sugarAtScale,
  formatMMSS,
  getMoldOption,
  isCulinaryRecipe,
  hasBakeSettings, scaleIngredient
} from '../utils/bakingMath';
import { presetText } from '../utils/timers';
import { groupIngredients, hasWrittenAmount, ingredientUseSteps } from '../utils/recipeModel';
import { createFormula, formulaForCooking } from '../utils/formula';
import { compressImageFileToDataUrl, formatTodayYMD } from '../utils/imageUtils';
import {
  createVoiceListener,
  primeKitchenAudio,
  releaseScreenWakeLock,
  requestScreenWakeLock,
  setNativeCookingMode,
  speakKitchenFeedback,
  type VoiceCommandAction
} from '../utils/kitchenDevice';
import { logger } from '../utils/logger';
import { BottomSheet } from './BottomSheet';
import { StateIllustrationSvg } from './RecipeIllustration';

interface CookingModeViewProps extends PlanProps {
  recipe: Recipe;
  session: CookingSession;
  oven: OvenProfile;
  tweakRecord?: RecipeTweakRecord;
  timers: ActiveTimer[];
  alarmTimer: ActiveTimer | null;
  alarmCount: number;
  onUpdateSession: (patch: Partial<CookingSession>) => void;
  onStartTimer: (timer: ActiveTimer) => void;
  onAdjustTimer: (id: string, action: 'toggle' | 'add60' | 'fast3' | 'delete') => void;
  onFreezeAllTimers: () => void;
  onDismissAlarm: () => void;
  onSuspendKeepTimers: () => void;
  onExitSession: (clearSession: boolean) => void;
  onSaveFinishTweak: (payload: {
    recipeId: string;
    statusTag: TweakStatusTag;
    moldId: MoldId;
    snapshot?: FormulaSnapshot;
    workId?: string;
    sugarDelta: number;
    actualTemp?: number;
    actualMins?: number;
    note: string;
    setAsDefault: boolean;
  }) => void;
  onSaveFinishWork: (work: BakeWork) => void;
  onToast: (msg: string) => void;
}

type SheetState =
  | null
  | { type: 'status' }
  | { type: 'ingredients' }
  | { type: 'term'; termKey: TermKey }
  | { type: 'timer'; timerId: string }
  | { type: 'pause' }
  | { type: 'finish' };

export const CookingModeView: React.FC<CookingModeViewProps> = ({
  recipe,
  session,
  oven,
  tweakRecord,
  timers,
  alarmTimer,
  alarmCount,
  onUpdateSession,
  onStartTimer,
  onAdjustTimer,
  onFreezeAllTimers,
  onDismissAlarm,
  onSuspendKeepTimers,
  onExitSession,
  onSaveFinishTweak,
  onSaveFinishWork, plan, onPlan,
  onToast
}) => {
  const [sheet, setSheet] = useState<SheetState>(null);
  const [screenLocked, setScreenLocked] = useState(false);
  const [unlockProgress, setUnlockProgress] = useState(0);
  const [wakeActive, setWakeActive] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceNote, setVoiceNote] = useState('点击开启语音口令：“下一步 / 计时 / 看状态”');

  // 制作完成快捷微调 + 跟做成品照表单
  const [finishTag, setFinishTag] = useState<TweakStatusTag>('完美定版');
  const [finishSugarDelta, setFinishSugarDelta] = useState(0);
  const [finishTemp, setFinishTemp] = useState<number>(recipe.baseTemp ?? 150);
  const [finishMins, setFinishMins] = useState<number>(recipe.baseBakeMinutes ?? 30);
  const [measurements, setMeasurements] = useState<Record<string, string>>({});
  const [finishNote, setFinishNote] = useState('');
  const [finishPhotoUrl, setFinishPhotoUrl] = useState('');
  const [finishPhotoBusy, setFinishPhotoBusy] = useState(false);

  const cooldownRef = useRef(false);
  const unlockIntervalRef = useRef<number | null>(null);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const finishPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const activeTweakLog = session.useMyTweak && tweakRecord
    ? tweakRecord.logs.find(l => l.id === (session.sourceLogId ?? tweakRecord.activeLogId)) ?? null
    : null;
  const isCulinary = isCulinaryRecipe(recipe);
  const recordHeat = hasBakeSettings(recipe);
  const portion = isPortionRecipe(recipe);
  const currentStep = recipe.steps[session.stepIdx] ?? recipe.steps[0];
  const currentFormula = useMemo(() => createFormula(recipe, session.moldId, oven, activeTweakLog),
    [session.moldId, oven, recipe, activeTweakLog]);
  const formula = useMemo(() => session.snapshot
    ? formulaForCooking(recipe, session.snapshot, currentFormula, session.replay || session.useMyTweak)
    : currentFormula, [session.snapshot,session.replay,session.useMyTweak,recipe,currentFormula]);
  const scaleFactor = formula.scale;
  const sugar = isCulinary ? undefined : sugarAtScale(recipe, scaleFactor, activeTweakLog);
  const measured = useMemo(() => applyMeasurements(formula, measurements), [formula, measurements]);
  const stageSeconds = measured?.timers.reduce((v, t) => v + (t.role === 'stage' ? t.seconds : 0), 0) ?? 0;
  const actualMinutes = stageSeconds ? Number((stageSeconds / 60).toFixed(2)) : finishMins;
  const currentMoldLabel = formula.moldName.replace('活底', '');
  const switchableMoldIds = useMemo(
    () =>
      portion
        ? [...SERVING_IDS]
        : Array.from(new Set([...recipe.supportedMoldIds, ...(oven.customMolds ?? []).map((m) => m.id)])),
    [portion, recipe.supportedMoldIds, oven.customMolds]
  );
  const currentTimers = useMemo(() => formula.timers.filter(t => t.step === currentStep.index), [formula, currentStep.index]);
  const addedPreset = session.snapshot && currentTimers.some(t => !session.snapshot?.timers.some(old => old.id === t.id));
  const changedPresets = currentTimers.flatMap(t => {
    const latest = currentFormula.timers.find(p => p.id === t.id);
    return latest && latest.seconds !== t.seconds ? [{ saved:t, latest }] : [];
  });
  const uses = useMemo(() => ingredientUseSteps(recipe), [recipe]);
  const groups = useMemo(() => groupIngredients(recipe, currentStep.index, uses), [recipe, currentStep.index, uses]);
  const hasShared = groups.current.some(i => (uses.get(i.id)?.length ?? 0) > 1);
  const changedAmounts = scaleFactor !== 1 || formula.quantities.some(q =>
    recipe.ingredients.find(i => i.id === q.id)?.amount !== q.amount);

  const handlePickFinishPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFinishPhotoBusy(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 840, 0.78);
      setFinishPhotoUrl(dataUrl);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '照片读取失败');
    } finally {
      setFinishPhotoBusy(false);
    }
  };

  // 初始化完成表单默认值
  useEffect(() => {
    setMeasurements({});
    setFinishSugarDelta(formula.sugarDelta);
    setFinishTemp(formula.temperature ?? recipe.baseTemp ?? 150);
    setFinishMins(formula.minutes ?? recipe.baseBakeMinutes ?? 30);
  }, [recipe.id, session.moldId, formula.sugarDelta, formula.temperature, formula.minutes]);

  // 屏幕常亮 WakeLock 与原生机身音量键翻页生命周期管理
  useEffect(() => {
    let mounted = true;
    setNativeCookingMode(oven.prefs.volumeFlip);
    if (oven.prefs.keepAwake) {
      requestScreenWakeLock().then((ok) => {
        if (mounted) setWakeActive(ok);
      });
    }
    return () => {
      mounted = false;
      setNativeCookingMode(false);
      releaseScreenWakeLock();
    };
  }, [oven.prefs.keepAwake, oven.prefs.volumeFlip]);

  const scaledAllIngredients = useMemo(() => recipe.ingredients.map(ing => {
    const result = scaleIngredient(ing, scaleFactor, activeTweakLog);
    const fixed = formula.quantities.find(q => q.id === ing.id);
    if (!fixed) return result;
    return { ...result, amount: fixed.amount, display: fixed.amount + fixed.unit };
  }), [recipe.ingredients, scaleFactor, activeTweakLog, formula]);

  const stepIngredients = useMemo(
    () =>
      currentStep.ingredientIds
        .map((id) => scaledAllIngredients.find((item) => item.ingredient.id === id))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [currentStep.ingredientIds, scaledAllIngredients]
  );

  const tempDiff = formula.temperature && recipe.baseTemp ? formula.temperature - recipe.baseTemp : 0;
  const calibratedStepTemp = !recipe.heatWarning && currentStep.ovenTempBase
    ? Math.max(80, Math.min(250, currentStep.ovenTempBase + tempDiff)) : null;

  const handleStepChange = useCallback(
    (delta: number, source: 'touch' | 'volume' | 'voice' = 'touch') => {
      if (cooldownRef.current) return;
      const nextIdx = session.stepIdx + delta;
      if (nextIdx < 0) {
        onToast('已经是第 1 步啦');
        return;
      }
      if (nextIdx >= recipe.steps.length) {
        setSheet({ type: 'finish' });
        return;
      }

      cooldownRef.current = true;
      window.setTimeout(() => {
        cooldownRef.current = false;
      }, 350);

      onUpdateSession({ stepIdx: nextIdx });
      stageScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

      const target = recipe.steps[nextIdx];
      logger.info('CookingMode', `切步至第 ${target.index} 步「${target.phase}」`, `source=${source}`);
      if (source === 'volume') {
        onToast(`实体键翻页 → 第 ${target.index} 步：${target.phase}`);
      } else if (source === 'voice') {
        onToast(`语音指令 → 第 ${target.index} 步：${target.phase}`);
        speakKitchenFeedback(`第 ${target.index} 步，${target.phase}`);
      }
    },
    [session.stepIdx, recipe.steps, onUpdateSession, onToast]
  );

  const handleStartCurrentStepTimer = useCallback((preset = currentTimers[0]) => {
    if (!preset) { onToast('当前步骤无需计时器'); return; }
    if (timers.some(t => t.id === preset.id)) { onToast('这个计时器已经启动'); return; }
    const useTweakBakeSec = preset.seconds;

    const label =
      preset.theme === 'oven' && calibratedStepTemp
        ? `${preset.label} ${calibratedStepTemp}℃`
        : preset.label;

    onStartTimer({
      id: preset.id,
      label,
      remaining: useTweakBakeSec,
      total: useTweakBakeSec,
      running: true,
      theme: preset.theme
    });
    onToast(`已启动计时器「${label}」`);
  }, [currentTimers, timers, calibratedStepTemp, onStartTimer, onToast]);

  const executeVoiceAction = useCallback(
    (cmd: VoiceCommandAction) => {
      if (cmd === 'next') handleStepChange(1, 'voice');
      else if (cmd === 'prev') handleStepChange(-1, 'voice');
      else if (cmd === 'timer') {
        if (currentTimers.length > 1) onToast('本步有多段计时，请点选要启动的一段');
        else handleStartCurrentStepTimer();
      } else if (cmd === 'pauseTimer' || cmd === 'stopTimer' || cmd === 'resumeTimer') {
        const here = timers.filter(t => currentTimers.some(p => p.id === t.id));
        const target = timers.length === 1 ? timers[0] : here.length === 1 ? here[0] : null;
        if (!target) { onToast(timers.length ? '有多个计时器，请点选要操作的一个' : '没有已启动的计时器'); return; }
        if (cmd === 'stopTimer') onAdjustTimer(target.id, 'delete');
        else if (target.running === (cmd === 'pauseTimer')) onAdjustTimer(target.id, 'toggle');
      } else if (cmd === 'status') {
        const key = currentStep.visual.termKey;
        setSheet(key ? { type: 'term', termKey: key } : { type: 'status' });
      } else if (cmd === 'ingredients') {
        setSheet({ type: 'ingredients' });
        onToast('语音指令 → 打开配料总表');
      } else if (cmd === 'dismiss') {
        if (alarmTimer) onDismissAlarm();
        else setSheet(null);
      }
    },
    [onAdjustTimer, timers, currentTimers, handleStepChange, handleStartCurrentStepTimer, currentStep, alarmTimer, onDismissAlarm, onToast]
  );

  // 语音识别控制器
  const voiceCtrlRef = useRef<ReturnType<typeof createVoiceListener> | null>(null);
  const commandRef = useRef(executeVoiceAction);
  React.useLayoutEffect(() => { commandRef.current = executeVoiceAction; }, [executeVoiceAction]);
  useEffect(() => {
    if (!oven.prefs.voiceReady) voiceCtrlRef.current?.stop();
  }, [oven.prefs.voiceReady]);
  useEffect(() => {
    return () => {
      voiceCtrlRef.current?.stop();
    };
  }, []);

  const toggleVoice = () => {
    if (!oven.prefs.voiceReady) return;
    if (voiceActive) {
      voiceCtrlRef.current?.stop();
      setVoiceActive(false);
      setVoiceNote('已暂停语音监听（点击可随时开启）');
      return;
    }
    const ctrl = createVoiceListener(
      (cmd) => commandRef.current(cmd),
      (active, note) => {
        setVoiceActive(active);
        if (note) setVoiceNote(note);
      }
    );
    voiceCtrlRef.current = ctrl;
    ctrl.start();
  };

  // 键盘 / 蓝牙外设 / 音量键翻页监听（同时防误退出）
  useEffect(() => {
    if (!oven.prefs.volumeFlip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'AudioVolumeDown' || e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        if (sheet) {
          setSheet(null);
          return;
        }
        handleStepChange(1, 'volume');
      } else if (e.key === 'AudioVolumeUp' || e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (sheet) {
          setSheet(null);
          return;
        }
        handleStepChange(-1, 'volume');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [oven.prefs.volumeFlip, handleStepChange, sheet]);

  // 水滴防误触锁长按 1 秒解锁
  const startUnlockHold = () => {
    const start = Date.now();
    if (unlockIntervalRef.current) window.clearInterval(unlockIntervalRef.current);
    unlockIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, (elapsed / 900) * 100);
      setUnlockProgress(pct);
      if (pct >= 100) {
        if (unlockIntervalRef.current) window.clearInterval(unlockIntervalRef.current);
        setUnlockProgress(0);
        setScreenLocked(false);
        onToast('防误触锁已解除');
      }
    }, 30);
  };

  const cancelUnlockHold = () => {
    if (unlockIntervalRef.current) {
      window.clearInterval(unlockIntervalRef.current);
      unlockIntervalRef.current = null;
    }
    setUnlockProgress(0);
  };

  const toggleIngredientCheck = (id: string) => {
    const exists = session.checkedIngredientIds.includes(id);
    const next = exists
      ? session.checkedIngredientIds.filter((x) => x !== id)
      : [...session.checkedIngredientIds, id];
    onUpdateSession({ checkedIngredientIds: next });
  };

  // 渲染步骤正文中的高亮术语胶囊
  const renderInstructionWithTerm = () => {
    if (!currentStep.termInline) {
      return currentStep.instruction;
    }
    const token = `「${currentStep.termInline.text}」`;
    const parts = currentStep.instruction.split(token);
    if (parts.length < 2) return currentStep.instruction;
    return (
      <>
        {parts[0]}
        <button
          type="button"
          onClick={() => setSheet({ type: 'term', termKey: currentStep.termInline!.key })}
          className="inline px-1.5 py-0.5 mx-0.5 rounded-lg bg-[#FDF0E5] text-[#9E4615] font-extrabold underline decoration-dashed underline-offset-4 cursor-pointer active:scale-95 align-baseline"
        >
          <span>{currentStep.termInline.text}</span>
          <span className="text-xs no-underline ml-0.5">ⓘ</span>
        </button>
        {parts.slice(1).join(token)}
      </>
    );
  };

  const showTopHotHint =
    !recipe.heatWarning &&
    recipe.heatSource !== 'airFryer' &&
    oven.traits.includes('top_hot') &&
    Boolean(currentStep.ovenTempBase) &&
    currentStep.phase.includes('烤');


  return (
    <div className="fixed inset-0 z-30 flex justify-center bg-[#FBF6EE]">
      <div className="w-full max-w-[480px] h-full flex flex-col relative bg-[#FBF6EE] text-[#2B1F17] overflow-hidden">
        {/* ==================== 区段 1：顶栏安全控制区 ==================== */}
        <header className="px-2 min-[390px]:px-4 py-2 border-b border-[#E8DDD0] shrink-0 bg-[#FBF6EE]">
          <div className="flex items-center justify-between gap-1 min-[390px]:gap-2">
            <button
              type="button"
              onClick={() => setSheet({ type: 'pause' })}
              className="min-h-11 min-w-11 px-1 min-[390px]:px-3 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold flex justify-center items-center gap-1 cursor-pointer active:scale-95 shrink-0"
            >
              <Pause className="hidden min-[390px]:block w-3.5 h-3.5" />
              <span>暂停</span>
            </button>

            <div className="text-center min-w-0 flex-1">
              <div className="text-xs font-extrabold truncate">
              {session.replay ? '复刻 · ' : ''}{recipe.name} · {currentMoldLabel}
              </div>
              <div className="text-xs text-[#6E5E52] tabular-nums flex items-center justify-center gap-1.5">
                <span className="truncate">
                  步骤 <strong className="text-bake-primary-deep">{currentStep.index} / {recipe.steps.length}</strong> · {currentStep.phase}
                </span>
                {wakeActive && (
                  <span className="shrink-0 whitespace-nowrap hidden min-[390px]:inline px-1.5 py-0.2 rounded bg-[#E7F4ED] text-[#2D7452] font-bold">常亮</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSheet({ type: 'ingredients' })}
                className="min-h-11 min-w-11 px-1 min-[390px]:px-3 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold flex justify-center items-center gap-1 cursor-pointer active:scale-95"
              >
                <ClipboardList className="hidden min-[390px]:block w-3.5 h-3.5" />
                <span>总表</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextLocked = !screenLocked;
                  if (nextLocked) setSheet(null);
                  setScreenLocked(nextLocked);
                  onToast(nextLocked ? '防误触锁已开启（音量键/语音仍可用）' : '已解除防误触锁');
                }}
                aria-label="切换防误触锁"
                className={`min-h-11 min-w-11 rounded-xl border flex items-center justify-center cursor-pointer active:scale-95 ${
                  screenLocked
                    ? 'bg-[#2B1F17] border-[#2B1F17] text-[#FFF8F0]'
                    : 'bg-white border-[#E8DDD0] text-[#6E5E52]'
                }`}
              >
                {screenLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="mt-2 h-1.5 w-full rounded-full bg-[#F3EAE0] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#C45D22] transition-all duration-300"
              style={{ width: `${(currentStep.index / recipe.steps.length) * 100}%` }}
            />
          </div>
        </header>

        {/* ==================== 计时器到期强提醒浮层 ==================== */}
        {alarmTimer && (
          <div className="mx-3 mt-2 p-3.5 rounded-2xl bg-[#2B1F17] text-[#FFF8F0] border-2 border-[#F59E0B] shadow-xl timer-alert-pulse shrink-0 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#FCD34D]">⏰ 计时器时间到{alarmCount > 1 && ' · 共 ' + alarmCount + ' 项'}</div>
              <div className="text-base font-extrabold mt-0.5 line-clamp-2 break-all">{alarmTimer.label}</div>
            </div>
            <button
              type="button"
              onClick={onDismissAlarm}
              className="min-h-11 px-4 py-2.5 rounded-xl bg-[#9E4615] text-white text-xs font-extrabold cursor-pointer shrink-0"
            >
              知道了
            </button>
          </div>
        )}

        {/* ==================== 区段 2：双/多计时器并行托盘区 ==================== */}
        {timers.length > 0 && (
          <div role="region" aria-label="计时器列表" className="px-3 pt-2 pb-1 shrink-0 max-h-[23vh] supports-[height:100dvh]:max-h-[23dvh] overflow-y-auto overscroll-contain">
            <div className={`grid gap-2 ${timers.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {timers.map((t) => {
                const isOven = t.theme === 'oven';
                const pct = t.total > 0 ? Math.max(0, Math.min(100, (t.remaining / t.total) * 100)) : 0;
                const urgent = t.remaining <= 30 && t.remaining > 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSheet({ type: 'timer', timerId: t.id })}
                    className={`text-left min-w-0 px-2 py-2 rounded-2xl border cursor-pointer active:scale-95 transition-transform ${
                      urgent ? 'timer-alert-pulse' : ''
                    } ${
                      isOven
                        ? 'bg-[#FDF0E5] border-[#F2C9A8] text-[#9E4615]'
                        : 'bg-[#E7F4ED] border-[#A8D7BE] text-[#2D7452]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-bold">
                      <span className="truncate">{isOven ? '🔥' : '⏳'} {t.label}</span>
                      {!t.running && <span className="opacity-75 shrink-0">{t.remaining ? '已停' : '到期'}</span>}
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between mt-0.5">
                      <span className="text-lg min-[390px]:text-xl font-black tabular-nums leading-tight break-all">
                        {formatMMSS(t.remaining)}
                      </span>
                      <span className="text-xs opacity-75">调节 ›</span>
                    </div>
                    <div className="mt-1 h-1 w-full rounded-full bg-black/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isOven ? 'bg-[#C45D22]' : 'bg-[#2D7452]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== 区段 3：核心步骤主舞台 ==================== */}
        <main ref={stageScrollRef} className="flex-1 overflow-y-auto no-scrollbar px-4 py-3 space-y-3">
          <RecipeNotice recipe={recipe} />
          <MealPlanner compact recipe={recipe} formula={formula} plan={plan} onPlan={onPlan}/>
          {/* 防翻车前置警示条 */}
          {currentStep.warn && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-[#FFF4DB] border border-[#F0CE82] text-[#8A4F08] text-xs leading-relaxed flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>防翻车提醒：</strong>
                {currentStep.warn}
              </div>
            </div>
          )}

          {/* 烤箱脾气联动提醒（顶管偏猛易焦） */}
          {showTopHotHint && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#FDF0E5] border border-[#F2C9A8] text-[#9E4615] text-xs font-semibold">
              🔥 你的烤箱顶管偏热，烘烤时请留意表面上色情况，按原方判断是否需要遮挡上火。
            </div>
          )}

          {/* 核心大字操作卡 + 本步配料克数 + 计时快捷入口 */}
          <section className="p-4 rounded-2xl bg-white border border-[#E8DDD0] shadow-xs space-y-3.5">
            {recipe.heatWarning && <strong className="text-sm text-[#91241B]">原步骤仅供核对 · 请勿直接照做</strong>}
            {changedAmounts && hasWrittenAmount(currentStep.instruction) && (
              <p className="text-sm font-bold text-[#854019]">
                正文保留原方用量。本次总量见配料表，分次用量请另行核对。
              </p>
            )}
            <p className="text-[20px] leading-[1.52] font-bold tracking-tight text-[#2B1F17]">
              {renderInstructionWithTerm()}
            </p>

            {/* 烤箱温差自动校准条 */}
            {calibratedStepTemp && currentStep.ovenTempBase && (
              <div className="px-3 py-2 rounded-xl bg-[#FDF0E5] border border-[#F2C9A8] text-[#9E4615] text-xs flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold flex items-center gap-1">
                  <Flame className="w-4 h-4 text-[#C45D22]" />
                  {recipe.heatSource === 'airFryer' ? '空气炸锅' : '烤箱'}建议设定 <strong className="text-base tabular-nums">{calibratedStepTemp}℃</strong>
                </span>
                <span className="opacity-85 tabular-nums">
                  原方 {currentStep.ovenTempBase}℃
                  {calibratedStepTemp !== currentStep.ovenTempBase
                    ? ` · 已校准 ${calibratedStepTemp - currentStep.ovenTempBase > 0 ? '+' : ''}${calibratedStepTemp - currentStep.ovenTempBase}℃`
                    : ''}
                </span>
              </div>
            )}

            {/* 本步配料克重胶囊 */}
            {stepIngredients.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#6E5E52]">
                  <span className="font-bold">
                    本步配料（{currentMoldLabel} · 备齐打勾）
                  </span>
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'ingredients' })}
                    className="min-h-9 px-2.5 rounded-lg bg-bake-primary-soft font-bold text-bake-primary-deep cursor-pointer active:scale-95"
                  >
                    看总表
                  </button>
                </div>
                {hasShared && (
                  <p className="text-xs leading-relaxed text-[#854019]">
                    标有「总量」的配料会在多步出现，请勿重复添加。勾选表示已备齐。
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {stepIngredients.map((item) => {
                    const checked = session.checkedIngredientIds.includes(item.ingredient.id);
                    return (
                      <button
                        key={item.ingredient.id}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => toggleIngredientCheck(item.ingredient.id)}
                        className={`min-h-11 max-w-full px-3.5 py-2 rounded-xl border text-sm font-bold flex flex-wrap items-center gap-1.5 [overflow-wrap:anywhere] cursor-pointer active:scale-95 transition-all ${
                          checked
                            ? 'bg-[#E7F4ED] border-[#A8D7BE] text-[#2D7452]'
                            : 'bg-[#FBF6EE] border-[#E8DDD0] text-[#2B1F17]'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center text-xs ${
                            checked ? 'bg-[#2D7452] text-white' : 'border border-[#C9BBAE]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className={checked ? 'line-through opacity-75' : ''}>
                          {item.ingredient.name}
                        </span>
                        <span className="font-extrabold tabular-nums">
                          {(uses.get(item.ingredient.id)?.length ?? 0) > 1 && '总量'}{item.display}
                        </span>
                        {item.tweakDeltaLabel && (
                          <span className="text-xs px-1.5 py-0.2 rounded bg-[#FDF0E5] text-[#9E4615]">
                            {item.tweakDeltaLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 步骤内嵌快捷计时按钮 */}
            {addedPreset && <p className="text-xs leading-relaxed text-[#854019]">
              本步有新增计时可选，已经启动的倒计时保持不变。
            </p>}
            {changedPresets.map(({saved,latest}) => (
              <p key={saved.id} className="text-xs leading-relaxed text-[#854019]">
                「{saved.label}」沿用记录的 {presetText(saved.seconds)}，当前配方建议 {presetText(latest.seconds)}。启动前请核对。
              </p>
            ))}
          {currentTimers.map(preset => {
            const existingStepTimer = timers.find(t => t.id === preset.id);
            return existingStepTimer ? (
                <button key={preset.id}
                  type="button"
                  onClick={() => setSheet({ type: 'timer', timerId: existingStepTimer.id })}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#E7F4ED] border border-[#A8D7BE] text-[#2D7452] text-xs font-extrabold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex min-w-0 break-all items-center gap-1.5">
                    <Timer className="w-4 h-4" />
                    「{existingStepTimer.label}」{existingStepTimer.remaining === 0 ? '已到期' : existingStepTimer.running ? '计时中' : '已暂停'}
                  </span>
                  <span className="tabular-nums text-sm shrink-0">{formatMMSS(existingStepTimer.remaining)} ›</span>
                </button>
              ) : (
                <button key={preset.id}
                  type="button"
                onClick={() => handleStartCurrentStepTimer(preset)}
                  className="w-full py-3 px-3.5 rounded-xl bg-[#FDF0E5] border-2 border-dashed border-[#C45D22] text-[#9E4615] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Timer className="w-4 h-4" />
                  <span>
                  一键启动「{preset.label}（{presetText(preset.seconds)}）」
                  </span>
                </button>
            );
          })}
          </section>

          {/* 状态参考图卡片（家常料理无烘焙术语时展示清爽大字火候/熟度判断卡，不强塞切拌面糊图） */}
          {(isCulinary || currentStep.visual.illustrationKey === 'text') && !currentStep.visual.termKey ? (
            <section className="p-4 rounded-2xl bg-[#E7F4ED] border border-[#A8D7BE] space-y-1">
              <div className="text-xs font-extrabold text-[#2D7452]">👁️ 完成判断标准</div>
              <p className="text-[15px] font-bold text-[#2B1F17] leading-relaxed">
                {currentStep.visual.cue}
              </p>
            </section>
          ) : (
            <section
              onClick={() => {
                if (currentStep.visual.termKey) {
                  setSheet({ type: 'term', termKey: currentStep.visual.termKey });
                } else {
                setSheet({ type: 'status' });
                }
              }}
              className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2 cursor-pointer active:scale-[0.99] transition-transform"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold">👁️ {currentStep.visual.label}</span>
                {currentStep.visual.termKey && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FDF0E5] text-[#9E4615] text-xs font-bold">
                    三态对比 ›
                  </span>
                )}
              </div>
              <StateIllustrationSvg svgKey={currentStep.visual.illustrationKey} className="w-full" />
              <p className="text-sm font-semibold text-[#2D7452] leading-relaxed">
                判断标准：{currentStep.visual.cue}
              </p>
            </section>
          )}
        </main>

        {/* ==================== 区段 4：免手语音 & 音量键状态条 ==================== */}
        <div className="px-4 shrink-0 bg-[#F3EAE0] border-t border-[#E8DDD0] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!oven.prefs.voiceReady}
            onClick={toggleVoice}
            className="min-h-11 flex-1 flex items-center gap-2 text-xs font-semibold min-w-0 cursor-pointer text-left"
          >
            {voiceActive ? (
              <span className="flex items-center gap-[2px] h-4 px-1.5 rounded-full bg-[#E7F4ED] text-[#2D7452] shrink-0">
                <Mic className="w-3 h-3 mr-0.5" />
                <span className="voice-bar w-[2px] h-2.5 rounded-full bg-current" />
                <span className="voice-bar w-[2px] h-3 rounded-full bg-current" />
                <span className="voice-bar w-[2px] h-2 rounded-full bg-current" />
              </span>
            ) : (
              <span className="p-1 rounded-full bg-white text-[#6E5E52] border border-[#E8DDD0] shrink-0">
                <MicOff className="w-3.5 h-3.5" />
              </span>
            )}
            <span className="truncate text-[#2B1F17]">{oven.prefs.voiceReady ? voiceNote : '免手语音已关闭，可在偏好中开启'}</span>
          </button>
          <span className="text-xs text-[#6E5E52] shrink-0">支持音量键翻页</span>
        </div>

        {/* ==================== 区段 5：底部非对称超大触控操作区 ==================== */}
        <footer className="px-4 pt-2.5 pb-safe shrink-0 bg-white border-t border-[#E8DDD0]">
          {!screenLocked ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleStepChange(-1, 'touch')}
                disabled={session.stepIdx === 0}
                className="w-[32%] h-[60px] rounded-2xl bg-[#FBF6EE] border-2 border-[#E8DDD0] text-sm font-extrabold text-[#2B1F17] flex items-center justify-center gap-1 cursor-pointer active:scale-95 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>上一步</span>
              </button>
              <button
                type="button"
                onClick={() => handleStepChange(1, 'touch')}
                className="flex-1 h-[60px] rounded-2xl bg-[#9E4615] text-white text-base font-extrabold flex items-center justify-center gap-1.5 shadow-md cursor-pointer active:scale-95"
              >
                <span>
                  {session.stepIdx === recipe.steps.length - 1
                    ? isCulinary
                      ? '完成出锅 · 记心得'
                      : '完成制作 · 记微调'
                    : '下一步'}
                </span>
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onMouseDown={startUnlockHold}
              onMouseUp={cancelUnlockHold}
              onMouseLeave={cancelUnlockHold}
              onTouchStart={startUnlockHold}
              onTouchEnd={cancelUnlockHold}
              className="relative w-full h-[60px] rounded-2xl bg-[#2B1F17] text-[#FFF8F0] overflow-hidden font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <div
                className="absolute inset-y-0 left-0 bg-[#C45D22] transition-none"
                style={{ width: `${unlockProgress}%` }}
              />
              <span className="relative z-10 flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                <span>防误触水滴锁已开 · 长按 1 秒解锁（音量键/语音仍可用）</span>
              </span>
            </button>
          )}
        </footer>

        {/* 防误触水滴锁半透明遮罩 */}
        {screenLocked && (
          <div
            onClick={() => onToast('防误触已锁：请长按底部解锁，或按音量键/喊语音口令')}
            className="absolute inset-x-0 top-0 bottom-[88px] z-20 bg-black/10 flex items-start justify-center pt-14 cursor-not-allowed"
          >
            <span className="px-3.5 py-1.5 rounded-full bg-[#2B1F17]/90 text-[#FFF8F0] text-xs font-bold shadow">
              💧 防油污误触锁开启中 · 触屏已忽略
            </span>
          </div>
        )}

        {/* ==================== 抽屉 1：中途回看配料总表 ==================== */}
        <BottomSheet
          open={sheet?.type === 'ingredients'}
          title="配料总表（不中断当前步骤）"
          subtitle={portion ? '可随时核对用量或临时切换份量' : '可随时核对全部克重或临时切换模具'}
          onClose={() => setSheet(null)}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-[#E8DDD0]">
              <span className="text-xs font-bold">{portion ? '临时切换份量：' : '临时切换模具：'}</span>
              <div className="flex flex-wrap gap-1.5">
                {switchableMoldIds.map((mid) => {
                  const mOpt = getMoldOption(mid, oven.customMolds);
                  return (
                    <button
                      key={mid}
                      type="button"
                      onClick={() => {
                      if (mid === session.moldId) return;
                      if (session.replay && !window.confirm('切换后会按新模具换算并退出复刻，原记录保留。继续吗？')) return;
                      onUpdateSession({ moldId: mid, snapshot: createFormula(recipe, mid, oven, activeTweakLog), replay: false, checkedIngredientIds: [] });
                      onToast('已换算为 ' + mOpt.name + '，请重新核对配料');
                      }}
                      className={`min-h-9 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        session.moldId === mid
                          ? 'bg-[#9E4615] text-white'
                          : 'bg-[#F3EAE0] text-[#2B1F17]'
                      }`}
                    >
                      {mOpt.name.replace('活底', '')}
                    </button>
                  );
                })}
              </div>
            </div>

            {[
              {
                title: `当前第 ${currentStep.index} 步需要`,
              items: scaledAllIngredients.filter(x => groups.current.includes(x.ingredient)),
                highlight: true
              },
              {
                title: '后续步骤待用',
              items: scaledAllIngredients.filter(x => groups.future.includes(x.ingredient)),
                highlight: false
              },
              {
                title: '前面步骤已用',
              items: scaledAllIngredients.filter(x => groups.past.includes(x.ingredient)),
              highlight: false
            },
            {
              title: '步骤未指明，请核对',
              items: scaledAllIngredients.filter(x => groups.unspecified.includes(x.ingredient)),
                highlight: false
              }
            ]
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <div key={group.title} className="space-y-1.5">
                  <div
                    className={`text-xs font-bold px-1 ${
                      group.highlight ? 'text-[#9E4615]' : 'text-[#6E5E52]'
                    }`}
                  >
                    {group.title}
                  </div>
                  <div
                    className={`rounded-2xl bg-white border divide-y divide-[#F0E7DB] overflow-hidden ${
                      group.highlight ? 'border-[#F2C9A8]' : 'border-[#E8DDD0]'
                    }`}
                  >
                    {group.items.map((item) => {
                      const checked = session.checkedIngredientIds.includes(item.ingredient.id);
                      const indices = uses.get(item.ingredient.id) ?? [];
                      return (
                        <button
                          key={item.ingredient.id}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleIngredientCheck(item.ingredient.id)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-left [overflow-wrap:anywhere] cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                                checked ? 'bg-[#2D7452] text-white' : 'border border-[#C9BBAE]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="min-w-0">
                              <span className={`font-bold ${checked ? 'line-through opacity-50' : ''}`}>
                                {item.ingredient.name}
                              </span>
                              {indices.length > 1 && <span className="block text-[#854019]">第 {indices.join('、')} 步</span>}
                              {item.hint && <span className="block text-[#6E5E52]">{item.hint}</span>}
                            </span>
                          </div>
                          <span className="font-extrabold text-sm tabular-nums shrink-0 max-w-[45%]">
                            {indices.length > 1 && '总量'}{item.display}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        </BottomSheet>

      <BottomSheet open={sheet?.type === 'status'} title={'本步状态 · ' + currentStep.phase} onClose={() => setSheet(null)}>
        <div className="px-5 pb-6 leading-7">
          <StateIllustrationSvg svgKey={currentStep.visual.illustrationKey} />
          <p>{currentStep.visual.cue || currentStep.instruction}</p>
        </div>
      </BottomSheet>
        {/* ==================== 抽屉 2：术语三态对比图鉴 ==================== */}
        <BottomSheet
          open={sheet?.type === 'term'}
          title={sheet?.type === 'term' ? `状态参考 · ${BAKING_TERMS[sheet.termKey].title}` : ''}
          subtitle={sheet?.type === 'term' ? BAKING_TERMS[sheet.termKey].subtitle : ''}
          closeLabel="明白了"
          onClose={() => setSheet(null)}
        >
          {sheet?.type === 'term' && (
            <div className="space-y-3">
              {BAKING_TERMS[sheet.termKey].states.map((st) => {
                const badgeCls =
                  st.tone === 'good'
                    ? 'bg-[#E7F4ED] text-[#2D7452]'
                    : st.tone === 'danger'
                      ? 'bg-[#FDECEC] text-[#B83227]'
                      : 'bg-[#FFF4DB] text-[#8A4F08]';
                return (
                  <div key={st.badge} className="p-3 rounded-2xl bg-white border border-[#E8DDD0] space-y-2">
                    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${badgeCls}`}>
                      {st.badge}
                    </span>
                    <StateIllustrationSvg svgKey={st.svgKey} className="w-full" />
                    <p className="text-xs font-semibold leading-relaxed">{st.desc}</p>
                    <p className="text-xs text-[#6E5E52] leading-relaxed">
                      <strong>应对建议：</strong>
                      {st.fix}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </BottomSheet>

        {/* ==================== 抽屉 3：单个计时器精细控制 ==================== */}
        <BottomSheet
          open={sheet?.type === 'timer'}
          title={
            sheet?.type === 'timer'
              ? timers.find((t) => t.id === sheet.timerId)?.label ?? '计时器调节'
              : '计时器调节'
          }
          closeLabel="收起"
          onClose={() => setSheet(null)}
        >
          {sheet?.type === 'timer' && (() => {
            const t = timers.find((x) => x.id === sheet.timerId);
            if (!t) return null;
            return (
              <div className="space-y-4 text-center py-2">
                <div className="text-4xl font-black tabular-nums tracking-tight">
                  {formatMMSS(t.remaining)}
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (t.remaining > 0) onAdjustTimer(t.id, 'toggle');
                      else {
                        onAdjustTimer(t.id, 'delete');
                        setSheet(null);
                      }
                    }}
                    className="py-3 rounded-2xl bg-[#9E4615] text-white text-xs font-extrabold cursor-pointer"
                  >
                    {t.remaining === 0 ? '确认到期' : t.running ? '暂停计时' : '继续计时'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustTimer(t.id, 'add60')}
                    className="py-3 rounded-2xl bg-white border border-[#E8DDD0] text-xs font-extrabold cursor-pointer"
                  >
                    +1 分钟
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      primeKitchenAudio();
                      onAdjustTimer(t.id, 'fast3');
                      setSheet(null);
                      onToast('已快进至 3 秒，即将触发响铃与震动提醒');
                    }}
                    disabled={t.remaining === 0}
                    className="py-3 rounded-2xl bg-[#FFF4DB] border border-[#F0CE82] text-[#8A4F08] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    测 3 秒响动
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onAdjustTimer(t.id, 'delete');
                    setSheet(null);
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#FDECEC] text-[#B83227] text-xs font-bold cursor-pointer"
                >
                  移除此计时器
                </button>
                <TimerReminders />
              </div>
            );
          })()}
        </BottomSheet>

        {/* ==================== 抽屉 4：暂停与挂起异常处理 ==================== */}
        <BottomSheet
          open={sheet?.type === 'pause'}
          title="暂停或挂起当前制作"
          subtitle={`当前有 ${timers.filter((t) => t.running).length} 个计时器正在运行`}
          closeLabel="继续做"
          onClose={() => setSheet(null)}
        >
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setSheet(null);
                onSuspendKeepTimers();
              }}
              className="w-full text-left p-3.5 rounded-2xl bg-white border-2 border-[#C45D22] cursor-pointer"
            >
              <div className="text-sm font-extrabold text-[#9E4615]">
                1. 挂起到首页（计时器后台继续跑）
              </div>
              <div className="text-xs text-[#6E5E52] mt-0.5">
                首页可继续第 {currentStep.index} 步。应用关闭期间可能不会响铃，重开后会补提醒。
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onFreezeAllTimers();
                setSheet(null);
                onToast('已冻结全部计时器，随时点顶部胶囊恢复');
              }}
              className="w-full text-left p-3.5 rounded-2xl bg-white border border-[#E8DDD0] cursor-pointer"
            >
              <div className="text-sm font-extrabold">2. 全部暂停（冻结所有计时器）</div>
              <div className="text-xs text-[#6E5E52] mt-0.5">
                适合接电话或取快递临时中断，稍后继续倒计时
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setSheet(null);
                onExitSession(true);
              }}
              className="w-full text-left p-3.5 rounded-2xl bg-[#FDECEC] text-[#B83227] cursor-pointer"
            >
              <div className="text-sm font-extrabold">3. 结束本次制作并清空进度</div>
              <div className="text-xs opacity-85 mt-0.5">返回配方列表，不保留本次断点</div>
            </button>
          </div>
        </BottomSheet>

        {/* ==================== 抽屉 5：制作完成 10 秒记微调 / 心得 ==================== */}
        <BottomSheet
          open={sheet?.type === 'finish'}
          title={isCulinary ? '🎉 出锅啦！10 秒记一笔心得' : '🎉 制作完成！10 秒记一笔微调'}
          subtitle={
            isCulinary
              ? '下次再做这道菜自动保留你的做法心得'
              : '默认沿用糖量和烤温时长，复刻可还原其他用量和分段计时'
          }
          closeLabel="先跳过"
          onClose={() => {
            setSheet(null);
            onExitSession(true);
          }}
        >
          <div className="space-y-3.5">
            <div className="flex flex-wrap gap-1.5">
              {(isCulinary
                ? (['完美定版', '翻车复盘'] as TweakStatusTag[])
                : (['完美定版', '略甜', '烤色偏深', '内部偏湿', '略干偏硬', '翻车复盘'] as TweakStatusTag[])
              ).map(
                (tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setFinishTag(tag)}
                    className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                      finishTag === tag
                        ? tag === '完美定版'
                          ? 'bg-[#2D7452] text-white border-[#2D7452]'
                          : 'bg-[#9E4615] text-white border-[#9E4615]'
                        : 'bg-white text-[#2B1F17] border-[#E8DDD0]'
                    }`}
                  >
                    {tag}
                  </button>
                )
              )}
            </div>

            {(sugar || recordHeat) && (
              <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5 text-xs">
                {sugar && (
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{sugar.name} · 实放 {Number((sugar.base + finishSugarDelta).toFixed(2))}g</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFinishSugarDelta((v) => Math.max(-sugar.base, Number((v - 5).toFixed(2))))}
                        className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                      >
                        −5
                      </button>
                      <span className="w-12 text-center font-extrabold text-[#9E4615] tabular-nums">
                        {finishSugarDelta > 0 ? `+${finishSugarDelta}g` : `${finishSugarDelta}g`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setFinishSugarDelta((v) => Number((v + 5).toFixed(2)))}
                        className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                )}

                {recordHeat && (
                  <>
                    <div className={`flex items-center justify-between ${!isCulinary ? 'pt-2 border-t border-[#F0E7DB]' : ''}`}>
                      <span className="font-bold">实际设定温度</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setFinishTemp((v) => Math.max(80, v - 5))}
                          className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                        >
                          −5
                        </button>
                        <span className="w-12 text-center font-extrabold text-[#9E4615] tabular-nums">
                          {finishTemp}℃
                        </span>
                        <button
                          type="button"
                          onClick={() => setFinishTemp((v) => Math.min(250, v + 5))}
                          className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                        >
                          +5
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#F0E7DB]">
                      <span className="font-bold">实际烘烤时长</span>
                      {stageSeconds ? <span>分段合计 {presetText(stageSeconds)} · 下方可改</span> :
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setFinishMins((v) => Math.max(5, v - 2))}
                          className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                        >
                          −2
                        </button>
                        <span className="w-12 text-center font-extrabold text-[#9E4615] tabular-nums">
                          {finishMins}分
                        </span>
                        <button
                          type="button"
                          onClick={() => setFinishMins((v) => v + 2)}
                          className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                        >
                          +2
                        </button>
                      </div>}
                    </div>
                  </>
                )}
              </div>
            )}

            <FinishDetails base={formula} sugarId={sugar?.id} edits={measurements} onChange={setMeasurements} />
            {!measured && <p role="alert" className="text-red-800 text-sm">用量可填 0 或正数，最多两位小数。计时请填正整数秒，最多六位。</p>}
            {/* 顺手拍一张成品照，直接上传到成品区并关联本教程 */}
            <div className="p-3 rounded-2xl bg-white border border-[#E8DDD0] space-y-2 text-xs">
              <input
                ref={finishPhotoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePickFinishPhoto}
                className="hidden"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-[#C45D22]" />
                  <span>上传本次成品照（同步到成品区）</span>
                </span>
                <button
                  type="button"
                  onClick={() => finishPhotoInputRef.current?.click()}
                  className="min-h-11 px-3.5 rounded-xl bg-[#FDF0E5] text-[#9E4615] font-bold cursor-pointer shrink-0"
                >
                  {finishPhotoBusy ? '处理中…' : finishPhotoUrl ? '换一张' : '拍照/选图'}
                </button>
              </div>
              {finishPhotoUrl && (
                <div className="relative rounded-xl overflow-hidden border border-[#E8DDD0] h-32">
                  <img src={finishPhotoUrl} alt="本次成品照" className="w-full h-full object-cover" />
                </div>
              )}
            </div>

            <textarea
              rows={2}
              value={finishNote}
              onChange={(e) => setFinishNote(e.target.value)}
              placeholder="记一句下次提醒自己的关键点（选填）"
              className="w-full p-3 rounded-xl bg-white border border-[#E8DDD0] text-xs outline-none resize-none"
            />

            <button
              type="button"
              disabled={finishPhotoBusy || !measured}
              onClick={() => {
                if (!measured) return;
                const finalNote =
                  finishNote.trim() ||
                  `实操完成（${finishTag}）${recordHeat ? `，实设 ${finishTemp}℃ 烤 ${actualMinutes} 分钟` : ''}。`;
                const workId = finishPhotoUrl ? 'work_' + Date.now() : undefined;
                onSaveFinishTweak({
                  recipeId: recipe.id,
                  statusTag: finishTag,
                  moldId: session.moldId,
                  sugarDelta: sugar ? finishSugarDelta : 0, snapshot: measured, workId,
                  actualTemp: recordHeat ? finishTemp : undefined,
                  actualMins: recordHeat ? actualMinutes : undefined,
                  note: finalNote,
                  setAsDefault: true
                });
                if (finishPhotoUrl && workId) {
                  onSaveFinishWork({
                    id: workId,
                    title: recipe.name,
                    recipeId: recipe.id,
                    recipeName: recipe.name,
                    moldName: currentMoldLabel,
                    createdAt: formatTodayYMD(),
                    rating: finishTag === '完美定版' ? 5 : finishTag === '翻车复盘' ? 3 : 4,
                    photoDataUrl: finishPhotoUrl,
                    note: finalNote,
                    statusTag: finishTag
                  });
                }
                setSheet(null);
                onExitSession(true);
              }}
              className="w-full min-h-12 py-3.5 rounded-2xl bg-[#9E4615] text-white text-sm font-extrabold shadow cursor-pointer disabled:opacity-50"
            >
              {finishPhotoUrl
                ? '保存记录与成品照'
                : isCulinary
                  ? '保存心得并完成'
                  : '保存到我的微调本并完成'}
            </button>
          </div>
        </BottomSheet>
      </div>
    </div>
  );
};
