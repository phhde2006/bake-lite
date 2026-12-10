import React from 'react';
import { Camera, HelpCircle, PenLine } from 'lucide-react';
import type {
  BakeWork,
  MoldId,
  OvenProfile,
  Recipe,
  RecipeTweakRecord,
  TweakStatusTag
} from '../types/baking';
import { WorksView } from './WorksView';
import { TweaksView } from './TweaksView';

export type RecordsSubTab = 'works' | 'tweaks';

interface RecordsViewProps {
  subTab: RecordsSubTab;
  onChangeSubTab: (tab: RecordsSubTab) => void;
  works: BakeWork[];
  recipes: Recipe[];
  tweaks: Record<string, RecipeTweakRecord>;
  oven: OvenProfile;
  selectedTweakRecipeId: string | null;
  onSelectTweakRecipeId: (id: string | null) => void;
  onAddWork: (work: BakeWork) => void;
  onDeleteWork: (workId: string) => void;
  onAddTweakLog: (payload: {
    recipeId: string;
    statusTag: TweakStatusTag;
    moldId: MoldId;
    sugarDelta: number;
    actualTemp?: number;
    actualMins?: number;
    note: string;
    setAsDefault: boolean;
  }) => void;
  onSetDefaultLog: (recipeId: string, logId: string) => void;
  onSyncOvenOffset: (newOffsetC: number) => void;
  onCookWithTweak: (recipeId: string, moldId: MoldId) => void;
  onOpenRecipe: (recipeId: string) => void;
  onGoRecipesTab: () => void;
  onOpenGuide: () => void;
  onToast: (msg: string) => void;
}

/**
 * 「记录」合并容器：顶部清晰切换「成品相册」与「微调本」，
 * 进入具体微调详情页时隐藏切换条，保持全屏安全区体验。
 */
export const RecordsView: React.FC<RecordsViewProps> = ({
  subTab,
  onChangeSubTab,
  works,
  recipes,
  tweaks,
  oven,
  selectedTweakRecipeId,
  onSelectTweakRecipeId,
  onAddWork,
  onDeleteWork,
  onAddTweakLog,
  onSetDefaultLog,
  onSyncOvenOffset,
  onCookWithTweak,
  onOpenRecipe,
  onGoRecipesTab,
  onOpenGuide,
  onToast
}) => {
  const showSwitcher = !(subTab === 'tweaks' && selectedTweakRecipeId);
  const tweakCount = Object.keys(tweaks).length;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {showSwitcher && (
        <div className="px-4 pt-3 pb-2.5 bg-bake-bg border-b border-bake-border shrink-0 flex items-center gap-2">
          <div
            role="tablist"
            aria-label="记录分类"
            className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-2xl bg-bake-oat"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'works'}
              onClick={() => onChangeSubTab('works')}
              className={`min-h-11 rounded-xl text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                subTab === 'works'
                  ? 'bg-bake-card text-bake-ink shadow-xs'
                  : 'text-bake-muted'
              }`}
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>成品相册</span>
              {works.length > 0 && (
                <span className="text-xs font-bold text-bake-muted tabular-nums">
                  {works.length}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'tweaks'}
              onClick={() => onChangeSubTab('tweaks')}
              className={`min-h-11 rounded-xl text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                subTab === 'tweaks'
                  ? 'bg-bake-card text-bake-ink shadow-xs'
                  : 'text-bake-muted'
              }`}
            >
              <PenLine className="w-4 h-4" aria-hidden="true" />
              <span>微调本</span>
              {tweakCount > 0 && (
                <span className="text-xs font-bold text-bake-muted tabular-nums">
                  {tweakCount}
                </span>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenGuide}
            aria-label="使用指南"
            className="min-h-11 min-w-11 rounded-xl bg-bake-card border border-bake-border text-bake-muted flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
          >
            <HelpCircle className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {subTab === 'works' ? (
        <WorksView
          embedded
          works={works}
          recipes={recipes}
          oven={oven}
          onAddWork={onAddWork}
          onDeleteWork={onDeleteWork}
          onOpenRecipe={onOpenRecipe}
          onGoRecipesTab={onGoRecipesTab}
          onOpenGuide={onOpenGuide}
          onToast={onToast}
        />
      ) : (
        <TweaksView
          embedded
          recipes={recipes}
          tweaks={tweaks}
          oven={oven}
          selectedRecipeId={selectedTweakRecipeId}
          onSelectRecipeId={onSelectTweakRecipeId}
          onAddTweakLog={onAddTweakLog}
          onSetDefaultLog={onSetDefaultLog}
          onSyncOvenOffset={onSyncOvenOffset}
          onCookWithTweak={onCookWithTweak}
          onGoRecipesTab={onGoRecipesTab}
          onOpenGuide={onOpenGuide}
        />
      )}
    </div>
  );
};
