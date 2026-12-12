import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameSound } from '../audio/gameAudio';
import { Backdrop, Logo } from '../components/Scenery';
import { Deck } from '../Deck';
import { popIn } from '../fx/entrance';
import { useGSAP } from '../fx/gsap';
import { assetUrl, usePadButtons, type PadButton } from '../integration';
import { INTRO_CHAR_MS } from '../timings';

// 導入(2026年12月12日。依頼者と決めた):タイトルの「スタート!」のあと、撮影の画面へ移る前に、
// 案内役の 小さなマスコットが 4枚で「この せかいでは どうぶつと モノが がったい できる → きみだけの モンスターで たたかおう →
// まずは スマホで とってね」と話す。はっきりした物語ではなく、世界観と いま何をするかを 伝える。
// ● で次へ(文字が出ている途中なら まず全文を出す)・◀ で もどる・▶ で次へ。自動送りは しない(あそびかたと同じ)。
// セリフは INTRO_LINES、マスコットの名前は GUIDE_NAME(どちらも仮。依頼者が直す)。見た目は styles/intro.css。
// マスコットの絵は assets/guide/ に置く(読めないあいだは CSS の仮の すがた)。仕様は design/intro-guide.md

/** 案内役の名前(仮) */
export const GUIDE_NAME = 'モンモン';

/** マスコットの絵(ふつう・口を開けた絵)。ないときは CSS の仮の すがた */
export const GUIDE_IMAGE_PATHS = {
  idle: assetUrl('/assets/guide/mascot.webp'),
  talk: assetUrl('/assets/guide/mascot-talk.webp'),
} as const;

type IntroScene = 'logo' | 'fusion' | 'battle' | 'phone';

/** セリフ(\n で 改行)と、吹き出しの上に出す絵。漢字は 使わない(字体の先読み FONT_SAMPLE に入っていない字が 遅れて出ないように) */
export const INTRO_LINES: { text: string; scene: IntroScene }[] = [
  { text: `やあ！ ぼくは ${GUIDE_NAME}。\nモンじゃんの せかいへ ようこそ！`, scene: 'logo' },
  { text: 'この せかいでは、どうぶつと みのまわりの モノが\nがったい できるんだ！', scene: 'fusion' },
  { text: 'きみだけの モンスターを つくって、\nカードで バトル しよう！', scene: 'battle' },
  { text: 'まずは スマホで どうぶつを えらんで、\nモノの しゃしんを とってね！', scene: 'phone' },
];

// 絵は いまある素材を使う(撮影ページの 動物の絵・ボスの絵・スマホの撮影アプリの アイコン)。
// /static/ は サーバーが配るので、単体の開発(npm run dev)では 読めず 絵文字になる
const LION_PATH = '/static/phone/animals/lion.webp';
const CAMERA_ICON_PATH = '/static/phone/camera-icon-192.png';
const BOSS_PATHS = ['boss_lion_car', 'boss_dolphin_umbrella', 'boss_trex_scissors'].map((name) => assetUrl(`/monsters/${name}.png`));

