import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createVpsSyncHandler,boundedSyncStore,SYNC_LIMITS} from '../src/sync-handler.mjs';
import {createRelayStore} from '../src/relay-store.mjs';

const payload=ct=>({v:1,zip:'none',iv:'abcdefghijklmnop',ct});
async function fixture(t,limits={}){
  const dir=await mkdtemp(join(tmpdir(),'jugest-sync-limits-')),dbPath=join(dir,'relay.sqlite');let clock=Date.now();
  const server=http.createServer(createVpsSyncHandler({dbPath,now:()=>clock,limits:{...SYNC_LIMITS,...limits}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true})});
  const call=async(body,ip='192.0.2.1')=>{const r=await fetch(`http://127.0.0.1:${server.address().port}/api/sync`,{method:'POST',headers:{'content-type':'application/json','x-real-ip':ip},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}};
  return {call,store:createRelayStore('juggler-device-sync-v1',{dbPath}),advance:ms=>{clock+=ms}};
}

test('history stays bounded while the newest data and conflict protection survive',async t=>{
  const f=await fixture(t),{body:auth}=await f.call({action:'create'});
  for(let revision=0;revision<12;revision++)assert.equal((await f.call({...auth,action:'push',baseRevision:revision,payload:payload('A'.repeat(revision+1))})).body.revision,revision+1);
  assert.equal((await f.store.list({prefix:'sync-commit/'})).blobs.length,SYNC_LIMITS.keptRevisions);
  const pulled=await f.call({...auth,action:'pull'});
  assert.equal(pulled.body.revision,12);assert.equal(pulled.body.payload.ct,'A'.repeat(12));
  assert.equal((await f.call({...auth,action:'push',baseRevision:3,payload:payload('OLD')})).status,409);
  // A writer that was authenticated long ago cannot reclaim a pruned revision.
  const head=await f.store.get(`sync/${auth.syncId}`,{type:'json'});
  assert.deepEqual(await boundedSyncStore(f.store).setJSON(`sync-commit/${auth.syncId}/000000000002`,{...head,revision:2},{onlyIfNew:true}),{modified:false});
});
test('share creation is limited per address and in total, and used shares are never dropped',async t=>{
  const f=await fixture(t,{shares:3,createsPerHour:2});
  const used=(await f.call({action:'create'})).body;await f.call({...used,action:'push',baseRevision:0,payload:payload('KEEP')});
  assert.equal((await f.call({action:'create'})).status,200);
  assert.equal((await f.call({action:'create'})).status,429);
  assert.equal((await f.call({action:'create'},'192.0.2.2')).status,200);
  assert.equal((await f.call({action:'create'},'192.0.2.2')).status,503);
  f.advance(SYNC_LIMITS.unusedShareMs+60000);
  assert.equal((await f.call({action:'create'})).status,200);
  assert.equal((await f.call({...used,action:'pull'})).body.payload.ct,'KEEP');
});
test('abandoned uploads are bounded and expire',async t=>{
  const f=await fixture(t,{uploads:2}),{body:auth}=await f.call({action:'create'});
  const start=()=>f.call({...auth,action:'pushStart',baseRevision:0,totalChunks:1,totalBytes:10});
  assert.equal((await start()).status,200);assert.equal((await start()).status,200);assert.equal((await start()).status,429);
  f.advance(3600000);assert.equal((await start()).status,200);
  assert.equal((await f.store.list({prefix:'sync-upload/'})).blobs.length,1);
});
