import { logger } from './logger';

interface BakeLiteNativeBridge {
  setKeepScreenOn?: (enabled: boolean) => void;
  setCookingMode?: (active: boolean) => void;
  setCanHandleBack?: (canHandle: boolean) => void;
  triggerKitchenAlarm?: (label: string) => void;
  stopKitchenAlarm?: () => void;
  syncKitchenTimers?: (payload: string) => void;
  claimKitchenAlarm?: (key: string) => string;
  kitchenReminderMode?: () => string;
  configureKitchenReminders?: (action: string) => void;
}

function getNativeBridge(): BakeLiteNativeBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { BakeLiteNative?: BakeLiteNativeBridge }).BakeLiteNative;
}

export const REMINDERS_CHANGED = 'bakelite-reminders-changed';
export type ReminderMode = 'off' | 'blocked' | 'exact' | 'inexact' | 'failed';

export function kitchenReminderMode(): ReminderMode | undefined {
  try {
    const mode = getNativeBridge()?.kitchenReminderMode?.();
    if (mode === 'off' || mode === 'blocked' || mode === 'exact' || mode === 'inexact' || mode === 'failed') return mode;
  } catch { /* 旧版壳或窗口正在关闭。 */ }
}

export function configureKitchenReminders(action: 'enable' | 'disable' | 'accuracy' | 'notifications') {
  try { getNativeBridge()?.configureKitchenReminders?.(action); }
  catch { logger.warn('Timer', '无法打开安卓提醒设置'); }
}

export function syncKitchenTimers(payload: string) {
  try { getNativeBridge()?.syncKitchenTimers?.(payload); }
  catch { logger.warn('Timer', '后台计时同步失败，前台计时仍然有效'); }
}

export function claimKitchenAlarm(key: string): 'play' | 'delivered' | 'wait' {
  try {
    const bridge = getNativeBridge();
    if (!bridge?.claimKitchenAlarm) return 'play';
    if (document.hidden) return 'wait';
    const result = bridge.claimKitchenAlarm(key);
    if (result === 'delivered' || result === 'wait') return result;
  } catch { /* 原生桥不可用时，仍然允许前台提醒。 */ }
  return 'play';
}

let activeWakeLock: WakeLockSentinel | null = null;
let pendingWakeLock: Promise<boolean> | null = null;
let wakeLockGeneration = 0;
let sharedAudioCtx: AudioContext | null = null;
let webAlarmRepeatTimer: number | null = null;

const webChimeCleanups = new Set<() => void>();
let activeUtterance: SpeechSynthesisUtterance | null = null;

function disposePageAudio(): void {
  stopKitchenAlarmSound();
  const ctx = sharedAudioCtx;
  sharedAudioCtx = null;
  if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  if (activeUtterance) {
    activeUtterance = null;
    try { window.speechSynthesis.cancel(); } catch { /* unavailable */ }
  }
}

function getKitchenAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
    window.addEventListener('pagehide', disposePageAudio, { once: true });
  }
  return sharedAudioCtx;
}

/**
 * 在用户点击启动计时器时提前解锁 Web AudioContext（避免延迟触发被静音）
 */
export function primeKitchenAudio(): void {
  try {
    const ctx = getKitchenAudioContext();
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    // 忽略不支持音频环境
  }
}

/**
 * 告知安卓原生壳当前前端是否可拦截侧滑/返回键
 */
export function setNativeCanHandleBack(canHandle: boolean): void {
  try {
    getNativeBridge()?.setCanHandleBack?.(canHandle);
  } catch {
    // 忽略纯浏览器环境
  }
}

/**
 * 告知安卓原生壳是否处于厨房实操模式（用于按需启用机身物理音量键翻页拦截）
 */
export function setNativeCookingMode(active: boolean): void {
  try {
    getNativeBridge()?.setCookingMode?.(active);
  } catch {
    // 忽略纯浏览器环境
  }
}

/**
 * 请求屏幕常亮（原生 Android APK 优先使用 FLAG_KEEP_SCREEN_ON，Web 端使用 Screen Wake Lock API）
 */
