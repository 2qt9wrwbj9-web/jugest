"""Isolated production-shaped browser regression for the presentation-only UI."""
import os, importlib.util, re
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'));ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
ROOT=Path(__file__).resolve().parents[1]
OUT=Path('/tmp/jugest-wide-screens');OUT.mkdir(exist_ok=True)
CHROME='/home/ubuntu/.cache/puppeteer/chrome/linux-153.0.8010.36/chrome-linux64/chrome'
def test(p,url,w,h):
 e=p.locator('jugest-app').locator
 errors=[];p.on('pageerror',lambda err:errors.append(str(err)))
 def route(r):
  if not r.request.url.startswith(url):r.abort();return
  if r.request.url.endswith('/app-v510.css') and w>h:
   resp=r.fetch();css=resp.text()
   for name,value in zip(('left','right','bottom'),(62,62,21)):css=re.sub(r'env\(safe-area-inset-'+name+r'(?:,\s*0px)?\)',f'{value}px',css)
   r.fulfill(response=resp,body=css)
  else:r.continue_()
 p.route('**/*',route);p.goto(url,wait_until='networkidle');ui.seed(p,ui.fixture(48,30));ui.two_frames(p)
 def snap(name):
  ui.two_frames(p);p.screenshot(path=OUT/f'{w}x{h}-{name}.png');print(w,h,name,flush=True)
 def nav(k):e(f'.bottom-nav [data-workspace="{k}"]').click()
 def act(k):e(f'[data-action="{k}"]').first.click()
 def key(k):e(f'[data-wide-sheet] [data-key="{k}"]').click()
 def open_num(sel):e(sel).first.tap();e('[data-wide-sheet]').wait_for()
 nav('home');e('[data-wide-live]').wait_for();snap('home')
 nav('judgement');e('[data-observed-field=machine]').select_option('my')
 open_num('[data-observed-field=games]')
 for k in ('5','2','4','0'):key(k)
 assert e('[data-wide-value]').inner_text()=='5240'
 snap('keypad')
 key('next')
 for k in ('2','1'):key(k)
 key('next')
 for k in ('1','9'):key(k)
 key('done')
 assert e('[data-observed-field=games]').input_value()=='5240'
 assert e('[data-observed-field=bb]').input_value()=='21'
 assert e('[data-observed-field=rb]').input_value()=='19'
 open_num('[data-observed-field=diff]');key('7');key('4');key('0');key('sign');key('done');assert e('[data-observed-field=diff]').input_value()=='-740'
 open_num('[data-observed-field=diff]');key('9');key('cancel');assert e('[data-observed-field=diff]').input_value()=='-740'
 e('[data-observed-action=judge]').click();e('[data-wide-view=probs]').wait_for(state='attached');snap('single')
 p.evaluate("""()=>document.querySelector('jugest-app').acceptMachineRows([{machine:'my',tableNo:'217',games:'5240',bb:'21',rb:'19',diff:'740'},{machine:'my',tableNo:'218',games:'6100',bb:'25',rb:'24',diff:'1400'},{machine:'my',tableNo:'219',games:'4800',bb:'17',rb:'12',diff:'-520'},{machine:'my',tableNo:'220',games:'6700',bb:'28',rb:'29',diff:'1800'}])""")
 e('[data-wide-parallel=input]').wait_for();snap('parallel-input')
 e('[data-observed-group-toggle]').check();e('[data-observed-action=judge-all]').click();e('[data-wide-view=parallel-results]').wait_for();snap('parallel-results')
 assert e('[data-wide-view=parallel-results] tbody tr').count()==4
 e('[data-wide-view=parallel-results] [data-wide-sort=n]').click()
 assert e('[data-wide-view=parallel-results] tbody tr').first.locator('td').first.inner_text()=='217'
 e('[data-wide-parallel=group]').click();e('[data-wide-view=group-totals]').wait_for();assert '104.99%' in e('[data-wide-view=group-totals]').inner_text();snap('group')
 e('[data-wide-parallel=results]').click();e('[data-wide-view=parallel-results] tbody tr').first.click();e('[data-observed-detail]').wait_for();snap('detail')
 nav('live');act('live-judge');open_num('[data-judge-g]');key('1');key('00');key('done');assert e('[data-judge-g]').input_value()=='100';snap('live')
 nav('live');act('live-rev');open_num('[data-rev-g]');key('5');key('00');key('done');assert e('[data-rev-g]').input_value()=='500';snap('reverse')
 nav('live');act('live-compare');e('[data-compare-row] [data-field=G]').first.fill('5240')
 for k,v in [('B','21'),('R','19'),('D','740')]:e('[data-compare-row] [data-field='+k+']').first.fill(v)
 e('[data-wide-view=compare-result]').first.wait_for(state='attached');p.wait_for_function("()=>{const b=document.querySelector('jugest-app').shadowRoot.querySelector('[data-wide-view=compare-result] b');return b&&b.textContent!=='—'}");snap('compare');assert not e('[data-compare-row] .compare-status').first.is_visible()
 e('[data-wide-compare=ranking]').click();e('[data-wide-view=compare]').wait_for();snap('compare-ranking')
 nav('store');act('store-data');e('[data-wide-matrix]').wait_for();snap('matrix')
 e('[data-wide-matrix]').click();e('.wide-full-matrix').wait_for();snap('matrix-full')
 e('[data-wide-matrix]').click();assert e('.wide-full-matrix').count()==0
 nav('store');act('store-trend');e('[data-trend-run]').click();e('[data-wide-view=trend]').wait_for(timeout=20000);snap('trend')
 nav('store');act('store-plan');open_num('[data-plan-lottery]');key('2');key('5');key('done');assert e('[data-plan-lottery]').input_value()=='25';snap('plan')
 nav('records');snap('records');nav('data');snap('data')
 assert not errors,errors
with ui.local_server(ROOT) as url,sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=CHROME)
 for w,h in [(874,402),(390,844)]:
  p=b.new_page(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,locale='ja-JP',reduced_motion='reduce');p.set_default_timeout(8000)
  test(p,url,w,h);p.close()
 p=b.new_page(viewport={'width':874,'height':402},has_touch=True,is_mobile=True,user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',locale='ja-JP',reduced_motion='reduce')
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
 p.goto(url,wait_until='networkidle');ui.seed(p,ui.fixture(48,30));ui.two_frames(p)
 e=p.locator('jugest-app').locator;e('.bottom-nav [data-workspace=judgement]').click()
 field=e('[data-observed-field=games]');ui.two_frames(p)
 assert field.get_attribute('readonly') is not None and field.get_attribute('inputmode')=='none'
 field.tap();e('[data-wide-sheet]').wait_for()
 for k in ['8','00','done']:e('[data-wide-sheet] [data-key="'+k+'"]').click()
 assert field.input_value()=='800'
 print('iOS UA controlled input PASS (Chromium simulation)',flush=True);p.close()
 b.close()
print('UI WIDE browser PASS')
