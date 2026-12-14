import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { getAttributeTheme } from '../attributes';
import { MonsterCard } from '../components/MonsterCard';
import { cx } from '../cx';
import { gsap } from '../fx/gsap';
import type { Side } from '../game/engine';
import { assetUrl } from '../integration';
import { CARD_HP_COUNT_MS } from '../timings';
import type { AttackStyle, Monster } from '../types';
import type { DamageShown } from './useCardBattle';
import { CardAura } from './CardAura';

/**
 * HP バーと数字。減った分は 少しのあいだ うすい色で残る(cardbattle.css の .cb-hp__ghost が おくれて縮む)。
 * 3割以下は ひんし:数字とバーが 赤く ゆっくり点滅する(0 になったら止める。字は出さない)
 */
/** 回復のとき:表示の数字を 今の値から 1ずつ数え上げる(減るときは すぐ変える) */
function useCountUp(value: number, ms: number): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  useEffect(() => {
    const from = shownRef.current;
    if (value <= from) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    // はじめ速く、おわり ゆっくり(GSAP の tween で 数を動かし、整数が変わったときだけ描きなおす)
    const counter = { value: from };
    const tween = gsap.to(counter, {
      value,
      duration: ms / 1000,
      ease: 'power3.out',
      onUpdate: () => {
        const next = Math.round(counter.value);
        if (next === shownRef.current) return;
        shownRef.current = next;
        setShown(next);
      },
    });
    return () => { tween.kill(); };
  }, [value, ms]);
  return shown;
}

export function HpBar({ hp, maxHp, healing = false }: { hp: number; maxHp: number; healing?: boolean }) {
  const ratio = maxHp > 0 ? Math.min(1, Math.max(0, hp / maxHp)) : 0;
  const shownHp = useCountUp(hp, CARD_HP_COUNT_MS);
  const level = hp <= 0 ? 'empty' : ratio <= 0.3 ? 'low' : ratio <= 0.5 ? 'mid' : 'high';
  // 回復で まんたんになった:数え上がったところで バーが キラッと光り、星が はじけて「まんたん!」(cardbattle.css の .cb-hp__full)
  const full = healing && hp >= maxHp;
  return (
    <span className={cx('cb-hp', `cb-hp--${level}`, healing && 'cb-hp--healing', full && 'cb-hp--full')} role="img" aria-label={`HP ${hp} / ${maxHp}`}>
      {full && (
        <span className="cb-hp__full" aria-hidden="true">
          {FULL_SPARKS.map((spark, index) => (
            <i key={index} style={{ '--x': `${spark.x}%`, '--y': `${spark.y}px`, '--i': index } as CSSProperties}>✦</i>
          ))}
          <b>まんたん！</b>
        </span>
      )}
      <span className="cb-hp__label" aria-hidden="true">HP</span>
      <span className="cb-hp__bar" aria-hidden="true">
        <span className="cb-hp__ghost" style={{ transform: `scaleX(${ratio})` }} />
        <span className="cb-hp__fill" style={{ transform: `scaleX(${ratio})` }} />
      </span>
      <span className="cb-hp__number" aria-hidden="true"><b>{shownHp}</b>/{maxHp}</span>
    </span>
  );
}

// こうげきの ⚔ の枠の数(印刷カードと同じ 3つ)
const SWORD_SLOTS = [0, 1, 2];
const ATTACK_ICON_SRC = assetUrl('/assets/monjan_attack_crossed_swords.png');

// まんたんの キラッ:バーのまわりで はじける星の位置(バーの幅に対する % と、上下の px)
const FULL_SPARKS = [
  { x: 4, y: -18 },
  { x: 30, y: 16 },
  { x: 52, y: -22 },
  { x: 76, y: 14 },
  { x: 97, y: -16 },
];

// 回復の ✚ を出す横の位置(カードの幅に対する %。ばらばらに見えるように並べる)
const HEAL_PLUS = [14, 72, 34, 88, 52, 24, 64];

/**
 * 左右のモンスター(カード・下の2段:HP / こうげき)。位置は これまでのバトルの .monster-panel と同じ(cardbattle.css で 0.8倍)。
 * 攻撃と命中の動きは main のバトルと同じ class(effects.css の .monster-panel--attacking / --hit。.monster-card-motion が動く)
 */
