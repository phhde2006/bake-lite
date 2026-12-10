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
  calculateRecommendedBakeParams,
  calibrateStepOvenTemp,
  formatMMSS,
  getMoldOption,
  getMoldScaleFactor,
  isCulinaryRecipe,
  scaleIngredient
} from '../utils/bakingMath';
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

interface CookingModeViewProps {
  recipe: Recipe;
  session: CookingSession;
  oven: OvenProfile;
  tweakRecord?: RecipeTweakRecord;
  timers: ActiveTimer[];
  alarmTimer: ActiveTimer | null;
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
  onUpdateSession,
  onStartTimer,
  onAdjustTimer,
  onFreezeAllTimers,
  onDismissAlarm,
  onSuspendKeepTimers,
  onExitSession,
  onSaveFinishTweak,
  onSaveFinishWork,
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
  const [finishNote, setFinishNote] = useState('');
  const [finishPhotoUrl, setFinishPhotoUrl] = useState('');
  const [finishPhotoBusy, setFinishPhotoBusy] = useState(false);

  const cooldownRef = useRef(false);
  const unlockIntervalRef = useRef<number | null>(null);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const finishPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const activeTweakLog = tweakRecord
    ? tweakRecord.logs.find((l) => l.id === tweakRecord.activeLogId) ?? tweakRecord.logs[0]
    : null;

