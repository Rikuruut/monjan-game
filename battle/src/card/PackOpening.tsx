import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createParticleFire, stopParticleFire, type ParticleFire } from '../attackParticles';
import { TITLE_LOGO_PATH } from '../components/Scenery';
import { cx } from '../cx';
import { gsap, useGSAP } from '../fx/gsap';
import { mergeablePairs, type Card } from '../game/cards';
import { CARD_PACK_TEAR_MS, CARD_PACK_TUG_MS } from '../timings';
import { createShaker } from '../fx/shake';
import { hitStop } from '../fx/hitStop';
import { CardView } from './CardView';
import type { CardBattleApi } from './useCardBattle';
import { isRareCard, isStar3 } from './usePackOpening';
import { star3Burst } from './star3Fx';
import { PadText } from '../components/PadMark';

// パック選び・開封の画面(設計書4-1・7章・8章。見た目は cardbattle.css の .cb-pack-stage)。
// えらぶ(パックが並び、えらんだパックが浮いて ゆれる)→ あける(ほかのパックが消え、えらんだパックが まんなかで ぶるぶる →
// 左の切りこみから 右へ ビリッと さけて 切れはしが飛び、粒が はじけ、裏向きのカードが 口から せり上がる)→ めくる(横に広がって 左から1枚ずつ)→ バトル スタートを待つ。
// 外装は 看板モンスターの絵 + ロゴを 紙・アルミの袋に見せる(PackFace)。ラウンドの色(ふつう・銀・金)は 上下の圧着の帯の色で出す(絵は同じ)。
// 進む時間は usePackOpening のタイマーが決める。ここは 見た目だけ(GSAP)

// ラウンドごとの パックの色(設計書5-2:1体目 ふつう・2体目 銀・3体目 金)
const TIERS = ['normal', 'silver', 'gold'] as const;

// めくったカードの 横の間隔(px。.cb-pack-card の幅 + すきま)
const CARD_GAP = 236;
// えらぶあいだの パックの縮み(cardbattle.css の .cb-pack の zoom と同じ。上3・下2 の2段が 画面に入る大きさ)
const PACK_ZOOM = 0.72;

// 外装:看板モンスター3体の絵(public/assets/packs/pack-mascot.webp。cardbattle.css の .cb-pack の背景)の上に、
// タイトルロゴ(下)を重ねる(上の「5まい いり」の帯は 2026年12月16日に 外した。看板モンスターに かぶるため)。
// 絵は ボスの看板モンスター3体(ライオン×車・イルカ×かさ・ティラノ×はさみ。public/monsters/boss_*.png)を画像生成に渡して描かせた
// (2026年12月8日。generator/tools/make_pack_cover.py。前の 見本3体の絵は generator/archive/20261208_before_pack_cover/)
// ゴッドパック(仮)は 帯の字が「ゴッドパック」になり、ホロの光が流れて、きらめき(✦)が またたく
const SPARKLES = [
  { x: 14, y: 22, s: 1.1, d: 0 },
  { x: 82, y: 30, s: 0.8, d: 0.5 },
  { x: 24, y: 58, s: 0.7, d: 1.1 },
  { x: 78, y: 64, s: 1.2, d: 0.8 },
  { x: 50, y: 40, s: 0.9, d: 1.5 },
  { x: 10, y: 78, s: 0.8, d: 1.9 },
  // パックの外に はみ出す 大きめの きらめき(パック選びで 目立つように)
  { x: -12, y: 12, s: 1.4, d: 0.3 },
  { x: 112, y: 46, s: 1.6, d: 1.2 },
  { x: -10, y: 70, s: 1.2, d: 1.7 },
  { x: 108, y: 92, s: 1.3, d: 0.7 },
  { x: 60, y: -6, s: 1.2, d: 2.0 },
];

// ---- 破れる線(左の切りこみから 右へ さける。2026年12月11日。依頼者と決めた) ----
// パックの中の座標(px。260×400。zoom の前)。上のシール(TEAR_SEAL)の すぐ下を ギザギザに通る
const PACK_W = 260;
const PACK_H = 400;
const TEAR_Y = 52;

