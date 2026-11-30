import { Fragment, useRef } from 'react';
import { HandIcon, HAND_META } from '../components/HandIcon';
import { popIn } from '../fx/entrance';
import { useGSAP } from '../fx/gsap';
import type { Hand } from '../types';

// 指南の はじめの説明(1体目の エンカウントのあと、最初の相手のターンの前。2026年11月24日)。
// ルールを1枚だけ:三すくみの図と 2行。読み終わったら ● で閉じて、そこからは 子供が 自分で操作する。
// 閉じるのは useCardBattle.ts(● か CARD_TUTORIAL_INTRO_AUTO_MS)。見た目は cardbattle.css の .cb-tutorial-intro

// 矢印は「かつ」の向き:グー → チョキ → パー → グー
const RULE: Hand[] = ['rock', 'scissors', 'paper', 'rock'];

export function TutorialIntro() {
  const rootRef = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    popIn(root.querySelector('.cb-tutorial-intro__card')!);
    popIn(root.querySelectorAll('.cb-tutorial-intro__hand'), 0.25);
  }, { scope: rootRef });

  return (
    <div ref={rootRef} className="cb-tutorial-intro" role="dialog" aria-label="あそびかた" data-testid="tutorial-intro">
      <div className="cb-tutorial-intro__card">
        <span className="cb-tutorial-intro__badge">あそびかた</span>
        <h2 className="cb-tutorial-intro__title">カードで じゃんけん バトル！</h2>
        <div className="cb-tutorial-intro__rule" aria-label="グーは チョキに、チョキは パーに、パーは グーに かつ">
          {RULE.map((hand, index) => (
            <Fragment key={index}>
              {index > 0 && (
                <span className="cb-tutorial-intro__win" aria-hidden="true">
                  <i>▶</i>
                  <small>かつ</small>
                </span>
              )}
              <span className="cb-tutorial-intro__hand" aria-hidden="true">
                <HandIcon hand={hand} />
                <b>{HAND_META[hand].label}</b>
              </span>
            </Fragment>
          ))}
        </div>
        <ul className="cb-tutorial-intro__lines">
          <li>じゃんけんに かつと <em>こうげき！</em></li>
          <li>あいての HP を <em>0</em> に したら かち！</li>
        </ul>
        <p className="cb-tutorial-intro__go">● で はじめる</p>
      </div>
    </div>
  );
}
