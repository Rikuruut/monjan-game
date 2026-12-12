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
  const moved = () => [vortex, point, gust, flash, area, $("#card"), ...$$(".shock"), ...eggParts];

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
    // 段ごとの天気(段がとんだときは、いまの段の分だけ)。雲・暗さ・雨・粒を なめらかに寄せ、続く天気を 段の強さにする
    easeWeather();
    const show = LEVEL_SHOWS[level];
    if (show) show();
    // 土タイプは 段が上がるたびに 地面が ゴゴッと 小さくゆれる
    if (eggType() === "earth" && level >= 2) { shakeScene(10); sound("rumble", { rate: 0.7, volume: 0.6 }); }
    eggLevel(level, prev);
    startWeather(level);
  });

  // ----------------------------------------------------------------------
  // がったい中の天気(2026年11月16日の「進むほど荒れる嵐」を、2026年11月27日に タイプの天気へ。依頼者と決めた。
  //   主役は たまご。天気は たまごを引き立てる側:まんなかは暗くせず、雷と大きなゆれは 段の節目と誕生だけ。その前は archive/20261127_before_type_weather/)
  //   段ごと・タイプごとの 雲・暗さ・雨・粒・ふちの色は style.css の静的な指定。ここは 段が上がった瞬間の見せ場と、続く 風・稲光・落雷
  //   タイプが分かるまで … うすい雲と そよ風だけ
  //   タイプが分かったら … そのタイプの天気(eggtypechange。たまごの変身と同じ瞬間に 1.2秒で寄せる)。
  //                        雨と雨風の音は 水、雲・稲光・落雷は 雷、風の筋が続くのは 風、地面のゆれは 土
  //   始まり         … 写真と動物の玉が らせんで うずへ 吸いこまれる(動きは style.css の orb-swallow。受けは swallowOrbs)
  //   1 なまえ       … (見せ場なし)
  //   2 絵をかき始めた … 突風(風の筋が走りぬけ、画面のふちが緑に光る)
  //   3 半分すぎ     … 小さな衝撃波と粒(雷・水は 遠くの稲光も)
  //   4 もうすぐ     … 「もうすぐ!」・鼓動。雷タイプだけ うずへ 大きな落雷(2026年11月30日に ほかのタイプは やめた)と、そのあと 落雷が続く
  //   誕生(birth)  … 雷は うずへ 特大の落雷。ほかは 白い光で はじける → 晴れて(s4 の CSS)上から光の筋が差しこむ
  //   動かすのは 位置・大きさ・回転・透明度だけ。光の点滅は 1秒に3回以下(落雷どうしは 4秒以上あける)
  // ----------------------------------------------------------------------
  // いまのタイプ(core.js が #stage に付ける data-egg-type。fire など。まだ分からないときは "")
  const eggType = () => stage.dataset.eggType || "";
  const gales = $$(".gale");
  const edgeGlow = $(".edge-glow");
  const soonBanner = $(".soon-banner");
  const dim = $(".dim");
  const clouds = $(".clouds");
  const cloudFlash = $(".cloud-flash");
  const rains = $$(".rain");
  const wxs = $$(".wx");          // タイプの天気の粒(2層)
  const wxTint = $(".wx-tint");   // タイプの色の ふちの霧
  const bolts = $$(".bolt");
  const sunBreak = $(".sun-break");
  const land = $(".land");
  const sceneArt = $(".scene-art");
  const halo = $(".vortex-halo");
  const groundGlow = $(".ground-glow");
  const weatherLayers = [clouds, dim, ...rains, ...wxs, wxTint, sunBreak];
  const showParts = [...gales, edgeGlow, soonBanner, cloudFlash, ...bolts, sunBreak, flash, ...weatherLayers, halo, groundGlow];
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
    // 画面ぜんたいの白い光は、前の光から FLASH_GAP_MS 以上あいたときだけ(落雷・パワー MAX・誕生が重なっても 1秒に3回を こえない)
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
      // 遠くの稲光は 雲の出ている 雷・水だけ(雲のない空が光ると おかしい)
      if (eggType() === "thunder" || eggType() === "water") distantGlow();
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
      // うずへの落雷は 雷タイプだけ(2026年11月30日。依頼者と決めた。それまでは どのタイプも 節目に 落ちていた)
      if (eggType() === "thunder") strike({ onVortex: true });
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
  const eggLeft = $(".egg-left");     // 縦のヒビで 左右に分けた殻(誕生で 左右へ飛ぶ)
  const eggRight = $(".egg-right");
  const eggRays = $(".egg-rays");     // ヒビから もれる 光の筋(誕生で 広がる・消える)
  const eggRaysIn = $(".egg-rays-in"); // その内側(殻と いっしょに ゆれる)
  const eggWhole = $(".egg-whole");   // 割れる前の 1枚の絵(つなぎ目かくし。割れる瞬間に消す)
  const eggShards = $$(".egg-shards i");
  const cracks = $(".cracks");
  // ※ 足もとの 光の輪(#power-meter)は 入れない(誕生のあとに clearProps: "all" で消すと、core.js が書いた --power まで消えるため)
  const eggPillar = $(".egg-pillar");  // 出るときに 地面から立つ 光の柱
  const eggParts = [egg, eggHop, $(".egg-squish"), eggShadow, eggPillar, eggBody, eggGlow, eggFlash, eggLeft, eggRight, eggWhole, cracks, eggRays, eggRaysIn, ...eggShards];
  const caption = $(".peek-caption-text");
  const eggVisible = () => stage.dataset.scene === "s3" && Number(stage.dataset.level || 0) >= 2;
  // いまの進み具合(0〜1。core.js が #stage に書く --progress)
  const progressNow = () => Number(stage.style.getPropertyValue("--progress")) || 0;
  // ----- ヒビ:まんなかを 縦に1本 + 小さな枝3本(2026年11月27日。依頼者が 参考画像を見せて 決めた)-----
  //   本線(固定):卵の てっぺんから 底まで 細かいジグザグ。進捗 GROW(0.50 → 0.92)で 上から下へ伸びる。
  //     殻を 左右に分ける形(HTML の #egg-clip-left / -right)も 同じ点 → 誕生で このヒビの所から 左右に割れる
  //   枝(固定):本線の 1/4・1/2・3/4 あたりから 左・右・左 へ ななめ下に 短く。本線が その点に とどいてから 伸びる
  //   形は いつも同じ(規則的に。ランダムは使わない)。伸び方(長さ)は style.css が 進捗 + 連打の --crack-boost で決める。
  //   ヒビから もれる 光の筋(.egg-rays)も 同じ値で 強まる(style.css)。座標は 卵の SVG(220×280)。
  //   HTML に 同じ形が 控えとして 書いてある(GSAP がないとき)。その前(網のヒビ・上下に割れる)は archive/20261127_before_vertical_crack/
  const SVG_NS = "http://www.w3.org/2000/svg";
  const crackGlows = $(".crack-glows");
  const crackCores = $(".crack-cores");
  const R = gsap.utils.random;
  const toPath = (list) => "M" + list.map(([x, y]) => `${x} ${y}`).join(" L");
  // 卵の SVG の点 → うずの中心からの px(卵は 280×358 で 中心が (110, 140))
  const toStage = ([sx, sy]) => [(sx - 110) * 280 / 220, (sy - 140) * 358 / 280];
  const VERT = [[112, 4], [105, 26], [116, 48], [106, 70], [117, 93], [105, 116], [116, 139],
    [106, 162], [117, 185], [106, 208], [115, 231], [107, 254], [111, 278]];
  const GROW = [0.5, 0.42];   // 本線が 伸びる進捗(はじめ, 長さ)
  // 枝:本線の何番目の点から、どの点を通るか
  const BRANCHES = [
    [3, [[106, 70], [95, 78], [86, 90]]],
    [6, [[116, 139], [127, 147], [135, 159]]],
    [9, [[106, 208], [95, 216], [87, 228]]],
  ];
  const BRANCH_SPAN = 0.06;
  // かけらの飛び出す所(.egg-shards の中心 = うずの中心 からの px)。ヒビの上の先 と まんなか
  const crackTopAt = toStage(VERT[1]);
  const crackSplitAt = toStage(VERT[6]);

  // ヒビ1本(光のにじみ と 芯)を足す。進捗 from〜from+span で 伸びる
  function addCrackPath(d, from, span) {
    [crackGlows, crackCores].forEach((group, i) => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("class", i ? "crack-core" : "crack-glow");
      path.setAttribute("pathLength", "1");
      path.setAttribute("d", d);
      path.setAttribute("style", `--from:${from.toFixed(3)};--span:${span.toFixed(3)}`);
      group.appendChild(path);
    });
  }

  function buildCracks() {
    crackGlows.replaceChildren();
    crackCores.replaceChildren();
    addCrackPath(toPath(VERT), GROW[0], GROW[1]);
    BRANCHES.forEach(([index, points]) => {
      const at = GROW[0] + (GROW[1] * index) / (VERT.length - 1);
      addCrackPath(toPath(points), at + 0.01, BRANCH_SPAN);
    });
    tapCount = 0;
    setCrackBoost(0);
  }

  // ----- 連打で ヒビが 早く伸びる(2026年11月27日。依頼者と決めた)-----
  //   新しい線は 足さない。卵が出ているあいだ TAP_CRACK_EVERY 回 押すごとに、いまのヒビ(と 光の筋)が
  //   CRACK_BOOST_STEP だけ 先取りして伸びる(style.css が 進捗 + --crack-boost で 長さを決める。CRACK_BOOST_MAX まで。減らない。新しい卵で 0)。
  //   実際に ヒビが伸びたとき(進捗 + ブーストが 0.5〜1.0)だけ 小さく ピシッ。
  //   その前(ランダムな向きの 枝を 足していた)は archive/20261127_before_crack_boost/
  const TAP_CRACK_EVERY = 5;
  const CRACK_BOOST_STEP = 0.02;
  const CRACK_BOOST_MAX = 0.3;
  const CRACK_GROW_FROM = GROW[0];   // ヒビが 伸びはじめる進捗
  let tapCount = 0;
  let crackBoost = 0;
  function setCrackBoost(value) {
    crackBoost = value;
    // #stage ではなく .egg に書く(重くしないための約束。ヒビと 光の筋の 両方が読む)
    egg.style.setProperty("--crack-boost", value.toFixed(2));
  }
  function boostCracks() {
    if (crackBoost >= CRACK_BOOST_MAX) return;
    const before = progressNow() + crackBoost;
    setCrackBoost(Math.min(CRACK_BOOST_MAX, crackBoost + CRACK_BOOST_STEP));
    const after = progressNow() + crackBoost;
    // ヒビが 伸びはじめる前・伸びきったあとは 見た目が変わらないので 何もしない
    if (after <= CRACK_GROW_FROM || before >= 1) return;
    rattleEgg(0.35, 0.22);
    flyShard(eggShards[Math.floor(Math.random() * 8)], crackTopAt[0], crackTopAt[1], 0.35);
    sound("crack", { volume: 0.25, rate: R(1.4, 1.7) });
  }
  buildCracks();   // 最初の卵の形(出るたびに eggAppear が 作り直す)

  const APPEAR_SECONDS = 3.2;   // 出る演出の長さ(この あとに ピシッ を続ける)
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
  function popCaption(big = false) {
    gsap.fromTo(caption, { scale: big ? 0.3 : 0.6, y: big ? 24 : 10 },
      { scale: 1, y: 0, duration: 0.5, ease: "back.out(3)", overwrite: "auto", onComplete: clear(caption) });
  }

  // 卵が出る(2026年11月30日に 豪華にした。依頼者と決めた。その前の 約2秒の形は archive/20261130_before_magic_circle/):
  //   0〜0.9秒 予兆 … 光の種が 3回 脈打つ(間が だんだん詰まる)。そのたびに 光の輪が 外から 中心へ 集まり、粒が 吸いこまれる・音が 高くなる
  //   0.9秒   光の柱 … 地面から 光の柱が 一気に立つ・画面が 白く1回 光る・風の音
  //   1.0〜2.0秒 誕生 … 柱の中で 卵の形の白い光が 灯り、上から くるくる回って 下りながら 大きくなる。
  //                     うしろの光が 集まり、白い風の三日月が はじける。白い光が うすれて 殻の色が見えてくる
  //   2.0秒   着地 … どすん(つぶれる・大きな衝撃波・粒・うずのまわりだけ 小さく ゆれる・低い音)。足もとの 魔法陣が ひろがって 現れる。ひとことが 大きく はずむ
  //   そのあと 跳ねはじめる(startHops)
  //   ※ 柱・魔法陣・うしろの光は .egg の中なので、.egg は 0.85秒で 見せて、殻(.egg-hop)だけを 隠しておく。
  //     回すのは .egg-hop(柱と 魔法陣は 回さない)。点滅は 1秒に3回以下(画面の白い光は 1回だけ)
  function eggAppear() {
    buildCracks();
    // 殻の絵:タイプが もう分かっていれば その絵、まだなら 無地の卵
    setEggArt(stage.dataset.eggType || "base");
    stopHops();
    appearing = true;
    const shock1 = $(".shock-1");
    const shock2 = $(".shock-2");
    gsap.killTweensOf([egg, eggGlow, core, eggFlash, eggHop, eggShadow, eggPillar, powerMeter, shock2, gust]);
    // 最初のコマから 隠しておく
    gsap.set(egg, { opacity: 0, scale: 1 });
    gsap.set(eggFlash, { opacity: 1 });
    gsap.set(eggHop, { opacity: 0, y: -130, scale: 0.4, rotationY: 720, transformPerspective: 900 });
    gsap.set(eggShadow, { scale: 0, opacity: 0 });
    gsap.set(eggGlow, { opacity: 0 });
    gsap.set(eggPillar, { opacity: 0, scaleY: 0 });
    gsap.set(powerMeter, { opacity: 0, scale: 0 });
    if (eggTl) eggTl.kill();
    eggTl = gsap.timeline({
      onComplete: () => {
        appearing = false;
        clear([egg, eggGlow, core, eggHop, eggShadow, eggPillar, powerMeter, gust])();
        gsap.set(eggFlash, { clearProps: "opacity" });
        startHops(0.4);
      },
    });

    // 1. 予兆:光の種が 3回 脈打つ(中心の光の大きさは style.css が --progress で決めているので、いまの大きさからの相対で)
    [[0, 0.8], [0.42, 1.0], [0.7, 1.3]].forEach(([at, rate], i) => {
      const k = 0.3 + 0.15 * i;
      eggTl
        .to(core, { scale: `+=${k}`, duration: 0.1, ease: "power2.out" }, at)
        .to(core, { scale: `-=${k}`, duration: 0.25, ease: "power2.in" }, at + 0.1)
        // 光の輪が 外から 中心へ 集まる(衝撃波の 逆向き)
        .fromTo(shock2, { scale: 3.2 - 0.4 * i, opacity: 0 }, { scale: 0.25, opacity: 0.9, duration: 0.32, ease: "power2.in", immediateRender: false }, at)
        .set(shock2, { opacity: 0 }, at + 0.32)
        .add(() => {
          for (let j = 0; j < 8; j++) spawnMote(2.4);
          sound("zap", { rate, volume: 0.5 + 0.15 * i });
        }, at);
    });

    // 2. 光の柱:地面から 一気に立って、ゆっくり うすれる。画面が 白く1回 光る
    eggTl
      .set(egg, { opacity: 1 }, 0.85)
      .fromTo(eggPillar, { opacity: 1, scaleY: 0 }, { scaleY: 1, duration: 0.25, ease: "power3.out", immediateRender: false }, 0.9)
      .to(eggPillar, { opacity: 0, duration: 1.1, ease: "power1.in" }, 1.5)
      .fromTo(flash, { opacity: 0 }, { opacity: 0.35, duration: 0.06, immediateRender: false }, 0.9)
      .to(flash, { opacity: 0, duration: 0.5, ease: "power2.out" }, 0.96)
      .to(core, { scale: "+=0.9", duration: 0.2, ease: "power2.out" }, 0.9)
      .to(core, { scale: "-=0.9", duration: 0.9, ease: "power2.inOut" }, 1.1)
      .add(() => sound("gust", { volume: 0.5, rate: 1.15 }), 0.9);

    // 3. 誕生:殻が 白い光のまま 上から くるくる回って 下りながら 大きくなる → 白い光が うすれて 殻の色が見える
    eggTl
      .to(eggHop, { opacity: 1, duration: 0.15 }, 1.0)
      .to(eggHop, { y: -18, scale: 1, rotationY: 0, duration: 1.0, ease: "power2.out" }, 1.0)
      .fromTo(eggGlow, { opacity: 1, scale: 3 }, { scale: 1, duration: 1.0, ease: "power2.out", immediateRender: false }, 1.0)
      .fromTo(gust, { opacity: 1, scale: 0.1, rotation: -160 }, { scale: 1.1, rotation: 40, duration: 0.8, ease: "power2.out", immediateRender: false }, 1.0)
      .to(gust, { opacity: 0, duration: 0.45, ease: "power1.in" }, 1.4)
      .to(eggFlash, { opacity: 0, duration: 0.8, ease: "power1.inOut" }, 1.3)
      .add(() => { for (let i = 0; i < 14; i++) spawnMote(1.8); }, 1.0);

    // 4. 着地:どすん。足もとの 魔法陣が ひろがって 現れる
    eggTl
      .to(eggHop, { y: 0, duration: 0.12, ease: "power2.in" }, 2.0)
      .to(eggShadow, { scale: 1, opacity: 1, duration: 0.12, ease: "power2.in" }, 2.0)
      .to(eggHop, { scaleX: 1.16, scaleY: 0.82, duration: 0.07, ease: "power2.out" }, 2.12)
      .to(eggHop, { scaleX: 1, scaleY: 1, duration: 0.5, ease: "elastic.out(1, 0.45)" }, 2.19)
      .fromTo(powerMeter, { opacity: 1, scale: 0 }, { scale: 1, duration: 0.6, ease: "back.out(2)", immediateRender: false }, 2.12)
      .to(area, { keyframes: { x: [0, -10, 8, -5, 3, 0], y: [0, 6, -5, 3, -1, 0] }, duration: 0.4, ease: "none", onComplete: clear(area) }, 2.12)
      .add(() => {
        shockwave(shock1, { scale: 2.8, duration: 0.9 });
        for (let i = 0; i < 16; i++) spawnMote(2);
        sound("rumble", { rate: 0.9, volume: 0.7 });
        sound("tick", { rate: 1.2 });
        popCaption(true);
      }, 2.12);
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

  // 卵を 左右に ゆらす(strength:強さ。1 で ±7度)。
  // ヒビから もれる 光の筋(.egg-rays-in)も 同じだけ ゆらす(光が ヒビの点から はなれないように。軸は どちらも 底の近く)
  function rattleEgg(strength = 1, duration = 0.5) {
    const r = 7 * strength;
    const s = 4 * strength;
    const shell = [eggBody, eggRaysIn];
    gsap.killTweensOf(shell, "rotation,x");
    gsap.to(shell, {
      keyframes: { rotation: [0, -r, r * 0.8, -r * 0.55, r * 0.3, 0], x: [0, -s, s, -s * 0.5, 0, 0] },
      duration,
      ease: "none",
      onComplete: () => gsap.set(shell, { clearProps: "transform" }),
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
    // 天気も そのタイプに(たまごの変身と 同じ瞬間に 1.2秒で寄せる)
    changeWeather(key);
    if (!eggVisible() || appearing) { setEggArt(key); return; }
    eggTransform(key, element);
  });

  // タイプが変わったときの天気の切りかえ(がったい中だけ)。ひと吹きの合図は 風だけ(ほかは たまごの変身が 合図)
  function changeWeather(key) {
    if (stage.dataset.scene !== "s3") return;
    const level = Number(stage.dataset.level || 0);
    if (level < 1) return;
    easeWeather();
    startWeather(level);
    if (key === "wind") { gales.forEach((_, i) => blowGale(i * 0.09)); sound("gust"); }
    if (key === "thunder") distantGlow();
  }

  // 段のあいだ続く天気:タイプ → 段 → 風の筋・遠くの稲光・落雷の間隔(秒。[最小, 最大] は その間でばらつく)。
  // "" は タイプが分かる前(と タイプなし):そよ風だけ。
  // 雷の4段目は 遠くの稲光をやめて 落雷だけ(光の点滅が 1秒に3回を こえないように)。
  // (卵の動きは ここではなく、出たときから続く 跳ねるループ startHops)
  const WEATHER = {
    "": { 2: { gale: 1.4 }, 3: { gale: 1.2 }, 4: { gale: 1.0 } },
    wind: { 1: { gale: 0.8 }, 2: { gale: 0.55 }, 3: { gale: 0.4 }, 4: { gale: 0.28 } },
    thunder: { 2: { glow: [4, 6] }, 3: { glow: [3, 5] }, 4: { strike: [4, 6] } },
    water: { 3: { glow: [6, 9] } },
  };
  // 雨風の環境音(0〜1。sound.js の STORM_MAX_VOLUME に対する割合)。雨の降る 水と、嵐の 雷だけ
  const STORM_LEVEL = {
    water: { 1: 0.25, 2: 0.4, 3: 0.6, 4: 0.75 },
    thunder: { 2: 0.4, 3: 0.7, 4: 0.9 },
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
  function startWeather(level) {
    stopWeather();
    const type = eggType();
    const lv = Math.min(level, 4);
    if (window.sfx && window.sfx.storm) window.sfx.storm((STORM_LEVEL[type] || {})[lv] || 0);
    const weather = (WEATHER[type] || {})[lv];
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
  // 天気の動きを ぜんぶ止めて、style.css の見た目に戻す(誕生のはじめ・場面が変わったとき)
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
  // がったい中の連打:パワーを ためる(2026年11月16日。core.js が数えて powertap を送る)
  //   2026年11月27日に うずの右の ゲージ・押すたびの細い雷・火花をやめて、たまごに一本化した(依頼者と決めた。
  //   目を向ける先を たまご1つにするため。その前は archive/20261127_before_type_weather/)
  //   たまり具合 … たまごの足もとの 魔法陣(#power-meter。2026年11月30日。葉の紋が光る数・色・回る速さ・光の柱は style.css)。
  //                葉の紋が 新しく光ったら その紋が ポンと はずむ
  //   押すたびに … たまごが むにっと つぶれる・うしろの光が ぽわっ・光の輪が はずむ・粒が うずへ吸いこまれる(画面は ゆらさない)。
  //                ヒビの先取り(boostCracks)は これまでどおり。たまごが出る前は 粒だけ
  //   見た目は 0.08秒に1回まで。1/3「いいぞ!」・2/3「もっと!」・満タン「パワー MAX!」(この回で はじめて こえたときだけ)。
  //   満タンは たまごの うしろの光が 金に脈打つ(雷タイプだけ 落雷も)
  // ----------------------------------------------------------------------
  const powerMeter = $("#power-meter");
  const powerPop = $(".power-pop");
  const eggSquish = $(".egg-squish");
  // 魔法陣の 葉の紋 12枚(--i の順 = 光る順。style.css が --power で光らせる)
  const runes = $$(".egg-power .rune").sort((a, b) => Number(a.style.getPropertyValue("--i")) - Number(b.style.getPropertyValue("--i")));
  let litRunes = 0;   // 光っている 葉の紋の数(増えた回だけ その紋を はずませる)
  const powerParts = [powerMeter, powerPop, eggSquish, ...runes];
  const POWER_MARKS = [[1 / 3, "いいぞ!"], [2 / 3, "もっと!"], [1, "パワー MAX!"]];
  const TAP_FX_GAP_MS = 80;
  let lastTapFx = -Infinity;
  let fullPulse = null;
  let seenPeak = 0;   // ひとことを出し終えた いちばん高い値

  stage.addEventListener("powertap", (ev) => {
    if (stage.dataset.scene !== "s3") return;
    const { power, peak, max } = ev.detail;
    const ratio = power / max;
    // 卵が出ていれば、何回かに1回 ヒビが 先取りして伸びる(見た目の間引き TAP_FX_GAP_MS より前で数える)
    if (eggVisible() && ++tapCount % TAP_CRACK_EVERY === 0) boostCracks();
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
    // 魔法陣の 葉の紋が 新しく光ったら、その紋を ポンと はずませる(見た目の間引きより前で数える。減ったときは 何もしない)
    const lit = Math.min(runes.length, Math.floor(ratio * runes.length));
    if (lit > litRunes && eggVisible() && !appearing) {
      runes.slice(litRunes, lit).forEach((rune) => {
        gsap.fromTo(rune, { scale: 1.7, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.45, ease: "back.out(3)", overwrite: "auto", onComplete: clear(rune) });
      });
    }
    litRunes = lit;

    const now = performance.now();
    if (now - lastTapFx < TAP_FX_GAP_MS) return;
    lastTapFx = now;
    // 粒が うずへ 吸いこまれる(うずの中心 = たまご)。たまるほど 多く
    for (let i = 0; i < 2 + Math.round(2 * ratio); i++) spawnMote(2.4);
    if (!eggVisible() || appearing) return;
    // たまごが むにっ(底を軸に。たまるほど 強く)
    const k = 0.04 + 0.05 * ratio;
    gsap.fromTo(eggSquish, { scaleX: 1 + k, scaleY: 1 - k },
      { scaleX: 1, scaleY: 1, duration: 0.35, ease: "elastic.out(1, 0.5)", overwrite: "auto" });
    // うしろの光が ぽわっ(満タンで 脈打っているときは 脈に まかせる)
    if (!fullPulse) {
      gsap.fromTo(eggGlow, { scale: 1.12 + 0.12 * ratio }, { scale: 1, duration: 0.4, ease: "power2.out", overwrite: "auto", onComplete: clear(eggGlow) });
    }
    // 魔法陣が はずむ
    gsap.fromTo(powerMeter, { scale: 1.06 }, { scale: 1, duration: 0.3, ease: "back.out(3)", overwrite: "auto", onComplete: clear(powerMeter) });
  });

  function popPower(text, full) {
    gsap.killTweensOf(powerPop);
    powerPop.textContent = text;
    gsap.timeline({ onComplete: clear(powerPop) })
      .fromTo(powerPop, { opacity: 1, scale: 0.3, y: 30 }, { scale: 1, y: 0, duration: 0.4, ease: "back.out(3)" })
      .to(powerPop, { opacity: 0, y: -30, duration: 0.35, ease: "power2.in" }, "+=0.6");
    if (!full) return;
    // 満タン:たまごから 衝撃波と粒。雷タイプだけ うずへ落雷も
    shockwave($(".shock-1"), { scale: 2.8, duration: 0.9 });
    for (let i = 0; i < 16; i++) spawnMote(2.2);
    if (eggType() === "thunder") strike({ onVortex: true });
    // 満タンのあいだ たまごの うしろの光が 脈打つ(誕生・場面が変わったら stopPowerFx で止める)
    if (!fullPulse) {
      gsap.killTweensOf(eggGlow, "scale");
      fullPulse = gsap.fromTo(eggGlow, { scale: 1 }, { scale: 1.18, duration: 0.35, ease: "sine.inOut", repeat: -1, yoyo: true });
    }
  }

  function stopPowerFx() {
    if (fullPulse) { fullPulse.kill(); fullPulse = null; }
    seenPeak = 0;
    litRunes = 0;
    gsap.killTweensOf(powerParts);
    clear(powerParts)();
  }

  // いまの パワー(0〜1。core.js が #power-meter に書く --power)
  const powerRatio = () => Number(powerMeter.style.getPropertyValue("--power")) || 0;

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

  // ----------------------------------------------------------------------
  // がったいの始め:写真と動物の玉が うずへ 吸いこまれる(2026年11月30日。依頼者と決めた)
  //   吸いこむ動きは style.css の orb-swallow(0.3秒待って 1.6秒)。ここは 吸いこみ終わった瞬間の 受け:
  //   中心の光が ぽわっ・粒・小さな衝撃波・音。続けて うずが 中心へ縮んで消える(style.css の swirl-collapse。1.9〜2.8秒)ので、
  //   そのあいだ 粒を 多めに 吸いこませ、縮みきったところで 低い音。終わる前に がったいから 離れたら 出さない
  // ----------------------------------------------------------------------
  const SWALLOW_END_S = 1.9;
  let swallowCall = null;
  function swallowOrbs() {
    if (swallowCall) return;
    swallowCall = gsap.delayedCall(SWALLOW_END_S, () => {
      swallowCall = null;
      if (stage.dataset.scene !== "s3") return;
      gsap.killTweensOf(core);
      gsap.set(core, { clearProps: "transform" });
      gsap.timeline({ onComplete: clear(core) })
        .to(core, { scale: "+=0.6", duration: 0.16, ease: "power2.out" })
        .to(core, { scale: "-=0.6", duration: 0.7, ease: "power2.inOut" });
      shockwave($(".shock-2"), { scale: 1.8, duration: 0.7 });
      for (let i = 0; i < 10; i++) spawnMote(1.6);
      sound("tick");
      // うずが 縮んでいくあいだ 粒を 吸いこませ、縮みきったら 中心が もう一度 ぽわっ(光の種になる)
      swallowCall = gsap.timeline()
        .add(() => { for (let i = 0; i < 18; i++) spawnMote(2.4); }, 0.2)
        .add(() => {
          swallowCall = null;
          if (stage.dataset.scene !== "s3") return;
          gsap.timeline({ onComplete: clear(core) })
            .to(core, { scale: "+=0.4", duration: 0.14, ease: "power2.out" })
            .to(core, { scale: "-=0.4", duration: 0.6, ease: "power2.inOut" });
          sound("tick", { rate: 0.7 });
        }, 0.9);
    });
  }
  function stopSwallow() {
    if (swallowCall) { swallowCall.kill(); swallowCall = null; }
  }

  // 場面が変わったら、粒を出す・止める。s4 から離れたら、演出で動かした要素を元に戻す
  let lastScene = stage.dataset.scene;
  const onScene = () => {
    const scene = stage.dataset.scene;
    if (scene === "s2" || scene === "s3") { if (!moteTimer) startMotes(); }
    else { stopMotes(); clearMotes(); }
    if (scene === "s3") swallowOrbs();
    else stopSwallow();
  };
  new MutationObserver(() => {
    const scene = stage.dataset.scene;
    if (scene === lastScene) return;
    if (lastScene === "s4") {
      gsap.killTweensOf(moved());
      gsap.set(moved(), { clearProps: "all" });
      // 光の輪は 誕生で消した透明度だけ もどす(core.js が書いた --power は残す)
      gsap.killTweensOf(powerMeter);
      gsap.set(powerMeter, { clearProps: "transform,opacity" });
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
    // 天気(落雷・風・鼓動)・卵の動きも止める。雲・雨・粒・暗さは style.css の [data-level="5"] のまま残り、s4 で消える(= 晴れる)
    const type = eggType();
    stopShows();
    // 雷タイプの しめくくり:うずへ 特大の落雷(このあと うずが縮んで はじける)。
    // 連打のパワーが 満タンなら、特大の落雷を もう1本(画面の白い光は 1回目だけ。strike の見張り)。
    // ほかのタイプは 落雷なし(はじける瞬間の 白い光と 衝撃波・葉と花びらで 見せる。2026年11月27日)
    const power = powerRatio();
    if (type === "thunder") {
      strike({ onVortex: true, big: true });
      if (power >= 1) gsap.delayedCall(0.3, () => strike({ onVortex: true, big: true }));
    } else {
      // 縮みはじめに うずのまわりへ 小さな衝撃波(ためが はじまる合図。画面は光らせない)
      shockwave($(".shock-2"), { scale: 2.4, duration: 0.8 });
    }
    // カードの絵を、うずが縮んでいるあいだに先に展開しておく(カードを出す瞬間に、大きな絵の展開で止まらないように)
    const img = $("#card-img");
    if (img.getAttribute("src") && img.decode) img.decode().catch(() => {});
    const card = $("#card");
    const nameEl = $("#card-name");
    gsap.set(card, { autoAlpha: 0 });  // s4 になった瞬間にカードが見えないように
    // 動かす要素の形を、ここで1回にまとめて読ませる(GSAP は動かし始めるときに要素の形を読み、そのたびに画面の再計算が起きるため)。
    // カードはまだ隠れているので入れない(隠れた要素は、GSAP が一時的に表示して測るので、かえって重い)
    gsap.set([vortex, point, gust, area, ...$$(".shock")], { x: "+=0" });

    const tl = gsap.timeline();

    // 1. ため:光の粒が いっせいに 中心へ吸いこまれ、光の点が 強まる(1秒)。
    //    うずは がったいの始めに 玉を吸いこんで 消えている(2026年11月30日)ので、縮んだ 一点の大きさから 始める
    //    (s4 になると style.css では うずが 大きく出るので、同じコマで 縮めておく。はじける瞬間に ここから 広がる)
    tl.set(vortex, { scale: 0.06 }, 0);
    tl.to({}, { duration: 1.0 });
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
      // 光の筋も(style.css では s3 のときだけ見える)。割れるまで ふくらんで 明るくなり、割れた瞬間に 大きく広がって 消える
      gsap.set(eggRays, { display: "block" });
      tl.fromTo(eggRays, { scale: 1, opacity: 1 }, { scale: 1.35, duration: 1.4, ease: "power2.in" }, 0);
      tl.to(eggRays, { scale: 3, opacity: 0, duration: 0.5, ease: "power2.out" }, "pop");
      tl.to(cracks, { opacity: 0, duration: 0.1 }, "pop");
      tl.set(eggWhole, { opacity: 0 }, "pop");
      tl.to([eggBody, eggRaysIn], { keyframes: { rotation: [0, -3, 3, -5, 5, -7, 7, -9, 9, -11, 11, -12, 12, 0] }, duration: 1.4, ease: "power1.in" }, 0);
      tl.to(eggGlow, { scale: 1.5, duration: 1.4, ease: "power2.in" }, 0);
      tl.to(eggBody, { scaleX: 1.1, scaleY: 0.88, duration: 0.15, ease: "power2.in" }, "pop-=0.15");
      tl.set(eggBody, { scaleX: 1, scaleY: 1, rotation: 0 }, "pop");
      tl.to(eggShadow, { opacity: 0, duration: 0.3 }, "pop");
      // 足もとの 光の輪も 割れた瞬間に消す(誕生のあとも 卵の入れ物は 見えたままなので)
      tl.to(powerMeter, { opacity: 0, duration: 0.2 }, "pop");
      // 縦のヒビで 左右に割れる:左の殻は 左へ、右の殻は 右へ、回りながら 飛んで 少し落ち、消える(SVG の座標。卵は 1 = 約1.3px)
      [[eggLeft, -1, "30% 60%"], [eggRight, 1, "70% 60%"]].forEach(([half, dir, origin]) => {
        tl.to(half, {
          keyframes: { x: [0, dir * 160, dir * 300], y: [0, -90, 60] },
          rotation: dir * gsap.utils.random(70, 130), transformOrigin: origin,
          duration: 0.9, ease: "power1.out",
        }, "pop");
        tl.to(half, { opacity: 0, duration: 0.3 }, "pop+=0.6");
      });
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
    // 晴れる:雲・雨・粒・暗さは s4 の CSS で消え、上から光の筋が差しこんで ゆっくり消える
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
    // 誕生の音。前奏のある音(sound.js の leadMs。光の誕生は 1.25秒)は、卵が割れそうな ため の あいだに鳴らし始め、
    // 割れる瞬間(pop。うずが縮んで ピタッと止まった あと = 始まって 1.4秒)に メインの和音が来るようにする。前奏のない音は これまでどおり カードが出てから
    const birthLead = (window.sfx && sfx.birthLeadMs ? sfx.birthLeadMs() : 0) / 1000;
    const birthAt = birthLead > 0 ? Math.max(0, tl.labels.pop - birthLead) : `pop+=${0.4 + cardDelay}`;
    tl.add(() => { if (window.sfx) sfx.play("fanfare"); }, birthAt);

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
        gsap.set([egg, eggHop, eggShadow, eggBody, eggGlow, eggFlash, eggLeft, eggRight, eggWhole, cracks, eggRays, eggRaysIn], { clearProps: "transform,opacity,display" });
        resolve();
      });
    });
  }

  window.themeFx = { birth };
})();
