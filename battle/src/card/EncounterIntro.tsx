import { useEffect, useRef } from 'react';
import { getAttributeTheme } from '../attributes';
import { TIERS } from '../fx/feedback';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { createShaker, type Shaker } from '../fx/shake';
import type { Monster } from '../types';
import type { EncounterStep } from './useCardBattle';

// エンカウント(バトル スタートのあと、最初の相手のターンの前。2026年11月19日 依頼者と決めた:ワイプ + 登場)。
// 段(step)は useCardBattle.ts のタイマーが進める。ここは 段ごとの見た目だけ(GSAP。動きの終わりを待って進めない)。
//   flash  :画面が白く2回光る(0.4秒で2回。WCAG 2.3.1 の 1秒3回以下。「動きを減らす」では うすい色だけ)
//   wipe   :斜めの黒い帯が 左右から閉じる(ふちに 金の光が走る)。うしろに 集中線
//   cpu    :相手が 黒い影で 上から ドスンと落ちる → 輪と粒 → 白く光って 色づく → 名前の札「○○ が あらわれた!」
//   player :自分が 左から すべりこむ(残像)→ 名前の札「いけっ! ○○!」
//   vs     :V と S が 左右から ぶつかって VS → 白く1回光る・衝撃の輪・粒・揺れ(large の弱いほう)
//   out    :帯が開いて、2体が 左右へ はける → バトルの画面
// 同じ日に「もうすこし ゆっくり・派手に」と言われて、時間を のばし(timings.ts)、集中線・後光・粒・名前の札・はける段を足した

/** 下の帯の ひとこと(相手の呼び方は ラウンドで:1 = 練習・3 = ボス) */
export function encounterCopy(step: EncounterStep, player: Monster, cpu: Monster, round: number): string | null {
  if (step === 'cpu') {
    const who = round === 1 ? 'れんしゅうの あいて' : round === 3 ? 'ボスの' : 'あいての';
    return `${who} ${cpu.name} が あらわれた！`;
  }
  if (step === 'player') return `いけっ！ ${player.name}！`;
  if (step === 'vs' || step === 'out') return 'バトル スタート！';
  return null;
}

// 粒の数(登場ごと・VS)
const SPARKS = 14;
const VS_SPARKS = 20;

// 粒を まんなかから 四方へ はじけさせる
function burst(sparks: Element[], distance: [number, number], duration: number) {
  sparks.forEach((spark) => {
    const angle = gsap.utils.random(0, Math.PI * 2);
    const far = gsap.utils.random(distance[0], distance[1]);
    gsap.fromTo(
      spark,
      { x: 0, y: 0, scale: gsap.utils.random(0.6, 1.4), rotation: 0, opacity: 1 },
      {
        x: Math.cos(angle) * far,
        y: Math.sin(angle) * far,
        rotation: gsap.utils.random(-180, 180),
        scale: 0,
        opacity: 0,
        duration: duration * gsap.utils.random(0.7, 1),
        ease: 'power3.out',
      },
    );
  });
}

function Fighter({ monster, side }: { monster: Monster; side: 'player' | 'cpu' }) {
  return (
    <div className={`cb-encounter__fighter cb-encounter__fighter--${side} cb-type-${getAttributeTheme(monster.attribute)}`}>
      <span className="cb-encounter__rays" />
      <span className="cb-encounter__ring" />
      <span className="cb-encounter__ring cb-encounter__ring--2" />
      <img className="cb-encounter__image" src={monster.image} alt="" draggable={false} />
      <span className="cb-encounter__sparks">
        {Array.from({ length: SPARKS }, (_, i) => <i key={i} className="cb-encounter__spark">✦</i>)}
      </span>
      <span className="cb-encounter__plate">
        <b>{monster.name}</b>
        {monster.attribute && <small>{monster.attribute}タイプ</small>}
      </span>
    </div>
  );
}

