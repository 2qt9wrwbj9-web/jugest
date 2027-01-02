import {request} from 'node:http';
import path from 'node:path';
import {DEFAULT_PICKS_FILE} from './picks.mjs';

export const askSocket=()=>process.env.JUGEST_ASK_SOCKET||path.join(path.dirname(process.env.JUGEST_PICKS_FILE||DEFAULT_PICKS_FILE),'ask.sock');
const MAX_ANSWER=256*1024;

// Hands one read-only question to the separate reader process and returns its answer as it is.
// The reader checks and limits the question itself. This side only decides who may ask, and how large and how slow an answer may be.
export function askReader(body,{socketPath=askSocket(),timeout=9000}={}){
  return new Promise(resolve=>{
    const data=Buffer.from(JSON.stringify(body)),failed=()=>resolve(null);
    const req=request({socketPath,path:'/query',method:'POST',headers:{'content-type':'application/json','content-length':data.length},signal:AbortSignal.timeout(timeout)},res=>{
      const chunks=[];let size=0;
      res.on('data',chunk=>{size+=chunk.length;if(size>MAX_ANSWER){req.destroy();failed()}else chunks.push(chunk)});
      res.on('error',failed);
      res.on('end',()=>{try{const answer=JSON.parse(Buffer.concat(chunks).toString('utf8'));resolve(answer&&typeof answer==='object'&&!Array.isArray(answer)?{status:res.statusCode,answer}:null)}catch{failed()}});
    });
    req.on('error',failed);req.end(data);
  });
}
