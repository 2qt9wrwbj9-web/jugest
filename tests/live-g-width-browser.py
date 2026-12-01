"""Verify the actual number input fits 1–5 digits without moving other panels."""
import argparse,importlib.util,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
def check(browser,url,w,h,insets,out):
 c=browser.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,device_scale_factor=1,reduced_motion='reduce',service_workers='block')
 def route(r):
  if not r.request.url.startswith(url):r.abort();return
  if r.request.url.endswith('/app-v510.css'):
   response=r.fetch();css=response.text()
   for name,value in zip(('left','right','bottom'),insets):
    css=re.sub(r'env\(safe-area-inset-'+name+r'(?:,\s*0px)?\)',f'{value}px',css)
   r.fulfill(response=response,body=css)
  else:r.continue_()
 c.route('**/*',route);p=c.new_page();p.goto(url,wait_until='networkidle');e=p.locator('jugest-app').locator
 e('.bottom-nav [data-workspace=live]').click();e('[data-action=live-judge]').first.click();ui.two_frames(p)
 f=e('[data-judge-g]');results=[]
 def geom():return [e(s).bounding_box() for s in ('.judge-counter-groups','.judge-result')]
 for n in ['1','2711','9999','12345']:
  f.fill(n);f.blur();ui.two_frames(p)
  z=f.evaluate("""el=>{const s=getComputedStyle(el),ctx=document.createElement('canvas').getContext('2d');ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;const b=el.getBoundingClientRect(),l=el.parentElement.getBoundingClientRect();return {value:el.value,text:ctx.measureText(el.value).width,available:el.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),width:b.width,gap:b.left-el.previousElementSibling.getBoundingClientRect().right,rightGap:l.right-b.right,font:s.fontSize}}""")
  assert z['value']==n and z['available']>=z['text']+1,(w,h,insets,z)
  assert z['gap']<=4 and abs(z['rightGap'])<=2,z
  results.append(z)
 before=geom()
 # Compare the surrounding geometry to the previous CSS in the same document.
 e('.judge-screen').evaluate("""el=>{const root=el.getRootNode(),style=document.createElement('style');style.id='test-old-g';style.textContent='.judge-compact:not(:has(.judge-context-details[open]))>.judge-g{padding-inline:5px}.judge-compact:not(:has(.judge-context-details[open]))>.judge-g label{display:flex;gap:4px}.judge-compact:not(:has(.judge-context-details[open]))>.judge-g input{font-size:17px;padding:4px}';root.append(style)}""")
 ui.two_frames(p);after=geom();assert before==after,(before,after)
 e('.judge-screen').evaluate("el=>el.getRootNode().querySelector('#test-old-g').remove()")
 f.fill('2711');f.blur();ui.two_frames(p)
 if out:out.mkdir(parents=True,exist_ok=True);p.screenshot(path=out/f'{w}x{h}.png')
 c.close();return dict(width=w,height=h,insets=insets,values=results,panelsUnchanged=True)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);a.add_argument('--evidence',type=Path);args=a.parse_args()
 with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path)
  for w,h,insets in [(667,375,(0,0,0)),(844,390,(48,48,21)),(874,402,(62,62,21)),(932,430,(0,0,0))]:
   print(json.dumps(check(b,url,w,h,insets,args.evidence),ensure_ascii=False),flush=True)
  b.close()
