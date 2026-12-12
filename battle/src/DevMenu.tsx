import { useEffect, useState, type ReactNode } from 'react';
import { lastBootReport } from './boot/bootLoader';
import { clearTurnLog, turnLogText } from './card/turnLog';
import type { AppScreen } from './App';
import { ELEMENTS } from './attributes';
import { FX_ART_KEY } from './BattleEffects';
import { ATTACK_STYLE_DEV_KEY, ATTACK_STYLE_LABELS } from './card/attackStyle';
import { ATTACK_STYLES } from './types';
import type { Star } from './game/cards';
import type { CardDemoKind, CardDevCommand, ForcedResult } from './card/cardDev';
import type { GodPackLook } from './card/useCardBattle';
import type { GameData } from './data/loadGameData';
import { battleUrlFor, DEV_PAGES, loadRecentMonsters, type Autoplay, type RecentMonster } from './devTools';
import { navigateTo } from './integration';

// 開発者メニュー(D キー・⚙)。タブで分ける。見た目と「よく使う」のタブは、撮影・合体の画面のメニューと同じ。
// 画面・演出・操作のボタンは 押すと メニューが閉じ、画面いっぱいで見られる。演出は 画面の左下の「▶ もう一度」で くり返せる

export type DevJump = 'splash' | 'title' | 'intro' | 'howto' | 'pack' | 'battle' | 'result-win' | 'result-lose' | 'card';

type DevTab = 'common' | 'screens' | 'fx' | 'control' | 'data';

const TABS: { tab: DevTab; label: string }[] = [
  { tab: 'common', label: 'よく使う' },
  { tab: 'screens', label: '画面へとぶ' },
  { tab: 'fx', label: '演出を見る' },
  { tab: 'control', label: 'バトルを操作' },
  { tab: 'data', label: 'データ' },
];

// はじめる相手(2026年11月19日に 練習・2体目・ボス の3体から 2体にした。1体目は はじめの2ターンが 指南)
const ROUNDS: { round: number; label: string }[] = [
  { round: 1, label: '1体目' },
  { round: 2, label: 'ボス' },
];

const JUMPS: { target: DevJump; icon: string; label: string; note: string }[] = [
  { target: 'splash', icon: '🌑', label: 'スプラッシュ', note: '起動の画面(先読みも 測りなおす)' },
  { target: 'title', icon: '🏠', label: 'タイトル', note: 'スタート! の画面' },
  { target: 'intro', icon: '💬', label: '導入', note: 'マスコットの説明4枚 → 撮影へ' },
  { target: 'howto', icon: '📖', label: 'あそびかた', note: 'スライド3枚 → 1体目の パック選び' },
  { target: 'pack', icon: '🎁', label: 'パック選び', note: 'パックを開けてから戦う' },
  { target: 'battle', icon: '⚔', label: 'バトル', note: 'パックを飛ばして すぐ戦う' },
  { target: 'result-win', icon: '🏆', label: 'リザルト かち', note: '見本の数字' },
  { target: 'result-lose', icon: '💧', label: 'リザルト まけ', note: '見本の数字' },
  { target: 'card', icon: '🃏', label: 'カードゲット', note: '刷るカードと「ゲット!」' },
];

const CARD_DEMOS: { kind: CardDemoKind; icon: string; label: string; note: string }[] = [
  { kind: 'merge', icon: '✨', label: '合体', note: '2組が同時に → れんさで ★3 まで' },
  { kind: 'heal', icon: '💚', label: '回復', note: 'HP 4割 → まんたん' },
  { kind: 'seal', icon: '⛓', label: '封じ手', note: '相手の手に鎖' },
  { kind: 'draw3', icon: '🃏', label: '3まい ひく', note: '山札から 3枚 つづけて' },
  { kind: 'reset', icon: '🔄', label: 'いれかえ', note: '手札を すてて 5枚 引きなおす' },
  { kind: 'finisher', icon: '⚡', label: '必殺技', note: 'カットイン → ● で発動' },
  { kind: 'star3', icon: '🌟', label: '★3 を ひく', note: '山札から ★3 が 1枚' },
  { kind: 'star3-many', icon: '🌟', label: '★3 を 3まい', note: 'つづけて ★3 が 3枚' },
];

