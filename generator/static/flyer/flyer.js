// 文化祭の フライヤー(/flyer。2026年12月10日)。
// 公開の URL の 文字を 入れ、カード3枚・QR・字体を 読み終えたら <html> に class "ready" を付ける(PDF にするときの 待ち合わせ)
"use strict";

const READY_TIMEOUT_MS = 15000;   // これより 待っても 読めなければ そのまま ready にする(紙が 出せないよりよい)
const CARD_POLL_MS = 200;

// https://monjan-publish.pages.dev/ → monjan-publish.pages.dev(打ちこむ人のため 短く)
function shortUrl(url) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

async function loadUrl() {
  const el = document.getElementById("flyer-url");
  if (!el) return;   // あそびかたの紙(guide.html)は URL・QR を 載せない
  try {
    const res = await fetch("/api/publish-status");
    const s = await res.json();
    el.textContent = s.url ? shortUrl(s.url) : "(.env に PUBLISH_PROJECT か PUBLISH_URL を 書いてください)";
  } catch (e) {
    el.textContent = "(公開の URL を 読めませんでした)";
  }
}

// iframe の /card が 絵・字体を 読み終えると #card に data-ready="1" が付く(static/card/card.js)
function waitCard(iframe) {
  return new Promise((resolve) => {
    const check = () => {
      const card = iframe.contentDocument && iframe.contentDocument.getElementById("card");
      if (card && card.dataset.ready === "1") resolve();
      else setTimeout(check, CARD_POLL_MS);
    };
    check();
  });
}

function waitImage(img) {
  return img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = () => r(); });
}

// QR:ふつうは モンじゃん風(SVG。app/qr_style.py)。?qr=plain で ふつうの QR(PNG)。スマホで 読みにくかったときの 逃げ道
function setQr() {
  const img = document.getElementById("flyer-qr-img");
  if (!img) return;
  const plain = new URLSearchParams(location.search).get("qr") === "plain";
  img.classList.toggle("flyer-qr__img--plain", plain);
  img.src = plain ? "/api/publish-qr" : "/api/publish-qr.svg";
}

// 見くらべ(/flyer?design=all)の 窓の中では 紙だけを出す(flyer.css の .bare)
document.documentElement.classList.toggle("bare", new URLSearchParams(location.search).get("bare") === "1");

// A3 で刷る(&size=a3。2026年12月11日):A4 の紙を そのまま √2 倍(A4 → A3 と 同じ比率)に 拡大する。
// transform で 中身(字・カードの iframe・QR)ごと 大きくなり、並びは A4 と 同じ。
// zoom は 使わない(カードの iframe の 中身が 拡大されず、窓だけ 大きくなって カードの うら面が 下に はみ出た)。
// 画面で 見るときは 拡大した分の 余白を 右と下に とる(印刷では とらない:A3 を こえて 2ページ目が 出る)。
// @page の 用紙は class では 切りかえられないので、style を 足して 上書きする。
// ポスター(2026年12月16日)のため A3 のほかに A2・A1・B3・B2・B1 も(どれも A4 と ほぼ 同じ 縦横比)。
// 倍率は 幅と 高さの 小さいほう(B判は A4 より ごくわずか 縦長なので、幅で 合わせると 0.3mm はみ出て 2ページ目が 出る)
const PAPER_SIZES = {
  a3: [297, 420], a2: [420, 594], a1: [594, 841],
  b3: [364, 515], b2: [515, 728], b1: [728, 1030],
};
const paperKey = (new URLSearchParams(location.search).get("size") || "").toLowerCase();
if (PAPER_SIZES[paperKey]) {
  const [w, h] = PAPER_SIZES[paperKey];
  const scale = Math.min(w / 210, h / 297);
  const label = paperKey.toUpperCase();
  document.documentElement.classList.add("scaled", paperKey);
  const style = document.createElement("style");
  style.textContent =
    `@page { size: ${w}mm ${h}mm; margin: 0; }` +
    `.scaled .page { flex: none; transform: scale(${scale.toFixed(5)}); transform-origin: top left; }` +
    `@media screen { .scaled body { align-items: flex-start; padding-left: 6mm; } .scaled .page { margin: 0 ${w - 210}mm ${h - 297}mm 0; } }`;
  document.head.appendChild(style);
  const howto = document.querySelector(".flyer-howto");
  if (howto) howto.textContent = howto.textContent.replace("用紙 A4", `用紙 ${label}`);
}

async function main() {
  setQr();
  const jobs = [
    loadUrl(),
    document.fonts.ready,
    // 紙の上の 絵 ぜんぶ(QR・ロゴ・案D の パックの 絵)
    ...[...document.querySelectorAll(".page img")].map(waitImage),
    ...[...document.querySelectorAll(".flyer-card iframe, .g-step__card iframe")].map(waitCard),
  ];
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, READY_TIMEOUT_MS))]);
  document.documentElement.classList.add("ready");
}

main();
