import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {observationDetail,observationStores} from '../src/pia-observations.mjs';
test('undated statistics use observed rows, correct denominators and bins',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pia-summary-')),file=join(dir,'test.sqlite');
 try{
 const db=new DatabaseSync(file);db.exec('CREATE TABLE stores(id TEXT PRIMARY KEY,name TEXT,body TEXT);CREATE TABLE machines(store_id TEXT,no TEXT,body TEXT,PRIMARY KEY(store_id,no))');
 const machines=[{tableNo:'1',sourceMachineName:'マイジャグラー',family:'juggler',historyCount:3},{tableNo:'2',sourceMachineName:'マイジャグラー',family:'juggler',historyCount:0},{tableNo:'3',sourceMachineName:'ハナハナ',family:'hana',historyCount:1}];
 db.prepare('INSERT INTO stores VALUES(?,?,?)').run('pia:1','PIA検証',JSON.stringify({id:'pia:1',name:'PIA検証',dateConfirmed:false,machines}));
 const rows=[[{games:0,bb:0,rb:0,diff:0,businessDate:null},{games:1000,bb:3,rb:2,diff:-1000,businessDate:null},{games:3000,bb:12,rb:8,diff:3000,businessDate:null}],[],[{games:6000,bb:20,rb:20,diff:-3000,businessDate:null}]];
 for(let i=0;i<machines.length;i++)db.prepare('INSERT INTO machines VALUES(?,?,?)').run('pia:1',machines[i].tableNo,JSON.stringify({...machines[i],rows:rows[i]}));db.close();
 const store=observationDetail(file,'/opt', 'pia:1').store,a=store.statistics;assert.equal(a.count,4);assert.equal(a.games,10000);assert.equal(a.avgDiff,-250);assert.equal(a.positiveRate,25);assert.equal(a.combinedRate,10000/65);assert.deepEqual(a.diffBins,[0,1,1,1,0,1]);assert.deepEqual(a.gameBins,[1,1,1,1,0]);assert.equal(a.groups.length,2);assert.equal(store.machines[1].statistics.avgDiff,null);assert.equal(store.machines[1].statistics.combinedRate,null);assert.equal(observationStores(file,'/opt')[0].statistics,undefined);assert.deepEqual(observationDetail(file,'/opt','pia:1','1').machine.rows,rows[0]);assert.equal(observationDetail(file,'/opt','invalid'),null);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
