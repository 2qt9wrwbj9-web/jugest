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
export function observationDetail(file,root,id,no=null){
 if(!/^pia:[0-9]+$/.test(id)||no!==null&&!/^\d{1,12}$/.test(no))return null;
 return withDb(file,root,db=>{
 const r=db.prepare('SELECT body FROM stores WHERE id=?').get(id);if(!r)return null;
 const store=JSON.parse(r.body);
 if(no===null)return {store};
 const m=db.prepare('SELECT body FROM machines WHERE store_id=? AND no=?').get(id,no);return m?{store:summary(store),machine:JSON.parse(m.body)}:null;
 },null)
}
