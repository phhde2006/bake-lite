import React, { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Lock, Volume1, Volume2 } from 'lucide-react';
import { BottomSheet } from './BottomSheet';

export type GuideQuickAction = 'recipes' | 'pairing' | 'ai' | 'works' | 'tweaks' | 'rag' | 'oven';

interface GuideSheetProps {
  open: boolean;
  onClose: () => void;
  onQuickAction?: (action: GuideQuickAction) => void;
}

interface GuideSection {
  id: string;
  title: string;
  points: string[];
  action?: GuideQuickAction;
  actionLabel?: string;
  showKitchenQuickCard?: boolean;
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'cooking',
    title: '手脏了怎么翻页？厨房实操速查',
    showKitchenQuickCard: true,
    points: [
      '屏幕自动保持常亮，不用频繁点亮手机。',
      '大多数安卓手机都能用侧边音量键翻页，手沾面粉也不用碰屏。',
      '点虚线词 → 看状态对比图；点右上角锁 → 防误触，长按底部 1 秒解锁。',
      '点「暂停」可挂起制作，或冻结全部计时器。系统关闭应用后可能无法准点响铃，重开会按结束时间恢复并补提醒。'
    ],
    action: 'recipes',
    actionLabel: '挑一款去试试 →'
  },
  {
    id: 'planning',
    title: '现有材料够做多大？几点开始？',
    points: [
      '精选配方详情或「搭一搭」里点「备料试算」。填入手头用量，选择模具，看缺口和可做尺寸。',
      '空白表示未盘点，填 0 表示没有。采购单的勾选保存在本机，采购后还要更新库存。',
      '点「几点能吃」，选好出餐时间，补齐待确认的时长。完成一段勾一段，晚点后可以从现在重排。'
    ],
    action: 'pairing',
    actionLabel: '去试算 →'
  },
  {
    id: 'pairing',
    title: '手里剩了食材或调料，不知道怎么搭？',
    points: [
      '点底部「搭一搭」，不限甜品，火锅底料、鸡蛋、土豆、剩淡奶油都能配。',
      '选 1 样看万能公式和多种吃法；选 2 样以上直接清冰箱，标清已有和要补的材料。',
      '看中哪道点「生成教程」，会自动按 1/2/4 人份或模具写好步骤，直接进厨房做。'
    ],
    action: 'pairing',
    actionLabel: '去搭一搭 →'
  },
  {
    id: 'mold',
    title: '怎么换模具算克重？',
    points: [
      '内置 530 款常见甜品，按分类、中式糖水、新手或免烤箱一眼就能挑到。',
      '进配方后点自家模具尺寸，所有材料克重会自动重新算准。',
      '家里有特别尺寸的烤盘，可在「烤箱 → 常备模具」自己加进去。',
      '每称好一样材料就轻点打勾，避免中途漏放糖或面粉。'
    ],
    action: 'recipes',
    actionLabel: '去选配方 →'
  },
  {
    id: 'ai',
    title: '想做的新甜品找不到怎么办？',
    points: [
      '打开就能用，不用注册、不用设置。',
      '点配方页右上角「AI 创建」，说个甜品名，主厨暖暖就会写好克重和步骤。',
      '还没想好做什么，也可以直接跟暖暖聊口味、家里有什么工具，聊定再写成教程。'
    ],
    action: 'ai',
    actionLabel: '找暖暖写教程 →'
  },
  {
    id: 'rag',
    title: '翻车了或者看不懂术语怎么办？',
    points: [
      '「智库」里有 28 篇纯中文大白话攻略，连量杯、大勺都换算成了克重，断网也能查。',
      '智库里查不到的问题（比如“新手推荐”），点「查一查」就会转给烘焙专家陈师傅帮你出主意。'
    ],
    action: 'rag',
    actionLabel: '去问陈师傅 →'
  },
  {
    id: 'oven',
    title: '烤箱偏温怎么办？',
    points: [
      '在「烤箱」页填一次旋钮温度和实测温度，就能自动算出温差。',
      '设好以后，每个配方里的烤温都会自动帮你换算好，不用再心算。'
    ],
    action: 'oven',
    actionLabel: '去校准烤箱 →'
  },
  {
    id: 'tweaks_works',
    title: '怎么记下自己的减糖版和成品照？',
    points: [
      '底部「记录」页里可以一键切换「成品相册」和「微调本」。',
      '完成后可填写用量、分段时间和成品照。设为「完美定版」会保留本次的完整记录。',
      '在微调本里点「复刻这一炉」带入那次的用量和计时。旧记录没有完整数据时可按默认微调继续做。'
    ],
    action: 'works',
    actionLabel: '看看记录区 →'
  }
];

