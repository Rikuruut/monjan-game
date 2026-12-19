import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type RefObject } from 'react';
import { burstAt, chargeAt, createParticleFire, healAt, prepareImpactEmoji, stopParticleFire, type ParticleFire } from '../attackParticles';
import { getAttributeTheme, specialWord, type AttributeTheme } from '../attributes';
import type { GameSound, GameSoundOptions } from '../audio/gameAudio';
import { setBattleBgmFinisherGain, type BattleBgmSong } from '../audio/battleBgm';
import { SpecialCutin } from './SpecialCutin';
import { WaterFinisher } from './WaterFinisher';
import { NatureFinisher } from './NatureFinisher';
import { LightFinisher } from './LightFinisher';
import { ThunderFinisher } from './ThunderFinisher';
import { DarkFinisher, DarkVortex } from './DarkFinisher';
import { WindFinisher, WindTornado } from './WindFinisher';
import { EarthDebris, EarthFinisher } from './EarthFinisher';
import { FireFinisher } from './FireFinisher';
import { MashDuel } from './MashDuel';
import { AttackProjectile, impactField, ImpactBurst, ParticleLayer, preloadStyleArt, StyleStrike } from '../BattleEffects';
import { ImpactSequence } from './ImpactSequence';
import { attackDurationMs, attackStyleOf, leadHits } from './attackStyle';
import { HAND_META } from '../components/HandIcon';
import { Backdrop, Logo } from '../components/Scenery';
import { cx } from '../cx';
import type { JankenCard } from '../game/cards';
import { attackFromLegacy, attackIcons, hpFromLegacy, loadBattleConfig, type BattleConfig } from '../game/config';
import { isLastRound, tutorialStep, type BattleState, type Side } from '../game/engine';
import type { RandomSource } from '../game/logic';
import { assetUrl, usePadButtons } from '../integration';
import type { AttackStyle, Hand, Monster } from '../types';
import { cardLabel, CardView, FinisherArtContext, SealArt } from './CardView';
import { ClashStage } from './ClashStage';
import { FighterPanel } from './FighterPanel';
import { HandZone } from './HandGuide';
import { PackOpening } from './PackOpening';
import { EncounterIntro } from './EncounterIntro';
import { BossEncounter } from './BossEncounter';
import { bossIntroStyle } from './bossIntro';
import { TutorialGuideSpeech, tutorialCpuFocus, tutorialLine, TutorialPointer } from './TutorialGuide';
import { TutorialSpotlight } from './TutorialSpotlight';
import { TUTORIAL_TIPS } from '../game/tutorial';
import { cheerLines, NO_ACHIEVEMENTS, type BattleAchievements } from '../game/titles';
import { RoundEndCeremony } from './RoundEndCeremony';
import type { CeremonyBgm } from './ceremony';
import { useCardFx } from './useCardFx';
import type { CardDemoKind, ForcedResult } from './cardDev';
import { Flip, gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS, CARD_RARE_DRAW_EXTRA_MS, CARD_RARE_DRAW_PEAK_MS, CARD_RESET_DISCARD_S, CARD_RESET_STAGGER_S, CARD_SKILL_DRAW_STAGGER_S } from '../timings';
import { star3Burst } from './star3Fx';
import { PadText } from '../components/PadMark';
import {
  skillBlockedReason,
  useCardBattle,
  type CardBattleApi,
  type DamageShown,
  type GodPackLook,
  type HandItem,
  type Notice,
} from './useCardBattle';

type PlaySound = (sound: GameSound, options?: GameSoundOptions) => void;

// 必殺技のあいだの 戦闘の曲の 大きさ(ふだんの何倍か。0.25 ≒ -12dB。カットインの音・命中の音が 主役に 聞こえる大きさ)
const FINISHER_BGM_GAIN = 0.25;

/** カードバトルの結果(リザルト画面に渡す) */
export interface CardBattleOutcome {
  result: 'win' | 'lose';
  /** 何ターンで決着したか(全ラウンドの合計) */
  turns: number;
  /** 倒した相手の数 / 全部の相手の数 */
  defeated: number;
  rounds: number;
  playerHp: number;
  playerMaxHp: number;
  /** 最後に戦った相手 */
  cpu: Monster;
  /** 必殺技を使った */
  finisherUsed: boolean;
  /** 称号のための 実績(連打の MAX・合体の ★3・逆転。game/titles.ts) */
  achievements: BattleAchievements;
}

/** 試合の結果。turns は 全ラウンドの合計(省くと いまのラウンドだけ) */
export function outcomeOf(state: BattleState, cpu: Monster, turns = state.turn, achievements: BattleAchievements = NO_ACHIEVEMENTS): CardBattleOutcome {
  const won = state.roundResult === 'win';
  return {
    result: won ? 'win' : 'lose',
    turns,
    defeated: state.round - (won ? 0 : 1),
    rounds: state.config.rounds.length,
    playerHp: Math.max(0, state.player.hp),
    playerMaxHp: state.player.maxHp,
    cpu,
    finisherUsed: state.finisherUsed,
    achievements: { ...achievements },
  };
}

// カードの絵の中心の高さ(左右のモンスターを 0.8倍にしているので、main の 490 より上。cardbattle.css の .projectile の top と同じ)
const CARD_IMAGE_Y = 422;
// カードの絵の中心の 横の位置(左右のパネルを 画面のはしへ はなしたので、main の 510 / 1410 より外。cardbattle.css の上書きと同じ)
const CARD_CENTER_X = { player: 330, cpu: 1590, center: 960 } as const;

// ---- 場の ひとこと(1行目は短く大きく、くわしいことは2行目に小さく) ----

interface FieldCopy {
  main: string;
  sub?: string;
}

function noticeCopy(notice: Notice): FieldCopy {
  if (notice.type === 'merge') {
    return notice.cards.length === 1
      ? { main: 'がったい！', sub: `${cardLabel(notice.cards[0])} に なった` }
      : { main: 'まとめて がったい！', sub: `${notice.cards.length}まい つよく なった` };
  }
  if (notice.type === 'heal') return { main: 'かいふく！', sub: `HPが ${notice.amount} もどった` };
  if (notice.type === 'seal') return { main: `${HAND_META[notice.hand].label}を ふうじた！`, sub: 'あいては カードを だしなおした' };
  if (notice.type === 'skill-draw') return { main: 'カードを ひいた！', sub: `${notice.cards.length}まい ふえた` };
  if (notice.type === 'reset') return { main: 'いれかえ！', sub: `${notice.cards.length}まい ひきなおした` };
  if (notice.type === 'cpu-heal') return { main: 'あいての かいふく！', sub: `HPが ${notice.amount} もどった` };
  return { main: 'ここからは じぶんで！', sub: 'あいては グー・チョキ・パー を だしてくるよ' };
}

function fieldCopy(battle: CardBattleApi): FieldCopy | null {
  const { view, clash, notice, turnBanner, cpuStep, rendanWinner } = battle;
  if (view === 'notice' && notice) return noticeCopy(notice);
  if (view === 'cpu-turn') {
    return cpuStep === 'think'
      ? { main: 'あいての ターン', sub: 'カードを えらんでいる…' }
      : { main: 'カードを ふせた！', sub: 'なにを だしたかな？' };
  }
  if (view === 'player' && turnBanner) return { main: 'あなたの ターン！', sub: 'カードを えらぼう' };
  // じゃんけんと めくった結果は 見せ場(ClashStage)が出す
  if (!clash || !['rendan-result', 'attack', 'damage'].includes(view)) return null;
  if (tutorialStep(battle.state)?.seal) return null;
  // 連打が同じ数:いたみわけ(順番に 撃ち合う あいだも 出しつづける)
  if (clash.winner === 'rendan' && rendanWinner === 'none') return { main: 'いたみわけ！', sub: 'おたがいに はんぶん ダメージ' };
  if (clash.winner === 'rendan') return { main: 'あいこ！', sub: '★も おなじ！ れんだで しょうぶ' };
  const main = clash.winner === 'player' ? 'あなたの かち！' : 'あいての かち…';
  return clash.by === 'star' ? { main, sub: 'あいこ → ★が おおい ほうの かち' } : { main };
}

