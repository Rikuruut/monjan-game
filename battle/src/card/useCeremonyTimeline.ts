import { useEffect, useRef, type RefObject } from 'react';
import { useGSAP, type gsap } from '../fx/gsap';
import { createCeremonyParticles, fitText, type CeremonyParticles } from './ceremonyFx';

type CeremonyScene = {
  root: HTMLElement;
  q: (selector: string) => HTMLElement | null;
  particles: CeremonyParticles;
  fx: (run: () => void) => () => void;
  onIdle: (run: () => void) => void;
};

/** 決着とリザルトの共通処理。画面ごとの動きは build で組み立てる。 */
export function useCeremonyTimeline(
  rootRef: RefObject<HTMLElement | null>,
  sceneKey: string,
  done: boolean,
  build: (scene: CeremonyScene) => gsap.core.Timeline,
) {
  const finishRef = useRef<(() => void) | null>(null);

  useGSAP((_context, contextSafe) => {
    const root = rootRef.current;
    if (!root || !contextSafe) return;
    const q = (selector: string) => root.querySelector<HTMLElement>(selector);
    const particles = createCeremonyParticles({
      back: root.querySelector<HTMLCanvasElement>('.cr-canvas--back, .rs-canvas--back'),
      front: root.querySelector<HTMLCanvasElement>('.cr-canvas--front, .rs-canvas--front'),
    });

    // 名前はアニメーションを始める前にカードの幅に合わせる。
    const name = q('.cr-hero .monster-card__head h2');
    const head = name?.parentElement;
    const badge = head?.querySelector<HTMLElement>('.attribute-badge');
    if (name && head && badge) fitText(name, head.clientWidth - badge.offsetWidth - 44, 0.55);

    let skipping = false;
    let idle: (() => void) | undefined;
    const tl = build({
      root, q, particles,
      fx: (run) => () => { if (!skipping) run(); },
      onIdle: (run) => { idle = contextSafe(run); },
    });

    // 自然に終わった場合も途中で飛ばした場合も、待機中の動きは一度だけ始める。
    const startIdle = () => {
      const run = idle;
      idle = undefined;
      run?.();
    };
    tl.eventCallback('onComplete', startIdle);
    finishRef.current = () => {
      if (tl.progress() < 1) {
        skipping = true;
        tl.progress(1);
        skipping = false;
      }
      startIdle();
    };

    return () => {
      finishRef.current = null;
      particles.dispose();
    };
  }, { scope: rootRef, dependencies: [sceneKey], revertOnUpdate: true });

  useEffect(() => {
    if (done) finishRef.current?.();
  }, [done]);
}
