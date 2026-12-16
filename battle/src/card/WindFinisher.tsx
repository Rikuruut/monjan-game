import type { CSSProperties } from 'react';
import { WIND_FINISHER_ART } from '../BattleEffects';
import './windFinisher.css';

const sheet = { '--wind-sheet': 'url("' + WIND_FINISHER_ART.tornado + '")' } as CSSProperties;

// 竜巻の芯はカードの奥、巻き上がる風と葉は手前。足元を基準に同じ軌道で進む。
export function WindTornado() {
  return <div className="wind-track" style={sheet}><i className="wind-finisher__tornado" /></div>;
}

export function WindFinisher({ hit }: { hit: boolean }) {
  return (
    <div className="wind-finisher" aria-hidden="true" style={sheet}>
      <div className="wind-track">
        <i className="wind-dust" />
        <i className="wind-gust" />
        <i className="wind-leaves" />
      </div>
      {hit && <>
        <i className="wind-finisher__impact" />
        <i className="wind-feathers" />
      </>}
    </div>
  );
}
