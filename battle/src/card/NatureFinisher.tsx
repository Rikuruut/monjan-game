import type { CSSProperties } from 'react';
import { NATURE_FINISHER_ART } from '../BattleEffects';
import './natureFinisher.css';

// 3列×2行。上段は左右のつるとつぼみ、下段は開きかけ・満開・花吹雪。
const petals = Array.from({ length: 28 }, (_, i) => {
  const angle = i * 2.4;
  const radius = 460 + i * 173 % 860;
  return {
    '--dx': (Math.cos(angle) * radius - 380) + 'px',
    '--dy': Math.sin(angle) * radius * .75 + 'px',
    '--turn': (i % 2 ? 1 : -1) * (300 + i * 31 % 420) + 'deg',
    '--size': (18 + i * 17 % 44) + 'px',
    animationDelay: (i * 71 % 210) + 'ms',
  } as CSSProperties;
});

export function NatureFinisher({ hit }: { hit: boolean }) {
  return (
    <div className="nature-finisher" aria-hidden="true"
      style={{ '--flora': 'url("' + NATURE_FINISHER_ART.bloom + '")' } as CSSProperties}>
      <div className="nature-finisher__vines">
        <i /><i /><i /><i /><i />
      </div>
      <div className={hit ? 'nature-finisher__bloom' : 'nature-finisher__bud'}>
        <div className="nf-light" />
        {hit ? <>
          <i className="nf-open" /><i className="nf-burst" />
          {petals.map((style, i) => <b key={i} style={style} />)}
        </> : <>
          <i className="nf-closed" /><i className="nf-opening" />
        </>}
      </div>
    </div>
  );
}
