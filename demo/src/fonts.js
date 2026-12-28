// 字体は 字の組ごとの小さなファイルに 分かれていて、初めて出た字の分だけ あとから読まれる。
// 出たとたんに 一瞬だけ ちがう字体で見えないように、これから出る字の分を 先に読む。
//   monjanFonts("site" | "phone" | "battle", 待つ長さ) … 読めた・待つ長さが過ぎた の早いほうで 終わる。読めなくても 進む
(() => {
  const TITLE = '400 40px "Dela Gothic One"';
  const BODY = ["500", "800"].map((weight) => weight + ' 40px "M PLUS Rounded 1c"');
  const LETTERS = {/*@letters*/};   // プログラムの中に書いてある字(demo/build.py が 集めて入れる)

  // ページに もう書いてある字(まだ隠れている画面も)を、その場所の字体ごとに
  function written() {
    const words = new Map();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode.data.trim();
      const parent = walk.currentNode.parentElement;
      if (!text || parent.closest("script,style")) continue;
      const { fontFamily, fontWeight } = getComputedStyle(parent);
      const font = `${fontWeight} 40px ${fontFamily.split(",")[0]}`;
      words.set(font, (words.get(font) || "") + text);
    }
    return words;
  }

  window.monjanFonts = (page, limit = 4000) => {
    if (!document.fonts?.load) return Promise.resolve();
    const words = written();
    for (const font of page === "phone" ? [TITLE] : [TITLE, ...BODY]) words.set(font, (words.get(font) || "") + LETTERS[page]);
    const all = Promise.allSettled([...words].map(([font, text]) => document.fonts.load(font, text)));
    return Promise.race([all, new Promise((done) => setTimeout(done, limit))]);
  };
})();
