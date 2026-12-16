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
for(const size of ['','?size=a1']){
await p.goto('http://localhost/static/flyer/poster-encounter.html'+size);
await p.waitForSelector('html.ready');
for(let frame of p.frames().slice(1))await frame.waitForSelector('#card[data-ready="1"]');
if(!size)await p.locator('main').screenshot({path:__dirname+'/preview.png'});
else {const pdf=await p.pdf({path:__dirname+'/monjan-A1.pdf',preferCSSPageSize:true,printBackground:true}); console.log(pdf.toString('latin1').match(/MediaBox.{0,35}/g))}
}await b.close()
})().catch(e=>{console.error(e);process.exit(1)})


