import type { AppPersistedState } from '../types/baking';
import { logger } from './logger';
import {
  createInitialState,
  loadAppState,
  normalizePersistedRecord,
  saveAppState,
  STORAGE_KEY,
  type SaveAppStateResult
} from './storage';

export const IDB_DB_NAME = 'bakelite_kitchen_db';
export const IDB_DB_VERSION = 1;
export const IDB_KV_STORE = 'kv';
export const IDB_MEDIA_STORE = 'media';
export const IDB_STATE_KEY = 'app_state';
export const IDB_MEDIA_REF_PREFIX = 'idb-media://';
export const IDB_BOOTSTRAP_KEY = 'bakelite_storage_meta_v3';

const IDB_OPEN_TIMEOUT_MS = 2500;

export type StorageBackend = 'indexeddb' | 'localstorage';

export interface HydrateAppStateResult {
  state: AppPersistedState;
  backend: StorageBackend;
  migratedFromLocalStorage: boolean;
}

export interface StorageUsageStats {
  backend: StorageBackend;
  workCount: number;
  customRecipeCount: number;
  tweakLogCount: number;
  mediaImageCount: number;
  estimatedBytes: number;
}

interface StoredMediaRow {
  id: string;
  dataUrl: string;
  sizeBytes: number;
  updatedAt: number;
}

let cachedDb: IDBDatabase | null = null;
let openingDbPromise: Promise<IDBDatabase | null> | null = null;
let activeBackend: StorageBackend = 'localstorage';
let committedMediaFingerprints = new Map<string, string>();

// 串行写队列（最新态合并，防止并发事务乱序或覆盖）
let queuedState: AppPersistedState | null = null;
let flushPromise: Promise<SaveAppStateResult> | null = null;
let lastWriteResult: SaveAppStateResult = { ok: true };

function isDataImageUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

/** 轻量级双 32 位哈希指纹：用于检测照片/封面是否变化，避免重复写盘 */
function computeMediaFingerprint(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < dataUrl.length; i += 1) {
    const c = dataUrl.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${dataUrl.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

function estimateUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length * 2;
}

function getIndexedDbFactory(): IDBFactory | null {
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return null;
    return indexedDB;
  } catch {
    return null;
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (cachedDb) return Promise.resolve(cachedDb);
  if (openingDbPromise) return openingDbPromise;

  const factory = getIndexedDbFactory();
  if (!factory) return Promise.resolve(null);

  openingDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      openingDbPromise = null;
      cachedDb = db;
      resolve(db);
    };

    const timer =
      typeof setTimeout === 'function'
        ? setTimeout(() => {
            logger.warn('Storage', '大容量存储打开超时，已安全回退基础存储');
            finish(null);
          }, IDB_OPEN_TIMEOUT_MS)
        : null;

    try {
      const req = factory.open(IDB_DB_NAME, IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_KV_STORE)) {
          db.createObjectStore(IDB_KV_STORE);
        }
        if (!db.objectStoreNames.contains(IDB_MEDIA_STORE)) {
          db.createObjectStore(IDB_MEDIA_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          if (cachedDb === db) cachedDb = null;
        };
        db.onclose = () => {
          if (cachedDb === db) cachedDb = null;
        };
        finish(db);
      };
      req.onerror = () => {
        logger.warn('Storage', '无法打开大容量本地存储，已回退基础存储');
        finish(null);
      };
      req.onblocked = () => {
        logger.warn('Storage', '大容量本地存储被占用，等待解锁');
      };
    } catch {
      finish(null);
    }
  });

  return openingDbPromise;
}

