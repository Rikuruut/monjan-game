import { useEffect, useLayoutEffect, useRef, useState } from 'react';
// 開発者メニューの 共通パネル(撮影・一覧と 同じソース。2026年12月14日。design/dev-menu.md)。
// フレームワークなしの JS・CSS を Vite が そのまま取りこむ(window.monjanDev に のる)。読む順は この順
import '../../generator/static/common/dev-menu/catalog.js';
import '../../generator/static/common/dev-menu/navigation.js';
import '../../generator/static/common/dev-menu/services.js';
import '../../generator/static/common/dev-menu/shell.js';
import '../../generator/static/common/dev-menu/menu.css';
import { lastBootReport } from './boot/bootLoader';
import { clearTurnLog, turnLogText } from './card/turnLog';
import type { AppScreen } from './App';
import { FX_ART_KEY } from './BattleEffects';
import { ATTACK_STYLE_DEV_KEY, ATTACK_STYLE_LABELS } from './card/attackStyle';
import { ATTACK_STYLES } from './types';
import type { Star } from './game/cards';
import type { CardDemoKind, CardDevCommand, ForcedResult } from './card/cardDev';
import type { GodPackLook } from './card/useCardBattle';
import type { GameData } from './data/loadGameData';
import { battleTimings } from './data/battleRequest';
import type { Autoplay } from './devTools';
import { navigateTo } from './integration';

// 開発者メニュー(D キー)。パネルは 共通(generator/static/common/dev-menu/)で、React の外の 専用の要素に 取り付ける。
// ここは バトルの 現在地・データ・できる操作を パネルへ渡す(host)だけ。React の状態が 変わっても パネルは 作り直さない(表示の更新だけ)。
// 画面・演出・操作のボタンは 押すと パネルが閉じ、画面いっぱいで見られる。演出は 画面の左下の「▶ もう一度」で くり返せる

export type DevJump = 'splash' | 'title' | 'intro' | 'howto' | 'pack' | 'battle' | 'result-win' | 'result-lose' | 'card';

type Args = Record<string, unknown>;
interface DevOption { value: unknown; label: string }
interface DevHost {
  page: 'battle';
  location(): string;
  status(): { data: string; manual?: string };
  run(id: string, args: Args): void;
  can(id: string): string | null;
  get(id: string): unknown;
  set(id: string, value: unknown): void;
  options(id: string): DevOption[] | null;
  text(id: string): string;
  leaveRisk(): string | null;
  navigate(url: string): void;
  autoplay: { start(): void; stop(): void; setSlow(slow: boolean): void };
  cardTarget(): { id: string | null; label: string; viewUrl: string | null } | null;
  onOpenChange(open: boolean): void;
}
interface DevShell {
  attach(host: DevHost): () => void;
  receive(): boolean;
  refresh(): void;
}
function devShell(): DevShell | undefined {
  return (window as Window & { monjanDev?: { shell?: DevShell } }).monjanDev?.shell;
}

const JUMPS: Record<string, DevJump> = {
  'jump-splash': 'splash', 'jump-title': 'title', 'jump-intro': 'intro', 'jump-howto': 'howto', 'jump-pack': 'pack',
  'jump-battle': 'battle', 'jump-result-win': 'result-win', 'jump-result-lose': 'result-lose', 'jump-card': 'card', 'demo-pack': 'pack',
};
const DEMO_LABELS: Record<string, string> = {
  merge: '合体', heal: '回復', seal: '封じ手', draw3: '3まい ひく', reset: 'いれかえ', finisher: '必殺技',
  star3: '★3 を ひく', 'star3-many': '★3 を 3まい', win: '勝ち', lose: '負け', rendan: '連打勝負',
};
const COMMANDS: CardDevCommand[] = ['add-finisher', 'add-heal', 'add-seal', 'add-draw3', 'add-reset', 'add-pair', 'player-pinch', 'cpu-third', 'cpu-one'];
const SCREEN_LABELS: Record<AppScreen, string> = {
  splash: '起動', title: 'タイトル', intro: '導入', howto: '遊び方', battle: '対戦', result: '結果', card: 'カードゲット',
};

