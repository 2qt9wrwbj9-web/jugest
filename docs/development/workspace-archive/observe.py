from pathlib import Path
from playwright.sync_api import sync_playwright
import sys,json,datetime,hashlib
stage=sys.argv[1]; base=Path('evidence')/stage; base.mkdir(exist_ok=True)
port=4311 if stage=='before' else 4312
url=f'http://127.0.0.1:{port}/'
shop='横浜テスト店'
def payload(n=16,days=7):
 return dict(format='juggler-external-import-bulk',source='ana-slo',shop=shop,days=[dict(date=str(datetime.date(2026,11,29)-datetime.timedelta(days=d)),machines=[dict(machine=('my','go','mr','im')[i%4],tableNo=str(201+i),games=4100+(i*71+d*27)%2600,bb=12+(i*13+d*5)%18,rb=11+(i*7+d*3)%16,diff=None if (i+d)%4==0 else ((i*719+d*259)%3601-1500)) for i in range(n)]) for d in range(days)])
def seed(p,n=16,d=7):
 p.evaluate("""async arg=>{const b=window.JUGEST_CORE_BRIDGE; const r=await b.previewExternalJson(JSON.stringify(arg)); await b.saveExternalJsonPreview(r.preview);b.setActiveStore(arg.shop);document.querySelector('jugest-app').refreshFromBridge()}""",payload(n,d))
def frame(p):
 p.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
def run(engine,width,browser):
 h=844 if width<800 else 940
 ctx=browser.new_context(viewport={'width':width,'height':h},is_mobile=width<800,has_touch=width<800,device_scale_factor=1,locale='ja-JP',timezone_id='Asia/Tokyo',service_workers='block')
 blocked=[]; errors=[];ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else (blocked.append(r.request.url.split('?')[0]),r.abort())[1])
 p=ctx.new_page();p.set_default_timeout(4000);p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url,wait_until='networkidle'); host=p.locator('jugest-app');host.locator('.bottom-nav').wait_for();seed(p);frame(p)
 captures={}; nav=lambda k:host.locator(f'.bottom-nav [data-workspace="{k}"]').click(); action=lambda a:host.locator(f'[data-action="{a}"]').first.click()
 def grab(label,scroll=True):
  if scroll:p.evaluate('scrollTo(0,0)')
  p.wait_for_timeout(270);frame(p)
  p.screenshot(path=str(base/f'{engine}-{width}-{label}.png'),scale='css')
  captures[label]=host.locator('.workspace').first.evaluate("""e=>({heading:e.querySelector('h1,h2,.sv2-store-name')?.textContent,text:e.innerText.slice(0,270),overflow:document.documentElement.scrollWidth-innerWidth,nodes:e.querySelectorAll('*').length})""")
 nav('home');grab('home')
 nav('judgement');grab('judge'); actionbtn=host.locator('[data-observed-action="judge"]');actionbtn.click();grab('error')
 for k,v in dict(tableNo='217',games='5240',bb='21',rb='19',diff='740').items():host.locator(f'[data-observed-field="{k}"]').fill(v)
 actionbtn.click();host.locator('[data-observed-result]').wait_for();grab('result',False)
 nav('live');grab('live');action('live-compare');grab('compare')
 nav('store');grab('store');action('store-data');grab('matrix')
 nav('records');grab('records');action('records-calendar');grab('calendar')
 nav('data');grab('data');action('data-collector');grab('collector')
 (base/f'{engine}-{width}.json').write_text(json.dumps(dict(captures=captures,errors=errors,blocked=blocked),ensure_ascii=False,indent=2))
 print(stage,engine,width,[(x,y['overflow']) for x,y in captures.items()],errors,flush=True);ctx.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  name=sys.argv[2] if len(sys.argv)>2 else 'chromium'
  b=getattr(pw,name).launch(headless=True,**({'executable_path':'/tmp/chromium','args':['--no-sandbox']} if name=='chromium' else {}))
  for w in (list(map(int,sys.argv[3:])) or [390,1440]):run(name,w,b)
  b.close()
