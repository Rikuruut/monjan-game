import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leadHits, attackDurationMs } from './attackStyle';
import * as effects from '../BattleEffects';
import { fireFrame } from './FireFinisher';
import { splashFrame } from './WaterFinisher';
import type { Card, JankenCard } from '../game/cards';
import { DEFAULT_BATTLE_CONFIG, type BattleConfig } from '../game/config';
import { TUTORIAL_TIPS } from '../game/tutorial';
import type { BattleState } from '../game/engine';
import { seededRandom } from '../game/simulate';
import { CPU_MASH_MIN, MASH_MAX } from '../game/logic';
import {
  CARD_ATTACK_MS,
  CARD_ATTACK_STYLE_MS,
  CARD_CLASH_IN_MS,
  CARD_CPU_PLACE_MS,
  CARD_CPU_THINK_MS,
  CARD_CPU_TURN_MS,
  CARD_DAMAGE_MS,
  CARD_DRAW_MS,
  CARD_ENCOUNTER_CPU_MS,
  CARD_ENCOUNTER_MS,
  CARD_ENCOUNTER_PLAYER_MS,
  CARD_ENCOUNTER_VS_MS,
  CARD_FINISHER_ATTACK_MS,
  ELEMENT_FINISHER_ATTACK_MS,
  ELEMENT_FINISHER_END_HOLD_MS,
  CARD_HEAL_MS,
  CARD_JANKEN_BEATS_MS,
  CARD_JANKEN_POP_TO_REVEAL_MS,
  CARD_JANKEN_TOTAL_MS,
  CARD_MERGE_MS,
  CARD_PACK_FLIP_MS,
  CARD_PACK_RARE_EXTRA_MS,
  CARD_RARE_DRAW_EXTRA_MS,
  CARD_RARE_DRAW_PEAK_MS,
  CARD_PACK_OPEN_MS,
  CARD_PACK_READY_AUTO_MS,
  CARD_PACK_SPREAD_MS,
  CARD_PACK_TEAR_MS,
  CARD_PLAYER_PLACE_MS,
  CARD_PLAYER_TURN_BANNER_MS,
  CARD_RESET_MS,
  CARD_REVEAL_MS,
  CARD_SKILL_DRAW_MS,
  CARD_SKILL_DRAW_STAGGER_S,
  CARD_SKILL_MS,
  CARD_TUTORIAL_ASSIST_MS,
  CARD_TUTORIAL_PUSH_MS,
  CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS,
  CARD_TUTORIAL_MASH_MS,
  CARD_TUTORIAL_HOLD_MS,
  CARD_TUTORIAL_MERGE_MS,
  CARD_TUTORIAL_SEAL_MS,
  CARD_TUTORIAL_REVEAL_EXTRA_MS,
  CARD_TUTORIAL_PLACE_MS,
  CARD_TUTORIAL_THINK_MS,
  MASH_DUEL_MS,
  MASH_RESULT_MS,
  MASH_TIE_RESULT_MS,
  SPECIAL_CARD_MS,
  SPECIAL_DECISION_MS,
  SPECIAL_INPUT_MS,
  SPECIAL_READY_MS,
  SPECIAL_SECOND_IMPACT_MS,
  CARD_DEV_DEMO_LEAD_MS,
  BOSS_IMPACT_LEAD_MS,
} from '../timings';
import type { Hand, Monster } from '../types';
import { CardBattle, type CardBattleOutcome } from './CardBattle';
import { demoSetup, sendCardDev } from './cardDev';
import { drawDuration, packFlipAt, shownDrawCard } from './useCardBattle';
import {
  BEE_HOVER_AT, BEE_JET_AT, LION_DRIFT_AT, LION_ENGINE_AT, LION_LAUNCH_AT, LION_REV_SOUND_AT, LION_ROAR_AT, WOLF_HOWL_AT, bossIntroStyle, bossIntroTimes,
} from './bossIntro';
import { CEREMONY_LOCK_MS, CEREMONY_MS } from './ceremony';
import { setBattleBgmFinisherGain } from '../audio/battleBgm';

// 必殺技のあいだの 戦闘の曲の 大きさを 見る(ほかは 本物のまま)
vi.mock('../audio/battleBgm', async (importOriginal) => ({
  ...await importOriginal<typeof import('../audio/battleBgm')>(),
  setBattleBgmFinisherGain: vi.fn(),
}));

// ♥4(HP 100)にしておく(HP の数字を 100 で書いているテストが多いので)。♥ と HP の読みかえは 下の「こうげき・HP の見せ方」で見る
// テストの多くは 1ラウンドだけで見る(指南なし)。second:ふつうの敵(これまでの 2体目と同じ HP35〜45)・boss:ボス。
// 本番の並び(1体目(はじめに指南)→ ボス)は 下の「指南と 次のラウンド」で見る
function oneRound(kind: 'second' | 'boss' = 'second'): BattleConfig {
  const [first, boss] = DEFAULT_BATTLE_CONFIG.rounds;
  const round = kind === 'boss' ? boss : { ...first, tutorial: false, cpuHp: [35, 45] as [number, number] };
  return { ...DEFAULT_BATTLE_CONFIG, rounds: [round] };
}

const monster = (id: string, name: string, attack: Monster['attack'], hp: Monster['hp'] = 4000): Monster => ({
  id,
  name,
  source: { animal: 'ゴリラ', object: 'はさみ' },
  attribute: '風',
  attack,
  hp,
  description: 'テスト用',
  image: '/monsters/test.png',
});

const janken = (id: string, hand: Hand, star: 1 | 2 | 3): JankenCard => ({ id, kind: 'janken', hand, star });
const heal: Card = { id: 'heal', kind: 'skill', skill: 'heal' };
const seal: Card = { id: 'seal', kind: 'skill', skill: 'seal' };

// 出したカードを場へ置く → 見せ場:すべりこみ → じゃん・けん・ぽん(めくる)まで / めくった結果のあと(攻撃のはじめ)まで / 攻撃 → 命中 まで
const TO_PON = CARD_PLAYER_PLACE_MS + CARD_CLASH_IN_MS + CARD_JANKEN_BEATS_MS[2];
const TO_FLIP = CARD_PLAYER_PLACE_MS + CARD_CLASH_IN_MS + CARD_JANKEN_TOTAL_MS;
const TO_REVEAL = TO_FLIP + CARD_REVEAL_MS;
const TO_IMPACT = TO_REVEAL + CARD_ATTACK_MS;
// 1ターンが かならず終わる長さ(じゃんけん → めくる → 連打 → 攻撃 → 命中 → ドロー → 相手のスキル2つ → 相手のターン)
const TURN_MS = TO_IMPACT + MASH_DUEL_MS + MASH_RESULT_MS + CARD_DAMAGE_MS + CARD_DRAW_MS + CARD_SKILL_MS * 2 + CARD_CPU_TURN_MS;

const press = (key: 'ArrowLeft' | 'ArrowRight' | 'Enter') => {
  fireEvent.keyDown(window, { key });
  fireEvent.keyUp(window, { key });
};
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
// 決着の演出の 見出し(1体目に かった / ボスを たおした(1ラウンドだけの設定も)/ 負け)
const endTitle = () => screen.queryByText(/^(かった！|かんぜんしょうり！|まけちゃった…)$/);
// 決着の演出から 次へ:途中なら ● で 完成へ飛ぶ → 少し待って ●(もう 完成していれば 少し待って ●)
const nextFromEnd = () => {
  if (document.querySelector('.cr-ceremony')?.getAttribute('data-done') === 'false') press('Enter');
  wait(CEREMONY_LOCK_MS);
  press('Enter');
};
const handItems = () => screen.getAllByTestId(/^hand-item-/);
const cursorIndex = () => handItems().findIndex((item) => item.getAttribute('aria-current') === 'true');
/** 説明パネルの文字(出ていなければ 空) */
const info = () => screen.queryByTestId('hand-info')?.textContent ?? '';
/** 手札の上の 案内の1行(出ていなければ 空) */
const guide = () => screen.queryByTestId('hand-guide')?.textContent ?? '';
const GUIDE_PICK = '◀ ▶ で えらんで ● で けってい';
const hpOf = (side: 0 | 1) => screen.getAllByLabelText(/^HP \d+ \/ \d+$/)[side].getAttribute('aria-label');

/** 手札と相手の手札を決めて始める(相手は cpuHand の先頭を ふせる) */
function withHands(hand: Card[], cpuHand: JankenCard[], extra: (state: BattleState) => BattleState = (state) => state) {
  return (state: BattleState): BattleState => extra({
    ...state,
    player: { ...state.player, hand },
    cpu: { ...state.cpu, hand: cpuHand, placedId: cpuHand[0].id },
  });
}

function renderBattle(options: {
  player?: Monster;
  seed?: number;
  setup?: (state: BattleState) => BattleState;
  keepCpuTurn?: boolean;
  onFinish?: (outcome: CardBattleOutcome) => void;
} = {}) {
  const playSound = vi.fn();
  const view = render(
    <CardBattle
      player={options.player ?? monster('p', 'ゴリザミ', 2000)}
      cpu={monster('c', 'ドライオン', 1000)}
      config={oneRound()}
      playSound={playSound}
      random={seededRandom(options.seed ?? 1)}
      setup={options.setup}
      onFinish={options.onFinish}
    />,
  );
  // はじめは 相手のターン(カードを えらんで置く)。待って 自分のターンから
  if (!options.keepCpuTurn) wait(CARD_CPU_TURN_MS);
  return { playSound, ...view };
}

/** ボス(1ラウンドだけ)と戦う */
function renderBoss(setup: (state: BattleState) => BattleState) {
  const view = render(
    <CardBattle
      player={monster('p', 'ゴリザミ', 2000)}
      cpu={monster('c', 'ドライオン', 1000)}
      config={oneRound('boss')}
      playSound={vi.fn()}
      random={seededRandom(1)}
      setup={setup}
    />,
  );
  wait(CARD_CPU_TURN_MS);
  return view;
}

describe('カードバトル:手札と じゃんけん', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const basic = withHands(
    [janken('a', 'rock', 1), janken('b', 'scissors', 2), janken('c', 'paper', 1), janken('d', 'paper', 3), janken('e', 'rock', 2)],
    [janken('x', 'rock', 1), janken('y', 'paper', 2), janken('z', 'scissors', 1)],
  );

  it('はじまり:相手の手札は マークだけ3枚と ふせたカード、HP は数字、カーソルのカードの説明が出る', () => {
    renderBattle({ setup: basic });
    expect(handItems()).toHaveLength(5);
    const cpuHand = screen.getByLabelText('あいての てふだ');
    expect(cpuHand.querySelectorAll('.cb-card')).toHaveLength(3);
    // 相手の★は見えない
    expect(cpuHand.textContent).not.toMatch(/★★|★1|★2|★3/);
    expect(screen.getByLabelText('ふせたカード')).toBeInTheDocument();
    expect(screen.getByLabelText('HP 100 / 100')).toBeInTheDocument();
    // ⚔2 のモンスターは こうげき欄も ⚔2(中の攻撃力は 10)
    expect(document.querySelector('.monster-panel--player .cb-power')).toHaveAttribute('aria-label', 'こうげき ⚔2');
    expect(cursorIndex()).toBe(0);
    expect(info()).toContain('グー ★1');
    expect(info()).toContain('勝つと 22 ダメージ！');
    expect(guide()).toBe(GUIDE_PICK);
  });

  it('←→でカーソルが動き、端で止まる。説明も カーソルのカードに変わる', () => {
    renderBattle({ setup: basic });
    press('ArrowLeft');
    expect(cursorIndex()).toBe(0);
    press('ArrowRight');
    press('ArrowRight');
    expect(cursorIndex()).toBe(2);
    expect(info()).toContain('パー ★1');
    for (let index = 0; index < 6; index += 1) press('ArrowRight');
    expect(cursorIndex()).toBe(4);
  });

  it('決定は2回押し:1回目で浮いて「もういちど」、←→で取り消し(カーソルは動かない)', () => {
    renderBattle({ setup: basic });
    press('ArrowRight');
    press('Enter');
    expect(info()).toContain('チョキ ★2');
    expect(info()).toContain('勝つと 37 ダメージ！');
    // 浮いた カードの真上に「もういちど ● で だす!」(帯の 案内の1行は 出さない。字は 1か所)
    expect(within(handItems()[1]).getByTestId('armed-tag').textContent).toBe('もう一度 ● で 出す！');
    expect(guide()).toBe('');
    expect(handItems()[1].className).toContain('cb-hand__slot--armed');
    press('ArrowRight');
    expect(guide()).toBe(GUIDE_PICK);
    expect(cursorIndex()).toBe(1);
    expect(handItems()).toHaveLength(5);
  });

  it('2回目の決定で出す:じゃん・けん・ぽん → めくる → 攻撃 → 命中 → 1枚引いて 次のターン', () => {
    // パー★1 で 相手のグー★1 に勝つ
    const { playSound } = renderBattle({ setup: basic });
    press('ArrowRight');
    press('ArrowRight');
    press('Enter');
    press('Enter');
    // 置く:出したカードが 裏向きで 手札から 場の自分の枠へ飛ぶ(見せ場は まだ)
    expect(document.querySelector('.cb-field__slot--player .cb-card--back.cb-field__fly--player')).not.toBeNull();
    expect(document.querySelector('.cb-clash')).toBeNull();
    expect(handItems()).toHaveLength(4);
    wait(CARD_PLAYER_PLACE_MS);
    // 見せ場:大きなカード2枚(どちらも裏向き)が すべりこむ
    expect(document.querySelectorAll('.cb-clash .cb-card--back')).toHaveLength(2);
    expect(handItems()).toHaveLength(4);
    // じゃんけんの あいだは 手札を動かせない・説明パネルは出ない
    expect(info()).toBe('');
    press('ArrowRight');
    press('Enter');
    wait(CARD_CLASH_IN_MS);
    expect(screen.getByText('じゃん')).toBeInTheDocument();
    // 録音の声は じゃん の少し前に1回(頭の無音の分)
    expect(playSound.mock.calls.filter(([kind]) => kind === 'janken-voice')).toHaveLength(1);
    wait(CARD_JANKEN_BEATS_MS[1]);
    expect(screen.getByText('けん')).toBeInTheDocument();
    wait(CARD_JANKEN_BEATS_MS[2] - CARD_JANKEN_BEATS_MS[1]);
    expect(screen.getByText('ぽん！')).toBeInTheDocument();
    wait(CARD_JANKEN_POP_TO_REVEAL_MS);
    // めくれる:勝ったほうが大きく(タイプの色で光る)
    expect(screen.queryByLabelText('ふせたカード')).not.toBeInTheDocument();
    expect(screen.getByText('あなたの かち！')).toBeInTheDocument();
    expect(document.querySelector('.cb-clash__slot--player.cb-clash__slot--won.cb-type-wind')).not.toBeNull();
    expect(document.querySelector('.cb-clash__slot--cpu.cb-clash__slot--lost')).not.toBeNull();

    wait(CARD_REVEAL_MS);
    // 攻撃:見せ場は消えて、勝った側が前へ出て、カードのまわりが タイプの色で光り、飛び道具が飛ぶ
    expect(document.querySelector('.cb-clash')).toBeNull();
    const [playerPanel] = document.querySelectorAll('.monster-panel');
    expect(playerPanel.className).toContain('monster-panel--attacking');
    expect(playerPanel.className).toContain('cb-fighter--striking');
    expect(document.querySelector('.projectile--from-player.projectile--wind')).not.toBeNull();
    expect(playSound).toHaveBeenCalledWith('attack', { attribute: '風' });
    expect(hpOf(1)).toMatch(/^HP (\d+) \/ \1$/);

    wait(CARD_ATTACK_MS);
    // 命中:当たった側が揺れて、光の輪・ダメージの数字・画面の揺れ。HP が減る
    expect(screen.getByLabelText('22ダメージ')).toBeInTheDocument();
    expect(document.querySelectorAll('.monster-panel')[1].className).toContain('monster-panel--hit');
    expect(document.querySelector('.impact-effect--cpu')).not.toBeNull();
    expect(document.querySelector('.hit-flash')).not.toBeNull();
    expect(document.querySelector('.battlefield--shake-1')).not.toBeNull();
    expect(playSound).toHaveBeenCalledWith('impact');

    wait(CARD_DAMAGE_MS);
    expect(info()).toContain('を ひいた！');
    wait(CARD_DRAW_MS);
    // 合体の枠(中に できあがりのカード)は 数えない(引いたカードで ペアが できることがある)
    expect(handItems().filter((item) => item.querySelector('.cb-card') && !item.classList.contains('cb-hand__slot--merge'))).toHaveLength(5);
    // 次のターン:相手のターン → 自分のターン
    expect(screen.getByText('カードを えらんでいる…')).toBeInTheDocument();
    wait(CARD_CPU_TURN_MS);
    expect(screen.getByText('あなたの ターン！')).toBeInTheDocument();
    expect(guide()).toBe(GUIDE_PICK);
  });

  it('★が多いと 揺れも大きい(★3 は shake-3)', () => {
    renderBattle({ setup: withHands([janken('d', 'paper', 3)], [janken('x', 'rock', 1)]) });
    press('Enter');
    press('Enter');
    wait(TO_IMPACT);
    expect(document.querySelector('.battlefield--shake-3')).not.toBeNull();
    // 白い光は 当たった側(相手)から広がる
    expect(document.querySelector('.hit-flash--cpu')).not.toBeNull();
  });

  it('連打で勝っても 揺れは 出したカードの★の強さ(★3 どうしは shake-3)', () => {
    renderBattle({ setup: withHands([janken('d', 'rock', 3)], [janken('x', 'rock', 3)]) });
    press('Enter');
    press('Enter');
    wait(TO_REVEAL);
    for (let count = 0; count < MASH_MAX; count += 1) press('Enter');
    wait(MASH_RESULT_MS + CARD_ATTACK_MS);
    expect(document.querySelector('.battlefield--shake-3')).not.toBeNull();
  });

  it('連打勝負:同じ手・同じ★なら どのボタンでも1回に数える', () => {
    // グー★1 どうし
    renderBattle({ setup: basic });
    press('Enter');
    press('Enter');
    wait(TO_REVEAL);
    expect(screen.getByText('れんだ で おしかえせ！')).toBeInTheDocument();
    press('ArrowLeft');
    press('Enter');
    press('ArrowRight');
    expect(screen.getByLabelText('あなたの れんだ 3かい')).toBeInTheDocument();
    wait(MASH_DUEL_MS);
    expect(screen.getByText(/の かち！/)).toBeInTheDocument();
    // 時間切れのときは MAX は出ない
    expect(screen.queryByLabelText('MAX')).toBeNull();
  });

  it('自動プレイの連打は手札の描き直しを待たずに続き、勝負が終わると止まる', () => {
    const playSound = vi.fn();
    const props = {
      player: monster('p', 'ゴリザミ', 2000), cpu: monster('c', 'ドライオン', 1000),
      config: oneRound(), playSound, random: seededRandom(1), setup: basic,
    };
    const { rerender } = render(<CardBattle {...props} />);
    wait(CARD_CPU_TURN_MS);
    press('Enter');
    press('Enter');
    wait(TO_REVEAL);
    rerender(<CardBattle {...props} autoplay />);
    const key = vi.fn();
    window.addEventListener('keydown', key);
    try {
      wait(1000);
      expect(key.mock.calls.length).toBeGreaterThan(1);
      expect(screen.getByLabelText('あなたの れんだ ' + key.mock.calls.length + 'かい')).toBeInTheDocument();
      for (let i = key.mock.calls.length; i < MASH_MAX; i++) press('Enter');
      expect(screen.getByLabelText('MAX')).toBeInTheDocument();
      key.mockClear();
      wait(500);
      expect(key).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', key);
    }
  });

  it('連打勝負:同じ数なら いたみわけ。自分 → 相手 の順に 半分ずつ 撃ち合う', () => {
    // random を いつも 0 にして、CPU の連打を いちばん少ない 6回にする(相手の HP・攻撃力も いちばん小さい値)
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={oneRound()}
        playSound={vi.fn()}
        random={() => 0}
        setup={basic}
      />,
    );
    wait(CARD_CPU_TURN_MS);
    const cpuHp = hpOf(1);
    press('Enter');
    press('Enter');
    wait(TO_REVEAL);
    for (let count = 0; count < CPU_MASH_MIN; count += 1) press('Enter');
    wait(MASH_DUEL_MS);
    expect(screen.getAllByText('いたみわけ！').length).toBeGreaterThan(0);
    // いたみわけは 結果を長めに見せる(ふつうの時間では まだ 連打の画面のまま)
    wait(MASH_RESULT_MS);
    expect(document.querySelector('.mash-duel')).not.toBeNull();
    // 1回目:自分の攻撃 → 相手の HP だけ減る
    wait(MASH_TIE_RESULT_MS - MASH_RESULT_MS + CARD_ATTACK_MS);
    expect(hpOf(1)).not.toBe(cpuHp);
    expect(hpOf(0)).toBe('HP 100 / 100');
    // 2回目:相手の攻撃 → 自分の HP も減る
    wait(CARD_DAMAGE_MS + CARD_ATTACK_MS);
    expect(hpOf(0)).not.toBe('HP 100 / 100');
    expect(screen.getAllByText('いたみわけ！').length).toBeGreaterThan(0);
  });

  it('連打勝負:MAXまで押すと 時間を待たずに その場で勝ち、それ以降は数えない', () => {
    const { playSound } = renderBattle({ setup: basic });
    press('Enter');
    press('Enter');
    wait(TO_REVEAL);
    for (let count = 0; count < MASH_MAX - 1; count += 1) press('Enter');
    expect(screen.getByText('れんだ で おしかえせ！')).toBeInTheDocument();
    expect(screen.getByLabelText(`あなたの れんだ ${MASH_MAX - 1}かい`)).toBeInTheDocument();
    // 押すたびに 音程の上がる音(回数を渡す)
    expect(playSound).toHaveBeenCalledWith('mash', { step: MASH_MAX - 1 });
    press('Enter');
    // 時間を進めなくても 終わっている
    expect(screen.getByLabelText('MAX')).toBeInTheDocument();
    expect(screen.getByText('あなたの かち！')).toBeInTheDocument();
    expect(playSound).toHaveBeenCalledWith('impact-big');
    press('Enter');
    press('ArrowLeft');
    expect(screen.getByLabelText(`あなたの れんだ ${MASH_MAX}かい`)).toBeInTheDocument();
    // 結果を見せたあと 攻撃 → 命中へ
    wait(MASH_RESULT_MS + CARD_ATTACK_MS);
    expect(document.querySelector('.hit-flash')).not.toBeNull();
    // 時間切れの予約が あとから来ても 2回目の結果は出ない
    wait(MASH_DUEL_MS);
    expect(document.querySelector('.mash-duel')).toBeNull();
  });

  it('どちらかの HP が0になるまで続き、決定で はじめから やり直せる', () => {
    renderBattle({ seed: 3 });
    for (let turn = 0; turn < 60 && !endTitle(); turn += 1) {
      // 使えるものを 先頭から さがして使う(合成・スキル・カード)
      press('Enter');
      press('Enter');
      wait(CARD_SKILL_MS);
      press('Enter');
      wait(TURN_MS + CARD_FINISHER_ATTACK_MS + SPECIAL_READY_MS + SPECIAL_INPUT_MS);
    }
    expect(endTitle()).not.toBeNull();
    expect(screen.getAllByLabelText(/^HP 0 \/ \d+$/)).toHaveLength(1);

    nextFromEnd();
    expect(endTitle()).toBeNull();
    expect(screen.getByLabelText('HP 100 / 100')).toBeInTheDocument();
  });
});

