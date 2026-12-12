import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { TutorialTourStep } from '../game/tutorial';
import { PadText } from '../components/PadMark';
import { GuideMascot } from '../components/GuideMascot';

// 指南の その時の説明(2026年11月24日 依頼者と決めた):
// 画面を暗くして、説明する部品だけを 水色(指南の色。2026年12月12日に 金から)のふちの穴で 明るく切りぬき、
// そばに モンモンの 吹き出しを出す(いまは スキルが はじめて手札に来たときだけ。game/tutorial.ts の TUTORIAL_TIPS)。
// 進めるのは useCardBattle.ts の pauseForTip(● で つづきへ。押すまで 待つ)。
// 文言は game/tutorial.ts の TUTORIAL_TIPS。見た目は cardbattle.css の .cb-tour。
// (はじめの 部品の説明3つ(TutorialTour)は 2026年11月30日に 外して、バトルの前の あそびかた(screens/HowToScreen.tsx)の 3枚目にした)

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// 穴の 部品のまわりの すきま・吹き出しまでの きょり(舞台の px)
const HOLE_PAD = 12;
const TIP_GAP = 30;
const STAGE_W = 1920;
const STAGE_H = 1080;

/** 部品(セレクタに合う要素 全部を 囲む四角)の位置を、舞台の px で測る。見つからない・測れないときは null */
function measure(overlay: HTMLElement, selector: string): Box | null {
  const stage = overlay.getBoundingClientRect();
  // 舞台は 画面に合わせて縮めて映しているので、見た目の px を 舞台の px に直す
  const scale = overlay.offsetWidth > 0 && stage.width > 0 ? stage.width / overlay.offsetWidth : 1;
  const root = overlay.parentElement ?? document;
  const rects = [...root.querySelectorAll(selector)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  // 画面の外(手札の下のはし など)は 切る
  const x = Math.max(0, (left - stage.left) / scale - HOLE_PAD);
  const y = Math.max(0, (top - stage.top) / scale - HOLE_PAD);
  return {
    x,
    y,
    w: Math.min(STAGE_W, (right - stage.left) / scale + HOLE_PAD) - x,
    h: Math.min(STAGE_H, (bottom - stage.top) / scale + HOLE_PAD) - y,
  };
}

/** 吹き出しの位置:穴の place の側(見つからないときは 画面の真ん中) */
function tipStyle(box: Box | null, place: TutorialTourStep['place']): CSSProperties {
  if (!box) return { left: STAGE_W / 2, top: STAGE_H / 2, translate: '-50% -50%' };
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  switch (place) {
    case 'right':
      return { left: box.x + box.w + TIP_GAP, top: cy, translate: '0 -50%' };
    case 'left':
      return { left: box.x - TIP_GAP, top: cy, translate: '-100% -50%' };
    case 'below':
      return { left: cx, top: box.y + box.h + TIP_GAP, translate: '-50% 0' };
    case 'above':
      return { left: cx, top: box.y - TIP_GAP, translate: '-50% -100%' };
  }
}

/**
 * スポットライト:部品を 金のふちの穴で切りぬき、そばに 吹き出し。
 * その時の説明(TUTORIAL_TIPS。「● OK」)で使う。count・back は 何枚かを 順に見せるとき用
 */
export function TutorialSpotlight({
  step,
  stepKey,
  count,
  back = false,
  nextLabel,
}: {
  step: TutorialTourStep;
  /** 出しなおしの key(吹き出しが はずんで出る) */
  stepKey: string | number;
  /** 「1/3」(その時の説明では 出さない) */
  count?: string;
  /** 「◀ もどる」を出すか */
  back?: boolean;
  nextLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);

  // 部品が変わったとき・画面の大きさが変わったときに 測りなおす(手札が 配られている途中でも 追いつくよう 少しあとにも)
  useLayoutEffect(() => {
    const overlay = ref.current;
    if (!overlay) return;
    const update = () => setBox(measure(overlay, step.target));
    update();
    const late = window.setTimeout(update, 450);
    window.addEventListener('resize', update);
    return () => {
      window.clearTimeout(late);
      window.removeEventListener('resize', update);
    };
  }, [step.target]);

  return (
    <div ref={ref} className={`cb-tour${box ? '' : ' cb-tour--dim'}`} role="dialog" aria-label="がめんの せつめい" data-testid="tutorial-tour">
      {box && <div className="cb-tour__hole" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} aria-hidden="true" />}
      <div key={stepKey} className={`cb-tour__tip cb-tour__tip--${box ? step.place : 'center'}`} style={tipStyle(box, step.place)}>
        {/* 案内役の モンモンが 話す(指南と同じ) */}
        <GuideMascot talking={false} className="cb-tour__mascot" testId="tutorial-tour-mascot" />
        <span className="cb-tour__body">
          <strong className="cb-tour__text" data-testid="tutorial-tour-tip">{step.text}</strong>
          <span className="cb-tour__foot">
            {back && <span className="cb-tour__back"><PadText text="◀ もどる" /></span>}
            <span className="cb-tour__next"><PadText text={nextLabel} /></span>
            {count && <span className="cb-tour__count">{count}</span>}
          </span>
        </span>
      </div>
    </div>
  );
}
