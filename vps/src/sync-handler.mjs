import {createSyncRuntime} from '../../api/_sync-web.js';
import {runWebHandler} from '../../api/_node-web.js';
import {createRelayStore} from './relay-store.mjs';
import {isIP} from 'node:net';

// The disk is shared with production collection, so everything a client can store is bounded.
export const SYNC_LIMITS=Object.freeze({shares:20,unusedShareMs:7*86400000,keptRevisions:5,uploads:4,createsPerHour:5});
const limitError=(status,message)=>Object.assign(new Error(message),{status});

export function boundedSyncStore(store,{now=Date.now,limits=SYNC_LIMITS}={}){
  const keys=async prefix=>(await store.list({prefix})).blobs.map(blob=>blob.key);
  async function makeRoomForShare(){
    let count=0;
    for(const key of await keys('sync/')){
      const record=await store.get(key,{type:'json'});
      // Only a share that never received data may be dropped; unreadable records are kept.
      if(record?.revision===0&&record.payload===null&&record.updatedAt<now()-limits.unusedShareMs)await store.delete(key);
      else count++;
    }
    if(count>=limits.shares)throw limitError(503,'共有の作成数が上限に達しているよ。使っている共有コードで参加してね');
  }
  async function makeRoomForUpload(){
    let active=0;
    for(const key of await keys('sync-upload/')){
      if(!key.endsWith('/meta'))continue;
      const meta=await store.get(key,{type:'json'});
      if(meta?.expiresAt>now()){active++;continue}
      for(const part of await keys(key.slice(0,-4)))await store.delete(part);
    }
    if(active>=limits.uploads)throw limitError(429,'同期の送信が混み合っているよ。少し待って再試行してね');
  }
  return {...store,async setJSON(key,value,options={}){
    if(key.startsWith('sync-commit/')){
      // A pruned revision must stay claimed, or a delayed writer could reuse it and lose its data.
      const head=await store.get(`sync/${key.split('/')[1]}`,{type:'json'});
      if(head?.revision>=value.revision)return {modified:false};
    }else if(key.startsWith('sync-upload/')&&key.endsWith('/meta'))await makeRoomForUpload();
    else if(key.startsWith('sync/')&&options.onlyIfNew)await makeRoomForShare();
    const result=await store.setJSON(key,value,options);
    if(key.startsWith('sync/')&&value.revision>limits.keptRevisions){
      const prefix=`sync-commit/${key.slice(5)}/`,oldest=value.revision-limits.keptRevisions;
      for(const commit of await keys(prefix))if(Number(commit.slice(prefix.length))<=oldest)await store.delete(commit);
    }
    return result;
  }};
}

function peerAddress(req){
  const direct=String(req.socket?.remoteAddress??'local'),forwarded=String(req.headers?.['x-real-ip']??'').trim();
  return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(direct)&&isIP(forwarded)?forwarded:direct;
}
function isCreate(body){try{return JSON.parse(body.toString('utf8'))?.action==='create'}catch{return false}}

// Same origin/protocol/encryption as the legacy backend; only storage is injected.
export function createVpsSyncHandler({dbPath,now=Date.now,limits=SYNC_LIMITS}={}){
  if(typeof dbPath!=='string'||!dbPath.trim())throw new TypeError('sync dbPath is required');
  const runtime=createSyncRuntime({createStore:name=>boundedSyncStore(createRelayStore(name,{dbPath}),{now,limits})});
  const creates=new Map();
  function assertCreateRate(req){
    const since=now()-3600000,peer=peerAddress(req);
    for(const [key,times] of creates){const recent=times.filter(time=>time>since);if(recent.length)creates.set(key,recent);else creates.delete(key)}
    const recent=creates.get(peer)??[];
    if(recent.length>=limits.createsPerHour)throw limitError(429,'共有の作成回数が多いよ。1時間ほど空けて再試行してね');
    creates.set(peer,[...recent,now()]);
  }
  return async(req,res)=>{
    try{
      let body=req.body;
      if(body===undefined&& !['GET','HEAD','OPTIONS'].includes(req.method)){
        const chunks=[];let bytes=0;
        for await(const chunk of req){
          const buf=Buffer.from(chunk);bytes+=buf.length;
          if(bytes>5_700_000)throw limitError(413,'同期データが大きすぎるよ');
          chunks.push(buf);
        }
        body=Buffer.concat(chunks,bytes);
      }
      if(body&&isCreate(Buffer.from(body)))assertCreateRate(req);
      return await runWebHandler({method:req.method,url:req.url,headers:req.headers,body},res,runtime.default);
    }catch(error){
      const known=[413,429].includes(error.status);
      res.writeHead(known?error.status:500,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
      res.end(JSON.stringify({ok:false,code:known?'sync_limited':'sync_read_failed',message:known?error.message:'同期データの受信に失敗したよ。保存状態を確認して再試行してね'}));
    }
  };
}
