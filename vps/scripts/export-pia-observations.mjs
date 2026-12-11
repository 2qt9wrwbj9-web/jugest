import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync,renameSync,chmodSync,mkdirSync,unlinkSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash,randomUUID} from 'node:crypto';
import {resolve,join,dirname} from 'node:path';
const sha=b=>createHash('sha256').update(b).digest('hex');
const ledger=resolve(process.argv[2]??'./allstores-ledger');
const out=resolve(process.argv[3]??'./pia-observations.sqlite');
if(out===join(ledger,'ledger.sqlite'))throw Error('must use distinct export');
const src=new DatabaseSync(join(ledger,'ledger.sqlite'),{readOnly:true});
mkdirSync(dirname(out),{recursive:true,mode:0o700});
const tmp=out+'.'+randomUUID()+'.tmp';const dst=new DatabaseSync(tmp);
try{
 dst.exec("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE stores(id TEXT PRIMARY KEY, name TEXT NOT NULL, body TEXT NOT NULL); CREATE TABLE machines(store_id TEXT NOT NULL,no TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(store_id,no));");
 const best=new Map(),raw=h=>{if(!/^[a-f0-9]{64}$/.test(h))throw Error('hash');const b=gunzipSync(readFileSync(join(ledger,'raw',h+'.json.gz')));if(sha(b)!==h)throw Error('raw integrity');return JSON.parse(b)};
 for(const r of src.prepare('SELECT * FROM observations ORDER BY source_date DESC').all()){
  const s=JSON.parse(r.body);if(!['partial','candidate_complete'].includes(s.status)||s.errors?.length||!s.date||!s.time)continue;
  const old=best.get(r.store_id);
  if(old&&(old.s.date>s.date||old.s.date===s.date&&(old.s.status==='candidate_complete'&&s.status!=='candidate_complete'||old.s.status===s.status&&old.s.rowCount>s.rowCount||old.s.status===s.status&&old.s.rowCount===s.rowCount&&old.s.time>=s.time)))continue;
  best.set(r.store_id,{r,s});
 }
 let count=0,history=0;dst.exec('BEGIN');
 for(const [id,{r,s}] of best){
  const detail=raw(r.detail_hash),rank=raw(r.raw_hash);
  if(rank.server_date_time.date!==s.date||rank.server_date_time.time!==s.time||rank.ranking.length!==s.rowCount||!detail.store?.name)throw Error('source mismatch');
  const by=new Map();for(const x of rank.ranking){if(Number(x.store_id)!==id)throw Error('mixed store');const no=String(x.machine_no);if(!by.has(no))by.set(no,[]);by.get(no).push(x)}
  const storeId='pia:'+id,machines=[];
  for(const [no,t] of Object.entries(s.targets)){
   if(!/^\d+$/.test(no)||t.rate!=='20'||!['juggler','hana'].includes(t.family))throw Error('target invalid');
   const rows=(by.get(no)??[]).map(x=>{
    if(String(x.sis_machine_code)!==t.code||!['out','safe','special_out','special_1','special_2d','difference'].every(k=>Number.isSafeInteger(x[k]))||x.out<x.special_out||x.special_out<0||x.safe<0||x.special_1<0||x.special_2d<0||x.safe-x.out!==x.difference)throw Error('row invalid');
    return {games:Math.round((x.out-x.special_out)/3),bb:x.special_1,rb:x.special_2d,diff:x.difference,businessDate:null};
   });
   if(rows.length>30)throw Error('history window');
   rows.sort((a,b)=>b.diff-a.diff||b.games-a.games||b.bb-a.bb||b.rb-a.rb);
   const m={tableNo:no,sourceMachineName:t.name,family:t.family,historyCount:rows.length};
   machines.push(m);dst.prepare('INSERT INTO machines VALUES(?,?,?)').run(storeId,no,JSON.stringify({...m,rows}));count++;history+=rows.length;
  }
  machines.sort((a,b)=>Number(a.tableNo)-Number(b.tableNo));
  const body={id:storeId,name:detail.store.name,snapshotDate:s.date,snapshotTime:s.time,coverage:s.status==='candidate_complete'?'complete_candidate':'partial',targetCount:machines.length,seenCount:machines.filter(m=>m.historyCount>0).length,historyCount:machines.reduce((n,m)=>n+m.historyCount,0),dateConfirmed:false,machines};
  dst.prepare('INSERT INTO stores VALUES(?,?,?)').run(storeId,body.name,JSON.stringify(body));
 }
 dst.exec('COMMIT');if(dst.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('export integrity');dst.close();chmodSync(tmp,0o600);renameSync(tmp,out);console.log(JSON.stringify({stores:best.size,machines:count,history,output:out}));
}catch(e){try{dst.close()}catch{}if(existsSync(tmp))unlinkSync(tmp);throw e}finally{src.close()}
