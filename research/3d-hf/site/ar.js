// カード AR の試作:カードの表の絵を 目印にして、その上に モンスターの 3D(GLB)を出す。
// 目印の追いかけは MindAR(MIT・無料)。目印の学習(コンパイル)は ページの中で その場で行う。
// 確かめ用の引数:?id=<フォルダ>&engine=<有料の道具>&auto=1(ボタンなしで はじめる)&mode=auto|upright|table
import * as THREE from 'three';
import { MindARThree } from './vendor/mindar/mindar-image-three.prod.js';
import { Compiler } from './vendor/mindar/mindar-image.prod.js';
import { listModels, loadFree, loadPaid, useRoomLight, frontYaw } from './monster3d.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const state = (window.arState = { phase: 'boot', foundCount: 0 });
const say = (text) => { $('status').textContent = text; };
const t0 = performance.now();

// ?engine= があれば 有料の形(gen_paid.py)、なければ 無料(前回)の形。なければ 同じモンスターの どれか
const { free, paid } = await listModels();
const id = q.get('id'), engine = q.get('engine');
const item = (engine ? paid.find((it) => it.id === id && it.engine === engine) : free.find((it) => it.id === id))
  ?? free.find((it) => it.id === id) ?? paid.find((it) => it.id === id) ?? free[0] ?? paid[0];
$('title').textContent = `${item.name}(${item.animal} × ${item.object})・${item.label ?? '無料(前回)'}`;
$('target').src = `data/${item.id}_card.jpg`;
state.model = item.engine ?? 'free';

// ---- 3D の形。カードの横はば = 1 で 高さ 0.95・足もとの広さ 1.0 ----
const loadMonster = () => (item.engine ? loadPaid(item) : loadFree(item));

// ---- 目印(カードの絵)。data/<id>.mind が あれば それ、なければ その場で 学習 ----
async function loadTarget() {
  const pre = await fetch(`data/${item.id}.mind`).catch(() => null);
  if (pre?.ok) return { url: `data/${item.id}.mind`, ms: 0 };
  const img = new Image();
  img.src = `data/${item.id}_card.jpg`;
  await img.decode();
  const compiler = new Compiler();
  const t = performance.now();
  await compiler.compileImageTargets([img], (p) => say(`カードの絵を おぼえています… ${Math.round(p)}%`));
  const ms = Math.round(performance.now() - t);
  const url = URL.createObjectURL(new Blob([compiler.exportData()]));
  return { url, ms, aspect: img.naturalHeight / img.naturalWidth };
}

say('モンスターと カードを よみこみ中…');
const [monster, target] = await Promise.all([loadMonster(), loadTarget()]);
state.compileMs = target.ms;
state.loadMs = Math.round(performance.now() - t0);
const cardH = target.aspect ?? 1.394;

