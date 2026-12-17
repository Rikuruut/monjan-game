import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FONT_SAMPLE } from '../boot/assetManifest';
import { AUTOPLAY_INTRO_MS, AUTOPLAY_SLOW, INTRO_CHAR_MS } from '../timings';
import { INTRO_LINES, IntroScreen, plainText } from './IntroScreen';
import { INTRO_ART } from './introContent';

// 導入(スタートのあと、撮影の画面へ移る前に マスコットが話す 4枚。2026年12月12日)

afterEach(() => {
  vi.useRealTimers();
});

const press = (key: 'ArrowLeft' | 'ArrowRight' | 'Enter') => {
  fireEvent.keyDown(window, { key });
  fireEvent.keyUp(window, { key });
};
const page = () => Number(screen.getByTestId('intro').getAttribute('data-page'));
/** まだ出ていない字(場所だけ取ってある) */
const rest = () => [...screen.getByTestId('intro-text').querySelectorAll('.intro__rest')].map((el) => el.textContent).join('');
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

function setup() {
  vi.useFakeTimers();
  const onDone = vi.fn();
  const playSound = vi.fn();
  render(<IntroScreen onDone={onDone} playSound={playSound} />);
  return { onDone, playSound };
}

describe('導入', () => {
  it('字を 1文字ずつ出し、出きったら ● で 次のページへ', () => {
    setup();
    expect(page()).toBe(0);
    expect(rest()).toBe(plainText(INTRO_LINES[0].text));
    advance(INTRO_CHAR_MS * 3);
    expect(rest()).toBe(plainText(INTRO_LINES[0].text).slice(3));
    // 話しているあいだは 口が動く
    expect(screen.getByTestId('intro-guide')).toHaveClass('intro__guide--talk');
    advance(INTRO_CHAR_MS * INTRO_LINES[0].text.length);
    expect(rest()).toBe('');
    expect(screen.getByTestId('intro-guide')).not.toHaveClass('intro__guide--talk');
    press('Enter');
    expect(page()).toBe(1);
  });

  it('字の途中の ● は まず全文を出すだけ(読む前に 飛ばない)', () => {
    setup();
    advance(INTRO_CHAR_MS * 2);
    press('Enter');
    expect(page()).toBe(0);
    expect(rest()).toBe('');
    press('Enter');
    expect(page()).toBe(1);
  });

  it('◀ で もどる(はじめのページでは 何もしない)・▶ は ● と同じ', () => {
    setup();
    press('ArrowLeft');
    expect(page()).toBe(0);
    press('ArrowRight');
    press('ArrowRight');
    expect(page()).toBe(1);
    press('ArrowLeft');
    expect(page()).toBe(0);
  });

  it('クリックでも全文表示は無音で、ページを進めたときと戻ったときだけ効果音を鳴らす', () => {
    const { playSound } = setup();
    const back = screen.getByRole('button', { name: 'もどる' });
    const [center, right] = screen.getAllByRole('button', { name: 'つぎへ' });
    expect(back).toBeDisabled();
    fireEvent.click(right);
    expect(rest()).toBe('');
    expect(playSound).not.toHaveBeenCalled();
    fireEvent.click(center);
    expect(page()).toBe(1);
    fireEvent.click(back);
    expect(page()).toBe(0);
    expect(rest()).toBe(plainText(INTRO_LINES[0].text));
    expect(playSound.mock.calls).toEqual([['select'], ['toggle']]);
  });

  it('合体の例、対戦の3体、スマホを順番に表示し、画像の読み込み失敗はその絵だけ置き換える', () => {
    setup();
    const pictures = () => [...screen.getByTestId('intro').querySelectorAll('.intro__art img')];
    const sources = () => pictures().map(img => img.getAttribute('src'));
    const next = () => { press('Enter'); press('Enter'); };
    next();
    expect(sources()).toEqual([INTRO_ART.lion, INTRO_ART.fusionResult]);
    fireEvent.error(pictures()[0]);
    expect(screen.getByText('🦁')).toBeInTheDocument();
    expect(sources()).toEqual([INTRO_ART.fusionResult]);
    next();
    expect(sources()).toEqual([INTRO_ART.spider, INTRO_ART.gorilla, INTRO_ART.triceratops]);
    next();
    expect(sources()).toEqual([INTRO_ART.camera]);
  });

  it('最後のページの ● で 終わる(1回だけ)', () => {
    const { onDone, playSound } = setup();
    for (let index = 0; index < INTRO_LINES.length; index += 1) {
      press('Enter');
      press('Enter');
    }
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(playSound).toHaveBeenLastCalledWith('start');
    press('Enter');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('最後のページは スマホで 撮ることを 案内する', () => {
    expect(INTRO_LINES.at(-1)!.text).toContain('スマホ');
  });

  it('セリフの字は 先に読む字体の見本に ぜんぶ入っている(遅れて 字体が切りかわらない)', () => {
    for (const line of INTRO_LINES) {
      for (const ch of plainText(line.text).replace(/\s/g, '')) expect(FONT_SAMPLE).toContain(ch);
    }
  });

  it('自動プレイの間かくのうちに 字が出きる(● 1回で 1枚)', () => {
    const longest = Math.max(...INTRO_LINES.map((line) => plainText(line.text).length));
    expect(longest * INTRO_CHAR_MS).toBeLessThan(AUTOPLAY_INTRO_MS);
    expect(longest * INTRO_CHAR_MS).toBeLessThan(AUTOPLAY_SLOW.introMs);
  });
});
