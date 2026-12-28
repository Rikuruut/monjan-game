// 体験版の たまご3つ。中身は 展示版で 前もって作った作品(名前・タイプ・⚔♡・必殺技・カードの No. は もとの記録のまま。説明は 漢字を ふやした)。
// えらぶ画面には animal・object・写真だけを出す。名前・タイプ・絵は 誕生まで 出さない(design/portfolio-demo.md の 柱1)
window.MONJAN_EGGS = [
  {
    id: "paosteam", no: 61,
    animal: "ゾウ", animalImage: "/static/phone/animals/elephant.webp",
    object: "やかん", objectImage: "assets/objects/kettle.webp",
    name: "パオスチーム", element: "水",
    image: "assets/monsters/paosteam.webp",
    description: "鼻からザバーッと水を注ぎ、相手を水浸しにする。水の一撃は大迫力！",
    attack: 2, hp: 5, specialMove: "スパウト・アクア", attackStyle: "sweep",
  },
  {
    id: "falcomb", no: 102,
    animal: "タカ", animalImage: "/static/phone/animals/hawk.webp",
    object: "くし", objectImage: "assets/objects/comb.webp",
    name: "ファルコーム", element: "風",
    image: "assets/monsters/falcomb.webp",
    description: "背中のくし歯で風を起こし、相手の毛をとかす。ひとたび当たれば、もう逃げられない！",
    attack: 1, hp: 5, specialMove: "ピン・ゲイル", attackStyle: "dive",
  },
  {
    id: "kuwagascissor", no: 104,
    animal: "クワガタ", animalImage: "/static/phone/animals/stag_beetle.webp",
    object: "はさみ", objectImage: "assets/objects/scissors.webp",
    name: "クワガシザー", element: "草",
    image: "assets/monsters/kuwagascissor.webp",
    description: "シャキンと大あごを閉じ、相手の固い守りを一気に切り崩す。ひと振りで勝負を決める！",
    attack: 2, hp: 4, specialMove: "スラッシュ・ブルーム", attackStyle: "bite",
  },
];
