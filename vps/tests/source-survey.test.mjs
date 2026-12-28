import test from 'node:test';
import assert from 'node:assert/strict';
import {accessFixture} from './helpers/access-fixture.mjs';

const path='/api/source-survey',survey=(name='あ店')=>({version:1,updated:'2026-12-28',services:[],stores:[{name,pref:'東京都',service:'papimo',url:''}]});

test('管理者だけが読み書きでき、先に書かれていたら断る',async t=>{
  const f=await accessFixture(t),read=async()=>(await f.request(path)).json();
  assert.deepEqual(await read(),{ok:true,revision:'',survey:null});
  const first=await f.request(path,{body:{revision:'',survey:survey()}});assert.equal(first.status,200);
  const {revision}=await first.json(),now=await read();assert.equal(now.revision,revision);assert.deepEqual(now.survey,survey());
  assert.equal((await f.request(path,{body:{revision:'',survey:survey('い店')}})).status,409);
  assert.equal((await f.request(path,{body:{revision,survey:survey('い店')}})).status,200);
  assert.equal((await f.request(path,{body:{revision,survey:survey('う店')}})).status,409);
  assert.equal((await read()).survey.stores[0].name,'い店');
  const viewer='__Host-jugest_pia='+f.store.redeemInvite(f.store.issueInvite({createdBy:f.admin.id}).code).token;
  assert.equal((await f.request(path,{cookie:viewer})).status,403);
  assert.equal((await f.request(path,{cookie:''})).status,401);
  assert.equal((await f.request(path,{cookie:'',body:{revision,survey:survey()}})).status,401);
});
test('別サイトからの送信、余計な項目、大きすぎる中身を断る',async t=>{
  const f=await accessFixture(t);
  for(const origin of ['https://evil.example','null',''])assert.equal((await f.request(path,{body:{revision:'',survey:survey()},origin})).status,403);
  for(const bad of [null,{},{...survey(),cookies:[]},{...survey(),version:2},{...survey(),stores:'x'}])assert.equal((await f.request(path,{body:{revision:'',survey:bad}})).status,400);
  assert.equal((await f.request(path,{body:{revision:'',survey:survey('x'.repeat(2*1024*1024))}})).status,413);
  assert.equal((await f.request(path)).status,200);
});