// パックごとに 決まった ギザギザ(番号を種にした 小さな乱数。描きなおしても 同じ形)
export function tearLine(seed: number): Array<[number, number]> {
  let value = (seed + 1) * 9301 + 49297;
  const random = () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
  const points: Array<[number, number]> = [];
  const steps = 16;
  for (let at = 0; at <= steps; at += 1) {
    const x = (PACK_W / steps) * at + (at > 0 && at < steps ? (random() - 0.5) * 8 : 0);
    // 紙の繊維で 上下に ふれる(右へ行くほど 少し下がる。手で裂いた感じ)
    const y = TEAR_Y + (random() - 0.5) * 10 + (at % 2 ? 2.5 : -2.5) + at * 0.25;
    points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  }
  return points;
}

const px = ([x, y]: [number, number]) => `${x}px ${y}px`;
// 線より上(ちぎれる 切れはし)
const stripClip = (line: Array<[number, number]>) =>
  `polygon(-20px -20px, ${PACK_W + 20}px -20px, ${[...line].reverse().map(px).join(', ')})`;
// 線より下(のこる 本体)
const bodyClip = (line: Array<[number, number]>) =>
  `polygon(${line.map(px).join(', ')}, ${PACK_W + 20}px ${PACK_H + 20}px, -20px ${PACK_H + 20}px)`;

// 切り口:暗い すきま(袋の中)+ 白い ふち(アルミの裏・紙の繊維)。左から 描いて「さける」を見せる
function TearEdge({ line }: { line: Array<[number, number]> }) {
  const points = line.map(([x, y]) => `${x},${y}`).join(' ');
  return (
    <svg className="cb-pack__edge" viewBox={`0 0 ${PACK_W} ${PACK_H}`} aria-hidden="true">
      <polyline className="cb-pack__edge-gap" points={points} pathLength={1} />
      <polyline className="cb-pack__edge-fiber" points={points} pathLength={1} />
    </svg>
  );
}

// 袋の地:看板の絵 + 上下の圧着(ギザギザ)+ ふくらみ(::before)+ アルミの照り・しわ(::after)。本体と 切れはしで 同じものを使う
function PackSkin({ className, children, style }: { className: string; children?: ReactNode; style?: CSSProperties }) {
  return (
    <div className={cx('cb-pack__skin', className)} style={style}>
      <span className="cb-pack__seal cb-pack__seal--top" aria-hidden="true" />
      <span className="cb-pack__seal cb-pack__seal--bottom" aria-hidden="true" />
      {children}
    </div>
  );
}

function PackFace({ index, god }: { index: number; god: boolean }) {
  const line = tearLine(index);
  return (
    <>
      <PackSkin className="cb-pack__body">
        {/* ふつうのパックの「5まい いり」は 看板モンスターに かぶるので 外した(2026年12月16日。依頼者と決めた)。ゴッドパックの 帯だけ 残す */}
        {god && <span className="cb-pack__count" aria-hidden="true">ゴッドパック</span>}
        {god && <span className="cb-pack__holo" aria-hidden="true" />}
        <img className="cb-pack__logo" src={TITLE_LOGO_PATH} alt="" aria-hidden="true" draggable={false} />
        {/* 光の すじ(ホイルの照り返し) */}
        <span className="cb-pack__shine" aria-hidden="true" style={{ '--i': index } as CSSProperties} />
        <TearEdge line={line} />
      </PackSkin>
      {/* ちぎれる 切れはし(破れるまでは 見せない。本体と 同じ絵なので 重ねても 分からない) */}
      <PackSkin className="cb-pack__strip" style={{ clipPath: stripClip(line) }}>
        <TearEdge line={line} />
      </PackSkin>
      {/* 左の切りこみ と うすい ミシン目(ここから あける しるし) */}
      <span className="cb-pack__notch" aria-hidden="true" style={{ top: `${line[0][1] - 6}px` }} />
      <span className="cb-pack__perf" aria-hidden="true" style={{ top: `${TEAR_Y}px` }} />
      {god && SPARKLES.map((spark, at) => (
        <span
          key={at}
          className="cb-pack__sparkle"
          aria-hidden="true"
          style={{ left: `${spark.x}%`, top: `${spark.y}%`, '--s': spark.s, '--d': `${spark.d}s` } as CSSProperties}
        >✦</span>
      ))}
    </>
  );
}

