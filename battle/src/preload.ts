import { HAND_META } from './components/HandIcon';
import type { GameData } from './data/loadGameData';
import { assetUrl } from './integration';

// バトルで使う大きな絵を、先に読んで展開しておく(召喚・じゃんけん・背景が出た瞬間に、読みこみで止まらないように)。
// ゲームの進み方は待たない(読めなくても、出たときに読むだけ)
const BATTLE_BACKGROUND = assetUrl('/backgrounds/fantasy-meadow-battle.png');

/** 絵を1枚 読んで展開する。読めたら・読めなかったら 解決する(起動のスプラッシュは これを待つ) */
export function preloadImage(url: string): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  // decode のない環境(テストの jsdom など)では、読みこみだけ
  if (typeof img.decode !== 'function') return Promise.resolve();
  return img.decode().catch(() => {});
}

export function preloadImages(urls: string[]): Promise<void> {
  return Promise.all(urls.map(preloadImage)).then(() => undefined);
}

/** データが読めたら呼ぶ:自分・本番の相手・練習の相手・じゃんけんの手・バトルの背景 */
export function preloadBattleImages(data: GameData) {
  const monsters = [data.player.image, data.cpu.image, data.practiceCpu.image];
  const hands = Object.values(HAND_META).map((meta) => meta.image);
  void preloadImages([...new Set([...monsters, ...hands, BATTLE_BACKGROUND])]);
}
