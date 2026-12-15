// 3D の見くらべ:1体の モンスターについて、元の絵・無料(前回)・有料の道具ごとの 3D を 並べて 同じ向きで 回す。
// 1つの canvas(画面全体)に、マスごとの場所だけ 描く(WebGL を 何個も 作らない)。マスの上を ドラッグで 全部 回る。
// ?id=<フォルダ> で そのモンスターから
import * as THREE from 'three';
import { listModels, loadFree, loadPaid, useRoomLight, frontYaw } from './monster3d.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setScissorTest(true);
const camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.01, 50);
camera.position.set(0, 0.5, 1.95);
camera.lookAt(0, 0.42, 0);

const { free, paid } = await listModels();
const ids = [...new Set([...free.map((it) => it.id), ...paid.map((it) => it.id)])];
const info = (id) => free.find((it) => it.id === id) ?? paid.find((it) => it.id === id);
const window_ = { state: 'boot' };
window.compareState = window_;

if (!ids.length) {
  $('empty').hidden = false;
  $('empty').textContent = 'まだ 3D が ありません(project.py か gen_paid.py で 作る)';
}

const ORDER = ['free', 'hunyuan3', 'tripo', 'trellis2', 'meshy6'];
let cells = [], look = 'color', spinning = true, yaw = 0, pitch = 0.12;

function makeScene() {
  const scene = new THREE.Scene();
  useRoomLight(renderer, scene, 0.8);
  scene.add(new THREE.HemisphereLight(0xfff6e0, 0x40584a, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-1, 2, 2.5);
  scene.add(sun);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.6, 48), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 }));
  disc.rotation.x = -Math.PI / 2;
  scene.add(disc);
  return scene;
}

const clay = new THREE.MeshStandardMaterial({ color: 0xc9b89a, roughness: 0.85, side: THREE.DoubleSide });
function applyLook(cell) {
  cell.root?.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.mat ??= o.material;
    o.material = look === 'clay' ? clay : o.userData.mat;
    for (const m of [o.material].flat()) m.wireframe = look === 'wire';
  });
}

async function show(id) {
  window_.state = 'loading';
  document.querySelectorAll('#monsters button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
  { const u = new URLSearchParams(location.search); u.set('id', id); history.replaceState(null, '', `?${u}`); }
  const grid = $('grid');
  grid.textContent = '';
  cells = [];
  // 元の絵
  const art = document.createElement('div');
  art.className = 'cell';
  const it = info(id);
  art.innerHTML = `<img src="data/${id}.jpg" alt=""><div class="cap"><b>元の絵</b> ${it.name}(${it.animal} × ${it.object})</div>`;
  grid.append(art);
  const models = [
    ...free.filter((m) => m.id === id).map((m) => ({ ...m, engine: 'free', label: '無料(前回)Hunyuan3D-2 の形 + 絵を映す' })),
    ...paid.filter((m) => m.id === id),
  ].sort((a, b) => ORDER.indexOf(a.engine) - ORDER.indexOf(b.engine));
  const jobs = models.map(async (m) => {
    const el = document.createElement('div');
    el.className = 'cell';
    const cost = m.yen != null ? `・約${m.yen}円・${m.seconds}秒` : (m.engine === 'free' ? '・0円' : '');
    el.innerHTML = `<div class="busy">よみこみ中…</div>
      <a href="ar.html?id=${id}${m.engine === 'free' ? '' : `&engine=${m.engine}`}" target="_blank">AR で見る</a>
      <div class="cap"><b>${m.label}</b>${cost}<br><span class="st"></span></div>`;
    grid.append(el);
    const cell = { el, scene: makeScene(), root: null };
    cells.push(cell);
    const t = performance.now();
    const loaded = await (m.engine === 'free' ? loadFree(m, { height: 1, width: 1.1 }) : loadPaid(m, { height: 1, width: 1.1 }));
    const turn = new THREE.Group();
    turn.rotation.y = frontYaw(loaded.cam);
    turn.add(loaded.object);
    cell.root = new THREE.Group();
    cell.root.add(turn);
    cell.scene.add(cell.root);
    applyLook(cell);
    el.querySelector('.busy').remove();
    el.querySelector('.st').textContent = `面 ${loaded.faces.toLocaleString()}・${(m.kb / 1024).toFixed(1)}MB・読みこみ ${Math.round(performance.now() - t)}ms`
      + (m.iou != null ? `・絵との重なり ${Math.round(m.iou * 100)}%` : '');
  });
  await Promise.all(jobs);
  window_.state = 'ready';
  window_.cells = cells.length;
}

// 見た目・回す
$('look').addEventListener('click', (e) => {
  if (!e.target.dataset.v) return;
  look = e.target.dataset.v;
  document.querySelectorAll('#look button').forEach((b) => b.classList.toggle('on', b === e.target));
  cells.forEach(applyLook);
});
$('spin').addEventListener('click', (e) => {
  if (!e.target.dataset.s) return;
  spinning = e.target.dataset.s === 'on';
  document.querySelectorAll('#spin button').forEach((b) => b.classList.toggle('on', b === e.target));
});
let drag = null;
$('grid').addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; spinning = false; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (e) => {
  if (!drag) return;
  yaw += (e.clientX - drag.x) * 0.01;
  pitch = Math.max(-0.6, Math.min(0.9, pitch + (e.clientY - drag.y) * 0.006));
  drag = { x: e.clientX, y: e.clientY };
});
if (q.has('yaw')) { yaw = +q.get('yaw') * Math.PI / 180; spinning = false; }
// ?cell=<幅px> でマスを大きく(既定 360)・?look=clay|wire で 見た目
if (q.has('cell')) $('grid').style.gridTemplateColumns = `repeat(auto-fill, minmax(${+q.get('cell')}px, 1fr))`;
if (q.get('look')) document.querySelector(`#look button[data-v="${q.get('look')}"]`)?.click();

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (spinning) yaw += dt * 0.6;
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio())) renderer.setSize(w, h, false);
  renderer.setScissor(0, 0, w, h); renderer.setViewport(0, 0, w, h); renderer.clear();
  const top = $('main').getBoundingClientRect().top;
  for (const c of cells) {
    if (!c.root) continue;
    const r = c.el.getBoundingClientRect();
    const visTop = Math.max(r.top, top), visBottom = Math.min(r.bottom, h);
    if (visBottom <= visTop) continue;
    c.root.rotation.set(pitch, yaw, 0);
    renderer.setScissor(r.left, h - visBottom, r.width, visBottom - visTop);
    renderer.setViewport(r.left, h - r.bottom, r.width, r.height);
    camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
    renderer.render(c.scene, camera);
  }
});

for (const id of ids) {
  const it = info(id);
  const b = document.createElement('button');
  b.dataset.id = id;
  b.innerHTML = `<img src="data/${id}.jpg" alt="">${it.name}`;
  b.onclick = () => show(id);
  $('monsters').append(b);
}
if (ids.length) show(ids.includes(q.get('id')) ? q.get('id') : ids[0]);
