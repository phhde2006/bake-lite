import React, { useId } from 'react';
import type { Recipe } from '../types/baking';

export const RecipeCoverSvg: React.FC<{ coverKey?: Recipe['coverKey'] | string; className?: string }> = ({
  coverKey,
  className = 'w-full h-36'
}) => {
  const gradId = useId();

  switch (coverKey) {
    case 'chiffon':
      return (
        <svg viewBox="0 0 240 140" className={className} role="img" aria-label="原味戚风蛋糕插图" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F9EBD6" />
              <stop offset="100%" stopColor="#EED4B5" />
            </linearGradient>
          </defs>
          <rect width="240" height="140" fill={`url(#${gradId})`} />
          <ellipse cx="120" cy="108" rx="74" ry="16" fill="#D5AD84" />
          <ellipse cx="120" cy="104" rx="66" ry="13" fill="#FFFDF9" />
          <path d="M74 62 L78 98 Q120 110 162 98 L166 62 Z" fill="#F4C77B" />
          <ellipse cx="120" cy="62" rx="46" ry="14" fill="#D57D32" />
          <path d="M98 58 Q120 38 142 58 Q120 66 98 58 Z" fill="#FFFFFF" />
          <circle cx="120" cy="46" r="7" fill="var(--color-bake-berry)" />
          <path d="M117 39 L120 42 L123 39" stroke="var(--color-bake-matcha)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'basque':
      return (
        <svg viewBox="0 0 240 140" className={className} role="img" aria-label="巴斯克焦香芝士蛋糕插图" preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="140" fill="#F5E8DA" />
          <ellipse cx="120" cy="110" rx="72" ry="15" fill="#D6BEAA" />
          <path d="M68 56 L74 100 Q120 112 166 100 L172 56 Z" fill="#F5EEE4" stroke="#DECBB8" strokeWidth="2" />
          <rect x="78" y="54" width="84" height="44" rx="8" fill="#E8C27A" />
          <ellipse cx="120" cy="54" rx="42" ry="14" fill="#7D3B16" />
          <ellipse cx="120" cy="53" rx="28" ry="8" fill="#A85A26" />
        </svg>
      );
    case 'cookie':
      return (
        <svg viewBox="0 0 240 140" className={className} role="img" aria-label="蔓越莓黄油曲奇插图" preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="140" fill="#FAF0DD" />
          <ellipse cx="120" cy="110" rx="78" ry="14" fill="#DFC3A0" />
          <rect x="58" y="48" width="54" height="48" rx="10" fill="#E5B15E" stroke="#C58833" strokeWidth="2" />
          <circle cx="76" cy="66" r="4" fill="#9E2A2B" />
          <circle cx="94" cy="78" r="4.5" fill="#9E2A2B" />
          <circle cx="88" cy="60" r="3" fill="#9E2A2B" />
          <rect x="122" y="56" width="56" height="46" rx="10" fill="#EBC075" stroke="#C58833" strokeWidth="2" />
          <circle cx="142" cy="72" r="4" fill="#9E2A2B" />
          <circle cx="160" cy="84" r="4" fill="#9E2A2B" />
          <circle cx="156" cy="68" r="3.5" fill="#9E2A2B" />
        </svg>
      );
    case 'pudding':
      return (
        <svg viewBox="0 0 240 140" className={className} role="img" aria-label="法式焦糖嫩布丁插图" preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="140" fill="#FCF3DF" />
          <ellipse cx="120" cy="108" rx="68" ry="14" fill="#E2CBB2" />
          <path d="M84 102 L94 52 L146 52 L156 102 Z" fill="#F9DB83" />
          <path d="M92 52 Q120 40 148 52 L146 62 Q120 55 94 62 Z" fill="var(--color-bake-primary-deep)" />
          <path d="M104 61 Q106 72 102 76" stroke="var(--color-bake-primary-deep)" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M134 60 Q138 69 135 74" stroke="var(--color-bake-primary-deep)" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        </svg>
      );
    case 'tiramisu':
      return (
        <svg viewBox="0 0 240 140" className={className} role="img" aria-label="免烤箱提拉米苏插图" preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="140" fill="var(--color-bake-oat)" />
          <rect x="64" y="42" width="112" height="64" rx="12" fill="#FFFDF9" stroke="var(--color-bake-border-strong)" strokeWidth="2" />
          <rect x="68" y="84" width="104" height="14" rx="5" fill="#8C593B" />
          <rect x="68" y="68" width="104" height="16" fill="#FAF0DF" />
          <rect x="68" y="54" width="104" height="14" rx="4" fill="#7D4C31" />
          <rect x="68" y="45" width="104" height="9" rx="4" fill="#5A331D" />
        </svg>
      );
    case 'savory':
      return (
        <svg viewBox="0 0 240 140" className={className} role="img" aria-label="家常料理封面" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FCEEE0" />
              <stop offset="100%" stopColor="#F2DFC8" />
            </linearGradient>
          </defs>
          <rect width="240" height="140" fill={`url(#${gradId})`} />
          <path d="M98 34 Q94 24 100 16" stroke="#C45D22" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.55" />
          <path d="M120 30 Q116 20 122 12" stroke="#C45D22" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.65" />
          <path d="M142 34 Q138 24 144 16" stroke="#C45D22" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.55" />
          <ellipse cx="120" cy="108" rx="76" ry="15" fill="#D8BEA2" />
          <path d="M62 66 Q66 106 120 106 Q174 106 178 66 Z" fill="#9E4615" />
          <ellipse cx="120" cy="66" rx="58" ry="16" fill="#FFF8F0" stroke="#9E4615" strokeWidth="3" />
          <ellipse cx="120" cy="66" rx="47" ry="11" fill="#E89B4C" />
          <circle cx="102" cy="65" r="7" fill="#F4C77B" />
          <circle cx="136" cy="67" r="6.5" fill="#C45D22" />
          <ellipse cx="120" cy="62" rx="10" ry="5" fill="#2D7452" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 240 140" className={className} role="img" aria-label="甜品封面" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--color-bake-primary-soft)" />
              <stop offset="100%" stopColor="var(--color-bake-oat)" />
            </linearGradient>
          </defs>
          <rect width="240" height="140" fill={`url(#${gradId})`} />
          <ellipse cx="120" cy="102" rx="70" ry="15" fill="var(--color-bake-border-strong)" />
          <ellipse cx="120" cy="98" rx="62" ry="12" fill="var(--color-bake-card)" />
          <path d="M84 92 Q84 52 120 52 Q156 52 156 92 Z" fill="#F2C88B" stroke="var(--color-bake-primary-deep)" strokeWidth="2" />
          <path d="M96 58 Q120 40 144 58" fill="#FFFFFF" stroke="var(--color-bake-border)" strokeWidth="1.5" />
          <circle cx="120" cy="43" r="6" fill="var(--color-bake-berry)" />
        </svg>
      );
  }
};

type StateTone = 'good' | 'warn' | 'danger' | 'neutral';

interface StateMeta {
  tone: StateTone;
  symbol: string;
  headline: string;
  subline: string;
  ariaLabel: string;
  graphic: React.ReactNode;
}

const TONE_BOX_CLS: Record<StateTone, string> = {
  good: 'bg-bake-matcha-soft border-bake-matcha/40 text-bake-matcha',
  warn: 'bg-bake-honey-soft border-bake-honey-border text-bake-honey',
  danger: 'bg-bake-berry-soft border-bake-berry/55 border-dashed text-bake-berry',
  neutral: 'bg-bake-primary-soft border-bake-border text-bake-ink'
};

function getStateMeta(svgKey: string): StateMeta | null {
  switch (svgKey) {
    case 'peak_wet':
      return {
        tone: 'warn',
        symbol: '…',
        headline: '还不够：大弯钩垂落',
        subline: '提起打蛋头呈弯钩，需要继续打发',
        ariaLabel: '打发状态：还不够，蛋白霜呈大弯钩垂落',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFDF8" />
            <path d="M52 12 L52 38" stroke="var(--color-bake-muted)" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M36 38 C36 54 50 62 66 62 C82 62 90 56 88 72" fill="none" stroke="var(--color-bake-primary)" strokeWidth="4.5" strokeLinecap="round" />
          </svg>
        )
      };
    case 'peak_over':
      return {
        tone: 'danger',
        symbol: '✗',
        headline: '过头了：像碎豆腐',
        subline: '打发过头结块，补 10 克蛋白挽救',
        ariaLabel: '打发状态：过头了，蛋白霜像碎豆腐结块',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" stroke="var(--color-bake-berry)" strokeWidth="1.5" strokeDasharray="4 3" />
            <circle cx="34" cy="46" r="11" fill="#FFF" stroke="var(--color-bake-berry)" strokeWidth="2.2" strokeDasharray="4 2" />
            <circle cx="56" cy="38" r="13" fill="#FFF" stroke="var(--color-bake-berry)" strokeWidth="2.2" strokeDasharray="4 2" />
            <circle cx="74" cy="50" r="10" fill="#FFF" stroke="var(--color-bake-berry)" strokeWidth="2.2" strokeDasharray="4 2" />
          </svg>
        )
      };
    case 'emul_fail':
      return {
        tone: 'warn',
        symbol: '…',
        headline: '还不够：表面飘油花',
        subline: '还没拌匀融合，继续画圈搅匀',
        ariaLabel: '乳化状态：还不够，表面有油花漂浮',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFDF8" />
            <ellipse cx="55" cy="46" rx="44" ry="18" fill="#FCE5A8" />
            <circle cx="34" cy="42" r="7" fill="#E09E32" />
            <circle cx="62" cy="50" r="9" fill="#E09E32" />
            <circle cx="78" cy="39" r="5" fill="#E09E32" />
          </svg>
        )
      };
    case 'emul_good':
      return {
        tone: 'good',
        symbol: '✓',
        headline: '刚好：顺滑像酸奶',
        subline: '看不到油花和颗粒，可以下一步',
        ariaLabel: '乳化状态：刚好，顺滑如酸奶且无油花颗粒',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" />
            <ellipse cx="55" cy="46" rx="44" ry="17" fill="#FFF6DC" stroke="var(--color-bake-matcha)" strokeWidth="2.2" />
            <path d="M28 46 Q55 36 82 46" stroke="#DFC89A" strokeWidth="3.8" fill="none" strokeLinecap="round" />
          </svg>
        )
      };
    case 'fold_wrong':
      return {
        tone: 'danger',
        symbol: '✗',
        headline: '不对：别画圈乱搅',
        subline: '画圈搅很快消泡，烤完容易塌腰',
        ariaLabel: '翻拌手法：错误，切勿画圈搅拌否则易消泡',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" stroke="var(--color-bake-berry)" strokeWidth="1.5" strokeDasharray="4 3" />
            <circle cx="55" cy="40" r="24" fill="none" stroke="var(--color-bake-berry)" strokeWidth="3.2" strokeDasharray="6 4" />
            <path d="M36 22 L74 58 M74 22 L36 58" stroke="var(--color-bake-berry)" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        )
      };
    case 'fold_good':
      return {
        tone: 'good',
        symbol: '✓',
        headline: '刚好：右上切到底，左下翻上来',
        subline: '刮刀贴盆底翻起，左手顺着转盆',
        ariaLabel: '翻拌手法：正确，从右上切到底再往左下翻上来，同时转盆',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" />
            <circle cx="55" cy="42" r="28" fill="#FCECC7" stroke="#D9A84E" strokeWidth="2" />
            <path d="M68 22 L49 54 Q40 60 35 48" fill="none" stroke="var(--color-bake-matcha)" strokeWidth="3.8" strokeLinecap="round" />
            <polygon points="30,44 40,46 35,54" fill="var(--color-bake-matcha)" />
          </svg>
        )
      };
    case 'butter_hard':
      return {
        tone: 'warn',
        symbol: '…',
        headline: '还不够：偏硬按不动',
        subline: '切小块放室温回软，不要化出油',
        ariaLabel: '黄油软化状态：还不够，僵硬按不动需回温',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFDF8" />
            <rect x="18" y="24" width="74" height="34" rx="6" fill="#FCE694" stroke="#C99E34" strokeWidth="2.2" />
          </svg>
        )
      };
    case 'butter_good':
      return {
        tone: 'good',
        symbol: '✓',
        headline: '刚好：手指一戳一个坑',
        subline: '柔软像牙膏，表面没有融化出油',
        ariaLabel: '黄油软化状态：刚好，一戳一个坑呈柔软膏状',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" />
            <path d="M16 32 Q55 26 94 32 L94 62 L16 62 Z" fill="#FCE588" stroke="var(--color-bake-matcha)" strokeWidth="2.2" />
            <ellipse cx="55" cy="34" rx="15" ry="7" fill="#E6C35A" />
          </svg>
        )
      };
    case 'butter_melt':
      return {
        tone: 'danger',
        symbol: '✗',
        headline: '过头了：化成液态油',
        subline: '放冰箱冷藏 10 分钟凝固后救回',
        ariaLabel: '黄油软化状态：过头了，已经化成液态油',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" stroke="var(--color-bake-berry)" strokeWidth="1.5" strokeDasharray="4 3" />
            <ellipse cx="55" cy="48" rx="42" ry="13" fill="#F6C945" />
          </svg>
        )
      };
    case 'bath_low':
      return {
        tone: 'warn',
        symbol: '…',
        headline: '还不够：烤盘水位太浅',
        subline: '水太少烤不匀，容易烤出蜂窝孔',
        ariaLabel: '水浴水位状态：水位过浅，容易烤出蜂窝',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFDF8" />
            <rect x="12" y="46" width="86" height="22" rx="4" fill="var(--color-bake-border)" />
            <rect x="28" y="24" width="22" height="36" rx="4" fill="#F9DB83" stroke="#C99E34" />
            <rect x="60" y="24" width="22" height="36" rx="4" fill="#F9DB83" stroke="#C99E34" />
            <rect x="16" y="60" width="78" height="6" fill="#88C0E0" />
          </svg>
        )
      };
    case 'bath_good':
      return {
        tone: 'good',
        symbol: '✓',
        headline: '刚好：温水到模具 1/3 高',
        subline: '倒 50℃ 温水，防开裂、口感更嫩',
        ariaLabel: '水浴水位状态：刚好，温水达模具三分之一高度',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" />
            <rect x="12" y="42" width="86" height="26" rx="4" fill="#D4E8F5" stroke="#5A9BC4" />
            <rect x="28" y="22" width="22" height="38" rx="4" fill="#F9DB83" stroke="#C99E34" />
            <rect x="60" y="22" width="22" height="38" rx="4" fill="#F9DB83" stroke="#C99E34" />
          </svg>
        )
      };
    case 'bake_rise':
      return {
        tone: 'neutral',
        symbol: '✓',
        headline: '蓬松长高 · 焦糖上色',
        subline: '表面金黄有弹性，轻拍有沙沙声',
        ariaLabel: '烘烤完成状态：蛋糕蓬松长高、表面焦糖上色',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" />
            <rect x="14" y="42" width="82" height="28" rx="5" fill="#D4CFC9" stroke="#8C8278" strokeWidth="2" />
            <path d="M18 42 Q55 10 92 42 Z" fill="#E39A4B" stroke="#B66B20" strokeWidth="2" />
          </svg>
        )
      };
    case 'cool_flip':
      return {
        tone: 'good',
        symbol: '✓',
        headline: '出炉立刻倒扣晾凉',
        subline: '悬空透气防塌腰，彻底凉透再脱模',
        ariaLabel: '出炉晾凉状态：立刻倒扣悬空透气防塌腰',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" />
            <line x1="12" y1="64" x2="98" y2="64" stroke="var(--color-bake-muted)" strokeWidth="3" strokeLinecap="round" />
            <rect x="24" y="18" width="62" height="32" rx="4" fill="#D4CFC9" stroke="var(--color-bake-muted)" strokeWidth="2" />
            <path d="M28 50 Q55 62 82 50" fill="#E39A4B" />
          </svg>
        )
      };
    case 'split_egg':
      return {
        tone: 'neutral',
        symbol: '✓',
        headline: '蛋黄盆与蛋白盆分开',
        subline: '蛋白盆务必无水无油，冷藏更好打发',
        ariaLabel: '分蛋准备状态：蛋黄盆与无水无油的蛋白盆分开准备',
        graphic: (
          <svg viewBox="0 0 110 80" className="w-24 h-[70px] shrink-0" aria-hidden="true">
            <rect width="110" height="80" rx="12" fill="#FFFFFF" />
            <ellipse cx="34" cy="48" rx="22" ry="14" fill="#FFFDF8" stroke="var(--color-bake-border-strong)" strokeWidth="2" />
            <circle cx="28" cy="47" r="6" fill="#F59E0B" />
            <circle cx="40" cy="49" r="6" fill="#F59E0B" />
            <ellipse cx="78" cy="48" rx="22" ry="14" fill="#F5FAFF" stroke="#BBD6EA" strokeWidth="2" />
            <path d="M70 48 L75 53 L86 41" stroke="var(--color-bake-matcha)" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )
      };
    default: return null;
  }
}

