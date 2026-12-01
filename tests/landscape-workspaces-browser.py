"""Verify a bounded landscape workspace and preserved access to controls."""
import argparse,importlib.util,json
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
SCREENS={'home':[],'judgement':[],'live':['live-judge','live-rev','live-move','live-compare','live-hana','live-hana-pickup'],'store':['store-data','store-trend','store-plan','store-analysis','store-replay','store-model'],'records':['records-log','records-calendar','records-analysis','records-strategy','records-stores'],'data':['data-collector','data-stores','data-import','data-sync','data-backup']}
def check(browser,url,w,h,out):
 c=browser.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,reduced_motion='reduce',service_workers='block')
 errors=[];blocked=[]
 def route(r):
  if r.request.url.startswith(url):r.continue_()
  else:blocked.append(r.request.url);r.abort()
 c.route('**/*',route);p=c.new_page();p.on('pageerror',lambda err:errors.append(str(err)));p.goto(url,wait_until='networkidle');ui.seed(p,ui.fixture());e=p.locator('jugest-app').locator
 records=[]
 def inspect(name):
  ui.two_frames(p)
  view=e('.view')
  box=view.bounding_box();assert box['height']<=h+1 and box['y']>=-1 and box['y']+box['height']<=h+1,(name,'workspace must fit viewport',box)
  assert p.evaluate('document.documentElement.scrollHeight<=innerHeight+1'),(name,'document scroll')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(name,'document overflow')
  assert e('.bottom-nav [aria-current="page"]').count()==1
  # Each visible control must be reachable by scrolling its own container.
  controls=e('.workspace button:visible,.workspace input:visible,.workspace select:visible,.workspace textarea:visible')
  for control in controls.all()[:8]:
   control.scroll_into_view_if_needed(timeout=5000)
   r=control.bounding_box();assert r and r['x']>=-1 and r['x']+r['width']<=w+1,(name,'control outside horizontal viewport',r)
  view.evaluate('v=>{v.scrollTop=0;v.querySelectorAll("*").forEach(e=>{if(e.scrollHeight>e.clientHeight&&["auto","scroll"].includes(getComputedStyle(e).overflowY))e.scrollTop=0})}')
  if out:
   out.mkdir(parents=True,exist_ok=True);p.screenshot(path=out/(name+'.png'))
  records.append({'screen':name,'viewScroll':view.evaluate('v=>Math.max(0,v.scrollHeight-v.clientHeight)')})
 for ws,acts in SCREENS.items():
  e(f'.bottom-nav [data-workspace="{ws}"]').click();inspect(ws)
  for a in acts:
   e(f'.bottom-nav [data-workspace="{ws}"]').click();e(f'[data-action="{a}"]').first.click();inspect(a)
 e('.bottom-nav [data-workspace="judgement"]').click()
 for k,v in {'games':'5240','bb':'21','rb':'19','diff':'740','tableNo':'217'}.items():e(f'[data-observed-field="{k}"]').fill(v)
 e('[data-observed-action=judge]').click();inspect('single-result')
 result=e('[data-observed-result]').inner_text()
 p.set_viewport_size({'width':h,'height':w});ui.two_frames(p);assert e('[data-observed-result]').inner_text()==result
 p.set_viewport_size({'width':w,'height':h});ui.two_frames(p)
 e('[data-observed-action=parallel]').click();inspect('parallel')
 e('[data-observed-action=settings]').click();inspect('settings')
 assert not errors and not blocked,(errors,blocked)
 c.close();return {'width':w,'height':h,'screens':records,'errors':errors}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--chromium-path',required=True);p.add_argument('--sizes',default='667x375,844x390,932x430');p.add_argument('--evidence',type=Path);a=p.parse_args()
 with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.chromium_path)
  for size in a.sizes.split(','):
   w,h=map(int,size.split('x'));print(json.dumps(check(b,url,w,h,a.evidence/size if a.evidence else None),ensure_ascii=False),flush=True)
  b.close()
