import type { FormulaSnapshot, MealPlan, Recipe } from '../types/baking';
import { parallelSoak } from './recipeModel';

export type PlanTask = {
  id: string;
  step: number;
  label: string;
  minutes?: number;
  kind: '操作' | '等待' | '预热' | '烘烤' | '摆盘';
  source: '计时' | '预留' | '待确认';
  parallelGroup?: string;
};

// 这些是可修改的操作预留量，均不作为食谱计时器。未列出的操作要求用户确认。
const hands: Record<string, number[]> = {
  chiffon: [5, 5, 0, 2, 2, 1], basque: [4, 6, 4, 1], cookie: [10, 6, 5],
  pudding: [8, 6, 2], tiramisu: [8, 1, 13], swiss_roll: [8, 6, 3, 8],
  sponge_cake: [10, 4, 6], pound_cake: [10, 8, 3], brownie: [8, 6, 2], madeleine: [8, 4, 3],
  japanese_cheesecake: [8, 6, 12], ny_cheesecake: [6, 10, 4], matcha_basque: [8, 7, 2],
  danish_butter_cookie: [7, 9, 2], choc_chip_cookie: [6, 8, 2], financier: [8, 7, 3],
  palmier: [6, 2], choux_puff: [10, 6, 4, 10], egg_tart: [8, 2], apple_pie: [10, 10, 12],
  lemon_tart: [6, 15], creme_brulee: [10, 3], panna_cotta: [5, 7], strawberry_mousse: [7, 10, 13],
  milk_toast: [20, 2, 2], scone: [10, 6], bagel: [15, 10], garlic_bun: [10, 3],
  snow_crisp: [7, 10], nama_chocolate: [10, 4]
};
const after: Record<string, [number, string][]> = {
  basque: [[4,'出炉放凉']], matcha_basque: [[3,'出炉放凉']], pudding: [[3,'放凉冷藏']],
  japanese_cheesecake: [[3,'出炉放凉']], ny_cheesecake: [[3,'冷藏过夜']], swiss_roll: [[3,'晾至温热']],
  danish_butter_cookie: [[3,'放凉']], brownie: [[3,'彻底放凉']], palmier: [[2,'彻底放凉']],
  choux_puff: [[3,'泡芙壳放凉']], lib_381: [[2,'馅料冷藏定型'], [3,'泡芙壳放凉']],
  lib_135: [[2,'冷藏过夜']], lib_403: [[4,'蒸好后放凉']], lib_420: [[4,'抹茶糊冷却后再加馅']],
  lib_433: [[3,'第一次烤后放凉']], lib_478: [[3,'其余各层蒸制与冷却（核对轮次）']],
  lib_451: [[5,'蒸好后稍放凉']],
  milk_toast: [[3,'脱模晾凉']], snow_crisp: [[2,'冷却定型']]
};

// 原文明确有放凉，未给出独立时长。放在末段烘烤之后、下一次冷藏或组装之前。
const coolAfterBake: Record<string,string> = {
  lib_001:'蛋糕放凉', lib_002:'蛋糕放凉', lib_006:'蛋糕片倒扣放凉', lib_007:'蛋糕片晾凉', lib_008:'蛋糕体放凉',
  lib_010:'蛋糕放凉', lib_014:'虎皮放凉', lib_021:'脱模放凉', lib_023:'倒扣放凉', lib_029:'蛋糕放凉',
  lib_043:'饼底放凉', lib_063:'曲奇放凉', lib_082:'焦糖冷却定型', lib_091:'出炉放凉',
  lib_098:'挞放凉', lib_103:'出炉放凉',
  lib_106:'酥皮放凉', lib_123:'泡芙壳放凉', lib_130:'放凉至室温', lib_132:'饼壳放凉',
  lib_133:'饼壳放凉', lib_134:'饼壳放凉', lib_302:'倒扣放凉', lib_303:'倒扣放凉',
  lib_314:'蛋糕放凉', lib_320:'倒扣脱模放凉', lib_321:'出炉放凉', lib_367:'酥皮放凉',
  lib_375:'饼干放凉', lib_378:'出炉晾凉', lib_384:'泡芙壳放凉', lib_394:'饼壳放凉',
  lib_396:'饼壳放凉', lib_425:'肉桂卷降温'
};
const repeatFolds: Record<string, number> = { lib_100: 3, lib_103: 2, lib_367: 2 };

