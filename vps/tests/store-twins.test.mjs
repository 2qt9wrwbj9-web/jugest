import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../src/db.mjs';
import {accessFixture} from './helpers/access-fixture.mjs';
import {storeNameKey,storeTwins} from '../src/store-twins.mjs';

const row=(id,name,source,channel='c1')=>({id,name,source_metadata_json:JSON.stringify({source,collectorChannelId:channel,visibility:'private',ownerStoreList:source==='collector365-v1'})});

test('names join across width, spaces, the collection note and a final 店, but not across 本店 or 新館',()=>{
  assert.equal(storeNameKey('セブンＳ川崎店〔収集・貸出区分要確認〕'),storeNameKey('セブンS川崎店'));
  assert.equal(storeNameKey('楽園 上永谷店〔収集・貸出区分要確認〕'),storeNameKey('楽園上永谷'));
  assert.notEqual(storeNameKey('試験本店'),storeNameKey('試験'));
  assert.notEqual(storeNameKey('試験上野新館'),storeNameKey('試験上野本館'));
});
test('only one collected store of the same owner takes the earlier history',()=>{
  const t=storeTwins([row('ana:1','試験大船店','ana-slo-ios-relay'),row('collector365-pworld-1','試験大船','collector365-v1'),row('ana:2','試験大船店','ana-slo-ios-relay','other'),row('pia:35','試験大船','pia-public-ranking-top')]);
  assert.equal(t.mainId('ana:1'),'collector365-pworld-1');assert.equal(t.isEarlier('ana:2'),false);assert.equal(t.isEarlier('pia:35'),false);
  const two=storeTwins([row('ana:1','試験大船店','ana-slo-ios-relay'),row('collector365-pworld-1','試験大船','collector365-v1'),row('collector365-pworld-2','試験大船店','collector365-v1')]);
  assert.equal(two.isEarlier('ana:1'),false);
});
test('one store is listed with one history, and both IDs open it',async t=>{
  const f=await accessFixture(t),db=openDatabase(f.canonicalDbPath),now='2026-12-24T00:00:00.000Z';
  const store=r=>db.prepare('INSERT INTO stores(id,name,source_metadata_json,created_at,updated_at) VALUES(?,?,?,?,?)').run(r.id,r.name,r.source_metadata_json,now,now);
  const day=(id,date,games)=>{db.prepare("INSERT INTO store_days(store_id,business_date,quality_status,created_at,updated_at) VALUES(?,?,'valid',?,?)").run(id,date,now,now);games.forEach((g,i)=>db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)').run(id,date,String(i),JSON.stringify({tableNo:String(i),games:g})))};
  const A='ana:1',B='collector365-pworld-1';store(row(A,'試験大船店','ana-slo-ios-relay'));store(row(B,'試験大船〔収集・貸出区分要確認〕','collector365-v1'));
  day(A,'2026-09-01',[1]);day(A,'2026-11-01',[2,3]);day(A,'2026-11-02',[4,4]);day(B,'2026-11-01',[5,6]);day(B,'2026-11-02',[7]);day(B,'2026-12-01',[8]);db.close();
  const list=(await (await f.request('/api/vps/stores')).json()).stores;assert.equal(list.some(s=>s.id===A),false);
  const s=list.find(s=>s.id===B);assert.deepEqual([s.name,s.dayCount,s.latestDate],['試験大船店',4,'2026-12-01']);
  for(const id of [A,B]){
    const days=await (await f.request(`/api/vps/stores/${id}/days?limit=366`)).json();assert.equal(days.store.id,B);
    assert.deepEqual(days.days.map(d=>[d.date,d.machineCount]),[['2026-09-01',1],['2026-11-01',2],['2026-11-02',2],['2026-12-01',1]]);
    const games=async d=>(await (await f.request(`/api/vps/stores/${id}/days/${d}`)).json()).day.machines.map(m=>m.games);
    assert.deepEqual(await games('2026-09-01'),[1]);assert.deepEqual(await games('2026-11-01'),[5,6]);assert.deepEqual(await games('2026-11-02'),[4,4]);
  }
  assert.equal((await (await f.request(`/api/vps/stores/${B}/days?limit=2`)).json()).days.length,2);
  assert.equal((await f.request(`/api/vps/stores/${A}/days`,{cookie:''})).status,401);
});
