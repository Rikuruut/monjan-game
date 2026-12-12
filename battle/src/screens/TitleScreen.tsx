import { useRef } from 'react';
import { Backdrop, Logo } from '../components/Scenery';
import { landFromAbove, popIn } from '../fx/entrance';
import { useGSAP } from '../fx/gsap';
import { PadMark } from '../components/PadMark';

// タイトル:ロゴの下に 大きな金の札「● スタート！」、右下に「みんなの カード ▶」。
// 2026年12月7日:下の操作盤(Deck)の帯をやめた(依頼者と決めた。ゲームらしく・遠くから見やすく)。
// 会場の3つのボタンは これまでどおり App.tsx の usePadButtons が受ける(中 = スタート・→ = みんなの カード)。ここのボタンはマウスでも押せる見本
// onGallery:→ ボタン「みんなの カード」(展示だけ。2026年12月3日。ないときは出さない)
export function TitleScreen({ onStart, onGallery }: { onStart: () => void; onGallery?: () => void }) {
  const rootRef = useRef<HTMLElement>(null);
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
