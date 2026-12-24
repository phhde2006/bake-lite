import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check } from 'lucide-react';
import type { FormulaSnapshot, MealPlan, Recipe } from '../types/baking';
import { arrangeTasks, defaultPlan, minuteString, planTasks } from '../utils/mealPlan';
import { BottomSheet } from './BottomSheet';
import './planning.css';

export type PlanProps = {
  plan?: MealPlan;
  onPlan: (p: MealPlan) => void;
};

function stamp(ms: number) {
  return minuteString(new Date(ms)).slice(5).replace('-', '/').replace('T', ' ');
}

export function MealPlanner({ recipe, formula, plan, onPlan, compact }: PlanProps & {
  recipe: Recipe; formula: FormulaSnapshot; compact?: boolean
}) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [draft, setDraft] = useState<MealPlan>(() => plan ?? defaultPlan(Date.now()));
  const [raw, setRaw] = useState<Record<string, string>>({});
  const tasks = useMemo(() => planTasks(recipe, formula), [recipe, formula]);
  const resolved = arrangeTasks(tasks, draft, now);
  const saved = plan && arrangeTasks(tasks, plan, now);
  const invalid = Object.values(raw).some(v => v !== '' && (!/^\d{1,5}$/.test(v) || Number(v) > 10080));
  const valid = !invalid && resolved.target !== undefined;
  const ready = valid && resolved.start !== undefined;
  const update = (id: string, val: string) => {
    setRaw(old => ({ ...old, [id]: val }));
    const minutes = { ...draft.minutes };
    if (val === '') delete minutes[id];
    else if (/^\d{1,5}$/.test(val) && Number(val) <= 10080) minutes[id] = Number(val);
    setDraft({ ...draft, minutes });
  };
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, [open]);
  return <>
    <button type="button" className={compact ? 'plan-link self-start' : 'plan-entry flex-1'} onClick={() => {
      setNow(Date.now()); setDraft(plan ?? defaultPlan(Date.now())); setRaw({}); setOpen(true);
    }}>
      <CalendarClock size={18}/><span>几点能吃{plan && <small className="block font-normal">
        {saved?.remaining === 0 ? '已完成' : saved?.start !== undefined ? stamp(saved.start) + ' 开工' : '待补时间'}
      </small>}</span>
    </button>
    <BottomSheet open={open} title="几点能吃" subtitle={recipe.name + ' · ' + formula.moldName}
      onClose={() => setOpen(false)} footer={<div className="plan-actions">
        <button onClick={() => { setDraft(defaultPlan(Date.now())); setRaw({}); }}>重新计划</button>
        <button className="primary" disabled={!valid} onClick={() => { onPlan(draft); setOpen(false); }}>
          {resolved.missing ? '保存草稿' : '保存计划'}
        </button>
      </div>}>
      <div className="plan-wrap">
        <label className="font-bold">希望完成时间
          <input className="mt-1" type="datetime-local" value={draft.target}
            onChange={e => setDraft({ ...draft, target: e.target.value })}/>
        </label>
        <div className={'plan-hero' + (ready && !resolved.late ? ' ready' : '')} aria-live="polite">
          <small>剩余 {resolved.remaining} 段 · 已完成的部分不再计时</small>
          <strong>{invalid ? '分钟数请填 0 到 10080 的整数' : !valid ? '请选择有效日期和时间' :
            !resolved.remaining ? '已全部完成' : !ready ? '还有 ' + resolved.missing + ' 段待确认' :
            (resolved.late ? '原定开工 ' : '最晚开工 ') + stamp(resolved.start!)}</strong>
          {resolved.remaining > 0 && valid && <p>{ready ? '预计还需 ' : '已知用时 '}{resolved.minutes} 分钟</p>}
          {resolved.late && ready && <button className="plan-link"
            onClick={() => {
              const current = Date.now();
              const next = arrangeTasks(tasks, draft, current);
              setNow(current);
              setDraft({ ...draft, target: minuteString(new Date(next.earliest!)) });
            }}>从现在重排 · 预计 {stamp(resolved.earliest!)} 完成</button>}
        </div>
        {tasks.some(t => t.kind === '预热' || t.parallelGroup) && <label className="flex gap-2 items-center py-1">
          <input type="checkbox" className="w-5 h-5 accent-[#98451b]" checked={draft.parallel}
            onChange={e => setDraft({ ...draft, parallel: e.target.checked })}/>
          {tasks.some(t=>t.parallelGroup) ? '分开浸泡的食材同时开始计时' : '预热与接下来的备料同时进行'}
        </label>}
        <p className="plan-note">勾选已完成的环节。操作预留可改，未写明用时的步骤请补充分钟数。无需额外时间可填 0。这里只调整计划，制作时的计时器保持原时长。</p>
        <div className="plan-card">
          {resolved.rows.map(row => {
            const edited = Object.hasOwn(draft.minutes, row.id);
            return <div className="plan-row" key={row.id}>
              <button type="button" className="flex gap-2 items-center min-w-0 text-left flex-1"
                role="checkbox" aria-checked={row.done} aria-label={'完成 ' + row.label}
                onClick={() => setDraft({ ...draft, done: row.done ? draft.done.filter(id => id !== row.id) : [...draft.done, row.id] })}>
                <i>{row.done && <Check size={16}/>}</i>
                <span className={row.done ? 'opacity-60 line-through' : ''}>
                  <small>{row.done ? '已完成' : ready ? stamp(resolved.start! + row.offset * 60000) : '第 ' + row.step + ' 步'} · {row.kind}</small>
                  <b>{row.label}</b>
                  {!row.done && <small className={row.minutes === undefined ? 'gap' : ''}>
                    {edited ? '个人预留' : row.source === '预留' ? '预留估算' : row.source === '计时' ? '按计时向上取整' : '待确认'}
                  </small>}
                </span>
              </button>
              <label className="plan-input">
                <input type="text" inputMode="numeric" className="max-w-[67px]" aria-label={row.label + '分钟'}
                  value={raw[row.id] ?? (row.minutes == null ? '' : String(row.minutes))}
                  onChange={e => update(row.id, e.target.value)} placeholder={row.minutes == null ? '待填' : String(row.minutes)} disabled={row.done}/>
                分
              </label>
            </div>;
          })}
        </div>
        <p className="plan-note">按本地时区倒排，跨日会标注日期。请核对实际发酵和冷却状态，本计划不设置系统闹钟。</p>
      </div>
    </BottomSheet>
  </>;
}