function readStorage(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch { /* 覚えられなくても動く */ }
}

/** 起動のスプラッシュで 先に読んだものと 時間(boot/bootLoader.ts)。長いものから */
function bootReportText(): string {
  const report = lastBootReport();
  if (!report) return 'スプラッシュを出していないので まだ ありません(「画面移動」→「起動」で 測れます)。';
  const failed = report.entries.filter((entry) => entry.ms !== null && !entry.ok).length;
  const pending = report.entries.filter((entry) => entry.ms === null).length;
  const sorted = [...report.entries].sort((a, b) => (b.ms ?? Infinity) - (a.ms ?? Infinity));
  const head = `${report.totalMs}ms${report.timedOut ? '(上限で打ち切り)' : ''}・${report.entries.length}件${failed ? `・読めなかった ${failed}件` : ''}${pending ? `・まだ ${pending}件` : ''}`;
  return [head, ...sorted.map((entry) => `${entry.ms === null ? '  …  ' : String(entry.ms).padStart(5)}ms ${entry.ok ? ' ' : '✗'} [${entry.kind}] ${entry.label}`)].join('\n');
}

// 最後に流した演出(画面の左下の「▶ もう一度」で くり返す)
interface LastDemo {
  label: string;
  replay: () => void;
}

interface DevMenuProps {
  data: GameData | null;
  screen: AppScreen;
  /** はじめるラウンド(1 = 1体目・2 = ボス) */
  round: number;
  autoplay: Autoplay;
  forced: ForcedResult;
  /** 撮影で作った モンスターで 遊んでいる(見本ではない) */
  realData: boolean;
  /** いまのカード:刷るときの id(見本は null)と、重ねて見る ページ */
  cardId: string | null;
  cardUrl: string | null;
  /** パネルが 開いた・閉じた(開いているあいだは 通しの自動プレイを 止める) */
  onOpenChange: (open: boolean) => void;
  onJump: (target: DevJump, round: number) => void;
  onDemo: (kind: CardDemoKind, round: number, attribute?: string | null, star?: Star) => void;
  /** ゴッドパック(仮)を かならず出して パック選びから(外装は 虹 / 金) */
  onGodPack: (look: GodPackLook, round: number) => void;
  /** エンカウント(パックを飛ばして 相手と出会うところから) */
  onEncounter: (round: number) => void;
  /** 1体目の チュートリアル(指南の3ターン)を 飛ばすか(このタブの あいだ。次に はじめる対戦から) */
  skipTutorial: boolean;
  onSkipTutorial: (skip: boolean) => void;
  /** いますぐ チュートリアルなしで 1体目の パック選びから(この1回だけ) */
  onSkipTutorialNow: () => void;
  /** ボス戦の 相手の id(このタブの あいだ。'' = ランダム。次に はじめる対戦から)と その名前(札に出す) */
  bossPick: string;
  bossPickName: string;
  onBossPick: (id: string) => void;
  /** 戦闘 BGM の つなぎ目(ループの終わりの4秒前から)を聴く */
  onBgmSeam: (round: number) => void;
  onCommand: (command: CardDevCommand) => void;
  onForced: (mode: ForcedResult) => void;
  onAutoplay: (on: boolean) => void;
  onAutoplaySlow: (slow: boolean) => void;
}

