// MindAR 1.2.5 は 古い three の sRGBEncoding を名前で読む(r152 で廃止・r162 で削除)。
// いまの three(r181)を そのまま出し、足りない名前だけ 足す(値は 使われない。色は r181 の既定の sRGB)。
export * from './three.module.js';
export const sRGBEncoding = 3001;
