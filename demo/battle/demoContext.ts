import { createContext, useContext } from 'react';
import type { GameSound } from '@battle/audio/gameAudio';

// 展示版の部品の 中から、体験版の進み方(App.tsx)に 知らせる口
export interface DemoFlow {
  /** 1つの対戦が おわった(つぎから 指南を 出さない) */
  onRoundEnd: () => void;
  /** 1体目に かって「ここで おわる」 */
  onStop: () => void;
  playSound: (sound: GameSound) => void;
}

export const DemoContext = createContext<DemoFlow>({ onRoundEnd: () => {}, onStop: () => {}, playSound: () => {} });
export const useDemo = () => useContext(DemoContext);
