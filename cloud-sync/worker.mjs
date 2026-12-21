// 2台分の同期専用。公開ギャラリーとは別の非公開バケットを使う。
const fields = new Map([
  ["monsters", ["target","at","no","name","animal","object","element","attack","hp","image"]],
  ["plays", ["at","mode","result","test","seconds","no","name"]],
  ["prints", ["at","attempt","status","hand","no","name"]],
  ["costs", ["at","kind","usd"]]
]);
const idPattern = /^[a-f0-9]{64}$/;
const limit = 8 * 1024 * 1024;
const headers = {"Cache-Control":"no-store"};
const reply = (status, data={}) => Response.json(data,{status,headers});
function valid(row) {
  if (!row || !fields.has(row.kind) || !idPattern.test(row.item) || !row.body) return false;
  const b = row.body;
  const keys = fields.get(row.kind);
  if (Object.keys(b).length !== keys.length || !keys.every(k=>Object.hasOwn(b,k))) return false;
  if (typeof b.at !== "string" || !/^\d{4}-\d\d-\d\d( \d\d:\d\d:\d\d)?$/.test(b.at)) return false;
  for (const [key, value] of Object.entries(b)) {
    if (value===null && ["no","hand","name"].includes(key)) continue;
    if (["no","hand","test","attack","hp","seconds","attempt","usd"].includes(key)) {
      if (!Number.isFinite(value) || value<0) return false;
    } else if (typeof value!=="string" || value.length>300) return false;
  }
  return row.kind!=="monsters" || (idPattern.test(b.image) && /^\d{8}_\d{6}(_\d+)?$/.test(b.target));
}
async function handle(req,env) {
  const auth=req.headers.get("Authorization");
  const device=["A","B"].find(d=>env["KEY_"+d]?.length>=32 && auth==="Bearer "+env["KEY_"+d]);
  if (!device) return reply(401);
  const url=new URL(req.url);
  const path=url.pathname;
  const peer=device==="A"?"B":"A";
  if (path==="/v1/status" && req.method==="GET") return reply(200,{device,ready:!!env.ART && !!env.DB,gallery:1});
  if (!env.ART || !env.DB) return reply(503);
  // B の明示的な掲載許可リスト。非公開の原画とは別のキー空間を使う。
  if (path==="/v1/gallery") {
    const key="gallery/B/index.json";
    if (req.method==="GET") {
      const obj=await env.ART.get(key);
      return reply(200,{cards:obj ? await obj.json() : []});
    }
    if (device!=="B" || req.method!=="POST") return reply(403);
    const size=Number(req.headers.get("Content-Length"));
    if (!size || size>1024*1024) return reply(413);
    const cards=await req.json().catch(()=>null);
    if (!Array.isArray(cards) || cards.length>3000 || !cards.every(c=>
        c && Object.keys(c).sort().join(",")==="card,element,name,no,target" &&
        typeof c.target==="string" && /^\d{8}_\d{6}(_\d{1,12})?$/.test(c.target) &&
        typeof c.card==="string" && idPattern.test(c.card) &&
        Number.isSafeInteger(c.no) && c.no>0 && c.no<=99999999 &&
        typeof c.name==="string" && c.name.length<=100 &&
        typeof c.element==="string" && c.element.length<=40) ||
        new Set(cards.map(c=>c.target)).size!==cards.length) return reply(400);
    await env.ART.put(key,JSON.stringify(cards));
    return reply(200,{ok:true});
  }
  const image=path.match(/^\/v1\/(art|covers)\/([a-f0-9]{64})$/);
  const cover=image && image[1]==="covers";
  if (cover && !((device==="A" && req.method==="GET") || (device==="B" && req.method==="PUT"))) return reply(403);
  if (image && req.method==="GET") {
    const obj=await env.ART.get((cover?"gallery/B/":peer+"/")+image[2]);
    return obj ? new Response(obj.body,{headers:{...headers,"Content-Type":"image/webp"}}) : reply(404);
  }
  if (image && req.method==="PUT") {
    const size=Number(req.headers.get("Content-Length"));
    if (size<12 || size>limit) return reply(413);
    const data=await req.arrayBuffer();
    const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",data));
    const hash=Array.from(digest,n=>n.toString(16).padStart(2,"0")).join("");
    if (hash!==image[2] || new DataView(data).getUint32(8)!==0x57454250) return reply(400);
    await env.ART.put((cover?"gallery/B/":device+"/")+hash,data);
    return reply(200,{ok:true});
  }
  if (path==="/v1/items" && req.method==="POST") {
    if (!(Number(req.headers.get("Content-Length"))<=150000)) return reply(413);
    const rows=await req.json().catch(()=>null);
    if (!Array.isArray(rows) || !rows.length || rows.length>30 || !rows.every(valid)) return reply(400);
    // 内容が同じ再送では連番を進めない。変更時だけ新しい連番に差し替える。
    await env.DB.batch(rows.map(r=>{
      const body=JSON.stringify(r.body);
      return env.DB.prepare(
        "INSERT OR REPLACE INTO items(device,kind,item,body) SELECT ?,?,?,? WHERE NOT EXISTS "+
        "(SELECT 1 FROM items WHERE device=? AND kind=? AND item=? AND body=?)"
      ).bind(device,r.kind,r.item,body,device,r.kind,r.item,body);
    }));
    return reply(200,{ok:true});
  }
  if (path==="/v1/items" && req.method==="GET") {
    const after=Number(url.searchParams.get("after")||0);
    if (!Number.isSafeInteger(after) || after<0) return reply(400);
    const {results}=await env.DB.prepare(
      "SELECT seq,kind,item,body FROM items WHERE device=? AND seq>? ORDER BY seq LIMIT 100"
    ).bind(peer,after).all();
    return reply(200,{device:peer,rows:results.map(r=>({...r,body:JSON.parse(r.body)}))});
  }
  return reply(404);
}
export default {async fetch(req,env) {
  try {return await handle(req,env);} catch {return reply(503);}
}};