export const GuideSheet: React.FC<GuideSheetProps> = ({ open, onClose, onQuickAction }) => {
  const [openId, setOpenId] = useState<string>('cooking');

  return (
    <BottomSheet
      open={open}
      title="甜帮帮怎么用"
      subtitle="点你想了解的问题，随时都能回来查"
      closeLabel="知道了"
      onClose={onClose}
    >
      <div className="space-y-3">
        {GUIDE_SECTIONS.map((sec) => {
          const expanded = openId === sec.id;
          const panelId = `guide-panel-${sec.id}`;
          return (
            <div
              key={sec.id}
              className="rounded-2xl bg-bake-card border border-bake-border overflow-hidden shadow-card"
            >
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => setOpenId(expanded ? '' : sec.id)}
                className="w-full min-h-12 px-4 py-3 flex items-center justify-between gap-3 text-left text-base font-extrabold text-bake-ink cursor-pointer"
              >
                <span className="leading-snug">{sec.title}</span>
                {expanded ? (
                  <ChevronUp className="w-5 h-5 text-bake-muted shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-bake-muted shrink-0" aria-hidden="true" />
                )}
              </button>

              {expanded && (
                <div
                  id={panelId}
                  className="px-4 pb-4 pt-3 border-t border-bake-border/70 space-y-3"
                >
                  {sec.showKitchenQuickCard && (
                    <div
                      className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-bake-primary-soft border border-bake-border text-center"
                      aria-label="厨房免触屏速查"
                    >
                      <div className="p-2 rounded-lg bg-bake-card space-y-1">
                        <Volume1 className="w-5 h-5 mx-auto text-bake-primary-deep" aria-hidden="true" />
                        <div className="text-xs font-extrabold text-bake-ink">音量下键</div>
                        <div className="text-xs font-semibold text-bake-muted">下一步</div>
                      </div>
                      <div className="p-2 rounded-lg bg-bake-card space-y-1">
                        <Volume2 className="w-5 h-5 mx-auto text-bake-primary-deep" aria-hidden="true" />
                        <div className="text-xs font-extrabold text-bake-ink">音量上键</div>
                        <div className="text-xs font-semibold text-bake-muted">上一步</div>
                      </div>
                      <div className="p-2 rounded-lg bg-bake-card space-y-1">
                        <Lock className="w-5 h-5 mx-auto text-bake-matcha" aria-hidden="true" />
                        <div className="text-xs font-extrabold text-bake-ink">右上角锁</div>
                        <div className="text-xs font-semibold text-bake-muted">防误触</div>
                      </div>
                    </div>
                  )}

                  <ul className="space-y-2.5 text-[15px] text-bake-ink leading-7">
                    {sec.points.map((p, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-bake-primary-deep font-extrabold shrink-0" aria-hidden="true">
                          •
                        </span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>

                  {onQuickAction && sec.action && sec.actionLabel && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onQuickAction(sec.action!);
                      }}
                      className="w-full min-h-11 px-4 rounded-xl bg-bake-oat text-bake-ink text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                    >
                      <span>{sec.actionLabel.replace(/\s*→$/, '')}</span>
                      <ArrowRight className="w-4 h-4 text-bake-primary-deep" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </BottomSheet>
  );
};
