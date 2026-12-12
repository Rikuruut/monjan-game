import { render, screen } from '@testing-library/react';
import { MASH_MAX } from '../game/logic';
import { MashDuel, ropePosition } from './MashDuel';

// 連打勝負「エネルギー対決」(2026年12月13日)。見た目は canvas(jsdom では 描かない)なので、
// 変えてはいけない 位置の計算・字・押した数え方 を 確かめる
const fighter = (theme: 'fire' | 'water') => ({ image: '/x.png', name: theme, theme });

describe('ropePosition(ぶつかる所の位置。つなひき版と同じ)', () => {
  it('同じ回数は まんなか・MAX は 相手のはし', () => {
    expect(ropePosition(0, 0)).toBe(50);
    expect(ropePosition(10, 10)).toBe(50);
    expect(ropePosition(MASH_MAX, 22)).toBe(100);
  });
  it('多く押すと 相手へ・少ないと 自分へ(自分のはしまでは 行かない)', () => {
    expect(ropePosition(15, 10)).toBeGreaterThan(50);
    expect(ropePosition(5, 10)).toBeLessThan(50);
    expect(ropePosition(0, 40)).toBeGreaterThan(0);
  });
});

describe('MashDuel', () => {
  it('連打のあいだ:見出し・ボタン・「どれでも れんだ!」。回数の数字は 出さない', () => {
    render(<MashDuel phase="mash-duel" playerCount={12} cpuCount={18} winner={null} byMax={false}
      player={fighter('fire')} cpu={fighter('water')} onMash={() => {}} />);
    expect(screen.getByText('れんだ で おしかえせ！')).toBeInTheDocument();
    expect(screen.getByText('どれでも れんだ！')).toBeInTheDocument();
    expect(screen.getByText('いいぞ！')).toBeInTheDocument();
    expect(screen.queryByText('12')).toBeNull();
  });

  it('ビームの段を 押すと 1回 数える', () => {
    const onMash = vi.fn();
    render(<MashDuel phase="mash-duel" playerCount={0} cpuCount={18} winner={null} byMax={false}
      player={fighter('fire')} cpu={fighter('water')} onMash={onMash} />);
    screen.getByLabelText('あなたの れんだ 0かい').click();
    expect(onMash).toHaveBeenCalledTimes(1);
  });

  it('MAX で 勝つと「MAX!!」と「パーフェクト!」、いたみわけは「おたがいに はんぶん ダメージ」', () => {
    const { rerender } = render(<MashDuel phase="mash-result" playerCount={MASH_MAX} cpuCount={18} winner="player" byMax
      player={fighter('fire')} cpu={fighter('water')} onMash={() => {}} />);
    expect(screen.getByLabelText('MAX')).toBeInTheDocument();
    expect(screen.getByText('パーフェクト！')).toBeInTheDocument();
    rerender(<MashDuel phase="mash-result" playerCount={18} cpuCount={18} winner="none" byMax={false}
      player={fighter('fire')} cpu={fighter('water')} onMash={() => {}} />);
    expect(screen.getByText('いたみわけ！')).toBeInTheDocument();
    expect(screen.getByText('おたがいに はんぶん ダメージ')).toBeInTheDocument();
  });
});
