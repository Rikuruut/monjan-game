import { memo, type CSSProperties } from 'react';
import type { AttributeTheme } from '../attributes';
import { auraField } from '../BattleEffects';
import './cardAura.css';

// 試作の「標準」は28粒、「派手」は54粒。戦闘の乱数を使わず、四辺に分散する。
const particles = Array.from({ length: 54 }, (_, index) => {
  const angle = index * 2.4;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const extent = Math.max(Math.abs(x), Math.abs(y));
  const duration = 1 / (0.32 + (index % 5) * 0.05);
  const style = {
    left: `${50 + 51 * x / extent}%`,
    top: `${50 + 51 * y / extent}%`,
    '--dx': `${92 * x / extent}px`,
    '--dy': `${92 * y / extent - 45}px`,
    '--size': `${7 + (index % 5) * 2}px`,
    '--angle': `${angle}rad`,
    '--rainbow': `hsl(${index * 73} 100% 78%)`,
    animationDuration: `${duration}s`,
    animationDelay: `${-duration * ((index * 0.618) % 1)}s`,
  } as CSSProperties;
  return <i key={index} style={style} />;
});
const standard = particles.slice(0, 28);

export const CardAura = memo(function CardAura({ theme, special = false, portrait = false }: {
  theme: AttributeTheme;
  special?: boolean;
  portrait?: boolean;
}) {
  const field = portrait ? null : auraField(theme);
  return (
    <div aria-hidden="true" className={`card-aura card-aura--${theme}${special ? ' card-aura--special' : ''}`}>
      {field && <span className="card-aura__field" style={{ backgroundImage: `url("${field}")` }} />}
      {special ? particles : standard}
    </div>
  );
});
