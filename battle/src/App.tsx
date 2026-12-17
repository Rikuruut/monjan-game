import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { bootOnce, prepareGenerator, prepareIntro, prepareBattleAudio } from './boot/bootLoader';
import { LoadingStatus } from './components/LoadingStatus';
import { battleRequest } from './data/battleRequest';
import { CardBattleEntry, type CardBattleOutcome } from './card/CardBattle';
import { CEREMONY_LOCK_MS, RESULT_MS, type CeremonyBgm } from './card/ceremony';
import type { GodPackLook } from './card/useCardBattle';
import type { Star } from './game/cards';
import type { Monster } from './types';
import { loadBattleConfig, type BattleConfig } from './game/config';
import { demoSetup, sendCardDev, type CardDemoKind, type CardDevCommand, type ForcedResult } from './card/cardDev';
import { SoundControls } from './components/SoundControls';
import { loadBoss, loadGameData, type GameData } from './data/loadGameData';
import { DevMenu, type DevJump } from './DevMenu';
import { readAutoplay, readBossPick, readSkipTutorial, writeAutoplay, writeBossPick, writeSkipTutorial, type Autoplay } from './devTools';
import { useGameSound, type BgmTrack } from './hooks/useGameSound';
import type { BattleBgmSong } from './audio/battleBgm';
import { saveTitleBgmHandoff } from './audio/gameBgm';
import {
  BASE_URL,
  assetUrl,
  DEMO_PHOTO_ID,
  GALLERY_URL,
  GENERATOR_URL,
  navigateTo,
  readLaunch,
  cardPreviewUrl,
  publicLinkUrl,
  usePadButtons,
  type Launch,
} from './integration';
import { preloadBattleImages, prepareFighter } from './preload';
import { CardResultScreen } from './screens/CardResultScreen';
import { HowToScreen } from './screens/HowToScreen';
import { IntroScreen } from './screens/IntroScreen';
import { SplashScreen } from './screens/SplashScreen';
import { ThanksScreen } from './screens/ThanksScreen';
import { TitleScreen } from './screens/TitleScreen';
import { currentGuideArt, prepareGuideArt } from './components/guideArt';
import { Stage } from './stage';
import { sendAutoKey } from './card/autoplay';
import { AUTOPLAY_HOWTO_MS, AUTOPLAY_INTRO_MS, AUTOPLAY_SLOW, AUTOPLAY_TITLE_MS, AUTOPLAY_WAIT_MS, SPLASH_MAX_MS } from './timings';

// 画面の切りかえ:タイトル → あそびかた(スライド)→ カードバトル(card/)→ リザルト → カードゲット → タイトル。
// バトルの中の進み方は card/useCardBattle.ts、画面の部品は card/・screens/・components/、時間は timings.ts
// (2026年11月16日に これまでのじゃんけんバトルと入れかえた。前のソースは generator/archive/20261116_before_card_swap/)
// あそびかた は 1体目から パック選びで はじめるときだけ(2026年11月30日。screens/HowToScreen.tsx)
// 起動のスプラッシュ(splash)は タイトルの前に 1回だけ(2026年11月30日。screens/SplashScreen.tsx・boot/)
// 導入(intro)は 展示で スタートのあと 撮影の画面へ移る前に(2026年12月12日。screens/IntroScreen.tsx)
export type AppScreen = 'splash' | 'title' | 'intro' | 'howto' | 'battle' | 'result' | 'card';

// 同じキオスク(タブ)のあいだ スプラッシュを1回だけにする印(sessionStorage)。
// 撮影の画面から もどってくるときは ?photo= で タイトルを飛ばすので 出ないが、開発者メニューで タイトルを開き直したときにも 出さない
const BOOTED_KEY = 'monjan-booted';
function readBooted() {
  try { return window.sessionStorage.getItem(BOOTED_KEY) === '1'; } catch { return false; }
}
function writeBooted() {
  try { window.sessionStorage.setItem(BOOTED_KEY, '1'); } catch { /* 残せなくても 動く */ }
}

