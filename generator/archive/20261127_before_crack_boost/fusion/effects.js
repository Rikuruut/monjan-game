// 森のつむじ風テーマの演出(GSAP と tsParticles)。core.js より前に読む
//
//   - s2・がったい中(s3):葉・花びら・光の粒・風の筋が、うずのふちから らせんを描いて中心へ吸いこまれる(段が上がるほど増える)。
//                         段が上がるたびに、うずが「どくん」と脈打ち、小さな衝撃波が広がる。
//                         段2 で うずの中心に モンスターのたまごが出て、段3・段4 で ヒビが入る(2026年11月26日)
//   - 誕生(s3 → s4):うずと、まわりを回る玉が、加速しながら中心の一点に縮む(卵は どんどん速く ゆれる)→ ピタッと止まる
//                     → 卵が はじけて 殻が飛ぶ
//                     → 風が はじける(白い風の三日月が回りながら広がる)・閃光・衝撃波 → 葉と花びらが舞い、ゆっくり落ちる
//                     → 画面がゆれ、うずが大きく広がって残る → カードが回りながら出る → 名前が1文字ずつ跳ねる
//
// うずの明るさ・玉の公転(--progress / data-level)は style.css の指定のまま。ここでは1回きりの動きだけを足す。
// GSAP が読めないとき・動きを減らす設定のときは何もしない(style.css の CSS の演出で動く)。

