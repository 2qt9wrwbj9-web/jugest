import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDatabase} from '../src/db.mjs';
import {migrate} from '../src/schema.mjs';
import {enqueueJob,getJob} from '../src/queue.mjs';
import {Coordinator} from '../src/coordinator.mjs';
import {purgeRetiredData} from '../src/retired-jobs.mjs';

const AT='2026-12-24T00:00:00.000Z';
const add=(db,type,key)=>enqueueJob(db,{type,priority:80,idempotencyKey:key,payload:{},sizeClass:'small',estimatedLeaseMiB:64,createdAtIso:AT});

test('waiting jobs of a retired type are cancelled before anything is started; other jobs still run',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'jugest-retired-')),db=openDatabase(join(dir,'jugest.sqlite'));migrate(db);
  try{
    const old=[add(db,'HISTORICAL_COMPARE','a'),add(db,'HISTORICAL_COMPARE','b'),add(db,'HISTORICAL_COMPARE','c')],keep=add(db,'SHADOW_PREDICT','d');
    db.prepare("UPDATE jobs SET state='running',lease_owner='gone' WHERE id=?").run(old[1].id);
    db.prepare("UPDATE jobs SET state='retry_wait' WHERE id=?").run(old[2].id);
    const started=[];
    const memoryReader=()=>({effectiveLimitMiB:4096,effectiveAvailableMiB:3500,usedRatio:.1,swapUsedRatio:0,swapFreeMiB:4096,psiSomeAvg10:0});
    const spawnChild=options=>{started.push(options.job.type);return {on(){},once(){},kill(){return true}}};
    const c=new Coordinator({db,memoryReader,spawnChild,clock:()=>new Date(AT)});
    await c.tick();
    assert.deepEqual(old.map(job=>getJob(db,job.id).state),['cancelled','cancelled','cancelled']);
    assert.ok(!started.includes('HISTORICAL_COMPARE'));
    assert.notEqual(getJob(db,keep.id).state,'cancelled');
  }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});

test('stored results of the retired comparison are removed in small steps without touching store data',()=>{
  const dir=mkdtempSync(join(tmpdir(),'jugest-retired-')),db=openDatabase(join(dir,'jugest.sqlite'));migrate(db);
  try{
    db.prepare('INSERT INTO stores(id,name,source_metadata_json,created_at,updated_at) VALUES(?,?,?,?,?)').run('s1','店','{}',AT,AT);
    db.exec(`CREATE TABLE historical_comparison_runs(id INTEGER PRIMARY KEY,store_id TEXT REFERENCES stores(id) ON DELETE CASCADE);
      CREATE TABLE historical_comparison_snapshot_days(run_id INTEGER,business_date TEXT,payload_json TEXT,PRIMARY KEY(run_id,business_date),FOREIGN KEY(run_id) REFERENCES historical_comparison_runs(id) ON DELETE CASCADE);
      CREATE TABLE historical_comparison_days(run_id INTEGER,target_date TEXT,PRIMARY KEY(run_id,target_date),FOREIGN KEY(run_id) REFERENCES historical_comparison_runs(id) ON DELETE CASCADE);
      INSERT INTO historical_comparison_runs VALUES(1,'s1'),(2,'s1');`);
    const snap=db.prepare('INSERT INTO historical_comparison_snapshot_days VALUES(?,?,?)'),day=db.prepare('INSERT INTO historical_comparison_days VALUES(?,?)');
    for(let i=0;i<60;i++){snap.run(1+i%2,'d'+i,'{}');day.run(1+i%2,'d'+i)}
    const old=add(db,'HISTORICAL_COMPARE','a'),keep=add(db,'SHADOW_PREDICT','b');
    db.prepare("INSERT INTO job_runs(job_id,attempt,owner,started_at) VALUES(?,1,'x',?),(?,1,'x',?)").run(old.id,AT,keep.id,AT);
    let steps=0,last;do{last=purgeRetiredData(db);steps+=1;assert.ok(last.removed<=500);if(steps===1)assert.equal(last.removed,25)}while(!last.done&&steps<50);
    assert.ok(last.done);
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'historical_comparison%'").get().n,0);
    assert.equal(getJob(db,old.id),null);assert.ok(getJob(db,keep.id));
    assert.equal(db.prepare('SELECT count(*) n FROM job_runs').get().n,1);
    assert.equal(db.prepare('SELECT count(*) n FROM stores').get().n,1);
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
    migrate(db);assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'historical_comparison%'").get().n,0);
  }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});
