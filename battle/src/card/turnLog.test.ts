import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTurnLog, recordView, turnLogText } from './turnLog';

describe('ターンの時間の計測', () => {
  let t = 0;
  beforeEach(() => {
    t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    clearTurnLog();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearTurnLog();
  });

  // 相手 2.4秒 → えらぶ 3秒 → 置く 1.4秒 → 次の相手のターン
  const oneTurn = (tag: 'normal' | 'tutorial' = 'normal') => {
    recordView('cpu-turn', tag);
    t += 2400;
    recordView('player', tag);
    t += 3000;
    recordView('place', tag);
    t += 1400;
  };

  it('1ターンの長さ・えらぶ時間・操作できない時間を まとめる', () => {
    oneTurn();
    recordView('cpu-turn', 'normal');
    const text = turnLogText();
    expect(text).toContain('1ターン・1ターン 平均 6.80秒');
    expect(text).toContain('えらぶ(player)平均 3.00秒・操作できない 平均 3.80秒');
    expect(text).toMatch(/cpu-turn\s+1\s+2\.40秒/);
  });

  it('ラウンドの終わりの帯の ボタン待ちは 数えない', () => {
    oneTurn();
    recordView('round-end', 'normal');
    t += 60000;
    recordView('pack', 'normal');
    const text = turnLogText();
    expect(text).toContain('1ターン 平均 6.80秒');
    expect(text).not.toContain('round-end');
  });

  it('指南のターンは 分けて集計する', () => {
    oneTurn('tutorial');
    recordView('cpu-turn', 'normal');
    const text = turnLogText();
    expect(text).toMatch(/■ ふつうの ターン\n {2}\(まだ ない\)/);
    expect(text).toContain('■ 指南の ターン\n  1ターン');
  });
});
