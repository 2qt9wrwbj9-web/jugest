"""Compare full-render baseline and partial update using real Chromium touch input."""
import argparse,importlib.util,json,statistics,re
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
def check(browser,url,updated):
 c=browser.new_context(viewport={'width':874,'height':402},has_touch=True,is_mobile=True,device_scale_factor=1,reduced_motion='no-preference',service_workers='block')
 def route(r):
  if not r.request.url.startswith(url):r.abort();return
  if r.request.url.endswith('/app-v510.css'):
   response=r.fetch();css=response.text()
   for name,value in zip(('left','right','bottom'),(62,62,21)):
    css=re.sub(r'env\(safe-area-inset-'+name+r'(?:,\s*0px)?\)',f'{value}px',css)
   r.fulfill(response=response,body=css)
  else:r.continue_()
 c.route('**/*',route);p=c.new_page();errors=[];p.on('pageerror',lambda err:errors.append(str(err)))
 p.goto(url,wait_until='networkidle');e=p.locator('jugest-app').locator
 e('.bottom-nav [data-workspace=live]').click();e('[data-action=live-judge]').first.click()
 e('[data-judge-g]').fill('8120')
 for k,v in {'grape':'1398','cherry':'217','b0':'18','bc':'12','r0':'16','rc':'9'}.items():e(f'[data-judge-metric="{k}"]').fill(v)
 p.evaluate("()=>document.querySelector('jugest-app').shadowRoot.activeElement?.blur()")
 e('.view').evaluate('v=>v.scrollTop=0');ui.two_frames(p)
 selector='[data-judge-step="grape"][data-delta="1"]'
 p.evaluate("""s=>{const app=document.querySelector('jugest-app'),root=app.shadowRoot;window.__touchProbe={durations:[],renders:0,original:root.querySelector(s),start:0};const render=app.render.bind(app);app.render=(...args)=>{window.__touchProbe.renders++;return render(...args)};root.addEventListener('click',e=>{if(e.target.closest('[data-judge-step]'))window.__touchProbe.start=performance.now()},true);root.addEventListener('click',e=>{if(e.target.closest('[data-judge-step]'))window.__touchProbe.durations.push(performance.now()-window.__touchProbe.start)})}""",selector)
 box=e(selector).bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
 cdp=c.new_cdp_session(p)
 def touch(kind):
  cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':y}] if kind=='touchStart' else []})
 touch('touchStart');ui.two_frames(p)
 style=e(selector).evaluate('x=>({transform:getComputedStyle(x).transform,filter:getComputedStyle(x).filter,touchAction:getComputedStyle(x).touchAction})')
 if updated:
  assert style['filter']!='none' and style['touchAction']=='manipulation',style
 touch('touchEnd')
 for _ in range(29):touch('touchStart');touch('touchEnd')
 ui.two_frames(p)
 count=int(e('[data-judge-metric="grape"]').input_value())
 report=p.evaluate("""s=>{let q=window.__touchProbe;return {durations:q.durations,renders:q.renders,sameNode:q.original===document.querySelector('jugest-app').shadowRoot.querySelector(s)}}""",selector)
 assert count==1428,(count,report)
 assert len(report['durations'])==30,report
 if updated:assert report['renders']==0 and report['sameNode'],report
 # Keyboard access, no increment on cancellation, all stats and graph reflect final state.
 if updated:
  touch('touchStart');touch('touchCancel');ui.two_frames(p);assert int(e('[data-judge-metric="grape"]').input_value())==1428
  e(selector).focus();p.keyboard.press('Enter');assert int(e('[data-judge-metric="grape"]').input_value())==1429
  assert e('[data-live-bonus-rate="0"]').inner_text()=='1/270.67'
 assert not errors,errors
 out=dict(updated=updated,count=count,renderCount=report['renders'],sameNode=report['sameNode'],medianHandlerMs=statistics.median(report['durations']),maxHandlerMs=max(report['durations']),pressStyle=style)
 c.close();return out
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);a.add_argument('--baseline',type=Path,required=True);args=a.parse_args()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path)
  for root,updated in [(args.baseline,False),(ui.ROOT,True)]:
   with ui.local_server(root) as url:print(json.dumps(check(b,url,updated),ensure_ascii=False),flush=True)
  b.close()
