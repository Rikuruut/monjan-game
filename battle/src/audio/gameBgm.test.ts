import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disposeGameBgm, GAME_BGM_TRACKS, startGameBgm, stopGameBgm } from './gameBgm';

// HTMLAudio の代わり(鳴っているか・頭の位置・ループ・鳴り終わり だけを持つ)
class FakeAudio {
  static made: FakeAudio[] = [];
  src: string;
  loop = false;
  preload = '';
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  private time = 0;
  error = null;
  constructor(src: string) {
    this.src = src;
    FakeAudio.made.push(this);
  }
  get currentTime() { return this.time; }
  set currentTime(value: number) {
    this.time = value;
    if (value === 0) this.ended = false;
  }
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  load = vi.fn();
  removeAttribute = vi.fn();
  addEventListener = vi.fn();
  /** 鳴り終わった(ループしない曲) */
  finish() {
    this.paused = true;
    this.ended = true;
  }
}

const made = (path: string) => FakeAudio.made.find((audio) => audio.src === path)!;

beforeEach(() => {
  FakeAudio.made = [];
  vi.stubGlobal('Audio', FakeAudio);
});

afterEach(() => {
  disposeGameBgm();
  vi.unstubAllGlobals();
});

describe('画面ごとの BGM', () => {
  it('タイトル・リザルトは ループ、勝利・敗北は 1回だけ', async () => {
    for (const track of ['title', 'win', 'lose', 'result'] as const) await startGameBgm(track);
    expect(made(GAME_BGM_TRACKS.title.path).loop).toBe(true);
    expect(made(GAME_BGM_TRACKS.result.path).loop).toBe(true);
    expect(made(GAME_BGM_TRACKS.win.path).loop).toBe(false);
    expect(made(GAME_BGM_TRACKS.lose.path).loop).toBe(false);
  });

  it('曲を切りかえると 前の曲は止めて 頭へもどす', async () => {
    await startGameBgm('title');
    const title = made(GAME_BGM_TRACKS.title.path);
    title.currentTime = 30;
    await startGameBgm('win');
    expect(title.paused).toBe(true);
    expect(title.currentTime).toBe(0);
    expect(made(GAME_BGM_TRACKS.win.path).paused).toBe(false);
  });

  it('鳴り終わった勝利の曲は 同じ画面では 鳴らし直さない。止めたあとは また鳴る', async () => {
    await startGameBgm('win');
    const win = made(GAME_BGM_TRACKS.win.path);
    win.finish();
    await startGameBgm('win');
    expect(win.play).toHaveBeenCalledTimes(1);
    stopGameBgm();
    await startGameBgm('win');
    expect(win.play).toHaveBeenCalledTimes(2);
  });
});