export async function requestScreenWakeLock(): Promise<boolean> {
  try {
    const nativeBridge = getNativeBridge();
    if (nativeBridge?.setKeepScreenOn) {
      nativeBridge.setKeepScreenOn(true);
      return true;
    }
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return false;
    document.addEventListener('visibilitychange', restoreScreenWakeLock);
    if (document.visibilityState !== 'visible') return false;
    if (activeWakeLock && !activeWakeLock.released) return true;
    if (pendingWakeLock) return pendingWakeLock;

    const generation = wakeLockGeneration;
    pendingWakeLock = navigator.wakeLock.request('screen').then(async (lock) => {
      if (generation !== wakeLockGeneration || document.visibilityState !== 'visible') {
        if (!lock.released) await lock.release();
        return false;
      }
      if (lock.released) return false;
      activeWakeLock = lock;
      lock.addEventListener('release', () => {
        if (activeWakeLock === lock) activeWakeLock = null;
      }, { once: true });
      return true;
    }).catch(() => {
      logger.warn('WakeLock', '申请屏幕常亮未获允许');
      return false;
    }).finally(() => {
      if (generation === wakeLockGeneration) pendingWakeLock = null;
    });
    return pendingWakeLock;
  } catch {
    logger.warn('WakeLock', '申请屏幕常亮未获允许');
    return false;
  }
}

function restoreScreenWakeLock(): void {
  if (document.visibilityState === 'visible') {
    void requestScreenWakeLock();
    return;
  }
  wakeLockGeneration += 1;
  pendingWakeLock = null;
  const lock = activeWakeLock;
  activeWakeLock = null;
  if (lock && !lock.released) void lock.release().catch(() => {});
}

export async function releaseScreenWakeLock(): Promise<void> {
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', restoreScreenWakeLock);
  }
  wakeLockGeneration += 1;
  pendingWakeLock = null;
  const lock = activeWakeLock;
  activeWakeLock = null;
  try {
    getNativeBridge()?.setKeepScreenOn?.(false);
  } catch {
    // 原生桥异常不影响 Web 锁释放
  }
  try {
    if (lock && !lock.released) await lock.release();
  } catch {
    // 锁可能已由系统释放
  }
}

function vibrate(pattern: VibratePattern): void {
  try {
    if (typeof navigator !== 'undefined') navigator.vibrate?.(pattern);
  } catch {
    // 震动不可用时仍可播放声音
  }
}

function stopWebAlarm(): void {
  if (webAlarmRepeatTimer !== null) {
    window.clearInterval(webAlarmRepeatTimer);
    webAlarmRepeatTimer = null;
  }
  for (const dispose of webChimeCleanups) dispose();
  vibrate(0);
}

/**
 * 停止正在播放的厨房计时器响铃与震动
 */
export function stopKitchenAlarmSound(): void {
  try {
    getNativeBridge()?.stopKitchenAlarm?.();
  } catch {
    // ignore
  }
  stopWebAlarm();
}

function playSingleWebChime(): void {
  try {
    const ctx = getKitchenAudioContext();
    if (!ctx) return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    for (const dispose of webChimeCleanups) dispose();
    const notes = [880, 1174.66, 880, 1318.51];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const disconnect = () => {
        webChimeCleanups.delete(dispose);
        osc.onended = null;
        osc.disconnect();
        gain.disconnect();
      };
      const dispose = () => {
        try {
          osc.stop();
        } catch {
          // 音符可能尚未开始或已经结束
        }
        disconnect();
      };
      webChimeCleanups.add(dispose);
      osc.onended = disconnect;
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.2;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.32, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  } catch {
    for (const dispose of webChimeCleanups) dispose();
  }
}

/**
 * 触发计时器到期响铃 + 持续震动：
 * 1. 安卓 APK 环境优先调用原生闹钟通道响铃 + 硬件马达强震动（彻底解决 WebView 静默问题）；
 * 2. 浏览器环境同步播放清脆循环和弦 + 震动。
 */
export function playKitchenAlarmSound(label = '厨房计时器'): void {
  try {
    stopKitchenAlarmSound();
    const nativeBridge = getNativeBridge();
    if (typeof window !== 'undefined') window.addEventListener('pagehide', disposePageAudio, { once: true });
    if (nativeBridge?.triggerKitchenAlarm) {
      try {
        nativeBridge.triggerKitchenAlarm(label);
        logger.info('Alarm', `已触发安卓原生闹钟响铃与震动`);
        return;
      } catch {
        // 原生桥异常时退回 Web 铃声
      }
    }

    if (typeof window === 'undefined') return;
    vibrate([380, 160, 380, 160, 520]);
    playSingleWebChime();
    let repeatCount = 0;
    webAlarmRepeatTimer = window.setInterval(() => {
      repeatCount += 1;
      if (repeatCount >= 5) {
        stopKitchenAlarmSound();
        return;
      }
      vibrate([320, 140, 320]);
      playSingleWebChime();
    }, 1800);
    logger.info('Alarm', `已触发 Web 计时器到期响铃与震动`);
  } catch {
    logger.warn('Alarm', '音频播放受浏览器自动播放策略限制');
  }
}

/**
 * 极简中文 TTS 语音播报（让用户在厨房无需盯屏）
 */
