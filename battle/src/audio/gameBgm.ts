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

// 曲全体のラウドネスを測り、既定のつまみ（0.55）で戦闘・撮影と同じ -21.5 LUFS に合わせる。
export const GAME_BGM_TRACKS: Record<GameBgmTrack, TrackSpec> = {
  title: { path: assetUrl('/audio/title-bgm.mp3'), loop: true, volume: 0.914 },
  win: { path: assetUrl('/audio/win-bgm.mp3'), loop: false, volume: 0.809 },
  lose: { path: assetUrl('/audio/lose-bgm.mp3'), loop: false, volume: 0.72 },
  result: { path: assetUrl('/audio/result-bgm.mp3'), loop: true, volume: 0.943 },
  tutorial: { path: assetUrl('/audio/tutorial-bgm.mp3'), loop: true, volume: 0.943 },
};

// タイトル → みんなのカードは別ページなので、HTMLAudio はページ移動で破棄される。
// 再生位置を sessionStorage で受け渡し、次のページで同じ曲の続きから鳴らす。
export const TITLE_BGM_HANDOFF_KEY = 'monjan-title-bgm-handoff';
const TITLE_BGM_HANDOFF_MAX_AGE_MS = 30_000;

interface TitleBgmHandoff {
  position: number;
  savedAt: number;
  bgmVolume: number;
  muted: boolean;
}

function sessionStorageOrNull(): Storage | null {
  if (typeof window === 'undefined') return null;
  try { return window.sessionStorage; } catch { return null; }
}

function takeTitleBgmHandoff(now = Date.now()): TitleBgmHandoff | null {
  const storage = sessionStorageOrNull();
  if (!storage) return null;
  try {
    const raw = storage.getItem(TITLE_BGM_HANDOFF_KEY);
    storage.removeItem(TITLE_BGM_HANDOFF_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<TitleBgmHandoff>;
    const age = now - Number(value.savedAt);
    if (!Number.isFinite(age) || age < 0 || age > TITLE_BGM_HANDOFF_MAX_AGE_MS) return null;
    const position = Number(value.position);
    const volume = Number(value.bgmVolume);
    if (!Number.isFinite(position) || position < 0 || !Number.isFinite(volume)) return null;
    return {
      position: position + age / 1000,
      savedAt: now,
      bgmVolume: Math.min(1, Math.max(0, volume)),
      muted: value.muted === true,
    };
  } catch {
    return null;
  }
}

/** タイトル曲の再生位置を、次に開く「みんなのカード」へ渡す。 */
export function saveTitleBgmHandoff(now = Date.now()) {
  const storage = sessionStorageOrNull();
  if (!storage) return;
  const audio = players.get('title');
  const position = Number(audio?.currentTime);
  const handoff: TitleBgmHandoff = {
    position: Number.isFinite(position) && position >= 0 ? position : 0,
    savedAt: now,
    bgmVolume,
    muted: bgmMuted,
  };
  try { storage.setItem(TITLE_BGM_HANDOFF_KEY, JSON.stringify(handoff)); } catch { /* 保存できなくてもページ移動は続ける */ }
}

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
    if (track === 'title') {
      const handoff = takeTitleBgmHandoff();
      if (handoff) {
        bgmVolume = handoff.bgmVolume;
        bgmMuted = handoff.muted;
        audio.volume = audioVolume(track);
        audio.muted = bgmMuted;
        // 読みこみ前でも多くのブラウザは位置を受け付ける。受け付けない場合は metadata のあとに再度合わせる。
        const seek = () => {
          const duration = audio?.duration;
          const position = duration && Number.isFinite(duration) ? handoff.position % duration : handoff.position;
          try { if (audio) audio.currentTime = position; } catch { /* loadedmetadata でもう一度試す */ }
        };
        seek();
        audio.addEventListener?.('loadedmetadata', seek, { once: true });
      }
    }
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
 * 失敗は起動レポートに残し、タイトル操作は待たせない。
 */
export function preloadGameBgm(track: GameBgmTrack): Promise<void> {
  const audio = getPlayer(track);
  // HAVE_ENOUGH_DATA(4)なら もう読めている
  if (!audio || audio.readyState >= 4 || typeof audio.addEventListener !== 'function') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = (event: Event) => {
      audio.removeEventListener('canplaythrough', done);
      audio.removeEventListener('error', done);
      if (event.type === 'error') reject(new Error(track));
      else resolve();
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
