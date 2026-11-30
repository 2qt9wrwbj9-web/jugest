"""Run with Playwright against an isolated, production-shaped local JUGEST server."""
import argparse
from contextlib import contextmanager
from datetime import date, timedelta
import json
import os
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOP = '横浜テスト店'
SERVER = """
import {createWebServer} from './vps/src/web-server.mjs';
import {join} from 'node:path';
const temp=process.env.JUGEST_INTERFACE_TEST_DIR;
const server=createWebServer({rootDir:process.cwd(),relayDbPath:join(temp,'relay.sqlite'),
  canonicalDbPath:join(temp,'canonical.sqlite'),rawRoot:join(temp,'raw'),accessConfig:null});
server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
"""


@contextmanager
def local_server(root):
    with tempfile.TemporaryDirectory() as temp:
        env = {**os.environ, 'JUGEST_INTERFACE_TEST_DIR': temp, 'JUGEST_ACCESS_ENABLED': '0', 'JUGEST_PIA_ACCESS_MODE': 'public'}
        server = subprocess.Popen(['node', '--input-type=module', '-e', SERVER], cwd=root, env=env,
                                  stdout=subprocess.PIPE, text=True)
        try:
            yield f'http://127.0.0.1:{int(server.stdout.readline())}/'
        finally:
            server.terminate()
            server.wait(timeout=8)


def fixture(count=16, days=7):
    history = []
    for d in range(days):
        rows = [dict(machine=('my', 'go', 'mr', 'im')[i % 4], tableNo=str(201 + i),
                     games=4100 + (71*i + 27*d) % 2600, bb=12 + (13*i + 5*d) % 18,
                     rb=11 + (7*i + 3*d) % 16, diff=None if (i+d) % 4 == 0 else (719*i + 259*d) % 3601 - 1500)
                for i in range(count)]
        history.append(dict(date=str(date(2026, 11, 29) - timedelta(days=d)), machines=rows))
    return dict(format='juggler-external-import-bulk', source='ana-slo', shop=SHOP, days=history)


def seed(page, data):
    page.evaluate("""async data=>{
      const b=window.JUGEST_CORE_BRIDGE, {preview}=await b.previewExternalJson(JSON.stringify(data));
      await b.saveExternalJsonPreview(preview); b.setActiveStore(data.shop);
      document.querySelector('jugest-app').refreshFromBridge();
    }""", data)


def two_frames(page):
    page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')


