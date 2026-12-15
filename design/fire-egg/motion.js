// The canvas uses a 100 × 110 stage. The shell and aura remain separate images.
const eggMotion = (() => {
  const scenes = new Map();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dialog = document.querySelector('dialog');
  let moving = !reduced.matches;
  let frame;
  const {paint} = eggParticles;

  function prepare(scene) {
    const level = Number(scene.dataset.stage);
    const canvas = document.createElement('canvas');
    canvas.width = scene.id ? 900 : 460;
    canvas.height = canvas.width * 1.1;
    scene.append(canvas);
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / 100, canvas.height / 110);
    const effect=Object.keys(elementEffects).find(type=>scene.classList.contains(type));
    const state = {level, ctx, effect:elementEffects[effect], water:scene.classList.contains('water'), bursts: [], lastHit: -Infinity};
    scenes.set(scene, state);
    paint(state, 0);
  }

  function bind(scene) {
    scene.disabled = !moving;
    scene.addEventListener('pointerdown', e => {
      if (e.button === 0 && e.isPrimary) tap(scene);
    });
    // Keyboard activation and assistive technologies dispatch clicks without a pointer.
    scene.addEventListener('click', e => {
      if (e.detail === 0) tap(scene);
    });
  }

  function tap(scene) {
    if (!moving) return;
    const state = scenes.get(scene);
    const now = performance.now();
    const egg = scene.querySelector('.egg');
    const aura = scene.querySelector('.aura');
    // Keep the tap response independent of the idle motion.
    state.hop?.cancel();
    state.hop = egg.animate([
      {scale:'1 1',translate:'0 0'},
      {scale:'1.1 .89',translate:'0 1%',offset:.16},
      {scale:'.95 1.05',translate:'0 -10%',offset:.49},
      {scale:'1.035 .97',translate:'0 0',offset:.83},
      {scale:'1 1',translate:'0 0'}
    ],{duration:350,easing:'ease-out'});
    eggParticles.tap(state, aura, now);
  }

  function tick(now) {
    for(const [scene,state] of scenes){
      if (!dialog || Boolean(scene.id)===dialog.open) paint(state,now);
    }
    frame=requestAnimationFrame(tick);
  }
  function setMotion(enabled) {
    moving=enabled;
    cancelAnimationFrame(frame);
    document.body.classList.toggle('moving',moving);
    for(const btn of document.querySelectorAll('.motion')){
      btn.textContent=moving?'Ⅱ　動きを止める':'▶　動かす';
    }
    if(dialog)document.querySelector('#focus').disabled=!moving;
    for(const [scene,state] of scenes){
      if(dialog)scene.disabled=!moving;
      state.hop?.cancel();
      state.flare?.cancel();
      state.bursts=[];
      paint(state,0);
    }
    if(moving) frame=requestAnimationFrame(tick);
  }
  for(const btn of document.querySelectorAll('.motion')){
    btn.onclick=()=>setMotion(!moving);
  }
  reduced.onchange=e=>setMotion(!e.matches);
  setMotion(moving);
  return {bind,prepare,tap,remove:scene=>scenes.delete(scene)};
})();
