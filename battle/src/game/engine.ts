// カードバトルの進み方(戦闘システム設計書 5章・6章)。画面を持たない pure function で、状態を受けて 新しい状態と「起きたこと」を返す。
//
// 1ラウンドの流れ(phase):
//   pack ─openPack→ player ─(mergeCards / useSkill)→ player ─playCard→ turn_end ─beginNextTurn→ player …
//                                                      └ 同じ手・同じ★ → rendan ─resolveRendan→ turn_end
//   どちらかの HP が 0 → round_end ─(roundDestination で行き先)─ startNextRound → pack
//
// 「起きたこと」(BattleEvent)は起きた順に並ぶ。画面はこれを順に演出する
import { HANDS, type Hand } from '../types';
import {
  canMerge,
  canSeal,
  drawRates,
  GOD_PACK,
  isJanken,
  mergeablePairs,
  mergedFace,
  pickIndex,
  randomInt,
  rollDraw,
  rollJanken,
  rollPack,
  sortHand,
  type Card,
  type CardFace,
  type JankenCard,
  type PackKind,
} from './cards';
import type { BattleConfig, RoundConfig } from './config';
import { decideMashDuel, decideWinner, type RandomSource } from './logic';
import { TUTORIAL_TURNS, TUTORIAL_DRAW, TUTORIAL_HP_FLOOR, TUTORIAL_PACK, tutorialStepAt, type TutorialStep } from './tutorial';

export type Side = 'player' | 'cpu';
export type EnginePhase = 'pack' | 'player' | 'rendan' | 'turn_end' | 'round_end';
export type RoundResult = 'win' | 'lose';
/** ラウンドの終わりの行き先:次のラウンド / 全クリア(リザルト)/ 負け(リザルト) */
export type RoundDestination = 'next-round' | 'clear' | 'defeat';

export interface PlayerState {
  hp: number;
  maxHp: number;
  attack: number;
  hand: Card[];
  /** このターンに使ったスキルの枚数 */
  skillsUsed: number;
  /** このラウンドで出た回復カードの枚数(パックとドローを合わせて) */
  healDrawn: number;
}

export interface CpuState {
  hp: number;
  maxHp: number;
  attack: number;
  /** 手札(ユーザーには手のマークだけ見せる)。ふせたカードも この中にある */
  hand: JankenCard[];
  /** ふせたカードの id */
  placedId: string | null;
  /** 封じられた手(そのターンだけ) */
  sealedHand: Hand | null;
  healUsed: boolean;
}

export interface BattleState {
  config: BattleConfig;
  /** 何体目か(1から。config.rounds の位置。いまは 1 = 1体目(はじめに指南)・2 = ボス) */
  round: number;
  turn: number;
  phase: EnginePhase;
  /** 必殺技を使った(1試合に1回) */
  finisherUsed: boolean;
  /** カードの id の通し番号 */
  cardSeq: number;
  player: PlayerState;
  cpu: CpuState;
  /** 連打勝負を待っている2枚(phase が rendan のあいだ) */
  pending: { playerCard: JankenCard; cpuCard: JankenCard } | null;
  roundResult: RoundResult | null;
}

export type BattleEvent =
  | { type: 'pack'; cards: Card[] }
  | { type: 'draw'; card: Card }
  | { type: 'cpu-heal'; amount: number }
  | { type: 'cpu-place' }
  | { type: 'merge'; from: [JankenCard, JankenCard]; card: JankenCard }
  | { type: 'heal'; amount: number }
  | { type: 'seal'; hand: Hand }
  // スキルの ドロー:引いたカード(上限で 3枚より少ないこともある)
  | { type: 'skill-draw'; cards: Card[] }
  // スキルの リセット:すてたカード(使ったリセット自身は入れない)と、引きなおしたカード
  | { type: 'reset'; discarded: Card[]; cards: Card[] }
  // by:勝ち負けが決まった理由(hand = じゃんけん、star = あいこで★が多い)。winner が rendan なら連打勝負へ
  | { type: 'janken'; playerCard: JankenCard; cpuCard: JankenCard; winner: Side | 'rendan'; by: 'hand' | 'star' }
  | { type: 'rendan'; playerPresses: number; cpuPresses: number; winner: Side | 'none'; assist?: number }  // none:同じ数(いたみわけ)
  | { type: 'finisher' }
  | { type: 'damage'; target: Side; amount: number }
  | { type: 'round-end'; result: RoundResult; destination: RoundDestination };

