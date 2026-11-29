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
 for(const [delivery,server] of servers.filter(([d])=>d==='patched'))for(const width of [320,390,430,1280]){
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
    await host.evaluate(app=>{
      const shop='検証専用店舗',dates=Array.from({length:30},(_,i)=>new Date(Date.UTC(2026,10,29-i)).toISOString().slice(0,10));
      const rows=Array.from({length:106},(_,i)=>({machine:['my','gogo','funky'][i%3],machineName:['マイジャグラーV','ゴーゴージャグラー3','ファンキージャグラー2'][i%3],tableNo:String(3097+i),games:4220+i,bb:16,rb:14,diff:(i%3-1)*800-66,expectedSetting:[2.12,3.12,4.12,5.12][i%4],q:[.1,.2,.3,.2,.1,.1]}));
      const original=window.JUGEST_CORE_BRIDGE;
      window.JUGEST_CORE_BRIDGE={...original,getActiveStore:()=>shop,getStoreDates:()=>dates,getStoreDay:()=>({rows}),getVpsJudgedStoreDay:()=>({rows}),getVpsBackfillDays:()=>[]};
      app.state.activeStore=shop;app.state.storeDate=dates[0];app.navigate('store','data');
    });
    await host.locator('.sv2-data-title').waitFor();
    await host.locator('.vps-matrix tbody tr').first().waitFor();
    await page.waitForFunction(()=>document.querySelector('jugest-app').shadowRoot.querySelector('[data-vps-store-data-summary]')?.dataset.sv2Compact==='1');
    const audit=await host.evaluate(app=>{
      const root=app.shadowRoot, rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number),lum=s=>rgb(s).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
      const ratio=(fg,bg)=>{const a=lum(fg),b=lum(bg);return(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
      const checks=[];
      const add=(el,bg)=>checks.push({text:el.textContent.trim(),ratio:ratio(getComputedStyle(el).color,bg),background:bg});
      add(root.querySelector('.sv2-data-title'),'rgb(13, 22, 38)');
      for(const card of root.querySelectorAll('.vps-audit-kpis>.vps-audit-kpi'))for(const el of card.querySelectorAll('small,b,.sv2-kpi-denominator'))add(el,getComputedStyle(card).backgroundColor);
      for(const el of root.querySelectorAll('.vps-setting-legend span'))add(el,getComputedStyle(el).backgroundColor);
      return {checks,rows:root.querySelectorAll('.vps-matrix tbody tr').length,cells:root.querySelectorAll('.vps-matrix-cell').length,colors:[...root.querySelectorAll('.vps-matrix tbody tr:first-child .vps-matrix-cell')].slice(0,1).map(x=>x.style.getPropertyValue('--heat'))};
    });
    assert.equal(audit.rows,106);assert.equal(audit.cells,3180);
    for(const item of audit.checks)check(item.ratio>=4.5,delivery+'/'+width+' contrast '+JSON.stringify(item));
    if(width===390)await page.screenshot({path:path.join(evidence,'data-390.png')});
    console.log(JSON.stringify({width,audit}));
    await host.locator('.vps-machine-filter>summary').click();
    const panel=host.locator('.vps-machine-filter-panel');
    check(await panel.evaluate(e=>getComputedStyle(e).backgroundColor)==='rgb(21, 31, 51)',delivery+'/'+width+' filter background');
    await host.locator('.vps-machine-filter>summary').click();
    await nav.locator('[data-workspace="store"]').click();
    await host.locator('.sv2-overview').waitFor();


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


  }
  assert.deepEqual(errors,[],delivery+'/'+width+' JS exceptions');
  if(delivery!=='baseline')assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor),'rgb(13, 22, 38)');
  results.push({delivery,width,workspaces:6,navClickMs:times});
  await context.close();
 }
 console.log(JSON.stringify({results,issues},null,2));if(!baselineMode)assert.deepEqual(issues,[]);
}finally{await browser?.close();for(const [,s] of servers)await new Promise(resolve=>s.close(resolve))}
