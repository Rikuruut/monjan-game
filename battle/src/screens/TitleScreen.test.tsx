import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TitleScreen } from './TitleScreen';

describe('タイトル画面', () => {
  it('展示では会場ボタンとクリックで同じ操作ができる', () => {
    const onStart = vi.fn();
    const onGallery = vi.fn();
    render(<TitleScreen onStart={onStart} onGallery={onGallery} />);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'みんなの カード' }));
    expect(onGallery).toHaveBeenCalledTimes(2);
    expect(onStart).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.click(screen.getByRole('button', { name: 'スタート！' }));
    expect(onStart).toHaveBeenCalledTimes(3);
    expect(onGallery).toHaveBeenCalledTimes(2);
  });

  it('単体ではカード一覧を表示せず、左右を押してもスタートしない', () => {
    const onStart = vi.fn();
    render(<TitleScreen onStart={onStart} />);
    expect(screen.queryByRole('button', { name: 'みんなの カード' })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onStart).not.toHaveBeenCalled();
  });

  it('長押しのリピートと、タイトルを離れた後の入力には反応しない', () => {
    const onStart = vi.fn();
    const onGallery = vi.fn();
    const { unmount } = render(<TitleScreen onStart={onStart} onGallery={onGallery} />);
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    fireEvent.keyDown(window, { key: 'ArrowRight', repeat: true });
    unmount();
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onStart).not.toHaveBeenCalled();
    expect(onGallery).not.toHaveBeenCalled();
  });

  it('表記が必須の素材のクレジットを出す', () => {
    const { container } = render(<TitleScreen onStart={vi.fn()} />);
    const credits = container.querySelector('.title-credits');
    expect(credits).toHaveTextContent('あみたろの声素材工房（https://amitaro.net/）');
    expect(credits).toHaveTextContent('elevenlabs.io');
  });
});
