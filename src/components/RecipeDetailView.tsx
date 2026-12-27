import { isPreviewSnapshot } from '../utils/recipeHistory';
import { hasBakeStages, ingredientUseSteps } from '../utils/recipeModel';
import { MealPlanner, type PlanProps } from './MealPlanner';
import { createFormula } from '../utils/formula';
import { ShoppingBasket } from 'lucide-react';
import type { PantryTarget } from './PantrySheet';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, Check, Flame, ImagePlus, Loader2, RotateCcw, Sparkles, Star, Trash2 } from 'lucide-react';
import type { AiServiceConfig, BakeWork, MoldId, OvenProfile, Recipe, RecipeTweakRecord } from '../types/baking';
import {
  SERVING_IDS,
  calculateRecommendedBakeParams,
  getMoldOption,
  getMoldScaleFactor,
  isPortionRecipe,
  scaleIngredient
} from '../utils/bakingMath';
import { AiAbortError, generateCoverForRecipe } from '../utils/aiRecipeService';
import { compressImageFileToDataUrl, formatTodayYMD } from '../utils/imageUtils';
import { BottomSheet } from './BottomSheet';
import { RecipeCover } from './RecipeCover';
import { RecipeNotice } from './RecipeNotice';

interface RecipeDetailViewProps extends PlanProps {
  recipe: Recipe;
  oven: OvenProfile;
  aiConfig?: AiServiceConfig;
  tweakRecord?: RecipeTweakRecord;
  recipeWorks: BakeWork[];
  onBack: () => void;
  onDeleteCustomRecipe?: (recipeId: string) => void;
  onUpdateCustomRecipeCover?: (recipeId: string, coverImage: string) => void;
  onAddWork: (work: BakeWork) => void;
  onGoWorksTab: () => void;
  onStartCooking: (moldId: MoldId, useMyTweak: boolean, checkedIds: string[]) => void;
  onPantry?: (target: PantryTarget) => void;
  onToast: (msg: string) => void;
}

