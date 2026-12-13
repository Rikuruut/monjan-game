import { describe, expect, it } from 'vitest';
import { AUTOPLAY_KEY_MS, AUTOPLAY_READ_MS, AUTOPLAY_SLOW, SPECIAL_AUTO_PRESS_MS } from '../timings';
import { CEREMONY_LOCK_MS } from './ceremony';
import { AUTO_MASH_MAX_MS, AUTO_MASH_MIN_MS, newAutoMemo, nextAutoKey, type AutoSnapshot } from './autoplay';

// 通しの自動プレイの カードバトルの手(画面の状態を見て 次に押すボタンを決める)

const base: AutoSnapshot = {
  view: 'player',
  packStep: 'choose',
  packCursor: 0,
  packChoices: 3,
  cursor: 0,
  armed: false,
  usable: [true, true, true, true],
  guideIndex: -1,
  turnKey: '1-3',
  handKey: 'a,b,c,d',
  timeLimit: true,
};
const fixed = (value: number) => () => value;

describe('nextAutoKey', () => {
  it('エンカウント・相手のターン・攻撃などの 演出のあいだは 押さない', () => {
    for (const view of ['encounter', 'cpu-turn', 'janken', 'finisher', 'attack', 'notice', 'draw'] as const) {
      expect(nextAutoKey({ ...base, view }, newAutoMemo(), fixed(0))).toBeNull();
    }
  });

  it('決着の演出は 完成するまで 押さない(押すと 飛ばしてしまう)。完成したら 少し待って ●', () => {
    expect(nextAutoKey({ ...base, view: 'round-end', ceremonyDone: false }, newAutoMemo(), fixed(0))).toBeNull();
    const next = nextAutoKey({ ...base, view: 'round-end', ceremonyDone: true }, newAutoMemo(), fixed(0));
    expect(next?.button).toBe('center');
    expect(next!.delayMs).toBeGreaterThan(CEREMONY_LOCK_MS);
  });

  it('必殺技は受付開始から0.8秒で決定を押す', () => {
    expect(nextAutoKey({ ...base, view: 'finisher-ready' }, newAutoMemo(), fixed(0)))
      .toEqual({ button: 'center', delayMs: SPECIAL_AUTO_PRESS_MS });
  });

  it('指南:光っているカードへ ←→ で寄せて、決定を2回(ほかのカードは えらばない)', () => {
    const memo = newAutoMemo();
    const guide = { ...base, guideIndex: 2, timeLimit: false };
    expect(nextAutoKey({ ...guide, cursor: 0 }, memo, fixed(0.99))?.button).toBe('right');
    expect(nextAutoKey({ ...guide, cursor: 3 }, memo, fixed(0.99))?.button).toBe('left');
    expect(nextAutoKey({ ...guide, cursor: 2 }, memo, fixed(0.99))?.button).toBe('center');
    expect(nextAutoKey({ ...guide, cursor: 2, armed: true }, memo, fixed(0.99))?.button).toBe('center');
  });

  it('ふつうのターン:目当てを1つ決めて 寄せる。使えないスキルは 目当てにしない', () => {
    const memo = newAutoMemo();
    // random 0.6 → 使える [1, 3] のうち 2番目 = 3
    const snap = { ...base, usable: [false, true, false, true] };
    expect(nextAutoKey(snap, memo, fixed(0.6))).toEqual({ button: 'right', delayMs: AUTOPLAY_KEY_MS });
    expect(memo.target).toBe(3);
    expect(nextAutoKey({ ...snap, cursor: 3 }, memo, fixed(0.6))?.button).toBe('center');
  });

  it('手札が変わったら(合体・スキルのあと) 目当てを決め直す', () => {
    const memo = newAutoMemo();
    nextAutoKey(base, memo, fixed(0));
    expect(memo.target).toBe(0);
    nextAutoKey({ ...base, handKey: 'x,y', usable: [false, true] }, memo, fixed(0));
    expect(memo.target).toBe(1);
  });

  it('ときどき 何もしない ターンがある(時間切れの道を通す)。指南・時間制限なしでは しない', () => {
    expect(nextAutoKey(base, newAutoMemo(), fixed(0.95))).toBeNull();
    expect(nextAutoKey({ ...base, timeLimit: false }, newAutoMemo(), fixed(0.95))).not.toBeNull();
    expect(nextAutoKey({ ...base, guideIndex: 1 }, newAutoMemo(), fixed(0.95))).not.toBeNull();
  });

  it('ゆっくり:押す間かく・読む時間が のび、何もしない ターンは ない', () => {
    const slow = { ...base, slow: true };
    expect(nextAutoKey(slow, newAutoMemo(), fixed(0.95))).toEqual({ button: 'right', delayMs: AUTOPLAY_SLOW.keyMs });
    expect(nextAutoKey({ ...slow, armed: true }, newAutoMemo(), fixed(0))?.delayMs).toBe(AUTOPLAY_SLOW.confirmMs);
    expect(nextAutoKey({ ...slow, view: 'tutorial-tip' }, newAutoMemo(), fixed(0))?.delayMs).toBe(AUTOPLAY_SLOW.readMs);
  });

  it('パック選び:何回か ←→ で えらんでから 開ける。はしでは 内がわへ', () => {
    const memo = newAutoMemo();
    const pack = { ...base, view: 'pack' as const, packCursor: 2 };
    // random 0.7 → 2回 動かす。右はしなので 左へ
    expect(nextAutoKey(pack, memo, fixed(0.7))?.button).toBe('left');
    expect(nextAutoKey({ ...pack, packCursor: 1 }, memo, fixed(0.7))?.button).toBe('left');
    expect(nextAutoKey({ ...pack, packCursor: 0 }, memo, fixed(0.7))?.button).toBe('center');
    expect(nextAutoKey({ ...pack, packStep: 'opening' }, memo, fixed(0.7))).toBeNull();
    expect(nextAutoKey({ ...pack, packStep: 'ready' }, memo, fixed(0.7))?.button).toBe('center');
  });

  it('その時の説明は 読む時間を待って ●。連打勝負は 連打勝負ごとの 速さで 連打', () => {
    expect(nextAutoKey({ ...base, view: 'tutorial-tip' }, newAutoMemo(), fixed(0))).toEqual({ button: 'center', delayMs: AUTOPLAY_READ_MS });
    const memo = newAutoMemo();
    const first = nextAutoKey({ ...base, view: 'rendan' }, memo, fixed(0.5));
    expect(first?.delayMs).toBeGreaterThanOrEqual(AUTO_MASH_MIN_MS);
    expect(first?.delayMs).toBeLessThanOrEqual(AUTO_MASH_MAX_MS);
    // 同じ連打勝負のあいだは 同じ速さ
    expect(nextAutoKey({ ...base, view: 'rendan' }, memo, fixed(0))?.delayMs).toBe(first?.delayMs);
  });
});