export function speakKitchenFeedback(text: string): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'zh-CN';
    utter.rate = 1.05;
    const clear = () => {
      if (activeUtterance === utter) activeUtterance = null;
    };
    utter.onend = clear;
    utter.onerror = clear;
    activeUtterance = utter;
    window.addEventListener('pagehide', disposePageAudio, { once: true });
    window.speechSynthesis.speak(utter);
  } catch {
    activeUtterance = null;
    // 忽略无 TTS 引擎环境
  }
}

export type VoiceCommandAction = 'next' | 'prev' | 'timer' | 'status' | 'ingredients' | 'dismiss' | 'stopTimer' | 'pauseTimer' | 'resumeTimer';

export function parseVoiceTranscript(raw: string): VoiceCommandAction | null {
  const s = raw.replace(/[\s。！!，,？?]/g, '');
  if (!s || /别|不要|不想|不许|不用|不必|不能|不再|先不|不计|取消下一|没说/.test(s)) return null;
  if (/计时|定时|倒数/.test(s)) {
    if (/暂停|停一下/.test(s)) return 'pauseTimer';
    if (/停|关闭|取消|结束|关掉/.test(s)) return 'stopTimer';
    if (/继续|恢复/.test(s)) return 'resumeTimer';
    return /^(?:请|帮我|请帮我)?(?:开始|打开|开启|启动)?(?:倒计时|计时|定时|倒数)(?:器)?$/.test(s) ? 'timer' : null;
  }
  if (s.includes('下一步') || s.includes('下步') || s === '继续') return 'next';
  if (s.includes('上一步') || s.includes('上步') || s.includes('回去')) return 'prev';
  if (/状态|对比|发泡|看图/.test(s)) return 'status';
  if (/配料|总表|材料/.test(s)) return 'ingredients';
  if (/^(知道了?(?:关闭提醒)?|关闭(?:提醒)?|停|关掉提醒|停止提醒)$/.test(s)) return 'dismiss';
  return null;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}

/**
 * 创建浏览器 SpeechRecognition 控制器（不支持时返回降级控制器）
 */
export function createVoiceListener(
  onCommand: (cmd: VoiceCommandAction, rawText: string) => void,
  onStatusChange?: (active: boolean, note?: string) => void
): { start: () => void; stop: () => void; supported: boolean } {
  const SR =
    typeof window !== 'undefined'
      ? (window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
          .webkitSpeechRecognition
      : undefined;

  if (!SR) {
    return {
      supported: false,
      start: () => onStatusChange?.(false, '当前浏览器不支持免手语音识别，可使用音量键或快捷口令'),
      stop: () => {}
    };
  }

  let recognition: SpeechRecognitionLike | null = null;
  let restartTimer: number | null = null;

  const stop = (note?: string) => {
    const current = recognition;
    recognition = null;
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (restartTimer !== null) {
      window.clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (current) {
      current.onresult = current.onerror = current.onend = null;
      try {
        current.abort();
      } catch {
        // 识别可能已经结束
      }
    }
    onStatusChange?.(false, note);
  };

  const onPageHide = () => stop();
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') stop();
  };
  const startError = '语音监听启动受限，可点击快捷口令或使用音量键';
  const start = () => {
    if (recognition || document.visibilityState === 'hidden') return;
    try {
      const current = new SR();
      recognition = current;
      current.lang = 'zh-CN';
      current.continuous = true;
      current.interimResults = false;

      current.onresult = (event) => {
        for (let idx = event.resultIndex; idx < event.results.length; idx += 1) {
          if (recognition !== current) return;
          const transcript = event.results[idx]?.[0]?.transcript ?? '';
          const cmd = parseVoiceTranscript(transcript);
          if (cmd) {
            logger.info('Voice', `识别语音口令：${cmd}`);
            onCommand(cmd, transcript);
          }
        }
      };

      current.onerror = (ev) => {
        if (recognition !== current || ev.error === 'no-speech') return;
        stop(ev.error === 'not-allowed' || ev.error === 'service-not-allowed'
          ? '麦克风权限或语音服务受限，已停止监听'
          : startError);
      };

      current.onend = () => {
        if (recognition !== current || restartTimer !== null) return;
        restartTimer = window.setTimeout(() => {
          restartTimer = null;
          if (recognition !== current) return;
          try {
            current.start();
          } catch {
            stop(startError);
          }
        }, 300);
      };

      window.addEventListener('pagehide', onPageHide);
      document.addEventListener('visibilitychange', onVisibilityChange);
      current.start();
      onStatusChange?.(true, '麦克风监听中：“下一步 / 开始计时 / 看状态”');
    } catch {
      stop(startError);
    }
  };

  return { supported: true, start, stop: () => stop() };
}
