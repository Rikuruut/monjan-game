import { useEffect, useRef } from 'react';

// 体験版の つなぎ(展示版の battle/src/integration.ts の代わり)。
// サーバー・撮影の画面・印刷には つながない。素材の場所は このページから見た場所にし、キー・クリック・タップを ここで受ける

export type PadButton = 'left' | 'center' | 'right';

/** 展示版の開発用の部品が 名前だけ使う(体験版に その画面はない) */
export const BASE_URL = './';

/** 指で遊ぶ端末(えらぶ画面の demo.js と同じ見分け方) */
export const TOUCH = window.matchMedia('(hover: none) and (pointer: coarse)').matches;

/**
 * battle/public/ のファイルの場所。CSS の変数に入れても ずれないよう、完全な URL にする。
 * PNG は demo/build.py が 軽い WebP にして置くので、名前も読みかえる
 * 下の印は、使わない絵の名前を できあがりに残さないため
 */
/* @__NO_SIDE_EFFECTS__ */
export function assetUrl(path: string): string {
  return path.startsWith('/') ? new URL('.' + path.replace(/\.png$/, '.webp'), document.baseURI).href : path;
}

type Curtain = { leave(url: string): void };

/** 葉のカーテンを閉じてから 移る(読めていなければ すぐ移る) */
export function navigateTo(url: string) {
  const curtain = (window as Window & { monjanCurtain?: Curtain }).monjanCurtain;
  if (curtain) curtain.leave(url);
  else window.location.href = url;
}

export function padButtonOf(key: string): PadButton | null {
  if (key === 'ArrowLeft') return 'left';
  if (key === 'ArrowRight') return 'right';
  if (key === 'Enter' || key === ' ') return 'center';
  return null;
}

type Handler = { current: (button: PadButton) => void };
const handlers = new Set<Handler>();
// 2つから えらぶ窓(Choice.tsx)が出ているあいだは、いちばん上の窓だけが キーを受ける
const traps: Handler[] = [];

export function pressPad(button: PadButton) {
  const trap = traps.at(-1);
  if (trap) trap.current(button);
  else for (const handler of [...handlers]) handler.current(button);
}

export const padTrapped = () => traps.length > 0;

/** 消音のボタンなど、自分で キーを使うもの */
const ownKeys = (event: KeyboardEvent) => event.target instanceof Element && event.target.closest('[data-own-keys]') !== null;

window.addEventListener('keydown', (event) => {
  const button = padButtonOf(event.key);
  if (!button || ownKeys(event) || event.ctrlKey || event.altKey || event.metaKey) return;
  // クリックしたあとの ボタンが Enter・Space で いっしょに押されないように
  event.preventDefault();
  if (!event.repeat) pressPad(button);
});
window.addEventListener('keyup', (event) => {
  if (event.key === ' ' && !ownKeys(event)) event.preventDefault();
});

function useLatest(handler: Handler['current']) {
  const ref = useRef(handler);
  ref.current = handler;
  return ref;
}

export function usePadButtons(handler: (button: PadButton) => void) {
  const ref = useLatest(handler);
  useEffect(() => {
    handlers.add(ref);
    return () => { handlers.delete(ref); };
  }, []);
}

/** このあいだは ほかの画面に キーを渡さない */
export function usePadTrap(handler: (button: PadButton) => void) {
  const ref = useLatest(handler);
  useEffect(() => {
    traps.push(ref);
    return () => { traps.splice(traps.indexOf(ref), 1); };
  }, []);
}
