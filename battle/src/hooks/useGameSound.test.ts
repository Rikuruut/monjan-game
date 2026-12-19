// 音の設定が 同じタブの あいだ 続くこと(design/staff-menu-review.md の 中3。2026年12月18日)。
// ページを 移る(= フックを 作り直す)と 既定の 音オン・55%・90% に もどっていた。音の 部品は 差しかえて 呼ばれた値だけを 見る
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { calls, record } = vi.hoisted(() => {
  const calls = [] as Array<[string, unknown]>;
  const record = (name: string) => (value?: unknown) => { calls.push([name, value]); };
  return { calls, record };
});

vi.mock('../audio/gameAudio', () => ({
  closeGameAudio: vi.fn(),
  playGameSound: vi.fn((name: string) => calls.push(['play', name])),
  setSfxMuted: record('setSfxMuted'),
  setSfxVolume: record('setSfxVolume'),
  unlockGameAudio: vi.fn(async () => true),
}));
vi.mock('../audio/gameBgm', () => ({
  disposeGameBgm: vi.fn(),
  pauseGameBgm: vi.fn(),
  setGameBgmMuted: record('setGameBgmMuted'),
  setGameBgmVolume: record('setGameBgmVolume'),
  startGameBgm: vi.fn(async () => undefined),
  stopGameBgm: vi.fn(),
}));
vi.mock('../audio/battleBgm', () => ({
  disposeBattleBgm: vi.fn(),
  preloadBattleBgm: vi.fn(),
  previewBattleBgmSeam: vi.fn(),
  setBattleBgmMuted: record('setBattleBgmMuted'),
  setBattleBgmVolume: record('setBattleBgmVolume'),
  startBattleBgm: vi.fn(async () => undefined),
  stopBattleBgm: vi.fn(),
}));

import { useGameSound } from './useGameSound';
import { SOUND_SETTINGS_KEY, readSoundSettings } from '../audio/soundSettings';

/** 最後に 呼ばれた 値(名前ごと) */
function last(name: string) {
  const found = calls.filter(([n]) => n === name);
  return found.length ? found[found.length - 1][1] : undefined;
}

describe('useGameSound の 音の設定', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('はじめは 既定(音オン・BGM 55%・効果音 90%)を 部品へ 入れる', () => {
    const { result } = renderHook(() => useGameSound(false));
    expect(result.current.soundEnabled).toBe(true);
    expect(result.current.bgmVolume).toBe(0.55);
    expect(result.current.sfxVolume).toBe(0.9);
    expect(last('setSfxMuted')).toBe(false);
    expect(last('setGameBgmVolume')).toBe(0.55);
    expect(last('setSfxVolume')).toBe(0.9);
  });

  it('消音・音量は 作り直しても(ページを 移っても)残り、最初の 音より 前に 部品へ 入る', () => {
    const first = renderHook(() => useGameSound(false));
    act(() => first.result.current.changeBgmVolume(0.1));
    act(() => first.result.current.changeSfxVolume(0.2));
    act(() => first.result.current.toggleSound());
    expect(readSoundSettings()).toEqual({ enabled: false, bgm: 0.1, sfx: 0.2 });
    first.unmount();

    calls.length = 0;
    const second = renderHook(() => useGameSound(false));
    expect(second.result.current.soundEnabled).toBe(false);
    expect(second.result.current.bgmVolume).toBe(0.1);
    expect(second.result.current.sfxVolume).toBe(0.2);
    // 作り直した 直後(音を 鳴らす前)に 消音と 音量が 入っている
    expect(calls.findIndex(([n]) => n === 'play')).toBe(-1);
    expect(last('setSfxMuted')).toBe(true);
    expect(last('setGameBgmMuted')).toBe(true);
    expect(last('setBattleBgmMuted')).toBe(true);
    expect(last('setGameBgmVolume')).toBe(0.1);
    expect(last('setBattleBgmVolume')).toBe(0.1);
    expect(last('setSfxVolume')).toBe(0.2);
    // 消音の あいだは 効果音を 鳴らさない
    act(() => second.result.current.playSound('toggle'));
    expect(calls.some(([n]) => n === 'play')).toBe(false);

    // 解除すると 音量は そのまま 残る
    act(() => second.result.current.toggleSound());
    second.unmount();
    const third = renderHook(() => useGameSound(false));
    expect(third.result.current.soundEnabled).toBe(true);
    expect(third.result.current.bgmVolume).toBe(0.1);
    expect(third.result.current.sfxVolume).toBe(0.2);
  });

  it('壊れた 記録・範囲外の 値は 既定・0〜1 に そろえる', () => {
    window.sessionStorage.setItem(SOUND_SETTINGS_KEY, '{こわれた');
    expect(readSoundSettings()).toEqual({ enabled: true, bgm: 0.55, sfx: 0.9 });
    window.sessionStorage.setItem(SOUND_SETTINGS_KEY, JSON.stringify({ enabled: 'no', bgm: 3, sfx: '0.4' }));
    expect(readSoundSettings()).toEqual({ enabled: true, bgm: 1, sfx: 0.9 });
  });
});