/** いま戦っている1試合の決めごと。id を変えると バトルを作り直す */
interface BattleRun {
  id: number;
  /** はじめるラウンド(1 = 1体目(はじめに指南)・2 = ボス) */
  round: number;
  /** はじめに パック選び・開封 */
  packIntro: boolean;
  /** 開発者メニューの「演出を見る」 */
  demo: CardDemoKind | null;
  demoStar?: Star;
  /** 演出を見るときに 両方のモンスターのタイプを置きかえる(攻撃の色・音) */
  attribute: string | null;
  /** 開発者メニューの「ゴッドパック」:パック選びで かならず出す(外装) */
  godPack: GodPackLook | null;
  /** 開発者メニューの「エンカウント」:パックを飛ばして エンカウントから */
  encounter: boolean;
  /** 開発者メニュー:1体目の チュートリアル(指南の3ターン)を 飛ばす。対戦の途中では 変えない(はじめた時に 決める) */
  skipTutorial: boolean;
  /** 開発者メニューの「ボス」で 選び直した ボス(null = 読みこんだ data.cpu)。はじめた時に 決める */
  boss: Monster | null;
}


/** バトルの前に あそびかた を見せるか:1体目(指南のある ラウンド)から パック選びで はじめるときだけ */
function withHowTo(round: number, packIntro: boolean) {
  return round === 1 && packIntro;
}

/** 開発者メニューの「画面へとぶ」で見せる リザルト(見本の数字) */
function sampleOutcome(data: GameData, result: 'win' | 'lose'): CardBattleOutcome {
  // 称号:かち = モンじゃん王 + ほかにも(ぎゃくてん・れんだ・ひっさつ・がったい)/ まけ = がったいめいじん
  return {
    result, turns: 7, defeated: result === 'win' ? 2 : 1, rounds: 2, playerHp: result === 'win' ? 42 : 0, playerMaxHp: 100, cpu: data.cpu, finisherUsed: result === 'win',
    achievements: result === 'win' ? { maxedMash: 1, mergedStar3: 1, comebackWin: true } : { maxedMash: 0, mergedStar3: 1, comebackWin: false },
  };
}

/**
 * splash:タイトルの前に 起動のスプラッシュを出すか。既定は「本番の起動(launch を渡さない)で、まだ出していない」とき。
 * テストは launch を渡すので 出ない(出したいときは true)
 */
