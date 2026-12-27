import React, { useMemo, useRef, useState } from 'react';
import { TimerReminders } from './TimerReminders';
import {
  Check,
  Download,
  FileText,
  HardDrive,
  HelpCircle,
  Plus,
  Share2,
  Sparkles,
  Thermometer,
  Trash2,
  Upload
} from 'lucide-react';
import type {
  AiServiceConfig,
  AppPersistedState,
  MoldId,
  MoldOption,
  OvenProfile,
  OvenTraitId
} from '../types/baking';
import {
  BUILTIN_MOLD_IDS,
  MOLD_CATALOG,
  computeCustomMoldFactor,
  computeMeasuredOvenOffset
} from '../utils/bakingMath';
import { createDefaultAiConfig, exportBackupJson, parseBackupJson, MAX_BACKUP_BYTES, restoreLocalServices } from '../utils/storage';
import { computeStorageUsageStats, type StorageBackend } from '../utils/idbStorage';
import {
  exportBackupFile,
  formatBytes,
  hasNativeBackupExport,
  type BackupExportMode
} from '../utils/nativeBackup';
import { logger } from '../utils/logger';
import { BottomSheet } from './BottomSheet';

interface OvenProfileViewProps {
  oven: OvenProfile;
  aiConfig: AiServiceConfig;
  fullState: AppPersistedState;
  storageBackend?: StorageBackend;
  autoOpenAiSheet?: boolean;
  onConsumedAutoOpenAi?: () => void;
  onUpdateOven: (patch: Partial<OvenProfile>) => void;
  onUpdateAiConfig: (patch: Partial<AiServiceConfig>) => void;
  onImportState: (nextState: AppPersistedState) => Promise<boolean>;
  onOpenGuide: () => void;
  onToast: (msg: string) => void;
}

const TRAIT_LIST: { id: OvenTraitId; label: string }[] = [
  { id: 'top_hot', label: '顶管易焦' },
  { id: 'dual_control', label: '上下独立控温' },
  { id: 'convection', label: '带热风' },
  { id: 'slow_preheat', label: '预热偏慢' }
];