export interface Step {
  state: BattleState;
  events: BattleEvent[];
}

export function roundConfig(state: Pick<BattleState, 'config' | 'round'>): RoundConfig {
  const { rounds } = state.config;
  return rounds[Math.min(rounds.length, Math.max(1, state.round)) - 1];
}

/** いまのターンの指南(game/tutorial.ts。指南のないラウンド・指南が終わったあとは null)。指南かどうかは ここ1か所で決める */
export function tutorialStep(state: Pick<BattleState, 'config' | 'round' | 'turn'>): TutorialStep | null {
  return tutorialStepAt(roundConfig(state).tutorial, state.turn);
}

/** 最後のラウンド(ボス)か */
export function isLastRound(state: Pick<BattleState, 'config' | 'round'>): boolean {
  return state.round >= state.config.rounds.length;
}

/** できない操作(phase が違う・カードがない など)。画面は操作を出さないようにし、ここは守りとして投げる */
function fail(message: string): never {
  throw new Error(`カードバトル:${message}`);
}

function need(state: BattleState, phase: EnginePhase) {
  if (state.phase !== phase) fail(`phase が ${phase} のときだけできます(いまは ${state.phase})`);
}

// id を付ける(通し番号は状態が持つ)
function withIds(state: BattleState, faces: CardFace[]): { cards: Card[]; cardSeq: number } {
  const cards = faces.map((face, index) => ({ ...face, id: `c${state.cardSeq + index + 1}` }) as Card);
  return { cards, cardSeq: state.cardSeq + faces.length };
}

// ---- 試合・ラウンドのはじまり ----

// ラウンドのはじまり:ユーザーの HP は全回復、手札は捨てる。CPU の数値はラウンドごとの値
function setupRound(base: BattleState, round: number, random: RandomSource): BattleState {
  const config = roundConfig({ config: base.config, round });
  const cpuHp = randomInt(random, config.cpuHp);
  return {
    ...base,
    round,
    turn: 1,
    phase: 'pack',
    pending: null,
    roundResult: null,
    player: { ...base.player, hp: base.player.maxHp, hand: [], skillsUsed: 0, healDrawn: 0 },
    cpu: {
      hp: cpuHp,
      maxHp: cpuHp,
      attack: randomInt(random, config.cpuAttack),
      hand: [],
      placedId: null,
      sealedHand: null,
      healUsed: false,
    },
  };
}

/**
 * 試合のはじまり(1体目のパック選びから)。playerAttack はユーザーのモンスターの攻撃力、
 * playerHp は最大 HP(カードの ♥ から。`hpFromLegacy`)。省くと config.playerHp の はばから選ぶ(シミュレーション用)。
 * round は 始めるラウンド(開発用。`?round=2` で ボスから)
 */
export function startMatch(config: BattleConfig, playerAttack: number, random: RandomSource = Math.random, playerHp?: number, round = 1): BattleState {
  // 乱数の並びを変えないように、HP が渡されても 1回は引く(シード付きのテスト・シミュレーションの結果を そろえる)
  const rolled = randomInt(random, config.playerHp);
  const maxHp = playerHp ?? rolled;
  const base: BattleState = {
    config,
    round: 1,
    turn: 1,
    phase: 'pack',
    finisherUsed: false,
    cardSeq: 0,
    player: { hp: maxHp, maxHp, attack: playerAttack, hand: [], skillsUsed: 0, healDrawn: 0 },
    cpu: { hp: 0, maxHp: 0, attack: 0, hand: [], placedId: null, sealedHand: null, healUsed: false },
    pending: null,
    roundResult: null,
  };
  return setupRound(base, Math.min(config.rounds.length, Math.max(1, Math.round(round))), random);
}

