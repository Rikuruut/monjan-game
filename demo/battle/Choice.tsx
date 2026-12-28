import { useEffect, useRef, useState } from 'react';
import type { GameSound } from '@battle/audio/gameAudio';
import { useDemo } from './demoContext';
import { usePadTrap, TOUCH } from './swap/integration';

// 2つ(1つのこともある)から えらぶ。出ているあいだは うしろの画面に キーを渡さず、下の操作盤と 帯のボタンも かくす。
// 対戦の連打の いきおいで 決まらないよう、出てから 少しのあいだは 受けない(展示版の CEREMONY_LOCK_MS と同じ考え)
const LOCK_MS = 700;

export interface ChoiceOption {
  label: string;
  onPick: () => void;
  /** 決めた音。onPick の先で 展示版の音が鳴るものは null */
  sound?: GameSound | null;
}

export function Choice({ options }: { options: ChoiceOption[] }) {
  const { playSound } = useDemo();
  const [cursor, setCursor] = useState(0);
  const openedAt = useRef(performance.now());
  const picked = useRef(false);

  const pick = (index: number) => {
    if (picked.current || performance.now() - openedAt.current < LOCK_MS) return;
    picked.current = true;
    const { sound = 'select', onPick } = options[index];
    if (sound) playSound(sound);
    onPick();
  };
  const moveTo = (index: number) => {
    if (index === cursor || index < 0 || index >= options.length) return;
    playSound('toggle');
    setCursor(index);
  };
  usePadTrap((button) => {
    if (button === 'center') pick(cursor);
    else moveTo(cursor + (button === 'left' ? -1 : 1));
  });
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('choosing');
    return () => root.classList.remove('choosing');
  }, []);

  return (
    <div className="demo-choice">
      <div className="demo-choice__row">
        {options.map((option, index) => (
          <button key={option.label} type="button" className="demo-choice__option" aria-current={index === cursor}
            // 置いてあるだけの マウスの下に 出ても えらばない(動かしたときだけ)
            onPointerMove={(event) => { if (event.movementX || event.movementY) moveTo(index); }} onClick={() => pick(index)}>
            {option.label}
          </button>
        ))}
      </div>
      {!TOUCH && (
        <p className="demo-choice__keys">
          {options.length > 1 && <><kbd className="key-cap">←</kbd><kbd className="key-cap">→</kbd>で選んで </>}
          <kbd className="key-cap">Enter</kbd>で決定
        </p>
      )}
    </div>
  );
}
