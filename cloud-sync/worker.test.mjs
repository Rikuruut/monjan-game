import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from './worker.mjs';

test('B supplies covers and a replaceable allowlist, A reads, art stays separate',async()=>{
  const bucket=new Map();
  const env={KEY_A:'a'.repeat(40),KEY_B:'b'.repeat(40),DB:{},ART:{
    async put(k,v){bucket.set(k,v)},
    async get(k){return bucket.has(k)?{body:bucket.get(k),json:()=>JSON.parse(bucket.get(k))}:null}
  }};
  function call(role,path,data){
    const binary=data instanceof Buffer;
    const body=binary?data:JSON.stringify(data);
    return worker.fetch(new Request('https://test.invalid/v1/'+path,{
      method:binary?'PUT':body?'POST':'GET',body,headers:{
        Authorization:'Bearer '+env['KEY_'+role],'Content-Length':String(body?Buffer.byteLength(body):0)
      }}),env);
  }
  const raw=Buffer.from('RIFF0000WEBPtest');
  const hash=createHash('sha256').update(raw).digest('hex');
  const card={target:'20261221_120000',card:hash,no:1,name:'見本',element:'水'};
  assert.equal((await call('X','gallery')).status,401);
  assert.equal((await call('A','gallery',[card])).status,403);
  assert.equal((await call('B','gallery',[{...card,photo:'private'}])).status,400);
  assert.equal((await call('B','gallery',[card,card])).status,400);
  assert.equal((await call('B','art/'+hash,raw)).status,200);
  assert.equal((await call('A','covers/'+hash)).status,404);
  assert.equal((await call('A','covers/'+hash,raw)).status,403);
  assert.equal((await call('B','covers/'+hash,raw)).status,200);
  assert.deepEqual(Buffer.from(await (await call('A','covers/'+hash)).arrayBuffer()),raw);
  assert.equal((await call('B','gallery',[card])).status,200);
  assert.deepEqual((await (await call('A','gallery')).json()).cards,[card]);
  assert.equal((await call('B','gallery',[])).status,200);
  assert.deepEqual((await (await call('A','gallery')).json()).cards,[]);
});
