import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {createWebServer} from '../src/web-server.mjs';
import {createRelayStore} from '../src/relay-store.mjs';
import {openDatabase} from '../src/db.mjs';
import {migrate} from '../src/schema.mjs';
import {canonicalJson,hashCanonical} from '../src/canonical-json.mjs';

const REPO_ROOT=resolve(fileURLToPath(new URL('../..',import.meta.url)));

const CHANNEL='channel_api_test_123';
const TOKEN='receiver-token-api-test-1234567890';
const VERSION='vps-runtime-v1';
const digest=value=>createHash('sha256').update(String(value)).digest('hex');

async function fixture(){
  const dir=mkdtempSync(join(tmpdir(),'jugest-analytics-api-'));
  const root=join(dir,'web');
  const relayDbPath=join(dir,'relay.sqlite');
  const canonicalDbPath=join(dir,'jugest.sqlite');
  const rawRoot=join(dir,'raw');
  await import('node:fs/promises').then(fs=>fs.mkdir(root,{recursive:true}));
  for(const name of ['index.html','hanahana-judge.js','missing-inference.js','judgement-model.js','core-v510.js'])copyFileSync(join(REPO_ROOT,name),join(root,name));
  const relay=createRelayStore('juggler-relay-v1',{dbPath:relayDbPath,root:'jugest'});
  await relay.setJSON(`channel/${CHANNEL}`,{version:1,createdAt:1,claimedAt:1,revokedAt:0,receiverHash:digest(TOKEN),senderHash:'sender'});

  const db=openDatabase(canonicalDbPath);migrate(db);
  const now='2026-09-11T09:00:00.000Z';
  const seedStore=(id,name,channel)=>db.prepare('INSERT INTO stores(id,name,source_metadata_json,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,name,canonicalJson({collectorChannelId:channel,source:'ana-slo-ios-relay'}),now,now);
  seedStore('store-a','認証店舗',CHANNEL);
  seedStore('store-b','他人店舗','another-channel');
  db.prepare('INSERT INTO stores(id,name,source_metadata_json,created_at,updated_at) VALUES(?,?,?,?,?)').run('pia:35','PIA大船1',canonicalJson({visibility:'public',source:'pia-public-ranking-top',publicStoreId:35}),now,now);
  db.prepare(`INSERT INTO store_days(store_id,business_date,parser_version,source_hash,normalized_payload_hash,quality_status,raw_artifact_path,created_at,updated_at) VALUES(?,?,?,?,?,'valid',?,?,?)`).run('pia:35','2026-09-10','pia-rankingtop-v1','pia-raw','pia-norm',join(rawRoot,'pia.json.gz'),now,now);
  db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)').run('pia:35','2026-09-10','000000',canonicalJson({machine:'my',tableNo:'3090',games:5000,bb:20,rb:18,diff:900}));
  for(const [i,date] of ['2026-09-01','2026-09-02'].entries()){
    db.prepare(`INSERT INTO store_days(store_id,business_date,parser_version,source_hash,normalized_payload_hash,quality_status,raw_artifact_path,created_at,updated_at)
      VALUES(?,?,?,?,?,'valid',?,?,?)`).run('store-a',date,'fixture','raw-secret-'+i,'norm-'+i,join(rawRoot,date+'.html.gz'),now,now);
    db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)').run('store-a',date,'000000',canonicalJson({machine:'my',tableNo:'101',games:5000+i*100,bb:20,rb:18,diff:100}));
  }
  const analysis={shop:'認証店舗',from:'2026-09-01',latest:'2026-09-02',days:2,rowCount:2,machines:[],positive:[],negative:[],patterns:[],machinePatterns:[]};
  db.prepare(`INSERT INTO client_snapshots(store_id,snapshot_type,version,business_date,payload_json,payload_hash,updated_at) VALUES(?,?,?,?,?,?,?)`).run('store-a','store-analysis-default',VERSION,'2026-09-02',canonicalJson(analysis),hashCanonical(analysis),now);
  const status={status:'analyzed',generation:2,completedGeneration:2,businessDate:'2026-09-02'};
  db.prepare(`INSERT INTO client_snapshots(store_id,snapshot_type,version,business_date,payload_json,payload_hash,updated_at) VALUES(?,?,?,?,?,?,?)`).run('store-a','store-latest-status',VERSION,'2026-09-02',canonicalJson(status),hashCanonical(status),now);
  const storeRead={status:'ready',storeId:'store-a',modelFingerprint:'research-model-fp',featureVersion:'store-features-v1',asOfDate:'2026-09-02',targetDate:'2026-09-03',machineCount:1,holdoutScore:1.25,rankings:[{rank:1,machineKey:'101',tableNo:'101',machineName:'my',score:2}]};
  db.prepare(`INSERT INTO client_snapshots(store_id,snapshot_type,version,business_date,payload_json,payload_hash,updated_at) VALUES(?,?,?,?,?,?,?)`).run('store-a','store-read-active','store-read-v1','2026-09-03',canonicalJson(storeRead),hashCanonical(storeRead),now);
  db.prepare(`INSERT INTO analysis_receipts(store_id,target_date,component,version,input_hash,output_hash,created_at) VALUES(?,?,?,?,?,?,?)`).run('store-a','2026-09-02','store-analysis-default',VERSION,'i'.repeat(64),'o'.repeat(64),now);
  db.close();

  const server=createWebServer({rootDir:root,relayDbPath,canonicalDbPath,rawRoot});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const auth={'authorization':`Bearer ${TOKEN}`,'x-jugest-channel-id':CHANNEL};
  return {base,auth,canonicalDbPath,async close(){server.closeAllConnections?.();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})}};
}

