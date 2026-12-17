import { useRef, useState } from 'react';
import type { GameSound } from '../audio/gameAudio';
import { Backdrop } from '../components/Scenery';
import { Deck } from '../Deck';
import { popIn } from '../fx/entrance';
import { useGSAP } from '../fx/gsap';
import { usePadButtons, type PadButton } from '../integration';
import type { Monster } from '../types';
import { HOW_TO_SLIDES } from './HowToSlides';

// 1体目のパック選びの前に表示する。左で戻り、中央か右で次へ進む。
const PAGE_COUNT = HOW_TO_SLIDES.length;

export function HowToScreen({
  player,
  cpu,
  onDone,
  playSound,
}: {
  player: Monster;
  /** 1体目の相手(見本の絵に使う) */
  cpu: Monster;
  /** 最後のページからパック選びへ */
  onDone: () => void;
  playSound: (sound: GameSound) => void;
}) {
  const [page, setPage] = useState(0);
  // 連続入力でも、再描画を待たずに次のページと終了済みかどうかを判定する。
  const pageRef = useRef(0);
  const doneRef = useRef(false);
  const rootRef = useRef<HTMLElement>(null);

  const move = (button: PadButton) => {
    if (doneRef.current) return;
    const delta = button === 'left' ? -1 : 1;
    const next = pageRef.current + delta;
    if (next < 0) return;
    if (next >= PAGE_COUNT) {
      doneRef.current = true;
      playSound('start');
      onDone();
      return;
    }
    playSound(delta > 0 ? 'select' : 'toggle');
    pageRef.current = next;
    setPage(next);
  };

  usePadButtons(move);

  // ページが変わったら 板が ポンと出て、中の部品が 少しずつ 出る(見た目だけ)
  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    popIn(root.querySelector('.howto__board')!);
    popIn(root.querySelectorAll('.howto__pop'), 0.2);
  }, { scope: rootRef, dependencies: [page], revertOnUpdate: true });

  const Slide = HOW_TO_SLIDES[page];
  const last = page >= PAGE_COUNT - 1;

  return (
    <main ref={rootRef} className="screen howto" data-testid="howto" data-page={page}>
      <Backdrop />
      <section key={page} className={`howto__board howto__board--p${page + 1}`} role="dialog" aria-label="あそびかた">
        <span className="howto__badge">あそびかた {page + 1}/{PAGE_COUNT}</span>
        <Slide player={player} cpu={cpu} />
      </section>
      <ol className="howto__dots" aria-hidden="true">
        {HOW_TO_SLIDES.map((_, index) => (
          <li key={index} className={index === page ? 'is-on' : undefined} />
        ))}
      </ol>
      <Deck
        knobs={{
          left: { label: 'もどる', onClick: () => move('left'), disabled: page === 0 },
          center: { label: last ? 'はじめる！' : 'つぎへ', onClick: () => move('center'), call: true },
          right: { label: 'つぎへ', onClick: () => move('right') },
        }}
      />
    </main>
  );
}
