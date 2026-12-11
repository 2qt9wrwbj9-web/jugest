import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';import {accessFixture} from './helpers/access-fixture.mjs';
const path=process.env.PIA_TEST_PROJECTION;
test('all real PIA stores visible only to live PIA grant; undated rows never enter canonical day routes',{skip:!path},async t=>{
 assert.ok(path,'PIA_TEST_PROJECTION required for real-data integration test');process.env.JUGEST_PIA_OBSERVATION_DB=path;
 const f=await accessFixture(t),invite=f.store.issueInvite({createdBy:f.admin.id}),session=f.store.redeemInvite(invite.code),cookie='__Host-jugest_pia='+session.token;
 const list=await (await f.request('/api/vps/stores',{cookie})).json();assert.equal(list.stores.length,20);assert.equal(list.stores.filter(s=>s.observationOnly).length,19);assert.equal(list.stores.find(s=>s.id==='pia:35').dayCount,1);assert.equal(list.stores.reduce((n,s)=>n+s.observation.targetCount,0),2153);
 let n=0,history=0;for(const s of list.stores){const route='/api/vps/stores/'+s.id;const p=await (await f.request(route+'/observations',{cookie})).json();assert.equal(p.store.dateConfirmed,false);n+=p.store.machines.length;history+=p.store.historyCount;const m=p.store.machines[0];const data=await (await f.request(route+'/observations?machine='+m.tableNo,{cookie})).json();assert.equal(data.machine.historyCount,data.machine.rows.length);assert.ok(data.machine.rows.every(r=>r.businessDate===null));if(s.observationOnly){const d=await (await f.request(route+'/days',{cookie})).json();assert.deepEqual(d.days,[]);assert.equal((await f.request(route+'/days/2026-12-11',{cookie})).status,404)}}assert.equal(n,2153);assert.equal(history,48642);
 const route='/api/vps/stores/pia:2/observations';assert.equal((await f.request(route,{cookie:''})).status,401);assert.equal((await fetch(f.base+route,{headers:f.owner})).status,403);assert.equal((await f.request(route+'?machine=invalid',{cookie})).status,404);assert.equal((await f.request('/api/vps/stores/private/observations',{cookie})).status,404);assert.equal((await f.request(route,{cookie,method:'POST'})).status,405);f.store.revokeViewerSession(session.id,f.admin.id);assert.equal((await f.request(route,{cookie})).status,401);
});

test('private projection: scoped read, legacy day isolation, revoke',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'pia-observation-fixture-')),file=join(dir,'preview.sqlite');
 const previous=process.env.JUGEST_PIA_OBSERVATION_DB;process.env.JUGEST_PIA_OBSERVATION_DB=file;
 t.after(()=>{if(previous===undefined)delete process.env.JUGEST_PIA_OBSERVATION_DB;else process.env.JUGEST_PIA_OBSERVATION_DB=previous;rmSync(dir,{recursive:true,force:true})});
 const db=new DatabaseSync(file);db.exec('CREATE TABLE stores(id TEXT PRIMARY KEY,name TEXT,body TEXT);CREATE TABLE machines(store_id TEXT,no TEXT,body TEXT,PRIMARY KEY(store_id,no))');
 const machine={tableNo:'100',sourceMachineName:'マイジャグラー',family:'juggler',historyCount:1};
 db.prepare('INSERT INTO stores VALUES(?,?,?)').run('pia:2','PIA新店',JSON.stringify({id:'pia:2',name:'PIA新店',snapshotDate:'2026-12-11',snapshotTime:'06:15:00',coverage:'partial',targetCount:1,seenCount:1,historyCount:1,dateConfirmed:false,machines:[machine]}));
 db.prepare('INSERT INTO machines VALUES(?,?,?)').run('pia:2','100',JSON.stringify({...machine,rows:[{games:1000,bb:3,rb:2,diff:-200,businessDate:null}]}));db.close();
 const f=await accessFixture(t),invite=f.store.issueInvite({createdBy:f.admin.id}),session=f.store.redeemInvite(invite.code),cookie='__Host-jugest_pia='+session.token;
 const list=await (await f.request('/api/vps/stores',{cookie})).json();assert.deepEqual(list.stores.map(s=>s.id),['pia:35','pia:2']);assert.equal(list.stores[1].observationOnly,true);
 const route='/api/vps/stores/pia:2';assert.deepEqual((await (await f.request(route+'/days',{cookie})).json()).days,[]);assert.equal((await f.request(route+'/days/2026-12-11',{cookie})).status,404);
 assert.equal((await (await f.request(route+'/observations?machine=100',{cookie})).json()).machine.rows[0].businessDate,null);
 assert.equal((await f.request(route+'/observations',{cookie:''})).status,401);assert.equal((await fetch(f.base+route+'/observations',{headers:f.owner})).status,403);assert.equal((await f.request(route+'/observations?machine=../x',{cookie})).status,404);
 f.store.revokeViewerSession(session.id,f.admin.id);assert.equal((await f.request(route+'/observations',{cookie})).status,401);
});
