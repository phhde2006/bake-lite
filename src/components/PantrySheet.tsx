import { useState } from 'react';
import { ArrowRight, Check, Clipboard, ShoppingBasket, Undo2 } from 'lucide-react';
import type { OvenProfile, Pantry, Recipe, RecipeTweakRecord } from '../types/baking';
import { getMoldOption } from '../utils/bakingMath';
import { emptyPantry, shoppingText, stockOptions, validStock } from '../utils/pantry';
import { BottomSheet } from './BottomSheet';
import './planning.css';

export type PantryTarget = {
  recipeId?: string;
  moldId?: string;
  useTweak?: boolean;
  apply?: (mid: string) => void;
};

type Props = {
  recipes: Recipe[];
  oven: OvenProfile;
  pantry?: Pantry;
  tweaks: Record<string, RecipeTweakRecord>;
  target: PantryTarget;
  onSave: (p: Pantry) => void;
  onClose: () => void;
  onStart: (rid: string, mid: string, useTweak: boolean) => void;
};

export function PantrySheet({ target, recipes, oven, tweaks, pantry = emptyPantry(), onSave, onClose, onStart }: Props) {
  const [recipeId, setRecipe] = useState(target.recipeId ?? pantry.lastRecipeId);
  const recipe = recipes.find(r => r.id === recipeId) ?? recipes.find(r => r.id === 'basque')!;
  const [moldId, setMold] = useState(target.moldId ?? pantry.lastMoldId);
  const [shopping, setShopping] = useState(false);
  const [copy, setCopy] = useState<'manual' | 'done' | null>(null);
  const [undo, setUndo] = useState<Pantry | null>(null);
  const [raw, setRaw] = useState<Record<string, string>>({});
  const active = tweaks[recipe.id];
  const log = target.useTweak ? active?.logs.find(l => l.id === active.activeLogId) : undefined;
  const choices = stockOptions(recipe, oven, pantry, log);
  const plan = choices.find(c => c.mid === moldId) ?? choices.find(c => c.mid === recipe.baseMoldId)!;
  const name = (mid: string) => getMoldOption(mid, oven.customMolds).name.replace('活底', '');
  const best = choices.find(c => c.ready);
  const bad = plan.rows.filter(r => !validStock(raw[r.key] ?? '', r.count));
  const invalid = bad.length > 0;
  const done = plan.gaps.filter(g => g.bought).length;
  const text = shoppingText(recipe.name, name(plan.mid), plan);
  const update = (key: string, value: string, count: boolean) => {
    setRaw(old => ({ ...old, [key]: value }));
    setCopy(null);
    if (!validStock(value, count)) return;
    setUndo(null);
    const stock = { ...pantry.stock };
    if (value === '') delete stock[key];
    else stock[key] = Number(value);
    onSave({ stock, bought: pantry.bought.filter(id => !id.includes('|' + key + '|')),
      lastRecipeId: recipe.id, lastMoldId: plan.mid });
  };
  const choose = (r: Recipe, mid: string) => {
    setRecipe(r.id);
    setMold(mid);
    setShopping(false);
    setCopy(null);
    setUndo(null);
    setRaw({});
    onSave({ ...pantry, lastRecipeId: r.id, lastMoldId: mid });
  };
  const clearHere = () => {
    setUndo(pantry);
    setRaw({});
    const stock = { ...pantry.stock };
    for (const item of plan.rows) delete stock[item.key];
    onSave({ ...pantry, stock, bought: pantry.bought.filter(id => !plan.rows.some(r => id.includes('|' + r.key + '|'))) });
  };
  const toggle = (id: string) => {
    setCopy(null);
    setUndo(null);
    onSave({ ...pantry, bought: pantry.bought.includes(id) ? pantry.bought.filter(k => k !== id) : [...pantry.bought, id] });
  };
  const copyList = async () => {
    try { await navigator.clipboard.writeText(text); setCopy('done'); }
    catch { setCopy('manual'); }
  };
  return <BottomSheet open title={shopping ? '采购单' : '备料试算'}
    subtitle={shopping ? recipe.name + ' · ' + name(plan.mid) : log ? '我的版本 · 已计入主糖微调' : '精选 30 款 · 按原方换算'}
    onClose={onClose}
    footer={<div className="plan-actions">
      <button disabled={invalid} onClick={() => { setShopping(!shopping); setCopy(null); }}>
        {shopping ? '回到库存' : <><ShoppingBasket size={17}/>采购单{plan.gaps.length ? ' · ' + plan.gaps.length : ''}</>}
      </button>
      {shopping ? <button className="primary" onClick={copyList}><Clipboard size={16}/>{copy === 'done' ? '已复制' : '复制清单'}</button>
      : <button className="primary" disabled={invalid} onClick={() => {
          if (target.apply) target.apply(plan.mid);
          else onStart(recipe.id, plan.mid, !!log);
          onClose();
        }}>{target.apply ? '带回配方' : '按此用量制作'}<ArrowRight size={16}/></button>}
    </div>}>
    <div className="plan-wrap">
      {!shopping ? <>
        {target.recipeId ? <h3 className="text-base font-bold">{recipe.name}</h3> :
          <select disabled={invalid} aria-label="选择试算配方" value={recipe.id} onChange={e => {
            const r = recipes.find(r => r.id === e.target.value)!;
            choose(r, r.baseMoldId);
          }}>
            {recipes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>}
        <div className="plan-tabs">
          {[...choices].reverse().map(c => <button type="button" key={c.mid} disabled={invalid}
            aria-pressed={plan.mid === c.mid} onClick={() => choose(recipe, c.mid)}>{name(c.mid)}</button>)}
        </div>
        <div className={'plan-hero' + (plan.ready && !invalid ? ' ready' : '')} aria-live="polite">
          <small>{name(plan.mid)} · {plan.scale} 倍用量</small>
          <strong>{invalid ? '有 ' + bad.length + ' 项输入需要修改' : plan.ready ? '库存够做这一份' :
            [plan.gaps.length ? '缺 ' + plan.gaps.length + ' 样' : '', plan.unknown.length ? plan.unknown.length + ' 项待盘点' : '',
              plan.manual.length ? plan.manual.length + ' 项需拆分' : ''].filter(Boolean).join(' · ')}</strong>
          {!invalid && best && best.mid !== plan.mid ?
            <button className="plan-link" onClick={() => choose(recipe, best.mid)}>库存可做 {name(best.mid)}，切换用量 →</button> :
            !invalid && plan.limit && plan.gaps.length ? <p>最先用完的是{plan.limit.name}，还缺 {plan.limit.missing}{plan.limit.unit}</p> :
            <p>{invalid ? '无效数字不会写入库存' : '空白表示未盘点，填 0 表示没有'}</p>}
        </div>
        <div className="flex justify-between items-center"><b>本次用量</b>
          {undo ? <button className="plan-link" onClick={() => { onSave(undo); setUndo(null); }}><Undo2 size={15}/>撤销清空</button>
          : <button className="plan-link" onClick={clearHere}>清空本方库存</button>}
        </div>
        <div className="plan-card">
          {plan.rows.map(r => {
            const wrong = bad.includes(r);
            const value = raw[r.key] ?? (r.have == null ? '' : String(r.have));
            return <label key={r.key} className="plan-row">
              <span><b>{r.name}</b>
                <small>用 {r.need}{r.unit}{r.exact !== r.need ? ' · 理论 ' + r.exact + r.unit : ''}{r.min !== r.need ? ' · 备 ' + r.min + r.unit : ''}</small>
                {r.manual && <small>组合总量，请逐项核对</small>}
                <small className={wrong || !!r.missing ? 'gap' : 'ok'}>{wrong ? (r.count ? '请输入 0 至 99999 的整数' : '最多 5 位整数、2 位小数') :
                  r.missing == null ? '' : r.missing > 0 ? '缺 ' + r.missing + r.unit : '已够'}</small>
              </span>
              <span className="plan-input">
                <input type="text" inputMode={r.count ? 'numeric' : 'decimal'} placeholder="库存" value={value}
                  aria-label={r.name + '库存'} aria-invalid={wrong}
                  onChange={e => update(r.key, e.target.value.trim(), r.count)}/>
                {r.unit}
              </span>
            </label>;
          })}
        </div>
        <p className="plan-note">库存保存在本机。同名、同单位的食材共用库存，开始制作不会自动扣减。整件按理论量向上备足，实际用量按配方取整。</p>
      </> : <>
        <div className={'plan-hero' + (plan.ready ? ' ready' : '')}>
          <small>已勾选 {done} / {plan.gaps.length}</small>
          <strong>{plan.ready ? '当前库存已备齐' : plan.gaps.length ? '采购 ' + plan.gaps.length + ' 样食材' : '还有食材需要核对'}</strong>
          <p>勾选只记录采购进度，入库后请更新库存。</p>
        </div>
        {plan.gaps.length > 0 && <div className="plan-card">
          {plan.gaps.map(i => <button type="button" className="plan-row" key={i.key} role="checkbox"
            aria-checked={i.bought} onClick={() => toggle(i.checkId)}>
            <span className="flex items-center gap-2"><i>{i.bought && <Check size={15}/>}</i>{i.name}</span>
            <b>{i.missing}{i.unit}</b>
          </button>)}
        </div>}
        {!!plan.unknown.length && <><b>待盘点 · 未计入缺口</b>
          <div className="plan-card">{plan.unknown.map(i => <div className="plan-row" key={i.key}>{i.name}<span>需备 {i.min}{i.unit}</span></div>)}</div></>}
        {plan.manual.map(i => <p className="plan-note" key={i.key}>{i.name}需拆分核对。</p>)}
        {copy === 'manual' && <label>请长按复制清单<textarea className="w-full p-3 mt-2 rounded-xl bg-white" rows={6} readOnly onFocus={e => e.currentTarget.select()} value={text}/></label>}
      </>}
    </div>
  </BottomSheet>;
}
