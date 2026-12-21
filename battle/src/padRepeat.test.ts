import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { padRepeatModule, type PadRepeatGuard } from './integration';

// 会場のボタンの「押しっぱなし」を 1回に まとめる(generator/static/common/pad-repeat.js。撮影の ページも 同じ ファイル)。
// 押しっぱなしの 並びは 2026年12月20日に この PC の 確認ページで 本物の ボタン(Pico W)から 記録したもの(ms。はじめの押下が 0)

type Tap = [string, number];

const HOLD_LEFT: Tap[] = [0, 413.8, 502.1, 589.2, 687.2, 774.0, 863.1, 950.8, 1047.2, 1133.9, 1222.9, 1311.5, 1406.4,
  1495.2, 1586.4, 1671.2, 1766.7, 1855.0].map((t) => ['ArrowLeft', t]);
const HOLD_CENTER: Tap[] = [0, 445.5, 542.6, 629.6, 717.8, 806.2, 902.4, 990.3, 1078.4, 1165.6, 1261.9, 1350.3, 1439.3,
  1526.2, 1622.6, 1710.2, 1799.3, 1886.8, 1982.0, 2070.1].map((t) => ['Enter', t]);
const HOLD_RIGHT: Tap[] = [0, 448.6, 546.2, 638.2, 721.3, 809.9, 904.6, 993.4, 1081.3, 1168.9, 1265.0, 1352.6, 1442.4,
  1529.2, 1627.5, 1713.4, 1808.6, 1888.6, 1985.0, 2073.2].map((t) => ['ArrowRight', t]);
const L = 'ArrowLeft', C = 'Enter', R = 'ArrowRight';
const HOLD_ALL: Tap[] = [[L, 0], [C, 29.7], [R, 52.5], [L, 453.3], [C, 477.1], [R, 500.6], [L, 540.9], [C, 566.0],
  [R, 589.5], [L, 634.2], [C, 661.9], [R, 684.7], [L, 717.4], [C, 750.3], [R, 773.7], [L, 813.3], [C, 836.9], [R, 860.5],
  [L, 901.3], [C, 925.2], [R, 954.1], [L, 990.0], [C, 1020.8], [R, 1046.4], [L, 1076.8], [C, 1109.0], [R, 1135.0],
  [L, 1172.8], [C, 1199.0], [R, 1221.3], [L, 1261.3], [C, 1285.8], [R, 1309.4], [L, 1349.4], [C, 1382.6], [R, 1406.0],
  [L, 1437.2], [C, 1475.7], [R, 1492.7], [L, 1533.3], [C, 1557.8], [R, 1582.3], [L, 1621.1], [C, 1654.6], [R, 1669.3],
  [L, 1708.7], [C, 1740.9], [R, 1765.5], [L, 1799.4], [C, 1835.6], [R, 1852.6], [L, 1892.7], [C, 1917.5], [R, 1941.8],
  [L, 1981.5], [C, 2006.5], [R, 2029.3], [L, 2068.9], [C, 2100.5], [R, 2125.4], [L, 2156.7], [C, 2198.8], [R, 2215.3],
  [L, 2253.4]];

const shift = (taps: Tap[], by: number): Tap[] => taps.map(([key, t]) => [key, t + by]);

// 仮の時計(vi の 仮の時計は 1ms 未満を 切り捨てるので、記録の 時刻が ずれる)
let clock = 0;
let queue: Array<{ id: number; due: number; fn: () => void }> = [];
let nextId = 1;
const schedule = (fn: () => void, ms: number) => {
  const id = nextId++;
  queue.push({ id, due: clock + ms, fn });
  return id;
};
const cancel = (id: unknown) => {
  queue = queue.filter((item) => item.id !== id);
};
function advanceTo(time: number) {
  for (;;) {
    queue.sort((a, b) => a.due - b.due);
    const next = queue[0];
    if (!next || next.due > time) break;
    queue.shift();
    clock = next.due;
    next.fn();
  }
  clock = time;
}

let guard: PadRepeatGuard;
let delivered: Array<{ key: string; pressed: number; at: number }>;

beforeEach(() => {
  clock = 0;
  queue = [];
  guard = padRepeatModule()!.create({ schedule, cancel });
  delivered = [];
});
afterEach(() => {
  guard.reset();
  expect(queue).toEqual([]);   // reset で 待っている分が のこらない
});