const CLASH_DEMOS: { kind: CardDemoKind; icon: string; label: string; note: string }[] = [
  { kind: 'win', icon: '✊', label: 'かつ', note: 'じゃんけん → 自分の攻撃' },
  { kind: 'lose', icon: '✋', label: 'まける', note: 'じゃんけん → 相手の攻撃' },
  { kind: 'rendan', icon: '👊', label: '連打勝負', note: '同じ手・同じ★' },
];

const FORCED: { mode: ForcedResult; label: string }[] = [
  { mode: 'normal', label: 'ふつう' },
  { mode: 'win', label: 'かつ' },
  { mode: 'lose', label: 'まける' },
  { mode: 'tie', label: 'あいこ(連打)' },
];

const ADD_CARDS: { command: CardDevCommand; icon: string; label: string }[] = [
  { command: 'add-finisher', icon: '⚡', label: '必殺技' },
  { command: 'add-heal', icon: '💚', label: '回復' },
  { command: 'add-seal', icon: '⛓', label: '封じ手' },
  { command: 'add-draw3', icon: '🃏', label: '3まい ひく' },
  { command: 'add-reset', icon: '🔄', label: 'いれかえ' },
  { command: 'add-pair', icon: '✨', label: '合体ペア' },
];

const HP_COMMANDS: { command: CardDevCommand; label: string }[] = [
  { command: 'player-pinch', label: '自分の HP を3割に' },
  { command: 'cpu-half', label: '相手の HP を半分に' },
  { command: 'cpu-one', label: '相手の HP を1に' },
];

// 最後に開いたタブを覚えておく(読めなければ「よく使う」)
const TAB_KEY = 'monjan-dev-tab-battle';

function readTab(): DevTab {
  try {
    const saved = window.localStorage.getItem(TAB_KEY);
    return TABS.some((item) => item.tab === saved) ? (saved as DevTab) : 'common';
  } catch {
    return 'common';
  }
}

function writeTab(tab: DevTab) {
  try {
    window.localStorage.setItem(TAB_KEY, tab);
  } catch {
    // 覚えられなくても動く
  }
}

function Section({ title, free, desc, children }: { title: string; free?: boolean; desc?: string; children: ReactNode }) {
  return (
    <section>
      <h4>
        {title}
        {free && <span className="dev-badge dev-free">無料</span>}
      </h4>
      {desc && <p className="dev-desc">{desc}</p>}
      {children}
    </section>
  );
}

/** アイコン + 名前 + 1行の説明 のボタン(3列に並ぶ) */
function Tile({ icon, label, note, onClick }: { icon: string; label: string; note?: string; onClick: () => void }) {
  return (
    <button type="button" className="dev-tile" onClick={onClick} title={note}>
      <span className="dev-tile__icon" aria-hidden="true">{icon}</span>
      <strong>{label}</strong>
      {note && <small>{note}</small>}
    </button>
  );
}

/** どの相手と戦うか(画面へとぶ・演出を見る で共通) */
function RoundPicker({ round, onChange }: { round: number; onChange: (round: number) => void }) {
  return (
    <p className="dev-segment" role="radiogroup" aria-label="相手">
      <span className="dev-segment__label">相手</span>
      {ROUNDS.map((item) => (
        <button
          type="button"
          role="radio"
          key={item.round}
          aria-checked={round === item.round}
          onClick={() => onChange(item.round)}
        >
          {item.label}
        </button>
      ))}
    </p>
  );
}