def check(browser, url, width, evidence=None):
    context = browser.new_context(viewport={'width': width, 'height': 844 if width < 800 else 940},
                                  device_scale_factor=1, is_mobile=width < 800, has_touch=width < 800,
                                  locale='ja-JP', timezone_id='Asia/Tokyo', reduced_motion='reduce', service_workers='block')
    errors, blocked = [], []
    def route(request):
        if request.request.url.startswith(url):
            request.continue_()
        else:
            blocked.append(request.request.url.split('?')[0])
            request.abort()
    context.route('**/*', route)
    page = context.new_page()
    page.set_default_timeout(6000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url, wait_until='networkidle')
    host = page.locator('jugest-app')
    el = host.locator
    seed(page, fixture())
    two_frames(page)
    nav = lambda key: el(f'.bottom-nav [data-workspace="{key}"]').click()
    action = lambda key: el(f'[data-action="{key}"]').first.click()
    screens = []
    colors = {}
    def audit(name, selector):
        # Sample the rendered text and its nearest opaque background, including ancestors outside Shadow DOM.
        colors[name] = el(selector).first.evaluate(r"""node=>{
          const rgba=value=>value.match(/[.\d]+/g).map(Number);
          let bg;
          for(let e=node;e;e=e.parentElement||e.getRootNode()?.host){
            const values=rgba(getComputedStyle(e).backgroundColor);
            if(values.length===3||values[3]===1){bg=values;break}
          }
          const lum=v=>v.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
            .reduce((a,n,i)=>a+n*[.2126,.7152,.0722][i],0);
          const fg=rgba(getComputedStyle(node).color),a=lum(fg),b=lum(bg||[13,22,38]);
          return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),background:bg}
        }""")
        assert colors[name]['ratio']>=4.5,(name,colors[name])
    def inspect(name):
        two_frames(page)
        assert el('.workspace').count() == 1, name
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), name
        assert el('.workspace').evaluate('e=>getComputedStyle(e).animationName') == 'none', name
        button = el('.bottom-nav [aria-current="page"]')
        assert button.count() == 1 and button.is_visible(), name
        title=el('.workspace h1,.workspace .sv2-store-name')
        if title.count() and title.first.is_visible():
            audit(name+'-title', '.workspace h1,.workspace .sv2-store-name')
        screens.append(name)
        if evidence:
            evidence.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=evidence / f'{name}.png', scale='css')

    nav('home')
    inspect('home')
    action('home-judgement')
    inspect('judgement')
    el('[data-observed-action=judge]').click()
    page.wait_for_function("document.querySelector('jugest-app').shadowRoot.activeElement?.dataset.observedField==='games'")
    for key, value in dict(games='5240', bb='21', rb='19', tableNo='217', diff='740').items():
        el(f'[data-observed-field={key}]').fill(value)
        if key == 'games':
            assert el('[data-observed-field=bb]').get_attribute('aria-invalid') == 'true'
    el('[data-observed-action=judge]').click()
    assert el('[data-observed-result]').evaluate("""e=>e.querySelectorAll('.observed-unified-labels strong').length""") == 6
    assert el('.observed-spec-table tbody tr').count() == 6
    inspect('result')
    audit('result-spec', '.observed-spec-table tbody td')
    if width>=1000:
        left=el('.observed-card').bounding_box()
        right=el('[data-observed-detail]').bounding_box()
        assert left['x']+left['width']<=right['x']+1 and abs(left['y']-right['y'])<2,(left,right)
        assert el('.bottom-nav').bounding_box()['width']<200
    el('[data-observed-field=diff]').fill('')
    assert el('[data-observed-result]').count() == 0

    for workspace, actions in {
        'live': ['live-judge', 'live-rev', 'live-move', 'live-compare', 'live-hana', 'live-hana-pickup'],
        'records': ['records-log', 'records-calendar', 'records-analysis', 'records-strategy', 'records-stores'],
        'data': ['data-collector', 'data-stores', 'data-import', 'data-sync', 'data-backup'],
        'store': ['store-data', 'store-trend', 'store-plan', 'store-analysis', 'store-replay', 'store-model'],
    }.items():
        nav(workspace)
        inspect(workspace)
        for name in actions:
            nav(workspace)
            action(name)
            inspect(name)

    nav('live')
    action('live-compare')
    for field,value in dict(G='5240',B='21',R='19',D='740').items():
        el(f'[data-compare-row] [data-field="{field}"]').first.fill(value)
    el('[data-compare-sort="p6"]').click()
    assert el('[data-compare-sort="p6"]').get_attribute('aria-pressed')=='true'
    assert el('.ranking-values dd').count()==3
    audit('compare-rank', '.ranking-values .sort-metric dd')
    page.once('dialog',lambda dialog:dialog.dismiss())
    el('[data-compare-clear]').click()
    assert el('.ranking-values dd').count()==3
    page.once('dialog',lambda dialog:dialog.accept())
    el('[data-compare-clear]').click()
    assert el('.ranking-values dd').count()==0
    nav('data')
    action('data-import')
    el('[data-json-raw]').fill('{')
    el('[data-json-preview]').click()
    assert el('.error-panel[role=alert]').count() > 0
    el('[data-json-raw]').fill(json.dumps(fixture(1, 1), ensure_ascii=False))
    el('[data-json-preview]').click()
    el('[data-json-save]').click()
    page.wait_for_function("document.querySelector('jugest-app').shadowRoot.querySelector('.ui-feedback').textContent==='店舗データを保存しました'")
    seed(page, fixture())

    nav('store')
    el('[data-open-store-selector]').first.click()
    search = el('[data-store-search]')
    search.fill('横浜')
    search.evaluate('e=>window.testSearch=e')
    search.press('End')
    search.press('Backspace')
    assert search.evaluate('e=>e===window.testSearch && e===e.getRootNode().activeElement')
    assert el('.view').evaluate('e=>e.inert')
    search.press('Escape')
    assert el('.sheet').count() == 0
    two_frames(page)
    assert host.evaluate("e=>e.shadowRoot.activeElement.hasAttribute('data-open-store-selector')")
    action('store-data')
    cell = el('[data-vps-matrix-cell]').first
    cell.wait_for()
    cell.evaluate('e=>window.testCell=e')
    cell.click()
    detail = el('.vps-matrix-floating')
    assert detail.is_visible() and cell.evaluate('e=>e===window.testCell')
    audit('matrix-detail', '.vps-matrix-floating small')
    if evidence:
        page.screenshot(path=evidence / 'matrix-detail.png')
    old = detail.inner_text()
    el('[data-vps-matrix-detail-close]').click()
    assert not detail.count() and cell.evaluate('e=>e===e.getRootNode().activeElement')
    # Same shop, dates, row count, G and total difference. Earlier data must
    # still be replaced when the actual observation changes.
    updated = fixture()
    chosen = cell.get_attribute('data-table-no')
    target_date = cell.get_attribute('data-date')
    chosen_date = next(day for day in updated['days'] if day['date'] == target_date)
    next(row for row in chosen_date['machines'] if row['tableNo'] == chosen)['rb'] += 16
    seed(page, updated)
    el(f'[data-vps-matrix-cell][data-date="{target_date}"][data-table-no="{chosen}"]').click()
    assert detail.inner_text() != old
    el('[data-vps-matrix-detail-close]').click()
    q = el('[data-vps-matrix-search]')
    q.fill('201')
    assert el('[data-vps-matrix-row]:visible').count() == 1
    q.fill('該当なし')
    assert el('[data-vps-matrix-search-empty]').is_visible()
    q.fill('')
    el('[data-vps-matrix-density]').select_option('dense')
    assert el('.vps-matrix-wrap').evaluate("e=>e.classList.contains('vps-matrix-dense')")
    el('[data-vps-machine-filter=data] summary').click()
    el('[data-vps-machine-action=none]').first.click()
    el('[data-vps-store-data-summary]').get_by_text('選択中の機種はありません。',exact=True).first.wait_for()
    el('[data-vps-machine-action=all]').first.click()
    el('[data-vps-matrix-cell]').first.wait_for()
    nav('home')
    el('[data-notification-toggle]').click()
    el('[data-notification-panel]').wait_for()
    el('[data-notification-toggle]').press('Escape')
    assert el('[data-notification-panel]').count() == 0
    assert not errors and not blocked, (errors, blocked)
    context.close()
    return dict(width=width, screens=screens, contrast=colors, errors=errors, blocked=blocked)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--engine', choices=['webkit','chromium'], default='chromium')
    parser.add_argument('--chromium-path')
    parser.add_argument('--widths', default='320,390,430,1440')
    parser.add_argument('--evidence', type=Path)
    args = parser.parse_args()
    with local_server(ROOT) as url, sync_playwright() as pw:
        options = {'executable_path':args.chromium_path} if args.chromium_path and args.engine=='chromium' else {}
        browser = getattr(pw,args.engine).launch(headless=True, **options)
        for width in map(int,args.widths.split(',')):
            folder=args.evidence/f'{args.engine}-{width}' if args.evidence else None
            print(json.dumps(check(browser,url,width,folder),ensure_ascii=False),flush=True)
        browser.close()
