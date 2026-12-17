import { useEffect, useRef, useState } from 'react';
import type { GameSound } from '../audio/gameAudio';
import type { useTimers } from '../hooks/useTimers';
import {
  BOSS_IMPACT_LEAD_MS,
  CARD_ENCOUNTER_CPU_MS,
  CARD_ENCOUNTER_MS,
  CARD_ENCOUNTER_OUT_MS,
  CARD_ENCOUNTER_PLAYER_MS,
  CARD_ENCOUNTER_VS_MS,
  CARD_ENCOUNTER_WIPE_MS,
} from '../timings';
import {
  BEE_HOVER_AT, BEE_JET_AT, LION_DRIFT_AT, LION_ENGINE_AT, LION_LAUNCH_AT, LION_REV_SOUND_AT, LION_ROAR_AT, WOLF_HOWL_AT,
  bossIntroTimes, usesShortAlarm, type BossIntroStyle,
} from './bossIntro';
import type { PlaySound } from './useCardBattle';

/** エンカウントの段:白く光る → 画面が割れる → 相手が あらわれる → 自分が出る → VS */
export type EncounterStep = 'flash' | 'wipe' | 'cpu' | 'player' | 'vs' | 'out';

type EncounterOptions = ReturnType<typeof useTimers> & {
  playSound: PlaySound;
  roundBossStyles?: (BossIntroStyle | null)[];
  onBegin: () => void;
  onEnd: () => void;
};

/** 通常戦・ボス戦の登場。演出と同じタイマーで効果音を予約し、スキップ時にまとめて止める。 */
export function useEncounter({ schedule, clearTimers, playSound, roundBossStyles, onBegin, onEnd }: EncounterOptions) {
  const [encounterStep, setEncounterStep] = useState<EncounterStep>('flash');
  // 敵の登場音はスキップ時に止める
  const encounterAudioRef = useRef<AbortController | null>(null);
  useEffect(() => () => encounterAudioRef.current?.abort(), []);

  // 音の中断と二重進行の防止を同じ合図で管理する。
  const endEncounter = () => {
    if (!encounterAudioRef.current) return;
    encounterAudioRef.current.abort();
    encounterAudioRef.current = null;
    clearTimers();
    onEnd();
  };

  const scheduleVersus = (times: { player: number; vs: number; out: number; end: number }) => {
    schedule(() => {
      setEncounterStep('player');
      playSound('select');
    }, times.player);
    schedule(() => {
      setEncounterStep('vs');
      playSound('impact-big');
    }, times.vs);
    schedule(() => setEncounterStep('out'), times.out);
    schedule(endEncounter, times.end);
  };

  const beginEncounter = (round: number) => {
    onBegin();
    setEncounterStep('flash');
    const bossStyle = roundBossStyles?.[round - 1] ?? null;
    encounterAudioRef.current?.abort();
    const encounterAudio = new AbortController();
    encounterAudioRef.current = encounterAudio;
    if (bossStyle) {
      // flash の段 = 警告(wipe の段は ない)。警報(boss-alarm。2026年12月14日)は 約2秒で 消える。
      // 着地(land)に 衝撃音(boss-impact。同じ日。いちばん大きい所が 頭から 約0.5秒 なので BOSS_IMPACT_LEAD_MS 先に 鳴らす)。
      // 飛ばしたら 止める(endEncounter)。ほかの音は まだ 通常戦と同じもの
      // ロウガライド(wolf。2026年12月16日):警報を 1.7秒で 消しきり、影が 頭を上げる 時刻に 遠吠え(boss-howl)
      const intro = bossIntroTimes(bossStyle);
      const times = intro.ms;
      // ビーグライド(bee。2026年12月16日):警報を 1.7秒で 消しきり、ジェット(boss-jet)を 1回 → ピタッと 止まって 羽音(boss-buzz)
      playSound(usesShortAlarm(bossStyle) ? 'boss-alarm-short' : 'boss-alarm', { signal: encounterAudio.signal });
      if (bossStyle === 'wolf') schedule(() => playSound('boss-howl', { signal: encounterAudio.signal }), Math.round(intro.at(WOLF_HOWL_AT) * 1000));
      if (bossStyle === 'bee') {
        schedule(() => playSound('boss-jet', { signal: encounterAudio.signal }), Math.round(intro.at(BEE_JET_AT) * 1000));
        schedule(() => playSound('boss-buzz', { signal: encounterAudio.signal }), Math.round(intro.at(BEE_HOVER_AT) * 1000));
      }
      // ブロロオン(lion。2026年12月16日):エンジンが かかる → 空ぶかし → 咆哮 → 急発進(通過)→ ドリフト(急ブレーキ)
      if (bossStyle === 'lion') {
        const lionSounds: [GameSound, number][] = [
          ['boss-engine', LION_ENGINE_AT], ['boss-rev', LION_REV_SOUND_AT], ['boss-roar', LION_ROAR_AT],
          ['boss-pass', LION_LAUNCH_AT], ['boss-brake', LION_DRIFT_AT],
        ];
        lionSounds.forEach(([sound, t]) => schedule(() => playSound(sound, { signal: encounterAudio.signal }), Math.round(intro.at(t) * 1000)));
      }
      schedule(() => playSound('boss-impact', { signal: encounterAudio.signal }), Math.max(0, times.land - BOSS_IMPACT_LEAD_MS));
      schedule(() => setEncounterStep('cpu'), times.land);
      scheduleVersus(times);
      return;
    }
    playSound('start');
    schedule(() => setEncounterStep('wipe'), CARD_ENCOUNTER_WIPE_MS);
    if (round === 1) {
      const options = { signal: encounterAudio.signal };
      schedule(() => setEncounterStep('cpu'), CARD_ENCOUNTER_CPU_MS);
      // EncounterIntro の落下後半で風が強まり、380msで着地。名前の音は強拍の90ms前から。
      schedule(() => playSound('enemy-drop', options), CARD_ENCOUNTER_CPU_MS + 150);
      schedule(() => playSound('enemy-land', options), CARD_ENCOUNTER_CPU_MS + 380);
      schedule(() => playSound('enemy-name', options), CARD_ENCOUNTER_CPU_MS + 950 - 90);
    } else {
      schedule(() => {
        setEncounterStep('cpu');
        playSound('summon');
      }, CARD_ENCOUNTER_CPU_MS);
    }
    scheduleVersus({
      player: CARD_ENCOUNTER_PLAYER_MS,
      vs: CARD_ENCOUNTER_VS_MS,
      out: CARD_ENCOUNTER_OUT_MS,
      end: CARD_ENCOUNTER_MS,
    });
  };

  return { encounterStep, beginEncounter, endEncounter };
}
