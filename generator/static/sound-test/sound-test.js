// /sound-test:誕生の音を 聴きくらべ・WAV に書き出す(2026年11月26日)
// 「音の組」(神秘の誕生音・前回のジングル)ごとに、パターンを カードで並べる
import * as mystic from "./mystic.js";
import * as jingles from "./jingles.js";
import { bufferToWav } from "./wav.js";

const SETS = [
  {
    id: "mystic",
    title: "神秘の誕生音「ふぁーーーん」",
    lead: "光の中から 生まれる瞬間の音。合唱の「アー」と 鈴・ベル、深い残響(ステレオ・4.2秒)。",
    timeline: [["0〜0.5秒", "ふわっと立ち上がる"], ["0.5〜2秒", "合唱の和音が広がる + ベル"], ["2〜4.2秒", "深い残響が残って消える"]],
    markers: [mystic.RISE_END, mystic.BLOOM_END],
    length: mystic.LENGTH,
    patterns: mystic.PATTERNS,
    render: mystic.renderMystic,
    file: "birth_mystic",
  },
  {
    id: "jingle",
    title: "前回のジングル",
    lead: "溜め → ドン! → ファンファーレ → キラキラ(モノラル・3.2秒)。くらべる用に 残してある。",
    timeline: [["0〜0.8秒", "溜め"], ["0.8秒", "ドン!"], ["0.8〜2.2秒", "ファンファーレ"], ["2.2〜3秒", "キラキラの余韻"]],
    markers: [jingles.HIT, jingles.FANFARE_END],
    length: jingles.LENGTH,
    patterns: jingles.PATTERNS,
    render: jingles.renderJingle,
    file: "birth_jingle",
  },
];

// 全部の カード(←→ で えらぶ順)
const entries = [];
for (const set of SETS) {
  for (const key of Object.keys(set.patterns)) entries.push({ set, key, id: `${set.id}-${key}` });
}

const rendered = {};   // id → AudioBuffer の Promise(1回だけ作る)
let audioCtx = null;
let current = null;    // いま鳴っている { source, entry, startedAt }
let selected = 0;

const cardOf = (entry) => document.querySelector(`[data-id="${entry.id}"]`);

function getBuffer(entry) {
  if (!rendered[entry.id]) {
    rendered[entry.id] = entry.set.render(entry.key).then((result) => {
      showInfo(entry, result);
      return result.buffer;
    });
  }
  return rendered[entry.id];
}

function stop() {
  if (!current) return;
  try { current.source.stop(); } catch (e) { /* もう止まっている */ }
  cardOf(current.entry)?.classList.remove("playing");
  current = null;
}

async function play(entry) {
  stop();
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === "suspended") await audioCtx.resume();
  const buffer = await getBuffer(entry);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(audioCtx.destination);
  source.start();
  const playing = { source, entry, startedAt: audioCtx.currentTime };
  current = playing;
  cardOf(entry).classList.add("playing");
  drawCursor(playing);
  return new Promise((resolve) => {
    source.onended = () => {
      if (current === playing) stop();
      resolve();
    };
  });
}

// 再生している位置の 縦線
function drawCursor(playing) {
  const cursor = cardOf(playing.entry).querySelector(".cursor");
  const tick = () => {
    if (current !== playing) { cursor.style.opacity = 0; return; }
    const u = Math.min(1, (audioCtx.currentTime - playing.startedAt) / playing.entry.set.length);
    cursor.style.opacity = 1;
    cursor.style.left = `${u * 100}%`;
    requestAnimationFrame(tick);
  };
  tick();
}

