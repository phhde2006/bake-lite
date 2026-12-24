import type { FormulaSnapshot } from '../types/baking';

type Edits = Record<string, string>;

export function applyMeasurements(base: FormulaSnapshot, edits: Edits): FormulaSnapshot | null {
  let invalid = false;
  function value(id: string, fallback: number, seconds: boolean) {
    const text = edits[id];
    if (!text) return fallback;
    const good = seconds ? /^\d{1,6}$/.test(text) && Number(text) > 0 : /^\d{1,6}(?:\.\d{1,2})?$/.test(text);
    if (!good) invalid = true;
    return Number(text);
  }
  const quantities = base.quantities.map(q => ({ ...q, amount: value('q:' + q.id, q.amount, false) }));
  const timers = base.timers.map(t => ({ ...t, seconds: value('t:' + t.id, t.seconds, true) }));
  return invalid ? null : { ...base, quantities, timers };
}

type Props = {
  base: FormulaSnapshot;
  sugarId?: string;
  edits: Edits;
  onChange: (values: Edits) => void;
};

export function FinishDetails({ base, edits, sugarId, onChange }: Props) {
  const input = (id: string, label: string, unit: string, initial: number, seconds: boolean) =>
    <label className="plan-row" key={id}>
      <span>{label}</span>
      <span className="plan-input">
        <input type="text" inputMode={seconds ? 'numeric' : 'decimal'} aria-label={label + (seconds ? '实际秒数' : '实际用量')}
          placeholder={String(initial)} value={edits[id] ?? ''} onChange={e => onChange({ ...edits, [id]: e.target.value.trim() })}/>
        {unit}
      </span>
    </label>;
  return <details className="plan-card p-3 text-sm">
    <summary className="cursor-pointer font-bold text-[#844019]">核对其他用量和分段时间</summary>
    <p className="plan-note mt-2">留空沿用本次用量与计时。这里的改动保存在本炉记录中，可在「完美定版」后复刻。</p>
    {base.quantities.filter(q => q.id !== sugarId).map(q => input('q:' + q.id, q.name, q.unit, q.amount, false))}
    {base.timers.filter(t => t.role !== 'main').map(t => input('t:' + t.id, t.label, '秒', t.seconds, true))}
    {Object.values(edits).some(Boolean) && <button type="button" className="plan-link" onClick={() => onChange({})}>还原这些用量和计时</button>}
  </details>;
}
