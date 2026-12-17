import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Monster } from '../types';
import { HowToScreen } from './HowToScreen';

const player: Monster = {
  id: 'player', name: 'ボトルマンタ', source: { animal: 'エイ', object: '水筒' },
  attribute: '水', attack: 2000, hp: 4000, description: 'テスト', image: '/player.png',
};
const cpu: Monster = { ...player, id: 'cpu', name: 'パンチイーグル', image: '/cpu.png' };

function setup() {
  const onDone = vi.fn();
  const playSound = vi.fn();
  const { unmount } = render(<HowToScreen player={player} cpu={cpu} onDone={onDone} playSound={playSound} />);
  return { onDone, playSound, unmount };
}

describe('あそびかた', () => {
  it('ボタンとキーで同じ順にページをめくり、プレイヤーの必殺技と対戦相手を見せる', () => {
    const { onDone, playSound } = setup();
    const back = screen.getByRole('button', { name: 'もどる' });
    expect(back).toBeDisabled();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(playSound).not.toHaveBeenCalled();
    expect(screen.getByText('あそびかた 1/3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByText('あそびかた 2/3')).toBeInTheDocument();
    expect(screen.getByText('スプラッシュ')).toBeInTheDocument();
    expect(screen.getByTestId('howto').querySelector('.howto__finisher img')).toHaveAttribute('src', player.image);
    fireEvent.click(back);
    expect(screen.getByText('あそびかた 1/3')).toBeInTheDocument();

    const [center, right] = screen.getAllByRole('button', { name: 'つぎへ' });
    fireEvent.click(center);
    fireEvent.click(right);
    expect(screen.getByText('あそびかた 3/3')).toBeInTheDocument();
    expect(screen.getByAltText(player.name)).toHaveAttribute('src', player.image);
    expect(screen.getByAltText(cpu.name)).toHaveAttribute('src', cpu.image);
    expect(screen.getByRole('button', { name: 'はじめる！' })).toBeEnabled();
    fireEvent.click(right);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(playSound.mock.calls.flat()).toEqual(['select', 'toggle', 'select', 'select', 'start']);
  });

  it('再描画前の連打でもパック選びへは一度だけ進む', () => {
    const { onDone, playSound } = setup();
    act(() => {
      for (const key of ['Enter', 'ArrowRight', 'Enter', 'Enter', 'ArrowLeft']) {
        fireEvent.keyDown(window, { key });
      }
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(playSound.mock.calls.flat()).toEqual(['select', 'select', 'start']);
  });

  it('説明の途中で画面を離れたら入力を受けない', () => {
    const { onDone, playSound, unmount } = setup();
    unmount();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(playSound).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
