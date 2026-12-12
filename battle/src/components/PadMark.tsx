import { Fragment, type ReactNode } from 'react';
import type { PadButton } from '../integration';

// 会場の3つのボタン(左から 黄・緑・赤)の しるし。2026年12月11日。依頼者と決めた:
// 文中の ◀ ● ▶ を「その色の丸 + 白い矢印」で描く(左 = 黄の丸に ◀・まんなか = 緑の丸・右 = 赤の丸に ▶)。
// 中の字は ◀ ● ▶ のまま残すので、読み上げ・テストの textContent は 変わらない。見た目は base.css の .pad-mark

const MARK_POS: Record<string, PadButton> = { '◀': 'left', '●': 'center', '▶': 'right' };

export function PadMark({ pos }: { pos: PadButton }) {
  const glyph = pos === 'left' ? '◀' : pos === 'right' ? '▶' : '●';
  return (
    <span className={`pad-mark pad-mark--${pos}`}>
      <span className="pad-mark__glyph">{glyph}</span>
    </span>
  );
}

/** 文の中の ◀ ● ▶ を ボタンの しるしに置きかえて描く(ほかの字は そのまま) */
export function PadText({ text }: { text: string }): ReactNode {
  const parts = text.split(/([◀●▶])/);
  if (parts.length === 1) return text;
  return parts.map((part, index) => {
    const pos = MARK_POS[part];
    return pos ? <PadMark key={index} pos={pos} /> : <Fragment key={index}>{part}</Fragment>;
  });
}