describe('カードバトル:合成(自動。2026年12月12日)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const cpu = [janken('x', 'rock', 1), janken('y', 'paper', 2), janken('z', 'scissors', 1)];
  // 合体の場の ひとこと(見出しは 説明パネルにも 出るので 2つ)
  const merged = (text: string) => screen.queryAllByText(text).length > 0;

  it('ペアがあると 自分のターンの前に 自動で合体する(「がったい!」の枠も 操作も ない。スキルの枠は使わない)', () => {
    renderBattle({ setup: withHands([seal, janken('a', 'rock', 2), janken('b', 'rock', 2), janken('c', 'paper', 1)], cpu) });
    // 相手のターンが終わったところで 合体の演出:場の ひとこと・説明パネルの 式と ダメージの くらべ
    expect(merged('がったい！')).toBe(true);
    expect(screen.getByText('グー ★3 に なった')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'グー ★2 2まいで グー ★3' })).toBeInTheDocument();
    expect(info()).toMatch(/おなじ 2まいで ★アップ！ \d+ → \d+ ダメージ/);
    expect(screen.queryByLabelText('がったい')).not.toBeInTheDocument();
    wait(CARD_MERGE_MS);
    // 手札えらびへ。合成したカードに カーソル
    expect(handItems()).toHaveLength(3);
    expect(handItems()[cursorIndex()].querySelector('[aria-label="グー ★3"]')).not.toBeNull();
    expect(guide()).toBe(GUIDE_PICK);
    // スキルは まだ使える
    expect(screen.queryByLabelText('スキルは しようずみ')).not.toBeInTheDocument();
  });

  it('ペアがなければ 合体しないで すぐ 手札えらび', () => {
    renderBattle({ setup: withHands([janken('a', 'rock', 1), janken('b', 'rock', 2), janken('c', 'rock', 3), janken('d', 'rock', 3)], cpu) });
    expect(merged('がったい！')).toBe(false);
    expect(guide()).toBe(GUIDE_PICK);
    expect(handItems()).toHaveLength(4);
  });

  it('ペアが2組あっても まとめて合体し、れんさで できたペアも 続けて合体する', () => {
    // グー★1×2・パー★1×2・パー★2:1段目で グー★2・パー★2 → 2段目で パー★2×2 が パー★3
    const hand = [janken('a', 'rock', 1), janken('b', 'rock', 1), janken('c', 'paper', 1), janken('d', 'paper', 1), janken('e', 'paper', 2)];
    renderBattle({ setup: withHands(hand, cpu) });
    // 1段目:2組を 同時に
    expect(merged('まとめて がったい！')).toBe(true);
    expect(screen.getByText('2まい つよく なった')).toBeInTheDocument();
    expect(info()).toContain('2くみ が いっきに ★アップ！');
    wait(CARD_MERGE_MS);
    // 2段目(れんさ):続けて合体
    expect(screen.getByText('パー ★3 に なった')).toBeInTheDocument();
    wait(CARD_MERGE_MS);
    // ペアがなくなったので 手札えらびへ。グー★2・パー★3 の2枚
    expect(handItems()).toHaveLength(2);
    expect(handItems()[cursorIndex()].querySelector('[aria-label="パー ★3"]')).not.toBeNull();
    expect(guide()).toBe(GUIDE_PICK);
  });

  it('ペアが そろった カードには 合体するまで ✨ の札(相手のターンの あいだも)', () => {
    renderBattle({ setup: withHands([janken('a', 'rock', 1), janken('b', 'rock', 1), janken('c', 'paper', 1)], cpu), keepCpuTurn: true });
    expect(screen.getAllByLabelText('がったい できる')).toHaveLength(2);
    wait(CARD_CPU_TURN_MS + CARD_MERGE_MS);
    expect(screen.queryAllByLabelText('がったい できる')).toHaveLength(0);
  });

  it('自分のターンの途中で ペアが できても(開発者メニューの 合体ペア など)その場で 合体して 手札えらびに もどる', () => {
    renderBattle({ setup: withHands([janken('a', 'paper', 1), janken('c', 'scissors', 1)], cpu) });
    act(() => sendCardDev('add-pair'));
    expect(merged('がったい！')).toBe(true);
    wait(CARD_MERGE_MS);
    expect(handItems().some((item) => item.querySelector('[aria-label="グー ★2"]'))).toBe(true);
    expect(guide()).toBe(GUIDE_PICK);
  });
});

describe('カードバトル:スキル', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('回復:説明に もどる量が出て、決定2回で HP が満タンに。そのターンは もうスキルを使えない', () => {
    const hand = [heal, seal, janken('a', 'rock', 1)];
    const cpu = [janken('x', 'rock', 1), janken('y', 'paper', 2)];
    const { playSound } = renderBattle({ setup: withHands(hand, cpu, (state) => ({ ...state, player: { ...state.player, hp: 40 } })) });
    expect(hpOf(0)).toBe('HP 40 / 100');
    press('ArrowLeft');
    press('ArrowLeft');
    expect(info()).toContain('HPが 60 回復');
    press('Enter');
    press('Enter');
    expect(screen.getByText('かいふく！')).toBeInTheDocument();
    expect(screen.getByText('HPが 60 もどった')).toBeInTheDocument();
    expect(hpOf(0)).toBe('HP 100 / 100');
    // 回復の演出:「+60」・足もとの光の輪と ✚・HP の段が光る・専用の音
    expect(screen.getByLabelText('60かいふく')).toBeInTheDocument();
    const [playerPanel] = document.querySelectorAll('.monster-panel');
    expect(playerPanel.querySelectorAll('.cb-heal-fx__plus').length).toBeGreaterThan(3);
    expect(playerPanel.querySelector('.cb-heal-fx__ring')).not.toBeNull();
    expect(playerPanel.querySelector('.cb-hp--healing')).not.toBeNull();
    // まんたんに なったので、HP のバーが キラッと光り「まんたん!」
    expect(playerPanel.querySelector('.cb-hp--full')).not.toBeNull();
    expect(playerPanel.querySelector('.cb-hp__full')).toHaveTextContent('まんたん！');
    expect(playSound).toHaveBeenCalledWith('heal');
    // 回復は 少し長めに見せる
    wait(CARD_SKILL_MS);
    expect(screen.getByText('HPが 60 もどった')).toBeInTheDocument();
    wait(CARD_HEAL_MS - CARD_SKILL_MS);
    expect(screen.queryByLabelText('60かいふく')).not.toBeInTheDocument();

    expect(screen.getByLabelText('スキルは しようずみ')).toBeInTheDocument();
    // 封じ手は 暗くなって 浮かない(理由が説明パネルに出る)
    press('ArrowLeft');
    expect(info()).toContain('ふうじて');
    expect(info()).toContain('スキルは 1ターンに 1まいまで！');
    press('Enter');
    expect(handItems()[cursorIndex()].className).not.toContain('cb-hand__slot--armed');
    expect(handItems()[cursorIndex()].className).toContain('cb-hand__slot--blocked');
  });

  it('3まい ひく:説明に 引く枚数、決定2回で 手札が 3枚ふえる。ターンは つづく', () => {
    const draw3: Card = { id: 'draw3', kind: 'skill', skill: 'draw3' };
    const hand = [draw3, janken('a', 'rock', 1), janken('b', 'scissors', 2), janken('c', 'paper', 3)];
    const cards = () => handItems().filter((item) => item.querySelector('.cb-card'));
    renderBattle({ setup: withHands(hand, [janken('x', 'rock', 1), janken('y', 'paper', 2)]) });
    // 絵:裏向きの小さなカード3枚 +「+3」(手札のカード)
    const icon = handItems()[0].querySelector('.cb-draw-icon');
    expect(icon?.querySelectorAll('.cb-draw-icon__card')).toHaveLength(3);
    expect(icon?.querySelector('.cb-draw-icon__plus')).toHaveTextContent('+3');
    press('ArrowLeft');
    expect(info()).toContain('3まい ひく');
    expect(info()).toContain('カードを 3まい ひく');
    press('Enter');
    press('Enter');
    expect(screen.getByText('カードを ひいた！')).toBeInTheDocument();
    expect(screen.getByText('3まい ふえた')).toBeInTheDocument();
    expect(cards()).toHaveLength(6);
    wait(CARD_SKILL_DRAW_MS);
    // 自分のターンに もどる(カードを出せる)
    expect(guide()).toBe(GUIDE_PICK);
    expect(screen.getByLabelText('スキルは しようずみ')).toBeInTheDocument();
  });

  it('いれかえ:必殺技を持っていると 説明で知らせ、決定2回で 手札が 全部 入れかわる', () => {
    const reset: Card = { id: 'reset', kind: 'skill', skill: 'reset' };
    const hand = [reset, janken('a', 'rock', 1), janken('b', 'scissors', 2), { id: 'fin', kind: 'finisher' } as Card];
    const cards = () => handItems().filter((item) => item.querySelector('.cb-card'));
    renderBattle({ setup: withHands(hand, [janken('x', 'rock', 1), janken('y', 'paper', 2)]) });
    press('ArrowLeft');
    expect(cards()[0].querySelectorAll('.cb-reset-icon__card')).toHaveLength(2);
    expect(info()).toContain('いれかえ');
    expect(info()).toContain('5まい ひきなおす');
    expect(info()).toContain('ひっさつわざ も すてるよ');
    press('Enter');
    press('Enter');
    expect(screen.getByText('いれかえ！')).toBeInTheDocument();
    expect(screen.getByText('5まい ひきなおした')).toBeInTheDocument();
    expect(cards()).toHaveLength(5);
    // 引きなおした5枚は 山札から引く順番が来るまで 隠れている(先に手札に見えない)
    const cells = cards().map((item) => item.closest<HTMLElement>('.cb-hand__cell'));
    expect(cells.every((cell) => cell?.style.opacity === '0')).toBe(true);
    // すてたカードの写し(演出のあいだだけ)
    expect(document.querySelectorAll('.cb-reset-fx__card')).toHaveLength(3);
    wait(CARD_RESET_MS);
    expect(document.querySelector('.cb-reset-fx')).toBeNull();
    // 引きなおした5枚に ペアが あれば 自動で 合体してから もどる(れんさ こみ)
    for (let stage = 0; stage < 3 && guide() !== GUIDE_PICK; stage += 1) wait(CARD_MERGE_MS);
    expect(guide()).toBe(GUIDE_PICK);
    expect(screen.queryByLabelText('必殺技')).not.toBeInTheDocument();
  });

  it('3まい ひく:手札が いっぱいのときは 使えない(理由が出る)', () => {
    const draw3: Card = { id: 'draw3', kind: 'skill', skill: 'draw3' };
    const hand = [draw3, ...(['rock', 'scissors', 'paper'] as const).flatMap((kind) => [janken(`${kind}1`, kind, 1), janken(`${kind}2`, kind, 2)]), janken('extra', 'rock', 3)];
    renderBattle({ setup: withHands(hand, [janken('x', 'rock', 1), janken('y', 'paper', 2)]) });
    // 8枚(上限 7 を こえて持っている:開発者メニューで足したとき など)
    for (let index = 0; index < 10; index += 1) press('ArrowLeft');
    expect(info()).toContain('てふだが いっぱい');
  });

  it('封じ手:相手の手を1つ封じ、ふせたカードは 封じた手以外で 出し直される', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const cpu = [janken('x', 'rock', 1), janken('y', 'paper', 2), janken('z', 'rock', 3)];
      const view = renderBattle({ seed, setup: withHands([seal, janken('a', 'scissors', 1)], cpu) });
      press('ArrowLeft');
      expect(info()).toContain('相手の 手を 1つ ふうじる');
      press('Enter');
      press('Enter');
      const message = screen.getByText(/を ふうじた！$/).textContent ?? '';
      const sealed = message.startsWith('グー') ? 'rock' : 'paper';
      expect(screen.getByTestId('seal-spotlight').parentElement).toHaveClass('cb-cpu-hand');
      // 封じた手のカードに 鎖
      expect(screen.getAllByLabelText('ふうじられている')).toHaveLength(sealed === 'rock' ? 2 : 1);

      // 出したあと:相手が出したのは 封じた手ではない
      wait(CARD_SKILL_MS);
      press('Enter');
      press('Enter');
      wait(TO_FLIP);
      const fieldCard = document.querySelectorAll('.cb-field .cb-card')[1];
      expect(fieldCard?.getAttribute('aria-label')).not.toMatch(sealed === 'rock' ? /^グー/ : /^パー/);
      view.unmount();
    }
    // 20回 画面を作り直すので 時間の上限をのばす
  }, 20000);

  it('封じ手の鎖は 命中のあとも残り、ターンの終わり(ドロー)で 割れて消える', () => {
    const cpu = [janken('x', 'rock', 1), janken('y', 'paper', 2), janken('z', 'rock', 3)];
    renderBattle({ setup: withHands([seal, janken('a', 'scissors', 1)], cpu) });
    press('ArrowLeft');
    press('Enter');
    press('Enter');
    wait(CARD_SKILL_MS);
    press('Enter');
    press('Enter');
    wait(TO_IMPACT);
    // 命中:封じ手は もう解けているが、鎖は 残っている(まだ割れない)
    expect(screen.queryAllByLabelText('ふうじられている')).toHaveLength(0);
    expect(document.querySelector('.cb-chain--left')).not.toBeNull();
    expect(document.querySelector('.cb-chain--break')).toBeNull();
    // ターンの終わり(ドロー):パキッと割れて、少しすると消える
    wait(CARD_DAMAGE_MS);
    expect(document.querySelector('.cb-chain--break')).not.toBeNull();
    wait(700);
    expect(document.querySelector('.cb-chain--left')).toBeNull();
  });

  it('相手の手札が全部同じ手のとき、封じ手は暗くなって使えない', () => {
    renderBattle({ setup: withHands([seal, janken('a', 'paper', 1)], [janken('x', 'rock', 1), janken('y', 'rock', 2)]) });
    press('ArrowLeft');
    expect(info()).toContain('相手の 手が 全部 同じなので 使えない');
    press('Enter');
    press('Enter');
    expect(screen.queryByText(/ふうじた！/)).not.toBeInTheDocument();
  });
});

