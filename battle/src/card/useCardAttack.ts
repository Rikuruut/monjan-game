import { useEffect, useRef, useState } from 'react';
import type { JankenCard } from '../game/cards';
import { tutorialStep, type BattleEvent, type BattleState, type Side, type Step } from '../game/engine';
import type { AttackStyle } from '../types';
import { finisherReady, impactArt, type FinisherTheme } from '../BattleEffects';
import { getAttributeTheme } from '../attributes';
import {
  CARD_DAMAGE_MS,
  ELEMENT_FINISHER_END_HOLD_MS,
  CARD_TUTORIAL_HOLD_MS,
  SPECIAL_CARD_MS,
  SPECIAL_DECISION_MS,
  SPECIAL_INPUT_MS,
  SPECIAL_READY_MS,
  SPECIAL_SECOND_IMPACT_MS,
} from '../timings';
import { attackDurationMs, leadHits } from './attackStyle';
import type { CombatOptions } from './useCardBattle';

export interface DamageShown {
  target: Side;
  amount: number;
  /** 当たりの強さ(揺れ・粒の大きさ):勝ったカードの★の数。必殺技は 3 */
  power: 1 | 2 | 3;
  /** 必殺技の一撃 */
  finisher: boolean;
  finisherTheme?: FinisherTheme;
  /** とどめ(この一撃で HP が0になる) */
  final: boolean;
  /** 攻撃した側の 攻撃の型(当たった側の のけぞり方が かわる。card/useCardFx.ts)。なければ null */
  style?: AttackStyle | null;
  /** 再生の途中で素材が読み終わっても音・絵・HPの時刻がずれないようにする */
  art?: ReturnType<typeof impactArt>;
}

type AttackOptions = CombatOptions & {
  attributes: Record<Side, string>;
  opponentAttributes?: string[];
  attackStyles: Record<Side, AttackStyle | null>;
  opponentAttackStyles?: (AttackStyle | null)[];
  onImpact: (after: BattleState) => void;
  onComplete: (after: BattleState, finisher: boolean) => void;
};

