import type { CSSProperties } from 'react';
import { EARTH_FINISHER_ART } from '../BattleEffects';
import './earthFinisher.css';

const sheet = { '--earth-sheet': 'url("' + EARTH_FINISHER_ART.spire + '")' } as CSSProperties;

// 破片はダメージの数字に重ならないようカードより奥に置く。
export function EarthDebris() {
  return <i className="earth-debris" style={sheet} />;
}

export function EarthFinisher({ hit }: { hit: boolean }) {
  return (
    <div className="earth-finisher" aria-hidden="true" style={sheet}>
      <div className="earth-ground">
        <i className="earth-finisher__fault" />
        <div className="earth-ridge">
          <i className="earth-first" />
          <i className="earth-second" />
          <i className="earth-third" />
          <i className="earth-peak" />
        </div>
        <i className="earth-dust" />
      </div>
      {hit && <>
        <i className="earth-finisher__impact" />
        <i className="earth-cloud" />
      </>}
    </div>
  );
}
