import { afterEach, describe, expect, it, vi } from 'vitest';
import { FONT_SAMPLE, GENERATOR_FILES } from './assetManifest';
import { assetUrl } from '../integration';
import { bootTasks, prepareGenerator, runBoot, type BootTask } from './bootLoader';

// 起動のスプラッシュの 先読み(並行で読む・上限で打ち切る・件ごとの時間)

afterEach(() => {
  vi.useRealTimers();
});

const task = (label: string, run: () => Promise<unknown>): BootTask => ({ label, kind: 'cache', run });

describe('runBoot', () => {
  it('ぜんぶ終わったら 解決し、読めなかった件は ok = false', async () => {
    const report = await runBoot([
      task('a', async () => undefined),
      task('b', async () => { throw new Error('x'); }),
    ], 1000);
    expect(report.timedOut).toBe(false);
    expect(report.entries.map((entry) => [entry.label, entry.ok])).toEqual([['a', true], ['b', false]]);
    expect(report.entries.every((entry) => entry.ms !== null)).toBe(true);
  });

  it('上限の時間で 打ち切る(終わっていない件は ms = null のまま。あとで 終わったら書きこまれる)', async () => {
    vi.useFakeTimers();
    let finish = () => {};
    const slow = new Promise<void>((resolve) => { finish = resolve; });
    const done = runBoot([task('fast', async () => undefined), task('slow', () => slow)], 500);
    await vi.advanceTimersByTimeAsync(500);
    const report = await done;
    expect(report.timedOut).toBe(true);
    expect(report.entries[0].ok).toBe(true);
    expect(report.entries[1].ms).toBeNull();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(report.entries[1].ok).toBe(true);
  });
});

describe('bootTasks', () => {
  it('任意の音声は待たず、完了した必須素材の割合を通知する', async () => {
    const progress = vi.fn();
    const report = await runBoot([
      task('a', async () => {}), task('b', async () => {}),
      { ...task('bgm', () => new Promise(() => {})), background: true },
    ], 1000, progress);
    expect(progress.mock.calls).toEqual([[0.5], [1]]);
    expect(report.timedOut).toBe(false);
    expect(report.entries[2].ms).toBeNull();
  });

  it('展示ではタイトルを優先し、導入と対戦の素材を後に回す', async () => {
    const exhibit = bootTasks(false);
    // 絵は 学校のロゴ・タイトルロゴ・タイトルの背景・導入のマスコット2枚(2026年12月2日に 学校のロゴ、12月12日に マスコットを足した)
    expect(exhibit.slice(0, 7).map((entry) => entry.kind)).toEqual(['image', 'image', 'image', 'image', 'image', 'font', 'audio']);
    expect(exhibit[0].label).toBe('miyajyo-logo.png');
    expect(exhibit.find((entry) => entry.label === 'card-table-battle.png')).toBeUndefined();
    expect(exhibit.find((entry) => entry.label === 'boss_lion_car.png')).toBeUndefined();
    expect(bootTasks(true).find((entry) => entry.label === 'card-table-battle.png')?.kind).toBe('image');
    const fetcher = vi.fn(async () => new Response(''));
    vi.stubGlobal('fetch', fetcher);
    try {
      prepareGenerator();
      expect(fetcher).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(GENERATOR_FILES.length));
      const paths = JSON.parse(sessionStorage.getItem('monjan-battle-assets')!);
      expect(paths).toContain(assetUrl('/backgrounds/card-table-battle.png'));
      expect(paths).not.toContain(assetUrl('/monsters/boss_lion_car.png'));
    } finally {
      sessionStorage.removeItem('monjan-battle-assets');
      vi.unstubAllGlobals();
    }
  });

  it('字体の見本に ひらがな・カタカナ・ゲームの漢字が入る', () => {
    for (const ch of ['あ', 'ん', 'ア', 'ヴ', '！', '戦', '雷', '★']) expect(FONT_SAMPLE).toContain(ch);
  });
});
