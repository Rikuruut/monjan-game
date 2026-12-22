// 森のつむじ風テーマの演出(GSAP と tsParticles)。core.js より前に読む
//
//   - s2・がったい中(s3):葉・花びら・光の粒・風の筋が、うずのふちから らせんを描いて中心へ吸いこまれる(段が上がるほど増える)。
//                         段が上がるたびに、うずが「どくん」と脈打ち、小さな衝撃波が広がる。
//                         段2 で うずの中心に モンスターのたまごが出て、段3・段4 で ヒビが入る(2026年11月26日)
//   - 誕生(s3 → s4):うずと、まわりを回る玉が、加速しながら中心の一点に縮む(卵は どんどん速く ゆれる)→ 静寂(ふちが暗くなり 鼓動)→ ピタッと止まる
//                     → 卵が はじけて 殻が飛ぶ
//                     → 風が はじける(白い風の三日月が回りながら広がる)・閃光・衝撃波 → 葉と花びらが舞い、ゆっくり落ちる
//                     → 画面がゆれ、うずが大きく広がって残る → 光の中から 大きな絵 → 属性の一撃 →「たんじょう！」→ 絵が カードへ収まる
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
    // らせんの運動と明滅を1本にまとめる。粒の中心補正は固定なので毎フレーム計算しない。
    const at = (angle, distance, scale) =>
      `rotate(${angle}deg) translateX(${distance}px) rotate(${tilt}deg) scale(${scale}) translate(${-size / 2}px, ${-size * kind.h / 2}px)`;
    // offset は下の加速カーブ上で、経過時間 12.5%, 25%, 80%, 90% に対応する位置。
    mote.animate([
      { transform: at(start, radius, 1), opacity: 0 },
      { offset: .0274, opacity: .5 }, { offset: .0743, opacity: 1 },
      { offset: .6805, opacity: 1 }, { offset: .8455, opacity: .5 },
      { transform: at(start + turn, 8, .3), opacity: 0 },
    ], { duration: ms, easing: "cubic-bezier(.55,.085,.68,.53)", fill: "both" }).onfinish = () => mote.remove();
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
    // 粒ごとに DOM を検索・計測せず、飛び出す瞬間に一度だけ換算する。
    const canvas = host.querySelector("canvas");
    const width = host.offsetWidth;
    if (!canvas || !width) return;
    const ratio = canvas.width / width;
    const cx = area.offsetLeft + area.offsetWidth / 2;
    const cy = area.offsetTop + area.offsetHeight / 2;
    for (let i = 0; i < count; i++) {
      shards.particles.addParticle({
        x: (cx + gsap.utils.random(-20, 20)) * ratio,
        y: (cy + gsap.utils.random(-20, 20)) * ratio,
      });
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
    // 完了の 知らせ(段5):③ を すぐ止める(誕生までの あいだにも 出さない)。MAX の絵だけは 0.35秒で ふわっと 消す
    if (level >= 5) { fadeMaxArt(); killAura("s"); killAura("b"); }
    // 進化の卵は 段5 で ヒビが 見えるように なるが、ここでは まだ 長さ0 にしておく(誕生の はじめに ピキッ…と 段階的に 入れる。crackSteps)
    if (level >= 5 && prev < 5 && stage.dataset.evolution) setCrackBoost(CRACK_HIDDEN);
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
  // いまのタイプ(fusion.js が #stage に付ける data-egg-type。fire など。まだ分からないときは "")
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
    // スタイルの書き込みと読み取りを分け、層ごとの再計算を防ぐ。
    gsap.killTweensOf(weatherLayers, "opacity");
    for (const layer of weatherLayers) layer.style.removeProperty("opacity");
    const targets = weatherLayers.map(layer => Number(getComputedStyle(layer).opacity));
    weatherLayers.forEach((layer, i) => {
      const target = targets[i];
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
    lastStrikeAt = performance.now();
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
      if (eggType() === "thunder" && performance.now() >= auraQuietUntil) strike({ onVortex: true });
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
  // ※ 足もとの 光の輪(#power-meter)は 入れない(誕生のあとに clearProps: "all" で消すと、fusion.js が書いた --power まで消えるため)
  const eggPillar = $(".egg-pillar");  // 出るときに 地面から立つ 光の柱
  const eggParts = [egg, eggHop, $(".egg-squish"), eggShadow, eggPillar, eggBody, eggGlow, eggFlash, eggLeft, eggRight, eggWhole, cracks, eggRays, eggRaysIn, ...eggShards];
  const caption = $(".peek-caption-text");
  const eggVisible = () => stage.dataset.scene === "s3" && Number(stage.dataset.level || 0) >= 2;
  // いまの進み具合(0〜1。fusion-progress.js が #stage に書く --progress)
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
  // 進捗 1(段5)で ヒビを 長さ0 にする ブースト(進捗 + ブースト = 伸びはじめる進捗)。誕生の ピキッ…(crackSteps)が 0 へ 戻していく
  const CRACK_HIDDEN = CRACK_GROW_FROM - 1;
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
  // たまごの色あそび(下の節)の あいだか。あいだは 競合する 小さな ゆれ(rattleEgg)だけ 省く
  let callActive = false;
  // たまごの しぐさ(下の節。②A):いま 動いている しぐさ・きょろきょろの 向き・ヒビの 強い ゆれが 終わる時刻(performance.now)
  let gestureTl = null;
  let gestureSide = 1;
  let rattleUntil = 0;
  // 色あそびの 予告を 待ってほしい 時刻(performance.now。卵の登場のあと・変身・節目の文字。callBlockMs が読む)
  let callBusyUntil = 0;
  const holdCall = (ms) => { callBusyUntil = Math.max(callBusyUntil, performance.now() + ms); };
  // 変身の 待ちだけは 別に 持つ(色連打は 変身の ひとことが 消えるころに もどる。callBlockMs の mash)
  let transformBusyUntil = 0;
  let transformHoldFrom = -Infinity;

  function eggLevel(level, prev) {
    let at = 0;
    const later = (fn) => {
      const call = gsap.delayedCall(at, () => { eggCalls.delete(call); if (eggVisible()) fn(); });
      eggCalls.add(call);
    };
    // 出るのは 遅らせない(段2 になった瞬間に CSS が卵を見せるので、同じコマで 隠してから 出す。ちらつかないように)
    if (prev < 2 && level >= 2) { eggAppear(); at = APPEAR_SECONDS; }
    if (stage.dataset.evolution) return;   // 進化中は孵化直前まで殻の柄を見せる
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
    killGesture();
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
        holdCall(CALL_FX.afterAppearMs);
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
        // たまごの しぐさ(②A):条件が合えば この1回を しぐさに 置きかえる(2連続の 抽選も この回は しない)。
        // 終わったら 少し休んで ふつうの 跳ね方へ(予約は この next の 1本だけ)
        const gesture = tryGesture();
        if (gesture) { next(gesture + GESTURE_FX.restSec); return; }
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
    rattleUntil = performance.now() + duration * 1000;   // この あいだは しぐさを 始めない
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
    if (!callActive) rattleEgg(0.8, 0.35);
    eggShards.slice(0, 3).forEach((shard) => flyShard(shard, crackTopAt[0], crackTopAt[1], 0.5));
    sound("crack", { volume: 0.45, rate: 1.35 });
    popCaption();
  }

  // 段4:バキッ(ヒビが 割れ線に とどいて 左右へ。光が強くもれる)
  function crackBig() {
    if (!callActive) rattleEgg(1.3, 0.5);
    eggShards.slice(3, 8).forEach((shard) => flyShard(shard, crackSplitAt[0], crackSplitAt[1], 0.7));
    gsap.fromTo(eggGlow, { scale: 1.6 }, { scale: 1, duration: 0.8, ease: "power2.out", onComplete: clear(eggGlow) });
    sound("crack", { volume: 0.6, rate: 1.15 });
    popCaption();
  }

  // ----- 誕生の前の ヒビ(2026年12月16日。依頼者と決めた。ドラクエの 卵が かえる ような 間)-----
  //   それまでは 段5 で ヒビが 全長で 一気に出て、そのまま ため → 割れる だった。
  //   いまは 誕生の はじめに、卵が ガタガタ → ピキッ(上の先)→ ガタガタ → ピキッ(まんなか)→ ピキッ → ピキピキッ(底まで)と
  //   だんだん 間を 詰めて ヒビが 走り、そのあと 卵が ぴたりと 止まる 間(余白)を置いてから、これまでの ため → 静止 → 割れる。
  //   ヒビの長さは --crack-boost(進捗 1 + ブースト が ヒビの進捗。CRACK_HIDDEN で 長さ0)。光の筋も 同じ値で ヒビの点から もれはじめる。
  //   進化の卵(data-evolution)だけ。進化なし(?eggmash=0)は これまでどおり 進捗で ヒビが 伸びている。
  //   調整:at = 誕生の はじめからの 秒・p = そこまでの ヒビの進捗(0.5 = なし 〜 1 = 底まで)・shake = ゆれの強さ・
  //         tremble = ピキッの前の 小さな ガタガタ(予兆)・total = ヒビの段の長さ(最後の ピキッ から ここまでが 間)
  const CRACK_STEPS = {
    steps: [
      { at: 0.5, p: 0.6, shake: 0.45, volume: 0.45, rate: 1.55, shards: 1 },
      { at: 1.3, p: 0.7, shake: 0.6, volume: 0.55, rate: 1.42, shards: 2 },
      { at: 1.95, p: 0.8, shake: 0.75, volume: 0.62, rate: 1.32, shards: 2 },
      { at: 2.3, p: 0.9, shake: 0.6, volume: 0.62, rate: 1.26, shards: 1 },
      { at: 2.43, p: 1, shake: 1.05, volume: 0.78, rate: 1.12, shards: 3 },
    ],
    tremble: [0.12, 0.95, 1.7],
    total: 3.2,
  };
  // ヒビの先の位置(うずの中心からの px)。p はヒビの進捗(0.5〜0.92 で 本線が 上から下へ)
  function crackTipAt(p) {
    const k = gsap.utils.clamp(0, VERT.length - 1, ((p - GROW[0]) / GROW[1]) * (VERT.length - 1));
    const i = Math.min(VERT.length - 2, Math.floor(k));
    const t = k - i;
    return toStage([VERT[i][0] + (VERT[i + 1][0] - VERT[i][0]) * t, VERT[i][1] + (VERT[i + 1][1] - VERT[i][1]) * t]);
  }
  // 誕生の タイムライン tl に ヒビの段を 0 秒から 積む。終わる秒(ため の はじまり)を返す
  function crackSteps(tl, rm) {
    tl.set(egg, { "--crack-boost": CRACK_HIDDEN }, 0);
    if (!rm) CRACK_STEPS.tremble.forEach((at) => tl.add(() => rattleEgg(0.28, 0.3), at));
    let shard = 0;
    CRACK_STEPS.steps.forEach((step) => {
      // ピシッと 一気に 走る(ゆっくり 伸ばさない)
      tl.to(egg, { "--crack-boost": step.p - 1, duration: 0.07, ease: "power3.out" }, step.at);
      tl.add(() => {
        if (!rm) rattleEgg(step.shake, 0.3 + 0.12 * step.shake);
        const [x, y] = crackTipAt(step.p);
        for (let i = 0; i < step.shards; i++) flyShard(eggShards[shard++ % eggShards.length], x, y, 0.35 + 0.2 * step.shake);
        sound("crack", { volume: step.volume * 0.55, rate: step.rate });
        pikiSound(step.volume);
        // うしろの光が ヒビに合わせて 一瞬 ふくらむ(光の点滅は しない)
        gsap.fromTo(eggGlow, { scale: 1 + 0.25 * step.shake }, { scale: 1, duration: 0.45, ease: "power2.out", overwrite: "auto" });
      }, step.at);
    });
    return CRACK_STEPS.total;
  }

  // 卵の動きを ぜんぶ止めて、style.css の見た目に戻す(stopShows から)
  function stopEggFx() {
    killTapSquish();
    eggCalls.forEach((call) => call.kill());
    eggCalls.clear();
    stopHops();
    killGesture();
    killAura();
    appearing = false;
    if (eggTl) { eggTl.kill(); eggTl = null; }
    gsap.killTweensOf([...eggParts, caption, typePop]);
    gsap.set([...eggParts, caption, typePop], { clearProps: "transform,opacity" });
  }

  // ----- タイプの卵に 変身する(2026年11月27日。依頼者と決めた)-----
  //   卵は 無地(base)で出て、タイプが分かると(fusion.js の eggtypechange)そのタイプの絵(eggs/<key>.webp。tools/make_eggs.py)に変わる。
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
    // 変身と「火タイプの たまご!」を 優先(色あそびは そのあと)
    transformHoldFrom = performance.now();
    transformBusyUntil = Math.max(transformBusyUntil, transformHoldFrom + CALL_FX.afterTransformMs);
    killGesture();   // しぐさの とちゅうでも 変身を 優先(fusion.js の 中断は free の しぐさを 見ないので ここで)
    killAura();      // ③ も 変身を 優先(前の タイプの 形を 残さない)
    transformUntil = performance.now() + 1200;   // 変身(約1.15秒)の あいだの 満タンは 文字と 脈だけ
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
    maxArtLoad(key);   // パワー MAX の 属性の絵を 先に 読む(下の「属性の力」の節)
    // 天気も そのタイプに(たまごの変身と 同じ瞬間に 1.2秒で寄せる)
    changeWeather(key);
    if (stage.dataset.evolution) return;   // 殻の切り替えは進化の光に同期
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
    // ③ の 雷の大の あいだは 1回 省く(落雷を 重ねない)
    if (weather.strike) every(weather.strike, () => { if (performance.now() >= auraQuietUntil) strike({ onVortex: Math.random() < 0.34 }); });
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
  // がったい中の連打:パワーを ためる(2026年11月16日。fusion.js が数えて powertap を送る)
  //   2026年11月27日に うずの右の ゲージ・押すたびの細い雷・火花をやめて、たまごに一本化した(依頼者と決めた。
  //   目を向ける先を たまご1つにするため。その前は archive/20261127_before_type_weather/)
  //   たまり具合 … 台座の手前の光の帯と足もとの魔法陣(#power-meter)。
  //   押すたびに … たまごが むにっと つぶれる・うしろの光が ぽわっ・魔法陣が はずむ・粒が うずへ吸いこまれる(画面は ゆらさない)。
  //                ヒビの先取り(boostCracks)は これまでどおり。たまごが出る前は 粒だけ
  //   見た目は 0.08秒に1回まで。1/3「いいぞ!」・2/3「もっと!」・満タン「パワー MAX!」(この回で はじめて こえたときだけ)。
  //   満タンは たまごの うしろの光が 金に脈打つ(雷タイプだけ 落雷も)
  // ----------------------------------------------------------------------
  const powerMeter = $("#power-meter");
  const powerPop = $(".power-pop");
  const eggSquish = $(".egg-squish");
  const eggFloor = $(".egg-floor");
  const chargeWave = $(".charge-wave");
  const limitRing = $(".limit-burst");
  const powerParts = [powerMeter, powerPop, eggSquish, eggFloor, chargeWave, limitRing];

  // 通常MAXの演出は再発火させず、限界突破専用の光を放つ。
  function limitBurst({ level, repeat }) {
    if (!eggVisible()) return;
    const labels = ["", "おうごんの つばさ！", "オーラ ぜんかい！", "まほうじん！", "そらへ とべ！", "にじの ちから！"];
    const label = repeat ? "パワー かいほう！" : labels[level];
    popPower(label, false);
    if (level >= 4) stopHops();
    gsap.fromTo(limitRing, { scale: .48, opacity: .96 },
      { scale: 1.6 + level * .24, opacity: 0, duration: .82, overwrite: true, ease: "power2.out" });
    gsap.fromTo(chargeWave, { scale: .78, opacity: 1 },
      { scale: 2.45, opacity: 0, duration: .68, overwrite: true, ease: "power2.out" });
    for (let i = 0; i < 5 + 2 * level; i++) spawnMote(2.8);
    if (level === 5) shockwave($(".shock-2"), { scale: 3.6, duration: .8, delay: .12 });
  }
  const POWER_MARKS = [[1 / 3, "いいぞ!"], [2 / 3, "もっと!"], [1, "パワー MAX!"]];
  const TAP_FX_GAP_MS = 80;   // 粒・うしろの光・魔法陣の はずみ だけを 間引く(④B から 卵の むにっ と ボタンは 間引かない)
  let lastTapFx = -Infinity;
  let fullPulse = null;
  let seenPeak = 0;   // ひとことを出し終えた いちばん高い値

  // 直近3打の間隔だけで勢いを決める。受付とパワーの計算には使わない。
  const rushRing = $(".rush-ring");
  const tip = $(".meter-tip");
  let tipFlash;
  const gems = $$(".gem-light");
  const fill = $(".dais-normal .charge-fill");
  const sparks = Array.from({ length: 20 }, () => {
    const spark = document.createElement("span");
    spark.className = "tap-spark";
    eggFloor.append(spark);
    return spark;
  });
  const sparkAnimations = new Array(sparks.length);
  function stopSparks() {
    tipFlash?.cancel();
    for (const anim of sparkAnimations) anim?.cancel();
  }
  let sparkCursor = 0;
  let recentHits = [];
  let releaseCall = null;
  function tapImpact(ratio, now, previousPeak, mash) {
    recentHits = recentHits.filter(at => now - at < 600);
    recentHits.push(now);
    if (recentHits.length > 3) recentHits.shift();
    const fast = recentHits.length === 3 && now - recentHits[0] < 390;
    const steady = recentHits.length >= 2 && now - recentHits.at(-2) < 350;
    if (fast) {
      gsap.to(rushRing, { rotation: "+=215", opacity: .92, duration: .24, ease: "none", overwrite: true,
        onComplete: () => gsap.to(rushRing, { opacity: 0, rotation: "+=125", duration: .38 }) });
    }
    if (ratio >= 1) return;
    // 通常の台座の弧を540pxの箱へ換算。光は帯の先端へ、火花だけ上へ飛ばす。
    const x = 91 + ratio * 358;
    const y = 307 + 36 * ratio * (1 - ratio);
    tipFlash?.cancel();
    tipFlash = tip.animate([
      { transform: `translateY(${y - 12}px) scale(1.25)`, opacity: 1 },
      { transform: `translateY(${y - 12}px) scale(.55)`, opacity: 0 },
    ], 300);
    gsap.fromTo(fill, { strokeWidth: 94 }, { strokeWidth: 84, duration: .19, overwrite: true });
    for (let i = 0; i < (fast ? 5 : steady ? 3 : 1); i++) {
      const slot = sparkCursor++ % sparks.length;
      sparkAnimations[slot]?.cancel();
      sparkAnimations[slot] = sparks[slot].animate([
        { transform: `translate(${x - 5}px,${y - 7}px) scale(1.2)`, opacity: 1 },
        { transform: `translate(${x + Math.random() * 90 - 45}px,${y - 38 - Math.random() * 60}px) scale(.6)`, opacity: 0 },
      ], 380);
    }
    if (Math.floor(ratio * 5) > Math.floor(previousPeak * 5)) {
      gsap.fromTo(gems, { opacity: 1, scale: 1.5 }, { opacity: 0, scale: .8, duration: .5, overwrite: true, onComplete: clear(gems) });
    }
    if (mash && ratio >= .8) {
      stage.classList.add("charge-finale");
      eggHop.style.setProperty("--charge-rise", Math.round(-110 * (ratio - .8)) + "px");
    }
  }

  function releasePower(label, releaseMs) {
    const launch = () => {
      releaseCall = null;
      stage.classList.remove("charge-hold", "charge-finale");
      if (stage.dataset.scene === "s3" && stage.hasAttribute("data-power-full")) popPower(label, true);
    };
    if (!releaseMs) { launch(); return; }
    stage.classList.add("charge-hold");
    eggHop.style.setProperty("--launch-y", "-22px");
    stopSparks();
    gsap.killTweensOf([rushRing, eggFloor]);
    gsap.set(rushRing, { opacity: 0 });
    gsap.set(eggFloor, { scale: 1 });
    killTapSquish();
    releaseCall = gsap.delayedCall(releaseMs / 1000, launch);
  }

  stage.addEventListener("powertap", (ev) => {
    if (stage.dataset.scene !== "s3") return;
    const { power, peak, max } = ev.detail;
    const ratio = power / max;
    const now = performance.now();
    if (releaseCall) return;
    if (ev.detail.gained && ev.detail.pos && eggVisible() && !appearing) tapImpact(ratio, now, seenPeak / max, ev.detail.onlyMax);
    // しぐさの とちゅうに 押された:その押下の中で しぐさを 解き、下の ふつうの むにっ・音を そのまま 出す
    if (gestureTl) releaseGesture();
    // 卵が出ていれば、何回かに1回 ヒビが 先取りして伸びる(見た目の間引き TAP_FX_GAP_MS より前で数える)
    if (!stage.dataset.evolution && eggVisible() && ++tapCount % TAP_CRACK_EVERY === 0) boostCracks();
    // 区切りを この回で はじめて こえた1回だけ ひとこと(減ってから また こえても・満タンのまま押しても 出さない)。
    // いちばん たまった値(peak)が 上がったときだけ 見る。peak が下がった = 新しい がったい
    if (peak < seenPeak) seenPeak = 0;
    if (peak > seenPeak) {
      // いちどに 2つ こえたとき(誕生の 直前に MAX へ 寄せた など)は 高いほう
      const mark = [...POWER_MARKS].reverse().find(([r]) => {
        const at = Math.ceil(r * max);
        return seenPeak < at && peak >= at;
      });
      seenPeak = peak;
      // 色連打(fusion.js の onlyMax):1色ごとの よろこびが ほめるので「いいぞ!」「もっと!」は 出さない(MAX だけ)
      if (mark?.[0] === 1) {
        releasePower(mark[1], ev.detail.releaseMs);
        return;
      }
      if (mark && !ev.detail.onlyMax) popPower(mark[1], false);
    }
    // ④B:卵の むにっは 押下ごとに 1本(間引かない。ボタン・音と 同じ処理の中で 始める)
    if (pressOn) tapSquish(ratio, ev.detail.gained && ev.detail.onlyMax);
    if (now - lastTapFx < TAP_FX_GAP_MS) return;
    lastTapFx = now;
    // 粒が うずへ 吸いこまれる(うずの中心 = たまご)。たまるほど 多く
    const moving = recentHits.length >= 2 && now - recentHits.at(-2) < 350;
    for (let i = 0; i < (moving ? 3 + Math.round(2 * ratio) : 1); i++) spawnMote(moving ? 2.8 : 1.8);
    if (!eggVisible() || appearing) return;
    // たまごが むにっ(底を軸に。たまるほど 強く)。④ の前の形(?eggpress=0)
    if (!pressOn) {
      const k = 0.04 + 0.05 * ratio;
      gsap.fromTo(eggSquish, { scaleX: 1 + k, scaleY: 1 - k },
        { scaleX: 1, scaleY: 1, duration: 0.35, ease: "elastic.out(1, 0.5)", overwrite: "auto" });
    }
    // うしろの光が ぽわっ(満タンで 脈打っているときは 脈に まかせる)
    if (!fullPulse) {
      gsap.fromTo(eggGlow, { scale: 1.12 + 0.12 * ratio }, { scale: 1, duration: 0.4, ease: "power2.out", overwrite: "auto", onComplete: clear(eggGlow) });
    }
    // 魔法陣が はずむ
    gsap.fromTo(eggFloor, { scale: 1.06 }, { scale: 1, duration: 0.3, ease: "back.out(3)", overwrite: "auto", onComplete: clear(eggFloor) });
  });

  // ----------------------------------------------------------------------
  // ④ 一打ずつ 手応えが返る ボタンと たまご(2026年12月14日。design/fusion-wait-04.md)
  //   ?eggpress=0 で ④の前(ボタンは core.js の .pressed と CSS の 80ms の transition・卵は 0.35秒の elastic・音は zap)。
  //   開発者メニューの「④ 押し心地」でも 切りかえ(fusion.js の window.monjanEggPress → setPressOn)
  //   ボタン(④A)… 押した面(.knob-face)だけを Web Animations で 沈めて はね返す(合成器で動く transform と、面の上の 光 .knob-shine の opacity だけ)。
  //                台座 .knob-base・字・押せる範囲は 動かさない。左・中・右 それぞれ 動きは 1本で、戻る とちゅうに 押されたら いまの形から 沈め直す。
  //                いまの形は 前の動きの 経過時間から 計算する(入力のたびに スタイルや 大きさを 読まない)
  //   たまご(④B)… 押すたびに .egg-squish を 25ms で つぶし → 85ms まで 縦に のびて はね返り → 110ms で もとへ(卵用の 動きは 1本だけ)
  // ----------------------------------------------------------------------
  let pressOn = new URLSearchParams(location.search).get("eggpress") !== "0";
  // ボタンの一打(ms・px・倍率。1920×1080 の 舞台の上の値。舞台と いっしょに 縮む)
  const KNOB = {
    startY: 3,            // 0ms:入力の処理の中で すぐ ここまで(前の動きが これより 深ければ そこから)
    downMs: 25,           // 底に 着く
    depth: 10,            // 底の深さ(面が 台座の下に はみ出すなら 8 へ)
    bottom: [1.03, 0.94], // 底での 横・縦
    upMs: 75,             // はね返って 元の位置を 少し こえる
    over: -1.5,           // こえる量(上へ)
    overScale: [0.99, 1.02],
    endMs: 105,           // 原寸・元の位置(毎秒8回でも 次の押下まで 約20ms 余る)
    shine: 0.22,          // 押した瞬間の 面の光(opacity)
    shineBottom: 0.42,    // 底の近くで また押された(押し直しを 光で 知らせる)
    shineMs: 90,
    samples: [0, 8, 16, 25, 33, 41, 50, 58, 66, 75, 83, 90, 97, 105],   // キーフレームを とる時刻(この あいだは 直線)
  };
  const easeOut2 = (u) => 1 - (1 - u) * (1 - u);
  const easeOut3 = (u) => 1 - Math.pow(1 - u, 3);
  const easeInOut = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u);
  // from(押した時点の形)から 始めて t ms の 形 [y, 横, 縦]
  function knobPose(from, t) {
    const [bx, by] = KNOB.bottom;
    const [ox, oy] = KNOB.overScale;
    if (t <= 0) return [Math.max(from[0], KNOB.startY), from[1], from[2]];
    if (t < KNOB.downMs) {
      const e = easeOut2(t / KNOB.downMs);
      const y0 = Math.max(from[0], KNOB.startY);
      return [y0 + (KNOB.depth - y0) * e, from[1] + (bx - from[1]) * e, from[2] + (by - from[2]) * e];
    }
    if (t < KNOB.upMs) {
      const e = easeOut3((t - KNOB.downMs) / (KNOB.upMs - KNOB.downMs));
      return [KNOB.depth + (KNOB.over - KNOB.depth) * e, bx + (ox - bx) * e, by + (oy - by) * e];
    }
    if (t < KNOB.endMs) {
      const e = easeInOut((t - KNOB.upMs) / (KNOB.endMs - KNOB.upMs));
      return [KNOB.over * (1 - e), ox + (1 - ox) * e, oy + (1 - oy) * e];
    }
    return [0, 1, 1];
  }
  const REST = [0, 1, 1];
  // 位置 → { anim, shineAnim, from(その動きの はじめの形)}
  // ※ var:stopEggFx・stopPowerFx(上で 定義)から 読みこみの とちゅうに 呼ばれても 落ちないように
  var knobs = {};
  ["left", "center", "right"].forEach((pos) => {
    const btn = $("#btn-" + pos);
    const face = btn && btn.querySelector(".knob-face");
    if (face) knobs[pos] = { btn, face, shine: face.querySelector(".knob-shine"), anim: null, shineAnim: null, from: REST };
  });
  // 押した面を 沈めて はね返す(fusion.js の animatePress から。押した処理の中で すぐ 始める)。扱ったら true
  function knobPress(pos) {
    const k = knobs[pos];
    if (!pressOn || !k || !k.face.animate) return false;
    k.btn.classList.remove("pressed");   // s2 の「がったい!」から 残った 古い印は 使わない(CSS も s3 では 見ない)
    // いまの形:前の動きの 経過時間から(終わっていれば 原寸)
    let now = REST;
    if (k.anim && k.anim.playState !== "finished" && k.anim.playState !== "idle") {
      now = knobPose(k.from, Number(k.anim.currentTime) || 0);
      k.anim.cancel();
    }
    const from = now;
    const frames = KNOB.samples.map((t) => {
      const [y, sx, sy] = knobPose(from, t);
      return { offset: t / KNOB.endMs, transform: `translateY(${y.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` };
    });
    k.from = from;
    k.anim = k.face.animate(frames, { duration: KNOB.endMs, easing: "linear" });
    if (k.shine) {
      if (k.shineAnim) k.shineAnim.cancel();
      const peak = from[0] >= KNOB.depth * 0.7 ? KNOB.shineBottom : KNOB.shine;
      k.shineAnim = k.shine.animate([{ opacity: peak }, { opacity: 0 }], { duration: KNOB.shineMs, easing: "ease-out" });
    }
    return true;
  }
  // 原状へ(場面の切りかえ・誕生・リセット)
  function resetKnobs() {
    if (!knobs) return;
    Object.values(knobs).forEach((k) => {
      if (k.anim) { k.anim.cancel(); k.anim = null; }
      if (k.shineAnim) { k.shineAnim.cancel(); k.shineAnim = null; }
      k.from = REST;
    });
  }

  // たまごの むにっ(④B)。底を 軸に(.egg-squish の transform-origin)
  const SQUISH = {
    startRate: 0.45,   // 押した その コマで もう ここまで つぶす(最大の つぶれ k に対する 割合)
    downSec: 0.025,    // いちばん つぶれる(ボタンが 底に 着くのと 同じころ)
    stretch: [0.35, 0.45],   // はね返りの 横の細り・縦の のび(k に対する 割合)
    upSec: 0.06,       // 25〜85ms
    backSec: 0.025,    // 85〜110ms
  };
  let squishAnimation = null;
  function killTapSquish() {
    squishAnimation?.cancel();
    squishAnimation = null;
  }
  function tapSquish(ratio, mashHit) {
    if (!eggVisible() || appearing || (callActive && !mashHit)) return;
    const k = .04 + .05 * ratio;
    const [nx, ny] = SQUISH.stretch;
    const { startRate, downSec, upSec, backSec } = SQUISH;
    const duration = downSec + upSec + backSec;
    const ease = "cubic-bezier(.33333,1,.66667,1)";
    killTapSquish();
    // ボタンと同じく、押下ごとに変形だけをブラウザーに渡す。終了時に元の姿に戻る。
    squishAnimation = eggSquish.animate([
      { transform: `scale(${1 + k * startRate},${1 - k * startRate})`, easing: ease },
      { transform: `scale(${1 + k},${1 - k})`, offset: downSec / duration, easing: ease },
      { transform: `scale(${1 - k * nx},${1 + k * ny})`, offset: (downSec + upSec) / duration, easing: "ease-in-out" },
      { transform: "scale(1)" },
    ], duration * 1000);
  }
  function setPressOn(on) {
    pressOn = !!on;
    killTapSquish();
    resetKnobs();
  }

  function popPower(text, full) {
    holdCall(CALL_FX.afterPopMs);   // 節目の文字が 消えて 少し あくまで 色あそびの 予告を 待つ
    gsap.killTweensOf(powerPop);
    powerPop.textContent = text;
    gsap.timeline({ onComplete: clear(powerPop) })
      .fromTo(powerPop, { opacity: 1, scale: 0.3, y: 30 }, { scale: 1, y: 0, duration: 0.4, ease: "back.out(3)" })
      .to(powerPop, { opacity: 0, y: -30, duration: 0.35, ease: "power2.in" }, "+=0.6");
    if (!full) return;
    // 台座から外へ広がる金の波。属性の絵がないときも同じタイミングで出す。
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(chargeWave, { opacity: 1, scale: .85 },
        { opacity: 0, scale: 2.35, duration: .85, ease: "power2.out", overwrite: true, onComplete: clear(chargeWave) });
    }
    // 変身の とちゅうは 文字と 脈だけ(変身の 衝撃波と 重ねない・あとから 出さない)
    if (performance.now() >= transformUntil && !auraBig()) {
      // 満タン(①② の形・未判明):たまごから 衝撃波と粒。雷タイプだけ うずへ落雷も
      shockwave($(".shock-1"), { scale: 2.8, duration: 0.9 });
      for (let i = 0; i < 16; i++) spawnMote(2.2);
      if (eggType() === "thunder") strike({ onVortex: true });
    }
    // 満タンのあいだ たまごの うしろの光が 脈打つ(誕生・場面が変わったら stopPowerFx で止める)
    if (!fullPulse) {
      gsap.killTweensOf(eggGlow, "scale");
      fullPulse = eggGlow.animate([{ transform: "scale(1)" }, { transform: "scale(1.18)" }],
        { duration: 350, easing: "cubic-bezier(.37,0,.63,1)", direction: "alternate", iterations: Infinity });
    }
  }

  function stopPowerFx() {
    releaseCall?.kill();
    releaseCall = null;
    stage.classList.remove("charge-hold", "charge-finale");
    eggHop.style.removeProperty("--charge-rise");
    eggHop.style.removeProperty("--launch-y");
    recentHits = [];
    window.sfx?.stopCharge?.();
    stopSparks();
    gsap.killTweensOf([rushRing, fill, ...gems]);
    clear([rushRing, ...gems])();
    fill.style.removeProperty("stroke-width");
    if (fullPulse) { fullPulse.cancel(); fullPulse = null; }
    killTapSquish();
    resetKnobs();
    killAura();
    seenPeak = 0;
    gsap.killTweensOf(powerParts);
    clear(powerParts)();
  }

  // いまの パワー(0〜1。fusion.js が #power-meter に書く --power)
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
    if (eggVisible() && !callActive) rattleEgg(0.9, 0.45);
    for (let i = 0; i < 12; i++) spawnMote(1.6);
    sound("tick");
  });

  // ----------------------------------------------------------------------
  // がったいの始め:写真と動物の玉が うずへ 吸いこまれる(2026年11月30日。依頼者と決めた)
  //   吸いこむ動きは style.css の orb-swallow(0.3秒待って 1.6秒)。ここは 吸いこみ終わった瞬間の 受け:
  //   中心の光が ぽわっ・粒・小さな衝撃波・音。続けて うずが 中心へ縮んで消える(style.css の swirl-collapse。1.9〜2.8秒)ので、
  //   そのあいだ 粒を 多めに 吸いこませ、縮みきったところで 低い音。終わる前に がったいから 離れたら 出さない
  // ----------------------------------------------------------------------
  // 吸い込まれたあとの見えない腕・葉の輪は回転を続けない。次の合体で再開する。
  stage.addEventListener("animationend", (event) => {
    if (event.animationName === "swirl-collapse" || event.animationName === "orb-swallow") {
      event.target.classList.add("absorbed");
    }
  });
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
    else {
      stopSwallow();
      for (const layer of $$(".absorbed")) layer.classList.remove("absorbed");
    }
  };
  new MutationObserver(() => {
    const scene = stage.dataset.scene;
    if (scene === lastScene) return;
    if (lastScene === "s4") {
      // 誕生で足した要素(大きな絵・粒・光・文字)を 片づける(下の resetBornFx)
      resetBornFx();
      gsap.killTweensOf(moved());
      gsap.set(moved(), { clearProps: "all" });
      // 光の輪は 誕生で消した透明度だけ もどす(fusion.js が書いた --power は残す)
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
  // 誕生(birth.js の playBirth から呼ばれる)。2026年12月13日に「大きな絵を先に見せて カードに収める」形に作り直した
  // (design/birth-handoff.md の ④。依頼者が プレビューで見て決めた。前の「カードが回って出る」形は archive/20261213_before_birth_reveal/)
  //   (進化の卵だけ、この前に 約3.2秒の ヒビの段:ピキッ…ピキッ…ピキピキッ → 間。crackSteps。下の秒は すべて その分 うしろへ)
  //   0〜1.6  光が集まり、鼓動に合わせて卵が膨らむ。最後はヒビに光を集める
  //   1.6〜2.2 静寂:発光した卵だけを残して止める
  //   2.2 pop  割れる(現行の殻・閃光・衝撃波・揺れ・葉と花びら・crack。ファンファーレの主音)。showCard() はここで1回
  //   2.4〜2.8 絵の先行公開:光の中から 大きな絵が出て 少し弾んで止まる
  //   2.8〜3.3 属性の一撃:絵の外周から 属性ごとの粒・形が1回広がる
  //   3.8〜5.1 「たんじょう！」が 絵の下のふち(顔を避ける)に弾んで着地 + 着地音
  //   5.1〜5.6 大きな絵が カードの絵枠へ縮んで収まる(同じコマで本物の絵に入れかえる)・枠と説明欄が出る
  //   5.6〜6.1 カード完成:縁と後光が光り、虹の光沢が1回横切る → 標準の光に落ちつく。ここで Promise を解決
  //   名前が決まった瞬間(#card-name に pop が付く)に「〇〇！！」(表示だけ。データには「！！」を付けない)
  // ----------------------------------------------------------------------
  const BIRTH_Q = new URLSearchParams(location.search);
  // 動きを減らす:?rm=1 で 揺れ・回転・閃光を止めて試せる(OS の「動きを減らす」のときは このファイルの先頭で 何もしない = CSS の演出)
  const RM = BIRTH_Q.get("rm") === "1";
  const MUTED = BIRTH_Q.get("sound") === "0";

  // 属性の色(明るい色 = 粒・文字 / 濃い色 = ふち。濃い色は カードの .el-* と同じ)
  const TYPE_LIGHT = { fire: "#ffb05a", water: "#7fd3ff", nature: "#a6ea7a", light: "#ffe27a", thunder: "#fff06a", dark: "#c9a6ff", wind: "#9ff5de", earth: "#e7b07a", neutral: "#f2f6fa" };
  const TYPE_DEEP = { fire: "#a72d2d", water: "#176aa1", nature: "#33743e", light: "#a77c1d", thunder: "#9a8a00", dark: "#51398d", wind: "#277a69", earth: "#77502c", neutral: "#536e80" };
  const EL_KEYS = { "el-fire": "fire", "el-water": "water", "el-nature": "nature", "el-light": "light", "el-thunder": "thunder", "el-dark": "dark", "el-wind": "wind", "el-earth": "earth", "el-neutral": "neutral" };
  function birthType() {
    if (eggType()) return eggType();
    const cls = ($("#card-element") || { className: "" }).className.split(/\s+/).find((c) => EL_KEYS[c]);
    return cls ? EL_KEYS[cls] : "neutral";
  }

  // 大きな絵の置き場所(舞台の座標。うずの中心 (960, 520) に 1000×750)
  const ART = { cx: 960, cy: 520, w: 1000, h: 750 };
  ART.left = ART.cx - ART.w / 2; ART.top = ART.cy - ART.h / 2;
  ART.right = ART.left + ART.w; ART.bottom = ART.top + ART.h;

  // 足す要素は 1回だけ作って 使い回す(くり返しても 増えない)。印に data-born
  const shardsLayer = $(".egg-shards");
  function make(tag, cls, parent, before = null) {
    const node = document.createElement(tag);
    node.className = cls;
    node.dataset.born = "";
    node.setAttribute("aria-hidden", "true");
    parent.insertBefore(node, before);
    return node;
  }
  // 台座・卵の直後ろ。限界突破中の光もまとめて暗くする。
  const hush = make("span", "born-hush", area, egg);
  const gather = make("span", "born-gather", area, egg);
  for (let i = 0; i < 32; i++) {
    const ray = document.createElement("i");
    ray.style.setProperty("--angle", (i * 137.51) + "deg");
    ray.style.setProperty("--delay", ((i * 73) % 400) + "ms");
    ray.style.setProperty("--reach", (590 + i * 97 % 390) + "px");
    gather.appendChild(ray);
  }
  const rays = make("span", "born-rays", sceneArt, shardsLayer);      // 光:背後の金の光線
  const ring = make("span", "born-ring", sceneArt, shardsLayer);      // 闇・風:絵を囲む輪
  const pillars = [make("span", "born-pillar born-pillar-l", sceneArt, shardsLayer), make("span", "born-pillar born-pillar-r", sceneArt, shardsLayer)];
  const aura = make("span", "born-aura", sceneArt, shardsLayer);      // 絵のうしろの光
  const art = make("div", "born-art", sceneArt, shardsLayer);         // 大きな絵(カードの絵と同じ src)
  const artImg = make("img", "born-art-img", art);
  artImg.alt = "";
  const artLight = make("span", "born-art-light", art);               // 絵にかぶせた白い光(うすれて 絵が見える。filter は使わない)
  const boltSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  boltSvg.setAttribute("class", "born-bolts");
  boltSvg.setAttribute("viewBox", "0 0 1920 1080");
  boltSvg.dataset.born = "";
  sceneArt.insertBefore(boltSvg, shardsLayer.nextSibling);
  const burstCanvas = make("canvas", "born-burst", sceneArt, shardsLayer.nextSibling);
  // 座標は1920×1080のまま、属性の粒を描く面だけ実際の表示解像度に合わせる。
  function fitBurstCanvas() {
    const scale = Math.min(1, Math.min(innerWidth / 1920, innerHeight / 1080) * devicePixelRatio);
    const w = Math.max(1, Math.round(1920 * scale)), h = Math.max(1, Math.round(1080 * scale));
    if (burstCanvas.width === w && burstCanvas.height === h) return;
    burstCanvas.width = w;
    burstCanvas.height = h;
    bctx.setTransform(w / 1920, 0, 0, h / 1080, 0, 0);
  }
  const title = make("div", "born-title", sceneArt, shardsLayer.nextSibling);
  const nameShout = make("div", "born-name", stage);
  const headline = document.getElementById("headline");
  const card = $("#card");
  const cardImg = $("#card-img");
  // カードの中の光(縁と後光)と 絵の光沢。カードの中に置くので 名前えらびで縮んでも いっしょに動く
  const cardGlow = make("span", "born-card-glow", card);
  const foil = make("span", "born-foil", $(".card-art"));
  const bornParts = [hush, rays, ring, ...pillars, aura, art, artLight, title, nameShout, cardGlow, foil, boltSvg];

  // ----- 属性の粒(canvas 1枚。粒は はじめに作った入れ物を使い回す。GSAP の時計で動かすので 止める・ゆっくりにも ついてくる) -----
  const bctx = burstCanvas.getContext("2d");
  const POOL = Array.from({ length: 90 }, () => ({ alive: false }));
  const spriteCache = new Map();
  function glowSprite(color) {
    if (spriteCache.has(color)) return spriteCache.get(color);
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.25, color);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    spriteCache.set(color, c);
    return c;
  }
  function emit(p) {
    const slot = POOL.find((s) => !s.alive);
    if (!slot) return;
    for (const k of Object.keys(slot)) delete slot[k];
    Object.assign(slot, { alive: true, age: 0, delay: 0, vx: 0, vy: 0, g: 0, drag: 0, rot: 0, vr: 0, size: 8, life: 1, grow: 0 }, p);
    if (RM) slot.vr = 0;
    // 舞台は 1920px と広いので、粒は 書いた値の 1.5倍で描く(はじめは 小さすぎて 絵のまわりで 目立たなかった)
    slot.size *= 1.5;
    if (slot.len) slot.len *= 1.4;
    startBurstTicker();
  }
  let burstTicking = false;
  function startBurstTicker() {
    if (burstTicking) return;
    burstTicking = true;
    fitBurstCanvas();
    gsap.ticker.add(burstTick);
  }
  function stopBurst() {
    if (!burstTicking) return;
    POOL.forEach((p) => { p.alive = false; });
    bctx.clearRect(0, 0, 1920, 1080);
    if (burstTicking) { gsap.ticker.remove(burstTick); burstTicking = false; }
  }
  function star(g, r, points = 5, inner = 0.45) {
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 ? r * inner : r;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
  }
  function drawParticle(p, t) {
    const g = bctx;
    // あらわれる(はじめの 1割)→ 消える(あとの 4割)
    const alpha = Math.min(1, t / 0.1) * (t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1);
    g.save();
    g.globalAlpha = alpha * (p.alpha ?? 1);
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    const s = p.grow ? Math.min(1, p.age / p.grow) : 1;
    const size = p.size * s;
    switch (p.kind) {
      case "glow": {
        g.globalCompositeOperation = "lighter";
        const d = size * 6;
        g.drawImage(glowSprite(p.color), -d / 2, -d / 2, d, d);
        break;
      }
      case "star":
        g.globalCompositeOperation = "lighter";
        g.fillStyle = p.color;
        star(g, size, p.points || 5);
        g.fill();
        break;
      case "flower":
        g.fillStyle = p.color;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          g.beginPath();
          g.ellipse(Math.cos(a) * size * 0.55, Math.sin(a) * size * 0.55, size * 0.5, size * 0.32, a, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = "#ffe27a";
        g.beginPath();
        g.arc(0, 0, size * 0.28, 0, Math.PI * 2);
        g.fill();
        break;
      case "leaf":
        g.fillStyle = p.color;
        g.beginPath();
        g.ellipse(0, 0, size, size * 0.45, 0, 0, Math.PI * 2);
        g.fill();
        break;
      case "rock":
        g.fillStyle = p.color;
        g.strokeStyle = "#3b2614";
        g.lineWidth = 2;
        g.beginPath();
        p.pts.forEach(([px, py], i) => (i ? g.lineTo(px * size, py * size) : g.moveTo(px * size, py * size)));
        g.closePath();
        g.fill();
        g.stroke();
        break;
      case "bubble":
        g.strokeStyle = p.color;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(0, 0, size, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = "rgba(255,255,255,.7)";
        g.beginPath();
        g.arc(-size * 0.35, -size * 0.35, size * 0.22, 0, Math.PI * 2);
        g.fill();
        break;
      case "drop": {
        const sp = Math.hypot(p.vx, p.vy) || 1;
        g.rotate(Math.atan2(p.vy, p.vx) - p.rot);
        g.fillStyle = p.color;
        g.beginPath();
        g.ellipse(0, 0, size * (1 + sp / 500), size * 0.55, 0, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case "streak":
        g.rotate(Math.atan2(p.vy, p.vx) - p.rot);
        g.strokeStyle = p.color;
        g.lineCap = "round";
        g.lineWidth = size;
        g.beginPath();
        g.moveTo(-p.len, 0);
        g.lineTo(0, 0);
        g.stroke();
        break;
      default:
        break;
    }
    g.restore();
  }
  function burstTick(time, deltaTime) {
    const paused = gsap.globalTimeline.paused();
    const dt = paused ? 0 : Math.min(0.05, deltaTime / 1000) * gsap.globalTimeline.timeScale();
    bctx.clearRect(0, 0, 1920, 1080);
    let any = false;
    for (const p of POOL) {
      if (!p.alive) continue;
      any = true;
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age += dt;
      if (p.age >= p.life) { p.alive = false; continue; }
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k; p.vy *= k;
      p.vy += p.g * dt;
      if (p.wobble) p.vx += Math.sin(p.age * 6 + p.seed) * p.wobble * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      drawParticle(p, p.age / p.life);
    }
    if (!any) stopBurst();
  }

  const rnd = gsap.utils.random;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  // 絵のふちの点(u:0〜1 で一周)と 外向きの向き
  function edgePoint(u = Math.random()) {
    const per = 2 * (ART.w + ART.h);
    let d = u * per;
    if (d < ART.w) return { x: ART.left + d, y: ART.top, nx: 0, ny: -1 };
    d -= ART.w;
    if (d < ART.h) return { x: ART.right, y: ART.top + d, nx: 1, ny: 0 };
    d -= ART.h;
    if (d < ART.w) return { x: ART.right - d, y: ART.bottom, nx: 0, ny: 1 };
    d -= ART.w;
    return { x: ART.left, y: ART.bottom - d, nx: -1, ny: 0 };
  }
  // 中心から外へ(ふちの点から 放射状。角に向かって ばらける)
  function outward(pt) {
    const a = Math.atan2(pt.y - ART.cy, pt.x - ART.cx);
    return { ux: Math.cos(a), uy: Math.sin(a) };
  }
  const ROCK_SHAPES = [
    [[-1, -0.6], [0.2, -1], [1, -0.3], [0.7, 0.8], [-0.5, 0.9]],
    [[-0.9, -0.2], [-0.2, -1], [0.9, -0.6], [1, 0.5], [0, 1], [-0.8, 0.7]],
    [[-1, 0], [-0.3, -0.9], [0.8, -0.8], [0.9, 0.6], [-0.4, 1]],
  ];

  // ジグザグの電光(from → 外へ)と 枝1本
  function zigzag(x0, y0, x1, y1, steps, spread) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const j = i === 0 || i === steps ? 0 : rnd(-spread, spread);
      const nx = -(y1 - y0), ny = x1 - x0;
      const len = Math.hypot(nx, ny) || 1;
      pts.push([x0 + (x1 - x0) * t + (nx / len) * j, y0 + (y1 - y0) * t + (ny / len) * j]);
    }
    return pts;
  }
  function boltGroup(points) {
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const d = "M" + points.map(([x, y]) => `${x.toFixed(0)} ${y.toFixed(0)}`).join(" L");
    ["born-bolt-glow", "born-bolt-core"].forEach((cls) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("class", cls);
      path.setAttribute("d", d);
      g.appendChild(path);
    });
    return g;
  }

  // 属性の一撃(誕生の 2.0秒。tl に 足す)。count は パワーで 約 34〜54 粒(バトルの「標準」28・「派手」54 を目安)
  function typeBurst(tl, at, type, power) {
    const n = Math.round((RM ? 18 : 34) + (RM ? 8 : 20) * power);
    const light = TYPE_LIGHT[type];
    tl.add(() => {
      switch (type) {
        case "fire":
          for (let i = 0; i < n; i++) {
            const side = i % 3 === 0 ? (Math.random() < 0.5 ? ART.left : ART.right) : rnd(ART.left, ART.right);
            emit({ kind: "glow", x: side + rnd(-30, 30), y: ART.bottom - rnd(0, 160), vx: rnd(-50, 50), vy: rnd(-520, -300), g: 120, drag: 0.4,
              size: rnd(7, 13), life: rnd(1.0, 1.6), delay: rnd(0, 0.35), color: pick(["#ffd27a", "#ff8a3d", "#ff5a2a"]), wobble: 260, seed: rnd(0, 6) });
          }
          break;
        case "water":
          for (let i = 0; i < Math.round(n * 0.65); i++) {
            const pt = edgePoint();
            const { ux, uy } = outward(pt);
            const sp = rnd(380, 640);
            emit({ kind: "drop", x: pt.x, y: pt.y, vx: ux * sp, vy: uy * sp - 180, g: 700, size: rnd(6, 10), life: rnd(0.8, 1.2), color: pick(["#bfe9ff", "#7fd3ff", "#ffffff"]) });
          }
          for (let i = 0; i < Math.round(n * 0.35); i++) {
            emit({ kind: "bubble", x: rnd(ART.left, ART.right), y: ART.bottom - rnd(0, 120), vy: rnd(-260, -140), size: rnd(11, 20), life: rnd(1.4, 2.0),
              delay: rnd(0, 0.4), color: "#bfe9ff", wobble: 160, seed: rnd(0, 6) });
          }
          break;
        case "nature":
          for (let i = 0; i < Math.round(n * 0.45); i++) {
            const pt = edgePoint((i + Math.random() * 0.5) / Math.round(n * 0.45));
            emit({ kind: "flower", x: pt.x, y: pt.y, size: rnd(20, 30), life: rnd(1.3, 1.7), grow: 0.25, delay: rnd(0, 0.3), vr: rnd(-1, 1),
              color: pick(["#f7a8c4", "#fff8e6", "#ffd3e2"]) });
          }
          for (let i = 0; i < Math.round(n * 0.55); i++) {
            const pt = edgePoint();
            const { ux, uy } = outward(pt);
            emit({ kind: "leaf", x: pt.x, y: pt.y, vx: ux * rnd(120, 260), vy: uy * rnd(120, 260) - 60, g: 90, drag: 0.8, size: rnd(13, 20), life: rnd(1.3, 1.8),
              vr: rnd(-5, 5), color: pick(["#6cc04a", "#9fd86c", "#3f8f4a"]), wobble: 120, seed: rnd(0, 6) });
          }
          break;
        case "thunder": {
          // 4つの角から外へ 枝分かれする電光(画面ぜんたいは光らせない。1回 ちらつくだけ)
          boltSvg.replaceChildren();
          const corners = [[ART.left, ART.top, -1, -1], [ART.right, ART.top, 1, -1], [ART.right, ART.bottom, 1, 1], [ART.left, ART.bottom, -1, 1]];
          corners.forEach(([x, y, sx, sy]) => {
            const ex = x + sx * rnd(160, 260), ey = y + sy * rnd(80, 160);
            const main = zigzag(x - sx * 30, y - sy * 30, ex, ey, 6, 24);
            boltSvg.appendChild(boltGroup(main));
            const from = main[rnd(2, 4, 1)];
            boltSvg.appendChild(boltGroup(zigzag(from[0], from[1], from[0] + sx * rnd(60, 120), from[1] + sy * rnd(70, 130) * -0.2 + rnd(30, 80), 4, 14)));
            for (let i = 0; i < Math.round(n / 4); i++) {
              const a = Math.atan2(sy, sx) + rnd(-0.7, 0.7);
              emit({ kind: "glow", x: ex, y: ey, vx: Math.cos(a) * rnd(260, 520), vy: Math.sin(a) * rnd(260, 520), drag: 2.4, size: rnd(3, 6), life: rnd(0.45, 0.8), color: pick(["#fff06a", "#ffffff", "#ffe14a"]) });
            }
          });
          gsap.killTweensOf(boltSvg);
          if (RM) gsap.fromTo(boltSvg, { opacity: 0 }, { opacity: 1, duration: 0.15, yoyo: true, repeat: 1, repeatDelay: 0.3 });
          else gsap.timeline()
            .fromTo(boltSvg, { opacity: 0 }, { opacity: 1, duration: 0.04 })
            .to(boltSvg, { opacity: 0.3, duration: 0.08 })
            .to(boltSvg, { opacity: 1, duration: 0.04 })
            .to(boltSvg, { opacity: 0, duration: 0.45, ease: "power2.in" });
          break;
        }
        case "light":
          gsap.killTweensOf(rays);
          gsap.timeline()
            .fromTo(rays, { opacity: 0, rotation: 0, scale: 0.8 }, { opacity: 1, scale: 1, rotation: RM ? 0 : 10, duration: 0.35, ease: "power2.out" })
            .to(rays, { opacity: 0, rotation: RM ? 0 : 24, duration: 1.0, ease: "power1.in" });
          for (let i = 0; i < n; i++) {
            emit({ kind: "star", x: rnd(ART.left - 80, ART.right + 80), y: rnd(ART.top - 160, ART.top + 40), vx: rnd(-30, 30), vy: rnd(150, 280), size: rnd(10, 17),
              life: rnd(1.1, 1.6), delay: rnd(0, 0.45), vr: rnd(-2, 2), color: pick(["#ffe27a", "#fff4c2", "#ffd34d"]) });
          }
          // ふちから 金の光の粒も 外へ(光線は 絵のうしろなので、絵の まわりにも 光を出す)
          for (let i = 0; i < Math.round(n * 0.5); i++) {
            const pt = edgePoint();
            const { ux, uy } = outward(pt);
            emit({ kind: "glow", x: pt.x, y: pt.y, vx: ux * rnd(200, 380), vy: uy * rnd(200, 380), drag: 1.6, size: rnd(5, 9), life: rnd(0.8, 1.2), color: "#ffe27a" });
          }
          break;
        case "dark":
          gsap.killTweensOf(ring);
          ring.dataset.kind = "dark";
          gsap.timeline()
            .fromTo(ring, { opacity: 0, scale: 0.92, rotation: 0 }, { opacity: 0.95, scale: 1, rotation: RM ? 0 : 90, duration: 0.5, ease: "power2.out" })
            .to(ring, { opacity: 0, rotation: RM ? 0 : 200, duration: 1.2, ease: "power1.in" });
          for (let i = 0; i < n; i++) {
            const pt = edgePoint();
            const { ux, uy } = outward(pt);
            const sp = rnd(160, 260);
            // ふちを なぞって 回る(接線)+ 少し外へ → ゆっくり 消える
            emit({ kind: "glow", x: pt.x, y: pt.y, vx: -uy * sp + ux * 40, vy: ux * sp + uy * 40, drag: 0.9, size: rnd(4, 8), life: rnd(1.6, 2.3),
              delay: rnd(0, 0.3), color: pick(["#a27bff", "#d07bff", "#6c4bd8"]) });
          }
          break;
        case "wind":
          gsap.killTweensOf(ring);
          ring.dataset.kind = "wind";
          gsap.timeline()
            .fromTo(ring, { opacity: 0, scale: 0.9, rotation: 0 }, { opacity: 1, scale: 1.04, rotation: RM ? 0 : -140, duration: 0.6, ease: "power2.out" })
            .to(ring, { opacity: 0, scale: 1.12, rotation: RM ? 0 : -220, duration: 0.6, ease: "power1.in" });
          for (let i = 0; i < n; i++) {
            const sp = rnd(900, 1300);
            emit({ kind: "streak", x: rnd(-300, 1500), y: rnd(500, 1150), vx: sp * 0.92, vy: -sp * 0.39, size: rnd(3, 6), len: rnd(80, 180), life: rnd(0.6, 0.9),
              delay: rnd(0, 0.45), color: pick(["#e8fff8", "#9ff5de", "#ffffff"]) });
          }
          break;
        case "earth":
          for (let i = 0; i < n; i++) {
            const x = rnd(ART.left + 40, ART.right - 40);
            const dir = x < ART.cx ? -1 : 1;
            emit({ kind: "rock", x, y: ART.bottom - rnd(0, 30), vx: dir * rnd(120, 380), vy: rnd(-820, -520), g: 1700, size: rnd(7, 15), life: rnd(1.1, 1.4),
              vr: rnd(-7, 7), rot: rnd(0, 6), pts: pick(ROCK_SHAPES), delay: rnd(0, 0.2), color: pick(["#a8774a", "#8a5c34", "#c99668"]) });
          }
          break;
        default: // 無:虹色の星が 放射状に
          for (let i = 0; i < n; i++) {
            const pt = edgePoint(i / n);
            const { ux, uy } = outward(pt);
            const sp = rnd(320, 620);
            emit({ kind: "star", x: pt.x, y: pt.y, vx: ux * sp, vy: uy * sp, drag: 1.4, size: rnd(11, 17), life: rnd(1.0, 1.4), vr: rnd(-3, 3),
              color: `hsl(${Math.round((i / n) * 360)}, 95%, 72%)` });
          }
          break;
      }
    }, at);
    if (type === "fire") {
      // 左右の火柱(下から立ちのぼって 消える)
      tl.fromTo(pillars, { opacity: 0, scaleY: 0.1 }, { opacity: 1, scaleY: 1.05, duration: 0.35, ease: "power3.out", stagger: 0.06 }, at);
      tl.to(pillars, { opacity: 0, scaleY: 1.2, duration: 0.6, ease: "power1.in" }, at + 0.45);
    }
    // どの属性も 絵のうしろの光を 属性の色で 1回 ふくらませる
    tl.add(() => aura.style.setProperty("--born-color", light), at);
    tl.fromTo(aura, { opacity: 0.85, scale: 0.9 }, { immediateRender: false, opacity: 0, scale: 1.25, duration: 0.9, ease: "power2.out" }, at);
  }

  // ----- 合成の音(素材なし。?sound=0 では鳴らさない)-----
  // バトル・F2 で 消音に したときも 鳴らさない。大きさは 効果音の 設定に 合わせる(sound.js の synthLevel。2026年12月18日)
  let audioCtx = null;
  let synthOut = null;
  function ac() {
    if (MUTED || (window.sfx && window.sfx.userMuted && window.sfx.userMuted())) return null;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) { return null; }
    return audioCtx;
  }
  // 合成の音の 出口(効果音の 大きさを かける)
  function out(a) {
    if (!synthOut) {
      synthOut = a.createGain();
      synthOut.connect(a.destination);
    }
    synthOut.gain.value = window.sfx && window.sfx.synthLevel ? window.sfx.synthLevel() : 1;
    return synthOut;
  }
  // 鼓動:どくん(低い2拍)
  function heartbeat() {
    const a = ac();
    if (!a) return;
    [0, 0.2].forEach((dt, i) => {
      const t = a.currentTime + dt;
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(i ? 70 : 85, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(i ? 0.5 : 0.8, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(g).connect(out(a));
      o.start(t);
      o.stop(t + 0.26);
    });
  }
  // ピキッ:殻に ヒビが 走る 高く 短い音(誕生の前の ヒビ。crackSteps)。強さ s は 0〜1 くらい
  function pikiSound(s = 0.5) {
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    // 高い「ピッ」を 2つ 少し ずらして(殻が 鳴る感じ)
    [[2700, 0, 0.16], [4100, 0.014, 0.1]].forEach(([f, dt, peak]) => {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = "triangle";
      const f0 = f * rnd(0.93, 1.07);
      o.frequency.setValueAtTime(f0, t + dt);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.72, t + dt + 0.06);
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(peak * s, t + dt + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.075);
      o.connect(g).connect(out(a));
      o.start(t + dt);
      o.stop(t + dt + 0.09);
    });
    // 「キッ」:ごく短い ノイズの 高いところだけ
    const len = Math.floor(a.sampleRate * 0.035);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const src = a.createBufferSource();
    src.buffer = buf;
    const hp = a.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2400;
    const g = a.createGain();
    g.gain.value = 0.45 * s;
    src.connect(hp).connect(g).connect(out(a));
    src.start(t);
  }
  // 着地:ぽん(短く上がる音 + 小さな「とん」)
  function landPop() {
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(520, t);
    o.frequency.exponentialRampToValueAtTime(1180, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(out(a));
    o.start(t);
    o.stop(t + 0.24);
    const b = a.createOscillator();
    const bg = a.createGain();
    b.type = "sine";
    b.frequency.setValueAtTime(140, t);
    b.frequency.exponentialRampToValueAtTime(60, t + 0.12);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(0.5, t + 0.008);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    b.connect(bg).connect(out(a));
    b.start(t);
    b.stop(t + 0.16);
  }
  // 静寂:くり返し流れている音(BGM・がったい中の曲・雨風)だけ 絞る(sound.js の sfx.duck)。前奏(fanfare)・効果音は そのまま。
  // 割れる瞬間(s4)に core.js が いつもの BGM を元へ戻し、がったい中の曲は 消す。戻っていなければ ここで戻す
  const duckLoops = () => { if (window.sfx && sfx.duck) sfx.duck(true); };
  const restoreLoops = () => { if (window.sfx && sfx.duck) sfx.duck(false); };

  // ----- 名前の発表「〇〇！！」(名前が決まった瞬間に1回。表示だけ)-----
  let birthSerial = 0;
  let shoutedFor = -1;
  function shoutName(name) {
    if (!name || shoutedFor === birthSerial || stage.dataset.scene !== "s4") return;
    shoutedFor = birthSerial;
    const type = birthType();
    nameShout.style.setProperty("--born-color", TYPE_LIGHT[type]);
    nameShout.style.setProperty("--born-deep", TYPE_DEEP[type]);
    nameShout.textContent = name + "！！";
    gsap.killTweensOf(nameShout);
    gsap.set(nameShout, { autoAlpha: 1, scale: 1, x: 0, y: 0 });
    // 見出し(たんじょう!)と 重なるので、発表のあいだだけ 隠す
    gsap.killTweensOf(headline);
    gsap.timeline().to(headline, { opacity: 0, duration: 0.12 }).to(headline, { opacity: 1, duration: 0.3 }, RM ? 1.4 : 1.6);
    // 長い名前は 幅に合わせて縮める(1400px まで)
    const fit = Math.min(1, 1400 / Math.max(1, nameShout.offsetWidth));
    if (RM) {
      gsap.timeline()
        .fromTo(nameShout, { autoAlpha: 0, scale: fit }, { autoAlpha: 1, duration: 0.25 })
        .to(nameShout, { autoAlpha: 0, duration: 0.4 }, "+=1.0");
    } else {
      gsap.timeline()
        .fromTo(nameShout, { autoAlpha: 0, scale: fit * 0.3, y: 60 }, { autoAlpha: 1, scale: fit * 1.12, y: 0, duration: 0.28, ease: "back.out(2.6)" })
        .to(nameShout, { scale: fit, duration: 0.18, ease: "power2.out" })
        .to(nameShout, { autoAlpha: 0, y: -30, duration: 0.4, ease: "power2.in" }, "+=0.9");
    }
    landPop();
  }
  const nameEl = $("#card-name");
  new MutationObserver(() => {
    if (nameEl.classList.contains("pop")) shoutName(nameEl.textContent.trim());
  }).observe(nameEl, { attributes: true, attributeFilter: ["class"] });

  // ----- 片づけ(s4 から離れたとき・もう一度 誕生するとき)-----
  let bornTl = null;
  function resetBornFx() {
    if (bornTl) { bornTl.kill(); bornTl = null; }
    gsap.killTweensOf(limitRing);
    limitRing.style.removeProperty("--limit-edge");
    clear(limitRing)();
    stopBurst();
    restoreLoops();
    stage.classList.remove("born-still", "born-focus", "born-pull", "born-max");
    gsap.killTweensOf([...bornParts, ...pillars, ...title.children, cardImg, headline, inflow]);
    gsap.set([hush, rays, ring, ...pillars, aura, art, title, nameShout, cardGlow, foil, boltSvg], { clearProps: "all" });
    gsap.set([cardImg, headline, inflow], { clearProps: "opacity,visibility,transform" });
    boltSvg.replaceChildren();
    title.replaceChildren();
    gsap.set($$(".card-head, .card-foot"), { clearProps: "opacity,visibility,transform" });
  }

  function birth(showCard, limitLevel = 0) {
    resetBornFx();
    // 見本の誕生だけ &limit=5 で超覚醒を再生。本番は連打で到達したレベルを使う。
    if (BIRTH_Q.get("demo") && BIRTH_Q.get("play") === "birth" && BIRTH_Q.get("limit") === "5") limitLevel = 5;
    birthSerial += 1;
    stopMotes();
    const eggOn = eggVisible();
    gsap.killTweensOf(core);
    gsap.set(core, { clearProps: "transform" });
    const type = eggType();
    const fxType = birthType();
    stopShows();
    const power = powerRatio();
    // ため の はじまりの 一撃(ヒビの段が あるときは その あと。下の tl から呼ぶ)
    const openGather = () => {
      if (fxType === "thunder" && type === "thunder") {
        strike({ onVortex: true, big: true });
        if (power >= 1) gsap.delayedCall(0.3, () => strike({ onVortex: true, big: true }));
      } else {
        shockwave($(".shock-2"), { scale: 2.4, duration: 0.8 });
      }
    };
    // カードの絵は 先に展開しておき、大きな絵にも 同じ src を使う(新しく読みこまない)
    const src = cardImg.getAttribute("src");
    if (src && cardImg.decode) cardImg.decode().catch(() => {});
    const hasArt = Boolean(src);
    if (hasArt) artImg.src = cardImg.currentSrc || src;
    gsap.set(card, { autoAlpha: 0 });
    gsap.set([vortex, point, gust, area, ...$$(".shock")], { x: "+=0" });

    const tl = gsap.timeline();
    bornTl = tl;

    // 進化の卵は はじめに ヒビの段(ピキッ…ピキッ…ピキピキッ → 間。crackSteps)。g = ため の はじまりの秒
    stage.classList.add("born-focus");
    const g = eggOn && stage.dataset.evolution ? crackSteps(tl, RM) : 0;
    // ヒビの段の あいだは BGM を すぐ絞って ピキッを 聞かせる(ないときは これまでどおり ため の 0.16秒)
    tl.add(duckLoops, g ? 0.05 : 0.16);
    // 集める → 鼓動 → 静止。pop を固定し、前奏と殻が割れる瞬間を合わせる。
    const gatherSeconds = 1.6;
    const holdSeconds = .6;
    tl.addLabel("still", g + gatherSeconds);
    tl.addLabel("pop", g + gatherSeconds + holdSeconds);
    // 絵を見せる間を文字の前に0.5秒、文字の後に0.3秒追加。着地音とカードへの受け渡しも一緒に動かす。
    tl.addLabel("caption", "pop+=1.6");
    tl.addLabel("dock", "caption+=1.3");
    tl.addLabel("completeCard", "dock+=0.5");
    gather.style.setProperty("--gather-time", gatherSeconds + "s");
    tl.add(() => {
      openGather();
      if (!RM) stage.classList.add("born-pull");
    }, g);
    tl.fromTo(hush, { opacity: 0 }, { opacity: 1, duration: gatherSeconds - .06, ease: "power1.inOut" }, g);
    tl.to(vortex, { scale: 0.06, duration: gatherSeconds - .26, ease: "power2.in" }, g);
    if (!RM) tl.add(() => {
      for (let i = 0; i < 30 + Math.round(20 * power) + 3 * limitLevel; i++) spawnMote(1.5);
    }, g);
    tl.to(inflow, { opacity: 0, duration: .22 }, "still-=0.32");
    tl.add(heartbeat, "still-=0.48");
    tl.fromTo(point, { opacity: 0, scale: .2 },
      { opacity: 1, scale: 1.35 + .25 * power, duration: .8, ease: "power2.in" }, "still-=1.04");
    tl.to(point, { scale: .42, y: eggOn && !RM ? -50 : 0, duration: .24, ease: "power2.in" }, "still-=0.24");
    tl.add(() => {
      stage.classList.remove("born-pull");
      stage.classList.add("born-still");
    }, "still");
    if (eggOn) {
      tl.to(powerMeter, { opacity: 0, duration: gatherSeconds - .35, ease: "power1.inOut" }, g + .25);
      tl.to(eggShadow, { opacity: 0, duration: gatherSeconds - .5 }, g + .35);
      if (!RM) {
        tl.to(eggHop, { y: limitLevel >= 4 ? -12 : -50, duration: gatherSeconds - .46, ease: "power2.out" }, g);
        tl.to(eggHop, { keyframes: { scale: [1, 1.09, 1.02, 1.14, .96] }, duration: .48, ease: "none" }, "still-=0.48");
        tl.to([eggBody, eggRaysIn], { keyframes: { rotation: [0,-2,2,-4,4,-5,5,-4,3,-2,1,0] },
          duration: gatherSeconds - .15, ease: "power1.in" }, g);
      }
      tl.to(eggGlow, { scale: 1.7, opacity: 1, duration: gatherSeconds - .26, ease: "power2.in" }, g);
      tl.to(eggGlow, { scale: .92, opacity: .78, duration: .26 }, "still-=0.26");
      tl.to(eggFlash, { opacity: RM ? .1 : .22, duration: .22 }, "still-=0.22");
      tl.set(eggFlash, { opacity: 0 }, "pop");
    }

    if (limitLevel > 0) {
      // たまごが割れる瞬間に、獲得したレベルの色で光を広げる。誕生の長さは変えない。
      const color = getComputedStyle(stage).getPropertyValue("--limit-edge").trim();
      tl.fromTo(limitRing, { scale: .35, opacity: 1, "--limit-edge": color },
        { scale: 1.9 + .4 * limitLevel, opacity: 0, duration: 1.1, ease: "power2.out",
          immediateRender: false, onComplete: () => limitRing.style.removeProperty("--limit-edge") }, "pop+=0.13");
    }
    tl.add(() => stage.classList.remove("born-still", "born-focus", "born-pull"), "pop");
    tl.to(hush, { opacity: 0, duration: 0.6, ease: "power2.out" }, "pop");
    tl.set(inflow, { clearProps: "opacity" }, "pop");
    if (eggOn) {
      gsap.set([egg, cracks], { opacity: 1 });
      gsap.set(eggRays, { display: "block" });
      tl.fromTo(eggRays, { scale: 1, opacity: .55 }, { scale: 1.24, opacity: 1, duration: gatherSeconds - .28, ease: "power2.in" }, g);
      tl.to(eggRays, { scale: .48, opacity: .18, duration: .28, ease: "power2.in" }, "still-=0.28");
      tl.set(eggRays, { opacity: 1 }, "pop");
      tl.to(eggRays, { scale: 3, opacity: 0, duration: 0.5, ease: "power2.out" }, "pop");
      tl.to(cracks, { opacity: 0, duration: 0.1 }, "pop");
      tl.set(eggWhole, { opacity: 0 }, "pop");
      tl.to(eggShadow, { opacity: 0, duration: 0.3 }, "pop");
      tl.to(powerMeter, { opacity: 0, duration: 0.2 }, "pop");
      [[eggLeft, -1, "30% 60%"], [eggRight, 1, "70% 60%"]].forEach(([half, dir, origin]) => {
        tl.to(half, {
          keyframes: { x: [0, dir * 160, dir * 300], y: [0, -90, 60] },
          rotation: RM ? 0 : dir * gsap.utils.random(70, 130), transformOrigin: origin,
          duration: 0.9, ease: "power1.out",
        }, "pop");
        tl.to(half, { opacity: 0, duration: 0.3 }, "pop+=0.6");
      });
      tl.to(eggGlow, { scale: 2.6, opacity: 0, duration: 0.5, ease: "power2.out" }, "pop");
      tl.add(() => eggShards.forEach((shard) => flyShard(shard, 0, 0, 1.6, true)), "pop");
    }
    tl.fromTo(gust, { opacity: 1, scale: 0.1, rotation: RM ? 0 : -160 },
      { scale: 2.1, rotation: RM ? 0 : 40, duration: 1.0, ease: "power2.out", immediateRender: false }, "pop");
    tl.to(gust, { opacity: 0, duration: 0.5, ease: "power1.in" }, "pop+=0.5");
    tl.to(point, { scale: 4, opacity: 0, duration: 0.4, ease: "power2.out" }, "pop");
    // s4 にする(showCard は ここで1回だけ)。カードは dock まで隠しておき、本物の絵も 入れかえまで 消しておく
    tl.add(() => {
      // s4 に切り替えると連打の記録が消えるので、今回の誕生用に残す。
      stage.classList.toggle("born-max", limitLevel === 5);
      showCard();
      gsap.set(card, { autoAlpha: 0 });
      if (hasArt) gsap.set(cardImg, { opacity: 0 });
      gsap.set(headline, { opacity: 0 });
      sound("crack");
    }, "pop");
    // 画面の白い光:落雷の光から FLASH_GAP_MS あいていないときは 出さない(1秒に3回を こえない)。動きを減らす では 出さない
    tl.add(() => {
      if (RM || performance.now() - lastFlashAt < FLASH_GAP_MS) return;
      lastFlashAt = performance.now();
      gsap.fromTo(flash, { opacity: 0 }, { opacity: 0.95, duration: 0.07, ease: "power1.in" });
      gsap.to(flash, { opacity: 0, duration: 0.8, delay: 0.07, ease: "power2.out", onComplete: clear(flash) });
    }, "pop");
    tl.add(() => {
      shockwave($(".shock-1"), { scale: 4.5, duration: 1.0 });
      shockwave($(".shock-2"), { scale: 3.4, duration: 1.1, delay: 0.12 });
    }, "pop");
    tl.add(() => particlesReady.then(() => burstShards(RM ? 30 : 60 + Math.round(60 * power) + 8 * limitLevel)), "pop");
    tl.add(() => {
      gsap.timeline({ onComplete: clear(sunBreak) })
        .fromTo(sunBreak, { opacity: 0, scale: 1.08 }, { opacity: 1, scale: 1, duration: 0.6, ease: "power2.out" })
        .to(sunBreak, { opacity: 0, duration: 2.2, ease: "power1.in" }, "+=0.8");
    }, "pop+=0.05");
    if (!RM) tl.to(area, { keyframes: { x: [0, -30, 26, -20, 15, -9, 5, 0], y: [0, 17, -14, 10, -6, 3, 0, 0] }, duration: 0.6, ease: "none" }, "pop");
    tl.fromTo(vortex, { scale: 0.06, opacity: 1 }, { scale: 1.35, opacity: 0.6, rotation: RM ? 0 : "+=180", duration: 1.4, ease: "power2.out", immediateRender: false }, "pop");
    // 絞った音を 戻す(core.js が戻していれば 何もしない)
    tl.add(restoreLoops, "pop+=0.8");

    // ファンファーレ:前奏のある音は 主音が pop に来るように(現行と同じ計算)。前奏のない音は 絵が出たところで
    const birthLead = (window.sfx && sfx.birthLeadMs ? sfx.birthLeadMs() : 0) / 1000;
    const birthAt = birthLead > 0 ? Math.max(0, tl.labels.pop - birthLead) : "pop+=0.3";
    let fadeLead;
    tl.add(() => {
      // 重いフレームでも、遅れた分だけ前奏を飛ばして主音を合わせる。
      const late = birthLead ? Math.max(0, tl.time() - birthAt) : 0;
      fadeLead = window.sfx?.play("fanfare", { offset: late > .05 ? Math.min(late, birthLead) : 0 });
    }, birthAt);
    if (birthLead >= holdSeconds + .15) {
      tl.add(() => fadeLead?.(0, 120), "still-=0.12");
      tl.add(() => fadeLead?.(1, 35), "pop-=0.06");
    }

    if (hasArt) {
      // 4. 絵の先行公開(2.4〜2.8):光の中から 大きな絵が出て 少し弾んで止まる
      tl.fromTo(art, { autoAlpha: 0, scale: RM ? 0.92 : 0.3, x: 0, y: 0 },
        { autoAlpha: 1, scale: RM ? 1 : 1.045, duration: RM ? 0.3 : 0.32, ease: RM ? "power1.out" : "power3.out" }, "pop+=0.2");
      if (!RM) tl.to(art, { scale: 1, duration: 0.22, ease: "power2.inOut" }, "pop+=0.52");
      tl.fromTo(artLight, { opacity: 1 }, { opacity: 0, duration: 0.5, ease: "power1.in" }, "pop+=0.24");
      tl.add(() => aura.style.setProperty("--born-color", "#fff6d8"), "pop+=0.2");
      tl.fromTo(aura, { opacity: 0.9, scale: 0.6 }, { immediateRender: false, opacity: 0.5, scale: 1.05, duration: 0.4, ease: "power2.out" }, "pop+=0.2");

      // 5. 属性の一撃(2.8〜3.3)
      typeBurst(tl, tl.labels.pop + 0.6, fxType, power);

      // 6. 「たんじょう！」(3.8〜5.1):絵の下のふち(顔を避ける)に 1文字ずつ 弾んで着地
      tl.add(() => {
        title.style.setProperty("--born-color", TYPE_LIGHT[fxType]);
        title.style.setProperty("--born-deep", TYPE_DEEP[fxType]);
        title.replaceChildren(...[..."たんじょう！"].map((ch) => {
          const s = document.createElement("span");
          s.textContent = ch;
          return s;
        }));
        gsap.set(title, { autoAlpha: 1, y: 0, scale: 1 });
        const chars = Array.from(title.children);
        if (RM) gsap.fromTo(chars, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, stagger: 0.04 });
        else gsap.fromTo(chars, { y: -150, scale: 0.3, autoAlpha: 0, rotation: () => rnd(-25, 25) },
          { y: 0, scale: 1, autoAlpha: 1, rotation: 0, duration: 0.5, ease: "back.out(2.4)", stagger: 0.065 });
      }, "caption");
      // 最後の文字が着いたところで 着地の音と 小さな はずみ
      tl.add(landPop, "caption+=0.5");
      if (!RM) tl.fromTo(title, { scaleY: 1 }, { keyframes: { scaleY: [1, 0.86, 1.06, 1], scaleX: [1, 1.08, 0.97, 1] }, duration: 0.3, ease: "power1.out", transformOrigin: "50% 100%" }, "caption+=0.5");
      tl.to(title, { autoAlpha: 0, y: 30, duration: 0.3, ease: "power2.in" }, "dock-=0.1");

      // 7. カードへ収まる(5.1〜5.6):#card-img の位置へ 縮める。カードは 隠れていても 形は決まっているので 測れる
      const flip = { x: 0, y: 0, s: 1 };
      tl.add(() => {
        const sr = stage.getBoundingClientRect();
        const k = sr.width / 1920 || 1;
        const r = cardImg.getBoundingClientRect();
        const w = r.width / k, h = r.height / k;
        const cx = (r.left - sr.left) / k + w / 2, cy = (r.top - sr.top) / k + h / 2;
        flip.x = cx - ART.cx;
        flip.y = cy - ART.cy;
        flip.s = w / ART.w;
      }, "dock-=0.02");
      tl.to(art, { x: () => flip.x, y: () => flip.y, scale: () => flip.s, duration: 0.5, ease: "power3.inOut" }, "dock");
      tl.to(art, { "--born-frame": 0, duration: 0.4 }, "dock");
      tl.to(aura, { opacity: 0, duration: 0.3 }, "dock");
      tl.fromTo(card, { autoAlpha: 0, scale: 0.97 }, { autoAlpha: 1, scale: 1, duration: 0.45, ease: "power2.out" }, "dock+=0.05");
      tl.from($$(".card-head, .card-foot"), { autoAlpha: 0, y: 24, duration: 0.35, ease: "power2.out", stagger: 0.08 }, "dock+=0.2");
      tl.to(headline, { opacity: 1, duration: 0.4 }, "dock+=0.1");
      // 着いた同じコマで 本物の絵を見せ、大きな絵を消す(二重にも 空白にも ならない)
      tl.set(cardImg, { opacity: 1 }, "completeCard");
      tl.set(art, { autoAlpha: 0 }, "completeCard");
    } else {
      // 絵が まだ届いていない:大きく見せずに カードだけ出す(画面は止めない)
      tl.fromTo(card, { autoAlpha: 0, scale: 0.9 }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: "back.out(1.4)" }, "pop+=0.4");
      tl.to(headline, { opacity: 1, duration: 0.4 }, "pop+=0.4");
    }

    // 8. カード完成(5.6〜6.1):縁と後光が強く光り、虹の光沢が1回横切る → 標準の光へ
    const done = hasArt ? tl.labels.completeCard : tl.labels.pop + 1;
    tl.add(() => {
      cardGlow.style.setProperty("--born-color", TYPE_LIGHT[fxType]);
    }, done);
    // 光の落ちつき・光沢は tl の外で動かす(tl は 完成 + 0.5秒で終わり、Promise を解決する。そのあとも 光は 続いてよい)
    tl.add(() => {
      gsap.timeline()
        .fromTo(cardGlow, { opacity: 0 }, { opacity: 1, duration: RM ? 0.3 : 0.12, ease: "power2.out" })
        .to(cardGlow, { opacity: 0.38, duration: 0.7, ease: "power2.inOut" }, "+=0.08");
      gsap.timeline({ delay: 0.05 })
        .fromTo(foil, { xPercent: -130, opacity: 1 }, { xPercent: 130, duration: RM ? 0.9 : 0.6, ease: "power1.inOut" })
        .set(foil, { opacity: 0 });
    }, done);
    // Promise は ここ(+0.5秒)で解決。光の落ちつきや 名前えらびは 待たない
    tl.to({}, { duration: 0.01 }, done + 0.49);

    return new Promise((resolve) => {
      tl.eventCallback("onComplete", () => {
        clearMotes();
        gsap.set([egg, eggHop, eggShadow, eggBody, eggGlow, eggFlash, eggLeft, eggRight, eggWhole, cracks, eggRays, eggRaysIn], { clearProps: "transform,opacity,display" });
        resolve();
      });
    });
  }

  // ----------------------------------------------------------------------
  // たまごの色あそび(2026年12月13日。design/fusion-wait-01.md の ①。進行は fusion.js の「たまごの色あそび」、ここは 卵の動きだけ)
  //   予告 callNotice … 跳ねるループを止め、小さく 2回 はずむ(色は fusion.js が あとで出す)
  //   正解 callJoy   … むにっ(底が軸)→ 跳ねる → 着地で 浅く つぶれ 魔法陣が はずむ・澄んだ音 → 弾み直す(約0.65秒)。
  //                    跳び方・頂点の間・着地・弾み直しは 系統ごと(②B。JOY_MOODS。押した直後の 60ms は 共通)
  //   2色の1色目 callHop … 小さく むにっ → 約16px 跳ねて 約0.28秒で 着地(魔法陣・着地の音は なし。②C)
  //   ちがう色 callTilt … 小さく 首を かしげて 戻る(正解が来たら callJoy が 中断する)
  //   おわり callEnd … 専用の動きを 解いて、跳ねるループに もどす / callCancel … 解くだけ(完了・誕生・リセット。跳ねるループを 起こさない)
  //   しぐさ(②A。下の 節)… 見ている子の ための 無音の 小さな動き。跳ねるループが 1回分を 置きかえる
  //   動かすのは transform だけ。入力のあとに 大きさを 測らない・DOM を作らない・粒・画面の光は 使わない
  //   使う層:.egg-hop(上下)・.egg-squish(つぶれ。底が軸)・.egg-body と .egg-rays-in(首かしげ)・.egg-floor(はずむ)
  // ----------------------------------------------------------------------
  const CALL_FX = {
    afterAppearMs: 500,        // 卵が 出おわってから 予告まで 少なくとも
    afterTransformMs: 4250,    // 変身(約1秒)+ タイプの ひとこと(約2.3秒で消える)+ 約2秒
    mashAfterTransformMs: 3000, // 色連打は 変身の ひとことが 消えるころに 同じ色の つづきへ もどる
    afterPopMs: 2350,          // 節目の文字(約1.35秒で消える)+ 約1秒
    noticeHop: 9,              // 予告の はずみの高さ(px。2回)
    squash: [1.09, 0.89],      // 押した瞬間の つぶれ(横, 縦)
    stretch: [0.95, 1.07],     // 上がるときの のび
    circle: 1.06,              // 着地で 魔法陣が はずむ大きさ
    landSound: { name: "tick", rate: 1.7, volume: 0.8 },   // 着地の 澄んだ音(最初の音 press は fusion.js が 押した瞬間に)
    hop: { height: 16, squash: [1.04, 0.94] },             // 2色の回の 1色目(②C。長さは fusion.js の EGG_CALL.HOP_MS)
    tiltDeg: 9,                // 首かしげの角度
    tiltSec: 0.35,
  };
  // よろこび方(②B)。jump:跳ぶ高さ(px。卵 358px)・apex:頂点で 止まる秒・fall:落ちる秒・land:着地の つぶれ・rebound:弾み直しの高さ(0 で なし)。
  // どれも 0.65秒(fusion.js の JOY_MS)に 収める。"" は ① の ふつう
  const JOY_MOODS = {
    "":    { jump: 43, apex: 0,   fall: 0.1,  land: [1.06, 0.94], rebound: 8 },
    cool:  { jump: 48, apex: 0,   fall: 0.09, land: [1.11, 0.87], rebound: 3 },    // 力強く 跳び、深く 着地・弾み直しは 小さく
    cute:  { jump: 40, apex: 0,   fall: 0.1,  land: [1.06, 0.94], rebound: 14 },   // 着地のあと もう一度 ぽんっ
    scary: { jump: 34, apex: 0.1, fall: 0.08, land: [1.04, 0.96], rebound: 0 },    // ふわっと 浮いて 頂点で 止まり、短く 着地して 静まる
  };
  let callTl = null;
  const callBody = [eggBody, eggRaysIn];

  function killCallFx() {
    killGesture();
    killTapSquish();   // ④B の 連打の むにっ(この あとの 専用の 変形を 消させない)
    if (callTl) { callTl.kill(); callTl = null; }   // 遅れて鳴る 着地の音も ここで 消える
    killAura("s");   // ③ 小(大は 止めない)
    gsap.killTweensOf([eggHop, eggSquish, eggShadow]);
    gsap.killTweensOf(callBody, "rotation");
    gsap.set([eggHop, eggSquish, eggShadow], { clearProps: "transform,opacity" });
    gsap.set(callBody, { clearProps: "transform" });
  }

  // いま 予告してよいか:だめなら あと何ms(卵が 見えない = Infinity)。満タンの 脈は 理由にしない。
  // arg.mash(色連打の 次の色):変身の 待ちは mashAfterTransformMs で 切り上げる(連打の とちゅうで 長く 止めない)
  function callBlockMs(arg) {
    if (!eggVisible()) return Infinity;
    if (appearing) return 500;
    const transformAt = arg && arg.mash
      ? Math.min(transformBusyUntil, transformHoldFrom + CALL_FX.mashAfterTransformMs) : transformBusyUntil;
    return Math.max(0, Math.max(callBusyUntil, transformAt) - performance.now());
  }

  function callNotice(arg) {
    callActive = true;
    stopHops();
    killCallFx();
    if (arg?.direct) return;   // 色連打の着地が合図を兼ねる
    const h = CALL_FX.noticeHop;
    callTl = gsap.timeline()
      .to(eggHop, { y: -h, duration: 0.09, ease: "power2.out" })
      .to(eggHop, { y: 0, duration: 0.09, ease: "power2.in" })
      .to(eggHop, { y: -h * 0.8, duration: 0.08, ease: "power2.out" })
      .to(eggHop, { y: 0, duration: 0.08, ease: "power2.in" });
  }

  // 最後の正解(1色の回も 2色の回も)。arg.mood で 系統ごとの よろこび方
  function callJoy(arg) {
    callActive = true;
    stopHops();
    killCallFx();   // 首かしげの とちゅうでも すぐ よろこぶ
    const m = JOY_MOODS[(arg && arg.mood) || ""] || JOY_MOODS[""];
    const [sx, sy] = CALL_FX.squash;
    const [tx, ty] = CALL_FX.stretch;
    const [lx, ly] = m.land;
    const s = CALL_FX.landSound;
    const fallAt = 0.22 + m.apex;          // 0.06 から 0.16秒で 頂点(+ 止まる間)
    const landAt = fallAt + m.fall;        // 実際に 地面に つく時刻(着地の音・魔法陣は ここ)
    const shadowUp = 1 - 0.4 * (m.jump / 43);
    callTl = gsap.timeline({ onComplete: () => { callTl = null; } })
      // 0〜60ms:むにっ(押した その コマから。全系統 共通)
      .fromTo(eggSquish, { scaleX: 1, scaleY: 1 }, { scaleX: sx, scaleY: sy, duration: 0.06, ease: "power2.out", immediateRender: true }, 0)
      // 60〜220ms:縦に のびながら 跳ねる(頂点で 減速)
      .to(eggSquish, { scaleX: tx, scaleY: ty, duration: 0.08, ease: "power2.out" }, 0.06)
      .to(eggSquish, { scaleX: 1, scaleY: 1, duration: 0.08, ease: "power1.inOut" }, 0.14)
      .to(eggHop, { y: -m.jump, duration: 0.16, ease: "power2.out" }, 0.06)
      .to(eggShadow, { scale: shadowUp, opacity: 0.5, duration: 0.16, ease: "power2.out" }, 0.06)
      // 落ちて 着地で つぶれる・魔法陣が はずむ・澄んだ音
      .to(eggHop, { y: 0, duration: m.fall, ease: m.apex ? "power3.in" : "power2.in" }, fallAt)
      .to(eggShadow, { scale: 1, opacity: 1, duration: m.fall, ease: "power2.in" }, fallAt)
      .to(eggSquish, { scaleX: lx, scaleY: ly, duration: 0.05, ease: "power2.out" }, landAt)
      .fromTo(eggFloor, { scale: CALL_FX.circle }, { scale: 1, duration: 0.3, ease: "back.out(3)", overwrite: "auto", onComplete: clear(eggFloor) }, landAt)
      .add(() => {
        // 色連打では専用SEの最後の和音が着地音を兼ねる。
        if (!arg?.durationMs) sound(s.name, { rate: s.rate, volume: s.volume });
      }, landAt)
      // ③ 小:着地と 同じ瞬間に 属性の力が 左右へ(この タイムラインが 止められたら 出ない。弾み直しでは 出さない)
      .add(() => {
        auraSmall();
        if (arg?.durationMs && auraTl) auraTl.timeScale(1.5);
      }, landAt)
      .to(eggSquish, { scaleX: 1, scaleY: 1, duration: 0.12, ease: "power2.out" }, landAt + 0.05);
    // 色連打だけは弾み直しを省き、着地と回復を次の色までに収める。
    if (arg?.durationMs) {
      callTl.timeScale(650 / arg.durationMs);
    } else if (m.rebound > 0) {
      // 弾み直して もとへ(0.65秒までに 収める)
      const r = landAt + 0.08;
      callTl
        .to(eggHop, { y: -m.rebound, duration: 0.09, ease: "power2.out" }, r)
        .to(eggHop, { y: 0, duration: 0.09, ease: "power2.in" }, r + 0.09)
        .to(eggSquish, { scaleX: 1.03, scaleY: 0.97, duration: 0.03, ease: "power2.out" }, r + 0.18)
        .to(eggSquish, { scaleX: 1, scaleY: 1, duration: 0.04, ease: "power2.out" }, r + 0.21);
    }
  }

  // 2色の回の 1色目(②C):小さく むにっ → 跳ねて 着地(着地の時刻に fusion.js が 次の色を出す)。魔法陣・着地の音は 省く
  function callHop(arg) {
    callActive = true;
    stopHops();
    killCallFx();
    const total = Math.max(0.12, ((arg && arg.ms) || 280) / 1000);
    const { height, squash: [sx, sy] } = CALL_FX.hop;
    const half = (total - 0.05) / 2;
    callTl = gsap.timeline({ onComplete: () => { callTl = null; } })
      .fromTo(eggSquish, { scaleX: 1, scaleY: 1 }, { scaleX: sx, scaleY: sy, duration: 0.05, ease: "power2.out", immediateRender: true }, 0)
      .to(eggSquish, { scaleX: 1, scaleY: 1, duration: 0.1, ease: "power2.out" }, 0.05)
      .to(eggHop, { y: -height, duration: half, ease: "power2.out" }, 0.05)
      .to(eggShadow, { scale: 0.85, opacity: 0.75, duration: half, ease: "power2.out" }, 0.05)
      .to(eggHop, { y: 0, duration: half, ease: "power2.in" }, 0.05 + half)
      .to(eggShadow, { scale: 1, opacity: 1, duration: half, ease: "power2.in" }, 0.05 + half);
  }

  function callTilt() {
    if (callTl && callTl.isActive()) return;   // 予告・小ジャンプの とちゅうは 重ねない
    gsap.killTweensOf(callBody, "rotation");
    const r = CALL_FX.tiltDeg;
    gsap.to(callBody, {
      keyframes: { rotation: [0, -r, -r * 0.8, 0] },
      duration: CALL_FX.tiltSec,
      ease: "power1.inOut",
      onComplete: () => gsap.set(callBody, { clearProps: "transform" }),
    });
  }

  function callEnd() {
    callActive = false;
    killCallFx();
    if (eggVisible() && !appearing) startHops(0.5);
  }

  // 完了・誕生・撮り直し・リセット(fusion.js の stopEggCall):専用の動き・しぐさ・遅れた音を 解くだけ。跳ねるループは 起こさない
  function callCancel() {
    callActive = false;
    killCallFx();
  }

  // ----------------------------------------------------------------------
  // たまごの しぐさ(2026年12月14日。design/fusion-wait-02.md の ②A・②B)
  //   手を止めて 見ている子の ための、無音の 小さな動き。系統(スマホの かっこいい / かわいい / こわい)で 変わる。
  //   いつ するかは fusion.js の takeEggGesture(自由連打・最後の操作から 2.5秒・次の予告まで 1.5秒以上・一区間に1回・8秒あける)、
  //   卵の側の 事情(登場・変身・節目の文字・ヒビの 強い ゆれ・呼びかけ中)は ここ(tryGesture)で 先に 見る。
  //   跳ねるループ(startHops)が 次のジャンプの 代わりに 呼ぶので、新しい 常時の 監視は ない。タイムラインは 1本だけ。
  //   予告と 同じ 2連ジャンプは 使わない(合図と まちがえないように)。押されたら その押下の中で 解く(releaseGesture)
  // ----------------------------------------------------------------------
  const GESTURE_FX = {
    preSec: 0.15,     // しぐさの前に 止まる
    restSec: 0.5,     // しぐさの あと ふつうの 跳ね方に もどるまで
    releaseSec: 0.1,  // 押されて 解くとき 元へ もどる速さ
    cool:  { squashSec: 0.18, squashY: 0.96, riseSec: 0.08, rise: 14 },        // 中から ドン!
    cute:  { tilt: 6, back: 4 },                                                // きょろきょろ(左右は 回ごとに 反転)
    scary: { float: 12, floatSec: 0.45, holdSec: 0.16 },                        // ふわっ……すとん
  };
  const GESTURES = {
    cool() {
      const g = GESTURE_FX.cool;
      return gsap.timeline()
        .to(eggHop, { scaleX: 1.02, scaleY: g.squashY, duration: g.squashSec, ease: "power2.in" }, GESTURE_FX.preSec)
        .to(eggHop, { y: -g.rise, scaleX: 0.97, scaleY: 1.05, duration: g.riseSec, ease: "power2.out" })
        .to(eggShadow, { scale: 0.85, opacity: 0.8, duration: g.riseSec, ease: "power2.out" }, "<")
        .to(eggHop, { y: 0, scaleX: 1, scaleY: 1, duration: 0.1, ease: "power3.in" })
        .to(eggShadow, { scale: 1, opacity: 1, duration: 0.1, ease: "power3.in" }, "<")
        .to(eggHop, { scaleX: 1.07, scaleY: 0.92, duration: 0.05, ease: "power2.out" })   // 重く 着地
        .to(eggHop, { scaleX: 1, scaleY: 1, duration: 0.14, ease: "power2.out" });
    },
    cute() {
      const g = GESTURE_FX.cute;
      const side = gestureSide;
      gestureSide = -gestureSide;
      // 殻と ヒビの光は 同じ角度で(光だけ ずれないように)
      return gsap.timeline()
        .to(callBody, { rotation: g.tilt * side, duration: 0.18, ease: "power2.out" }, GESTURE_FX.preSec)
        .to(callBody, { rotation: -g.back * side, duration: 0.22, ease: "power1.inOut" }, "+=0.15")
        .to(callBody, { rotation: 0, duration: 0.2, ease: "power2.out" }, "+=0.08");
    },
    scary() {
      const g = GESTURE_FX.scary;
      return gsap.timeline()
        .to(eggHop, { y: -g.float, duration: g.floatSec, ease: "sine.inOut" }, GESTURE_FX.preSec)
        .to(eggShadow, { scale: 0.82, opacity: 0.7, duration: g.floatSec, ease: "sine.inOut" }, "<")
        .to(eggHop, { y: 0, duration: 0.1, ease: "power3.in" }, ">" + g.holdSec)   // 空中で 止まってから すとん
        .to(eggShadow, { scale: 1, opacity: 1, duration: 0.1, ease: "power3.in" }, "<")
        .to(eggHop, { scaleX: 1.04, scaleY: 0.96, duration: 0.05, ease: "power2.out" })
        .to(eggHop, { scaleX: 1, scaleY: 1, duration: 0.09, ease: "power2.out" });
    },
  };

  // しぐさを 始められたら その長さ(秒)、だめなら 0(ふつうの ジャンプ)
  function tryGesture() {
    if (appearing || callActive || gestureTl || callBlockMs() > 0 || performance.now() < rattleUntil) return 0;
    const take = window.eggCallTakeGesture;
    const mood = typeof take === "function" ? take() : "";
    if (!mood || !GESTURES[mood]) return 0;
    gsap.killTweensOf([eggHop, eggShadow]);
    const tl = GESTURES[mood]();
    tl.eventCallback("onComplete", () => {
      if (gestureTl !== tl) return;
      gestureTl = null;
      gsap.set([eggHop, eggShadow], { clearProps: "transform,opacity" });
      gsap.set(callBody, { clearProps: "transform" });
    });
    gestureTl = tl;
    return tl.duration();
  }

  // すぐ止めて 元の形に(呼びかけ・変身・登場・片づけ)
  function killGesture() {
    if (!gestureTl) return;
    gestureTl.kill();
    gestureTl = null;
    gsap.killTweensOf([eggHop, eggShadow]);
    gsap.killTweensOf(callBody, "rotation");
    gsap.set([eggHop, eggShadow], { clearProps: "transform,opacity" });
    gsap.set(callBody, { clearProps: "transform" });
  }

  // 押されて 解く:ふつうの 連打の 反応(.egg-squish)は そのまま 出し、しぐさの 層だけ 短く 元へ(卵・光・影が ずれない)
  function releaseGesture() {
    if (!gestureTl) return;
    gestureTl.kill();
    gestureTl = null;
    const d = GESTURE_FX.releaseSec;
    gsap.to(eggHop, { y: 0, scaleX: 1, scaleY: 1, duration: d, ease: "power2.out", overwrite: true, onComplete: clear(eggHop) });
    gsap.to(eggShadow, { scale: 1, opacity: 1, duration: d, ease: "power2.out", overwrite: true, onComplete: clear(eggShadow) });
    gsap.to(callBody, { rotation: 0, duration: d, ease: "power2.out", overwrite: "auto", onComplete: () => gsap.set(callBody, { clearProps: "transform" }) });
  }

  // ----------------------------------------------------------------------
  // たまごから あふれる 属性の力(2026年12月14日。design/fusion-wait-03.md の ③)
  //   小 … 色に 正解して 卵が 着地した瞬間(callJoy の landAt)に、魔法陣の 左右から 1回だけ(約0.24秒)
  //   大 … この回で はじめて 満タン(popPower の full)のとき、卵の うしろに 1回だけ(約0.9秒)。
  //        衝撃波 .shock-1・粒16個・雷の strike の 代わり(MAX の文字・魔法陣・光の柱・金の脈は そのまま)
  //   押す色は ①、跳び方は ②の系統、出る形は 卵の タイプ(stage の data-egg-type)。未判明・知らない値は ①② のまま(出さない)
  //   絵は index.html の 記号(静的な SVG)を 4つの枠の <use> が 差しかえるだけ。動かすのは 枠の transform と opacity だけ。
  //   専用の タイムラインは 同時に 1本(auraTl)。小と大は 重ねない(新しいほうが 前のを 止める)
  //   止める:小 = killCallFx(callEnd・callCancel・次の呼びかけ)/ 大と小 = stopPowerFx・stopEggFx・変身・完了(段5)
  //   ?eggpart3=0 で 切る(①② の 成功と MAX にもどる。開発者メニューの「③」でも 切りかえ)
  // ----------------------------------------------------------------------
  const auraBox = $(".egg-aura");
  const auraSlots = auraBox ? {
    side: [$(".aura-l"), $(".aura-r")],
    back: [$(".aura-back:not(.aura-back2)")],
    back2: [$(".aura-back2")],
  } : null;
  const auraMoves = auraBox ? $$(".egg-aura .aura-move") : [];
  let auraOn = new URLSearchParams(location.search).get("eggpart3") !== "0";
  let auraTl = null;
  let auraKind = "";            // いま 動いている 段("s" / "b")
  let transformUntil = 0;       // 変身の とちゅう(この 時刻まで 大を 出さない)
  let auraQuietUntil = 0;       // 雷の大の あいだは 天気の 落雷を 省く
  let lastStrikeAt = -Infinity; // 最後に 落雷を 出した 時刻(雷の大で 音を 重ねない)

  // 時間・大きさの まとめ(実機で 変えやすいように)。speed:全体の速さ(1 = 小 0.24秒・大 0.9秒)
  const AURA_TUNE = { smallSpeed: 1, bigSpeed: 1, thunderSound: { rate: 1.15, volume: 0.55 } };

  // 属性ごとの 絵と 動き。parts:枠(side = 左右の鏡 / back / back2)・絵(記号の id)・軸・from(はじめ)・steps([秒, 値, ease])。
  // 左右は 右の絵を 左へ 鏡うつしするので、同じ 値で 左右が 対になる(風の小だけ 上下を ずらして すれ違わせる)。
  // 小の 時間割:0〜0.08 開く(いちばん大きく)/ 〜0.15 属性の 特徴 / 〜0.24 輪郭を 残して うすく
  // 大の 時間割:0〜0.1 立ち上がる / 〜0.35 開く / 〜0.55 形を 見せる / 〜0.9 属性の 向きへ 消える
  const AURA = {
    fire: {
      s: [{ slot: "side", art: "fire-s", origin: "0% 100%", from: { scaleX: 0.7, scaleY: 0.2 },
        steps: [[0.08, { scaleX: 1, scaleY: 1.12 }, "power3.out"], [0.07, { scaleY: 1, y: -6 }, "power1.out"], [0.09, { y: -22, scaleX: 0.7, opacity: 0 }, "power1.in"]] }],
      b: [{ slot: "side", art: "fire-b", origin: "0% 100%", from: { scale: 0.3, rotation: -40, opacity: 0 },
        steps: [[0.1, { scale: 0.7, opacity: 1 }, "power2.out"], [0.25, { scale: 1.05, rotation: 0 }, "back.out(1.6)"], [0.2, { scale: 1 }, "sine.inOut"], [0.35, { y: -60, scaleX: 0.8, scaleY: 1.15, opacity: 0 }, "power2.in"]] }],
    },
    water: {
      s: [{ slot: "side", art: "water-s", origin: "0% 100%", from: { scale: 0.35, rotation: -35 },
        steps: [[0.08, { scale: 1, rotation: 0 }, "power3.out"], [0.07, { y: 10 }, "power1.in"], [0.09, { y: 28, opacity: 0 }, "power2.in"]] }],
      b: [{ slot: "side", art: "water-b", origin: "80% 100%", from: { scaleY: 0.3, scaleX: 0.8, opacity: 0 },
        steps: [[0.1, { scaleY: 0.6, opacity: 1 }, "power2.out"], [0.25, { scaleY: 1, scaleX: 1 }, "back.out(1.4)"], [0.2, { scaleY: 1.03 }, "sine.inOut"], [0.35, { y: 40, scaleX: 1.15, scaleY: 0.7, opacity: 0 }, "power2.in"]] }],
    },
    nature: {
      s: [{ slot: "side", art: "nature-s", origin: "10% 100%", from: { scale: 0, rotation: -40 },
        steps: [[0.08, { scale: 1.06, rotation: 6 }, "back.out(2)"], [0.07, { scale: 1, rotation: 0 }, "power1.out"], [0.09, { scale: 1.03, opacity: 0 }, "power1.in"]] }],
      b: [{ slot: "back", art: "nature-b", origin: "50% 100%", from: { scaleX: 0.3, scaleY: 0, rotation: -15, opacity: 0 },
        steps: [[0.1, { scaleY: 0.5, opacity: 1 }, "power2.out"], [0.25, { scaleX: 1, scaleY: 1, rotation: 0 }, "back.out(1.4)"], [0.2, { rotation: 3 }, "sine.inOut"], [0.35, { scale: 1.15, rotation: 12, opacity: 0 }, "power1.in"]] }],
    },
    thunder: {
      s: [{ slot: "side", art: "thunder-s", origin: "0% 90%", from: { scaleX: 0 },
        steps: [[0.05, { scaleX: 1 }, "none"], [0.1, { x: 8 }, "none"], [0.09, { scaleY: 0.6, opacity: 0 }, "power1.in"]] }],
      b: [{ slot: "back", art: "thunder-b", origin: "80% 0%", from: { scaleY: 0, opacity: 1 },
        steps: [[0.08, { scaleY: 1 }, "power4.out"], [0.27, { scaleY: 1 }, "none"], [0.2, { scaleY: 1 }, "none"], [0.35, { scaleX: 0.6, opacity: 0 }, "power2.in"]] }],
      quiet: true,
    },
    wind: {
      s: [{ slot: "side", art: "wind-s", origin: "50% 80%", from: { x: 40, y: (i) => (i ? -10 : 10), scaleX: 0.6, opacity: 0 },
        steps: [[0.08, { x: 0, scaleX: 1.1, opacity: 1 }, "power2.out"], [0.07, { x: -40, scaleX: 1 }, "none"], [0.09, { x: -80, scaleY: 0.4, opacity: 0 }, "power1.in"]] }],
      b: [{ slot: "back", art: "wind-b", origin: "50% 50%", from: { x: -220, y: 110, scaleX: 0.6, opacity: 0 },
        steps: [[0.1, { x: -120, y: 60, opacity: 1 }, "power2.out"], [0.25, { x: 0, y: 0, scaleX: 1 }, "power2.out"], [0.2, { x: 20, y: -10 }, "none"], [0.35, { x: 220, y: -110, scaleY: 0.3, opacity: 0 }, "power2.in"]] }],
    },
    earth: {
      s: [{ slot: "side", art: "earth-s", origin: "50% 100%", from: { y: 50 },
        steps: [[0.08, { y: -16 }, "power3.out"], [0.07, { y: -18 }, "none"], [0.06, { y: 0, scaleY: 0.94 }, "power3.in"], [0.03, { opacity: 0 }, "none"]] }],
      b: [{ slot: "side", art: "earth-b", origin: "50% 100%", from: { y: 400 },
        steps: [[0.1, { y: 200 }, "power2.out"], [0.25, { y: -12 }, "power3.out"], [0.2, { y: 0 }, "power2.in"], [0.35, { y: 400 }, "power2.in"]] }],
      clip: true,
    },
    light: {
      s: [{ slot: "side", art: "light-s", origin: "0% 77%", from: { scaleX: 0.1, scaleY: 0.6 },
        steps: [[0.07, { scaleX: 1.2, scaleY: 1 }, "power3.out"], [0.08, { scaleX: 1, scaleY: 0.45 }, "power1.out"], [0.09, { scaleY: 0.1, opacity: 0 }, "power1.in"]] }],
      b: [
        { slot: "back", art: "light-b", origin: "50% 50.8%", from: { scale: 0.4, rotation: -20, opacity: 0 },
          steps: [[0.1, { scale: 0.7, opacity: 1 }, "power2.out"], [0.25, { scale: 1, rotation: 0 }, "back.out(1.6)"], [0.2, { scale: 1 }, "none"], [0.35, { scale: 1.12, opacity: 0 }, "power1.in"]] },
        { slot: "back2", art: "light-b2", origin: "50% 50.8%", from: { scale: 0.5, opacity: 0 },
          steps: [[0.1, { scale: 0.6, opacity: 0 }, "none"], [0.25, { scale: 1.15, opacity: 1 }, "power3.out"], [0.2, { scale: 1 }, "power1.out"], [0.35, { opacity: 0 }, "power1.in"]] },
      ],
    },
    dark: {
      s: [{ slot: "side", art: "dark-s", origin: "70% 100%", from: { rotation: 35, scale: 0.5 },
        steps: [[0.08, { rotation: 0, scale: 1 }, "power3.out"], [0.07, { rotation: -18, x: -10 }, "power1.inOut"], [0.09, { rotation: -30, scale: 0.8, opacity: 0 }, "power1.in"]] }],
      b: [{ slot: "side", art: "dark-b", origin: "0% 100%", from: { rotation: 30, scale: 0.6, opacity: 0 },
        steps: [[0.1, { scale: 0.8, opacity: 1 }, "power2.out"], [0.25, { rotation: 0, scale: 1 }, "power2.out"], [0.2, { rotation: -3 }, "sine.inOut"], [0.35, { rotation: -35, scaleX: 0.25, opacity: 0 }, "power2.in"]] }],
    },
    neutral: {
      s: [{ slot: "side", art: "neutral-s", origin: "0% 90%", from: { scaleX: 0.3, scaleY: 0.5 },
        steps: [[0.08, { scaleX: 1, scaleY: 1 }, "power3.out"], [0.07, { x: 30 }, "none"], [0.09, { x: 60, scaleX: 1.15, opacity: 0 }, "power1.in"]] }],
      b: [{ slot: "back", art: "neutral-b", origin: "50% 85%", from: { y: 40, scale: 0.5, opacity: 0 },
        steps: [[0.1, { y: 30, scale: 0.65, opacity: 1 }, "power2.out"], [0.25, { y: 0, scale: 1 }, "power2.out"], [0.2, { y: -6 }, "sine.inOut"], [0.35, { y: -20, scale: 1.12, opacity: 0 }, "sine.in"]] }],
    },
  };

  const auraType = () => {
    const t = stage.dataset.eggType || "";
    return Object.hasOwn(AURA, t) ? t : "";
  };

  // いま 出せるか(③が 有効・卵が 見えて 出おわった・まだ 完了していない・タイプが 分かっている)
  function auraReady() {
    return !!(auraOn && auraBox && eggVisible() && !appearing && Number(stage.dataset.level || 0) < 5 && auraType());
  }

  // ----- パワー MAX の 属性の絵(2026年12月14日。依頼者と決めた:③ 大の 線だけでは 地味)-----
  //   絵は aura/<タイプ>.webp(tools/make_egg_max_fx.py)。タイプが 分かったら 先に 読んでおき(maxArtLoad)、
  //   MAX で 卵の うしろから 回りながら はじけて(タイプの色の 光・衝撃波・粒)、そのあと うすく 残って ゆっくり 息をする。
  //   絵が まだ 読めていない・知らないタイプは これまでの ③ 大(SVG の 線)。止めるのは killAura()(変身・段5・stopPowerFx・次の ③)
  //   動かすのは transform と opacity だけ(絵は 1枚・要素は 作らない)
  const MAXART_DIR = "/static/themes/fusion/aura/";
  const MAXART = {
    linger: 0.5,        // はじけた あとに 残す 濃さ(0 で 消す)
    breathe: 1.04,      // 残っているあいだの ふくらみ(1.6秒で 1往復の 半分)
    motes: 24,          // はじけるときの 粒
    blinks: 3,          // はじけた あとの 強い 点滅の 回数(0 で なし)
    blinkSec: 0.4,      // 点滅の 間隔(0.34 より 短くしない:1秒に 3回 まで)
    blinkMotes: 6,      // 点滅 1回ごとの 粒
    twinkle: 0.3,       // 残っているあいだの またたき(濃さを linger から これだけ 上げ下げ。0 で なし)
    twinkleSec: 0.4,    // またたきの 片道(1往復 0.8秒)
  };
  // 「動きを減らす」の設定では 点滅・またたきを しない(はじける・残る だけ)
  const MAXART_REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const maxArt = $(".egg-maxart");
  const maxArtImg = maxArt ? maxArt.querySelector(".egg-maxart-img") : null;
  const maxArtFlash = maxArt ? maxArt.querySelector(".egg-maxart-flash") : null;
  let maxArtTl = null;
  let maxArtLoop = null;

  // タイプが 分かったら 先に 読む(MAX の 瞬間に 読みこみで 遅れないように)
  function maxArtLoad(key) {
    if (!maxArtImg || !Object.hasOwn(AURA, key) || maxArtImg.dataset.type === key) return;
    maxArtImg.dataset.type = key;
    maxArtImg.src = MAXART_DIR + key + ".webp";
    if (maxArtImg.decode) maxArtImg.decode().catch(() => {});
  }
  const maxArtReady = (key) => !!(maxArtImg && maxArtImg.dataset.type === key && maxArtImg.complete && maxArtImg.naturalWidth);

  function killMaxArt() {
    if (!maxArtTl && !maxArtLoop) return;
    if (maxArtTl) { maxArtTl.kill(); maxArtTl = null; }
    if (maxArtLoop) { maxArtLoop.kill(); maxArtLoop = null; }
    gsap.set([maxArtImg, maxArtFlash], { clearProps: "transform,opacity" });
    maxArt.classList.remove("on");
  }

  // 完了(段5)で:ぱっと 消さずに 0.35秒で 消す
  function fadeMaxArt() {
    if (!maxArt || !maxArt.classList.contains("on")) return;
    if (maxArtTl) maxArtTl.kill();
    if (maxArtLoop) { maxArtLoop.kill(); maxArtLoop = null; }
    gsap.killTweensOf(maxArtFlash);
    gsap.set(maxArtFlash, { opacity: 0 });
    maxArtTl = gsap.to(maxArtImg, { opacity: 0, scale: "+=0.06", duration: 0.35, ease: "power1.in", onComplete: killMaxArt });
  }

  // 出せたら true(呼ぶ側が 卵・タイプ・段を 見てから)
  function playMaxArt(key) {
    if (!maxArtReady(key)) return false;
    killMaxArt();
    maxArt.classList.add("on");
    const blinks = MAXART_REDUCED ? 0 : MAXART.blinks;
    const tl = gsap.timeline();
    tl.set(maxArtImg, { scale: 0.2, rotation: -30, opacity: 0 }, 0)
      // 0〜0.3:回りながら はじけて 大きく(少し こえる)
      .to(maxArtImg, { scale: 1.14, rotation: 6, opacity: 1, duration: 0.3, ease: "back.out(2.2)" }, 0)
      .to(maxArtImg, { scale: 1, rotation: 0, duration: 0.2, ease: "power2.out" }, 0.3)
      // タイプの色の 光が 中心から ふくらんで 消える
      .fromTo(maxArtFlash, { scale: 0.3, opacity: 0.95 }, { scale: 1.7, opacity: 0, duration: 0.7, ease: "power2.out" }, 0);
    // 点滅(2026年12月14日。依頼者:もっと 強く):暗く 縮む → ぱっと 明るく ふくらむ・タイプの色の 光が もう一度 広がる・粒。
    // 光るのは はじけた 瞬間と あわせて 1秒に 3回 以下(blinkSec 0.4 = 2.5回。バトルの 約束 WCAG 2.3.1 と 同じ)
    let at = 0.45;
    for (let i = 0; i < blinks; i++, at += MAXART.blinkSec) {
      tl.to(maxArtImg, { opacity: 0.4, scale: 0.97, duration: 0.12, ease: "power2.in" }, at)
        .to(maxArtImg, { opacity: 1, scale: 1.07, duration: 0.1, ease: "power2.out" }, at + 0.12)
        .to(maxArtImg, { scale: 1, duration: 0.18, ease: "power2.out" }, at + 0.22)
        .fromTo(maxArtFlash, { scale: 0.5, opacity: 0.8 }, { scale: 1.5, opacity: 0, duration: 0.4, ease: "power2.out" }, at + 0.12)
        .add(() => { for (let k = 0; k < MAXART.blinkMotes; k++) spawnMote(2.4); }, at + 0.12);
    }
    // そのあと:うすく 残る(0 なら 消える)
    const settle = Math.max(1.2, at + 0.1);
    tl.to(maxArtImg, { opacity: MAXART.linger, duration: 0.5, ease: "power1.inOut" }, settle);
    if (MAXART.linger > 0) {
      tl.add(() => {
        // 残っているあいだ:ゆっくり 息をしながら、やわらかく またたく(1往復 0.8秒。暗い ↔ 少し 明るい だけで 光らせない)
        maxArtLoop = gsap.timeline()
          .to(maxArtImg, { scale: MAXART.breathe, duration: 1.6, ease: "sine.inOut", repeat: -1, yoyo: true }, 0);
        if (!MAXART_REDUCED && MAXART.twinkle > 0) {
          maxArtLoop.to(maxArtImg, { opacity: Math.min(1, MAXART.linger + MAXART.twinkle), duration: MAXART.twinkleSec,
            ease: "sine.inOut", repeat: -1, yoyo: true }, 0);
        }
      }, settle + 0.5);
    } else {
      tl.add(killMaxArt, settle + 0.5);
    }
    maxArtTl = tl;
    shockwave($(".shock-1"), { scale: 3.2, duration: 0.9 });
    for (let i = 0; i < MAXART.motes; i++) spawnMote(2.6);
    return true;
  }

  function killAura(kind) {
    if (!kind) killMaxArt();   // 小(kind = "s")だけを 止めるときは MAX の絵を 残す
    if (!auraTl || (kind && auraKind !== kind)) return;
    auraTl.kill();
    auraTl = null;
    auraKind = "";
    auraQuietUntil = 0;
    gsap.killTweensOf(auraMoves);
    gsap.set(auraMoves, { clearProps: "transform,opacity" });
    auraBox.classList.remove("on");
  }

  // kind:"s"(小)/ "b"(大)。出せたら true
  function playAura(kind) {
    if (!auraReady()) return false;
    const type = auraType();
    const def = AURA[type];
    const parts = def[kind];
    if (!parts) return false;
    killAura();
    auraBox.dataset.size = kind;
    if (def.clip) auraBox.dataset.clip = ""; else delete auraBox.dataset.clip;
    // 使う枠だけ 絵を 差しかえて 出す(href は 変わったときだけ 書く)
    const used = new Set();
    parts.forEach((p) => auraSlots[p.slot].forEach((slot) => {
      used.add(slot);
      const use = slot.querySelector("use");
      const href = "#aura-" + p.art;
      if (use.getAttribute("href") !== href) use.setAttribute("href", href);
    }));
    Object.values(auraSlots).flat().forEach((slot) => slot.classList.toggle("use", used.has(slot)));
    const speed = kind === "s" ? AURA_TUNE.smallSpeed : AURA_TUNE.bigSpeed;
    const tl = gsap.timeline({ onComplete: () => { if (auraTl === tl) killAura(); } });
    parts.forEach((p) => {
      const moves = auraSlots[p.slot].map((slot) => slot.firstElementChild);
      tl.set(moves, { transformOrigin: p.origin, x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 }, 0)
        .set(moves, p.from, 0);
      let at = 0;
      p.steps.forEach(([dur, to, ease]) => {
        tl.to(moves, { ...to, duration: dur, ease }, at);
        at += dur;
      });
    });
    tl.timeScale(speed);
    auraTl = tl;
    auraKind = kind;
    auraBox.classList.add("on");
    return true;
  }

  // 小:callJoy の 着地で 呼ぶ
  function auraSmall() { playAura("s"); }

  // 大:popPower の 満タンで 呼ぶ。出せたら true(呼んだ側は 衝撃波・粒・落雷を 省く)
  function auraBig() {
    if (stage.dataset.evolution === "5") return false; // 常時表示の属性オーラに重ねない
    if (performance.now() < transformUntil) return false;
    // 絵が 読めていれば 絵(パワー MAX の 属性の絵)。なければ これまでの 線
    const shown = auraReady() && (killAura(), playMaxArt(auraType()));
    if (!shown && !playAura("b")) return false;
    if (AURA[auraType()].quiet) {
      auraQuietUntil = performance.now() + 1200;   // この あいだの 天気の 落雷は 省く(画面が 続けて 光らないように)
      // 落雷の 音だけ(白い光・揺れは 使わない)。直前に 天気の 落雷が 鳴っていれば 重ねない
      if (performance.now() - lastStrikeAt > 600) sound("thunder", AURA_TUNE.thunderSound);
    }
    return true;
  }

  // 開発者メニューの 見くらべ(dev.js):小 = 本物の よろこび方の 着地で / 大 = 本物の「パワー MAX!」
  // freezeAt(秒)を 渡すと 形だけを 出して その時刻で 止める(確かめの 画像用。次の 呼び出し・killAura で 消える)
  function auraPreview(kind, mood, freezeAt) {
    if (!eggVisible() || appearing) return false;
    if (typeof freezeAt === "number") {
      if (!playAura(kind)) return false;
      auraTl.pause(freezeAt);
      return true;
    }
    if (kind === "s") {
      callJoy({ mood: mood || "" });
      gsap.delayedCall(0.7, () => { if (!callActive) return; callEnd(); });
    } else {
      popPower("パワー MAX!", true);
    }
    return true;
  }
  function setAuraOn(on) { auraOn = !!on; if (!auraOn) killAura(); }

  window.themeFx = {
    limitBurst,
    rushBlocked: () => appearing || performance.now() < transformUntil,
    birth, callBlockMs, callNotice, callJoy, callHop, callTilt, callEnd, callCancel,
    auraPreview, setAuraOn, auraEnabled: () => auraOn,
    knobPress, setPressOn, pressEnabled: () => pressOn,
  };
})();
