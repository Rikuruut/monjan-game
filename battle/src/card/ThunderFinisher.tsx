import type { CSSProperties } from 'react';
import { THUNDER_FINISHER_ART } from '../BattleEffects';
import './thunderFinisher.css';

export function ThunderFinisher({ hit }: { hit: boolean }) {
  return (
    <div className="thunder-finisher" aria-hidden="true"
      style={{ '--storm-sheet': 'url("' + THUNDER_FINISHER_ART.storm + '")' } as CSSProperties}>
      <i className="thunder-finisher__cloud" />
      {!hit && <i className="tf-charge" />}
      <i className="tf-fork" />
      <i className="tf-bolt" />
      {hit && <>
        <i className="thunder-finisher__impact" />
        <i className="tf-sparks" />
      </>}
    </div>
  );
}