describe('カードバトル:必殺技', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const finisher: Card = { id: 'fin', kind: 'finisher' };

  it('火球はための間も6コマを繰り返し、爆発は2音目のあと煙に変わる', () => {
    const cells = (hit: boolean, length: number) => Array.from(
      new Set(Array.from({ length }, (_, ms) => fireFrame(ms, hit))),
    );
    expect(cells(false, ELEMENT_FINISHER_ATTACK_MS)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(fireFrame(1040, false)).not.toBe(fireFrame(1190, false));
    expect(cells(true, CARD_DAMAGE_MS)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(fireFrame(SPECIAL_SECOND_IMPACT_MS, true)).toBe(2);
    expect(fireFrame(SPECIAL_DECISION_MS, true)).toBe(4);
    expect(fireFrame(CARD_DAMAGE_MS, true)).toBe(5);
  });

  it('水しぶきは2音目で広がり、決着表示の頃には水滴に変わる', () => {
    const frames = Array.from({ length: CARD_DAMAGE_MS }, (_, ms) => splashFrame(ms));
    expect([...new Set(frames)]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(splashFrame(SPECIAL_SECOND_IMPACT_MS)).toBe(2);
    expect(splashFrame(SPECIAL_DECISION_MS)).toBe(4);
  });

  it.each([
    ['火', 'fire', 'sun', 'blast', true], ['火', 'fire', 'sun', 'blast', false],
    ['水', 'water', 'wave', 'splash', true], ['水', 'water', 'wave', 'splash', false],
    ['草', 'nature', 'vines', 'bloom', true], ['草', 'nature', 'vines', 'bloom', false],
    ['光', 'light', 'halo', 'burst', true], ['光', 'light', 'halo', 'burst', false],
    ['雷', 'thunder', 'cloud', 'impact', true], ['雷', 'thunder', 'cloud', 'impact', false],
    ['闇', 'dark', 'vortex', 'impact', true], ['闇', 'dark', 'vortex', 'impact', false],
    ['風', 'wind', 'tornado', 'impact', true], ['風', 'wind', 'tornado', 'impact', false],
    ['土', 'earth', 'fault', 'impact', true], ['土', 'earth', 'fault', 'impact', false],
  ] as const)('%sの必殺技は発動時の画像の準備状態で演出と命中時刻を固定する (%s %s %s %s)', (attribute, theme, charge, impact, ready) => {
    const art = vi.spyOn(effects, 'finisherReady').mockReturnValue(ready);
    // jsdomでは画像の読み込みが完了しない。準備状態を指定するこのテストでは共有キャッシュを触らない。
    const preload = vi.spyOn(effects, 'preloadStyleArt').mockImplementation(() => {});
    try {
      const { playSound } = renderBattle({
        player: { ...monster('p', 'ゴリザミ', 2000), attribute, attack_style: 'slash' },
        setup: withHands([janken('a', 'scissors', 1), finisher], [janken('x', 'rock', 3)]),
      });
      const hp = hpOf(1);
      press('ArrowRight');
      press('Enter');
      press('Enter');
      wait(SPECIAL_READY_MS);
      press('Enter');
      art.mockReturnValue(!ready);
      expect(Boolean(document.querySelector(`.${theme}-finisher__${charge}`))).toBe(ready);
      expect(Boolean(document.querySelector('.monster-panel--style-slash'))).toBe(!ready);
      expect(document.querySelector('.projectile')).toBeNull();
      const hitMs = ['light', 'thunder', 'dark', 'wind', 'earth'].includes(theme) ? 2100 : ELEMENT_FINISHER_ATTACK_MS;
      if (ready) expect(document.querySelector<HTMLElement>('.cb-screen')?.style.getPropertyValue('--element-attack-ms')).toBe(hitMs + 'ms');
      wait((ready ? hitMs : CARD_FINISHER_ATTACK_MS) - 1);
      expect(hpOf(1)).toBe(hp);
      wait(1);
      expect(hpOf(1)).toMatch(/^HP 0 /);
      expect(Boolean(document.querySelector(`.${theme}-finisher__${impact}`))).toBe(ready);
      expect(Boolean(document.querySelector('.impact-effect'))).toBe(!ready);
      wait(CARD_DAMAGE_MS);
      if (ready) {
        wait(ELEMENT_FINISHER_END_HOLD_MS - 1);
        expect(screen.getByText('けっちゃく！')).toBeInTheDocument();
        expect(endTitle()).toBeNull();
        wait(1);
      }
      expect(endTitle()).not.toBeNull();
      expect(document.querySelector(`.${theme}-finisher`)).toBeNull();
      expect(playSound.mock.calls.filter(([sound]) => sound === 'hp-loss')).toHaveLength(1);
    } finally {
      art.mockRestore();
      preload.mockRestore();
    }
  });

  it('必殺技カード:上は「ひっさつ」、絵は 自分のモンスターの絵(⚡ ではない)、下は タイプの技の言葉(風 → ストーム)', () => {
    renderBattle({ setup: withHands([janken('a', 'scissors', 1), finisher], [janken('x', 'rock', 3)]) });
    const card = document.querySelector('.cb-hand .cb-card--finisher') ?? document.querySelector('.cb-card--finisher');
    expect(card?.querySelector('.cb-finisher-art__img')).toHaveAttribute('src', '/monsters/test.png');
    expect(card?.querySelector('.cb-card__badge')?.textContent).toBe('ひっさつ');
    expect(card?.querySelector('.cb-card__name')?.textContent).toBe('ストーム');
    expect(card?.textContent).not.toContain('⚡');
  });

  it.each(['Enter', 'Space', 'click'])('必殺技は受付後に %s で発動し、命中時に一度だけHPを減らす', (method) => {
    const cpu = [janken('x', 'rock', 3), janken('y', 'paper', 2)];
    const { playSound } = renderBattle({ setup: withHands([janken('a', 'scissors', 1), finisher], cpu) });
    const hpBefore = hpOf(1);
    press('ArrowRight');
    expect(info()).toContain('どんな 手にも 勝って');
    expect(document.querySelectorAll('.monster-panel--player .card-aura--wind i')).toHaveLength(28);
    press('Enter');
    press('Enter');
    expect(screen.queryByText('じゃん')).not.toBeInTheDocument();
    expect(screen.getByText('ひっさつわざ！')).toBeInTheDocument();
    // 枠から飛び出す絵を重ねる。読み上げには技名を使う。
    expect(document.querySelector('.special-cutin__pop')?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(document.querySelectorAll('.special-cutin .card-aura--special i')).toHaveLength(54);
    wait(SPECIAL_READY_MS - 1);
    press('Enter');
    expect(screen.queryByRole('button', { name: '● おしてね！' })).not.toBeInTheDocument();
    wait(1);
    const fire = screen.getByRole('button', { name: '● おしてね！' });
    press('ArrowLeft');
    press('ArrowRight');
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(fire).toBeInTheDocument();
    if (method === 'click') fireEvent.click(fire);
    else fireEvent.keyDown(window, { key: method === 'Space' ? ' ' : 'Enter' });
    press('Enter');
    expect(fire).not.toBeInTheDocument();
    expect(document.querySelectorAll('.monster-panel--player .card-aura--special i')).toHaveLength(54);
    expect(document.querySelectorAll('.monster-panel--cpu .card-aura i')).toHaveLength(28);
    expect(document.querySelector('.cb-screen')?.className).toContain('battle-screen--special');
    expect(document.querySelector('.projectile')).not.toBeNull();
    wait(CARD_FINISHER_ATTACK_MS - 1);
    expect(hpOf(1)).toBe(hpBefore);
    wait(1);
    expect(hpOf(1)).toMatch(/^HP 0 \//);
    expect(document.querySelector('.battlefield--shake-special')).not.toBeNull();
    expect(document.querySelector('.special-impact-flash')).not.toBeNull();
    wait(SPECIAL_DECISION_MS);
    expect(screen.getByText('けっちゃく！')).toBeInTheDocument();
    wait(CARD_DAMAGE_MS - SPECIAL_DECISION_MS);
    expect(document.querySelector('.card-aura--special')).toBeNull();
    expect(document.querySelector('.monster-panel--cpu .card-aura')).toBeNull();
    expect(endTitle()).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(endTitle()).not.toBeNull();
    expect(playSound.mock.calls.filter(([sound]) => sound === 'attack')).toHaveLength(1);
    expect(playSound.mock.calls.filter(([sound]) => sound === 'hp-loss')).toHaveLength(1);
  });

  it('必殺技の自動発動の1ms前に決定しても、攻撃と命中は手動発動の時刻に1回だけ', () => {
    const cpu = [janken('x', 'rock', 3), janken('y', 'paper', 2)];
    const { playSound } = renderBattle({ setup: withHands([janken('a', 'scissors', 1), finisher], cpu) });
    const hpBefore = hpOf(1);
    press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(SPECIAL_READY_MS + SPECIAL_INPUT_MS - 1);
    press('Enter');
    wait(1);
    expect(playSound.mock.calls.filter(([sound]) => sound === 'attack')).toHaveLength(1);
    wait(CARD_FINISHER_ATTACK_MS - 2);
    expect(hpOf(1)).toBe(hpBefore);
    wait(1);
    expect(hpOf(1)).toMatch(/^HP 0 \//);
    wait(1);
    expect(playSound.mock.calls.filter(([sound]) => sound === 'hp-loss')).toHaveLength(1);
  });

  it('onFinish があると、おわりの帯は「つぎへ」で、中ボタンで 結果を渡す(リザルトへ)', () => {
    const onFinish = vi.fn();
    const cpu = [janken('x', 'rock', 3), janken('y', 'paper', 2)];
    const { playSound } = renderBattle({ setup: withHands([janken('a', 'scissors', 1), finisher], cpu), onFinish });
    press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(SPECIAL_READY_MS + SPECIAL_INPUT_MS - 1);
    expect(screen.getByRole('button', { name: '● おしてね！' })).toBeInTheDocument();
    wait(1);
    press('Enter');
    wait(CARD_FINISHER_ATTACK_MS + CARD_DAMAGE_MS);
    expect(playSound.mock.calls.filter(([sound]) => sound === 'hp-loss')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '● つぎへ' })).toBeInTheDocument();
    // 演出の途中の ● は 完成へ飛ぶだけ(リザルトへは 進まない)
    press('Enter');
    expect(onFinish).not.toHaveBeenCalled();
    press('Enter');
    expect(onFinish).not.toHaveBeenCalled();
    wait(CEREMONY_LOCK_MS);
    press('Enter');
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0][0]).toMatchObject({ result: 'win', turns: 1, playerHp: 100, playerMaxHp: 100, finisherUsed: true });
    expect(onFinish.mock.calls[0][0].cpu.name).toBe('ドライオン');
  });

  it('必殺技を出すと、モンスターと技名が出るときに 専用の音(finisher-reveal)を鳴らす', () => {
    const cpu = [janken('x', 'rock', 3)];
    const { playSound } = renderBattle({ setup: withHands([janken('a', 'scissors', 1), finisher], cpu) });
    press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(SPECIAL_CARD_MS - 1);
    expect(playSound.mock.calls.some(([sound]) => sound === 'finisher-reveal')).toBe(false);
    const reveals = () => playSound.mock.calls.filter(([sound]) => sound === 'reveal').length;
    const revealsBefore = reveals();
    wait(1);
    const call = playSound.mock.calls.find(([sound]) => sound === 'finisher-reveal');
    expect(call?.[1]?.signal).toBeDefined();
    // これまでの reveal は 重ねない(差しかえた)
    expect(reveals()).toBe(revealsBefore);
    // この音の 余韻に ほかの音(前の ため の音)を 重ねない:決定の受付まで 何も鳴らさない
    const calls = playSound.mock.calls.length;
    wait(SPECIAL_READY_MS - SPECIAL_CARD_MS);
    expect(playSound.mock.calls.slice(calls)).toEqual([]);
  });

  it('必殺技のあいだは 戦闘の曲を 小さくして 流したまま(無音に しない)、終わったら もとの大きさ', () => {
    const gain = vi.mocked(setBattleBgmFinisherGain);
    const cpu = [janken('x', 'rock', 3)];
    // カットイン → 決定の受付 → 攻撃 → 命中の はじめ まで(決着の演出の前)を見る
    const { unmount } = renderBattle({ setup: withHands([janken('a', 'scissors', 1), finisher], cpu) });
    gain.mockClear();
    press('ArrowRight');
    press('Enter');
    press('Enter');
    expect(gain).toHaveBeenLastCalledWith(0.25);
    wait(SPECIAL_READY_MS + SPECIAL_INPUT_MS + CARD_FINISHER_ATTACK_MS);
    expect(gain.mock.calls.map(([value]) => value)).not.toContain(0);
    unmount();
    expect(gain).toHaveBeenLastCalledWith(1);
  });

  it('受付中に画面を閉じると、発動予約と必殺技の音を取り消す', () => {
    const cpu = [janken('x', 'rock', 3)];
    const { playSound, unmount } = renderBattle({ setup: withHands([janken('a', 'scissors', 1), finisher], cpu) });
    press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(SPECIAL_READY_MS);
    const signal = playSound.mock.calls.find(([sound]) => sound === 'finisher-reveal')?.[1]?.signal;
    expect(signal?.aborted).toBe(false);
    unmount();
    wait(SPECIAL_INPUT_MS + CARD_FINISHER_ATTACK_MS + CARD_DAMAGE_MS);
    expect(signal?.aborted).toBe(true);
    expect(playSound.mock.calls.some(([sound]) => sound === 'attack')).toBe(false);
  });

  it('ボス:相手の HP が3分の1以下になったら、次のドローで 必殺技のカードが かならず来る', () => {
    const cpu = [janken('x', 'rock', 1), janken('y', 'rock', 2), janken('z', 'scissors', 1)];
    renderBoss(withHands([janken('a', 'paper', 1), janken('b', 'rock', 1)], cpu, (state) => ({
      ...state,
      cpu: { ...state.cpu, hp: 35, maxHp: 60 },
    })));
    // パー★1 で グー★1 に勝つ:35 - 20 = 15(3分の1以下)
    press('Enter');
    press('Enter');
    wait(TO_IMPACT + CARD_DAMAGE_MS);
    expect(info()).toContain('必殺技が 来た！');
    expect(screen.getByLabelText('じぶんの てふだ').querySelector('.cb-card--finisher')).not.toBeNull();
  });
});

describe('カードバトル:相手のスキル(ボス)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('回復:相手の HP が4割以下になった次のターンのはじめに +30', () => {
    const cpu = [janken('x', 'rock', 1), janken('y', 'rock', 2), janken('z', 'scissors', 1)];
    renderBoss(withHands([janken('a', 'paper', 1), janken('b', 'rock', 1), janken('c', 'rock', 2)], cpu, (state) => ({
      ...state,
      // 必殺技が来ないように 使ったことにする
      finisherUsed: true,
      cpu: { ...state.cpu, hp: 40, maxHp: 60 },
    })));
    press('Enter');
    press('Enter');
    // 出したあと 手札は2枚なので、4枚まで 2枚 引く(1枚ごとに 時間差)
    wait(TO_IMPACT + CARD_DAMAGE_MS + CARD_DRAW_MS + CARD_SKILL_DRAW_STAGGER_S * 1000);
    expect(screen.getByText('あいての かいふく！')).toBeInTheDocument();
    expect(screen.getByText('HPが 30 もどった')).toBeInTheDocument();
    expect(hpOf(1)).toBe('HP 48 / 60');
    // 相手のスキルは 相手のターンのうち
    expect(screen.getByText('あいての ターン')).toBeInTheDocument();
    // 相手の回復も 同じ演出(相手の側)
    expect(screen.getByLabelText('30かいふく')).toBeInTheDocument();
    expect(document.querySelectorAll('.monster-panel')[1].querySelector('.cb-heal-fx')).not.toBeNull();
    wait(CARD_HEAL_MS + CARD_CPU_TURN_MS);
    expect(guide()).toBe(GUIDE_PICK);
  });

  it('手札の補充:1枚を出して 手札が 0枚 → 4枚まで 引いて「4まい ひいたよ」', () => {
    const cpu = [janken('x', 'rock', 1), janken('y', 'rock', 2), janken('z', 'scissors', 1)];
    renderBoss(withHands([janken('a', 'paper', 1)], cpu, (state) => ({ ...state, finisherUsed: true })));
    press('Enter');
    press('Enter');
    wait(TO_IMPACT + CARD_DAMAGE_MS);
    expect(guide()).toBe('カードを 4まい ひいたよ！');
    expect(info()).toContain('カードを 4まい ひいた！');
    wait(CARD_DRAW_MS + 3 * CARD_SKILL_DRAW_STAGGER_S * 1000);
    expect(handItems().filter((item) => item.querySelector('.cb-card') && !item.classList.contains('cb-hand__slot--merge'))).toHaveLength(4);
  });
});

