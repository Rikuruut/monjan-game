// 曲の切りかえ(パソコン・スマホ 共通)。タイトルと えらぶ画面は タイトルの曲、たまごを選んだら 合体の画面の曲(sound.js)。
// ブラウザは 最初に押すまで 鳴らさないので、タイトルの曲は ふつう「スタート！」を押してから 聞こえる
(() => {
  if (!window.Howl) { window.monjanSong = { title() {}, fusion() {} }; return; }
  const VOLUME = 0.914 * 0.55;   // 展示版の battle/src/audio/gameBgm.ts の title と 同じ大きさ
  const song = new Howl({ src: ["/static/battle/audio/title-bgm.mp3"], volume: VOLUME, loop: true, html5: true });
  let on = false;
  song.on("playerror", () => song.once("unlock", () => { if (on && !song.playing()) song.play(); }));
  song.once("load", () => window.sfx.loadBgm());   // つぎの曲は タイトルの曲を 読んでから
  window.monjanSong = {
    title() {
      if (on) return;
      on = true;
      window.sfx.bgm(false);
      song.volume(VOLUME);
      song.play();
    },
    fusion() {
      if (!on) return;
      on = false;
      song.fade(VOLUME, 0, 400);
      setTimeout(() => { if (!on) song.stop(); }, 450);
      window.sfx.bgm(true);
    },
  };
  window.monjanSong.title();
})();

// タイトルを出すきっかけ(パソコン・スマホ 共通)。ロゴの絵と 字体が 読めてから 動かす。遅いときは 待ち切って 出す。
// 「スタート！」を押したあとは それぞれの画面(demo.js・phone.js)が受ける
(() => {
  const title = document.querySelector(".title-screen");
  if (!title) return;
  const loaded = Promise.allSettled([
    title.querySelector("img").decode(),
    document.fonts.load('400 40px "Dela Gothic One"', "スタート！"),
  ]);
  Promise.race([loaded, new Promise((done) => setTimeout(done, 2500))]).then(() => title.classList.add("is-ready"));
})();
