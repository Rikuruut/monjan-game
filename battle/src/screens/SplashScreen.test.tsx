import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPLASH_FADE_MS, SPLASH_MAX_MS, SPLASH_MIN_MS } from '../timings';
import { SplashScreen } from './SplashScreen';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function deferredLoad() {
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const load = vi.fn((report: (value: number) => void) => {
    report(0.8);
    return pending;
  });
  return { load, finish };
}

describe('スプラッシュの読み込み待ち', () => {
  it('最短時間を過ぎたら進捗を表示し、読み込みが終わり次第フェードする', async () => {
    const { load, finish } = deferredLoad();
    const onDone = vi.fn();
    render(<SplashScreen load={load} onDone={onDone} />);
    await advance(SPLASH_MIN_MS - 1);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    await advance(1);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '80');
    expect(screen.getByTestId('splash')).not.toHaveClass('splash--leaving');
    await act(async () => { finish(); });
    expect(screen.getByTestId('splash')).toHaveClass('splash--leaving');
    await advance(SPLASH_FADE_MS - 1);
    expect(onDone).not.toHaveBeenCalled();
    await advance(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('先読みが失敗してもロゴの最短時間を守り、進捗を出さずに進む', async () => {
    const onDone = vi.fn();
    render(<SplashScreen load={() => Promise.reject(new Error('offline'))} onDone={onDone} />);
    await advance(SPLASH_MIN_MS - 1);
    expect(screen.getByTestId('splash')).not.toHaveClass('splash--leaving');
    await advance(1);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByTestId('splash')).toHaveClass('splash--leaving');
    await advance(SPLASH_FADE_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('上限後に読み込みが完了してもタイマーを延ばさず、最新の完了処理を1回だけ呼ぶ', async () => {
    const { load, finish } = deferredLoad();
    const previous = vi.fn();
    const onDone = vi.fn();
    const { rerender } = render(<SplashScreen load={load} onDone={previous} />);
    await advance(SPLASH_MAX_MS + 1);
    rerender(<SplashScreen load={load} onDone={onDone} />);
    await act(async () => { finish(); });
    await advance(SPLASH_FADE_MS - 1);
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(SPLASH_FADE_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(previous).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([SPLASH_MIN_MS, SPLASH_MAX_MS])('%dms で画面を閉じたら、遅れて完了しても遷移しない', async ms => {
    const { load, finish } = deferredLoad();
    const onDone = vi.fn();
    const { unmount } = render(<SplashScreen load={load} onDone={onDone} />);
    await advance(ms);
    unmount();
    finish();
    await advance(SPLASH_MAX_MS + SPLASH_FADE_MS);
    expect(onDone).not.toHaveBeenCalled();
  });
});
