"""Repeatable browser checks for response continuity and async UI, using only mock local data."""
import importlib.util,json
from pathlib import Path
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'));ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
CHROME='/home/ubuntu/.cache/puppeteer/chrome/linux-153.0.8010.36/chrome-linux64/chrome'
with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=CHROME)
 p=b.new_page(viewport={'width':874,'height':402},has_touch=True,is_mobile=True,reduced_motion='reduce',service_workers='block')
 p.set_default_timeout(8000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
 p.goto(url,wait_until='networkidle');ui.seed(p,ui.fixture(48,30));ui.two_frames(p)
 e=p.locator('jugest-app').locator
 def nav(k):e('.bottom-nav [data-workspace='+k+']').click();ui.two_frames(p)
 def act(k):e('[data-action='+k+']').first.click();ui.two_frames(p)
 def key(k):e('[data-wide-sheet] [data-key="'+k+'"]').click()
 nav('judgement');e('[data-observed-field=games]').fill('5240');e('[data-observed-field=games]').tap();e('[data-wide-sheet]').wait_for()
 # Press is visual only until release; no synthetic pointerdown increment.
 digit=e('[data-wide-sheet] [data-key="1"]');digit.hover();p.mouse.down()
 assert digit.get_attribute('data-wide-pressed') is not None
 assert e('[data-wide-value]').inner_text()=='5240'
 p.mouse.up();assert e('[data-wide-value]').inner_text()=='1'
 for k in '234567890':key(k)
 assert e('[data-wide-value]').inner_text()=='1234567890'
 key('restore');assert e('[data-wide-value]').inner_text()=='5240'
 key('7');key('done');assert e('[data-observed-field=games]').input_value()=='7'
 print('press/release, ten inputs, restore PASS',flush=True)
 # Mock receiver and GET endpoints. No real request or stored account credentials.
 nav('store');act('store-plan')
 p.evaluate("""()=>localStorage.setItem('jugglerRelayReceiver:v1',JSON.stringify({linked:true,channelId:'test',receiverToken:'fixture'}))""")
 shop=ui.SHOP
 p.route('**/api/vps/stores',lambda r:r.fulfill(json={'ok':True,'stores':[{'id':'fixture','name':shop}]}))
 held=[]
 p.route('**/api/vps/stores/fixture/research/store-read',lambda r:held.append(r))
 def settings_open():
  if not e('[data-plan-run]').is_visible():e('.sv2-plan-settings summary').click()
 def wait_held(n):
  for _ in range(100):
   if len(held)>=n:return
   p.wait_for_timeout(30)
  raise AssertionError('missing request '+str(n))
 def run():settings_open();e('[data-plan-run]').click()
 def payload(date,score):
  return {'ok':True,'storeRead':{'status':'ready','targetDate':date,'asOfDate':'2026-11-29','holdoutScore':0.8,'modelFingerprint':'fixture','rankings':[{'rank':1,'tableNo':'217','machineName':'マイⅤ','score':score}]}}
 settings_open();date=e('[data-plan-date]').input_value()
 run();wait_held(1)
 # Change lottery while first request is outstanding, then launch new request.
 e('[data-plan-lottery]').tap();key('2');key('5');key('done');ui.two_frames(p)
 run();wait_held(2)
 held[1].fulfill(json=payload(date,.842));e('[data-wide-view=pre]').wait_for()
 assert '0.842' in e('[data-wide-view=pre]').inner_text()
 # First response arrives late with a different score. It must not remove/replace the second.
 held[0].fulfill(json=payload(date,.123));p.wait_for_timeout(250)
 assert '0.842' in e('[data-wide-view=pre]').inner_text()
 assert '0.123' not in e('[data-wide-view=pre]').inner_text()
 # Card identity and mutation count over 300ms. Former implementation recreated each frame.
 stable=p.evaluate("""async()=>{const r=document.querySelector('jugest-app').shadowRoot,card=r.querySelector('[data-vps-pre-plan]');let mutations=0;const o=new MutationObserver(x=>mutations+=x.length);o.observe(r,{childList:true,subtree:true});await new Promise(f=>setTimeout(f,300));o.disconnect();return {same:card===r.querySelector('[data-vps-pre-plan]'),mutations}}""")
 assert stable['same'] and stable['mutations']<5,stable
 print('newer response preserved; idle DOM mutations',stable,flush=True)
 # Same request repeated rapidly: only one network read.
 run();wait_held(3);e('[data-plan-run]').click();p.wait_for_timeout(100);assert len(held)==3
 held[2].fulfill(json=payload(date,.731));p.wait_for_function("()=>document.querySelector('jugest-app').shadowRoot.querySelector('[data-wide-view=pre]')?.textContent.includes('0.731')")
 print('duplicate request suppression PASS',flush=True)
 # Current response with evidence: keep the exact original details instead of hiding them.
 run();wait_held(4)
 detailed=payload(date,.915);detailed['storeRead']['rankings'][0].update({'aimScore':76,'evidenceConfidence':81,'evidenceFamilyCount':1,'evidenceMatchedCount':1,'evidence':[{'label':'試験根拠','confidence':81,'support':18,'lift':1.2,'weight':.4}]})
 held[3].fulfill(json=detailed);e('.vps-pre-audit-row').wait_for()
 assert e('.vps-pre-audit-row').is_visible()
 assert e('[data-wide-view=pre]').count()==0
 e('.vps-pre-evidence summary').click();assert e('.vps-pre-evidence').get_attribute('open') is not None
 assert '試験根拠' in e('.vps-pre-evidence').inner_text()
 p.wait_for_timeout(120);assert len(held)==4
 print('shared response, audit evidence retained PASS',flush=True)
 # Failed PRE read triggers the original fallback path once; indicate actual failure.
 p.evaluate("()=>{const a=document.querySelector('jugest-app');a.runNewTodayPlan=async()=>{throw Error('fixture failure')}}")
 run();wait_held(5);held[4].fulfill(status=503,json={'ok':False,'code':'fixture_unavailable'})
 p.wait_for_function("()=>document.querySelector('jugest-app').shadowRoot.querySelector('[data-vps-plan-fallback]')?.textContent.includes('取得に失敗')")
 print('failed fallback status PASS',flush=True)
 assert not errors,errors
 p.close();b.close()
print('FEEL PATHS PASS')