function RecentMonsters() {
  const [monsters, setMonsters] = useState<RecentMonster[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadRecentMonsters()
      .then((list) => { if (alive) setMonsters(list); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  if (failed) return <p className="dev-muted">サーバー(generator)につないだときだけ使えます。</p>;
  if (!monsters) return <p className="dev-muted">読みこみ中…</p>;
  if (monsters.length === 0) return <p className="dev-muted">まだ ありません(outputs/ が空)。</p>;
  return (
    <ul className="dev-monsters">
      {monsters.map((monster) => (
        <li key={monster.id}>
          <button type="button" title="このモンスターでバトルへ" onClick={() => navigateTo(battleUrlFor(monster.id))}>
            <img src={monster.image} alt="" width={56} height={56} loading="lazy" />
            <span>
              <strong>{monster.name}</strong>
              <small>{monster.animal} × {monster.object}・{monster.created_at.replace('T', ' ')}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// 最後に流した演出(画面の左下の「▶ もう一度」で くり返す)
interface LastDemo {
  label: string;
  replay: () => void;
}

export function DevMenu({
  open,
  data,
  screen,
  round: currentRound,
  autoplay,
  forced,
  onClose,
  onToggle,
  onJump,
  onDemo,
  onGodPack,
  onEncounter,
  onBgmSeam,
  onCommand,
  onForced,
  onAutoplay,
  onAutoplaySlow,
}: {
  open: boolean;
  data: GameData;
  screen: AppScreen;
  /** はじめるラウンド(1 = 1体目・2 = ボス) */
  round: number;
  autoplay: Autoplay;
  forced: ForcedResult;
  onClose: () => void;
  onToggle: () => void;
  onJump: (target: DevJump, round: number) => void;
  onDemo: (kind: CardDemoKind, round: number, attribute?: string | null, star?: Star) => void;
  /** ゴッドパック(仮)を かならず出して パック選びから(外装は 虹 / 金) */
  onGodPack: (look: GodPackLook, round: number) => void;
  /** エンカウント(パックを飛ばして 相手と出会うところから) */
  onEncounter: (round: number) => void;
  /** 戦闘 BGM の つなぎ目(ループの終わりの4秒前から)を聴く */
  onBgmSeam: (round: number) => void;
  onCommand: (command: CardDevCommand) => void;
  onForced: (mode: ForcedResult) => void;
  onAutoplay: (on: boolean) => void;
  onAutoplaySlow: (slow: boolean) => void;
}) {
  const [tab, setTab] = useState<DevTab>(readTab);
  const [round, setRound] = useState(currentRound);
  const [fxStar, setFxStar] = useState<Star>(2);
  const [fxFrom, setFxFrom] = useState<'win' | 'lose'>('win');
  // 攻撃の AI の絵の あり / なし。見くらべ用(BattleEffects.tsx の FX_ART_KEY)
  const [fxArt, setFxArtState] = useState(() => window.localStorage.getItem(FX_ART_KEY) !== 'off');
  const setFxArt = (on: boolean) => {
    if (on) window.localStorage.removeItem(FX_ART_KEY);
    else window.localStorage.setItem(FX_ART_KEY, 'off');
    setFxArtState(on);
  };
  // 攻撃の型の 見くらべ(card/attackStyle.ts の ATTACK_STYLE_DEV_KEY)。'' = モンスターのまま / 'none' = いつも型なし / 型 = 両方を その型に
  const [attackStyleDev, setAttackStyleDevState] = useState(() => window.localStorage.getItem(ATTACK_STYLE_DEV_KEY) ?? '');
  const setAttackStyleDev = (value: string) => {
    if (value) window.localStorage.setItem(ATTACK_STYLE_DEV_KEY, value);
    else window.localStorage.removeItem(ATTACK_STYLE_DEV_KEY);
    setAttackStyleDevState(value);
  };
  const [lastDemo, setLastDemo] = useState<LastDemo | null>(null);
  const selectTab = (next: DevTab) => {
    setTab(next);
    writeTab(next);
  };
  const demo = (label: string, kind: CardDemoKind, attribute: string | null = null, star?: Star) => {
    const replay = () => onDemo(kind, round, attribute, star);
    setLastDemo({ label, replay });
    replay();
  };
  const godPack = (label: string, look: GodPackLook) => {
    const replay = () => onGodPack(look, round);
    setLastDemo({ label, replay });
    replay();
  };
  const encounter = () => {
    const replay = () => onEncounter(round);
    setLastDemo({ label: 'エンカウント', replay });
    replay();
  };
  const inBattle = screen === 'battle';

  return (
    <>
      {autoplay.on && <p className="dev-autoplay-badge">自動プレイ中 {autoplay.loops}周(D でメニュー → 停止)</p>}
      {/* 演出を くり返して見る(メニューを閉じているときだけ。バトルの画面を出ていたら消す) */}
      {!open && lastDemo && inBattle && (
        <p className="dev-replay" role="group" aria-label="演出をもう一度">
          <button type="button" className="dev-replay__go" onClick={lastDemo.replay}>▶ もう一度:{lastDemo.label}</button>
          <button type="button" className="dev-replay__close" aria-label="消す" onClick={() => setLastDemo(null)}>×</button>
        </p>
      )}
      <button type="button" className="dev-toggle" title="開発者メニュー(D キー)" aria-label="開発者メニュー" onClick={onToggle}>⚙</button>
      {open && (
        <aside className="dev" aria-label="開発者メニュー">
          <div className="dev-top">
            <header className="dev-head">
              <strong>開発者メニュー <small>バトル</small></strong>
              <button type="button" className="dev-close" aria-label="とじる" title="とじる(D キー)" onClick={onClose}>×</button>
            </header>
            <nav className="dev-tabs" role="tablist" aria-label="開発者メニューのタブ">
              {TABS.map((item) => (
                <button
                  type="button"
                  role="tab"
                  key={item.tab}
                  aria-selected={tab === item.tab}
                  onClick={() => selectTab(item.tab)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="dev-panel" role="tabpanel" aria-label={TABS.find((item) => item.tab === tab)?.label}>
            {tab === 'common' && (
              <>
                <Section title="ページを開く" free desc="そのページへ移ります。">
                  <p className="dev-row">
                    {DEV_PAGES.map((page) => (
                      <button type="button" className="dev-link" key={page.label} onClick={() => navigateTo(page.url)}>{page.label}</button>
                    ))}
                  </p>
                </Section>
                <Section
                  title="通しの自動プレイ"
                  free
                  desc="タイトル → テストプレイ → カードバトル(ボタンはランダム)→ リザルト → カードゲット → タイトル を、止めるまでくり返します。展示前の耐久テスト用。メニューを開いているあいだは止まります。"
                >
                  <p className="dev-row">
                    {autoplay.on
                      ? <button type="button" onClick={() => onAutoplay(false)}>■ 停止</button>
                      : <button type="button" className="dev-primary" onClick={() => onAutoplay(true)}>▶ 開始</button>}
                    <span className="dev-state">{autoplay.on ? `動いています(${autoplay.loops}周)` : '止まっています'}</span>
                  </p>
                  <p className="dev-row">
                    <label>
                      <input type="checkbox" checked={autoplay.slow} onChange={(event) => onAutoplaySlow(event.target.checked)} />
                      {' '}ゆっくり(子供の速さで決定・時間切れなし。全体の時間を測るとき)
                    </label>
                  </p>
                </Section>
                <PerfSection />
                <Section title="作ったモンスターで戦う" desc="outputs/ の新しい順に30件。押すとそのモンスターでバトルへ。">
                  <RecentMonsters />
                </Section>
              </>
            )}

            {tab === 'screens' && (
              <Section title="画面へとぶ" free desc="いまのモンスターのまま、その画面を出します。バトルは えらんだ相手と はじめから。">
                <RoundPicker round={round} onChange={setRound} />
                <div className="dev-grid">
                  {JUMPS.map((jump) => (
                    <Tile key={jump.target} icon={jump.icon} label={jump.label} note={jump.note} onClick={() => onJump(jump.target, round)} />
                  ))}
                </div>
              </Section>
            )}

            {tab === 'fx' && (
              <>
                <p className="dev-hint">押すと メニューが閉じ、その演出が 最初から最後まで 流れます(手札と 相手のカードは 演出に合わせて用意)。画面の左下の「▶ もう一度」で くり返せます。</p>
                <RoundPicker round={round} onChange={setRound} />
                <Section title="カード" free>
                  <div className="dev-grid dev-grid--4">
                    {CARD_DEMOS.map((item) => (
                      <Tile key={item.kind} icon={item.icon} label={item.label} note={item.note} onClick={() => demo(item.label, item.kind)} />
                    ))}
                  </div>
                </Section>
                <Section title="じゃんけん・攻撃" free>
                  <div className="dev-grid dev-grid--4">
                    {CLASH_DEMOS.map((item) => (
                      <Tile key={item.kind} icon={item.icon} label={item.label} note={item.note} onClick={() => demo(item.label, item.kind)} />
                    ))}
                  </div>
                </Section>
                <Section title="攻撃のタイプ" free desc="えらんだタイプで すぐ 攻撃 → 命中 を流します(じゃんけんは 飛ばす。両方のモンスターを そのタイプにする)。">
                  <p className="dev-segment" role="radiogroup" aria-label="攻撃の向き">
                    <span className="dev-segment__label">向き</span>
                    <button type="button" role="radio" aria-checked={fxFrom === 'win'} onClick={() => setFxFrom('win')}>自分 → 相手</button>
                    <button type="button" role="radio" aria-checked={fxFrom === 'lose'} onClick={() => setFxFrom('lose')}>相手 → 自分</button>
                  </p>
                  <p className="dev-segment" role="radiogroup" aria-label="攻撃カードの★">
                    <span className="dev-segment__label">カード</span>
                    {([1, 2, 3] as const).map(star => (
                      <button key={star} type="button" role="radio" aria-checked={fxStar === star} onClick={() => setFxStar(star)}>
                        ★{star}
                      </button>
                    ))}
                  </p>
                  <p className="dev-segment" role="radiogroup" aria-label="AI の絵">
                    <span className="dev-segment__label">AI の絵</span>
                    <button type="button" role="radio" aria-checked={fxArt} onClick={() => setFxArt(true)}>あり</button>
                    <button type="button" role="radio" aria-checked={!fxArt} onClick={() => setFxArt(false)}>なし(前の CSS)</button>
                  </p>
                  <p className="dev-segment" role="radiogroup" aria-label="攻撃の型">
                    <span className="dev-segment__label">型</span>
                    <button type="button" role="radio" aria-checked={attackStyleDev === ''} onClick={() => setAttackStyleDev('')}>モンスターのまま</button>
                    <button type="button" role="radio" aria-checked={attackStyleDev === 'none'} onClick={() => setAttackStyleDev('none')}>なし(突進)</button>
                    {ATTACK_STYLES.map((style) => (
                      <button key={style} type="button" role="radio" aria-checked={attackStyleDev === style} onClick={() => setAttackStyleDev(style)}>
                        {ATTACK_STYLE_LABELS[style]}
                      </button>
                    ))}
                  </p>
                  <p className="dev-row">
                    {ELEMENTS.map((element) => (
                      <button
                        type="button"
                        key={element.attribute}
                        className={`dev-fx el-${element.theme}`}
                        title={`${element.attribute}タイプの攻撃`}
                        onClick={() => demo(`${element.attribute}タイプの攻撃 ★${fxStar}`, fxFrom === 'win' ? 'attack-win' : 'attack-lose', element.attribute, fxStar)}
                      >
                        {element.attribute}
                      </button>
                    ))}
                  </p>
                </Section>
                <Section title="パック" free>
                  <div className="dev-grid">
                    <Tile icon="🎁" label="パック開封" note="えらぶ → 破れる → めくる" onClick={() => onJump('pack', round)} />
                    <Tile icon="🧭" label="チュートリアル" note="1体目の はじめの2ターン(パックなし)" onClick={() => onJump('battle', 1)} />
                    <Tile icon="⚔️" label="エンカウント" note="光る → 割れる → あらわれた! → VS" onClick={encounter} />
                    <Tile icon="🌈" label="ゴッドパック(にじ)" note="本番の外装。どこかに1つ 出る" onClick={() => godPack('ゴッドパック(にじ)', 'rainbow')} />
                    <Tile icon="👑" label="ゴッドパック(きん)" note="見くらべ用の 金の外装" onClick={() => godPack('ゴッドパック(きん)', 'gold')} />
                  </div>
                </Section>
                <Section title="音" free>
                  <div className="dev-grid">
                    <Tile icon="🎵" label="BGM のつなぎ目" note="戦闘 BGM を ループの4秒前から(切れずに つながるか)" onClick={() => onBgmSeam(round)} />
                  </div>
                </Section>
              </>
            )}

            {tab === 'control' && (
              <>
                {!inBattle && <p className="dev-hint dev-hint--warn">いまは バトルの画面では ありません。「画面へとぶ」で バトルを開いてから 使います。</p>}
                <Section title="勝ち負けを決める" free desc="これから出す じゃんけんカードの結果を決めます(相手の ふせたカードを その手に差しかえる)。ふつう に もどすまで 続きます。">
                  <p className="dev-segment" role="radiogroup" aria-label="これからの勝負">
                    {FORCED.map((item) => (
                      <button type="button" role="radio" key={item.mode} aria-checked={forced === item.mode} onClick={() => onForced(item.mode)}>
                        {item.label}
                      </button>
                    ))}
                  </p>
                </Section>
                <Section title="手札に足す" free desc="押すと メニューが閉じて 手札に入ります(自分のターンで。ほかの場面なら 次の自分のターンに入る)。手札の上限(5枚)は こえます。">
                  <div className="dev-grid dev-grid--4">
                    {ADD_CARDS.map((item) => (
                      <Tile key={item.command} icon={item.icon} label={item.label} onClick={() => onCommand(item.command)} />
                    ))}
                  </div>
                </Section>
                <Section title="HP" free desc="相手の HP を半分にすると、ボスは 次のドローで必殺技が来ます。">
                  <p className="dev-row">
                    {HP_COMMANDS.map((item) => (
                      <button type="button" key={item.command} onClick={() => onCommand(item.command)}>{item.label}</button>
                    ))}
                  </p>
                </Section>
              </>
            )}

            {tab === 'data' && <TurnLogSection />}
            {tab === 'data' && <BootReportSection />}
            {tab === 'data' && (
              <Section title="モンスターの中身" desc="バトルが読みこんだ JSON(battle/docs/DATA_SPEC.md の形)。">
                <p className="dev-json-title">自分:{data.player.name}</p>
                <pre>{JSON.stringify(data.player, null, 2)}</pre>
                <p className="dev-json-title">相手:{data.cpu.name}</p>
                <pre>{JSON.stringify(data.cpu, null, 2)}</pre>
                <p className="dev-json-title">1体目の相手:{data.practiceCpu.name}</p>
                <pre>{JSON.stringify(data.practiceCpu, null, 2)}</pre>
              </Section>
            )}
          </div>
        </aside>
      )}
    </>
  );
}

/** ターンの時間(card/turnLog.ts)。段階ごとの平均と、子供が えらぶ時間・操作できない時間 */
function TurnLogSection() {
  const [, setTick] = useState(0);
  const refresh = () => setTick((tick) => tick + 1);
  return (
    <Section
      title="ターンの時間"
      free
      desc="カードバトルの 1ターン(相手のターン → 次の相手のターン)で、段階ごとに 何秒かかったか。ページをまたいでも つづきます。通しの自動プレイ(ゆっくり)と いっしょに使うと、テンポの見直しに使えます。"
    >
      <p className="dev-row">
        <button type="button" onClick={refresh}>更新</button>
        <button type="button" onClick={() => { clearTurnLog(); refresh(); }}>集計を消す</button>
      </p>
      <pre>{turnLogText()}</pre>
    </Section>
  );
}

/** 起動のスプラッシュで 先に読んだものと 時間(boot/bootLoader.ts)。長いものから */
function BootReportSection() {
  const report = lastBootReport();
  if (!report) {
    return <Section title="起動の読みこみ" desc="スプラッシュを出していないので まだない(「画面へとぶ」→ スプラッシュ で測れる)。">{null}</Section>;
  }
  const failed = report.entries.filter((entry) => entry.ms !== null && !entry.ok).length;
  const pending = report.entries.filter((entry) => entry.ms === null).length;
  const sorted = [...report.entries].sort((a, b) => (b.ms ?? Infinity) - (a.ms ?? Infinity));
  return (
    <Section
      title="起動の読みこみ"
      desc={`${report.totalMs}ms${report.timedOut ? '(上限で打ち切り)' : ''}・${report.entries.length}件${failed ? `・読めなかった ${failed}件` : ''}${pending ? `・まだ ${pending}件` : ''}`}
    >
      <pre>{sorted.map((entry) => `${entry.ms === null ? '  …  ' : String(entry.ms).padStart(5)}ms ${entry.ok ? ' ' : '✗'} [${entry.kind}] ${entry.label}`).join('\n')}</pre>
    </Section>
  );
}

/** 重さの計器(generator/static/common/perf-meter.js。main.tsx が読む。撮影側のメニューと共通) */
interface PerfMeter {
  isOn(): boolean;
  toggle(): boolean;
  clear(): void;
  summaryText(): string;
}
function perfMeter(): PerfMeter | undefined {
  return (window as Window & { monjanPerf?: PerfMeter }).monjanPerf;
}
function PerfSection() {
  const [, setTick] = useState(0);
  const perf = perfMeter();
  const refresh = () => setTick((tick) => tick + 1);
  return (
    <Section
      title="重さを測る"
      free
      desc="左上に FPS と「長いコマ」(50ms 以上)の数を出し、場面ごとに集計します。ページをまたいでも つづきます(撮影のメニューと共通)。通しの自動プレイと いっしょに使うと、どの場面が重いか分かります。"
    >
      <p className="dev-row">
        <button type="button" className={perf?.isOn() ? undefined : 'dev-primary'} disabled={!perf} onClick={() => { perf?.toggle(); refresh(); }}>
          {perf?.isOn() ? '■ 止める' : '▶ 測る'}
        </button>
        <button type="button" disabled={!perf} onClick={() => { perf?.clear(); refresh(); }}>集計を消す</button>
      </p>
      <pre>{perf ? perf.summaryText() : '(計器を読みこめませんでした。サーバーから開いたときだけ使えます)'}</pre>
    </Section>
  );
}
