const {chromium}=require('playwright-core'),qr=require('qrcode');
(async()=>{
await qr.toFile('qr.svg','https://monjan-publish.pages.dev/');
const b=await chromium.launch({channel:'msedge'}),p=await b.newPage({viewport:{width:1200,height:560}});
for(const k of ['','a','b','c']){
await p.goto(require('url').pathToFileURL(process.cwd()+'/index.html').href+(k?'#'+k:''));
await p.reload();await p.evaluate(()=>document.fonts.ready);
if(!k)await p.screenshot({path:'compare.png'});
else await p.pdf({path:k+'.pdf',preferCSSPageSize:true,printBackground:true})
}await b.close()
})()