describe('カードバトル:相手のターンと じゃんけんの見せ場', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const cpu = [janken('x', 'rock', 1), janken('y', 'paper', 2), janken('z', 'scissors', 1)];

  it('はじめは 相手のターン:考えているあいだは ボタンを受けず、終わると 裏向きのカードが置かれて 自分のターン', () => {
    const { playSound } = renderBattle({ keepCpuTurn: true, setup: withHands([janken('a', 'rock', 1), janken('b', 'paper', 1)], cpu) });
    expect(screen.getAllByText('あいての ターン').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('カードを えらんでいる…')).toBeInTheDocument();
    expect(document.querySelector('.cb-screen--cpu-turn')).not.toBeNull();
    // 置き場は空・説明パネルは出ない・ボタンは受けない
    expect(screen.queryByLabelText('ふせたカード')).not.toBeInTheDocument();
    expect(info()).toBe('');
    press('Enter');
    press('Enter');
    expect(document.querySelector('.cb-clash')).toBeNull();

    // 考える → ふせる:裏向きのカードが 飛んできて置かれる
    wait(CARD_CPU_THINK_MS);
    expect(screen.getByText('カードを ふせた！')).toBeInTheDocument();
    expect(screen.getByLabelText('ふせたカード').className).toContain('cb-field__fly');
    expect(document.querySelector('.cb-screen--cpu-place')).not.toBeNull();
    expect(info()).toBe('');

    wait(CARD_CPU_PLACE_MS);
    expect(screen.getByLabelText('ふせたカード').className).not.toContain('cb-field__fly');
    expect(screen.getByText('あなたの ターン')).toBeInTheDocument();
    expect(screen.getByText('あなたの ターン！')).toBeInTheDocument();
    expect(guide()).toBe(GUIDE_PICK);
    expect(playSound).toHaveBeenCalledWith('cpu-put');
    wait(CARD_PLAYER_TURN_BANNER_MS);
    expect(screen.queryByText('あなたの ターン！')).not.toBeInTheDocument();
  });

  it('あいこで★くらべ:「ぽん!」のあと ★の多いほうが勝ち、くわしいことが下に出る', () => {
    // パー★2 と 相手のパー★1(先頭をふせる)
    renderBattle({ setup: withHands([janken('a', 'paper', 2)], [janken('x', 'paper', 1), janken('y', 'rock', 1)]) });
    press('Enter');
    press('Enter');
    wait(TO_PON);
    expect(screen.getByText('ぽん！')).toBeInTheDocument();
    expect(document.querySelectorAll('.cb-clash .cb-card--back')).toHaveLength(2);
    wait(CARD_JANKEN_POP_TO_REVEAL_MS);
    expect(screen.getByText('あなたの かち！')).toBeInTheDocument();
    expect(screen.getByText('あいこ！ ★が おおい ほうの かち')).toBeInTheDocument();
    expect(document.querySelector('.cb-clash__slot--player.cb-clash__slot--won')).not.toBeNull();
  });

  it('★も同じ:2枚とも光って「れんだで しょうぶ」→ 連打勝負', () => {
    renderBattle({ setup: withHands([janken('a', 'paper', 1)], [janken('x', 'paper', 1), janken('y', 'rock', 1)]) });
    press('Enter');
    press('Enter');
    wait(TO_FLIP);
    expect(screen.getByText('★も おなじ！ れんだで しょうぶ！')).toBeInTheDocument();
    expect(document.querySelectorAll('.cb-clash__slot--even')).toHaveLength(2);
    wait(CARD_REVEAL_MS);
    expect(screen.getByText('れんだ で おしかえせ！')).toBeInTheDocument();
    expect(document.querySelector('.cb-clash')).toBeNull();
  });
});

describe('カードバトル:HP のピンチ・こうげきの表示・開発者メニュー', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const cpu = [janken('x', 'rock', 1), janken('y', 'paper', 2)];

  it('こうげきは 自分も相手も カードの下の2段目(HP の下)', () => {
    renderBattle({ setup: withHands([janken('a', 'rock', 1)], cpu) });
    const powers = document.querySelectorAll('.cb-stats .cb-power');
    expect(powers).toHaveLength(2);
    // 数字ではなく ⚔ の枠(3つのうち 数だけ光る)
    const mine = document.querySelector('.monster-panel--player .cb-power') as HTMLElement;
    expect(mine).toHaveAttribute('aria-label', 'こうげき ⚔2');
    expect(mine.querySelectorAll('.cb-power__sword')).toHaveLength(3);
    expect(mine.querySelectorAll('.cb-power__sword--on')).toHaveLength(2);
    expect(mine.textContent).not.toMatch(/d/);
    expect(document.querySelector('.monster-tag .cb-power')).toBeNull();
  });

  it.each([
    [3000, 90],
    [4000, 100],
    [5000, 110],
  ] as const)('HP は カードの ♥ で決まる(♥%i → %i)', (hp, maxHp) => {
    const view = render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 3000, hp)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={oneRound()}
        playSound={vi.fn()}
        random={seededRandom(1)}
      />,
    );
    expect(screen.getAllByLabelText(/^HP [0-9]+ [/] [0-9]+$/)[0]).toHaveAttribute('aria-label', `HP ${maxHp} / ${maxHp}`);
    // ⚔3 のモンスターは こうげき欄も ⚔3
    expect(document.querySelector('.monster-panel--player .cb-power')).toHaveAttribute('aria-label', 'こうげき ⚔3');
    view.unmount();
  });

  it('HP が3割以下で 赤く点滅する(字は出さない)。0 なら点滅しない', () => {
    renderBattle({ setup: withHands([janken('a', 'rock', 1)], cpu, (state) => ({ ...state, player: { ...state.player, hp: 30 } })) });
    expect(screen.getByLabelText('HP 30 / 100').className).toContain('cb-hp--low');
    expect(screen.queryByText(/ピンチ/)).not.toBeInTheDocument();
    // 相手(HP 満タン)は 点滅しない
    expect(document.querySelectorAll('.cb-hp--low')).toHaveLength(1);
  });

  it('開発者メニュー:必殺技を手札に足して、そのまま出せる', () => {
    renderBattle({ setup: withHands([janken('a', 'rock', 1)], cpu) });
    act(() => sendCardDev('add-finisher'));
    // 足したカードに カーソル
    expect(handItems()).toHaveLength(2);
    expect(info()).toContain('どんな 手にも 勝って');
    press('Enter');
    press('Enter');
    expect(screen.getByText('ひっさつわざ！')).toBeInTheDocument();
    wait(SPECIAL_READY_MS + SPECIAL_INPUT_MS + CARD_FINISHER_ATTACK_MS);
    expect(hpOf(1)).toMatch(/^HP 0 \//);
  });

  it('開発者メニュー:HP を変えられる。自分のターン以外では効かない', () => {
    renderBattle({ keepCpuTurn: true, setup: withHands([janken('a', 'rock', 1)], cpu) });
    act(() => sendCardDev('player-pinch'));
    expect(hpOf(0)).toBe('HP 100 / 100');
    wait(CARD_CPU_TURN_MS);
    act(() => sendCardDev('player-pinch'));
    expect(hpOf(0)).toBe('HP 30 / 100');
    act(() => sendCardDev('add-heal'));
    act(() => sendCardDev('add-seal'));
    expect(handItems()).toHaveLength(3);
  });
});

describe('カードバトル:場の色分け・案内の1行', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('場は 自分(緑)と 相手(ピンク)に わかれ、それぞれ札がある', () => {
    renderBattle({ setup: withHands([janken('a', 'rock', 1)], [janken('x', 'rock', 1), janken('y', 'paper', 1)]) });
    expect(document.querySelector('.cb-field__side--player .cb-field__who')?.textContent).toBe('あなた');
    expect(document.querySelector('.cb-field__side--cpu .cb-field__who')?.textContent).toBe('あいて');
    expect(document.querySelector('.cb-field__slot--cpu')?.querySelector('[aria-label="ふせたカード"]')).not.toBeNull();
  });

  it('案内の1行:相手のターン → 自分のターン → じゃんけん、使えないスキル', () => {
    renderBattle({ keepCpuTurn: true, setup: withHands([seal, janken('a', 'rock', 1)], [janken('x', 'rock', 1), janken('y', 'rock', 2)]) });
    expect(guide()).toBe('あいての ばん… まってね');
    wait(CARD_CPU_TURN_MS);
    expect(guide()).toBe(GUIDE_PICK);
    press('ArrowLeft');
    expect(guide()).toBe('この カードは いま つかえないよ');
    press('ArrowRight');
    press('Enter');
    press('Enter');
    expect(guide()).toBe('しょうぶ！');
  });
});

describe('カードバトル:パック選び・開封', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  // ゴッドパックは 下の「ゴッドパック」で見る(ここでは 出さない)
  const config = { ...oneRound(), godPackRate: 0 };
  // めくり終わるまで(あける → 広がる → 5枚めくる)
  const TO_READY = CARD_PACK_OPEN_MS + CARD_PACK_SPREAD_MS + CARD_PACK_FLIP_MS * config.packSize;
  // 中身は ランダムなので、★3 が入ると めくりが のびる(いちばん長いのは 全部 ★3)
  const TO_READY_MAX = TO_READY + CARD_PACK_RARE_EXTRA_MS * config.packSize;
  const packs = () => screen.getAllByTestId(/^pack-[0-9]$/);
  const chosenPack = () => packs().findIndex((pack) => pack.getAttribute('aria-current') === 'true');
  const packGuide = () => screen.queryByTestId('pack-guide')?.textContent ?? '';

  function renderPack(setup?: (state: BattleState) => BattleState) {
    const playSound = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={config}
        playSound={playSound}
        random={seededRandom(1)}
        setup={setup}
        packIntro
      />,
    );
    // はじめは エンカウント → パック選び
    wait(CARD_ENCOUNTER_MS);
    return { playSound };
  }

  it('はじめは パックが5つ(上3・下2)。上の段の まんなかから ←→ で 1つずつ えらび(端で止まる)、手札は まだ ない', () => {
    renderPack();
    expect(packs()).toHaveLength(5);
    expect(chosenPack()).toBe(1);
    expect(packGuide()).toBe('◀ ▶ で えらんで ● で あける！');
    expect(screen.queryByTestId(/^hand-item-/)).not.toBeInTheDocument();
    press('ArrowLeft');
    press('ArrowLeft');
    expect(chosenPack()).toBe(0);
    for (let i = 0; i < 5; i++) press('ArrowRight');
    expect(chosenPack()).toBe(4);
  });

  it('決定で開ける → 破れる音 → 5枚を 左から1枚ずつ めくる(音程が上がる)→ 決定で バトル スタート', () => {
    const hand = [heal, janken('a', 'rock', 3), janken('b', 'paper', 1), janken('c', 'paper', 1), janken('d', 'scissors', 2)];
    const { playSound } = renderPack((state) => ({ ...state, player: { ...state.player, hand } }));
    press('Enter');
    expect(screen.getByText('あけるよ…！')).toBeInTheDocument();
    wait(CARD_PACK_TEAR_MS - 90);
    expect(playSound).toHaveBeenCalledWith('pack-split');
    expect(playSound).not.toHaveBeenCalledWith('pack-tear');
    wait(90);
    expect(playSound).toHaveBeenCalledWith('pack-tear');
    wait(CARD_PACK_OPEN_MS - CARD_PACK_TEAR_MS + CARD_PACK_SPREAD_MS);
    expect(screen.getAllByTestId(/^pack-card-/)).toHaveLength(5);
    // 1枚め:表に。レア(回復)なので 高い音も
    expect(within(screen.getByTestId('pack-card-0')).getByLabelText('回復')).toBeInTheDocument();
    expect(within(screen.getByTestId('pack-card-1')).getByLabelText('ふせたカード')).toBeInTheDocument();
    expect(playSound).toHaveBeenCalledWith('card-flip', { step: 0, rare: true });
    // ★3 は めくる前から レアの光(★3 だけ 赤金の いちばん強い光。回復は ふつうのレア)
    expect(screen.getByTestId('pack-card-1')).toHaveClass('cb-pack-card--rare');
    expect(screen.getByTestId('pack-card-1')).toHaveClass('cb-pack-card--star3');
    expect(screen.getByTestId('pack-card-0')).not.toHaveClass('cb-pack-card--star3');
    // ★3 を めくると キラキラの音も
    expect(playSound).not.toHaveBeenCalledWith('rare-draw');
    wait(CARD_PACK_FLIP_MS);
    expect(playSound).toHaveBeenCalledWith('rare-draw');
    // ★3 のあとは 次の めくりが CARD_PACK_RARE_EXTRA_MS 遅れる
    wait(CARD_PACK_FLIP_MS);
    expect(playSound).not.toHaveBeenCalledWith('card-flip', { step: 2, rare: false });
    wait(CARD_PACK_RARE_EXTRA_MS);
    expect(playSound).toHaveBeenCalledWith('card-flip', { step: 2, rare: false });
    wait(CARD_PACK_FLIP_MS * 2);
    expect(playSound).toHaveBeenCalledWith('card-flip', { step: 4, rare: false });
    // めくり終わって 少しすると「● で バトル スタート!」
    wait(CARD_PACK_FLIP_MS);
    expect(packGuide()).toBe('● で バトル スタート！');
    // 合体できるペア(パー★1 × 2)に ✨
    expect(screen.getAllByLabelText('がったい できる')).toHaveLength(2);
    press('Enter');
    expect(screen.queryByTestId('pack-guide')).not.toBeInTheDocument();
    // 相手のターン → パー★1 の ペアが 自動で 合体 → 自分のターン。手札は パックの5枚が 4枚(パー★2)に
    wait(CARD_CPU_TURN_MS);
    expect(screen.getByText('パー ★2 に なった')).toBeInTheDocument();
    wait(CARD_MERGE_MS);
    expect(screen.getAllByTestId(/^hand-item-/)).toHaveLength(4);
    expect(guide()).not.toBe('');
  });

  it('自動開封の直前に決定しても、抽選と5枚の開封は1回だけ', () => {
    const setup = vi.fn((state: BattleState) => state);
    const { playSound } = renderPack(setup);
    wait(config.packAutoOpenMs - 1);
    press('Enter');
    expect(setup).toHaveBeenCalledTimes(1);
    wait(1);
    press('Enter');
    wait(TO_READY_MAX);
    expect(setup).toHaveBeenCalledTimes(1);
    expect(playSound.mock.calls.filter(([sound]) => sound === 'card-flip')).toHaveLength(config.packSize);
    expect(packGuide()).toBe('● で バトル スタート！');
  });

  it('えらばずに 待つと 自動で開き、めくり終わって 待つと 自動で バトルへ', () => {
    renderPack();
    press('ArrowRight');
    wait(config.packAutoOpenMs);
    expect(screen.getByText('あけるよ…！')).toBeInTheDocument();
    wait(TO_READY_MAX);
    expect(packGuide()).toBe('● で バトル スタート！');
    wait(CARD_PACK_READY_AUTO_MS);
    expect(screen.queryByTestId('pack-guide')).not.toBeInTheDocument();
    expect(screen.queryAllByTestId(/^pack-[0-9]$/)).toHaveLength(0);
  });

  it('あけている・めくっている あいだは ボタンを受けない。「もういちど」は パック選びから', () => {
    renderPack((state) => ({ ...state, cpu: { ...state.cpu, hp: 1 } }));
    press('Enter');
    press('Enter');
    press('ArrowLeft');
    wait(CARD_PACK_OPEN_MS);
    expect(packGuide()).toBe('');
    wait(TO_READY - CARD_PACK_OPEN_MS);
    press('Enter');
    wait(CARD_CPU_TURN_MS);
    // 相手の HP 1:どのカードでも 勝てば終わり。決定2回で出して、勝つまで くりかえす
    for (let turn = 0; turn < 8 && !endTitle(); turn += 1) {
      press('Enter');
      press('Enter');
      wait(TURN_MS);
    }
    expect(endTitle()).not.toBeNull();
    nextFromEnd();
    // もういちど も エンカウント → パック選び
    expect(screen.getByTestId('encounter')).toBeInTheDocument();
    wait(CARD_ENCOUNTER_MS);
    expect(packs()).toHaveLength(5);
  });
});

