import { useEffect, useRef } from 'react';
import type { Monster } from './types';
import { takeStaffHandoff } from './staffMode';
// 会場のボタンの「押しっぱなし」を 押した瞬間の 1回に まとめる(撮影と 同じ ソース。window.monjanPadRepeat に のる)
import '../../generator/static/common/pad-repeat.js';

// 撮影・合体の画面(../generator/。FastAPI のサーバー)とつなぐための決まりごと。
//
// 展示の流れ:
//   /battle/(タイトル)→ スタート → /(撮影・合体・誕生)→ たたかう! → /battle/?photo=<id>(ルール → バトル)
//   → 結果 → ありがとう → タイトル
// このゲームは `npm.cmd run build` で ../generator/static/battle/ に出力し、サーバーが /battle/ で配る。

// 公開する場所(vite.config.ts の base。/battle/)
export const BASE_URL = import.meta.env.BASE_URL;
// 撮影・合体の画面
export const GENERATOR_URL = '/';
// みんなのカード(2026年12月3日。generator/static/gallery/)。タイトルの → で開く。from=title で「もどる」がタイトルへ戻る
export const GALLERY_URL = '/gallery?from=title';

/** public/ に置いたファイルの場所。JSON などに書かれた `/monsters/…` を `/battle/monsters/…` にする。 */
export function assetUrl(path: string): string {
  return path.startsWith('/') ? `${BASE_URL}${path.slice(1)}` : path;
}

/** 生成したモンスターを返すサーバーの API(generator/app/main.py の /api/battle-monster)。 */
export function battleMonsterUrl(photoId: string, name?: string | null): string {
  const url = `/api/battle-monster/${encodeURIComponent(photoId)}`;
  return name ? `${url}?name=${encodeURIComponent(name)}` : url;
}

// 撮影・合体の画面のテストプレイで使う見本(ゴリラ × はさみ)の ID(generator/app/battle.py の DEMO_ID)
export const DEMO_PHOTO_ID = 'demo';

/**
 * ありがとうの画面に出す、実際に刷ったカードのページ(generator/static/card/。`embed=1` で背景なし)。
 * 撮影のモンスター(`?photo=`・テストプレイの見本)だけ。バトルの見本・単体の開発用(サーバーなし)は null。
 */
export function cardPreviewUrl(launch: Launch, monster?: Monster | null): string | null {
  if (!launch.toGenerator) return null;
  // 撮影していない見本・看板のモンスター(開発者メニューの「カードゲット」・?play=sample など)も、
  // 刷るカードと同じ見た目で見せる:中身を data= で渡し、/card はサーバーに聞かずに それで描く(2026年12月13日)
  if (!launch.photoId) return monster ? `/card?embed=1&data=${encodeURIComponent(JSON.stringify(cardDataOf(monster)))}` : null;
  const url = `/card?id=${encodeURIComponent(launch.photoId)}&embed=1`;
  return launch.photoId === DEMO_PHOTO_ID && launch.playerName
    ? `${url}&name=${encodeURIComponent(launch.playerName)}`
    : url;
}

/** /card に渡す中身(generator/app/card.py の to_card と同じ形。No. は なし) */
export function cardDataOf(monster: Monster) {
  return {
    id: monster.id,
    name: monster.name,
    element: monster.attribute,
    attack: Math.round(monster.attack / 1000),
    hp: Math.round(monster.hp / 1000),
    animal: monster.source.animal,
    object: monster.source.object,
    description: monster.description,
    image: monster.image,
    no: null,
  };
}

/**
 * カードゲットの画面の「おうちで みる」QR の もと(2026年12月11日。generator の /api/public-link)。
 * 返すのは {url, qr}:公開版の みんなのカードで その子の カードを開く URL と、その QR(SVG)の パス。
 * 撮影のモンスター(`?photo=`)だけ。見本・単体の開発用は null(サーバーは 公開 off・印なしでも 404 を返す)。
 */
export function publicLinkUrl(launch: Launch): string | null {
  if (!launch.toGenerator || !launch.photoId || launch.photoId === DEMO_PHOTO_ID) return null;
  return `/api/public-link/${encodeURIComponent(launch.photoId)}`;
}

