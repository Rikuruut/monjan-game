import { useRef } from 'react';
import { version } from '../../package.json';
import { PadMark } from '../components/PadMark';
import { Backdrop, Logo } from '../components/Scenery';
import { landFromAbove, popIn } from '../fx/entrance';
import { useGSAP } from '../fx/gsap';
import { usePadButtons } from '../integration';

interface TitleScreenProps {
  onStart: () => void;
  /** 展示だけ。「みんなの カード」の表示と右ボタンの操作を一緒に有効にする。 */
  onGallery?: () => void;
}

export function TitleScreen({ onStart, onGallery }: TitleScreenProps) {
  const rootRef = useRef<HTMLElement>(null);

  usePadButtons((button) => {
    if (button === 'center') onStart();
    if (button === 'right') onGallery?.();
  });

  // ロゴが 上から落ちてきて はずみ、スタートの札と案内が ポンと出る。
  // 登場の動き(GSAP)は 外の枠、脈打ち(CSS)は 中の要素に付けて、transform を取り合わないようにしている
  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    const logo = root.querySelector('.title-logo-wrap');
    const start = root.querySelector('.title-start-wrap');
    const hint = root.querySelector('.title-hint');
    const gallery = root.querySelector('.title-gallery-wrap');
    if (logo) landFromAbove(logo, 0.1);
    if (start) popIn(start, 0.7);
    if (hint) popIn(hint, 0.95);
    if (gallery) popIn(gallery, 1.1);
  }, { scope: rootRef });
  return (
    <main ref={rootRef} className="screen title-screen">
      <Backdrop />
      <section className="title-copy">
        <div className="title-logo-wrap">
          <Logo className="title-logo" alt="モンじゃん！ 生き物×モノで、キミだけのモンスター誕生！" />
        </div>
        <div className="title-start-wrap">
          <button type="button" className="title-start" onClick={onStart}>
            <span className="title-start__glow" aria-hidden="true" />
            <span className="title-start__body">
              <span className="title-start__dot" aria-hidden="true" />
              <span className="title-start__label">スタート！</span>
            </span>
          </button>
        </div>
        <p className="title-hint">みどりの ボタンを おしてね</p>
      </section>
      <small className="title-version">v{version}</small>
      {/* 声(あみたろ)と 合体中の曲(ElevenLabs の無料プラン)は 表記が必須。消さない(design/rights-audit.md) */}
      <small className="title-credits">
        音声素材：あみたろの声素材工房（https://amitaro.net/）<br />
        効果音：効果音ラボ・ElevenLabs（elevenlabs.io）
      </small>
      {onGallery ? (
        <div className="title-gallery-wrap">
          <button type="button" className="title-gallery" onClick={onGallery}>
            みんなの カード <span className="title-gallery__arrow" aria-hidden="true"><PadMark pos="right" /></span>
          </button>
        </div>
      ) : null}
    </main>
  );
}
