import { useRef, type CSSProperties } from 'react';
import { specialMoveFontSize, specialMoveName, specialMoveParts, type AttributeTheme } from '../attributes';
import { PadText } from '../components/PadMark';
import { MonsterImage } from '../components/MonsterCard';
import { gsap, prefersReducedMotion, SplitText, useGSAP } from '../fx/gsap';
import { SPECIAL_CARD_MS, SPECIAL_CHARGE_MS, SPECIAL_INPUT_MS } from '../timings';
import type { Monster } from '../types';
import './specialCutin.css';
import { CardAura } from './CardAura';

// 必殺技のカットインの名前。撮った物とタイプの言葉を2行に分け、長いほど字を小さくして枠に収める
function SpecialMoveTitle({ monster }: { monster: Monster }) {
  const parts = specialMoveParts(monster);
  return (
    <strong title={specialMoveName(monster)} style={{ fontSize: `${specialMoveFontSize(parts)}px` }}>
      {parts.object && <span className="special-cutin__object">{parts.object}</span>}
      <span className="special-cutin__word">{parts.word}</span>
    </strong>
  );
}

// 必殺技のカットイン(自分のモンスターの絵 + 技の名前)
export function SpecialCutin({ monster, theme, field, ready, onFire }: {
  monster: Monster;
  theme: AttributeTheme;
  field: string | null;
  ready: boolean;
  onFire: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const lines = rootRef.current?.querySelectorAll('.special-cutin__copy strong > span');
    if (!lines?.length || prefersReducedMotion()) return;
    const split = SplitText.create([...lines], { type: 'chars' });
    gsap.from(split.chars, {
      opacity: 0,
      scale: 2,
      y: -40,
      duration: 0.32,
      ease: 'back.out(2.2)',
      stagger: { amount: 0.6 },
      delay: (SPECIAL_CARD_MS + 240) / 1000,
    });
    return () => split.revert();
  }, { scope: rootRef });
  return (
    <div ref={rootRef} className={`special-cutin special-cutin--${theme}`} style={{
      '--card-ms': `${SPECIAL_CARD_MS}ms`,
      '--charge-ms': `${SPECIAL_CHARGE_MS}ms`,
      '--input-ms': `${SPECIAL_INPUT_MS}ms`,
    } as CSSProperties}>
      <div className="special-cutin__world" aria-hidden="true">
        {field && <img src={field} alt="" draggable={false} />}
      </div>
      <div className="special-cutin__card" aria-hidden="true">
        <span>ひっさつ</span>
        <MonsterImage monster={monster} />
      </div>
      <div className="special-cutin__portrait" aria-hidden="true">
        <CardAura theme={theme} special portrait />
        <div className="special-cutin__charge" />
        <div className="special-cutin__monster"><MonsterImage monster={monster} /></div>
        <div className="special-cutin__pop"><MonsterImage monster={monster} /></div>
      </div>
      <div className="special-cutin__copy" role="status">
        <small>ひっさつわざ！</small>
        <SpecialMoveTitle monster={monster} />
      </div>
      {ready && (
        <div className="special-cutin__gate">
          <div className="special-cutin__prompt" role="status">いまだ！</div>
          <button type="button" className="special-cutin__fire" onClick={onFire}>
            <PadText text="● おしてね！" />
          </button>
          <span className="special-cutin__timer" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
