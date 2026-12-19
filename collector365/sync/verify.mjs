import {createAnalyticsHandler} from '/opt/jugest/current/vps/src/analytics-handler.mjs';
import {createRemoteStoreCache} from '/opt/jugest/current/vps-ui-remote-stores.mjs';
import http from 'node:http';
import assert from 'node:assert/strict';
let channelId='trial-owner';
const handler=createAnalyticsHandler({rootDir:'/opt/jugest/current',relayDbPath:'relay-test.sqlite',canonicalDbPath:'trial.sqlite',authenticatePia:()=>({kind:'test',channelId})});
const server=http.createServer(handler);
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
const get=async path=>{const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/vps/stores'+path);assert.equal(r.status,200);return r.json()};
const client={listStores:async()=>(await get('')).stores,getStoreDaysById:id=>get('/'+id+'/days?limit=366'),getStoreDayById:(id,d)=>get('/'+id+'/days/'+d)};
const cache=createRemoteStoreCache({client:{listStores:async()=>[]},privateClient:client});
const stores=await cache.refresh();assert(stores.length>0);
const s=stores.find(x=>x.name.startsWith('ジアス大船'));assert(s);
console.log(stores.length,s.name,cache.getDates(s.name).length,cache.getOverview(s.name),cache.getDay(s.name).rows[0]);
assert(cache.getDay(s.name).rows.length>0);
channelId='other';assert.equal((await client.listStores()).length,0);
console.log('PASS');
}finally{server.close()}