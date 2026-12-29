// 導入:タイトルのあとに モンモンが 4枚で 世界と 体験版のことを話す(パソコン・スマホ 共通)。中身は intro.html、見た目は intro.css。
// もとは 展示版の battle/src/screens/IntroScreen.tsx。セリフは 依頼者と決めた(design/portfolio-demo.md の 4)。
//   monjanIntro.open(終わったとき, 変わったとき) … 1枚目から話しはじめる。「変わったとき」は ページが変わる・話し終わるたびに呼ぶ
// 終わったあとに どこへ進むかは それぞれの画面(demo.js・phone.js)が決める。
// バトルから もどってきたときは 導入ごと 消してあるので、monjanIntro は null
window.monjanIntro = (() => {
  const root = document.querySelector(".intro-screen");
  if (!root) return null;
  const phone = root.id === "view-intro";
  const CHAR_MS = 45;       // 1文字を出す間かく(展示版と同じ)
  const FIRST_MS = 650;     // 葉のカーテンが 開いてから 話しはじめるまで
  // [ ] は オレンジの字、| は 折り返してよい所、\n は 改行(スマホでは「。」のあとだけ 改行し、ほかは 折り返してよい所)
  const LINES = [
    "やあ！|僕はモンモン。\nモンじゃんの|世界へ|ようこそ！",
    "この世界では、|[動物]と|身の回りの|[物]が\n合体して、|モンスターに|なるんだ！",
    "イベント会場の|[展示版]では、|スマホで|撮った物から\nきみだけの|モンスターを|作れるよ！",
    // スマホの版の バトルは 動画なので、誘わない
    "この[体験版]では、|僕が用意した|3つの|たまごから\n" + (phone ? "1つ|選んでね。|何が|生まれるかな？" : "1つ選んで、|カードバトルに|挑戦しよう！"),
  ];
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const find = (name) => root.querySelector(name);
  const text = find(".intro-text");
  const scenes = root.querySelectorAll(".intro-scene");
  const dots = root.querySelectorAll(".intro-dots li");
  const backButton = find(".intro-back");   // スマホだけ(パソコンは 下の操作盤の キー)
  const nextButton = find(".intro-next");
  const play = (name) => { if (window.sfx) window.sfx.play(name); };

  let page = 0;
  let letters = [];      // 1文字ずつの箱。はじめから 全部 置いておき、見せるだけにする(吹き出しの大きさが 変わらないように)
  let shown = 0;
  let timer = 0;
  let isOpen = false;
  let finish = null;
  let changed = null;

  const typing = () => shown < letters.length;
  const ready = () => page === LINES.length - 1 && !typing();

  function write(line) {
    text.replaceChildren();
    letters = [];
    let into = text;
    let before = "";
    for (const letter of line) {
      if (letter === "[") {
        into = document.createElement("em");
        text.append(into);
      } else if (letter === "]") into = text;
      else if (letter === "|") into.append(document.createElement("wbr"));
      else if (letter === "\n") text.append(document.createElement(phone && before !== "。" ? "wbr" : "br"));
      else {
        const box = document.createElement("span");
        box.textContent = letter;
        into.append(box);
        letters.push(box);
      }
      before = letter;
    }
  }

  function update() {
    root.classList.toggle("is-talking", typing());
    if (backButton) backButton.disabled = page === 0;
    if (nextButton) nextButton.textContent = ready() ? "始める！" : "次へ";
    if (changed) changed();
  }

  function reveal(count) {
    for (; shown < count; shown++) letters[shown].classList.add("is-shown");
    if (typing()) return;
    clearInterval(timer);
    update();
  }

  function show(at, delay = 0) {
    page = at;
    clearInterval(timer);
    clearTimeout(timer);
    scenes.forEach((scene, i) => scene.classList.toggle("is-on", i === page));
    dots.forEach((dot, i) => dot.classList.toggle("is-on", i === page));
    write(LINES[page]);
    shown = 0;
    find(".intro-read").textContent = LINES[page].replace(/[[\]|\n]/g, "");
    if (calm) { reveal(letters.length); return; }
    update();
    const talk = () => { timer = setInterval(() => reveal(shown + 1), CHAR_MS); };
    if (delay) timer = setTimeout(talk, delay);
    else talk();
  }

  function leave() {
    if (!isOpen) return;
    isOpen = false;
    clearInterval(timer);
    clearTimeout(timer);
    play("start");
    finish();
  }

  // 話しているとちゅうなら、まず 全文を出す(読む前に 飛ばないように)
  function next() {
    if (!isOpen) return;
    if (ready()) { leave(); return; }
    play(typing() ? "tick" : "press");
    if (!typing()) { show(page + 1); return; }
    clearTimeout(timer);
    reveal(letters.length);
  }
  function back() {
    if (!isOpen || page === 0) return;
    play("tick");
    show(page - 1);
  }

  // 画面のどこを押しても 次へ。「スキップ」「戻る」は そのボタンだけの はたらき
  root.addEventListener("click", next);
  for (const [button, action] of [[find(".intro-skip"), leave], [backButton, back]]) {
    if (!button) continue;
    button.addEventListener("click", (ev) => { ev.stopPropagation(); action(); });
    // キーで選んだボタンの Enter を「次へ」に 取られないように
    button.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") ev.stopPropagation(); });
  }
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !ev.repeat) leave(); });

  // セリフの字体を タイトルが出ているあいだに 読んでおく(話しだしてから ちがう字体で見えないように)
  addEventListener("load", () => { if (document.fonts) document.fonts.load('800 40px "M PLUS Rounded 1c"', LINES.join("")).catch(() => {}); });

  return {
    open(onFinish, onChange) {
      finish = onFinish;
      changed = onChange;
      isOpen = true;
      root.hidden = false;
      show(0, FIRST_MS);
      root.focus({ preventScroll: true });
    },
    next, back, ready,
    get page() { return page; },
    get isOpen() { return isOpen; },
    remove() { root.remove(); },
  };
})();
