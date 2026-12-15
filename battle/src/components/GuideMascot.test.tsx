import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { plainText, TypedText, useTypewriter } from './GuideMascot';

// 案内役の モンモンの 部品(導入と 戦闘の指南で 共用。2026年12月12日に 切り出した)

function Typer({ text, charMs }: { text: string; charMs: number }) {
  const typer = useTypewriter(text, charMs);
  return (
    <p data-testid="typed" data-typing={typer.typing}>
      <TypedText text={text} shown={typer.shown} />
    </p>
  );
}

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