// CPU の手札を cpuHandSize 枚にする。
// 足りない分を 1枚ずつ ランダムな手で引く(2026年12月9日。依頼者と決めた。チョキ2枚・グー1枚 のように 同じ手が そろうこともある。
// 画面の「あいての てふだ」は この手札を そのまま並べる。2026年11月16日〜12月9日は グー・チョキ・パー を1枚ずつに固定していた)。
// 並びは グー・チョキ・パー の順。★は 1枚ごとに抽選。
// 指南はターンごとに配り直す。2手目は3種類、3手目は封じる手と残る手。
function fillCpuHand(state: BattleState, random: RandomSource): BattleState {
  const step = tutorialStep(state);
  if (step) {
    const size = state.config.cpuHandSize;
    const faces = Array.from({ length: size }, (_, index): CardFace => {
      let hand = step.cpu;
      if (step.merge && index < size - 1) hand = HANDS[index % HANDS.length];
      if (step.seal && index < size - 1) hand = step.seal;
      return { kind: 'janken', hand, star: hand === step.cpu ? step.cpuStar : 1 };
    });
    const { cards, cardSeq } = withIds(state, faces);
    return { ...state, cardSeq, cpu: { ...state.cpu, hand: cards as JankenCard[] } };
  }
  const afterTutorial = roundConfig(state).tutorial && tutorialStep({ ...state, turn: state.turn - 1 }) !== null;
  const kept = afterTutorial ? [] : state.cpu.hand;
  const missing = Math.max(0, state.config.cpuHandSize - kept.length);
  const faces = Array.from({ length: missing }, () => rollJanken(state.config, random, HANDS[pickIndex(random, HANDS.length)]));
  const { cards, cardSeq } = withIds(state, faces);
  const hand = [...kept, ...(cards as JankenCard[])];
  hand.sort((a, b) => HANDS.indexOf(a.hand) - HANDS.indexOf(b.hand));
  return { ...state, cardSeq, cpu: { ...state.cpu, hand } };
}

// ふせるカードを、封じられていない手の中から ランダムに選ぶ
function placeCpuCard(state: BattleState, random: RandomSource): BattleState {
  const choices = state.cpu.hand.filter((card) => card.hand !== state.cpu.sealedHand);
  const step = tutorialStep(state);
  if (step) {
    // 封じ手を使う前はグーを伏せ、使った後にパーへ出し直す。
    const hand = step.seal && !state.cpu.sealedHand ? step.seal : step.cpu;
    const fixed = choices.find(card => card.hand === hand);
    if (fixed) return { ...state, cpu: { ...state.cpu, placedId: fixed.id } };
  }
  const pool = choices.length > 0 ? choices : state.cpu.hand;
  return { ...state, cpu: { ...state.cpu, placedId: pool[pickIndex(random, pool.length)].id } };
}

// 相手のターン:回復(HP が4割以下で1回)→ 1枚ふせる
function cpuTurn(state: BattleState, random: RandomSource): Step {
  const round = roundConfig(state);
  const events: BattleEvent[] = [];
  let cpu = { ...state.cpu, sealedHand: null };

  if (round.cpuHeal && !cpu.healUsed && cpu.hp <= cpu.maxHp * state.config.cpuHealHpRatio) {
    const amount = Math.min(state.config.cpuHealAmount, cpu.maxHp - cpu.hp);
    cpu = { ...cpu, hp: cpu.hp + amount, healUsed: true };
    events.push({ type: 'cpu-heal', amount });
  }

  events.push({ type: 'cpu-place' });
  return { state: placeCpuCard({ ...state, cpu, phase: 'player' }, random), events };
}

/** パックを開ける:5枚をもらい、CPU も手札をそろえて1枚ふせる。自分のターンへ。kind が god なら ゴッドパック(決まった5枚。抽選しない) */
export function openPack(state: BattleState, random: RandomSource = Math.random, kind: PackKind = 'normal'): Step {
  need(state, 'pack');
  // 決まった5枚のパック(ゴッドパック・指南のあるラウンド)。指南のあるラウンドは ゴッドパックより 指南を優先する
  const fixed = tutorialStep(state) ? TUTORIAL_PACK : kind === 'god' ? GOD_PACK : null;
  const pack = fixed
    ? { cards: fixed, healDrawn: state.player.healDrawn + fixed.filter((card) => card.kind === 'skill' && card.skill === 'heal').length }
    : rollPack(state.config, roundConfig(state), random, state.player.healDrawn);
  const { cards, cardSeq } = withIds(state, pack.cards);
  const dealt: BattleState = {
    ...state,
    cardSeq,
    player: { ...state.player, hand: sortHand(cards), healDrawn: pack.healDrawn, skillsUsed: 0 },
  };
  const cpu = cpuTurn(fillCpuHand(dealt, random), random);
  return { state: cpu.state, events: [{ type: 'pack', cards }, ...cpu.events] };
}