/** 時刻の順に 押下を 渡し、最後に 待っている分も 出しきる。渡った 押下を 返す */
function play(taps: Tap[]) {
  for (const [key, t] of taps) {
    advanceTo(t);
    guard.feed(key, t, () => delivered.push({ key, pressed: t, at: clock }));
  }
  advanceTo(clock + 1000);
  return delivered;
}

describe('pad-repeat(会場のボタンの 押しっぱなし)', () => {
  it('読みこむと window に のる', () => {
    const mod = padRepeatModule()!;
    expect(mod.HOLD_RATE[0]).toBeLessThan(80);
    expect(mod.HOLD_RATE[1]).toBeGreaterThan(98);
    expect(mod.HOLD_DELAY[0]).toBeLessThan(414);
    expect(mod.HOLD_DELAY[1]).toBeGreaterThan(453);
  });

  it.each([
    ['◀', HOLD_LEFT],
    ['●', HOLD_CENTER],
    ['▶', HOLD_RIGHT],
  ])('%s の 長押し(本物の 記録)は 押した瞬間の 1回だけ', (_, taps) => {
    expect(play(taps)).toEqual([{ key: taps[0][0], pressed: 0, at: 0 }]);
  });

  it('3つ いっしょの 長押し(本物の 記録)は それぞれ 1回だけ', () => {
    expect(play(HOLD_ALL).map((d) => [d.key, d.pressed, d.at])).toEqual([[L, 0, 0], [C, 29.7, 29.7], [R, 52.5, 52.5]]);
  });

  it('前に 押していても、長押しは 押した瞬間の 1回', () => {
    play([[C, 0], [C, 300], ...shift(HOLD_CENTER, 2000)]);
    expect(delivered.map((d) => d.pressed)).toEqual([0, 300, 2000]);
  });

  it('長押しを はなして また 押すと 届く', () => {
    const last = HOLD_CENTER[HOLD_CENTER.length - 1][1];
    play([...HOLD_CENTER, [C, last + 250], [C, last + 450]]);
    expect(delivered.map((d) => d.pressed)).toEqual([0, last + 250, last + 450]);
  });

  it('子供の 連打(1秒に 4〜8回)は ぜんぶ すぐ 届く', () => {
    const gaps = [150, 170, 135, 180, 160, 125, 210, 145, 190, 240, 130, 165];
    let t = 0;
    const taps: Tap[] = [[C, 0], ...gaps.map((gap): Tap => [C, (t += gap)])];
    play(taps);
    expect(delivered).toHaveLength(taps.length);
    expect(delivered.every((d) => d.at === d.pressed)).toBe(true);
  });

  it('前に 押したことが あれば、1秒に 10回の 速い連打も 届く', () => {
    const taps: Tap[] = [[C, 0], ...Array.from({ length: 20 }, (_, i): Tap => [C, 2000 + i * 100])];
    play(taps);
    expect(delivered).toHaveLength(taps.length);
  });

  it('「決定2回」を 約0.45秒 あけて 押すと、2回目は 少し 遅れて 届く(捨てない)', () => {
    const wait = padRepeatModule()!.WAIT_MS;
    play([[C, 0], [C, 450]]);
    expect(delivered.map((d) => [d.pressed, d.at])).toEqual([[0, 0], [450, 450 + wait]]);
  });

  it('待っている あいだに ほかの ボタンを 押しても、押した順に 届く', () => {
    play([[C, 0], [C, 450], [R, 500]]);
    expect(delivered.map((d) => [d.key, d.pressed, d.at])).toEqual([[C, 0, 0], [C, 450, 500], [R, 500, 500]]);
  });

  it('ページを 開いたときに もう 押しっぱなしだった:はじめの 2回の あとは 捨てる', () => {
    // 前の ページで 押しはじめた 長押しの つづき(この ページは はじめの 押下も 0.45秒の 間も 見ていない)
    play(shift(HOLD_CENTER.slice(3), -HOLD_CENTER[3][1]));
    expect(delivered.map((d) => d.pressed)).toEqual([0, HOLD_CENTER[4][1] - HOLD_CENTER[3][1]]);
  });
});