export function PackOpening({ battle }: { battle: CardBattleApi }) {
  const { state, packStep, packCursor, packCards, flipped, godPackIndex, godLook, godOpened } = battle;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fireRef = useRef<ParticleFire | null>(null);
  const choices = state.config.packChoices;
  const tier = TIERS[Math.min(TIERS.length, state.round) - 1] ?? 'normal';
  const paired = new Set(mergeablePairs(packCards).flat().map((card) => card.id));

  useEffect(() => {
    if (canvasRef.current) fireRef.current = createParticleFire(canvasRef.current);
    return () => {
      stopParticleFire(fireRef.current);
      fireRef.current = null;
    };
  }, []);

  // ---- えらぶ:えらんだパックが 浮いて ゆらゆら、ほかは 少し小さく ----
  useGSAP(() => {
    if (packStep !== 'choose') return;
    const packs = gsap.utils.toArray<HTMLElement>('.cb-pack');
    packs.forEach((pack, index) => {
      gsap.killTweensOf(pack);
      if (index === packCursor) {
        gsap.to(pack, { y: -40, scale: 1.08, rotation: 0, duration: 0.3, ease: 'back.out(2.2)' });
        gsap.to(pack, { rotation: 2.5, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 0.3 });
      } else {
        gsap.to(pack, { y: 0, scale: 0.92, rotation: 0, duration: 0.3, ease: 'power2.out' });
      }
    });
  }, { scope: rootRef, dependencies: [packStep, packCursor] });

  // ---- あける(約3.6秒):ほかのパックが落ちる → まんなかへ → ぶるぶる → グッ・ググッ・ビリッ(粒・光・揺れ)→ カードが せり上がる → 袋が落ちる ----
  useGSAP(() => {
    if (packStep !== 'opening') return;
    const packs = gsap.utils.toArray<HTMLElement>('.cb-pack');
    const chosen = packs[packCursor];
    if (!chosen) return;
    const others = packs.filter((pack) => pack !== chosen);
    // 段(上3・下2)の まんなかへ 寄せる量:見た目の px を測り、舞台の縮みと パックの zoom で わって パックの px に直す
    const row = chosen.parentElement;
    let toCenter = { x: 0, y: 0 };
    if (row) {
      const rowBox = row.getBoundingClientRect();
      const box = chosen.getBoundingClientRect();
      const stage = row.offsetWidth > 0 && rowBox.width > 0 ? rowBox.width / row.offsetWidth : 1;
      toCenter = {
        x: (rowBox.left + rowBox.width / 2 - (box.left + box.width / 2)) / stage / PACK_ZOOM,
        y: (rowBox.top + rowBox.height / 2 - (box.top + box.height / 2)) / stage / PACK_ZOOM,
      };
    }
    const tear = CARD_PACK_TEAR_MS / 1000;
    const [tug1, tug2] = CARD_PACK_TUG_MS.map((ms) => ms / 1000);
    gsap.killTweensOf(packs);
    const tl = gsap.timeline();
    // 段(row)ごと 揺らす(パック自身の x・y は 寄せる動きに使っているので)。引っぱるたびに 少し、ビリッで 大きく
    const shaker = row ? createShaker([row], { maxX: 22, maxY: 14, maxRotation: 1.4, decay: 1.8 }) : null;
    const body = chosen.querySelector('.cb-pack__body');
    const strip = chosen.querySelector('.cb-pack__strip');
    const marks = chosen.querySelectorAll('.cb-pack__notch, .cb-pack__perf');
    const edges = chosen.querySelectorAll('.cb-pack__edge polyline');
    // 切り口の くず(銀・白の 小さな四角)を 破れる線の 左から frac(0〜1)の所に 散らす
    const scraps = (frac: number, count: number, velocity: number) => {
      const canvas = canvasRef.current;
      if (!body || !canvas) return;
      const area = canvas.getBoundingClientRect();
      const box = body.getBoundingClientRect();
      if (area.width <= 0 || area.height <= 0) return;
      void fireRef.current?.({
        particleCount: count,
        angle: 80,
        spread: 60,
        startVelocity: velocity,
        gravity: 1.4,
        origin: {
          x: (box.left + box.width * frac - area.left) / area.width,
          y: (box.top + box.height * (TEAR_Y / PACK_H) - area.top) / area.height,
        },
        colors: ['#ffffff', '#e8eef7', '#c9d3e0', '#9fb0c4'],
        shapes: ['square'],
        scalar: 0.6,
        ticks: 90,
      });
    };
    // 引っぱった反動:袋が 下へ ぐっと 引かれて 少し傾き、もどる
    const jolt = (at: number, strength: number) => {
      tl.to(chosen, { y: `+=${10 * strength}`, rotation: -3 * strength, duration: 0.07, ease: 'power2.out' }, at)
        .to(chosen, { y: `-=${10 * strength}`, rotation: 0, duration: 0.22, ease: 'back.out(3)' }, at + 0.07)
        .call(() => shaker?.add(0.28 * strength), undefined, at);
    };

    // ため:まんなかへ来てから 1回目の 引っぱり(tug1)までを 3回の ぶるぶる(だんだん強く)+ ぎゅっと つぶれる で埋める
    const chargeStart = 0.65;
    const shake = Math.max(0.15, (tug1 - chargeStart - 0.2) / 3);
    tl.to(others, { y: 520, rotation: (index) => (index % 2 ? 18 : -18), opacity: 0, duration: 0.5, ease: 'power2.in' }, 0)
      .to(chosen, { x: toCenter.x, y: toCenter.y - 10, scale: 1.7, rotation: 0, duration: 0.55, ease: 'power3.out' }, 0.05)
      .to(chosen, { rotation: 3, duration: shake, ease: 'fx.wiggleBig' }, chargeStart)
      .to(chosen, { rotation: 5, duration: shake, ease: 'fx.wiggleBig' }, chargeStart + shake)
      .to(chosen, { rotation: 8, duration: shake, ease: 'fx.wiggleBig' }, chargeStart + shake * 2)
      .to(chosen, { scaleX: 1.8, scaleY: 1.6, duration: 0.2, ease: 'power1.in' }, tug1 - 0.2);

    // 破る(2026年12月13日に 強くした):グッ(左が 少し さける)→ ググッ(まんなかを こえて じりじり)→ ビリッ!(ちぎれて 飛ぶ)。
    // 本体を 線の下で切り、上の切れはしを 出す。切れはしは 右はしを支点に 左から持ち上がり(さけていく)、
    // 右はしまで さけたら ちぎれて 回りながら飛ぶ。切り口の白い ふちは さけた所まで 左から右へ 描く(本体・切れはしの 両方)
    if (body && strip) {
      tl.set(body, { clipPath: bodyClip(tearLine(packCursor)) }, tug1)
        .set(strip, { visibility: 'visible', transformOrigin: `100% ${TEAR_Y}px` }, tug1)
        .set(marks, { opacity: 0 }, tug1)
        // 外の光・ゴッドパックの輪は 袋の四角の形なので、口より上が 空になったら 消す(cardbattle.css の [data-torn])
        .call(() => { chosen.dataset.torn = '1'; }, undefined, tug1)
        // 1回目:左の 3割ほどが 一気に さける
        .fromTo(edges, { strokeDashoffset: 1 }, { strokeDashoffset: 0.62, duration: 0.14, ease: 'power3.out' }, tug1)
        .to(strip, { rotation: -7, y: -5, duration: 0.14, ease: 'power3.out' }, tug1)
        // 引っぱられて ふるえる(まだ ちぎれない)
        .to(strip, { rotation: -9, duration: tug2 - tug1 - 0.14, ease: 'fx.wiggleBig' }, tug1 + 0.14)
        // 2回目:のこりを じりじり 右はしまで(だんだん速く)
        .to(edges, { strokeDashoffset: 0, duration: tear - tug2, ease: 'power2.in' }, tug2)
        .to(strip, { rotation: -15, y: -11, duration: tear - tug2, ease: 'power2.in' }, tug2)
        // ビリッ!:大きく はね上がって、回りながら 遠くへ 飛ぶ
        .to(strip, { rotation: -34, y: -30, duration: 0.14, ease: 'power2.out' }, tear)
        .to(strip, { x: 400, y: -360, rotation: 110, opacity: 0, duration: 0.85, ease: 'power2.out' }, tear + 0.14);
    }
    jolt(tug1, 1);
    tl.call(() => scraps(0.22, 10, 16), undefined, tug1)
      .call(() => scraps(0.5, 8, 14), undefined, tug2)
      .call(() => scraps(0.72, 8, 16), undefined, tug2 + (tear - tug2) * 0.55);
    jolt(tug2, 1.3);

    // ビリッ!:一瞬 止めて(ヒットストップ)、袋が 反動で はずみ、画面が 大きく 揺れる。
    // うしろに 光の筋と フラッシュ。切り口の 右はしから 銀・白の くずが たくさん 散る
    tl.call(() => {
      hitStop(rootRef.current, 0.1);
      shaker?.add(0.75);
    }, undefined, tear)
      .to(chosen, { scaleX: 1.7, scaleY: 1.7, duration: 0.35, ease: 'elastic.out(1, 0.35)' }, tear)
      .call(() => {
        void fireRef.current?.({
          particleCount: 44,
          angle: 70,
          spread: 80,
          startVelocity: 32,
          gravity: 1.3,
          origin: { x: 0.5, y: 0.36 },
          colors: ['#ffffff', '#e8eef7', '#c9d3e0', '#9fb0c4'],
          shapes: ['square'],
          scalar: 0.6,
          ticks: 100,
        });
        scraps(0.96, 16, 24);
      }, undefined, tear)
      .fromTo('.cb-pack-stage__rays', { opacity: 0, scale: 0.4, rotation: 0 }, { opacity: 1, scale: 1, rotation: 25, duration: 0.6, ease: 'power2.out' }, tear)
      // フラッシュは ビリッの 一瞬だけ。immediateRender: false が ないと、fromTo が はじめの opacity を すぐ当てて、
      // 開けはじめから 破れるまで 白い光が 出っぱなしになり パックが 見づらかった(2026年12月16日に 直した。強さも 1 → 0.6)
      .fromTo('.cb-pack-stage__flash', { opacity: 0.6 }, { opacity: 0, duration: 0.45, ease: 'power2.out', immediateRender: false }, tear)
      .call(() => {
        void fireRef.current?.({
          particleCount: godOpened ? 140 : 70,
          spread: godOpened ? 160 : 120,
          startVelocity: 42,
          origin: { x: 0.5, y: 0.3 },
          colors: godOpened
            ? (godLook === 'gold' ? ['#ffd23f', '#fff6c8', '#ffb000', '#ffffff'] : ['#ff5a5a', '#ffb02e', '#ffe94a', '#5ee36a', '#4ac8ff', '#8a6bff', '#ff7ad9'])
            : tier === 'gold' ? ['#ffd23f', '#fff6c8', '#ff9d2e'] : tier === 'silver' ? ['#e8f0ff', '#ffffff', '#9fb4d8'] : ['#ffe27a', '#ffffff', '#7fe08a'],
          scalar: 1.1,
          ticks: 120,
        });
      }, undefined, tear)
      // 裏向きのカードが 口から せり上がり、袋は 下へ落ちる
      // (束は 本体の うしろ。口より上に出た分だけ 見える)
      .fromTo('.cb-pack-stack', { y: 120, opacity: 0 }, { y: -170, opacity: 1, duration: 0.85, ease: 'back.out(1.4)' }, tear + 0.2)
      .to(chosen, { y: toCenter.y + 800, opacity: 0, duration: 0.6, ease: 'power2.in' }, tear + 0.7);
    return () => shaker?.stop();
  }, { scope: rootRef, dependencies: [packStep] });

  // ---- めくる:5枚が まんなかの束から 横一列に広がる ----
  useGSAP(() => {
    if (packStep !== 'reveal') return;
    const cards = gsap.utils.toArray<HTMLElement>('.cb-pack-card');
    const center = (cards.length - 1) / 2;
    gsap.fromTo(
      cards,
      { x: (index) => (center - index) * CARD_GAP, y: -70, rotation: (index) => (index - center) * 4, scale: 0.9 },
      { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.75, ease: 'power3.out', stagger: 0.06 },
    );
    gsap.to('.cb-pack-stage__rays', { opacity: 0.45, duration: 0.6 });
  }, { scope: rootRef, dependencies: [packStep] });

  // 1枚めくるたびに:くるっと回って表になり、ポンと はずむ(レアは 大きく はずんで 光が はじける)
  useGSAP(() => {
    if (flipped < 1) return;
    const card = rootRef.current?.querySelectorAll('.cb-pack-card')[flipped - 1];
    const face = card?.querySelector('.cb-pack-card__face');
    if (!card || !face) return;
    const rare = card.classList.contains('cb-pack-card--rare');
    // ★3 は いちばん強く:大きく はずんで 赤金の光の輪・放射・「★3 だ！」・粒(star3Fx.ts。2026年12月11日)
    const star3 = card.classList.contains('cb-pack-card--star3');
    gsap.fromTo(face, { rotationY: 90 }, { rotationY: 0, duration: 0.32, ease: 'power2.out' });
    gsap.fromTo(
      card,
      { scale: star3 ? 1.45 : rare ? 1.32 : 1.15, y: star3 ? -44 : rare ? -30 : -14 },
      { scale: 1, y: 0, duration: star3 ? 0.95 : rare ? 0.8 : 0.55, ease: 'elastic.out(1, 0.45)' },
    );
    const burst = card.querySelector('.cb-pack-card__burst');
    if (burst) gsap.fromTo(burst, { scale: 0.3, opacity: 1 }, { scale: 2.2, opacity: 0, duration: 0.7, ease: 'power2.out' });
    if (star3 && card instanceof HTMLElement) star3Burst(card, { fire: fireRef.current, canvas: canvasRef.current });
  }, { scope: rootRef, dependencies: [flipped] });

  const title = packStep === 'choose'
    ? 'パックを えらぼう！'
    : godOpened
      ? 'ゴッドパック だ！！'
      : packStep === 'opening' ? 'あけるよ…！' : 'なにが でたかな？';
  const guide = packStep === 'choose' ? '◀ ▶ で えらんで ● で あける！' : packStep === 'ready' ? '● で バトル スタート！' : null;

  return (
    <div ref={rootRef} className={cx('cb-pack-stage', `cb-pack-stage--${packStep}`, `cb-pack-tier-${tier}`, godOpened && `cb-pack-stage--god cb-pack-stage--god-${godLook}`)} role="region" aria-label="パック えらび">
      <span className="cb-pack-stage__veil" aria-hidden="true" />
      <span className="cb-pack-stage__rays" aria-hidden="true" />
      <div className="cb-pack-stage__head">
        <span className="cb-pack-stage__round">ラウンド {state.round}</span>
        {/* key で出しなおして、段が変わるたびに はねて出る */}
        <strong key={title} className="cb-pack-stage__title" role="status">{title}</strong>
      </div>

      {(packStep === 'choose' || packStep === 'opening') && (
        <div className="cb-pack-row">
          {Array.from({ length: choices }, (_, index) => (
            <div
              key={index}
              className={cx('cb-pack', index === packCursor && 'cb-pack--selected', index === godPackIndex && `cb-pack--god cb-pack--god-${godLook}`)}
              data-testid={`pack-${index}`}
              aria-current={index === packCursor ? 'true' : undefined}
              aria-label={index === godPackIndex ? `ゴッドパック(パック ${index + 1})` : `パック ${index + 1}`}
              role="img"
            >
              <PackFace index={index} god={index === godPackIndex} />
            </div>
          ))}
          {/* 開けた口から せり上がる 裏向きのカードの束 */}
          {packStep === 'opening' && (
            <div className="cb-pack-stack" aria-hidden="true">
              {packCards.map((card, index) => (
                <div key={card.id} className="cb-pack-stack__card" style={{ '--i': index } as CSSProperties}>
                  <CardView card={card} back size="clash" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(packStep === 'reveal' || packStep === 'ready') && (
        <div className="cb-pack-cards" aria-label="パックの カード">
          {packCards.map((card: Card, index) => {
            const open = index < flipped;
            const rare = isRareCard(card);
            return (
              <div
                key={card.id}
                className={cx('cb-pack-card', rare && 'cb-pack-card--rare', isStar3(card) && 'cb-pack-card--star3', open && 'cb-pack-card--open')}
                data-testid={`pack-card-${index}`}
              >
                {/* めくると key が変わって、表のカードが くるっと出る */}
                <div className="cb-pack-card__face" key={open ? 'front' : 'back'}>
                  <CardView card={card} back={!open} size="clash" />
                </div>
                {open && rare && <span className="cb-pack-card__burst" aria-hidden="true" />}
                {/* めくり終わったら 合体できるペアに ✨ */}
                {packStep === 'ready' && paired.has(card.id) && <span className="cb-pair-tag cb-pack-card__pair" aria-label="がったい できる">✨</span>}
              </div>
            );
          })}
        </div>
      )}

      {/* 案内の1行(いま押すボタン)。えらぶあいだは のこり時間の バー(packAutoOpenMs で 自動で開く) */}
      {guide && (
        <div className="cb-pack-stage__guide">
          <p key={guide} className="cb-guide" role="status" data-testid="pack-guide"><PadText text={guide} /></p>
          {packStep === 'choose' && (
            <span className="cb-pack-stage__timer" aria-hidden="true">
              <i style={{ animationDuration: `${state.config.packAutoOpenMs}ms` }} />
            </span>
          )}
        </div>
      )}

      <span className="cb-pack-stage__flash" aria-hidden="true" />
      <canvas ref={canvasRef} className="particle-layer" width={1920} height={1080} aria-hidden="true" />
    </div>
  );
}
