import {readFile,stat} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';

export const DEFAULT_PICKS_FILE='/srv/jugest-picks/current.json';
const MAX_BYTES=16*1024*1024;
const DAY=/^\d{4}-\d{2}-\d{2}$/;

// The list is produced by a separate job that replaces the file atomically.
// This side only checks and delivers it: a missing or damaged file is "unavailable", never an empty list.
export function createPicksReader({file=process.env.JUGEST_PICKS_FILE||DEFAULT_PICKS_FILE}={}){
  let cached=null;
  return async function readPicks(){
    let info;
    try{info=await stat(file)}catch{cached=null;return null}
    if(!info.isFile()||info.size<=0||info.size>MAX_BYTES){cached=null;return null}
    const mark=`${info.ino}:${info.size}:${info.mtimeMs}`;
    if(cached?.mark===mark)return cached.value;
    let value=null;
    try{
      const body=await readFile(file),data=JSON.parse(body.toString('utf8'));
      if(body.length<=MAX_BYTES&&data?.ok===true&&DAY.test(data.date??'')&&data.schemaVersion===1&&typeof data.version==='string'&&data.version.length<=80&&Array.isArray(data.rows)&&data.rows.length)
        value={date:data.date,version:data.version,body,gzip:gzipSync(body)};
    }catch{value=null}
    cached={mark,value};
    return value;
  };
}

export async function sendPicks(req,res,readPicks){
  const picks=await readPicks();
  const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','vary':'accept-encoding'};
  const zipped=Boolean(picks)&&/\bgzip\b/.test(String(req.headers?.['accept-encoding']??''));
  const body=picks?(zipped?picks.gzip:picks.body):Buffer.from(JSON.stringify({ok:false,code:'picks_unavailable'}));
  res.writeHead(picks?200:503,{...headers,...(zipped?{'content-encoding':'gzip'}:{}),'content-length':String(body.length)});
  res.end(req.method==='HEAD'?undefined:body);
}
