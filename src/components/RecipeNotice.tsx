import type { Recipe } from '../types/baking';

export function RecipeNotice({ recipe }: { recipe: Recipe }) {
  const { heatWarning, reviewNote } = recipe;
  if (!heatWarning && !reviewNote) return null;
  return (
    <aside className={'rounded-2xl p-3 text-sm leading-relaxed ' +
      (heatWarning ? 'bg-[#FDECEC] text-[#91241B]' : 'bg-[#FFF4DB] text-[#754008]')}>
      <strong>{heatWarning ? '制作方法待核对，请勿直接照做' : '配方待核对'}</strong>
      {heatWarning && <p>{heatWarning}</p>}
      {reviewNote && <p>{reviewNote}</p>}
    </aside>
  );
}