// ---- 自分のターン ----

function findCard(state: BattleState, cardId: string): Card {
  return state.player.hand.find((card) => card.id === cardId) ?? fail(`手札にないカードです(${cardId})`);
}

/** 合成:同じ手・同じ★の2枚を、★が1つ上の1枚にする(何回でも。スキルの枠は使わない) */
export function mergeCards(state: BattleState, cardIdA: string, cardIdB: string): Step {
  need(state, 'player');
  const a = findCard(state, cardIdA);
  const b = findCard(state, cardIdB);
  if (!canMerge(a, b) || !isJanken(a) || !isJanken(b)) fail('合成できない組み合わせです');
  const { cards, cardSeq } = withIds(state, [mergedFace(a)]);
  const merged = cards[0] as JankenCard;
  const hand = sortHand([...state.player.hand.filter((card) => card.id !== a.id && card.id !== b.id), merged]);
  return {
    state: { ...state, cardSeq, player: { ...state.player, hand } },
    events: [{ type: 'merge', from: [a, b], card: merged }],
  };
}

/**
 * まとめて合成(1段):いま手札にある 合成できるペアを ぜんぶ同時に合成する(画面の「がったい」は これ)。
 * できたカードで また ペアができたら(★1×2 + ★2 → ★2×2 など)、もう一度 呼ぶと 次の段を合成する
 */
export function mergeAllPairs(state: BattleState): Step {
  need(state, 'player');
  const pairs = mergeablePairs(state.player.hand);
  if (pairs.length === 0) fail('合成できるペアがありません');
  const { cards, cardSeq } = withIds(state, pairs.map(([a]) => mergedFace(a)));
  const used = new Set(pairs.flat().map((card) => card.id));
  const hand = sortHand([...state.player.hand.filter((card) => !used.has(card.id)), ...cards]);
  return {
    state: { ...state, cardSeq, player: { ...state.player, hand } },
    events: pairs.map((from, index) => ({ type: 'merge', from, card: cards[index] as JankenCard })),
  };
}

/** スキルの ドローで いま引ける枚数(使ったドローの分 1枚空くので、手札が上限でも 1枚は引ける) */
export function skillDrawCount(state: BattleState): number {
  const room = state.config.handLimit - (state.player.hand.length - 1);
  return Math.max(0, Math.min(state.config.drawSkillCount, room));
}

/** そのスキルカードを いま使えるか(1ターンの上限・封じ手は相手の手が2種類以上・ドローは引ける枠がある) */
export function canUseSkill(state: BattleState, card: Card): boolean {
  if (state.phase !== 'player' || card.kind !== 'skill') return false;
  if (state.player.skillsUsed >= state.config.skillPerTurn) return false;
  if (card.skill === 'seal') return canSeal(state.cpu.hand);
  if (card.skill === 'draw3') return skillDrawCount(state) > 0;
  return true;
}

// 1枚引いて手札に入れる(ふつうのドロー・スキルの ドロー・リセットで同じ抽選。必殺技の判定・回復の上限もふくむ)
// rollFinisher:必殺技を判定するか(ターンのはじめの 補充の2枚目からは しない。枚数が増えても 必殺技が来やすくならないように)
function drawOne(state: BattleState, random: RandomSource, rollFinisher = true): { state: BattleState; card: Card } {
  const face = rollDraw(
    state.config,
    {
      finisherChances: rollFinisher ? finisherChances(state) : [],
      hasJanken: state.player.hand.some(isJanken),
      healAvailable: state.player.healDrawn < state.config.healPerRound,
      rates: drawRates(state.config, roundConfig(state)),
    },
    random,
  );
  const { cards, cardSeq } = withIds(state, [face]);
  const card = cards[0];
  const healDrawn = state.player.healDrawn + (card.kind === 'skill' && card.skill === 'heal' ? 1 : 0);
  return { state: { ...state, cardSeq, player: { ...state.player, hand: sortHand([...state.player.hand, card]), healDrawn } }, card };
}