export const FighterPanel = memo(function FighterPanel({
  monster,
  side,
  hp,
  maxHp,
  swords,
  damage,
  attacking = false,
  recovering = false,
  attackStyle = null,
  attackMs,
  striking = false,
  special = false,
  healed = null,
  defeated,
}: {
  monster: Monster;
  side: Side;
  hp: number;
  maxHp: number;
  /** こうげきの ⚔ の数(1〜3。印刷カードと同じ。計算に使う攻撃力の数字は 出さない) */
  swords: number;
  /** 命中で見せるダメージ(当たった側だけ数字が出る) */
  damage: DamageShown | null;
  /** 攻撃している(前へ出る) */
  attacking?: boolean;
  /** 命中のあと:型の動きの 当たった形から もとの位置へ もどる(型のあるときだけ。見た目だけ) */
  recovering?: boolean;
  /** 攻撃の型(card/attackStyle.ts)。null は これまでの突進 */
  attackStyle?: AttackStyle | null;
  /** 攻撃の段の長さ(型の動きを この長さで 流す) */
  attackMs?: number;
  /** 攻撃して命中するまで:カードのまわりに タイプの色の光 */
  striking?: boolean;
  special?: boolean;
  /** 回復したところ:もどった量(足もとから光の輪・✚・粒、「+○○」、HP が数え上がる)。回復していないときは null */
  healed?: number | null;
  defeated: boolean;
}) {
  const theme = getAttributeTheme(monster.attribute);
  const hit = damage?.target === side ? damage : null;
  // 型のある攻撃:攻撃の段は 型の動き(--attack-ms の長さ)、命中のあとは もどる動き(effects.css の .monster-panel--style-*)
  const styled = attackStyle !== null && (attacking || recovering);
  return (
    <article
      style={styled && attackMs ? ({ '--attack-ms': `${attackMs}ms` } as CSSProperties) : undefined}
      data-attribute-theme={theme}
      className={cx(
        'monster-panel',
        `monster-panel--${side}`,
        `monster-panel--element-${theme}`,
        'cb-fighter',
        hp > 0 && hp <= maxHp * 0.3 && 'cb-fighter--low',
        `cb-type-${theme}`,
        striking && 'cb-fighter--striking',
        attacking && 'monster-panel--attacking',
        styled && `monster-panel--style-${attackStyle}`,
        styled && recovering && 'monster-panel--recovering',
        hit && 'monster-panel--hit',
        healed !== null && 'cb-fighter--healed',
        defeated && 'cb-fighter--defeated',
      )}
    >
      <div className="monster-tag">
        <span className="side-label">{side === 'player' ? 'あなた' : 'あいて'}</span>
      </div>
      <div className="monster-card-motion">
        {!defeated && <CardAura theme={theme} special={special} />}
        {/* 回復:足もとから光の輪が広がり、緑の ✚ が立ちのぼる(cardbattle.css の .cb-heal-fx) */}
        {healed !== null && (
          <div className="cb-heal-fx" aria-hidden="true">
            <i className="cb-heal-fx__ring" />
            <i className="cb-heal-fx__ring cb-heal-fx__ring--late" />
            {HEAL_PLUS.map((x, index) => (
              <b key={x} className="cb-heal-fx__plus" style={{ '--x': `${x}%`, '--i': index } as CSSProperties}>✚</b>
            ))}
          </div>
        )}
        <MonsterCard
          monster={monster}
          imageClassName="monster-image-container--battle"
          showSource
          // カードの下は2段:HP / こうげき(自分も相手も 同じ並び)
          footer={
            <div className="cb-stats">
              <HpBar hp={hp} maxHp={maxHp} healing={healed !== null} />
              <span className="cb-power" aria-label={`こうげき ⚔${swords}`}>
                <span className="cb-power__label" aria-hidden="true">こうげき</span>
                {/* 印刷カードと同じ:3つの枠のうち 数だけ光る */}
                <span className="cb-power__swords" aria-hidden="true">
                  {SWORD_SLOTS.map((slot) => (
                    <img
                      key={slot}
                      className={cx('cb-power__sword', slot < swords && 'cb-power__sword--on')}
                      src={ATTACK_ICON_SRC}
                      alt=""
                      draggable={false}
                    />
                  ))}
                </span>
              </span>
            </div>
          }
        />
      </div>
      {hit && <span className="damage-burst" aria-label={`${hit.amount}ダメージ`}>−{hit.amount}</span>}
      {healed !== null && <span className="cb-heal-burst" aria-label={`${healed}かいふく`}>+{healed}</span>}
    </article>
  );
});
