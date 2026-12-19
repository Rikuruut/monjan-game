import { useRef, useState } from 'react';
import type { GameSound } from '../audio/gameAudio';
import { GUIDE_NAME, GuideMascot, plainText, TypedText, useTypewriter } from '../components/GuideMascot';
import { Backdrop } from '../components/Scenery';
import { Deck } from '../Deck';
import { popIn } from '../fx/entrance';
import { useGSAP } from '../fx/gsap';
import { usePadButtons } from '../integration';
import { INTRO_LINES } from './introContent';
import { IntroSceneArt } from './IntroSceneArt';

export { INTRO_LINES } from './introContent';
export { GUIDE_IMAGE_PATHS, GUIDE_NAME, plainText } from '../components/GuideMascot';

// タイトルから撮影へ進む前の4枚。セリフと画像は introContent.ts、見た目は styles/intro.css。
// lines:出す台詞(スタッフ操作の「カード作成のみ」は バトルを 案内する 1枚を はぶく。staffMode.ts の introLinesFor)
export function IntroScreen({
  onDone,
  playSound,
  lines = INTRO_LINES,
}: {
  /** 最後の ● で(展示は 撮影の画面へ) */
  onDone: () => void;
  playSound: (sound: GameSound) => void;
  lines?: readonly (typeof INTRO_LINES)[number][];
}) {
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);
  const doneRef = useRef(false);
  const rootRef = useRef<HTMLElement>(null);

  const line = lines[page];
  // 文字を 1文字ずつ出す(ページが変わったら 頭から)
  const typer = useTypewriter(line.text);
  const { shown, typing } = typer;
  const last = page >= lines.length - 1;

  const move = (delta: 1 | -1) => {
    if (doneRef.current) return;
    // 文字の途中で 次へ を押したら、まず全文を出す(読む前に 飛ばないように)
    if (delta > 0 && typer.isTyping()) {
      typer.showAll();
      return;
    }
    const nextPage = pageRef.current + delta;
    if (nextPage < 0) return;
    if (nextPage >= lines.length) {
      doneRef.current = true;
      playSound('start');
      onDone();
      return;
    }
    playSound(delta > 0 ? 'select' : 'toggle');
    pageRef.current = nextPage;
    setPage(nextPage);
  };

  const back = () => move(-1);
  const next = () => move(1);
  usePadButtons((button) => button === 'left' ? back() : next());

  // ページが変わったら 絵が ポンと出て、マスコットが 少し はねる(見た目だけ)
  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    popIn(root.querySelectorAll('.intro__pop'), 0.05);
    popIn(root.querySelector('.intro__speech')!);
  }, { scope: rootRef, dependencies: [page], revertOnUpdate: true });

  return (
    <main ref={rootRef} className="screen intro" data-testid="intro" data-page={page}>
      <Backdrop />
      <section key={`art-${page}`} className={`intro__art intro__art--${line.scene}`} aria-hidden="true">
        <IntroSceneArt scene={line.scene} />
      </section>
      <GuideMascot talking={typing} />
      <section key={`speech-${page}`} className="intro__speech" role="dialog" aria-label={plainText(line.text).replace('\n', '')}>
        <span className="intro__name">{GUIDE_NAME}</span>
        <p className="intro__text" data-testid="intro-text">
          <TypedText text={line.text} shown={shown} />
        </p>
        {!typing && <span className="intro__next" aria-hidden="true">▼</span>}
      </section>
      <ol className="intro__dots" aria-hidden="true">
        {lines.map((_, index) => (
          <li key={index} className={index === page ? 'is-on' : undefined} />
        ))}
      </ol>
      <Deck
        knobs={{
          left: { label: 'もどる', onClick: back, disabled: page === 0 },
          center: { label: last && !typing ? 'はじめる！' : 'つぎへ', onClick: next, call: true },
          right: { label: 'つぎへ', onClick: next },
        }}
      />
    </main>
  );
}
