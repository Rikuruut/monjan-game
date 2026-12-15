const root = '../../generator/static/themes/fusion/';
const stages = [['誕生',9],['目覚め',10],['属性解放',11],['成長',12],['完全覚醒',14]];
const variants = {
  fire: ['flames.png','awakened.png'],
  water: ['water/current.png','water/awakened.png'],
  ...Object.fromEntries(Object.keys(elementEffects).map(type=>[type,[type+'/growth.png',type+'/awakened.png']]))
};
function setArt(scene,i,type){
  const [current,awakened]=variants[type];
  const egg=i<2 ? root+'eggs/base.webp' : i===4 ? awakened : root+'eggs/'+type+'.webp';
  const fx=[null,'stardust-v2.png',null,current,root+'aura/'+type+'.webp'][i];
  scene.replaceChildren();
  scene.className='scene s'+(i+1)+(i>=2?' '+type:'');
  scene.dataset.stage=i+1;
  for(const src of [fx,egg].filter(Boolean)){
    const img=new Image();
    img.src=src; img.alt=''; img.className=src===egg?'egg':'aura';
    scene.append(img);
  }
  eggMotion.prepare(scene);
}
