// 撮影側と共有する運営記録。単体起動時は読み込まなくても遊べる。
interface Window {
  monjanOps?: {
    start(mode: 'full' | 'cardOnly' | 'battleOnly', photo?: string): void;
    stage(stage: string, photo?: string): void;
    end(result: 'done' | 'abort' | 'test'): void;
  };
}
