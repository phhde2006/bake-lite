import { useEffect, useState } from 'react';
import { configureKitchenReminders, kitchenReminderMode, REMINDERS_CHANGED } from '../utils/kitchenDevice';

const descriptions = {
  off: '开启后，锁屏或切到其他应用时也能收到系统通知。关闭时仍可在前台计时。',
  blocked: '系统已关闭通知。前台计时仍可用，返回应用时会显示已到期的计时。',
  exact: '后台提醒已开启。省电策略或强行停止应用仍可能使通知延迟或失效。',
  inexact: '后台提醒已开启，系统可能推迟通知。需要更准时的提醒，可允许「闹钟和提醒」。',
  failed: '系统暂未能登记提醒，请保持应用在前台，稍后重试。'
};

export function TimerReminders() {
  const [mode, setMode] = useState(kitchenReminderMode);
  useEffect(() => {
    const refresh = () => setMode(kitchenReminderMode());
    window.addEventListener(REMINDERS_CHANGED, refresh);
    return () => window.removeEventListener(REMINDERS_CHANGED, refresh);
  }, []);
  if (!mode) return null;
  const active = mode !== 'off';
  const link = 'text-xs font-bold text-[#9E4615] min-h-11 px-2 rounded-xl bg-[#FDF0E5]';
  return (
    <section className="p-3 rounded-2xl bg-white border border-[#E8DDD0] text-left">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <h2 className="font-extrabold text-sm">后台计时提醒</h2>
        <button type="button" className={link} onClick={() => configureKitchenReminders(active ? 'disable' : 'enable')}>
          {active ? '关闭后台提醒' : '开启后台提醒'}
        </button>
      </div>
      <p className="text-xs text-[#6E5E52] mt-1 leading-relaxed" role="status">{descriptions[mode]}</p>
      {mode === 'blocked' && <button type="button" className={link + ' mt-2'}
        onClick={() => configureKitchenReminders('notifications')}>打开系统通知设置</button>}
      {mode === 'inexact' && <button type="button" className={link + ' mt-2'}
        onClick={() => configureKitchenReminders('accuracy')}>设置精确提醒</button>}
      {mode === 'failed' && <button type="button" className={link + ' mt-2'}
        onClick={() => configureKitchenReminders('enable')}>重试登记</button>}
    </section>
  );
}
