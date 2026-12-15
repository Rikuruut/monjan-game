import type { CSSProperties } from 'react';
import { LIGHT_FINISHER_ART } from '../BattleEffects';
import './lightFinisher.css';

export function LightFinisher({ hit }: { hit: boolean }) {
  return (
    <div className="light-finisher" aria-hidden="true"
      style={{ '--light-sheet': 'url("' + LIGHT_FINISHER_ART.halo + '")' } as CSSProperties}>
      <div className="lf-source">
        <div className="lf-orbit"><i className="light-finisher__halo" /></div>
        <i className="lf-star" />
        <i className="lf-dust" />
      </div>
      <i className="lf-column" />
      {hit && <>
        <i className="lf-ground" />
        <i className="light-finisher__burst" />
        <i className="lf-shards" />
      </>}
    </div>
  );
}
