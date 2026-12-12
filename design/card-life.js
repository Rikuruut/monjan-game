'use strict';
const el = id => document.getElementById(id);
const assets = '../battle/public/';
const monsters = [
  ['ブロロオン','ライオン × くるま','boss_lion_car','fire',3],
  ['アンブレルカ','イルカ × かさ','boss_dolphin_umbrella','water',3],
  ['スパイダイク','クモ × まつぼっくり','round1/round1_spider_pinecone','nature',1],
  ['ビーセルガ','ハチ × 電池','round1/round1_bee_battery','thunder',2],
  ['ドライオン','ライオン × ドライヤー','cpu_lion_dryer','light',1],
  ['ガルルモフガ','オオカミ × 人形','boss_wolf_doll','dark',3],
  ['トリクライド','トリケラトプス × 自転車','round1/round1_triceratops_bicycle','earth',3],
  ['ジョキザウルス','ティラノ × はさみ','boss_trex_scissors','neutral',3]
];
const elements = {
  fire:['火','#ff9040'],water:['水','#68daff'],nature:['草','#a1ef66'],
  thunder:['雷','#ffef46'],light:['光','#fff2a3'],dark:['闇','#cb99ff'],
  wind:['風','#70ffcf'],earth:['土','#e9ae75'],neutral:['無','#efdbff']
};
const actions = ['待機','自分のターン','攻撃','被弾','ピンチ','必殺技'];
const board = el('board');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused = reduced;
let element = 'fire';
let action = 0;
let time = 0;
let solo = -1;
const samples = ['控えめ','標準','派手'].map((label,level) => {
  const button = document.createElement('button');
  button.className = 'sample';
  button.setAttribute('aria-label',label + 'を拡大・縮小');
  button.innerHTML = `
    <img class="field" alt="">
    <span class="card">
      <span class="rim"></span>
      <span class="name"><b></b><small></small><em></em></span>
      <span class="art"><img alt=""><span class="foil"></span></span>
      <span class="stats"><b>HP</b><span class="meter"><i></i></span><span class="number"></span><span class="power"></span></span>
    </span>
    <canvas width="800" height="800"></canvas><strong>${label}</strong>`;
  board.append(button);
  button.onclick = () => focusCard(solo === level ? -1 : level);
  const find = selector => button.querySelector(selector);
  return {button,find,level,card:find('.card'),field:find('.field'),rim:find('.rim'),foil:find('.foil'),
    ctx:find('canvas').getContext('2d'), strength:[.23,.52,.92][level], count:[12,28,54][level]};
});

function focusCard(index) {
  solo = index;
  board.classList.toggle('solo',solo >= 0);
  samples.forEach(s => s.button.hidden = solo >= 0 && s.level !== solo);
  el('all').hidden = solo < 0;
  el('tip').textContent = solo < 0 ? 'カードを押すと拡大' : '← → で強さを切り替え';
  draw();
}
el('all').onclick = () => focusCard(-1);
window.addEventListener('keydown',event => {
  if (event.target.tagName === 'SELECT') return;
  if (event.key === 'Escape') focusCard(-1);
  if (solo >= 0 && event.key === 'ArrowRight') focusCard((solo + 1) % 3);
  if (solo >= 0 && event.key === 'ArrowLeft') focusCard((solo + 2) % 3);
});
function selectElement(key) {
  element = key;
  const [name,color] = elements[key];
  board.style.setProperty('--tint',color);
  for (const button of el('elements').children) button.setAttribute('aria-pressed',button.value === key);
  for (const s of samples) {
    s.find('em').textContent = name + 'タイプ';
    s.field.src = assets + 'assets/fx/impact-a/' + key + '-field.webp';
  }
  draw();
}
for (const [key,[name,color]] of Object.entries(elements)) {
  const button = document.createElement('button');
  button.value = key;
  button.innerHTML = `<i style="--dot:${color}"></i>${name}`;
  button.onclick = () => selectElement(key);
  el('elements').append(button);
}
monsters.forEach(([name],i) => el('monster').add(new Option(name,String(i))));
function selectMonster() {
  const [name,source,file,key,power] = monsters[el('monster').selectedIndex];
  for (const s of samples) {
    s.find('.name b').textContent = name;
    s.find('.name small').textContent = source;
    s.find('.art img').src = assets + 'monsters/' + file + '.png';
    s.find('.power').innerHTML = '<small>こうげき</small>' +
      `<img src="${assets}assets/monjan_attack_crossed_swords.png" alt="">`.repeat(power);
  }
  selectElement(key);
}
el('monster').onchange = selectMonster;
function selectAction(index) {
  action = index;
  time = paused ? [1,1,1.02,.16,.13,1.2][index] : 0;
  [...el('actions').children].forEach((b,i) => b.setAttribute('aria-pressed',i === index));
  board.classList.toggle('low',action === 4);
  draw();
}
actions.forEach((name,index) => {
  const button = document.createElement('button');
  button.textContent = name;
  button.onclick = () => selectAction(index);
  el('actions').append(button);
});
function updatePause() {
  el('pause').textContent = paused ? '▶ 再生' : '一時停止';
}
el('pause').onclick = () => {
  paused = !paused;
  updatePause();
};

