from pathlib import Path
import sys,time,json,statistics
from playwright.sync_api import sync_playwright
from observe import seed,frame,url,stage
def med(a):return round(statistics.median(a),2)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox']);a={k:[] for k in ['firstPaint','homeReady','judge','input','storeOpen','cell','filter','sameCell','readDay','matrixNodes']}
 for i in range(5):
  c=b.new_context(viewport={'width':390,'height':844},locale='ja-JP',timezone_id='Asia/Tokyo');p=c.new_page()
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
  p.add_init_script("""(()=>{const watch=()=>{const e=document.querySelector('jugest-app')?.shadowRoot?.querySelector('.bottom-nav');if(e&&getComputedStyle(e).visibility==='visible'){window.homeReady=performance.now()}else requestAnimationFrame(watch)};requestAnimationFrame(watch)})()""")
  p.goto(url,wait_until='networkidle');p.wait_for_function('window.homeReady!==undefined')
  a['firstPaint'].append(p.evaluate("performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0"));a['homeReady'].append(p.evaluate("homeReady"))
  seed(p,64,14);p.wait_for_timeout(200)
  d=p.evaluate("""async ()=>{const app=document.querySelector('jugest-app'),b=app.bridge(),r=app.shadowRoot;const frame=()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(d)));const measure=async fn=>{const t=performance.now();fn();await frame();return performance.now()-t};
  app.navigate('judgement');app.acceptMachineRows([{machine:'my',games:'5240',bb:'21',rb:'19',diff:'740'}]);await frame();
  const judge=await measure(()=>r.querySelector('[data-observed-action="judge"]').click());
  const field=r.querySelector('[data-observed-field="games"]');let t=performance.now();field.value='5310';field.dispatchEvent(new Event('input',{bubbles:true}));const input=performance.now()-t;
  const storeOpen=await measure(()=>app.handleAction('store-data'));await new Promise(d=>setTimeout(d,180));
  const first=r.querySelector('[data-vps-matrix-cell]');if(!first)throw new Error('missing matrix');
  const nodes=r.querySelectorAll('[data-vps-matrix-cell]').length;
  const cell=await measure(()=>first.click());const sameCell=first.isConnected;
  const q=r.querySelector('[data-vps-matrix-search]');const filter=await measure(()=>{q.value='201';q.dispatchEvent(new Event('input',{bubbles:true}))});
  const key=app.state.activeStore;const readDay=b.getStoreDates(key,30).length;
  return {judge,input,storeOpen,cell,filter,sameCell,readDay,matrixNodes:nodes}}""")
  for k,v in d.items():a[k].append(v)
  print(stage,i,d,flush=True);c.close()
 b.close()
 out={'samples':a,'medians':{k:med(v) for k,v in a.items()},'rows':64,'days':14,'runs':5}
 Path('evidence/'+stage+'-perf.json').write_text(json.dumps(out,indent=2))
