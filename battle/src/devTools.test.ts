import { describe, expect, it } from 'vitest';
import { AUTOPLAY_KEY, BOSS_PICK_KEY, SKIP_TUTORIAL_KEY, battleUrlFor, readAutoplay, readBossPick, readSkipTutorial, writeAutoplay, writeBossPick, writeSkipTutorial } from './devTools';

describe('開発者メニューの決まりごと', () => {
  it('自動プレイの状態を sessionStorage に残し、止めたら消す', () => {
    writeAutoplay({ on: true, loops: 3, slow: false }, window.sessionStorage);
    expect(readAutoplay(window.sessionStorage)).toEqual({ on: true, loops: 3, slow: false });
    writeAutoplay({ on: false, loops: 0, slow: false }, window.sessionStorage);
    expect(window.sessionStorage.getItem(AUTOPLAY_KEY)).toBeNull();
    expect(readAutoplay(window.sessionStorage)).toEqual({ on: false, loops: 0, slow: false });
  });

  it('ゆっくり は 止めても 覚えておく', () => {
    writeAutoplay({ on: false, loops: 0, slow: true }, window.sessionStorage);
    expect(readAutoplay(window.sessionStorage)).toEqual({ on: false, loops: 0, slow: true });
    writeAutoplay({ on: true, loops: 0, slow: true }, window.sessionStorage);
    expect(readAutoplay(window.sessionStorage)).toEqual({ on: true, loops: 0, slow: true });
    window.sessionStorage.clear();
  });

  it('こわれた値や保存できないときは止まっている扱い', () => {
    window.sessionStorage.setItem(AUTOPLAY_KEY, '{');
    expect(readAutoplay(window.sessionStorage).on).toBe(false);
    expect(readAutoplay(null).on).toBe(false);
    window.sessionStorage.clear();
  });

  it('チュートリアルを 飛ばす は sessionStorage に残し、はずしたら消す', () => {
    writeSkipTutorial(true, window.sessionStorage);
    expect(readSkipTutorial(window.sessionStorage)).toBe(true);
    writeSkipTutorial(false, window.sessionStorage);
    expect(window.sessionStorage.getItem(SKIP_TUTORIAL_KEY)).toBeNull();
    expect(readSkipTutorial(window.sessionStorage)).toBe(false);
    expect(readSkipTutorial(null)).toBe(false);
  });

  it('ボスの 指定 は sessionStorage に残し、ランダム(空の文字)に したら消す', () => {
    writeBossPick('MON-0021', window.sessionStorage);
    expect(readBossPick(window.sessionStorage)).toBe('MON-0021');
    writeBossPick('', window.sessionStorage);
    expect(window.sessionStorage.getItem(BOSS_PICK_KEY)).toBeNull();
    expect(readBossPick(window.sessionStorage)).toBe('');
    expect(readBossPick(null)).toBe('');
  });

  it('作ったモンスターで戦うページは ?photo=<フォルダ名>', () => {
    expect(battleUrlFor('20261102_090000')).toMatch(/\?photo=20261102_090000$/);
  });
});
