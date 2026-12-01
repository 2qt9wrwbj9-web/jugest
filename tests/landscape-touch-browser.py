"""Verify all live counter definitions, geometry and live update behavior."""
import argparse,importlib.util,json
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
def check(browser,url,w,h,evidence,insets=(0,0,0)):
 c=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=True,is_mobile=True,reduced_motion='reduce',service_workers='block')
 errors=[];blocked=[]
 def route(r):
  if r.request.url.startswith(url):
   if r.request.url.endswith('/app-v510.css') and any(insets):
    import re
    response=r.fetch();css=response.text()
    for name,value in zip(('left','right','bottom'),insets):
     css=re.sub(r'env\(safe-area-inset-'+name+r'(?:,\s*0px)?\)',f'{value}px',css)
    r.fulfill(response=response,body=css)
   else:r.continue_()
  else:blocked.append(r.request.url);r.abort()
 c.route('**/*',route);p=c.new_page();p.set_default_timeout(8000);p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url,wait_until='networkidle');e=p.locator('jugest-app').locator
 e('.bottom-nav [data-workspace=live]').click();e('[data-action=live-judge]').first.click()
 machines=p.evaluate('()=>window.JUGEST_CORE_BRIDGE.getJudgeState().machines.map(m=>m.key)')
 def frame():ui.two_frames(p)
 def reset():
  e('.view').evaluate('v=>{v.scrollTop=0;for(let x of v.querySelectorAll("*"))if(x.scrollHeight>x.clientHeight)x.scrollTop=0}')
  frame()
 def fully(s):
  z=e(s).first.evaluate("""e=>{let b=e.getBoundingClientRect(),x=b.left,y=b.top,r=b.right,d=b.bottom;for(let a=e.parentElement;a;a=a.parentElement){let p=a.getBoundingClientRect(),s=getComputedStyle(a);if(/auto|scroll|hidden|clip/.test(s.overflowY)){y=Math.max(y,p.top);d=Math.min(d,p.bottom)}if(/auto|scroll|hidden|clip/.test(s.overflowX)){x=Math.max(x,p.left);r=Math.min(r,p.right)}}return {width:b.width,height:b.height,fraction:Math.max(0,Math.min(innerWidth,r)-Math.max(0,x))*Math.max(0,Math.min(innerHeight,d)-Math.max(0,y))/Math.max(1,b.width*b.height)}}""")
  assert z['fraction']>=.98,(s,z,w,h)
  return z
 results=[]
 for m in machines:
  e('.judge-context-details>summary').click();e('[data-judge-machine]').select_option(m);frame()
  if e('.judge-context-details').get_attribute('open') is not None:e('.judge-context-details>summary').click()
  e('[data-judge-g]').fill('5240');reset()
  defs=p.evaluate('()=>window.JUGEST_CORE_BRIDGE.getJudgeState().defs.map(d=>d.id)')
  assert e('[data-judge-metric]').count()==len(defs)
  assert e('.metric-group').evaluate_all('a=>a.every(x=>!["auto","scroll"].includes(getComputedStyle(x).overflowY))')
  for k in defs:
   selector=f'[data-judge-metric="{k}"]';e(selector).fill('1234' if k=='grape' else '123')
  reset()
  before=[]
  for k in defs:
   for delta in ('-1','1'):
    s=f'[data-judge-step="{k}"][data-delta="{delta}"]';z=fully(s);assert z['width']>=43.5 and z['height']>=43.5,(m,s,z)
   fully(f'[data-judge-metric="{k}"]')
   width=e(f'[data-judge-metric="{k}"]').evaluate('''el=>{const s=getComputedStyle(el),ctx=document.createElement('canvas').getContext('2d');ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;return {text:ctx.measureText(el.value).width,available:el.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)}}''')
   assert width['text']<=width['available']+1,(m,k,width,w,h,insets)
   before.append(e(f'[data-judge-step="{k}"][data-delta="1"]').bounding_box())
  for k in defs:
   field=e(f'[data-judge-metric="{k}"]');old=int(field.input_value())
   e(f'[data-judge-step="{k}"][data-delta="1"]').tap();assert int(field.input_value())==old+1
   e(f'[data-judge-step="{k}"][data-delta="-1"]').tap();assert int(field.input_value())==old
  after=[e(f'[data-judge-step="{k}"][data-delta="1"]').bounding_box() for k in defs]
  assert before==after,(m,before,after)
  for s in ['[data-judge-g]','[data-judge-es]','[data-judge-p4]','[data-judge-p5]','[data-judge-p6]','[data-record-save-current=judge]']+[f'[data-judge-q="{i}"]' for i in range(6)]:fully(s)
  graph=e('.judge-result .live-compact-band').evaluate('''b=>{const s=getComputedStyle(b),r=b.getBoundingClientRect(),plot=b.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight);return {display:s.display,plot,rows:[...b.children].map(x=>({width:x.getBoundingClientRect().width,expected:parseFloat(x.style.width)*plot/100,percent:parseFloat(x.style.width),y:x.getBoundingClientRect().y}))}}''')
  assert graph['display']=='grid' and graph['plot']>45,graph
  q=p.evaluate('()=>window.JUGEST_CORE_BRIDGE.getJudgeState().q')
  assert all(abs(row['percent']-100*q[i])<.0002 for i,row in enumerate(graph['rows'])),(q,graph)
  assert all(abs(row['width']-row['expected'])<=1.1 for row in graph['rows']),graph
  assert all(graph['rows'][i]['y']>graph['rows'][i-1]['y'] for i in range(1,6)),graph
  for i in range(6):fully(f'[data-judge-q="{i}"]')
  key=defs[0];switch=e(f'[data-judge-enable="{key}"]');old=switch.is_checked();switch.evaluate('e=>e.click()');frame();assert switch.is_checked()!=old;switch.evaluate('e=>e.click()');frame();assert switch.is_checked()==old
  reset()
  for i in range(3):fully(f'[data-live-bonus-rate="{i}"]')
  rates=p.evaluate("""()=>{let j=window.JUGEST_CORE_BRIDGE.getJudgeState(),v=Object.fromEntries(j.defs.map(d=>[d.id,d.value]));let b=(v.big||0)+(v.b0||0)+(v.bc||0)+(v.bu||0),r=(v.reg||0)+(v.r0||0)+(v.rc||0)+(v.ru||0);return [b,r,b+r].map(n=>'1/'+(j.G/n).toFixed(2))}""")
  assert [e(f'[data-live-bonus-rate="{i}"]').inner_text() for i in range(3)]==rates
  if evidence:
   evidence.mkdir(parents=True,exist_ok=True);p.screenshot(path=evidence/(m+'.png'))
  results.append(dict(machine=m,count=len(defs),allControlsVisible=True,positionsStable=True,chartMatchesProbabilities=True))
 assert not errors and not blocked,(errors,blocked)
 c.close();return dict(width=w,height=h,machines=results,errors=errors,insets=insets)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);a.add_argument('--sizes',default='667x375,874x402,932x430');a.add_argument('--evidence',type=Path);a.add_argument('--insets',default='0,0,0');args=a.parse_args()
 with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path)
  for size in args.sizes.split(','):
   w,h=map(int,size.split('x'));print(json.dumps(check(b,url,w,h,args.evidence/size if args.evidence else None,tuple(map(int,args.insets.split(',')))),ensure_ascii=False),flush=True)
  b.close()
