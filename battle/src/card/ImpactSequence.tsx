import type { CSSProperties } from 'react';
import type { AttackStyle } from '../types';
import type { AttributeTheme } from '../attributes';
import type { Side } from '../game/engine';
import { leadHits } from './attackStyle';
import './impactSequence.css';

interface Props {
  art: { sheet: string; field: string | null };
  style: AttackStyle;
  theme: AttributeTheme;
  power: 1 | 2 | 3;
  duration: number;
  hit: boolean;
  target: Side;
  finisher?: boolean;
}

// 予備動作は上段2コマ、命中と余韻は下段2コマ。命中の段に切り替わった瞬間から
// 3コマ目を表示する。ヒットストップ中に背景位置が変わらないようCSSで進める。
export function ImpactSequence({ art, style, theme, power, duration, hit, target, finisher = false }: Props) {
  const lead = finisher ? (style === 'slash' || style === 'punch' ? [720, 370] : []) : leadHits(style, power);
  const anchor = `style-strike style-strike--at-${target} style-strike--${style} impact-effect--${theme} impact-a`;
  const trail = hit && power > 1 && (style === 'sweep' || style === 'headbutt' || style === 'tackle');
  const vars = {
    '--sheet': `url("${art.sheet}")`,
    '--size': `${finisher ? 890 : [420, 510, 600][power - 1]}px`,
  } as CSSProperties;
  return (
    <>
      {hit && art.field && !finisher && (
        <div className={anchor + ' impact-a--field'} style={vars} aria-hidden="true">
          <img src={art.field} alt="" draggable={false} />
        </div>
      )}
      {trail && (
        <div className={`style-strike style-strike--at-${target} style-strike--${style} style-strike--power-${power} impact-effect--${theme}`} aria-hidden="true">
          <span className="ss-trail" />
        </div>
      )}
      <div className={anchor} style={vars} aria-hidden="true">
        {!hit && lead.map((before, index) => (
          <span className="impact-a__tap" key={before} style={{
            animationDelay: `${duration - before - 95}ms`,
            rotate: style === 'thrust' ? (index === 0 ? '8deg' : '-8deg') : undefined,
            scale: style === 'slash' && index === 1 ? '-1 1' : '1',
            translate: index === 1 ? '36px 15px' : '-36px -15px',
          }} />
        ))}
        <span key={hit ? 'hit' : 'wind'}
          className={hit ? 'impact-a__hit' : 'impact-a__wind'}
          style={{
            animationDelay: hit ? undefined : `${duration - (finisher ? 620 : 160)}ms`,
            animationDuration: !hit && finisher ? '620ms' : undefined,
            scale: style === 'slash' && power === 2 ? '-1 1' : '1',
          }} />
      </div>
    </>
  );
}