// ---- 場面 ----
const mindar = new MindARThree({
  container: $('ar'), imageTargetSrc: target.url, uiLoading: 'no', uiScanning: 'no', uiError: 'no',
  ...(q.has('minCF') ? { filterMinCF: +q.get('minCF') } : {}), ...(q.has('beta') ? { filterBeta: +q.get('beta') } : {}),
});
const { renderer, scene, camera } = mindar;
useRoomLight(renderer, scene);
scene.add(new THREE.HemisphereLight(0xfff6e0, 0x40584a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(0.4, 1, 1); // 画面の 上・手前から
scene.add(sun);

const anchor = mindar.addAnchor(0);
const tilt = new THREE.Group();  // 立てて見る ↔ 机におく
const pop = new THREE.Group();   // 登場・ゆれ
const turn = new THREE.Group();  // 絵を描いた向きを 正面へ
turn.rotation.y = frontYaw(monster.cam);
turn.add(monster.object); pop.add(turn); tilt.add(pop); anchor.group.add(tilt);

function glowTexture(draw) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
// カードの ふちが 金に光る(みつけた合図)
const frameTex = glowTexture((g) => {
  g.strokeStyle = '#ffd470'; g.shadowColor = '#ffcb60'; g.shadowBlur = 18; g.lineWidth = 10;
  g.strokeRect(14, 14, 228, 228);
});
const frame = new THREE.Mesh(new THREE.PlaneGeometry(1.08, cardH * 1.06),
  new THREE.MeshBasicMaterial({ map: frameTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
frame.position.z = 0.002;
anchor.group.add(frame);
// 足もとの影(机におくとき)
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({
  map: glowTexture((g) => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  }), transparent: true, opacity: 0, depthWrite: false }));
shadow.position.set(0, -0.05, 0.003);
anchor.group.add(shadow);
// 光の柱(登場のとき)
const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 1.2, 40, 1, true), new THREE.MeshBasicMaterial({
  map: glowTexture((g) => {
    const r = g.createLinearGradient(0, 0, 0, 256);
    r.addColorStop(0, 'rgba(255,240,180,0)'); r.addColorStop(1, 'rgba(255,220,120,.9)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  }), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
pillar.position.y = 0.6;
tilt.add(pillar);

let entranceT = -1, lostAt = -Infinity;
anchor.onTargetFound = () => {
  state.foundCount++;
  state.firstFoundMs ??= Math.round(performance.now() - state.cameraAt);
  if (performance.now() - lostAt > 800) entranceT = 0; // 一瞬 見うしなっただけなら 出し直さない
  state.phase = 'found';
  say('みつけた!');
};
anchor.onTargetLost = () => { lostAt = performance.now(); state.phase = 'scanning'; say('カードを うつしてね'); };

// 向き:カードが カメラに まっすぐ向いていれば「立てて見る」(顔が見える)、ななめなら「机におく」(カードの上に立つ)
let mode = q.get('mode') ?? 'auto', table = 0, tableGoal = 0;
function setMode(m) {
  mode = m;
  document.querySelectorAll('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
}
setMode(mode);
$('mode').addEventListener('click', (e) => e.target.dataset.m && setMode(e.target.dataset.m));
const zAxis = new THREE.Vector3(), pos = new THREE.Vector3();
function facing() {
  const e = anchor.group.matrix.elements;
  zAxis.set(e[8], e[9], e[10]).normalize();
  pos.set(e[12], e[13], e[14]).negate().normalize();
  return zAxis.dot(pos); // 1 = まっすぐ カメラを向く
}

const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
let last = performance.now(), clock = 0, frames = 0, fpsAt = last;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  if (anchor.visible) {
    const c = facing();
    state.facing = +c.toFixed(3);
    if (mode === 'auto') { if (c < 0.82) tableGoal = 1; else if (c > 0.92) tableGoal = 0; }
    else tableGoal = mode === 'table' ? 1 : 0;
    table += (tableGoal - table) * Math.min(1, dt * 5);
  }
  tilt.rotation.x = table * Math.PI / 2;
  tilt.position.set(0, -0.42 * (1 - table) - 0.05 * table, 0.22 * (1 - table));
  shadow.material.opacity = 0.55 * table;

  let s = 1, spin = 0, glow = 0.35, beam = 0;
  if (entranceT >= 0) {
    entranceT += dt;
    const t = Math.min(1, entranceT / 1.1);
    s = Math.max(0, easeOutBack(t));
    spin = (1 - t) * (1 - t) * -Math.PI * 3;
    glow = 0.35 + 0.65 * Math.sin(Math.min(1, entranceT / 0.6) * Math.PI);
    beam = Math.sin(Math.min(1, entranceT / 1.3) * Math.PI);
    if (entranceT > 1.3) entranceT = -1;
  }
  pop.scale.setScalar(s);
  pop.rotation.y = spin + Math.sin(clock * 0.8) * 0.35;
  pop.position.y = Math.abs(Math.sin(clock * 2.2)) * 0.02;
  frame.material.opacity = glow;
  pillar.material.opacity = beam * 0.5;
  pillar.scale.set(1, 0.3 + beam, 1);
  renderer.render(scene, camera);

  frames++;
  if (now - fpsAt > 1000) {
    state.fps = Math.round(frames * 1000 / (now - fpsAt)); frames = 0; fpsAt = now;
    $('stat').textContent = `目印の学習 ${target.ms ? (target.ms / 1000).toFixed(1) + '秒' : '(保存ずみ)'}・面 ${Math.round(monster.faces).toLocaleString()}\n`
      + `描画 ${state.fps} fps・カードの向き ${state.facing ?? '-'}・みつけた回数 ${state.foundCount}`;
  }
});

async function start() {
  $('start').hidden = true;
  say('カメラを じゅんび中…');
  try {
    await mindar.start();
  } catch (e) {
    state.phase = 'error';
    say('カメラが つかえません(https か localhost で ひらく・カメラの許可)');
    throw e;
  }
  state.cameraAt = performance.now();
  state.video = { w: mindar.video.videoWidth, h: mindar.video.videoHeight };
  state.phase = 'scanning';
  say('カードを うつしてね');
}
state.phase = 'ready';
if (q.get('auto') === '1') start();
else { say('じゅんび できた'); $('start').hidden = false; $('start').onclick = start; }
