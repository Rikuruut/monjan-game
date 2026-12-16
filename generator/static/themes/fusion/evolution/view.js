// 卵の進化。生成の進捗とは独立させ、完成時は覚醒した殻のまま孵化へ渡す。
(() => {
  const stage = document.getElementById("stage");
  const layer = stage.querySelector(".egg-evolution");
  const aura = layer.querySelector("img");
  const shell = stage.querySelector(".egg-hop");
  const arts = shell.querySelectorAll(".egg-art");
  const ctx = layer.querySelector("canvas").getContext("2d");
  ctx.scale(6, 6);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const root = "/static/themes/fusion/";
  const ring = root + "evolution/stardust.webp";
  const normal = key => root + "eggs/" + key + ".webp";
  function awakened(key) {
    const mood = stage.dataset.eggMood;
    const suffix = mood === "cute" || mood === "scary" ? "-" + mood : "";
    return root + "evolution/" + key + "-awakened" + suffix + ".webp";
  }
  const growth = key => root + "evolution/" + key + "-growth.webp";
  const full = key => root + "aura/" + key + ".webp";
  const caption = stage.querySelector(".peek-caption-text");
  const wave = layer.querySelector(".evolution-wave");
  let particles, frame;
  const warm = new Map();
  function preload(src) {
    const img = new Image();
    img.src = src;
    warm.set(src, img);
  }

  // 判定が届いた時点で、覚醒絵は選択した属性・系統の1枚だけを先読みする。
  stage.addEventListener("eggprepare", ({ detail: { key } }) => {
    [normal(key), growth(key), awakened(key), full(key)].forEach(preload);
  });

  function animate(node, frames, duration) {
    if (!reduced.matches) node.animate(frames, { id: "egg-evolution", duration, easing: "ease-in-out" });
  }

  stage.addEventListener("eggchanging", ({ detail: { level, duration } }) => {
    const strong = level === 3 || level === 5;
    animate(shell, [
      { scale: "1" }, { scale: strong ? ".76" : ".93", offset: .3 },
      { scale: "1.08", offset: .58 }, { scale: "1" }
    ], duration);
    animate(shell.querySelector(".egg-flash"), [
      { opacity: 0 }, { opacity: strong ? 1 : .5, offset: .36 }, { opacity: 0 }
    ], duration);
    animate(wave, [
      { opacity: 0, scale: ".3" }, { opacity: 0, scale: ".35", offset: .3 },
      { opacity: strong ? .9 : .5, scale: ".7", offset: .48 }, { opacity: 0, scale: "1.25" }
    ], duration);
    animate(layer, [
      { scale: "1" }, { scale: ".86", offset: .3 }, { scale: "1.09", offset: .6 }, { scale: "1" }
    ], duration);
  });

  function stop() {
    cancelAnimationFrame(frame);
    particles?.flare?.cancel();
    for (const node of [layer, shell, shell.querySelector(".egg-flash"), wave, aura]) {
      for (const motion of node.getAnimations()) {
        if (motion.id === "egg-evolution") motion.cancel();
      }
    }
    particles = null;
    warm.clear();
    ctx.clearRect(0, 0, 100, 110);
  }

  function draw(now) {
    if (!particles) return;
    if (stage.dataset.scene !== "s3" || !stage.dataset.evolution) { stop(); return; }
    eggParticles.paint(particles, now);
    if (!reduced.matches) frame = requestAnimationFrame(draw);
  }

  function render(level, duration) {
    if (level === 1) { stop(); preload(ring); }
    const key = stage.dataset.eggType || "base";
    const src = level === 5 && key !== "base" ? awakened(key) : normal(key);
    for (const art of arts) art.setAttribute("href", src);
    const effect = level === 2 ? ring : key === "base" ? null
      : level === 4 ? growth(key) : level === 5 ? full(key) : null;
    particles?.flare?.cancel();
    aura.hidden = !effect;
    if (effect) {
      aura.src = effect;
      animate(aura, [{ opacity: 0, scale: ".48" }, { opacity: 1, scale: "1.04", offset: .78 },
        { opacity: 1, scale: "1" }], duration);
    }
    cancelAnimationFrame(frame);
    ctx.clearRect(0, 0, 100, 110);
    particles = { level, ctx, effect: elementEffects[key], water: key === "water", bursts: [], lastHit: -Infinity };
    if (level > 1) draw(performance.now());
  }

  stage.addEventListener("eggtypechange", ({ detail }) => {
    if (!stage.dataset.evolution) return;
    caption.dataset.element = detail.element;
    // 開発者メニューなどで進化後にタイプを変更した場合も左右の殻をそろえる。
    if (particles?.level >= 3) render(particles.level, 0);
  });
  stage.addEventListener("eggevolution", ({ detail }) => render(detail.level, detail.duration));
  stage.addEventListener("powertap", ({ detail }) => {
    if (!particles || reduced.matches || !detail.pos) return;
    eggParticles.tap(particles, aura.hidden ? null : aura, performance.now());
  });
  stage.addEventListener("levelchange", ({ detail }) => {
    if (detail.level === 0 || detail.level === 5) stop();
  });
  reduced.addEventListener("change", () => {
    cancelAnimationFrame(frame);
    draw(performance.now());
  });
})();