export const RecipeDetailView: React.FC<RecipeDetailViewProps> = ({
  recipe,
  oven,
  aiConfig,
  tweakRecord,
  recipeWorks,
  onBack,
  onDeleteCustomRecipe,
  onUpdateCustomRecipeCover,
  onAddWork,
  onGoWorksTab,
  onStartCooking,
  onPantry, plan, onPlan,
  onToast
}) => {
  const selectedLog = tweakRecord
    ? tweakRecord.logs.find((l) => l.id === tweakRecord.activeLogId) ?? tweakRecord.logs[0]
    : null;

  const activeTweakLog = selectedLog?.snapshot && isPreviewSnapshot(selectedLog.snapshot, recipe) ? null : selectedLog;
  const [useMyTweak, setUseMyTweak] = useState<boolean>(Boolean(activeTweakLog));
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [workRating, setWorkRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [workNote, setWorkNote] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [generatingCover, setGeneratingCover] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      coverAbortRef.current?.abort();
    };
  }, []);

  const canGenerateAiCover = Boolean(
    recipe.isAiGenerated &&
      onUpdateCustomRecipeCover &&
      aiConfig?.imageBaseUrl?.trim() &&
      aiConfig?.imageApiKey?.trim()
  );

  const handleRegenerateCover = async () => {
    if (!aiConfig || !onUpdateCustomRecipeCover) return;
    if (generatingCover) {
      coverAbortRef.current?.abort();
      coverAbortRef.current = null;
      setGeneratingCover(false);
      return;
    }
    const controller = new AbortController();
    coverAbortRef.current = controller;
    setGeneratingCover(true);
    try {
      const img = await generateCoverForRecipe(recipe, aiConfig, controller.signal);
      if (img) {
        onUpdateCustomRecipeCover(recipe.id, img);
        onToast('已配好实拍成品图');
      } else {
        onToast('封面暂时没画出来，稍后再点一次试试');
      }
    } catch (err) {
      if (!(err instanceof AiAbortError)) {
        onToast('封面生成受阻，请检查网络后重试');
      }
    } finally {
      if (coverAbortRef.current === controller) {
        coverAbortRef.current = null;
      }
      setGeneratingCover(false);
    }
  };

  const isCulinary = isPortionRecipe(recipe);

  // 烘焙配方合并自定义常备模具；家常料理仅提供 1人食 / 2人份 / 4人份 切换
  const availableMoldIds = useMemo(() => {
    if (isCulinary) return [...SERVING_IDS];
    const customIds = (oven.customMolds ?? []).map((m) => m.id);
    const merged = [...recipe.supportedMoldIds, ...customIds];
    return Array.from(new Set(merged));
  }, [isCulinary, recipe.supportedMoldIds, oven.customMolds]);

  const orderedMolds = useMemo(() => {
    if (isCulinary) return availableMoldIds;
    return [...availableMoldIds].sort((a, b) => {
      const aDef = a === oven.defaultMoldId ? 2 : oven.ownedMoldIds.includes(a) ? 1 : 0;
      const bDef = b === oven.defaultMoldId ? 2 : oven.ownedMoldIds.includes(b) ? 1 : 0;
      return bDef - aDef;
    });
  }, [isCulinary, availableMoldIds, oven.ownedMoldIds, oven.defaultMoldId]);

  const initialMold: MoldId = isCulinary
    ? (availableMoldIds.includes(recipe.baseMoldId) ? recipe.baseMoldId : 'serving_2')
    : activeTweakLog && availableMoldIds.includes(activeTweakLog.moldId)
      ? activeTweakLog.moldId
      : availableMoldIds.includes(oven.defaultMoldId)
        ? oven.defaultMoldId
        : recipe.baseMoldId;

  const [selectedMoldId, setSelectedMoldId] = useState<MoldId>(initialMold);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const uses = useMemo(() => ingredientUseSteps(recipe), [recipe]);

  const formula = useMemo(() => createFormula(recipe, selectedMoldId, oven, useMyTweak ? activeTweakLog : null),
    [recipe, selectedMoldId, oven, useMyTweak, activeTweakLog]);
  const scaleFactor = getMoldScaleFactor(recipe.baseMoldId, selectedMoldId, oven.customMolds);
  const scaledIngredients = useMemo(
    () =>
      recipe.ingredients.map((ing) =>
        scaleIngredient(ing, scaleFactor, useMyTweak ? activeTweakLog : null)
      ),
    [recipe.ingredients, scaleFactor, useMyTweak, activeTweakLog]
  );

  const bakeParams = calculateRecommendedBakeParams(recipe, oven, activeTweakLog, useMyTweak);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const url = await compressImageFileToDataUrl(file, 840, 0.78);
      setPhotoDataUrl(url);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '读取图片失败');
    } finally {
      setCompressing(false);
    }
  };

  const handleSaveRecipeWork = () => {
    if (!photoDataUrl) {
      onToast('请先拍一张或选择成品照片');
      return;
    }
    const moldLabel = getMoldOption(selectedMoldId, oven.customMolds).name.replace('活底', '');
    onAddWork({
      id: `work_${Date.now()}`,
      title: recipe.name,
      recipeId: recipe.id,
      recipeName: recipe.name,
      moldName: moldLabel,
      createdAt: formatTodayYMD(),
      rating: workRating,
      photoDataUrl,
      note: workNote.trim() || `跟着「${recipe.name}」教程完成的作品！`
    });
    setPhotoDataUrl('');
    setWorkNote('');
    setWorkRating(5);
    setUploadOpen(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#FBF6EE]">
      {/* 极简顶栏 */}
      <header className="px-4 py-2.5 border-b border-[#E8DDD0] flex items-center justify-between gap-2 shrink-0 bg-[#FBF6EE]">
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 px-3.5 rounded-xl bg-white border border-[#E8DDD0] text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>返回</span>
        </button>
        <h1 className="text-sm font-extrabold truncate flex-1 text-center">{recipe.name}</h1>
        {recipe.isAiGenerated && onDeleteCustomRecipe ? (
          <button
            type="button"
            onClick={() => onDeleteCustomRecipe(recipe.id)}
            aria-label="删除AI配方"
            className="min-h-11 min-w-11 rounded-xl bg-[#FDECEC] text-[#B83227] flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        ) : (
          <span className="text-xs font-bold text-[#6E5E52] shrink-0 tabular-nums px-1">
            {recipe.steps.length} 步
          </span>
        )}
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar pb-28">
        <div className="relative">
          <RecipeCover recipe={recipe} className="w-full h-44" eager />
          {canGenerateAiCover && (
            <button
              type="button"
              onClick={() => void handleRegenerateCover()}
              className={`absolute bottom-2.5 right-3 min-h-11 px-3.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer active:scale-95 ${
                generatingCover
                  ? 'bg-[#2B1F17]/88 text-white'
                  : !recipe.coverImage
                    ? 'bg-[#9E4615] text-white'
                    : 'bg-[#2B1F17]/75 text-white'
              }`}
            >
              {generatingCover ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>配图中 · 点取消</span>
                </>
              ) : (
                <>
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{recipe.coverImage ? '换封面图' : 'AI 配实拍图'}</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="px-4 py-3.5 space-y-3">
          <RecipeNotice recipe={recipe} />
          {/* 原版 vs 微调版切换 */}
          {activeTweakLog && (
            <div className="p-1 rounded-2xl bg-[#F3EAE0] grid grid-cols-2 gap-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => { if (!useMyTweak) setCheckedIds([]); setUseMyTweak(true); }}
                className={`min-h-11 rounded-xl flex items-center justify-center gap-1 cursor-pointer ${
                  useMyTweak ? 'bg-bake-primary-deep text-white' : 'text-[#6E5E52]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>我的版本</span>
              </button>
              <button
                type="button"
                onClick={() => { if (useMyTweak) setCheckedIds([]); setUseMyTweak(false); }}
                className={`min-h-11 rounded-xl cursor-pointer ${
                  !useMyTweak ? 'bg-white text-[#2B1F17]' : 'text-[#6E5E52]'
                }`}
              >
                原版
              </button>
            </div>
          )}

          {/* 精简温控条 */}
          {bakeParams && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-[#FDF0E5] border border-[#F2C9A8] flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#9E4615] flex items-center gap-1">
                <Flame className="w-4 h-4" />
                <span>
                  {bakeParams.source === 'tweak'
                    ? '微调温控'
                    : bakeParams.source === 'oven'
                      ? '已校准温差'
                      : recipe.heatSource === 'airFryer' ? '空气炸锅' : '参考烘烤'}
                </span>
              </span>
              <span className="text-base font-black text-[#C45D22] tabular-nums">
                {bakeParams.recommendedTemp}℃ · {hasBakeStages(recipe) ? '分段共 ' : ''}{bakeParams.recommendedMins}分
              </span>
            </div>
          )}

          {/* 模具 / 份量换算 */}
          <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold">{isCulinary ? '份量换算' : '模具换算'}</h2>
              <span className="text-xs text-[#6E5E52] tabular-nums">×{scaleFactor.toFixed(2)}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {orderedMolds.map((mid) => {
                const m = getMoldOption(mid, oven.customMolds);
                const selected = selectedMoldId === mid;
                const owned = !isCulinary && oven.ownedMoldIds.includes(mid);
                return (
                  <button
                    key={mid}
                    type="button"
                    onClick={() => { if (mid !== selectedMoldId) setCheckedIds([]); setSelectedMoldId(mid); }}
                    className={`min-h-11 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      selected
                        ? 'bg-[#9E4615] text-white border-[#9E4615]'
                        : 'bg-[#FBF6EE] text-[#2B1F17] border-[#E8DDD0]'
                    }`}
                  >
                    {m.name.replace('活底', '')}
                    {!isCulinary && m.isCustom && !selected ? ' · 自添' : owned && !selected ? ' · 有' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2">
            {onPantry && <button type="button" className="plan-entry flex-1" onClick={() => onPantry({
              recipeId: recipe.id, moldId: selectedMoldId, useTweak: useMyTweak,
              apply: mid => { if (mid !== selectedMoldId) setCheckedIds([]); setSelectedMoldId(mid); }
            })}>
              <ShoppingBasket size={18}/>备料试算
            </button>}
            <MealPlanner recipe={recipe} formula={formula} plan={plan} onPlan={onPlan}/>
          </div>
          {/* 称重备料清单 */}
          <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold">
                配料（{checkedIds.length}/{scaledIngredients.length}）
              </h2>
              {checkedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedIds([])}
                  className="text-xs text-[#6E5E52] flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>重置</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-[#F0E7DB]">
              {scaledIngredients.map((item) => {
                const checked = checkedIds.includes(item.ingredient.id);
                const indices = uses.get(item.ingredient.id) ?? [];
                return (
                  <button
                    key={item.ingredient.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleCheck(item.ingredient.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left [overflow-wrap:anywhere] cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                          checked
                            ? 'bg-[#2D7452] border-[#2D7452] text-white'
                            : 'border-[#C9BBAE] bg-[#FBF6EE]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-bold ${
                            checked ? 'line-through text-[#9A8A7D]' : 'text-[#2B1F17]'
                          }`}
                        >
                          {item.ingredient.name}
                          {item.tweakDeltaLabel && (
                            <span className="ml-1.5 px-1.5 py-0.2 rounded bg-[#FDF0E5] text-[#9E4615] text-xs">
                              {item.tweakDeltaLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#854019] mt-0.5">
                          {!indices.length ? '步骤未指明，请核对' : '第 ' + indices.join('、') + ' 步' + (indices.length > 1 ? ' · 共用一份' : '')}
                        </div>
                        {item.hint && (
                          <div className="text-xs text-[#6E5E52] mt-0.5">{item.hint}</div>
                        )}
                      </div>
                    </div>
                    <span
                      className={`text-base font-extrabold tabular-nums shrink-0 max-w-[45%] ${
                        checked ? 'text-[#9A8A7D]' : 'text-[#2B1F17]'
                      }`}
                    >
                      {indices.length > 1 && '总量'}{item.display}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[#E8DDD0] flex flex-wrap gap-1.5 text-xs">
              {recipe.tools.map((t) => (
                <span key={t} className="px-2 py-0.5 rounded-lg bg-[#F3EAE0] text-[#6E5E52]">
                  {t}
                </span>
              ))}
            </div>
          </div>

          {/* 跟做成品打卡区：直接上传本教程做出的成品 */}
          <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold">
                我的跟做成品{recipeWorks.length > 0 ? `（${recipeWorks.length}）` : ''}
              </h2>
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="min-h-11 px-3.5 rounded-xl bg-[#FDF0E5] text-[#9E4615] text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Camera className="w-4 h-4" />
                <span>上传成品</span>
              </button>
            </div>

            {recipeWorks.length === 0 ? (
              <p className="text-xs text-[#6E5E52]">
                {isCulinary
                  ? '做完这道菜后点右上角拍一张，自动存入「记录 → 成品相册」。'
                  : '做完这款甜品后点右上角拍一张，自动存入「记录 → 成品相册」。'}
              </p>
            ) : (
              <div className="space-y-2">
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {recipeWorks.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={onGoWorksTab}
                      className="w-28 shrink-0 rounded-xl overflow-hidden border border-[#E8DDD0] bg-[#FBF6EE] text-left cursor-pointer"
                    >
                      <img src={w.photoDataUrl} alt={w.title} className="w-full h-20 object-cover" />
                      <div className="p-1.5 text-[11px] flex items-center justify-between text-[#6E5E52] tabular-nums">
                        <span>{w.createdAt.slice(5)}</span>
                        <span className="text-[#C45D22] font-bold flex items-center gap-0.5">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          {w.rating}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 对应本教程的成品上传抽屉 */}
      <BottomSheet
        open={uploadOpen}
        title={`上传「${recipe.name}」成品`}
        subtitle="自动归档到「记录 → 成品相册」并关联本教程"
        onClose={() => setUploadOpen(false)}
      >
        <div className="space-y-3 text-xs">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePickPhoto}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-2xl border-2 border-dashed border-[#D9C7B4] bg-white overflow-hidden cursor-pointer"
          >
            {photoDataUrl ? (
              <div className="relative h-44 w-full">
                <img src={photoDataUrl} alt="成品预览" className="w-full h-full object-cover" />
                <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-xl bg-[#2B1F17]/80 text-white font-bold">
                  换一张
                </span>
              </div>
            ) : (
              <div className="py-8 flex flex-col items-center justify-center gap-1.5 text-[#9E4615]">
                <Camera className="w-7 h-7" />
                <span className="text-sm font-extrabold">
                  {compressing ? '正在压缩照片…' : '点击拍照或选成品图'}
                </span>
              </div>
            )}
          </button>

          <div className="flex items-center justify-between p-3 rounded-xl bg-white border border-[#E8DDD0]">
            <span className="font-bold">给这次成品打分</span>
            <div className="flex items-center gap-1">
              {([1, 2, 3, 4, 5] as const).map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setWorkRating(star)}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= workRating ? 'text-[#C45D22] fill-current' : 'text-[#D6CCC2]'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            value={workNote}
            onChange={(e) => setWorkNote(e.target.value)}
            placeholder="记一句这次出炉的口感或心得（选填）"
            className="w-full p-3 rounded-xl bg-white border border-[#E8DDD0] outline-none resize-none"
          />

          <button
            type="button"
            disabled={compressing}
            onClick={handleSaveRecipeWork}
            className="w-full min-h-12 py-3.5 rounded-2xl bg-[#9E4615] text-white text-sm font-extrabold cursor-pointer disabled:opacity-50"
          >
            上传成品并归档
          </button>
        </div>
      </BottomSheet>

      {/* 查看有疑问的原文不会覆盖已有的制作进度或计时。 */}
      {recipe.heatWarning && <BottomSheet open={reviewOpen} title="原步骤仅供核对"
        onClose={() => setReviewOpen(false)}>
        <RecipeNotice recipe={recipe} />
        <ol className="space-y-3 py-4 text-sm leading-relaxed">
          {recipe.steps.map(step => <li key={step.index}>
            <strong>第 {step.index} 步 · {step.phase}</strong>
            <p>{step.instruction}</p>
          </li>)}
        </ol>
        <button type="button" className="w-full min-h-12 px-3 py-2 rounded-xl bg-[#2B1F17] font-bold text-white"
          onClick={() => { setReviewOpen(false); onStartCooking(selectedMoldId, useMyTweak, checkedIds); }}>
          已另行核实安全做法，进入制作
        </button>
      </BottomSheet>}
      {/* 底部极简大按钮 */}
      <div className="fixed bottom-0 inset-x-0 z-20 flex justify-center pointer-events-none">
        <div className="w-full max-w-[480px] px-4 pt-2.5 pb-safe bg-white/95 border-t border-[#E8DDD0] pointer-events-auto">
          <button
            type="button"
            onClick={() => recipe.heatWarning ? setReviewOpen(true) : onStartCooking(selectedMoldId, useMyTweak, checkedIds)}
            className="w-full h-[54px] rounded-2xl bg-[#9E4615] text-white font-extrabold text-base shadow-md cursor-pointer active:scale-[0.98]"
          >
            {recipe.heatWarning ? '查看原步骤 · 请勿直接照做' : '开始制作 →'}
          </button>
        </div>
      </div>
    </div>
  );
};
