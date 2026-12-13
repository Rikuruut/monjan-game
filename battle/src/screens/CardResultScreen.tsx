import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getAttributeTheme } from '../attributes';
import type { GameSound, GameSoundOptions } from '../audio/gameAudio';
import type { CardBattleOutcome } from '../card/CardBattle';
import { CEREMONY_LOCK_MS, RESULT_MS } from '../card/ceremony';
import {
  createCeremonyParticles,
  Crown,
  fitText,
  GoldText,
  GOLDS,
  LIGHT,
  Medal,
  popInAt,
  shakeAt,
  slamChars,
} from '../card/ceremonyFx';
import { MonsterCard, MonsterImage } from '../components/MonsterCard';
import { Backdrop } from '../components/Scenery';
import { Deck } from '../Deck';
import { gsap, useGSAP } from '../fx/gsap';
import { judgeTitles } from '../game/titles';
import { useTimers } from '../hooks/useTimers';
import { usePadButtons, type PadButton } from '../integration';
import type { Monster } from '../types';

type PlaySound = (sound: GameSound, options?: GameSoundOptions) => void;

// タイプの色(cardbattle.css の .cb-type-* と同じ)
const TYPE_COLOR: Record<string, string> = {
  fire: '#ff6a00', water: '#1a8fe8', nature: '#5cc23a', light: '#ffd23f', thunder: '#eef23a',
  dark: '#7b4fd8', wind: '#7ad9b8', earth: '#b0844f', neutral: '#ff9f1c',
};
// メダルの まんなか(粒が 集まる・はじける 位置)
const MEDAL_AT = { x: 990, y: 412 };
// 左の 自分のモンスターの 中心
const HERO_AT = { x: 400, y: 476 };

// 効果音の 合図(ms。発表の流れと そろえる)。戦績の はんこは 行ごとに 足す
const RESULT_SOUNDS: { at: number; sound: GameSound }[] = [
  { at: 600, sound: 'drumroll' },
  { at: 620, sound: 'stamp' },
  { at: 1000, sound: 'whoosh' },
  { at: 1500, sound: 'medal' },
];
const ROW_START_MS = 2200;
const ROW_STEP_MS = 140;

/**
 * カードバトルのリザルト(⑪ 表彰式。2026年12月13日。依頼者と決めた。試作は design/result-ceremony.html):
 * 見出し(しょうり！ / ナイスバトル！)・左に 自分のモンスター(勝ちは 王冠)・まんなかに 称号の メダル・右に 戦績と ほかの称号。
 * 勝っても 負けても 同じ流れで、称号は かならず1つ以上(game/titles.ts)。
 * 発表の途中で ● を押すと 完成の形へ飛び、そのあと CEREMONY_LOCK_MS たってからの ● で カードゲットへ
 * (押しっぱなし・連打で カードゲットまで 飛ばさないように)。試作に いた モンモンは 字が多くなるので 出さない
 */
