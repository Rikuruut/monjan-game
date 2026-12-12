// node generator/tools/pack_impact.cjs
// 生成済みの原画だけを読み、展示用テクスチャを事前に書き出す。APIは使わない。
// EdgeのCanvasに原画を埋め込む。サーバー不要。元の素材AとPNGは上書きしない。
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const generator = path.resolve(__dirname, '..');
const folder = path.join(generator, 'outputs/attack-impact-expand-all');
const dest = path.resolve(generator, '../battle/public/assets/fx/impact-a');
const original = { slash: 'fire', punch: 'thunder', dive: 'water' };
const styles = ['bite', 'thrust', 'sweep', 'headbutt', 'tackle', ...Object.keys(original)];
const palette = JSON.parse(execFileSync(path.join(generator, '.venv/Scripts/python.exe'), [
  '-c', 'from tools.make_attack_style_fx import TYPE_COLORS,tint_lut; import json; print(json.dumps({k:tint_lut(k) for k in TYPE_COLORS}))',
], {cwd: generator, encoding:'utf8'}));
const browser = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const fields = Object.keys(palette).filter(k => !Object.values(original).includes(k)).map(k => k+'-field');
const requested = process.argv.slice(2);
const items = requested.length ? requested : [...styles,...fields];
if (!items.every(k => styles.includes(k) || fields.includes(k))) throw Error('原画の名前を確認してください');

// グレーの強さから、従来の型と同じ色表を引く。黒に近いほど透明にする。
// 素材Aの色替えでは、元の色の薄い縁を白い芯と区別する。
function encode(palette, field) {
  const image = document.querySelector('img');
  if (image.naturalWidth !== 1024 || image.naturalHeight !== 1024) throw Error('1024px');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = field ? 768 : 1024;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const src = new Uint8ClampedArray(data.data);
  const result = {};
  for (const [theme, lut] of Object.entries(palette)) {
    for (let i = 0; i < src.length; i += 4) {
      const r = src[i], g = src[i+1], b = src[i+2], peak = Math.max(r,g,b);
      if (peak < 12) { data.data[i+3] = 0; continue; }
      const value = Math.round((peak + Math.min(r,g,b)) / 2);
      const rgb = field ? [r*255/peak,g*255/peak,b*255/peak] : lut[value];
      data.data.set(rgb, i);
      // 枠の端に光が届いた背景は外側4%だけを薄くして四角い切れ目をなくす。
      const x = (i / 4) % canvas.width, y = Math.floor(i / 4 / canvas.width);
      const edge = Math.min(x, y, canvas.width - x - 1, canvas.height - y - 1);
      const alpha = field ? peak * Math.min(1, edge / 30) : Math.min(255, peak * 1.55);
      data.data[i+3] = src[i+3] * alpha / 255;
    }
    ctx.putImageData(data,0,0);
    result[theme] = canvas.toDataURL('image/webp', .86).split(',')[1];
  }
  document.body.textContent = JSON.stringify(result);
}

for (const key of items) {
  const field = fields.includes(key);
  const source = original[key] ? path.join(dest,original[key]+'-1.webp') : path.join(folder,key+'.png');
  const type = original[key] ? 'webp' : 'png';
  const colors = field ? {field:null} : Object.fromEntries(Object.entries(palette).filter(([k])=>k!==original[key]));
  const temp = path.join(folder,'pack-'+key+'.html');
  fs.writeFileSync(temp,'<!doctype html><body><img src="data:image/'+type+';base64,'+fs.readFileSync(source).toString('base64')+
    '"><script>window.onload=()=>('+encode.toString()+')('+JSON.stringify(colors)+','+field+')</script>');
  const html = execFileSync(browser, ['--headless','--disable-background-networking','--no-first-run',
    '--disable-extensions','--user-data-dir='+path.join(folder,'pack-profile'),'--dump-dom',pathToFileURL(temp).href],
    {windowsHide:true,encoding:'utf8',maxBuffer:24000000,timeout:60000,stdio:['ignore','pipe','ignore']});
  const json = html.match(/<body>(\{[^<]+\})<\/body>/);
  if (!json) throw Error('書き出し失敗 '+key);
  const output = JSON.parse(json[1]);
  for (const theme of Object.keys(colors)) {
    const bytes = Buffer.from(output[theme],'base64');
    if (bytes.toString('ascii',8,12)!=='WEBP') throw Error('WebP形式ではありません');
    fs.writeFileSync(path.join(dest, (field ? key : key+'-'+theme)+'.webp'),bytes);
  }
  console.log(key,Object.keys(colors).length);
}
