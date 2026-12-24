import type { ActiveTimer, CookingSession, OvenProfile, Recipe, TimerPreset, TweakLog } from '../types/baking';
import { calculateRecommendedBakeParams } from './bakingMath';

export type TimerAction = 'toggle' | 'add60' | 'fast3' | 'delete';

export function timerForStep(
  recipe: Recipe, step: number, preset: TimerPreset, oven: OvenProfile, tweak?: TweakLog | null
) {
  const bake = preset.role === 'main' && tweak ? calculateRecommendedBakeParams(recipe, oven, tweak, true) : null;
  const recorded = preset.role === 'stage' ? tweak?.snapshot?.timers.find(t =>
    t.role === 'stage' && t.id === step + ':' + preset.id) : undefined;
  const seconds = recorded ? recorded.seconds : bake?.source === 'tweak' ? bake.recommendedMins * 60 :
    preset.seconds + (preset.role === 'preheat' && recipe.heatSource !== 'airFryer' && oven.traits.includes('slow_preheat') ? 300 : 0);
  return { ...preset, id: step + ':' + preset.id, step, seconds: Math.max(1, Math.round(seconds)) };
}

export function presetText(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  return [mins ? mins + ' 分钟' : '', seconds % 60 ? seconds % 60 + ' 秒' : ''].filter(Boolean).join(' ');
}

export function tick(t: ActiveTimer, now: number): ActiveTimer {
  if (!t.running || !t.endsAt) return t;
  const remaining = Math.max(0, Math.min(t.total, Math.ceil((t.endsAt - now) / 1000)));
  return remaining === t.remaining ? t : { ...t, remaining, running: remaining > 0 };
}

export function begin(timers: ActiveTimer[], timer: ActiveTimer, now: number): ActiveTimer[] {
  if (timers.some(t => t.id === timer.id)) return timers;
  return [...timers, { ...timer, endsAt: now + timer.remaining * 1000 }];
}

export function adjust(timers: ActiveTimer[], id: string, action: TimerAction, now: number): ActiveTimer[] {
  if (action === 'delete') return timers.filter(t => t.id !== id);
  return timers.map(saved => {
    if (saved.id !== id) return saved;
    const t = tick(saved, now);
    if (t.remaining === 0 && action !== 'add60') return t;
    const running = action === 'toggle' ? !t.running : action === 'fast3' || t.running || t.remaining === 0;
    const remaining = action === 'fast3' ? 3 : action === 'add60' ? t.remaining + 60 : t.remaining;
    return { ...t, remaining, total: Math.max(remaining, t.total), running,
      endsAt: running ? (action === 'add60' && t.running && t.endsAt ? t.endsAt + 60_000 : now + remaining * 1000) : undefined };
  });
}

export function readTimers(raw: unknown): NonNullable<CookingSession['timers']> {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  return raw.filter(t => {
    if (!t || typeof t.id !== 'string' || !t.id || ids.has(t.id) || typeof t.label !== 'string' ||
        !['rest','oven'].includes(t.theme) || !Number.isSafeInteger(t.total) || t.total <= 0 ||
        !Number.isSafeInteger(t.remaining) || t.remaining < 0 || t.remaining > t.total ||
        typeof t.running !== 'boolean' || (t.running && (!Number.isSafeInteger(t.endsAt) || t.endsAt <= 0))) return false;
    ids.add(t.id);
    return true;
  }).map(({id, label, total, remaining, theme, running, endsAt}) =>
    ({ id, label, total, remaining, theme, running: running && remaining > 0,
      endsAt: (running || remaining === 0) && Number.isSafeInteger(endsAt) && endsAt > 0 ? endsAt : undefined }));
}

// 同名计时器可反复启动。仅用不可变字段标识本次到期，页面读秒不触发重新调度。
export function timerAlarmKey(startedAt: string | undefined, timer: ActiveTimer): string {
  return JSON.stringify([startedAt, timer.id, timer.endsAt]);
}

export function timerAlarmPayload(startedAt?: string, timers?: ActiveTimer[]): string {
  return JSON.stringify((timers ?? []).filter(t => t.endsAt && (t.running || t.remaining === 0))
    .map(t => ({ key:timerAlarmKey(startedAt,t), label:t.label, at:t.endsAt })));
}
