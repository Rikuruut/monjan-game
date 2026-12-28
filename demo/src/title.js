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
