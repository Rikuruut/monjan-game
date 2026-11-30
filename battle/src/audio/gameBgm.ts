import { assetUrl } from '../integration';

// バトルの画面のほかで流す BGM(2026年11月30日。依頼者が入れた曲。それまでは adorable.mp3 の1曲だった)。
// タイトル = title / あそびかた = tutorial / リザルト(しょうり・おしかった)= win・lose(1回だけ)/ カードゲット = result。
// バトルの画面の曲は battleBgm.ts(Web Audio で切れずにループ)
export type GameBgmTrack = 'title' | 'tutorial' | 'win' | 'lose' | 'result';

interface TrackSpec {
  path: string;
  /** ループするか(勝利・敗北は 短い曲なので 1回だけ) */
  loop: boolean;
  /** 音量の係数(BGM の音量つまみに かける。曲の大きさが ちがうときは ここで そろえる) */
  volume: number;
}

// 音量の係数(2026年11月30日。「曲ごとに差がある・基準は すこし大きめに」と言われて そろえた)。
// 曲の大きさ(音のある部分の RMS。Edge の decodeAudioData で測った):タイトル -18.5dB・勝利 -18.3dB・リザルト -18.3dB・
// 敗北 -16.1dB・戦闘 -18.5dB。差は ほぼ係数だった(戦闘 0.9・ほか 0.5 で 戦闘だけ 約5dB 大きかった)ので、
// 基準を 戦闘の 0.9 から +1.7dB の 1.1 にして、どれも同じ大きさになるように 敗北だけ 2.3dB 下げた。
// 曲を差しかえたら 測りなおす。HTMLAudio の volume は 1 までなので、つまみを最大近くにすると 1 で止まる
export const GAME_BGM_TRACKS: Record<GameBgmTrack, TrackSpec> = {
  title: { path: assetUrl('/audio/title-bgm.mp3'), loop: true, volume: 1.1 },
  win: { path: assetUrl('/audio/win-bgm.mp3'), loop: false, volume: 1.1 },
  lose: { path: assetUrl('/audio/lose-bgm.mp3'), loop: false, volume: 0.85 },
  result: { path: assetUrl('/audio/result-bgm.mp3'), loop: true, volume: 1.1 },
  // あそびかた の スライド(2026年11月30日。依頼者が入れた曲。大きさは まだ測っていないので 仮に ほかと同じ 1.1)
  tutorial: { path: assetUrl('/audio/tutorial-bgm.mp3'), loop: true, volume: 1.1 },
};

/** HTMLAudio に入れる音量(1 をこえると エラーになるので 止める) */
function audioVolume(track: GameBgmTrack) {
  return Math.min(1, GAME_BGM_TRACKS[track].volume * bgmVolume);
}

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
    audio.volume = audioVolume(track);
    audio.muted = bgmMuted;
    const created = audio;
    audio.addEventListener?.('error', () => {
      console.error(`[モンじゃん！] BGMを読み込めませんでした: ${spec.path}`, created.error);
    });
    players.set(track, audio);
  }
  return audio;
}

/**
 * 起動のスプラッシュ(boot/)から:その曲を 止まらずに鳴らせるところまで 先に読みこむ(鳴らさない)。
 * 読めたら・読めなかったら 解決する
 */
export function preloadGameBgm(track: GameBgmTrack): Promise<void> {
  const audio = getPlayer(track);
  // HAVE_ENOUGH_DATA(4)なら もう読めている
  if (!audio || audio.readyState >= 4 || typeof audio.addEventListener !== 'function') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      audio.removeEventListener('canplaythrough', done);
      audio.removeEventListener('error', done);
      resolve();
    };
    audio.addEventListener('canplaythrough', done);
    audio.addEventListener('error', done);
    audio.load();
  });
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
  players.forEach((audio, key) => { audio.volume = audioVolume(key); });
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
