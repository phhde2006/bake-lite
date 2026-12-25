import type { AppPersistedState } from '../types/baking';
import { logger } from './logger';
import {
  createInitialState,
  hasIncompleteRecords,
  CURRENT_SCHEMA_VERSION,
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
  warning?: string;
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

// 版本号在和图片相同的读写事务内比对，避免旧窗口覆盖其他窗口的照片。
const REVISION_KEY = 'revision';
let revision = 0;
let localSnapshot: string | null = null;
let locked: string | null = null;
let writes: Promise<SaveAppStateResult> = Promise.resolve({ ok: true });
let hydration: Promise<HydrateAppStateResult> | null = null;
const conflict = '另一窗口已保存新数据。当前修改未写入，请先导出需要保留的内容，再重新打开。';
const incomplete = '发现无法完整读取的旧记录，原数据已保留。请先导出并核对备份。';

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
        if (settled) { db.close(); return; }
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
  return inspectIdbState(rawMeta, mediaMap).state;
}

// 只接受本条记录自己的图片。先补齐媒体再比对，防止无效封面在规范化后被静默丢弃。
function inspectIdbState(rawMeta: unknown, mediaMap: Map<string, string>) {
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return {state:null, incomplete:true};
  const meta = rawMeta as Record<string, unknown>;
  const referenced = new Set<string>();
  let broken = false;
  const image = (key: string, expected: string) => {
    const data = mediaMap.get(key);
    if (key !== expected || !isDataImageUrl(data)) {
      broken = true;
      return;
    }
    referenced.add(key);
    return data;
  };

  const rawWorks = Array.isArray(meta.works) ? meta.works : [];
  const works = rawWorks.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const row = item as Record<string, unknown>;
    const photo = typeof row.photoDataUrl === 'string' ? row.photoDataUrl : '';
    if (photo.startsWith(IDB_MEDIA_REF_PREFIX)) {
      const key = photo.slice(IDB_MEDIA_REF_PREFIX.length);
      return { ...row, photoDataUrl: image(key, 'work:' + row.id) ?? '' };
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
      return { ...row, coverImage: image(key, 'cover:' + row.id) };
    }
    return row;
  });

  // 不能把损坏的非数组字段替换成空数组后再做完整性检查。
  const resolved = { ...meta, works: Array.isArray(meta.works) ? works : meta.works,
    customRecipes: Array.isArray(meta.customRecipes) ? customRecipes : meta.customRecipes };
  const state = normalizePersistedRecord(resolved);
  return {state, incomplete: !state || broken || referenced.size !== mediaMap.size || hasIncompleteRecords(resolved,state)};
}

