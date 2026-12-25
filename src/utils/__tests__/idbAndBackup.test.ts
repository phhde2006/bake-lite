import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeStorageUsageStats,
  dehydrateStateForIdb,
  hydrateAppState,
  IDB_KV_STORE,
  IDB_MEDIA_REF_PREFIX,
  IDB_MEDIA_STORE,
  IDB_STATE_KEY,
  persistAppState,
  rehydrateStateFromIdb,
  resetIdbStorageForTests
} from '../idbStorage';
import {
  buildBackupFileName,
  exportBackupFile,
  formatBytes,
  hasNativeBackupExport
} from '../nativeBackup';
import { createInitialState, STORAGE_KEY } from '../storage';

/** 轻量内存版 IndexedDB 模拟器（支持事务、双表 kv/media、getAll/getAllKeys/put/delete 与故障注入） */
function createMockIndexedDb(options?: { failNextWriteWith?: string }) {
  const stores = new Map<string, Map<string, unknown>>();
  let putMediaCalls = 0;
  let failWriteName = options?.failNextWriteWith ?? null;

  const schedule = (fn: () => void) => {
    queueMicrotask(fn);
  };

  const makeDb = () =>
    ({
      objectStoreNames: {
        contains: (name: string) => stores.has(name)
      },
      createObjectStore: (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return {};
      },
      close: () => {},
      transaction: (_names: string[], mode: 'readonly' | 'readwrite') => {
        const tx: Record<string, unknown> = {
          error: null,
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null
        };
        const pendingOps: Array<() => void> = [];
        let aborted = false;

        tx.objectStore = (storeName: string) => {
          const map = stores.get(storeName) ?? new Map<string, unknown>();
          stores.set(storeName, map);
          return {
            get: (key: string) => {
              const req: Record<string, unknown> = { result: undefined, onsuccess: null };
              pendingOps.push(() => {
                req.result = map.get(key);
                (req.onsuccess as (() => void) | null)?.();
              });
              return req;
            },
            getAll: () => {
              const req: Record<string, unknown> = { result: [], onsuccess: null };
              pendingOps.push(() => {
                req.result = Array.from(map.values());
                (req.onsuccess as (() => void) | null)?.();
              });
              return req;
            },
            getAllKeys: () => {
              const req: Record<string, unknown> = { result: [], onsuccess: null };
              pendingOps.push(() => {
                req.result = Array.from(map.keys());
                (req.onsuccess as (() => void) | null)?.();
              });
              return req;
            },
            put: (value: unknown, explicitKey?: string) => {
              const req: Record<string, unknown> = { onsuccess: null };
              pendingOps.push(() => {
                if (mode === 'readwrite' && failWriteName) {
                  tx.error = new DOMException('injected write failure', failWriteName);
                  failWriteName = null;
                  aborted = true;
                  return;
                }
                const key =
                  explicitKey ??
                  String((value as { id?: unknown } | null)?.id ?? '');
                if (storeName === IDB_MEDIA_STORE) putMediaCalls += 1;
                map.set(key, structuredClone(value));
                (req.onsuccess as (() => void) | null)?.();
              });
              return req;
            },
            delete: (key: string) => {
              const req: Record<string, unknown> = { onsuccess: null };
              pendingOps.push(() => {
                map.delete(String(key));
                (req.onsuccess as (() => void) | null)?.();
              });
              return req;
            }
          };
        };

        schedule(() => {
          for (const op of pendingOps) {
            op();
            if (aborted) break;
          }
          if (aborted) {
            (tx.onerror as (() => void) | null)?.();
          } else {
            (tx.oncomplete as (() => void) | null)?.();
          }
        });

        return tx;
      }
    }) as unknown as IDBDatabase;

  const factory = {
    open: () => {
      const db = makeDb();
      const req: Record<string, unknown> = {
        result: db,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null
      };
      schedule(() => {
        if (!stores.has(IDB_KV_STORE) || !stores.has(IDB_MEDIA_STORE)) {
          (req.onupgradeneeded as (() => void) | null)?.();
        }
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    }
  } as unknown as IDBFactory;

  return {
    factory,
    stores,
    getPutMediaCalls: () => putMediaCalls,
    resetPutMediaCalls: () => {
      putMediaCalls = 0;
    }
  };
}

function createMemoryLocalStorage() {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      }
    } as unknown as Storage
  };
}

