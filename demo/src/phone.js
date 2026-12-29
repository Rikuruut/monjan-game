// 体験版の スマホの版(縦持ち)。えらぶ → れんだで がったい → たんじょう → カード → バトルの動画 → つづきは パソコンで。
// 展示版の 1920×1080 の舞台は 縦の画面では 字が小さすぎるので、絵と音だけを 展示版から使い、画面は ここで作る。
// 中身は eggs.js。サーバーも API も使わない。仕様は design/portfolio-demo.md の 5
(() => {
  const TAPS = 36;                 // 何回 たたくと 割れるか
  const IDLE_SECONDS = 12;         // たたかないときに 自動で たまりきるまで
  const IDLE_AFTER_MS = 1200;      // 手を止めてから 自動で たまりはじめるまで
  const LEVEL_AT = [0, 0.2, 0.4, 0.6, 0.8];      // 卵の進化 1〜5 に なる たまり具合(台座の ゲージの 区画)
  const LEVEL_GAP_MS = 850;        // 進化と進化の あいだ(光の点滅は 1秒に3回まで)
  const LAND_MS = 900;             // たまごが おりてきて 着地するまで
  const MAX_MS = 1100;             // 満タンの 金の台座を 見せる
  const CRACK_AT_MS = [250, 850, 1400];          // 割れる前の ピキッ
  const STILL_AT_MS = 2300;        // 光が 静まる(ここから 割れるまで 止まる)
  const POP_MS = 2800;             // 暗くなりはじめてから 割れるまで
  const NAME_MS = 1500;            // 割れてから 名のるまで
  const CARD_MS = 3400;            // 割れてから カードに 収まるまで

  const TYPES = {
    "水": { key: "water", icon: "💧", light: "#7fd4ff", dark: "#176aa1" },
    "風": { key: "wind", icon: "🌪️", light: "#a9f0dc", dark: "#277a69" },
    "草": { key: "nature", icon: "🌿", light: "#b9ef7c", dark: "#33743e" },
  };

  const el = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const play = (name, options) => { if (window.sfx) window.sfx.play(name, options); };
  const fusionSong = (on) => { if (window.sfx) window.sfx.fusionBgm(on); };   // 合体中だけの曲
  // 飾りの動き。「動きを減らす」では 動かさない
  const move = (node, frames, options) => (calm ? null : node.animate(frames, { easing: "ease-out", ...options }));

  let egg = null;
  let type = null;

  // ---- 画面 ----
  function show(name) {
    for (const view of document.querySelectorAll(".view")) view.hidden = view.id !== "view-" + name;
    document.body.dataset.view = name;
    scrollTo(0, 0);
  }
  function swap(change) {
    if (window.monjanCurtain) window.monjanCurtain.swap(change);
    else change();
  }

  // 絵を 出す前に 読み終えておく。読めなければ「もう一度読み込む」
  async function load(src) {
    const img = new Image();
    img.src = src;
    await img.decode();
  }

  // ---- 0 タイトル。押すまで 音は鳴らない(ブラウザの決まり)ので、「スタート！」から 音が入る ----
  el("view-title").addEventListener("click", () => {
    play("start");
    monjanFonts("phone");
    swap(() => {
      show("intro");
      monjanIntro.open(() => swap(() => { show("pick"); monjanIntro.remove(); }));   // モンモンの説明(intro.js)
    });
  }, { once: true });

  // ---- 1 えらぶ ----
  for (const item of window.MONJAN_EGGS) {
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = "slot";
    slot.setAttribute("aria-label", item.animal + " かける " + item.object + "。何が生まれるかは秘密");
    slot.innerHTML = `
      <span class="slot__egg"><img src="/static/themes/fusion/eggs/base.webp" alt=""><i>?</i></span>
      <span class="slot__pair"><img src="${item.animalImage}" alt=""><i>×</i><img src="${item.objectImage}" alt=""></span>
      <b>${item.animal} × ${item.object}</b>`;
    slot.addEventListener("click", () => start(item));
    el("egg-list").append(slot);
  }

  let starting = false;
  function start(item) {
    if (starting) return;
    starting = true;
    egg = item;
    type = TYPES[egg.element];
    play("press");
    monjanSong.fusion();
    const art = "/static/themes/fusion/";
    const pictures = Promise.all([
      art + "eggs/" + type.key + ".webp", art + "evolution/stardust.webp", art + "evolution/" + type.key + "-growth.webp",
      art + "evolution/" + type.key + "-awakened.webp", art + "aura/" + type.key + ".webp", egg.image,
    ].map(load));
    monjanFonts("phone");
    pictures.catch(() => {});   // 失敗は 割れる前に まとめて 見る(fuse)
    swap(() => {
      starting = false;
      setUpEgg();
      show("fuse");
      fuse(pictures);
    });
  }

  // ---- 2 がったい ----
  // 画面の状態は #view-fuse の class・data-level・data-type・data-crack(見た目は phone.css)
  const stage = el("view-fuse");
  const nest = el("nest");
  const eggBox = el("egg");
  const aura = el("aura");
  const wave = el("wave");
  const cracks = eggBox.querySelectorAll(".crack");
  const meters = stage.querySelectorAll(".dais__plain .meter:not(.meter--gold, .meter--tip)");
  const golds = stage.querySelectorAll(".meter--gold");
  const word = el("fuse-word");
  let power = 0;
  let level = 0;
  let lastTap = 0;
  let open = false;      // れんだを 受けつけている あいだ
  const unit = () => nest.clientWidth / 640;   // phone.css の --u(px)

  // ヒビの 曲がりかど(192×264)から 左右へ 光の筋。上の筋は 上へ、下の筋は 下へ 向ける
  [18, 40, 62, 85, 108, 131, 154, 177, 200, 223, 246].forEach((y, i) => {
    const turn = 90 + (0.5 - y / 264) * 80;
    const ray = document.createElement("i");
    ray.style.cssText = `--x:${i % 2 ? 53.4 : 47.6}%;--y:${y / 2.64}%;--a:${i % 2 ? -turn : turn}deg`;
    el("rays").append(ray);
  });
  // 満タンで のぼる 星
  [[14, 0], [80, 0.7], [27, 0.35], [70, 0.2], [7, 1], [90, 1.15], [38, 0.85], [60, 1.3]].forEach(([x, late]) => {
    const star = document.createElement("i");
    star.style.cssText = `--x:${x}%;--late:${-late}s`;
    el("rise").append(star);
  });

  function setUpEgg() {
    document.body.style.setProperty("--type", "#ffe9a8");   // タイプの色は 卵の色が変わるまで 見せない
    document.body.style.setProperty("--type-dark", type.dark);
    el("fuse-title").textContent = egg.animal + " × " + egg.object + " = ?";
    el("orb-animal").src = egg.animalImage;
    el("orb-object").src = egg.objectImage;
    el("born-art").src = "";
    eggArt("/static/themes/fusion/eggs/base.webp");
    aura.removeAttribute("src");
    stage.className = "view fuse";
    for (const key of ["level", "type", "crack"]) delete stage.dataset[key];
    say("");
    setPower(0);
    fill(golds, 0);
    crackTo(0);
    setMotes(0);
    level = 1;
    open = false;
  }
  function eggArt(src) { for (const img of eggBox.querySelectorAll("img")) img.src = src; }
  // ゲージ:みぞの 丸い端も 含めた 幅の 割合 → 線の長さ(みぞの線は 100)
  function meterLength(ratio) { return Math.max(0, ratio * 106.8 - 6.8); }
  function fill(lines, ratio) { for (const line of lines) line.style.strokeDasharray = meterLength(ratio) + " 300"; }
  function setPower(value) {
    power = Math.min(1, value);
    fill(meters, power);
    stage.querySelector(".meter--tip").style.strokeDasharray = "0 " + meterLength(power) + " 0.01 300";
    stage.classList.toggle("has-power", power > 0);
  }
  function crackTo(length) { for (const path of cracks) path.style.strokeDashoffset = 1 - length; }

  // たまごの まわりの 粒(展示版の evolution/particles.js。100×110 の座標で 描く)
  const ink = el("motes").getContext("2d");
  ink.scale(4, 4);
  let motes = null;
  let moteFrame = 0;
  let moteTimer = 0;
  function setMotes(at) {
    cancelAnimationFrame(moteFrame);
    clearTimeout(moteTimer);
    ink.clearRect(0, 0, 100, 110);
    motes = null;
    if (at < 2) return;
    const key = at > 2 ? type.key : "";
    motes = { level: at, ctx: ink, effect: elementEffects[key], water: key === "water", bursts: [], lastHit: -Infinity };
    drawMotes(performance.now());
  }
  // 1秒に 30回まで。毎コマ 描くと ほかの動きまで 毎コマ 計算し直しになり、スマホで 重い(たまご・台座・天気は 描き直さず 動かすだけなので なめらかなまま)
  function drawMotes(now) {
    eggParticles.paint(motes, now);
    if (!calm) moteTimer = setTimeout(() => { moteFrame = requestAnimationFrame(drawMotes); }, 26);
  }

  async function fuse(pictures) {
    // 2つが うずに 吸いこまれる
    await wait(calm ? 800 : 1250);   // 葉のカーテンが 開ききって(約1秒)、2つが 見えてから
    stage.classList.add("is-mixing");
    play("gust", { volume: 0.5, rate: 1.15 });
    move(el("vortex"), [{ scale: 1, rotate: "0deg" }, { scale: 1.06, rotate: "110deg", offset: 0.35 }, { scale: 0.08, rotate: "560deg" }], { duration: 980, easing: "linear" });
    await wait(calm ? 300 : 960);
    await appear();
    say("画面を連打！");
    lastTap = performance.now();
    open = true;

    let before = performance.now();
    let levelAt = before;
    while (level < 5 || power < 1 || performance.now() - levelAt < LEVEL_GAP_MS) {
      await wait(80);
      const now = performance.now();
      if (now - lastTap > IDLE_AFTER_MS) setPower(power + (now - before) / 1000 / IDLE_SECONDS);
      before = now;
      if (level < 5 && power >= LEVEL_AT[level] && now - levelAt > LEVEL_GAP_MS) {
        levelAt = now;
        evolve(++level);
      }
    }
    open = false;
    reachMax();
    await wait(MAX_MS);
    try { await pictures; } catch (e) { setMotes(0); fusionSong(false); show("error"); return; }
    await birth();
  }

  // 光の柱から たまごが 回りながら おりてきて、着地で 台座が ひらく
  async function appear() {
    stage.classList.add("has-egg");
    fusionSong(true);
    play("tick", { rate: 0.8 });
    blink(0.35, 520);
    move(el("pillar"), [{ opacity: 1, scale: "1 0" }, { opacity: 1, scale: "1 1", offset: 0.18 }, { opacity: 1, scale: "1 1", offset: 0.5 }, { opacity: 0, scale: "1 1" }], { duration: 1500 });
    move(el("glow"), [{ scale: 0.2, opacity: 1 }, { scale: 1.3, opacity: 1, offset: 0.4 }, { scale: 1 }], { duration: 1200 });
    move(eggBox, [
      { transform: "translateY(-45%) perspective(900px) rotateY(720deg) scale(0.35)", opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { transform: "translateY(0%) perspective(900px) rotateY(0deg) scale(1)", opacity: 1 },
    ], { duration: LAND_MS, easing: "cubic-bezier(.3,.5,.5,1)" });
    move(eggBox.querySelector(".egg__flash"), [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: 1300 });
    move(el("dais"), [{ scale: 0 }, { scale: 1.12, offset: 0.55 }, { scale: 0.97, offset: 0.8 }, { scale: 1 }], { duration: 520, delay: LAND_MS - 60, fill: "backwards" });
    if (calm) return;
    await wait(LAND_MS);
    play("press");
    move(eggBox, [{ scale: "1.16 0.82" }, { scale: "0.93 1.08", offset: 0.35 }, { scale: "1.04 0.97", offset: 0.65 }, { scale: "1 1" }], { duration: 520 });
    sparks(14, 0.55);
    shake(6);
    await wait(260);
  }

  const WORDS = { 2: () => "いいぞ！ もっと連打！", 3: () => type.icon + " " + egg.element + "タイプのたまご！", 4: () => "力があふれてきた！", 5: () => "たまごが覚醒した！" };
  function evolve(now) {
    const art = "/static/themes/fusion/";
    if (now === 2) aura.src = art + "evolution/stardust.webp";
    if (now === 3) {
      eggArt(art + "eggs/" + type.key + ".webp");
      aura.removeAttribute("src");
      stage.dataset.type = type.key;
      document.body.style.setProperty("--type", type.light);
    }
    if (now === 4) aura.src = art + "evolution/" + type.key + "-growth.webp";
    if (now === 5) { eggArt(art + "evolution/" + type.key + "-awakened.webp"); aura.src = art + "aura/" + type.key + ".webp"; }
    stage.dataset.level = now;
    fill(golds, LEVEL_AT[now - 1]);   // たまった区画は 金に
    setMotes(now);
    say(WORDS[now]());
    const strong = now === 3 || now === 5;
    move(eggBox, [{ scale: "1 1" }, { scale: strong ? "0.76 0.8" : "0.88 0.9", offset: 0.3 }, { scale: "1.1 1.12", offset: 0.6 }, { scale: "1 1" }], { duration: 560 });
    move(eggBox.querySelector(".egg__flash"), [{ opacity: 0 }, { opacity: strong ? 1 : 0.6, offset: 0.3 }, { opacity: 0 }], { duration: 560 });
    if (now !== 3) move(aura, [{ opacity: 0, scale: 0.48 }, { opacity: 1, scale: 1.06, offset: 0.75 }, { opacity: 1, scale: 1 }], { duration: 640 });
    move(wave, [{ opacity: 0, scale: 0.3 }, { opacity: 0, scale: 0.35, offset: 0.25 }, { opacity: strong ? 0.9 : 0.6, scale: 0.7, offset: 0.45 }, { opacity: 0, scale: 1.35 }], { duration: 680 });
    move(el("dais"), [{ translate: "0 0" }, { translate: "0 5px", offset: 0.35 }, { translate: "0 0" }], { duration: 300, delay: 200 });
    if (now > 2) { sparks(now * 4, 0.8); shake(now * 1.6); }
    if (window.sfx) window.sfx.mashClear(now - 1);
    if (navigator.vibrate && !calm) navigator.vibrate(20);
  }

  // 満タン:金の翼の台座に 替わり、たまごが 浮き上がる
  function reachMax() {
    stage.classList.add("is-max");
    say("パワー MAX！");
    word.classList.add("word--max");
    if (window.sfx) window.sfx.mashClear("max");
    if (navigator.vibrate && !calm) navigator.vibrate(45);
    const up = (n) => ({ translate: "0 " + n * unit() + "px" });
    move(el("dais-max"), [{ scale: "0.8 0.72" }, { scale: "1.07 1.1", offset: 0.55 }, { scale: "1 1" }], { duration: 480 });
    move(eggBox, [up(0), { ...up(-64), offset: 0.28 }, { ...up(4), offset: 0.76 }, up(0)], { duration: 1000 });
    move(wave, [{ opacity: 0.95, scale: 0.4 }, { opacity: 0, scale: 1.7 }], { duration: 620 });
    sparks(26, 1.05);
    shake(9);
  }

  function tap(x, y) {
    if (!open) return;
    lastTap = performance.now();
    setPower(power + 1 / TAPS);
    move(eggBox, [{ scale: "1.07 0.92" }, { scale: "0.97 1.04", offset: 0.5 }, { scale: "1 1" }], { duration: 130 });
    if (window.sfx) {
      if (window.sfx.ready("tap")) window.sfx.play("tap", { rate: 1 + power * 0.35 });
      if (power < 1) window.sfx.chargeHit(power, 0);
    }
    if (calm) return;
    if (motes) eggParticles.tap(motes, aura.hasAttribute("src") ? aura : null, lastTap);
    sparks(2, 0.45);
    const ring = document.createElement("i");
    ring.className = "ring";
    ring.style.left = x + "px";
    ring.style.top = y + "px";
    document.body.append(ring);
    ring.animate([{ scale: 0.3, opacity: 0.9 }, { scale: 1.5, opacity: 0 }], { duration: 340, easing: "ease-out" }).onfinish = () => ring.remove();
  }
  // 指を 置いた瞬間に 返す(click は 離したとき)。キーボード・読み上げの操作は click で
  el("tap-area").addEventListener("pointerdown", (ev) => tap(ev.clientX, ev.clientY));
  el("tap-area").addEventListener("click", (ev) => {
    if (ev.detail) return;
    const box = eggBox.getBoundingClientRect();
    tap(box.x + box.width / 2, box.y + box.height / 2);
  });

  // 飛んで 消える つぶを 足す(巣か、カードの画面に)
  function fly(className, frames, duration, easing, place = nest) {
    const bit = document.createElement("i");
    bit.className = className;
    place.append(bit);
    bit.animate(frames, { duration, easing }).onfinish = () => bit.remove();
    return bit;
  }
  // 光のつぶ:たまごの まんなかから 飛びちる(inward は まわりから 集まる)。reach は 巣の幅の 何倍まで飛ぶか
  function sparks(count, reach, inward = false) {
    if (calm) return;
    const far = nest.clientWidth * reach;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const go = far * (0.55 + Math.random() * 0.45);
      const here = { translate: "0 0", scale: inward ? 0.3 : 1, opacity: 1 };
      const there = { translate: Math.cos(angle) * go + "px " + (Math.sin(angle) * go - far * 0.1) + "px", scale: inward ? 1 : 0.2, opacity: 0 };
      fly("spark", inward ? [there, here] : [here, there], 420 + Math.random() * 320, inward ? "cubic-bezier(.5,0,.9,.5)" : "cubic-bezier(.1,.7,.3,1)");
    }
  }
  // 葉と 花びら:ふき上がって、ゆれながら 落ちる
  function leaves(count) {
    if (calm) return;
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * innerWidth * 1.1;
      const top = -innerHeight * (0.1 + Math.random() * 0.32);
      const spin = (Math.random() - 0.5) * 900;
      fly(i % 3 ? "leaf" : "leaf leaf--petal", [
        { translate: "0 0", rotate: "0deg", scale: 0.6, opacity: 1, easing: "cubic-bezier(.1,.7,.4,1)" },
        { translate: x * 0.8 + "px " + top + "px", rotate: spin * 0.5 + "deg", scale: 1.3, opacity: 1, offset: 0.3, easing: "ease-in" },
        { translate: x + "px " + innerHeight * 0.45 + "px", rotate: spin + "deg", scale: 1.1, opacity: 0.4 },
      ], 1700 + Math.random() * 900);
    }
  }
  // 画面の 白い光(1秒に3回まで。使うのは たまごが 出るとき・割れるときの 2か所)
  function blink(strength, duration) { move(el("flash"), [{ opacity: 0 }, { opacity: strength, offset: 0.1 }, { opacity: 0 }], { duration }); }
  // 弱まっていく ゆれ(さいごは かならず 元の位置)
  function shake(size) {
    const frames = Array.from({ length: 9 }, (_, i) => {
      const left = (1 - i / 8) ** 2 * size;
      return { translate: Math.sin(i * 2.6) * left + "px " + Math.sin(i * 3.7 + 1) * left * 0.6 + "px" };
    });
    move(nest, frames, { duration: 380, easing: "linear" });
  }

  // ---- 3 たんじょう ----
  // 台座が 沈んで 暗くなる → ヒビから 光が もれる → 光が 集まって 静まる → 割れる
  async function birth() {
    // 誕生の音は 前奏があるので、割れる瞬間に メインの音が重なるように 先に鳴らす
    const lead = window.sfx ? window.sfx.birthLeadMs() : 0;
    say("…生まれる！");
    stage.classList.add("is-hatching");
    setTimeout(() => play("fanfare"), Math.max(0, POP_MS - lead));
    if (window.sfx) window.sfx.duck(true);
    CRACK_AT_MS.forEach((at, i) => setTimeout(() => {
      crackTo([0.36, 0.7, 1][i]);
      stage.dataset.crack = i + 1;
      play("crack", { rate: 1.5 - i * 0.15, volume: 0.6 });
      move(eggBox, [0, -4, 5, -5, 3, 0].map((deg) => ({ rotate: deg * (1 + i * 0.4) + "deg" })), { duration: 340 });
      sparks(3 + i * 2, 0.5);
    }, at));
    setTimeout(() => {
      sparks(26, 1.1, true);
      move(eggBox, [0, -2, 2, -3, 3, -4, 4, -5, 5, -3, 0].map((deg) => ({ rotate: deg + "deg" })), { duration: STILL_AT_MS - CRACK_AT_MS[2] - 380 });
    }, CRACK_AT_MS[2] + 380);
    setTimeout(() => { stage.classList.add("is-still"); say(""); }, STILL_AT_MS);
    await wait(POP_MS);

    stage.classList.add("is-born");
    setMotes(0);
    play("crack");
    fusionSong(false);
    // いつもの曲が もどり終わってから(すぐ呼ぶと、合体中の 小さい音量に 引きもどされる)
    if (window.sfx) setTimeout(() => window.sfx.duck(false), 800);
    if (navigator.vibrate && !calm) navigator.vibrate(60);
    el("born-art").src = egg.image;
    blink(0.95, 780);
    move(eggBox.querySelector(".egg__half--left"), [{ opacity: 1 }, { translate: "-120% 30%", rotate: "-38deg", opacity: 0 }], { duration: 620 });
    move(eggBox.querySelector(".egg__half--right"), [{ opacity: 1 }, { translate: "120% 30%", rotate: "38deg", opacity: 0 }], { duration: 620 });
    move(el("rays"), [{ opacity: 1, scale: 0.6 }, { opacity: 0, scale: 3 }], { duration: 480 });
    move(wave, [{ opacity: 1, scale: 0.4 }, { opacity: 0, scale: 2.6 }], { duration: 900 });
    move(el("burst"), [{ opacity: 0, scale: 1.08 }, { opacity: 0.9, scale: 1, offset: 0.2 }, { opacity: 0.9, offset: 0.45 }, { opacity: 0.35 }], { duration: 2400 });
    move(el("born-art"), [{ scale: 0.25, opacity: 0 }, { scale: 1.08, opacity: 1, offset: 0.6 }, { scale: 1, opacity: 1 }], { duration: 640 });
    sparks(30, 1.1);
    leaves(34);
    shake(14);
    await wait(420);
    say("誕生！");
    await wait(NAME_MS - 420);
    el("fuse-title").textContent = egg.animal + " × " + egg.object + " =";   // 式の こたえが 下の名前
    say(egg.name + "！！");
    sparks(16, 0.9);
    fillCard();
    await wait(CARD_MS - NAME_MS);
    toCard();
  }
  function say(text) {
    word.textContent = text;
    word.classList.toggle("word--name", text.startsWith(egg.name));
    word.classList.remove("word--max");
    if (text) move(word, [{ scale: 0.4, opacity: 0 }, { scale: 1.15, opacity: 1, offset: 0.6 }, { scale: 1 }], { duration: 420 });
  }

  // ---- 4 カード ----
  function fillCard() {
    el("card").dataset.element = egg.element;   // タイプの色(card.css)
    const words = {
      "card-name": egg.name, "card-element-icon": type.icon, "card-element-label": egg.element,
      "card-recipe": egg.animal + " × " + egg.object, "card-desc": egg.description,
      "card-no": "No." + String(egg.no).padStart(4, "0"),
    };
    for (const id in words) el(id).textContent = words[id];
    el("card-img").src = egg.image;
    el("card-img").alt = egg.name + "の絵";
    fillIcons("card-attack", egg.attack, 3, "assets/phone/card-sword.webp");
    fillIcons("card-hp", egg.hp, 5);
    monjanFonts("phone");   // いま入れた 説明文の字
    prepareVideo();
  }
  // 剣・ハートを 枠の数だけ並べ、数だけ 色を付ける(card.js の fillIcons と同じ形)
  function fillIcons(id, count, slots, image) {
    el(id).replaceChildren(...Array.from({ length: slots }, (_, i) => {
      const icon = document.createElement(image ? "img" : "span");
      icon.className = i < count ? "icon on" : "icon";
      if (image) { icon.src = image; icon.alt = ""; } else icon.textContent = "♥\uFE0E";   // スマホで 絵文字に ならないように
      return icon;
    }));
    el(id).setAttribute("role", "img");
    el(id).setAttribute("aria-label", slots + "のうち" + count);
  }
  // 大きな絵が カードの 絵の枠へ 飛びこみ、収まった所で 祝う
  function toCard() {
    const from = el("born-art").getBoundingClientRect();
    show("card");
    play("tick");
    if (calm) return;
    const to = el("card-img").getBoundingClientRect();
    const flying = new Image();
    flying.className = "flying";
    flying.decoding = "sync";
    flying.src = egg.image;
    flying.style.cssText = `left:${to.x}px;top:${to.y}px;width:${to.width}px;height:${to.height}px`;
    el("view-card").append(flying);
    const shift = (from.x + from.width / 2 - to.x - to.width / 2) + "px " + (from.y + from.height / 2 - to.y - to.height / 2) + "px";
    flying.animate([{ translate: shift, scale: from.width / to.width }, { translate: "0 0", scale: 1 }], { duration: 480, easing: "cubic-bezier(.3,.1,.2,1)" })
      .onfinish = () => { flying.remove(); celebrate(); };
    move(el("card"), [{ opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1 }], { duration: 480 });
  }
  // 展示版の カードゲットと同じ祝い方:金の輪・後光・カードのふちから 星・左右の上から 紙ふぶき。どれも カードの うしろ
  function celebrate() {
    const card = el("card");
    const halfW = card.offsetWidth / 2;
    const halfH = card.offsetHeight / 2;
    play("press");
    if (navigator.vibrate) navigator.vibrate(30);
    move(card, [{ scale: 1.045 }, { scale: 0.985, offset: 0.5 }, { scale: 1 }], { duration: 300 });
    move(el("card-get"), [{ scale: 2.2, opacity: 0 }, { scale: 0.92, opacity: 1, offset: 0.7 }, { scale: 1 }], { duration: 320 });
    move(el("card-wave"), [{ opacity: 1, scale: 0.95 }, { opacity: 0, scale: 1.9 }], { duration: 600 });
    move(el("card-rays"), [{ opacity: 1, scale: 1.05 }, {}], { duration: 1000 });
    const stars = 20;
    for (let i = 0; i < stars; i++) {
      const angle = (i + Math.random() * 0.6) / stars * Math.PI * 2;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      const edge = Math.min(halfW / Math.max(Math.abs(x), 0.001), halfH / Math.max(Math.abs(y), 0.001));   // カードのふち
      const far = edge + 50 + Math.random() * 90;
      const turn = (Math.random() - 0.5) * 360 + "deg";
      fly(i % 3 ? "star" : "star star--white", [
        { translate: x * edge * 0.94 + "px " + y * edge * 0.94 + "px", rotate: "0deg", scale: 0.3, opacity: 1 },
        { opacity: 1, offset: 0.65 },
        { translate: x * far + "px " + (y * far + 30) + "px", rotate: turn, scale: 0.7 + Math.random() * 0.6, opacity: 0 },
      ], 850 + Math.random() * 250, "cubic-bezier(.1,.7,.3,1)", el("card-stage"));
    }
    const colors = ["#ffd75a", "#ffb02e", "#fff6c2", "#ff7ab8", "#3ab0ff", "#6ccf4a"];
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const start = side * innerWidth * (0.35 + Math.random() * 0.2);
      const bit = fly("confetti", [
        { translate: start + "px -20px", rotate: "0deg", opacity: 1 },
        { opacity: 1, offset: 0.8 },
        { translate: start - side * innerWidth * Math.random() * 0.45 + "px " + innerHeight * (0.45 + Math.random() * 0.45) + "px", rotate: "1 0.4 0.7 " + (500 + Math.random() * 600) + "deg", opacity: 0 },
      ], 1500 + Math.random() * 700, "ease-in", el("view-card"));
      bit.style.background = colors[i % colors.length];
    }
  }

  // ---- 5 バトルの動画 ----
  const video = el("battle-video");
  function prepareVideo() {
    el("video-retry").hidden = true;
    video.poster = "assets/battle/" + egg.id + ".webp";
    video.src = "assets/battle/" + egg.id + ".mp4";
    video.preload = "auto";
    video.setAttribute("aria-label", egg.name + "がカードバトルで戦う動画(音はありません)");
  }
  video.addEventListener("error", () => { if (video.getAttribute("src")) el("video-retry").hidden = false; });
  el("video-retry").addEventListener("click", () => { prepareVideo(); video.play().catch(() => {}); });
  el("to-battle").addEventListener("click", () => {
    play("press");
    el("end-title").textContent = "いけっ！ " + egg.name + "！";
    el("video-word").textContent = "じゃんけんに勝つと攻撃！ 最後は必殺技「" + egg.specialMove + "」";
    show("end");
    // 音のない動画を すぐ流す。「動きを減らす」・省電力で 止められたときは 再生のボタンから
    if (!calm) video.play().catch(() => {});
  });

  // ---- 6 つづきは パソコンで ----
  const { portfolioUrl, from } = window.MONJAN_SITE;
  const target = new URL("./", location.href);
  if (from) target.searchParams.set("from", from);   // パソコンで開いても 同じ作品ページへ戻れるように
  const link = target.href;
  el("demo-url").textContent = link;
  let copiedTimer = 0;
  el("copy").addEventListener("click", async () => {
    play("press");
    let message = "コピーしたよ！";
    try { await navigator.clipboard.writeText(link); } catch (e) { message = "上のリンクを長押ししてコピーしてね"; }
    clearTimeout(copiedTimer);
    el("copied").textContent = "";
    requestAnimationFrame(() => { el("copied").textContent = message; });
    copiedTimer = setTimeout(() => { el("copied").textContent = ""; }, 4000);
  });
  el("again").addEventListener("click", () => {
    play("press");
    monjanSong.title();
    video.pause();
    swap(() => show("pick"));
  });
  if (portfolioUrl) el("to-portfolio").href = portfolioUrl;
  else el("to-portfolio").remove();
  el("reload").addEventListener("click", () => location.reload());

  // ---- 展示版の紹介の窓 ----
  const full = el("full-version");
  el("open-full").addEventListener("click", () => { play("press"); full.showModal(); });
  full.addEventListener("close", () => play("press"));
  // 窓の外を押したら閉じる(closedby="any")。まだ使えないブラウザでは 窓そのもの(= まわりの暗い所)を押したとき
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    full.addEventListener("click", (ev) => { if (ev.target === full) full.close(); });
  }
})();
