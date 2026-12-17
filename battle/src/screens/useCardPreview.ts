import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const CARD_READY_TIMEOUT_MS = 1800;

/** リザルト中から同じ枠でカードを準備する。時間切れの計測とQRの取得は表示後に始める。 */
export function useCardPreview(active: boolean, cardUrl: string | null, homeLinkUrl: string | null) {
  const homeQr = useHomeQr(active ? homeLinkUrl : null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<'waiting' | 'ready' | 'failed'>('waiting');
  const printed = Boolean(cardUrl) && status !== 'failed';
  const waiting = printed && status === 'waiting';

  // iframe の load だけではカードのデータも絵もまだ揃っていない。
  useLayoutEffect(() => {
    if (!waiting) return;
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data === 'monjan-card-ready') setStatus('ready');
      if (event.data === 'monjan-card-error') setStatus('failed');
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [waiting]);

  // 準備が間に合わないときは、対戦で使ったカードに切り替える。
  useEffect(() => {
    if (!active || !waiting) return;
    const timer = window.setTimeout(() => setStatus('failed'), CARD_READY_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [active, waiting]);

  return { frameRef, printed, waiting, homeQr };
}

/** 「おうちで みる」QR の 絵の パス。読めない・公開していない ときは null(サーバーが 404)。 */
function useHomeQr(linkUrl: string | null): string | null {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!linkUrl || typeof fetch !== 'function') return;
    let alive = true;
    fetch(linkUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { qr?: unknown } | null) => {
        if (alive && body && typeof body.qr === 'string') setQr(body.qr);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [linkUrl]);
  return qr;
}