async function download(entry) {
  const buffer = await getBuffer(entry);
  const url = URL.createObjectURL(bufferToWav(buffer));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${entry.set.file}_${entry.key}.wav`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 波形(区間ごとの いちばん大きい値。ステレオは 左右の大きいほう)と 構成の区切り
function showInfo(entry, { buffer, rawPeak }) {
  const card = cardOf(entry);
  const canvas = card.querySelector("canvas");
  const g = canvas.getContext("2d");
  const { width, height } = canvas;
  const channels = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) channels.push(buffer.getChannelData(ch));
  const color = getComputedStyle(card).getPropertyValue("--wave").trim() || "#3a7";
  g.clearRect(0, 0, width, height);
  g.fillStyle = color;
  const per = Math.floor(buffer.length / width);
  let peak = 0;
  for (let x = 0; x < width; x++) {
    let max = 0;
    for (const data of channels) {
      for (let i = x * per; i < (x + 1) * per; i++) max = Math.max(max, Math.abs(data[i]));
    }
    peak = Math.max(peak, max);
    const h = max * (height / 2);
    g.fillRect(x, height / 2 - h, 1, h * 2);
  }
  g.fillStyle = "rgba(0,0,0,0.35)";
  for (const t of entry.set.markers) g.fillRect(Math.round((t / entry.set.length) * width), 0, 1, height);
  const ch = buffer.numberOfChannels === 2 ? "ステレオ" : "モノラル";
  card.querySelector(".info").textContent =
    `${buffer.duration.toFixed(2)}秒 / ${ch} / 最大 ${peak.toFixed(2)}(そろえる前 ${rawPeak.toFixed(2)})`;
}

function select(index) {
  selected = (index + entries.length) % entries.length;
  document.querySelectorAll(".card").forEach((el) => el.classList.toggle("selected", el.dataset.id === entries[selected].id));
}

async function playAll(set) {
  const list = entries.filter((e) => e.set === set);
  for (const entry of list) {
    select(entries.indexOf(entry));
    await play(entry);
    if (current) return;   // とちゅうで ほかを鳴らした
    await new Promise((r) => setTimeout(r, 500));
  }
}

function build() {
  const root = document.getElementById("sets");
  for (const set of SETS) {
    const section = document.createElement("section");
    section.className = `set set--${set.id}`;
    section.innerHTML = `
      <h2>${set.title}</h2>
      <p class="lead">${set.lead}</p>
      <ol class="timeline" aria-label="構成">${set.timeline.map(([t, s]) => `<li><b>${t}</b>${s}</li>`).join("")}</ol>
      <div class="cards"></div>
      <p class="actions"><button type="button" class="play-all">▶ ${Object.keys(set.patterns).join(" → ")} を つづけて</button></p>`;
    section.querySelector(".play-all").addEventListener("click", () => playAll(set));
    const box = section.querySelector(".cards");
    for (const entry of entries.filter((e) => e.set === set)) {
      const p = set.patterns[entry.key];
      const card = document.createElement("article");
      card.className = `card card--${entry.key}`;
      card.dataset.id = entry.id;
      card.innerHTML = `
        <h3>${p.title}</h3>
        <p class="desc">${p.desc}</p>
        <div class="wave"><canvas width="600" height="90"></canvas><span class="cursor"></span></div>
        <p class="info">描いています…</p>
        <p class="buttons">
          <button type="button" data-act="play">▶ 再生</button>
          <button type="button" data-act="stop">⏹ 止める</button>
          <button type="button" data-act="wav">⬇ WAV</button>
        </p>`;
      const index = entries.indexOf(entry);
      card.querySelector('[data-act="play"]').addEventListener("click", () => { select(index); play(entry); });
      card.querySelector('[data-act="stop"]').addEventListener("click", stop);
      card.querySelector('[data-act="wav"]').addEventListener("click", () => download(entry));
      card.addEventListener("pointerdown", () => select(index));
      box.appendChild(card);
    }
    root.appendChild(section);
  }
  // 先に描き出して 波形を出す(鳴らすのは 押してから)。重いので 1つずつ
  entries.reduce((chain, entry) => chain.then(() => getBuffer(entry)), Promise.resolve());
  select(0);
}

document.addEventListener("keydown", (e) => {
  if (e.target.closest("button") && (e.key === "Enter" || e.key === " ")) return;   // ボタンの上では ボタンが受ける
  if (e.key === "ArrowLeft") select(selected - 1);
  else if (e.key === "ArrowRight") select(selected + 1);
  else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); play(entries[selected]); }
});

build();
