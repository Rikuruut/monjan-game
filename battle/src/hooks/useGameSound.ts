import { useCallback, useEffect, useRef, useState } from 'react';
import {
  closeGameAudio,
  playGameSound,
  setSfxMuted,
  setSfxVolume,
  unlockGameAudio,
} from '../audio/gameAudio';
import {
  disposeGameBgm,
  pauseGameBgm,
  setGameBgmMuted,
  setGameBgmVolume,
  startGameBgm,
  stopGameBgm,
  type GameBgmTrack,
} from '../audio/gameBgm';
import {
  disposeBattleBgm,
  preloadBattleBgm,
  previewBattleBgmSeam,
  setBattleBgmMuted,
  setBattleBgmVolume,
  startBattleBgm,
  stopBattleBgm,
  type BattleBgmSong,
} from '../audio/battleBgm';

/**
 * どの BGM を流すか:battle = battle-bgm.mp3(バトルの画面)/ boss = boss-bgm.mp3(ボス戦。battleBgm.ts)/
 * silent = 鳴らさない(ボスの登場の 警告のあいだ)/ title(タイトル)・win・lose(リザルト)・result(カードゲット)は gameBgm.ts
 */
export type BgmTrack = BattleBgmSong | 'silent' | GameBgmTrack;

function isBattleSong(track: BgmTrack): track is BattleBgmSong {
  return track === 'battle' || track === 'boss';
}

/**
 * 効果音と BGM(音のオン・オフ、音量、最初の操作で音を出せるようにする、画面を閉じたら止める)。
 * `ready` はゲームのデータが読めたか(読めたら BGM を流し始める)。`track` は いまの画面で流す BGM
 */
export function useGameSound(ready: boolean, track: BgmTrack = 'title') {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(0.55);
  const [sfxVolume, setSfxVolumeState] = useState(0.9);
  const enabledRef = useRef(true);
  const trackRef = useRef(track);
  trackRef.current = track;
  // 準備ができる前(起動のスプラッシュのあいだ など)は、ボタンを押しても BGM を始めない(できたら 下の effect が始める)
  const readyRef = useRef(ready);
  readyRef.current = ready;
  // 開発者メニューの「BGM のつなぎ目」:バトルへ移ったあと 頭からではなく つなぎ目の前から鳴らす
  const seamPendingRef = useRef(false);

  /** いまの画面の BGM を鳴らす(もう鳴っていれば そのまま) */
  const startCurrentBgm = useCallback(() => {
    if (!enabledRef.current || !readyRef.current) return;
    const current = trackRef.current;
    if (isBattleSong(current)) void startBattleBgm(current);
    else if (current !== 'silent') void startGameBgm(current);
  }, []);

  // 操作する前に始まったときは、ブラウザが音を止めていることがあるので、最初の操作で音を出せるようにする
  // (展示のキオスクは起動の設定で最初から鳴る)
  useEffect(() => {
    const unlock = () => {
      if (!enabledRef.current) return;
      void unlockGameAudio();
      startCurrentBgm();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [startCurrentBgm]);

  // 画面が変わったら BGM を切りかえる。可能な環境ではタイトル表示から再生する。
  // 自動再生が止められた場合も、スタートボタンやミュート解除のユーザー操作で必ず再試行する。
  useEffect(() => {
    if (!ready) return;
    if (track === 'tutorial' || isBattleSong(track)) preloadBattleBgm('battle');
    // バトルの画面に入ったら ボス戦の曲も 先に読んでおく(ボスの登場で すぐ鳴るように)
    if (isBattleSong(track) || track === 'silent') preloadBattleBgm('boss');
    if (isBattleSong(track)) {
      pauseGameBgm();
      if (!enabledRef.current) return;
      if (seamPendingRef.current) {
        seamPendingRef.current = false;
        void previewBattleBgmSeam(track);
      } else {
        void startBattleBgm(track);
      }
    } else if (track === 'silent') {
      stopBattleBgm();
      stopGameBgm();
    } else {
      stopBattleBgm();
      // 画面が変わったら その曲を頭から(リザルトの勝利・敗北は 1回だけ)
      stopGameBgm();
      if (enabledRef.current) void startGameBgm(track);
    }
  }, [ready, track]);

  useEffect(() => () => {
    closeGameAudio();
    disposeGameBgm();
    disposeBattleBgm();
  }, []);

  // 音を切っていないときだけ効果音を鳴らす
  const playSound = useCallback((...args: Parameters<typeof playGameSound>) => {
    if (enabledRef.current) playGameSound(...args);
  }, []);

  // バトルのはじまりの音(スタートの音と BGM。最初の操作で音を出せるようにもする)
  const playStart = useCallback(() => {
    if (!enabledRef.current) return;
    void unlockGameAudio();
    playGameSound('start');
    startCurrentBgm();
  }, [startCurrentBgm]);

  const toggleSound = useCallback(() => {
    const nextEnabled = !enabledRef.current;
    enabledRef.current = nextEnabled;
    setSoundEnabled(nextEnabled);
    setSfxMuted(!nextEnabled);
    setGameBgmMuted(!nextEnabled);
    setBattleBgmMuted(!nextEnabled);
    if (nextEnabled) {
      playGameSound('toggle');
      startCurrentBgm();
    } else if (!isBattleSong(trackRef.current)) {
      pauseGameBgm();
    }
  }, [startCurrentBgm]);

  const changeSfxVolume = useCallback((value: number) => {
    setSfxVolumeState(value);
    setSfxVolume(value);
  }, []);

  const changeBgmVolume = useCallback((value: number) => {
    setBgmVolume(value);
    setGameBgmVolume(value);
    setBattleBgmVolume(value);
  }, []);

  /** 開発用:戦闘 BGM の つなぎ目(ループの終わりの4秒前から)を聴く。バトルの画面でなければ 移ったあとに鳴らす */
  const previewBgmSeam = useCallback(() => {
    const current = trackRef.current;
    if (isBattleSong(current)) void previewBattleBgmSeam(current);
    else seamPendingRef.current = true;
  }, []);

  return {
    soundEnabled,
    bgmVolume,
    sfxVolume,
    playSound,
    playStart,
    toggleSound,
    changeSfxVolume,
    changeBgmVolume,
    previewBgmSeam,
  };
}