/** 将完整状态拆分为：轻量元数据 + 独立媒体表（成品图与自定义配方实拍封面） */
export function dehydrateStateForIdb(state: AppPersistedState): {
  metaState: AppPersistedState;
  mediaEntries: Map<string, string>;
} {
  const mediaEntries = new Map<string, string>();

  const works = (state.works ?? []).map((work) => {
    if (!isDataImageUrl(work.photoDataUrl)) return work;
    const mediaKey = `work:${work.id}`;
    mediaEntries.set(mediaKey, work.photoDataUrl);
    return {
      ...work,
      photoDataUrl: `${IDB_MEDIA_REF_PREFIX}${mediaKey}`
    };
  });

  const customRecipes = (state.customRecipes ?? []).map((recipe) => {
    if (!isDataImageUrl(recipe.coverImage)) return recipe;
    const mediaKey = `cover:${recipe.id}`;
    mediaEntries.set(mediaKey, recipe.coverImage);
    return {
      ...recipe,
      coverImage: `${IDB_MEDIA_REF_PREFIX}${mediaKey}`
    };
  });

  return {
    metaState: {
      ...state,
      works,
      customRecipes
    },
    mediaEntries
  };
}

/** 将轻量元数据中的 idb-media:// 引用还原为内存中的完整图片 DataURL */
export function rehydrateStateFromIdb(
  rawMeta: unknown,
  mediaMap: Map<string, string>
): AppPersistedState | null {
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return null;
  const meta = rawMeta as Record<string, unknown>;

  const rawWorks = Array.isArray(meta.works) ? meta.works : [];
  const works = rawWorks.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const row = item as Record<string, unknown>;
    const photo = typeof row.photoDataUrl === 'string' ? row.photoDataUrl : '';
    if (photo.startsWith(IDB_MEDIA_REF_PREFIX)) {
      const key = photo.slice(IDB_MEDIA_REF_PREFIX.length);
      return { ...row, photoDataUrl: mediaMap.get(key) ?? '' };
    }
    return row;
  });

  const rawRecipes = Array.isArray(meta.customRecipes) ? meta.customRecipes : [];
  const customRecipes = rawRecipes.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const row = item as Record<string, unknown>;
    const cover = typeof row.coverImage === 'string' ? row.coverImage : '';
    if (cover.startsWith(IDB_MEDIA_REF_PREFIX)) {
      const key = cover.slice(IDB_MEDIA_REF_PREFIX.length);
      return { ...row, coverImage: mediaMap.get(key) };
    }
    return row;
  });

  return normalizePersistedRecord({
    ...meta,
    works,
    customRecipes
  });
}

function readFromIdb(
  db: IDBDatabase
): Promise<{ found: boolean; state: AppPersistedState | null; mediaMap: Map<string, string> }> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([IDB_KV_STORE, IDB_MEDIA_STORE], 'readonly');
      const kvStore = tx.objectStore(IDB_KV_STORE);
      const mediaStore = tx.objectStore(IDB_MEDIA_STORE);

      let rawMeta: unknown = undefined;
      let mediaRows: StoredMediaRow[] = [];

      const metaReq = kvStore.get(IDB_STATE_KEY);
      metaReq.onsuccess = () => {
        rawMeta = metaReq.result;
      };

      const mediaReq = mediaStore.getAll();
      mediaReq.onsuccess = () => {
        mediaRows = Array.isArray(mediaReq.result) ? (mediaReq.result as StoredMediaRow[]) : [];
      };

      tx.oncomplete = () => {
        const mediaMap = new Map<string, string>();
        for (const row of mediaRows) {
          if (row && typeof row.id === 'string' && typeof row.dataUrl === 'string') {
            mediaMap.set(row.id, row.dataUrl);
          }
        }
        if (rawMeta === undefined) {
          resolve({ found: false, state: null, mediaMap });
          return;
        }
        resolve({
          found: true,
          state: rehydrateStateFromIdb(rawMeta, mediaMap),
          mediaMap
        });
      };

      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 读取失败'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 读取中断'));
    } catch (err) {
      reject(err);
    }
  });
}