export function EncounterIntro({ player, cpu, step, round }: { player: Monster; cpu: Monster; step: EncounterStep; round: number }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const shakerRef = useRef<Shaker | null>(null);
  const reduced = prefersReducedMotion();

  useEffect(() => {
    const stage = rootRef.current?.querySelector('.cb-encounter__stage');
    if (stage) shakerRef.current = createShaker([stage], { maxX: 34, maxY: 22 });
    return () => {
      shakerRef.current?.stop();
      shakerRef.current = null;
    };
  }, []);
  const shake = (trauma: number) => {
    if (!reduced) shakerRef.current?.add(trauma);
  };

  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    const q = gsap.utils.selector(root);
    const flash = q('.cb-encounter__flash');

    if (step === 'flash') {
      if (reduced) {
        gsap.fromTo(flash, { opacity: 0.25 }, { opacity: 0, duration: 0.4 });
        return;
      }
      // 白く2回(0.4秒)
      gsap.timeline()
        .fromTo(flash, { opacity: 0 }, { opacity: 1, duration: 0.07, ease: 'none' })
        .to(flash, { opacity: 0, duration: 0.12, ease: 'power1.in' })
        .to(flash, { opacity: 0.9, duration: 0.07, ease: 'none' })
        .to(flash, { opacity: 0, duration: 0.14, ease: 'power1.in' });
      return;
    }

    if (step === 'wipe') {
      gsap.timeline()
        .to(q('.cb-encounter__dim'), { opacity: 1, duration: 0.3, ease: 'power1.out' }, 0)
        // 傾き(skewY)も ここで付ける(CSS の transform に書くと GSAP が読みちがえる)
        .fromTo(q('.cb-encounter__bar--top'), { x: 0, xPercent: -110, skewY: -6 }, { xPercent: 0, duration: 0.45, ease: 'power4.out' }, 0)
        .fromTo(q('.cb-encounter__bar--bottom'), { x: 0, xPercent: 110, skewY: -6 }, { xPercent: 0, duration: 0.45, ease: 'power4.out' }, 0)
        .call(() => shake(TIERS.small.trauma[1]), undefined, 0.3)
        // 帯のふちを 金の光が走る
        .fromTo(q('.cb-encounter__shine'), { xPercent: -100, opacity: 1 }, { xPercent: 100, duration: 0.7, ease: 'power2.inOut', stagger: 0.12 }, 0.35)
        // うしろの集中線が 回りはじめる(はけるまで ずっと)
        .fromTo(q('.cb-encounter__lines'), { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.6, ease: 'power2.out' }, 0.3);
      gsap.to(q('.cb-encounter__lines'), { rotation: 360, duration: 24, ease: 'none', repeat: -1 });
      return;
    }

    if (step === 'cpu') {
      const fighter = q('.cb-encounter__fighter--cpu');
      const image = q('.cb-encounter__fighter--cpu .cb-encounter__image');
      const rings = q('.cb-encounter__fighter--cpu .cb-encounter__ring');
      gsap.timeline()
        // 影のまま 上から ドスンと落ちる → つぶれて はずむ
        .fromTo(fighter, { opacity: 1, y: -620, scale: 1.25, rotation: 6 }, { y: 0, scale: 1, rotation: 0, duration: 0.38, ease: 'power4.in' }, 0)
        .to(fighter, { scaleX: 1.14, scaleY: 0.86, duration: 0.08, ease: 'power1.out' }, 0.38)
        .to(fighter, { scaleX: 1, scaleY: 1, duration: 0.55, ease: 'elastic.out(1, 0.35)' }, 0.46)
        .call(() => {
          shake(TIERS.medium.trauma[0]);
          burst(q('.cb-encounter__fighter--cpu .cb-encounter__spark'), [220, 420], 0.9);
        }, undefined, 0.38)
        .fromTo(rings, { scale: 0.3, opacity: 1 }, { scale: 2, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.18 }, 0.38)
        // 影 → 白く光って → 色づく
        .fromTo(image, { filter: 'brightness(0)' }, { filter: 'brightness(2.4)', duration: 0.25, ease: 'power1.in' }, 0.7)
        .to(image, { filter: 'brightness(1)', duration: 0.45, ease: 'power1.out' }, 0.95)
        // 後光が ひらいて 回る
        .fromTo(q('.cb-encounter__fighter--cpu .cb-encounter__rays'), { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.6)' }, 0.75)
        .fromTo(q('.cb-encounter__fighter--cpu .cb-encounter__plate'), { opacity: 0, y: 40, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)' }, 0.95);
      gsap.to(q('.cb-encounter__fighter--cpu .cb-encounter__rays'), { rotation: 360, duration: 10, ease: 'none', repeat: -1 });
      return;
    }

    if (step === 'player') {
      const fighter = q('.cb-encounter__fighter--player');
      gsap.timeline()
        // 残像を引きながら 左から すべりこむ(傾いて 止まる)
        .fromTo(fighter, { opacity: 1, x: -1100, skewX: -18, rotation: -6 }, { x: 0, skewX: 0, rotation: 0, duration: 0.5, ease: 'power4.out' }, 0)
        .fromTo(q('.cb-encounter__trail'), { opacity: 0.8, x: -900, scaleX: 1.6 }, { opacity: 0, x: 0, scaleX: 1, duration: 0.55, ease: 'power3.out' }, 0)
        .to(fighter, { scaleX: 0.88, scaleY: 1.12, duration: 0.08 }, 0.5)
        .to(fighter, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, 0.58)
        .call(() => {
          shake(TIERS.small.trauma[1]);
          burst(q('.cb-encounter__fighter--player .cb-encounter__spark'), [200, 380], 0.8);
        }, undefined, 0.5)
        .fromTo(q('.cb-encounter__fighter--player .cb-encounter__ring'), { scale: 0.3, opacity: 1 }, { scale: 1.9, opacity: 0, duration: 0.7, ease: 'power2.out', stagger: 0.15 }, 0.5)
        .fromTo(q('.cb-encounter__fighter--player .cb-encounter__rays'), { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.6)' }, 0.55)
        .fromTo(q('.cb-encounter__fighter--player .cb-encounter__plate'), { opacity: 0, y: 40, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)' }, 0.65);
      gsap.to(q('.cb-encounter__fighter--player .cb-encounter__rays'), { rotation: -360, duration: 10, ease: 'none', repeat: -1 });
      return;
    }

    if (step === 'vs') {
      const tl = gsap.timeline()
        // V と S が 左右から 飛んできて ぶつかる
        .set(q('.cb-encounter__vs'), { opacity: 1 }, 0)
        .fromTo(q('.cb-encounter__vs-v'), { x: -900, rotation: -30, scale: 2 }, { x: 0, rotation: 0, scale: 1, duration: 0.3, ease: 'power4.in' }, 0)
        .fromTo(q('.cb-encounter__vs-s'), { x: 900, rotation: 30, scale: 2 }, { x: 0, rotation: 0, scale: 1, duration: 0.3, ease: 'power4.in' }, 0)
        .fromTo(q('.cb-encounter__vs'), { scale: 1.5 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.35)' }, 0.3)
        .call(() => {
          shake(TIERS.large.trauma[0]);
          burst(q('.cb-encounter__vs-spark'), [300, 640], 1.1);
        }, undefined, 0.3)
        .fromTo(q('.cb-encounter__shock'), { scale: 0.2, opacity: 1 }, { scale: 3.2, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.12 }, 0.3)
        // 2体が VS に ぐっと 身を乗りだす
        .to(q('.cb-encounter__fighter--player'), { x: 50, rotation: 4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, 0.3)
        .to(q('.cb-encounter__fighter--cpu'), { x: -50, rotation: -4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, 0.3)
        // VS が 金色に ゆっくり 脈打つ
        .to(q('.cb-encounter__vs'), { scale: 1.08, duration: 0.35, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0.8);
      // ぶつかった瞬間に 白く1回(はじめの2回から 3秒以上 あいている)
      if (!reduced) tl.fromTo(flash, { opacity: 0.85 }, { opacity: 0, duration: 0.3, ease: 'power1.in' }, 0.3);
      return;
    }

    // out:帯が開いて、2体が 左右へ はける → バトルの画面
    gsap.timeline()
      .to(q('.cb-encounter__fighter--player'), { x: -1200, rotation: -10, duration: 0.4, ease: 'power3.in' }, 0)
      .to(q('.cb-encounter__fighter--cpu'), { x: 1200, rotation: 10, duration: 0.4, ease: 'power3.in' }, 0)
      .to(q('.cb-encounter__vs'), { scale: 2.6, opacity: 0, duration: 0.4, ease: 'power2.in' }, 0)
      .to(q('.cb-encounter__bar--top'), { yPercent: -120, duration: 0.45, ease: 'power3.in' }, 0.05)
      .to(q('.cb-encounter__bar--bottom'), { yPercent: 120, duration: 0.45, ease: 'power3.in' }, 0.05)
      .to(q('.cb-encounter__dim, .cb-encounter__lines, .cb-encounter__copy-area'), { opacity: 0, duration: 0.4, ease: 'power1.in' }, 0.1);
  }, { scope: rootRef, dependencies: [step] });

  const copy = encounterCopy(step, player, cpu, round);
  return (
    <div ref={rootRef} className={`cb-encounter cb-encounter--${step}`} data-testid="encounter" aria-label="エンカウント">
      <div className="cb-encounter__stage">
        <span className="cb-encounter__dim" aria-hidden="true" />
        <span className="cb-encounter__lines" aria-hidden="true" />
        <span className="cb-encounter__bar cb-encounter__bar--top" aria-hidden="true"><i className="cb-encounter__shine" /></span>
        <span className="cb-encounter__bar cb-encounter__bar--bottom" aria-hidden="true"><i className="cb-encounter__shine" /></span>
        <div className="cb-encounter__band" aria-hidden="true">
          <span className="cb-encounter__trail" />
          <Fighter monster={player} side="player" />
          <span className="cb-encounter__vs">
            <span className="cb-encounter__shock" />
            <span className="cb-encounter__shock" />
            <b className="cb-encounter__vs-v">V</b>
            <b className="cb-encounter__vs-s">S</b>
            <span className="cb-encounter__vs-sparks">
              {Array.from({ length: VS_SPARKS }, (_, i) => <i key={i} className="cb-encounter__vs-spark">✦</i>)}
            </span>
          </span>
          <Fighter monster={cpu} side="cpu" />
        </div>
        <div className="cb-encounter__copy-area">
          {copy && (
            // key で出しなおして、1回ずつ はねて出る
            <p key={copy} className="cb-encounter__copy" role="status" aria-live="assertive" data-testid="encounter-copy">{copy}</p>
          )}
        </div>
      </div>
      <span className="cb-encounter__flash" aria-hidden="true" />
    </div>
  );
}
