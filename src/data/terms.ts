import type { TermKey } from '../types/baking';

export interface TermStateCard {
  badge: string;
  tone: 'warn' | 'good' | 'danger';
  svgKey: string;
  desc: string;
  fix: string;
}

export interface BakingTermGuide {
  key: TermKey;
  title: string;
  subtitle: string;
  states: TermStateCard[];
}

export const BAKING_TERMS: Record<TermKey, BakingTermGuide> = {
  dry_peak: {
    key: 'dry_peak',
    title: '干性发泡（硬性发泡）',
    subtitle: '戚风蛋糕蓬松长高、出炉不塌腰的核心判断标准',
    states: [
      {
        badge: '欠发（湿性大弯钩）',
        tone: 'warn',
        svgKey: 'peak_wet',
        desc: '提起打蛋头呈垂落大弯钩，蛋白霜仍有明显流动性，更适合蛋糕卷。',
        fix: '继续中低速打发 30~45 秒，每 15 秒停机提起来检查一次。'
      },
      {
        badge: '刚好（直立短尖角 ✓）',
        tone: 'good',
        svgKey: 'peak_dry',
        desc: '细腻有丝缎光泽，提起打蛋头呈直立短小尖角；倒扣打蛋盆蛋白纹丝不动。',
        fix: '立刻停止高速打发！改最低速沿盆边转 5 秒整理大气泡即可。'
      },
      {
        badge: '打过头（棉花渣化）',
        tone: 'danger',
        svgKey: 'peak_over',
        desc: '失去光泽、呈一团团棉花或豆腐渣状，切拌时极易结块消泡。',
        fix: '补救：补 10g 未打发蛋白液，用手动打蛋器轻柔抽打 10 下可略微缓和。'
      }
    ]
  },
  emulsify: {
    key: 'emulsify',
    title: '充分乳化',
    subtitle: '油与奶彻底融合为一体，防止戚风烤出沉底布丁层',
    states: [
      {
        badge: '未乳化（油水分离）',
        tone: 'warn',
        svgKey: 'emul_fail',
        desc: '表面浮着肉眼可见的黄色油花，液体清稀不挂壁。',
        fix: '用手动打蛋器快速画 Z 字搅打 25~30 秒，直到完全看不到油珠。'
      },
      {
        badge: '刚好（酸奶状顺滑 ✓）',
        tone: 'good',
        svgKey: 'emul_good',
        desc: '整体变成均匀乳白色、略微浓稠的稀酸奶状态，表面无油星。',
        fix: '立即过筛低筋面粉并轻柔 Z 字拌匀。'
      }
    ]
  },
  fold_cut: {
    key: 'fold_cut',
    title: 'J 字切拌手法',
    subtitle: '既快速混匀蛋黄糊与蛋白霜，又最大限度保住空气气泡',
    states: [
      {
        badge: '错误：画圈搅拌',
        tone: 'danger',
        svgKey: 'fold_wrong',
        desc: '像炒菜或打鸡蛋一样顺时针画圆，30 秒内面糊就会变稀、大量消泡。',
        fix: '停止画圈，改用刮刀抄底翻起。'
      },
      {
        badge: '正确：2点切入 → 8点翻起 ✓',
        tone: 'good',
        svgKey: 'fold_good',
        desc: '刮刀从 2 点钟切入盆底划到 8 点钟翻起，左手同步逆时针转盆；面糊呈绸带飘落。',
        fix: '看不到白色蛋白块立即停手，切勿过度翻拌。'
      }
    ]
  },
  butter_soft: {
    key: 'butter_soft',
    title: '黄油室温软化',
    subtitle: '曲奇酥脆不摊平、挤花顺手的关键温度（约 18~20℃）',
    states: [
      {
        badge: '太硬（刚出冰箱）',
        tone: 'warn',
        svgKey: 'butter_hard',
        desc: '手指戳下去很费力，打发时容易飞溅结块，糖粉无法融匀。',
        fix: '切小块室温回温，或吹风机离 20cm 吹 10 秒，切忌直接融化成液态。'
      },
      {
        badge: '刚好（一戳一个坑 ✓）',
        tone: 'good',
        svgKey: 'butter_good',
        desc: '手指轻轻一按即可轻松压出清晰指印，但黄油整体依然保持固体膏状。',
        fix: '立即加糖粉拌匀，冬天建议先用刮刀压顺再打发。'
      },
      {
        badge: '过头（化成油水）',
        tone: 'danger',
        svgKey: 'butter_melt',
        desc: '边缘透明融化成液态油，烤出来的曲奇会摊成薄饼、纹路全消失。',
        fix: '补救：放入冰箱冷藏 10 分钟凝固至膏状后再继续打发。'
      }
    ]
  },
  water_bath: {
    key: 'water_bath',
    title: '水浴烘烤法',
    subtitle: '借助烤盘热水蒸汽让布丁/芝士受热柔和、表面不开裂无蜂窝',
    states: [
      {
        badge: '水温过凉 / 水太少',
        tone: 'warn',
        svgKey: 'bath_low',
        desc: '冷水入炉导致升温慢、烘烤时间拉长，烤盘见底干烧易致布丁起蜂窝气孔。',
        fix: '倒入 50~60℃ 温热水，水位没过布丁杯高度的 1/3 ~ 1/2。'
      },
      {
        badge: '刚好（温水 1/3 高度 ✓）',
        tone: 'good',
        svgKey: 'bath_good',
        desc: '深烤盘内注入 50℃ 温水约 1.5cm 深，布丁出炉晃动中心如嫩豆腐般微微颤动。',
        fix: '端进烤箱时放慢动作，防止热水溅入布丁液中。'
      }
    ]
  }
};
