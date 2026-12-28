import { useEffect, useRef, useState } from 'react';
import { usePadTrap, TOUCH } from './swap/integration';

// 2つ(1つのこともある)から えらぶ。出ているあいだは うしろの画面に キーを渡さず、下の操作盤と 帯のボタンも かくす。
// 対戦の連打の いきおいで 決まらないよう、出てから 少しのあいだは 受けない(展示版の CEREMONY_LOCK_MS と同じ考え)
const LOCK_MS = 700;

export interface ChoiceOption { label: string; onPick: () => void }

export function Choice({ options }: { options: ChoiceOption[] }) {
  const [cursor, setCursor] = useState(0);
  const openedAt = useRef(performance.now());
  const picked = useRef(false);

  const pick = (index: number) => {
    if (picked.current || performance.now() - openedAt.current < LOCK_MS) return;
    picked.current = true;
    options[index].onPick();
  };
  usePadTrap((button) => {
    if (button === 'center') pick(cursor);
    else setCursor(Math.min(options.length - 1, Math.max(0, cursor + (button === 'left' ? -1 : 1))));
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
            onPointerMove={(event) => { if (event.movementX || event.movementY) setCursor(index); }} onClick={() => pick(index)}>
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
