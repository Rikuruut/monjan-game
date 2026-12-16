import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuideMascot, plainText, TypedText, useTypewriter } from './GuideMascot';
import { bootTasks, runBoot } from '../boot/bootLoader';
import * as guideArt from './guideArt';

// 案内役の モンモンの 部品(導入と 戦闘の指南で 共用。2026年12月12日に 切り出した)

function Typer({ text, charMs }: { text: string; charMs: number }) {
  const typer = useTypewriter(text, charMs);
  return (
    <p data-testid="typed" data-typing={typer.typing}>
      <TypedText text={text} shown={typer.shown} />
    </p>
  );
}

describe('モンモンの初登場', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('スプラッシュで展開した2枚を初回から再登場までそのまま使う', async () => {
    const images: HTMLImageElement[] = [];
    vi.stubGlobal('Image', class {
      constructor() {
        const image = document.createElement('img');
        Object.defineProperty(image, 'naturalWidth', { value: 1024 });
        image.decode = vi.fn(async () => {});
        images.push(image);
        return image;
      }
    });
    const tasks = bootTasks(false).filter(task => /^mascot(-talk)?\.webp$/.test(task.label));
    const report = await runBoot(tasks, 1000);
    expect(report.entries.map(entry => entry.ok)).toEqual([true, true]);
    for (const talking of [true, false]) {
      const { container, unmount } = render(<GuideMascot talking={talking} />);
      expect(container.querySelector('.intro__mascot')).toBeNull();
      expect(container.querySelector('.intro__guide-art--idle')).toBe(images[0]);
      expect(container.querySelector('.intro__guide-art--talk')).toBe(images[1]);
      unmount();
    }
    expect(images).toHaveLength(2);
    for (const image of images) expect(image.decode).toHaveBeenCalledTimes(1);
  });

  it('通常顔が読めなければ、口を開けた顔だけで表示する', () => {
    const talk = new Image();
    vi.spyOn(guideArt, 'currentGuideArt').mockReturnValue({ idle: null, talk });
    const { container } = render(<GuideMascot talking />);
    expect(container.querySelector('.intro__mascot')).toBeNull();
    expect(container.querySelector('.intro__guide--solo .intro__guide-art--idle')).toBe(talk);
  });
});

describe('GuideMascot の 字送り', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('[ ] の語は 色を変え、◀ ● ▶ は ボタンの しるしで 描く(textContent は そのまま)', () => {
    render(<p data-testid="t"><TypedText text="[グー] で かとう！ ● を おしてね" shown={99} /></p>);
    const el = screen.getByTestId('t');
    expect(el.textContent).toBe('グー で かとう！ ● を おしてね');
    expect(el.querySelector('.intro__mark')?.textContent).toBe('グー');
    expect(el.querySelector('.pad-mark--center')).not.toBeNull();
  });

  it('チュートリアルでは 漢字の上に読みを付け、文字送り中は 読みも待つ', () => {
    const { rerender } = render(<p data-testid="t"><TypedText text="相手の 手札" shown={1} furigana /></p>);
    const el = screen.getByTestId('t');
    expect([...el.querySelectorAll('ruby')].map((ruby) => ruby.firstChild?.textContent)).toEqual(['相', '手札']);
    expect([...el.querySelectorAll('rt')].map((rt) => rt.textContent)).toEqual(['あいて', 'てふだ']);
    expect(el.querySelector('rt')?.classList).toContain('furigana__rest');

    rerender(<p data-testid="t"><TypedText text="相手の 手札" shown={99} furigana /></p>);
    expect(el.querySelectorAll('.furigana__rest')).toHaveLength(0);
  });

  it('1文字ずつ出し、text が変わると 頭から', () => {
    const { rerender } = render(<Typer text="あいう" charMs={30} />);
    const rest = () => [...screen.getByTestId('typed').querySelectorAll('.intro__rest')].map((el) => el.textContent).join('');
    expect(rest()).toBe('あいう');
    act(() => { vi.advanceTimersByTime(30); });
    expect(rest()).toBe('いう');
    act(() => { vi.advanceTimersByTime(60); });
    expect(rest()).toBe('');
    expect(screen.getByTestId('typed').dataset.typing).toBe('false');
    rerender(<Typer text="かき" charMs={30} />);
    expect(rest()).toBe('かき');
    expect(plainText('[かき]')).toBe('かき');
  });
});