function writeToIdb(db: IDBDatabase, state: AppPersistedState): Promise<SaveAppStateResult> {
  const { metaState, mediaEntries } = dehydrateStateForIdb(state);
  const nextFingerprints = new Map<string, string>();
  const changedEntries: Array<{ key: string; dataUrl: string }> = [];

  for (const [key, dataUrl] of mediaEntries.entries()) {
    const fp = computeMediaFingerprint(dataUrl);
    nextFingerprints.set(key, fp);
    if (committedMediaFingerprints.get(key) !== fp) {
      changedEntries.push({ key, dataUrl });
    }
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([IDB_KV_STORE, IDB_MEDIA_STORE], 'readwrite');
      const kvStore = tx.objectStore(IDB_KV_STORE);
      const mediaStore = tx.objectStore(IDB_MEDIA_STORE);

      const now = Date.now();
      for (const item of changedEntries) {
        const row: StoredMediaRow = {
          id: item.key,
          dataUrl: item.dataUrl,
          sizeBytes: item.dataUrl.length,
          updatedAt: now
        };
        mediaStore.put(row);
      }

      // 原子清理已删除成品/配方的孤儿图片，持续回收手机磁盘空间
      const keysReq = mediaStore.getAllKeys();
      keysReq.onsuccess = () => {
        const existingKeys = Array.isArray(keysReq.result) ? keysReq.result : [];
        for (const rawKey of existingKeys) {
          const key = String(rawKey);
          if (!nextFingerprints.has(key)) {
            mediaStore.delete(rawKey);
          }
        }
      };

      kvStore.put(metaState, IDB_STATE_KEY);

      tx.oncomplete = () => {
        committedMediaFingerprints = nextFingerprints;
        saveBootstrapMeta(state.onboardingDone);
        resolve({ ok: true });
      };

      const handleFail = () => {
        const err = tx.error;
        const name = err?.name;
        const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
        const error = quota
          ? '手机存储空间不足，本次更改未保存，请清理手机空间后重试。'
          : '本次更改未能写入本地数据库。';
        logger.error('Storage', error);
        resolve({ ok: false, reason: quota ? 'quota' : 'unavailable', error });
      };

      tx.onerror = handleFail;
      tx.onabort = handleFail;
    } catch (err) {
      const name = err && typeof err === 'object' ? (err as { name?: string }).name : undefined;
      const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
      const error = quota
        ? '手机存储空间不足，本次更改未保存，请清理手机空间后重试。'
        : '本次更改未能写入本地数据库。';
      logger.error('Storage', error);
      resolve({ ok: false, reason: quota ? 'quota' : 'unavailable', error });
    }
  });
}

function saveBootstrapMeta(onboardingDone: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      IDB_BOOTSTRAP_KEY,
      JSON.stringify({ onboardingDone, updatedAt: Date.now() })
    );
  } catch {
    // 引导标记为辅助优化，失败不影响主库
  }
}

function readLegacyLocalStorageRaw(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function clearLegacyLocalStorageKey(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略清理失败
  }
}

/**
 * 启动时异步加载并自动完成旧版 localStorage -> IndexedDB 无损迁移：
 * 1. 若 IndexedDB 已有数据，直接加载并还原图片；
 * 2. 若 IndexedDB 为空且存在旧版 localStorage 数据，先完整迁移并校验回读，通过后再释放旧 5MB 配额；
 * 3. 若当前环境不支持 IndexedDB，无感回退至 localStorage。
 */
