import { Fragment, type ReactNode } from 'react';
import type { PadButton } from '../integration';
import { demoWords } from '../../words';

// 展示版の 3色のボタンの しるしの代わりに、キーの絵を描く(見た目は demo/src/keys.css の .key-cap)

const KEYS: Record<string, { pos: PadButton; label: string }> = {
  '◀': { pos: 'left', label: '←' },
  '●': { pos: 'center', label: 'Enter' },
  '▶': { pos: 'right', label: '→' },
};

export function PadMark({ pos }: { pos: PadButton }) {
  return <kbd className="key-cap">{Object.values(KEYS).find((key) => key.pos === pos)!.label}</kbd>;
}

export function PadText({ text }: { text: string }): ReactNode {
  return demoWords(text).split(/([◀●▶])/).map((part, index) =>
    KEYS[part] ? <PadMark key={index} pos={KEYS[part].pos} /> : <Fragment key={index}>{part}</Fragment>);
}