describe('カードバトル:エンカウント', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const config = { ...oneRound(), godPackRate: 0 };
  const TO_READY = CARD_PACK_OPEN_MS + CARD_PACK_SPREAD_MS + CARD_PACK_FLIP_MS * config.packSize;
  const TO_READY_MAX = TO_READY + CARD_PACK_RARE_EXTRA_MS * config.packSize;
  const copy = () => screen.queryByTestId('encounter-copy')?.textContent ?? '';

  function renderBattle(props: { packIntro?: boolean; encounter?: boolean; round?: number; config?: BattleConfig; onBattleBgm?: (song: string) => void } = {}) {
    const playSound = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={config}
        playSound={playSound}
        random={seededRandom(1)}
        {...props}
      />,
    );
    return { playSound };
  }

  it('ラウンドのはじめ:光る → あらわれた! → いけっ! → VS → パック選び → バトル スタートで 相手のターン(手札は そのあと)', () => {
    const { playSound } = renderBattle({ packIntro: true });
    expect(screen.getByTestId('encounter')).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^pack-[0-9]$/)).toHaveLength(0);
    expect(playSound).toHaveBeenCalledWith('start');
    expect(screen.queryByTestId(/^hand-item-/)).not.toBeInTheDocument();
    expect(copy()).toBe('');
    wait(CARD_ENCOUNTER_CPU_MS);
    expect(copy()).toBe('あいての ドライオン が あらわれた！');
    expect(playSound).not.toHaveBeenCalledWith('summon');
    const options = expect.objectContaining({ signal: expect.any(AbortSignal) });
    wait(150);
    expect(playSound).toHaveBeenCalledWith('enemy-drop', options);
    wait(229);
    expect(playSound).not.toHaveBeenCalledWith('enemy-land', options);
    wait(1);
    expect(playSound).toHaveBeenCalledWith('enemy-land', options);
    wait(480);
    expect(playSound).toHaveBeenCalledWith('enemy-name', options);
    wait(CARD_ENCOUNTER_PLAYER_MS - CARD_ENCOUNTER_CPU_MS - 860);
    expect(copy()).toBe('いけっ！ ゴリザミ！');
    wait(CARD_ENCOUNTER_VS_MS - CARD_ENCOUNTER_PLAYER_MS);
    expect(copy()).toBe('バトル スタート！');
    wait(CARD_ENCOUNTER_MS - CARD_ENCOUNTER_VS_MS);
    expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
    // エンカウントのあとに パック選び
    expect(screen.getAllByTestId(/^pack-[0-9]$/)).toHaveLength(5);
    expect(screen.queryByTestId(/^hand-item-/)).not.toBeInTheDocument();
    press('Enter');
    wait(TO_READY_MAX);
    press('Enter');
    expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
    expect(document.querySelector('.cb-screen--cpu-turn')).not.toBeNull();
    wait(CARD_CPU_TURN_MS);
    expect(screen.getAllByTestId(/^hand-item-/).length).toBeGreaterThanOrEqual(5);
  });

  it.each(['Enter', 'ArrowLeft', 'ArrowRight'] as const)('%s で 飛ばすと すぐ 相手のターン(残りの予約で 二重に進まない)', (key) => {
    renderBattle({ encounter: true });
    wait(CARD_ENCOUNTER_CPU_MS);
    press(key);
    expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
    expect(document.querySelector('.cb-screen--cpu-turn')).not.toBeNull();
    wait(CARD_CPU_TURN_MS);
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
    // エンカウントの残りの時間が過ぎても 自分のターンのまま
    wait(CARD_ENCOUNTER_MS);
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
  });

  it('パック選びのある エンカウントを 飛ばすと すぐ パック選び(残りの予約で 二重に進まない)', () => {
    renderBattle({ packIntro: true });
    wait(CARD_ENCOUNTER_CPU_MS);
    press('Enter');
    expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^pack-[0-9]$/)).toHaveLength(5);
    // 飛ばした ● で パックは 開かない
    expect(screen.queryByText('あけるよ…！')).not.toBeInTheDocument();
    wait(CARD_ENCOUNTER_MS);
    expect(screen.queryByText('あけるよ…！')).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^pack-[0-9]$/)).toHaveLength(5);
  });

  it('1体目の着地で飛ばすと太鼓が止まり、名前の音も鳴らない', () => {
    const { playSound } = renderBattle({ encounter: true, round: 1 });
    wait(CARD_ENCOUNTER_CPU_MS + 380);
    const signal = playSound.mock.calls.find(([kind]) => kind === 'enemy-land')?.[1].signal;
    expect(signal?.aborted).toBe(false);
    press('Enter');
    expect(signal.aborted).toBe(true);
    wait(600);
    expect(playSound).not.toHaveBeenCalledWith('enemy-name', expect.anything());
  });

  it('1たいめは 通常戦の エンカウント(あいての ○○)・曲は 戦闘の曲のまま', () => {
    const onBattleBgm = vi.fn();
    renderBattle({ encounter: true, round: 1, config: { ...DEFAULT_BATTLE_CONFIG, godPackRate: 0 }, onBattleBgm });
    expect(onBattleBgm).toHaveBeenLastCalledWith('battle');
    expect(document.querySelector('.cb-encounter')).not.toBeNull();
    wait(CARD_ENCOUNTER_CPU_MS);
    expect(copy()).toBe('あいての ドライオン が あらわれた！');
  });

  // ボスの登場(2026年12月13日):最後のラウンドだけ。警告 → ボスごとの登場 → 名前 → さいしゅう けっせん → パック選び
  describe('ボスの登場', () => {
    const bossConfig = { ...DEFAULT_BATTLE_CONFIG, godPackRate: 0 };
    function renderBoss(cpuId: string, props: { packIntro?: boolean } = {}) {
      const playSound = vi.fn();
      const onBattleBgm = vi.fn();
      render(
        <CardBattle
          player={monster('p', 'ゴリザミ', 2000)}
          cpu={{ ...monster(cpuId, 'ドライオン', 1000), id: cpuId }}
          config={bossConfig}
          playSound={playSound}
          random={seededRandom(1)}
          round={2}
          encounter={!props.packIntro}
          packIntro={props.packIntro}
          onBattleBgm={onBattleBgm}
        />,
      );
      return { playSound, onBattleBgm };
    }

    it('ボス戦の曲:警告のあいだは 止めて、着地から ボスの曲(2026年12月14日)', () => {
      const { onBattleBgm } = renderBoss('MON-0007', { packIntro: true });
      const times = bossIntroTimes('lion').ms;
      expect(onBattleBgm).toHaveBeenLastCalledWith('silent');
      expect(onBattleBgm).not.toHaveBeenCalledWith('battle');
      wait(times.land - 1);
      expect(onBattleBgm).toHaveBeenLastCalledWith('silent');
      wait(1);
      expect(onBattleBgm).toHaveBeenLastCalledWith('boss');
    });

    it('ボス戦の曲:登場を 飛ばしたら すぐ ボスの曲', () => {
      const { onBattleBgm } = renderBoss('MON-0009', { packIntro: true });
      press('Enter');
      expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
      expect(onBattleBgm).toHaveBeenLastCalledWith('boss');
    });

    it.each([
      ['MON-0007', 'lion'],
      ['MON-0008', 'dolphin'],
      ['MON-0009', 'trex'],
      ['MON-0021', 'wolf'],
      ['MON-0022', 'bee'],
      ['MON-0013', 'common'],
      ['ほかの ボス', 'common'],
    ] as const)('ボスの id %s → 登場のしかた %s', (id, style) => {
      renderBoss(id);
      expect(document.querySelector('.cb-encounter')).toBeNull();
      expect(screen.getByTestId('encounter').getAttribute('data-boss-style')).toBe(style);
      expect(bossIntroStyle({ id })).toBe(style);
    });

    it('警告 → あらわれた(着地)→ いけっ! → ボスに いどもう! → パック選び(段の時刻は bossIntro.ts)', () => {
      const { playSound } = renderBoss('MON-0007', { packIntro: true });
      const times = bossIntroTimes('lion').ms;
      expect(copy()).toBe('ボスが くるぞ！！');
      // ブロロオンは エンジンの 音と 重ねないよう 短い 警報(2026年12月16日)
      expect(playSound).toHaveBeenCalledWith('boss-alarm-short', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      expect(playSound).not.toHaveBeenCalledWith('start');
      // 着地の 衝撃音は いちばん大きい所が 着地に 重なるよう 先に 鳴らす
      wait(times.land - BOSS_IMPACT_LEAD_MS - 1);
      expect(playSound).not.toHaveBeenCalledWith('boss-impact', expect.anything());
      wait(1);
      expect(playSound).toHaveBeenCalledWith('boss-impact', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      wait(BOSS_IMPACT_LEAD_MS);
      expect(copy()).toBe('ボスの ドライオン が あらわれた！');
      expect(playSound).not.toHaveBeenCalledWith('summon');
      wait(times.player - times.land);
      expect(copy()).toBe('いけっ！ ゴリザミ！');
      wait(times.vs - times.player);
      expect(copy()).toBe('ボスに いどもう！');
      expect(playSound).toHaveBeenCalledWith('impact-big');
      // 通常戦の 長さでは まだ 終わらない
      expect(times.end).toBeGreaterThan(CARD_ENCOUNTER_MS);
      wait(times.end - times.vs - 1);
      expect(screen.getByTestId('encounter')).toBeInTheDocument();
      wait(1);
      expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
      expect(screen.getAllByTestId(/^pack-[0-9]$/)).toHaveLength(5);
    });

    it('ゆっくりめ:どのボスも 約8.5〜9.5秒(はじめの案より 間を のばした。ロウガライド・ビーグライド・ブロロオンは 下で 約10〜10.5秒)', () => {
      for (const style of ['dolphin', 'trex', 'common'] as const) {
        const { end } = bossIntroTimes(style).ms;
        expect(end).toBeGreaterThanOrEqual(8500);
        expect(end).toBeLessThanOrEqual(9500);
      }
    });

    // ロウガライド(2026年12月16日。design/boss-intro-wolf.md)
    // 2026年12月16日に「全体の テンポが 速い」と言われて 約9.15秒 → 約10.5秒(動き 1.5倍 + 間 0.6秒)
    it('ロウガライド:約10.5秒(着地は 共通より 1.3秒 おそい)。ほかの ボスの 長さは 変わらない', () => {
      const wolf = bossIntroTimes('wolf').ms.end;
      expect(wolf).toBeGreaterThanOrEqual(10450);
      expect(wolf).toBeLessThanOrEqual(10550);
      expect(bossIntroTimes('wolf').ms.land - bossIntroTimes('common').ms.land).toBe(1300);
      expect(bossIntroTimes('common').ms.end).toBe(8600);
      expect(bossIntroTimes('trex').ms.end).toBe(8850);
    });

    it('ロウガライド:警報は 短い版、影が 頭を上げる 時刻に 遠吠え。ほかの ボスは いまの 警報だけ', () => {
      const { playSound } = renderBoss('MON-0021', { packIntro: true });
      const howlAt = Math.round(bossIntroTimes('wolf').at(WOLF_HOWL_AT) * 1000);
      expect(playSound).toHaveBeenCalledWith('boss-alarm-short', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      expect(playSound).not.toHaveBeenCalledWith('boss-alarm', expect.anything());
      wait(howlAt - 1);
      expect(playSound).not.toHaveBeenCalledWith('boss-howl', expect.anything());
      wait(1);
      expect(playSound).toHaveBeenCalledWith('boss-howl', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      expect(document.querySelector('.wx-moon')).not.toBeNull();
      expect(document.querySelector('.wx-wolf')).not.toBeNull();
    });

    it('ほかの ボスでは 遠吠えも 夜空も 出ない', () => {
      const { playSound } = renderBoss('MON-0009', { packIntro: true });
      wait(bossIntroTimes('trex').ms.end);
      expect(playSound).not.toHaveBeenCalledWith('boss-howl', expect.anything());
      expect(playSound).not.toHaveBeenCalledWith('boss-alarm-short', expect.anything());
      expect(document.querySelector('.wx-moon')).toBeNull();
    });

    it('ロウガライド:飛ばすと 夜空・月・影・煙が 残らず、警報と 遠吠えも 止まる', () => {
      const { playSound } = renderBoss('MON-0021', { packIntro: true });
      wait(Math.round(bossIntroTimes('wolf').at(WOLF_HOWL_AT) * 1000) + 100);
      const signals = playSound.mock.calls
        .filter(([sound]) => sound === 'boss-alarm-short' || sound === 'boss-howl')
        .map(([, options]) => (options as { signal: AbortSignal }).signal);
      expect(signals).toHaveLength(2);
      expect(signals.some((signal) => signal.aborted)).toBe(false);
      press('Enter');
      expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
      expect(document.querySelector('.wx-sky, .wx-moon, .wx-wolf, .wx-puff, .wx-cloud')).toBeNull();
      expect(signals.every((signal) => signal.aborted)).toBe(true);
      // 残りの予約で 遠吠えを 鳴らし直さない
      const howls = playSound.mock.calls.filter(([sound]) => sound === 'boss-howl').length;
      wait(bossIntroTimes('wolf').ms.end);
      expect(playSound.mock.calls.filter(([sound]) => sound === 'boss-howl')).toHaveLength(howls);
    });

    // ビーグライド(2026年12月16日。design/boss-intro-bee.md「ジェット とっかん」)
    it('ビーグライド:約10秒(ピタッの 間を 0.3秒 足す)。ほかの ボスの 長さは 変わらない', () => {
      const bee = bossIntroTimes('bee').ms.end;
      expect(bee).toBeGreaterThanOrEqual(9950);
      expect(bee).toBeLessThanOrEqual(10150);
      expect(bossIntroTimes('common').ms.end).toBe(8600);
      expect(bossIntroTimes('wolf').ms.end).toBe(10500);
    });

    it('ビーグライド:警報は 短い版、点が 出る 時刻に ジェット 1回・ピタッで 羽音 1回', () => {
      const { playSound } = renderBoss('MON-0022', { packIntro: true });
      const intro = bossIntroTimes('bee');
      const jetAt = Math.round(intro.at(BEE_JET_AT) * 1000);
      const buzzAt = Math.round(intro.at(BEE_HOVER_AT) * 1000);
      const count = (name: string) => playSound.mock.calls.filter(([sound]) => sound === name).length;
      expect(playSound).toHaveBeenCalledWith('boss-alarm-short', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      expect(playSound).not.toHaveBeenCalledWith('boss-alarm', expect.anything());
      wait(jetAt - 1);
      expect(count('boss-jet')).toBe(0);
      wait(1);
      expect(playSound).toHaveBeenCalledWith('boss-jet', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      wait(buzzAt - jetAt - 1);
      expect(count('boss-buzz')).toBe(0);
      wait(1);
      expect(playSound).toHaveBeenCalledWith('boss-buzz', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      expect(document.querySelector('.bz-sky')).not.toBeNull();
      expect(document.querySelectorAll('.bz-side')).toHaveLength(2);
      expect(document.querySelector('.bz-front')).not.toBeNull();
      wait(intro.ms.end - buzzAt - 1);
      expect(count('boss-jet')).toBe(1);
      expect(count('boss-buzz')).toBe(1);
      expect(count('boss-howl')).toBe(0);
    });

    it('ほかの ボスでは ジェットも 羽音も 青空も 出ない', () => {
      const { playSound } = renderBoss('MON-0007', { packIntro: true });
      wait(bossIntroTimes('lion').ms.end);
      expect(playSound).not.toHaveBeenCalledWith('boss-jet', expect.anything());
      expect(playSound).not.toHaveBeenCalledWith('boss-buzz', expect.anything());
      expect(document.querySelector('.bz-sky')).toBeNull();
    });

    it('ビーグライド:飛ばすと 青空・影・飛行機雲・花びらが 残らず、警報と ジェットも 止まり、羽音は 鳴らない', () => {
      const { playSound } = renderBoss('MON-0022', { packIntro: true });
      wait(Math.round(bossIntroTimes('bee').at(BEE_JET_AT) * 1000) + 100);
      const signals = playSound.mock.calls
        .filter(([sound]) => sound === 'boss-alarm-short' || sound === 'boss-jet')
        .map(([, options]) => (options as { signal: AbortSignal }).signal);
      expect(signals).toHaveLength(2);
      expect(signals.some((signal) => signal.aborted)).toBe(false);
      press('Enter');
      expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
      expect(document.querySelector('.bz-sky, .bz-side, .bz-front, .bz-trail, .bz-petal, .bz-leaf, .bz-line')).toBeNull();
      expect(signals.every((signal) => signal.aborted)).toBe(true);
      wait(bossIntroTimes('bee').ms.end);
      expect(playSound).not.toHaveBeenCalledWith('boss-buzz', expect.anything());
    });

    // ブロロオン(2026年12月16日に 作り直した。design/boss-intro-lion.md「エンジン ぜんかい」)
    it('ブロロオン:約10.5秒(着地は 急ブレーキが 止まる 所)。ほかの ボスの 長さは 変わらない', () => {
      expect(bossIntroTimes('lion').ms.end).toBe(10500);
      expect(bossIntroTimes('lion').ms.land).toBe(Math.round(bossIntroTimes('lion').at(4.1) * 1000));
      expect(bossIntroTimes('common').ms.end).toBe(8600);
      expect(bossIntroTimes('bee').ms.end).toBe(10050);
      expect(bossIntroTimes('wolf').ms.end).toBe(10500);
    });

    it('ブロロオン:エンジン → 空ぶかし → 咆哮 → 通過 → 急ブレーキ を 決めた 時刻に 1回ずつ', () => {
      const { playSound } = renderBoss('MON-0007', { packIntro: true });
      const intro = bossIntroTimes('lion');
      const count = (name: string) => playSound.mock.calls.filter(([sound]) => sound === name).length;
      const order: [string, number][] = [
        ['boss-engine', LION_ENGINE_AT], ['boss-rev', LION_REV_SOUND_AT], ['boss-roar', LION_ROAR_AT], ['boss-pass', LION_LAUNCH_AT], ['boss-brake', LION_DRIFT_AT],
      ];
      let now = 0;
      for (const [sound, t] of order) {
        const due = Math.round(intro.at(t) * 1000);
        wait(due - 1 - now);
        expect(count(sound)).toBe(0);
        wait(1);
        expect(playSound).toHaveBeenCalledWith(sound, expect.objectContaining({ signal: expect.any(AbortSignal) }));
        now = due;
      }
      expect(document.querySelectorAll('.lx-eye')).toHaveLength(2);
      wait(intro.ms.end - now - 1);
      for (const [sound] of order) expect(count(sound)).toBe(1);
      expect(count('boss-jet')).toBe(0);
    });

    it('ブロロオン:飛ばすと 地面・ライト・煙・タイヤの 跡が 残らず、音も 止まり、残りの 音は 鳴らない', () => {
      const { playSound } = renderBoss('MON-0007', { packIntro: true });
      wait(Math.round(bossIntroTimes('lion').at(LION_ENGINE_AT) * 1000) + 100);
      const signals = playSound.mock.calls
        .filter(([sound]) => sound === 'boss-alarm-short' || sound === 'boss-engine')
        .map(([, options]) => (options as { signal: AbortSignal }).signal);
      expect(signals).toHaveLength(2);
      press('Enter');
      expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
      expect(document.querySelector('.lx-ground, .lx-skids, .lx-eye, .lx-red, .lx-smoke, .lx-flame, .lx-speed')).toBeNull();
      expect(signals.every((signal) => signal.aborted)).toBe(true);
      wait(bossIntroTimes('lion').ms.end);
      for (const sound of ['boss-rev', 'boss-roar', 'boss-pass', 'boss-brake']) expect(playSound).not.toHaveBeenCalledWith(sound, expect.anything());
    });

    it.each(['Enter', 'ArrowLeft', 'ArrowRight'] as const)('%s で 飛ばすと すぐ パック選び(残りの予約で 二重に進まない・部品も 残らない)', (key) => {
      renderBoss('MON-0009', { packIntro: true });
      wait(bossIntroTimes('trex').ms.land);
      press(key);
      expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
      expect(document.querySelector('.bx')).toBeNull();
      expect(screen.getAllByTestId(/^pack-[0-9]$/)).toHaveLength(5);
      wait(bossIntroTimes('trex').ms.end);
      expect(screen.queryByText('あけるよ…！')).not.toBeInTheDocument();
      expect(screen.getAllByTestId(/^pack-[0-9]$/)).toHaveLength(5);
    });

    it('1ラウンドだけの 試合は ボスと呼ばない(通常戦の エンカウント)', () => {
      render(
        <CardBattle
          player={monster('p', 'ゴリザミ', 2000)}
          cpu={{ ...monster('c', 'ドライオン', 1000), id: 'MON-0007' }}
          config={config}
          playSound={vi.fn()}
          random={seededRandom(1)}
          encounter
        />,
      );
      expect(document.querySelector('.cb-encounter')).not.toBeNull();
      expect(document.querySelector('.bx')).toBeNull();
    });
  });

  it('パック選びも エンカウントも ないときは これまでどおり すぐ 相手のターン', () => {
    renderBattle();
    expect(screen.queryByTestId('encounter')).not.toBeInTheDocument();
    expect(document.querySelector('.cb-screen--cpu-turn')).not.toBeNull();
  });
});

describe('カードバトル:ゴッドパック(仮)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const base = oneRound();
  const TO_READY = CARD_PACK_OPEN_MS + CARD_PACK_SPREAD_MS + CARD_PACK_FLIP_MS * base.packSize;
  const packs = () => screen.getAllByTestId(/^pack-[0-9]$/);
  const godPacks = () => packs().filter((pack) => pack.classList.contains('cb-pack--god'));
  const shownCards = () => screen.getAllByTestId(/^pack-card-/).map((card) => card.querySelector('.cb-card')?.getAttribute('aria-label'));
  const GOD_LABELS = ['回復', 'ふうじて', 'グー ★3', 'チョキ ★3', 'パー ★3'];

  function renderGod(options: { godPack?: 'rainbow' | 'gold'; godPackRate?: number } = {}) {
    const playSound = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={{ ...base, godPackRate: options.godPackRate ?? 0 }}
        playSound={playSound}
        random={seededRandom(1)}
        packIntro
        godPack={options.godPack}
      />,
    );
    wait(CARD_ENCOUNTER_MS);
    return { playSound };
  }

  const godIndex = () => packs().findIndex((pack) => pack.classList.contains('cb-pack--god'));
  // カーソルを index のパックへ(左はしへ寄せてから 右へ)
  const goTo = (index: number) => {
    for (let i = 0; i < base.packChoices; i++) press('ArrowLeft');
    for (let i = 0; i < index; i++) press('ArrowRight');
  };

  it('開発者メニューの ゴッドパック:どこかに 虹のパックが1つ。それを開けると 決まった5枚', () => {
    const { playSound } = renderGod({ godPack: 'rainbow' });
    expect(godPacks()).toHaveLength(1);
    const god = godIndex();
    expect(packs()[god]).toHaveClass('cb-pack--god-rainbow');
    expect(within(packs()[god]).getByText('ゴッドパック')).toBeInTheDocument();
    goTo(god);
    expect(packs()[god]).toHaveClass('cb-pack--selected');
    press('Enter');
    expect(screen.getByText('ゴッドパック だ！！')).toBeInTheDocument();
    wait(CARD_PACK_TEAR_MS);
    expect(playSound).toHaveBeenCalledWith('summon');
    wait(TO_READY - CARD_PACK_TEAR_MS);
    expect(shownCards()).toEqual(GOD_LABELS);
  });

  it('金の外装も えらべる', () => {
    renderGod({ godPack: 'gold' });
    expect(packs()[godIndex()]).toHaveClass('cb-pack--god-gold');
  });

  it('ゴッドパックではない パックを えらぶと ふつうの中身', () => {
    renderGod({ godPack: 'rainbow' });
    goTo(godIndex() === 0 ? 1 : 0);
    press('Enter');
    expect(screen.getByText('あけるよ…！')).toBeInTheDocument();
    wait(TO_READY);
    expect(shownCards()).not.toEqual(GOD_LABELS);
  });

  it('開発者メニューの ゴッドパックも 位置は ランダム(乱数で 変わる)', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      render(
        <CardBattle
          player={monster('p', 'ゴリザミ', 2000)}
          cpu={monster('c', 'ドライオン', 1000)}
          config={{ ...base, godPackRate: 0 }}
          playSound={vi.fn()}
          random={seededRandom(seed)}
          packIntro
          godPack="rainbow"
        />,
      );
      wait(CARD_ENCOUNTER_MS);
      seen.add(godIndex());
      cleanup();
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('確率 0 なら出ない・1 なら かならず1つ', () => {
    renderGod({ godPackRate: 0 });
    expect(godPacks()).toHaveLength(0);
    cleanup();
    renderGod({ godPackRate: 1 });
    expect(godPacks()).toHaveLength(1);
  });
});

describe('攻撃の型(2026年12月12日。design/attack-style.md)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });
  const renderStyled = (kind: 'attack-win' | 'attack-lose', playerStyle?: Monster['attack_style'], cpuStyle?: Monster['attack_style'], cpuAttribute = '火', star: 1 | 2 | 3 = 2, playerAttribute = '風') =>
    render(
      <CardBattle
        player={{ ...monster('p', 'ゴリザミ', 2000), attribute: playerAttribute, attack_style: playerStyle }}
        cpu={{ ...monster('c', 'ドライオン', 1000), attribute: cpuAttribute, attack_style: cpuStyle }}
        config={oneRound()}
        playSound={vi.fn()}
        random={seededRandom(1)}
        demo={kind}
        setup={demoSetup(kind, star)}
      />,
    );

  it('型があれば 飛ばさず 型の長さで 命中する(きゅうこうか:攻撃のあいだ 相手の足もとに影)', () => {
    renderStyled('attack-win', 'dive');
    wait(CARD_DEV_DEMO_LEAD_MS);
    const panel = document.querySelector('.monster-panel--player')!;
    expect(panel.className).toContain('monster-panel--attacking');
    expect(panel.className).toContain('monster-panel--style-dive');
    expect(document.querySelector('.projectile')).toBeNull();
    expect(document.querySelector('.style-strike--dive.style-strike--wind.style-strike--at-cpu .ss-shadow')).not.toBeNull();
    expect(document.querySelector('.style-strike--dive.style-strike--wind .ss-fall')).not.toBeNull();
    // 型の長さ(命中まで)は CARD_ATTACK_MS より長い:その時刻には まだ 当たっていない
    wait(CARD_ATTACK_MS);
    expect(screen.queryByLabelText(/^[0-9]+ダメージ$/)).toBeNull();
    wait(CARD_ATTACK_STYLE_MS.dive - CARD_ATTACK_MS);
    expect(screen.getByLabelText(/^[0-9]+ダメージ$/)).toBeInTheDocument();
    // 命中:型の形が 当たったカードに重なり、攻撃した側は もとの位置へ もどる
    expect(document.querySelector('.style-strike--dive.style-strike--hit .ss-land')).not.toBeNull();
    expect(document.querySelector('.impact-effect--cpu')).not.toBeNull();
    expect(document.querySelector('.monster-panel--player')!.className).toContain('monster-panel--recovering');
  });

  it('相手の型は 相手が攻撃したときに使う(自分の型ではない)', () => {
    renderStyled('attack-lose', 'dive', 'bite');
    wait(CARD_DEV_DEMO_LEAD_MS);
    expect(document.querySelector('.monster-panel--cpu')!.className).toContain('monster-panel--style-bite');
    expect(document.querySelector('.monster-panel--player')!.className).not.toContain('monster-panel--style-');
    wait(attackDurationMs('bite', false, 2));
    expect(document.querySelector('.style-strike--bite.style-strike--at-player .ss-fang--top')).not.toBeNull();
  });

  it('型がなければ これまでの突進と飛び道具', () => {
    renderStyled('attack-win');
    wait(CARD_DEV_DEMO_LEAD_MS);
    expect(document.querySelector('.monster-panel--player')!.className).not.toContain('monster-panel--style-');
    expect(document.querySelector('.projectile--from-player')).not.toBeNull();
    expect(document.querySelector('.style-strike')).toBeNull();
    wait(CARD_ATTACK_MS);
    expect(screen.getByLabelText(/^[0-9]+ダメージ$/)).toBeInTheDocument();
    expect(document.querySelector('.monster-panel--recovering')).toBeNull();
  });

  it('開発者メニューの 見くらべ:型を決める / なし', () => {
    window.localStorage.setItem('monjan-attack-style', 'slash');
    renderStyled('attack-win', 'dive');
    wait(CARD_DEV_DEMO_LEAD_MS);
    expect(document.querySelector('.monster-panel--player')!.className).toContain('monster-panel--style-slash');
    cleanup();
    window.localStorage.setItem('monjan-attack-style', 'none');
    renderStyled('attack-win', 'dive');
    wait(CARD_DEV_DEMO_LEAD_MS);
    expect(document.querySelector('.projectile--from-player')).not.toBeNull();
  });

  it.each(['slash', 'punch', 'bite', 'thrust'] as const)('%sは★ごとに350ms間隔で打撃を増やし、水の落下は一撃のまま', style => {
    for (const power of [1, 2, 3] as const) {
      const end = attackDurationMs(style, false, power);
      const beats = [...leadHits(style, power), 0].map(before => end - before);
      expect(beats).toEqual([800, 1150, 1500].slice(0, power));
      expect(leadHits('dive', power)).toEqual([]);
      expect(attackDurationMs('dive', false, power)).toBe(1250);
    }
  });

  for (const style of ['bite', 'thrust', 'sweep', 'headbutt', 'tackle'] as const) {
    for (const kind of ['attack-win', 'attack-lose'] as const) {
      it.each([1, 2, 3] as const)(style + ' ' + kind + ' ★%iの予備打撃と最後の命中', star => {
        // 画像の初回読み込みを調べるテストとは別のタイプを使う。
        vi.stubGlobal('Image', class {
          onload?: () => void;
          set src(_value: string) { this.onload?.(); }
        });
        try {
          renderStyled(kind, style, style, '草', star, '土');
        } finally {
          vi.unstubAllGlobals();
        }
        wait(CARD_DEV_DEMO_LEAD_MS);
        const target = kind === 'attack-win' ? 'cpu' : 'player';
        const combo = style === 'bite' || style === 'thrust';
        const selector = '.style-strike--at-' + target;
        expect(document.querySelectorAll(selector + ' .impact-a__tap')).toHaveLength(combo ? star - 1 : 0);
        wait(attackDurationMs(style, false, star) - 1);
        expect(screen.queryByLabelText(/^[0-9]+ダメージ$/)).toBeNull();
        wait(1);
        expect(document.querySelectorAll('.impact-a__tap')).toHaveLength(0);
        const theme = kind === 'attack-win' ? 'earth' : 'nature';
        const fx = document.querySelector<HTMLElement>(selector + ' .impact-a__hit')?.parentElement;
        expect(fx?.style.getPropertyValue('--sheet')).toContain(style + '-' + theme + '.webp');
        expect(document.querySelector('.impact-a--field img')?.getAttribute('src')).toContain(theme + '-field.webp');
        expect(document.querySelectorAll('.ss-trail')).toHaveLength(!combo && star > 1 ? 1 : 0);
        expect(screen.getAllByLabelText(/^[0-9]+ダメージ$/)).toHaveLength(1);
      });
    }
  }

  it('雷のなぐり★2は予備の1発ではHPを減らさず、最終命中で素材Aの下段と背景に切り替える', () => {
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      set src(_value: string) { this.onload?.(); }
    });
    try {
      renderStyled('attack-lose', undefined, 'punch', '雷');
      wait(CARD_DEV_DEMO_LEAD_MS);
      expect(document.querySelectorAll('.style-strike--at-player .impact-a__tap')).toHaveLength(1);
      expect(document.querySelector<HTMLElement>('.impact-a__tap')!.style.animationDelay).toBe('705ms');
      expect(document.querySelector<HTMLElement>('.impact-a__wind')!.style.animationDelay).toBe('990ms');
      wait(1149);
      expect(screen.queryByLabelText(/^[0-9]+ダメージ$/)).toBeNull();
      wait(1);
      expect(screen.getAllByLabelText(/^[0-9]+ダメージ$/)).toHaveLength(1);
      expect(document.querySelector('.impact-a__hit')).not.toBeNull();
      expect(document.querySelector('.impact-a--field img')).toHaveAttribute('src', expect.stringMatching(/thunder-field\.webp$/));
      expect(document.querySelector('.impact-a__tap')).toBeNull();
      expect(document.querySelector('.impact-effect')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('4コマが未読なら従来の型の絵、開発者メニューで絵を消したらCSSを使う', () => {
    // jsdom の Image は 読みこまないので、src を入れたら すぐ 読めたことにする
    const requested: string[] = [];
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      set src(value: string) {
        requested.push(value);
        if (!value.includes('/impact-a/')) this.onload?.();
      }
    });
    try {
      renderStyled('attack-win', 'thrust', 'tackle');
      // 自分(風)と 相手(火)の型の絵だけを読む
      expect(requested.some((url) => url.endsWith('/assets/fx/style/thrust-wind.webp'))).toBe(true);
      expect(requested.some((url) => url.endsWith('/assets/fx/style/tackle-fire.webp'))).toBe(true);
      expect(requested.some(url => url.endsWith('/impact-a/thrust-wind.webp'))).toBe(true);
      expect(requested.some(url => url.endsWith('/impact-a/tackle-fire.webp'))).toBe(true);
      expect(requested.every(url => /(?:wind|fire)(?:-field)?\.webp$/.test(url))).toBe(true);
      wait(CARD_DEV_DEMO_LEAD_MS + attackDurationMs('thrust', false, 2));
      const strike = document.querySelector('.style-strike--thrust.style-strike--hit')!;
      expect(strike.className).toContain('style-strike--art');
      expect(strike.querySelector('img.ss-art--thrust')!.getAttribute('src')).toMatch(/thrust-wind\.webp$/);
      expect(strike.querySelector('.ss-spear')).toBeNull();
      cleanup();
      // 開発者メニューの「AI の絵 なし」では 仮の CSS の形
      window.localStorage.setItem('monjan-fx-art', 'off');
      renderStyled('attack-win', 'thrust');
      wait(CARD_DEV_DEMO_LEAD_MS + attackDurationMs('thrust', false, 2));
      expect(document.querySelector('.style-strike--thrust .ss-spear')).not.toBeNull();
      expect(document.querySelector('.ss-art')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('開発者メニュー:攻撃のタイプを見る', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    ['attack-win', 'player', '風'],
    ['attack-lose', 'cpu', '火'],
  ] as const)('%s:じゃんけんを飛ばして すぐ攻撃 → 命中', (kind, attacker, attribute) => {
    const playSound = vi.fn();
    render(
      <CardBattle
        player={{ ...monster('p', 'ゴリザミ', 2000), attribute: '風' }}
        cpu={{ ...monster('c', 'ドライオン', 1000), attribute: '火' }}
        config={oneRound()}
        playSound={playSound}
        random={seededRandom(1)}
        demo={kind}
        setup={demoSetup(kind)}
      />,
    );
    wait(CARD_DEV_DEMO_LEAD_MS);
    // 見せ場(じゃん・けん・ぽん)は出ず、そのまま 攻撃
    expect(document.querySelector('.cb-clash')).toBeNull();
    expect(playSound).not.toHaveBeenCalledWith('janken-voice');
    expect(document.querySelector(`.monster-panel--${attacker}`)!.className).toContain('monster-panel--attacking');
    expect(playSound).toHaveBeenCalledWith('attack', { attribute });
    wait(CARD_ATTACK_MS);
    expect(screen.getByLabelText(/^[0-9]+ダメージ$/)).toBeInTheDocument();
  });
});

describe('★3 を引いたときの演出(2026年12月11日)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const rock3: JankenCard = janken('r3', 'rock', 3);
  const rock1: JankenCard = janken('r1', 'rock', 1);

  it('★3 があると 見せる時間が CARD_RARE_DRAW_EXTRA_MS のび、パネルには 必殺技 → ★3 → 1枚目 の順で出す', () => {
    expect(drawDuration([rock3]) - drawDuration([rock1])).toBe(CARD_RARE_DRAW_EXTRA_MS);
    expect(shownDrawCard([rock1, rock3])).toBe(rock3);
    const fin: Card = { id: 'f', kind: 'finisher' };
    expect(shownDrawCard([rock3, fin])).toBe(fin);
    expect(shownDrawCard([rock1])).toBe(rock1);
  });

  it('パックの めくりは ★3 のあとだけ 遅れる', () => {
    const cards = [rock1, rock3, rock1];
    expect(packFlipAt(cards, 1) - packFlipAt(cards, 0)).toBe(CARD_PACK_FLIP_MS);
    expect(packFlipAt(cards, 2) - packFlipAt(cards, 1)).toBe(CARD_PACK_FLIP_MS + CARD_PACK_RARE_EXTRA_MS);
  });

  it.each([
    ['star3', 1],
    ['star3-many', 3],
  ] as const)('演出を見る %s:★3 を引くと せり上がる時刻に キラキラの音(1枚ごと)', (kind, count) => {
    const playSound = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={oneRound()}
        playSound={playSound}
        random={seededRandom(1)}
        demo={kind}
        setup={demoSetup(kind)}
      />,
    );
    wait(CARD_DEV_DEMO_LEAD_MS);
    expect(playSound).toHaveBeenCalledWith('shuffle');
    expect(playSound).not.toHaveBeenCalledWith('rare-draw');
    wait(CARD_RARE_DRAW_PEAK_MS);
    expect(playSound).toHaveBeenCalledWith('rare-draw');
    wait(Math.ceil(CARD_SKILL_DRAW_STAGGER_S * 1000) * (count - 1));
    expect(playSound.mock.calls.filter(([sound]) => sound === 'rare-draw')).toHaveLength(count);
    expect(handItems().filter((item) => item.querySelector('[aria-label="パー ★3"]'))).toHaveLength(count);
  });

  it('ターンのはじめの ドロー(補充)で ★3 が来ると「★3 を ひいたよ!」「★3 が きた!」・見せる時間が のびる', () => {
    const playSound = vi.fn();
    const cpu = [janken('x', 'rock', 1), janken('y', 'rock', 2), janken('z', 'scissors', 1)];
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={oneRound('boss')}
        playSound={playSound}
        // 必殺技・スキルは出ず、パーの ★3 を引く乱数
        random={() => 0.999}
        setup={withHands([janken('a', 'paper', 1)], cpu, (state) => ({ ...state, finisherUsed: true }))}
      />,
    );
    wait(CARD_CPU_TURN_MS);
    press('Enter');
    press('Enter');
    wait(TO_IMPACT + CARD_DAMAGE_MS);
    expect(guide()).toBe('★3 を ひいたよ！');
    expect(info()).toContain('★3 が きた！');
    wait(CARD_RARE_DRAW_PEAK_MS);
    expect(playSound).toHaveBeenCalledWith('rare-draw');
    // ふつうの 4枚の補充の時間では まだ 引いている
    wait(CARD_DRAW_MS + 3 * CARD_SKILL_DRAW_STAGGER_S * 1000 - CARD_RARE_DRAW_PEAK_MS);
    expect(guide()).toBe('★3 を ひいたよ！');
  });
});

describe('カードバトル:指南と 次のラウンド(本番の並び)', () => {
  const finisher: Card = { id: 'fin', kind: 'finisher' };
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const config: BattleConfig = { ...DEFAULT_BATTLE_CONFIG, godPackRate: 0 };
  // 指南の2ターンは ゆっくり(相手のターン・命中・ドロー・合体。useCardAttack.ts の showImpact)
  const TUT_CPU_MS = CARD_TUTORIAL_THINK_MS + CARD_TUTORIAL_PLACE_MS;
  const HOLD = CARD_TUTORIAL_HOLD_MS;
  // モンモンの 吹き出し(名前・「れんしゅう 1/3」こみ)と セリフだけ(字送りの まだ出ていない字も 場所を取るので 全文が入る)
  const speech = () => {
    const guide = screen.queryByTestId('tutorial-guide');
    if (!guide) return '';
    const copy = guide.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('rt').forEach(reading => reading.remove());
    return copy.textContent ?? '';
  };
  const line = () => screen.queryByTestId('tutorial-line')?.closest('[aria-label]')?.getAttribute('aria-label') ?? '';
  const pointerAt = (index: number) => handItems()[index].querySelector('[data-testid="tutorial-pointer"]') !== null;
  const first = monster('c1', 'ドライオン', 1000);
  const boss = monster('c2', 'ティラノ', 3000);

  function renderReal(options: { setup?: (state: BattleState) => BattleState; onFinish?: (outcome: CardBattleOutcome) => void; encounter?: boolean } = {}) {
    const playSound = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={boss}
        opponents={[first, boss]}
        config={config}
        playSound={playSound}
        random={seededRandom(1)}
        setup={options.setup}
        onFinish={options.onFinish}
        encounter={options.encounter}
      />,
    );
    if (!options.encounter) wait(TUT_CPU_MS);
    return { playSound };
  }

  it('ターン1:モンモンが「グー で かとう!」。左右を押しても指定カードに固定。決定の1回目で「もういちど」', () => {
    renderReal();
    wait(1000);
    expect(speech()).toContain('モンモン');
    expect(speech()).toContain('れんしゅう 1/3');
    expect(line()).toContain('グー で 勝とう！');
    expect(line()).toContain('● を 押してね');
    expect(speech()).toContain('チュートリアル中');
    expect(document.querySelector('.cb-cpu-hand--tutorial')).toBeNull();
    expect(document.querySelector('.cb-turn-chip')).toBeNull();
    // はじめの カーソルは グー(じゃんけんカードの先頭)。グーに 目印と 水色の ▼
    expect(cursorIndex()).toBe(1);
    expect(handItems()[1].className).toContain('cb-hand__slot--guide');
    expect(pointerAt(1)).toBe(true);
    // 手札の上の 案内の1行・説明パネル・場の ひとこと は 出さない(字は モンモンの 吹き出し 1か所)
    expect(guide()).toBe('');
    expect(screen.queryByTestId('hand-info')).toBeNull();
    expect(document.querySelector('.cb-copy')).toBeNull();
    for (const key of ['ArrowRight', 'ArrowLeft'] as const) {
      press(key);
      expect(cursorIndex()).toBe(1);
      expect(pointerAt(1)).toBe(true);
      expect(line()).toContain('● を 押してね');
    }
    press('Enter');
    press('ArrowRight');
    expect(cursorIndex()).toBe(1);
    expect(line()).toContain('もう一度 ● で 出すよ');
    expect(within(handItems()[1]).queryByTestId('armed-tag')).toBeNull();
    expect(pointerAt(1)).toBe(false);
    press('Enter');
    expect(document.querySelector('.cb-screen--place')).not.toBeNull();
  });

  it('指南の 待ちは ふだんの長さの 動きが 終わったら ● / ▶ で 進める(押さなければ 時間で 進む。2026年12月15日)', () => {
    render(
      <CardBattle player={monster('p', 'ゴリザミ', 2000)} cpu={boss} opponents={[first, boss]} config={config}
        playSound={vi.fn()} random={seededRandom(1)} />,
    );
    const next = () => screen.queryByTestId('tutorial-next');
    // 考える:ふだんの長さ(CARD_CPU_THINK_MS)より前は 押しても 進まず、「● つぎへ」も 出ない
    wait(CARD_CPU_THINK_MS - 100);
    press('Enter');
    expect(document.querySelector('.cb-screen--cpu-think')).not.toBeNull();
    expect(next()).toBeNull();
    wait(100);
    expect(next()).not.toBeNull();
    // ◀ では 進まない
    press('ArrowLeft');
    expect(document.querySelector('.cb-screen--cpu-think')).not.toBeNull();
    press('Enter');
    expect(document.querySelector('.cb-screen--cpu-place')).not.toBeNull();
    expect(next()).toBeNull();
    // ふせる:ふだんの長さの あとで ▶
    wait(CARD_CPU_PLACE_MS);
    press('ArrowRight');
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
    expect(next()).toBeNull();
    // 先に 進めたので、もとの 時間の 予約が 来ても 二重に 進まない(手札えらびのまま)
    wait(TUT_CPU_MS);
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
    expect(line()).toContain('グー で 勝とう！');
  });

  it('合体 → あいこ → 連打が0回ならモンモンが助ける → 3ターン目のじゃんけんで勝利', () => {
    renderReal();
    press('Enter');
    press('Enter');
    // 命中 → ドロー(パー★1)→ 相手のターン → 自分のターンの前に 自動で 合体(モンモンが 話す。場の ひとこと は 出さない)
    let mergedLine = '';
    for (let time = 0; time < TURN_MS * 2 && !mergedLine; time += 100) {
      wait(100);
      if (document.querySelector('.cb-screen--notice')) mergedLine = line();
    }
    expect(mergedLine).toContain('同じ手で ★の数も 同じなら');
    expect(mergedLine).toContain('2枚が 自動で 合体');
    const diagram = within(screen.getByTestId('tutorial-merge'));
    expect(diagram.getAllByLabelText('パー ★1')).toHaveLength(2);
    expect(diagram.getByLabelText('パー ★2')).toBeInTheDocument();
    expect(speech()).toContain('こうげきが 強くなる');
    expect(document.querySelector('.cb-copy')).toBeNull();
    wait(CARD_TUTORIAL_MERGE_MS);
    // ターン2:相手も パー★2。パー★2 に 目印
    expect(speech()).toContain('れんしゅう 2/3');
    expect(line()).toContain('パー★2 を 出してみよう！');
    expect(speech()).not.toContain('あいこ');
    expect(document.querySelectorAll('.cb-cpu-hand .cb-card--back')).toHaveLength(0);
    expect([...document.querySelectorAll('.cb-cpu-hand .cb-card')].map(card => card.getAttribute('aria-label'))).toEqual(['グー', 'チョキ', 'パー']);
    const target = handItems().findIndex((item) => item.className.includes('cb-hand__slot--guide'));
    expect(handItems()[target].querySelector('[aria-label="パー ★2"]')).not.toBeNull();
    press('ArrowLeft');
    expect(cursorIndex()).toBe(target);
    press('Enter');
    press('Enter');
    wait(TO_FLIP - 1);
    expect(screen.queryByText('あいこ！')).toBeNull();
    expect(document.querySelectorAll('.cb-clash .cb-card--back')).toHaveLength(2);
    wait(1);
    expect(document.querySelector('.cb-screen--guide-tie .cb-monmon__tie')).toHaveTextContent('あいこ！');
    expect(document.querySelectorAll('.cb-clash [aria-label="パー ★2"]')).toHaveLength(2);
    expect(line()).toContain('同じ手なら ★が 多い方の 勝ち');
    expect(line()).toContain('今回は ★も 同じ！ れんだ で 勝負！');
    wait(CARD_REVEAL_MS + CARD_TUTORIAL_MASH_MS);
    expect(document.querySelector('.cb-screen--rendan')).not.toBeNull();
    wait(MASH_DUEL_MS);
    expect(screen.getByText(/モンモンが おてつだい/)).toBeInTheDocument();
    expect(screen.getByTestId('monmon-push')).toBeInTheDocument();
    expect(document.querySelector('.mash-duel--winner-player')).toBeNull();
    wait(CARD_TUTORIAL_PUSH_MS);
    expect(screen.queryByTestId('monmon-push')).toBeNull();
    expect(screen.getByText('いっしょに 勝った！')).toBeInTheDocument();
    wait(CARD_TUTORIAL_ASSIST_MS - CARD_TUTORIAL_PUSH_MS + CARD_ATTACK_MS + CARD_DAMAGE_MS + HOLD);
    expect(line()).toContain('ふうじて');
    expect(document.querySelector('.cb-screen--seal-draw [data-skill="seal"] .cb-hand__slot--seal-draw')).not.toBeNull();
    wait(CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS);
    expect(document.querySelector('.cb-screen--seal-draw')).not.toBeNull();
    wait(CARD_DRAW_MS + CARD_CPU_TURN_MS);
    expect(speech()).toContain('れんしゅう 3/3');
    expect(line()).toContain('このターンだけ');
    expect(line()).toContain('相手の 手を 1種類');
    press('ArrowLeft');
    expect(handItems()[cursorIndex()].querySelector('[aria-label="ふうじて"]')).not.toBeNull();
    press('Enter');
    expect(line()).toContain('もう一度 ● で ふうじて');
    press('Enter');
    expect(line()).toContain('グー を ふうじた！');
    expect(screen.getByTestId('seal-spotlight').parentElement).toHaveClass('cb-cpu-hand');
    expect(screen.queryByTestId('tutorial-tour')).toBeNull();
    expect(document.querySelectorAll('.cb-cpu-hand__slot--sealed')).toHaveLength(2);
    wait(CARD_TUTORIAL_SEAL_MS);
    expect(screen.queryByTestId('seal-spotlight')).toBeNull();
    expect(line()).toContain('相手が 出せるのは パー だけ！');
    press('ArrowRight');
    expect(handItems()[cursorIndex()].querySelector('[aria-label="チョキ ★1"]')).not.toBeNull();
    press('Enter');
    press('Enter');
    wait(TO_FLIP);
    expect(line()).toBe('');
    expect(document.querySelector('.cb-clash__shout')).toBeEmptyDOMElement();
    wait(CARD_REVEAL_MS);
    expect(document.querySelector('.cb-screen--attack')).not.toBeNull();
    expect(line()).toBe('');
    expect(document.querySelector('.cb-copy')).toBeNull();
    wait(TURN_MS);
    expect(screen.getByText('チュートリアル クリア！')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '● ボスへ すすむ' })).toBeInTheDocument();
  });

  // 指南の はじめ:エンカウント → すぐ 相手のターン(ルール・画面の見方は バトルの前の あそびかた(HowToScreen)で 説明ずみ)
  const tourTip = () => screen.queryByTestId('tutorial-tour-tip')?.getAttribute('aria-label') ?? '';

  it('エンカウントのあとは すぐ 相手のターン(はじめの説明・部品の説明は 出ない)', () => {
    renderReal({ encounter: true });
    wait(CARD_ENCOUNTER_MS);
    expect(document.querySelector('.cb-screen--cpu-turn')).not.toBeNull();
    expect(screen.queryByTestId('tutorial-tour')).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^hand-item-/).length).toBeGreaterThan(0);
    wait(TUT_CPU_MS);
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
  });

  // エンカウントのあと、ターン1 の 自分のターンまで
  function toTutorialTurn1() {
    renderReal({ encounter: true });
    wait(CARD_ENCOUNTER_MS + TUT_CPU_MS + 1000);
  }

  it('指南では 試合を止めない:こうげき・HP・やまふだ・がったい は モンモンが 話すだけ(2026年12月12日)', () => {
    toTutorialTurn1();
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
    press('Enter');
    press('Enter');
    wait(TO_FLIP);
    expect(document.querySelector('.cb-clash--guided-result')).not.toBeNull();
    expect(line()).toContain('グー は チョキ に 勝つよ！');
    expect(document.querySelector('.damage-burst')).toBeNull();
    // 通常のめくり時間を過ぎても説明を残す
    wait(CARD_REVEAL_MS);
    expect(document.querySelector('.cb-screen--reveal')).not.toBeNull();
    wait(CARD_TUTORIAL_REVEAL_EXTRA_MS);
    expect(document.querySelector('.cb-screen--attack')).not.toBeNull();
    expect(line()).toContain('グー は チョキ に 勝つよ！');
    // 命中で 相手の HP の説明へ切り替わる
    wait(CARD_ATTACK_MS);
    expect(document.querySelector('.cb-screen--guide-hp .monster-panel--cpu .damage-burst')).not.toBeNull();
    expect(line()).toContain('相手の HP を 0 にしたら 勝ち！');
    wait(CARD_DAMAGE_MS);
    expect(document.querySelector('.cb-screen--damage')).not.toBeNull();
    wait(HOLD);
    expect(document.querySelector('.cb-screen--draw')).not.toBeNull();
    expect(line()).toContain('山札から');
    wait(CARD_DRAW_MS + HOLD);
    expect(speech()).not.toContain('あいこ');
    expect(document.querySelectorAll('.cb-cpu-hand .cb-card--back')).toHaveLength(0);
    expect([...document.querySelectorAll('.cb-cpu-hand .cb-card')].map(card => card.getAttribute('aria-label'))).toEqual(['グー', 'チョキ', 'パー']);
    wait(CARD_CPU_THINK_MS + CARD_TUTORIAL_PLACE_MS + CARD_TUTORIAL_MERGE_MS);
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
    expect(screen.queryByTestId('tutorial-tour')).not.toBeInTheDocument();
  });

  it('エンカウントのない はじめ方(テスト・?pack=0)では その時の説明は 出ない', () => {
    renderReal();
    press('Enter');
    press('Enter');
    wait(TO_REVEAL + CARD_TUTORIAL_REVEAL_EXTRA_MS);
    expect(document.querySelector('.cb-screen--tutorial-tip')).toBeNull();
    expect(document.querySelector('.cb-screen--attack')).not.toBeNull();
  });

  it('連打に自力で勝てば助けは出ない。ボス戦からスキルを説明する', () => {
    renderReal({ encounter: true, setup: state => state.round === 1 ? state : {
      ...state, player: { ...state.player, hand: [heal, { ...heal, id: 'heal2' }, janken('r', 'rock', 1)] }
    } });
    wait(CARD_ENCOUNTER_MS + TUT_CPU_MS + 1000);
    press('Enter');
    press('Enter');
    wait(TO_IMPACT + CARD_TUTORIAL_REVEAL_EXTRA_MS + CARD_DAMAGE_MS + HOLD);
    wait(CARD_DRAW_MS + HOLD + CARD_CPU_THINK_MS + CARD_TUTORIAL_PLACE_MS + CARD_TUTORIAL_MERGE_MS);
    expect(line()).toContain('パー★2 を 出してみよう！');
    press('Enter');
    press('Enter');
    wait(TO_REVEAL + CARD_TUTORIAL_MASH_MS);
    for (let count = 0; count < MASH_MAX; count++) press('Enter');
    expect(screen.queryByText(/モンモンが おてつだい/)).toBeNull();
    expect(screen.queryByTestId('monmon-push')).toBeNull();
    wait(MASH_RESULT_MS + CARD_ATTACK_MS + CARD_DAMAGE_MS + HOLD);
    wait(CARD_DRAW_MS + CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS + CARD_CPU_TURN_MS);
    expect(line()).toContain('ふうじて');
    press('Enter');
    press('Enter');
    wait(CARD_TUTORIAL_SEAL_MS);
    expect(line()).toContain('チョキ で 勝てるよ！');
    press('Enter');
    press('Enter');
    wait(TURN_MS);
    nextFromEnd();
    expect(document.querySelector('.cb-screen--encounter')).not.toBeNull();
    press('Enter');
    wait(CARD_CPU_TURN_MS);
    expect(document.querySelector('.cb-screen--tutorial-tip')).not.toBeNull();
    expect(tourTip()).toBe(TUTORIAL_TIPS['skill-heal'].text);
    expect(screen.getByTestId('tutorial-tour-mascot')).toBeInTheDocument();
    const heals = document.querySelectorAll('.cb-hand__cell[data-skill="heal"]');
    expect(heals).toHaveLength(2);
    expect(heals[0].querySelector('.cb-hand__slot--tip .cb-tour__hole')).not.toBeNull();
    expect(heals[1].querySelector('.cb-tour')).toBeNull();
    expect(document.querySelectorAll('.cb-tour__hole')).toHaveLength(1);
    expect(document.querySelector('.cb-tour__next')?.textContent).toBe('● OK');
    // 自動送りは なし。←→ でも 進まない
    wait(60000);
    press('ArrowRight');
    expect(tourTip()).toBe(TUTORIAL_TIPS['skill-heal'].text);
    press('Enter');
    expect(document.querySelector('.cb-screen--player')).not.toBeNull();
    expect(screen.queryByTestId('tutorial-tour')).not.toBeInTheDocument();
  });

  it('モンモンの セリフ:相手のターン → えらぶ → こうげき で いま何をしているかが かわる', () => {
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={boss}
        opponents={[first, boss]}
        config={config}
        playSound={vi.fn()}
        random={seededRandom(1)}
      />,
    );
    expect(speech()).toContain('れんしゅう 1/3');
    expect(speech()).toContain('チュートリアル中');
    expect(document.querySelector('.cb-cpu-hand--tutorial')).not.toBeNull();
    expect(line()).toBe('相手が カードを 選んでいるよ…');
    wait(CARD_TUTORIAL_THINK_MS);
    expect(line()).toBe('相手の 手札は チョキ だけ！');
    wait(CARD_TUTORIAL_PLACE_MS + 1000);
    expect(line()).toContain('グー で 勝とう！');
    // 指南で えらばせているあいだは 説明パネルを出さず、▼ は 1つだけ
    expect(document.querySelector('.cb-hand-zone--tutorial')).not.toBeNull();
    expect(document.querySelector('.cb-hand--tutorial')).not.toBeNull();
    expect(screen.getAllByTestId('tutorial-pointer')).toHaveLength(1);
    press('Enter');
    press('Enter');
    // かけ声の あいだは 話さず、めくった 手を 見ながら 勝った理由を 聞ける
    wait(TO_PON);
    expect(screen.queryByTestId('tutorial-line')).toBeNull();
    expect(speech()).toContain('チュートリアル中');
    expect(screen.getByTestId('tutorial-guide-mascot')).toBeInTheDocument();
    wait(TO_FLIP - TO_PON);
    expect(line()).toContain('グー は チョキ に 勝つよ！');
  });

  it('1体目に勝つと「ボスへ すすむ」→ ボス(相手が かわる)→ 勝つと 結果(倒した数・合計ターン)', () => {
    const onFinish = vi.fn();
    // 指南の ターン3 で、相手の HP は 1。かならず勝つ 手札
    const setup = (state: BattleState): BattleState => ({
      ...state,
      turn: 3,
      player: { ...state.player, hand: [finisher, janken('r', 'rock', 1)] },
      cpu: { ...state.cpu, hp: 1, hand: [janken('x', 'scissors', 1), janken('y', 'scissors', 1)], placedId: 'x' },
    });
    renderReal({ setup, onFinish });
    expect(screen.getByText('1たいめ')).toBeInTheDocument();
    expect(document.querySelector('.monster-panel--cpu')?.textContent).toContain('ドライオン');
    // このテストの固定手札では右端の必殺技を選ぶ。
    press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(TURN_MS);
    expect(screen.getByRole('button', { name: '● ボスへ すすむ' })).toBeInTheDocument();
    expect(guide()).toBe('● で つぎの あいてへ！');
    // 1体目に かった:つぎは ボスだ!!
    expect(screen.getByText('チュートリアル クリア！')).toBeInTheDocument();
    expect(screen.getByText('ボス', { selector: '.cr-ribbon em' })).toBeInTheDocument();
    nextFromEnd();
    wait(CARD_CPU_TURN_MS);
    expect(screen.getByText('ボス')).toBeInTheDocument();
    expect(document.querySelector('.monster-panel--cpu')?.textContent).toContain('ティラノ');
    expect(onFinish).not.toHaveBeenCalled();
    // ボスも 必殺技で倒す(setup は 次のラウンドの パックにも かかる)
    press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(TURN_MS);
    expect(screen.getByRole('button', { name: '● つぎへ' })).toBeInTheDocument();
    expect(screen.getByText('かんぜんしょうり！')).toBeInTheDocument();
    nextFromEnd();
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0][0]).toMatchObject({ result: 'win', defeated: 2, rounds: 2, turns: 6 });
    expect(onFinish.mock.calls[0][0].cpu.name).toBe('ティラノ');
  });
});