export function DevMenu(props: DevMenuProps) {
  // パネルは 1回だけ 取り付け、中からは いつも 最新の props を読む
  const latest = useRef(props);
  latest.current = props;
  const [open, setOpen] = useState(false);
  const [lastDemo, setLastDemo] = useState<LastDemo | null>(null);

  // 取り付けは 描画と 同時に(useEffect だと 描画の 少しあとになり、その間の D キーを 取りこぼす)
  useLayoutEffect(() => {
    const shell = devShell();
    if (!shell) return undefined;
    const p = () => latest.current;
    const roundOf = (args: Args) => (args.round === 1 || args.round === 2 ? args.round : p().round);
    const replayable = (label: string, replay: () => void) => {
      setLastDemo({ label, replay });
      replay();
    };
    const host: DevHost = {
      page: 'battle',
      location: () => {
        const { screen, round } = p();
        return `バトル › ${screen === 'battle' ? (round >= 2 ? 'ボス' : '1体目から') : SCREEN_LABELS[screen]}`;
      },
      status: () => ({ data: !p().data ? '対戦データ未取得' : p().realData ? '実データ' : '見本を使用中' }),
      leaveRisk: () => (p().screen === 'battle' ? '進行中の対戦' : null),
      navigate: navigateTo,
      cardTarget: () => {
        const { cardId, cardUrl, data } = p();
        if (!data) return { id: null, label: '対戦データ未取得', viewUrl: null };
        return { id: cardId, label: `${cardId ? 'いまのモンスター' : '見本'}(${data.player.name})`, viewUrl: cardUrl };
      },
      autoplay: {
        start: () => p().onAutoplay(true),
        stop: () => p().onAutoplay(false),
        setSlow: (slow) => p().onAutoplaySlow(slow),
      },
      onOpenChange: (next) => {
        setOpen(next);
        p().onOpenChange(next);
      },
      run(id, args) {
        const round = roundOf(args);
        const jump = JUMPS[id];
        if (jump) { p().onJump(jump, round); return; }
        if (id === 'demo-tutorial') { p().onJump('battle', 1); return; }
        if (id === 'skip-tutorial-now') { p().onSkipTutorialNow(); return; }
        if (id === 'demo-encounter') { replayable('エンカウント', () => p().onEncounter(round)); return; }
        if (id === 'bgm-seam') { p().onBgmSeam(round); return; }
        if (id === 'turn-log-refresh') return;   // 押したあとの 表示の更新で 読み直す
        if (id === 'turn-log-clear') { clearTurnLog(); return; }
        if (id.startsWith('godpack:')) {
          const look: GodPackLook = id === 'godpack:gold' ? 'gold' : 'rainbow';
          replayable(look === 'gold' ? 'ゴッドパック(きん)' : 'ゴッドパック(にじ)', () => p().onGodPack(look, round));
          return;
        }
        const finishers = {
          'fire-finisher': '火', 'water-finisher': '水', 'nature-finisher': '草', 'light-finisher': '光',
          'thunder-finisher': '雷', 'dark-finisher': '闇', 'wind-finisher': '風',
          'earth-finisher': '土',
        };
        if (Object.hasOwn(finishers, id)) {
          const element = finishers[id as keyof typeof finishers];
          replayable(element + 'のひっさつ', () => p().onDemo('finisher', round, element));
          return;
        }
        if (id.startsWith('demo:')) {
          const kind = id.slice(5) as CardDemoKind;
          if (!(kind in DEMO_LABELS)) throw new Error(`この演出は ありません(${kind})`);
          replayable(DEMO_LABELS[kind], () => p().onDemo(kind, round));
          return;
        }
        if (id.startsWith('attack:')) {
          const attribute = id.slice(7);
          const star = (args['fx-star'] === 1 || args['fx-star'] === 3 ? args['fx-star'] : 2) as Star;
          const kind: CardDemoKind = args['fx-from'] === 'lose' ? 'attack-lose' : 'attack-win';
          replayable(`${attribute}タイプの攻撃 ★${star}`, () => p().onDemo(kind, round, attribute, star));
          return;
        }
        if ((COMMANDS as string[]).includes(id)) { p().onCommand(id as CardDevCommand); return; }
        throw new Error(`この操作は バトルに ありません(${id})`);
      },
      // 手札・HP は 対戦の画面でだけ(勝敗指定は 対戦の前から 決めておける)
      can: (id) => ((COMMANDS as string[]).includes(id) && p().screen !== 'battle' ? '対戦中のみ 変更できます。' : null),
      get(id) {
        if (id === 'round') return p().round >= 2 ? 2 : 1;
        if (id === 'forced') return p().forced;
        if (id === 'skip-tutorial') return p().skipTutorial;
        if (id === 'boss-pick') return p().bossPick;
        // 攻撃の AI の絵の あり / なし(BattleEffects.tsx の FX_ART_KEY)
        if (id === 'fx-art') return readStorage(FX_ART_KEY) === 'off' ? 'off' : 'on';
        // 攻撃の型の 見くらべ(card/attackStyle.ts)。'' = モンスターのまま / 'none' = いつも型なし / 型 = 両方を その型に
        if (id === 'attack-style') return readStorage(ATTACK_STYLE_DEV_KEY) ?? '';
        return undefined;
      },
      set(id, value) {
        if (id === 'forced') p().onForced(value as ForcedResult);
        else if (id === 'skip-tutorial') p().onSkipTutorial(Boolean(value));
        else if (id === 'boss-pick') p().onBossPick(value ? String(value) : '');
        else if (id === 'fx-art') writeStorage(FX_ART_KEY, value === 'off' ? 'off' : null);
        else if (id === 'attack-style') writeStorage(ATTACK_STYLE_DEV_KEY, value ? String(value) : null);
      },
      options(id) {
        if (id !== 'attack-style') return null;
        return [
          { value: '', label: 'モンスターのまま' },
          { value: 'none', label: 'なし(突進)' },
          ...ATTACK_STYLES.map((style) => ({ value: style, label: ATTACK_STYLE_LABELS[style] })),
        ];
      },
      text(id) {
        const { data } = p();
        if (id === 'turn-log') return turnLogText();
        if (id === 'boot-report') {
          const timings = battleTimings();
          return timings ? bootReportText() + '\n\n対戦データ (応答まで)\n' + timings : bootReportText();
        }
        if (!data) return '対戦データ未取得';
        if (id === 'data-player') return JSON.stringify(data.player, null, 2);
        if (id === 'data-cpu') return JSON.stringify(data.cpu, null, 2);
        if (id === 'data-practice') return JSON.stringify(data.practiceCpu, null, 2);
        return '';
      },
    };
    const detach = shell.attach(host);
    // ほかのページの 開発者メニューから 引き継いだ 見本の表示・演出を 1回だけ(データを読んだあと。再マウントでは もう走らない)
    const timer = window.setTimeout(() => shell.receive(), 0);
    return () => {
      window.clearTimeout(timer);
      detach();
    };
  }, []);

  // React の状態が 変わったら、開いている パネルの 表示だけ 更新する
  const { screen, round, autoplay, forced, data, skipTutorial, bossPick, bossPickName } = props;
  useEffect(() => {
    devShell()?.refresh();
  }, [screen, round, autoplay, forced, data, skipTutorial, bossPick]);

  const inBattle = screen === 'battle';
  return (
    <>
      {autoplay.on && <p className="dev-autoplay-badge">自動プレイ中 {autoplay.loops}周(D でメニュー → 停止)</p>}
      {/* 会場で 切り忘れないように、飛ばしているあいだは 画面の上に 小さく出す */}
      {(skipTutorial || bossPick) && (
        <div className="dev-top-badges">
          {skipTutorial && <p className="dev-skip-badge">チュートリアル なし(開発者メニュー → バトル操作)</p>}
          {bossPick && <p className="dev-skip-badge">ボス:{bossPickName || bossPick}(開発者メニュー → バトル操作)</p>}
        </div>
      )}
      {/* 演出を くり返して見る(メニューを閉じているときだけ。バトルの画面を出ていたら消す) */}
      {!open && lastDemo && inBattle && (
        <p className="dev-replay" role="group" aria-label="演出をもう一度">
          <button type="button" className="dev-replay__go" onClick={lastDemo.replay}>▶ もう一度:{lastDemo.label}</button>
          <button type="button" className="dev-replay__close" aria-label="消す" onClick={() => setLastDemo(null)}>×</button>
        </p>
      )}
    </>
  );
}
