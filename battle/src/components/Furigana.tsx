import { Fragment, type ReactNode } from 'react';
import { PadText } from './PadMark';

/**
 * チュートリアルに出る漢字の読み。
 * 長い語を先に照合するので、「相手」は「手」より先に1つのルビとして描く。
 */
export const TUTORIAL_READINGS = {
  相手: 'あいて',
  手札: 'てふだ',
  山札: 'やまふだ',
  回復: 'かいふく',
  自分: 'じぶん',
  一度: 'いちど',
  種類: 'しゅるい',
  自動: 'じどう',
  合体: 'がったい',
  今回: 'こんかい',
  勝負: 'しょうぶ',
  全部: 'ぜんぶ',
  同: 'おな',
  何: 'なに',
  見: 'み',
  出: 'だ',
  持: 'も',
  選: 'えら',
  止: 'と',
  楽: 'たの',
  浮: 'う',
  手: 'て',
  今: 'いま',
  数: 'かず',
  多: 'おお',
  方: 'ほう',
  勝: 'か',
  押: 'お',
  大: 'だい',
  引: 'ひ',
  使: 'つか',
  枚: 'まい',
  増: 'ふ',
  直: 'なお',
  強: 'つよ',
  中: 'ちゅう',
} as const;

type Reading = { base: string; reading?: string };

const READING_ENTRIES = Object.entries(TUTORIAL_READINGS)
  .sort(([a], [b]) => b.length - a.length);

/** 文を、ルビを付ける語とそれ以外に分ける。 */
export function furiganaParts(text: string): Reading[] {
  const parts: Reading[] = [];
  let plain = '';
  let index = 0;
  const pushPlain = () => {
    if (!plain) return;
    parts.push({ base: plain });
    plain = '';
  };

  while (index < text.length) {
    const entry = READING_ENTRIES.find(([base]) => text.startsWith(base, index));
    if (!entry) {
      plain += text[index];
      index += 1;
      continue;
    }
    pushPlain();
    parts.push({ base: entry[0], reading: entry[1] });
    index += entry[0].length;
  }
  pushPlain();
  return parts;
}

/** 文字送りをしない説明文にルビを付ける。 */
export function FuriganaText({ text }: { text: string }): ReactNode {
  return furiganaParts(text).map((part, index) => part.reading ? (
    <ruby key={index} className="furigana">
      {part.base}
      <rt aria-hidden="true">{part.reading}</rt>
    </ruby>
  ) : <Fragment key={index}><PadText text={part.base} /></Fragment>);
}

/**
 * 文字送り中の説明文にルビを付ける。
 * 漢字がすべて見えた時点で読みを出し、まだ出ていない字と読みは場所だけ確保する。
 */
export function TypedFuriganaText({ text, shown }: { text: string; shown: number }): ReactNode {
  let left = shown;
  return furiganaParts(text).map((part, index) => {
    const visibleLength = Math.max(0, Math.min(part.base.length, left));
    const visible = part.base.slice(0, visibleLength);
    const rest = part.base.slice(visibleLength);
    left -= part.base.length;

    if (!part.reading) return (
      <Fragment key={index}>
        <PadText text={visible} />
        {rest && <span className="intro__rest" aria-hidden="true"><PadText text={rest} /></span>}
      </Fragment>
    );

    return (
      <ruby key={index} className="furigana">
        {visible}
        {rest && <span className="intro__rest" aria-hidden="true">{rest}</span>}
        <rt className={rest ? 'furigana__rest' : undefined} aria-hidden="true">{part.reading}</rt>
      </ruby>
    );
  });
}
