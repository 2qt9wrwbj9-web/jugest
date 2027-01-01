import {readFile,stat} from 'node:fs/promises';
import {gzipSync,gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import path from 'node:path';

export const DEFAULT_PICKS_FILE='/srv/jugest-picks/current.json';
const picksFolder=()=>path.dirname(process.env.JUGEST_PICKS_FILE||DEFAULT_PICKS_FILE);
const MAX_BYTES=16*1024*1024;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const MAX_DAY_GZIP=4*1024*1024;
const unzip=promisify(gunzip);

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

// A finished day: the list as it was fixed that morning, with what really happened added afterwards. Stored compressed, one file per day.
export function createPastPicksReader({dir=path.join(path.dirname(process.env.JUGEST_PICKS_FILE||DEFAULT_PICKS_FILE),'days'),keep=3}={}){
  const cached=new Map();
  return async function readPastPicks(day){
    if(typeof day!=='string'||!DAY.test(day))return null;
    const file=path.join(dir,day+'.json.gz');
    let info;
    try{info=await stat(file)}catch{cached.delete(day);return null}
    if(!info.isFile()||info.size<=0||info.size>MAX_DAY_GZIP){cached.delete(day);return null}
    const mark=`${info.ino}:${info.size}:${info.mtimeMs}`,known=cached.get(day);
    if(known?.mark===mark){cached.delete(day);cached.set(day,known);return known.value}
    let value=null;
    try{
      const gzip=await readFile(file),body=await unzip(gzip,{maxOutputLength:MAX_BYTES}),data=JSON.parse(body.toString('utf8'));
      if(data?.ok===true&&data.date===day&&data.schemaVersion===1&&typeof data.version==='string'&&data.version.length<=80&&Array.isArray(data.rows)&&data.rows.length)value={date:day,version:data.version,body,gzip};
    }catch{value=null}
    cached.delete(day);cached.set(day,{mark,value});
    while(cached.size>keep)cached.delete(cached.keys().next().value);
    return value;
  };
}

// The administrator may have a more detailed copy. It is used only while it is the same version as the copy everyone gets:
// missing, damaged or left behind, the administrator reads the common copy too. Nobody else is ever given it.
export const createOwnerPicksReader=()=>createPicksReader({file:path.join(picksFolder(),'owner','current.json')});
export const createOwnerPastPicksReader=()=>createPastPicksReader({dir:path.join(picksFolder(),'owner','days')});
export const preferOwner=(readOwner,readCommon)=>async day=>{
  const own=await readOwner(day).catch(()=>null),common=await readCommon(day);
  return own&&common&&own.date===common.date&&own.version===common.version?own:common;
};

// How much of the last finished day has arrived, and which version of that day carries it. A few hundred bytes, so the app can ask often.
export async function readPicksStatus(){
  try{
    const text=await readFile(path.join(path.dirname(process.env.JUGEST_PICKS_FILE||DEFAULT_PICKS_FILE),'status.json'),'utf8'),v=JSON.parse(text);
    return text.length<=4096&&v?.ok===true&&DAY.test(v.day??'')?v:null;
  }catch{return null}
}

export const isPicksDay=day=>typeof day==='string'&&DAY.test(day);

export async function sendPicks(req,res,readPicks,missing=503){
  const picks=await readPicks();
  const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','vary':'accept-encoding'};
  const zipped=Boolean(picks)&&/\bgzip\b/.test(String(req.headers?.['accept-encoding']??''));
  const body=picks?(zipped?picks.gzip:picks.body):Buffer.from(JSON.stringify({ok:false,code:'picks_unavailable'}));
  res.writeHead(picks?200:missing,{...headers,...(zipped?{'content-encoding':'gzip'}:{}),'content-length':String(body.length)});
  res.end(req.method==='HEAD'?undefined:body);
}
