import { sparkleAt, type ParticleFire } from '../attackParticles';
import { gsap } from '../fx/gsap';

// ★3 を引いた・めくったときの はじける演出(2026年12月11日 依頼者と決めた「中」:動きを止めずに盛る)。
// 手札のドロー(CardBattle.tsx の drawFromDeck)と パック開封(PackOpening.tsx)で 同じものを使う。
// 赤金の光の輪(2重)・放射の光・「★3 だ！」の札を その場に足して GSAP で動かし、終わったら消す。
// 光るのは 1回だけ(1秒に3回以下)。見た目は cardbattle.css の .cb-star3-fx

/**
 * el(手札の .cb-hand__cell・パックの .cb-pack-card)の カードの上で ★3 の はじける演出。粒は fire と canvas(舞台 1920×1080 の発射台)があれば。
 * 手札は 扇形に傾いた .cb-hand__slot の中に 重ねる(外の枠に重ねると、傾いた はしのカードほど 光と札が 横にずれた。2026年12月11日 依頼者が見つけた)
 */
export function star3Burst(cell: HTMLElement, { fire, canvas, label = '★3 だ！' }: { fire?: ParticleFire | null; canvas?: HTMLElement | null; label?: string } = {}) {
  const el = cell.querySelector<HTMLElement>('.cb-hand__slot') ?? cell;
  el.querySelectorAll(':scope > .cb-star3-fx').forEach((old) => old.remove());
  const fx = document.createElement('span');
  fx.className = 'cb-star3-fx';
  fx.setAttribute('aria-hidden', 'true');
  fx.innerHTML = '<span class="cb-star3-fx__rays"></span><span class="cb-star3-fx__ring"></span>'
    + '<span class="cb-star3-fx__ring cb-star3-fx__ring--2"></span><span class="cb-star3-fx__label"></span>';
  fx.querySelector('.cb-star3-fx__label')!.textContent = label;
  el.appendChild(fx);

  const badge = el.querySelector('.cb-card__badge');
  const tl = gsap.timeline({ onComplete: () => fx.remove() });
  tl.fromTo(fx.querySelector('.cb-star3-fx__rays'), { scale: 0.4, opacity: 0, rotation: 0 }, { scale: 1.35, opacity: 1, rotation: 40, duration: 0.35, ease: 'power2.out' }, 0)
    .to(fx.querySelector('.cb-star3-fx__rays'), { opacity: 0, rotation: 70, duration: 0.5, ease: 'power1.in' }, 0.4)
    .fromTo(fx.querySelector('.cb-star3-fx__ring'), { scale: 0.3, opacity: 1 }, { scale: 2.1, opacity: 0, duration: 0.7, ease: 'power2.out' }, 0)
    .fromTo(fx.querySelector('.cb-star3-fx__ring--2'), { scale: 0.3, opacity: 1 }, { scale: 2.6, opacity: 0, duration: 0.8, ease: 'power2.out' }, 0.12)
    .fromTo(fx.querySelector('.cb-star3-fx__label'), { scale: 0.2, opacity: 0, y: 20 }, { scale: 1, opacity: 1, y: 0, duration: 0.45, ease: 'back.out(2.2)' }, 0.05)
    .to(fx.querySelector('.cb-star3-fx__label'), { opacity: 0, y: -24, duration: 0.25, ease: 'power1.in' }, 0.85);
  // ★の札が 回って はずむ(合体の できあがりと同じ動き)
  if (badge) tl.fromTo(badge, { scale: 2.2, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.45, ease: 'elastic.out(1, 0.35)' }, 0);

  if (fire && canvas) {
    // 粒は カードの見た目の まんなか(傾き・拡大のあとの位置)から
    const box = (el.querySelector('.cb-card') ?? el).getBoundingClientRect();
    const stage = canvas.getBoundingClientRect();
    if (stage.width > 0) {
      const scale = stage.width / 1920;
      sparkleAt(fire, (box.left + box.width / 2 - stage.left) / scale, (box.top + box.height / 2 - stage.top) / scale);
    }
  }
  return tl;
}
