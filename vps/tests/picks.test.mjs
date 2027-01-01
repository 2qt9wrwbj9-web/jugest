import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {accessFixture} from './helpers/access-fixture.mjs';
import {gzipSync} from 'node:zlib';
import {mkdirSync} from 'node:fs';
import {createPicksReader,createPastPicksReader,sendPicks} from '../src/picks.mjs';

const good=(version,rows=[{no:'1'}])=>JSON.stringify({ok:true,schemaVersion:1,date:'2026-12-23',version,rows});
function place(t){
  const dir=mkdtempSync(path.join(tmpdir(),'picks-')),file=path.join(dir,'current.json'),before=process.env.JUGEST_PICKS_FILE;
  process.env.JUGEST_PICKS_FILE=file;
  t.after(()=>{if(before===undefined)delete process.env.JUGEST_PICKS_FILE;else process.env.JUGEST_PICKS_FILE=before;rmSync(dir,{recursive:true,force:true})});
  return {file,put(text){writeFileSync(file+'.new',text);renameSync(file+'.new',file)}};
}

test('the administrator and invited viewers receive the list, nobody else does',async t=>{
  const p=place(t);p.put(good('v1'));
  const f=await accessFixture(t),invite=f.store.issueInvite({createdBy:f.admin.id}),session=f.store.redeemInvite(invite.code);
  const admin=await f.request('/api/vps/picks');assert.equal(admin.status,200);assert.equal(admin.headers.get('cache-control'),'no-store');
  assert.equal((await admin.json()).version,'v1');
  assert.equal((await f.request('/api/vps/picks',{cookie:''})).status,401);
  const viewer={cookie:'__Host-jugest_pia='+session.token};
  assert.equal((await (await f.request('/api/vps/picks',viewer)).json()).version,'v1');
  const status=await (await f.request('/api/access/viewer/status',viewer)).json();assert.equal(status.kind,'pia-viewer');assert.equal(status.reads,'all');
  // Reading is all a viewer gets.
  for(const [route,body] of [['/api/access/admin/state'],['/api/access/admin/invites',{label:'x'}],['/api/vps/assistant-key'],['/api/vps/system/resources'],['/api/vps/judge/machines',{machines:[]}]])
    assert.equal((await f.request(route,{...viewer,...(body?{body}:{})})).status,403,route);
  assert.equal((await f.request('/api/vps/picks',{...viewer,body:{}})).status,405);
  assert.equal((await fetch(f.base+'/api/vps/picks',{headers:f.owner})).status,403);
  assert.equal((await f.request('/api/vps/picks/other')).status,403);
});

test('a missing or damaged list is unavailable and a replaced one is picked up',async t=>{
  const p=place(t),read=createPicksReader();
  assert.equal(await read(),null);
  for(const bad of ['','{','{"ok":true}',good('v',[]),JSON.stringify({ok:true,schemaVersion:2,date:'2026-12-23',version:'v',rows:[1]})]){p.put(bad);assert.equal(await read(),null,bad)}
  p.put(good('v1'));assert.equal((await read()).version,'v1');
  p.put(good('v2-longer'));assert.equal((await read()).version,'v2-longer');
  rmSync(p.file);assert.equal(await read(),null);
});

test('an unavailable list answers 503, not an empty success',async t=>{
  place(t);const f=await accessFixture(t),r=await f.request('/api/vps/picks');
  assert.equal(r.status,503);assert.equal((await r.json()).code,'picks_unavailable');
});

const past=(date,version='p1',rows=[{no:'1',result:{diff:120}}])=>JSON.stringify({ok:true,schemaVersion:1,date,version,rows});
function placeDay(p,day,text,raw=false){const dir=path.join(path.dirname(p.file),'days');mkdirSync(dir,{recursive:true});const f=path.join(dir,day+'.json.gz');writeFileSync(f+'.new',raw?text:gzipSync(text));renameSync(f+'.new',f);return f}

test('a finished day is delivered to the administrator and viewers, compressed or not',async t=>{
  const p=place(t);p.put(good('v1'));placeDay(p,'2026-12-23',past('2026-12-23'));
  const f=await accessFixture(t),invite=f.store.issueInvite({createdBy:f.admin.id}),session=f.store.redeemInvite(invite.code);
  const admin=await f.request('/api/vps/picks/2026-12-23');assert.equal(admin.status,200);assert.equal(admin.headers.get('cache-control'),'no-store');
  const body=await admin.json();assert.equal(body.date,'2026-12-23');assert.equal(body.rows[0].result.diff,120);
  assert.equal(admin.headers.get('content-encoding'),'gzip');
  const read=createPastPicksReader({dir:path.join(path.dirname(p.file),'days')}),sent={};
  await sendPicks({method:'GET',headers:{'accept-encoding':'identity'}},{writeHead(status,headers){Object.assign(sent,{status,headers})},end(body){sent.body=body}},()=>read('2026-12-23'),404);
  assert.equal(sent.status,200);assert.equal(sent.headers['content-encoding'],undefined);assert.equal(JSON.parse(sent.body).version,'p1');
  assert.equal((await f.request('/api/vps/picks/2026-12-23',{cookie:''})).status,401);
  const viewer={cookie:'__Host-jugest_pia='+session.token};assert.equal((await f.request('/api/vps/picks/2026-12-23',viewer)).status,200);
  f.store.revokeViewerSession(session.id,f.admin.id);for(const route of ['/api/vps/picks','/api/vps/picks/2026-12-23','/api/vps/stores'])assert.equal((await f.request(route,viewer)).status,401,route);
  assert.equal((await fetch(f.base+'/api/vps/picks/2026-12-23',{headers:f.owner})).status,403);
  const none=await f.request('/api/vps/picks/2026-12-22');assert.equal(none.status,404);assert.equal((await none.json()).code,'picks_unavailable');
  for(const bad of ['2026-12-2','..%2Fcurrent','2026-12-23.json','20261223'])assert.notEqual((await f.request('/api/vps/picks/'+bad)).status,200,bad);
  assert.equal((await (await f.request('/api/vps/picks')).json()).version,'v1');
});

