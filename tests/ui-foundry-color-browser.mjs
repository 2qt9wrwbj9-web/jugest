// Independent browser smoke test. Never connects to production or external services.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createWebServer} from '../vps/src/web-server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=process.cwd(),tmp=fs.mkdtempSync(path.join(tmpdir(),'jugest-ui-refresh-'));
const evidence=path.resolve(process.env.JUGEST_UI_EVIDENCE_DIR||path.join(tmp,'evidence'));
fs.mkdirSync(evidence,{recursive:true});
function staticServer(base){
 const publicDir=path.join(base,'public');
 return createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname.startsWith('/api/')){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:true,stores:[],items:[],receipts:[],linked:false}));return;}
  const file=path.resolve(publicDir,'.'+(u.pathname==='/'?'/index.html':u.pathname));
  if(!file.startsWith(publicDir+path.sep)){res.writeHead(403);res.end();return;}
  try{res.writeHead(200,{'content-type':{'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json'}[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file))}
  catch{res.writeHead(404);res.end()}
 });
}
const servers=[['built',staticServer(root)],['patched',createWebServer({rootDir:root,relayDbPath:path.join(tmp,'relay.sqlite'),canonicalDbPath:path.join(tmp,'canonical.sqlite'),rawRoot:path.join(tmp,'raw'),accessConfig:null})]];
if(process.env.JUGEST_BASELINE_ROOT)servers.unshift(['baseline',staticServer(path.resolve(process.env.JUGEST_BASELINE_ROOT))]);
const results=[];const issues=[];const baselineMode=process.env.FOUNDRY_BASELINE==='1';
function check(ok,message){if(!ok)issues.push(message)}
let browser;
try{
 for(const [,s] of servers){s.listen(0,'127.0.0.1');await once(s,'listening')}
 browser=await chromium.launch({headless:true,...(process.env.JUGEST_BROWSER_EXECUTABLE_PATH?{executablePath:process.env.JUGEST_BROWSER_EXECUTABLE_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const [delivery,server] of servers)for(const width of [320,390,430,1280]){
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({viewport:{width,height:width>600?900:844},deviceScaleFactor:1,reducedMotion:process.env.FOUNDRY_MOTION==='1'?'no-preference':'reduce',serviceWorkers:'block',isMobile:width<600,hasTouch:width<600});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('jugest-app')?.state&&window.JUGESTGroupJudge);
  const host=page.locator('jugest-app');
  const nav=host.locator('.bottom-nav');
  const times=[];
  for(const ws of ['home','judgement','live','store','records','data']){
   const button=nav.locator('[data-workspace="'+ws+'"]');
   const start=performance.now();
   await button.click();
   await page.waitForFunction(ws=>document.querySelector('jugest-app')?.state.workspace===ws,ws);
   times.push(Math.round(performance.now()-start));
   if(delivery==='patched'&&ws==='store'){
    await page.waitForFunction(()=>{const root=document.querySelector('jugest-app')?.shadowRoot;return root?.querySelector('[data-store-v2-style]')?.dataset.ready==='1'&&!!root?.querySelector('.sv2-overview')});
    const style=await host.locator('.sv2-tabs').evaluate(e=>({border:getComputedStyle(e).borderTopWidth,display:getComputedStyle(e).display}));
    assert.deepEqual(style,{border:'1px',display:'grid'},'Store styles must be loaded before rendering the enhanced overview');
    const colors=await host.locator('.sv2-overview .sv2-card-head b').evaluateAll(els=>els.slice(0,3).map(el=>getComputedStyle(el).color));
    check(JSON.stringify(colors)===JSON.stringify(['rgb(101, 217, 237)','rgb(193, 175, 255)','rgb(145, 184, 255)']),delivery+'/'+width+' store colors '+JSON.stringify(colors));

   }

   const geometry=await host.evaluate(e=>{
    const r=e.shadowRoot.querySelector('.bottom-nav').getBoundingClientRect();
    const t=e.shadowRoot.querySelector('.topbar').getBoundingClientRect();
    return {scrollWidth:document.documentElement.scrollWidth,innerWidth:innerWidth,bottom:r.bottom,top:t.top,height:innerHeight};
   });
   assert.ok(geometry.scrollWidth<=geometry.innerWidth+1,delivery+'/'+width+'/'+ws+' overflow '+JSON.stringify(geometry));
   assert.ok(Math.abs(geometry.bottom-geometry.height)<=2&&Math.abs(geometry.top)<=2,delivery+'/'+width+'/'+ws+' fixed nav');
   if(delivery!=='baseline'){
    assert.equal(await button.getAttribute('aria-current'),'page');
    assert.equal(await nav.locator('[aria-current="page"]').count(),1);
    assert.equal(await nav.locator('svg').count(),6);
   }
   if(width===390||width===1280)await page.screenshot({path:path.join(evidence,delivery+'-'+width+'-'+ws+'.png')});
   if(delivery!=='baseline'&&ws==='home'){
    const featureColors=await host.locator('.home-shortcuts button>span').evaluateAll(els=>els.map(el=>getComputedStyle(el).color));
    check(JSON.stringify(featureColors)===JSON.stringify(['rgb(145, 184, 255)','rgb(101, 217, 237)','rgb(230, 199, 164)']),delivery+'/'+width+' feature colors '+JSON.stringify(featureColors));
    const bell=host.locator('[data-notification-toggle]');
    await bell.click();
    const pop=host.locator('.notification-popover');await pop.waitFor();
    const bg=await pop.evaluate(e=>getComputedStyle(e).backgroundColor);
    check(bg==='rgb(21, 31, 51)',delivery+'/'+width+' notification surface '+bg);
    if(width===390)await page.screenshot({path:path.join(evidence,delivery+'-'+width+'-notification.png')});
    await bell.click();

    assert.equal(await host.locator('.home-shortcuts button').count(),3);
    await host.locator('[data-action="home-judgement"]').click();
    assert.equal(await host.evaluate(e=>e.state.workspace),'judgement');
    await nav.locator('[data-workspace="home"]').click();
    await host.locator('[data-action="home-store"]').click();
    assert.equal(await host.evaluate(e=>e.state.workspace),'store');
    await nav.locator('[data-workspace="home"]').click();
   }
   if(delivery!=='baseline'&&ws==='judgement'){
    for(const [key,value] of Object.entries({games:'4280',tableNo:'215',bb:'16',rb:'17'}))await host.locator('[data-observed-field="'+key+'"]').fill(value);
    await host.locator('[data-observed-action="judge"]').click();
    await host.locator('.observed-unified-highlights').waitFor();
    const q=await host.evaluate(e=>e.observed.single.result.q);
    assert.equal(q.length,6);assert.ok(Math.abs(q.reduce((a,b)=>a+b,0)-1)<1e-8);
    const style=await host.locator('.observed-unified-highlights strong').first().evaluate(e=>({color:getComputedStyle(e).color,font:parseFloat(getComputedStyle(e).fontSize)}));
    assert.equal(style.color,'rgb(78, 227, 255)');assert.ok(style.font>=29);
    if(width===390||width===1280)await page.screenshot({path:path.join(evidence,delivery+'-'+width+'-result.png')});
   }
   if(delivery==='patched'&&ws==='store'){
    await host.locator('[data-open-store-selector]').first().click();
    await host.locator('.sheet').waitFor();
    assert.equal(await host.locator('.sheet').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(21, 31, 51)');
    const search=host.locator('[data-store-search]');
    const initial=await search.elementHandle();
    await search.fill('検証');
    check(await search.evaluate((e,old)=>e===old,initial),delivery+'/'+width+' search element replaced');
    check(await search.evaluate(e=>e.getAttribute('aria-label')==='店舗名を検索'),delivery+'/'+width+' search has no meaningful accessible name');
    check(await host.locator('main.view').evaluate(e=>e.inert),delivery+'/'+width+' modal background not inert');
    if(!baselineMode){
     const close=host.locator('.sheet .close-btn');
     await search.press('Tab');
     check(await close.evaluate(e=>e.getRootNode().activeElement===e),delivery+'/'+width+' forward focus loop');
     await close.press('Shift+Tab');
     check(await search.evaluate(e=>e.getRootNode().activeElement===e),delivery+'/'+width+' backward focus loop');
     const sheetStyle=await host.locator('.sheet').evaluate(e=>({bottom:getComputedStyle(e).bottom,animation:getComputedStyle(e).animationName}));
     if(width<600)check(sheetStyle.bottom==='0px',delivery+'/'+width+' not bottom anchored');
     if(process.env.FOUNDRY_MOTION!=='1')check(sheetStyle.animation==='none',delivery+'/'+width+' reduced motion ignored');
     else if(width<600)check(sheetStyle.animation==='foundry-sheet-up',delivery+'/'+width+' sheet motion absent');
    }

    if(width===390)await page.screenshot({path:path.join(evidence,delivery+'-'+width+'-selector.png')});
    await search.press('Escape');
    check(await host.locator('.sheet').count()===0,delivery+'/'+width+' Escape did not close');
    if(await host.locator('.sheet').count()===0){
     await page.waitForTimeout(100);
     check(await host.evaluate(e=>e.shadowRoot.activeElement?.hasAttribute('data-open-store-selector')),delivery+'/'+width+' opener focus not restored');
     await host.locator('[data-open-store-selector]').first().click();
    }

    await host.locator('[data-close-sheet]').last().click();
    await host.locator('.sheet').waitFor({state:'detached'});
   }

  }
  assert.deepEqual(errors,[],delivery+'/'+width+' JS exceptions');
  if(delivery!=='baseline')assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor),'rgb(13, 22, 38)');
  results.push({delivery,width,workspaces:6,navClickMs:times});
  await context.close();
 }
 console.log(JSON.stringify({results,issues},null,2));if(!baselineMode)assert.deepEqual(issues,[]);
}finally{await browser?.close();for(const [,s] of servers)await new Promise(resolve=>s.close(resolve))}
