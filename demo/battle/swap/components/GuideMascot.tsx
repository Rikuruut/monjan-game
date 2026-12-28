import { plainText, TypedText as ShowTypedText } from '@battle/components/GuideMascot';
import { demoWords } from '../../words';

// モンモンの セリフの「ボタン」を 体験版の言葉にする。ほかは 展示版のまま
export * from '@battle/components/GuideMascot';

export function TypedText({ text, shown, furigana }: { text: string; shown: number; furigana?: boolean }) {
  const words = demoWords(text);
  // 字の数が変わるので、出ている割合で そろえる(最後まで出ていれば 全部)
  const from = plainText(text).length;
  const to = plainText(words).length;
  return <ShowTypedText text={words} shown={shown >= from ? to : Math.round((shown / from) * to)} furigana={furigana} />;
}
