import { useRef, useState } from 'react';
import type { JankenCard } from '../game/cards';
import { resolveRendan, tutorialStep, type BattleState, type Side, type Step } from '../game/engine';
import { MASH_MAX, pickCpuMash, type RandomSource } from '../game/logic';
import {
  CARD_CLASH_IN_MS,
  CARD_JANKEN_BEATS_MS,
  CARD_JANKEN_TOTAL_MS,
  CARD_PLAYER_PLACE_MS,
  JANKEN_VOICE_LEAD_MS,
  CARD_REVEAL_MS,
  CARD_TUTORIAL_MASH_MS,
  CARD_TUTORIAL_ASSIST_MS,
  CARD_TUTORIAL_PUSH_MS,
  CARD_TUTORIAL_REVEAL_EXTRA_MS,
  MASH_DUEL_MS,
  MASH_RESULT_MS,
  MASH_TIE_RESULT_MS,
} from '../timings';
import type { CombatOptions } from './useCardBattle';

/** 場に出た2枚と、じゃんけんの結果(winner が rendan なら連打勝負へ) */
export interface Clash {
  playerCard: JankenCard;
  cpuCard: JankenCard;
  winner: Side | 'rendan';
  by: 'hand' | 'star';
}

// 入力と勝敗判定は同じ値を同期的に読む。1打ごとの描き直しは連打の表示だけにする。
function createMashCounter() {
  let count = 0;
  const listeners = new Set<() => void>();
  return {
    read: () => count,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(value: number) {
      count = value;
      listeners.forEach((listener) => listener());
    },
  };
}

type ClashOptions = CombatOptions & {
  random: RandomSource;
  onMax: () => void;
  onStrike: (step: Step, before?: BattleState) => void;
};

/** 裏向きのカードを置いてから、じゃんけん・連打の勝負が決まるまで。 */
export function useCardClash({
  schedule, scheduleLesson, setView, playSound, random, onMax, onStrike,
}: ClashOptions) {
  const [clash, setClash] = useState<Clash | null>(null);
  // じゃん(1)・けん(2)・ぽん(3)
  const [beat, setBeat] = useState(0);
  // 連打勝負:自分の回数・CPU の回数・勝った側
  const [mashAssist, setMashAssist] = useState(0);
  const [mash] = useState(createMashCounter);
  const [cpuMash, setCpuMash] = useState(0);
  // none:同じ数(いたみわけ)
  const [rendanWinner, setRendanWinner] = useState<Side | 'none' | null>(null);
  // MAX まで押して 時間より先に勝った(画面で「MAX!!」を出す)
  const [rendanByMax, setRendanByMax] = useState(false);
  // いまの連打勝負を終わらせる処理(時間切れ・MAX の どちらか先の1回だけ動く。終わったら null)
  const finishRendanRef = useRef<(() => void) | null>(null);

  // 連打勝負(同じ手・同じ★):時間が来たら回数をくらべる。MAX まで押したら 時間を待たずに その場で勝ち
  const startRendan = (pending: BattleState) => {
    const cpuPresses = pickCpuMash(random);
    mash.set(0);
    setMashAssist(0);
    setCpuMash(cpuPresses);
    setRendanWinner(null);
    setRendanByMax(false);
    setView('rendan');
    playSound('tie');

    // 時間切れの予約と MAX の どちらが先でも 1回だけ動く(あとから来たほうは 何もしない)
    const finish = (byMax: boolean) => {
      if (finishRendanRef.current === null) return;
      finishRendanRef.current = null;
      const step = resolveRendan(pending, mash.read(), cpuPresses);
      const result = step.events.find((event) => event.type === 'rendan');
      const winner: Side | 'none' = result && result.type === 'rendan' ? result.winner : 'player';
      const assist = result?.assist ?? 0;
      setMashAssist(assist);
      // 助けが入るときは、モンモンが押し切るまで勝利表示と音を待つ。
      setRendanWinner(assist ? null : winner);
      setRendanByMax(byMax);
      if (mash.read() >= MASH_MAX) onMax();
      setView('rendan-result');
      // いたみわけ(none)は 負けの音を使わない
      if (assist) {
        playSound('start');
        schedule(() => {
          setRendanWinner(winner);
          playSound('victory');
        }, CARD_TUTORIAL_PUSH_MS);
      } else playSound(byMax ? 'impact-big' : winner === 'player' ? 'victory' : 'reveal');
      if (byMax) schedule(() => playSound('victory'), 250);
      // いたみわけは ワンテンポ長く 結果を見せてから 撃ち合いへ
      const resultMs = assist ? CARD_TUTORIAL_ASSIST_MS : winner === 'none' ? MASH_TIE_RESULT_MS : MASH_RESULT_MS;
      schedule(() => onStrike(step, pending), resultMs);
    };
    finishRendanRef.current = () => finish(true);
    schedule(() => finish(false), MASH_DUEL_MS);
  };

  // 連打勝負は どのボタンでも1回。押すたびに 音程が上がる。MAX に届いたら その場で終わる
  const pressRendan = () => {
    if (!finishRendanRef.current || mash.read() >= MASH_MAX) return;
    const count = mash.read() + 1;
    mash.set(count);
    if (count >= MASH_MAX) finishRendanRef.current();
    else playSound('mash', { step: count });
  };

  const startClash = (step: Step, janken: Clash) => {
    setClash({ playerCard: janken.playerCard, cpuCard: janken.cpuCard, winner: janken.winner, by: janken.by });
    // 置く:出したカードが 裏向きで 手札から場へ飛んで置かれる(useCardFx)。そのあと 見せ場
    setView('place');
    playSound('select');
    // 見せ場:大きなカード2枚が すべりこむ(beat 0)→ じゃん・けん・ぽん(1〜3)→ めくる
    schedule(() => {
      setView('janken');
      setBeat(0);
    }, CARD_PLAYER_PLACE_MS);
    // 拍の時刻は録音の声に合わせ、最後の拍のあとでカードを公開する。
    const jankenStart = CARD_PLAYER_PLACE_MS + CARD_CLASH_IN_MS;
    // 声は 頭の無音の分だけ 先に鳴らしはじめる(読めていないときは 鳴らず、拍ごとの合成音になる)
    schedule(() => playSound('janken-voice'), jankenStart - JANKEN_VOICE_LEAD_MS);
    const sounds = ['janken-jan', 'janken-ken', 'janken-pon'] as const;
    sounds.forEach((sound, index) => {
      schedule(() => {
        setBeat(index + 1);
        playSound(sound);
      }, jankenStart + CARD_JANKEN_BEATS_MS[index]);
    });
    schedule(() => {
      setView('reveal');
      playSound('reveal');
      const lesson = tutorialStep(step.state);
      const revealExtra = !lesson || lesson.seal ? 0
        : step.state.phase === 'rendan' ? CARD_TUTORIAL_MASH_MS : CARD_TUTORIAL_REVEAL_EXTRA_MS;
      scheduleLesson(() => {
        if (step.state.phase === 'rendan') startRendan(step.state);
        else onStrike(step);
      }, CARD_REVEAL_MS + revealExtra, revealExtra > 0, CARD_REVEAL_MS);
    }, jankenStart + CARD_JANKEN_TOTAL_MS);
  };

  const endClash = () => setClash(null);
  const resetClash = () => {
    endClash();
    setBeat(0);
    finishRendanRef.current = null;
  };

  return {
    clash, beat, mash, mashAssist, cpuMash, rendanWinner, rendanByMax,
    startClash, pressRendan, endClash, resetClash,
  };
}
