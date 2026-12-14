import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { getAttributeTheme } from '../attributes';
import { setBattleBgmFinisherGain } from '../audio/battleBgm';
import { GuideMascot, GUIDE_NAME } from '../components/GuideMascot';
import { MonsterCard } from '../components/MonsterCard';
import { PadText } from '../components/PadMark';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import type { Monster } from '../types';
import type { CeremonyKind } from './ceremony';
import {
  Crown,
  createCeremonyParticles,
  fitText,
  GoldText,
  GOLDS,
  LIGHT,
  popInAt,
  RAINBOW,
  shakeAt,
  slamChars,
  type CeremonyParticles,
} from './ceremonyFx';

// 決着の演出(⑪ 表彰式。2026年12月13日。依頼者と決めた。試作は design/result-ceremony.html)。
// round-end に入ったら 自分のモンスターが 主役になって まんなかへ出る:
//   next  … 1体目に かった:明るく → まんなかで 2回 はねる・紙ふぶき →「かった！」→「つぎは ボスだ！！」
//   clear … ボスを たおした:暗転 → 金の光 → 花火 → 大きく →「かんぜんしょうり！」→ 王冠が のる → 名前の札 →「ボスを たおしたぞ！」
//   lose  … 負け:青く 落ち着く →「まけちゃった…」→ 起き上がって 色が もどる → あたたかく → モンモンの はげまし
// 時刻は card/ceremony.ts の CEREMONY_MS(完成)・CEREMONY_SOUNDS(音)と そろえる。ここは 見た目だけで、
// 進み方(完成・音・曲)は useCardBattle.ts の タイマー。done になったら(時間が来た・● で 飛ばした)完成の形へ 一気に進める

// タイプの色(cardbattle.css の .cb-type-* と同じ)
const TYPE_COLOR: Record<string, string> = {
  fire: '#ff6a00', water: '#1a8fe8', nature: '#5cc23a', light: '#ffd23f', thunder: '#eef23a',
  dark: '#7b4fd8', wind: '#7ad9b8', earth: '#b0844f', neutral: '#ff9f1c',
};
// 自分のカードの絵の中心(CardBattle.tsx の CARD_CENTER_X.player・CARD_IMAGE_Y の あたり)。主役は ここから まんなかへ
const PLAYER_FROM = { x: 330, y: 400 };
const STAGE_CENTER = { x: 960, y: 540 };

