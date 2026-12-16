// ポスター(2026年12月16日)の カード:看板モンスターの カードを 本物の カード(/card)で 描く。
// <iframe data-monster="/battle/data/monsters/boss_wolf_bicycle.json"> の JSON(バトルの形)を 読み、
// カードの形(app/card.py の to_card・battle/src/integration.ts の cardDataOf と 同じ)にして /card?embed=1&data=<JSON> を 開く。
// サーバーに 聞かずに 描くので、看板が 増えても サーバーは 変えなくてよい。flyer.js が カードを 読み終えるのを 待つ(ready)
"use strict";

function toCardData(m) {
  const source = m.source || {};
  let image = m.image || "";
  if (image.startsWith("/") && !image.startsWith("/battle/")) image = "/battle" + image;   // バトルの中の パス → サーバーの パス
  return {
    id: m.id || "",
    name: m.name || "",
    element: m.attribute || "",
    attack: Math.floor((m.attack || 0) / 1000),
    hp: Math.floor((m.hp || 0) / 1000),
    animal: source.animal || "",
    object: source.object || "",
    description: m.description || "",
    image,
    created_at: "",
    no: null,
  };
}

for (const frame of document.querySelectorAll("iframe[data-monster]")) {
  fetch(frame.dataset.monster)
    .then((res) => res.json())
    .then((m) => {
      const card = toCardData(m);
      // 物の名前を ポスターの 式に そろえたいときは data-object で 上書き(ジェリードの「写真」→「いちご」など。まだ 決めていない)
      if (frame.dataset.object) card.object = frame.dataset.object;
      frame.src = "/card?embed=1&data=" + encodeURIComponent(JSON.stringify(card));
    })
    .catch(() => { frame.closest(".flyer-card")?.classList.add("flyer-card--missing"); });
}