// count 枚 引く
function drawMany(state: BattleState, count: number, random: RandomSource): { state: BattleState; cards: Card[] } {
  let next = state;
  const cards: Card[] = [];
  for (let index = 0; index < count; index += 1) {
    const drawn = drawOne(next, random);
    next = drawn.state;
    cards.push(drawn.card);
  }
  return { state: next, cards };
}

/** 回復カードで もどる量(満タンまで) */
export function healAmount(state: BattleState): number {
  return state.player.maxHp - state.player.hp;
}

/**
 * スキルを使う(その場で効果が出る)。
 * 回復:HP が満タンにもどる / 封じ手:相手が持っている手の種類からランダムに1つ封じ、相手は ふせたカードを かならず出し直す /
 * ドロー:drawSkillCount 枚 引く(上限まで)/ リセット:手札を必殺技もふくめて全部すてて、resetCount 枚 引きなおす。
 * ドロー・リセットで引くカードは ふつうのドローと同じ抽選(1枚目は 手札が空なので、かならず じゃんけんカードが入る)
 */
export function useSkill(state: BattleState, cardId: string, random: RandomSource = Math.random): Step {
  need(state, 'player');
  const card = findCard(state, cardId);
  if (card.kind !== 'skill' || !canUseSkill(state, card)) fail('そのスキルは いま使えません');
  const player = {
    ...state.player,
    hand: state.player.hand.filter((other) => other.id !== card.id),
    skillsUsed: state.player.skillsUsed + 1,
  };

  if (card.skill === 'heal') {
    const amount = healAmount(state);
    return { state: { ...state, player: { ...player, hp: player.maxHp } }, events: [{ type: 'heal', amount }] };
  }

  if (card.skill === 'draw3') {
    const drawn = drawMany({ ...state, player }, skillDrawCount(state), random);
    return { state: drawn.state, events: [{ type: 'skill-draw', cards: drawn.cards }] };
  }

  if (card.skill === 'reset') {
    const discarded = player.hand;
    const drawn = drawMany({ ...state, player: { ...player, hand: [] } }, state.config.resetCount, random);
    return { state: drawn.state, events: [{ type: 'reset', discarded, cards: drawn.cards }] };
  }

  const kinds = [...new Set(state.cpu.hand.map((other) => other.hand))];
  const scripted = tutorialStep(state)?.seal;
  const sealedHand = scripted && kinds.includes(scripted) ? scripted : kinds[pickIndex(random, kinds.length)];
  const sealed: BattleState = { ...state, player, cpu: { ...state.cpu, sealedHand } };
  return { state: placeCpuCard(sealed, random), events: [{ type: 'seal', hand: sealedHand }, { type: 'cpu-place' }] };
}

// ---- 勝負 ----

/** そのカードで勝ったときのダメージ(★のダメージ + 攻撃力) */
export function cardDamage(config: BattleConfig, card: JankenCard, attack: number): number {
  return config.starDamage[card.star - 1] + attack;
}

/** ラウンドの終わりの行き先を決める(ここ1か所。「負けても次へ進む」に変えるときは ここだけ直す) */
export function roundDestination(state: Pick<BattleState, 'config' | 'round'>, result: RoundResult): RoundDestination {
  if (result === 'lose') return 'defeat';
  return state.round < state.config.rounds.length ? 'next-round' : 'clear';
}

// ターンの片づけ(ふせたカードを手札から外す・封じ手を解く)と、ラウンドが終わったかの判定
function closeTurn(state: BattleState, events: BattleEvent[]): Step {
  const cpu = {
    ...state.cpu,
    hand: state.cpu.hand.filter((card) => card.id !== state.cpu.placedId),
    placedId: null,
    sealedHand: null,
  };
  const result: RoundResult | null = cpu.hp <= 0 ? 'win' : state.player.hp <= 0 ? 'lose' : null;
  const closed: BattleState = { ...state, cpu, pending: null };
  if (!result) return { state: { ...closed, phase: 'turn_end' }, events };
  return {
    state: { ...closed, phase: 'round_end', roundResult: result },
    events: [...events, { type: 'round-end', result, destination: roundDestination(state, result) }],
  };
}

