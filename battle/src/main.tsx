import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/base.css';
import './styles/title.css';
import './styles/battle.css';
import './styles/effects.css';
import './styles/result.css';
import './styles/cardbattle.css';
import './styles/howto.css';
import './styles/intro.css';
import './styles/splash.css';
import './styles/devmenu.css';   // 開発者メニューの 札(自動プレイ中・もう一度)。パネルは DevMenu.tsx が 共通の CSS を読む

// 字体は撮影・合体の画面と同じもの(Dela Gothic One・M PLUS Rounded 1c)を、サーバー(generator)の static/vendor/fonts/ から読む。
// index.html に書くとビルドが /battle/ の中のファイルとして扱おうとするので、ここで足す。
// サーバーがないとき(npm run dev で単体のとき)は、代わりの字体で表示される
const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.href = '/static/vendor/fonts/gacha.css';
document.head.appendChild(fonts);

// 重さの計器(開発者メニューの「負荷計測」。撮影側と共通の generator/static/common/perf-meter.js)。
// オンのまま ページを移ってきたら すぐ測りはじめるので、いつも読む(サーバーがないときは 読めないだけ)
const perfMeter = document.createElement('script');
perfMeter.src = '/static/common/perf-meter.js';
document.head.appendChild(perfMeter);

// キオスクで 右クリック・長押しのメニュー(画像検索など)・ドラッグ・文字の選択を 始めさせない(CSS の base.css と2重に)。
// 入力欄と 開発者メニューの中は ふつうのまま(撮影側は generator/static/common/core.js に同じもの)
for (const type of ['contextmenu', 'dragstart', 'selectstart']) {
  document.addEventListener(type, (ev) => {
    // selectstart は 文字(テキストノード)が対象になることがあるので、そのときは 親の要素で見る
    const target = ev.target instanceof Text ? ev.target.parentElement : ev.target;
    if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true'], .mdm, .msf-root")) return;
    ev.preventDefault();
  });
}

// スタッフ操作の 特別な ページ(/battle/?staff=…)が ブラウザの 履歴から 復元されたら、くり返さず 通常の タイトルへ
// (design/staff-menu.md の 6.1。読み直しなら integration.ts の readLaunch が 引き継ぎなしとして タイトルにする)
window.addEventListener('pageshow', (event) => {
  if (event.persisted && new URLSearchParams(window.location.search).has('staff')) window.location.replace(import.meta.env.BASE_URL);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
