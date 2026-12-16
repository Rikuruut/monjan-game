import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  disposeGameBgm,
  GAME_BGM_TRACKS,
  pauseGameBgm,
  saveTitleBgmHandoff,
  setGameBgmMuted,
  setGameBgmVolume,
  startGameBgm,
  stopGameBgm,
  TITLE_BGM_HANDOFF_KEY,
} from './gameBgm';

const audioInstances: FakeAudio[] = [];
const TITLE_VOLUME = GAME_BGM_TRACKS.title.volume;

// HTMLAudio の代わり(鳴っているか・頭の位置・ループ・鳴り終わり だけを持つ)
class FakeAudio {
  src: string;
  loop = false;
  preload = '';
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  error = null;
  private time = 12;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn();
  load = vi.fn();
  addEventListener = vi.fn();

  constructor(src: string) {
    this.src = src;
    audioInstances.push(this);
  }

  get currentTime() { return this.time; }
  set currentTime(value: number) {
    this.time = value;
    if (value === 0) this.ended = false;
  }

  /** 鳴り終わった(ループしない曲) */
  finish() {
    this.paused = true;
    this.ended = true;
  }
}

const made = (path: string) => audioInstances.find((audio) => audio.src === path)!;

describe('ゲームBGM', () => {
  beforeEach(() => {
    audioInstances.length = 0;
    window.sessionStorage.clear();
    setGameBgmVolume(0.75);
    setGameBgmMuted(false);
    vi.stubGlobal('Audio', FakeAudio);
  });

  afterEach(() => {
    disposeGameBgm();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('タイトルの曲を 調整できる音量で ループ再生する', async () => {
    await startGameBgm('title');
    const audio = audioInstances[0];

    expect(audio.src).toBe(GAME_BGM_TRACKS.title.path);
    expect(audio.loop).toBe(true);
    expect(audio.preload).toBe('auto');
    expect(audio.volume).toBeCloseTo(TITLE_VOLUME * 0.75);
    expect(audio.muted).toBe(false);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('再生中にも音量を変更でき、入力値を0〜1に制限する', async () => {
    await startGameBgm('title');
    const audio = audioInstances[0];

    setGameBgmVolume(0.4);
    expect(audio.volume).toBeCloseTo(TITLE_VOLUME * 0.4);

    // つまみの上限は 1。係数が 1 をこえても HTMLAudio の volume は 1 で止める
    setGameBgmVolume(2);
    expect(audio.volume).toBe(Math.min(1, TITLE_VOLUME));

    setGameBgmVolume(-1);
    expect(audio.volume).toBe(0);
  });

  it('生成前後にミュートを切り替え、設定したBGM音量を保持する', async () => {
    setGameBgmMuted(true);
    await startGameBgm('title');
    const audio = audioInstances[0];

    expect(audio.muted).toBe(true);
    expect(audio.volume).toBeCloseTo(TITLE_VOLUME * 0.75);

    setGameBgmVolume(0.4);
    setGameBgmMuted(false);
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBeCloseTo(TITLE_VOLUME * 0.4);

    setGameBgmMuted(true);
    expect(audio.muted).toBe(true);
    expect(audio.volume).toBeCloseTo(TITLE_VOLUME * 0.4);
  });

  it('破棄後に作り直したBGMにもミュート設定を引き継ぐ', async () => {
    await startGameBgm('title');
    setGameBgmMuted(true);
    disposeGameBgm();

    await startGameBgm('title');

    expect(audioInstances).toHaveLength(2);
    expect(audioInstances[1].muted).toBe(true);
  });

  it('OFFでは位置を保って一時停止し、終了時は曲頭へ戻す', async () => {
    await startGameBgm('title');
    const audio = audioInstances[0];
    audio.currentTime = 24;

    pauseGameBgm();
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(24);

    await startGameBgm('title');
    expect(audio.play).toHaveBeenCalledTimes(2);

    stopGameBgm();
    expect(audio.currentTime).toBe(0);
  });

  it('ブラウザに再生を拒否されてもゲームを止めない', async () => {
    class BlockedAudio extends FakeAudio {
      override play = vi.fn(async () => { throw new Error('autoplay blocked'); });
    }
    vi.stubGlobal('Audio', BlockedAudio);

    await expect(startGameBgm('title')).resolves.toBeUndefined();
  });

  it('別ページへタイトル曲の位置を渡し、戻ったときは経過時間ぶん進めて再開する', async () => {
    setGameBgmVolume(0.4);
    await startGameBgm('title');
    const first = audioInstances[0];
    first.currentTime = 24;

    saveTitleBgmHandoff(10_000);
    expect(JSON.parse(window.sessionStorage.getItem(TITLE_BGM_HANDOFF_KEY) ?? '{}')).toEqual({
      position: 24,
      savedAt: 10_000,
      bgmVolume: 0.4,
      muted: false,
    });

    disposeGameBgm();
    window.sessionStorage.setItem(TITLE_BGM_HANDOFF_KEY, JSON.stringify({
      position: 31,
      savedAt: Date.now() - 750,
      bgmVolume: 0.4,
      muted: false,
    }));
    await startGameBgm('title');
    const resumed = audioInstances.at(-1)!;
    expect(resumed.currentTime).toBeCloseTo(31.75, 1);
    expect(resumed.volume).toBeCloseTo(TITLE_VOLUME * 0.4);
    expect(window.sessionStorage.getItem(TITLE_BGM_HANDOFF_KEY)).toBeNull();
  });
});

describe('画面ごとの BGM', () => {
  beforeEach(() => {
    audioInstances.length = 0;
    vi.stubGlobal('Audio', FakeAudio);
  });

  afterEach(() => {
    disposeGameBgm();
    vi.unstubAllGlobals();
  });

  it('タイトル・あそびかた・リザルトは ループ、勝利・敗北は 1回だけ', async () => {
    for (const track of ['title', 'tutorial', 'win', 'lose', 'result'] as const) await startGameBgm(track);
    expect(made(GAME_BGM_TRACKS.title.path).loop).toBe(true);
    expect(made(GAME_BGM_TRACKS.tutorial.path).loop).toBe(true);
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
