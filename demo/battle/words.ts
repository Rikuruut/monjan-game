import { TOUCH } from './swap/integration';

// 展示版の「ボタン」の言葉を(../kanji.json で 漢字に かえたあとの文で)、体験版の言葉に かえる。◀ ● ▶ は あとで キーの絵になる(swap/components/PadMark.tsx)。
// 指で遊ぶ端末では キーの絵を出さず「タップ」と書く。上から順に当てる

const KEY_WORDS: [string, string][] = [
  ['どのボタンでも', 'どのキーでも'],
];

const TOUCH_WORDS: [string, string][] = [
  ['◀ ▶ で選んで、● を2回押すとカードを出すよ！', 'カードを2回タップすると出せるよ！'],
  ['◀ ▶ で選んで ● で決定', 'カードを2回タップで出す'],
  ['◀ ▶ で選んで ● で開ける！', 'パックをタップして開けよう！'],
  ['どのボタンでも連打！', '画面を連打！'],
  ['どのボタンでもたくさん押そう！', '画面をたくさんタップしよう！'],
  ['● を押してね', 'カードをタップしてね'],
  ['● で選ぼう！', 'カードをタップしよう！'],
  ['● を押そう！', 'タップしよう！'],
  ['もう一度 ● で', 'もう一度タップで'],
  ['● で', 'タップで'],
  ['● ', ''],
];

export function demoWords(text: string): string {
  return (TOUCH ? TOUCH_WORDS : KEY_WORDS).reduce((words, [from, to]) => words.replace(from, to), text);
}
