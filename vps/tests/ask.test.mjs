import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {accessFixture} from './helpers/access-fixture.mjs';
import {askReader} from '../src/ask.mjs';

async function reader(t,answer){
  const dir=mkdtempSync(path.join(tmpdir(),'ask-')),file=path.join(dir,'ask.sock'),seen=[],before=process.env.JUGEST_ASK_SOCKET;
  const server=createServer(async(req,res)=>{const chunks=[];for await(const c of req)chunks.push(c);seen.push([req.method,req.url,JSON.parse(Buffer.concat(chunks))]);answer(res)});
  process.env.JUGEST_ASK_SOCKET=file;await new Promise(r=>server.listen(file,r));
  t.after(()=>{if(before===undefined)delete process.env.JUGEST_ASK_SOCKET;else process.env.JUGEST_ASK_SOCKET=before;server.closeAllConnections();server.close();rmSync(dir,{recursive:true,force:true})});
  return {seen,file};
}
const reply=(status,o)=>res=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(o))};

test('only the administrator can ask, and the answer comes back unchanged',async t=>{
  const r=await reader(t,reply(200,{columns:['a'],rows:[[1]],truncated:false}));
  const f=await accessFixture(t),invite=f.store.issueInvite({createdBy:f.admin.id}),session=f.store.redeemInvite(invite.code),body={sql:'select 1 as a'};
  const ok=await f.request('/api/vps/ask',{body});assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'no-store');
  assert.deepEqual(await ok.json(),{ok:true,columns:['a'],rows:[[1]],truncated:false});assert.deepEqual(r.seen,[['POST','/query',body]]);
  assert.equal((await f.request('/api/vps/ask',{body,cookie:''})).status,401);
  assert.equal((await f.request('/api/vps/ask',{body,cookie:'__Host-jugest_pia='+session.token})).status,403);
  assert.equal((await fetch(f.base+'/api/vps/ask',{method:'POST',headers:{...f.owner,'content-type':'application/json'},body:JSON.stringify(body)})).status,403);
  assert.equal((await fetch(f.base+'/api/vps/ask',{method:'POST',headers:{cookie:f.cookie,'content-type':'text/plain'},body:JSON.stringify(body)})).status,403);
  assert.equal((await f.request('/api/vps/ask')).status,405);
  assert.equal((await f.request('/api/vps/ask',{body:{sql:'x'.repeat(70000)}})).status,413);
  assert.equal((await f.request('/api/vps/ask',{body:[1]})).status,400);
  assert.equal(r.seen.length,1);
});

test('no reader, a refused question and a broken or oversized answer are all failures, never an empty success',async t=>{
  let next=reply(429,{error:'x'});const {file}=await reader(t,res=>next(res)),f=await accessFixture(t);
  process.env.JUGEST_ASK_SOCKET=file+'.none';assert.equal((await f.request('/api/vps/ask',{body:{sql:'x'}})).status,503);process.env.JUGEST_ASK_SOCKET=file;
  assert.equal((await f.request('/api/vps/ask',{body:{sql:'x'}})).status,429);
  next=reply(400,{error:'x'});assert.equal((await f.request('/api/vps/ask',{body:{sql:'x'}})).status,400);
  next=res=>res.end('{');assert.equal((await f.request('/api/vps/ask',{body:{sql:'x'}})).status,503);
  next=reply(200,{rows:['x'.repeat(300000)]});assert.equal((await f.request('/api/vps/ask',{body:{sql:'x'}})).status,503);
  next=()=>{};assert.equal(await askReader({sql:'x'},{timeout:200}),null);
});
