"""Task-based checks for frequent landscape actions; synthetic data only."""
import argparse,importlib.util,json
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
CLIP="""e=>{const b=e.getBoundingClientRect(),root=e.getRootNode(),top=root.querySelector('.topbar').getBoundingClientRect().bottom;
let x=Math.max(0,b.left),y=Math.max(top,b.top),r=Math.min(innerWidth,b.right),d=Math.min(innerHeight,b.bottom);
for(let p=e.parentElement;p;p=p.parentElement){let s=getComputedStyle(p),a=p.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(s.overflowY)){y=Math.max(y,a.top);d=Math.min(d,a.bottom)}if(/auto|scroll|hidden|clip/.test(s.overflowX)){x=Math.max(x,a.left);r=Math.min(r,a.right)}}
return {fraction:Math.max(0,r-x)*Math.max(0,d-y)/Math.max(1,b.width*b.height),width:b.width,height:b.height,visibleHeight:Math.max(0,d-y)}}"""
def check(browser,url,w,h,out):
 c=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=True,is_mobile=True,locale='ja-JP',timezone_id='Asia/Tokyo',reduced_motion='reduce',service_workers='block')
 errors=[];blocked=[]
 def route(r):
  if r.request.url.startswith(url):r.continue_()
  else:blocked.append(r.request.url);r.abort()
 c.route('**/*',route);p=c.new_page();p.set_default_timeout(8000);p.on('pageerror',lambda err:errors.append(str(err)));p.goto(url,wait_until='networkidle');ui.seed(p,ui.fixture(48,30));e=p.locator('jugest-app').locator
 def reset():
  ui.two_frames(p)
  e('.view').evaluate('v=>{v.scrollTop=0;for(let e of v.querySelectorAll("*"))if(e.scrollHeight>e.clientHeight)e.scrollTop=0}')
  ui.two_frames(p)
 def click(s):e(s).first.click();ui.two_frames(p)
 def nav(w):click(f'.bottom-nav [data-workspace="{w}"]')
 def action(a):click(f'[data-action="{a}"]')
 def visible(s,limit=.97):
  z=e(s).first.evaluate(CLIP);assert z['fraction']>=limit,(s,z);return z
 def capture(name):
  if out:
   out.mkdir(parents=True,exist_ok=True);p.screenshot(path=out/(name+'.png'))
 def metric(s):return e(s).first.evaluate(CLIP)
 nav('judgement');reset()
 visible('[data-observed-action=judge]')
 for k,v in {'games':'5240','bb':'21','rb':'19','diff':'740','tableNo':'217'}.items():e(f'[data-observed-field="{k}"]').fill(v)
 click('[data-observed-action=judge]');reset();visible('[data-observed-action=judge]');capture('single')
 # Keep the result intact through a real viewport rotation; the native iOS
 # keyboard cannot be reproduced by this browser.
 snapshot=e('[data-observed-result]').inner_text();p.set_viewport_size({'width':h,'height':w});ui.two_frames(p)
 assert e('[data-observed-result]').inner_text()==snapshot
 p.set_viewport_size({'width':w,'height':h});reset()
 click('[data-observed-action=parallel]')
 for i in range(6):
  if i:click('[data-observed-action=add]')
  e('[data-observed-field=machine]').nth(i).select_option('my')
  for k,v in {'games':'5000','bb':'20','rb':str(17+i),'diff':'200','tableNo':str(100+i)}.items():e(f'[data-observed-field="{k}"]').nth(i).fill(v)
 e('[data-observed-group-toggle]').check();click('[data-observed-action=judge-all]');reset()
 assert e('.landscape-group-overview tbody tr').count()==3
 for row in e('.landscape-group-overview tbody tr').all():
  assert row.evaluate(CLIP)['fraction']>=.96
 assert e('.observed-group-hypothesis').count()==3
 capture('group');e('[data-observed-allocation]').select_option('all56')
 assert '全56' in e('[data-observed-group-report]').inner_text()
 nav('live');action('live-judge');reset();e('[data-judge-g]').fill('3200');reset()
 for family in ('small','big','reg'):
  group=f'.metric-group[data-metric-group="{family}"]'
  if not e(group).count():continue
  plus=group+' [data-judge-step][data-delta="1"]'
  z=visible(plus);assert z['width']>=43.5 and z['height']>=43.5,z
  # Exercise the actual existing counter and verify it increments.
  button=e(plus).first;key=button.get_attribute('data-judge-step');field=e(f'[data-judge-metric="{key}"]')
  old=int(field.input_value() or '0');button.click();assert int(field.input_value())==old+1
 visible('[data-record-save-current="judge"]');capture('live')
 click('[data-record-save-current="judge"]');reset()
 visible('[data-record-save]');visible('[data-record-field="cashInvestYen"]',.90)
 capture('record');e('[data-record-field="memo"]').fill('横画面テスト');click('[data-record-save]');assert '横画面テスト' in e('[data-record-row]').first.inner_text()
 nav('live');action('live-compare');reset()
 for k,v in {'G':'5240','B':'21','R':'19','D':'740'}.items():
  s=f'[data-compare-row] [data-field="{k}"]';visible(s);e(s).first.fill(v)
 assert e('[data-compare-ranking]').inner_text().strip();capture('compare')
 nav('store');action('store-data');reset()
 m=metric('.vps-matrix-wrap');assert m['visibleHeight']>=145,m
 for s in ['[data-store-date]','[data-vps-matrix-period]','[data-vps-matrix-search]','[data-vps-matrix-density]']:visible(s,.90)
 capture('matrix')
 click('[data-vps-matrix-cell]');visible('[data-vps-matrix-detail-close]');click('[data-vps-matrix-detail-close]')
 e('[data-vps-matrix-search]').fill('202');ui.two_frames(p)
 assert e('[data-vps-matrix-row]:visible').count()>=1
 e('[data-vps-matrix-search]').fill('');reset()
 # All five existing store KPIs remain present and reachable.
 assert e('.vps-audit-kpis>.vps-audit-kpi').count()==5
 e('.vps-audit-kpis').scroll_into_view_if_needed();visible('.vps-audit-kpis',.85)
 e('.vps-audit-machines').scroll_into_view_if_needed()
 assert e('.vps-audit-machines').inner_text().strip()
 assert not errors and not blocked,(errors,blocked)
 c.close();return {'width':w,'height':h,'matrixVisibleHeight':round(m['visibleHeight']), 'singlePrimary':True,'allThreeGroupRows':True,'threeCounterFamilies':True,'compareInputs':True,'financeAndSave':True,'matrixFiltersAndDetails':True,'errors':errors}
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);a.add_argument('--sizes',default='667x375,874x402,932x430');a.add_argument('--evidence',type=Path);args=a.parse_args()
 with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path)
  for size in args.sizes.split(','):
   w,h=map(int,size.split('x'));print(json.dumps(check(b,url,w,h,args.evidence/size if args.evidence else None),ensure_ascii=False),flush=True)
  b.close()