export function planTasks(r: Recipe, formula: FormulaSnapshot): PlanTask[] {
  const items: PlanTask[] = [];
  const add = (id: string, step: number, label: string, kind: PlanTask['kind'], minutes?: number,
    source: PlanTask['source'] = minutes == null ? '待确认' : '预留') => {
    const parallelGroup = source === '计时' && parallelSoak(r.id,step) ? 'soak:' + step : undefined;
    items.push({ id, step, label, minutes, kind, source, parallelGroup });
  };
  const hasHeat = formula.timers.some(t => t.role === 'preheat');
  const bakeTimers = formula.timers.filter(t => t.role === 'main' || t.role === 'stage');
  const lastBake = bakeTimers[bakeTimers.length - 1];
  for (const s of r.steps) {
    const step = s.index;
    const timers = formula.timers.filter(t => t.step === step);
    const timerRow = (t: typeof timers[number]) => add('time:' + t.id, step, t.label,
      t.role === 'preheat' ? '预热' : (t.role === 'main' || t.role === 'stage') ? '烘烤' :
      /打发|搅拌|翻炒|切碎/.test(t.label) ? '操作' : '等待', Math.ceil(t.seconds / 60), '计时');
    const preheat = () => {
      add('heat:' + step, step, r.heatSource === 'airFryer' ? '预热空气炸锅' : '预热烤箱', '预热');
    };
    const firstBake = bakeTimers[0];
    const needsPreheat = !hasHeat && firstBake?.step === step;
    if (needsPreheat && timers[0] === firstBake) preheat();
    for (const t of timers.filter(t => t.role === 'preheat')) timerRow(t);
    const hand = hands[r.id]?.[step - 1];
    if (hand !== 0 || !timers.length) add('hand:' + step, step,
      timers.length ? s.phase + ' · 操作' : s.phase, '操作', hand);
    const waits = after[r.id]?.filter(([n]) => n === step) ?? [];
    for (const t of timers.filter(t => t.role !== 'preheat')) {
      if (needsPreheat && timers[0] !== firstBake && t === firstBake) preheat();
      if (t.label.includes('冷藏') && waits.length) {
        for (const [, label] of waits.splice(0)) add('wait:' + step, step, label, '等待');
      }
      timerRow(t);
      if (repeatFolds[r.id] === step && t.label.includes('冷藏')) {
        add('repeat:' + step, step, '重复擀折与冷藏（核对其余轮次）', '等待');
      }
      if (t === lastBake && coolAfterBake[r.id]) {
        add('cool:' + step, step, coolAfterBake[r.id], '等待');
      }
    }
    if (r.id === 'milk_toast' && step === 2) {
      add('shape', step, '排气、分割、整形', '操作', 10);
      add('rise', step, '二发至 8.5 分满', '等待');
    }
    for (const [, label] of waits) add('wait:' + step, step, label, '等待');
  }
  add('plate', r.steps.length, r.id === 'tiramisu' ? '筛粉与摆盘' : '收尾与摆盘', '摆盘', r.id === 'tiramisu' ? 1 : 3);
  return items;
}

export function minuteString(date: Date): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate()) + 'T' +
    pad(date.getHours()) + ':' + pad(date.getMinutes());
}

const validTime = (s: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) && minuteString(new Date(s)) === s;
export function defaultPlan(now: number): MealPlan {
  const target = new Date(now);
  target.setHours(18, 0, 0, 0);
  if (target.getTime() <= now) target.setDate(target.getDate() + 1);
  return { target: minuteString(target), minutes: {}, done: [], parallel: true };
}

// 并行预热只和后面的操作重叠，遇到等待、烘烤或收尾就合流。
export function arrangeTasks(tasks: PlanTask[], plan: MealPlan, now: number) {
  let cursor = 0;
  let heating = 0;
  let missing = 0;
  const starts = new Map<string,number>();
  const rows = tasks.map(t => {
    const minutes = plan.minutes[t.id] ?? t.minutes;
    const done = plan.done.includes(t.id);
    if (done) return { ...t, minutes, done, offset: -1 };
    if (minutes === undefined || !Number.isFinite(minutes) || minutes < 0) missing++;
    if (t.kind !== '操作') cursor = Math.max(cursor, heating);
    const group = plan.parallel ? t.parallelGroup : undefined;
    const offset = group ? starts.get(group) ?? cursor : cursor;
    if (group) {
      starts.set(group,offset);
      cursor = Math.max(cursor,offset + (minutes ?? 0));
    } else if (plan.parallel && t.kind === '预热') heating = cursor + (minutes ?? 0);
    else cursor += minutes ?? 0;
    return { ...t, minutes, done, offset };
  });
  const minutes = Math.max(cursor, heating);
  const target = validTime(plan.target) ? new Date(plan.target).getTime() : undefined;
  const start = !missing && target !== undefined ? target - minutes * 60000 : undefined;
  const earliest = start === undefined ? undefined : (Math.ceil(now / 60000) + minutes) * 60000;
  const late = !!(start !== undefined && start < Math.floor(now / 60000) * 60000 && minutes > 0);
  return { rows, minutes, start, target, earliest, late, missing, remaining: rows.filter(t => !t.done).length };
}

export function readPlans(value: unknown, recipes: Map<string, Recipe>): Record<string, MealPlan> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const entries = Object.entries(value).flatMap(([id, raw]): [string, MealPlan][] => {
    if (!recipes.has(id) || !raw || typeof raw !== 'object') return [];
    const p = raw as Partial<MealPlan>;
    if (typeof p.target !== 'string' || !validTime(p.target)) return [];
    const minutes = Object.fromEntries(Object.entries(p.minutes ?? {}).filter(([k, v]) =>
      k && Number.isInteger(v) && v >= 0 && v <= 10080));
    const done = Array.isArray(p.done) ? [...new Set(p.done.filter(k => typeof k === 'string'))] : [];
    return [[id, { target: p.target, minutes, done, parallel: p.parallel === true }]];
  });
  return Object.fromEntries(entries);
}
