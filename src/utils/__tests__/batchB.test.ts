import { afterEach, expect, it, vi } from 'vitest';
import { queryLocalBakingRag } from '../ragEngine';
import { filterRecipesByQuery } from '../recipeSearch';
import { calibrateStepOvenTemp, detectOvenDriftSuggestion, getMoldOption } from '../bakingMath';
import { requestScreenWakeLock, releaseScreenWakeLock } from '../kitchenDevice';
import type { Recipe, OvenProfile, TweakLog } from '../../types/baking';

const base = { baseTemp: 85 } as Recipe;
const oven = { autoCalibrate: true, offsetC: 15 } as OvenProfile;

afterEach(() => vi.unstubAllGlobals());

it('bounds RAG input and keeps literal recipe queries from matching everything', () => {
  expect(queryLocalBakingRag('a'.repeat(100_000)).query).toHaveLength(2048);
  const recipe = { name: 'ABC cake', tools: [], ingredients: [] } as unknown as Recipe;
  expect(filterRecipesByQuery([recipe], '\uff21\uff22\uff23', 'all')).toEqual([recipe]);
  expect(filterRecipesByQuery([recipe], '[.*]', 'all')).toEqual([]);
  expect(filterRecipesByQuery([recipe], 'a '.repeat(2048), 'all')).toEqual([]);
});

it('applies calibration before clamping each temperature independently', () => {
  expect(calibrateStepOvenTemp(150, base, oven)).toBe(135);
  expect(calibrateStepOvenTemp(220, { ...base, baseTemp: 245 }, { ...oven, offsetC: -15 })).toBe(235);
  expect(detectOvenDriftSuggestion(base, oven, { actualTemp: 80 } as TweakLog)).toBeNull();
  expect(getMoldOption('custom_bad', [{ id: 'custom_bad', name: 'bad', spec: '', factorFrom6Inch: Number.MAX_VALUE }]).factorFrom6Inch).toBe(1);
});

it('discards a wake lock granted after hiding and reacquires on visibility restore', async () => {
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const lock = Object.assign(new EventTarget(), { released: false, release: vi.fn(async () => {}) });
  let grant!: (value: typeof lock) => void;
  const request = vi.fn().mockImplementationOnce(() => new Promise<typeof lock>((resolve) => { grant = resolve; }))
    .mockResolvedValueOnce(Object.assign(new EventTarget(), { released: false, release: vi.fn(async () => {}) }));
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { wakeLock: { request } });
  try {
    const pending = requestScreenWakeLock();
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    grant(lock);
    expect(await pending).toBe(false);
    expect(lock.release).toHaveBeenCalledOnce();
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(await requestScreenWakeLock()).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
  } finally { await releaseScreenWakeLock(); }
});

it('drops opaque metadata and shrinks persisted history on quota errors', async () => {
  let stored = JSON.stringify([null, { id: 'old', timestamp: '00:00:00', message: 'x'.repeat(400), module: 'old', level: 'INFO' }]);
  vi.stubGlobal('localStorage', {
    getItem: () => stored,
    setItem: (_key: string, value: string) => {
      if (value.length > 300) throw new DOMException('full', 'QuotaExceededError');
      stored = value;
    }
  });
  vi.resetModules();
  const { logger } = await import('../logger');
  const entry = logger.warn('test', 'Authorization: Bearer fake-credential', 'private-payload'.repeat(10000));
  expect(entry.meta).toBeUndefined();
  expect(stored).not.toMatch(/fake-credential|private-payload/);
  expect(JSON.parse(stored)).toEqual([entry]);
});