(() => {
  if (!window.gsap) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (window.SplitText) gsap.registerPlugin(SplitText);

  // style.css は、<html> に fx が付いているあいだ、誕生の CSS アニメーションを止める(ここで動かすため)
  document.documentElement.classList.add("fx");

  const stage = document.getElementById("stage");
  const $ = (sel) => stage.querySelector(sel);
  const $$ = (sel) => Array.from(stage.querySelectorAll(sel));
  const vortex = $(".vortex");
  const inflow = $(".inflow");
  const point = $(".vortex-point");
  const gust = $(".gust");
  const flash = $(".fx-flash");
  const area = $(".vortex-area");

  // 演出で動かした要素(場面が s4 から変わったら、GSAP が付けた style を消して元に戻す)
  const moved = () => [vortex, point, gust, flash, area, ...$$(".orb"), $("#card"), ...$$(".shock"), ...eggParts];

  // ----------------------------------------------------------------------
  // 吸いこまれる粒(DOM の小さな点。外側を回しながら、中の点を中心へ動かして、らせんを描く)
  // 種類は 葉・花びら・光の粒・風の筋(見た目は style.css の .m-*。葉は少し大きく、風は細長く)
  // ※ 動かすのは GSAP ではなく Web Animations(element.animate)。GSAP は作った要素ごとにスタイルを読み直すので、
  //   誕生の始めに40個まとめて作ると、画面が2秒ほど止まった(2026年11月2日、CPU を4倍遅くして測った)。
  //   element.animate はスタイルを読まず、transform と opacity だけなので GPU 側で動く
  // ----------------------------------------------------------------------
  // 段ごとの、1秒あたりの粒の数(0 まだ / 1 なまえ / 2 絵をかき始めた / 3 半分すぎ / 4 もうすぐ / 5 できた)
  const MOTES_PER_SEC = [0, 4, 7, 11, 16, 22];
  const MOTES_PER_SEC_S2 = 3;
  const MAX_MOTES = 90;
  const MOTE_KINDS = [
    { cls: "m-leaf", w: [12, 18], h: 0.6 },
    { cls: "m-petal", w: [8, 12], h: 1 },
    { cls: "m-light", w: [5, 10], h: 1 },
    { cls: "m-wind", w: [14, 24], h: 0.25 },
  ];
  let moteTimer = null;
  let moteCarry = 0;

  function spawnMote(speed = 1) {
    if (inflow.childElementCount >= MAX_MOTES) return;
    const mote = document.createElement("i");
    const kind = MOTE_KINDS[Math.floor(Math.random() * MOTE_KINDS.length)];
    mote.className = "mote " + kind.cls;
    inflow.appendChild(mote);
    const size = gsap.utils.random(kind.w[0], kind.w[1]);
    mote.style.width = size + "px";
    mote.style.height = size * kind.h + "px";
    const start = gsap.utils.random(0, 360);
    const turn = gsap.utils.random(150, 240);
    const radius = gsap.utils.random(250, 330);
    const tilt = kind.cls === "m-wind" ? 90 : gsap.utils.random(0, 360);
    const ms = gsap.utils.random(1100, 1800) / speed;
    const easeIn = "cubic-bezier(.55, .085, .68, .53)";   // だんだん速く(GSAP の power2.in に近い)
    // うずと同じ時計回りに回りながら、中心へ近づくほど速くなる。
    // 回る(うずの中心が軸)・中心へ動く・自分の向き(粒の真ん中が軸)を1つの transform にまとめてある。
    // ※ 2026年11月9日:それまでは外の span を回し、中の i を動かしていた(要素2つ・動き3つ)。
    //   同じ長さ・同じ速さの変化なので、まとめても通り道は同じ。粒が多い「もうすぐ」で軽くなる
    const at = (angle, distance, scale) =>
      `rotate(${angle}deg) translate(calc(-50% + ${distance}px), -50%) ` +
      `translate(50%, 50%) rotate(${tilt}deg) scale(${scale}) translate(-50%, -50%)`;
    mote.animate(
      [{ transform: at(start, radius, 1) }, { transform: at(start + turn, 8, 0.3) }],
      { duration: ms, easing: easeIn, fill: "both" },
    ).onfinish = () => mote.remove();
    mote.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: ms, fill: "both" });
  }

  function startMotes() {
    stopMotes();
    const tickMs = 100;
    moteTimer = setInterval(() => {
      const scene = stage.dataset.scene;
      const level = Number(stage.dataset.level || 0);
      const rate = scene === "s3" ? (MOTES_PER_SEC[level] || 0) : scene === "s2" ? MOTES_PER_SEC_S2 : 0;
      moteCarry += rate * tickMs / 1000;
      const n = Math.floor(moteCarry);
      moteCarry -= n;
      for (let i = 0; i < n; i++) spawnMote();
    }, tickMs);
  }

  function stopMotes() {
    clearInterval(moteTimer);
    moteTimer = null;
    moteCarry = 0;
  }

  function clearMotes() {
    inflow.replaceChildren();   // 要素を消せば、その動き(element.animate)も止まる
  }

  // ----------------------------------------------------------------------
  // 舞い散る 葉と花びら(tsParticles。ゆれて回りながら、ゆっくり落ちる)
  // ----------------------------------------------------------------------
  const svg = (viewBox, body) =>
    "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`);
  const petalSvg = (fill) => svg("0 0 24 24", `<path d="M12 2 C20 6 20 18 12 22 C4 18 4 6 12 2Z" fill="${fill}"/>`);
  const leafSvg = (fill) => svg("0 0 40 24",
    `<path d="M2 12 C10 0 30 0 38 12 C30 24 10 24 2 12Z" fill="${fill}"/><path d="M5 12 H35" stroke="#173A2E" stroke-width="1.6" opacity=".4"/>`);
  const sparkSvg = (fill) => svg("0 0 24 24", `<path d="M12 0 L15 9 L24 12 L15 15 L12 24 L9 15 L0 12 L9 9Z" fill="${fill}"/>`);

  let shards = null;
  async function initParticles() {
    if (!window.tsParticles) return;
    if (window.loadFull) await loadFull(tsParticles);
    shards = await tsParticles.load({
      id: "fx-shards",
      options: {
        fullScreen: { enable: false },
        background: { color: "transparent" },
        detectRetina: true,
        fpsLimit: 60,
        particles: {
          number: { value: 0 },
          shape: {
            type: "image",
            options: {
              image: [
                { src: leafSvg("#6CC04A"), width: 40, height: 24 },
                { src: leafSvg("#3F8F4A"), width: 40, height: 24 },
                { src: leafSvg("#9FD86C"), width: 40, height: 24 },
                { src: petalSvg("#F7A8C4"), width: 24, height: 24 },
                { src: petalSvg("#FFF8E6"), width: 24, height: 24 },
                { src: sparkSvg("#FFE9A8"), width: 24, height: 24 },
              ],
            },
          },
          size: { value: { min: 12, max: 24 } },
          opacity: { value: 1 },
          rotate: { value: { min: 0, max: 360 }, direction: "random", animation: { enable: true, speed: 30 } },
          wobble: { enable: true, distance: 30, speed: { min: -15, max: 15 } },
          // 向きを決めないと、それぞれ ばらばらの向きへ飛ぶ(中心から放射状に広がり、勢いが落ちると ゆっくり落ちる)
          move: {
            enable: true,
            direction: "none",
            speed: { min: 18, max: 46 },
            decay: 0.05,
            gravity: { enable: true, acceleration: 6 },
            outModes: { default: "destroy" },
          },
          life: { count: 1, duration: { value: { min: 2.2, max: 3.2 } } },
        },
      },
    });
  }
  // 準備ができたら、使うときまで描くのを止めておく
  const particlesReady = initParticles()
    .then(() => { if (shards && typeof shards.pause === "function") shards.pause(); })
    .catch((e) => console.error("葉と花びらの準備に失敗しました", e));

  // 舞台の座標で、canvas に粒を足す
  function addParticleAt(container, host, x, y) {
    const canvas = host.querySelector("canvas");
    if (!container || !canvas || !host.offsetWidth) return;
    const ratio = canvas.width / host.offsetWidth;
    container.particles.addParticle({ x: x * ratio, y: y * ratio });
  }

  // 葉と花びらが消えたら、描くのを止める(粒が0でも、動かしたままだと毎フレーム描き直すため)
  const SHARD_LIFE_MS = 3400;
  let shardTimer = null;

  // count:葉と花びらの数(がったい中の連打のパワーで 60〜120)
  function burstShards(count = 60) {
    const host = $("#fx-shards");
    if (!shards) return;
    clearTimeout(shardTimer);
    if (typeof shards.play === "function") shards.play();
    shardTimer = setTimeout(() => { if (typeof shards.pause === "function") shards.pause(); }, SHARD_LIFE_MS);
    const cx = area.offsetLeft + area.offsetWidth / 2;
    const cy = area.offsetTop + area.offsetHeight / 2;
    for (let i = 0; i < count; i++) {
      addParticleAt(shards, host, cx + gsap.utils.random(-20, 20), cy + gsap.utils.random(-20, 20));
    }
  }

  // 衝撃波の輪を1つ広げる
  function shockwave(el, { scale = 4, duration = 1, delay = 0 } = {}) {
    return gsap.fromTo(el, { opacity: 1, scale: 0.1 }, { opacity: 0, scale, duration, delay, ease: "power2.out" });
  }

  // ----------------------------------------------------------------------
  // がったい中:段が上がるたびに「どくん」
  // ----------------------------------------------------------------------
  stage.addEventListener("levelchange", (ev) => {
    const { level, prev } = ev.detail;
    if (stage.dataset.scene !== "s3" || level <= prev || level >= 5) return;
    // 終わったら style を消す(残ると、s4 の CSS の大きさより優先されてしまう)
    gsap.timeline({ onComplete: () => gsap.set(vortex, { clearProps: "transform" }) })
      .to(vortex, { scale: 1.08, duration: 0.14, ease: "power2.out" })
      .to(vortex, { scale: 1, duration: 0.7, ease: "elastic.out(1, 0.45)" });
    shockwave($(".shock-2"), { scale: 2.4, duration: 0.8 });
    for (let i = 0; i < 8 + level * 3; i++) spawnMote(1.4);
    // 段ごとの嵐(段がとんだときは、いまの段の分だけ)。雲・暗さ・雨を なめらかに寄せ、続く天気を 段の強さにする
    easeWeather();
    const show = LEVEL_SHOWS[level];
    if (show) show();
    eggLevel(level, prev);
    startWeather(level);
  });

  // ----------------------------------------------------------------------
  // がったい中:進むほど 天気が悪くなり、嵐の雷で生まれる(2026年11月16日。依頼者と決めた。音は足さない・本格的な嵐)
  //   段ごとの 雲・暗さ・雨 は style.css の静的な指定。ここは 段が上がった瞬間の見せ場と、段のあいだ続く 風・稲光・落雷
  //   1 なまえ       … 雲がかかる。写真と動物の玉が ぽわっと ふくらむ
  //   2 絵をかき始めた … 突風(風の筋が走りぬけ、画面のふちが緑に光る)。小雨。このあと 風の筋が 流れ続ける
  //   3 半分すぎ     … 大雨。遠くの稲光(雲の奥が光る)が ときどき
  //   4 もうすぐ     … 「もうすぐ!」+ うずへ 大きな落雷。このあと 2〜3.5秒ごとに落雷(うず と 画面のあちこち)・鼓動
  //   誕生(birth)  … うずへ 特大の落雷 → はじける → 雲と雨が消え(s4 の CSS)、上から光の筋が差しこむ
  //   動かすのは 位置・大きさ・回転・透明度だけ。光の点滅は 1秒に3回以下(落雷どうしは 2秒以上あける)
  // ----------------------------------------------------------------------
  const orbs = $$(".orb");
  const gales = $$(".gale");
  const edgeGlow = $(".edge-glow");
  const soonBanner = $(".soon-banner");
  const dim = $(".dim");
  const clouds = $(".clouds");
  const cloudFlash = $(".cloud-flash");
  const rains = $$(".rain");
  const bolts = $$(".bolt");
  const sunBreak = $(".sun-break");
  const land = $(".land");
  const sceneArt = $(".scene-art");
  const halo = $(".vortex-halo");
  const groundGlow = $(".ground-glow");
  const weatherLayers = [clouds, dim, ...rains];
  const showParts = [...orbs, ...gales, edgeGlow, soonBanner, cloudFlash, ...bolts, sunBreak, flash, ...weatherLayers, halo, groundGlow];
  // 消すのは 動かした transform と opacity だけ(風の筋の top など、HTML に書いた style は残す)
  const clear = (targets) => () => gsap.set(targets, { clearProps: "transform,opacity" });

  // 段が変わると style.css の 雲・暗さ・雨 が一気に変わるので、前の段の値から 1.2秒で寄せる(終わったら CSS の値のまま)。
  // ※ 雲と雨は CSS アニメーションで transform を使っているので、ここで動かすのは 透明度だけ
  const shownOpacity = new Map();
  function easeWeather() {
    weatherLayers.forEach((layer) => {
      gsap.killTweensOf(layer, "opacity");
      gsap.set(layer, { clearProps: "opacity" });
      const target = Number(getComputedStyle(layer).opacity);
      const from = shownOpacity.get(layer) ?? 0;
      shownOpacity.set(layer, target);
      if (from !== target) gsap.fromTo(layer, { opacity: from }, { opacity: target, duration: 1.2, ease: "power2.out", onComplete: clear(layer) });
    });
  }

  // 画面をゆらす(うずの まわり と 森の手前。背景の絵は #stage にあるので 動かない)
  // 2026年11月16日:依頼者の希望で 強くした(落雷 9〜22px → 20〜42px、0.4 → 0.5秒、大きいほど 少し回る)。
  // 強い揺れの最中に 弱い揺れ(連打)が来ても、強いほうを 消さない
  let shakeUntil = 0;
  let shakePx = 0;
  function shakeScene(px) {
    const now = performance.now();
    if (now < shakeUntil && px < shakePx) return;
    const duration = px >= 10 ? 0.5 : 0.25;
    shakeUntil = now + duration * 1000;
    shakePx = px;
    const turn = Math.min(1, px / 40);   // 回転(度)
    gsap.killTweensOf([land, sceneArt], "x,y,rotation");
    gsap.timeline({ onComplete: clear([land, sceneArt]) })
      .to([land, sceneArt], {
        keyframes: {
          x: [0, -px, px * 0.8, -px * 0.55, px * 0.35, -px * 0.15, 0],
          y: [0, px * 0.6, -px * 0.5, px * 0.35, -px * 0.2, 0, 0],
          rotation: [0, -turn, turn * 0.7, -turn * 0.4, turn * 0.2, 0, 0],
        },
        duration,
        ease: "none",
      });
  }

  // 風の筋を1本 走らせる(6本を順に使い回す)
  let galeIndex = 0;
  function blowGale(delay = 0) {
    const gale = gales[galeIndex++ % gales.length];
    gsap.killTweensOf(gale);
    gsap.timeline({ delay, onComplete: clear(gale) })
      .fromTo(gale,
        { x: 1920, y: gsap.utils.random(-50, 50), rotation: -14, opacity: 0, scaleX: 0.6 },
        { x: -600, opacity: 1, scaleX: 1.2, duration: gsap.utils.random(0.45, 0.65), ease: "power2.in" })
      .to(gale, { opacity: 0, duration: 0.12 }, ">-0.12");
  }

  // 効果音(sound.js。?sound=0 や Howler がないときは 鳴らさない)。rate で 少し高さを変えて、同じ音の くり返しに聞こえないように
  const sound = (name, options) => { if (window.sfx) window.sfx.play(name, options); };

  // 遠くの稲光:雲の奥が 2回 ちらつく(落雷より弱い光。上のほうだけ)。withSound:遠くのゴロゴロも鳴らす(落雷の中から呼ぶときは 鳴らさない)
  function distantGlow(withSound = true) {
    if (withSound) sound("rumble", { rate: gsap.utils.random(0.85, 1.1) });
    gsap.killTweensOf(cloudFlash);
    gsap.timeline({ onComplete: clear(cloudFlash) })
      .to(cloudFlash, { opacity: 0.7, duration: 0.06 })
      .to(cloudFlash, { opacity: 0.15, duration: 0.1 })
      .to(cloudFlash, { opacity: 0.5, duration: 0.05 })
      .to(cloudFlash, { opacity: 0, duration: 0.45, ease: "power2.out" });
  }

  // ジグザグの稲妻の形(上の はしの startX から (x, y) まで)。spread:横のゆれ幅。
  // startX を省くと、上の はしの どこからでも(落ちる先から 遠すぎると ほぼ横になるので ±700px まで)
  function boltPath(x, y, spread, startX = gsap.utils.clamp(60, 1860, x + gsap.utils.random(-700, 700))) {
    const steps = 9;
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const jitter = i === 0 || i === steps ? 0 : gsap.utils.random(-spread, spread) * (1 - t * 0.5);
      points.push([startX + (x - startX) * t + jitter, -30 + (y + 30) * t]);
    }
    return points;
  }
  const toD = (points) => "M" + points.map(([px, py]) => `${px.toFixed(0)} ${py.toFixed(0)}`).join(" L");
  // 稲妻1本(<g class="bolt"> の 光のにじみ と 芯)に 同じ形を入れる
  const setBolt = (bolt, d) => bolt.querySelectorAll("path").forEach((path) => path.setAttribute("d", d));

  const FLASH_GAP_MS = 500;
  let lastFlashAt = -Infinity;

  // 落雷:稲妻が 一瞬光って 1回 ちらつき 消える・画面が白く光る(1回)・雲の奥も光る・ゆれ。
  // onVortex:うずに落ちる(うずが どくん・衝撃波・粒)。big:誕生の 特大の落雷
  function strike({ onVortex = false, big = false } = {}) {
    const x = onVortex ? 960 : gsap.utils.random(0, 1) < 0.5 ? gsap.utils.random(140, 640) : gsap.utils.random(1280, 1780);
    const y = onVortex ? 520 : gsap.utils.random(700, 840);
    const main = boltPath(x, y, big ? 90 : 60);
    setBolt(bolts[0], toD(main));
    // 枝わかれ:幹の途中から 斜め下へ 短く
    const from = main[gsap.utils.random(2, 5, 1)];
    const branch = [from];
    for (let i = 1; i <= 4; i++) branch.push([from[0] + i * gsap.utils.random(20, 45) * (x > 960 ? 1 : -1), from[1] + i * gsap.utils.random(30, 50)]);
    setBolt(bolts[1], toD(branch));
    // 特大のときは もう1本(うずへ 別の向きから)
    setBolt(bolts[2], big ? toD(boltPath(x, y, 70)) : "");
    const used = big ? bolts : bolts.slice(0, 2);
    gsap.killTweensOf(bolts);
    // 特大は 太く(style.css の .bolt-big)
    bolts.forEach((bolt) => bolt.classList.toggle("bolt-big", big));
    gsap.set(bolts, { opacity: 0 });
    gsap.timeline({ onComplete: () => gsap.set(bolts, { clearProps: "opacity" }) })
      .to(used, { opacity: 1, duration: 0.04 })
      .to(used, { opacity: 0.25, duration: 0.06 })
      .to(used, { opacity: 1, duration: 0.04 })
      .to(used, { opacity: 0, duration: big ? 0.5 : 0.3, ease: "power2.in" });
    // 画面ぜんたいの白い光は、前の光から FLASH_GAP_MS 以上あいたときだけ(嵐・パワー MAX・誕生が重なっても 1秒に3回を こえない)
    if (performance.now() - lastFlashAt >= FLASH_GAP_MS) {
      lastFlashAt = performance.now();
      gsap.killTweensOf(flash);
      gsap.timeline({ onComplete: clear(flash) })
        .fromTo(flash, { opacity: 0 }, { opacity: big ? 0.8 : 0.45, duration: 0.05 })
        .to(flash, { opacity: 0, duration: big ? 0.6 : 0.4, ease: "power2.out" });
    }
    distantGlow(false);
    // 特大はいちばん大きく 低めに、ふつうは 少し小さく 高さをばらつかせる
    sound("thunder", big ? { rate: 0.85, volume: 1 } : { rate: gsap.utils.random(0.9, 1.12), volume: onVortex ? 0.95 : 0.75 });
    shakeScene(big ? 42 : onVortex ? 30 : 20);
    if (onVortex) {
      // 特大(誕生)のときは、うずは birth() が縮めるので ここでは動かさない
      if (!big) gsap.timeline({ onComplete: () => gsap.set(vortex, { clearProps: "transform" }) })
        .to(vortex, { scale: big ? 1.18 : 1.1, duration: 0.1, ease: "power2.out" })
        .to(vortex, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.4)" });
      shockwave($(".shock-2"), { scale: big ? 3.4 : 2.6, duration: 0.8 });
      for (let i = 0; i < (big ? 24 : 12); i++) spawnMote(2);
    }
  }

  const LEVEL_SHOWS = {
    1() {
      // 玉の大きさは style.css が --progress で決めているので、いまの大きさからの相対で ふくらませて戻す
      gsap.timeline({ onComplete: clear(orbs) })
        .to(orbs, { scale: "+=0.18", duration: 0.2, ease: "power2.out" })
        .to(orbs, { scale: "-=0.18", duration: 0.7, ease: "elastic.out(1, 0.4)" });
    },
    2() {
      // 突風:風の筋が 少しずつ ずれて 走りぬけ、画面のふちが 緑に ふわっと光る(1回)
      gales.forEach((_, i) => blowGale(i * 0.09));
      sound("gust");
      gsap.timeline({ onComplete: clear(edgeGlow) })
        .to(edgeGlow, { opacity: 1, duration: 0.25, ease: "power2.out" })
        .to(edgeGlow, { opacity: 0, duration: 0.9, ease: "power2.in" });
      shakeScene(14);
    },
    3() {
      distantGlow();
      shockwave($(".shock-1"), { scale: 3, duration: 0.9, delay: 0.1 });
      for (let i = 0; i < 20; i++) spawnMote(1.8);
    },
    4() {
      // 「もうすぐ!」:1文字ずつ 上から はねて出て、少し見せて 消える
      gsap.killTweensOf(soonBanner);
      gsap.set(soonBanner, { opacity: 1 });
      if (window.SplitText) {
        const split = SplitText.create(soonBanner, { type: "chars" });
        gsap.from(split.chars, { y: -90, scale: 0.3, opacity: 0, duration: 0.5, ease: "back.out(3)", stagger: 0.06 });
        gsap.to(soonBanner, {
          opacity: 0, scale: 1.15, duration: 0.4, delay: 1.5, ease: "power2.in",
          onComplete: () => { split.revert(); clear(soonBanner)(); },
        });
      } else {
        gsap.fromTo(soonBanner, { scale: 0.4 }, { scale: 1, duration: 0.5, ease: "back.out(3)" });
        gsap.to(soonBanner, { opacity: 0, duration: 0.4, delay: 1.5, onComplete: clear(soonBanner) });
      }
      strike({ onVortex: true });
      startBeat();
    },
  };

  // ----------------------------------------------------------------------
  // モンスターのたまご(2026年11月26日。依頼者と決めた。途中の絵の丸い窓の代わり。元は archive/20261126_before_egg/、
  // 大きさ・ヒビ・跳ねる・出方の調整の前は archive/20261126_before_egg_tune/)
  //   段2 … 中心の光が ぎゅっと集まり、卵の形の白い光が 灯って ふくらむ → 光がうすれて 卵の色が見え、ふわっと下りて 着地 → 跳ねはじめる
  //   ずっと … ぴょこぴょこ跳ねる。進むほど 高く・速く(段4 では ときどき 2連続)
  //   ヒビ … 1つの網で、長さは style.css が --progress で決める(進捗と いつも同じ)。
  //          段3(幹が伸びはじめる)・段4(割れ線に とどく)に入った瞬間だけ ピシッと ゆれて 音・かけら
  //   段4 … もうすぐ の鼓動で ふくらむ
  //   誕生 … うずが縮むあいだ どんどん速く ゆれて つぶれる → はじけて 上の殻は上へ・下の殻は下へ・かけらが 弧を描いて飛ぶ
  //   見える・ヒビの長さ・光の強さは style.css の静的な指定。ここは 動きだけ(終わったら style を消す)
  //   動かす要素を分けて 取り合わないようにしている:.egg = 出る・鼓動 / .egg-hop = 跳ねる / .egg-body = ゆれる
  //   段がとんだとき(開発者メニューなど)は、とばした段の動きを 順に まとめて見せる
  // ----------------------------------------------------------------------
  const egg = $(".egg");
  const eggHop = $(".egg-hop");
  const eggShadow = $(".egg-shadow");
  const eggBody = $(".egg-body");
  const eggGlow = $(".egg-glow");
  const eggFlash = $(".egg-flash");
  const eggTop = $(".egg-top");
  const eggBottom = $(".egg-bottom");
  const eggWhole = $(".egg-whole");   // 割れる前の 1枚の絵(つなぎ目かくし。割れる瞬間に消す)
  const eggShards = $$(".egg-shards i");
  const cracks = $(".cracks");
  const eggParts = [egg, eggHop, eggShadow, eggBody, eggGlow, eggFlash, eggTop, eggBottom, eggWhole, cracks, ...eggShards];
  const caption = $(".peek-caption-text");
  const eggVisible = () => stage.dataset.scene === "s3" && Number(stage.dataset.level || 0) >= 2;
  // いまの進み具合(0〜1。core.js が #stage に書く --progress)
  const progressNow = () => Number(stage.style.getPropertyValue("--progress")) || 0;
  // かけらの飛び出す所(.egg-shards の中心 = うずの中心 からの px)。ヒビの上の先 と 割れ線に とどいた所
  const crackTopAt = [13, -140];
  const crackSplitAt = [33, -28];

  // ----- ヒビ:卵の上から入り、枝分かれして 下まで広がる(2026年11月26日。依頼者と決めた)-----
  //   幹(固定):上の先から 割れ線(殻を上下に分ける ジグザグ。HTML の clipPath と同じ形で 固定)まで。進捗 0.50〜0.66
  //   割れ線(固定):幹の先から 左右へ。0.66〜0.80 → 誕生で そこから割れる
  //   上の枝(ランダム):幹の ちがう点から 2〜3本、ななめ下・外向きに 長めに
  //   下の枝(ランダム):割れ線の 左・真ん中・右の点から 1本ずつ、下へ(卵の下のほうまで とどく)
  //   孫の枝:ときどき 1本(ランダムを 控えめにして、ごちゃつかないように。3代目は 出さない)
  //   どの枝も 生える点に ヒビが とどいた進捗から伸び、1.00 までに 伸びきる。伸び方(長さ)は style.css が --progress で決める。
  //   座標は 卵の SVG(220×280)。その前(上半分だけ・よく曲がる枝)は archive/20261126_before_egg_lower/、
  //   その前(割れ線ごと ランダム)は archive/20261126_before_egg_tree/
  const SVG_NS = "http://www.w3.org/2000/svg";
  const crackGlows = $(".crack-glows");
  const crackCores = $(".crack-cores");
  const R = gsap.utils.random;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const fmt = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const toPath = (list) => "M" + list.map(fmt).join(" L");
  // 卵の SVG の点 → うずの中心からの px(卵は 280×358 で 中心が (110, 140))
  const toStage = ([sx, sy]) => [(sx - 110) * 280 / 220, (sy - 140) * 358 / 280];
  const TRUNK = [[120, 28], [112, 50], [126, 70], [114, 92], [132, 106], [136, 118]];
  const TRUNK_AT = [0.5, 0.16];
  // 割れ線(HTML の #egg-clip-top / -bottom と同じ点)。幹の先 (136, 118) から 左右へ
  const SPLIT_RIGHT = [[136, 118], [160, 144], [184, 120], [220, 138]];
  const SPLIT_LEFT = [[136, 118], [112, 148], [88, 120], [62, 146], [40, 122], [0, 140]];
  const SPLIT_AT = [0.66, 0.14];
  // 下の枝が 生える 割れ線の点(左・真ん中・右から 1つずつ選ぶ)
  const LOWER_STARTS = [[[62, 146], [40, 122]], [[112, 148], [88, 120]], [[160, 144], [184, 120]]];
  // 網の点と、その点に ヒビが とどく進捗(連打のヒビは とどいた点からだけ 生やす)
  let crackNodes = [];

  // ヒビ1本(光のにじみ と 芯)を足す。tap:連打のヒビ(進捗とは別に その場で描き伸ばす)
  function addCrackPath(d, { from = 0, span = 1, tap = false } = {}) {
    return [crackGlows, crackCores].map((group, i) => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("class", (i ? "crack-core" : "crack-glow") + (tap ? " tap" : ""));
      path.setAttribute("pathLength", "1");
      path.setAttribute("d", d);
      if (!tap) path.setAttribute("style", `--from:${from.toFixed(3)};--span:${span.toFixed(3)}`);
      group.appendChild(path);
      return path;
    });
  }

  // start から angle の向きへ 少しだけ曲がりながら のびる 枝の点(bend:1歩ごとの 曲がりの大きさ)
  function branchFrom(start, angle, steps, [minLen, maxLen], bend = 0.25) {
    let [x, y] = start;
    const list = [start];
    for (let i = 0; i < steps; i++) {
      angle += R(-bend, bend);
      const length = R(minLen, maxLen);
      x += Math.cos(angle) * length;
      y += Math.sin(angle) * length;
      list.push([x, y]);
    }
    return list;
  }

  // 線(点の並び)を 進捗 from〜from+span で伸ばすとして 足し、点ごとに とどく進捗を 覚える
  function addGrowing(points, from, span) {
    addCrackPath(toPath(points), { from, span });
    points.forEach((p, i) => crackNodes.push({ p, at: from + (span * i) / (points.length - 1) }));
  }

  // 点 start(そこに ヒビが とどく進捗 at)から 枝を1本。1.00 までに 伸びきるよう span を おさえる
  function addBranch(start, at, angle, steps, lengths, spanRange) {
    const points = branchFrom(start, angle, steps, lengths);
    const from = Math.min(at + R(0.01, 0.03), 0.95);
    const span = Math.min(R(spanRange[0], spanRange[1]), 1 - from);
    addGrowing(points, from, span);
    return { points, from, span, angle };
  }

  // 孫の枝:ときどき 1本。親の途中から、親の向きから 20〜40度 ずらして 短く
  function maybeTwig(parent, chance) {
    if (Math.random() >= chance) return;
    const i = Math.floor(R(1, parent.points.length - 1));
    const at = parent.from + (parent.span * i) / (parent.points.length - 1);
    const angle = parent.angle + (Math.random() < 0.5 ? 1 : -1) * R(0.35, 0.7);
    addBranch(parent.points[i], at, angle, 2, [10, 15], [0.06, 0.08]);
  }

  function buildCracks() {
    crackGlows.replaceChildren();
    crackCores.replaceChildren();
    crackNodes = [];
    addGrowing(TRUNK, ...TRUNK_AT);
    addGrowing(SPLIT_RIGHT, ...SPLIT_AT);
    addGrowing(SPLIT_LEFT, ...SPLIT_AT);

    // 上の枝:幹の ちがう点から 2〜3本。幹の ジグザグの 出っぱった側へ(右に出た点 → 右へ)、ななめ下に
    const picks = gsap.utils.shuffle([1, 2, 3, 4]).slice(0, Math.round(R(2, 3)));
    picks.forEach((i) => {
      const start = TRUNK[i];
      const side = start[0] > 120 ? 1 : -1;
      const down = R(0.3, 0.8);   // 横から 下へ 何ラジアン
      const angle = side > 0 ? down : Math.PI - down;
      const at = TRUNK_AT[0] + (TRUNK_AT[1] * i) / (TRUNK.length - 1);
      maybeTwig(addBranch(start, at, angle, 3, [16, 24], [0.12, 0.15]), 0.5);
    });

    // 下の枝:割れ線の 左・真ん中・右から 1本ずつ、下へ(外側の枝は 少し外へ ひらく)
    LOWER_STARTS.forEach((choices, region) => {
      const start = pick(choices);
      // 割れ線の その点に ヒビが とどく進捗(幹の先からの 道のりの 割合で だいたい)
      const line = start[0] >= 136 ? SPLIT_RIGHT : SPLIT_LEFT;
      const index = line.findIndex(([x, y]) => x === start[0] && y === start[1]);
      const at = SPLIT_AT[0] + (SPLIT_AT[1] * index) / (line.length - 1);
      const angle = Math.PI / 2 + (region - 1) * -0.35 + R(-0.2, 0.2);
      maybeTwig(addBranch(start, at, angle, Math.round(R(3, 4)), [20, 28], [0.14, 0.18]), 0.5);
    });

    tapCount = 0;
    tapCracks = 0;
  }

  // ----- 連打で ヒビが入る(2026年11月26日)-----
  //   卵が出ているあいだ、TAP_CRACK_EVERY 回 押すごとに 細いヒビが 1本 ピシッと入る(TAP_CRACK_MAX 本まで。減らない。新しい卵で 消える)。
  //   いまの進捗で もう とどいている ヒビの点から 枝分かれする(まだ ヒビがなければ 上の先から)
  const TAP_CRACK_EVERY = 5;
  const TAP_CRACK_MAX = 16;
  let tapCount = 0;
  let tapCracks = 0;
  function tapCrack() {
    if (tapCracks >= TAP_CRACK_MAX) return;
    tapCracks += 1;
    const p = progressNow();
    const reached = crackNodes.filter((node) => node.at <= p);
    const start = reached.length ? reached[Math.floor(Math.random() * reached.length)].p : TRUNK[0];
    const points = branchFrom(start, R(0, Math.PI * 2), Math.round(R(2, 3)), [10, 18]);
    // 連打のヒビの点からも 次の連打のヒビが 生える
    points.forEach((pt) => crackNodes.push({ p: pt, at: 0 }));
    const paths = addCrackPath(toPath(points), { tap: true });
    gsap.fromTo(paths, { strokeDashoffset: 1.02 }, {
      strokeDashoffset: 0, duration: 0.18, ease: "power2.out",
      onComplete: () => gsap.set(paths, { clearProps: "strokeDashoffset" }),
    });
    rattleEgg(0.35, 0.22);
    const [sx, sy] = toStage(start);
    flyShard(eggShards[Math.floor(Math.random() * 8)], sx, sy, 0.35);
    sound("crack", { volume: 0.25, rate: R(1.4, 1.7) });
  }
  buildCracks();   // 最初の卵の形(出るたびに eggAppear が 作り直す)

  const APPEAR_SECONDS = 2.0;   // 出る演出の長さ(この あとに ピシッ を続ける)
  const eggCalls = new Set();

  function eggLevel(level, prev) {
    let at = 0;
    const later = (fn) => {
      const call = gsap.delayedCall(at, () => { eggCalls.delete(call); if (eggVisible()) fn(); });
      eggCalls.add(call);
    };
    // 出るのは 遅らせない(段2 になった瞬間に CSS が卵を見せるので、同じコマで 隠してから 出す。ちらつかないように)
    if (prev < 2 && level >= 2) { eggAppear(); at = APPEAR_SECONDS; }
    if (prev < 3 && level >= 3) { later(crackSmall); at += 0.6; }
    if (prev < 4 && level >= 4) later(crackBig);
  }

  // ひとことが はずむ(文は style.css が 段で変える)
  function popCaption() {
    gsap.fromTo(caption, { scale: 0.6, y: 10 },
      { scale: 1, y: 0, duration: 0.5, ease: "back.out(3)", overwrite: "auto", onComplete: clear(caption) });
  }

  // 卵が出る:中心の光が ぎゅっと集まる → 卵の形の白い光が 灯って ふくらむ → 光がうすれて 卵の色が見えてくる
  //   → 少し浮いたところから ふわっと下りて 着地で つぶれる → 跳ねはじめる。影も いっしょに ふくらむ
  function eggAppear() {
    buildCracks();
    // 殻の絵:タイプが もう分かっていれば その絵、まだなら 無地の卵
    setEggArt(stage.dataset.eggType || "base");
    stopHops();
    appearing = true;
    gsap.killTweensOf([egg, eggGlow, core, eggFlash, eggHop, eggShadow]);
    // 最初のコマから 隠しておく
    gsap.set(egg, { opacity: 0, scale: 0.4 });
    gsap.set(eggFlash, { opacity: 1 });
    gsap.set(eggHop, { y: -46 });
    gsap.set(eggShadow, { scale: 0, opacity: 0 });
    if (eggTl) eggTl.kill();
    eggTl = gsap.timeline({
      onComplete: () => {
        appearing = false;
        clear([egg, eggGlow, core, eggHop, eggShadow])();
        gsap.set(eggFlash, { clearProps: "opacity" });
        startHops(0.4);
      },
    })
      // 中心の光の大きさは style.css が --progress で決めているので、いまの大きさからの相対で
      .to(core, { scale: "+=0.7", duration: 0.45, ease: "power2.in" }, 0)
      .to(core, { scale: "-=0.7", duration: 0.7, ease: "power2.out" }, 0.45)
      .to(egg, { opacity: 1, scale: 0.75, duration: 0.45, ease: "power2.out" }, 0.25)
      .to(egg, { scale: 1, duration: 0.75, ease: "power2.out" }, 0.7)
      .to(eggFlash, { opacity: 0, duration: 0.8, ease: "power1.inOut" }, 0.75)
      .fromTo(eggGlow, { scale: 2 }, { scale: 1, duration: 1.0, ease: "power2.out" }, 0.45)
      .to(eggHop, { y: 0, duration: 0.45, ease: "power2.in" }, 1.05)
      .to(eggShadow, { scale: 1, opacity: 1, duration: 0.45, ease: "power2.in" }, 1.05)
      .to(eggHop, { scaleX: 1.1, scaleY: 0.88, duration: 0.07, ease: "power2.out" }, 1.5)
      .to(eggHop, { scaleX: 1, scaleY: 1, duration: 0.4, ease: "elastic.out(1, 0.5)" }, 1.57)
      .add(() => {
        shockwave($(".shock-1"), { scale: 2.2, duration: 0.9 });
        for (let i = 0; i < 14; i++) spawnMote(1.8);
        sound("tick", { rate: 1.2 });
        popCaption();
      }, 0.45)
      .add(() => { for (let i = 0; i < 6; i++) spawnMote(2); }, 1.5);
  }

  // ぴょこぴょこ跳ねる:かがむ → 伸びて 上へ → 落ちる → 着地で つぶれる → 戻る。上がるほど 影が 小さく うすく。
  // 進むほど 高く(10 → 40px)・間が短く(約1.6 → 0.15秒あけて)。段4 では ときどき 2連続
  let hopCall = null;
  function hopOnce(p) {
    const k = gsap.utils.clamp(0, 1, (p - 0.3) / 0.7);
    const height = 10 + 30 * k;
    const up = 0.2 + 0.06 * k;
    gsap.killTweensOf([eggHop, eggShadow]);
    const tl = gsap.timeline({ onComplete: () => gsap.set([eggHop, eggShadow], { clearProps: "transform,opacity" }) })
      .to(eggHop, { scaleX: 1.08, scaleY: 0.9, duration: 0.08, ease: "power2.out" })
      .to(eggHop, { y: -height, scaleX: 0.94, scaleY: 1.08, duration: up, ease: "power2.out" })
      .to(eggShadow, { scale: 0.65, opacity: 0.5, duration: up, ease: "power2.out" }, "<")
      .to(eggHop, { y: 0, scaleX: 1, scaleY: 1, duration: up * 0.9, ease: "power2.in" })
      .to(eggShadow, { scale: 1, opacity: 1, duration: up * 0.9, ease: "power2.in" }, "<")
      .to(eggHop, { scaleX: 1.12, scaleY: 0.86, duration: 0.06, ease: "power2.out" })
      .to(eggHop, { scaleX: 1, scaleY: 1, duration: 0.3, ease: "elastic.out(1, 0.5)" });
    return tl.duration();
  }
  function startHops(wait = 0.5) {
    stopHops();
    const next = (delay) => {
      hopCall = gsap.delayedCall(delay, () => {
        hopCall = null;
        if (!eggVisible()) return;
        const p = progressNow();
        const length = hopOnce(p);
        const k = gsap.utils.clamp(0, 1, (p - 0.3) / 0.7);
        // 2連続は 着地の戻りの途中で 次を始める
        const twice = p >= 0.7 && Math.random() < 0.35;
        next(twice ? length - 0.2 : length + gsap.utils.interpolate(1.6, 0.15, k) * gsap.utils.random(0.8, 1.2));
      });
    };
    next(wait);
  }
  function stopHops() {
    if (hopCall) { hopCall.kill(); hopCall = null; }
  }

  // 卵を 左右に ゆらす(strength:強さ。1 で ±7度)
  function rattleEgg(strength = 1, duration = 0.5) {
    const r = 7 * strength;
    const s = 4 * strength;
    gsap.killTweensOf(eggBody, "rotation,x");
    gsap.to(eggBody, {
      keyframes: { rotation: [0, -r, r * 0.8, -r * 0.55, r * 0.3, 0], x: [0, -s, s, -s * 0.5, 0, 0] },
      duration,
      ease: "none",
      onComplete: () => gsap.set(eggBody, { clearProps: "transform" }),
    });
  }

  // 殻のかけらを1つ (x, y) から 弧を描いて飛ばす。power:飛ぶ遠さ。all:まわり全部へ(誕生)/ 上の半分へ(ヒビ)
  function flyShard(shard, x, y, power = 1, all = false) {
    const angle = all ? gsap.utils.random(0, Math.PI * 2) : gsap.utils.random(-Math.PI * 0.9, -Math.PI * 0.1);
    const dist = gsap.utils.random(140, 300) * power;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    const duration = gsap.utils.random(0.8, 1.1);
    gsap.killTweensOf(shard);
    gsap.timeline({ onComplete: clear(shard) })
      .set(shard, { x, y, opacity: 1, rotation: gsap.utils.random(0, 360), scale: gsap.utils.random(0.7, 1.2) * (all ? 1.2 : 0.8) })
      // 上へ はねてから 落ちる(重さがあるように)
      .to(shard, { keyframes: { x: [x, x + dx * 0.6, x + dx], y: [y, y + dy * 0.6 - 70 * power, y + dy + 200 * power] }, duration, ease: "none" }, 0)
      .to(shard, { rotation: `+=${gsap.utils.random(-540, 540)}`, duration, ease: "power1.out" }, 0)
      .to(shard, { opacity: 0, duration: 0.3 }, duration - 0.3);
  }

  // 段3:ピシッ(ヒビの幹が 上の先から 伸びはじめる)
  function crackSmall() {
    rattleEgg(0.8, 0.35);
    eggShards.slice(0, 3).forEach((shard) => flyShard(shard, crackTopAt[0], crackTopAt[1], 0.5));
    sound("crack", { volume: 0.45, rate: 1.35 });
    popCaption();
  }

  // 段4:バキッ(ヒビが 割れ線に とどいて 左右へ。光が強くもれる)
  function crackBig() {
    rattleEgg(1.3, 0.5);
    eggShards.slice(3, 8).forEach((shard) => flyShard(shard, crackSplitAt[0], crackSplitAt[1], 0.7));
    gsap.fromTo(eggGlow, { scale: 1.6 }, { scale: 1, duration: 0.8, ease: "power2.out", onComplete: clear(eggGlow) });
    sound("crack", { volume: 0.6, rate: 1.15 });
    popCaption();
  }

  // 卵の動きを ぜんぶ止めて、style.css の見た目に戻す(stopShows から)
  function stopEggFx() {
    eggCalls.forEach((call) => call.kill());
    eggCalls.clear();
    stopHops();
    appearing = false;
    if (eggTl) { eggTl.kill(); eggTl = null; }
    gsap.killTweensOf([...eggParts, caption, typePop]);
    gsap.set([...eggParts, caption, typePop], { clearProps: "transform,opacity" });
  }

  // ----- タイプの卵に 変身する(2026年11月27日。依頼者と決めた)-----
  //   卵は 無地(base)で出て、タイプが分かると(core.js の eggtypechange)そのタイプの絵(eggs/<key>.webp。tools/make_eggs.py)に変わる。
  //   卵が出ていれば:ぎゅっと縮む → 卵だけ 白く光る(.egg-flash。画面全体は 光らせない)→ そのあいだに 絵を差しかえ
  //   → 光がうすれて 新しい殻 → ポンと はずむ・衝撃波・粒・「🔥 火タイプの たまご!」。
  //   卵が まだ出ていない・出ている とちゅうなら 絵だけ差しかえる(出るときから その絵)。
  //   うしろの光・ヒビの光の色は style.css が data-egg-type で決める
  const EGG_ART_DIR = "/static/themes/fusion/eggs/";
  const EGG_KEYS = ["base", "fire", "water", "nature", "light", "thunder", "dark", "wind", "earth", "neutral"];
  const TYPE_ICONS = { 火: "🔥", 水: "💧", 草: "🌿", 光: "✨", 雷: "⚡", 闇: "🌙", 風: "🌪️", 土: "🪨", 無: "⚪" };
  const eggArts = $$(".egg-art");
  const typePop = $(".egg-type-pop");
  let appearing = false;
  // いま動いている 出る / 変身 の まとまり(止めるときは まるごと止める。中の動きだけ止めても、終わりの処理が あとで 卵の style を消してしまう)
  let eggTl = null;
  // 10枚を 先に読んでおく(差しかえたときに 空の殻が 一瞬 出ないように)
  EGG_KEYS.forEach((key) => { const img = new Image(); img.src = EGG_ART_DIR + key + ".webp"; });

  function setEggArt(key) {
    const href = EGG_ART_DIR + (EGG_KEYS.includes(key) ? key : "base") + ".webp";
    eggArts.forEach((art) => art.setAttribute("href", href));
  }

  function popType(element) {
    gsap.killTweensOf(typePop);
    typePop.textContent = `${TYPE_ICONS[element] || ""} ${element}タイプの たまご!`;
    gsap.timeline({ onComplete: clear(typePop) })
      .fromTo(typePop, { opacity: 1, scale: 0.3, y: 30 }, { scale: 1, y: 0, duration: 0.45, ease: "back.out(3)" })
      .to(typePop, { opacity: 0, y: -20, duration: 0.4, ease: "power2.in" }, "+=1.4");
  }

  function eggTransform(key, element) {
    gsap.killTweensOf([egg, eggFlash, eggGlow]);
    if (eggTl) eggTl.kill();
    eggTl = gsap.timeline({ onComplete: () => { clear([egg, eggGlow])(); gsap.set(eggFlash, { clearProps: "opacity" }); } })
      .to(egg, { scale: 0.88, duration: 0.25, ease: "power2.in" }, 0)
      .to(eggFlash, { opacity: 1, duration: 0.25, ease: "power2.in" }, 0)
      .add(() => {
        setEggArt(key);
        shockwave($(".shock-1"), { scale: 2.6, duration: 0.9 });
        for (let i = 0; i < 18; i++) spawnMote(2);
        sound("tick", { rate: 1.4 });
        if (element) popType(element);   // 無地に戻したとき(開発者メニュー)は ひとことを出さない
      }, 0.25)
      .to(egg, { scale: 1, duration: 0.6, ease: "back.out(3)" }, 0.25)
      .to(eggFlash, { opacity: 0, duration: 0.7, ease: "power2.out" }, 0.35)
      .fromTo(eggGlow, { scale: 1.8 }, { scale: 1, duration: 0.9, ease: "power2.out" }, 0.25);
  }

  stage.addEventListener("eggtypechange", (ev) => {
    const { key, element } = ev.detail;
    if (!eggVisible() || appearing) { setEggArt(key); return; }
    eggTransform(key, element);
  });

  // 段のあいだ続く天気:風の筋・遠くの稲光・落雷の間隔(秒。[最小, 最大] は その間でばらつく)。
  // 4段目は 遠くの稲光をやめて 落雷だけ(光の点滅が 1秒に3回を こえないように)。
  // (卵の動きは ここではなく、出たときから続く 跳ねるループ startHops)
  const WEATHER = {
    2: { gale: 0.5 },
    3: { gale: 0.35, glow: [3, 5] },
    4: { gale: 0.2, strike: [2, 3.5] },
  };
  const weatherCalls = new Set();
  function every(interval, fn) {
    const schedule = () => {
      const wait = Array.isArray(interval) ? gsap.utils.random(interval[0], interval[1]) : interval;
      const call = gsap.delayedCall(wait, () => {
        weatherCalls.delete(call);
        if (stage.dataset.scene !== "s3") return;
        fn();
        schedule();
      });
      weatherCalls.add(call);
    };
    schedule();
  }
  // 嵐の環境音(雨と風)の大きさ(0〜1。sound.js の STORM_MAX_VOLUME に対する割合)。2段目から
  const STORM_LEVEL = { 2: 0.4, 3: 0.75, 4: 1 };
  function startWeather(level) {
    stopWeather();
    if (window.sfx && window.sfx.storm) window.sfx.storm(STORM_LEVEL[Math.min(level, 4)] || 0);
    const weather = WEATHER[Math.min(level, 4)];
    if (!weather) return;
    if (weather.gale) every(weather.gale, () => blowGale());
    if (weather.glow) every(weather.glow, distantGlow);
    // 落雷は 3回に1回 うずへ、ほかは 画面のあちこちへ
    if (weather.strike) every(weather.strike, () => strike({ onVortex: Math.random() < 0.34 }));
  }
  function stopWeather() {
    weatherCalls.forEach((call) => call.kill());
    weatherCalls.clear();
  }

  // もうすぐ の鼓動:うずのまわりの光と 足もとの光が 0.6秒ごとに どくん、うずのまわりが 小さく ゆれる。
  // 誕生(birth)・場面が変わったら 止める
  let beat = null;
  function startBeat() {
    if (beat) return;
    beat = gsap.timeline({ repeat: -1, delay: 0.6 })
      .to(halo, { scale: 1.12, duration: 0.12, ease: "power2.out" }, 0)
      .to(halo, { scale: 1, duration: 0.4, ease: "power2.inOut" }, 0.12)
      .to(groundGlow, { scale: 1.25, duration: 0.12, ease: "power2.out" }, 0)
      .to(groundGlow, { scale: 1, duration: 0.4, ease: "power2.inOut" }, 0.12)
      .to(area, { keyframes: { x: [0, -8, 6, -2, 0] }, duration: 0.24, ease: "none" }, 0)
      // 卵も どくん と ふくらむ
      .to(egg, { scale: 1.05, duration: 0.12, ease: "power2.out" }, 0)
      .to(egg, { scale: 1, duration: 0.4, ease: "power2.inOut" }, 0.12)
      .to({}, { duration: 0.6 }, 0);   // 1拍の長さ
  }
  function stopBeat() {
    if (beat) { beat.kill(); beat = null; }
    gsap.set([halo, groundGlow, area, egg], { clearProps: "transform" });
  }
  // 嵐の動きを ぜんぶ止めて、style.css の見た目に戻す(誕生のはじめ・場面が変わったとき)
  function stopShows() {
    stopWeather();
    // 雨と風の音も フェードして止める(誕生では 晴れて静かになり、はじける音が よく聞こえる)
    if (window.sfx && window.sfx.storm) window.sfx.storm(0);
    stopBeat();
    gsap.killTweensOf([...showParts, land, sceneArt]);
    clear([...showParts, land, sceneArt])();
    shownOpacity.clear();
    stopPowerFx();
    stopEggFx();
  }

  // ----------------------------------------------------------------------
  // がったい中の連打:雷パワーを ためる(2026年11月16日。core.js が数えて powertap を送る。ゲージの たまり具合は style.css)
  //   押すたびに 細い雷が 落ちる(3本を使い回す。7割は うずの ふち、3割は 地面。始まりは 上の はしの どこでも。画面は光らせない)
  //   → 落ちたところから 火花が ゲージの たまった先へ 飛び、着くと ゲージが はずむ・画面が 小さく揺れる(たまるほど強く)
  //   見た目は 0.08秒に1回まで。1/3「いいぞ!」・2/3「もっと!」・満タン「パワー MAX!」+ 落雷(この回で はじめて こえたときだけ)
  //   満タンのあいだは ゲージが 脈打つ
  // ----------------------------------------------------------------------
  const boltTaps = $$(".bolt-tap");
  const powerGauge = $(".power-gauge");
  const powerTube = $(".power-tube");
  const powerLabel = $(".power-label");
  const powerPop = $(".power-pop");
  const sparks = $$(".power-sparks i");
  const powerParts = [...boltTaps, powerGauge, powerTube, powerLabel, powerPop, ...sparks];
  const POWER_MARKS = [[1 / 3, "いいぞ!"], [2 / 3, "もっと!"], [1, "パワー MAX!"]];
  const TAP_FX_GAP_MS = 80;
  const TUBE_HEIGHT = 460;   // style.css の .power-tube の 中の高さ
  let lastTapFx = -Infinity;
  let boltTapIndex = 0;
  let sparkIndex = 0;
  let fullPulse = null;
  let seenPeak = 0;   // ひとことを出し終えた いちばん高い値

  // 連打の雷の 落ちる先(舞台の座標)
  function tapTarget() {
    if (Math.random() < 0.7) {
      const angle = gsap.utils.random(0, Math.PI * 2);
      const radius = gsap.utils.random(40, 150);
      return [960 + Math.cos(angle) * radius, 520 + Math.sin(angle) * radius * 0.8];
    }
    const left = Math.random() < 0.5;
    return [left ? gsap.utils.random(300, 760) : gsap.utils.random(1160, 1560), gsap.utils.random(760, 840)];
  }

  // ゲージの たまった先(舞台の座標。舞台は 画面に合わせて 縮めて映しているので、見た目の px を 舞台の px に直す)
  // ※ 軽くするため(2026年11月16日):押すたびに getBoundingClientRect で測ると、そのたびに 画面の形を計算し直させて重かった。
  //   ゲージは動かないので、舞台の中での位置(offset。揺れ・はずみ・舞台の拡大縮小の影響を受けない)を 1回だけ測って覚える
  let tubeAt = null;
  function gaugeTip(ratio) {
    if (!tubeAt && powerTube.offsetWidth) {
      tubeAt = {
        x: powerGauge.offsetLeft + powerTube.offsetLeft + powerTube.offsetWidth / 2,
        top: powerGauge.offsetTop + powerTube.offsetTop + 6,   // 6:管のふちの太さ
      };
    }
    const at = tubeAt || { x: 1660, top: 330 };
    return [at.x, at.top + (1 - ratio) * TUBE_HEIGHT];
  }

  // 火花:(x, y) から ゲージへ 弧を描いて飛び、着いたら(withBounce なら)ゲージが はずむ
  function flySpark(x, y, ratio, withBounce) {
    const spark = sparks[sparkIndex++ % sparks.length];
    const [tx, ty] = gaugeTip(ratio);
    gsap.killTweensOf(spark);
    gsap.timeline({ onComplete: clear(spark) })
      .set(spark, { x, y, opacity: 1, scale: gsap.utils.random(0.8, 1.4) })
      .to(spark, {
        keyframes: { x: [x, (x + tx) / 2 + gsap.utils.random(-60, 60), tx], y: [y, Math.min(y, ty) - gsap.utils.random(80, 180), ty] },
        duration: gsap.utils.random(0.32, 0.42),
        ease: "power1.in",
      })
      .add(() => {
        if (!withBounce) return;
        gsap.fromTo(powerTube, { scaleX: 1.16, scaleY: 0.95 },
          { scaleX: 1, scaleY: 1, duration: 0.35, ease: "back.out(3)", overwrite: "auto", onComplete: clear(powerTube) });
      })
      .to(spark, { scale: 2.2, opacity: 0, duration: 0.15, ease: "power2.out" });
  }

  stage.addEventListener("powertap", (ev) => {
    if (stage.dataset.scene !== "s3") return;
    const { power, peak, max } = ev.detail;
    const ratio = power / max;
    // 卵が出ていれば、何回かに1回 ヒビが入る(見た目の間引き TAP_FX_GAP_MS より前で数える)
    if (eggVisible() && ++tapCount % TAP_CRACK_EVERY === 0) tapCrack();
    // 区切りを この回で はじめて こえた1回だけ ひとこと(減ってから また こえても・満タンのまま押しても 出さない)。
    // いちばん たまった値(peak)が 上がったときだけ 見る。peak が下がった = 新しい がったい
    if (peak < seenPeak) seenPeak = 0;
    if (peak > seenPeak) {
      const mark = POWER_MARKS.find(([r]) => {
        const at = Math.ceil(r * max);
        return seenPeak < at && peak >= at;
      });
      seenPeak = peak;
      if (mark) popPower(mark[1], mark[0] === 1);
    }

    const now = performance.now();
    if (now - lastTapFx < TAP_FX_GAP_MS) return;
    lastTapFx = now;
    const [x, y] = tapTarget();
    const bolt = boltTaps[boltTapIndex++ % boltTaps.length];
    bolt.setAttribute("d", toD(boltPath(x, y, 35)));
    gsap.killTweensOf(bolt);
    gsap.timeline({ onComplete: clear(bolt) })
      .set(bolt, { opacity: 1 })
      .to(bolt, { opacity: 0.3, duration: 0.05 })
      .to(bolt, { opacity: 1, duration: 0.04 })
      .to(bolt, { opacity: 0, duration: 0.2, ease: "power2.in" });
    flySpark(x, y, ratio, true);
    flySpark(x, y, ratio, false);
    shakeScene(3 + 4 * ratio);
    for (let i = 0; i < 3; i++) spawnMote(2.4);
  });

  function popPower(text, full) {
    gsap.killTweensOf(powerPop);
    powerPop.textContent = text;
    gsap.timeline({ onComplete: clear(powerPop) })
      .fromTo(powerPop, { opacity: 1, scale: 0.3, y: 30 }, { scale: 1, y: 0, duration: 0.4, ease: "back.out(3)" })
      .to(powerPop, { opacity: 0, y: -30, duration: 0.35, ease: "power2.in" }, "+=0.6");
    if (full) {
      strike({ onVortex: true });
      gsap.fromTo(powerLabel, { scale: 1.4 }, { scale: 1, duration: 0.5, ease: "back.out(3)", onComplete: clear(powerLabel) });
      // 満タンのあいだ ゲージが 脈打つ(誕生・場面が変わったら stopPowerFx で止める)
      if (!fullPulse) fullPulse = gsap.to(powerGauge, { scale: 1.06, duration: 0.35, ease: "sine.inOut", repeat: -1, yoyo: true });
    }
  }

  function stopPowerFx() {
    if (fullPulse) { fullPulse.kill(); fullPulse = null; }
    seenPeak = 0;
    gsap.killTweensOf(powerParts);
    clear(powerParts)();
  }

  // いまの パワー(0〜1。core.js が #stage に付ける --power)
  const powerRatio = () => Number(powerGauge.style.getPropertyValue("--power")) || 0;   // core.js が #power-meter に書く

  // ----------------------------------------------------------------------
  // がったい中:途中の絵が届いたら(2026年11月26日から 絵は見せない。卵に置きかえた)
  //   中心の光が ぽわっと ふくらみ、卵が出ていれば ゴトッと1回 ゆれる(中で 何かが 動いている)。揺れ・ヒットストップは使わない
  // ----------------------------------------------------------------------
  const core = $(".vortex-core");
  stage.addEventListener("partialchange", () => {
    if (stage.dataset.scene !== "s3") return;
    gsap.killTweensOf(core);
    gsap.set(core, { clearProps: "transform" });
    gsap.timeline({ onComplete: clear(core) })
      // 中心の光の大きさは style.css が --progress で決めているので、いまの大きさからの相対で ふくらませて戻す
      .to(core, { scale: "+=0.5", duration: 0.18, ease: "power2.out" }, 0)
      .to(core, { scale: "-=0.5", duration: 0.6, ease: "power2.inOut" }, 0.18);
    if (eggVisible()) rattleEgg(0.9, 0.45);
    for (let i = 0; i < 12; i++) spawnMote(1.6);
    sound("tick");
  });

  // 場面が変わったら、粒を出す・止める。s4 から離れたら、演出で動かした要素を元に戻す
  let lastScene = stage.dataset.scene;
  const onScene = () => {
    const scene = stage.dataset.scene;
    if (scene === "s2" || scene === "s3") { if (!moteTimer) startMotes(); }
    else { stopMotes(); clearMotes(); }
  };
  new MutationObserver(() => {
    const scene = stage.dataset.scene;
    if (scene === lastScene) return;
    if (lastScene === "s4") {
      gsap.killTweensOf(moved());
      gsap.set(moved(), { clearProps: "all" });
    }
    // がったい中から 誕生以外(撮り直し・エラー・開発者メニュー)へ移ったら、段ごとの見せ場を止める。
    // 誕生(s4)へは birth() が先に止めている(ここで止めると、誕生の揺れまで消してしまう)
    if (lastScene === "s3" && scene !== "s4") stopShows();
    lastScene = scene;
    onScene();
  }).observe(stage, { attributes: true, attributeFilter: ["data-scene"] });
  onScene();

  // ----------------------------------------------------------------------
  // 誕生(core.js の playBirth から呼ばれる)
  // ----------------------------------------------------------------------
  function birth(showCard) {
    stopMotes();
    // 卵が出ていたか(stopShows の前に見る。テストプレイ・確認用でも 段2 より前なら 卵なしで これまでどおり)
    const eggOn = eggVisible();
    // 途中の絵が届いたときの 中心の光の動きが残っていたら止める
    gsap.killTweensOf(core);
    gsap.set(core, { clearProps: "transform" });
    // 嵐(落雷・風・鼓動)・卵の動きも止める。雲・雨・暗さは style.css の [data-level="5"] のまま残り、s4 で消える(= 晴れる)
    stopShows();
    // 嵐の しめくくり:うずへ 特大の落雷(このあと うずが縮んで はじける)
    strike({ onVortex: true, big: true });
    // 連打のパワーが 満タンなら、特大の落雷を もう1本(画面の白い光は 1回目だけ。strike の見張り)
    const power = powerRatio();
    if (power >= 1) gsap.delayedCall(0.3, () => strike({ onVortex: true, big: true }));
    // カードの絵を、うずが縮んでいるあいだに先に展開しておく(カードを出す瞬間に、大きな絵の展開で止まらないように)
    const img = $("#card-img");
    if (img.getAttribute("src") && img.decode) img.decode().catch(() => {});
    const card = $("#card");
    const nameEl = $("#card-name");
    gsap.set(card, { autoAlpha: 0 });  // s4 になった瞬間にカードが見えないように
    // 動かす要素の形を、ここで1回にまとめて読ませる(GSAP は動かし始めるときに要素の形を読み、そのたびに画面の再計算が起きるため)。
    // カードはまだ隠れているので入れない(隠れた要素は、GSAP が一時的に表示して測るので、かえって重い)
    gsap.set([vortex, point, gust, area, ...$$(".orb"), ...$$(".shock")], { x: "+=0" });

    const tl = gsap.timeline();

    // 1. うずが加速しながら、中心の一点に縮む(まわりを回る玉と、光の粒も、いっせいに吸いこまれる)
    tl.to(vortex, { rotation: "+=600", scale: 0.06, duration: 1.0, ease: "power3.in" });
    tl.to($$(".orb"), { scale: 0, duration: 0.7, ease: "power2.in" }, 0);
    tl.add(() => { for (let i = 0; i < 40; i++) spawnMote(2.2); }, 0);
    tl.fromTo(point, { opacity: 0, scale: 0.2 }, { opacity: 1, scale: 1, duration: 0.5, ease: "power2.in" }, 0.55);

    // 2. ピタッと止まる(ここの「間」が大事)。光の点だけが、小さくふるえる
    tl.to(point, { keyframes: { x: [0, -3, 3, -2, 2, 0], scale: [1, 1.1, 0.95, 1.15, 1] }, duration: 0.4, ease: "none" });

    // 3. 風がはじける:白い風の三日月が、回りながら一気に広がって消える。同時に閃光・衝撃波・葉と花びら・画面のゆれ
    tl.add("pop");

    // 卵:うずが縮むあいだ どんどん速く ゆれ・光が強まり、最後に ぎゅっと つぶれて(ため)→ はじけて 殻が飛ぶ。
    // 卵が割れるのを見せるため、卵があったときは カード(と ファンファーレ・名前)を 0.3秒 おくらせる(カードは うずより手前なので、すぐ出ると 殻が隠れる)
    const cardDelay = eggOn ? 0.3 : 0;
    if (eggOn) {
      // s4 になると style.css では卵が消えるので、割れ終わるまで ここで見せておく(終わったら消す)
      // ヒビも(style.css では s3 のときだけ見える)。割れた瞬間に消す
      gsap.set([egg, cracks], { opacity: 1 });
      tl.to(cracks, { opacity: 0, duration: 0.1 }, "pop");
      tl.set(eggWhole, { opacity: 0 }, "pop");
      tl.to(eggBody, { keyframes: { rotation: [0, -3, 3, -5, 5, -7, 7, -9, 9, -11, 11, -12, 12, 0] }, duration: 1.4, ease: "power1.in" }, 0);
      tl.to(eggGlow, { scale: 1.5, duration: 1.4, ease: "power2.in" }, 0);
      tl.to(eggBody, { scaleX: 1.1, scaleY: 0.88, duration: 0.15, ease: "power2.in" }, "pop-=0.15");
      tl.set(eggBody, { scaleX: 1, scaleY: 1, rotation: 0 }, "pop");
      tl.to(eggShadow, { opacity: 0, duration: 0.3 }, "pop");
      // 上の殻は 回りながら 上へ、下の殻は 下へ 落ちながら 消える(SVG の座標。卵は 1 = 約1.3px)
      const side = Math.random() < 0.5 ? -1 : 1;
      tl.to(eggTop, {
        y: -380, x: side * gsap.utils.random(60, 140), rotation: side * gsap.utils.random(120, 260), transformOrigin: "50% 25%",
        duration: 0.9, ease: "power2.out",
      }, "pop");
      tl.to(eggTop, { opacity: 0, duration: 0.3 }, "pop+=0.6");
      tl.to(eggBottom, { y: 180, rotation: -side * gsap.utils.random(10, 30), transformOrigin: "50% 75%", opacity: 0, duration: 0.7, ease: "power2.in" }, "pop");
      tl.to(eggGlow, { scale: 2.6, opacity: 0, duration: 0.5, ease: "power2.out" }, "pop");
      tl.add(() => eggShards.forEach((shard) => flyShard(shard, 0, 0, 1.6, true)), "pop");
    }
    tl.fromTo(gust, { opacity: 1, scale: 0.1, rotation: -160 },
      { scale: 2.1, rotation: 40, duration: 1.0, ease: "power2.out" }, "pop");
    tl.to(gust, { opacity: 0, duration: 0.5, ease: "power1.in" }, "pop+=0.5");
    tl.to(point, { scale: 4, opacity: 0, duration: 0.4, ease: "power2.out" }, "pop");
    tl.add(() => { showCard(); gsap.set(card, { autoAlpha: 0 }); if (window.sfx) sfx.play("crack"); }, "pop");
    tl.fromTo(flash, { opacity: 0 }, { opacity: 0.95, duration: 0.07, ease: "power1.in" }, "pop");
    tl.to(flash, { opacity: 0, duration: 0.8, ease: "power2.out" }, "pop+=0.07");
    tl.add(() => {
      shockwave($(".shock-1"), { scale: 4.5, duration: 1.0 });
      shockwave($(".shock-2"), { scale: 3.4, duration: 1.1, delay: 0.12 });
    }, "pop");
    // 葉と花びらは 連打のパワーに合わせて 60〜120
    tl.add(() => particlesReady.then(() => burstShards(60 + Math.round(60 * power))), "pop");
    // 嵐が晴れる:雲・雨・暗さは s4 の CSS で消え、上から光の筋が差しこんで ゆっくり消える
    // (tl とは別の動きにする。光が消えるまで 誕生の終わりを 待たせない)
    tl.add(() => {
      gsap.timeline({ onComplete: clear(sunBreak) })
        .fromTo(sunBreak, { opacity: 0, scale: 1.08 }, { opacity: 1, scale: 1, duration: 0.6, ease: "power2.out" })
        .to(sunBreak, { opacity: 0, duration: 2.2, ease: "power1.in" }, "+=0.8");
    }, "pop+=0.05");
    // ゆらすのは、うずのまわりだけ(画面ぜんたいをゆらすと、カードや背景まで描き直しになって重い)
    tl.to(area, { keyframes: { x: [0, -30, 26, -20, 15, -9, 5, 0], y: [0, 17, -14, 10, -6, 3, 0, 0] }, duration: 0.6, ease: "none" }, "pop");
    // うずは大きく広がって、カードのうしろに薄く残る(style.css の s4 と同じ見た目で終わる)
    tl.fromTo(vortex, { scale: 0.06, opacity: 1 }, { scale: 1.35, opacity: 0.6, rotation: "+=180", duration: 1.4, ease: "power2.out" }, "pop");

    // 4. カードが中心から回りながら出る
    tl.fromTo(card,
      // ※ filter(明るさ)を動かすと、大きなカードを毎フレーム描き直して重いので、大きさと回転だけにする
      { autoAlpha: 0, scale: 0.15, rotationY: -540, transformPerspective: 1400 },
      { autoAlpha: 1, scale: 1, rotationY: 0, duration: 1.1, ease: "back.out(1.3)" },
      `pop+=${0.2 + cardDelay}`);
    tl.add(() => { if (window.sfx) sfx.play("fanfare"); }, `pop+=${0.4 + cardDelay}`);

    // 5. 名前が1文字ずつ跳ねる
    if (window.SplitText && nameEl.textContent.trim()) {
      let split = null;
      tl.add(() => {
        split = SplitText.create(nameEl, { type: "chars" });
        gsap.from(split.chars, {
          y: -70, scale: 0.3, autoAlpha: 0, duration: 0.55, ease: "back.out(3)", stagger: 0.07,
          // 途中で名前が選ばれて書きかわっていたら、元に戻さない
          onComplete: () => { if (nameEl.contains(split.chars[0])) split.revert(); },
        });
      }, `pop+=${1.1 + cardDelay}`);
      // 名前の演出が終わるまで待つ
      tl.to({}, { duration: 0.55 + 0.07 * nameEl.textContent.length }, `pop+=${1.1 + cardDelay}`);
    }

    return new Promise((resolve) => {
      tl.eventCallback("onComplete", () => {
        clearMotes();
        // 割れた卵を 消す(style.css の s4 の見た目 = 卵なし に戻す)
        gsap.set([egg, eggHop, eggShadow, eggBody, eggGlow, eggFlash, eggTop, eggBottom, eggWhole, cracks], { clearProps: "transform,opacity" });
        resolve();
      });
    });
  }

  window.themeFx = { birth };
})();
