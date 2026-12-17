import { useEffect, useRef, useState } from 'react';
import { SPLASH_FADE_MS, SPLASH_MAX_MS, SPLASH_MIN_MS } from '../timings';

export interface SplashOptions {
  load: (onProgress: (value: number) => void) => Promise<unknown>;
  onDone: () => void;
}

/** ロゴの最短表示時間と先読みの両方を待つ。上限に達したら読み込み中でもフェードに入る。 */
export function useSplashSequence({ load, onDone }: SplashOptions) {
  const [leaving, setLeaving] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [progress, setProgress] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    let minimumElapsed = false;
    let loadFinished = false;
    let cancelled = false;
    let fadeTimer: number | undefined;

    // 上限と読み込み完了が重なっても、タイトルへ進むのは1回だけ。
    const startFade = () => {
      if (cancelled || fadeTimer !== undefined) return;
      setLeaving(true);
      fadeTimer = window.setTimeout(() => onDoneRef.current(), SPLASH_FADE_MS);
    };

    const minTimer = window.setTimeout(() => {
      minimumElapsed = true;
      if (loadFinished) startFade();
      else setWaiting(true);
    }, SPLASH_MIN_MS);
    const maxTimer = window.setTimeout(startFade, SPLASH_MAX_MS);

    // 先読みが失敗してもロゴの表示時間を守り、タイトルで素材を再取得できるようにする。
    load(setProgress).catch(() => {}).finally(() => {
      loadFinished = true;
      if (minimumElapsed) startFade();
    });

    return () => {
      cancelled = true;
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      window.clearTimeout(fadeTimer);
    };
  }, [load]);

  return { leaving, waiting, progress };
}
