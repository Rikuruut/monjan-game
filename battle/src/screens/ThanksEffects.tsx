import { useRef } from 'react';
import { cx } from '../cx';
import { landFromAbove, popIn, slamChars } from '../fx/entrance';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';

/** 祝福の粒の数(星 20〜30・紙ふぶき 少し)。「動きを減らす」では 一部だけ */
const FX_STARS = 26;
const FX_CONFETTI = 28;
const CONFETTI_COLORS = ['#ffd75a', '#ffb02e', '#fff6c2', '#ffd75a', '#ff7ab8', '#3ab0ff', '#6ccf4a', '#ffe14a'];

/** カードの後ろで祝福する。絵や番号、QRには重ねない。 */
export function ThanksEffects() {
  return (
    <div className="thanks-fx" aria-hidden="true">
      <div className="thanks-fx__halo" />
      <div className="thanks-fx__ring" />
      {Array.from({ length: FX_STARS }, (_, index) => (
        <span key={`s${index}`} className={cx('thanks-fx__star', index % 3 === 0 && 'thanks-fx__star--white')} />
      ))}
      {Array.from({ length: FX_CONFETTI }, (_, index) => (
        <span key={`c${index}`} className="thanks-fx__confetti" style={{ background: CONFETTI_COLORS[index % CONFETTI_COLORS.length] }} />
      ))}
    </div>
  );
}

// もらえるカードが 上から落ちて はずみ、「ゲット!」が1文字ずつ たたきつけられ、ことばが ポンと出る
export function useThanksEntrance(active: boolean, waiting: boolean) {
  const rootRef = useRef<HTMLElement>(null);
  useGSAP(() => {
    const root = rootRef.current;
    if (!root || !active || waiting) return;
    const visual = root.querySelector('.thanks-card__visual');
    if (visual) landFromAbove(visual, 0.1);
    // 着地(0.1秒 + 落ちる 0.42秒)に 祝福の演出を合わせる。待ち時間は 足さない
    landingFx(root, 0.52);
    popIn(root.querySelectorAll('.thanks-title__pre, .thanks-message'), 0.35);
    const get = root.querySelector('.thanks-title__get');
    if (get) slamChars(get, 0.6, 0.08);
  }, { scope: rootRef, dependencies: [active, waiting], revertOnUpdate: true });
  return rootRef;
}

/**
 * カードの中心と 半分の幅・高さ(舞台の座標)。刷ったカード(585×816)と 見本のカード(幅 800)で 大きさが ちがうので、
 * 置いた位置から測る(落ちてくる動きの transform は offset に効かない)。測れない(テストの jsdom)ときは 刷ったカードの値
 */
function measureCard(root: Element) {
  const card = root.querySelector<HTMLElement>('.printed-card, .acquired-card__card');
  const section = root.querySelector('.thanks-card');
  let x = 0;
  let y = 0;
  for (let node: HTMLElement | null = card; node && node !== section; node = node.offsetParent as HTMLElement | null) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  const w = card?.offsetWidth ?? 0;
  const h = card?.offsetHeight ?? 0;
  if (!w || !h) return { cx: 550, cy: 478, rx: 292, ry: 408 };
  return { cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 };
}

/**
 * カードが着地した瞬間の祝福(2026年12月13日。⑫):金の衝撃波(0.6秒)・後光(1秒で もとの明るさへ)・
 * カードのふちから 星が飛び散る(約1秒)・左右の上から 紙ふぶき(約2秒)。
 * 動かすのは transform と opacity だけ。useGSAP の中で呼ぶ(画面を閉じたら もどるので 重ならない)
 */
function landingFx(root: Element, at: number) {
  const reduce = prefersReducedMotion();
  const tl = gsap.timeline({ delay: at });
  const { cx, cy, rx, ry } = measureCard(root);
  const layer = root.querySelector<HTMLElement>('.thanks-fx');
  if (layer) {
    // 後光・衝撃波・星の 中心(CSS の left/top)と 衝撃波の大きさ
    layer.style.setProperty('--fx-x', `${cx}px`);
    layer.style.setProperty('--fx-y', `${cy}px`);
    layer.style.setProperty('--fx-ring', `${Math.max(rx, ry) * 2}px`);
  }
  const halo = root.querySelector('.thanks-fx__halo');
  const ring = root.querySelector('.thanks-fx__ring');
  if (halo) {
    tl.fromTo(halo, { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.08, ease: 'power2.out' }, 0)
      .to(halo, { opacity: 0, scale: 1.05, duration: 1, ease: 'power2.out' }, 0.08);
  }
  if (ring) {
    tl.fromTo(ring, { opacity: 1, scale: 0.95 }, { opacity: 0, scale: reduce ? 1.2 : 2, duration: 0.6, ease: 'power2.out' }, 0);
  }
  const stars = gsap.utils.toArray<Element>(root.querySelectorAll('.thanks-fx__star'));
  const starCount = reduce ? 8 : stars.length;
  stars.forEach((star, index) => {
    if (index >= starCount) return;
    // カードの ふち(長方形の へり)から 外へ
    const angle = (index / starCount) * Math.PI * 2 + gsap.utils.random(-0.15, 0.15);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const edge = Math.min(rx / Math.max(Math.abs(cos), 1e-3), ry / Math.max(Math.abs(sin), 1e-3));
    const travel = reduce ? 40 : gsap.utils.random(120, 280);
    tl.fromTo(
      star,
      { x: cos * edge * 0.97, y: sin * edge * 0.97, scale: 0.3, opacity: 1, rotation: 0 },
      {
        x: cos * (edge + travel),
        y: sin * (edge + travel) + (reduce ? 0 : 60),
        scale: gsap.utils.random(0.7, 1.3),
        rotation: gsap.utils.random(-180, 180),
        duration: gsap.utils.random(0.8, 1.05),
        ease: 'power3.out',
      },
      0.03,
    ).to(star, { opacity: 0, duration: 0.35, ease: 'power1.in' }, '>-0.35');
  });
  const confetti = gsap.utils.toArray<Element>(root.querySelectorAll('.thanks-fx__confetti'));
  const confettiCount = reduce ? 8 : confetti.length;
  confetti.forEach((piece, index) => {
    if (index >= confettiCount) return;
    // 半分は 左上、半分は 右上から 内がわへ
    const left = index % 2 === 0;
    const duration = gsap.utils.random(1.5, 2);
    const startX = left ? gsap.utils.random(-40, 120) : gsap.utils.random(1800, 1960);
    const drift = gsap.utils.random(220, 620);
    tl.fromTo(
      piece,
      { x: startX, y: gsap.utils.random(-60, -20), opacity: 1, rotation: 0 },
      {
        x: left ? startX + drift : startX - drift,
        y: gsap.utils.random(380, 820),
        rotation: gsap.utils.random(-540, 540),
        rotationX: reduce ? 0 : gsap.utils.random(360, 900),
        duration,
        ease: 'power1.in',
      },
      0.03 + gsap.utils.random(0, 0.25),
    ).to(piece, { opacity: 0, duration: 0.4 }, '>-0.4');
  });
  return tl;
}
