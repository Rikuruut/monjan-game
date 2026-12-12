import { afterEach, describe, expect, it, vi } from 'vitest';
import { FONT_SAMPLE, GENERATOR_FILES } from './assetManifest';
import { bootTasks, runBoot, type BootTask } from './bootLoader';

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
  it('タイトルの絵・字体・音が 先頭。展示(別のページで戦う)では バトルの絵は キャッシュだけ', () => {
    const exhibit = bootTasks(false);
    // 絵は 学校のロゴ・タイトルロゴ・タイトルの背景・導入のマスコット2枚(2026年12月2日に 学校のロゴ、12月12日に マスコットを足した)
    expect(exhibit.slice(0, 7).map((entry) => entry.kind)).toEqual(['image', 'image', 'image', 'image', 'image', 'font', 'audio']);
    expect(exhibit[0].label).toBe('miyajyo-logo.png');
    expect(exhibit.find((entry) => entry.label === 'card-table-battle.png')?.kind).toBe('cache');
    expect(bootTasks(true).find((entry) => entry.label === 'card-table-battle.png')?.kind).toBe('image');
    // 撮影の画面の分も入っている
    expect(exhibit.filter((entry) => entry.kind === 'cache').length).toBeGreaterThan(GENERATOR_FILES.length);
  });

  it('字体の見本に ひらがな・カタカナ・ゲームの漢字が入る', () => {
    for (const ch of ['あ', 'ん', 'ア', 'ヴ', '！', '戦', '雷', '★']) expect(FONT_SAMPLE).toContain(ch);
  });
});