// 同じ軌道の粒を3枚に描く。粒数・明るさ・動きの幅だけ変える。
const tau = Math.PI * 2;
function star(ctx,r) {
  ctx.beginPath();
  for (let j=0;j<8;j++) {
    const a = j * tau / 8;
    const length = j % 2 ? r * .22 : r;
    ctx.lineTo(Math.cos(a)*length,Math.sin(a)*length);
  }
  ctx.closePath();
  ctx.fill();
}
function particle(ctx,index,age) {
  const r = 3 + index % 5;
  switch (element) {
    case 'water':
      ctx.beginPath();
      ctx.arc(0,0,r*1.7,0,tau);
      ctx.stroke();
      ctx.fillStyle = 'white';
      ctx.fillRect(-r,-r,3,3);
      break;
    case 'nature':
      ctx.rotate(age*4+index);
      ctx.beginPath();
      ctx.moveTo(-r*2,0);
      ctx.quadraticCurveTo(0,-r*2,r*2,0);
      ctx.quadraticCurveTo(0,r*2,-r*2,0);
      ctx.fill();
      break;
    case 'thunder':
      ctx.rotate(index);
      ctx.beginPath();
      ctx.moveTo(-16,9);
      ctx.lineTo(-2,-3);
      ctx.lineTo(0,4);
      ctx.lineTo(16,-9);
      ctx.stroke();
      break;
    case 'dark': {
      const smoke = ctx.createRadialGradient(0,0,0,0,0,r*5);
      smoke.addColorStop(0,'#cf9affbd');
      smoke.addColorStop(1,'#8245ef00');
      ctx.fillStyle = smoke;
      ctx.fillRect(-r*5,-r*5,r*10,r*10);
      break;
    }
    case 'earth':
      ctx.rotate(age*2+index);
      ctx.fillRect(-r,-r,2*r,r*1.5);
      ctx.fillStyle = '#fff2ca';
      ctx.fillRect(-r,-r,2*r,2);
      break;
    case 'wind':
      ctx.rotate(index);
      ctx.beginPath();
      ctx.arc(0,75,75,-2,-1.25);
      ctx.stroke();
      break;
    case 'neutral':
      ctx.fillStyle = `hsl(${(index*73+age*180)%360} 100% 78%)`;
      star(ctx,r*2);
      break;
    case 'light':
      star(ctx,r*2.3);
      break;
    default:
      ctx.rotate(.32*Math.sin(index+time*3));
      ctx.beginPath();
      ctx.ellipse(0,0,r*.55,r*1.3,0,0,tau);
      ctx.fill();
  }
}

