"""User-path checks for stage 2, isolated local test data only."""
import importlib.util
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'));ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
CHROME='/home/ubuntu/.cache/puppeteer/chrome/linux-153.0.8010.36/chrome-linux64/chrome'
with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=CHROME)
 p=b.new_page(viewport={'width':874,'height':402},has_touch=True,is_mobile=True,user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',reduced_motion='reduce')
 p.set_default_timeout(8000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
 p.goto(url,wait_until='networkidle');ui.seed(p,ui.fixture(48,30));ui.two_frames(p)
 e=p.locator('jugest-app').locator
 def nav(k):e('.bottom-nav [data-workspace='+k+']').click();ui.two_frames(p)
 def act(k):e('[data-action='+k+']').first.click();ui.two_frames(p)
 def key(k):e('[data-wide-sheet] [data-key="'+k+'"]').click()
 def open_field(sel):e(sel).first.tap();e('[data-wide-sheet]').wait_for()
 nav('judgement');open_field('[data-observed-field=diff]');key('clear');key('sign');key('done')
 assert e('[data-wide-sheet]').is_visible() and '形式' in e('[data-wide-input-message]').inner_text()
 key('5');key('00');assert e('[data-wide-draft-state]').inner_text()=='未確定の入力'
 # Same-screen rerender: draft survives, exact target highlighted again.
 p.evaluate("()=>document.querySelector('jugest-app').render()");ui.two_frames(p)
 assert e('[data-wide-value]').inner_text()=='-500'
 assert e('[data-observed-field=diff]').get_attribute('data-wide-active') is not None
 key('done');assert e('[data-observed-field=diff]').input_value()=='-500'
 open_field('[data-observed-field=games]');key('1');key('00');key('00');key('00')
 back=e('[data-wide-sheet] [data-key=back]');back.hover();p.mouse.down();p.wait_for_timeout(650);p.mouse.up()
 # No extra deletion on release; repeat stops.
 before=e('[data-wide-value]').inner_text();p.wait_for_timeout(300);assert e('[data-wide-value]').inner_text()==before
 assert len(before)<7 and len(before)>0
 key('cancel');assert e('[data-observed-field=games]').input_value()==''
 print('draft validation, refresh recovery, repeat stop PASS',flush=True)
 # Mixed valid and invalid rows: don't bury error in results.
 p.evaluate("""()=>document.querySelector('jugest-app').acceptMachineRows([{machine:'my',tableNo:'217',games:'5240',bb:'21',rb:'19',diff:'740'},{machine:'my',tableNo:'218',games:'10',bb:'25',rb:'24',diff:'1400'}])""");ui.two_frames(p)
 e('[data-observed-action=judge-all]').click();ui.two_frames(p)
 assert e('[data-wide-parallel=input]').get_attribute('aria-pressed')=='true'
 assert e('.observed-row-errors').is_visible()
 assert '要修正 1台' in e('[data-wide-view=parallel-nav]').inner_text()
 e('[data-observed-row] [data-observed-field=games]').nth(1).tap();e('[data-wide-sheet]').wait_for()
 for k in ['6','1','00','done']:key(k)
 e('[data-observed-action=judge-all]').click();ui.two_frames(p)
 assert e('[data-wide-parallel=results]').get_attribute('aria-pressed')=='true'
 assert e('[data-wide-view=parallel-results] tbody tr').count()==2
 print('parallel invalid row recovery PASS',flush=True)
 nav('store');act('store-data');e('[data-wide-group]').first.wait_for()
 name=e('[data-wide-group]').first.get_attribute('data-wide-group')
 e('[data-wide-group]').first.click();assert e('[data-wide-group]').first.get_attribute('aria-expanded')=='false'
 open_field('[data-vps-matrix-search]');key('2');key('done');ui.two_frames(p)
 assert e('[data-wide-group]').first.get_attribute('aria-expanded')=='true'
 open_field('[data-vps-matrix-search]');key('clear');key('done');ui.two_frames(p)
 assert e('[data-wide-group]').first.get_attribute('aria-expanded')=='false'
 # Collapsed state is per store and preserved across refresh. Restore position across a full render.
 e('[data-wide-group]').first.click()
 wrap=e('.vps-matrix-wrap');wrap.evaluate('x=>{x.scrollLeft=250;x.scrollTop=200}');p.wait_for_timeout(120)
 pos=wrap.evaluate('x=>[x.scrollLeft,x.scrollTop]');assert min(pos)>0,pos
 p.evaluate("()=>document.querySelector('jugest-app').render()");ui.two_frames(p);e('[data-wide-group]').first.wait_for()
 p.wait_for_function("""expected=>{const w=document.querySelector('jugest-app').shadowRoot.querySelector('.vps-matrix-wrap');return w&&Math.abs(w.scrollLeft-expected[0])<2&&Math.abs(w.scrollTop-expected[1])<2}""",arg=pos)
 print('matrix collapse, search reveal, scroll restore PASS',flush=True)
 nav('store');act('store-plan')
 # Explicit local fixture: simulate a rendered legacy result and edit its input.
 p.evaluate("""()=>{const a=document.querySelector('jugest-app');a.state.planMode='legacy';a.state.planResult={available:true,score:70,quality:80,tier:'validated',candidates:[]};a.render()}""");ui.two_frames(p)
 e('.intel-hero').wait_for()
 e('.sv2-plan-settings summary').click() if not e('[data-plan-lottery]').is_visible() else None
 open_field('[data-plan-lottery]');key('2');key('5');key('done');ui.two_frames(p)
 assert not e('.intel-hero').is_visible()
 assert '再計算' in e('[data-wide-view=stale-plan]').inner_text()
 print('legacy result invalidation PASS',flush=True)
 assert not errors,errors
 p.close();b.close()
print('EXPERIENCE PATHS PASS')
