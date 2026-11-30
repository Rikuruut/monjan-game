import { assetUrl } from '../integration';

// バトルの画面のほかで流す BGM(2026年11月30日。依頼者が入れた曲。それまでは adorable.mp3 の1曲だった)。
// タイトル = title / リザルト(しょうり・おしかった)= win・lose(1回だけ)/ カードゲット = result。
// バトルの画面の曲は battleBgm.ts(Web Audio で切れずにループ)
export type GameBgmTrack = 'title' | 'win' | 'lose' | 'result';

interface TrackSpec {
  path: string;
  /** ループするか(勝利・敗北は 短い曲なので 1回だけ) */
  loop: boolean;
  /** 音量の係数(BGM の音量つまみに かける。曲の大きさが ちがうときは ここで そろえる) */
  volume: number;
}

export const GAME_BGM_TRACKS: Record<GameBgmTrack, TrackSpec> = {
  title: { path: assetUrl('/audio/title-bgm.mp3'), loop: true, volume: 0.5 },
  win: { path: assetUrl('/audio/win-bgm.mp3'), loop: false, volume: 0.5 },
  lose: { path: assetUrl('/audio/lose-bgm.mp3'), loop: false, volume: 0.5 },
  result: { path: assetUrl('/audio/result-bgm.mp3'), loop: true, volume: 0.5 },
};

const players = new Map<GameBgmTrack, HTMLAudioElement>();
let bgmVolume = 0.55;
let bgmMuted = false;

function getPlayer(track: GameBgmTrack): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  let audio = players.get(track);
  if (!audio) {
    const spec = GAME_BGM_TRACKS[track];
    audio = new Audio(spec.path);
    audio.loop = spec.loop;
    audio.preload = 'auto';
    audio.volume = spec.volume * bgmVolume;
    audio.muted = bgmMuted;
    const created = audio;
    audio.addEventListener?.('error', () => {
      console.error(`[モンじゃん！] BGMを読み込めませんでした: ${spec.path}`, created.error);
    });
    players.set(track, audio);
  }
  return audio;
}

/** その曲を鳴らす(ほかの曲は止めて頭へ。もう鳴っていれば そのまま。1回だけの曲が 鳴り終わっていたら 鳴らし直さない) */
export async function startGameBgm(track: GameBgmTrack = 'title'): Promise<void> {
  players.forEach((audio, key) => {
    if (key === track) return;
    audio.pause();
    audio.currentTime = 0;
  });
  const bgm = getPlayer(track);
  if (!bgm || !bgm.paused || bgm.ended) return;

  try {
    await bgm.play();
  } catch (error) {
    // ブラウザが自動再生を止めた場合は、次のユーザー操作で再試行する。
    console.warn('[モンじゃん！] BGM再生が保留されました。次のユーザー操作で再試行します。', error);
  }
}

export function pauseGameBgm() {
  players.forEach((audio) => audio.pause());
}

export function setGameBgmVolume(value: number) {
  bgmVolume = Math.min(1, Math.max(0, value));
  players.forEach((audio, key) => { audio.volume = GAME_BGM_TRACKS[key].volume * bgmVolume; });
}

export function setGameBgmMuted(value: boolean) {
  bgmMuted = value;
  players.forEach((audio) => { audio.muted = value; });
}

/** 全部の曲を止めて 頭へ(次に鳴らすと はじめから。1回だけの曲も また鳴る) */
export function stopGameBgm() {
  players.forEach((audio) => {
    audio.pause();
    audio.currentTime = 0;
  });
}

export function disposeGameBgm() {
  players.forEach((audio) => {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  });
  players.clear();
}
