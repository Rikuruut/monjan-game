import { useRef, type RefObject } from 'react';
import { impactFeedback, TIERS } from '../fx/feedback';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { cancelHitStop, hitStop } from '../fx/hitStop';
import { createShaker, type Shaker } from '../fx/shake';
import { SPECIAL_CUTIN_SLAM_MS } from '../timings';
import type { AttackStyle } from '../types';
import type { CardBattleApi } from './useCardBattle';

// 攻撃の型ごとの 当たった側の のけぞり方(2026年12月12日。design/attack-style.md)。
// push = 横に押される強さの倍率・lift = 上下に動く px(- は上)・squash = 当たった瞬間の [scaleX, scaleY]・
// spin = 回る強さの倍率・shake = 画面の揺れの倍率・stop = ヒットストップの倍率
interface Reaction {
  push: number;
  lift: number;
  squash: readonly [number, number];
  spin: number;
  shake: number;
  stop: number;
}
const DEFAULT_REACTION: Reaction = { push: 1, lift: 0, squash: [0.86, 1.1], spin: 1, shake: 1, stop: 1 };
const STYLE_REACTIONS: Record<AttackStyle, Reaction> = {
  bite: { push: 0.6, lift: 0, squash: [1.12, 0.72], spin: 0.6, shake: 1.2, stop: 1.5 },      // 上下から はさまれて つぶれる
  slash: { push: 0.8, lift: 0, squash: [0.9, 1.05], spin: 1.8, shake: 1, stop: 1 },          // 斜めに 切られて 大きく ゆれる
  punch: { push: 1.4, lift: 0, squash: [0.78, 1.14], spin: 1, shake: 1.2, stop: 1.5 },       // まっすぐ 押しこまれる
  thrust: { push: 1.8, lift: 0, squash: [0.82, 1.06], spin: 0.4, shake: 0.9, stop: 1.2 },    // 1点を 突かれて 鋭く 下がる
  sweep: { push: 2, lift: 0, squash: [0.9, 1.05], spin: 2.4, shake: 1.2, stop: 1 },          // 横に はらわれて 回る
  headbutt: { push: 0.9, lift: -60, squash: [0.9, 1.15], spin: 1, shake: 1.2, stop: 1.3 },   // 下から 突き上げられる
  dive: { push: 0.4, lift: 40, squash: [1.18, 0.7], spin: 0.5, shake: 1.5, stop: 1.6 },      // 上から つぶされる
  tackle: { push: 2.2, lift: 0, squash: [0.75, 1.12], spin: 1.2, shake: 1.4, stop: 1.5 },    // 体ごと ぶつかって 大きく 飛ばされる
};

// カードバトルの手ざわり(game-feel + GSAP)。見た目だけを動かし、進行のタイミングには さわらない。
// - 命中:ヒットストップ → 揺れ(trauma。ダメージが大きいほど強い)・少し寄る・当たったカードが のけぞる・
//   ダメージの数字が はずむ・HP の数字と バーが ゆれる。強さは fx/feedback.ts の段(medium / large)
// - 必殺技のカットイン:たたきつける瞬間に 大きく揺れる
// - 相手が カードを ふせる:相手の手札から 弧をえがいて飛んできて、つぶれて着地(small の揺れ)
// - ターンの札:はずんで出る
// 動かす先は root の中から class で探す(どれも React が描いたあとの DOM。useGSAP の scope で root の中だけ)

