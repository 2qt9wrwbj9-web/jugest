"""Isolated production-shaped browser test: landscape, portrait rotation, no live data."""
import argparse
import importlib.util
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

spec=importlib.util.spec_from_file_location('workspace',Path(__file__).with_name('workspace-interface-browser.py'))
ui=importlib.util.module_from_spec(spec)
spec.loader.exec_module(ui)

def check(browser,url,width,height,evidence):
    context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=1,is_mobile=True,has_touch=True,locale='ja-JP',timezone_id='Asia/Tokyo',reduced_motion='reduce',service_workers='block')
    blocked=[]; errors=[]
    def route(r):
        if r.request.url.startswith(url): r.continue_()
        else: blocked.append(r.request.url); r.abort()
    context.route('**/*',route)
    page=context.new_page();page.set_default_timeout(8000);page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url,wait_until='networkidle')
    host=page.locator('jugest-app');el=host.locator
    def frames():ui.two_frames(page)
    def nav(name):el(f'.bottom-nav [data-workspace="{name}"]').click();frames()
    def action(name):el(f'[data-action="{name}"]').first.click();frames()
    def rect(selector):return el(selector).first.bounding_box()
    def shot(name):
        if evidence:
            evidence.mkdir(parents=True,exist_ok=True);page.screenshot(path=evidence/f'{name}.png',scale='css')
    def fits():
        frames()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        # Main frame, navigation and header must fit; internal tables can scroll.
        for selector in ('.view','.topbar','.bottom-nav'):
            b=rect(selector)
            assert b['x']>=-1 and b['x']+b['width']<=width+1,(selector,b)
    def beside(a,b):
        x,y=rect(a),rect(b)
        assert x['x']+x['width']<=y['x']+1 and abs(x['y']-y['y'])<5,(a,b,x,y)
        assert y['x']+y['width']<=width+1,(a,b,y)
    nav('judgement');fits()
    rail=rect('.bottom-nav');assert rail['width']<100 and rail['height']>=height-1
    for button in el('.bottom-nav button').all():
        b=button.bounding_box();assert b['width']>=44 and b['height']>=44,b
    for key,value in {'games':'5240','bb':'21','rb':'19','diff':'740','tableNo':'217'}.items():
        el(f'[data-observed-field="{key}"]').fill(value)
    el('[data-observed-action=judge]').click();frames()
    assert el('[data-observed-result]').count()==1
    beside('.observed-card','[data-observed-detail]');fits();shot('single')
    snapshot=el('[data-observed-result]').inner_text()
    page.set_viewport_size({'width':height,'height':width});frames()
    assert rect('.bottom-nav')['height']<120
    assert el('[data-observed-result]').inner_text()==snapshot
    page.set_viewport_size({'width':width,'height':height});frames()
    beside('.observed-card','[data-observed-detail]')
    el('[data-observed-field=rb]').fill('20');assert el('[data-observed-result]').count()==0
    el('[data-observed-action=parallel]').click()
    for i in range(3):
        if i:el('[data-observed-action=add]').click()
        el('[data-observed-field=machine]').nth(i).select_option('my')
        for key,value in {'games':'5000','bb':'20','rb':str(17+i),'diff':'200','tableNo':str(100+i)}.items():
            el(f'[data-observed-field="{key}"]').nth(i).fill(value)
    el('[data-observed-group-toggle]').check();el('[data-observed-action=judge-all]').click();frames()
    assert el('[data-observed-group-report]').count()==1
    beside('.observed-parallel-inputs','.observed-parallel-output');fits()
    el('[data-observed-allocation]').select_option('all56');assert '全56' in el('[data-observed-group-report]').inner_text()
    page.evaluate('scrollTo(0,0)');shot('parallel')
    el('[data-observed-field=rb]').first.fill('24');assert el('[data-observed-group-report]').count()==0
    nav('live');action('live-compare')
    for key,value in {'G':'5240','B':'21','R':'19','D':'740'}.items():
        el(f'[data-compare-row] [data-field="{key}"]').first.fill(value)
    beside('.compare-toolbar','.ranking-panel');fits()
    el('[data-compare-sort=p6]').click();assert el('[data-compare-sort=p6]').get_attribute('aria-pressed')=='true'
    page.evaluate('scrollTo(0,0)');shot('compare')
    ui.seed(page,ui.fixture());nav('store');action('store-data')
    cell=el('[data-vps-matrix-cell]').first;cell.wait_for();cell.click();frames()
    detail=el('.vps-matrix-floating');assert detail.is_visible()
    b=detail.bounding_box();assert b['x']>width/2 and b['x']+b['width']<=width and b['y']>=0 and b['y']+b['height']<=height+1,b
    close=el('[data-vps-matrix-detail-close]');c=close.bounding_box();assert c['width']>=44 and c['height']>=44,c
    fits();shot('matrix');close.click();assert not detail.count()
    nav('home');el('[data-notification-toggle]').click();assert el('[data-notification-panel]').is_visible();el('[data-notification-toggle]').press('Escape');assert not el('[data-notification-panel]').count()
    assert not errors and not blocked,(errors,blocked)
    context.close()
    return {'width':width,'height':height,'single':True,'rotationPreservesResult':True,'parallel':True,'compare':True,'matrix':True,'navigation':True,'pageErrors':errors,'blocked':blocked}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--chromium-path',required=True);p.add_argument('--sizes',default='667x375,812x375,844x390,915x412,932x430');p.add_argument('--evidence',type=Path);args=p.parse_args()
    with ui.local_server(ui.ROOT) as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium_path)
        for size in args.sizes.split(','):
            width,height=map(int,size.split('x'));print(json.dumps(check(browser,url,width,height,args.evidence/size if args.evidence else None),ensure_ascii=False),flush=True)
        browser.close()
