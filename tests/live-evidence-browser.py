"""Compare attribution against every subset of the authoritative live engine."""
import argparse,importlib.util,json
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
def check(browser,url):
 c=browser.new_context(viewport={'width':874,'height':402},has_touch=True,is_mobile=True,reduced_motion='reduce',service_workers='block')
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
 p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url,wait_until='networkidle');p.wait_for_function('!!window.JUGEST_CORE_BRIDGE')
 result=p.evaluate("""()=>{const b=window.JUGEST_CORE_BRIDGE,results=[],fail=m=>{throw Error(m)};
 const keys=b.getJudgeState().machines.map(m=>m.key);
 for(const key of keys)for(let caseNo=0;caseNo<4;caseNo++){
  b.setJudgeMachine(key);b.setJudgeG(8120);
  for(const [i,d] of b.getJudgeState().defs.entries()){
   const counts={grape:1398,cherry:217,b0:18,bc:caseNo===1?24:12,r0:caseNo===1?8:16,rc:9,bu:caseNo===2?3:0,ru:caseNo===2?2:0,big:30,reg:25};
   b.setJudgeMetric(d.id,counts[d.id]??0);b.setJudgeMetricEnabled(d.id,caseNo!==3||i!==0);
  }
  const j=b.getJudgeState(),snapshot=JSON.stringify(j),t=performance.now(),out=b.getJudgeEvidence(j),ms=performance.now()-t;
  if(JSON.stringify(b.getJudgeState())!==snapshot||!out)fail('state mutation or no result '+key);
  if(JSON.stringify(j)!==snapshot)fail('snapshot mutation');
  const ds=j.defs.filter(d=>d.enabled),n=ds.length,all=(1<<n)-1,tab=[],fact=[1];for(let i=1;i<=n;i++)fact.push(fact[i-1]*i);
  for(let mask=0;mask<=all;mask++){for(let i=0;i<n;i++)b.setJudgeMetricEnabled(ds[i].id,!!(mask&(1<<i)));tab.push(b.getJudgeState().expectedSetting)}
  for(const d of j.defs)b.setJudgeMetricEnabled(d.id,d.enabled);
  const expected=ds.map((d,i)=>{let v=0;for(let m=0;m<=all;m++){if(m&(1<<i))continue;const k=m.toString(2).replace(/0/g,'').length;v+=fact[k]*fact[n-k-1]/fact[n]*(tab[m|(1<<i)]-tab[m])}return v});
  if(Math.abs(j.expectedSetting-out.expectedSetting)>1e-12||Math.abs(out.baseline-3.5)>1e-12)fail('baseline/ES');
  if(Math.abs(out.rows.reduce((a,r)=>a+(r.value??0),0)+out.baseline-j.expectedSetting)>1e-12)fail('sum');
  ds.forEach((d,i)=>{if(Math.abs(out.rows.find(r=>r.id===d.id).value-expected[i])>1e-12)fail('subset parity')});
  j.defs.filter(d=>!d.enabled).forEach(d=>{if(out.rows.find(r=>r.id===d.id).value!==null)fail('disabled')});
  results.push({machine:key,caseNo,ms,subsets:out.subsets,es:j.expectedSetting,rows:key==='my'?out.rows:undefined})
 }
 b.setJudgeMachine('my');b.setJudgeG(0);if(b.getJudgeEvidence(b.getJudgeState())!==null)fail('zero G');
 b.setJudgeG(1);if(b.getJudgeEvidence(b.getJudgeState())!==null)fail('invalid G');
 b.setJudgeG(8120);for(const d of b.getJudgeState().defs)b.setJudgeMetricEnabled(d.id,false);const empty=b.getJudgeEvidence(b.getJudgeState());if(empty.subsets!==1||empty.rows.some(r=>r.value!==null)||Math.abs(empty.expectedSetting-3.5)>1e-12)fail('empty');
 return results}""")
 assert not errors,errors
 c.close();return result
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);args=a.parse_args()
 with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path);print(json.dumps(check(b,url),ensure_ascii=False),flush=True);b.close()