export const StateIllustrationSvg: React.FC<{ svgKey: string; className?: string }> = ({
  svgKey,
  className = 'w-full'
}) => {
  // 三态并列总览：用 HTML 大字 + 符号 + 实/虚线边框，隔 50-80cm 与色弱用户也能一眼分辨
  if (svgKey === 'peak_dry') {
    return (
      <div
        role="img"
        aria-label="打发状态三态对比：欠发弯钩、刚好尖角直立、过头碎豆腐结块"
        className={`grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-bake-matcha-soft border border-bake-matcha/35 ${className}`}
      >
        <div className="p-2 rounded-xl bg-bake-card border border-bake-honey-border text-center space-y-1.5">
          <div className="text-sm font-extrabold text-bake-honey leading-tight">… 还不够</div>
          <svg viewBox="0 0 60 44" className="w-full h-11 mx-auto" aria-hidden="true">
            <path d="M16 38 Q28 10 44 26" fill="none" stroke="var(--color-bake-primary)" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
          <div className="text-xs font-bold text-bake-ink">大弯钩</div>
        </div>

        <div className="p-2 rounded-xl bg-bake-card border-2 border-bake-matcha text-center space-y-1.5 shadow-card">
          <div className="text-sm font-extrabold text-bake-matcha leading-tight">✓ 刚好</div>
          <svg viewBox="0 0 60 44" className="w-full h-11 mx-auto" aria-hidden="true">
            <path d="M12 40 Q30 4 48 40 Z" fill="#F4FBF7" stroke="var(--color-bake-matcha)" strokeWidth="2.8" />
          </svg>
          <div className="text-xs font-extrabold text-bake-ink">直立尖角</div>
        </div>

        <div className="p-2 rounded-xl bg-bake-berry-soft border border-dashed border-bake-berry text-center space-y-1.5">
          <div className="text-sm font-extrabold text-bake-berry leading-tight">✗ 过头</div>
          <svg viewBox="0 0 60 44" className="w-full h-11 mx-auto" aria-hidden="true">
            <circle cx="22" cy="26" r="7" fill="#FFF" stroke="var(--color-bake-berry)" strokeWidth="2" strokeDasharray="3 2" />
            <circle cx="38" cy="22" r="8" fill="#FFF" stroke="var(--color-bake-berry)" strokeWidth="2" strokeDasharray="3 2" />
          </svg>
          <div className="text-xs font-bold text-bake-ink">像碎豆腐</div>
        </div>
      </div>
    );
  }

  const meta = getStateMeta(svgKey);
  if (!meta) return null;
  return (
    <div
      role="img"
      aria-label={meta.ariaLabel}
      className={`flex items-center gap-3 p-2.5 rounded-xl border ${TONE_BOX_CLS[meta.tone]} ${className}`}
    >
      {meta.graphic}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-base font-extrabold leading-snug flex items-start gap-1.5">
          <span aria-hidden="true" className="shrink-0">
            {meta.symbol}
          </span>
          <span>{meta.headline}</span>
        </div>
        <p className="text-sm font-semibold text-bake-ink leading-snug">{meta.subline}</p>
      </div>
    </div>
  );
};