// 1行目の字の大きさ:場の円(直径 420px)の下のほうに1行で収まる大きさ(上限 46px)
function mainCopySize(text: string): number {
  return Math.min(46, Math.floor(400 / Math.max(1, [...text].length)));
}

function FieldCopyBand({ copy }: { copy: FieldCopy }) {
  return (
    // key で出しなおして、1回ずつ はねて出る
    <div key={copy.main + (copy.sub ?? '')} className="cb-copy" role="status" aria-live="assertive">
      <strong className="cb-copy__main" style={{ fontSize: `${mainCopySize(copy.main)}px` }}>{copy.main}</strong>
      {copy.sub && <span className="cb-copy__sub">{copy.sub}</span>}
    </div>
  );
}

// ---- 手札 ----

// 扇形の手札:1枚あたりの傾き(度)と、はしほど下げる量(真ん中からの枚数の2乗 × px)
const FAN_ANGLE = 6;
const FAN_DROP = 3;
// これより多い枠(カード +「しようずみ」)は 詰めて並べる(手札の上限は 7。2026年11月18日に 5 から)
const FAN_ROOMY_SLOTS = 6;
// 手札のカードの幅・となりとの重なり(cardbattle.css の .cb-card--hand・.cb-hand__cell と そろえる)
const HAND_CARD_W = 168;
const HAND_OVERLAP = 28;
// 詰めるときの 並び全体の幅の上限(真ん中 960 から左右に。左下の モンモン(指南)・音量の調整に かからない)
const HAND_MAX_W = 880;

// 舞台は 画面に合わせて縮めて映しているので、見た目の px(getBoundingClientRect)を 要素の px に直す倍率
function stageScale(el: HTMLElement): number {
  const box = el.getBoundingClientRect();
  return el.offsetWidth > 0 && box.width > 0 ? box.width / el.offsetWidth : 1;
}

/** 決定の1回目で 浮いた カードの真上の札(つぎの ● で だす・つかう) */
function ArmedTag({ skill }: { skill: boolean }) {
  return (
    <span className="cb-armed-tag" role="status" data-testid="armed-tag">
      <PadText text={skill ? 'もう一度 ● で 使う！' : 'もう一度 ● で 出す！'} />
    </span>
  );
}

/** ★3 を引いたときの粒の発射台(舞台の canvas)。CardBattle の useCardParticles から渡す */
type Sparkle = { fire: RefObject<ParticleFire | null>; canvas: RefObject<HTMLCanvasElement | null> };