export function useCardFx(
  rootRef: RefObject<HTMLElement | null>,
  battle: CardBattleApi,
  /** 立て札の横の ターンの札(変わったら はずませる) */
  turnSide: string | null,
) {
  const { view, damage, cpuStep, notice } = battle;
  const shakerRef = useRef<Shaker | null>(null);

  // 揺らすのは 左右のモンスターだけ(手札は 揺らさない:読んでいる字が ぶれないように)
  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    shakerRef.current = createShaker([...root.querySelectorAll('.battlefield')], { maxRotation: 0, maxX: 16, maxY: 10 });
    return () => {
      shakerRef.current?.stop();
      shakerRef.current = null;
      cancelHitStop();
    };
  }, { scope: rootRef });

  // ---- 命中 ----
  useGSAP(() => {
    const root = rootRef.current;
    if (view !== 'damage' || !damage || !root) return;
    const feedback = impactFeedback(damage);
    // 当たった側が押される向き(相手に当たったら右へ)
    const dir = damage.target === 'cpu' ? 1 : -1;
    const panel = root.querySelector(`.monster-panel--${damage.target}`);
    const reaction = (damage.style && STYLE_REACTIONS[damage.style]) || DEFAULT_REACTION;

    // 当たったカード:押されて、ばねで もどる(行きすぎて ゆれる)。当たった瞬間は 横につぶれる。
    // 攻撃の型があれば のけぞり方を 型ごとに変える(かみつき = 上下に はさまれる・ずつき = 上へ・きゅうこうか = 上から つぶれる など)
    const card = panel?.querySelector('.monster-card');
    if (card) {
      gsap.timeline()
        .fromTo(
          card,
          { x: 0, y: 0, scaleX: reaction.squash[0], scaleY: reaction.squash[1] },
          { x: dir * feedback.knockback * reaction.push, y: reaction.lift, duration: 0.09, ease: 'power2.out' },
        )
        .to(card, { x: 0, y: 0, scaleX: 1, scaleY: 1, duration: 0.6, ease: 'elastic.out(1, 0.35)' });
      gsap.fromTo(
        card,
        { rotation: 0 },
        { rotation: dir * (feedback.tier === 'large' ? 9 : 5) * reaction.spin, duration: 0.7, ease: 'fx.wiggle' },
      );
    }

    // ダメージの数字:下から はずんで出て、着地で つぶれて伸びる。重なっても見えるように 横に少し ばらす
    const burst = panel?.querySelector('.damage-burst');
    if (burst) {
      gsap.set(burst, { xPercent: -50 });
      gsap.timeline({ delay: 0.04 })
        .fromTo(
          burst,
          { opacity: 0, x: 0, y: 50, scale: 0.3, rotation: -dir * 10 },
          { opacity: 1, x: gsap.utils.random(-24, 24), y: -26, scale: 1.18, rotation: dir * 4, duration: 0.24, ease: 'back.out(2.6)' },
        )
        .to(burst, { scaleX: 1.22, scaleY: 0.82, duration: 0.06, ease: 'power1.out' })
        .to(burst, { scaleX: 1, scaleY: 1, y: -34, rotation: 0, duration: 0.45, ease: 'elastic.out(1, 0.45)' });
    }

    // HP:数字が 赤く ふくらんで、バーが ゆれる
    const hpNumber = panel?.querySelector('.cb-hp__number');
    if (hpNumber) gsap.fromTo(hpNumber, { scale: 1.5 }, { scale: 1, duration: 0.5, ease: 'back.out(3)', clearProps: 'scale' });
    const hpBar = panel?.querySelector('.cb-hp__bar');
    if (hpBar) gsap.fromTo(hpBar, { x: 0 }, { x: dir * 10, duration: 0.45, ease: 'fx.wiggle', clearProps: 'x' });

    // 画面を少し寄せて もどす(大きな当たりほど)
    const field = root.querySelector('.battlefield');
    if (field && !prefersReducedMotion() && feedback.zoom > 1) gsap.fromTo(field, { scale: feedback.zoom }, { scale: 1, duration: 0.45, ease: 'power3.out' });

    // 必殺技のとどめ(設計書8章):HP が0になったのを見せてから、相手が 回りながら 画面の外へ 吹き飛ぶ
    if (damage.finisher && panel) {
      gsap.timeline({ delay: 0.45 })
        .to(panel, { x: -dir * 30, rotation: -dir * 6, transformOrigin: '50% 50%', duration: 0.12, ease: 'power2.out' })
        .to(panel, { x: dir * 1500, y: -420, rotation: dir * 720, scale: 0.4, duration: 0.9, ease: 'power2.in' });
    }

    shakerRef.current?.add(Math.min(1, feedback.trauma * reaction.shake));
    // さいごに 止める:ここまでで作った動きは 当たった瞬間の形のまま 止まって、少しして一気に動き出す
    // (重い型は 少し長く止める。上限は large の いちばん長い止め)
    hitStop(root, Math.min(TIERS.large.hitStop[1], feedback.hitStop * (feedback.tier === 'large' ? reaction.stop : 1)));
  }, { scope: rootRef, dependencies: [view, damage] });

  // ---- やり直し(相手のターンから):吹き飛ばした・のけぞった モンスターを もとの位置へ ----
  useGSAP(() => {
    if (view !== 'cpu-turn') return;
    const panels = rootRef.current?.querySelectorAll('.battlefield .monster-panel');
    // transformOrigin も消す:とどめで付けた '50% 50%' が残ると、cardbattle.css の scale: 0.8 が
    // 上端ではなく中心を基準に縮み、相手のカードが下にずれる(clearProps: 'transform' だけでは 消えない)
    if (panels?.length) gsap.set(panels, { clearProps: 'transform,transformOrigin' });
  }, { scope: rootRef, dependencies: [view] });

  // ---- 必殺技のカットイン:たたきつける瞬間に 大きく揺らす ----
  useGSAP(() => {
    if (view !== 'finisher') return;
    gsap.delayedCall(SPECIAL_CUTIN_SLAM_MS / 1000, () => shakerRef.current?.add(TIERS.large.trauma[0]));
  }, { scope: rootRef, dependencies: [view] });

  // ---- 相手が カードを ふせる:相手の手札から 弧をえがいて飛んできて、つぶれて着地 ----
  useGSAP(() => {
    const root = rootRef.current;
    if (view !== 'cpu-turn' || cpuStep !== 'place' || !root) return;
    const fly = root.querySelector<HTMLElement>('.cb-field__fly--cpu');
    const from = root.querySelector('.cb-cpu-hand__cards');
    if (!fly || !from) return;
    // 画面は 舞台ごと縮めて映しているので、見た目の px を 要素の px に直す
    const box = fly.getBoundingClientRect();
    const scale = fly.offsetWidth > 0 && box.width > 0 ? box.width / fly.offsetWidth : 1;
    const start = from.getBoundingClientRect();
    const dx = (start.left + start.width / 2 - (box.left + box.width / 2)) / scale;
    const dy = (start.top + start.height / 2 - (box.top + box.height / 2)) / scale;
    gsap.timeline()
      .fromTo(
        fly,
        { x: dx, y: dy, rotation: -220, scale: 0.55, opacity: 0 },
        {
          keyframes: [
            { x: dx * 0.45, y: dy - 90, rotation: -100, scale: 0.85, opacity: 1, duration: 0.28, ease: 'power1.out' },
            { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.26, ease: 'power2.in' },
          ],
        },
      )
      .to(fly, { scaleX: 1.14, scaleY: 0.84, duration: 0.06, ease: 'power1.out' })
      .call(() => shakerRef.current?.add(TIERS.small.trauma[1]))
      .to(fly, { scaleX: 1, scaleY: 1, duration: 0.4, ease: 'elastic.out(1, 0.4)' });
  }, { scope: rootRef, dependencies: [view, cpuStep] });

  // ---- 自分が カードを出す:飛ぶ動きは 手札(HandRow)。着地(約 0.55 秒)で 小さく揺らす ----
  useGSAP(() => {
    if (view !== 'place') return;
    gsap.delayedCall(0.56, () => shakerRef.current?.add(TIERS.small.trauma[1]));
  }, { scope: rootRef, dependencies: [view] });

  // ---- スキル・相手のスキル(notice) ----
  // 回復:回復した側のカードが ふわっと ふくらんで もどる(うれしいことは 揺らさない)
  // 封じ手:鎖が 上から たたきつけられて、少し揺れる
  // 合成は 手札(HandRow)が ポンと出す
  useGSAP(() => {
    const root = rootRef.current;
    if (view !== 'notice' || !notice || !root) return;
    if (notice.type === 'heal' || notice.type === 'cpu-heal') {
      const card = root.querySelector(`.monster-panel--${notice.type === 'heal' ? 'player' : 'cpu'} .monster-card`);
      if (card) {
        gsap.timeline()
          .to(card, { scale: 1.07, y: -10, duration: 0.35, ease: 'power2.out' })
          .to(card, { scale: 1, y: 0, duration: 0.9, ease: 'elastic.out(1, 0.35)' });
      }
    } else if (notice.type === 'seal') {
      const chain = root.querySelector('.cb-chain');
      if (chain) {
        gsap.timeline()
          .fromTo(chain, { scale: 3, y: -60, rotation: -40, opacity: 0 }, { scale: 1, y: 0, rotation: 0, opacity: 1, duration: 0.3, ease: 'power3.in' })
          .call(() => shakerRef.current?.add(TIERS.small.trauma[1]))
          .to(chain, { scaleX: 1.25, scaleY: 0.8, duration: 0.05 })
          .to(chain, { scaleX: 1, scaleY: 1, duration: 0.4, ease: 'elastic.out(1, 0.4)' });
      }
    }
  }, { scope: rootRef, dependencies: [view, notice] });

  // ---- ターンの札:はずんで出る ----
  useGSAP(() => {
    const chip = rootRef.current?.querySelector('.cb-turn-chip');
    if (!chip) return;
    gsap.fromTo(chip, { scale: 0.3, rotation: -12, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.5, ease: 'back.out(3)' });
  }, { scope: rootRef, dependencies: [turnSide] });
}