test('analytics API rejects missing and invalid receiver credentials',async()=>{
  const f=await fixture();
  try{
    assert.equal((await fetch(`${f.base}/api/vps/stores`)).status,401);
    assert.equal((await fetch(`${f.base}/api/vps/stores`,{headers:{...f.auth,authorization:'Bearer wrong-token'}})).status,401);
  }finally{await f.close()}
});

test('store enumeration includes explicit public native stores while keeping private stores channel-scoped',async()=>{
  const f=await fixture();
  try{
    const response=await fetch(`${f.base}/api/vps/stores`,{headers:f.auth});
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.ok,true);
    assert.deepEqual(body.stores.map(x=>x.id),['pia:35','store-a']);
    assert.equal(body.stores.find(x=>x.id==='store-a').name,'認証店舗');
    const pia=body.stores.find(x=>x.id==='pia:35');
    assert.equal(pia.name,'PIA大船1');
    assert.equal(pia.source,'pia-public-ranking-top');
    assert.equal(pia.visibility,'public');
    const owned=body.stores.find(x=>x.id==='store-a');
    assert.equal(owned.source,'ana-slo-ios-relay');
    assert.equal(owned.visibility,'private');
    assert.doesNotMatch(JSON.stringify(body),/collectorChannelId|receiver-token|raw-secret|rawRoot|artifact/i);
  }finally{await f.close()}
});

test('authorized browser can read compact days, one day, analysis, history, status and active store-read without raw paths',async()=>{
  const f=await fixture();
  try{
    const days=await (await fetch(`${f.base}/api/vps/stores/store-a/days?limit=1`,{headers:f.auth})).json();
    assert.deepEqual(days.days.map(x=>x.date),['2026-09-02']);
    assert.equal(days.days[0].machineCount,1);
    assert.doesNotMatch(JSON.stringify(days),/raw-secret|html\.gz/);

    const day=await (await fetch(`${f.base}/api/vps/stores/store-a/days/2026-09-01`,{headers:f.auth})).json();
    assert.equal(day.day.date,'2026-09-01');
    assert.equal(day.day.machines[0].tableNo,'101');
    assert.doesNotMatch(JSON.stringify(day),/raw-secret|html\.gz/);

    const analysis=await (await fetch(`${f.base}/api/vps/stores/store-a/analysis/default`,{headers:f.auth})).json();
    assert.equal(analysis.analysis.shop,'認証店舗');
    assert.equal(analysis.analysis.rowCount,2);

    const history=await (await fetch(`${f.base}/api/vps/stores/store-a/analysis/history`,{headers:f.auth})).json();
    assert.equal(history.history.length,1);
    assert.equal(history.history[0].targetDate,'2026-09-02');

    const status=await (await fetch(`${f.base}/api/vps/stores/store-a/status`,{headers:f.auth})).json();
    assert.equal(status.status.status,'analyzed');

    const storeReadResponse=await fetch(`${f.base}/api/vps/stores/store-a/research/store-read`,{headers:f.auth});
    assert.equal(storeReadResponse.status,200);
    const storeRead=await storeReadResponse.json();
    assert.equal(storeRead.storeRead.modelFingerprint,'research-model-fp');
    assert.equal(storeRead.storeRead.targetDate,'2026-09-03');
    assert.equal(storeRead.storeRead.rankings[0].tableNo,'101');
    assert.doesNotMatch(JSON.stringify(storeRead),/raw-secret|html\.gz|model_json/i);
  }finally{await f.close()}
});

