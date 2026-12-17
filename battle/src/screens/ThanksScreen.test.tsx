import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { describe, expect, it, vi } from 'vitest';
import { usePadButtons } from '../integration';
import type { Monster } from '../types';
import { ThanksScreen } from './ThanksScreen';

const player: Monster = {
  id: 'player', name: 'ゴリザミ', source: { animal: 'ゴリラ', object: 'はさみ' },
  attribute: '風', attack: 2000, hp: 4000, description: 'テスト用', image: '/monsters/test.png',
};

describe('カードゲット → タイトル', () => {
  it('リザルトからの切り替えがキー入力中に完了しても、同じ決定でタイトルへ飛ばない', () => {
    const onTitle = vi.fn();
    function ResultButton({ next }: { next: () => void }) {
      usePadButtons((button) => {
        if (button === 'center') flushSync(next);
      });
      return null;
    }
    function ResultAndCard() {
      const [active, setActive] = useState(false);
      return (
        <>
          {!active && <ResultButton next={() => setActive(true)} />}
          <ThanksScreen active={active} monster={player} cardUrl={null} onTitle={onTitle} />
        </>
      );
    }
    render(<ResultAndCard />);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'タイトルへ もどる' })).toBeInTheDocument();
    expect(onTitle).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onTitle).toHaveBeenCalledTimes(1);
  });

  it('リザルト中は決定を受けず、表示後は中ボタンかクリックでタイトルへ戻る', () => {
    const onTitle = vi.fn();
    const props = { monster: player, cardUrl: null, onTitle };
    const { rerender, unmount } = render(<ThanksScreen {...props} active={false} />);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onTitle).not.toHaveBeenCalled();

    rerender(<ThanksScreen {...props} />);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(onTitle).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: ' ' });
    expect(onTitle).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'タイトルへ もどる' }));
    expect(onTitle).toHaveBeenCalledTimes(2);
    unmount();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onTitle).toHaveBeenCalledTimes(2);
  });

  it('同じ配信元のカード枠から失敗の通知が来た場合だけ、すぐ手元のカードを出す', () => {
    const { container } = render(<ThanksScreen monster={player} cardUrl="/card?id=abc&embed=1" onTitle={vi.fn()} />);
    const frame = screen.getByTitle('もらえるカード') as HTMLIFrameElement;
    const fail = (origin: string) => fireEvent(window,
      new MessageEvent('message', { data: 'monjan-card-error', origin, source: frame.contentWindow }));
    fail('https://other.invalid');
    expect(screen.getByTitle('もらえるカード')).toBe(frame);
    fail(location.origin);
    expect(screen.queryByTitle('もらえるカード')).toBeNull();
    expect(container.querySelector('.acquired-card')).not.toBeNull();
  });

  it('カードゲット:刷るカードを iframe で見せ、「せかいに 1まいだけの きみの カードを ゲット！」', () => {
    render(<ThanksScreen monster={player} cardUrl="/card?id=abc&embed=1" onTitle={vi.fn()} />);
    expect(screen.getByRole('heading').textContent).toBe('せかいに 1まいだけのきみの カードをゲット！');
    expect(screen.getByTitle('もらえるカード')).toHaveAttribute('src', '/card?id=abc&embed=1');
  });

  it('結果からカードの枠を保ち、その枠の準備完了だけを受け取る', async () => {
    const props = { monster: player, cardUrl: '/card?id=abc&embed=1', onTitle: vi.fn() };
    const { rerender } = render(<ThanksScreen {...props} active={false} />);
    const frame = screen.getByTitle('もらえるカード') as HTMLIFrameElement;
    expect(frame).not.toBeVisible();
    const ready = (source: Window | null) => fireEvent(window,
      new MessageEvent('message', { data: 'monjan-card-ready', origin: location.origin, source }));
    ready(window);
    rerender(<ThanksScreen {...props} />);
    expect(screen.getByTitle('もらえるカード')).toBe(frame);
    expect(frame).not.toBeVisible();
    ready(frame.contentWindow);
    expect(screen.queryByText('カードを じゅんびしているよ…')).toBeNull();
    // 最初の100msは落下前で透明。
    await waitFor(() => expect(frame).toBeVisible(), { timeout: 2500 });
  });

  it('表示前には時間切れにせず、表示後も届かなければ手元のカードに切り替える', async () => {
    vi.useFakeTimers();
    try {
      const props = { monster: player, cardUrl: '/card?id=demo&embed=1', onTitle: vi.fn() };
      const { rerender, container } = render(<ThanksScreen {...props} active={false} />);
      act(() => vi.advanceTimersByTime(3000));
      expect(screen.getByTitle('もらえるカード')).toBeInTheDocument();
      rerender(<ThanksScreen {...props} />);
      act(() => vi.advanceTimersByTime(1800));
      vi.useRealTimers();
      expect(screen.queryByTitle('もらえるカード')).toBeNull();
      await waitFor(() => expect(container.querySelector('.acquired-card')).toBeVisible(), { timeout: 2500 });
    } finally { vi.useRealTimers(); }
  });

  it('カードゲット:公開していれば「おうちでも みられるよ」の QR を出す・なければ 出さない', async () => {
    const fetchMock = vi.fn(async (url: string) => (url.endsWith('/abc')
      ? new Response(JSON.stringify({ url: 'https://x/#c=1', qr: '/api/public-link-qr/abc' }))
      : new Response('', { status: 404 })));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const props = { monster: player, cardUrl: null, homeLinkUrl: '/api/public-link/abc', onTitle: vi.fn() };
      const { container, unmount, rerender } = render(<ThanksScreen {...props} active={false} />);
      expect(fetchMock).not.toHaveBeenCalled();
      rerender(<ThanksScreen {...props} />);
      await waitFor(() => expect(screen.getByText('おうちでも みられるよ！')).toBeInTheDocument());
      expect(container.querySelector('.thanks-home__qr')).toHaveAttribute('src', '/api/public-link-qr/abc');
      unmount();
      render(<ThanksScreen monster={player} cardUrl={null} homeLinkUrl="/api/public-link/zzz" onTitle={vi.fn()} />);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(screen.queryByText('おうちでも みられるよ！')).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