test('damaged or mislabelled days are unavailable and a rescored day is picked up',async t=>{
  const p=place(t),dir=path.join(path.dirname(p.file),'days'),read=createPastPicksReader({dir,keep:2});
  assert.equal(await read('2026-12-23'),null);assert.equal(await read('../current'),null);assert.equal(await read(undefined),null);
  placeDay(p,'2026-12-23','not gzip',true);assert.equal(await read('2026-12-23'),null);
  placeDay(p,'2026-12-23',past('2026-12-20'));assert.equal(await read('2026-12-23'),null);
  placeDay(p,'2026-12-23',past('2026-12-23','p1',[]));assert.equal(await read('2026-12-23'),null);
  placeDay(p,'2026-12-23',past('2026-12-23','bomb',['x'.repeat(17*1024*1024)]));assert.equal(await read('2026-12-23'),null);
  placeDay(p,'2026-12-23',past('2026-12-23'));assert.equal((await read('2026-12-23')).version,'p1');
  placeDay(p,'2026-12-23',past('2026-12-23','p2-rescored'));assert.equal((await read('2026-12-23')).version,'p2-rescored');
  for(const day of ['2026-12-20','2026-12-21','2026-12-22']){placeDay(p,day,past(day));assert.equal((await read(day)).date,day)}
});

test('the arrival status is small, for readers only, and never a guess',async t=>{
  const p=place(t),file=path.join(path.dirname(p.file),'status.json'),f=await accessFixture(t);
  assert.equal((await f.request('/api/vps/picks/status')).status,503);
  writeFileSync(file,'{"ok":true}');assert.equal((await f.request('/api/vps/picks/status')).status,503);
  writeFileSync(file,JSON.stringify({ok:true,day:'2026-12-23',arrived:216,expected:401}));
  const r=await f.request('/api/vps/picks/status');assert.equal(r.status,200);assert.equal((await r.json()).arrived,216);
  assert.equal((await f.request('/api/vps/picks/status',{cookie:''})).status,401);
  assert.equal((await fetch(f.base+'/api/vps/picks/status',{headers:f.owner})).status,403);
});

// The administrator's own copy: same version or not at all, and never for a viewer.
function owner(p,name,text){const f=path.join(path.dirname(p.file),'owner',name);mkdirSync(path.dirname(f),{recursive:true});writeFileSync(f+'.new',text);renameSync(f+'.new',f);return f}
const secret=[{no:'1',previous:[7777,31,29,4321]}];

test('only the administrator gets the full copy, in either order of asking',async t=>{
  const p=place(t);p.put(good('v1'));owner(p,'current.json',good('v1',secret));placeDay(p,'2026-12-23',past('2026-12-23'));owner(p,'days/2026-12-23.json.gz',gzipSync(past('2026-12-23','p1',secret)));
  const f=await accessFixture(t),invite=f.store.issueInvite({createdBy:f.admin.id}),session=f.store.redeemInvite(invite.code),viewer={cookie:'__Host-jugest_pia='+session.token};
  for(let i=0;i<3;i++)for(const route of ['/api/vps/picks','/api/vps/picks/2026-12-23']){
    const mine=await (await f.request(route)).text(),theirs=await f.request(route,viewer),text=await theirs.text();
    assert.match(mine,/7777/,route);assert.equal(theirs.status,200);assert.doesNotMatch(text,/7777|4321/,route);assert.equal(theirs.headers.get('cache-control'),'no-store');
  }
  // Both many at once: no answer may be mixed up.
  const all=await Promise.all(Array.from({length:40},async(_,i)=>[i%2,await (await f.request('/api/vps/picks',i%2?viewer:{})).text()]));
  for(const [isViewer,text] of all)assert.equal(/7777/.test(text),!isViewer);
  for(const route of ['/api/vps/picks/owner','/api/vps/picks/owner/current.json','/api/vps/picks/owner%2Fcurrent','/srv/jugest-picks/owner/current.json'])assert.notEqual((await f.request(route,viewer)).status,200,route);
});

test('a missing, damaged or left-behind full copy falls back to the common one',async t=>{
  const p=place(t);p.put(good('v1'));placeDay(p,'2026-12-23',past('2026-12-23'));const f=await accessFixture(t),read=async route=>(await (await f.request(route)).text());
  assert.doesNotMatch(await read('/api/vps/picks'),/7777/);
  for(const bad of ['','{',good('v0',secret),good('v1',[]),good('v1',secret).replace('2026-12-23','2026-12-22')]){owner(p,'current.json',bad);const text=await read('/api/vps/picks');assert.equal(JSON.parse(text).version,'v1',bad);assert.doesNotMatch(text,/7777/)}
  owner(p,'current.json',good('v1',secret));assert.match(await read('/api/vps/picks'),/7777/);
  owner(p,'days/2026-12-23.json.gz','not gzip');assert.doesNotMatch(await read('/api/vps/picks/2026-12-23'),/7777/);
  owner(p,'current.json',good('v2',secret));assert.equal(JSON.parse(await read('/api/vps/picks')).version,'v1');       // the full copy is put down first
  p.put(good('v2'));assert.match(await read('/api/vps/picks'),/7777/);
  rmSync(p.file);assert.equal((await f.request('/api/vps/picks')).status,503);       // without the common copy there is no list for anyone
});