function drawCard(s) {
  const {ctx,strength,count} = s;
  const t = time % 3.4;
  const attack = action === 2;
  const impact = action === 3;
  const special = action === 5;
  const charge = attack || special;
  const release = special ? 1.55 : 1;
  const pulse = .5 + .5*Math.sin(time*2.6);
  const beat = Math.pow(Math.max(0,Math.sin(time*4.8)),4);
  const tint = action === 4 ? '#ff4054' : special ? '#ffdc48' : elements[element][1];
  const glow = action === 4 ? .3 + beat : charge ? .7 + Math.min(1,t/release) : .55 + pulse*.4;
  const hit = impact ? Math.max(0,1-t/.65) : 0;
  const thrust = attack ? Math.exp(-(((t-release-.09)/.13)**2)) : 0;
  const lift = action === 1 ? 2 + 3*pulse : 0;
  s.card.style.transform = `translate(${strength*(thrust*10-hit*7)}%,${-lift*strength}%) rotate(${hit*strength*10*Math.cos(14*t)}deg)`;
  s.card.style.filter = `brightness(${1+hit*.42+thrust*.22})`;
  s.rim.style.setProperty('--tint',tint);
  s.rim.style.opacity = Math.min(1,strength*glow);
  s.field.style.opacity = strength * (.36 + .32*pulse);
  s.field.style.transform = 'scale(' + (.94 + pulse*.1*strength) + ')';
  s.foil.style.opacity = strength * .87;
  s.foil.style.transform = 'translateX(' + Math.min(110,(time%4.6)*145-110) + '%)';
  const hp = impact && t < 2.6 ? 72 : action === 4 ? 18 : 100;
  if (s.hp !== hp) {
    s.find('.meter i').style.width = hp+'%';
    s.find('.number').textContent = hp+' / 100';
    s.hp = hp;
  }
  ctx.clearRect(0,0,800,800);
  ctx.lineWidth = 2.3;
  ctx.shadowColor = tint;
  ctx.shadowBlur = 8;
  for (let i=0;i<count;i++) {
    const age = (time*(.32+(i%5)*.05)+i*.618)%1;
    const angle = (i*.381966+time*.012)*tau;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const radius = (255+age*80)/Math.max(Math.abs(dx),Math.abs(dy));
    ctx.save();
    ctx.translate(400+dx*radius,400+dy*radius-45*age);
    ctx.globalAlpha = Math.sin(age*Math.PI)*(.58+.42*strength);
    ctx.fillStyle = ctx.strokeStyle = tint;
    particle(ctx,i,age);
    ctx.restore();
  }
  const elapsed = t - (impact ? 0 : release);
  if ((charge || impact) && elapsed < .7) {
    const inward = elapsed < 0;
    const progress = inward ? t/release : elapsed/.7;
    ctx.fillStyle = special ? '#ffe368' : impact ? '#ffcf85' : tint;
    for (let i=0;i<count*2;i++) {
      const a = i*2.4;
      const distance = inward ? 370*(1-progress) : 90+progress*310;
      const r = distance*(.7+(i%7)*.06);
      ctx.save();
      ctx.translate(400+Math.cos(a)*r,400+Math.sin(a)*r);
      ctx.rotate(a);
      ctx.globalAlpha = inward ? progress : 1-progress;
      if (special) star(ctx,10);
      else ctx.fillRect(0,-2,10+(i%5)*4,4);
      ctx.restore();
    }
  }
}
function draw() {
  for (const sample of samples) if (!sample.button.hidden) drawCard(sample);
}
let last = performance.now();
function frame(now) {
  if (now-last >= 30) {
    if (!paused) {
      time += Math.min(.1,(now-last)/1000);
      draw();
    }
    last = now;
  }
  requestAnimationFrame(frame);
}
focusCard(-1);
selectMonster();
selectAction(0);
updatePause();
requestAnimationFrame(frame);
