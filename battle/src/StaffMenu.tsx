import { useLayoutEffect, useRef } from 'react';
// 展示スタッフの 操作画面(F2。2026年12月17日。design/staff-menu.md)。撮影ページと 同じ ソースを Vite が そのまま 取りこむ
// (window.monjanStaff に のる。開発者メニューと 同じ 取りこみ方。vite.config.ts の server.fs.allow)
import '../../generator/static/common/staff-menu/staff.js';
import '../../generator/static/common/staff-menu/staff.css';

/** いま F2 で 何を 出すか(null = 開かない)。形は staff.js の 先頭 */
export type StaffContext =
  | { kind: 'title' }
  | { kind: 'card'; id: string; label: string }
  | { kind: 'simple'; label: string; note?: string }
  | null;

/** できなかったときは 理由の 文字(パネルに 出して 閉じない) */
type StaffResult = string | void;

export interface StaffSound {
  get(): { enabled: boolean; bgm: number; sfx: number };
  toggle(): void;
  setBgm(value: number): void;
  setSfx(value: number): void;
}

export interface StaffMenuProps {
  context(): StaffContext;
  startFull(): StaffResult;
  startMake(): StaffResult;
  startReplay(id: string): StaffResult;
  abort(): StaffResult;
  toTitle(): StaffResult;
  sound: StaffSound;
  onOpenChange(open: boolean): void;
}

interface StaffPanel {
  attach(host: Record<string, unknown>): () => void;
  isOpen(): boolean;
}
export function staffPanel(): StaffPanel | undefined {
  return (window as Window & { monjanStaff?: StaffPanel }).monjanStaff;
}

/**
 * バトルの ページの 状態と 操作を 共通パネルへ 渡す(描くものは ない)。
 * パネルは React の 外(body の 直下)に 出て、開いているあいだは うしろを inert にし、キーを ゲームへ 渡さない
 */
export function StaffMenu(props: StaffMenuProps) {
  const latest = useRef(props);
  latest.current = props;
  // 描画の 直後の F2 を 取りこぼさないよう useLayoutEffect(開発者メニューと 同じ)
  useLayoutEffect(() => {
    const panel = staffPanel();
    if (!panel) return;
    const p = () => latest.current;
    return panel.attach({
      page: 'battle',
      context: () => p().context(),
      startFull: () => p().startFull(),
      startMake: () => p().startMake(),
      startReplay: (id: string) => p().startReplay(id),
      showCard: () => 'このページでは 使えません',
      abort: () => p().abort(),
      toTitle: () => p().toTitle(),
      sound: {
        get: () => p().sound.get(),
        toggle: () => p().sound.toggle(),
        setBgm: (value: number) => p().sound.setBgm(value),
        setSfx: (value: number) => p().sound.setSfx(value),
      },
      onOpenChange: (open: boolean) => p().onOpenChange(open),
    });
  }, []);
  return null;
}
