import { flushSync } from 'react-dom';
import { padTrapped, pressPad, type PadButton } from './swap/integration';

// クリック・タップだけでも 最後まで遊べるようにする。展示版の対戦画面は ボタン3つだけで動くので、
// 押した場所を 左・決定・右の どれかに 読みかえて送る。
//   手札 … 1回目で えらんで浮かせ、2回目で出す(「カードを 2回」の決まりは 変えない)
//   パック … えらんでいない物は 1回目で えらび、2回目で開ける
//   連打勝負 … 画面のどこでも 1回ずつ
//   相手の登場・説明・決着 … どこを押しても 決定(つぎへ)

/** 押すたびに 画面を描き直してから つぎを送る(つづけて送っても 1つずつ 動くように) */
const send = (button: PadButton) => flushSync(() => pressPad(button));

const indexIn = (selector: string) => [...document.querySelectorAll(selector)].findIndex((item) => item.getAttribute('aria-current') === 'true');

const isArmed = () => document.querySelector('.cb-hand__slot--armed') !== null;

/** いまの位置から target まで 左右に動かす。動けたら true(指南のあいだは 光っているカードから 動かない) */
function moveTo(selector: string, target: number): boolean {
  for (;;) {
    const now = indexIn(selector);
    if (now === target) return true;
    const armed = isArmed();
    send(now < target ? 'right' : 'left');
    // 浮いているカードは はじめの1回で もどるだけ。何も変わらなければ 動けない
    if (indexIn(selector) === now && isArmed() === armed) return false;
  }
}

const HAND = '[data-testid^="hand-item-"]';
const PACK = '[data-testid^="pack-"].cb-pack';

function tap(target: Element) {
  const screen = target.closest('.cb-screen');
  if (!screen || padTrapped() || target.closest('button, a, .cb-monmon__speech--next')) return;
  const pick = (selector: string) => {
    const item = target.closest(selector);
    return item ? [...document.querySelectorAll(selector)].indexOf(item) : -1;
  };
  if (screen.classList.contains('cb-screen--player')) {
    const card = pick(HAND);
    if (card >= 0 && moveTo(HAND, card)) send('center');
    return;
  }
  if (screen.querySelector('.cb-pack-stage--choose')) {
    const pack = pick(PACK);
    if (pack < 0) return;
    if (indexIn(PACK) === pack) send('center');
    else moveTo(PACK, pack);
    return;
  }
  send('center');
}

const inMash = (target: EventTarget | null) => target instanceof Element && target.closest('.mash-duel') !== null;

export function listenTaps() {
  document.addEventListener('pointerdown', (event) => {
    if (event.button === 0 && inMash(event.target)) pressPad('center');
  });
  // 連打は 指が触れたときに 数えたので、そのあとの クリックでは 数えない
  document.addEventListener('click', (event) => { if (inMash(event.target)) event.stopPropagation(); }, true);
  document.addEventListener('click', (event) => { if (event.target instanceof Element) tap(event.target); });
}
