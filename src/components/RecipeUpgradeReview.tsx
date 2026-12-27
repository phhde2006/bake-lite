import { useState } from 'react';
import type { CookingSession, OvenProfile, Recipe } from '../types/baking';
import { getAllMoldCatalog } from '../utils/bakingMath';
import { createFormula } from '../utils/formula';
import { recipeHistory, RECIPE_REVISION } from '../utils/recipeHistory';

type Props = {
  session: CookingSession;
  recipe: Recipe;
  oven: OvenProfile;
  onUpdate: (patch: Partial<CookingSession>) => void;
};

export function RecipeUpgradeReview({ session, recipe, oven, onUpdate }: Props) {
  const [step, setStep] = useState(session.stepIdx);
  const old = session.legacyProgress!;
  const history = recipeHistory(recipe.id)!;
  const removed = history.ingredients.filter(([id]) =>
    old.checkedIngredientIds.includes(id) && !session.checkedIngredientIds.includes(id));
  const hasMold = Object.hasOwn(getAllMoldCatalog(oven.customMolds), session.moldId);
  const moldId = hasMold ? session.moldId : recipe.baseMoldId;
  const formula = createFormula(recipe, moldId, oven);
  return (
    <div className="min-h-0 flex-1 flex flex-col">
      <header className="px-4 py-3 bg-white border-b border-[#E8DDD0] flex items-center justify-between gap-3">
        <h1 className="font-extrabold text-lg">续做前核对配方</h1>
        <button type="button" className="min-h-11 px-3 rounded-xl bg-[#F3EAE0] text-sm font-bold"
          onClick={() => onUpdate({ suspended:true })}>暂停，稍后核对</button>
      </header>
      <main className="flex-1 overflow-y-auto p-4 space-y-3 text-sm leading-relaxed">
        <h2 className="font-bold text-base">{recipe.name} · {formula.moldName}</h2>
        <div className="bg-[#FFF4DB] text-[#754008] rounded-2xl p-3 space-y-1">
          <p>配方已更新。上次做到第 {old.stepIdx + 1} 步（共 {history.steps} 步），新版共 {recipe.steps.length} 步。请核对用量和续做位置。</p>
          {!!removed.length && <p>已取消旧勾选（食材或单位有变）{removed.map(i => i[1]).join('、')}。请重新称量。</p>}
          {!hasMold && <p>旧模具已删除，以下按原方模具换算。</p>}
          {!!session.timers?.length && <p>原有 {session.timers.length} 个计时器会继续保留。</p>}
        </div>
        <section className="bg-white border border-[#E8DDD0] p-3 rounded-2xl space-y-1">
          <h3 className="font-bold">新版用量 · 已勾选的也请复秤</h3>
          {formula.quantities.map(i => (
            <div key={i.id} className="flex justify-between gap-2 py-1">
              <span>{session.checkedIngredientIds.includes(i.id) ? '✓ ' : ''}{i.name}</span>
              <span className="shrink-0 tabular-nums">{i.amount}{i.unit}</span>
            </div>
          ))}
          {old.snapshot && <details className="text-xs text-[#6E5E52] leading-6">
            <summary className="font-bold">查看旧快照 · {old.snapshot.moldName}</summary>
            {old.snapshot.quantities.map(q => <p key={q.id}>{q.name} {q.amount}{q.unit}</p>)}
          </details>}
        </section>
        <fieldset className="space-y-2">
          <legend className="font-bold">选择从哪一步继续</legend>
          {recipe.steps.map((s,i) => (
            <label key={s.index} className={'flex gap-2 p-3 rounded-2xl border ' +
              (i === step ? 'border-[#9E4615] bg-[#FDF0E5]' : 'border-[#E8DDD0] bg-white')}>
              <input type="radio" name="resume-step" checked={i === step} onChange={() => setStep(i)} />
              <span><strong>第 {s.index} 步 · {s.phase}</strong><br />{s.instruction}</span>
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-[#6E5E52]">确认后按新版原方继续，旧快照及历史微调仍保留。</p>
      </main>
      <footer className="p-3 bg-white border-t border-[#E8DDD0]">
        <button type="button" className="w-full min-h-12 rounded-xl bg-bake-primary-deep text-white font-bold"
          onClick={() => onUpdate({ recipeRevision:RECIPE_REVISION, snapshot:formula, moldId, stepIdx:step,
            replay:false, useMyTweak:false, sourceLogId:undefined })}>
          已核对，从第 {step + 1} 步继续
        </button>
      </footer>
    </div>
  );
}
