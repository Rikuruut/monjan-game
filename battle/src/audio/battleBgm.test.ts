import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BATTLE_BGM_PATH,
  BATTLE_BGM_VOLUME,
  BOSS_BGM_PATH,
  BOSS_BGM_VOLUME,
  computeLoopPoints,
  disposeBattleBgm,
  previewBattleBgmSeam,
  setBattleBgmMuted,
  setBattleBgmVolume,
  startBattleBgm,
  stopBattleBgm,
} from './battleBgm';

// 戦闘 BGM(Web Audio で 切れずにループ。読めないときは HTMLAudio の loop)

const RATE = 1000;

/** 偽の AudioBuffer:頭の lead サンプルと 終わりの tail サンプルが無音、そのあいだは 0.5 */
function fakeBuffer(length: number, lead: number, tail: number, channels = 2) {
  const data = Array.from({ length: channels }, () => {
    const samples = new Float32Array(length);
    for (let i = lead; i < length - tail; i += 1) samples[i] = 0.5;
    return samples;
  });
  return {
    length,
    sampleRate: RATE,
    duration: length / RATE,
    numberOfChannels: channels,
    getChannelData: (index: number) => data[index],
  } as unknown as AudioBuffer;
}

type FakeParam = {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
};
type FakeSource = {
  buffer: unknown;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  onended: (() => void) | null;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
};

function installFakeAudioContext(options: { decodeError?: Error; state?: AudioContextState } = {}) {
  const sources: FakeSource[] = [];
  const gains: Array<{ gain: FakeParam; connect: ReturnType<typeof vi.fn> }> = [];
  const contexts: FakeAudioContext[] = [];
  const decoded = fakeBuffer(10_000, 12, 40);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) })));

  class FakeAudioContext {
    state: AudioContextState = options.state ?? 'running';
    currentTime = 2;
    destination = {};
    resume = vi.fn(async () => { this.state = 'running'; });
    close = vi.fn(async () => { this.state = 'closed'; });
    decodeAudioData = vi.fn(async () => {
      if (options.decodeError) throw options.decodeError;
      return decoded;
    });

    constructor() {
      contexts.push(this);
    }

    createGain() {
      const gain = {
        gain: {
          value: 0,
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          setTargetAtTime: vi.fn(),
          cancelScheduledValues: vi.fn(),
        },
        connect: vi.fn(),
      };
      gains.push(gain);
      return gain;
    }

    createBufferSource() {
      const source: FakeSource = {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(source);
      return source;
    }
  }

  vi.stubGlobal('AudioContext', FakeAudioContext);
  return { contexts, gains, sources };
}

const audioInstances: FakeAudio[] = [];
class FakeAudio {
  src: string;
  loop = false;
  preload = '';
  volume = 1;
  muted = false;
  paused = true;
  currentTime = 0;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn();
  load = vi.fn();

  constructor(src: string) {
    this.src = src;
    audioInstances.push(this);
  }
}

describe('ループの位置', () => {
  it('頭と終わりの無音を切る(どのチャンネルかが鳴っていれば 音あり)', () => {
    const points = computeLoopPoints(fakeBuffer(10_000, 12, 40), { start: null, end: null });
    expect(points.head).toBeCloseTo(0.012);
    expect(points.loopStart).toBeCloseTo(0.012);
    expect(points.loopEnd).toBeCloseTo(9.96);
  });

  it('定数で上書きできる。おかしい値のときは 自動の位置にもどす', () => {
    const audio = fakeBuffer(10_000, 12, 40);
    expect(computeLoopPoints(audio, { start: 1.5, end: 8 })).toEqual({ head: 0.012, loopStart: 1.5, loopEnd: 8 });
    const bad = computeLoopPoints(audio, { start: 5, end: 3 });
    expect(bad.loopStart).toBeCloseTo(0.012);
    expect(bad.loopEnd).toBeCloseTo(9.96);
  });
});