function makeStateWithMedia() {
  const state = createInitialState();
  state.onboardingDone = true;
  state.oven.name = '实测海氏 C40';
  state.oven.offsetC = 15;
  state.works = [
    {
      id: 'w_photo_1',
      title: '焦糖巴斯克成品',
      createdAt: '2026-12-10',
      rating: 5,
      photoDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/AAAA',
      note: '流心很棒'
    }
  ];
  state.customRecipes = [
    {
      id: 'ai_custom_1',
      name: '香草焦糖布蕾',
      subtitle: '脆壳嫩滑',
      category: '布丁慕斯',
      difficulty: 1,
      totalMinutes: 40,
      noOven: false,
      isAiGenerated: true,
      coverKey: 'pudding',
      coverImage: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/BBBB',
      tools: ['烤箱'],
      baseMoldId: 'round_6',
      supportedMoldIds: ['round_6'],
      ingredients: [{ id: 'i1', name: '淡奶油', amount: 200, unit: 'g', stepIndex: 1 }],
      steps: [
        {
          index: 1,
          phase: '混合烤制',
          instruction: '混合蛋黄与奶油后水浴烤熟。',
          ingredientIds: ['i1'],
          visual: { label: '凝固', cue: '轻晃边缘凝固中心微颤', illustrationKey: 'fold_good' }
        }
      ]
    },
    {
      id: 'ai_custom_2',
      name: '内置封面配方',
      subtitle: '保留路径',
      category: '蛋糕',
      difficulty: 1,
      totalMinutes: 30,
      noOven: false,
      coverKey: 'chiffon',
      coverImage: '/recipes/chiffon.webp',
      tools: ['烤箱'],
      baseMoldId: 'round_6',
      supportedMoldIds: ['round_6'],
      ingredients: [{ id: 'i1', name: '低粉', amount: 60, unit: 'g', stepIndex: 1 }],
      steps: [
        {
          index: 1,
          phase: '烘烤',
          instruction: '入炉烘烤。',
          ingredientIds: ['i1'],
          visual: { label: '熟透', cue: '拍打有弹性', illustrationKey: 'fold_good' }
        }
      ]
    }
  ];
  return state;
}

