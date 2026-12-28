// 録音の効果音と、じゃんけんの声。画面ごとに 1つの まとめ(assets/sound/○○.bin。demo/build.py の sound_pack が作る)から 取り出す。
// 音のファイルを そのまま置かないのは、効果音ラボが「できる範囲で 音のファイルを隠す」ことを 求めていて、
// 合体中の曲(ElevenLabs)は 音だけのファイルとして 出すことが 禁止されているため。
// どの まとめかは <script data-pack="site | phone | battle">。読めないときは 展示版と同じく、仮の音・合成音で鳴る
(() => {
  const { src, dataset: { pack } } = document.currentScript;
  const MARKS = {/*@packs*/};   // 中身の印(直したあとに 前の まとめを 使いつづけないように。demo/build.py が入れる)
  const files = new Map();
  let opening = null;

  async function open() {
    const response = await fetch(new URL(`assets/sound/${pack}.bin?v=${MARKS[pack]}`, src), { priority: "low", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    for (let i = 0; i < bytes.length; i++) bytes[i] ^= (i * 31 + 165) & 255;
    let at = 4 + new DataView(bytes.buffer).getUint32(0, true);
    for (const [name, size] of JSON.parse(new TextDecoder().decode(bytes.subarray(4, at)))) files.set(name, bytes.slice(at, at += size));
  }
  const load = () => opening ??= open().catch((error) => console.warn("[モンじゃん！] 録音の音を読みこめませんでした(仮の音で鳴らします)", error));

  window.monjanSounds = {
    /** 入っている音の名前(読めなければ 空) */
    names: () => load().then(() => [...files.keys()].filter((name) => name !== "voice")),
    /** この画面で使う音か(まとめに ない音は 使わない。まとめが 読めなかったときは、仮の音を 用意するので true) */
    needs: (name) => load().then(() => !files.size || files.has(name)),
    /** もう 取り出せるか(合体中の曲。まだなら いつもの曲のまま) */
    has: (name) => files.has(name),
    /** fetch と同じ形で 1つ取り出す(バトル) */
    fetch: (name) => load().then(() => {
      if (!files.has(name)) throw new Error(`まとめに ありません: ${name}`);
      return new Response(files.get(name));
    }),
    /** Howler に渡す形で 1つ取り出す(合体・スマホ)。ないときは 空の音を渡し、sound.js が 仮の音に かえる */
    howl(name) {
      const format = name.split(".").pop();
      const src = files.has(name) ? URL.createObjectURL(new Blob([files.get(name)])) : `data:audio/${format};base64,`;
      return { src: [src], format: [format] };
    },
  };
})();
