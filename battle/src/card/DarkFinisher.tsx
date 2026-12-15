import type { CSSProperties } from 'react';
import { DARK_FINISHER_ART } from '../BattleEffects';
import './darkFinisher.css';

const sheet = { '--dark-sheet': 'url("' + DARK_FINISHER_ART.vortex + '")' } as CSSProperties;

// 渦だけをカードの背後に置き、手前の結晶と逆向きに回す。
export function DarkVortex() {
  return <i className="dark-finisher__vortex" style={sheet} />;
}

export function DarkFinisher({ hit }: { hit: boolean }) {
  return (
    <div className="dark-finisher" aria-hidden="true" style={sheet}>
      {hit ? <>
        <i className="dark-finisher__impact" />
        <i className="df-debris" />
      </> : <>
        <i className="df-spiral" />
        <i className="df-crystals" />
      </>}
      <i className="df-star" />
    </div>
  );
}
