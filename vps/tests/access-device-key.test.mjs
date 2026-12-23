import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {accessFixture} from './helpers/access-fixture.mjs';
import {deviceMessage} from '../src/access/device-key.mjs';

const ORIGIN='https://jugest.net';
function phone(origin=ORIGIN){
  const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256'}),jwk=publicKey.export({format:'jwk'});
  const point=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url');
  const signed=(kind,...parts)=>sign('sha256',Buffer.from(deviceMessage(kind,origin,...parts)),privateKey).toString('base64url');
  return {publicKey:point,signed,registration:{publicKey:point,name:'ヒロのiPhone',signature:signed('register',point)}};
}
const cookieOf=r=>r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
const call=(f,path,body,cookie='')=>f.request('/api/access/'+path,{cookie,body});
async function enrolled(f,origin){
  const p=phone(origin),token=f.store.issueEnrollment({kind:'additional',createdBy:f.admin.id}).token,r=await call(f,'device/register',{...p.registration,token});
  assert.equal(r.status,200);const {keyId}=await r.json();return {...p,keyId,cookie:cookieOf(r),token};
}
async function login(f,p,{reauth,cookie='',edit=x=>x}={}){
  const o=await call(f,'device/options',{keyId:p.keyId,reauth},cookie);if(o.status!==200)return o;
  const {flowId,challenge,ceremony}=await o.json();
  p.last=edit({keyId:p.keyId,reauth,flowId,ceremony,signature:p.signed(reauth?'reauth':'login',flowId,challenge)});return call(f,'device/verify',p.last,cookie);
}

test('an iPhone registers once, logs in with its own key and manages invitations',async t=>{
  const f=await accessFixture(t),origin=f.config?.origin??ORIGIN,p=await enrolled(f,origin);
  assert.match(p.cookie,/^__Host-jugest_admin=JGS_/);
  assert.equal((await call(f,'device/register',{...phone(origin).registration,token:p.token})).status,400,'a registration code works once');
  const r=await login(f,p);assert.equal(r.status,200);const cookie=cookieOf(r);
  assert.equal((await call(f,'device/verify',p.last)).status,400,'an answer cannot be replayed');
  const state=await (await f.request('/api/access/admin/state',{cookie})).json(),mine=state.credentials.find(c=>c.id===state.admin.credentialId);
  assert.equal(mine.device_type,'device-key');assert.equal(mine.name,'ヒロのiPhone');assert.doesNotMatch(JSON.stringify(state),/public_key|webauthn_id|device:/);
  assert.equal((await call(f,'admin/invites',{label:'友達'},cookie)).status,200);
  f.advance(300000);assert.equal((await call(f,'admin/invites',{},cookie)).status,403,'old confirmations do not issue anything');
  assert.equal((await login(f,p,{reauth:true,cookie})).status,200);assert.equal((await call(f,'admin/invites',{},cookie)).status,200);
  f.store.revokeCredential(mine.id,'cli');
  assert.equal((await f.request('/api/access/admin/state',{cookie})).status,401);assert.equal((await login(f,p)).status,400,'a stopped iPhone is out');
});

test('a recently confirmed administrator adds an iPhone; a stale or missing one, or an invited viewer, does not',async t=>{
  const f=await accessFixture(t),origin=f.config?.origin??ORIGIN,first=await enrolled(f,origin),second=phone(origin);
  assert.equal((await call(f,'device/register',second.registration)).status,401);
  const code=f.store.issueInvite({createdBy:f.admin.id}).code,viewer=cookieOf(await call(f,'viewer/redeem',{code}));
  assert.equal((await call(f,'device/register',second.registration,viewer)).status,403);
  f.advance(300000);assert.equal((await call(f,'device/register',second.registration,first.cookie)).status,403);
  assert.equal((await login(f,first,{reauth:true,cookie:first.cookie})).status,200);
  const added=await call(f,'device/register',second.registration,first.cookie);assert.equal(added.status,200);
  assert.equal((await f.request('/api/access/admin/state',{cookie:first.cookie})).status,401,'the former session ends');
  assert.equal((await call(f,'device/register',second.registration,cookieOf(added))).status,400,'one key is registered once');
});

test('wrong keys, texts, flows and late answers are refused without a cookie',async t=>{
  const f=await accessFixture(t),origin=f.config?.origin??ORIGIN,p=await enrolled(f,origin),other=await enrolled(f,origin),evil=phone('https://evil.example');
  const token=f.store.issueEnrollment({kind:'additional',createdBy:f.admin.id}).token;
  for(const body of [{...evil.registration,token},{...phone(origin).registration,publicKey:p.publicKey,token},{publicKey:'AAAA',signature:'AAAA',token},{token}])assert.equal((await call(f,'device/register',body)).status,400);
  assert.ok(f.store.lookupEnrollment(token),'a refused key does not use the code up');
  const bad=[x=>({...x,signature:other.signed('login',x.flowId,'x')}),x=>({...x,keyId:other.keyId}),x=>({...x,ceremony:'JGC_wrong'}),x=>({...x,signature:undefined}),x=>({...x,reauth:true})];
  for(const edit of bad){const r=await login(f,p,{edit});assert.equal(r.status,400);assert.ok(!r.headers.get('set-cookie'))}
  f.advance(300001);
  assert.equal((await login(f,p,{edit:x=>{f.advance(300001);return x}})).status,400,'five minutes at most');
  assert.equal((await login(f,p,{reauth:true,cookie:other.cookie})).status,400,'one iPhone cannot confirm another');
  assert.equal((await call(f,'device/options',{keyId:'device:none'})).status,400);
  assert.equal((await call(f,'login/verify',{flowId:'x',response:{id:p.keyId,response:{}}})).status,400,'a device key is not a passkey');
});