function readFromIdb(
  db: IDBDatabase
): Promise<{ found: boolean; state: AppPersistedState | null; mediaMap: Map<string, string>; revision: number; incomplete: boolean }> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([IDB_KV_STORE, IDB_MEDIA_STORE], 'readonly');
      const kvStore = tx.objectStore(IDB_KV_STORE);
      const mediaStore = tx.objectStore(IDB_MEDIA_STORE);

      let rawMeta: unknown = undefined;
      const revReq = kvStore.get(REVISION_KEY);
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
        let damaged = false;
        for (const row of mediaRows) {
          if (!row || typeof row.id !== 'string') { damaged = true; continue; }
          const data = typeof row.dataUrl === 'string' ? row.dataUrl : '';
          if (!data || (row.sizeBytes != null && row.sizeBytes !== data.length)) damaged = true;
          mediaMap.set(row.id, data);
        }
        if (rawMeta === undefined) {
          resolve({ found: false, state: null, mediaMap, revision: Number(revReq.result ?? 0), incomplete: mediaRows.length > 0 });
          return;
        }
        try {
          const checked = inspectIdbState(rawMeta, mediaMap);
          resolve({found:true, state:checked.state, mediaMap, revision:Number(revReq.result ?? 0),
            incomplete:damaged || checked.incomplete});
        } catch (err) {
          reject(err);
        }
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

      const baseline = revision;
      let stale = false;
      const current = kvStore.get(REVISION_KEY);
      current.onsuccess = () => {
        if (Number(current.result ?? 0) !== baseline) {
          stale = true;
          return;
        }
        try {
          for (const item of changedEntries) {
            const row: StoredMediaRow = {
              id: item.key, dataUrl: item.dataUrl, sizeBytes: item.dataUrl.length, updatedAt: Date.now()
            };
            mediaStore.put(row);
          }
          for (const key of committedMediaFingerprints.keys()) {
            if (!nextFingerprints.has(key)) mediaStore.delete(key);
          }
          kvStore.put(metaState, IDB_STATE_KEY);
          kvStore.put(baseline + 1, REVISION_KEY);
        } catch {
          tx.abort();
        }
      };

      tx.oncomplete = () => {
        if (stale) {
          locked = conflict;
          resolve({ ok: false, reason: 'conflict', error: conflict });
          return;
        }
        revision = baseline + 1;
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

function legacyState(): AppPersistedState {
  localSnapshot = readLegacyLocalStorageRaw();
  if (localSnapshot === null) return createInitialState();
  try {
    const source = JSON.parse(localSnapshot);
    const next = normalizePersistedRecord(source);
    if (next && !(source.version > CURRENT_SCHEMA_VERSION) && !hasIncompleteRecords(source, next)) return next;
    locked = incomplete;
    return next ?? createInitialState();
  } catch {
    locked = incomplete;
    return createInitialState();
  }
}

async function readInitialState(): Promise<HydrateAppStateResult> {
  const db = await openDatabase();
  const finish = (state: AppPersistedState, backend: StorageBackend, migrated = false): HydrateAppStateResult => {
    activeBackend = backend;
    return { state, backend, migratedFromLocalStorage: migrated, warning: locked ?? undefined };
  };
  if (!db) {
    const state = legacyState();
    try {
      if (localStorage.getItem(IDB_BOOTSTRAP_KEY) && !localSnapshot) locked = '大容量存储暂时不可用，请重新打开。已暂停写入以保护原数据。';
    } catch { /* 写入时会报告不可用 */ }
    return finish(state, 'localstorage');
  }
  try {
    const existing = await readFromIdb(db);
    revision = existing.revision;
    // 缺损时保留所有已知键，用户明确恢复完整备份后也会重写长度有误的图片行。
    committedMediaFingerprints = new Map(Array.from(existing.mediaMap,
      ([id, url]) => [id, existing.incomplete ? '' : computeMediaFingerprint(url)]));
    if (existing.incomplete) locked = incomplete;
    if (existing.found) return finish(existing.state ?? createInitialState(), 'indexeddb');

    const legacy = legacyState();
    if (localSnapshot === null || locked) return finish(legacy, 'indexeddb');
    const original = localSnapshot;
    const written = await writeToIdb(db, legacy);
    if (!written.ok) {
      if (written.reason === 'conflict') return finish(legacy, 'indexeddb');
      return finish(legacy, 'localstorage');
    }
    const verified = await readFromIdb(db);
    if (verified.state && !verified.incomplete && verified.revision === revision &&
        JSON.stringify(verified.state) === JSON.stringify(legacy) && original === readLegacyLocalStorageRaw()) {
      clearLegacyLocalStorageKey();
      return finish(verified.state, 'indexeddb', true);
    }
    locked = incomplete;
    return finish(legacy, 'indexeddb');
  } catch {
    const state = legacyState();
    locked = '本地数据库读取中断，已暂停写入。请重新打开后再试。';
    return finish(state, 'localstorage');
  }
}

// StrictMode 的两次挂载共用同一个未完成的读档，避免重复迁移。
export function hydrateAppState(): Promise<HydrateAppStateResult> {
  if (!hydration) hydration = readInitialState().finally(() => { hydration = null; });
  return hydration;
}

async function writeSnapshot(state: AppPersistedState, explicitRestore: boolean): Promise<SaveAppStateResult> {
  if (locked && !(explicitRestore && locked === incomplete))
    return { ok: false, reason: 'conflict', error: locked };
  if (activeBackend === 'indexeddb') {
    const db = await openDatabase();
    if (!db) return { ok: false, reason: 'unavailable', error: '大容量存储暂时不可用。请重新打开。' };
    const result = await writeToIdb(db, state);
    if (result.ok && explicitRestore) locked = null;
    return result;
  }
  if (readLegacyLocalStorageRaw() !== localSnapshot) {
    locked = conflict;
    return { ok: false, reason: 'conflict', error: conflict };
  }
  const result = saveAppState(state);
  if (result.ok) {
    localSnapshot = JSON.stringify(state);
    if (explicitRestore) locked = null;
  }
  return result;
}

/** 每个调用等待自己的事务完成。包括同步降级写入，失败不会阻塞后续排队操作。 */
export function persistAppState(state: AppPersistedState, explicitRestore = false): Promise<SaveAppStateResult> {
  writes = writes.then(() => writeSnapshot(state, explicitRestore)).catch(() =>
    ({ ok: false, reason: 'unavailable', error: '本次更改未能保存，请先导出备份。' } as const));
  return writes;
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
  localSnapshot = null;
  revision = 0;
  locked = null;
  hydration = null;
  writes = Promise.resolve({ ok: true });
}
