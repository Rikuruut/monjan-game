import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// 部品の CSS は styles/ より 先(展示版の main.tsx と 同じ順。あとに すると 結果の画面の カードが まんなかへ ずれた)
import { App } from './App';
import '@battle/styles/base.css';
import '@battle/styles/battle.css';
import '@battle/styles/effects.css';
import '@battle/styles/result.css';
import '@battle/styles/cardbattle.css';
import '@battle/styles/howto.css';
import '@battle/styles/intro.css';
import '../src/keys.css';
import './demo-battle.css';
import { findEgg } from './monsters';
import { TOUCH } from './swap/integration';
import { listenTaps } from './tap';

document.documentElement.classList.toggle('touch', TOUCH);
for (const type of ['contextmenu', 'dragstart', 'selectstart']) document.addEventListener(type, (event) => event.preventDefault());

const shelf = () => window.location.replace('../');
const egg = findEgg(new URLSearchParams(window.location.search).get('egg'));
const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];

// たまごを えらんで 来たときだけ はじめる。読み直し・「もどる」「すすむ」で 来たら はじめ(タイトル)から
if (!egg || visit?.type === 'reload' || visit?.type === 'back_forward') shelf();
else {
  window.addEventListener('pageshow', (event) => { if (event.persisted) shelf(); });
  listenTaps();
  createRoot(document.getElementById('root')!).render(
    <StrictMode><App egg={egg} onFailed={() => document.documentElement.classList.add('load-failed')} /></StrictMode>,
  );
}
