import { assetUrl } from '../integration';

export const GUIDE_IMAGE_PATHS = {
  idle: assetUrl('/assets/guide/mascot.webp'),
  talk: assetUrl('/assets/guide/mascot-talk.webp'),
} as const;

type GuideArt = { idle: HTMLImageElement | null; talk: HTMLImageElement | null };
let ready: GuideArt | null = null;
let preparing: Promise<GuideArt> | null = null;

// スプラッシュで展開した2枚を、このページで使い続ける。
export function currentGuideArt() {
  return ready;
}

async function readImage(source: string | Promise<string>, limitMs: number): Promise<HTMLImageElement | null> {
  let timer: number | undefined;
  const load = async () => {
    const img = new Image();
    img.fetchPriority = 'high';
    img.alt = '';
    img.draggable = false;
    const url = typeof source === 'string' ? source : await source;
    if (typeof img.decode === 'function') {
      img.src = url;
      await img.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = url;
      });
    }
    return img.naturalWidth > 0 ? img : null;
  };
  try {
    return await Promise.race([
      load(),
      new Promise<null>(resolve => { timer = window.setTimeout(() => resolve(null), limitMs); }),
    ]);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function prepareGuideArt(): Promise<GuideArt> {
  if (!preparing) {
    // 通常の2枚と予備を合わせてもスプラッシュの上限(6.5秒)に収める。
    preparing = Promise.all([readImage(GUIDE_IMAGE_PATHS.idle, 3800), readImage(GUIDE_IMAGE_PATHS.talk, 3800)])
      .then(async ([idle, talk]) => {
        // 通常の2枚が両方とも届かないときだけ、ビルドに同梱した通常顔を使う。
        if (!idle && !talk) {
          idle = await readImage(import('../../public/assets/guide/mascot.webp?inline').then(m => m.default), 2200);
        }
        ready = { idle, talk };
        return ready;
      });
  }
  return preparing;
}