/** 読めないときは 代わりの絵文字を出す絵 */
function Picture({ src, fallback, className }: { src: string; fallback: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className={`${className} intro__emoji`} aria-hidden="true">{fallback}</span>;
  return <img className={className} src={src} alt="" draggable={false} onError={() => setFailed(true)} />;
}

function SceneArt({ scene }: { scene: IntroScene }): ReactNode {
  if (scene === 'logo') return <Logo className="intro__logo intro__pop" />;
  if (scene === 'fusion') {
    return (
      <div className="intro__fusion">
        <span className="intro__bubble-pic intro__pop"><Picture src={LION_PATH} fallback="🦁" className="intro__pic" /><b>どうぶつ</b></span>
        <b className="intro__op intro__pop" aria-hidden="true">＋</b>
        <span className="intro__bubble-pic intro__pop"><span className="intro__pic intro__emoji" aria-hidden="true">🚗</span><b>モノ</b></span>
        <b className="intro__op intro__pop" aria-hidden="true">→</b>
        <span className="intro__bubble-pic intro__bubble-pic--result intro__pop"><Picture src={BOSS_PATHS[0]} fallback="✨" className="intro__pic" /><b>モンスター！</b></span>
      </div>
    );
  }
  if (scene === 'battle') {
    return (
      <div className="intro__bosses">
        {BOSS_PATHS.map((src, index) => (
          <span key={src} className={`intro__boss intro__boss--${index} intro__pop`}><Picture src={src} fallback="👾" className="intro__pic" /></span>
        ))}
      </div>
    );
  }
  return (
    <div className="intro__phone intro__pop">
      <span className="intro__phone-body"><Picture src={CAMERA_ICON_PATH} fallback="📷" className="intro__phone-icon" /></span>
    </div>
  );
}

/** 案内役のマスコット(絵がないあいだは CSS の仮の すがた:丸い からだ・「モ」の角・目・口) */
function Guide({ talking }: { talking: boolean }) {
  const [art, setArt] = useState<'unknown' | 'ok' | 'none'>('unknown');
  return (
    <div className={`intro__guide${talking ? ' intro__guide--talk' : ''}`} data-testid="intro-guide">
      {art !== 'none' && (
        <>
          <img
            className="intro__guide-art intro__guide-art--idle"
            src={GUIDE_IMAGE_PATHS.idle}
            alt=""
            draggable={false}
            hidden={art !== 'ok'}
            onLoad={() => setArt('ok')}
            onError={() => setArt('none')}
          />
          {art === 'ok' && <img className="intro__guide-art intro__guide-art--talk" src={GUIDE_IMAGE_PATHS.talk} alt="" draggable={false} />}
        </>
      )}
      {art !== 'ok' && (
        <span className="intro__mascot" aria-hidden="true">
          <i className="intro__horn intro__horn--l" />
          <i className="intro__horn intro__horn--r" />
          <i className="intro__eye intro__eye--l" />
          <i className="intro__eye intro__eye--r" />
          <i className="intro__cheek intro__cheek--l" />
          <i className="intro__cheek intro__cheek--r" />
          <i className="intro__mouth" />
        </span>
      )}
    </div>
  );
}

export function IntroScreen({
  onDone,
  playSound,
}: {
  /** 最後の ● で(展示は 撮影の画面へ) */
  onDone: () => void;
  playSound: (sound: GameSound) => void;
}) {
  const [page, setPage] = useState(0);
  const [shown, setShown] = useState(0);
  const pageRef = useRef(0);
  const shownRef = useRef(0);
  const doneRef = useRef(false);
  const rootRef = useRef<HTMLElement>(null);

  const line = INTRO_LINES[page];
  const full = line.text.length;
  const typing = shown < full;
  const last = page >= INTRO_LINES.length - 1;

  // 文字を 1文字ずつ出す(ページが変わったら 頭から)
  useEffect(() => {
    shownRef.current = 0;
    setShown(0);
    const length = INTRO_LINES[page].text.length;
    const timer = window.setInterval(() => {
      const next = Math.min(length, shownRef.current + 1);
      shownRef.current = next;
      setShown(next);
      if (next >= length) window.clearInterval(timer);
    }, INTRO_CHAR_MS);
    return () => window.clearInterval(timer);
  }, [page]);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    playSound('start');
    onDone();
  };
  const move = (delta: 1 | -1) => {
    if (doneRef.current) return;
    // 文字の途中で 次へ を押したら、まず全文を出す(読む前に 飛ばないように)
    if (delta > 0 && shownRef.current < INTRO_LINES[pageRef.current].text.length) {
      shownRef.current = INTRO_LINES[pageRef.current].text.length;
      setShown(shownRef.current);
      return;
    }
    const next = pageRef.current + delta;
    if (next < 0) return;
    if (next >= INTRO_LINES.length) {
      finish();
      return;
    }
    playSound(delta > 0 ? 'select' : 'toggle');
    pageRef.current = next;
    setPage(next);
  };

  usePadButtons((button: PadButton) => move(button === 'left' ? -1 : 1));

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
        <SceneArt scene={line.scene} />
      </section>
      <Guide talking={typing} />
      <section key={`speech-${page}`} className="intro__speech" role="dialog" aria-label={line.text.replace('\n', '')}>
        <span className="intro__name">{GUIDE_NAME}</span>
        <p className="intro__text" data-testid="intro-text">
          {line.text.slice(0, shown)}
          {/* まだ出ていない字も 場所だけ取っておく(吹き出しの大きさが 変わらないように) */}
          <span className="intro__rest" aria-hidden="true">{line.text.slice(shown)}</span>
        </p>
        {!typing && <span className="intro__next" aria-hidden="true">▼</span>}
      </section>
      <ol className="intro__dots" aria-hidden="true">
        {INTRO_LINES.map((_, index) => (
          <li key={index} className={index === page ? 'is-on' : undefined} />
        ))}
      </ol>
      <Deck
        knobs={{
          left: { label: 'もどる', onClick: () => move(-1), disabled: page === 0 },
          center: { label: last && !typing ? 'はじめる！' : 'つぎへ', onClick: () => move(1), call: true },
          right: { label: 'つぎへ', onClick: () => move(1) },
        }}
      />
    </main>
  );
}