describe('カードバトル:手札えらびの 時間制限', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const LIMIT = DEFAULT_BATTLE_CONFIG.handTimeLimitMs;
  const hands = withHands(
    [janken('a', 'rock', 1), janken('b', 'rock', 2), janken('c', 'scissors', 1), janken('d', 'paper', 1), seal],
    [janken('x', 'rock', 1), janken('y', 'paper', 2), janken('z', 'scissors', 1)],
  );

  it('自分のターンに 細いバーが出て、時間切れで じゃんけんカードが 1枚 自動で出る(スキルは 出さない)', () => {
    renderBattle({ setup: hands });
    expect(screen.getByTestId('hand-timer')).toBeInTheDocument();
    expect(handItems()).toHaveLength(5);
    wait(LIMIT - 100);
    expect(guide()).toBe(GUIDE_PICK);
    wait(200);
    expect(screen.queryByTestId('hand-timer')).toBeNull();
    expect(guide()).toBe('しょうぶ！');
    // 出たのは じゃんけんカード(ふうじては 手札に残る)
    expect(handItems().some((item) => item.textContent?.includes('ふうじて'))).toBe(true);
  });

  it('カードを浮かせたままでも 時間切れで 出る', () => {
    renderBattle({ setup: hands });
    press('Enter');
    wait(LIMIT + 100);
    expect(guide()).toBe('しょうぶ！');
  });

  it('時間切れ直前に選択を取り消して別のカードへ移っても、制限時間は延びない', () => {
    renderBattle({ setup: hands });
    wait(LIMIT - 1);
    const initial = cursorIndex();
    press('Enter');
    expect(screen.getByTestId('armed-tag')).toBeInTheDocument();
    press('ArrowRight');
    expect(cursorIndex()).toBe(initial);
    expect(screen.queryByTestId('armed-tag')).toBeNull();
    press('ArrowRight');
    expect(cursorIndex()).toBe(initial + 1);
    expect(guide()).toBe(GUIDE_PICK);
    wait(1);
    expect(guide()).toBe('しょうぶ！');
    expect(screen.queryByTestId('hand-timer')).toBeNull();
  });

  it('スキルの演出の あいだは 数えない(もどったら つづきから)', () => {
    renderBattle({ setup: hands });
    wait(10000);
    // 右はしの ふうじて → 決定2回
    for (let index = 0; index < 5; index += 1) press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(CARD_SKILL_MS);
    expect(guide()).toBe(GUIDE_PICK);
    wait(LIMIT - 10000 - 100);
    expect(guide()).toBe(GUIDE_PICK);
    wait(200);
    expect(guide()).toBe('しょうぶ！');
  });

  it('自動の合体の あいだは 数えない(合体が 終わってから 0 から 数える)', () => {
    renderBattle({ setup: withHands([janken('a', 'rock', 1), janken('b', 'rock', 1), janken('c', 'paper', 1)], [janken('x', 'rock', 1), janken('y', 'paper', 2)]) });
    expect(screen.queryByTestId('hand-timer')).toBeNull();
    wait(CARD_MERGE_MS);
    expect(screen.getByTestId('hand-timer')).toBeInTheDocument();
    wait(LIMIT - 100);
    expect(guide()).toBe(GUIDE_PICK);
    wait(200);
    expect(guide()).toBe('しょうぶ！');
  });

  it('handTimeLimitMs が 0 なら バーも出さず、待っても 出ない', () => {
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={{ ...oneRound(), handTimeLimitMs: 0 }}
        playSound={vi.fn()}
        random={seededRandom(1)}
        setup={hands}
      />,
    );
    wait(CARD_CPU_TURN_MS);
    expect(screen.queryByTestId('hand-timer')).toBeNull();
    wait(LIMIT * 2);
    expect(guide()).toBe(GUIDE_PICK);
  });

  it('指南のターンでは バーを出さず、待っても 出ない', () => {
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={DEFAULT_BATTLE_CONFIG}
        playSound={vi.fn()}
        random={seededRandom(1)}
      />,
    );
    wait(CARD_CPU_TURN_MS);
    expect(screen.queryByTestId('hand-timer')).toBeNull();
    const before = handItems().length;
    wait(LIMIT * 2);
    expect(handItems()).toHaveLength(before);
  });
});

