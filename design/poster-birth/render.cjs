const {chromium}=require('playwright-core'),fs=require('fs'),path=require('path'),qr=require('qrcode');
(async()=>{
const b=await chromium.launch({channel:'msedge'}),p=await b.newPage({viewport:{width:820,height:1150}});
const url='https://monjan-publish.pages.dev/';
await p.route('**/*',async r=>{
let f=new URL(r.request().url()).pathname;
if(f==='/api/publish-status')return r.fulfill({json:{url}});
if(f==='/api/publish-qr.svg')return r.fulfill({contentType:'image/svg+xml',body:await qr.toString(url,{type:'svg',color:{dark:'#142a5e'}})});
if(f==='/card')f='/static/card/card.html';
if(f.startsWith('/battle/'))f='/static'+f;
let file=path.resolve(__dirname,'../../generator'+f);
if(!fs.existsSync(file)){console.log(f);return r.abort()}
return r.fulfill({path:file});
});
await p.emulateMedia({media:'print'});
// Composite the green rays and masked illustration once, keeping type and QR separate.
const bg=await b.newPage({viewport:{width:820,height:1150},deviceScaleFactor:4});
await bg.route('**/*',async r=>{
 const f=new URL(r.request().url()).pathname;
 if(!f.startsWith('/static/'))return r.abort();
 return r.fulfill({path:path.resolve(__dirname,'../../generator'+f)});
});
await bg.emulateMedia({media:'print'});
await bg.goto('http://localhost/static/flyer/poster-birth.html');
await bg.addStyleTag({content:'main.page > :not(.birth-art){display:none!important} .page{background-color:#134a31}'});
await bg.locator('.birth-art').evaluate(img=>img.decode());
const layer=await bg.locator('main').screenshot({type:'png'});
await bg.close();
await p.route('**/green-print.png',r=>r.fulfill({contentType:'image/png',body:layer}));
for(const size of ['A4','A3','A2','A1']){
await p.goto('http://localhost/static/flyer/poster-birth.html?size='+size.toLowerCase());
await p.waitForSelector('html.ready');
await p.addStyleTag({content:'.page.page--poster-c{background:#134a31 url(/green-print.png) center/100% 100% no-repeat}.birth-art,.page--poster-c::before{display:none}html,body{background:#0b2e1f}'});
await p.evaluate(async()=>{const img=new Image();img.src='/green-print.png';await img.decode()});
await p.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())));
if(size==='A4')await p.locator('main').screenshot({path:__dirname+'/preview.png'});
const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true});
const pages=pdf.toString('latin1').match(/MediaBox.{0,35}/g);
console.log(size,pages);
if(pages?.length!==1)throw Error('Check pagination: '+size);
fs.writeFileSync(path.join(__dirname,'monjan-'+size+'.pdf'),pdf);
fs.writeFileSync(path.join(__dirname,'green-'+size+'.pdf'),pdf);
}await b.close()
})().catch(e=>{console.error(e);process.exit(1)})

