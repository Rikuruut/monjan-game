import { useState } from 'react';
import { Logo } from '../components/Scenery';
import { INTRO_ART, type IntroScene } from './introContent';

// 「カードで バトル」の場面に並べる3体(2026年12月16日。依頼者が決めた:スパイダイク・ゴリザー・トリケラップル)
const BATTLE_MONSTER_PATHS = [INTRO_ART.spider, INTRO_ART.gorilla, INTRO_ART.triceratops];

/** 読めないときは 代わりの絵文字を出す絵 */
function Picture({ src, fallback, className }: { src: string; fallback: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className={`${className} intro__emoji`} aria-hidden="true">{fallback}</span>;
  return <img className={className} src={src} alt="" draggable={false} onError={() => setFailed(true)} />;
}

export function IntroSceneArt({ scene }: { scene: IntroScene }) {
  if (scene === 'logo') return <Logo className="intro__logo intro__pop" />;
  // 合体の例(ライオン × 車 = ブロロオン)
  if (scene === 'fusion') {
    return (
      <div className="intro__fusion">
        <span className="intro__bubble-pic intro__pop">
          <Picture src={INTRO_ART.lion} fallback="🦁" className="intro__pic" />
          <b>どうぶつ</b>
        </span>
        <b className="intro__op intro__pop" aria-hidden="true">＋</b>
        <span className="intro__bubble-pic intro__pop">
          <span className="intro__pic intro__emoji" aria-hidden="true">🚗</span>
          <b>モノ</b>
        </span>
        <b className="intro__op intro__pop" aria-hidden="true">→</b>
        <span className="intro__bubble-pic intro__bubble-pic--result intro__pop">
          <Picture src={INTRO_ART.fusionResult} fallback="✨" className="intro__pic" />
          <b>モンスター！</b>
        </span>
      </div>
    );
  }
  if (scene === 'battle') {
    return (
      <div className="intro__bosses">
        {BATTLE_MONSTER_PATHS.map((src, index) => (
          <span key={src} className={`intro__boss intro__boss--${index} intro__pop`}>
            <Picture src={src} fallback="👾" className="intro__pic" />
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="intro__phone intro__pop">
      <span className="intro__phone-body">
        <Picture src={INTRO_ART.camera} fallback="📷" className="intro__phone-icon" />
      </span>
    </div>
  );
}