export async function hydrateAppState(): Promise<HydrateAppStateResult> {
  const db = await openDatabase();
  if (!db) {
    activeBackend = 'localstorage';
    return {
      state: loadAppState(),
      backend: 'localstorage',
      migratedFromLocalStorage: false
    };
  }

  try {
    const existing = await readFromIdb(db);
    if (existing.found && existing.state) {
      activeBackend = 'indexeddb';
      const fps = new Map<string, string>();
      for (const [key, dataUrl] of existing.mediaMap.entries()) {
        fps.set(key, computeMediaFingerprint(dataUrl));
      }
      committedMediaFingerprints = fps;
      return {
        state: existing.state,
        backend: 'indexeddb',
        migratedFromLocalStorage: false
      };
    }

    // 首次升级迁移检查：把旧版 localStorage 中的记录和照片无损迁入 IndexedDB
    const legacyRaw = readLegacyLocalStorageRaw();
    if (legacyRaw) {
      const legacyState = loadAppState();
      committedMediaFingerprints = new Map();
      const writeRes = await writeToIdb(db, legacyState);
      if (writeRes.ok) {
        // 迁移后立即做一次回读核验，确认照片和配方一条未少再释放旧 localStorage 空间
        const verified = await readFromIdb(db);
        const verifiedOk =
          verified.found &&
          verified.state !== null &&
          verified.state.works.length === legacyState.works.length &&
          verified.state.customRecipes.length === legacyState.customRecipes.length;
        if (verifiedOk) {
          clearLegacyLocalStorageKey();
          activeBackend = 'indexeddb';
          logger.info(
            'Storage',
            `已无损迁入大容量存储（照片 ${legacyState.works.length} 张，自定义配方 ${legacyState.customRecipes.length} 个）`
          );
          return {
            state: verified.state!,
            backend: 'indexeddb',
            migratedFromLocalStorage: true
          };
        }
      }
      // 迁移或校验未通过时，保留旧 localStorage 原样不动，确保零数据丢失
      logger.warn('Storage', '旧数据迁入校验未通过，已保留原本地存储');
      activeBackend = 'localstorage';
      return {
        state: legacyState,
        backend: 'localstorage',
        migratedFromLocalStorage: false
      };
    }

    // 全新安装
    activeBackend = 'indexeddb';
    committedMediaFingerprints = new Map();
    return {
      state: createInitialState(),
      backend: 'indexeddb',
      migratedFromLocalStorage: false
    };
  } catch {
    logger.warn('Storage', '读取大容量存储失败，已回退基础存储');
    activeBackend = 'localstorage';
    return {
      state: loadAppState(),
      backend: 'localstorage',
      migratedFromLocalStorage: false
    };
  }
}

async function runPersistLoop(): Promise<SaveAppStateResult> {
  try {
    while (queuedState) {
      const next = queuedState;
      queuedState = null;

      if (activeBackend === 'indexeddb') {
        const db = await openDatabase();
        if (db) {
          lastWriteResult = await writeToIdb(db, next);
          continue;
        }
        activeBackend = 'localstorage';
      }

      lastWriteResult = saveAppState(next);
    }
    return lastWriteResult;
  } finally {
    flushPromise = null;
    if (queuedState) {
      flushPromise = runPersistLoop();
    }
  }
}

/**
 * 串行持久化完整应用状态：自动合并短时间内的连续修改，避免并发写盘冲突
 */
export function persistAppState(state: AppPersistedState): Promise<SaveAppStateResult> {
  queuedState = state;
  if (!flushPromise) {
    flushPromise = runPersistLoop();
  }
  return flushPromise;
}

export function getActiveStorageBackend(): StorageBackend {
  return activeBackend;
}

/** 计算当前本地数据的直观占用统计，供「烤箱 → 备份与存储」展示 */
export function computeStorageUsageStats(
  state: AppPersistedState,
  backend: StorageBackend = activeBackend
): StorageUsageStats {
  const workCount = state.works?.length ?? 0;
  const customRecipeCount = state.customRecipes?.length ?? 0;
  let tweakLogCount = 0;
  for (const record of Object.values(state.tweaks ?? {})) {
    tweakLogCount += record?.logs?.length ?? 0;
  }

  let mediaImageCount = 0;
  let mediaBytes = 0;
  for (const w of state.works ?? []) {
    if (isDataImageUrl(w.photoDataUrl)) {
      mediaImageCount += 1;
      mediaBytes += w.photoDataUrl.length;
    }
  }
  for (const r of state.customRecipes ?? []) {
    if (isDataImageUrl(r.coverImage)) {
      mediaImageCount += 1;
      mediaBytes += r.coverImage.length;
    }
  }

  const { metaState } = dehydrateStateForIdb(state);
  const metaBytes = estimateUtf8Bytes(JSON.stringify(metaState));

  return {
    backend,
    workCount,
    customRecipeCount,
    tweakLogCount,
    mediaImageCount,
    estimatedBytes: metaBytes + mediaBytes
  };
}

/** 仅用于测试重置内存缓存与数据库连接 */
export function resetIdbStorageForTests(): void {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore
    }
  }
  cachedDb = null;
  openingDbPromise = null;
  activeBackend = 'localstorage';
  committedMediaFingerprints = new Map();
  queuedState = null;
  flushPromise = null;
  lastWriteResult = { ok: true };
}
