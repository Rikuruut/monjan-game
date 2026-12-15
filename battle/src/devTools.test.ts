import { describe, expect, it } from 'vitest';
import { AUTOPLAY_KEY, SKIP_TUTORIAL_KEY, battleUrlFor, readAutoplay, readSkipTutorial, writeAutoplay, writeSkipTutorial } from './devTools';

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

  it('作ったモンスターで戦うページは ?photo=<フォルダ名>', () => {
    expect(battleUrlFor('20261102_090000')).toMatch(/\?photo=20261102_090000$/);
  });
});
