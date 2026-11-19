import { useEffect, useRef } from 'react';
import { TIERS } from '../fx/feedback';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { createShaker, type Shaker } from '../fx/shake';
import type { Monster } from '../types';
import type { EncounterStep } from './useCardBattle';

// エンカウント(バトル スタートのあと、最初の相手のターンの前。2026年11月19日 依頼者と決めた:ワイプ + 登場)。
// 段(step)は useCardBattle.ts のタイマーが進める。ここは 段ごとの見た目だけ(GSAP。動きの終わりを待って進めない)。
//   flash  :画面が白く2回光る(0.4秒で2回。WCAG 2.3.1 の 1秒3回以下。「動きを減らす」では うすい色だけ)
//   wipe   :斜めの黒い帯が 左右から閉じて、まんなかに 2体の立つ帯が残る
//   cpu    :相手が 黒い影で ポンと出て → 色づく「○○ が あらわれた!」
//   player :自分が 左から すべりこむ「いけっ! ○○!」
//   vs     :まんなかに 大きな VS がドン(揺れは medium の段)

/** 下の帯の ひとこと(相手の呼び方は ラウンドで:1 = 練習・3 = ボス) */
export function encounterCopy(step: EncounterStep, player: Monster, cpu: Monster, round: number): string | null {
  if (step === 'cpu') {
    const who = round === 1 ? 'れんしゅうの あいて' : round === 3 ? 'ボスの' : 'あいての';
    return `${who} ${cpu.name} が あらわれた！`;
  }
  if (step === 'player') return `いけっ！ ${player.name}！`;
  if (step === 'vs') return 'バトル スタート！';
  return null;
}

export function EncounterIntro({ player, cpu, step, round }: { player: Monster; cpu: Monster; step: EncounterStep; round: number }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const shakerRef = useRef<Shaker | null>(null);
  const reduced = prefersReducedMotion();

  useEffect(() => {
    const stage = rootRef.current?.querySelector('.cb-encounter__stage');
    if (stage) shakerRef.current = createShaker([stage], { maxX: 30, maxY: 18 });
    return () => {
      shakerRef.current?.stop();
      shakerRef.current = null;
    };
  }, []);

  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    const q = gsap.utils.selector(root);
    if (step === 'flash') {
      const flash = q('.cb-encounter__flash');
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
        .to(q('.cb-encounter__dim'), { opacity: 1, duration: 0.25, ease: 'power1.out' }, 0)
        // 傾き(skewY)も ここで付ける(CSS の transform に書くと GSAP が読みちがえる)
        .fromTo(q('.cb-encounter__bar--top'), { x: 0, xPercent: -110, skewY: -6 }, { xPercent: 0, duration: 0.38, ease: 'power3.out' }, 0)
        .fromTo(q('.cb-encounter__bar--bottom'), { x: 0, xPercent: 110, skewY: -6 }, { xPercent: 0, duration: 0.38, ease: 'power3.out' }, 0)
        .fromTo(q('.cb-encounter__band'), { scaleY: 0, opacity: 0 }, { scaleY: 1, opacity: 1, duration: 0.3, ease: 'back.out(1.6)' }, 0.2);
      return;
    }
    if (step === 'cpu') {
      const fighter = q('.cb-encounter__fighter--cpu');
      const image = q('.cb-encounter__fighter--cpu .cb-encounter__image');
      gsap.timeline()
        // 影のまま ポンと出る(はずんで 少しつぶれる)→ 色づく → 光の輪
        .fromTo(fighter, { opacity: 0, scale: 0.5, y: 60 }, { opacity: 1, scale: 1, y: 0, duration: 0.4, ease: 'back.out(2)' }, 0)
        .fromTo(image, { filter: 'brightness(0)' }, { filter: 'brightness(1)', duration: 0.5, ease: 'power1.inOut' }, 0.35)
        .fromTo(q('.cb-encounter__fighter--cpu .cb-encounter__ring'), { scale: 0.4, opacity: 0.9 }, { scale: 1.8, opacity: 0, duration: 0.6, ease: 'power2.out' }, 0.4)
        .to(fighter, { scaleX: 1.08, scaleY: 0.92, duration: 0.08, ease: 'power1.out' }, 0.85)
        .to(fighter, { scaleX: 1, scaleY: 1, duration: 0.4, ease: 'elastic.out(1, 0.4)' }, 0.93)
        .call(() => { if (!reduced) shakerRef.current?.add(TIERS.small.trauma[1]); }, undefined, 0.4);
      return;
    }
    if (step === 'player') {
      const fighter = q('.cb-encounter__fighter--player');
      gsap.timeline()
        .fromTo(fighter, { opacity: 1, x: -900, rotation: -8 }, { x: 0, rotation: 0, duration: 0.42, ease: 'power3.out' }, 0)
        .to(fighter, { scaleX: 0.9, scaleY: 1.1, duration: 0.08 }, 0.42)
        .to(fighter, { scaleX: 1, scaleY: 1, duration: 0.4, ease: 'elastic.out(1, 0.4)' }, 0.5);
      return;
    }
    // vs
    gsap.timeline()
      .fromTo(q('.cb-encounter__vs'), { opacity: 0, scale: 3, rotation: -12 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.28, ease: 'back.out(2.2)' }, 0)
      .call(() => { if (!reduced) shakerRef.current?.add(TIERS.medium.trauma[1]); }, undefined, 0.2)
      .fromTo(q('.cb-encounter__fighter'), { scale: 1 }, { scale: 1.06, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.out' }, 0.2);
  }, { scope: rootRef, dependencies: [step] });

  const copy = encounterCopy(step, player, cpu, round);
  return (
    <div ref={rootRef} className={`cb-encounter cb-encounter--${step}`} data-testid="encounter" aria-label="エンカウント">
      <div className="cb-encounter__stage">
        <span className="cb-encounter__dim" aria-hidden="true" />
        <span className="cb-encounter__bar cb-encounter__bar--top" aria-hidden="true" />
        <span className="cb-encounter__bar cb-encounter__bar--bottom" aria-hidden="true" />
        <div className="cb-encounter__band" aria-hidden="true">
          <div className="cb-encounter__fighter cb-encounter__fighter--player">
            <img className="cb-encounter__image" src={player.image} alt="" draggable={false} />
          </div>
          <span className="cb-encounter__vs">VS</span>
          <div className="cb-encounter__fighter cb-encounter__fighter--cpu">
            <span className="cb-encounter__ring" />
            <img className="cb-encounter__image" src={cpu.image} alt="" draggable={false} />
          </div>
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
