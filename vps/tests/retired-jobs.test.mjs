import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDatabase} from '../src/db.mjs';
import {migrate} from '../src/schema.mjs';
import {enqueueJob,getJob} from '../src/queue.mjs';
import {Coordinator} from '../src/coordinator.mjs';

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