describe('カードバトル:決着の演出(⑪ 表彰式)と 称号の 実績', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const finisher: Card = { id: 'fin', kind: 'finisher' };
  const cpu = [janken('x', 'rock', 3), janken('y', 'paper', 2)];

  /** 必殺技で たおす(手札の 右はしに 必殺技) */
  const finishWithSpecial = () => {
    press('ArrowRight');
    press('Enter');
    press('Enter');
    wait(SPECIAL_READY_MS + SPECIAL_INPUT_MS);
    press('Enter');
    wait(CARD_FINISHER_ATTACK_MS + CARD_DAMAGE_MS);
  };

  it('ボスを たおすと 音と 曲(win)の 合図。待てば 完成し、少し たってからの ● で リザルトへ', () => {
    const onFinish = vi.fn();
    const onCeremonyBgm = vi.fn();
    const playSound = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={oneRound()}
        playSound={playSound}
        random={seededRandom(1)}
        setup={withHands([janken('a', 'scissors', 1), finisher], cpu)}
        onFinish={onFinish}
        onCeremonyBgm={onCeremonyBgm}
      />,
    );
    wait(CARD_CPU_TURN_MS);
    finishWithSpecial();
    expect(screen.getByText('かんぜんしょうり！')).toBeInTheDocument();
    // 前の 帯の 音(victory)は 鳴らさない
    expect(playSound).not.toHaveBeenCalledWith('victory');
    expect(onCeremonyBgm).not.toHaveBeenCalled();
    wait(600);
    expect(playSound).toHaveBeenCalledWith('ceremony-boom');
    expect(onCeremonyBgm).toHaveBeenCalledWith('win');
    wait(CEREMONY_MS.clear - 600);
    expect(playSound).toHaveBeenCalledWith('crown');
    // 完成の 直後は 受けない
    press('Enter');
    expect(onFinish).not.toHaveBeenCalled();
    wait(CEREMONY_LOCK_MS);
    press('Enter');
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0][0].achievements).toEqual({ maxedMash: 0, mergedStar3: 0, comebackWin: false });
    // 曲の 合図は 1回だけ
    expect(onCeremonyBgm).toHaveBeenCalledTimes(1);
  });

  it.each([0, 600])('決着から%dmsで ● を押すと 残りの音を止め、曲は1回だけ切り替える', (elapsed) => {
    const onCeremonyBgm = vi.fn();
    const playSound = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={oneRound()}
        playSound={playSound}
        random={seededRandom(1)}
        setup={withHands([janken('a', 'scissors', 1), finisher], cpu)}
        onFinish={vi.fn()}
        onCeremonyBgm={onCeremonyBgm}
      />,
    );
    wait(CARD_CPU_TURN_MS);
    finishWithSpecial();
    wait(elapsed);
    press('Enter');
    expect(onCeremonyBgm).toHaveBeenCalledWith('win');
    wait(CEREMONY_MS.clear);
    expect(playSound).not.toHaveBeenCalledWith('crown');
    expect(onCeremonyBgm).toHaveBeenCalledTimes(1);
  });

  it('連打勝負で MAX に届くと maxedMash', () => {
    const onFinish = vi.fn();
    renderBattle({
      setup: withHands([janken('a', 'rock', 1), janken('c', 'paper', 1)], [janken('x', 'rock', 1), janken('y', 'paper', 2)],
        (state) => ({ ...state, cpu: { ...state.cpu, hp: 1 } })),
      onFinish,
    });
    press('Enter');
    press('Enter');
    wait(TO_REVEAL);
    for (let count = 0; count < MASH_MAX; count += 1) press('Enter');
    wait(MASH_RESULT_MS + CARD_ATTACK_MS + CARD_DAMAGE_MS);
    expect(endTitle()).not.toBeNull();
    nextFromEnd();
    expect(onFinish.mock.calls[0][0].achievements.maxedMash).toBe(1);
  });

  it('合体で ★3 を作ると mergedStar3。はじめから 手札にある ★3 は 数えない', () => {
    const onFinish = vi.fn();
    renderBattle({ setup: withHands([janken('a', 'paper', 2), janken('b', 'paper', 2), finisher], cpu), onFinish });
    wait(CARD_MERGE_MS);
    finishWithSpecial();
    nextFromEnd();
    expect(onFinish.mock.calls[0][0].achievements.mergedStar3).toBe(1);
    cleanup();

    const other = vi.fn();
    renderBattle({ setup: withHands([janken('a', 'paper', 3), finisher], cpu), onFinish: other });
    finishWithSpecial();
    nextFromEnd();
    expect(other.mock.calls[0][0].achievements.mergedStar3).toBe(0);
  });

  it('HP が 最大の 20% 以下(0 は のぞく)で 勝つと comebackWin。21% なら つかない', () => {
    for (const [hp, expected] of [[20, true], [21, false]] as const) {
      const onFinish = vi.fn();
      renderBattle({
        setup: withHands([janken('a', 'scissors', 1), finisher], cpu, (state) => ({ ...state, player: { ...state.player, hp } })),
        onFinish,
      });
      finishWithSpecial();
      nextFromEnd();
      expect(onFinish.mock.calls[0][0].achievements.comebackWin).toBe(expected);
      cleanup();
    }
  });

  it('負け:「まけちゃった…」→ モンモンの はげまし・曲は lose', () => {
    const onCeremonyBgm = vi.fn();
    render(
      <CardBattle
        player={monster('p', 'ゴリザミ', 2000)}
        cpu={monster('c', 'ドライオン', 1000)}
        config={oneRound()}
        playSound={vi.fn()}
        random={seededRandom(1)}
        setup={withHands([janken('a', 'scissors', 1)], [janken('x', 'rock', 3)], (state) => ({ ...state, player: { ...state.player, hp: 1 } }))}
        onFinish={vi.fn()}
        onCeremonyBgm={onCeremonyBgm}
      />,
    );
    wait(CARD_CPU_TURN_MS);
    press('Enter');
    press('Enter');
    wait(TURN_MS);
    expect(screen.getByText('まけちゃった…')).toBeInTheDocument();
    expect(screen.getByText('ナイスバトル！')).toBeInTheDocument();
    // 1ラウンドだけの設定は ボスと 呼ばない。相手の HP が 多いので「さいごまで がんばったね！」
    expect(screen.getByText(/さいごまで がんばったね！/, { selector: '.cr-sr' })).toBeInTheDocument();
    wait(CEREMONY_MS.lose);
    expect(onCeremonyBgm).toHaveBeenCalledWith('lose');
  });
});