// 勝った側が、出したカードのダメージを与える(指南のあいだは 自分の HP が TUTORIAL_HP_FLOOR より下がらない)
function strike(state: BattleState, winner: Side, playerCard: JankenCard, cpuCard: JankenCard, events: BattleEvent[]): Step {
  const { config } = state;
  if (winner === 'player') {
    // 練習は攻撃力にかかわらず、最後のじゃんけんまで相手のHPを残す。
    const power = cardDamage(config, playerCard, state.player.attack);
    const lesson = tutorialStep(state);
    let amount = power;
    if (lesson && state.turn < TUTORIAL_TURNS) amount = Math.min(power, state.cpu.hp - 1);
    // 封じ手の練習に成功した最後の一撃だけ、通常カードで相手の残りHPを削り切る。
    if (lesson?.seal && state.cpu.sealedHand === lesson.seal && playerCard.hand === lesson.play && cpuCard.hand === lesson.cpu) {
      amount = state.cpu.hp;
    }
    const cpu = { ...state.cpu, hp: Math.max(0, state.cpu.hp - amount) };
    return closeTurn({ ...state, cpu }, [...events, { type: 'damage', target: 'cpu', amount }]);
  }
  const amount = cardDamage(config, cpuCard, state.cpu.attack);
  const hp = Math.max(tutorialStep(state) ? TUTORIAL_HP_FLOOR : 0, state.player.hp - amount);
  return closeTurn(
    { ...state, player: { ...state.player, hp: Math.min(state.player.hp, hp) } },
    [...events, { type: 'damage', target: 'player', amount }],
  );
}

function placedCard(state: BattleState): JankenCard {
  return state.cpu.hand.find((card) => card.id === state.cpu.placedId) ?? fail('相手がカードを ふせていません');
}

/**
 * じゃんけんカードか必殺技を出す(出した時点でターンが進む)。
 * じゃんけん → あいこは★の多い方 → ★も同じなら連打勝負(phase が rendan になる)。必殺技は かならず相手を倒す
 */
export function playCard(state: BattleState, cardId: string): Step {
  need(state, 'player');
  const card = findCard(state, cardId);
  if (card.kind === 'skill') fail('スキルは useSkill で使います');
  const player = { ...state.player, hand: state.player.hand.filter((other) => other.id !== card.id) };

  if (card.kind === 'finisher') {
    const amount = state.cpu.hp;
    return closeTurn(
      { ...state, player, finisherUsed: true, cpu: { ...state.cpu, hp: 0 } },
      [{ type: 'finisher' }, { type: 'damage', target: 'cpu', amount }],
    );
  }

  const cpuCard = placedCard(state);
  const played: BattleState = { ...state, player };
  const byHand = decideWinner(card.hand, cpuCard.hand);
  if (byHand !== 'tie') {
    return strike(played, byHand, card, cpuCard, [{ type: 'janken', playerCard: card, cpuCard, winner: byHand, by: 'hand' }]);
  }
  if (card.star !== cpuCard.star) {
    const winner: Side = card.star > cpuCard.star ? 'player' : 'cpu';
    return strike(played, winner, card, cpuCard, [{ type: 'janken', playerCard: card, cpuCard, winner, by: 'star' }]);
  }
  return {
    state: { ...played, phase: 'rendan', pending: { playerCard: card, cpuCard } },
    events: [{ type: 'janken', playerCard: card, cpuCard, winner: 'rendan', by: 'star' }],
  };
}

/** 連打勝負の結果:多く押した方の勝ち。同じ数は いたみわけ(splitStrike) */
export function resolveRendan(state: BattleState, playerPresses: number, cpuPresses: number): Step {
  need(state, 'rendan');
  const pending = state.pending ?? fail('連打勝負のカードがありません');
  const duel = decideMashDuel(playerPresses, cpuPresses);
  if (tutorialStep(state)?.merge && duel !== 'player') {
    // 実際の連打数を保存し、足りない分だけモンモンが加勢する。
    const assist = cpuPresses + 1 - playerPresses;
    return strike(state, 'player', pending.playerCard, pending.cpuCard, [
      { type: 'rendan', playerPresses, cpuPresses, winner: 'player', assist },
    ]);
  }
  if (duel === 'none') {
    return splitStrike(state, pending.playerCard, pending.cpuCard, [{ type: 'rendan', playerPresses, cpuPresses, winner: 'none' }]);
  }
  return strike(state, duel, pending.playerCard, pending.cpuCard, [{ type: 'rendan', playerPresses, cpuPresses, winner: duel }]);
}