  const isCulinary = isCulinaryRecipe(recipe);
  const currentStep = recipe.steps[session.stepIdx] ?? recipe.steps[0];
  const scaleFactor = getMoldScaleFactor(recipe.baseMoldId, session.moldId, oven.customMolds);
  const currentMoldLabel = getMoldOption(session.moldId, oven.customMolds).name.replace('活底', '');
  const switchableMoldIds = useMemo(
    () =>
      isCulinary
        ? [...SERVING_IDS]
        : Array.from(new Set([...recipe.supportedMoldIds, ...(oven.customMolds ?? []).map((m) => m.id)])),
    [isCulinary, recipe.supportedMoldIds, oven.customMolds]
  );
  const bakeParams = calculateRecommendedBakeParams(recipe, oven, activeTweakLog, session.useMyTweak);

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
    setFinishSugarDelta(activeTweakLog?.sugarDelta ?? 0);
    setFinishTemp(bakeParams?.recommendedTemp ?? recipe.baseTemp ?? 150);
    setFinishMins(bakeParams?.recommendedMins ?? recipe.baseBakeMinutes ?? 30);
  }, [recipe.id]);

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

  const scaledAllIngredients = useMemo(
    () =>
      recipe.ingredients.map((ing) =>
        scaleIngredient(ing, scaleFactor, session.useMyTweak ? activeTweakLog : null)
      ),
    [recipe.ingredients, scaleFactor, session.useMyTweak, activeTweakLog]
  );

  const stepIngredients = useMemo(
    () =>
      currentStep.ingredientIds
        .map((id) => scaledAllIngredients.find((item) => item.ingredient.id === id))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [currentStep.ingredientIds, scaledAllIngredients]
  );

  const calibratedStepTemp = currentStep.ovenTempBase
    ? calibrateStepOvenTemp(
        currentStep.ovenTempBase,
        recipe,
        oven,
        activeTweakLog,
        session.useMyTweak
      )
    : null;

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

  const handleStartCurrentStepTimer = useCallback(() => {
    if (!currentStep.timerPreset) {
      onToast('当前步骤无需计时器');
      return;
    }
    const preset = currentStep.timerPreset;
    const extraPreheatSec =
      preset.theme === 'oven' && preset.label.includes('预热') && oven.traits.includes('slow_preheat')
        ? 300
        : 0;
    const useTweakBakeSec =
      preset.theme === 'oven' &&
      !preset.label.includes('预热') &&
      bakeParams?.recommendedMins
        ? bakeParams.recommendedMins * 60
        : preset.seconds + extraPreheatSec;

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
  }, [currentStep, oven.traits, bakeParams, calibratedStepTemp, onStartTimer, onToast]);

  const executeVoiceAction = useCallback(
    (cmd: VoiceCommandAction) => {
      if (cmd === 'next') handleStepChange(1, 'voice');
      else if (cmd === 'prev') handleStepChange(-1, 'voice');
      else if (cmd === 'timer') handleStartCurrentStepTimer();
      else if (cmd === 'status') {
        const key = currentStep.visual.termKey ?? 'dry_peak';
        setSheet({ type: 'term', termKey: key });
        onToast('语音指令 → 展开状态参考对比卡');
      } else if (cmd === 'ingredients') {
        setSheet({ type: 'ingredients' });
        onToast('语音指令 → 打开配料总表');
      } else if (cmd === 'dismiss') {
        if (alarmTimer) onDismissAlarm();
        else setSheet(null);
      }
    },
    [handleStepChange, handleStartCurrentStepTimer, currentStep, alarmTimer, onDismissAlarm, onToast]
  );

  // 语音识别控制器
  const voiceCtrlRef = useRef<ReturnType<typeof createVoiceListener> | null>(null);
  useEffect(() => {
    return () => {
      voiceCtrlRef.current?.stop();
    };
  }, []);

  const toggleVoice = () => {
    if (voiceActive) {
      voiceCtrlRef.current?.stop();
      setVoiceActive(false);
      setVoiceNote('已暂停语音监听（点击可随时开启）');
      return;
    }
    const ctrl = createVoiceListener(
      (cmd) => executeVoiceAction(cmd),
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
    oven.traits.includes('top_hot') &&
    Boolean(currentStep.ovenTempBase) &&
    currentStep.phase.includes('烤');

  const existingStepTimer = currentStep.timerPreset
    ? timers.find((t) => t.id === currentStep.timerPreset!.id)
    : undefined;

  return (
    <div className="fixed inset-0 z-30 flex justify-center bg-[#FBF6EE]">
      <div className="w-full max-w-[480px] h-full flex flex-col relative bg-[#FBF6EE] text-[#2B1F17] overflow-hidden">
        {/* ==================== 区段 1：顶栏安全控制区 ==================== */}
        <header className="px-4 pt-2.5 pb-2.5 border-b border-[#E8DDD0] shrink-0 bg-[#FBF6EE]">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSheet({ type: 'pause' })}
              className="min-h-11 px-3 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>暂停</span>
            </button>

            <div className="text-center min-w-0 flex-1">
              <div className="text-xs font-extrabold truncate">
                {recipe.name} · {currentMoldLabel}
              </div>
              <div className="text-xs text-[#6E5E52] tabular-nums flex items-center justify-center gap-1.5">
                <span>
                  步骤 <strong className="text-bake-primary-deep">{currentStep.index} / {recipe.steps.length}</strong> · {currentStep.phase}
                </span>
                {wakeActive && (
                  <span className="px-1.5 py-0.2 rounded bg-[#E7F4ED] text-[#2D7452] font-bold">常亮</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSheet({ type: 'ingredients' })}
                className="min-h-11 px-3 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95"
              >
                <ClipboardList className="w-3.5 h-3.5" />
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
              <div className="text-xs font-bold text-[#FCD34D]">⏰ 计时器时间到 · 已触发蜂鸣提醒</div>
              <div className="text-base font-extrabold mt-0.5">{alarmTimer.label}</div>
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
          <div className="px-4 pt-2 pb-1 shrink-0">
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
                    className={`text-left px-3 py-2 rounded-2xl border cursor-pointer active:scale-95 transition-transform ${
                      urgent ? 'timer-alert-pulse' : ''
                    } ${
                      isOven
                        ? 'bg-[#FDF0E5] border-[#F2C9A8] text-[#9E4615]'
                        : 'bg-[#E7F4ED] border-[#A8D7BE] text-[#2D7452]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-bold">
                      <span className="truncate">{isOven ? '🔥' : '⏳'} {t.label}</span>
                      {!t.running && <span className="opacity-75 shrink-0">已停</span>}
                    </div>
                    <div className="flex items-baseline justify-between mt-0.5">
                      <span className="text-xl font-black tabular-nums leading-tight">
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
              🔥 已按你的「顶管偏猛易焦」档案提醒：最后 8 分钟注意观察表皮，上色满意立刻加盖锡纸。
            </div>
          )}

          {/* 核心大字操作卡 + 本步配料克数 + 计时快捷入口 */}
          <section className="p-4 rounded-2xl bg-white border border-[#E8DDD0] shadow-xs space-y-3.5">
            <p className="text-[20px] leading-[1.52] font-bold tracking-tight text-[#2B1F17]">
              {renderInstructionWithTerm()}
            </p>

            {/* 烤箱温差自动校准条 */}
            {calibratedStepTemp && currentStep.ovenTempBase && (
              <div className="px-3 py-2 rounded-xl bg-[#FDF0E5] border border-[#F2C9A8] text-[#9E4615] text-xs flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold flex items-center gap-1">
                  <Flame className="w-4 h-4 text-[#C45D22]" />
                  烤箱建议设定 <strong className="text-base tabular-nums">{calibratedStepTemp}℃</strong>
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
                    本步配料（{currentMoldLabel} · 点按打勾）
                  </span>
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'ingredients' })}
                    className="min-h-9 px-2.5 rounded-lg bg-bake-primary-soft font-bold text-bake-primary-deep cursor-pointer active:scale-95"
                  >
                    看总表
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {stepIngredients.map((item) => {
                    const checked = session.checkedIngredientIds.includes(item.ingredient.id);
                    return (
                      <button
                        key={item.ingredient.id}
                        type="button"
                        onClick={() => toggleIngredientCheck(item.ingredient.id)}
                        className={`min-h-11 px-3.5 py-2 rounded-xl border text-sm font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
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
                        <span className="font-extrabold tabular-nums">{item.display}</span>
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
            {currentStep.timerPreset && (
              existingStepTimer ? (
                <button
                  type="button"
                  onClick={() => setSheet({ type: 'timer', timerId: existingStepTimer.id })}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#E7F4ED] border border-[#A8D7BE] text-[#2D7452] text-xs font-extrabold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Timer className="w-4 h-4" />
                    「{existingStepTimer.label}」正在顶部运行
                  </span>
                  <span className="tabular-nums text-sm">{formatMMSS(existingStepTimer.remaining)} ›</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartCurrentStepTimer}
                  className="w-full py-3 px-3.5 rounded-xl bg-[#FDF0E5] border-2 border-dashed border-[#C45D22] text-[#9E4615] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Timer className="w-4 h-4" />
                  <span>
                    一键启动「{currentStep.timerPreset.label}（
                    {Math.round(
                      (currentStep.timerPreset.theme === 'oven' &&
                      !currentStep.timerPreset.label.includes('预热') &&
                      bakeParams?.recommendedMins
                        ? bakeParams.recommendedMins * 60
                        : currentStep.timerPreset.seconds) / 60
                    )}{' '}
                    分钟）」
                  </span>
                </button>
              )
            )}
          </section>

          {/* 状态参考图卡片（家常料理无烘焙术语时展示清爽大字火候/熟度判断卡，不强塞切拌面糊图） */}
          {isCulinary && !currentStep.visual.termKey ? (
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
                  onToast('当前为本步目标状态参考示意图');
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
            <span className="truncate text-[#2B1F17]">{voiceNote}</span>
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
          subtitle={isCulinary ? '可随时核对用量或临时切换份量' : '可随时核对全部克重或临时切换模具'}
          onClose={() => setSheet(null)}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-[#E8DDD0]">
              <span className="text-xs font-bold">{isCulinary ? '临时切换份量：' : '临时切换模具：'}</span>
              <div className="flex flex-wrap gap-1.5">
                {switchableMoldIds.map((mid) => {
                  const mOpt = getMoldOption(mid, oven.customMolds);
                  return (
                    <button
                      key={mid}
                      type="button"
                      onClick={() => {
                        onUpdateSession({ moldId: mid });
                        onToast(`已换算为 ${mOpt.name}`);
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
                items: scaledAllIngredients.filter((x) => currentStep.ingredientIds.includes(x.ingredient.id)),
                highlight: true
              },
              {
                title: '后续步骤待用',
                items: scaledAllIngredients.filter(
                  (x) => !currentStep.ingredientIds.includes(x.ingredient.id) && x.ingredient.stepIndex > currentStep.index
                ),
                highlight: false
              },
              {
                title: '前面步骤已用',
                items: scaledAllIngredients.filter(
                  (x) => !currentStep.ingredientIds.includes(x.ingredient.id) && x.ingredient.stepIndex < currentStep.index
                ),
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
                      return (
                        <button
                          key={item.ingredient.id}
                          type="button"
                          onClick={() => toggleIngredientCheck(item.ingredient.id)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                                checked ? 'bg-[#2D7452] text-white' : 'border border-[#C9BBAE]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <span className={`font-bold ${checked ? 'line-through opacity-50' : ''}`}>
                              {item.ingredient.name}
                            </span>
                            {item.hint && <span className="text-[#6E5E52] truncate">{item.hint}</span>}
                          </div>
                          <span className="font-extrabold text-sm tabular-nums shrink-0">{item.display}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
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
                    onClick={() => onAdjustTimer(t.id, 'toggle')}
                    className="py-3 rounded-2xl bg-[#9E4615] text-white text-xs font-extrabold cursor-pointer"
                  >
                    {t.running ? '暂停计时' : '继续计时'}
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
                    className="py-3 rounded-2xl bg-[#FFF4DB] border border-[#F0CE82] text-[#8A4F08] text-xs font-extrabold cursor-pointer"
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
                首页顶部保留进行中恢复横幅，随时一键回到第 {currentStep.index} 步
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
              : '下次再做这款甜品自动套用你的专属版本'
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

            {(!isCulinary || !recipe.noOven) && (
              <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5 text-xs">
                {!isCulinary && (
                  <div className="flex items-center justify-between">
                    <span className="font-bold">糖量微调</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFinishSugarDelta((v) => v - 5)}
                        className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                      >
                        −5
                      </button>
                      <span className="w-12 text-center font-extrabold text-[#9E4615] tabular-nums">
                        {finishSugarDelta > 0 ? `+${finishSugarDelta}g` : `${finishSugarDelta}g`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setFinishSugarDelta((v) => v + 5)}
                        className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                )}

                {!recipe.noOven && (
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
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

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
              disabled={finishPhotoBusy}
              onClick={() => {
                const finalNote =
                  finishNote.trim() ||
                  `实操完成（${finishTag}）${recipe.noOven ? '' : `，实设 ${finishTemp}℃ 烤 ${finishMins} 分钟`}。`;
                onSaveFinishTweak({
                  recipeId: recipe.id,
                  statusTag: finishTag,
                  moldId: session.moldId,
                  sugarDelta: isCulinary ? 0 : finishSugarDelta,
                  actualTemp: recipe.noOven ? undefined : finishTemp,
                  actualMins: recipe.noOven ? undefined : finishMins,
                  note: finalNote,
                  setAsDefault: true
                });
                if (finishPhotoUrl) {
                  onSaveFinishWork({
                    id: `work_${Date.now()}`,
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
                ? '保存记录并上传成品'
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
