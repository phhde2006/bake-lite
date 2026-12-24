import { logger } from './logger';

interface NativeBackupBridge {
  beginBackupExport?: (fileName: string) => string;
  appendBackupChunk?: (sessionId: string, chunk: string) => string;
  finishBackupExport?: (sessionId: string, mode: 'save' | 'share') => string;
  abortBackupExport?: (sessionId: string) => void;
}

interface NativeBridgeResponse {
  ok?: boolean;
  mode?: string;
  fileName?: string;
  displayPath?: string;
  sessionId?: string;
  error?: string;
}

export type BackupExportMode = 'save' | 'share';

export type ExportBackupResult =
  | {
      ok: true;
      mode: BackupExportMode;
      fileName: string;
      displayPath?: string;
      usedNative: boolean;
    }
  | {
      ok: false;
      cancelled?: boolean;
      error: string;
      usedNative: boolean;
    };

const CHUNK_CHARS = 256 * 1024;
const SAF_PICKER_TIMEOUT_MS = 120_000;

function getNativeBackupBridge(): NativeBackupBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { BakeLiteNative?: NativeBackupBridge }).BakeLiteNative;
}

export function hasNativeBackupExport(): boolean {
  const b = getNativeBackupBridge();
  return Boolean(
    b &&
      typeof b.beginBackupExport === 'function' &&
      typeof b.appendBackupChunk === 'function' &&
      typeof b.finishBackupExport === 'function'
  );
}

export function buildBackupFileName(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `甜帮帮_备份_${y}${m}${d}_${hh}${mm}.json`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return '< 1 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseNativeResponse(raw: string | undefined): NativeBridgeResponse {
  if (!raw) return { ok: false, error: '原生导出未返回结果' };
  try {
    const parsed = JSON.parse(raw) as NativeBridgeResponse;
    return parsed && typeof parsed === 'object' ? parsed : { ok: false, error: '原生导出响应格式无效' };
  } catch {
    return { ok: false, error: '原生导出响应解析失败' };
  }
}

function waitForSafBackupResult(fallbackName: string): Promise<ExportBackupResult> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (res: ExportBackupResult) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      window.removeEventListener('bakelite-native-backup-result', onEvent);
      resolve(res);
    };

    const onEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeBridgeResponse>).detail ?? {};
      if (detail.ok) {
        finish({
          ok: true,
          mode: 'save',
          fileName: detail.fileName || fallbackName,
          displayPath: detail.displayPath || '所选保存位置',
          usedNative: true
        });
      } else if (detail.error === 'CANCELLED') {
        finish({ ok: false, cancelled: true, error: '已取消保存', usedNative: true });
      } else {
        finish({ ok: false, error: detail.error || '保存备份文件失败', usedNative: true });
      }
    };

    const timer = window.setTimeout(() => {
      finish({ ok: false, cancelled: true, error: '等待保存位置超时，请重试', usedNative: true });
    }, SAF_PICKER_TIMEOUT_MS);

    window.addEventListener('bakelite-native-backup-result', onEvent);
  });
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof setTimeout === 'function') setTimeout(resolve, 0);
    else resolve();
  });
}

/**
 * 跨平台备份导出：
 * - 安卓 App 环境：分块流式写入原生缓存（低内存占用，支持百兆级备份），按需直存「下载/甜帮帮」或拉起系统分享；
 * - 浏览器环境：支持 Web Share 文件分享或标准 Blob 下载。
 */
export async function exportBackupFile(
  jsonContent: string,
  mode: BackupExportMode,
  fileName: string = buildBackupFileName()
): Promise<ExportBackupResult> {
  const bridge = getNativeBackupBridge();

  if (
    bridge &&
    typeof bridge.beginBackupExport === 'function' &&
    typeof bridge.appendBackupChunk === 'function' &&
    typeof bridge.finishBackupExport === 'function'
  ) {
    let sessionId: string | null = null;
    try {
      const beginRes = parseNativeResponse(bridge.beginBackupExport(fileName));
      if (!beginRes.ok || !beginRes.sessionId) {
        return {
          ok: false,
          error: beginRes.error || '无法创建备份文件，请检查手机空间',
          usedNative: true
        };
      }
      sessionId = beginRes.sessionId;
      const resolvedName = beginRes.fileName || fileName;

      let chunkIndex = 0;
      for (let offset = 0; offset < jsonContent.length;) {
        let end = Math.min(offset + CHUNK_CHARS, jsonContent.length);
        // 原生桥逐块转 UTF-8，不能把一个代理对拆给两次编码。
        if (end < jsonContent.length && /[\uD800-\uDBFF]/.test(jsonContent[end - 1])) end--;
        const slice = jsonContent.slice(offset, end);
        offset = end;
        const appendRes = parseNativeResponse(bridge.appendBackupChunk(sessionId, slice));
        if (!appendRes.ok) {
          sessionId = null;
          return {
            ok: false,
            error: appendRes.error || '写入备份数据失败',
            usedNative: true
          };
        }
        chunkIndex += 1;
        if (chunkIndex % 4 === 0) await yieldFrame();
      }

      const finishRes = parseNativeResponse(bridge.finishBackupExport(sessionId, mode));
      sessionId = null;
      if (!finishRes.ok) {
        return {
          ok: false,
          error: finishRes.error || '导出备份失败，请重试',
          usedNative: true
        };
      }

      if (finishRes.mode === 'save_picker') {
        return await waitForSafBackupResult(finishRes.fileName || resolvedName);
      }

      logger.info(
        'Backup',
        mode === 'share'
          ? `已拉起系统分享备份：${finishRes.fileName || resolvedName}`
          : `已保存备份至：${finishRes.displayPath || resolvedName}`
      );
      return {
        ok: true,
        mode,
        fileName: finishRes.fileName || resolvedName,
        displayPath: finishRes.displayPath,
        usedNative: true
      };
    } catch {
      if (sessionId) {
        try {
          bridge.abortBackupExport?.(sessionId);
        } catch {
          // ignore
        }
      }
      return { ok: false, error: '导出备份时出现异常，请重试', usedNative: true };
    }
  }

  // 浏览器环境回退
  try {
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });

    if (
      mode === 'share' &&
      typeof navigator !== 'undefined' &&
      typeof File !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      const file = new File([blob], fileName, { type: 'application/json' });
      const canShareFiles =
        typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
      if (canShareFiles) {
        try {
          await navigator.share({ files: [file], title: fileName });
          return { ok: true, mode: 'share', fileName, usedNative: false };
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return { ok: false, cancelled: true, error: '已取消分享', usedNative: false };
          }
          // 分享受限时静默回退至浏览器下载
        }
      }
    }

    if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      return { ok: false, error: '当前环境不支持文件下载', usedNative: false };
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);

    logger.info('Backup', `已通过浏览器下载备份：${fileName}`);
    return {
      ok: true,
      mode: 'save',
      fileName,
      displayPath: '浏览器下载目录',
      usedNative: false
    };
  } catch {
    return { ok: false, error: '导出备份失败，请重试', usedNative: false };
  }
}