// いたみわけ(連打が同じ数。2026年11月30日 依頼者と決めた):順番に撃ち合い、おたがい ふつうのダメージの半分(切り上げ)。
// 先に 自分 → 相手。その一撃で 相手が倒れたら 撃ち返さない(自分の勝ち)。相手が残ったら 相手 → 自分。
function splitStrike(state: BattleState, playerCard: JankenCard, cpuCard: JankenCard, events: BattleEvent[]): Step {
  const { config } = state;
  const toCpu = Math.ceil(cardDamage(config, playerCard, state.player.attack) / 2);
  const cpu = { ...state.cpu, hp: Math.max(0, state.cpu.hp - toCpu) };
  const hitCpu: BattleEvent = { type: 'damage', target: 'cpu', amount: toCpu };
  if (cpu.hp <= 0) return closeTurn({ ...state, cpu }, [...events, hitCpu]);
  const toPlayer = Math.ceil(cardDamage(config, cpuCard, state.cpu.attack) / 2);
  const hp = Math.max(tutorialStep(state) ? TUTORIAL_HP_FLOOR : 0, state.player.hp - toPlayer);
  return closeTurn(
    { ...state, cpu, player: { ...state.player, hp: Math.min(state.player.hp, hp) } },
    [...events, hitCpu, { type: 'damage', target: 'player', amount: toPlayer }],
  );
}

// ---- 次のターン・次のラウンド ----

// 必殺技が来る確率(いま満たしている条件ごと)。使ったあと・手札にあるあいだは来ない
function finisherChances(state: BattleState): number[] {
  if (state.finisherUsed || state.player.hand.some((card) => card.kind === 'finisher')) return [];
  const round = roundConfig(state);
  const chances: number[] = [];
  if (state.cpu.hp <= state.cpu.maxHp * state.config.finisherCpuHpRatio) chances.push(round.finisherChance);
  if (state.player.hp <= state.player.maxHp * state.config.comebackHpRatio) chances.push(round.comebackChance);
  return chances;
}

/** ターンのはじめに引く枚数(上限 handLimit で切る前):ふだんは1枚、手札が handRefillTo より少なければ そこまで */
export function refillCount(state: BattleState): number {
  return Math.max(1, state.config.handRefillTo - state.player.hand.length);
}

/** 次のターン:お互い引く(ふだんは1枚・手札が少なければ handRefillTo まで・上限 handLimit まで)→ 相手のターン → 自分のターンへ */
export function beginNextTurn(state: BattleState, random: RandomSource = Math.random): Step {
  need(state, 'turn_end');
  const events: BattleEvent[] = [];
  let next: BattleState = { ...state, turn: state.turn + 1, player: { ...state.player, skillsUsed: 0 } };

  const lesson = tutorialStep(next);
  if (lesson) {
    // 2ターン目は合体用のパー★1、3ターン目は封じ手。
    const draw: CardFace = lesson.seal ? { kind: 'skill', skill: 'seal' } : TUTORIAL_DRAW;
    const { cards, cardSeq } = withIds(next, [draw]);
    next = { ...next, cardSeq, player: { ...next.player, hand: sortHand([...next.player.hand, cards[0]]) } };
    events.push({ type: 'draw', card: cards[0] });
  } else {
    // ふだんは1枚。手札が handRefillTo より少なければ そこまで補充する(合体・スキルで減った分を戻す。上限 handLimit まで)
    const count = Math.min(refillCount(next), next.config.handLimit - next.player.hand.length);
    for (let index = 0; index < count; index += 1) {
      const drawn = drawOne(next, random, index === 0);
      next = drawn.state;
      events.push({ type: 'draw', card: drawn.card });
    }
  }

  const cpu = cpuTurn(fillCpuHand(next, random), random);
  return { state: cpu.state, events: [...events, ...cpu.events] };
}

/** 次のラウンドへ(行き先が next-round のときだけ)。ユーザーの HP は全回復、手札は捨てる。パック選びから */
export function startNextRound(state: BattleState, random: RandomSource = Math.random): BattleState {
  need(state, 'round_end');
  if (!state.roundResult || roundDestination(state, state.roundResult) !== 'next-round') fail('次のラウンドはありません');
  return setupRound(state, state.round + 1, random);
}
