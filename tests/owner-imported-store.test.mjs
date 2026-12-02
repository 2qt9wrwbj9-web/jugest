import test from 'node:test';
import assert from 'node:assert/strict';
import {createRemoteStoreCache} from '../vps-ui-remote-stores.mjs';
const pia={id:'pia:35',source:'pia-public-ranking-top',visibility:'public',name:'PIA大船1'};
const man={id:'owner:example',source:'external-test',visibility:'private',ownerStoreList:true,name:'テスト店'};
const unlisted={...man,id:'owner:other',ownerStoreList:false,name:'未対象店'};
const count={pia:0,owner:0};
const reader=(key,stores)=>({listStores:async()=>stores,getStoreDaysById:async()=>{count[key]++;return {days:[{date:'2026-11-30'}]}},getStoreDayById:async()=>({day:{date:'2026-11-30',machines:[]}})});
test('the receiver-confirmed target appears, unrelated private stores do not, and each store uses its own client',async()=>{
 const cache=createRemoteStoreCache({client:reader('pia',[pia]),privateClient:reader('owner',[man,unlisted])});
 assert.deepEqual(new Set((await cache.refresh()).map(x=>x.id)),new Set([pia.id,man.id]));
 assert.deepEqual(count,{pia:1,owner:1});
});
test('without an authorized private response existing PIA reads still work',async()=>{
 const cache=createRemoteStoreCache({client:reader('pia',[pia,man]),privateClient:{listStores:async()=>{throw Object.assign(new Error('unauthorized'),{status:401})}}});
 assert.deepEqual((await cache.refresh()).map(x=>x.id),[pia.id]);
});
test('when the owner only has a receiver the private store still renders',async()=>{
 const cache=createRemoteStoreCache({client:{listStores:async()=>{throw Object.assign(new Error('unauthorized'),{status:401})}},privateClient:reader('owner',[man])});
 assert.deepEqual((await cache.refresh()).map(x=>x.id),[man.id]);
});