export const OvenProfileView: React.FC<OvenProfileViewProps> = ({
  oven,
  aiConfig,
  fullState,
  storageBackend = 'indexeddb',
  autoOpenAiSheet,
  onConsumedAutoOpenAi,
  onUpdateOven,
  onUpdateAiConfig,
  onImportState,
  onOpenGuide,
  onToast
}) => {
  const [sheet, setSheet] = useState<
    null | 'measure' | 'ai' | 'coloros' | 'backup' | 'restore_confirm' | 'rename' | 'logs' | 'add_mold'
  >(autoOpenAiSheet ? 'ai' : null);
  const [exportingMode, setExportingMode] = useState<BackupExportMode | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    state: AppPersistedState;
    fileName: string;
    stats: ReturnType<typeof computeStorageUsageStats>;
  } | null>(null);
  const [dialTemp, setDialTemp] = useState(150);
  const [actualTemp, setActualTemp] = useState(150 + oven.offsetC);
  const [renameInput, setRenameInput] = useState(oven.name);
  const [aiDraft, setAiDraft] = useState<AiServiceConfig>(aiConfig);
  const pendingKeys = (['chat','image'] as const).filter(kind => kind === 'chat'
    ? aiConfig.apiKey && !aiConfig.chatKeyConfirmed
    : aiConfig.imageApiKey && !aiConfig.imageKeyConfirmed);
  const reviewKey = (kind: 'chat' | 'image', keep: boolean) => {
    const next = kind === 'chat'
      ? { ...aiConfig, apiKey: keep ? aiConfig.apiKey : '', chatKeyConfirmed: keep }
      : { ...aiConfig, imageApiKey: keep ? aiConfig.imageApiKey : '', imageKeyConfirmed: keep };
    onUpdateAiConfig(next);
    setAiDraft(next);
    onToast(keep ? '已启用你确认的密钥' : '已清除这项旧密钥');
  };
  const [moldName, setMoldName] = useState('');
  const [moldShape, setMoldShape] = useState<'round' | 'rect' | 'custom'>('round');
  const [moldDiameter, setMoldDiameter] = useState('18');
  const [moldLength, setMoldLength] = useState('20');
  const [moldWidth, setMoldWidth] = useState('20');
  const [moldManualFactor, setMoldManualFactor] = useState('1.0');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (autoOpenAiSheet) {
      setAiDraft(aiConfig);
      setSheet('ai');
      onConsumedAutoOpenAi?.();
    }
  }, [autoOpenAiSheet, aiConfig, onConsumedAutoOpenAi]);

  const sampleBase = 150;
  const sampleDial = oven.autoCalibrate ? sampleBase - oven.offsetC : sampleBase;

  const statusBadge = !oven.calibrated && oven.offsetC === 0
    ? '待校准'
    : oven.offsetC > 0
      ? `偏高 ${oven.offsetC}℃`
      : oven.offsetC < 0
        ? `偏低 ${Math.abs(oven.offsetC)}℃`
        : '精准 0℃';

  const toggleTrait = (id: OvenTraitId) => {
    const exists = oven.traits.includes(id);
    onUpdateOven({
      traits: exists ? oven.traits.filter((t) => t !== id) : [...oven.traits, id]
    });
  };

  const customMolds = oven.customMolds ?? [];

  const handleAddCustomMold = () => {
    const cleanName = moldName.trim();
    if (!cleanName) {
      onToast('请先填写模具名称，例如：7寸圆模 或 空气炸锅锡纸碗');
      return;
    }
    const { factor, spec, error } = computeCustomMoldFactor(moldShape, {
      diameterCm: Number(moldDiameter),
      lengthCm: Number(moldLength),
      widthCm: Number(moldWidth),
      manualFactor: Number(moldManualFactor)
    });
    if (error) { onToast(error); return; }
    const newMold: MoldOption = {
      id: `custom_mold_${Date.now()}`,
      name: cleanName.slice(0, 18),
      spec,
      factorFrom6Inch: factor,
      isCustom: true,
      shape: moldShape
    };
    const nextCustom = [...customMolds, newMold];
    const nextOwned = oven.ownedMoldIds.includes(newMold.id)
      ? oven.ownedMoldIds
      : [...oven.ownedMoldIds, newMold.id];
    onUpdateOven({
      customMolds: nextCustom,
      ownedMoldIds: nextOwned,
      defaultMoldId: oven.defaultMoldId || newMold.id
    });
    setMoldName('');
    setSheet(null);
    onToast(`已添加常备模具「${newMold.name}」（换算 ×${factor}）`);
  };

  const handleDeleteCustomMold = (id: MoldId) => {
    if (fullState.session?.moldId === id) {
      onToast('这只模具正在制作中使用，请先完成或结束本次制作。');
      return;
    }
    const nextCustom = customMolds.filter((m) => m.id !== id);
    const nextOwned = oven.ownedMoldIds.filter((x) => x !== id);
    const nextDefault = oven.defaultMoldId === id ? (nextOwned[0] ?? '') : oven.defaultMoldId;
    onUpdateOven({
      customMolds: nextCustom,
      ownedMoldIds: nextOwned,
      defaultMoldId: nextDefault
    });
    onToast('已移除该自定义模具');
  };

  const toggleMoldOwned = (id: MoldId) => {
    const exists = oven.ownedMoldIds.includes(id);
    const nextOwned = exists
      ? oven.ownedMoldIds.filter((x) => x !== id)
      : [...oven.ownedMoldIds, id];
    const nextDefault =
      !nextOwned.includes(oven.defaultMoldId)
        ? nextOwned[0] ?? ''
        : oven.defaultMoldId;
    onUpdateOven({ ownedMoldIds: nextOwned, defaultMoldId: nextDefault });
  };

  const storageStats = useMemo(
    () => computeStorageUsageStats(fullState, storageBackend),
    [fullState, storageBackend]
  );
  const nativeBackupReady = hasNativeBackupExport();

  const handleExportBackup = async (mode: BackupExportMode) => {
    if (exportingMode) return;
    setExportingMode(mode);
    try {
      const json = exportBackupJson(fullState);
      const res = await exportBackupFile(json, mode);
      if (res.ok) {
        if (res.mode === 'share') {
          onToast('已拉起分享，可发给微信文件传输助手保存');
        } else {
          onToast(`已保存到 ${res.displayPath ?? res.fileName}`);
        }
        setSheet(null);
      } else if (!res.cancelled) {
        onToast(res.error);
      }
    } finally {
      setExportingMode(null);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      onToast('备份文件过大（超过 200 MB），请确认选对了文件');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      onToast('读取备份文件失败，请换个位置或重新选择');
    };
    reader.onload = () => {
      const res = parseBackupJson(String(reader.result ?? ''));
      if (!res.ok) {
        onToast(res.error);
        return;
      }
      if (res.incomplete) {
        onToast('备份中有缺损记录，已停止覆盖。请核对原文件。');
        return;
      }
      setPendingRestore({
        state: restoreLocalServices(res.state, aiConfig),
        fileName: file.name,
        stats: computeStorageUsageStats(res.state, storageBackend)
      });
      setSheet('restore_confirm');
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || restoring) return;
    const { state, stats } = pendingRestore;
    setRestoring(true);
    const saved = await onImportState(state);
    setRestoring(false);
    if (!saved) return;
    setPendingRestore(null);
    setSheet(null);
    onToast(
      `已恢复：${stats.customRecipeCount} 个自建配方、${stats.workCount} 张成品照、${stats.tweakLogCount} 条微调`
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="px-4 pt-3 pb-2.5 border-b border-[#E8DDD0] flex items-center justify-between gap-2 shrink-0 bg-[#FBF6EE]">
        <h1 className="text-xl font-extrabold tracking-tight">烤箱与设置</h1>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDialTemp(150);
              setActualTemp(150 + oven.offsetC);
              setSheet('measure');
            }}
            className="min-h-11 px-3.5 rounded-xl bg-bake-primary-deep text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <Thermometer className="w-3.5 h-3.5" />
            <span>测温差</span>
          </button>
          <button
            type="button"
            onClick={onOpenGuide}
            aria-label="使用指南"
            className="min-h-11 min-w-11 rounded-xl bg-white border border-[#E8DDD0] text-[#6E5E52] flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 pb-28">
        {/* 1. 智能服务卡（主界面不暴露英文模型代号，高级配置收进抽屉） */}
        <section className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-extrabold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-bake-primary-deep shrink-0" />
              <span>暖暖与陈师傅</span>
              <span className="px-2 py-0.5 rounded-full bg-[#E7F4ED] text-[#2D7452] text-[11px] font-bold">
                {pendingKeys.length ? '旧密钥待确认' : aiConfig.apiKey.trim() ? '已配置' : '离线可用'}
              </span>
            </div>
            <div className="text-xs text-[#6E5E52] mt-0.5 truncate">
              {pendingKeys.length ? '旧密钥已暂停，请在「高级」核对来源' : aiConfig.apiKey.trim()
                ? `已配置对话${aiConfig.imageApiKey.trim() && aiConfig.imageBaseUrl.trim() ? '与封面生图' : ''} · 联网后可试用`
                : '写教程与 AI 问答需在「高级」填写密钥'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setAiDraft(aiConfig);
              setSheet('ai');
            }}
            className="min-h-11 px-3.5 rounded-xl bg-[#FDF0E5] text-[#9E4615] text-xs font-bold cursor-pointer shrink-0 active:scale-95"
          >
            高级
          </button>
        </section>

        <TimerReminders />

        {/* 2. 烤箱温差校准卡 */}
        <section className="p-4 rounded-2xl bg-white border border-[#E8DDD0] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-extrabold truncate">{oven.name}</h2>
              <button
                type="button"
                onClick={() => {
                  setRenameInput(oven.name);
                  setSheet('rename');
                }}
                className="min-h-9 px-2.5 rounded-lg bg-[#F3EAE0] text-[#2B1F17] text-xs font-semibold cursor-pointer shrink-0"
              >
                改名
              </button>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#FDF0E5] text-[#9E4615] text-xs font-bold shrink-0">
              {statusBadge}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#FBF6EE] border border-[#E8DDD0] flex items-center justify-between gap-2">
            <div className="text-center flex-1">
              <div className="text-xs text-[#6E5E52]">配方写</div>
              <div className="text-xl font-extrabold tabular-nums">{sampleBase}℃</div>
            </div>
            <span className="text-xs font-bold text-[#9E4615] tabular-nums">
              {!oven.autoCalibrate
                ? '原温'
                : oven.offsetC > 0
                  ? `−${oven.offsetC}℃ →`
                  : oven.offsetC < 0
                    ? `+${Math.abs(oven.offsetC)}℃ →`
                    : '0℃ →'}
            </span>
            <div className="text-center flex-1">
              <div className="text-xs font-bold text-[#9E4615]">你家设</div>
              <div className="text-2xl font-black text-bake-primary-deep tabular-nums">{sampleDial}℃</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateOven({ offsetC: Math.max(-30, oven.offsetC - 5), calibrated: true })
              }
              className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-xs font-bold cursor-pointer shrink-0"
            >
              −5
            </button>
            <input
              type="range"
              min={-30}
              max={30}
              step={5}
              value={oven.offsetC}
              onChange={(e) => onUpdateOven({ offsetC: Number(e.target.value), calibrated: true })}
              style={{ ['--val' as string]: `${Math.max(0, Math.min(100, ((oven.offsetC + 30) / 60) * 100))}%` }}
              className="oven-slider flex-1"
            />
            <button
              type="button"
              onClick={() =>
                onUpdateOven({ offsetC: Math.min(30, oven.offsetC + 5), calibrated: true })
              }
              className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-xs font-bold cursor-pointer shrink-0"
            >
              +5
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {TRAIT_LIST.map((t) => {
              const on = oven.traits.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTrait(t.id)}
                  className={`min-h-10 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                    on
                      ? 'bg-[#FDF0E5] border-[#F2C9A8] text-[#9E4615]'
                      : 'bg-[#FBF6EE] border-[#E8DDD0] text-[#2B1F17]'
                  }`}
                >
                  {on ? '✓ ' : ''}
                  {t.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. 常备模具（支持内置勾选 + 自主添加自定义模具） */}
        <section className="p-4 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold">常备模具</h2>
              <span className="text-xs text-[#6E5E52]">已选 {oven.ownedMoldIds.length}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMoldName('');
                setMoldShape('round');
                setMoldDiameter('18');
                setMoldLength('20');
                setMoldWidth('20');
                setMoldManualFactor('1.0');
                setSheet('add_mold');
              }}
              className="min-h-11 px-3 rounded-xl bg-[#FDF0E5] text-[#9E4615] text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>添加模具</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {BUILTIN_MOLD_IDS.map((mid) => {
              const m = MOLD_CATALOG[mid];
              const owned = oven.ownedMoldIds.includes(mid);
              return (
                <button
                  key={mid}
                  type="button"
                  onClick={() => toggleMoldOwned(mid)}
                  className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer text-left ${
                    owned
                      ? 'bg-[#E7F4ED] border-[#A8D7BE] text-[#2D7452]'
                      : 'bg-[#FBF6EE] border-[#E8DDD0] text-[#2B1F17]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                      owned ? 'bg-[#2D7452] text-white' : 'border border-[#C9BBAE]'
                    }`}
                  >
                    {owned && <Check className="w-3 h-3" />}
                  </span>
                  <span className="truncate">{m.name.replace('活底', '')}</span>
                </button>
              );
            })}

            {customMolds.map((m) => {
              const owned = oven.ownedMoldIds.includes(m.id);
              return (
                <div
                  key={m.id}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-1 ${
                    owned
                      ? 'bg-[#E7F4ED] border-[#A8D7BE] text-[#2D7452]'
                      : 'bg-[#FBF6EE] border-[#E8DDD0] text-[#6E5E52]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleMoldOwned(m.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        owned ? 'bg-[#2D7452] text-white' : 'border border-[#C9BBAE]'
                      }`}
                    >
                      {owned && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate">{m.name}</div>
                      <div className="text-[10px] opacity-75 font-medium truncate">
                        {m.spec} · ×{m.factorFrom6Inch}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomMold(m.id)}
                    aria-label={`删除${m.name}`}
                    className="p-1 rounded-lg text-[#B83227]/75 hover:bg-[#FDECEC] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. 极简实操开关 */}
        <section className="p-4 rounded-2xl bg-white border border-[#E8DDD0] space-y-1">
          <div className="flex items-center justify-between pb-1">
            <h2 className="text-sm font-extrabold">实操偏好</h2>
            <button
              type="button"
              onClick={() => setSheet('coloros')}
              className="min-h-10 px-2 rounded-lg text-xs font-bold text-bake-primary-deep cursor-pointer"
            >
              一加/iQOO 保活 ›
            </button>
          </div>
          {[
            { key: 'keepAwake' as const, label: '屏幕常亮' },
            { key: 'volumeFlip' as const, label: '音量键翻页' },
            { key: 'voiceReady' as const, label: '免手语音' }
          ].map((item) => {
            const on = oven.prefs[item.key];
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => onUpdateOven({ prefs: { ...oven.prefs, [item.key]: !on } })}
                className="w-full min-h-11 flex items-center justify-between text-xs cursor-pointer text-left"
              >
                <span className="font-bold text-bake-ink">{item.label}</span>
                <span
                  className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                    on ? 'bg-[#2D7452] justify-end' : 'bg-[#D6CCC2] justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow" />
                </span>
              </button>
            );
          })}
        </section>

        {/* 5. 存储状态、备份与日志 */}
        <section className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-[#2B1F17] min-w-0">
              <HardDrive className="w-3.5 h-3.5 text-[#2D7452] shrink-0" />
              <span className="truncate">
                {storageStats.backend === 'indexeddb' ? '大容量本地存储' : '基础本地存储'}
              </span>
            </div>
            <span className="text-[#6E5E52] font-semibold tabular-nums shrink-0">
              照片 {storageStats.mediaImageCount} 张 · 约 {formatBytes(storageStats.estimatedBytes)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs font-bold">
            <button
              type="button"
              onClick={() => setSheet('backup')}
              className="min-h-11 py-2.5 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-[#2B1F17] flex items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出备份</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-11 py-2.5 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-[#2B1F17] flex items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>恢复备份</span>
            </button>
            <button
              type="button"
              onClick={() => setSheet('logs')}
              className="min-h-11 py-2.5 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-[#2B1F17] flex items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>运行日志</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json,text/plain,application/octet-stream"
            onChange={handleImportFile}
            className="hidden"
          />
        </section>
      </div>

      {/* 抽屉：添加自定义常备模具 */}
      <BottomSheet open={sheet === 'add_mold'} title="添加我家常备模具" onClose={() => setSheet(null)}>
        {(() => {
          const preview = computeCustomMoldFactor(moldShape, {
            diameterCm: Number(moldDiameter),
            lengthCm: Number(moldLength),
            widthCm: Number(moldWidth),
            manualFactor: Number(moldManualFactor)
          });
          return (
            <div className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-[#6E5E52]">模具名称</label>
                <input
                  type="text"
                  value={moldName}
                  onChange={(e) => setMoldName(e.target.value)}
                  placeholder="例如：7寸圆模、18×18方模、磅蛋糕长条模"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8DDD0] text-sm font-bold outline-none focus:border-[#C45D22]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-[#6E5E52]">形状与换算方式</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { key: 'round' as const, label: '圆形模' },
                    { key: 'rect' as const, label: '方形/长方模' },
                    { key: 'custom' as const, label: '按倍率自填' }
                  ].map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setMoldShape(s.key)}
                      className={`min-h-11 py-2 rounded-xl border font-bold cursor-pointer ${
                        moldShape === s.key
                          ? 'bg-bake-primary-deep text-white border-bake-primary-deep'
                          : 'bg-white text-[#2B1F17] border-[#E8DDD0]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5">
                {moldShape === 'round' && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold">模具内径（厘米）</span>
                    <input
                      type="number"
                      min={5}
                      max={40}
                      step={0.5}
                      value={moldDiameter}
                      onChange={(e) => setMoldDiameter(e.target.value)}
                      className="w-24 px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-right font-extrabold tabular-nums outline-none"
                    />
                  </div>
                )}
                {moldShape === 'rect' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <span className="font-bold text-[#6E5E52]">长（厘米）</span>
                      <input
                        type="number"
                        min={5}
                        max={50}
                        step={0.5}
                        value={moldLength}
                        onChange={(e) => setMoldLength(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-extrabold tabular-nums outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="font-bold text-[#6E5E52]">宽（厘米）</span>
                      <input
                        type="number"
                        min={5}
                        max={50}
                        step={0.5}
                        value={moldWidth}
                        onChange={(e) => setMoldWidth(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-extrabold tabular-nums outline-none"
                      />
                    </div>
                  </div>
                )}
                {moldShape === 'custom' && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold">相对 6寸圆模倍率</span>
                    <input
                      type="number"
                      min={0.2}
                      max={5}
                      step={0.1}
                      value={moldManualFactor}
                      onChange={(e) => setMoldManualFactor(e.target.value)}
                      className="w-24 px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] text-right font-extrabold tabular-nums outline-none"
                    />
                  </div>
                )}

                <div className="pt-2 border-t border-[#F0E7DB] flex items-center justify-between text-[#9E4615]">
                  {preview.error ? <span role="alert">{preview.error}</span> : <>
                    <span className="font-semibold">自动算得规格：{preview.spec}</span>
                    <span className="font-black tabular-nums">×{preview.factor} 倍</span>
                  </>}
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddCustomMold}
                disabled={!!preview.error}
                className="disabled:opacity-45 w-full min-h-12 py-3.5 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer"
              >
                保存并加入配方换算列表
              </button>
            </div>
          );
        })()}
      </BottomSheet>

      {/* 对话与封面生图使用独立配置 */}
      <BottomSheet open={sheet === 'ai'} title="AI 联网搜索与生图配置" onClose={() => setSheet(null)}>
        {pendingKeys.length ? (
          <div className="space-y-3 text-sm">
            <p className="leading-relaxed">旧版本可能自带密钥，来源无法自动识别。待确认的密钥已停用。只保留你本人填写的密钥，来源不明时请清除。</p>
            {pendingKeys.map(kind => (
              <section key={kind} className="space-y-2 rounded-2xl bg-[#FBF6EE] p-3">
                <h3 className="font-bold">{kind === 'chat' ? '对话' : '封面生图'}密钥</h3>
                <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                  <button type="button" className="min-h-12 rounded-xl bg-white text-[#9E4615]"
                    onClick={() => reviewKey(kind, false)}>清除旧密钥</button>
                  <button type="button" className="min-h-12 rounded-xl bg-[#E7F4ED] text-[#2D7452]"
                    onClick={() => reviewKey(kind, true)}>是我填写的，保留</button>
                </div>
              </section>
            ))}
          </div>
        ) : (
        <div className="space-y-3 text-xs">
          <div className="p-3 rounded-2xl bg-[#E7F4ED] border border-[#A8D7BE] text-[#2D7452] flex items-center justify-between gap-2">
            <span className="font-bold">当前版本未预置对话密钥和生图密钥，离线配方和本地智库可直接使用</span>
            <button type="button" onClick={() => {
              setAiDraft(createDefaultAiConfig());
              onToast('已重置地址并清空输入框，保存配置后生效');
            }} className="px-2.5 py-2 rounded-xl bg-white border border-[#A8D7BE] font-bold shrink-0 cursor-pointer">
              清空并重置
            </button>
          </div>
          <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5">
            <div className="font-extrabold text-[#9E4615]">对话与联网诊断接口（默认智谱，可改 DeepSeek）</div>
            <div className="space-y-1">
              <label className="font-bold text-[#6E5E52]">API 地址（Base URL）</label>
              <input
                type="url"
                value={aiDraft.baseUrl}
                onChange={(e) => setAiDraft({ ...aiDraft, baseUrl: e.target.value, apiKey: '' })}
                placeholder="https://open.bigmodel.cn/api/paas/v4/chat/completions"
                className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-mono outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-[#6E5E52]">API Key（更改地址后需重填）</label>
              <input
                type="password"
                value={aiDraft.apiKey}
                onChange={(e) => setAiDraft({ ...aiDraft, apiKey: e.target.value })}
                placeholder="填入对话服务密钥"
                className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-mono outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-bold text-[#6E5E52]">模型名</label>
                <input
                  type="text"
                  value={aiDraft.model}
                  onChange={(e) => setAiDraft({ ...aiDraft, model: e.target.value })}
                  placeholder="glm-5.3-flash"
                  className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-mono outline-none"
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiDraft.enableWebSearch}
                    onChange={(e) => setAiDraft({ ...aiDraft, enableWebSearch: e.target.checked })}
                    className="accent-[#C45D22]"
                  />
                  <span>启用联网搜索</span>
                </label>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2.5">
            <div className="font-extrabold text-[#2D7452]">新教程封面生图（选填）</div>
            <div className="space-y-1">
              <label className="font-bold text-[#6E5E52]">生图 Base URL</label>
              <input
                type="url"
                value={aiDraft.imageBaseUrl}
                onChange={(e) => setAiDraft({ ...aiDraft, imageBaseUrl: e.target.value, imageApiKey: '' })}
                placeholder="https://your-image-api.example.com"
                className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-mono outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-[#6E5E52]">生图 API Key（更改地址后需重填）</label>
              <input
                type="password"
                value={aiDraft.imageApiKey}
                onChange={(e) => setAiDraft({ ...aiDraft, imageApiKey: e.target.value })}
                placeholder="sk-..."
                className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-mono outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-[#6E5E52]">生图模型</label>
              <input
                type="text"
                value={aiDraft.imageModel}
                onChange={(e) => setAiDraft({ ...aiDraft, imageModel: e.target.value })}
                placeholder="gpt-image-2.6-flare"
                className="w-full px-3 py-2 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-mono outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onUpdateAiConfig({ ...aiDraft, apiKey: aiDraft.apiKey.trim(), imageApiKey: aiDraft.imageApiKey.trim(),
                chatKeyConfirmed: !!aiDraft.apiKey.trim(), imageKeyConfirmed: !!aiDraft.imageApiKey.trim() });
              setSheet(null);
              onToast('AI 接口配置已保存到本机');
            }}
            className="w-full min-h-12 py-3.5 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer"
          >
            保存配置
          </button>
        </div>
        )}
      </BottomSheet>

      {/* 抽屉：防绕晕测温计算器 */}
      <BottomSheet open={sheet === 'measure'} title="温差自动计算器" onClose={() => setSheet(null)}>
        {(() => {
          const offset = computeMeasuredOvenOffset(dialTemp, actualTemp);
          return (
            <div className="space-y-3.5 text-xs">
              <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">1. 旋钮拧到了</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDialTemp((v) => Math.max(100, v - 5))}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      −5
                    </button>
                    <span className="w-14 text-center text-base font-extrabold tabular-nums">
                      {dialTemp}℃
                    </span>
                    <button
                      type="button"
                      onClick={() => setDialTemp((v) => Math.min(230, v + 5))}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      +5
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t border-[#F0E7DB]">
                  <span className="font-bold">2. 温度计实测</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActualTemp((v) => Math.max(80, v - 5))}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      −5
                    </button>
                    <span className="w-14 text-center text-base font-extrabold text-bake-primary-deep tabular-nums">
                      {actualTemp}℃
                    </span>
                    <button
                      type="button"
                      onClick={() => setActualTemp((v) => Math.min(260, v + 5))}
                      className="w-11 h-11 rounded-xl bg-[#FBF6EE] border border-[#E8DDD0] font-bold cursor-pointer"
                    >
                      +5
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#FDF0E5] text-[#9E4615] font-semibold leading-relaxed">
                {offset > 0
                  ? `实测偏高 ${offset}℃：以后配方写 150℃ 你拧到 ${150 - offset}℃`
                  : offset < 0
                    ? `实测偏低 ${Math.abs(offset)}℃：以后配方写 150℃ 你拧到 ${150 + Math.abs(offset)}℃`
                    : '控温精准，无需增减温差'}
              </div>

              <button
                type="button"
                onClick={() => {
                  onUpdateOven({ offsetC: offset, calibrated: true, autoCalibrate: true });
                  setSheet(null);
                  onToast('已应用烤箱温差');
                }}
                className="w-full min-h-12 py-3.5 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer"
              >
                应用到烤箱档案
              </button>
            </div>
          );
        })()}
      </BottomSheet>

      {/* 抽屉：一加 / iQOO 保活 */}
      <BottomSheet open={sheet === 'coloros'} title="一加 / iQOO 后台保活" onClose={() => setSheet(null)}>
        <div className="space-y-2.5 text-xs leading-relaxed">
          <div className="p-3 rounded-2xl bg-white border border-[#E8DDD0]">
            <div className="font-bold">一加（ColorOS）</div>
            <p className="text-[#6E5E52] mt-1">
              设置 → 应用 → 应用管理 → 甜帮帮 → 耗电管理 → 允许完全后台行为。
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-white border border-[#E8DDD0]">
            <div className="font-bold">iQOO（OriginOS）</div>
            <p className="text-[#6E5E52] mt-1">
              设置 → 应用与权限 → 应用管理 → 甜帮帮 → 电池 → 允许后台高耗电，多任务卡片下拉锁定。
            </p>
          </div>
        </div>
      </BottomSheet>

      {/* 抽屉：导出备份 */}
      <BottomSheet
        open={sheet === 'backup'}
        title="备份数据与照片"
        subtitle="换机或重装前导出，之后点「恢复备份」即可完整导回"
        onClose={() => {
          if (!exportingMode) setSheet(null);
        }}
      >
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6E5E52]">烤箱档案</span>
              <span className="font-bold text-[#2B1F17] truncate">
                {oven.name}（{statusBadge}）
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6E5E52]">自建与 AI 配方</span>
              <span className="font-bold text-[#2B1F17] tabular-nums">
                {storageStats.customRecipeCount} 个
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6E5E52]">成品照片</span>
              <span className="font-bold text-[#2B1F17] tabular-nums">
                {storageStats.workCount} 张
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6E5E52]">微调本记录</span>
              <span className="font-bold text-[#2B1F17] tabular-nums">
                {storageStats.tweakLogCount} 条
              </span>
            </div>
            <div className="pt-2 border-t border-[#F0E7DB] flex items-center justify-between gap-2">
              <span className="text-[#6E5E52]">预计备份体积</span>
              <span className="font-extrabold text-[#2D7452] tabular-nums">
                约 {formatBytes(storageStats.estimatedBytes)}
              </span>
            </div>
          </div>

          <p className="text-xs text-[#6E5E52] leading-relaxed px-1">
            备份会移除 AI 密钥，包含本机照片、心得、库存与制作计划，请保存在个人设备上。
          </p>

          <div className="space-y-2">
            <button
              type="button"
              disabled={exportingMode !== null}
              onClick={() => void handleExportBackup('save')}
              className="w-full min-h-12 py-3 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>
                {exportingMode === 'save'
                  ? '正在保存备份文件…'
                  : nativeBackupReady
                    ? '保存到手机「下载/甜帮帮」'
                    : '下载备份文件'}
              </span>
            </button>
            <button
              type="button"
              disabled={exportingMode !== null}
              onClick={() => void handleExportBackup('share')}
              className="w-full min-h-12 py-3 rounded-2xl bg-[#F3EAE0] border border-[#E8DDD0] text-[#2B1F17] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-60"
            >
              <Share2 className="w-4 h-4" />
              <span>
                {exportingMode === 'share' ? '正在准备分享…' : '分享给微信 / 网盘保存'}
              </span>
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* 抽屉：恢复备份确认 */}
      <BottomSheet
        open={sheet === 'restore_confirm' && pendingRestore !== null}
        title="确认恢复这份备份？"
        subtitle={pendingRestore?.fileName}
        onClose={() => {
          if (restoring) return;
          setPendingRestore(null);
          setSheet(null);
        }}
      >
        {pendingRestore && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-2xl bg-white border border-[#E8DDD0] space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E5E52]">备份内烤箱</span>
                <span className="font-bold text-[#2B1F17] truncate">
                  {pendingRestore.state.oven.name}
                </span>
              </div>
              <div className="text-xs text-[#6E5E52] text-right">本机当前 → 恢复后</div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E5E52]">自建与 AI 配方</span>
                <span className="font-bold text-[#2B1F17] tabular-nums">
                  {storageStats.customRecipeCount} → {pendingRestore.stats.customRecipeCount} 个
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E5E52]">成品照片</span>
                <span className="font-bold text-[#2B1F17] tabular-nums">
                  {storageStats.workCount} → {pendingRestore.stats.workCount} 张
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E5E52]">微调本记录</span>
                <span className="font-bold text-[#2B1F17] tabular-nums">
                  {storageStats.tweakLogCount} → {pendingRestore.stats.tweakLogCount} 条
                </span>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FFF4DB] border border-[#F0CE82] text-xs text-[#2B1F17] leading-relaxed">
              恢复后将用这份备份替换手机当前的记录与照片；本机已配置的 AI 服务将保留。请先导出未备份的内容。
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => {
                  setPendingRestore(null);
                  setSheet(null);
                }}
                className="min-h-12 rounded-2xl bg-[#F3EAE0] text-[#2B1F17] text-sm font-bold cursor-pointer active:scale-95"
              >
                取消
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={handleConfirmRestore}
                className="min-h-12 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer active:scale-95"
              >
                {restoring ? '正在恢复…' : '确认恢复'}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* 抽屉：改名 */}
      <BottomSheet open={sheet === 'rename'} title="修改烤箱名称" onClose={() => setSheet(null)}>
        <div className="space-y-3">
          <input
            type="text"
            value={renameInput}
            onChange={(e) => setRenameInput(e.target.value)}
            className="w-full px-3.5 py-3 rounded-xl bg-white border border-[#E8DDD0] text-sm font-bold outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (renameInput.trim()) {
                onUpdateOven({ name: renameInput.trim() });
                setSheet(null);
              }
            }}
            className="w-full min-h-12 py-3 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer"
          >
            保存
          </button>
        </div>
      </BottomSheet>

      {/* 抽屉：日志 */}
      <BottomSheet open={sheet === 'logs'} title="运行日志" onClose={() => setSheet(null)}>
        <div className="space-y-2">
          {logger.getAll().length === 0 ? (
            <div className="py-6 text-center text-xs text-[#6E5E52]">暂无日志</div>
          ) : (
            logger.getAll().map((log) => (
              <div key={log.id} className="p-2.5 rounded-xl bg-white border border-[#E8DDD0] text-xs font-mono">
                <div className="flex justify-between font-bold">
                  <span>
                    [{log.level}] {log.module}
                  </span>
                  <span className="text-[#6E5E52]">{log.timestamp}</span>
                </div>
                <div className="font-sans text-[#2B1F17] mt-0.5">{log.message}</div>
              </div>
            ))
          )}
          <button
            type="button"
            onClick={() => {
              logger.clear();
              setSheet(null);
            }}
            className="w-full py-2.5 rounded-xl bg-[#F3EAE0] text-[#6E5E52] text-xs font-bold cursor-pointer"
          >
            清空日志
          </button>
        </div>
      </BottomSheet>
    </div>
  );
};
