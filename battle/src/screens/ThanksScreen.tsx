import { useEffect, useRef } from 'react';
import { getAttributeTheme } from '../attributes';
import { Hearts, MonsterCard, Swords, statCount } from '../components/MonsterCard';
import { Backdrop } from '../components/Scenery';
import { cx } from '../cx';
import { Deck } from '../Deck';
import { usePadButtons } from '../integration';
import type { Monster } from '../types';
import { ThanksEffects, useThanksEntrance } from './ThanksEffects';
import { useCardPreview } from './useCardPreview';

// 先読み中は入力を登録しない。リザルトを進めた決定を、この画面でも受け取るのを防ぐ。
function TitleReturnControls({ onTitle }: { onTitle: () => void }) {
  usePadButtons((button) => {
    if (button === 'center') onTitle();
  });
  return <Deck knobs={{ center: { label: 'タイトルへ もどる', onClick: onTitle, call: true } }} />;
}

// ありがとう:もらえるカード(左)と、ことば(右)。
// 撮影のモンスターは、実際に刷ったカード(generator の /card。No. つき)をそのまま見せる
// (2026年11月9日。画面と手元のカードをそろえ、スタッフが No. を見て渡せるように)。
// バトルの見本・単体の開発用は、刷ったカードがないので、これまでのカード
// lead:見出しの「ゲット！」の前の ことば(中の大きさ)。その上に 小さく「せかいに 1まいだけの」
// (2026年12月13日。⑫ カードゲット演出の部分改善。それまでは「この カードを ゲット！」と 英字の札)
// homeLinkUrl:「おうちで みる」QR の もと(integration.ts の publicLinkUrl)。読めたら ことばの下に QR を出す
// (2026年12月11日。来場者が 自分の スマホで 読むと、公開版の みんなのカードで その子の カードが 開く。読めなければ 何も出さない)
// showStaff:スタッフ操作の「カード作成のみ」(2026年12月17日。design/staff-menu.md の 3.B)。受け渡しの行を
// 「スタッフに この カードを みせてね！」に(QR は 出さない = App が homeLinkUrl を 渡さない)
// onSettled:カードが 出て 着地の 演出が 終わった(スタッフ操作の F2 を ここから 受ける)
export const THANKS_SETTLE_MS = 1200;
export function ThanksScreen({
  active = true,
  monster,
  cardUrl,
  homeLinkUrl = null,
  onTitle,
  lead = 'きみの カードを',
  showStaff = false,
  onSettled,
}: {
  active?: boolean;
  monster: Monster;
  cardUrl: string | null;
  homeLinkUrl?: string | null;
  onTitle: () => void;
  lead?: string;
  showStaff?: boolean;
  onSettled?: () => void;
}) {
  const theme = getAttributeTheme(monster.attribute);
  const { frameRef, printed, waiting, homeQr } = useCardPreview(active, cardUrl, homeLinkUrl);
  const rootRef = useThanksEntrance(active, waiting);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;
  useEffect(() => {
    if (!active || waiting) return;
    const timer = window.setTimeout(() => settledRef.current?.(), THANKS_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [active, waiting]);

  return (
    <main ref={rootRef} className="screen thanks-screen" inert={!active}
      aria-hidden={!active} style={active ? undefined : { visibility: 'hidden', pointerEvents: 'none' }}>
      <Backdrop rays />
      <ThanksEffects />
      <section className="thanks-card">
        {active && waiting && <p className="thanks-preparing" role="status">カードを じゅんびしているよ…</p>}
        <div className={cx('thanks-card__visual', printed && 'thanks-card__visual--printed')}
          style={waiting ? { visibility: 'hidden' } : undefined}>
          {printed && cardUrl ? (
            <div className="printed-card">
              {/* フォーカスを取らない(会場の3つのボタンは、このページで受ける) */}
              <iframe ref={frameRef} className="printed-card__frame" src={cardUrl} title="もらえるカード" tabIndex={-1} />
            </div>
          ) : (
            <div className={`acquired-card acquired-card--${theme}`}>
              <MonsterCard monster={monster} className="acquired-card__card" />
              <div className="acquired-card__stats">
                <span><small>こうげき</small><Swords count={statCount(monster.attack)} /></span>
                <span><small>HP</small><Hearts current={statCount(monster.hp)} max={statCount(monster.hp)} /></span>
              </div>
            </div>
          )}
        </div>
        <div className={cx('thanks-card__side', homeQr && 'thanks-card__side--home')}
          style={waiting ? { opacity: 0 } : undefined}>
          <h1>
            <span className="thanks-title__pre">せかいに 1まいだけの</span>
            <span className="thanks-title__lead">{lead}</span><br />
            <span className="thanks-title__get">ゲット！</span>
          </h1>
          {/* QR を出すときは 場所が足りないので「ありがとう」の行を はぶく。受け渡しの案内は かならず 残す */}
          <p className="thanks-message">
            {!homeQr && <>あそんでくれて ありがとう！<br /></>}
            モンスターを たいせつにしてね！<br />
            <strong>{showStaff ? 'スタッフに この カードを みせてね！' : 'スタッフから カードを うけとってね！'}</strong>
          </p>
          {homeQr && (
            <div className="thanks-home">
              <img className="thanks-home__qr" src={homeQr} alt="" />
              <p className="thanks-home__text">
                <strong>おうちでも みられるよ！</strong>
                <span>おうちの ひとの スマホで よみとってね</span>
              </p>
            </div>
          )}
        </div>
      </section>
      {active && <TitleReturnControls onTitle={onTitle} />}
    </main>
  );
}
