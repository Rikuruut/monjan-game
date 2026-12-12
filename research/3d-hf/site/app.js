// 本物の 3D の試作:Hunyuan3D-2 の形(GLB)に 元の絵を 正面から映したものを 回して見る
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
camera.position.set(0, 0.6, 7.5);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xfff6e0, 0x40584a, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(-3, 4, 5);
scene.add(sun);

const group = new THREE.Group();   // 回す・跳ねる
const turn = new THREE.Group();    // 絵を描いた向きを 正面へ
scene.add(group); group.add(turn);

const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2;
scene.add(shadow);

const loader = new GLTFLoader();
const cache = new Map();
let mesh = null, current = null, groundY = -1.5, view = 'paint';

async function loadModel(item) {
  if (cache.has(item.id)) return cache.get(item.id);
  const gltf = await loader.loadAsync(`data/${item.id}.glb`);
  let m = null;
  gltf.scene.traverse((o) => { if (o.isMesh && !m) m = o; });
  const geo = m.geometry;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  // 大きさを そろえ、真ん中を 原点に(高さ 3)
  geo.computeBoundingBox();
  const b = geo.boundingBox, size = new THREE.Vector3(), mid = new THREE.Vector3();
  b.getSize(size); b.getCenter(mid);
  const k = 3 / Math.max(size.y, size.x * 0.75, size.z * 0.75);
  geo.translate(-mid.x, -mid.y, -mid.z); geo.scale(k, k, k);
  // 絵が 当たる向きほど 明るく、横・後ろは 暗く(頂点の色で 絵に かける)
  const cam = new THREE.Vector3(...item.camera).normalize();
  const n = geo.attributes.normal, col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const d = n.getX(i) * cam.x + n.getY(i) * cam.y + n.getZ(i) * cam.z;
    const t = Math.min(1, Math.max(0, (d + 0.2) / 0.8)), s = 0.3 + 0.7 * t * t * (3 - 2 * t);
    col.set([s, s, s], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const entry = { geo, map: m.material.map, cam, height: size.y * k };
  cache.set(item.id, entry);
  return entry;
}

function applyMaterial() {
  if (!mesh || !current) return;
  const e = cache.get(current.id);
  const lit = $('lit').checked, wire = $('wire').checked, shade = $('shade').checked;
  mesh.material?.dispose();
  if (view === 'clay') {
    mesh.material = new THREE.MeshStandardMaterial({ color: 0xc9b89a, roughness: 0.8, wireframe: wire });
  } else {
    const opt = { map: e.map, vertexColors: shade, wireframe: wire, side: THREE.DoubleSide };
    mesh.material = lit ? new THREE.MeshLambertMaterial(opt) : new THREE.MeshBasicMaterial(opt);
  }
}

async function select(item) {
  current = item;
  document.querySelectorAll('#list li').forEach((li) => li.classList.toggle('on', li.dataset.id === item.id));
  $('loading').classList.add('on');
  const t = performance.now();
  const e = await loadModel(item);
  const ms = Math.round(performance.now() - t);
  $('loading').classList.remove('on');
  if (!mesh) { mesh = new THREE.Mesh(e.geo); turn.add(mesh); } else mesh.geometry = e.geo;
  // 絵を 描いた カメラの向き(形の座標)を 画面の手前(+z)へ 向ける
  turn.rotation.y = Math.atan2(-e.cam.x, e.cam.z);
  groundY = -e.height / 2;
  shadow.position.set(0, groundY - 0.02, 0); shadow.scale.set(3.2, 2.2, 1);
  applyMaterial();
  setView(view);
  $('stat').innerHTML = `<b>${item.name}</b>(${item.animal} × ${item.object})<br>
    形:Hunyuan3D-2 の無料デモで 約20秒(GPU は 約7秒)<br>
    絵の当て方:向き ${item.view}・形と絵の重なり ${Math.round(item.iou * 100)}%<br>
    面 ${item.faces.toLocaleString()}・ファイル ${(item.kb / 1024).toFixed(1)}MB・読みこみ ${ms}ms<br><span id="fps"></span>`;
  $('caption').textContent = `${item.name}  ${item.animal} × ${item.object}`;
}

function setView(v) {
  view = v;
  document.querySelectorAll('#view button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  const flat = v === '2d';
  canvas.style.display = flat ? 'none' : '';
  $('flat').style.display = flat ? 'block' : 'none';
  if (flat && current) $('flat').src = `data/${current.id}.jpg`;
  applyMaterial();
}

let motion = 'swing', manualY = 0, clockT = 0, entranceT = -1;
function setMotion(m) {
  motion = m;
  document.querySelectorAll('#motion button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
}
function startEntrance() { if (view === '2d') setView('paint'); entranceT = 0; }

function resize() {
  const r = canvas.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

let last = performance.now(), frames = 0, fpsAt = last;
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clockT += dt;
  let ry = manualY, py = 0, sx = 1, sy = 1;
  if (motion === 'swing') ry = manualY + Math.sin(clockT * 0.9) * 0.61;
  if (motion === 'spin') { manualY += dt * 0.8; ry = manualY; }
  if (entranceT >= 0) {
    entranceT += dt;
    const t = Math.min(1, entranceT / 1.6), e = 1 - Math.pow(1 - t, 3);
    ry += (1 - e) * -Math.PI * 4;
    py = Math.pow(1 - t, 2) * 3.2;
    sx = sy = 0.35 + 0.65 * e;
    if (entranceT > 1.6) {
      const k = Math.min(1, (entranceT - 1.6) / 0.35), sq = Math.sin(k * Math.PI) * 0.14 * (1 - k * 0.3);
      sx = 1 + sq; sy = 1 - sq;
      if (k >= 1) entranceT = -1;
    }
  }
  group.rotation.y = ry;
  group.scale.set(sx, sy, sx);
  group.position.y = py + groundY * (1 - sy);
  shadow.material.opacity = Math.max(0.15, 1 - py / 3);
  controls.update();
  renderer.render(scene, camera);
  frames++;
  if (now - fpsAt > 1000) { const f = $('fps'); if (f) f.textContent = `描画 ${Math.round(frames * 1000 / (now - fpsAt))} fps`; frames = 0; fpsAt = now; }
  requestAnimationFrame(tick);
}

$('view').addEventListener('click', (e) => e.target.dataset.v && setView(e.target.dataset.v));
$('motion').addEventListener('click', (e) => e.target.dataset.m && setMotion(e.target.dataset.m));
$('entrance').addEventListener('click', startEntrance);
for (const id of ['shade', 'lit', 'wire']) $(id).addEventListener('input', applyMaterial);
addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    setMotion('stop');
    manualY += (e.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 12;
  }
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startEntrance(); }
});

const items = await (await fetch('data/index.json')).json();
for (const it of items) {
  const li = document.createElement('li');
  li.dataset.id = it.id;
  li.innerHTML = `<img src="data/${it.id}.jpg" alt=""><div><div class="n">${it.name}</div><div class="s">${it.animal} × ${it.object}</div></div>`;
  li.onclick = () => select(it);
  $('list').append(li);
}
resize();
// 確認用:?id=<フォルダ>&ry=<角度>&v=clay
const q = new URLSearchParams(location.search);
if (q.has('ry')) { setMotion('stop'); manualY = +q.get('ry') * Math.PI / 180; }
if (q.get('v')) view = q.get('v');
await select(items.find((it) => it.id === q.get('id')) ?? items[0]);
requestAnimationFrame(tick);