export function CardResultScreen({
  monster,
  outcome,
  onContinue,
  playSound,
}: {
  monster: Monster;
  outcome: CardBattleOutcome;
  onContinue: () => void;
  playSound?: PlaySound;
}) {
  const win = outcome.result === 'win';
  const titles = judgeTitles({ ...outcome.achievements, cleared: win, finisherUsed: outcome.finisherUsed, turns: outcome.turns });
  const [main, ...subs] = titles;
  const rows: { label: string; value?: number; tail?: string; cpu?: true }[] = [
    { label: 'さいごの あいて', cpu: true },
    { label: 'たおした あいて', value: outcome.defeated, tail: ` / ${outcome.rounds}` },
    { label: 'ターン', value: outcome.turns, tail: ' ターン' },
  ];
  // 負けは のこり HP(0)を 出さない
  if (win) rows.push({ label: 'のこり HP', value: outcome.playerHp, tail: ` / ${outcome.playerMaxHp}` });

  const rootRef = useRef<HTMLElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const idleRef = useRef<(() => void) | null>(null);
  const skippingRef = useRef(false);
  const [done, setDone] = useState(false);
  const readyAtRef = useRef(0);
  const { schedule, clearTimers } = useTimers();

  // 発表の 音と 完成の 予約(進み方は タイマー。見た目の GSAP は 待たない)
  useEffect(() => {
    const cues = [...RESULT_SOUNDS];
    if (subs.length) cues.push({ at: ROW_START_MS + 80, sound: 'pop' });
    rows.forEach((row, index) => {
      if (row.value !== undefined) cues.push({ at: ROW_START_MS + index * ROW_STEP_MS + 420, sound: 'stamp' });
    });
    for (const cue of cues) schedule(() => playSound?.(cue.sound), cue.at);
    schedule(() => complete(), RESULT_MS);
    return clearTimers;
  }, []);

  const complete = () => {
    clearTimers();
    readyAtRef.current = Date.now() + CEREMONY_LOCK_MS;
    setDone(true);
  };
  const press = () => {
    if (!done) {
      complete();
      return;
    }
    if (Date.now() < readyAtRef.current) return;
    onContinue();
  };
  usePadButtons((button: PadButton) => {
    if (button === 'center') press();
  });

  useGSAP((_context, contextSafe) => {
    const root = rootRef.current;
    if (!root || !contextSafe) return;
    const q = (selector: string) => root.querySelector<HTMLElement>(selector);
    const particles = createCeremonyParticles({
      back: q('.rs-canvas--back') as HTMLCanvasElement | null,
      front: q('.rs-canvas--front') as HTMLCanvasElement | null,
    });
    const fx = (run: () => void) => () => {
      if (!skippingRef.current) run();
    };
    const shaker = q('.rs-shaker');
    const hero = q('.cr-hero');
    const body = q('.cr-hero__body');
    const medal = q('.rs-medal');
    const medalRays = q('.rs-medal-rays');
    const spots = [q('.rs-spot--l'), q('.rs-spot--r')];
    const crown = q('.cr-crown');

    // 長い名前は 字を 小さく(動かす前に 測る)
    fitText(q('.rs-title .cr-gold'), 620, 0.6);
    const name = q('.cr-hero .monster-card__head h2');
    const head = name?.parentElement;
    const badge = head?.querySelector<HTMLElement>('.attribute-badge');
    if (name && head && badge) fitText(name, head.clientWidth - badge.offsetWidth - 44, 0.55);

    gsap.set(hero, { yPercent: -50 });
    gsap.set(q('.cr-hero__gloss'), { xPercent: -34 });
    gsap.set(spots[0], { rotation: -14 });
    gsap.set(spots[1], { rotation: 22 });
    const tl = gsap.timeline();
    timelineRef.current = tl;
    tl.fromTo(q('.rs-rays'), { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0);
    // 0.0〜0.3 見出しと モンスター(勝ちは 王冠を のせた まま。降りてくる動きは 決着の場面で 見せたので くり返さない)
    popInAt(tl, q('.rs-eyebrow'), 0.05);
    slamChars(tl, q('.rs-heading'), 0.1, { from: 1.9, stagger: 0.04 });
    tl.fromTo(hero, { opacity: 1, y: -760 }, { y: 0, immediateRender: false, duration: 0.6, ease: 'bounce.out' }, 0.3);
    if (crown) tl.set(crown, { opacity: 1 }, 0.3);
    tl.fromTo(q('.cr-hero__aura'), { opacity: 0 }, { opacity: 0.7, duration: 0.5 }, 0.6);
    if (win) tl.fromTo(q('.cr-hero__halo'), { opacity: 0 }, { opacity: 0.8, duration: 0.5 }, 0.6);
    tl.fromTo(spots, { opacity: 0 }, { opacity: 0.8, duration: 0.5 }, 0.3);
    // 0.6 キミの しょうごうは…(光が メダルの位置に 集まる)
    popInAt(tl, q('.rs-kicker'), 0.6);
    tl.call(fx(() => particles.converge(MEDAL_AT.x, MEDAL_AT.y, 46)), undefined, 0.6);
    // 1.0 メダルが 回りながら 登場 → 1.5 正面で 着地
    tl.set(q('.rs-medal-stage'), { opacity: 1 }, 1.0);
    tl.fromTo(medal, { rotationY: 1080, scale: 0.25, y: -60, opacity: 0 },
      { rotationY: 0, scale: 1.16, y: 0, opacity: 1, immediateRender: false, duration: 0.5, ease: 'power2.out' }, 1.0);
    tl.to(medal, { scale: 1, duration: 0.2, ease: 'back.out(3)' }, 1.5);
    tl.fromTo(q('.rs-shock'), { opacity: 1, scale: 0.3 }, { opacity: 0, scale: 1.8, immediateRender: false, duration: 0.55, ease: 'power2.out' }, 1.5);
    tl.fromTo(q('.rs-medal-glow'), { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.4 }, 1.5);
    tl.fromTo(medalRays, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.6 }, 1.5);
    tl.call(fx(() => particles.starBurst(MEDAL_AT.x, MEDAL_AT.y, 30)), undefined, 1.5);
    shakeAt(tl, shaker, 1.5, 0.28);
    tl.set(q('.rs-title'), { opacity: 1 }, 1.5);
    slamChars(tl, q('.rs-title'), 1.52, { from: 2.2, stagger: 0.035 });
    // 1.9 メッセージ
    popInAt(tl, q('.rs-msg'), 1.9);
    // 2.2 ほかの称号・戦績(数え上げ → はんこ)
    const subBox = q('.rs-subs');
    if (subBox) {
      popInAt(tl, subBox, 2.2);
      popInAt(tl, subBox.querySelectorAll('li'), 2.28, { stagger: 0.08 });
    }
    tl.fromTo(root.querySelectorAll('.rs-row'), { opacity: 0, x: 80 }, { opacity: 1, x: 0, duration: 0.28, ease: 'power2.out', stagger: ROW_STEP_MS / 1000 }, ROW_START_MS / 1000);
    root.querySelectorAll<HTMLElement>('.rs-row b[data-value]').forEach((number) => {
      const row = Number(number.dataset.row);
      const value = Number(number.dataset.value);
      const at = (ROW_START_MS + row * ROW_STEP_MS) / 1000 + 0.12;
      const counter = { v: 0 };
      // 数字は 行が出るまで 0(行は それまで 見えない)。数え上げて はんこ
      tl.call(() => { number.textContent = '0'; }, undefined, at - 0.12);
      tl.to(counter, { v: value, duration: 0.3, ease: 'power1.out', onUpdate: () => { number.textContent = String(Math.round(counter.v)); } }, at);
      tl.fromTo(number, { scale: 1.7 }, { scale: 1, immediateRender: false, duration: 0.2, ease: 'back.out(3)' }, at + 0.3);
    });
    idleRef.current = contextSafe(() => {
      root.querySelectorAll<HTMLElement>('.rs-row b[data-value]').forEach((number) => {
        number.textContent = number.dataset.value ?? number.textContent;
      });
      gsap.to(q('.rs-rays'), { rotation: 360, duration: 50, repeat: -1, ease: 'none' });
      gsap.to(medalRays, { rotation: 360, duration: 24, repeat: -1, ease: 'none' });
      gsap.to(medal, { y: -8, rotation: 1.5, duration: 1.7, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(body, { y: -8, duration: 1.9, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(spots[0], { rotation: -8, duration: 3.4, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(spots[1], { rotation: 16, duration: 3, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      const medalGloss = medal?.querySelector('.cr-gloss-band');
      if (medalGloss) gsap.fromTo(medalGloss, { x: 0 }, { x: 300, duration: 0.8, repeat: -1, repeatDelay: 2.2, ease: 'power1.inOut' });
      const crownGloss = crown?.querySelector('.cr-gloss-band');
      if (crownGloss) gsap.fromTo(crownGloss, { x: 0 }, { x: 420, duration: 0.9, repeat: -1, repeatDelay: 2.4, delay: 1.2, ease: 'power1.inOut' });
      subBox?.querySelectorAll('.cr-gloss-band').forEach((band, index) =>
        gsap.fromTo(band, { x: 0 }, { x: 300, duration: 0.7, repeat: -1, repeatDelay: 3, delay: 0.5 + index * 0.25, ease: 'power1.inOut' }));
      gsap.to({}, {
        duration: 0.8,
        repeat: -1,
        onRepeat: () => {
          particles.sparkleAround(MEDAL_AT.x, MEDAL_AT.y, 190, 190, 2, GOLDS);
          particles.sparkleAround(HERO_AT.x, HERO_AT.y, 300, 260, 2, win ? GOLDS : LIGHT);
        },
      });
    });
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
  }, { scope: rootRef, dependencies: [outcome.result], revertOnUpdate: true });

  // 完成(時間が来た・● で 飛ばした):発表を 終わりまで進めて ゆっくりの動きへ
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

  const typeColor = TYPE_COLOR[getAttributeTheme(monster.attribute)] ?? TYPE_COLOR.neutral;
  return (
    // key:勝ち・負けが変わったら(開発者メニューで かち → まけ など)作り直す
    <main key={outcome.result} ref={rootRef} className={`screen result-screen card-result rs-screen rs-screen--${outcome.result}`}>
      <Backdrop />
      <div className="rs-shaker">
        <div className={`cr-rays rs-rays${win ? '' : ' cr-rays--soft'}`} aria-hidden="true" />
        <div className="cr-spot rs-spot--l" aria-hidden="true" />
        <div className="cr-spot rs-spot--r" aria-hidden="true" />
        <canvas className="cr-canvas rs-canvas--back" aria-hidden="true" />
        <p className="rs-eyebrow">けっか はっぴょう</p>
        <h1 className="rs-heading" aria-label={win ? 'しょうり！' : 'ナイスバトル！'}>
          <GoldText text={win ? 'しょうり！' : 'ナイスバトル！'} tone={win ? 'rainbow' : 'warm'} size={100} />
        </h1>
        {/* 左:自分のモンスター */}
        <div className={`cr-hero rs-hero${win ? ' cr-hero--gold' : ''}`} style={{ '--tc': typeColor } as CSSProperties}>
          <div className="cr-hero__aura" />
          {win && <div className="cr-hero__halo" />}
          <div className="cr-hero__body">
            <div className="cr-hero__card">
              <MonsterCard monster={monster} />
              <div className="cr-hero__shine" aria-hidden="true"><div className="cr-hero__gloss" /></div>
            </div>
            {win && <div className="cr-crown"><Crown /></div>}
          </div>
        </div>
        {/* まんなか:称号 */}
        <p className="rs-kicker">キミの <em>しょうごう</em>は…</p>
        <div className="rs-medal-stage" aria-hidden="true">
          <div className="rs-medal-rays" />
          <div className="rs-medal-glow" />
          <div className="rs-medal"><Medal title={main} /></div>
          <div className="rs-shock" />
        </div>
        <div className="rs-title" data-title={main.key}>
          <GoldText text={main.name} tone={main.key === 'king' ? 'rainbow' : 'gold'} size={66} />
        </div>
        <p className="rs-msg">{main.message}</p>
        {/* 右:戦績・ほかの称号 */}
        <ul className="rs-stats" aria-label="たたかいの けっか">
          {rows.map((row, index) => (
            <li key={row.label} className="rs-row">
              <span>{row.label}</span>
              {row.cpu ? (
                <span className="rs-cpu">
                  <span className="rs-cpu__image"><MonsterImage monster={outcome.cpu} /></span>
                  <strong>{outcome.cpu.name}</strong>
                </span>
              ) : (
                <strong><b data-row={index} data-value={row.value}>{row.value}</b>{row.tail}</strong>
              )}
            </li>
          ))}
        </ul>
        {subs.length > 0 && (
          <section className={`rs-subs${subs.length > 3 ? ' rs-subs--many' : ''}`} style={{ top: 196 + rows.length * 98 + 6 }} aria-label="ほかにも ゲット！">
            <h3>ほかにも ゲット！</h3>
            <ul>
              {subs.map((title) => (
                <li key={title.key} data-title={title.key}>
                  <Medal title={title} />
                  <span>{title.name}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <canvas className="cr-canvas rs-canvas--front" aria-hidden="true" />
      </div>
      <Deck knobs={{ center: { label: 'つぎへ', onClick: press, call: done } }} />
    </main>
  );
}
