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

/**
 * セリフ(\n で 改行・[ ] で かこんだ語は 色を変えて 目立たせる)と、吹き出しの上に出す絵(2026年12月12日に 依頼者が 直した)。
 * 漢字を足したら boot/assetManifest.ts の GAME_KANJI にも足す(先読みしていない字が 遅れて出ないように。テストで確かめる)
 */
export const INTRO_LINES: { text: string; scene: IntroScene }[] = [
  { text: `やあ！僕は${GUIDE_NAME}。\nモンじゃんの世界へようこそ！`, scene: 'logo' },
  { text: 'この世界では、[どうぶつ] と 身の回りの [モノ] が\n合体できるんだ！', scene: 'fusion' },
  { text: 'きみだけのモンスターをつくって、\nカードでバトルしよう！', scene: 'battle' },
  { text: 'まずはスマホで [どうぶつ] を選んで、\n[モノ]の写真をとってね！', scene: 'phone' },
];

/** 見える字だけ([ ] を除く) */
export const plainText = (text: string) => text.replace(/[[\]]/g, '');

/** はじめの shown 字だけを出し、のこりは 場所だけ取る([ ] の語は 色を変える) */
function TypedText({ text, shown }: { text: string; shown: number }) {
  const parts = text.split(/(\[[^\]]*\])/).filter(Boolean);
  let left = shown;
  return (
    <>
      {parts.map((part, index) => {
        const mark = part.startsWith('[');
        const body = mark ? part.slice(1, -1) : part;
        const visible = body.slice(0, Math.max(0, left));
        const rest = body.slice(visible.length);
        left -= body.length;
        return (
          <span key={index} className={mark ? 'intro__mark' : undefined}>
            {visible}
            {/* まだ出ていない字も 場所だけ取っておく(吹き出しの大きさが 変わらないように) */}
            {rest && <span className="intro__rest" aria-hidden="true">{rest}</span>}
          </span>
        );
      })}
    </>
  );
}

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
  // 口を開けた絵が ないときは、ふつうの絵を 弾ませて 話しているように見せる
  const [talkArt, setTalkArt] = useState(true);
  const classes = ['intro__guide', talking ? 'intro__guide--talk' : '', art === 'ok' && !talkArt ? 'intro__guide--solo' : ''];
  return (
    <div className={classes.filter(Boolean).join(' ')} data-testid="intro-guide">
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
          {art === 'ok' && talkArt && (
            <img
              className="intro__guide-art intro__guide-art--talk"
              src={GUIDE_IMAGE_PATHS.talk}
              alt=""
              draggable={false}
              onError={() => setTalkArt(false)}
            />
          )}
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
  const full = plainText(line.text).length;
  const typing = shown < full;
  const last = page >= INTRO_LINES.length - 1;

  // 文字を 1文字ずつ出す(ページが変わったら 頭から)
  useEffect(() => {
    shownRef.current = 0;
    setShown(0);
    const length = plainText(INTRO_LINES[page].text).length;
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
    if (delta > 0 && shownRef.current < plainText(INTRO_LINES[pageRef.current].text).length) {
      shownRef.current = plainText(INTRO_LINES[pageRef.current].text).length;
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
      <section key={`speech-${page}`} className="intro__speech" role="dialog" aria-label={plainText(line.text).replace('\n', '')}>
        <span className="intro__name">{GUIDE_NAME}</span>
        <p className="intro__text" data-testid="intro-text">
          <TypedText text={line.text} shown={shown} />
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
