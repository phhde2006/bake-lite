const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 48_000_000;
const MAX_SOURCE_EDGE = 32768;
export const MAX_IMAGE_DATA_URL_LENGTH = 1_000_000;

/** 等比例缩小图片 Blob/File，并以轻量 JPEG DataURL 存入本地。 */
export function compressImageBlobToDataUrl(
  blob: Blob,
  maxEdge = 840,
  quality = 0.78,
  signal?: AbortSignal
): Promise<string> {
  const abortError = () => signal?.reason ?? new DOMException('已取消图片压缩', 'AbortError');
  if (signal?.aborted) return Promise.reject(abortError());
  if (blob.type && !/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon|heic|heif)$/i.test(blob.type)) {
    return Promise.reject(new Error('图片格式不受支持，请换一张重试'));
  }
  if (!blob.size) return Promise.reject(new Error('图片内容为空'));
  if (blob.size > MAX_FILE_BYTES) return Promise.reject(new Error('图片文件超过 32 MB，请先缩小后重试'));
  if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('当前环境不支持图片压缩'));
  }
  const edge = Number.isFinite(maxEdge) ? Math.max(1, Math.min(2048, Math.floor(maxEdge))) : 840;
  const jpegQuality = Number.isFinite(quality) ? Math.max(0, Math.min(1, quality)) : 0.78;

  return new Promise((resolve, reject) => {
    const img = new Image();
    const source = URL.createObjectURL(blob);
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('图片读取超时，请缩小图片后重试'));
    }, 15000);
    const onAbort = () => { cleanup(); reject(abortError()); };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
      window.clearTimeout(timeout);
      img.onload = img.onerror = null;
      img.removeAttribute('src');
      URL.revokeObjectURL(source);
    };

    img.onerror = () => {
      cleanup();
      reject(new Error('图片已损坏或格式不受支持，请换一张重试'));
    };
    img.onload = () => {
      let canvas: HTMLCanvasElement | undefined;
      try {
        const { naturalWidth: width, naturalHeight: height } = img;
        if (!width || !height) throw new Error('图片尺寸无效');
        if (Math.max(width, height) > MAX_SOURCE_EDGE || Math.max(width, height) / Math.min(width, height) > 100 || width * height > MAX_SOURCE_PIXELS) throw new Error('图片像素过大，请先缩小后重试');
        const scale = Math.min(1, edge / Math.max(width, height));
        canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('无法压缩图片，请重试');
        ctx.fillStyle = '#FBF6EE';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let output = canvas.toDataURL('image/jpeg', jpegQuality);
        if (output.length > MAX_IMAGE_DATA_URL_LENGTH) {
          output = canvas.toDataURL('image/jpeg', Math.min(jpegQuality, 0.6));
        }
        if (output.length > MAX_IMAGE_DATA_URL_LENGTH) throw new Error('压缩后图片仍过大，请先缩小后重试');
        if (!output.startsWith('data:image/jpeg;base64,') || output.length <= 23) {
          throw new Error('图片编码失败，请重试');
        }
        resolve(output);
      } catch (error) {
        reject(error);
      } finally {
        if (canvas) canvas.width = canvas.height = 0;
        cleanup();
      }
    };
    try {
      signal?.addEventListener('abort', onAbort, { once: true });
      if (signal?.aborted) onAbort();
      else img.src = source;
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

/** 等比例缩小照片文件，并以 JPEG DataURL 存入本地。 */
export function compressImageFileToDataUrl(
  file: File,
  maxEdge = 840,
  quality = 0.78
): Promise<string> {
  return compressImageBlobToDataUrl(file, maxEdge, quality);
}

export function formatTodayYMD(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
