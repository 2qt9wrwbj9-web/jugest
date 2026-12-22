import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {accessFixture} from './helpers/access-fixture.mjs';
import {createPicksReader} from '../src/picks.mjs';

const good=(version,rows=[{no:'1'}])=>JSON.stringify({ok:true,schemaVersion:1,date:'2026-12-23',version,rows});
function place(t){
  const dir=mkdtempSync(path.join(tmpdir(),'picks-')),file=path.join(dir,'current.json'),before=process.env.JUGEST_PICKS_FILE;
  process.env.JUGEST_PICKS_FILE=file;
  t.after(()=>{if(before===undefined)delete process.env.JUGEST_PICKS_FILE;else process.env.JUGEST_PICKS_FILE=before;rmSync(dir,{recursive:true,force:true})});
  return {file,put(text){writeFileSync(file+'.new',text);renameSync(file+'.new',file)}};
}

test('only the administrator receives the list',async t=>{
  const p=place(t);p.put(good('v1'));
  const f=await accessFixture(t),invite=f.store.issueInvite({createdBy:f.admin.id}),session=f.store.redeemInvite(invite.code);
  const admin=await f.request('/api/vps/picks');assert.equal(admin.status,200);assert.equal(admin.headers.get('cache-control'),'no-store');
  assert.equal((await admin.json()).version,'v1');
  assert.equal((await f.request('/api/vps/picks',{cookie:''})).status,401);
  assert.equal((await f.request('/api/vps/picks',{cookie:'__Host-jugest_pia='+session.token})).status,403);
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