test('authenticated browser can read the explicit public PIA store without gaining access to private cross-channel stores',async()=>{
  const f=await fixture();
  try{
    const daysResponse=await fetch(`${f.base}/api/vps/stores/pia%3A35/days`,{headers:f.auth});
    assert.equal(daysResponse.status,200);
    const days=await daysResponse.json();
    assert.equal(days.store.name,'PIA大船1');
    assert.deepEqual(days.days.map(x=>x.date),['2026-09-10']);
    const day=await (await fetch(`${f.base}/api/vps/stores/pia%3A35/days/2026-09-10`,{headers:f.auth})).json();
    assert.equal(day.day.machines[0].tableNo,'3090');
    assert.equal((await fetch(`${f.base}/api/vps/stores/store-b/days`,{headers:f.auth})).status,403);
  }finally{await f.close()}
});

test('legacy-plan endpoint uses seven canonical VPS days instead of browser-local history',async()=>{
  const f=await fixture();
  try{
    const db=openDatabase(f.canonicalDbPath);migrate(db);
    const now='2026-09-11T09:00:00.000Z';
    for(const date of ['2026-09-01','2026-09-02']){
      db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)')
        .run('store-a',date,'000001',canonicalJson({machine:'fk',tableNo:'102',games:5200,bb:21,rb:17,diff:250}));
    }
    for(const [index,date] of ['2026-09-03','2026-09-04','2026-09-05','2026-09-06','2026-09-07'].entries()){
      db.prepare(`INSERT INTO store_days(store_id,business_date,parser_version,source_hash,normalized_payload_hash,quality_status,raw_artifact_path,created_at,updated_at)
        VALUES(?,?,?,?,?,'valid',?,?,?)`).run('store-a',date,'fixture','raw-legacy-'+index,'norm-legacy-'+index,'/tmp/'+date+'.html.gz',now,now);
      db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)')
        .run('store-a',date,'000000',canonicalJson({machine:'my',tableNo:'101',games:5000+index*120,bb:20+(index%3),rb:18+(index%2),diff:100+index*80}));
      db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)')
        .run('store-a',date,'000001',canonicalJson({machine:'fk',tableNo:'102',games:5300+index*90,bb:22+(index%2),rb:17+(index%3),diff:200-index*70}));
    }
    db.close();
    const response=await fetch(`${f.base}/api/vps/stores/store-a/legacy-plan?date=2026-09-08`,{headers:f.auth});
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.ok,true);
    assert.equal(body.plan.source,'vps-canonical');
    assert.equal(body.plan.trainingDays,7);
    assert.equal(body.plan.shortHistory,true);
    assert.equal(body.plan.available,true);
    assert.ok(body.plan.candidates.length>0);
  }finally{await f.close()}
});

test('cross-channel store reads are forbidden and analytics API is read-only',async()=>{
  const f=await fixture();
  try{
    assert.equal((await fetch(`${f.base}/api/vps/stores/store-b/status`,{headers:f.auth})).status,403);
    assert.equal((await fetch(`${f.base}/api/vps/stores/store-b/research/store-read`,{headers:f.auth})).status,403);
    const post=await fetch(`${f.base}/api/vps/stores`,{method:'POST',headers:f.auth});
    assert.equal(post.status,405);
    assert.equal(post.headers.get('allow'),'GET, HEAD');
  }finally{await f.close()}
});

test('owner store list opt-in is visible only after the existing channel authorization',async()=>{
 const f=await fixture();
 try{
  const d=openDatabase(f.canonicalDbPath);
  const meta=channel=>canonicalJson({source:'external-test',collectorChannelId:channel,visibility:'private',ownerStoreList:true});
  d.prepare('UPDATE stores SET source_metadata_json=? WHERE id=?').run(meta(CHANNEL),'store-a');
  d.prepare('UPDATE stores SET source_metadata_json=? WHERE id=?').run(meta('another-channel'),'store-b');
  d.close();
  const {stores}=await (await fetch(f.base+'/api/vps/stores',{headers:f.auth})).json();
  assert.equal(stores.find(s=>s.id==='store-a').ownerStoreList,true);
  assert.equal(stores.find(s=>s.id==='store-b'),undefined);
  assert.equal(stores.find(s=>s.id==='pia:35').ownerStoreList,undefined);
  assert.equal((await fetch(f.base+'/api/vps/stores')).status,401);
  assert.equal((await fetch(f.base+'/api/vps/stores/store-b/days',{headers:f.auth})).status,403);
 }finally{await f.close()}
});
