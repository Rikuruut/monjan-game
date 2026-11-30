import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { TITLE_LOGO_PATH } from '../components/Scenery';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { SPLASH_FADE_MS, SPLASH_MAX_MS, SPLASH_MIN_MS } from '../timings';

// 起動のスプラッシュ(2026年11月30日):黒い画面に ゲームロゴが 浮かび上がり、そのあいだに 字体・絵・音を 先に読む(boot/)。
// ロゴを見せる最短の時間(SPLASH_MIN_MS)と 読みこみ(load)の 両方が終わったら 黒へ消えて onDone。
// 読みこみが長くても SPLASH_MAX_MS で打ち切る。3つのボタンは効かない(飛ばすと 読みこみの意味がないので)。
// タイトルコール・アニメを足すときは ここの timeline に足して、SPLASH_MIN_MS を のばす

export function SplashScreen({ load, onDone }: { load: () => Promise<unknown>; onDone: () => void }) {
  const rootRef = useRef<HTMLElement>(null);
  const [leaving, setLeaving] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    let alive = true;
    let minDone = false;
    let loadDone = false;
    let leaveTimer = 0;
    const leave = () => {
      if (!alive || leaveTimer) return;
      setLeaving(true);
      leaveTimer = window.setTimeout(() => { if (alive) onDoneRef.current(); }, SPLASH_FADE_MS);
    };
    const check = () => { if (minDone && loadDone) leave(); };
    const minTimer = window.setTimeout(() => { minDone = true; check(); }, SPLASH_MIN_MS);
    const maxTimer = window.setTimeout(leave, SPLASH_MAX_MS);
    load().catch(() => {}).finally(() => { loadDone = true; check(); });
    return () => {
      alive = false;
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      window.clearTimeout(leaveTimer);
    };
  }, [load]);

  // ロゴが 暗がりから ふわっと 浮かび上がる(光が ぼやけて にじみ、しずまる)→ うしろの光が ゆっくり ひろがる
  useGSAP(() => {
    const logo = rootRef.current?.querySelector('.splash__logo');
    const glow = rootRef.current?.querySelector('.splash__glow');
    if (!logo || !glow) return;
    // 「動きを減らす」の設定では ぼかし・寄りなしで ふわっと出るだけ
    const reduced = prefersReducedMotion();
    gsap.timeline({ delay: 0.25 })
      .fromTo(
        logo,
        reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 24, filter: 'blur(14px) brightness(2.2)' },
        { opacity: 1, scale: 1, y: 0, filter: 'blur(0px) brightness(1)', duration: 1.4, ease: 'power2.out' },
      )
      .fromTo(glow, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 1.6, ease: 'sine.out' }, '<0.2')
      .to(logo, { scale: 1.03, duration: 1.6, ease: 'sine.inOut' }, '>-0.6');
  }, { scope: rootRef });

  return (
    <main ref={rootRef} className={`screen splash${leaving ? ' splash--leaving' : ''}`} data-testid="splash"
      style={{ '--splash-fade': `${SPLASH_FADE_MS}ms` } as CSSProperties}
    >
      <div className="splash__glow" aria-hidden="true" />
      <img className="splash__logo" src={TITLE_LOGO_PATH} alt="モンじゃん！" width={1774} height={887} draggable={false} />
    </main>
  );
}
