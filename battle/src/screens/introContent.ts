import { GUIDE_NAME } from '../components/GuideMascot';
import { assetUrl } from '../integration';

/**
 * セリフ(\n で 改行・[ ] で かこんだ語は 色を変えて 目立たせる)と、吹き出しの上に出す絵(2026年12月12日に 依頼者が 直した)。
 * 漢字を足したら boot/assetManifest.ts の GAME_KANJI にも足す(先読みしていない字が 遅れて出ないように。テストで確かめる)
 */
export const INTRO_LINES = [
  { text: `やあ！僕は${GUIDE_NAME}。\nモンじゃんの世界へようこそ！`, scene: 'logo' },
  { text: 'この世界では、[どうぶつ] と 身の回りの [モノ] が\n合体できるんだ！', scene: 'fusion' },
  { text: 'きみだけのモンスターをつくって、\nカードでバトルしよう！', scene: 'battle' },
  { text: 'まずはスマホで [どうぶつ] を選んで、\n[モノ]の写真をとってね！', scene: 'phone' },
] as const;

export type IntroScene = typeof INTRO_LINES[number]['scene'];

// タイトルで先読みする順に定義する。ロゴとモンモンは起動時に読み込み済み。
export const INTRO_ART = {
  lion: '/static/phone/animals/lion.webp',
  camera: '/static/phone/camera-icon-192.png',
  fusionResult: assetUrl('/monsters/boss_lion_car.png'),
  gorilla: assetUrl('/monsters/round1/round1_gorilla_scissors.png'),
  triceratops: assetUrl('/monsters/round1/round1_triceratops_pineapple.png'),
  spider: assetUrl('/monsters/round1/round1_spider_pinecone.png'),
};
