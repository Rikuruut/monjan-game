// `npm.cmd run sim`:数値の案ごとに試合を回して、全クリア率などを表で出す(戦闘システム設計書 10章と比べる)。
// 案を足す・変えるときは CASES を直す。ふだんのテスト(npm.cmd test)には入らない。
// 2026年11月19日に 3体(練習・2体目・ボス)から 2体(1体目(はじめに指南)・ボス)にした。3体の案の表は git の履歴にある
import { it } from 'vitest';
import { DEFAULT_BATTLE_CONFIG, type BattleConfig, type Range } from './config';
import { simulate, type Policy } from './simulate';

const MATCHES = 20000;

const base = DEFAULT_BATTLE_CONFIG;
const [first, boss] = base.rounds;

// 1体目・ボスの HP を変えた設定を作る
function variant(options: { firstHp?: Range; bossHp?: Range }): BattleConfig {
  return {
    ...base,
    rounds: [
      { ...first, cpuHp: options.firstHp ?? first.cpuHp },
      { ...boss, cpuHp: options.bossHp ?? boss.cpuHp },
    ],
  };
}

// 1体目の HP:指南の2ターン(グー★1 → 合体した パー★2)で 47〜63 減る。そのあと 自分で倒すのが 2ターンくらいになる HP を探す
const CASES: { name: string; config: BattleConfig }[] = [
  { name: '1体目70〜80・ボス55〜65', config: variant({ firstHp: [70, 80] }) },
  { name: 'いまの設定(1体目80〜90・ボス55〜65)', config: base },
  { name: '1体目90〜100・ボス55〜65', config: variant({ firstHp: [90, 100] }) },
  { name: '1体目100〜110・ボス55〜65', config: variant({ firstHp: [100, 110] }) },
  { name: '1体目80〜90・ボス65〜75', config: variant({ bossHp: [65, 75] }) },
  { name: '1体目90〜100・ボス65〜75', config: variant({ firstHp: [90, 100], bossHp: [65, 75] }) },
];

const POLICIES: { policy: Policy; label: string }[] = [
  { policy: 'smart', label: '考えて' },
  { policy: 'random', label: 'なんとなく' },
];

const percent = (value: number) => `${(value * 100).toFixed(0)}%`;

it('数値の案ごとの結果', () => {
  const rows = CASES.flatMap(({ name, config }) =>
    POLICIES.map(({ policy, label }) => {
      const summary = simulate(config, policy, { matches: MATCHES, seed: 20261114 });
      return {
        案: name,
        遊び方: label,
        全クリア: percent(summary.clearRate),
        ラウンドごとの勝ち: summary.roundWinRate.map(percent).join(' / '),
        ラウンドごとのターン: summary.roundTurns.map((turns) => turns.toFixed(1)).join(' / '),
        '1試合のターン': summary.totalTurns.toFixed(1),
        全クリアした試合のターン: summary.clearedTurns.toFixed(1),
        必殺技を見た: percent(summary.finisherRate),
        'ため技の予告/ためたターン(ボスまで来た子)': `${percent(summary.chargeAnnouncedRate)} / ${percent(summary.chargeTurnRate)}`,
      };
    }),
  );
  console.table(rows);
});
