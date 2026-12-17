import { useRef, type CSSProperties } from 'react';
import { LoadingStatus } from '../components/LoadingStatus';
import { SCHOOL_LOGO_PATH, TITLE_LOGO_PATH } from '../components/Scenery';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { useSplashSequence, type SplashOptions } from '../hooks/useSplashSequence';
import { SPLASH_FADE_MS, SPLASH_STUDIO_MS } from '../timings';

// 学校のロゴとゲームロゴの演出。タイトルへ進む時刻は useSplashSequence が決める。
export function SplashScreen(options: SplashOptions) {
  const rootRef = useRef<HTMLElement>(null);
  const { leaving, waiting, progress } = useSplashSequence(options);

  // 1. 学校のロゴ:白い画面が ふわっと出る → MIYAJYO が 左から右へ 現れて 少し寄る → presents が 字間を広げながら → 黒へ消える
  // 2. モンじゃん! のロゴが 暗がりから ふわっと 浮かび上がる(光が ぼやけて にじみ、しずまる)→ うしろの光が ゆっくり ひろがる
  useGSAP(() => {
    const root = rootRef.current;
    const studio = root?.querySelector('.splash__studio');
    const schoolLogo = root?.querySelector('.splash__studio-logo');
    const presents = root?.querySelector('.splash__presents');
    const logo = root?.querySelector('.splash__logo');
    const glow = root?.querySelector('.splash__glow');
    if (!studio || !schoolLogo || !presents || !logo || !glow) return;
    // 「動きを減らす」の設定では ぼかし・寄り・左からの現れ なしで ふわっと出るだけ
    const reduced = prefersReducedMotion();
    const studioEnd = SPLASH_STUDIO_MS / 1000;
    gsap.timeline()
      .fromTo(studio, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'sine.out' })
      .fromTo(
        schoolLogo,
        reduced ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0% 100% 0% 0%)', scale: 0.96 },
        { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', scale: 1, duration: 0.7, ease: 'power3.out' },
        0.3,
      )
      .fromTo(
        presents,
        reduced ? { opacity: 0 } : { opacity: 0, y: 8, letterSpacing: '0.1em' },
        { opacity: 1, y: 0, letterSpacing: '0.4em', duration: 0.8, ease: 'power2.out' },
        0.6,
      )
      .to(schoolLogo, { scale: reduced ? 1 : 1.02, duration: 1.2, ease: 'sine.inOut' }, 0.9)
      .to(studio, { opacity: 0, duration: 0.6, ease: 'sine.in' }, studioEnd - 0.6);
    gsap.timeline({ delay: studioEnd + 0.1 })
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
      {waiting && <LoadingStatus progress={progress} />}
      <img className="splash__logo" src={TITLE_LOGO_PATH} alt="モンじゃん！" width={1774} height={887} draggable={false} />
      {/* 学校のロゴ(黒い層の上に重ねる。GSAP が出して 消す) */}
      <div className="splash__studio" data-testid="splash-studio">
        <div className="splash__studio-mark">
          <img className="splash__studio-logo" src={SCHOOL_LOGO_PATH} alt="MIYAJYO" width={800} height={113} draggable={false} />
          <p className="splash__presents">presents</p>
        </div>
      </div>
    </main>
  );
}
