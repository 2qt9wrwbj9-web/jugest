"""Read-only evidence detail, shared-scale hysteresis and wake-lock lifecycle."""
import argparse,importlib.util,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
def check(browser,url,out):
 c=browser.new_context(viewport={'width':874,'height':402},has_touch=True,is_mobile=True,reduced_motion='reduce',service_workers='block')
 # Controlled API double: verify lifecycle independently of machine/OS policy.
 c.add_init_script("""(()=>{let hidden=false,requests=[],locks=[],pending=[];Object.defineProperty(document,'hidden',{get:()=>hidden});window.wakeProbe={requests,locks,pending,setHidden(v){hidden=v;document.dispatchEvent(new Event('visibilitychange'))},hold:false,deny:false,resolve(){pending.shift()?.()}};Object.defineProperty(navigator,'wakeLock',{value:{request(type){requests.push(type);return new Promise((resolve,reject)=>{const make=()=>{if(wakeProbe.deny){reject(new Error('denied'));return}const l=new EventTarget();l.released=false;l.release=async()=>{if(!l.released){l.released=true;l.dispatchEvent(new Event('release'))}};locks.push(l);resolve(l)};if(wakeProbe.hold)pending.push(make);else make()})}}})})()""")
 def route(r):
  if not r.request.url.startswith(url):r.abort();return
  if r.request.url.endswith('/app-v510.css'):
   response=r.fetch();css=response.text()
   for name,value in zip(('left','right','bottom'),(62,62,21)):css=re.sub(r'env\(safe-area-inset-'+name+r'(?:,\s*0px)?\)',f'{value}px',css)
   r.fulfill(response=response,body=css)
  else:r.continue_()
 c.route('**/*',route);p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url,wait_until='networkidle');e=p.locator('jugest-app').locator
 e('.bottom-nav [data-workspace=live]').click();e('[data-action=live-judge]').first.click()
 e('[data-judge-g]').fill('8120')
 for k,v in {'grape':'1398','cherry':'217','b0':'18','bc':'12','r0':'16','rc':'9'}.items():e(f'[data-judge-metric="{k}"]').fill(v)
 e('[data-judge-g]').blur()
 p.wait_for_selector('[data-evidence-state=ready]')
 initial=e('[data-evidence-scale]').inner_text()
 e('[data-judge-metric="bc"]').fill('13');p.wait_for_selector('[data-evidence-state=ready]');assert e('[data-evidence-scale]').inner_text()==initial
 e('[data-judge-metric="bc"]').fill('12');p.wait_for_selector('[data-evidence-state=ready]')
 results=p.evaluate("""()=>{const b=window.JUGEST_CORE_BRIDGE,results=[];for(const m of b.getJudgeState().machines){b.setJudgeMachine(m.key);b.setJudgeG(8120);for(const d of b.getJudgeState().defs){b.setJudgeMetric(d.id,({grape:1398,cherry:217,b0:18,bc:12,bu:3,r0:16,rc:9,ru:2,big:33,reg:27})[d.id]??0);b.setJudgeMetricEnabled(d.id,true)}const j=b.getJudgeState(),snapshot=JSON.stringify(j);for(const d of j.defs){const z=b.getJudgeEvidenceDetail(j,d.id);if(!z||z.rows.length!==6||JSON.stringify(b.getJudgeState())!==snapshot)throw Error('detail state');for(const x of j.defs)b.setJudgeMetricEnabled(x.id,x.id===d.id);const single=b.getJudgeState();for(const x of j.defs)b.setJudgeMetricEnabled(x.id,x.id!==d.id);const excluded=b.getJudgeState();for(const x of j.defs)b.setJudgeMetricEnabled(x.id,x.enabled);if(Math.abs(z.singleES-single.expectedSetting)>1e-12||Math.abs(z.excludedES-excluded.expectedSetting)>1e-12||z.rows.some((r,i)=>Math.abs(r.singleProbability-single.q[i])>1e-12||Math.abs(r.expectedCount-j.G*r.probability)>1e-12||Math.abs(r.difference-(d.value-r.expectedCount))>1e-12))throw Error('detail parity');results.push(m.key+':'+d.id)}}return results}""")
 # Restore a normal fixture through UI after independent bridge exercise.
 p.evaluate("()=>{const b=window.JUGEST_CORE_BRIDGE;b.setJudgeMachine('my');b.setJudgeG(8120);for(const d of b.getJudgeState().defs){b.setJudgeMetric(d.id,({grape:1398,cherry:217,b0:18,bc:12,bu:0,r0:16,rc:9,ru:0})[d.id]);b.setJudgeMetricEnabled(d.id,true)}document.querySelector('jugest-app').refreshFromBridge()}")
 p.wait_for_selector('[data-evidence-state=ready]')
 e('[data-evidence-row="r0"]').click();dialog=e('.live-evidence-dialog');assert dialog.is_visible()
 assert '1/507.50' in dialog.inner_text() and dialog.locator('tbody tr').count()==6
 if out:out.mkdir(parents=True,exist_ok=True);p.screenshot(path=out/'detail.png')
 e('[data-evidence-close]').click();assert dialog.count()==0
 assert p.evaluate("()=>wakeProbe.requests.length")==0
 e('[data-vps-settings-gear]').click();e('[data-live-wake-toggle]').check();assert p.evaluate("()=>wakeProbe.requests.length")==0
 e('[data-vps-settings-close]').click();p.wait_for_function('wakeProbe.locks.length===1');assert p.evaluate("()=>!wakeProbe.locks[0].released")
 p.evaluate('()=>wakeProbe.setHidden(true)');p.wait_for_function('wakeProbe.locks[0].released')
 p.evaluate('()=>wakeProbe.setHidden(false)');p.wait_for_function('wakeProbe.locks.length===2')
 e('.bottom-nav [data-workspace=home]').click();p.wait_for_function('wakeProbe.locks[1].released')
 p.evaluate('()=>wakeProbe.hold=true');e('.bottom-nav [data-workspace=live]').click();e('[data-action=live-judge]').first.click();p.wait_for_function('wakeProbe.pending.length===1')
 e('.bottom-nav [data-workspace=home]').click();p.evaluate('()=>wakeProbe.resolve()');p.wait_for_function('wakeProbe.locks.length===3&&wakeProbe.locks[2].released')
 p.evaluate('()=>wakeProbe.hold=false');e('.bottom-nav [data-workspace=live]').click();e('[data-action=live-judge]').first.click();p.wait_for_function('wakeProbe.locks.length===4')
 e('[data-vps-settings-gear]').click();p.wait_for_function('wakeProbe.locks[3].released');e('[data-live-wake-toggle]').uncheck();e('[data-vps-settings-close]').click();assert p.evaluate("()=>localStorage.getItem('jugest:live-screen-wake:v1')==='0'")
 assert not errors,errors
 c.close();return {'detailCases':len(results),'scaleStable':True,'wakeLifecycle':True,'errors':errors}
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);a.add_argument('--evidence',type=Path);args=a.parse_args()
 with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path);print(json.dumps(check(b,url,args.evidence),ensure_ascii=False),flush=True);b.close()
