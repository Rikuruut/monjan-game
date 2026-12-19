import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readLaunch } from './integration';
import { INTRO_LINES } from './screens/introContent';
import {
  introLinesFor,
  resetStaffHandoffForTest,
  saveStaffHandoff,
  STAFF_HANDOFF_KEY,
  STAFF_HANDOFF_TTL_MS,
  takeStaffHandoff,
} from './staffMode';

// スタッフ操作の 引き継ぎ(design/staff-menu.md の 6.1):目印と 引き継ぎが そろったときだけ。1回だけ・30秒だけ

beforeEach(() => {
  window.sessionStorage.clear();
  resetStaffHandoffForTest();
});
afterEach(() => {
  window.sessionStorage.clear();
  resetStaffHandoffForTest();
});

function put(value: unknown) {
  window.sessionStorage.setItem(STAFF_HANDOFF_KEY, JSON.stringify(value));
}

describe('引き継ぎ', () => {
  it('置いて 取り出すと 消える。同じ ページでは 2回目も 同じ答え(StrictMode の 2回の 初期化で 消費しない)', () => {
    expect(saveStaffHandoff('battle', 'card', '20261217_100000')).toBe(true);
    const first = takeStaffHandoff('card');
    expect(first).toMatchObject({ to: 'battle', purpose: 'card', id: '20261217_100000' });
    expect(window.sessionStorage.getItem(STAFF_HANDOFF_KEY)).toBeNull();
    expect(takeStaffHandoff('card')).toEqual(first);
  });

  it('期限(30秒)切れ・宛先ちがい・用途ちがい・ID なしは 受けない。読んだら 消す', () => {
    const now = Date.now();
    put({ to: 'battle', purpose: 'card', id: 'x', at: now - STAFF_HANDOFF_TTL_MS - 1 });
    expect(takeStaffHandoff('card', window.sessionStorage, now)).toBeNull();
    expect(window.sessionStorage.getItem(STAFF_HANDOFF_KEY)).toBeNull();

    resetStaffHandoffForTest();
    put({ to: 'gen', purpose: 'make', id: '', at: now });
    expect(takeStaffHandoff('make', window.sessionStorage, now)).toBeNull();

    resetStaffHandoffForTest();
    put({ to: 'battle', purpose: 'replay', id: 'x', at: now });
    expect(takeStaffHandoff('card', window.sessionStorage, now)).toBeNull();

    resetStaffHandoffForTest();
    put({ to: 'battle', purpose: 'card', id: '', at: now });
    expect(takeStaffHandoff('card', window.sessionStorage, now)).toBeNull();

    resetStaffHandoffForTest();
    window.sessionStorage.setItem(STAFF_HANDOFF_KEY, '{こわれた');
    expect(takeStaffHandoff('card', window.sessionStorage, now)).toBeNull();
  });

  it('未来の 時刻(時計の ずれ)も 受けない', () => {
    put({ to: 'battle', purpose: 'card', id: 'x', at: Date.now() + 60000 });
    expect(takeStaffHandoff('card')).toBeNull();
  });
});

describe('readLaunch の 目印', () => {
  it('?staff=card と 引き継ぎが そろえば その作品の カードゲットだけ', () => {
    saveStaffHandoff('battle', 'card', '20261217_100000');
    expect(readLaunch('?staff=card', true)).toEqual({
      photoId: '20261217_100000', skipTitle: true, toGenerator: true, staff: 'card',
    });
  });

  it('?staff=replay は 引き継いだ 作品で 再戦(photoId に 渡す)', () => {
    saveStaffHandoff('battle', 'replay', '20261210_090000');
    expect(readLaunch('?staff=replay', true)).toMatchObject({ photoId: '20261210_090000', skipTitle: true, staff: 'replay' });
  });

  it('引き継ぎなし(再読み込み・期限切れ・直接 開いた)は 通常の タイトル。ほかの 引数(?photo=)も 使わない', () => {
    expect(readLaunch('?staff=card&photo=abc', true)).toEqual({
      photoId: null, skipTitle: false, toGenerator: true, staffRejected: true,
    });
  });

  it('再読み込み:1回目で 消えるので 2回目の ページでは 受けない', () => {
    saveStaffHandoff('battle', 'card', '20261217_100000');
    expect(readLaunch('?staff=card', true).staff).toBe('card');
    resetStaffHandoffForTest();   // ページを 読み直した
    expect(readLaunch('?staff=card', true).staffRejected).toBe(true);
  });

  it('知らない 目印(?staff=make は 撮影ページ用)は タイトルへ', () => {
    saveStaffHandoff('gen', 'make');
    expect(readLaunch('?staff=make', true).staffRejected).toBe(true);
    expect(readLaunch('?staff=xyz', true).staffRejected).toBe(true);
  });

  it('ふつうの ?photo= と 開発用の URL は これまでどおり', () => {
    expect(readLaunch('?photo=abc', true)).toEqual({ photoId: 'abc', playerName: null, skipTitle: true, toGenerator: true });
    expect(readLaunch('?play=demo&name=ゴリ', true)).toMatchObject({ photoId: 'demo', playerName: 'ゴリ' });
  });
});

describe('導入の 台詞', () => {
  it('カード作成のみは バトルを 案内する 1枚(3枚目)を はぶく。ほかは 4枚のまま', () => {
    const make = introLinesFor(INTRO_LINES, 'cardOnly');
    expect(make).toHaveLength(INTRO_LINES.length - 1);
    expect(make.some((line) => line.scene === 'battle')).toBe(false);
    expect(make.map((line) => line.scene)).toEqual(['logo', 'fusion', 'phone']);
    expect(introLinesFor(INTRO_LINES, 'full')).toBe(INTRO_LINES);
  });
});