/**
 * 別のページ(撮影・合体の画面)へ移る。
 * 撮影側の「葉のカーテン」(`generator/static/common/curtain.js`。`index.html` で読む)があれば、閉じてから移る。
 * 読めていないとき(テスト・サーバーなしの開発)は すぐ移る。
 * replace:履歴に 残さない(スタッフ操作の 特別な 遷移。印刷を 頼んだ 画面へ「戻る」で 帰らない)
 */
export function navigateTo(url: string, options: { replace?: boolean } = {}) {
  const curtain = (window as Window & { monjanCurtain?: { leave(url: string, opts?: { replace?: boolean }): void } }).monjanCurtain;
  if (curtain) curtain.leave(url, options.replace ? { replace: true } : undefined);
  else if (options.replace) window.location.replace(url);
  else window.location.href = url;
}

export interface Launch {
  /** 生成したモンスターの ID(`?photo=`)。null なら見本のモンスターで戦う */
  photoId: string | null;
  /** 見本(`?play=demo`)のときの名前。テストプレイで選んだことにしたもの */
  playerName?: string | null;
  /** タイトルを飛ばして、すぐバトル(パック選び)から始めるか */
  skipTitle: boolean;
  /** スタートで撮影の画面へ進むか。false なら、これまでどおり見本のモンスターでバトルへ */
  toGenerator: boolean;
  /** はじめるラウンド(`?round=`。1 = 1体目(はじめに指南)・2 = ボス。開発用) */
  cardRound?: number;
  /** パック選び・開封を飛ばす(`?pack=0`。開発用) */
  cardSkipPack?: boolean;
  /**
   * スタッフ操作で 来た(design/staff-menu.md):card = カード作成のみの カードゲットだけを 見せる /
   * replay = バトルのみ(この子で もう一度)。photoId は 引き継いだ 作品の フォルダ名
   */
  staff?: 'card' | 'replay';
  /** スタッフの 目印は あったが 引き継ぎが 合わなかった(期限切れ・再読み込み など)。通常の タイトルにして URL を 消す */
  staffRejected?: boolean;
  /** 見本で すぐ戦う(`?play=demo`・`?play=sample`・`?card=1`・`?photo=demo`)。スタッフ画面を 開かない(タイトルへ もどるまで) */
  sample?: boolean;
}

/**
 * URL から、どう始めるかを決める。
 * - `?photo=<id>`   … 撮影・合体の画面の「たたかう!」から来た。そのモンスターで、すぐバトル
 * - `?play=demo&name=<名前>` … 開発者メニューのテストプレイから来た。見本のゴリラ × はさみで、すぐバトル
 * - `?play=sample`  … バトルの見本のモンスターで、すぐバトル
 * - `?standalone=1` … サーバーにつながず、単体で遊ぶ(スタートで撮影の画面へ行かない)
 * - `?card=1`      … 見本のモンスターで、タイトルを飛ばして すぐバトル(開発用)
 * - `?round=` で はじめるラウンド(1 = 1体目・2 = ボス)。はじめは パック選び(`?pack=0` で 飛ばして すぐ戦闘から)
 * ビルドしていない開発用(npm.cmd run dev)とテストは、これまでどおり単体で動く。
 */
