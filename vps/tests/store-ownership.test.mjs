import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createWebServer} from '../src/web-server.mjs';
import {openDatabase} from '../src/db.mjs';
import {buildStoreFeatureRows} from '../src/research/feature-builder.mjs';
import {normalizePiaJugglerRow} from '../src/collectors/pia-public.mjs';

const fixtureSource=await readFile(new URL('./relay-canonical-ingest.test.mjs',import.meta.url),'utf8');
const table=fixtureSource.match(/const tableText=`([\s\S]*?)`;/)[1];
function yesterday(){const d=new Date(Date.now()+9*3600e3);d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)}

async function fixture(t){
  const root=await mkdtemp(path.join(tmpdir(),'jugest-owner-'));
  await writeFile(path.join(root,'index.html'),'<!doctype html>');
  await writeFile(path.join(root,'AGENTS.md'),'internal');
  const canonicalDbPath=path.join(root,'jugest.sqlite');
  let barriers=0;
  const server=createWebServer({rootDir:root,relayDbPath:path.join(root,'relay.sqlite'),canonicalDbPath,rawRoot:path.join(root,'raw'),enterCollectorBarrier:async()=>{barriers++;return {ok:true}}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections?.();await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true})});
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=async body=>{const r=await fetch(`${base}/api/relay`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,json:await r.json()}};
  const collector=async sourceStoreId=>{
    const c=(await call({action:'createIosCollector'})).json;
    await call({action:'iosCollectorConfigure',channelId:c.channelId,receiverToken:c.receiverToken,stores:[{shop:'通常店',slug:'%E9%80%9A%E5%B8%B8%E5%BA%97',startDate:yesterday(),sourceStoreId}]});
    return c;
  };
  const text=games=>{const [y,m,d]=yesterday().split('-');return `${y}/${+m}/${+d}\n通常店\n${table.replace('2,727',games)}`};
  const read=()=>{const db=openDatabase(canonicalDbPath);try{return {owner:JSON.parse(db.prepare('SELECT source_metadata_json m FROM stores').get().m).collectorChannelId,games:JSON.parse(db.prepare('SELECT payload_json p FROM machine_day_data ORDER BY machine_key').get().p).games}}finally{db.close()}};
  return {base,call,collector,text,read,barriers:()=>barriers};
}

for(const id of [undefined,'pia:35'])test(`another channel cannot take over a store (${id??'URL-derived id'})`,async t=>{
  const f=await fixture(t),owner=await f.collector(id);
  const job=(await f.call({action:'iosCollectorNextV2',collectorKey:owner.collectorKey})).json;
  const saved=await f.call({action:'iosCollectorPushV2',collectorKey:owner.collectorKey,jobToken:job.jobToken,text:f.text('2,727'),fetchUrl:job.url});
  assert.equal(saved.json.state,'SAVED');
  const before=f.read();assert.equal(before.owner,owner.channelId);

  const v2=await f.collector(id),v2Job=(await f.call({action:'iosCollectorNextV2',collectorKey:v2.collectorKey})).json;
  const denied=await f.call({action:'iosCollectorPushV2',collectorKey:v2.collectorKey,jobToken:v2Job.jobToken,text:f.text('9,999'),fetchUrl:v2Job.url});
  assert.equal(denied.status,409);assert.equal(denied.json.code,'store_owner_conflict');

  const v3=await f.collector(id),batch=(await f.call({action:'iosCollectorNextBatchV3',collectorKey:v3.collectorKey})).json;
  const pushed=await f.call({action:'iosCollectorPushBatchV3',collectorKey:v3.collectorKey,batchId:batch.batchId,results:batch.jobs.slice(0,1).map(j=>({jobToken:j.jobToken,text:f.text('9,999'),fetchUrl:j.url}))});
  assert.equal(pushed.json.saved,0);assert.equal(pushed.json.results[0].code,'store_owner_conflict');

  const fill=await fetch(`${f.base}/api/vps/backfill`,{method:'POST',headers:{authorization:`Bearer ${v2.receiverToken}`,'x-jugest-channel-id':v2.channelId},body:JSON.stringify({days:[{date:'2026-01-05',shop:'通常店',machines:[{tableNo:'1',machine:'my',games:1}]}]})});
  assert.equal((await fill.json()).results[0].code,'store_owner_conflict');
  assert.deepEqual(f.read(),before);
});

test('only an authenticated push may pause research',async t=>{
  const f=await fixture(t),c=await f.collector();
  for(const collectorKey of [undefined,'invalid',`${c.channelId}.${'x'.repeat(43)}`]){
    assert.equal((await f.call({action:'iosCollectorPushV2',collectorKey,jobToken:'x',text:'x'})).status,401);
  }
  assert.equal(f.barriers(),0);
  await f.call({action:'iosCollectorPushV2',collectorKey:c.collectorKey,jobToken:'x',text:'x'});
  assert.equal(f.barriers(),1);
});

test('internal documents are not served',async t=>{
  const f=await fixture(t);
  assert.equal((await fetch(`${f.base}/AGENTS.md`)).status,404);
});

test('missing observations stay missing instead of becoming zero',()=>{
  const machine=diff=>({tableNo:'1',sourceMachineName:'x',games:3000,bb:1,rb:1,diff});
  const rows=buildStoreFeatureRows({storeId:'s',featureVersion:'v',asOfDate:'2026-01-02',days:[{date:'2026-01-01',machines:[machine(500)]},{date:'2026-01-02',machines:[machine(null)]}]});
  assert.equal(rows.find(r=>r.windowDays===3&&r.dimensionKey==='table_no').metrics.positiveDiffRate,1);
  assert.equal(normalizePiaJugglerRow({name:'マイジャグラーV',machine_no:1,out:null,special_out:null,special_1:null,special_2d:null,difference:null}),null);
});

test('device backfill recognises stores configured through Collector v3',async t=>{
  const f=await fixture(t),c=await f.collector();
  const r=await fetch(`${f.base}/api/vps/backfill`,{method:'POST',headers:{authorization:`Bearer ${c.receiverToken}`,'x-jugest-channel-id':c.channelId},body:JSON.stringify({days:[{date:'2026-01-05',shop:'通常店',machines:[{tableNo:'1',machine:'my',games:1}]}]})});
  assert.equal((await r.json()).inserted,1);
});