describe('IndexedDB 媒体分离存储与无损迁移', () => {
  afterEach(() => {
    resetIdbStorageForTests();
    vi.unstubAllGlobals();
  });

  it('dehydrateStateForIdb 只剥离内联 base64 图片，保留静态路径与外链，并可无损还原', () => {
    const original = makeStateWithMedia();
    const { metaState, mediaEntries } = dehydrateStateForIdb(original);

    expect(mediaEntries.size).toBe(2);
    expect(mediaEntries.get('work:w_photo_1')).toBe(original.works[0].photoDataUrl);
    expect(mediaEntries.get('cover:ai_custom_1')).toBe(original.customRecipes[0].coverImage);

    expect(metaState.works[0].photoDataUrl).toBe(`${IDB_MEDIA_REF_PREFIX}work:w_photo_1`);
    expect(metaState.customRecipes[0].coverImage).toBe(`${IDB_MEDIA_REF_PREFIX}cover:ai_custom_1`);
    expect(metaState.customRecipes[1].coverImage).toBe('/recipes/chiffon.webp');

    const restored = rehydrateStateFromIdb(metaState, mediaEntries);
    expect(restored).not.toBeNull();
    expect(restored?.works[0].photoDataUrl).toBe(original.works[0].photoDataUrl);
    expect(restored?.customRecipes[0].coverImage).toBe(original.customRecipes[0].coverImage);
    expect(restored?.customRecipes[1].coverImage).toBe('/recipes/chiffon.webp');
  });

  it('首次升级自动把旧版 localStorage 照片与配方无损迁入 IndexedDB，并释放旧 5MB 配额', async () => {
    const legacy = makeStateWithMedia();
    const ls = createMemoryLocalStorage();
    ls.map.set(STORAGE_KEY, JSON.stringify(legacy));
    const idb = createMockIndexedDb();

    vi.stubGlobal('localStorage', ls.storage);
    vi.stubGlobal('indexedDB', idb.factory);

    const firstBoot = await hydrateAppState();
    expect(firstBoot.backend).toBe('indexeddb');
    expect(firstBoot.migratedFromLocalStorage).toBe(true);
    expect(firstBoot.state.works[0].photoDataUrl).toBe(legacy.works[0].photoDataUrl);
    expect(firstBoot.state.customRecipes[0].coverImage).toBe(legacy.customRecipes[0].coverImage);
    // 校验通过后旧 localStorage 大数据键已自动释放
    expect(ls.map.has(STORAGE_KEY)).toBe(false);
    expect(idb.stores.get(IDB_MEDIA_STORE)?.size).toBe(2);
    expect(idb.stores.get(IDB_KV_STORE)?.has(IDB_STATE_KEY)).toBe(true);

    // 模拟重开 App，直接从 IndexedDB 恢复全部照片
    resetIdbStorageForTests();
    const secondBoot = await hydrateAppState();
    expect(secondBoot.backend).toBe('indexeddb');
    expect(secondBoot.migratedFromLocalStorage).toBe(false);
    expect(secondBoot.state.oven.name).toBe('实测海氏 C40');
    expect(secondBoot.state.works[0].photoDataUrl).toBe(legacy.works[0].photoDataUrl);
  });

  it.each(['封面格式损坏','图片长度不一致','封面错用成品图','成品错用封面','遗留无引用图片','缺少图片'])(
    '%s 时禁止自动覆盖，明确恢复完整备份后可再次正常读写', async kind => {
      const idb = createMockIndexedDb();
      vi.stubGlobal('localStorage', createMemoryLocalStorage().storage);
      vi.stubGlobal('indexedDB', idb.factory);
      await hydrateAppState();
      const original = makeStateWithMedia();
      expect(await persistAppState(original)).toMatchObject({ok:true});
      const kv = idb.stores.get(IDB_KV_STORE)!;
      const media = idb.stores.get(IDB_MEDIA_STORE)!;
      const meta = kv.get(IDB_STATE_KEY) as typeof original;
      const cover = media.get('cover:ai_custom_1') as {id:string;dataUrl:string;sizeBytes:number};
      if (kind === '封面格式损坏') cover.dataUrl = '-'.repeat(cover.sizeBytes);
      if (kind === '图片长度不一致') cover.sizeBytes++;
      if (kind === '封面错用成品图') meta.customRecipes[0].coverImage = meta.works[0].photoDataUrl;
      if (kind === '成品错用封面') meta.works[0].photoDataUrl = meta.customRecipes[0].coverImage!;
      if (kind === '遗留无引用图片') media.set('cover:orphan',{...cover,id:'cover:orphan'});
      if (kind === '缺少图片') media.delete(cover.id);
      const raw = structuredClone(idb.stores);
      resetIdbStorageForTests();
      const result = await hydrateAppState();
      expect(result.warning).toContain('原数据已保留');
      expect(await persistAppState(result.state)).toMatchObject({ok:false,reason:'conflict'});
      expect(idb.stores).toEqual(raw);
      expect(await persistAppState(original,true)).toMatchObject({ok:true});
      resetIdbStorageForTests();
      const recovered = await hydrateAppState();
      expect(recovered.warning).toBeUndefined();
      expect(recovered.state.customRecipes[0].coverImage).toBe(original.customRecipes[0].coverImage);
      expect(recovered.state.works[0].photoDataUrl).toBe(original.works[0].photoDataUrl);
      expect(await persistAppState(recovered.state)).toMatchObject({ok:true});
    });

  it('增量写盘跳过未变图片，修改同长度图片能识别变化，删除作品自动回收孤儿图片', async () => {
    const ls = createMemoryLocalStorage();
    const idb = createMockIndexedDb();
    vi.stubGlobal('localStorage', ls.storage);
    vi.stubGlobal('indexedDB', idb.factory);

    await hydrateAppState();
    const s1 = makeStateWithMedia();
    expect((await persistAppState(s1)).ok).toBe(true);
    expect(idb.getPutMediaCalls()).toBe(2);
    expect(idb.stores.get(IDB_MEDIA_STORE)?.size).toBe(2);

    // 只改烤箱温度，不改照片 -> 媒体表写入次数保持 0
    idb.resetPutMediaCalls();
    const s2 = { ...s1, oven: { ...s1.oven, offsetC: 20 } };
    expect((await persistAppState(s2)).ok).toBe(true);
    expect(idb.getPutMediaCalls()).toBe(0);

    // 更换自定义配方封面（同长度但像素内容不同） -> 仅写这 1 张新图
    idb.resetPutMediaCalls();
    const newCover = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/CCCC';
    const s3 = {
      ...s2,
      customRecipes: s2.customRecipes.map((r, i) => (i === 0 ? { ...r, coverImage: newCover } : r))
    };
    expect((await persistAppState(s3)).ok).toBe(true);
    expect(idb.getPutMediaCalls()).toBe(1);

    // 删除成品照 -> 自动清理 media 表中的孤儿记录
    const s4 = { ...s3, works: [] };
    expect((await persistAppState(s4)).ok).toBe(true);
    expect(idb.stores.get(IDB_MEDIA_STORE)?.size).toBe(1);
    expect(idb.stores.get(IDB_MEDIA_STORE)?.has('work:w_photo_1')).toBe(false);
    expect(idb.stores.get(IDB_MEDIA_STORE)?.has('cover:ai_custom_1')).toBe(true);
  });

  it('并发连续写入自动合并为最新态，不发生旧状态覆盖新状态', async () => {
    const ls = createMemoryLocalStorage();
    const idb = createMockIndexedDb();
    vi.stubGlobal('localStorage', ls.storage);
    vi.stubGlobal('indexedDB', idb.factory);

    await hydrateAppState();
    const base = createInitialState();
    const p1 = persistAppState({ ...base, oven: { ...base.oven, offsetC: 5 } });
    const p2 = persistAppState({ ...base, oven: { ...base.oven, offsetC: 10 } });
    const p3 = persistAppState({ ...base, oven: { ...base.oven, offsetC: 25 } });
    const results = await Promise.all([p1, p2, p3]);
    expect(results.every((r) => r.ok)).toBe(true);

    resetIdbStorageForTests();
    const reloaded = await hydrateAppState();
    expect(reloaded.state.oven.offsetC).toBe(25);
  });

  it('迁移写入失败时绝不删除旧 localStorage，确保零数据丢失', async () => {
    const legacy = makeStateWithMedia();
    const ls = createMemoryLocalStorage();
    ls.map.set(STORAGE_KEY, JSON.stringify(legacy));
    const idb = createMockIndexedDb({ failNextWriteWith: 'QuotaExceededError' });

    vi.stubGlobal('localStorage', ls.storage);
    vi.stubGlobal('indexedDB', idb.factory);

    const res = await hydrateAppState();
    expect(res.backend).toBe('localstorage');
    expect(res.migratedFromLocalStorage).toBe(false);
    expect(res.state.works[0].photoDataUrl).toBe(legacy.works[0].photoDataUrl);
    // 旧数据原样保留
    expect(ls.map.has(STORAGE_KEY)).toBe(true);
  });

  it('无 IndexedDB 环境安全回退 localStorage，并正确统计存储占用', async () => {
    const ls = createMemoryLocalStorage();
    vi.stubGlobal('localStorage', ls.storage);
    vi.stubGlobal('indexedDB', undefined);

    const boot = await hydrateAppState();
    expect(boot.backend).toBe('localstorage');

    const state = makeStateWithMedia();
    expect((await persistAppState(state)).ok).toBe(true);
    expect(ls.map.has(STORAGE_KEY)).toBe(true);

    const stats = computeStorageUsageStats(state, 'indexeddb');
    expect(stats.mediaImageCount).toBe(2);
    expect(stats.workCount).toBe(1);
    expect(stats.customRecipeCount).toBe(2);
    expect(stats.estimatedBytes).toBeGreaterThan(100);
  });

  it('v1.8.1 IndexedDB 已有数据包含已删自建配方孤儿微调与重名配料 ID 时，覆盖升级不锁死且可正常写入', async () => {
    const idb = createMockIndexedDb();
    vi.stubGlobal('localStorage', createMemoryLocalStorage().storage);
    vi.stubGlobal('indexedDB', idb.factory);

    // 模拟 v1.8.1 直接留在 IndexedDB 中的 schema version 3 状态
    idb.stores.set(IDB_KV_STORE, new Map<string, unknown>([
      [IDB_STATE_KEY, {
        version: 3,
        onboardingDone: true,
        oven: { name: 'v1.8.1 烤箱', offsetC: 10 },
        customRecipes: [
          {
            id: 'pair_old_1',
            name: '旧版干锅',
            category: '家常料理',
            recipeKind: 'culinary',
            ingredients: [
              { id: 'i1', name: '土豆', amount: 200, unit: '克' },
              { id: 'i1', name: '青椒', amount: 80, unit: '克' }
            ],
            steps: [{ instruction: '大火爆炒', ingredientIds: ['i1', 'i1'] }]
          }
        ],
        tweaks: {
          deleted_custom_old: {
            recipeId: 'deleted_custom_old',
            status: 'tuning',
            activeLogId: 'l1',
            logs: [{ id: 'l1', date: '12-18', runNo: 1, statusTag: '略甜', isPerfect: false, moldId: 'round_6', sugarDelta: -5, note: '旧记录' }]
          }
        },
        works: [],
        session: null
      }]
    ]));
    idb.stores.set(IDB_MEDIA_STORE, new Map());

    const boot = await hydrateAppState();
    expect(boot.backend).toBe('indexeddb');
    expect(boot.warning).toBeUndefined();
    expect(boot.state.tweaks.deleted_custom_old).toBeUndefined();
    expect(boot.state.customRecipes[0].ingredients.map(i => i.id)).toEqual(['i1', 'i1_2']);

    // 升级后可以正常落盘写入新状态（未陷入只读锁死）
    const next = { ...boot.state, oven: { ...boot.state.oven, offsetC: 15 } };
    expect(await persistAppState(next)).toMatchObject({ ok: true });
  });

  it('v1.8.1 IndexedDB 残留已删自建配方/模具的悬空挂起会话时，升级后平滑清理且不锁死只读', async () => {
    const idb = createMockIndexedDb();
    vi.stubGlobal('localStorage', createMemoryLocalStorage().storage);
    vi.stubGlobal('indexedDB', idb.factory);

    idb.stores.set(IDB_KV_STORE, new Map<string, unknown>([
      [IDB_STATE_KEY, {
        version: 3,
        onboardingDone: true,
        oven: { name: 'v1.8.1 烤箱', offsetC: 5, customMolds: [] },
        customRecipes: [],
        tweaks: {},
        works: [],
        session: {
          recipeId: 'chiffon',
          moldId: 'custom_mold_removed_99',
          stepIdx: 1,
          useMyTweak: false,
          suspended: true,
          startedAt: '2026-12-21',
          checkedIngredientIds: ['sugar']
        }
      }]
    ]));
    idb.stores.set(IDB_MEDIA_STORE, new Map());

    const boot = await hydrateAppState();
    expect(boot.warning).toBeUndefined();
    expect(boot.state.session).toBeNull();
    expect(await persistAppState({ ...boot.state, oven: { ...boot.state.oven, offsetC: 10 } })).toMatchObject({ ok: true });
  });

  it('localStorage 降级模式下出现历史缺损锁定时，导入完整备份可解除只读并恢复正常写入', async () => {
    const ls = createMemoryLocalStorage();
    ls.map.set(STORAGE_KEY, '{corrupted_json');
    vi.stubGlobal('localStorage', ls.storage);
    vi.stubGlobal('indexedDB', undefined);

    const boot = await hydrateAppState();
    expect(boot.backend).toBe('localstorage');
    expect(boot.warning).toContain('原数据已保留');
    // 普通自动保存必须仍被只读锁拦截，保护原始损坏快照
    expect(await persistAppState(boot.state)).toMatchObject({ ok: false, reason: 'conflict' });
    expect(ls.map.get(STORAGE_KEY)).toBe('{corrupted_json');

    // 用户显式导入合法备份后解除锁定，且后续常规修改可正常落盘
    const clean = makeStateWithMedia();
    expect(await persistAppState(clean, true)).toMatchObject({ ok: true });
    expect(await persistAppState({ ...clean, oven: { ...clean.oven, offsetC: 20 } })).toMatchObject({ ok: true });

    resetIdbStorageForTests();
    const reboot = await hydrateAppState();
    expect(reboot.warning).toBeUndefined();
    expect(reboot.state.oven.offsetC).toBe(20);
  });
});

