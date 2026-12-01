"""Extra populated/long-content landscape states, isolated from production."""
import argparse,importlib.util,json
from pathlib import Path
from datetime import date,timedelta
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('ui',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)

def check(browser,url,out):
 c=browser.new_context(viewport={'width':844,'height':390},is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
 errors=[];blocked=[]
 model='OUMI5_SPECIAL_ALTA'
 dates=[str(date(2026,11,30)-timedelta(days=d)) for d in range(12)]
 rows=[dict(record_id=i+1,identity='test-'+str(i%12),business_date=dates[i//12],machine_model_key=model,machine_no=str(1101+i%12),store_machine_id=str(1101+i%12),start=2100+i,sample_size=2100+i,difference=-200+i,estimated_k=20.0+i%3,estimator_status='verified',final_start=200+i) for i in range(144)]
 matrix=dict(ok=True,models=[dict(key=model,estimatorStatus='verified')],dates=dates,roster=rows[:12],records=rows,summaries=[dict(business_date=day,models=[dict(machine_model_key=model,total_machine_count=12,valid_machine_count=12,total_start=25200,total_difference=-1200,pooled_k=20.6,estimator_status='verified')]) for day in dates],historySummaries=[dict(machine_model_key=model,history_count=144,machine_count=12)],latestSnapshot=dict(server_date=dates[0]),modelSnapshots=[],undated=dict(occurrence_count=0,models=[],records=[]))
 def route(r):
  u=r.request.url
  if not u.startswith(url):blocked.append(u);r.abort();return
  if '/api/pachinko/' in u:
   if '/matrix?' in u:payload=matrix
   elif u.endswith('/yutime'):payload=dict(ok=True,business_date=dates[0],available=True,machine_count=12,excluded_count=0,rows=[dict(rank=i+1,machine_no=x['machine_no'],record_id=x['record_id'],final_start=x['final_start']) for i,x in enumerate(rows[:12])])
   elif '/records/' in u:payload=dict(ok=True,record={**rows[0], 'raw':dict(start=2100,final_start=200), 'snapshots':[]})
   else:payload=dict(ok=True,stores=[dict(id='pia:35-p')])
   r.fulfill(json=payload);return
  r.continue_()
 c.route('**/*',route);p=c.new_page();p.set_default_timeout(10000);p.on('pageerror',lambda err:errors.append(str(err)));p.goto(url,wait_until='networkidle');ui.seed(p,ui.fixture(48,30));e=p.locator('jugest-app').locator
 states=[]
 def click(sel):e(sel).first.click();ui.two_frames(p)
 def nav(ws):click(f'.bottom-nav [data-workspace="{ws}"]')
 def action(a):click(f'[data-action="{a}"]')
 def inspect(name,selector='.workspace'):
  ui.two_frames(p);assert e(selector).is_visible(),name
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1 && document.documentElement.scrollHeight<=innerHeight+1'),name
  if out:
   out.mkdir(parents=True,exist_ok=True);p.screenshot(path=out/(name+'.png'))
  states.append(name)
 nav('live');action('live-judge');e('[data-judge-g]').fill('3200');click('[data-record-save-current="judge"]');inspect('record-editor','.record-editor-screen')
 e('[data-record-field="memo"]').fill('横画面の保存確認');click('[data-record-save]');assert '横画面の保存確認' in e('[data-record-row]').first.inner_text();inspect('record-populated')
 nav('live');action('live-hana');click('[data-hana-zero]');e('[data-hana-field="currentG"]').fill('3000');e('[data-hana-field="bb"][data-hana-scope="live"]').fill('12');e('[data-hana-field="rb"][data-hana-scope="live"]').fill('10');assert e('[data-hana-es]').inner_text()!='—';inspect('hana-active')
 nav('judgement');click('[data-observed-action=parallel]')
 for i in range(6):
  if i:click('[data-observed-action=add]')
  e('[data-observed-field=machine]').nth(i).select_option('my')
  for k,v in {'games':'5000','bb':'20','rb':str(17+i),'diff':'200','tableNo':str(100+i)}.items():e(f'[data-observed-field="{k}"]').nth(i).fill(v)
 e('[data-observed-group-toggle]').check();click('[data-observed-action=judge-all]');assert e('[data-observed-group-report]').count()==1
 inspect('group-populated');assert e('.observed-group-hypothesis').count()==3
 # Reach the last hypothesis and expand all comparison conditions without deleting information.
 e('.observed-group-hypothesis').last.scroll_into_view_if_needed()
 e('[data-observed-allocation]').select_option('all56')
 assert '全56' in e('[data-observed-group-report]').inner_text()
 text=e('[data-observed-group-report]').text_content()
 p.set_viewport_size({'width':390,'height':844});ui.two_frames(p);assert e('[data-observed-group-report]').text_content()==text
 p.set_viewport_size({'width':844,'height':390});ui.two_frames(p)
 nav('store');action('store-data');click('[data-vps-matrix-cell]');inspect('large-matrix-detail','.vps-matrix-floating');click('[data-vps-matrix-detail-close]')
 nav('store');click('[data-open-store-selector]');click('[data-pachinko-store]');e('.p-home-model').first.wait_for();inspect('pachinko-overview')
 action('store-data');e('.p-table-scroll').wait_for();inspect('pachinko-table')
 click('[data-pachinko-rank]');e('.p-rank-table').wait_for();inspect('pachinko-ranking')
 click('[data-pachinko-yutime]');e('.p-yutime-table-scroll').wait_for();inspect('pachinko-yutime')
 nav('judgement');click('[data-vps-settings-gear]');inspect('settings-overlay','.vps-settings-overlay');click('[data-vps-settings-close]')
 assert not blocked and not errors,(blocked,errors)
 c.close();return dict(states=states,errors=errors,blocked=blocked)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--chromium-path',required=True);a.add_argument('--evidence',type=Path);args=a.parse_args()
 with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=args.chromium_path);print(json.dumps(check(b,url,args.evidence),ensure_ascii=False),flush=True);b.close()
