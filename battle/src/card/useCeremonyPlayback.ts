import { useRef, useState } from 'react';
import type { GameSound } from '../audio/gameAudio';
import { useTimers } from '../hooks/useTimers';
import { CEREMONY_LOCK_MS, type CeremonyBgm } from './ceremony';

type PlaybackOptions = {
  playSound?: (sound: GameSound) => void;
  onCeremonyBgm?: (track: CeremonyBgm) => void;
  onContinue: () => void;
};

type CeremonyPlan = {
  duration: number;
  sounds: readonly { at: number; sound: GameSound }[];
  bgm?: { at: number; track: CeremonyBgm } | null;
};

/** 決着とリザルトの音・決定ボタン。画面の演出だけを止められるよう専用のタイマーを使う。 */
export function useCeremonyPlayback({ playSound, onCeremonyBgm, onContinue }: PlaybackOptions) {
  const { schedule, clearTimers } = useTimers();
  const [done, setDone] = useState(false);
  const pendingBgm = useRef<CeremonyBgm | null>(null);
  const readyAt = useRef<number | null>(null);

  const reset = () => {
    clearTimers();
    pendingBgm.current = null;
    readyAt.current = null;
    setDone(false);
  };

  const changeBgm = () => {
    const track = pendingBgm.current;
    if (!track) return;
    pendingBgm.current = null;
    onCeremonyBgm?.(track);
  };

  // スキップ時も曲だけは切り替え、残っている効果音と自動完了の予約は取り消す。
  const complete = () => {
    clearTimers();
    changeBgm();
    readyAt.current = Date.now() + CEREMONY_LOCK_MS;
    setDone(true);
  };

  const start = ({ duration, sounds, bgm }: CeremonyPlan) => {
    reset();
    for (const cue of sounds) {
      if (cue.at <= 0) playSound?.(cue.sound);
      else schedule(() => playSound?.(cue.sound), cue.at);
    }
    if (bgm) {
      pendingBgm.current = bgm.track;
      schedule(changeBgm, bgm.at);
    }
    schedule(complete, duration);
  };

  const press = () => {
    if (readyAt.current === null) {
      complete();
      return;
    }
    if (Date.now() >= readyAt.current) onContinue();
  };

  return { done, start, press, reset };
}