export function RoundEndCeremony({
  kind,
  done,
  player,
  finisher,
  nextIsBoss,
  tutorialClear = false,
  boss,
  cheer,
  buttonLabel,
  onPress,
}: {
  kind: CeremonyKind;
  /** 完成したか(時間が来た・● で 飛ばした)。true になったら 完成の形へ */
  done: boolean;
  player: Monster;
  /** 必殺技で 決着した(相手は もう 吹き飛んでいる) */
  finisher: boolean;
  /** next:次の相手が ボス */
  nextIsBoss: boolean;
  tutorialClear?: boolean;
  /** いまの相手が ボス(clear の帯の ことば) */
  boss: boolean;
  /** lose:モンモンの はげまし(2行。game/titles.ts の cheerLines) */
  cheer: [string, string];
  buttonLabel: string;
  onPress: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const idleRef = useRef<(() => void) | null>(null);
  const skippingRef = useRef(false);
  const [talking, setTalking] = useState(false);
  const typeColor = TYPE_COLOR[getAttributeTheme(player.attribute)] ?? TYPE_COLOR.neutral;
  const cheerText = `${cheer[0]}\n${cheer[1]}`;

  // ボスを たおした:戦闘の曲を すっと下げる(すぐ ファンファーレ = win-bgm に かわる)
  useEffect(() => {
    if (kind !== 'clear') return;
    setBattleBgmFinisherGain(0);
    return () => setBattleBgmFinisherGain(1);
  }, [kind]);

  useGSAP((_context, contextSafe) => {
    const root = rootRef.current;
    if (!root || !contextSafe) return;
    const q = (selector: string) => root.querySelector<HTMLElement>(selector);
    const main = root.closest('main') ?? document.body;
    const panel = (side: 'player' | 'cpu') => main.querySelector<HTMLElement>(`.monster-panel--${side}`);
    const battleUi = Array.from(main.querySelectorAll<HTMLElement>('.cb-topbar, .cb-center, .cb-hand-zone, .cb-hand, .cb-turn-chip'));
    const shaker = q('.cr-shaker');
    const hero = q('.cr-hero');
    const body = q('.cr-hero__body');
    const aura = q('.cr-hero__aura');
    const ring = q('.cr-hero__ring');
    const halo = q('.cr-hero__halo');
    const holo = q('.cr-hero__holo');
    const gloss = q('.cr-hero__gloss');
    const crown = q('.cr-crown');
    const button = q('.cr-next');
    const ribbon = q('.cr-ribbon');
    const reduce = prefersReducedMotion();
    const flashPower = reduce ? 0.25 : 1;

    const particles: CeremonyParticles = createCeremonyParticles({
      back: root.querySelector<HTMLCanvasElement>('.cr-canvas--back'),
      front: root.querySelector<HTMLCanvasElement>('.cr-canvas--front'),
    });
    // 飛ばしているあいだは 粒を出さない
    const fx = (run: () => void) => () => {
      if (!skippingRef.current) run();
    };

    // 長い名前は カードの名前の字を 小さく(表彰の場では … で切らない)。動かす前に測る
    const name = q('.cr-hero .monster-card__head h2');
    const head = name?.parentElement;
    const badge = head?.querySelector<HTMLElement>('.attribute-badge');
    if (name && head && badge) fitText(name, head.clientWidth - badge.offsetWidth - 44, 0.55);
    const plate = q('.cr-nameplate');
    fitText(plate, 880, 0.55);

    gsap.set(hero, { yPercent: -50 });
    gsap.set([holo, gloss], { xPercent: -34 });
    const tl = gsap.timeline();
    timelineRef.current = tl;
    // 主役が 自分の場所(左)から まんなかへ。本物のパネルは そのとき かくす(はずすと もどる)
    const heroFrom = { opacity: 1, x: PLAYER_FROM.x - STAGE_CENTER.x, y: PLAYER_FROM.y - STAGE_CENTER.y, scale: 0.97 };

    if (kind === 'next') {
      const cy = 528;
      const cpuPanel = panel('cpu');
      if (cpuPanel && !finisher) tl.to(cpuPanel, { y: 90, rotation: 10, scale: 0.8, opacity: 0, duration: 0.45, ease: 'power2.in' }, 0);
      tl.to(q('.cr-dim--bright'), { opacity: 1, duration: 0.5 }, 0);
      tl.to(battleUi, { opacity: 0, duration: 0.3 }, 0);
      tl.set(panel('player'), { opacity: 0 }, 0.2);
      tl.fromTo(hero, heroFrom, { x: 0, y: cy - STAGE_CENTER.y, scale: 1, immediateRender: false, duration: 0.45, ease: 'power3.out' }, 0.2);
      for (const [at, height] of [[0.5, 54], [0.82, 34]] as const) {
        tl.to(body, { y: -height, scaleY: 1.05, scaleX: 0.96, duration: 0.15, ease: 'power2.out' }, at)
          .to(body, { y: 0, scaleY: 1, scaleX: 1, duration: 0.13, ease: 'power2.in' }, at + 0.15)
          .to(body, { scaleY: 0.93, scaleX: 1.05, duration: 0.05 }, at + 0.28)
          .to(body, { scaleY: 1, scaleX: 1, duration: 0.14, ease: 'back.out(3)' }, at + 0.33);
      }
      tl.call(fx(() => {
        particles.confettiRain(60, LIGHT);
        particles.confettiCannon(80, 1000, -62, 26, LIGHT);
        particles.confettiCannon(1840, 1000, -118, 26, LIGHT);
      }), undefined, 0.5);
      tl.fromTo(aura, { opacity: 0, scale: 0.5 }, { opacity: 0.9, scale: 1, duration: 0.6, ease: 'power2.out' }, 0.5);
      tl.fromTo(ring, { opacity: 0 }, { opacity: 0.55, duration: 0.6 }, 0.5);
      const landed = slamChars(tl, q('.cr-title'), 0.8, { from: 2.6, stagger: 0.06 });
      shakeAt(tl, shaker, landed - 0.05, 0.35);
      tl.fromTo(ribbon, { opacity: 0, scaleX: 0.1 }, { opacity: 1, scaleX: 1, duration: 0.35, ease: 'back.out(2)' }, 1.3);
      tl.fromTo(button, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.3, ease: 'back.out(2)' }, 1.8);
      idleRef.current = contextSafe(() => {
        gsap.to(body, { y: -10, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(aura, { scale: 1.08, opacity: 0.75, duration: 1.4, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(ring, { rotation: 360, duration: 30, repeat: -1, ease: 'none' });
        gsap.to(button, { scale: 1.06, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(ribbon, { scale: 1.03, duration: 0.9, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(gloss, { xPercent: 66, duration: 1.4, repeat: -1, repeatDelay: 2.2, ease: 'power1.inOut' });
        gsap.to({}, { duration: 0.7, repeat: 6, onRepeat: () => particles.confettiRain(8, LIGHT) });
        particles.sparkleAround(960, cy, 300, 260, 10, LIGHT);
      });
    } else if (kind === 'clear') {
      const cy = 572; // 主役のカードの中心(王冠と 見出しが 重ならない高さ)
      const cpuPanel = panel('cpu');
      // 必殺技なら もう 吹き飛んでいる。ふつうの攻撃で たおしたときは 回りながら 画面の外へ
      if (cpuPanel && !finisher) tl.to(cpuPanel, { x: 900, y: -520, rotation: 560, scale: 0.5, opacity: 0, duration: 0.55, ease: 'power2.in' }, 0);
      tl.to(q('.cr-dim--dark'), { opacity: 1, duration: 0.18 }, 0);
      tl.to(battleUi, { opacity: 0, duration: 0.2 }, 0);
      // 0.4 金の光が はじける(白く光るのは この1回だけ)
      tl.fromTo(q('.cr-burst'), { opacity: 1, scale: 0.08 }, { opacity: 0, scale: 3.4, immediateRender: false, duration: 1.0, ease: 'power2.out' }, 0.4);
      tl.fromTo(q('.cr-flash'), { opacity: 0.6 * flashPower }, { opacity: 0, immediateRender: false, duration: 0.5, ease: 'power1.out' }, 0.4);
      tl.to(q('.cr-dim--gala'), { opacity: 1, duration: 0.35 }, 0.4);
      tl.set(q('.cr-dim--dark'), { opacity: 0 }, 0.75);
      tl.fromTo(q('.cr-gala-rays'), { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.8, ease: 'power2.out' }, 0.4);
      // 0.6 花火・紙ふぶき(曲は useCardBattle が win-bgm に かえる)
      tl.call(fx(() => {
        particles.firework(300, 260, RAINBOW, 80);
        particles.firework(1620, 240, RAINBOW, 80);
        particles.confettiCannon(60, 1060, -60, 70, RAINBOW);
        particles.confettiCannon(1860, 1060, -120, 70, RAINBOW);
      }), undefined, 0.6);
      for (const [at, x, y] of [[1.0, 220, 430], [1.15, 1700, 420], [1.6, 420, 150], [1.75, 1500, 140], [2.3, 260, 520], [2.45, 1660, 500], [3.1, 380, 220], [3.25, 1540, 240]]) {
        tl.call(fx(() => particles.firework(x, y, RAINBOW, 64)), undefined, at);
      }
      tl.call(fx(() => particles.confettiRain(110, RAINBOW.concat(GOLDS))), undefined, 1.3);
      // 0.8 自分のモンスターが 大きく(行きすぎて もどる)
      tl.set(panel('player'), { opacity: 0 }, 0.8);
      tl.fromTo(hero, heroFrom, { x: 0, y: cy - STAGE_CENTER.y, scale: 1.28, immediateRender: false, duration: 0.45, ease: 'power3.out' }, 0.8)
        .to(hero, { scale: 1, duration: 0.4, ease: 'back.out(2.2)' }, 1.25);
      tl.fromTo(halo, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.6 }, 0.8);
      tl.fromTo(aura, { opacity: 0, scale: 0.5 }, { opacity: 0.95, scale: 1.1, duration: 0.7 }, 0.85);
      tl.fromTo(ring, { opacity: 0 }, { opacity: 0.7, duration: 0.7 }, 0.85);
      const spots = [q('.cr-spot--l'), q('.cr-spot--r')];
      gsap.set(spots[0], { rotation: -30 });
      gsap.set(spots[1], { rotation: 30 });
      tl.fromTo(spots, { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0.95);
      // 1.2 かんぜんしょうり!
      const landed = slamChars(tl, q('.cr-title'), 1.2, { from: 2.8, stagger: 0.045 });
      shakeAt(tl, shaker, landed - 0.06, 0.55);
      // 1.8 王冠が ゆっくり降りて 2.4 に着地
      tl.fromTo(crown, { opacity: 1, y: -620, rotation: -8 }, { y: -26, rotation: 5, immediateRender: false, duration: 0.5, ease: 'sine.inOut' }, 1.8)
        .to(crown, { y: 0, rotation: 0, duration: 0.1, ease: 'power2.in' }, 2.3)
        .to(crown, { scaleY: 0.82, scaleX: 1.1, duration: 0.06 }, 2.4)
        .to(crown, { scaleY: 1, scaleX: 1, duration: 0.3, ease: 'back.out(3)' }, 2.46);
      tl.fromTo(q('.cr-shock'), { opacity: 1, scale: 0.2 }, { opacity: 0, scale: 2.4, immediateRender: false, duration: 0.6, ease: 'power2.out' }, 2.4);
      tl.call(fx(() => particles.starBurst(960, cy - 235, 28)), undefined, 2.4);
      shakeAt(tl, shaker, 2.4, 0.3);
      // 2.8 名前の札・ホログラムが1回 走る
      popInAt(tl, plate, 2.8);
      tl.fromTo(holo, { opacity: 1, xPercent: -34 }, { xPercent: 34, immediateRender: false, duration: 0.9, ease: 'power1.inOut' }, 2.8)
        .to(holo, { opacity: 0, duration: 0.2 }, 3.6);
      // 3.3 ボスを たおしたぞ!
      tl.fromTo(ribbon, { opacity: 0, scaleX: 0.1 }, { opacity: 1, scaleX: 1, duration: 0.35, ease: 'back.out(2)' }, 3.3);
      // 3.8 完成
      tl.fromTo(button, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.3, ease: 'back.out(2)' }, 3.8);
      idleRef.current = contextSafe(() => {
        gsap.to(body, { y: -10, duration: 1.8, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(q('.cr-gala-rays'), { rotation: 360, duration: 60, repeat: -1, ease: 'none' });
        gsap.to(ring, { rotation: -360, duration: 40, repeat: -1, ease: 'none' });
        gsap.to(halo, { scale: 1.06, opacity: 0.85, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(spots[0], { rotation: -22, duration: 3.2, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(spots[1], { rotation: 22, duration: 3.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(button, { scale: 1.06, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        const crownGloss = crown?.querySelector('.cr-gloss-band');
        if (crownGloss) gsap.fromTo(crownGloss, { x: 0 }, { x: 420, duration: 0.9, repeat: -1, repeatDelay: 2, ease: 'power1.inOut' });
        gsap.to(gloss, { xPercent: 66, duration: 1.4, repeat: -1, repeatDelay: 2.6, delay: 1, ease: 'power1.inOut' });
        // 紙ふぶきは へらし、王冠の きらめき と ゆっくりの粒を のこす
        gsap.to({}, {
          duration: 0.8,
          repeat: -1,
          onRepeat: () => {
            particles.confettiRain(5, RAINBOW.concat(GOLDS));
            particles.sparkleAround(960, cy, 330, 280, 3, GOLDS);
            particles.starBurst(960, cy - 250, 2, GOLDS, 'front', [60, 160]);
          },
        });
      });
    } else {
      const cy = 470;
      tl.to(q('.cr-dim--blue'), { opacity: 1, duration: 0.45 }, 0);
      tl.to(battleUi, { opacity: 0, duration: 0.3 }, 0);
      tl.to(panel('cpu'), { opacity: 0, x: 120, duration: 0.6, ease: 'power1.in' }, 0.2);
      // 0.3 まけちゃった…(ふわっと 下りる。たたきつけない)
      tl.fromTo(root.querySelectorAll('.cr-title--lose .cr-gold__ch'), { opacity: 0, y: -40 },
        { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', stagger: 0.04 }, 0.3);
      // 1.0 自分のカードが まんなかへ(傾いたまま・色が うすい)
      tl.set(panel('player'), { opacity: 0 }, 1.0);
      tl.set(body, { rotation: -14, filter: 'grayscale(0.85) brightness(0.72)' }, 1.0);
      tl.fromTo(hero, { ...heroFrom, y: heroFrom.y + 30, scale: 0.95 },
        { x: 0, y: cy - STAGE_CENTER.y + 26, immediateRender: false, duration: 0.5, ease: 'power2.out' }, 1.0);
      // 1.5 起き上がる(曲は useCardBattle が lose-bgm に かえる)
      tl.to(body, { rotation: 0, duration: 0.55, ease: 'back.out(1.8)' }, 1.5);
      tl.to(hero, { y: cy - STAGE_CENTER.y - 16, duration: 0.25, ease: 'power2.out' }, 1.5)
        .to(hero, { y: cy - STAGE_CENTER.y, duration: 0.3, ease: 'power2.in' }, 1.75);
      // 1.8 タイプの光が もどる
      tl.to(body, { filter: 'grayscale(0) brightness(1)', duration: 0.45 }, 1.8);
      tl.fromTo(aura, { opacity: 0, scale: 0.4 }, { opacity: 0.85, scale: 1, duration: 0.6, ease: 'power2.out' }, 1.8);
      tl.call(fx(() => particles.sparkleAround(960, cy, 320, 270, 30, LIGHT)), undefined, 1.8);
      // 2.1 背景が あたたかく・モンモン
      tl.to(q('.cr-dim--warm'), { opacity: 1, duration: 0.6 }, 2.1);
      tl.to(q('.cr-rays'), { opacity: 1, duration: 0.6 }, 2.1);
      tl.fromTo(q('.cr-monmon'), { opacity: 0, y: 160, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'back.out(2)' }, 2.1);
      // 2.5 ナイスバトル!
      tl.to(q('.cr-title--lose'), { opacity: 0, y: -30, duration: 0.25 }, 2.5);
      slamChars(tl, q('.cr-title--cheer'), 2.55, { from: 1.8, stagger: 0.04 });
      // 3.0 はげましの ことば(1字ずつ。モンモンの口が かわりばんこ)
      popInAt(tl, q('.cr-bubble'), 3.0);
      const typed = q('.cr-bubble__tx');
      const counter = { n: 0 };
      if (typed) {
        typed.textContent = '';
        tl.call(() => setTalking(true), undefined, 3.1);
        tl.to(counter, {
          n: cheerText.length,
          duration: cheerText.length * 0.045,
          ease: 'none',
          onUpdate: () => {
            typed.textContent = cheerText.slice(0, Math.round(counter.n));
          },
        }, 3.1);
        tl.call(() => setTalking(false), undefined, 3.1 + cheerText.length * 0.045);
      }
      tl.fromTo(button, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.3, ease: 'back.out(2)' }, 3.0);
      idleRef.current = contextSafe(() => {
        if (typed) typed.textContent = cheerText;
        setTalking(false);
        gsap.to(body, { y: -8, duration: 1.8, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(aura, { scale: 1.06, opacity: 0.7, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(q('.cr-rays'), { rotation: 360, duration: 50, repeat: -1, ease: 'none' });
        gsap.to(button, { scale: 1.06, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to({}, { duration: 0.9, repeat: -1, onRepeat: () => particles.sparkleAround(960, cy, 320, 270, 3, LIGHT) });
      });
    }

    // 完成したら ゆっくりの動きへ(飛ばしたときは done の effect が 先に 呼ぶ)
    let idled = false;
    const idle = idleRef.current;
    idleRef.current = () => {
      if (idled) return;
      idled = true;
      idle?.();
    };
    tl.eventCallback('onComplete', () => idleRef.current?.());

    return () => {
      particles.dispose();
      timelineRef.current = null;
      idleRef.current = null;
    };
  }, { scope: rootRef, dependencies: [kind], revertOnUpdate: true });

  // 完成(時間が来た・● で 飛ばした):タイムラインを 終わりまで進めて、ゆっくりの動きへ
  useEffect(() => {
    if (!done) return;
    const tl = timelineRef.current;
    if (tl && tl.progress() < 1) {
      skippingRef.current = true;
      tl.progress(1);
      skippingRef.current = false;
    }
    idleRef.current?.();
  }, [done]);

  const title: ReactNode = kind === 'next'
    ? <GoldText text={tutorialClear ? 'チュートリアル クリア！' : 'かった！'} size={tutorialClear ? 88 : 170} className="cr-title" />
    : kind === 'clear'
      ? <GoldText text="かんぜんしょうり！" tone="rainbow" size={118} className="cr-title cr-title--clear" />
      : (
        <>
          <GoldText text="まけちゃった…" tone="blue" size={120} className="cr-title cr-title--lose" />
          <GoldText text="ナイスバトル！" tone="warm" size={132} className="cr-title cr-title--cheer" />
        </>
      );

  return (
    <div ref={rootRef} className={`cr-ceremony cr-ceremony--${kind}`} data-done={done} role="status" aria-live="assertive">
      <div className="cr-shaker">
        {kind === 'next' && <div className="cr-dim cr-dim--bright" />}
        {kind === 'clear' && (
          <>
            <div className="cr-dim cr-dim--dark" />
            <div className="cr-dim cr-dim--gala" />
            <div className="cr-gala-rays" />
            <div className="cr-spot cr-spot--l" />
            <div className="cr-spot cr-spot--r" />
          </>
        )}
        {kind === 'lose' && (
          <>
            <div className="cr-dim cr-dim--blue" />
            <div className="cr-dim cr-dim--warm" />
            <div className="cr-rays cr-rays--soft" />
          </>
        )}
        <canvas className="cr-canvas cr-canvas--back" aria-hidden="true" />
        {kind === 'clear' && <div className="cr-burst" />}
        <div className={`cr-hero${kind === 'clear' ? ' cr-hero--gold' : ''}`} style={{ '--tc': typeColor } as CSSProperties}>
          <div className="cr-hero__ring" />
          <div className="cr-hero__aura" />
          <div className="cr-hero__halo" />
          <div className="cr-hero__body">
            <div className="cr-hero__card">
              <MonsterCard monster={player} />
              <div className="cr-hero__shine" aria-hidden="true">
                <div className="cr-hero__holo" />
                <div className="cr-hero__gloss" />
              </div>
            </div>
            {kind === 'clear' && (
              <>
                <div className="cr-crown"><Crown /></div>
                <div className="cr-shock" />
              </>
            )}
          </div>
        </div>
        {title}
        {kind === 'next' && (
          <div className="cr-ribbon cr-ribbon--boss">{nextIsBoss ? <>つぎは <em>ボス</em>だ！！</> : <>つぎの <em>あいて</em>へ！</>}</div>
        )}
        {kind === 'clear' && (
          <>
            <div className="cr-nameplate">{player.name}</div>
            <div className="cr-ribbon cr-ribbon--clear">{boss ? <><em>ボス</em>を たおしたぞ！</> : <><em>ぜんぶ</em> たおしたぞ！</>}</div>
          </>
        )}
        {kind === 'lose' && (
          <>
            <GuideMascot talking={talking} className="cr-monmon" testId="ceremony-guide" />
            <div className="cr-bubble">
              <small>{GUIDE_NAME}</small>
              <span className="cr-sr">{cheerText}</span>
              <span className="cr-bubble__tx" aria-hidden="true">{cheerText}</span>
            </div>
          </>
        )}
        <button type="button" className={`cr-next cr-next--${kind}`} onClick={onPress}>
          <span className="cr-pill"><PadText text={buttonLabel} /></span>
        </button>
        {kind === 'clear' && <div className="cr-flash" />}
        <canvas className="cr-canvas cr-canvas--front" aria-hidden="true" />
      </div>
    </div>
  );
}