function HandRow({ battle, sparkle }: { battle: CardBattleApi; sparkle?: Sparkle }) {
  const { state, view, items, cursor, armed, pairs, clash, notice, mergedFrom, drawnCards } = battle;
  const choosing = view === 'player';
  // 場に出したカードは、手札からは消して見せる(状態は 命中のところで入れかわる)
  const shown = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.card.id !== clash?.playerCard.id);
  // ペアが そろった カード(自分のターンの前に 自動で 合体する。そろってから 合体するまで ✨ の札で 知らせる)
  const mergeable = new Set(pairs.flat().map((card) => card.id));
  const skillUsed = state.player.skillsUsed >= state.config.skillPerTurn;
  // 合体で できたカード(同時に合成した全ペアの分)
  const newCardIds = new Set(notice?.type === 'merge' ? notice.cards.map((card) => card.id) : []);

  // 扇形:手札の並び(「しようずみ」の置き場も ふくむ)の真ん中からの位置で、少しずつ傾けて、はしほど下げる。
  // 6枠をこえたら(スキルの ドローで 7枚 など)、重なりを ふやして 傾きを へらし、HAND_MAX_W に おさめる
  const count = shown.length + (skillUsed ? 1 : 0);
  const crowded = count > FAN_ROOMY_SLOTS;
  const fanAngle = crowded ? (FAN_ANGLE * (FAN_ROOMY_SLOTS - 1)) / (count - 1) : FAN_ANGLE;
  const fanDrop = crowded ? (FAN_DROP * ((FAN_ROOMY_SLOTS - 1) / (count - 1)) ** 2) : FAN_DROP;
  const fan = (position: number) => {
    const offset = position - (count - 1) / 2;
    return { '--fan-angle': `${offset * fanAngle}deg`, '--fan-drop': `${offset * offset * fanDrop}px` } as CSSProperties;
  };
  const overlap = crowded ? Math.ceil(HAND_CARD_W - (HAND_MAX_W - HAND_CARD_W) / (count - 1)) : HAND_OVERLAP;
  const handStyle = { '--hand-overlap': `${overlap}px` } as CSSProperties;
  // リセットで すてたカード(演出のあいだだけ 写しを 元の位置から 落とす)
  const discarded = notice?.type === 'reset' ? notice.discarded : [];
  const usedOffset = skillUsed ? 1 : 0;

  // ---- 動き(GSAP の Flip):並びが変わったら(出した・ドロー・合成)、のこりのカードが すべって つめる。
  // 新しく来たカードは 右下(山札のほう)から飛んでくる。最初の手札は 1枚ずつ配る。
  // 合体は:ペアの2枚(の写し)が 浮いて 回りながら重なる → 光る → できたカードが ポンと出て ★が はずむ ----
  const sectionRef = useRef<HTMLElement>(null);
  const layoutKey = [skillUsed ? 'used' : '', ...shown.map(({ item }) => item.card.id)].join('|');
  const committedKeyRef = useRef<string | null>(null);
  const flipStateRef = useRef<Flip.FlipState | null>(null);
  // 並びが変わる前の、カードごとの位置(合体した2枚の写しを 元の場所から飛ばすため)
  const rectsRef = useRef<Map<string, DOMRect>>(new Map());
  // 描きかえる前(DOM が まだ前の並び)に、並びが変わるときだけ 位置を控える
  if (sectionRef.current && committedKeyRef.current !== null && committedKeyRef.current !== layoutKey && !flipStateRef.current) {
    const cells = sectionRef.current.querySelectorAll<HTMLElement>('.cb-hand__cell');
    flipStateRef.current = Flip.getState(cells);
    rectsRef.current = new Map([...cells].map((cell) => [cell.dataset.flipId ?? '', cell.getBoundingClientRect()]));
  }

  // 合体の演出(できたカードの枠 made に向かって、pair 組目の2枚の写しが寄って重なる。全ペア 同時に流す)
  const playMerge = (section: HTMLElement, made: Element, pair: number) => {
    const group = section.querySelector(`.cb-merge-fx[data-pair="${pair}"]`);
    if (!group) return;
    const ghosts = [...group.querySelectorAll<HTMLElement>('.cb-merge-fx__card')];
    const flash = group.querySelector('.cb-merge-fx__flash');
    const scale = stageScale(section);
    const base = section.getBoundingClientRect();
    const local = (rect: DOMRect) => ({ x: (rect.left - base.left) / scale, y: (rect.top - base.top) / scale });
    const target = local(made.getBoundingClientRect());
    const meetY = target.y - 150;
    const tl = gsap.timeline();
    gsap.set(made, { opacity: 0 });
    ghosts.forEach((ghost, i) => {
      const from = rectsRef.current.get(mergedFrom?.[pair]?.[i] ?? '');
      const start = from ? local(from) : target;
      const side = i === 0 ? -1 : 1;
      gsap.set(ghost, { left: 0, top: 0, x: start.x, y: start.y, rotation: 0, opacity: 1 });
      tl.to(ghost, { x: target.x + side * 60, y: meetY, rotation: side * 12, scale: 1.08, duration: 0.3, ease: 'power2.out' }, 0)
        .to(ghost, { x: target.x, y: meetY, rotation: side * 360, scale: 0.9, duration: 0.4, ease: 'power2.in' }, 0.32);
    });
    tl.to(ghosts, { opacity: 0, duration: 0.08 }, 0.72);
    if (flash) {
      tl.fromTo(flash, { x: target.x, y: meetY, scale: 0.2, opacity: 1 }, { scale: 2.4, opacity: 0, duration: 0.45, ease: 'power2.out' }, 0.7);
    }
    tl.fromTo(made, { opacity: 0, y: -150, scale: 1.5 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(2.2)' }, 0.74);
    // ★が「カチッ」と増える
    const badge = made.querySelector('.cb-card__badge');
    if (badge) tl.fromTo(badge, { scale: 2.2, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.45, ease: 'elastic.out(1, 0.35)' }, 1.0);
  };

  // 山札から引く(CARD_DRAW_MS の中で 約 1.1 秒):いちばん上の裏向きのカードが 浮いて 横につぶれる(めくる)→
  // 引いたカードが 山札の位置から 表向きに ひらきながら トレイの上へ 大きく せり上がる → 少し見せる → 手札の自分の位置へ
  // delay:スキルの ドロー・リセットで 何枚か引くときの 時間差(秒)。待つあいだは 見せない
  // ★3 は 山札で 赤金に光ってから めくれ、せり上がった所で もう一段 大きく はじけて(star3Fx.ts)、CARD_RARE_DRAW_EXTRA_MS 長く見せる
  // (2026年12月11日 依頼者と決めた「中」。音は useTurnFlow.ts の playRareDraws が 同じ時刻に鳴らす)
  const drawFromDeck = (cell: HTMLElement, deck: HTMLElement, delay = 0) => {
    const star3 = cell.querySelector('.cb-card--star3') !== null;
    const sealDraw = cell.querySelector('.cb-hand__slot--seal-draw') !== null;
    const hold = sealDraw ? CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS / 1000 : star3 ? CARD_RARE_DRAW_EXTRA_MS / 1000 : 0;
    const peak = CARD_RARE_DRAW_PEAK_MS / 1000;
    const scale = stageScale(cell);
    const box = cell.getBoundingClientRect();
    const pile = deck.getBoundingClientRect();
    // 封じ手は山札から来た実物を盤面の中央に一度止め、そのまま手札へ送る。
    const stage = sealDraw ? cell.closest('.cb-screen')?.getBoundingClientRect() : null;
    const dx = (pile.left + pile.width / 2 - (box.left + box.width / 2)) / scale;
    const dy = (pile.top + pile.height / 2 - (box.top + box.height / 2)) / scale;
    // 山札のカード(124×166)と 手札のカード(168×226)の 大きさの比
    const small = 124 / 168;
    const top = deck.querySelector('.cb-deck__card:last-child');
    // 山札で めくれる(0.15秒)まで 隠しておく。下の fromTo は immediateRender: false にして、順番が来るまで 何も描かない
    gsap.set(cell, { opacity: 0 });
    const tl = gsap.timeline({ delay });
    if (top) {
      // ★3 は めくる前に 裏のカードが 赤金に光る(予告)
      if (star3) tl.call(() => top.classList.add('cb-deck__card--star3'), undefined, 0).call(() => top.classList.remove('cb-deck__card--star3'), undefined, 0.3);
      tl.to(top, { y: -22, scaleX: 0, duration: 0.15, ease: 'power1.in' }, 0)
        .set(top, { clearProps: 'transform' }, 0.16);
    }
    // 引いているあいだは 手札の うす暗さ(.cb-hand--locked)を かけない
    tl.call(() => cell.classList.add('cb-hand__cell--drawing'), undefined, 0)
      .set(cell, { zIndex: 10 }, 0)
      .fromTo(cell, { x: dx, y: dy - 22, scaleX: 0, scaleY: small, rotation: 0, opacity: 1 }, { scaleX: small, duration: 0.12, ease: 'power1.out', immediateRender: false }, 0.15)
      .to(cell, {
        x: stage ? (stage.left + stage.width / 2 - box.left - box.width / 2) / scale : dx * 0.45,
        y: stage ? (stage.top - box.top - box.height / 2) / scale + 430 : -210,
        scale: sealDraw ? 1.85 : 1.3,
        duration: 0.3,
        ease: 'back.out(1.4)',
      }, 0.27);
    if (star3) {
      // 頂点で つぶれて もう一段 大きく はずむ + 光の輪・放射・「★3 だ！」・粒
      tl.call(() => star3Burst(cell, { fire: sparkle?.fire.current, canvas: sparkle?.canvas.current }), undefined, peak)
        .to(cell, { scaleX: 1.52, scaleY: 1.36, duration: 0.07, ease: 'power1.out' }, peak)
        .to(cell, { scaleX: 1.45, scaleY: 1.45, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, peak + 0.07);
    }
    tl.to(cell, { x: 0, y: 0, scale: 1, duration: 0.3, ease: 'power2.inOut' }, 0.92 + hold)
      .set(cell, { clearProps: 'zIndex' })
      .call(() => cell.classList.remove('cb-hand__cell--drawing'));
  };

  useGSAP(() => {
    const section = sectionRef.current;
    if (!section) return;
    const cells = section.querySelectorAll<HTMLElement>('.cb-hand__cell');
    const first = committedKeyRef.current === null;
    committedKeyRef.current = layoutKey;
    if (first) {
      gsap.from(cells, { y: 260, rotation: gsap.utils.wrap([-16, 16]), opacity: 0, duration: 0.5, ease: 'back.out(1.6)', stagger: 0.07 });
      return;
    }
    const state = flipStateRef.current;
    flipStateRef.current = null;
    if (!state) return;
    // リセット:すてたカードの写しを 元の位置に置いて、くるくる回りながら 下へ落とす
    if (view === 'notice' && notice?.type === 'reset') {
      const scale = stageScale(section);
      const base = section.getBoundingClientRect();
      section.querySelectorAll<HTMLElement>('.cb-reset-fx__card').forEach((ghost, i) => {
        const from = rectsRef.current.get(ghost.dataset.cardId ?? '');
        if (!from) {
          gsap.set(ghost, { opacity: 0 });
          return;
        }
        const side = i % 2 === 0 ? -1 : 1;
        gsap.timeline()
          .set(ghost, { x: (from.left - base.left) / scale, y: (from.top - base.top) / scale, rotation: 0, opacity: 1 })
          .to(ghost, { y: '-=40', duration: 0.12, ease: 'power1.out' }, i * 0.04)
          .to(ghost, { y: '+=420', rotation: side * (40 + i * 12), opacity: 0, duration: CARD_RESET_DISCARD_S, ease: 'power2.in' }, 0.12 + i * 0.04);
      });
    }
    // 出した:手札にあった位置から、裏向きのカードが 場の自分の枠へ 弧をえがいて飛び、つぶれて着地(相手の ふせる と同じ動き)
    if (view === 'place' && clash) {
      const fly = section.closest('.cb-screen')?.querySelector<HTMLElement>('.cb-field__fly--player');
      const from = rectsRef.current.get(clash.playerCard.id);
      if (fly && from) {
        const scale = stageScale(fly);
        const box = fly.getBoundingClientRect();
        const dx = (from.left + from.width / 2 - (box.left + box.width / 2)) / scale;
        const dy = (from.top + from.height / 2 - (box.top + box.height / 2)) / scale;
        gsap.timeline()
          .fromTo(
            fly,
            // 手札のカード(168×226)の大きさから、場のカード(124×166)へ
            { x: dx, y: dy, rotation: 0, scale: 1.35 },
            {
              keyframes: [
                { x: dx * 0.45, y: dy * 0.5 - 120, rotation: 10, scale: 1.2, duration: 0.3, ease: 'power1.out' },
                { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.24, ease: 'power2.in' },
              ],
            },
          )
          .to(fly, { scaleX: 1.14, scaleY: 0.84, duration: 0.06, ease: 'power1.out' })
          .to(fly, { scaleX: 1, scaleY: 1, duration: 0.35, ease: 'elastic.out(1, 0.4)' });
      }
    }
    // 合体でできたカードは Flip に まかせず、合体の演出の中で 出す(Flip が 先に見せてしまうので)
    const made = [...cells].filter((cell) => cell.querySelector('.cb-hand__slot--new'));
    if (notice?.type === 'merge') {
      made.forEach((cell) => {
        const pair = notice.cards.findIndex((card) => card.id === cell.dataset.flipId);
        if (pair >= 0) playMerge(section, cell, pair);
      });
    }
    const deck = section.closest('.cb-screen')?.querySelector<HTMLElement>('.cb-deck__pile') ?? null;
    // スキルの ドロー・リセットで引いたカードも Flip に まかせない:Flip は 0.4秒で終わるときに 触ったカードの見た目を元にもどすので、
    // まだ順番が来ていない(隠している)カードが 先に手札に見えてしまう(2026年11月18日 依頼者が見つけた)。
    // 描いた直後(色をぬる前)に隠して、山札から引く動きだけで出す
    // ターンのはじめの ドローも 同じ(手札が少ないと 何枚か引く。2026年11月30日):スキルの ドローと同じ 時間差で 1枚ずつ
    const skillDrawn = view === 'notice' && (notice?.type === 'skill-draw' || notice?.type === 'reset') ? notice : null;
    const turnDrawn = view === 'draw' && drawnCards.length > 0 ? drawnCards : null;
    const order = skillDrawn ? skillDrawn.cards.map((card) => card.id) : turnDrawn ? turnDrawn.map((card) => card.id) : [];
    const incoming = [...cells].filter((cell) => order.includes(cell.dataset.flipId ?? ''));
    if ((skillDrawn || turnDrawn) && incoming.length > 0) {
      gsap.set(incoming, { opacity: 0 });
      // リセットは すてたカードが 落ちてから。引いた順(イベントの並び)に 1枚ずつ
      const start = skillDrawn?.type === 'reset' ? CARD_RESET_DISCARD_S : 0;
      const stagger = skillDrawn?.type === 'reset' ? CARD_RESET_STAGGER_S : CARD_SKILL_DRAW_STAGGER_S;
      incoming.forEach((cell) => {
        const delay = start + Math.max(0, order.indexOf(cell.dataset.flipId ?? '')) * stagger;
        if (deck) drawFromDeck(cell, deck, delay);
        else gsap.to(cell, { opacity: 1, duration: 0.3, delay });
      });
    }
    Flip.from(state, {
      targets: [...cells].filter((cell) => !made.includes(cell) && !incoming.includes(cell)),
      duration: 0.4,
      ease: 'power3.out',
      onEnter: (drawn) => {
        if (!drawn.length) return;
        // ターンのはじめの ドロー:山札から引く
        if (view === 'draw' && deck) {
          drawn.forEach((cell) => drawFromDeck(cell as HTMLElement, deck));
          return;
        }
        gsap.fromTo(
          drawn,
          { x: 260, y: 240, rotation: 28, opacity: 0 },
          { x: 0, y: 0, rotation: 0, opacity: 1, duration: 0.5, ease: 'back.out(1.5)', stagger: 0.08 },
        );
      },
    });
  }, { scope: sectionRef, dependencies: [layoutKey] });

  // カーソルを動かした・決定の1回目:えらんだカードが 少し つぶれて はずむ(small の段。揺れは なし)
  useGSAP(() => {
    if (!choosing) return;
    const card = sectionRef.current?.querySelector('.cb-hand__slot--selected .cb-card');
    if (!card) return;
    const squash = armed ? { scaleX: 1.12, scaleY: 0.86 } : { scaleX: 1.06, scaleY: 0.94 };
    gsap.fromTo(card, squash, { scaleX: 1, scaleY: 1, duration: armed ? 0.5 : 0.35, ease: 'elastic.out(1, 0.4)' });
  }, { scope: sectionRef, dependencies: [cursor, armed, choosing] });

  // 同じ種類が複数あっても、説明するのは左端の1枚だけ。
  const tipId = view === 'tutorial-tip' ? battle.tipId : null;
  const tipIndex = tipId ? items.findIndex(({ card }) => card.kind === 'skill' && 'skill-' + card.skill === tipId) : -1;

  const slotFor = ({ item, index }: { item: HandItem; index: number }, position: number) => {
    const { card } = item;
    const selected = choosing && index === cursor;
    return (
      // 外の枠(.cb-hand__cell)は 並びの位置だけ(Flip が動かす)。中の .cb-hand__slot が 扇形の傾き・持ち上げ(CSS)
      // data-skill:スキルの その時の説明(TUTORIAL_TIPS)が このカードを 照らすための印
      <div key={card.id} className="cb-hand__cell" data-flip-id={card.id} data-skill={card.kind === 'skill' ? card.skill : undefined}>
        <div
          style={fan(position + usedOffset)}
          className={cx(
            'cb-hand__slot',
            index === tipIndex && 'cb-hand__slot--tip',
            selected && 'cb-hand__slot--selected',
            selected && armed && 'cb-hand__slot--armed',
            // 指南で えらばせる カード(光って 目印になる)
            index === battle.guideIndex && 'cb-hand__slot--guide',
            newCardIds.has(card.id) && 'cb-hand__slot--new',
            battle.tutorial?.seal && card.kind === 'skill' && card.skill === 'seal' &&
              (view === 'draw' || view === 'cpu-turn') && 'cb-hand__slot--seal-draw',
            skillBlockedReason(state, card) && 'cb-hand__slot--blocked',
          )}
          data-testid={`hand-item-${index}`}
          aria-current={selected ? 'true' : undefined}
        >
          <CardView card={card} />
          {tipId && index === tipIndex && <TutorialSpotlight text={TUTORIAL_TIPS[tipId].text} />}
          {/* 指南:押させる カードの 水色の ▼ */}
          {index === battle.guideIndex && <TutorialPointer battle={battle} />}
          {/* 指南では モンモンが 2回目の決定を 案内する。 */}
          {selected && armed && !battle.tutorial && <ArmedTag skill={card.kind === 'skill'} />}
          {/* ペアが そろった カード:合体するまで 小さな札(どれと どれが がったいするかが わかる) */}
          {mergeable.has(card.id) && <span className="cb-pair-tag" aria-label="がったい できる">✨</span>}
        </div>
      </div>
    );
  };

  // 合体の写し:ペアごとに 合体した2枚(★が1つ下の 同じ手)を、演出のあいだだけ 手札の上に出す
  const mergeGhosts = notice?.type === 'merge' && mergedFrom
    ? notice.cards.map((card) => ({ ...card, star: Math.max(1, card.star - 1) as JankenCard['star'] }))
    : [];

  return (
    <section ref={sectionRef} className={cx('cb-hand', choosing ? 'cb-hand--choosing' : 'cb-hand--locked', battle.guideIndex >= 0 && 'cb-hand--tutorial')} style={handStyle} aria-label="じぶんの てふだ">
      {/* スキルを使ったターンは、置き場所が「しようずみ」になる */}
      {skillUsed && (
        <div className="cb-hand__cell" data-flip-id="used">
          <div className="cb-hand__slot cb-hand__slot--used" style={fan(0)} aria-label="スキルは しようずみ">
            <span className="cb-used">スキル<br />しようずみ</span>
          </div>
        </div>
      )}
      {shown.map((entry, position) => slotFor(entry, position))}
      {mergeGhosts.map((ghost, pair) => (
        <div key={ghost.id} className="cb-merge-fx" data-pair={pair} aria-hidden="true">
          <div className="cb-merge-fx__card"><CardView card={ghost} /></div>
          <div className="cb-merge-fx__card"><CardView card={ghost} /></div>
          <span className="cb-merge-fx__flash" />
        </div>
      ))}
      {discarded.length > 0 && (
        <div className="cb-reset-fx" aria-hidden="true">
          {discarded.map((card) => (
            <div key={card.id} className="cb-reset-fx__card" data-card-id={card.id}><CardView card={card} /></div>
          ))}
        </div>
      )}
    </section>
  );
}

// ---- 相手の手札 ----

// 封じ手の鎖が 割れる長さ(cardbattle.css の .cb-chain--break と そろえる)
const CHAIN_BREAK_MS = 700;

const CpuHand = memo(function CpuHand({
  state,
  clash,
  revealed,
  view,
  focus,
}: {
  state: BattleState;
  clash: CardBattleApi['clash'];
  revealed: boolean;
  view: CardBattleApi['view'];
  /** 指南のあいだ、水色の ふちで 示す(相手の手が 1つだけ なのを モンモンが 話す) */
  focus: boolean;
}) {
  const sealed = state.cpu.sealedHand;
  // 封じ手は 命中のところで解ける(engine の closeTurn)。鎖は ターンの終わり(ドロー)まで残して、そこで パキッと割る(設計書8章)
  const [leftover, setLeftover] = useState<Hand | null>(null);
  const [breaking, setBreaking] = useState(false);
  const prevSealRef = useRef(sealed);
  useEffect(() => {
    if (prevSealRef.current && !sealed) setLeftover(prevSealRef.current);
    prevSealRef.current = sealed;
  }, [sealed]);
  useEffect(() => {
    if (!leftover || !['draw', 'notice', 'cpu-turn', 'round-end'].includes(view)) return;
    setBreaking(true);
    const timer = window.setTimeout(() => {
      setLeftover(null);
      setBreaking(false);
    }, CHAIN_BREAK_MS);
    return () => window.clearTimeout(timer);
  }, [leftover, view]);
  const chained = sealed ?? leftover;
  return (
    <div className={cx('cb-cpu-hand', focus && 'cb-cpu-hand--tutorial')} aria-label="あいての てふだ">
      {/* うっすら桃色の暗い板。見出しは 板の上のふち(読み上げは 上の aria-label) */}
      <p className="cb-cpu-hand__title" aria-hidden="true">あいての てふだ</p>
      {view === 'notice' && sealed && (
        <div className="cb-tour__hole cb-tour__hole--seal" data-testid="seal-spotlight" aria-hidden="true" />
      )}
      <div className="cb-cpu-hand__cards">
        {state.cpu.hand.map((card: JankenCard, index) => (
          // --i:相手のターンに 1枚ずつ ずらして ゆらす
          <div
            key={card.id}
            className={cx('cb-cpu-hand__slot', card.hand === chained && !breaking && 'cb-cpu-hand__slot--sealed')}
            style={{ '--i': index } as CSSProperties}
          >
            <CardView
              card={card}
              hideStar
              size="small"
              // めくったあとは、出したカードを うすくする(どれを出したかが わかる)
              className={cx(revealed && card.id === clash?.cpuCard.id && 'cb-card--used')}
            />
            {card.hand === sealed && <span className="cb-chain" aria-label="ふうじられている"><SealArt /></span>}
            {/* 解けた鎖:ターンの終わりまで残し、左右に割れて 飛んでいく */}
            {!sealed && card.hand === leftover && (
              <span className={cx('cb-chain', 'cb-chain--left', breaking && 'cb-chain--break')} aria-hidden="true">
                <i><SealArt /></i>
                <i><SealArt /></i>
                {breaking && <b className="cb-chain__spark">✦</b>}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
});

function BattleMashDuel({ counter, ...props }: Omit<ComponentProps<typeof MashDuel>, 'playerCount'> & { counter: CardBattleApi['mash'] }) {
  const count = useSyncExternalStore(counter.subscribe, counter.read);
  return <MashDuel {...props} playerCount={count} />;
}

// ---- 攻撃の粒(main の BattleScreen.tsx の useParticleFx と同じ作り) ----

/** 攻撃で 攻撃する側に粒をため、命中で当たった側に はじけさせる。粒を描く canvas の ref を返す */
function useCardParticles(
  view: CardBattleApi['view'],
  damage: DamageShown | null,
  themes: Record<Side, AttributeTheme>,
  notice: Notice | null,
  guidedAttack: boolean,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fireRef = useRef<ParticleFire | null>(null);
  useEffect(() => {
    if (canvasRef.current) fireRef.current = createParticleFire(canvasRef.current, { centerY: CARD_IMAGE_Y, centerX: CARD_CENTER_X, useWorker: true });
    return () => {
      stopParticleFire(fireRef.current);
      fireRef.current = null;
    };
  }, []);
  useEffect(() => {
    const fire = fireRef.current;
    if (!fire || !damage || damage.finisherTheme || guidedAttack || (damage.finisher && prefersReducedMotion())) return;
    const attacker: Side = damage.target === 'cpu' ? 'player' : 'cpu';
    const theme = themes[attacker];
    if (view === 'attack') {
      chargeAt(fire, attacker, theme);
      // 必殺技は、ためを2回重ねる
      if (damage.finisher) chargeAt(fire, attacker, theme);
    } else if (view === 'damage') {
      const dir = attacker === 'player' ? 1 : -1;
      burstAt(fire, damage.target, theme, { dir, power: damage.power, final: damage.final, finisher: damage.finisher });
    }
  }, [view, damage, guidedAttack]);
  // 回復:回復した側の足もとから 粒が立ちのぼる
  useEffect(() => {
    if (notice?.type === 'heal') healAt(fireRef.current, 'player');
    else if (notice?.type === 'cpu-heal') healAt(fireRef.current, 'cpu');
  }, [notice]);
  return { canvasRef, fireRef };
}

/**
 * カードバトルの画面(戦闘システム設計書 12章)。1体目(はじめの2ターンは 指南)→ ボス を通しで戦う(ラウンドの数は config.rounds)。
 * 配置:上に細い帯 / 左右のはしに モンスター / 真ん中に 相手の手札・場の円と2枚・場の ひとこと /
 * 下に 手札のゾーン(説明と案内の1行 + 手札)(cardbattle.css)
 */
export function CardBattle({
  player,
  cpu,
  config,
  playSound,
  opponents,
  random,
  setup,
  packIntro = false,
  round = 1,
  onFinish,
  demo,
  forced,
  godPack,
  encounter,
  autoplay,
  onCeremonyBgm,
  onBattleBgm,
}: {
  player: Monster;
  /** 相手(opponents がないときは どのラウンドも この相手) */
  cpu: Monster;
  /** ラウンドごとの相手(1体目・ボス) */
  opponents?: Monster[];
  config: BattleConfig;
  /** パック選びなしでも はじめに エンカウントを出す(開発者メニュー。パック選びのあとは いつも出る) */
  encounter?: boolean;
  /** はじめるラウンド(1から。1 = 1体目・2 = ボス。開発者メニュー・`?round=`) */
  round?: number;
  playSound: PlaySound;
  random?: RandomSource;
  /** パックを開けたあとの状態を差しかえる(テスト・開発者メニュー用) */
  setup?: (state: BattleState) => BattleState;
  /** ラウンドのはじめに パック選び・開封を出す(本番。テストは 既定の false で すぐ戦闘から) */
  packIntro?: boolean;
  /** 試合の終わり(全クリア・負け)の帯で「つぎへ」(リザルトへ)。ないときは「もういちど」(テスト・開発用) */
  onFinish?: (outcome: CardBattleOutcome) => void;
  /** 開発者メニューの「演出を見る」(手札は setup で用意する) */
  demo?: CardDemoKind | null;
  /** 開発者メニューの「勝ち負けを決める」 */
  forced?: ForcedResult;
  /** 開発者メニューの「ゴッドパック」(パック選びで かならず出す) */
  godPack?: GodPackLook | null;
  /** 開発者メニューの「通しの自動プレイ」(card/autoplay.ts) */
  autoplay?: boolean;
  /** 決着の演出で 勝ち・負けの曲に かえる(App の BGM) */
  onCeremonyBgm?: (track: CeremonyBgm) => void;
  /** いま流す 戦闘の曲(ボス戦は boss。ボスの登場の 警告のあいだは silent)。App の BGM */
  onBattleBgm?: (song: BattleBgmSong | 'silent') => void;
}) {
  const battle = useCardBattle({
    config,
    playerAttack: attackFromLegacy(player.attack, config),
    // 最大 HP は カードの ♥ の数から(印刷カードと そろえる)
    playerHp: hpFromLegacy(player.hp, config),
    random,
    playSound,
    attributes: { player: player.attribute, cpu: cpu.attribute },
    opponentAttributes: opponents?.map((monster) => monster.attribute),
    // 攻撃の型(design/attack-style.md)。開発者メニューの 見くらべも ここで(attackStyle.ts)
    attackStyles: { player: attackStyleOf(player), cpu: attackStyleOf(cpu) },
    opponentAttackStyles: opponents?.map(attackStyleOf),
    startRound: round,
    setup,
    packIntro,
    onFinish: onFinish && ((ended, turns, achievements) => onFinish(outcomeOf(ended, opponents?.[ended.round - 1] ?? cpu, turns, achievements))),
    onCeremonyBgm,
    demo,
    forced,
    godPack,
    encounter,
    autoplay,
    // 最後のラウンド(ボス。2ラウンド以上のとき)だけ ボスの登場。しかたは ボスの id で(card/bossIntro.ts)
    roundBossStyles: config.rounds.map((_, index) =>
      config.rounds.length > 1 && index === config.rounds.length - 1 ? bossIntroStyle(opponents?.[index] ?? cpu) : null),
  });
  const { state, view, clash, damage, mash, cpuMash, rendanWinner, notice, finisherHit, finisherDecision } = battle;
  usePadButtons(battle.press);
  // いまのラウンドの相手(ラウンドごとに かわる)
  const opponent = opponents?.[state.round - 1] ?? cpu;
  const roundCount = state.config.rounds.length;
  // 最後のラウンド(ボス。1ラウンドだけのときは ボスと呼ばない)
  const boss = roundCount > 1 && isLastRound(state);
  useEffect(() => { window.monjanOps?.stage(boss ? 'boss' : 'battle'); }, [boss]);
  // 戦闘の曲(2026年12月14日。依頼者が入れた ボス戦の曲):1体目までは battle、ボス戦は boss。
  // ボスの登場は 警告(警報が鳴る flash の段)のあいだ 曲を止めて、着地(cpu の段)から ボスの曲。飛ばしたら すぐ
  const bgmSong: BattleBgmSong | 'silent' = !boss
    ? 'battle'
    : view === 'encounter' && battle.encounterStep === 'flash' ? 'silent' : 'boss';
  useEffect(() => {
    onBattleBgm?.(bgmSong);
  }, [bgmSong, onBattleBgm]);

  const themes: Record<Side, AttributeTheme> = { player: getAttributeTheme(player.attribute), cpu: getAttributeTheme(opponent.attribute) };
  const guideLine = tutorialLine(battle);
  const guideResult = view === 'reveal' && (guideLine !== null || Boolean(battle.tutorial?.seal));
  const guideAttack = view === 'attack' && guideLine !== null;
  const guideHp = view === 'damage' && guideLine !== null;
  const { canvasRef, fireRef } = useCardParticles(view, damage, themes, notice, guideAttack || guideHp);
  const striking = view === 'attack' || view === 'damage';
  const cutin = view === 'finisher' || view === 'finisher-ready';
  const finisherActive = cutin || (striking && finisherHit);
  // 必殺技のあいだは 戦闘の曲(ボス戦は ボスの曲)を 小さくして 流したままにする
  // (2026年12月15日。依頼者と決めた。それまでは 2.8秒で 無音にしていた)。とどめのあとは 決着の演出が 曲を決める
  useEffect(() => {
    if (!finisherActive) return;
    setBattleBgmFinisherGain(FINISHER_BGM_GAIN);
    return () => setBattleBgmFinisherGain(1);
  }, [finisherActive]);
  const finisherField = finisherActive ? impactField(themes.player) : null;
  const attacker: Side | null = damage ? (damage.target === 'cpu' ? 'player' : 'cpu') : null;
  // 攻撃の型(なければ これまでの突進と飛び道具)と 攻撃の段の長さ
  const styles: Record<Side, AttackStyle | null> = { player: attackStyleOf(player), cpu: attackStyleOf(opponent) };
  const finisherTheme = striking ? damage?.finisherTheme : undefined;
  const attackStyle = damage?.style ?? null;
  // 型の絵は 戦いのはじめ(相手が かわったときも)に 自分と相手の分だけ 先に読む
  useEffect(() => {
    preloadStyleArt(styles.player, themes.player, true);
    preloadStyleArt(styles.cpu, themes.cpu);
    return prepareImpactEmoji([themes.player, themes.cpu]);
  }, [styles.player, styles.cpu, themes.player, themes.cpu]);
  const art = striking ? damage?.art : null;
  const attackMs = attackDurationMs(attackStyle, damage?.finisher ?? false, damage?.power ?? 1, finisherTheme);
  const lead = attackStyle && damage && !damage.finisher ? leadHits(attackStyle, damage.power) : [];
  // 最初の一撃で踏み込み、連撃を終えるまで前で構える。
  const firstHitMs = attackMs - (lead[0] ?? 0);
  // 相手のカードが おもてになっている(ぽん!のあと)
  const revealed = clash !== null && view !== 'place' && view !== 'janken';
  const decided = revealed && clash.winner !== 'rendan'
    ? clash.winner
    : ['rendan-result', 'attack', 'damage'].includes(view) && rendanWinner !== 'none' ? rendanWinner : null;
  const copy = fieldCopy(battle);
  // 手札を出すか(パック選び・エンカウント・はじめの説明 のあいだは出さない。終わったら 配る)
  const handShown = view !== 'pack' && view !== 'encounter';
  // 立て札の横の ターンの札(相手のターン:考えている・相手のスキル / 自分のターン:えらぶ・自分のスキル)
  const turnSide: Side | null = view === 'cpu-turn' || (view === 'notice' && notice?.type.startsWith('cpu-'))
    ? 'cpu'
    : view === 'player' || view === 'notice' ? 'player' : null;
  // じゃんけんの見せ場を出しているあいだ(場の小さなカードは隠す)
  const staging = clash !== null && (view === 'janken' || view === 'reveal');
  // 当たりの揺れ(main と同じ 1〜3。必殺技は いちばん強い special)
  const shake = damage ? (damage.finisher ? 'special' : damage.power) : null;
  // 手ざわり(ヒットストップ・揺れ・のけぞり・はずみ。GSAP)。揺れの class は テストと これまでの目印のため残し、動きは useCardFx が出す
  const rootRef = useRef<HTMLElement>(null);
  useCardFx(rootRef, battle, turnSide);
  // 必殺技カードの絵(自分のモンスター)と 下の名前(タイプの技の言葉)
  const finisherArt = useMemo(() => ({ image: player.image, word: specialWord(player.attribute) }), [player.image, player.attribute]);

  return (
    <FinisherArtContext.Provider value={finisherArt}>
    <main
      ref={rootRef}
      style={finisherTheme ? { '--element-attack-ms': `${attackMs}ms` } as CSSProperties : undefined}
      className={cx(
        'screen',
        'battle-screen',
        'cb-screen',
        `cb-screen--${view}`,
        guideLine && 'cb-screen--guided',
        view === 'draw' && battle.tutorial?.seal && 'cb-screen--seal-draw',
        guideResult && 'cb-screen--guide-result',
        guideResult && clash?.winner === 'rendan' && 'cb-screen--guide-tie',
        guideHp && 'cb-screen--guide-hp',
        view === 'cpu-turn' && `cb-screen--cpu-${battle.cpuStep}`,
        notice && `cb-screen--notice-${notice.type}`,
        // main と同じ:攻撃のあいだは 画面のふちが 攻撃した側のタイプの色(effects.css)
        view === 'attack' && 'battle-screen--attack',
        view === 'attack' && attacker && `battle-screen--attack-${themes[attacker]}`,
        view === 'damage' && 'battle-screen--impact',
        striking && damage?.final && 'battle-screen--final-blow',
        // 必殺技:飛び道具・命中・ダメージの数字を特大に
        finisherActive && 'battle-screen--special',
        finisherTheme && 'cb-screen--element-finisher',
        finisherTheme && `cb-screen--${finisherTheme}-finisher`,
        finisherActive && `battle-screen--special-${themes.player}`,
      )}
    >
      <Backdrop />
      {striking && finisherHit && (
        <div className={`cb-finisher-field special-cutin--${themes.player}`} aria-hidden="true">
          {finisherField && <img src={finisherField} alt="" draggable={false} />}
          {finisherTheme === 'dark' && <DarkVortex />}
          {finisherTheme === 'wind' && <WindTornado />}
          {finisherTheme === 'earth' && view === 'damage' && <EarthDebris />}
        </div>
      )}
      {/* 卓の上の置き場(自分・相手のマットと 場の台)。位置は UI に合わせて CSS で描く(cardbattle.css の .cb-mat) */}
      <div className="cb-mats" aria-hidden="true">
        <span className="cb-mat cb-mat--player" />
        <span className="cb-mat cb-mat--cpu" />
        <span className="cb-mat cb-mat--field" />
      </div>
      {/* 上の帯(細い1行):左に ロゴ・何たいめ(●○○)・ターン、まんなかに だれの ターンか */}
      <div className="battle-topbar cb-topbar">
        <div className="cb-topbar__left">
          <Logo className="battle-logo cb-topbar__logo" />
          <span className="cb-topbar__round" aria-label={boss ? 'ボス' : `${state.round}たいめ`}>
            <span className="cb-topbar__dots" aria-hidden="true">
              {Array.from({ length: roundCount }, (_, i) => (
                <i key={i} className={cx('cb-topbar__dot', i < state.round && 'cb-topbar__dot--on')} />
              ))}
            </span>
            {boss ? 'ボス' : `${state.round}たいめ`}
          </span>
          <span className="round-chip cb-topbar__turn">ターン <b>{state.turn}</b></span>
        </div>
        {turnSide && !battle.tutorial && (
          <span key={turnSide} className={`cb-turn-chip cb-turn-chip--${turnSide}`} role="status">
            {turnSide === 'cpu' ? 'あいての ターン' : 'あなたの ターン'}
          </span>
        )}
      </div>

      <div
        className={cx(
          'battlefield',
          view === 'damage' && shake !== null && `battlefield--shake-${shake}`,
          view === 'finisher' && 'battlefield--shake-special',
        )}
      >
        {art && damage && attackStyle && attacker && (
          <ImpactSequence art={art} theme={themes[attacker]} target={damage.target} style={attackStyle} power={damage.power}
            duration={attackMs} hit={view === 'damage'} finisher={damage.finisher} />
        )}
        <FighterPanel
          monster={player}
          side="player"
          hp={state.player.hp}
          maxHp={state.player.maxHp}
          swords={attackIcons(state.player.attack, state.config)}
          damage={view === 'damage' ? damage : null}
          attacking={!finisherTheme && view === 'attack' && attacker === 'player'}
          recovering={!finisherTheme && view === 'damage' && attacker === 'player'}
          attackStyle={styles.player}
          attackMs={firstHitMs}
          striking={striking && attacker === 'player'}
          special={finisherActive}
          healed={notice?.type === 'heal' ? notice.amount : null}
          defeated={state.player.hp <= 0}
        />
        <FighterPanel
          monster={opponent}
          side="cpu"
          hp={state.cpu.hp}
          maxHp={state.cpu.maxHp}
          swords={attackIcons(state.cpu.attack, state.config)}
          damage={view === 'damage' ? damage : null}
          attacking={view === 'attack' && attacker === 'cpu'}
          recovering={view === 'damage' && attacker === 'cpu'}
          attackStyle={styles.cpu}
          attackMs={firstHitMs}
          striking={striking && attacker === 'cpu'}
          healed={notice?.type === 'cpu-heal' ? notice.amount : null}
          defeated={state.cpu.hp <= 0}
        />
        {/* 型のある攻撃は 飛ばさず 近づいて当てる(型の形を 命中で重ねる。きゅうこうかは 攻撃のあいだ 相手の足もとに影) */}
        {view === 'attack' && attacker && !attackStyle && !finisherTheme && <AttackProjectile from={attacker} theme={themes[attacker]} />}
        {view === 'attack' && damage && attacker && attackStyle && (
          <StyleStrike style={attackStyle} at={damage.target} theme={themes[attacker]} phase="wind" durationMs={attackMs} />
        )}
        {/* 素材A以外の連撃は既存の型の絵を短く再生。予備打撃は命中処理を呼ばない。 */}
        {view === 'attack' && damage && attacker && attackStyle && !art && lead.map((before, index) => (
          <StyleStrike key={before} style={attackStyle} at={damage.target} theme={themes[attacker]} phase="hit"
            durationMs={attackMs} tap={{ atMs: attackMs - before, index }} />
        ))}
        {view === 'damage' && damage && attacker && !finisherTheme && (!art || damage.finisher) && <ImpactBurst at={damage.target} theme={themes[attacker]} />}
        {view === 'damage' && damage && attacker && attackStyle && !art && (
          <StyleStrike style={attackStyle} at={damage.target} theme={themes[attacker]} phase="hit" big={damage.finisher} power={damage.power} />
        )}
      </div>

      {/* 真ん中:相手の手札(箱なし)・場の円の中の2枚(自分の出したカード・相手の ふせたカード)・場の ひとこと */}
      <section className="cb-center">
        <CpuHand state={state} clash={clash} revealed={revealed} view={view}
          focus={tutorialCpuFocus(battle)} />
        {/* 場:自分(緑の枠)と 相手(ピンクの枠)。上に「あなた」「あいて」の札 */}
        <div className={cx('cb-field', staging && 'cb-field--staging')}>
          <div className="cb-field__side cb-field__side--player">
            <span className="cb-field__who">あなた</span>
            <div
              className={cx(
                'cb-field__slot',
                'cb-field__slot--player',
                `cb-type-${themes.player}`,
                decided === 'player' && 'cb-field__slot--won',
                decided === 'cpu' && 'cb-field__slot--lost',
              )}
            >
              {clash
                ? (
                  <CardView
                    card={clash.playerCard}
                    size="field"
                    back={view === 'place' || view === 'janken'}
                    // 置く:手札から 飛んできて置かれる(HandRow の GSAP)
                    className={cx(view === 'place' && 'cb-field__fly cb-field__fly--player')}
                  />
                )
                : <span className="cb-field__empty" aria-hidden="true" />}
            </div>
          </div>
          <span className="cb-field__vs" aria-hidden="true">VS</span>
          <div className="cb-field__side cb-field__side--cpu">
            <span className="cb-field__who">あいて</span>
            <div
              className={cx(
                'cb-field__slot',
                'cb-field__slot--cpu',
                `cb-type-${themes.cpu}`,
                decided === 'cpu' && 'cb-field__slot--won',
                decided === 'player' && 'cb-field__slot--lost',
                // 封じ手で出し直したとき、ふせたカードが はずんで置き直される(key を変えて やり直す)
                notice?.type === 'seal' && 'cb-field__slot--replaced',
              )}
              key={state.cpu.placedId ?? 'none'}
            >
              {clash ? (
                <CardView card={clash.cpuCard} size="field" back={!revealed} />
              ) : (view === 'cpu-turn' && battle.cpuStep === 'think') || !state.cpu.placedId ? (
                // 相手が考えているあいだは 置き場が空
                <span className="cb-field__empty cb-field__empty--cpu" aria-hidden="true" />
              ) : (
                // ふせる:相手の手札のパネルから 裏向きのカードが飛んできて置かれる(.cb-field__fly)
                <CardView card={{ kind: 'finisher' }} size="field" back className={cx(view === 'cpu-turn' && 'cb-field__fly cb-field__fly--cpu')} />
              )}
            </div>
          </div>
        </div>
        <div className="cb-copy-area">
          {/* 指南で モンモンが 話しているあいだは 出さない(字を 1か所に) */}
          {!guideLine && copy && <FieldCopyBand copy={copy} />}
        </div>
      </section>

      {/* 手札のゾーン(うすい線の囲み)と、その上の1行(説明・案内)。手札は その上に重ねる */}
      {/* パック選び・エンカウントのあいだは出さない(終わったら 1枚ずつ配られる) */}
      {handShown && <HandZone battle={battle} />}
      {handShown && <HandRow battle={battle} sparkle={{ fire: fireRef, canvas: canvasRef }} />}
      {/* 指南:案内役の モンモンが 左下から 話す(手札の ゾーンより 手前) */}
      {handShown && <TutorialGuideSpeech battle={battle} />}
      {/* ラウンドのはじめ:パック選び・開封(手札は バトル スタートで 配られる) */}
      {view === 'pack' && <PackOpening battle={battle} />}
      {/* バトル スタートのあと:相手と出会う(ワイプ + 登場) */}
      {/* ボスのラウンドは ボス専用の登場(警告 → ボスごとの登場 → 名前 → さいしゅう けっせん。2026年12月13日) */}
      {view === 'encounter' && (boss
        ? <BossEncounter key={state.round} player={player} cpu={opponent} step={battle.encounterStep} />
        : <EncounterIntro key={state.round} player={player} cpu={opponent} step={battle.encounterStep} boss={boss} />)}

      {staging && clash && <ClashStage clash={clash} view={view} beat={battle.beat} themes={themes} guidedResult={guideResult} />}

      {(view === 'rendan' || view === 'rendan-result') && (
        <BattleMashDuel
          phase={view === 'rendan' ? 'mash-duel' : 'mash-result'}
          counter={mash}
          assist={battle.mashAssist}
          cpuCount={cpuMash}
          winner={rendanWinner}
          byMax={battle.rendanByMax}
          player={{ image: player.image, name: player.name, theme: themes.player }}
          cpu={{ image: opponent.image, name: opponent.name, theme: themes.cpu }}
          onMash={battle.pressMash}
        />
      )}

      {finisherTheme === 'water' && <WaterFinisher hit={view === 'damage'} />}
      {finisherTheme === 'nature' && <NatureFinisher hit={view === 'damage'} />}
      {finisherTheme === 'light' && <LightFinisher hit={view === 'damage'} />}
      {finisherTheme === 'thunder' && <ThunderFinisher hit={view === 'damage'} />}
      {finisherTheme === 'dark' && <DarkFinisher hit={view === 'damage'} />}
      {finisherTheme === 'wind' && <WindFinisher hit={view === 'damage'} />}
      {finisherTheme === 'earth' && <EarthFinisher hit={view === 'damage'} />}
      {finisherTheme === 'fire' && <FireFinisher hit={view === 'damage'} />}
      {cutin && <SpecialCutin monster={player} theme={themes.player} field={finisherField}
        ready={view === 'finisher-ready'} onFire={() => battle.press('center')} />}
      {view === 'damage' && finisherHit && (
        <>
          {!finisherTheme && <div className={`special-impact-flash special-impact-flash--${themes.player}`} aria-hidden="true" />}
          {finisherDecision && <div className="cb-finisher-decision" role="status">けっちゃく！</div>}
        </>
      )}
      {/* 白い光は 当たった側から広がる(cardbattle.css の .hit-flash--player / --cpu) */}
      {view === 'damage' && !finisherHit && !guideHp && <div className={cx('hit-flash', damage && `hit-flash--${damage.target}`)} aria-hidden="true" />}
      <ParticleLayer ref={canvasRef} />

      {/* 決着の演出(⑪ 表彰式):自分のモンスターが 主役になって まんなかへ。● で 完成へ飛ぶ → 少したって ● で 次へ */}
      {view === 'round-end' && battle.ceremony && (
        <RoundEndCeremony
          key={`${state.round}-${battle.ceremony}`}
          kind={battle.ceremony}
          done={battle.ceremonyDone}
          player={player}
          finisher={battle.endByFinisher}
          tutorialClear={state.config.rounds[state.round - 1].tutorial}
          nextIsBoss={state.round + 1 >= roundCount}
          boss={boss}
          cheer={cheerLines({ boss, defeated: state.round - 1, cpuHpRatio: state.cpu.maxHp > 0 ? state.cpu.hp / state.cpu.maxHp : 1 })}
          buttonLabel={roundEndButton(battle.destination, state.round + 1 >= roundCount, Boolean(onFinish))}
          onPress={battle.pressRoundEnd}
        />
      )}
    </main>
    </FinisherArtContext.Provider>
  );
}

/** ラウンドの終わりの帯の ボタン:次のラウンドがあれば 次の相手へ(次が最後なら ボスへ)、ないときは リザルトへ(テスト・開発用は もういちど) */
function roundEndButton(destination: CardBattleApi['destination'], nextIsLast: boolean, finishes: boolean): string {
  if (destination === 'next-round') return nextIsLast ? '● ボスへ すすむ' : '● つぎの あいてへ';
  return finishes ? '● つぎへ' : '● もういちど';
}

/** 設定ファイル(public/data/battle-config.json)を読んでから、カードバトルを始める */
export function CardBattleEntry({
  preparedConfig,
  player,
  cpu,
  practiceCpu,
  round = 1,
  playSound,
  packIntro = true,
  onFinish,
  demo,
  setup,
  forced,
  godPack,
  encounter,
  skipTutorial = false,
  autoplay,
  onCeremonyBgm,
  onBattleBgm,
}: {
  player: Monster;
  cpu: Monster;
  preparedConfig?: Promise<BattleConfig> | null;
  /** 開発者メニュー:チュートリアル(指南の3ターン)を 飛ばす。どのラウンドも 指南なしにする */
  skipTutorial?: boolean;
  /** 決着の演出で 勝ち・負けの曲に かえる */
  onCeremonyBgm?: (track: CeremonyBgm) => void;
  /** ボス戦の曲に かえる(ボスの登場の 警告のあいだは 止める) */
  onBattleBgm?: (song: BattleBgmSong | 'silent') => void;
  /** 開発者メニューの「通しの自動プレイ」(card/autoplay.ts) */
  autoplay?: boolean;
  godPack?: GodPackLook | null;
  /** 開発者メニュー:パックを飛ばして エンカウントから */
  encounter?: boolean;
  /** ラウンドの終わりの「つぎへ」(リザルトへ) */
  onFinish?: (outcome: CardBattleOutcome) => void;
  demo?: CardDemoKind | null;
  setup?: (state: BattleState) => BattleState;
  forced?: ForcedResult;
  /** 1体目(はじめに指南)の相手。ボスは cpu */
  practiceCpu: Monster;
  /** はじめるラウンド(`?round=`)。1 = 1体目・2 = ボス */
  round?: number;
  playSound: PlaySound;
  /** ラウンドのはじめに パック選び(`?pack=0` で 飛ばす) */
  packIntro?: boolean;
}) {
  const [config, setConfig] = useState<BattleConfig | null>(null);
  useEffect(() => {
    let alive = true;
    void (preparedConfig ?? loadBattleConfig(assetUrl('/data/battle-config.json'))).then((loaded) => {
      // チュートリアルを 飛ばすときは 指南を 切る(1体目は ふつうの 相手の手・パックの抽選になる)。
      // 対戦の途中では 変わらない(App が はじめた時の 値を 渡し、値が変わるときは バトルごと 作り直す)
      if (alive) setConfig(skipTutorial ? { ...loaded, rounds: loaded.rounds.map((round) => ({ ...round, tutorial: false })) } : loaded);
    });
    return () => { alive = false; };
  }, []);
  // ラウンドごとの相手:最後(ボス)は cpu、それより前は practiceCpu
  const opponents = useMemo(
    () => (config ? config.rounds.map((_, index) => (index === config.rounds.length - 1 ? cpu : practiceCpu)) : []),
    [config, cpu, practiceCpu],
  );
  if (!config) return <main className="screen loading-screen"><div className="loader" /><p>カードを じゅんびしているよ…</p></main>;
  return <CardBattle player={player} cpu={cpu} opponents={opponents} config={config} playSound={playSound} packIntro={packIntro && !demo} round={round} onFinish={onFinish} demo={demo} setup={setup} forced={forced} godPack={godPack} encounter={encounter} autoplay={autoplay} onCeremonyBgm={onCeremonyBgm} onBattleBgm={onBattleBgm} />;
}
