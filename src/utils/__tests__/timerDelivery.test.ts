import { describe, expect, it } from 'vitest';
import type { ActiveTimer } from '../../types/baking';
import { adjust, begin, readTimers, tick, timerAlarmKey, timerAlarmPayload } from '../timers';

const timer: ActiveTimer = { id:'1:mix', label:'搅拌', remaining:10, total:10, theme:'rest', running:true };
const raw = begin([], timer, 1000);

describe('计时器到期与后台同步', () => {
  it('到期以后加时，从点按时重新倒计时，不沿用过期的截止时间', () => {
    const [added] = adjust(raw, timer.id, 'add60', 90000);
    expect(added).toMatchObject({ remaining:60, running:true, endsAt:150000 });
    expect(tick(added, 91000).remaining).toBe(59);
  });
  it('暂停时加时仍暂停，精确到毫秒的运行中加时没有取整漂移', () => {
    const paused = adjust(raw, timer.id, 'toggle', 2250);
    expect(adjust(paused,timer.id,'add60',5000)[0]).toMatchObject({remaining:69,running:false,endsAt:undefined});
    expect(adjust(raw,timer.id,'add60',2250)[0].endsAt).toBe(71000);
  });
  it('同一步再次启动、加时、换制作会话分别拥有独立提醒，不因秒数刷新而变', () => {
    const key = timerAlarmKey('a',raw[0]);
    expect(timerAlarmKey('a',tick(raw[0],11000))).toBe(key);
    expect(timerAlarmKey('a',begin([],timer,2000)[0])).not.toBe(key);
    expect(timerAlarmKey('a',adjust(raw,timer.id,'add60',5000)[0])).not.toBe(key);
    expect(timerAlarmKey('b',raw[0])).not.toBe(key);
    expect(timerAlarmKey('a:b',raw[0])).not.toBe(timerAlarmKey('a',{...raw[0],id:'b:1:mix'}));
  });
  it('原生层只收到截止时间、标识和标签，暂停、移除和结束任务可撤销', () => {
    const list = begin(raw,{...timer,id:'2:egg',label:'加蛋'},3000);
    const payload = (timers: ActiveTimer[]) => JSON.parse(timerAlarmPayload('a',timers));
    expect(payload(list)).toEqual(list.map(t => ({ key:timerAlarmKey('a',t), label:t.label, at:t.endsAt })));
    expect(payload(adjust(list,timer.id,'toggle',5000))).toHaveLength(1);
    expect(payload(adjust(raw,timer.id,'delete',4000))).toEqual([]);
    expect(timerAlarmPayload(undefined,undefined)).toBe('[]');
    expect(timerAlarmPayload('a',list)).toBe(timerAlarmPayload('a',list.map(t=>tick(t,5000))));
  });
  it('恢复时拒绝零或负截止时间，保留已到期计时身份供前后台去重', () => {
    expect(readTimers([{...timer,endsAt:0},{...timer,id:'b',endsAt:-1}])).toEqual([]);
    expect(readTimers([tick(raw[0],15000)])[0].endsAt).toBe(11000);
    expect(readTimers([{...timer,running:true,remaining:0,endsAt:1000}])[0].running).toBe(false);
  });
});
