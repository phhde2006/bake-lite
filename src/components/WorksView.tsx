import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  HelpCircle,
  ImagePlus,
  Plus,
  Search,
  Star,
  Trash2
} from 'lucide-react';
import type { BakeWork, OvenProfile, Recipe } from '../types/baking';
import { getAllMoldCatalog } from '../utils/bakingMath';
import { compressImageFileToDataUrl, formatTodayYMD } from '../utils/imageUtils';
import { BottomSheet } from './BottomSheet';

interface WorksViewProps {
  embedded?: boolean;
  works: BakeWork[];
  recipes: Recipe[];
  oven: OvenProfile;
  onAddWork: (work: BakeWork) => void;
  onDeleteWork: (workId: string) => void;
  onOpenRecipe: (recipeId: string) => void;
  onGoRecipesTab: () => void;
  onOpenGuide: () => void;
  onToast: (msg: string) => void;
}

export const WorksView: React.FC<WorksViewProps> = ({
  embedded = false,
  works,
  recipes,
  oven,
  onAddWork,
  onDeleteWork,
  onOpenRecipe,
  onGoRecipesTab,
  onOpenGuide,
  onToast
}) => {
  const [filter, setFilter] = useState<'all' | 'tutorial' | 'free'>('all');
  const [query, setQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewingWork, setViewingWork] = useState<BakeWork | null>(null);

  // 上传表单状态
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [linkedRecipeId, setLinkedRecipeId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [moldName, setMoldName] = useState('');
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [note, setNote] = useState('');
  const [compressing, setCompressing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const moldOptions = useMemo(() => Object.values(getAllMoldCatalog(oven.customMolds)), [oven.customMolds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return works.filter((w) => {
      if (filter === 'tutorial' && !w.recipeId) return false;
      if (filter === 'free' && w.recipeId) return false;
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        (w.recipeName ?? '').toLowerCase().includes(q) ||
        w.note.toLowerCase().includes(q)
      );
    });
  }, [works, filter, query]);

  const tutorialCount = works.filter((w) => Boolean(w.recipeId)).length;
  const freeCount = works.length - tutorialCount;

  const openUploadSheet = () => {
    setPhotoDataUrl('');
    setLinkedRecipeId('');
    setTitle('');
    setMoldName('');
    setRating(5);
    setNote('');
    setUploadOpen(true);
  };

  const handleSelectRecipe = (recipeId: string) => {
    setLinkedRecipeId(recipeId);
    if (recipeId) {
      const found = recipes.find((r) => r.id === recipeId);
      if (found && !title.trim()) {
        setTitle(found.name);
      }
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 840, 0.78);
      setPhotoDataUrl(dataUrl);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '读取图片失败，请重试');
    } finally {
      setCompressing(false);
    }
  };

  const handleSaveWork = () => {
    if (!photoDataUrl) {
      onToast('请先拍摄或从相册选择一张成品照片');
      return;
    }
    const linked = linkedRecipeId ? recipes.find((r) => r.id === linkedRecipeId) : undefined;
    const cleanTitle = title.trim() || linked?.name || '我的手作甜品';
    const newWork: BakeWork = {
      id: `work_${Date.now()}`,
      title: cleanTitle.slice(0, 24),
      recipeId: linked?.id,
      recipeName: linked?.name,
      moldName: moldName.trim() || undefined,
      createdAt: formatTodayYMD(),
      rating,
      photoDataUrl,
      note: note.trim() || '记录一次美味出炉！'
    };
    onAddWork(newWork);
    setUploadOpen(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {(!embedded || works.length > 0) && (
        <header className="px-4 pt-3 pb-2.5 border-b border-[#E8DDD0] space-y-2.5 bg-[#FBF6EE] shrink-0">
          {!embedded && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold tracking-tight">成品区</h1>
                <span className="px-2 py-0.5 rounded-full bg-[#FDF0E5] text-[#9E4615] text-xs font-bold tabular-nums">
                  {works.length} 件
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={openUploadSheet}
                  className="min-h-10 px-3 py-1.5 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>上传成品</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenGuide}
                  aria-label="使用指南"
                  className="min-h-11 min-w-11 rounded-xl bg-white border border-[#E8DDD0] text-[#6E5E52] flex items-center justify-center cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {works.length > 0 && (
            <>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#6E5E52] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜菜名、关联教程或心得…"
                    className="w-full min-h-10 pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E8DDD0] text-xs outline-none focus:border-[#C45D22]"
                  />
                </div>
                {embedded && (
                  <button
                    type="button"
                    onClick={openUploadSheet}
                    className="min-h-10 px-3 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>上传</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  { key: 'all' as const, label: `全部 ${works.length}` },
                  { key: 'tutorial' as const, label: `教程跟做 ${tutorialCount}` },
                  { key: 'free' as const, label: `自由记录 ${freeCount}` }
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap cursor-pointer ${
                      filter === tab.key
                        ? 'bg-[#2B1F17] text-[#FFF8F0] border-[#2B1F17]'
                        : 'bg-white text-[#6E5E52] border-[#E8DDD0]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </header>
      )}

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-3.5 pb-24">
        {works.length === 0 ? (
          <div className="mt-8 p-6 rounded-3xl bg-white border border-[#E8DDD0] text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-[#FDF0E5] text-[#C45D22] mx-auto flex items-center justify-center">
              <Camera className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-extrabold">记录你的每一次甜蜜出炉</h2>
              <p className="text-xs text-[#6E5E52] leading-relaxed">
                可以随时拍下自己做的甜品存进相册，也能跟着任意教程做完后一键上传对应成品，全部仅存本机。
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={openUploadSheet}
                className="min-h-12 py-3 rounded-2xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>上传第一份成品</span>
              </button>
              <button
                type="button"
                onClick={onGoRecipesTab}
                className="min-h-12 py-3 rounded-2xl bg-[#FBF6EE] border border-[#E8DDD0] text-[#2B1F17] text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>去挑教程跟做</span>
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#6E5E52]">没有匹配的成品记录</div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filtered.map((work) => (
              <button
                key={work.id}
                type="button"
                onClick={() => setViewingWork(work)}
                className="text-left rounded-2xl bg-white border border-[#E8DDD0] overflow-hidden shadow-xs cursor-pointer active:scale-[0.98] transition-transform flex flex-col"
              >
                <div className="relative w-full h-32 bg-[#F3EAE0]">
                  <img
                    src={work.photoDataUrl}
                    alt={work.title}
                    className="w-full h-full object-cover"
                  />
                  {work.recipeName && (
                    <span className="absolute top-2 left-2 max-w-[85%] truncate px-2 py-0.5 rounded-full bg-[#2B1F17]/75 text-[#FFF8F0] text-[10px] font-bold">
                      跟做 · {work.recipeName}
                    </span>
                  )}
                </div>
                <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
                  <div className="text-sm font-extrabold line-clamp-1">{work.title}</div>
                  <div className="flex items-center justify-between text-[11px] text-[#6E5E52] tabular-nums">
                    <span>{work.createdAt}</span>
                    <span className="text-[#C45D22] font-bold flex items-center gap-0.5">
                      <Star className="w-3 h-3 fill-current" />
                      {work.rating}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 上传成品抽屉 */}
      <BottomSheet open={uploadOpen} title="上传我的甜品成品" onClose={() => setUploadOpen(false)}>
        <div className="space-y-3.5 text-xs">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-2xl border-2 border-dashed border-[#D9C7B4] bg-white overflow-hidden cursor-pointer active:scale-[0.99]"
          >
            {photoDataUrl ? (
              <div className="relative h-44 w-full">
                <img src={photoDataUrl} alt="成品预览" className="w-full h-full object-cover" />
                <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-xl bg-[#2B1F17]/80 text-white font-bold">
                  重新选图
                </span>
              </div>
            ) : (
              <div className="py-8 flex flex-col items-center justify-center gap-1.5 text-[#9E4615]">
                <Camera className="w-7 h-7" />
                <span className="text-sm font-extrabold">
                  {compressing ? '正在压缩照片…' : '点击拍照或从相册选图'}
                </span>
                <span className="text-[#6E5E52]">自动轻量压缩，仅存放在你的手机本地</span>
              </div>
            )}
          </button>

          <div className="space-y-1">
            <label className="font-bold text-[#6E5E52]">关联教程（选填）</label>
            <select
              value={linkedRecipeId}
              onChange={(e) => handleSelectRecipe(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#E8DDD0] font-bold outline-none"
            >
              <option value="">自由作品（不关联具体教程）</option>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  跟做：{r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="font-bold text-[#6E5E52]">成品名称</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="如：周末草莓戚风"
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8DDD0] font-bold outline-none focus:border-[#C45D22]"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-[#6E5E52]">所用模具（选填）</label>
              <select
                value={moldName}
                onChange={(e) => setMoldName(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-white border border-[#E8DDD0] font-bold outline-none"
              >
                <option value="">未标注</option>
                {moldOptions.map((m) => (
                  <option key={m.id} value={m.name.replace('活底', '')}>
                    {m.name.replace('活底', '')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-white border border-[#E8DDD0]">
            <span className="font-bold">本次满意评分</span>
            <div className="flex items-center gap-1">
              {([1, 2, 3, 4, 5] as const).map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= rating ? 'text-[#C45D22] fill-current' : 'text-[#D6CCC2]'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="记一句口感、甜度或家人评价（选填）"
            className="w-full p-3 rounded-xl bg-white border border-[#E8DDD0] outline-none resize-none"
          />

          <button
            type="button"
            disabled={compressing}
            onClick={handleSaveWork}
            className="w-full min-h-12 py-3.5 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold shadow cursor-pointer disabled:opacity-50"
          >
            保存到我的成品区
          </button>
        </div>
      </BottomSheet>

      {/* 查看成品详情抽屉 */}
      <BottomSheet
        open={Boolean(viewingWork)}
        title={viewingWork?.title ?? '成品详情'}
        subtitle={viewingWork ? `出炉日期：${viewingWork.createdAt}` : undefined}
        onClose={() => setViewingWork(null)}
      >
        {viewingWork && (
          <div className="space-y-3.5 text-xs">
            <div className="rounded-2xl overflow-hidden border border-[#E8DDD0] bg-white">
              <img
                src={viewingWork.photoDataUrl}
                alt={viewingWork.title}
                className="w-full max-h-72 object-cover"
              />
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[#C45D22] font-extrabold">
                  {Array.from({ length: viewingWork.rating }).map((_, idx) => (
                    <Star key={idx} className="w-4 h-4 fill-current" />
                  ))}
                  <span className="ml-1">{viewingWork.rating} 分</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {viewingWork.statusTag && (
                    <span className="px-2 py-0.5 rounded-full bg-[#E7F4ED] text-[#2D7452] font-bold">
                      {viewingWork.statusTag}
                    </span>
                  )}
                  {viewingWork.moldName && (
                    <span className="px-2 py-0.5 rounded-full bg-[#FDF0E5] text-[#9E4615] font-bold">
                      {viewingWork.moldName}
                    </span>
                  )}
                </div>
              </div>

              <p className="text-sm text-[#2B1F17] leading-relaxed">{viewingWork.note}</p>

              {viewingWork.recipeName && (
                <div className="pt-2 border-t border-[#F0E7DB] flex items-center justify-between gap-2">
                  <span className="text-[#6E5E52] font-semibold truncate">
                    对应教程：{viewingWork.recipeName}
                  </span>
                  {viewingWork.recipeId && recipes.some((r) => r.id === viewingWork.recipeId) && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = viewingWork.recipeId!;
                        setViewingWork(null);
                        onOpenRecipe(targetId);
                      }}
                      className="min-h-10 px-3.5 rounded-xl bg-bake-primary-deep text-white font-bold shrink-0 cursor-pointer"
                    >
                      打开教程 →
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onDeleteWork(viewingWork.id);
                setViewingWork(null);
              }}
              className="w-full py-2.5 rounded-xl bg-[#FDECEC] text-[#B83227] font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除这份成品记录</span>
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