describe('安卓原生分块备份导出与系统分享', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('大体积备份按 256KB 分块流式写入安卓原生桥，内容字节完整一致', async () => {
    const chunksReceived: string[] = [];
    let finishedMode = '';

    const mockBridge = {
      beginBackupExport: vi.fn((fileName: string) =>
        JSON.stringify({ ok: true, sessionId: 'bk_test_1', fileName })
      ),
      appendBackupChunk: vi.fn((_sid: string, chunk: string) => {
        chunksReceived.push(chunk);
        return JSON.stringify({ ok: true });
      }),
      finishBackupExport: vi.fn((_sid: string, mode: string) => {
        finishedMode = mode;
        return JSON.stringify({
          ok: true,
          mode,
          fileName: '甜帮帮_备份_测试.json',
          displayPath: mode === 'save' ? '下载/甜帮帮/甜帮帮_备份_测试.json' : undefined
        });
      }),
      abortBackupExport: vi.fn()
    };

    vi.stubGlobal('window', { BakeLiteNative: mockBridge });
    expect(hasNativeBackupExport()).toBe(true);

    // 约 600 KB 负载 -> 必然拆成 3 个分块
    const hugeJson = JSON.stringify({ app: '甜帮帮', blob: 'A'.repeat(600_000) });
    const saveRes = await exportBackupFile(hugeJson, 'save', '甜帮帮_备份_测试.json');

    expect(saveRes.ok).toBe(true);
    expect(saveRes.usedNative).toBe(true);
    if (saveRes.ok) {
      expect(saveRes.displayPath).toBe('下载/甜帮帮/甜帮帮_备份_测试.json');
    }
    expect(chunksReceived.length).toBe(3);
    expect(chunksReceived.join('')).toBe(hugeJson);
    expect(finishedMode).toBe('save');

    // 原生每个分块独立编码。恰好在第 256 Ki 个 UTF-16 码元的表情也应完整。
    chunksReceived.length = 0;
    const note = 'a'.repeat(256 * 1024 - 1) + '🍩糖少一点';
    expect((await exportBackupFile(note, 'save')).ok).toBe(true);
    const roundTrip = chunksReceived.map(c => new TextDecoder().decode(new TextEncoder().encode(c))).join('');
    expect(roundTrip).toBe(note);

    // 系统分享模式
    chunksReceived.length = 0;
    const shareRes = await exportBackupFile('{"ok":1}', 'share', '甜帮帮_分享.json');
    expect(shareRes.ok).toBe(true);
    expect(finishedMode).toBe('share');
  });

  it('兼容 Android 7~9 SAF 保存位置选择器事件回调', async () => {
    const listeners = new Map<string, Set<(ev: Event) => void>>();
    const mockWindow = {
      BakeLiteNative: {
        beginBackupExport: () => JSON.stringify({ ok: true, sessionId: 'bk_saf', fileName: 'old.json' }),
        appendBackupChunk: () => JSON.stringify({ ok: true }),
        finishBackupExport: () => JSON.stringify({ ok: true, mode: 'save_picker', fileName: 'old.json' }),
        abortBackupExport: () => {}
      },
      setTimeout,
      clearTimeout,
      addEventListener: (name: string, fn: (ev: Event) => void) => {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name)!.add(fn);
      },
      removeEventListener: (name: string, fn: (ev: Event) => void) => {
        listeners.get(name)?.delete(fn);
      }
    };
    vi.stubGlobal('window', mockWindow);

    const exportPromise = exportBackupFile('{"v":1}', 'save', 'old.json');
    await Promise.resolve();
    const fns = listeners.get('bakelite-native-backup-result');
    expect(fns?.size).toBe(1);
    for (const fn of fns ?? []) {
      fn({ detail: { ok: true, fileName: 'old.json', displayPath: '所选保存位置/old.json' } } as unknown as Event);
    }

    const res = await exportPromise;
    expect(res).toEqual({
      ok: true,
      mode: 'save',
      fileName: 'old.json',
      displayPath: '所选保存位置/old.json',
      usedNative: true
    });
  });

  it('格式化文件体积与备份文件名规范可读', () => {
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(512)).toBe('< 1 KB');
    expect(formatBytes(45 * 1024)).toBe('45 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.50 MB');
    expect(buildBackupFileName(new Date(2026, 11, 10, 13, 45))).toBe('甜帮帮_备份_20261210_1345.json');
  });
});
