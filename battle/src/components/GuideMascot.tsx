import { useEffect, useRef, useState } from 'react';
import { assetUrl } from '../integration';
import { INTRO_CHAR_MS } from '../timings';
import { TypedFuriganaText } from './Furigana';
import { PadText } from './PadMark';

// 案内役のマスコット「モンモン」と、セリフを 1文字ずつ出す部品。
// 導入(screens/IntroScreen.tsx)と、戦闘の指南(card/TutorialGuide.tsx の TutorialGuideSpeech・スキルの スポットライト)で 共用する
// (2026年12月12日に IntroScreen.tsx から 切り出した)。見た目の class は 導入と同じ .intro__guide*(styles/intro.css)で、
// 大きさ・位置は 外側の枠で決める(戦闘は cardbattle.css の .cb-monmon)

/** 案内役の名前(仮) */
export const GUIDE_NAME = 'モンモン';

/** マスコットの絵(ふつう・口を開けた絵)。ないときは CSS の仮の すがた */
export const GUIDE_IMAGE_PATHS = {
  idle: assetUrl('/assets/guide/mascot.webp'),
  talk: assetUrl('/assets/guide/mascot-talk.webp'),
} as const;

/** 見える字だけ([ ] を除く) */
export const plainText = (text: string) => text.replace(/[[\]]/g, '');

/** はじめの shown 字だけを出し、のこりは 場所だけ取る([ ] の語は 色を変える。\n は 改行。◀ ● ▶ は ボタンの しるし) */
export function TypedText({ text, shown, furigana = false }: { text: string; shown: number; furigana?: boolean }) {
  const parts = text.split(/(\[[^\]]*\])/).filter(Boolean);
  let left = shown;
  return (
    <>
      {parts.map((part, index) => {
        const mark = part.startsWith('[');
        const body = mark ? part.slice(1, -1) : part;
        const shownInPart = Math.max(0, Math.min(body.length, left));
        const visible = body.slice(0, shownInPart);
        const rest = body.slice(visible.length);
        left -= body.length;
        return (
          <span key={index} className={mark ? 'intro__mark' : undefined}>
            {furigana ? (
              <TypedFuriganaText text={body} shown={shownInPart} />
            ) : (
              <>
                <PadText text={visible} />
                {/* まだ出ていない字も 場所だけ取っておく(吹き出しの大きさが 変わらないように) */}
                {rest && <span className="intro__rest" aria-hidden="true"><PadText text={rest} /></span>}
              </>
            )}
          </span>
        );
      })}
    </>
  );
}

/**
 * セリフを 1文字ずつ出す(text が変わったら 頭から)。
 * shown:出ている字の数 / typing:途中か / isTyping・showAll:ボタンの処理から読む・全文を出す(ref なので 古い描画の値にならない)
 */
export function useTypewriter(text: string, charMs = INTRO_CHAR_MS) {
  const length = plainText(text).length;
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);
  const lengthRef = useRef(length);
  lengthRef.current = length;
  useEffect(() => {
    shownRef.current = 0;
    setShown(0);
    if (length === 0) return;
    const timer = window.setInterval(() => {
      const next = Math.min(length, shownRef.current + 1);
      shownRef.current = next;
      setShown(next);
      if (next >= length) window.clearInterval(timer);
    }, charMs);
    return () => window.clearInterval(timer);
  }, [text, charMs]);
  return {
    shown,
    typing: shown < length,
    isTyping: () => shownRef.current < lengthRef.current,
    showAll: () => {
      shownRef.current = lengthRef.current;
      setShown(lengthRef.current);
    },
  };
}

/** 案内役のマスコット(絵がないあいだは CSS の仮の すがた:丸い からだ・「モ」の角・目・口) */
export function GuideMascot({ talking, className, testId = 'intro-guide' }: { talking: boolean; className?: string; testId?: string }) {
  const [art, setArt] = useState<'unknown' | 'ok' | 'none'>('unknown');
  // 口を開けた絵が ないときは、ふつうの絵を 弾ませて 話しているように見せる
  const [talkArt, setTalkArt] = useState(true);
  const classes = ['intro__guide', className ?? '', talking ? 'intro__guide--talk' : '', art === 'ok' && !talkArt ? 'intro__guide--solo' : ''];
  return (
    <div className={classes.filter(Boolean).join(' ')} data-testid={testId} aria-hidden="true">
      {art !== 'none' && (
        <>
          <img
            className="intro__guide-art intro__guide-art--idle"
            src={GUIDE_IMAGE_PATHS.idle}
            alt=""
            draggable={false}
            hidden={art !== 'ok'}
            onLoad={() => setArt('ok')}
            onError={() => setArt('none')}
          />
          {art === 'ok' && talkArt && (
            <img
              className="intro__guide-art intro__guide-art--talk"
              src={GUIDE_IMAGE_PATHS.talk}
              alt=""
              draggable={false}
              onError={() => setTalkArt(false)}
            />
          )}
        </>
      )}
      {art !== 'ok' && (
        <span className="intro__mascot" aria-hidden="true">
          <i className="intro__horn intro__horn--l" />
          <i className="intro__horn intro__horn--r" />
          <i className="intro__eye intro__eye--l" />
          <i className="intro__eye intro__eye--r" />
          <i className="intro__cheek intro__cheek--l" />
          <i className="intro__cheek intro__cheek--r" />
          <i className="intro__mouth" />
        </span>
      )}
    </div>
  );
}
