// Compare complete outputs with a checkout of the November production baseline.
// No live API or production data is used.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {boot} from './helpers/runtime.mjs';
import {buildPachinkoRotationRanking} from '../pachinko-rotation-ranking.mjs';

const base='1f8c29fc458f34e11e546fb57944d0fc31db98a5';
const root=process.cwd();
const snapshot=mkdtempSync(path.join(tmpdir(),'jugest-ui-reference-'));
const files=['machine-names.js','index.html','core-v510.js','judgement-model.js','judgement-view.js',
  'group-judge.js','group-judge-view.js','hanahana-judge.js','missing-inference.js','sync-core.js','pachinko-rotation-ranking.mjs'];
const counts={};
function equal(label,a,b){
  assert.deepEqual(structuredClone(a),structuredClone(b),label);
  counts[label]=(counts[label]||0)+1;
}
function fixedClockBoot(){
  const clock=`<script>
  const NativeDate=Date,instant=Date.UTC(2026,10,15);
  globalThis.Date=class extends NativeDate{
    constructor(...args){super(...(args.length?args:[instant]))}
    static now(){return instant}
  };
  let testSeed=137;Math.random=()=>((testSeed=Math.imul(testSeed,1664525)+1013904223>>>0)/4294967296);
  </script>`;
  return boot({loadApp:false,htmlSource:clock+readFileSync('index.html','utf8')});
}
try{
  for(const file of files)writeFileSync(path.join(snapshot,file),execFileSync('git',['show',base+':'+file],{maxBuffer:8*1024*1024}));
  process.chdir(snapshot);
  const old=await fixedClockBoot();
  const oldRanking=(await import(pathToFileURL(path.join(snapshot,'pachinko-rotation-ranking.mjs')))).buildPachinkoRotationRanking;
  process.chdir(root);
  const now=await fixedClockBoot();
  for(const runtime of [old,now]){
    const schedule=runtime.ctx.setTimeout;
    runtime.ctx.setTimeout=(fn,ms=0)=>ms===0?setTimeout(fn,0):schedule(fn,ms);
  }
  const keys=now.ctx.JUGESTJudgement.MACHINE_KEYS;
  equal('machine-list',now.bridge.getObservedJudgeMachines(),old.bridge.getObservedJudgeMachines());
  const differences=[undefined,null,'',0,-1800,2400,17500];
  for(const machine of keys){
    const grouped=[[],[]];
    for(let i=0;i<128;i++){
      const games=[1,50,500,1500,4000,8000,12500,100000][i%8];
      const bb=i%13===0?0:Math.floor(games*(2+i%10)/1400);
      const rb=i%17===0?0:Math.floor(games*(2+(i*3)%12)/1700);
      const input={machine,tableNo:String(200+i),games,bb,rb,diff:differences[i%differences.length]};
      const actual=now.bridge.judgeObservedMachine(input),reference=old.bridge.judgeObservedMachine(input);
      assert.equal(actual.ok,true);
      equal('observed-full-result',actual,reference);
      if(i>=4&&i<12){grouped[0].push({id:String(i),result:actual});grouped[1].push({id:String(i),result:reference})}
    }
    const group=now.ctx.JUGESTGroupJudge.analyze(grouped[0]);
    assert.equal(group.ok,true);
    equal('full-group-report',group,old.ctx.JUGESTGroupJudge.analyze(grouped[1]));
    for(const diff of ['',0,-800,900]){
      const input={machine,G:5200,B:19,R:17,D:diff,style:'random'};
      equal('reverse-state',now.bridge.getReverseState(input),old.bridge.getReverseState(input));
    }
  }
  for(const [scope,field,value] of [['live','startG',0],['live','currentG',4800],['live','big',19],['live','reg',15]]){
    equal('hana-state',now.bridge.setHanaField(scope,field,value),old.bridge.setHanaField(scope,field,value));
  }
  const shop='横浜テスト店';
  const dates=Array.from({length:45},(_,i)=>new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10));
  const days=dates.map((date,d)=>({date,machines:Array.from({length:12},(_,i)=>({machine:keys[i%keys.length],tableNo:String(i+301),
    games:4000+(i*71+d*27)%2600,bb:12+(i*13+d*5)%18,rb:11+(i*7+d*3)%16,diff:(i+d)%4?((i*719+d*259)%3601-1500):null}))}));
  const raw=JSON.stringify({format:'juggler-external-import-bulk',source:'ana-slo',capturedAt:'2026-11-15T00:00:00Z',days,shop});
  for(const {bridge} of [now,old]){
    const {preview}=await bridge.previewExternalJson(raw);
    await bridge.saveExternalJsonPreview(preview);
    bridge.setActiveStore(shop);
  }
  for(const date of dates)equal('store-day',now.bridge.getStoreDay(shop,date),old.bridge.getStoreDay(shop,date));
  for(const period of ['7','30','all']){
    const options={period,machine:''};
    const trend=await now.bridge.computeStoreTrend(shop,options);
    assert.equal(trend.rows.length,12);
    equal('store-trend',trend,await old.bridge.computeStoreTrend(shop,options));
  }
  for(const mode of ['getTodayPlan','getLegacyTodayPlan']){
    const args=[shop,'2026-11-15',{lottery:5,queue:30}];
    equal(mode,await now.bridge[mode](...args),await old.bridge[mode](...args));
  }
  const matrix={dates,records:days.flatMap(({date,machines},d)=>machines.map((m,i)=>({business_date:date,identity:m.tableNo,machine_no:m.tableNo,
    machine_model_key:i%2?'A':'B',sample_size:m.games,estimator_status:(i+d)%5?'verified':'provisional',estimated_k:15+(i+d)%7,candidate_k:19})))};
  for(const model of ['','A','B']){
    const ranked=buildPachinkoRotationRanking(matrix,{model});
    assert.ok(ranked.ranked.length);
    equal('pachinko-ranking',ranked,oldRanking(matrix,{model}));
  }
  console.log(JSON.stringify({base,counts},null,2));
}finally{
  process.chdir(root);
  rmSync(snapshot,{recursive:true,force:true});
}