describe('戦闘 BGM', () => {
  beforeEach(() => {
    audioInstances.length = 0;
    setBattleBgmVolume(0.5);
    setBattleBgmMuted(false);
    vi.stubGlobal('Audio', FakeAudio);
  });

  afterEach(() => {
    disposeBattleBgm();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('Web Audio で 切れずにループする(無音を切った位置・頭から・フェードイン)', async () => {
    const { gains, sources } = installFakeAudioContext();
    await startBattleBgm();

    expect(fetch).toHaveBeenCalledWith(BATTLE_BGM_PATH);
    expect(sources).toHaveLength(1);
    const source = sources[0];
    expect(source.loop).toBe(true);
    expect(source.loopStart).toBeCloseTo(0.012);
    expect(source.loopEnd).toBeCloseTo(9.96);
    expect(source.start).toHaveBeenCalledWith(2, expect.closeTo(0.012));
    expect(source.connect).toHaveBeenCalledWith(gains[0]);
    expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(BATTLE_BGM_VOLUME * 0.5, expect.any(Number));
    expect(audioInstances).toHaveLength(0);
  });

  it('ボス戦の曲:別の mp3 を 曲ごとの音量で', async () => {
    const { gains } = installFakeAudioContext();
    await startBattleBgm('boss');
    expect(fetch).toHaveBeenCalledWith(BOSS_BGM_PATH);
    expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(BOSS_BGM_VOLUME * 0.5, expect.any(Number));
  });

  it('戦闘の曲 → ボスの曲:前の曲を フェードアウトしてから 頭から(同じ曲なら そのまま)', async () => {
    const { gains, sources } = installFakeAudioContext();
    await startBattleBgm('battle');
    await startBattleBgm('boss');
    expect(sources).toHaveLength(2);
    expect(sources[0].stop).toHaveBeenCalledWith(2.4);
    expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.4);
    expect(sources[1].start).toHaveBeenCalledWith(2.4, expect.closeTo(0.012));
    expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(BOSS_BGM_VOLUME * 0.5, expect.closeTo(2.8));
    await startBattleBgm('boss');
    expect(sources).toHaveLength(2);
  });

  it('鳴っているときに もう一度 start しても 頭にもどさない', async () => {
    const { sources } = installFakeAudioContext();
    await startBattleBgm();
    await startBattleBgm();
    expect(sources).toHaveLength(1);
  });

  it('つなぎ目を聴く:ループの終わりの4秒前から', async () => {
    const { sources } = installFakeAudioContext();
    await previewBattleBgmSeam();
    expect(sources[0].start).toHaveBeenCalledWith(2, expect.closeTo(5.96));
  });

  it('止めると フェードアウトして 次は 頭から', async () => {
    const { gains, sources } = installFakeAudioContext();
    await startBattleBgm();
    stopBattleBgm();
    expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, expect.any(Number));
    expect(sources[0].stop).toHaveBeenCalled();
    await startBattleBgm();
    expect(sources).toHaveLength(2);
  });

  it('読みこみを待つあいだに止められたら 鳴らさない', async () => {
    const { sources } = installFakeAudioContext();
    const pending = startBattleBgm();
    stopBattleBgm();
    await pending;
    expect(sources).toHaveLength(0);
  });

  it('ミュートと音量は gain に効く(曲は進めたまま)', async () => {
    const { gains, sources } = installFakeAudioContext();
    await startBattleBgm();
    setBattleBgmMuted(true);
    expect(gains[0].gain.setTargetAtTime).toHaveBeenLastCalledWith(0, expect.any(Number), expect.any(Number));
    setBattleBgmMuted(false);
    setBattleBgmVolume(2);
    expect(gains[0].gain.setTargetAtTime).toHaveBeenLastCalledWith(BATTLE_BGM_VOLUME, expect.any(Number), expect.any(Number));
    expect(sources[0].stop).not.toHaveBeenCalled();
  });

  it('止まっている AudioContext は 再開してから鳴らす', async () => {
    const { contexts, sources } = installFakeAudioContext({ state: 'suspended' });
    await startBattleBgm();
    expect(contexts[0].resume).toHaveBeenCalled();
    expect(sources).toHaveLength(1);
  });

  it('読めないときは HTMLAudio の loop で鳴らす', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    installFakeAudioContext({ decodeError: new Error('decode') });
    await startBattleBgm();
    expect(audioInstances).toHaveLength(1);
    expect(audioInstances[0].src).toBe(BATTLE_BGM_PATH);
    expect(audioInstances[0].loop).toBe(true);
    expect(audioInstances[0].volume).toBeCloseTo(BATTLE_BGM_VOLUME * 0.5);
    expect(audioInstances[0].play).toHaveBeenCalledTimes(1);
  });

  it('ブラウザに再生を拒否されても止めない', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    installFakeAudioContext({ decodeError: new Error('decode') });
    class BlockedAudio extends FakeAudio {
      override play = vi.fn(async () => { throw new Error('autoplay blocked'); });
    }
    vi.stubGlobal('Audio', BlockedAudio);
    await expect(startBattleBgm()).resolves.toBeUndefined();
  });
});