/** 攻撃から命中までの演出。HPは命中した時点でだけ画面に反映する。 */
export function useCardAttack({
  schedule, scheduleLesson, setView, playSound, attributes, opponentAttributes, attackStyles, opponentAttackStyles,
  onImpact, onComplete,
}: AttackOptions) {
  const [damage, setDamage] = useState<DamageShown | null>(null);
  // 必殺技の一撃(ダメージを特大で見せる)
  const [finisherHit, setFinisherHit] = useState(false);
  const [finisherDecision, setFinisherDecision] = useState(false);
  const fireFinisherRef = useRef<(() => void) | null>(null);
  const finisherAudioRef = useRef<AbortController | null>(null);
  useEffect(() => () => finisherAudioRef.current?.abort(), []);

  // 攻撃する側の タイプ(相手は ラウンドごとに かわる)
  const attributeOf = (side: Side, round: number) =>
    side === 'cpu' ? opponentAttributes?.[round - 1] ?? attributes.cpu : attributes.player;
  // 攻撃する側の 攻撃の型(相手は ラウンドごとに かわる)
  const attackStyleFor = (side: Side, round: number) =>
    side === 'cpu' ? (opponentAttackStyles?.[round - 1] ?? attackStyles.cpu) : attackStyles.player;

  const clearAttack = () => {
    fireFinisherRef.current = null;
    finisherAudioRef.current?.abort();
    finisherAudioRef.current = null;
    setDamage(null);
    setFinisherHit(false);
    setFinisherDecision(false);
  };

  // 必殺技:判定結果は命中まで画面に反映しない。決定と時間切れは同じ発動処理を使う。
  const startFinisher = (step: Step) => {
    setView('finisher');
    const audio = new AbortController();
    finisherAudioRef.current = audio;
    const options = { signal: audio.signal };
    playSound('select', options);
    // モンスターと技名が出る(SpecialCutin の --card-ms)。ため(--charge-ms)の音は 鳴らさない
    // (2026年12月15日:この音の 余韻に ため の音(オーラ2)が 重なって 聞こえた)
    schedule(() => playSound('finisher-reveal', options), SPECIAL_CARD_MS);
    schedule(() => {
      setView('finisher-ready');
      fireFinisherRef.current = () => {
        fireFinisherRef.current = null;
        strike(step);
      };
    }, SPECIAL_READY_MS);
    schedule(fireFinisher, SPECIAL_READY_MS + SPECIAL_INPUT_MS);
  };

  const fireFinisher = () => fireFinisherRef.current?.();
  const finisherActive = () => finisherAudioRef.current !== null;

  // 勝負がついたあと:攻撃(勝った側が前へ出て 飛び道具)→ 命中(showImpact)。
  // いたみわけ(連打が同じ数。damage が2つ)は 2回に分けて見せる:自分の一撃(自分の HP は まだ減っていない state)→ 相手の一撃。
  // before は 連打勝負の前の state(自分の HP を もどすのに使う)
  const strike = ({ state: after, events }: Step, before?: BattleState) => {
    // 連打のあとは イベントに じゃんけんが ないので、命中の強さ(★)は 連打の前の 両方のカードから取る
    const cards = before?.pending ? { player: before.pending.playerCard, cpu: before.pending.cpuCard } : undefined;
    const hits = events.filter((event) => event.type === 'damage');
    if (hits.length > 1 && before) {
      const second = hits[1];
      const middle: BattleState = { ...after, phase: 'turn_end', player: { ...after.player, hp: before.player.hp } };
      strikeOne(middle, events.filter((event) => event !== second), cards, () => strikeOne(after, [second], cards));
      return;
    }
    strikeOne(after, events, cards);
  };

  // 攻撃開始時に素材の準備状態を固定し、命中まで同じ演出を使う。
  const describeDamage = (
    after: BattleState, events: BattleEvent[], finisher: boolean, cards?: Record<Side, JankenCard>,
  ): DamageShown | null => {
    const hit = events.find((event) => event.type === 'damage');
    if (!hit) return null;
    const janken = events.find((event) => event.type === 'janken');
    const winner: Side = hit.target === 'cpu' ? 'player' : 'cpu';
    const card = janken ? (winner === 'player' ? janken.playerCard : janken.cpuCard) : cards?.[winner] ?? null;
    const theme = getAttributeTheme(attributeOf(winner, after.round));
    const finisherTheme = finisher && winner === 'player' && finisherReady(theme) ? theme : undefined;
    const style = finisherTheme ? null : attackStyleFor(winner, after.round);
    return {
      target: hit.target,
      amount: hit.amount,
      power: finisher ? 3 : card?.star ?? 1,
      finisher,
      finisherTheme,
      final: after.phase === 'round_end',
      style,
      art: impactArt(style, theme),
    };
  };

  // 1回の 攻撃 → 命中。then があれば 命中のあと ドローへ進まず then を呼ぶ(いたみわけの 2回目へ)
  // cards:じゃんけんの イベントが ないとき(連打のあと)の 両方のカード
  const strikeOne = (after: BattleState, events: BattleEvent[], cards?: Record<Side, JankenCard>, then?: () => void) => {
    const finisher = events.some((event) => event.type === 'finisher');
    const shown = describeDamage(after, events, finisher, cards);
    setDamage(shown);
    setFinisherHit(finisher);
    if (!shown) {
      showImpact(after, null);
      return;
    }
    const target = shown.target;
    setView('attack');
    const attacker: Side = target === 'cpu' ? 'player' : 'cpu';
    const attribute = attributeOf(attacker, after.round);
    playSound('attack', { attribute, ...(finisher && { signal: finisherAudioRef.current?.signal }) });
    const style = shown.style ?? null;
    const duration = attackDurationMs(style, finisher, shown.power, shown.finisherTheme);
    if (!finisher && style) {
      for (const before of leadHits(style, shown.power)) {
        schedule(() => playSound('combo-tap', { attribute }), duration - before);
      }
    }
    // 攻撃の段の長さ = 命中まで(型ごと。必殺技は どの型でも同じ)
    schedule(() => showImpact(after, shown, then), duration);
  };

  // 命中:HP が減る → ラウンドが終わりなら round-end、続くなら 次のターン(お互い1枚引く)
  const showImpact = (after: BattleState, shown: DamageShown | null, then?: () => void) => {
    const finisher = shown?.finisher ?? false;
    const damageMs = CARD_DAMAGE_MS + (shown?.finisherTheme && shown.final ? ELEMENT_FINISHER_END_HOLD_MS : 0);
    onImpact(after);
    setView('damage');
    // とどめ(相手の HP が 0)と 必殺技は 重い命中の音
    // 必殺技は、命中の音を重ねる
    if (finisher) {
      const options = { signal: finisherAudioRef.current?.signal };
      playSound('impact-big', options);
      playSound('hp-loss', options);
      schedule(() => playSound('impact-big', options), SPECIAL_SECOND_IMPACT_MS);
      schedule(() => setFinisherDecision(true), SPECIAL_DECISION_MS);
    } else {
      playSound(after.cpu.hp <= 0 ? 'impact-big' : 'impact');
      playSound('hp-loss');
    }

    const hold = !finisher && after.phase !== 'round_end' && tutorialStep(after) ? CARD_TUTORIAL_HOLD_MS : 0;
    scheduleLesson(() => {
      if (then) {
        // いたみわけの 1回目のあと:見せ場(clash)は 残したまま 2回目の攻撃へ
        setDamage(null);
        then();
        return;
      }
      clearAttack();
      onComplete(after, finisher);
    }, damageMs + hold, hold > 0, damageMs);
  };

  return {
    damage, finisherHit, finisherDecision,
    strike, startFinisher, fireFinisher, finisherActive, clearAttack,
  };
}
