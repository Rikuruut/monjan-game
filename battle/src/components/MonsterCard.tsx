import { useState, type ReactNode } from 'react';
import { getAttributeTheme } from '../attributes';
import { cx } from '../cx';
import { assetUrl } from '../integration';
import type { Monster } from '../types';

const ATTACK_ICON_SRC = assetUrl('/assets/monjan_attack_crossed_swords.png');

/** ⚔・♡ の数(JSON では 1000 = 1個) */
export function statCount(value: number): number {
  return value / 1000;
}

export function Hearts({ current, max, damage = 0 }: { current: number; max: number; damage?: number }) {
  return (
    <span className="hearts" aria-label={`HP ${current} / ${max}`}>
      {Array.from({ length: max }, (_, index) => {
        const isLost = damage > 0 && index >= current && index < current + damage;
        const stateClass = index < current ? 'heart--full' : 'heart--empty';
        return (
          <span key={index} className={`heart ${stateClass} ${isLost ? 'heart--lost' : ''}`} aria-hidden="true">
            ♥
          </span>
        );
      })}
    </span>
  );
}

// glow:攻撃のときに光らせる ⚔ の数(相手に与えたダメージと同じ数)
export function Swords({ count, glow = 0 }: { count: number; glow?: number }) {
  return (
    <span className="swords" aria-label={`こうげき力 ${count}`}>
      {Array.from({ length: count }, (_, index) => (
        <img
          key={index}
          className={`sword ${index < glow ? 'sword--glow' : ''}`}
          src={ATTACK_ICON_SRC}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      ))}
    </span>
  );
}

export function MonsterImage({ monster }: { monster: Monster }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <div className="monster-image monster-image--fallback" role="img" aria-label={monster.name}>？</div>;
  }
  return (
    <img
      className="monster-image"
      src={monster.image}
      alt={monster.name}
      width={1024}
      height={768}
      decoding="async"
      onError={() => setFailed(true)}
      draggable={false}
    />
  );
}

// 「動物 × 物」が この文字数(空白・× もふくむ)以上なら 2段にする
const SOURCE_STACK_CHARS = 10;

/** 「サメ × かさ」。動物か物が 空のとき(古いデータ)は null */
export function sourceLabel(monster: Monster): string | null {
  const animal = monster.source?.animal?.trim();
  const object = monster.source?.object?.trim();
  return animal && object ? `${animal} × ${object}` : null;
}

/** 撮影・合体の画面の誕生カード(fusion の .card)と同じ作りのカード:名前とタイプの帯・絵 */
// footer:絵の下にのせる段(バトルの こうげき ⚔ / HP ♥)。ほかの画面では使わない
// showSource:名前の横に 小さく「動物 × 物」(カードバトルの 左右のモンスター)。どちらかが空なら 出さない
export function MonsterCard({
  monster,
  className = '',
  imageClassName = '',
  footer,
  showSource = false,
}: { monster: Monster; className?: string; imageClassName?: string; footer?: ReactNode; showSource?: boolean }) {
  const theme = getAttributeTheme(monster.attribute);
  const source = showSource ? sourceLabel(monster) : null;
  return (
    <div className={cx('monster-card', className)}>
      <header className="monster-card__head">
        <h2>{monster.name}</h2>
        {source && (
          // 長いもの(トリケラトプス × 自転車 など)は 2段に積んで 名前の横に収める
          <span className={cx('monster-card__source', source.length >= SOURCE_STACK_CHARS && 'monster-card__source--stack')}>
            <span>{monster.source.animal.trim()}</span> <span>× {monster.source.object.trim()}</span>
          </span>
        )}
        <span className={`attribute-badge el-${theme}`}>{monster.attribute}タイプ</span>
      </header>
      <div className={cx('monster-frame monster-image-container', imageClassName)}>
        <MonsterImage monster={monster} />
      </div>
      {footer}
    </div>
  );
}
