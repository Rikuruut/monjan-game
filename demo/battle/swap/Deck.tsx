import type { ReactNode } from 'react';
import { TOUCH, type PadButton } from './integration';

// 下の操作盤:[←] [ Enter ⏎ ] [→]。えらぶ画面(demo/src/demo.css)と同じ並びと色。マウス・指でも押せる

export interface Knob {
  label: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  call?: boolean;
}

const KEYS: Record<PadButton, string> = { left: '←', right: '→', center: TOUCH ? 'OK' : 'Enter ⏎' };
const ORDER: PadButton[] = ['left', 'center', 'right'];

export function Deck({ knobs, className = '' }: { knobs: Partial<Record<PadButton, Knob>>; className?: string }) {
  return (
    <footer className={`deck ${className}`.trim()}>
      {ORDER.map((pos) => {
        const knob = knobs[pos];
        return knob && (
          <button key={pos} type="button" className={`deck-key${knob.call ? ' deck-key--call' : ''}`} data-pos={pos}
            disabled={knob.disabled} onClick={knob.onClick}>
            <span className="deck-key__face" aria-hidden="true">{KEYS[pos]}</span>
            <span className="deck-key__label">{knob.label}</span>
          </button>
        );
      })}
    </footer>
  );
}
