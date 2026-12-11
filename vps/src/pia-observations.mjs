import {DatabaseSync} from 'node:sqlite';
import {realpathSync,statSync} from 'node:fs';
import path from 'node:path';
// The projection holds only undated observed fields. It never enters canonical analysis.
function withDb(file,root,fn,fallback){
 if(!file)return fallback;
 let db;try{
 const f=realpathSync(file),r=realpathSync(root);
 if(f===r||f.startsWith(r+path.sep)||!statSync(f).isFile())return fallback;
 db=new DatabaseSync(f,{readOnly:true});return fn(db);
 }catch{return fallback}finally{db?.close()}
}
function summary(s){const {machines,...rest}=s;return rest}
export function observationStores(file,root){return withDb(file,root,db=>db.prepare('SELECT body FROM stores ORDER BY name,id').all().map(r=>summary(JSON.parse(r.body))),[])}
// Aggregates are descriptive only: no day order, inferred date or setting.
const diffBounds=[-3000,-1000,0,1000,3000],gameBounds=[1000,3000,5000,7000];
function accumulator(){return {count:0,games:0,bb:0,rb:0,diff:0,positive:0,zero:0,diffBins:Array(6).fill(0),gameBins:Array(5).fill(0)}}
function bin(v,bounds){const i=bounds.findIndex(b=>v<b);return i<0?bounds.length:i}
function accumulate(a,r){
 if(!r||r.businessDate!==null||!['games','bb','rb','diff'].every(k=>Number.isSafeInteger(r[k]))||r.games<0||r.bb<0||r.rb<0)return;
 a.count++;for(const k of ['games','bb','rb','diff'])a[k]+=r[k];if(r.diff>0)a.positive++;if(r.diff===0)a.zero++;
 a.diffBins[bin(r.diff,diffBounds)]++;a.gameBins[bin(r.games,gameBounds)]++;
}
function metrics(a){return {...a,avgDiff:a.count?a.diff/a.count:null,avgGames:a.count?a.games/a.count:null,positiveRate:a.count?100*a.positive/a.count:null,combinedRate:a.games>0&&a.bb+a.rb>0?a.games/(a.bb+a.rb):null}}
function withSummary(db,store){
 const total=accumulator(),groups=new Map(),byNo=new Map();
 for(const row of db.prepare('SELECT body FROM machines WHERE store_id=?').all(store.id)){
  const m=JSON.parse(row.body),key=JSON.stringify([m.family,m.sourceMachineName]);
  if(!groups.has(key))groups.set(key,{name:m.sourceMachineName,family:m.family,machines:0,acc:accumulator()});
  const g=groups.get(key),a=accumulator();g.machines++;
  for(const r of m.rows??[]){accumulate(total,r);accumulate(g.acc,r);accumulate(a,r)}
  byNo.set(m.tableNo,metrics(a));
 }
 return {...store,machines:store.machines.map(m=>({...m,statistics:byNo.get(m.tableNo)??metrics(accumulator())})),statistics:{...metrics(total),groups:[...groups.values()].map(g=>({name:g.name,family:g.family,machines:g.machines,...metrics(g.acc)})).sort((a,b)=>b.machines-a.machines||a.name.localeCompare(b.name)),diffBounds,gameBounds}};
}
export function observationDetail(file,root,id,no=null){
 if(!/^pia:[0-9]+$/.test(id)||no!==null&&!/^\d{1,12}$/.test(no))return null;
 return withDb(file,root,db=>{
 const r=db.prepare('SELECT body FROM stores WHERE id=?').get(id);if(!r)return null;
 const store=JSON.parse(r.body);
 if(no===null)return {store:withSummary(db,store)};
 const m=db.prepare('SELECT body FROM machines WHERE store_id=? AND no=?').get(id,no);return m?{store:summary(store),machine:JSON.parse(m.body)}:null;
 },null)
}
