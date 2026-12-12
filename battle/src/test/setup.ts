import '@testing-library/jest-dom/vitest';


// jsdom は canvas を描けない(getContext を呼ぶと「Not implemented」と警告が出る)。
// 描けないときは null を返す 本物の動きに合わせて、静かに null を返す(連打勝負の canvas などは null なら 描かない)
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
