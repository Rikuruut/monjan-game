import { afterEach, expect, it, vi } from 'vitest';
import { battleRequest, battleTimings } from './battleRequest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('一時的に失敗した本人のデータだけ再取得し、写真IDと名前は記録しない', async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const get = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', get);
  const request = battleRequest(new AbortController().signal);
  const player = request('/api/battle-monster/private-id?name=secret');
  await request('/data/game-config.json');
  await vi.advanceTimersByTimeAsync(200);
  expect((await player).ok).toBe(true);
  expect(get).toHaveBeenCalledTimes(3);
  expect(battleTimings()).toContain('再取得');
  expect(battleTimings()).not.toMatch(/private-id|secret/);
});

it('画像確認は失敗したら別の候補へ進み、再試行で待たせない', async () => {
  const get = vi.fn().mockRejectedValue(new Error('offline'));
  vi.stubGlobal('fetch', get);
  const request = battleRequest(new AbortController().signal);
  await expect(request('/battle/monsters/boss_lion_car.png', { method: 'HEAD' })).rejects.toThrow('offline');
  expect(get).toHaveBeenCalledTimes(1);
  expect(battleTimings()).toContain('通信失敗');
});