export function readLaunch(search: string = window.location.search, integrated: boolean = import.meta.env.PROD): Launch {
  const params = new URLSearchParams(search);
  // スタッフ操作(`?staff=card`・`?staff=replay`)。目印と 引き継ぎ(sessionStorage・30秒・1回だけ)が そろったときだけ。
  // ほかの 引数は 見ない(特別な 操作を くり返さない)
  const mark = params.get('staff');
  if (mark !== null) {
    const purpose = mark === 'card' || mark === 'replay' ? mark : null;
    const handoff = purpose ? takeStaffHandoff(purpose) : null;
    if (!purpose || !handoff) return { photoId: null, skipTitle: false, toGenerator: integrated, staffRejected: true };
    return { photoId: handoff.id, skipTitle: true, toGenerator: integrated, staff: purpose };
  }
  const demo = params.get('play') === 'demo';
  const photoId = demo ? DEMO_PHOTO_ID : params.get('photo') || null;
  const skipTitle = photoId !== null || params.get('play') === 'sample' || params.get('card') === '1';
  const sample = photoId === DEMO_PHOTO_ID || params.get('play') === 'sample' || params.get('card') === '1';
  return {
    photoId,
    playerName: demo ? params.get('name') : null,
    skipTitle,
    toGenerator: integrated && !params.has('standalone'),
    ...(sample ? { sample: true } : {}),
    ...(params.has('round') ? { cardRound: Number(params.get('round')) || 1 } : {}),
    ...(params.get('pack') === '0' ? { cardSkipPack: true } : {}),
  };
}

// 会場の3つのボタン(← / Enter・Space / →)。USB の大きなボタンはキーとして届く。
// 撮影・合体の画面(generator/static/common/dev.js)と同じキー。
export type PadButton = 'left' | 'center' | 'right';

export function padButtonOf(key: string): PadButton | null {
  if (key === 'ArrowLeft') return 'left';
  if (key === 'ArrowRight') return 'right';
  if (key === 'Enter' || key === ' ') return 'center';
  return null;
}

/** generator/static/common/pad-repeat.js の形 */
export interface PadRepeatGuard {
  /** run は 今・あとで・呼ばない の どれか */
  feed(key: string, time: number, run: () => void): 'now' | 'later' | 'drop';
  reset(): void;
}
export interface PadRepeatModule {
  create(options?: {
    schedule?: (fn: () => void, ms: number) => unknown;
    cancel?: (id: unknown) => void;
  }): PadRepeatGuard;
  HOLD_DELAY: [number, number];
  HOLD_RATE: [number, number];
  WAIT_MS: number;
}
export function padRepeatModule(): PadRepeatModule | undefined {
  return (window as Window & { monjanPadRepeat?: PadRepeatModule }).monjanPadRepeat;
}

// 3つのボタンの 受け口は ページに 1つ。各画面の usePadButtons は ここに 登録し、押されたら 登録の順に 呼ぶ。
// 会場のボタンは 押しっぱなしで「押す → はなす」を 自分で くり返す(repeat が 付かない)ので、本物の キー(isTrusted)は
// pad-repeat.js で 押した瞬間の 1回に まとめる。画面が 切りかわっても・画面が ない あいだ(スプラッシュ)も 押しっぱなしの 記録が
// 途切れないように、受け口は 一度 つないだら 外さない(途切れると あとの くり返しを 新しい押下と まちがえる)
const padHandlers = new Set<{ current: (button: PadButton) => void }>();
let padGuard: PadRepeatGuard | null = null;
let padListening = false;

function onPadKeyDown(event: KeyboardEvent) {
  const button = padButtonOf(event.key);
  if (!button) return;
  // フォーカスの残った画面のボタンが Enter・Space で一緒に押されないよう、ブラウザの動きを止める
  event.preventDefault();
  if (event.repeat) return;
  const run = () => {
    for (const ref of [...padHandlers]) ref.current(button);
  };
  // 通しの自動プレイ・テストが 送る キー(isTrusted でない)は そのまま
  if (event.isTrusted && padGuard) padGuard.feed(event.key, event.timeStamp, run);
  else run();
}

function onPadKeyUp(event: KeyboardEvent) {
  // Space は離したときにボタンが押されるので、こちらも止める
  if (padButtonOf(event.key)) event.preventDefault();
}

/** 3つのボタンが押されたら handler を呼ぶ。handler は毎回の描画のものを使う。 */
export function usePadButtons(handler: (button: PadButton) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!padListening) {
      padListening = true;
      padGuard = padRepeatModule()?.create() ?? null;
      window.addEventListener('keydown', onPadKeyDown);
      window.addEventListener('keyup', onPadKeyUp);
    }
    padHandlers.add(handlerRef);
    return () => {
      padHandlers.delete(handlerRef);
    };
  }, []);
}
