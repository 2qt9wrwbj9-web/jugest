"""Paired timings, alternating order, against two local checkouts. Uses synthetic data only."""
import argparse
import importlib.util
import json
from pathlib import Path
from statistics import median
from playwright.sync_api import sync_playwright

spec = importlib.util.spec_from_file_location('ui', Path(__file__).with_name('workspace-interface-browser.py'))
ui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ui)

def sample(browser, url, dataset):
    context = browser.new_context(viewport={'width':390,'height':844}, locale='ja-JP', service_workers='block')
    context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
    page = context.new_page()
    page.goto(url, wait_until='networkidle')
    paint = page.evaluate("performance.getEntriesByName('first-contentful-paint')[0].startTime")
    ui.seed(page, dataset)
    ui.two_frames(page)
    values = page.evaluate("""async ()=>{
      const app=document.querySelector('jugest-app'), root=app.shadowRoot;
      const frames=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const measure=async action=>{const start=performance.now();action();await frames();return performance.now()-start};
      app.navigate('judgement');app.acceptMachineRows([{machine:'my',games:'5240',bb:'21',rb:'19',diff:'740'}]);await frames();
      const judge=await measure(()=>root.querySelector('[data-observed-action=judge]').click());
      const then=performance.now();app.handleAction('store-data');
      while(!root.querySelector('.vps-matrix-cell') && performance.now()-then<10000)await frames();
      await frames();const open=performance.now()-then;
      const all=root.querySelectorAll('.vps-matrix-cell');if(all.length!==3180)throw Error('cells: '+all.length);
      const first=all[0],detail=await measure(()=>first.click());
      if(!root.querySelector('.vps-matrix-floating'))throw Error('missing detail');
      const filter=await measure(()=>{const q=root.querySelector('[data-vps-matrix-search]');q.value='201';q.dispatchEvent(new Event('input',{bubbles:true}))});
      if(root.querySelectorAll('[data-vps-matrix-row]:not([hidden])').length!==1)throw Error('filter');
      return {judge,open,detail,filter,cellPreserved:first.isConnected}
    }""")
    context.close()
    return {'firstPaint':paint,**values}

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('baseline',type=Path)
    parser.add_argument('--chromium-path')
    parser.add_argument('--pairs',default=7,type=int)
    args=parser.parse_args()
    samples={'production':[],'integrated':[]}
    with ui.local_server(args.baseline.resolve()) as old, ui.local_server(ui.ROOT) as new, sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium_path)
        for i in range(args.pairs):
            variants=[('production',old),('integrated',new)]
            for label,url in variants[::1 if i%2==0 else -1]:
                samples[label].append(sample(browser,url,ui.fixture(106,30)))
        print(json.dumps({'rows':106,'days':30,'pairs':args.pairs,'browser':browser.version,'samples':samples,
                          'mediansMs':{label:{key:round(median(v[key] for v in values),1)
                          for key in ('firstPaint','judge','open','detail','filter')} for label,values in samples.items()}},indent=2))
