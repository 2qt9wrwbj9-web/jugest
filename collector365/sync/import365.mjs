import {openDatabase} from '/opt/jugest/current/vps/src/db.mjs';
import {migrate} from '/opt/jugest/current/vps/src/schema.mjs';
import {hashCanonical} from '/opt/jugest/current/vps/src/canonical-json.mjs';
import '/opt/jugest/current/machine-names.js';
import {readFileSync,existsSync} from 'node:fs';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const test=process.argv[2]==='test',file=test?'trial.sqlite':'/var/lib/jugest/jugest.sqlite';
const owner=test?'trial-owner':readFileSync('/opt/jugest/pia-owner-channel','utf8').trim();
assert(owner&&!owner.includes(','));
if(!test)assert(existsSync(file));
const db=openDatabase(file);
if(test)migrate(db);
const version='collector365-v1';
db.exec('CREATE TABLE IF NOT EXISTS collector365_sync(id INTEGER PRIMARY KEY,cursor INTEGER NOT NULL)');
const cursor=()=>db.prepare('SELECT cursor FROM collector365_sync WHERE id=1').get()?.cursor??0;
if(process.argv[3]==='cursor'){console.log(cursor());db.close();process.exit()}
let start,end,done=false,count=0,days=0,skipped=0;
const now=new Date().toISOString();
for await(const line of createInterface({input:process.stdin})){
 const data=JSON.parse(line);
 if(start===undefined){[start,end]=data;assert(start===cursor()&&Number.isSafeInteger(end)&&end>=start&&end<=start+1200);continue}
 assert(!done);
 if(data[0]==='complete'){assert(data[1]===end);done=true;continue}
 const [key,date,name,region,rows]=data;
 assert(/^pworld-[\da-z-]+$/.test(key)&&/^\d{4}-\d\d-\d\d$/.test(date)&&name.length<=150);
 if(/^(PIA|ピア)/i.test(name.normalize('NFKC')))continue;
 const id='collector365-'+key;
 const seen=new Set(),machines=[];
 for(const [no,model,games,bb,rb,diff,src,rate,digest] of rows){
  if(!/^\d+$/.test(no)||seen.has(Number(no))||rate==='low')continue;
  const machine=/マイジャグラーV1/i.test(model.normalize('NFKC'))?null:JugestMachineNames.resolve(model);
  if(!machine){skipped++;continue}
  assert([games,bb,rb].every(n=>Number.isSafeInteger(n)&&n>=0)&&(diff==null||Number.isSafeInteger(diff)));
  seen.add(Number(no));
  machines.push({tableNo:String(no),machine,sourceMachineName:model,games,bb,rb,diff,src,rate,digest})
 }
 if(!machines.length)continue;
 const meta=JSON.stringify({collectorChannelId:owner,source:version,visibility:'private',ownerStoreList:true,region,originalName:name});
 const title=name+'〔収集・貸出区分要確認〕';
 const hash=hashCanonical({date,machines});
 db.exec('BEGIN IMMEDIATE');
 try{
  const prior=db.prepare('SELECT source_metadata_json AS m FROM stores WHERE id=?').get(id);
  if(prior){const old=JSON.parse(prior.m);assert(old.source===version&&old.collectorChannelId===owner)}
  const day=db.prepare('SELECT parser_version AS v,normalized_payload_hash AS h FROM store_days WHERE store_id=? AND business_date=?').get(id,date);
  if(day)assert(day.v===version);
  if(day?.h!==hash){
   db.prepare('INSERT INTO stores(id,name,source_metadata_json,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,updated_at=excluded.updated_at,source_metadata_json=excluded.source_metadata_json').run(id,title,meta,now,now);
   db.prepare("INSERT INTO store_days(store_id,business_date,parser_version,source_hash,normalized_payload_hash,quality_status,created_at,updated_at) VALUES(?,?,?,?,?,'valid',?,?) ON CONFLICT(store_id,business_date) DO UPDATE SET source_hash=excluded.source_hash,normalized_payload_hash=excluded.normalized_payload_hash,updated_at=excluded.updated_at").run(id,date,version,hashCanonical(machines.map(m=>m.digest)),hash,now,now);
   db.prepare('DELETE FROM machine_day_data WHERE store_id=? AND business_date=?').run(id,date);
   const add=db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)');
   for(const m of machines)add.run(id,date,m.tableNo.padStart(8,'0'),JSON.stringify(m));
   days++;count+=machines.length;
  }
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
assert(done&&cursor()===start);
db.prepare('INSERT OR REPLACE INTO collector365_sync VALUES(1,?)').run(end);
console.log({start,end,days,count,skipped});
db.close();
