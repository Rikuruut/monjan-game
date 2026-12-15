// モンスターの 3D(GLB)を読む 共通の道具。ar.js(カード AR)と compare.js(見くらべ)が使う。
//  - 無料(前回):data/index.json と data/<id>.glb(Hunyuan3D-2 の形に 元の絵を 正面から映したもの。project.py)
//  - 有料:data/paid/index.json と data/paid/<道具>_<id>.glb(gen_paid.py。色・材質は 道具が付けたまま)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const loader = new GLTFLoader();

async function readJson(url) {
  const r = await fetch(url).catch(() => null);
  return r?.ok ? r.json() : [];
}

/** { free: [...], paid: [...] }(有料が まだ なければ 空) */
export async function listModels() {
  const [free, paid] = await Promise.all([readJson('data/index.json'), readJson('data/paid/index.json')]);
  return { free, paid };
}

/** 高さ height・足もとの広さ width に おさめ、足もとの まんなかを 原点に置いた 入れ物を返す */
function fitBox(obj, height, width) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const k = Math.min(height / size.y, width / Math.max(size.x, size.z));
  obj.position.set(-mid.x, -box.min.y, -mid.z);
  const root = new THREE.Group();
  root.add(obj);
  root.scale.setScalar(k);
  return root;
}

function countFaces(obj) {
  let n = 0;
  obj.traverse((o) => {
    if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  return Math.round(n);
}

/** 無料(前回)の形:絵が当たる向きほど明るく、横・後ろは暗く(app.js と同じ考え) */
export async function loadFree(item, { height = 0.95, width = 1.0 } = {}) {
  const gltf = await loader.loadAsync(`data/${item.id}.glb`);
  let m = null;
  gltf.scene.traverse((o) => { if (o.isMesh && !m) m = o; });
  const geo = m.geometry;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const cam = new THREE.Vector3(...item.camera).normalize();
  const n = geo.attributes.normal, col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const d = n.getX(i) * cam.x + n.getY(i) * cam.y + n.getZ(i) * cam.z;
    const t = Math.min(1, Math.max(0, (d + 0.2) / 0.8)), s = 0.35 + 0.65 * t * t * (3 - 2 * t);
    col.set([s, s, s], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: m.material.map, vertexColors: true, side: THREE.DoubleSide }));
  return { object: fitBox(mesh, height, width), cam, faces: countFaces(mesh) };
}

/** 有料の道具の形:材質は そのまま(光は useRoomLight の 部屋の光で 当てる) */
export async function loadPaid(entry, { height = 0.95, width = 1.0 } = {}) {
  const gltf = await loader.loadAsync(`data/paid/${entry.file}`);
  gltf.scene.traverse((o) => {
    if (o.isMesh && o.material) {
      // 道具によっては 片面だけ・金属感が強すぎて 黒く見える → 見くらべの条件を そろえる
      for (const mat of [o.material].flat()) { mat.side = THREE.DoubleSide; if (mat.metalness > 0.5) mat.metalness = 0.5; }
    }
  });
  const cam = new THREE.Vector3(...(entry.camera ?? [0, 0, 1])).normalize();
  return { object: fitBox(gltf.scene, height, width), cam, faces: countFaces(gltf.scene) };
}

/** 有料の道具の 材質(MeshStandardMaterial)は 環境の光が ないと 暗いので、部屋の光を 映りこませる */
export function useRoomLight(renderer, scene, intensity = 0.9) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = intensity;
}

/** 絵を描いた向き(形の座標)を 画面の手前(+z)へ 向ける y 回りの角度 */
export const frontYaw = (cam) => Math.atan2(-cam.x, cam.z);
