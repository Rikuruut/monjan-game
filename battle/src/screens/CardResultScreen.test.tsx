import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CardBattleOutcome } from '../card/CardBattle';
import { CEREMONY_LOCK_MS, RESULT_MS } from '../card/ceremony';
import { NO_ACHIEVEMENTS } from '../game/titles';
import type { Monster } from '../types';
import { CardResultScreen } from './CardResultScreen';
import { ThanksScreen } from './ThanksScreen';

const monster = (name: string): Monster => ({
  id: name,
  name,
  source: { animal: 'ゴリラ', object: 'はさみ' },
  attribute: '風',
  attack: 2000,
  hp: 4000,
  description: 'テスト用',
  image: '/monsters/test.png',
});

describe('カードバトルのリザルト → カードゲット', () => {
  const outcome = (result: 'win' | 'lose', extra: Partial<CardBattleOutcome> = {}): CardBattleOutcome => ({
    result, turns: 6, defeated: result === 'win' ? 2 : 1, rounds: 2, playerHp: result === 'win' ? 42 : 0, playerMaxHp: 100,
    cpu: monster('ドライオン'), finisherUsed: false, achievements: { ...NO_ACHIEVEMENTS }, ...extra,
  });
  const press = () => fireEvent.keyDown(window, { key: 'Enter' });

  it('勝ち:見出し・称号(モンじゃん王)と ほかの称号・戦績(のこり HP あり)を出す', () => {
    const { container } = render(
      <CardResultScreen monster={monster('ゴリザミ')} outcome={outcome('win', { finisherUsed: true, achievements: { maxedMash: 1, mergedStar3: 0, comebackWin: false } })} onContinue={vi.fn()} />,
    );
    expect(screen.getByRole('heading', { name: 'しょうり！' })).toBeInTheDocument();
    expect(container.querySelector('.rs-title')).toHaveAttribute('data-title', 'king');
    expect(screen.getByText('モンじゃん王')).toBeInTheDocument();
    expect(screen.getByText('ボスを たおした チャンピオン！')).toBeInTheDocument();
    // ほかにも:優先の順(れんだ → ひっさつ)
    expect([...container.querySelectorAll('.rs-subs li')].map((li) => li.getAttribute('data-title'))).toEqual(['rendan', 'finisher']);
    const rows = [...container.querySelectorAll('.rs-row')].map((row) => row.textContent);
    expect(rows).toEqual(['さいごの あいてドライオン', 'たおした あいて2 / 2', 'ターン6 ターン', 'のこり HP42 / 100']);
    // 王冠を のせる
    expect(container.querySelector('.cr-crown')).not.toBeNull();
  });

  it('負け:「ナイスバトル！」・称号は かならず1つ(なにもなければ モンスターのあいぼう)・のこり HP は出さない', () => {
    const { container } = render(<CardResultScreen monster={monster('ゴリザミ')} outcome={outcome('lose')} onContinue={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'ナイスバトル！' })).toBeInTheDocument();
    expect(screen.getByText('モンスターのあいぼう')).toBeInTheDocument();
    expect(container.querySelector('.rs-subs')).toBeNull();
    expect(screen.queryByText(/のこり HP/)).not.toBeInTheDocument();
    expect(container.querySelector('.cr-crown')).toBeNull();
    // 試作に いた モンモンは 出さない(字が多くなる)
    expect(container.querySelector('.intro__guide')).toBeNull();
  });

  it('負けでも 合体の ★3 なら がったいめいじん', () => {
    render(<CardResultScreen monster={monster('ゴリザミ')} outcome={outcome('lose', { achievements: { maxedMash: 0, mergedStar3: 1, comebackWin: false } })} onContinue={vi.fn()} />);
    expect(screen.getByText('がったいめいじん')).toBeInTheDocument();
  });

  it('発表の途中の ● は 完成へ飛ぶだけ。少し たってからの ● で つぎへ(押しっぱなし・連打で 飛ばさない)', () => {
    vi.useFakeTimers();
    try {
      const onContinue = vi.fn();
      const sounds: string[] = [];
      render(<CardResultScreen monster={monster('ゴリザミ')} outcome={outcome('win')} onContinue={onContinue} playSound={(sound) => sounds.push(sound)} />);
      press();
      expect(onContinue).not.toHaveBeenCalled();
      // 飛ばした直後の ● は 受けない
      press();
      expect(onContinue).not.toHaveBeenCalled();
      // 飛ばしたら のこりの音は 鳴らさない
      act(() => vi.advanceTimersByTime(5000));
      expect(sounds).toEqual([]);
      press();
      expect(onContinue).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('待てば 発表が 完成し(音も 鳴る)、● で つぎへ。完成の直後は 受けない', () => {
    vi.useFakeTimers();
    try {
      const onContinue = vi.fn();
      const sounds: string[] = [];
      render(<CardResultScreen monster={monster('ゴリザミ')} outcome={outcome('win')} onContinue={onContinue} playSound={(sound) => sounds.push(sound)} />);
      act(() => vi.advanceTimersByTime(RESULT_MS));
      expect(sounds).toContain('medal');
      expect(sounds).toContain('drumroll');
      press();
      expect(onContinue).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(CEREMONY_LOCK_MS));
      press();
      expect(onContinue).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('カードゲット:刷るカードを iframe で見せ、「せかいに 1まいだけの きみの カードを ゲット！」', () => {
    render(<ThanksScreen monster={monster('ゴリザミ')} cardUrl="/card?id=abc&embed=1" onTitle={vi.fn()} />);
    expect(screen.getByRole('heading').textContent).toBe('せかいに 1まいだけのきみの カードをゲット！');
    expect(screen.getByTitle('もらえるカード')).toHaveAttribute('src', '/card?id=abc&embed=1');
  });

  it('結果からカードの枠を保ち、その枠の準備完了だけを受け取る', async () => {
    const props = { monster: monster('ゴリザミ'), cardUrl: '/card?id=abc&embed=1', onTitle: vi.fn() };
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
      const props = { monster: monster('ゴリザミ'), cardUrl: '/card?id=demo&embed=1', onTitle: vi.fn() };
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
      const { container, unmount } = render(
        <ThanksScreen monster={monster('ゴリザミ')} cardUrl={null} homeLinkUrl="/api/public-link/abc" onTitle={vi.fn()} />,
      );
      await waitFor(() => expect(screen.getByText('おうちでも みられるよ！')).toBeInTheDocument());
      expect(container.querySelector('.thanks-home__qr')).toHaveAttribute('src', '/api/public-link-qr/abc');
      unmount();
      render(<ThanksScreen monster={monster('ゴリザミ')} cardUrl={null} homeLinkUrl="/api/public-link/zzz" onTitle={vi.fn()} />);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(screen.queryByText('おうちでも みられるよ！')).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
