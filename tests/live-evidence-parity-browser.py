"""Compare actual deployed predecessor and candidate through their production-shaped bridges."""
import argparse,importlib.util,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
def collect(browser,url):
 c=browser.new_context(service_workers='block');c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort());p=c.new_page();p.goto(url,wait_until='networkidle')
 result=p.evaluate("""()=>{let b=window.JUGEST_CORE_BRIDGE,out=[],seed=9184;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};for(const m of b.getJudgeState().machines){b.setJudgeMachine(m.key);for(let i=0;i<64;i++){const G=i===0?0:i===1?1:Math.floor(rnd()*10000)+1;b.setJudgeG(G);for(const d of b.getJudgeState().defs){const scale=d.id==='grape'?6:d.id==='cherry'?38:400;b.setJudgeMetric(d.id,Math.floor(G/scale*rnd()*2));b.setJudgeMetricEnabled(d.id,rnd()>.3)}const j=b.getJudgeState();out.push({machine:j.machine,G:j.G,q:j.q,expectedSetting:j.expectedSetting,p4:j.p4,p5:j.p5,p6:j.p6,warning:j.warning})}}return out}""")
 c.close();return result
def verify_ui(browser,url,out):
 c=browser.new_context(viewport={'width':874,'height':402},has_touch=True,is_mobile=True,reduced_motion='reduce',service_workers='block')
 def route(r):
  if not r.request.url.startswith(url):r.abort();return
  if r.request.url.endswith('/app-v510.css'):
   response=r.fetch();css=response.text()
   for name,value in zip(('left','right','bottom'),(62,62,21)):css=re.sub(r'env\(safe-area-inset-'+name+r'(?:,\s*0px)?\)',f'{value}px',css)
   r.fulfill(response=response,body=css)
  else:r.continue_()
 c.route('**/*',route);p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url,wait_until='networkidle');e=p.locator('jugest-app').locator;e('.bottom-nav [data-workspace=live]').click();e('[data-action=live-judge]').first.click()
 e('[data-judge-g]').fill('8120')
 for k,v in {'grape':'1398','cherry':'217','b0':'18','bc':'12','r0':'16','rc':'9'}.items():e(f'[data-judge-metric="{k}"]').fill(v)
 e('[data-judge-g]').blur()
 def ready():p.wait_for_selector('[data-evidence-state=ready]')
 def verify():
  ready()
  actual=p.evaluate("""()=>{const b=window.JUGEST_CORE_BRIDGE,j=b.getJudgeState(),q=b.getJudgeEvidence(j),r=document.querySelector('jugest-app').shadowRoot;const scale=Number(r.querySelector('[data-evidence-scale]').textContent.slice(1));return q.rows.map(d=>{const el=r.querySelector('[data-evidence-row="'+d.id+'"]'),bar=el.querySelector('i'),v=d.value;return {id:d.id,display:el.querySelector('b').textContent,expected:v===null?'無効':(Math.abs(v)<.005?'0.00':(v>0?'+':'')+v.toFixed(2)),width:parseFloat(bar.style.width),expectedWidth:Math.abs(v??0)/scale*50,sign:el.dataset.sign}})}""")
  assert all(x['display']==x['expected'] and abs(x['width']-x['expectedWidth'])<1e-4 for x in actual),actual
  return actual
 initial=verify()
 for s in ['.live-evidence','.live-bonus-summary','.live-compact-distribution','[data-record-save-current=judge]']:
  z=e(s).evaluate("""el=>{const r=el.getBoundingClientRect(),p=el.closest('.judge-result')?.getBoundingClientRect();return {x:r.left,y:r.top,right:r.right,bottom:r.bottom,visible:r.bottom<=innerHeight&&(!p||r.bottom<=p.bottom+1)}}""")
  assert z['visible'],(s,z)
 if out:out.mkdir(parents=True,exist_ok=True);p.screenshot(path=out/'8120-sample.png')
 e('[data-judge-metric="bc"]').fill('24');e('[data-judge-metric="r0"]').fill('8');extreme=verify()
 assert next(x for x in extreme if x['id']=='r0')['display']=='-2.00'
 e('[data-judge-enable="grape"]').evaluate('el=>el.click()');verify()
 e('[data-judge-g]').fill('0');assert e('[data-live-evidence]').get_attribute('data-evidence-state')=='unavailable'
 e('[data-judge-g]').fill('1');assert e('[data-live-evidence]').get_attribute('data-evidence-state')=='unavailable'
 e('[data-judge-g]').fill('8120');verify()
 # Latest input wins; no stale graph after a burst or navigation.
 for v in ('8121','8122','8123'):e('[data-judge-g]').fill(v)
 verify()
 assert not errors,errors
 c.close();return {'initial':initial,'extreme':extreme,'latestInput':True,'invalidAndDisabled':True,'errors':errors}
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);a.add_argument('--baseline',type=Path,required=True);a.add_argument('--evidence',type=Path);args=a.parse_args()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path)
  with ui.local_server(args.baseline) as url:old=collect(b,url)
  with ui.local_server(ui.ROOT) as url:new=collect(b,url);assert old==new;print(json.dumps({'exactLiveParity':len(old),'ui':verify_ui(b,url,args.evidence)},ensure_ascii=False),flush=True)
  b.close()