export function App({ launch: launchProp, splash: splashProp }: { launch?: Launch; splash?: boolean }) {
  // 起動したときの URL を 最初の1回だけ読む。タイトルへ もどると URL の ?photo= を消すので、描画のたびに読み直すと
  // そのあと 開発者メニューから始めたバトルで「撮影のモンスターではない」ことになり、刷るカードが出なかった(2026年11月16日)
  const [launch] = useState<Launch>(() => launchProp ?? readLaunch());
  const [data, setData] = useState<GameData | null>(null);
  const [guideReady, setGuideReady] = useState(() => currentGuideArt() !== null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [preparedConfig, setPreparedConfig] = useState<Promise<BattleConfig> | null>(null);
  const retry = () => { setError(''); setAttempt((n) => n + 1); };
  // 撮影・合体の画面の「たたかう!」から来たときは、タイトルを飛ばして あそびかた(1体目から パック選びのとき)→ バトルから
  const [screen, setScreen] = useState<AppScreen>(() => {
    if (!launch.skipTitle) return (splashProp ?? (launchProp === undefined && !readBooted())) ? 'splash' : 'title';
    return withHowTo(launch.cardRound ?? 1, !launch.cardSkipPack) ? 'howto' : 'battle';
  });
  const [run, setRun] = useState<BattleRun>({
    id: 0,
    round: launch.cardRound ?? 1,
    packIntro: !launch.cardSkipPack,
    demo: null,
    attribute: null,
    godPack: null,
    encounter: false,
    skipTutorial: readSkipTutorial(),
    boss: null,
  });
  const [outcome, setOutcome] = useState<CardBattleOutcome | null>(null);
  const [preview, setPreview] = useState<'win' | 'lose'>('win');
  const result = useMemo(() => outcome ?? (data && screen === 'result' ? sampleOutcome(data, preview) : null), [data, screen, outcome, preview]);
  const [progress, setProgress] = useState(0);
  // 決着の演出で 流しはじめた 勝ち・負けの曲(リザルトで 頭から かけ直さずに つづける)
  const [endingBgm, setEndingBgm] = useState<CeremonyBgm | null>(null);
  // 戦闘の曲(ボス戦は boss-bgm.mp3。ボスの登場の 警告のあいだは silent)。CardBattle が 知らせる
  const [battleSong, setBattleSong] = useState<BattleBgmSong | 'silent'>('battle');
  // 開発者メニュー(D キー)。開く・閉じるは 共通パネル(DevMenu.tsx → common/dev-menu/shell.js)が受け、ここは 開いているかを 知るだけ
  const [devOpen, setDevOpen] = useState(false);
  // 展示のタイトルと導入は対戦相手を使わない。開発者メニューの見本も必要になってから読む。
  const exhibit = launch.toGenerator && (screen === 'splash' || screen === 'title' || screen === 'intro');
  const needData = !exhibit || devOpen;
  const playable = exhibit || !!data;
  const [forced, setForced] = useState<ForcedResult>('normal');
  const [autoplay, setAutoplayState] = useState<Autoplay>(() => readAutoplay());
  const setAutoplay = (next: Autoplay) => {
    writeAutoplay(next);
    setAutoplayState(next);
  };
  // 開発者メニューの「チュートリアルを 飛ばす」(このタブの あいだ。次に はじめる対戦から 効く)
  const [skipTutorial, setSkipTutorialState] = useState(() => readSkipTutorial());
  const setSkipTutorial = (skip: boolean) => {
    writeSkipTutorial(skip);
    setSkipTutorialState(skip);
  };
  // 開発者メニューの「ボス」(このタブの あいだ。'' = ランダム)。変えたら ボスを 選び直し、次に はじめる対戦から 使う
  const [bossPick, setBossPickState] = useState(() => readBossPick());
  const [pickedBoss, setPickedBoss] = useState<Monster | null>(null);
  const setBossPick = (id: string) => {
    writeBossPick(id);
    setBossPickState(id);
    void loadBoss(fetch, { bossId: id }).then((boss) => { if (boss) setPickedBoss(boss); });
  };

  // 同じタブで再読み込みしたときも、スプラッシュを省略してタイトルで先読みする。
  useEffect(() => {
    let active = true;
    void prepareGuideArt().then(() => { if (active) setGuideReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!needData || data) return;
    setError('');
    const controller = new AbortController();
    const { signal } = controller;
    setProgress(0);
    const timer = window.setTimeout(() => {
      controller.abort();
      setError('じかんが かかっています。');
    }, 8000);
    loadGameData(battleRequest(signal), {
      photoId: launch.photoId, playerName: launch.playerName, bossId: readBossPick(),
      onProgress: value => { if (!signal.aborted) setProgress(value); },
    })
      .then((loaded) => { if (!controller.signal.aborted) setData(loaded); })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'データを読み込めませんでした。');
      }).finally(() => window.clearTimeout(timer));
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [launch, attempt, needData, data]);

  useEffect(() => {
    if (screen === 'title') prepareIntro(launch.toGenerator);
  }, [screen, launch.toGenerator]);

  useEffect(() => {
    if (data && (screen === 'howto' || screen === 'battle')) prepareBattleAudio();
  }, [data, screen]);

  // 展示のタイトルからは撮影へ移るため、ここで対戦用の画像を展開しない。
  useEffect(() => {
    if (!playable && !error) return;
    let alive = true;
    const ready = () => { if (alive) window.dispatchEvent(new Event('monjan-battle-ready')); };
    if (data && (launch.skipTitle || !launch.toGenerator)) void preloadBattleImages(data).then(ready);
    else ready();
    return () => { alive = false; };
  }, [data, error, launch, playable]);

  useEffect(() => {
    if (screen === 'howto') setPreparedConfig(loadBattleConfig(assetUrl('/data/battle-config.json')));
    else if (screen !== 'battle') setPreparedConfig(null);
  }, [screen, attempt]);

  useEffect(() => {
    if (!data || (screen !== 'howto' && screen !== 'battle')) return;
    const prepare = () => {
      prepareFighter(data.player, true);
      prepareFighter(data.practiceCpu);
      if (screen === 'battle') prepareFighter(run.boss ?? data.cpu);
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prepare, { timeout: 800 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(prepare, 100);
    return () => window.clearTimeout(timer);
  }, [data, screen, run.boss]);

  // BGM:タイトル = title / バトルの画面 = battle-bgm.mp3(ボス戦は boss-bgm.mp3)/ リザルト = 勝利・敗北(1回だけ)/ カードゲット = result
  // あそびかた = tutorial-bgm.mp3
  // 決着の演出(ボスを たおした・負け)からは 勝ち・負けの曲(リザルトも 同じ曲なので 切れずに つづく)
  const bgmTrack: BgmTrack = screen === 'battle'
    ? endingBgm ?? battleSong
    : screen === 'howto'
      ? 'tutorial'
      : screen === 'result'
        ? (result?.result === 'win' ? 'win' : 'lose')
        : screen === 'card' ? 'result' : 'title';
  // スプラッシュのあいだは BGM を流さない(タイトルになってから)
  const sound = useGameSound(playable && screen !== 'splash', bgmTrack);
  const { playSound } = sound;

  /** バトルを はじめから(options で 相手・パック・演出を変える) */
  const startBattle = (options: Partial<Omit<BattleRun, 'id'>> = {}) => {
    setRun((current) => ({
      id: current.id + 1,
      round: options.round ?? current.round,
      packIntro: options.packIntro ?? !launch.cardSkipPack,
      demo: options.demo ?? null,
      demoStar: options.demoStar,
      attribute: options.attribute ?? null,
      godPack: options.godPack ?? null,
      encounter: options.encounter ?? false,
      skipTutorial: options.skipTutorial ?? skipTutorial,
      boss: pickedBoss ?? current.boss,
    }));
    setOutcome(null);
    setEndingBgm(null);
    setBattleSong('battle');
    setScreen('battle');
  };

  // タイトルの「スタート!」。展示では 導入(マスコットの説明)→ 撮影・合体の画面へ進む(バトルには「たたかう!」で戻ってくる)
  const pressStart = () => {
    if (launch.toGenerator) {
      prepareGenerator();
      playSound('start');
      setOutcome(null);
      setScreen('intro');
      return;
    }
    sound.playStart();
    beginPlay();
  };

  // タイトルの →「みんなの カード」(展示だけ。サーバーのページなので 単体の開発では出さない)
  const openGallery = () => {
    playSound('select');
    saveTitleBgmHandoff();
    navigateTo(GALLERY_URL);
  };

  // 本番の はじめ:1体目から パック選びなら あそびかた を見せてから。そうでなければ すぐ バトル
  const beginPlay = () => {
    if (withHowTo(run.round, !launch.cardSkipPack)) {
      setOutcome(null);
      setScreen('howto');
    } else startBattle();
  };
  // 導入の 最後の ●:展示は 撮影・合体の画面へ。単体の開発(開発者メニューから見たとき)は これまでの はじめ
  const finishIntro = () => {
    if (launch.toGenerator) navigateTo(GENERATOR_URL);
    else beginPlay();
  };
  // あそびかた の 最後の ●:パック選びから
  const finishHowTo = () => startBattle({ round: 1, packIntro: true });

  // 展示の対戦素材は撮影・合体に入ってから先読みする。
  // splashRun は 開発者メニューで もう一度 見るたびに増やす(読みこみも 測りなおす)
  const [splashRun, setSplashRun] = useState(0);
  const loadBoot = useCallback(
    (onProgress: (value: number) => void) => bootOnce(!launch.toGenerator, SPLASH_MAX_MS, splashRun, onProgress),
    [launch.toGenerator, splashRun],
  );
  const finishSplash = () => {
    writeBooted();
    setScreen('title');
  };

  const returnToTitle = () => {
    // URL の ?photo= を消す(読みこみ直したときに、前の子のモンスターでバトルが始まらないように)
    if (window.location.search) window.history.replaceState(null, '', BASE_URL);
    setOutcome(null);
    setScreen('title');
  };

  const finishBattle = (ended: CardBattleOutcome) => {
    setOutcome(ended);
    setScreen('result');
  };

  const showCardGet = () => {
    playSound('card-get');
    setScreen('card');
  };

  // 読み込みエラー以外の操作は、表示中の画面が受け取る。
  usePadButtons((button) => {
    if (button === 'center' && !exhibit && error) retry();
  });

  // ---- 開発者メニューから(押したら パネルが 自分で閉じて、画面いっぱいで見せる) ----
  const jumpTo = (target: DevJump, round: number) => {
    if (target === 'title') returnToTitle();
    else if (target === 'splash') {
      setOutcome(null);
      setSplashRun((current) => current + 1);
      setScreen('splash');
    }
    else if (target === 'intro') {
      setOutcome(null);
      setScreen('intro');
    } else if (target === 'howto') {
      setOutcome(null);
      setScreen('howto');
    } else if (target === 'pack') startBattle({ round, packIntro: true });
    else if (target === 'battle') startBattle({ round, packIntro: false });
    else if (target === 'result-win' || target === 'result-lose') {
      setPreview(target === 'result-win' ? 'win' : 'lose');
      setOutcome(null);
      setScreen('result');
    } else showCardGet();
  };
  const showDemo = (kind: CardDemoKind, round: number, attribute: string | null = null, demoStar?: Star) => {
    startBattle({ round, packIntro: false, demo: kind, attribute, demoStar });
  };
  // ゴッドパックは 指南のある1体目には出ないので、相手が 1体目のときも ボスの パック選びで見せる
  const showGodPack = (look: GodPackLook, round: number) => {
    startBattle({ round: Math.max(2, round), packIntro: true, godPack: look });
  };
  const showEncounter = (round: number) => {
    startBattle({ round, packIntro: false, encounter: true });
  };
  // 戦闘 BGM の つなぎ目を聴く(バトルの画面でなければ バトルを開いてから)
  const showBgmSeam = (round: number) => {
    if (screen !== 'battle') startBattle({ round, packIntro: false });
    sound.previewBgmSeam();
  };
  const sendCommand = (command: CardDevCommand) => sendCardDev(command);

  // 通しの自動プレイ:タイトル → 導入(展示)→ 撮影(撮影側のメニューが続ける)→ あそびかた → バトル → リザルト → カードゲット → タイトル。
  // あそびかた は 会場の ● を 少しずつ送って 3枚を めくる。バトルは カードバトルが 画面の状態を見て 自分で押す(card/autoplay.ts)。
  // スプラッシュのあいだ・メニューを開いているあいだは 止まる
  useEffect(() => {
    if (!autoplay.on || !playable || devOpen || screen === 'splash' || screen === 'battle') return;
    if (screen === 'intro') {
      const timer = window.setInterval(() => sendAutoKey('center'), autoplay.slow ? AUTOPLAY_SLOW.introMs : AUTOPLAY_INTRO_MS);
      return () => window.clearInterval(timer);
    }
    if (screen === 'howto') {
      const timer = window.setInterval(() => sendAutoKey('center'), autoplay.slow ? AUTOPLAY_SLOW.howtoMs : AUTOPLAY_HOWTO_MS);
      return () => window.clearInterval(timer);
    }
    // タイトル(スタート)・リザルト(カードゲットへ)・カードゲット(タイトルへ もどる)は 少し待って ● を送る
    const timer = window.setTimeout(() => {
      if (screen === 'card') setAutoplay({ ...autoplay, loops: autoplay.loops + 1 });
      sendAutoKey('center');
    }, screen === 'title'
      ? (autoplay.slow ? AUTOPLAY_SLOW.titleMs : AUTOPLAY_TITLE_MS)
      : screen === 'result'
        // リザルトは 発表を 見終わってから(途中で押すと 飛ばしてしまう)
        ? Math.max(autoplay.slow ? AUTOPLAY_SLOW.waitMs : AUTOPLAY_WAIT_MS, RESULT_MS + CEREMONY_LOCK_MS + 300)
        : (autoplay.slow ? AUTOPLAY_SLOW.waitMs : AUTOPLAY_WAIT_MS));
    return () => window.clearTimeout(timer);
  }, [autoplay, playable, devOpen, screen]);

  // 演出を見るときは、両方のモンスターのタイプを選んだものにする(攻撃の色・音)
  const fighters = useMemo(() => {
    if (!data) return null;
    const base = run.boss ? { ...data, cpu: run.boss } : data;
    if (!run.attribute) return base;
    if (run.demo === 'finisher') return { ...base, player: { ...base.player, attribute: run.attribute } };
    return { ...base, player: { ...base.player, attribute: run.attribute }, cpu: { ...base.cpu, attribute: run.attribute } };
  }, [data, run.attribute, run.demo, run.boss]);

  if (error && !exhibit) {
    return (
      <Stage>
        <main className="screen error-screen" role="alert">
          <div><span aria-hidden="true">⚠️</span><h1>よみこめませんでした</h1><p>{error}</p><p>スタッフに しらせてね。</p></div>
          <button type="button" onClick={retry}>● もういちど</button>
        </main>
      </Stage>
    );
  }
  if (screen === 'splash') {
    return (
      <Stage>
        <SplashScreen key={splashRun} load={loadBoot} onDone={finishSplash} />
      </Stage>
    );
  }
  let content: ReactNode;
  if (screen === 'title' && playable) {
    content = <TitleScreen onStart={pressStart} onGallery={launch.toGenerator ? openGallery : undefined} />;
  } else if (screen === 'intro' && playable && guideReady) {
    content = <IntroScreen onDone={finishIntro} playSound={playSound} />;
  } else if (!data || !fighters || screen === 'intro') {
    return (
      <Stage>
        <main className="screen loading-screen">
          <LoadingStatus progress={screen === 'intro' ? undefined : progress} />
        </main>
      </Stage>
    );
  } else if (screen === 'howto') {
    content = <HowToScreen player={data.player} cpu={data.practiceCpu} onDone={finishHowTo} playSound={playSound} />;
  } else if (screen === 'result' && result) {
    content = <CardResultScreen monster={data.player} outcome={result} onContinue={showCardGet} playSound={playSound} />;
  } else if (screen === 'card') {
    content = null; // 結果画面から同じ iframe を保持する
  } else {
    content = (
      <CardBattleEntry
        key={run.id}
        preparedConfig={preparedConfig}
        player={fighters.player}
        cpu={fighters.cpu}
        practiceCpu={fighters.practiceCpu}
        round={run.round}
        packIntro={run.packIntro}
        playSound={playSound}
        onFinish={finishBattle}
        onCeremonyBgm={setEndingBgm}
        onBattleBgm={setBattleSong}
        demo={run.demo}
        setup={run.demo ? demoSetup(run.demo, run.demoStar) : undefined}
        forced={forced}
        godPack={run.godPack}
        encounter={run.encounter}
        skipTutorial={run.skipTutorial}
        autoplay={autoplay.on && !devOpen}
      />
    );
  }

  return (
    <>
      {/* 開発者メニューは舞台の外(窓の右はしに出す) */}
      <Stage>
        {content}
        {data && (screen === 'result' || screen === 'card') && (
          <ThanksScreen active={screen === 'card'} monster={data.player} cardUrl={cardPreviewUrl(launch, data.player)}
            homeLinkUrl={publicLinkUrl(launch)} onTitle={returnToTitle} />
        )}
        <SoundControls
          enabled={sound.soundEnabled}
          bgmVolume={sound.bgmVolume}
          sfxVolume={sound.sfxVolume}
          onToggle={sound.toggleSound}
          onBgmVolumeChange={sound.changeBgmVolume}
          onSfxVolumeChange={sound.changeSfxVolume}
        />
      </Stage>
      <DevMenu
        data={data}
        screen={screen}
        round={run.round}
        autoplay={autoplay}
        forced={forced}
        realData={launch.photoId !== null && launch.photoId !== DEMO_PHOTO_ID}
        cardId={launch.toGenerator && launch.photoId !== null && launch.photoId !== DEMO_PHOTO_ID ? launch.photoId : null}
        cardUrl={cardPreviewUrl(launch, data?.player)}
        onOpenChange={setDevOpen}
        onJump={jumpTo}
        onDemo={showDemo}
        onGodPack={showGodPack}
        onEncounter={showEncounter}
        skipTutorial={skipTutorial}
        onSkipTutorial={setSkipTutorial}
        onSkipTutorialNow={() => startBattle({ round: 1, packIntro: true, skipTutorial: true })}
        bossPick={bossPick}
        bossPickName={bossPick ? (pickedBoss ?? data?.cpu)?.name ?? '' : ''}
        onBossPick={setBossPick}
        onBgmSeam={showBgmSeam}
        onCommand={sendCommand}
        onForced={setForced}
        onAutoplay={(on) => setAutoplay({ on, loops: 0, slow: autoplay.slow })}
        onAutoplaySlow={(slow) => setAutoplay({ ...autoplay, slow })}
      />
    </>
  );
}
