import {createVpsAnalyticsClient} from './vps-browser-analytics.mjs';
import {HEAT_BANDS,aggregateStoreRows,machineStoreSummaries,exclusionReasonLabel,normalizeMachineSelection,machineFilterStorageKey,filterMachineSummaries,mergeStoreRows,formatExpectedSetting,settingHeatColor,settingHeatTextColor} from './vps-ui-audit-utils.mjs';

let app=null,root=null,observer=null,scheduled=false,analyticsClient=null;
let preKey='',preData=null,preBusy=false,preError='',rawCache={key:'',days:[]},matrixCell=null,matrixScroll=null;

function esc(value){return String(value??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function bridge(){return globalThis.JUGEST_CORE_BRIDGE||null}
function activeShop(){return String(bridge()?.getActiveStore?.()||'').trim()}
function getAnalyticsClient(){return analyticsClient||(analyticsClient=createVpsAnalyticsClient())}
function fmtDiff(value){const n=Number(value);return Number.isFinite(n)?`${n>=0?'+':''}${Math.round(n).toLocaleString('ja-JP')}枚`:'—'}
function fmtRate(value){const n=Number(value);return Number.isFinite(n)?`${n.toFixed(2)}%`:'—'}
function fmtWinRate(summary){const total=Number(summary?.rowCount),wins=Number(summary?.winCount),rate=Number(summary?.winRate);return total>0&&Number.isFinite(wins)&&Number.isFinite(rate)?`${rate.toFixed(1)}% (${wins}/${total})`:'—'}
function fmtSetting(value){return formatExpectedSetting(value)}
function fmtGames(value){const n=Number(value);return Number.isFinite(n)?`${Math.round(n).toLocaleString('ja-JP')}G`:'—'}
function fmtRaw(value,digits=3){const n=Number(value);return Number.isFinite(n)?n.toFixed(digits):'—'}
function schedule(){if(scheduled)return;scheduled=true;(globalThis.requestAnimationFrame||globalThis.setTimeout)(()=>{scheduled=false;reconcile()},0)}

function styleText(){return `
.vps-audit-summary{margin:12px 0 16px}.vps-audit-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}.vps-audit-kpi{background:#fff;border:1px solid #e1e6f2;border-radius:14px;padding:11px}.vps-audit-kpi small{display:block;color:#77839b;font-size:10px;margin-bottom:4px}.vps-audit-kpi b{display:block;color:#172342;font-size:16px;font-variant-numeric:tabular-nums}.vps-audit-machine-title{font-size:12px;font-weight:800;color:#52617d;margin:14px 0 7px}.vps-audit-machines{display:grid;gap:8px}.vps-audit-machine{background:#fff;border:1px solid #e1e6f2;border-radius:14px;padding:11px}.vps-audit-machine>b{display:block;color:#172342;margin-bottom:7px}.vps-audit-machine-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}.vps-audit-machine-grid span{background:#f7f9ff;border-radius:9px;padding:7px;min-width:0}.vps-audit-machine-grid small{display:block;color:#7b8599;font-size:9px}.vps-audit-machine-grid strong{display:block;color:#1c2948;font-size:12px;margin-top:2px;overflow:hidden;text-overflow:ellipsis}.vps-machine-filter{margin:8px 0 10px;border:1px solid #dfe5f1;border-radius:14px;background:#fff;overflow:hidden}.vps-machine-filter>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;cursor:pointer;color:#1f3158;font-size:12px;font-weight:800}.vps-machine-filter>summary::-webkit-details-marker{display:none}.vps-machine-filter>summary b{color:#3564d8;font-size:11px;font-variant-numeric:tabular-nums}.vps-machine-filter-panel{border-top:1px solid #edf0f6;padding:10px}.vps-machine-filter-actions{display:flex;gap:8px;margin-bottom:8px}.vps-machine-filter-actions button{appearance:none;border:1px solid #d7deeb;background:#f7f9ff;color:#315dc5;border-radius:10px;padding:8px 11px;font-size:11px;font-weight:800}.vps-machine-filter-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.vps-machine-filter-choice{display:flex;align-items:center;gap:8px;min-width:0;background:#f8faff;border:1px solid #e8ecf5;border-radius:10px;padding:9px 10px;color:#283754;font-size:11px;font-weight:700}.vps-machine-filter-choice input{width:17px;height:17px;accent-color:#3866e8;flex:0 0 auto}.vps-machine-filter-choice span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vps-pre-audit-note{font-size:11px;line-height:1.5;color:#61708c;background:#f4f7ff;border:1px solid #dce5ff;border-radius:11px;padding:9px 10px;margin:9px 0}.vps-pre-audit-row{display:grid;grid-template-columns:32px 1fr auto;gap:10px;align-items:start;background:#fff;border:1px solid #e2e7f1;border-radius:14px;padding:11px}.vps-pre-audit-row .rank{font-weight:900;color:#245fe7;text-align:center;padding-top:2px}.vps-pre-audit-main>b{display:block;color:#172342}.vps-pre-audit-main>small{display:block;color:#68758e;margin-top:4px;line-height:1.45}.vps-pre-audit-score{text-align:right}.vps-pre-audit-score b{display:block;color:#172342;font-size:20px}.vps-pre-audit-score small{display:block;color:#71809b;font-size:10px}.vps-pre-evidence{margin-top:7px;font-size:11px;color:#52617d}.vps-pre-evidence summary{font-weight:800;cursor:pointer}.vps-pre-evidence span{display:block;padding:6px 0;border-top:1px solid #edf0f6;line-height:1.45}.vps-exclusion-code{color:#8993a8;font-size:10px;margin-left:5px}.vps-audit-muted{font-size:12px;color:#69758e;padding:10px 0}.store-data-screen.vps-matrix-active .machine-list,.store-data-screen.vps-matrix-active .more-btn{display:none!important}.vps-matrix-head{display:flex;align-items:end;justify-content:space-between;gap:10px;margin:14px 0 8px}.vps-matrix-head>div>b{display:block;color:#172342;font-size:13px}.vps-matrix-head>div>small{display:block;color:#78849a;font-size:10px;margin-top:3px}.vps-matrix-period{display:grid;gap:3px}.vps-matrix-period small{font-size:9px;color:#7b879a}.vps-matrix-period select{border:1px solid #dce3ef;border-radius:9px;background:#fff;color:#243452;padding:7px 9px;font-size:11px;font-weight:800}.vps-setting-legend{display:grid;grid-template-columns:repeat(4,1fr);border-radius:9px;overflow:hidden;margin:7px 0 10px;border:1px solid #e0e5ee}.vps-setting-legend span{padding:5px 4px;text-align:center;font-size:9px;font-weight:900}.vps-matrix-wrap{overflow:auto;max-height:62vh;border:1px solid #dfe5ef;border-radius:12px;background:#fff;-webkit-overflow-scrolling:touch}.vps-matrix{border-collapse:separate;border-spacing:0;min-width:max-content;font-size:10px}.vps-matrix th,.vps-matrix td{padding:0;border-right:1px solid #edf0f5;border-bottom:1px solid #edf0f5;height:36px;text-align:center}.vps-matrix th{position:sticky;top:0;z-index:4;background:#f7f9fc;color:#52617d;font-weight:900;min-width:54px;padding:0 7px}.vps-matrix .vps-matrix-label{position:sticky;left:0;z-index:3;background:#fff;text-align:left;min-width:154px;max-width:154px;padding:6px 9px}.vps-matrix thead .vps-matrix-label{z-index:6;background:#f7f9fc}.vps-matrix-label b{display:block;color:#182641;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.vps-matrix-label small{display:block;color:#7c8799;font-size:9px;margin-top:2px}.vps-matrix-cell{appearance:none;border:0;width:54px;height:35px;margin:0;background:var(--heat);color:var(--heat-text);font:inherit;font-weight:900;font-variant-numeric:tabular-nums}.vps-matrix-cell:active{filter:brightness(.93)}.vps-matrix-detail{display:grid;grid-template-columns:1.4fr repeat(5,minmax(0,1fr));gap:5px;background:#f7f9ff;border:1px solid #e1e7f4;border-radius:11px;padding:8px;margin:8px 0}.vps-matrix-detail>div{min-width:0}.vps-matrix-detail small{display:block;color:#7c8799;font-size:8px}.vps-matrix-detail b{display:block;color:#1d2d4c;font-size:10px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}@media(max-width:560px){.vps-audit-kpis,.vps-audit-machine-grid,.vps-matrix-detail{grid-template-columns:repeat(2,minmax(0,1fr))}.vps-machine-filter-choices{grid-template-columns:1fr}.vps-matrix .vps-matrix-label{min-width:132px;max-width:132px}.vps-matrix-detail>.vps-audit-kpi{padding:7px}}
/* Keep both difference totals wide, with the three smaller metrics on one row. */
@media(max-width:560px){
  .store-data-screen .vps-audit-machine-grid{grid-template-columns:repeat(6,minmax(0,1fr))}
  .store-data-screen .vps-audit-machine-grid>.vps-audit-kpi{grid-column:span 2;min-width:0;padding:8px;overflow-wrap:anywhere}
  .store-data-screen .vps-audit-machine-grid>.vps-audit-kpi:nth-child(-n+2){grid-column:span 3}
}
/* All-store KPIs: 3 cards on the first row, 2 equal-width cards on the second row. */
.store-data-screen .vps-audit-kpis{grid-template-columns:repeat(6,minmax(0,1fr))}
.store-data-screen .vps-audit-kpis>.vps-audit-kpi{grid-column:span 2;min-width:0}
.store-data-screen .vps-audit-kpis>.vps-audit-kpi:nth-child(n+4){grid-column:span 3}
`}
const MATRIX_EVOLUTION_STYLES='\n/* Matrix evolution: original heat thresholds, sticky axes and horizontal scrolling remain intact. */\n.store-data-screen.vps-matrix-active .vps-audit-summary{margin:6px 0 11px}\n.store-data-screen .vps-audit-kpis{gap:5px;margin-bottom:6px}\n.store-data-screen .vps-audit-kpi{padding:7px 9px;border-radius:10px}\n.store-data-screen .vps-audit-kpi small{font-size:9px;margin-bottom:2px}\n.store-data-screen .vps-audit-kpi b{font-size:13px}\n.store-data-screen .vps-matrix-head{margin:7px 0 5px;align-items:center}\n.store-data-screen .vps-matrix-period{grid-template-columns:auto auto;align-items:center;gap:5px}\n.store-data-screen .vps-setting-legend{margin:4px 0 5px}\n.store-data-screen .vps-machine-filter{margin:5px 0}\n.store-data-screen .vps-machine-filter>summary{padding:7px 10px}\n.store-data-screen .vps-audit-machine-title{margin:9px 0 5px}\n.store-data-screen .vps-matrix-tools{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px;align-items:end;margin:7px 0 5px}\n.store-data-screen .vps-matrix-search{display:grid;gap:3px;min-width:0}\n.store-data-screen .vps-matrix-density{display:grid;gap:3px}\n.store-data-screen .vps-matrix-search small,.store-data-screen .vps-matrix-density small{font-size:9px;color:#78849a;font-weight:750}\n.store-data-screen .vps-matrix-search input,.store-data-screen .vps-matrix-density select{box-sizing:border-box;min-height:39px;border:1px solid #dce3ef;border-radius:9px;background:#fff;color:#233451;font-size:12px;padding:7px 9px;min-width:0;width:100%}\n.store-data-screen .vps-matrix-density select{width:84px;font-size:11px;font-weight:800}\n.store-data-screen .vps-matrix-match-count{font-size:10px;color:#647390;line-height:1.3;margin:0 0 5px}\n.store-data-screen .vps-matrix-match-count::after{content:attr(data-count)}\n.store-data-screen .vps-matrix-search-empty{padding:9px 7px;text-align:center;font-size:11px;color:#66758e}\n.store-data-screen .vps-matrix-search-empty[hidden],.vps-matrix-floating[hidden],.store-data-screen .vps-matrix tbody tr[hidden]{display:none!important}\n.store-data-screen .vps-matrix-cell[aria-pressed="true"]{outline:2px solid #214fc3;outline-offset:-2px;box-shadow:inset 0 0 0 1px #fff}\n.vps-matrix-floating{position:fixed;bottom:calc(78px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:65;box-sizing:border-box;width:min(430px,calc(100vw - 16px));margin:0;border:1px solid #b9c8e5;background:#f7faff;border-radius:13px;padding:10px 9px;box-shadow:0 8px 28px #15274835;grid-template-columns:minmax(0,1.5fr) repeat(5,minmax(0,1fr));align-items:center}\n.vps-matrix-floating>.vps-matrix-detail-close{position:absolute;top:-9px;right:-6px;border:1px solid #d6dff0;background:#fff;border-radius:50%;width:26px;height:26px;cursor:pointer;font-size:15px;color:#405275}\n.vps-matrix-floating>div:first-of-type{min-width:0}\n.vps-matrix-floating b{font-size:10px}\n.vps-matrix-floating small{font-size:8px}\n.store-data-screen.vps-matrix-active .vps-matrix-wrap{max-height:65vh}\n.store-data-screen .vps-matrix-dense .vps-matrix th,.store-data-screen .vps-matrix-dense .vps-matrix td{height:28px}\n.store-data-screen .vps-matrix-dense .vps-matrix th{padding:0 3px;min-width:45px;font-size:9px}\n.store-data-screen .vps-matrix-dense .vps-matrix .vps-matrix-label{min-width:110px;max-width:110px;padding:3px 6px}\n.store-data-screen .vps-matrix-dense .vps-matrix-label b{font-size:9px}\n.store-data-screen .vps-matrix-dense .vps-matrix-label small{font-size:8px;margin-top:1px}\n.store-data-screen .vps-matrix-dense .vps-matrix-cell{width:45px;height:27px;font-size:9px}\n@media(max-width:560px){\n .vps-matrix-floating{grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}\n .vps-matrix-floating>div:first-of-type{grid-column:1/-1;border-bottom:1px solid #dfe6f4;padding-bottom:4px}\n .vps-matrix-floating .vps-audit-kpi{border:0;padding:2px;min-width:0;background:transparent}\n .vps-matrix-floating .vps-audit-kpi b{font-size:11px}\n .store-data-screen .vps-matrix-dense .vps-matrix .vps-matrix-label{min-width:95px;max-width:95px}\n}\n';
const MATRIX_SMALL_SCREEN_STYLES='@media(max-width:359px){.vps-matrix-floating{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:5px}}';
function ensureStyle(){if(!root||root.querySelector('style[data-vps-audit-store]'))return;const style=document.createElement('style');style.dataset.vpsAuditStore='';style.textContent=styleText()+MATRIX_EVOLUTION_STYLES+MATRIX_SMALL_SCREEN_STYLES;root.append(style)}

function kpi(label,value){return `<div class="vps-audit-kpi"><small>${esc(label)}</small><b>${esc(value)}</b></div>`}
function machineCards(rows,{trend=false}={}){return rows.map(row=>`<div class="vps-audit-machine"><b>${esc(row.machineName||row.machine)}</b><div class="vps-audit-machine-grid">${trend?`${kpi('平均設定',fmtSetting(row.avgExpectedSetting))}${kpi('平均出率',fmtRate(row.actualRate))}`:`${kpi('総差枚',fmtDiff(row.totalDiff))}${kpi('平均差枚',fmtDiff(row.avgDiff))}${kpi('平均G',fmtGames(row.avgGames))}${kpi('平均出率',fmtRate(row.actualRate))}${kpi('平均設定',fmtSetting(row.avgExpectedSetting))}${kpi('勝率',fmtWinRate(row))}${kpi('台数',Number.isFinite(Number(row.rowCount))?`${Number(row.rowCount)}台`:'—')}`}</div></div>`).join('')}
function matrixPeriodKey(shop){return `jugest:vps-store-matrix-period:v1:${encodeURIComponent(String(shop||''))}`}
function readMatrixPeriod(shop){try{const value=String(globalThis.localStorage?.getItem(matrixPeriodKey(shop))||'30');return ['7','14','30','60','120'].includes(value)?value:'30'}catch{return '30'}}
function writeMatrixPeriod(shop,value){const period=['7','14','30','60','120'].includes(String(value))?String(value):'30';try{globalThis.localStorage?.setItem(matrixPeriodKey(shop),period)}catch{}return period}
function readMachineSelection(scope,shop,available){
  try{
    const raw=globalThis.localStorage?.getItem(machineFilterStorageKey(scope,shop));
    if(raw===null||raw===undefined)return normalizeMachineSelection(available,null);
    const parsed=JSON.parse(raw);return normalizeMachineSelection(available,Array.isArray(parsed)?parsed:null);
  }catch{return normalizeMachineSelection(available,null)}
}
function writeMachineSelection(scope,shop,available,selected){
  const normalized=normalizeMachineSelection(available,selected),storage=globalThis.localStorage,key=machineFilterStorageKey(scope,shop);
  try{if(storage){if(normalized.length===available.length)storage.removeItem(key);else storage.setItem(key,JSON.stringify(normalized))}}catch{}
  return normalized;
}
function machineFilterHtml(scope,rows,selected){
  const selectedSet=new Set(selected.map(String)),count=selected.length,total=rows.length;
  return `<details class="vps-machine-filter" data-vps-machine-filter="${esc(scope)}"><summary><span>機種を選択</span><b>${count}/${total}</b></summary><div class="vps-machine-filter-panel"><div class="vps-machine-filter-actions"><button type="button" data-vps-machine-action="all">全選択</button><button type="button" data-vps-machine-action="none">全解除</button></div><div class="vps-machine-filter-choices">${rows.map(row=>`<label class="vps-machine-filter-choice"><input type="checkbox" data-vps-machine-choice value="${esc(row.machine)}"${selectedSet.has(String(row.machine))?' checked':''}><span>${esc(row.machineName||row.machine)}</span></label>`).join('')}</div></div></details>`;
}
function preserveFilterOpen(node,scope){return Boolean(node?.querySelector?.(`[data-vps-machine-filter="${scope}"]`)?.open)}
function restoreFilterOpen(screen,scope,open){if(open){const details=screen?.querySelector?.(`[data-vps-machine-filter="${scope}"]`);if(details)details.open=true}}
function rawDays(shop){
  const dates=bridge()?.getStoreDates?.(shop,400)||[],key=`${shop}|${dates.length}|${dates[0]||''}|${dates.at?.(-1)||''}`;
  if(rawCache.key===key)return rawCache.days;
  const all=bridge()?.getVpsBackfillDays?.()||[];rawCache={key,days:(Array.isArray(all)?all:[]).filter(day=>day?.shop===shop)};return rawCache.days;
}
function storeRows(shop,date,judge=false){
  const b=bridge(),day=judge?b?.getVpsJudgedStoreDay?.(shop,date):null,display=day?.rows||b?.getStoreDay?.(shop,date)?.rows||[],raw=rawDays(shop).find(day=>day?.date===date)?.machines;
  return mergeStoreRows(display,raw);
}

function matrixSource(shop,period){
  const allDates=bridge()?.getStoreDates?.(shop,120)||[],dates=allDates.slice(0,Math.max(1,Number(period)||30)),byDate=new Map(),flat=[];
  for(const date of dates){const rows=storeRows(shop,date,true);byDate.set(date,rows);for(const row of rows)flat.push({...row,date})}
  const machines=machineStoreSummaries(flat),groups=new Map();
  for(const row of flat){const key=`${row.machine}|${row.tableNo}`;if(!groups.has(key))groups.set(key,{machine:String(row.machine||''),machineName:String(row.machineName||row.machine||''),tableNo:String(row.tableNo||''),days:new Map()});groups.get(key).days.set(row.date,row)}
  const tableRows=[...groups.values()].sort((a,b)=>String(a.machineName).localeCompare(String(b.machineName),'ja')||String(a.tableNo).localeCompare(String(b.tableNo),'ja',{numeric:true}));
  return {dates,byDate,flat,machines,tableRows,loadedDays:[...byDate.values()].filter(rows=>rows.length).length};
}

let matrixSearchState={shop:'',query:''};
function matrixCurrentSearch(shop){return matrixSearchState.shop===shop?matrixSearchState.query:''}
function matrixDensityKey(shop){return `jugest:vps-store-matrix-density:v1:${encodeURIComponent(String(shop||''))}`}
function readMatrixDensity(shop){try{return globalThis.localStorage?.getItem(matrixDensityKey(shop))==='dense'?'dense':'standard'}catch{return 'standard'}}
function writeMatrixDensity(shop,mode){const value=mode==='dense'?'dense':'standard';try{globalThis.localStorage?.setItem(matrixDensityKey(shop),value)}catch{}return value}
function matrixMatches(row,search){return !search||`${row.tableNo||''} ${row.machineName||''}`.toLocaleLowerCase('ja').includes(String(search).trim().toLocaleLowerCase('ja'))}
function applyMatrixSearch(panel,search){
 const q=String(search||'').trim().toLocaleLowerCase('ja'),rows=[...(panel?.querySelectorAll?.('[data-vps-matrix-row]')||[])];let visible=0,selectedVisible=false;
 for(const row of rows){const match=!q||String(row.dataset.searchText||'').toLocaleLowerCase('ja').includes(q);row.hidden=!match;if(match)visible++;if(match&&row.querySelector('.vps-matrix-cell[aria-pressed="true"]'))selectedVisible=true}
 const count=panel?.querySelector?.('[data-vps-matrix-match-count]');if(count)count.dataset.count=`${visible} / ${rows.length}台`;
 const empty=panel?.querySelector?.('[data-vps-matrix-search-empty]');if(empty)empty.hidden=visible!==0;
 const detail=root?.querySelector?.('.vps-matrix-floating');if(detail)detail.hidden=!selectedVisible;
}
function matrixDetailHtml(source,shop){
 if(!matrixCell||matrixCell.shop!==shop)return'';const rows=source.byDate.get(matrixCell.date)||[],row=rows.find(item=>String(item.machine)===matrixCell.machine&&String(item.tableNo)===matrixCell.tableNo);if(!row)return'';
 return `<div class="vps-matrix-detail" data-vps-matrix-detail role="region" aria-label="選択台の詳細"><button type="button" class="vps-matrix-detail-close" data-vps-matrix-detail-close aria-label="詳細を閉じる">×</button><div><small>${esc(matrixCell.date)}</small><b>${esc(row.machineName||row.machine)} ${esc(row.tableNo)}番</b></div>${kpi('期待設定',fmtSetting(row.expectedSetting))}${kpi('G',fmtGames(row.games))}${kpi('BB',Number(row.bb)||0)}${kpi('RB',Number(row.rb)||0)}${kpi('差枚',fmtDiff(row.diff))}</div>`;
}
function matrixLegend(){
 const ranges=HEAT_BANDS.map((band,i)=>{
   const previous=HEAT_BANDS[i-1]?.max;
   const label=i===0?`${band.max}以下`:i===HEAT_BANDS.length-1?`${previous}超`:`${previous}超〜${band.max}`;
   return `<span style="background:${band.color}">${label}</span>`;
 });
 return `<div class="vps-setting-legend" aria-label="期待設定の色分け">${ranges.join('')}</div>`;
}
function matrixHtml(source,selected,{search='',density='standard'}={}){
 const allowed=new Set(selected.map(String)),rows=source.tableRows.filter(row=>allowed.has(String(row.machine))),dates=[...source.dates].sort((a,b)=>String(b).localeCompare(String(a)));
 if(!source.dates.length)return '<div class="vps-audit-muted">表示できる日付がありません。</div>';
 if(!rows.length)return '<div class="vps-audit-muted">選択中の機種はありません。</div>';
 const head=dates.map(date=>{const parts=String(date).split('-');return `<th>${esc(`${Number(parts[1])}/${Number(parts[2])}`)}</th>`}).join('');
 const matches=rows.filter(row=>matrixMatches(row,search)).length;
 const body=rows.map(row=>`<tr data-vps-matrix-row data-search-text="${esc(`${row.tableNo||''} ${row.machineName||''}`)}" ${matrixMatches(row,search)?'':'hidden'}><td class="vps-matrix-label"><b>${esc(row.machineName)}</b><small>${esc(row.tableNo)}番</small></td>${dates.map(date=>{const item=row.days.get(date),es=item?.expectedSetting==null?NaN:Number(item.expectedSetting),ok=Number.isFinite(es),heat=settingHeatColor(ok?es:null),text=settingHeatTextColor(ok?es:null),chosen=!!item&&matrixCell?.date===date&&matrixCell?.machine===row.machine&&matrixCell?.tableNo===row.tableNo;return `<td><button type="button" class="vps-matrix-cell" data-vps-matrix-cell aria-label="${esc(row.machineName)} ${esc(row.tableNo)}番 ${esc(date)} 期待設定 ${ok?es.toFixed(2):'未算出'}" data-date="${esc(date)}" data-machine="${esc(row.machine)}" data-table-no="${esc(row.tableNo)}" style="--heat:${heat};--heat-text:${text}" aria-pressed="${chosen}" ${item?'':'disabled'}>${ok?es.toFixed(2):'—'}</button></td>`}).join('')}</tr>`).join('');
 return `<div class="vps-matrix-tools"><label class="vps-matrix-search"><small>台番・機種を検索</small><input type="search" data-vps-matrix-search aria-label="台番・機種を検索" placeholder="例：412 / マイジャグ" value="${esc(search)}" autocomplete="off"></label><label class="vps-matrix-density"><small>表示密度</small><select data-vps-matrix-density aria-label="表示密度"><option value="standard" ${density==='standard'?'selected':''}>標準</option><option value="dense" ${density==='dense'?'selected':''}>高密度</option></select></label></div><p class="vps-matrix-match-count" data-vps-matrix-match-count data-count="${matches} / ${rows.length}台"></p>${matrixLegend()}<div class="vps-matrix-wrap ${density==='dense'?'vps-matrix-dense':''}"><table class="vps-matrix"><thead><tr><th class="vps-matrix-label">機種 / 台番</th>${head}</tr></thead><tbody>${body}</tbody></table></div><p class="vps-matrix-search-empty" data-vps-matrix-search-empty ${matches?'hidden':''}>条件に一致する台がありません。</p>`;
}

// A shop-data update replaces the workspace node. Keep derived display rows only for
// that node and period. A cell inspection or a filter edit shares the same source.
let matrixView=null;
function showMatrixDetail(source,shop){
  root.querySelector('.vps-matrix-floating')?.remove();
  const html=matrixDetailHtml(source,shop);
  if(!html)return;
  const template=document.createElement('template');template.innerHTML=html;
  const floating=template.content.firstElementChild;
  floating.classList.add('vps-matrix-floating');
  root.append(floating);
}
function reconcileStoreData(){
  const screen=root?.querySelector('.store-data-screen');
  if(!screen){matrixView=null;root?.querySelector('.vps-matrix-floating')?.remove();return}
  screen.classList.add('vps-matrix-active');
  const shop=activeShop(),date=String(screen.querySelector('[data-store-date]')?.value||'').trim(),period=readMatrixPeriod(shop);
  const {source,overall,dayMachines}=dataForScreen(screen,shop,period,date);
  const availableSummaries=source.machines.length?source.machines:dayMachines,available=availableSummaries.map(row=>String(row.machine));
  const selected=readMachineSelection('data',shop,available),currentMachines=filterMachineSummaries(dayMachines,selected);
  const key=JSON.stringify([shop,date,period,selected]);
  let node=screen.querySelector('[data-vps-store-data-summary]');
  if(node?.dataset.key===key)return;
  const wasOpen=preserveFilterOpen(node,'data');
  const active=root.activeElement;
  const focusedChoice=active?.matches?.('[data-vps-machine-choice]')?active.value:null;
  const focusedAction=active?.dataset?.vpsMachineAction;
  const oldWrap=node?.querySelector('.vps-matrix-wrap');
  if(oldWrap)matrixScroll={shop,left:oldWrap.scrollLeft,top:oldWrap.scrollTop};
  const periodOptions=[7,14,30,60,120].map(value=>`<option value="${value}" ${String(value)===period?'selected':''}>${value}日</option>`).join('');
  const html=`<section class="vps-audit-summary" data-vps-store-data-summary data-key="${esc(key)}"><div class="vps-audit-machine-title">全台データ</div><div class="vps-audit-kpis">${kpi('総差枚',fmtDiff(overall.totalDiff))}${kpi('平均差枚',fmtDiff(overall.avgDiff))}${kpi('平均G',fmtGames(overall.avgGames))}${kpi('勝率',fmtWinRate(overall))}${kpi('平均出率',fmtRate(overall.actualRate))}</div><div class="vps-matrix-head"><div><b>期待設定ヒートマップ</b><small>${source.loadedDays}/${source.dates.length}日 読込済み</small></div><label class="vps-matrix-period"><small>表示期間</small><select data-vps-matrix-period>${periodOptions}</select></label></div>${machineFilterHtml('data',availableSummaries,selected)}${matrixHtml(source,selected,{search:matrixCurrentSearch(shop),density:readMatrixDensity(shop)})}${matrixDetailHtml(source,shop)}<div class="vps-audit-machine-title">機種別データ</div><div class="vps-audit-machines">${machineCards(currentMachines)||'<div class="vps-audit-muted">選択中の機種はありません。</div>'}</div></section>`;
  root.querySelector('.vps-matrix-floating')?.remove();node?.remove();
  screen.querySelector('.data-toolbar')?.insertAdjacentHTML('afterend',html);
  const floating=screen.querySelector('[data-vps-matrix-detail]');
  if(floating){
    floating.classList.add('vps-matrix-floating');root.append(floating);
    const chosen=screen.querySelector('.vps-matrix-cell[aria-pressed="true"]');
    floating.hidden=!chosen||chosen.closest('tr')?.hidden===true;
  }
  restoreFilterOpen(screen,'data',wasOpen);
  if(focusedChoice!==null)Array.from(screen.querySelectorAll('[data-vps-machine-choice]')).find(box=>box.value===focusedChoice)?.focus({preventScroll:true});
  if(focusedAction)Array.from(screen.querySelectorAll('[data-vps-machine-action]')).find(button=>button.dataset.vpsMachineAction===focusedAction)?.focus({preventScroll:true});
  if(matrixScroll?.shop===shop){const wrap=screen.querySelector('.vps-matrix-wrap');if(wrap){wrap.scrollLeft=matrixScroll.left;wrap.scrollTop=matrixScroll.top}matrixScroll=null}

}

function dataForScreen(screen,shop,period,date){
  if(matrixView?.screen!==screen||matrixView.shop!==shop||matrixView.period!==period){
    rawCache={key:null,days:[]};
    matrixView={screen,shop,period,source:matrixSource(shop,period),date:null};
  }
  if(matrixView.date!==date){
    const rows=matrixView.source.byDate.get(date)||storeRows(shop,date,true);
    Object.assign(matrixView,{date,overall:aggregateStoreRows(rows),dayMachines:machineStoreSummaries(rows)});
  }
  return matrixView;
}
function trendRows(shop,screen){
  const period=String(screen.querySelector('[data-trend-period]')?.value||'30'),all=bridge()?.getStoreDates?.(shop,400)||[];
  const dates=period==='all'?all:all.slice(0,Math.max(1,Number(period)||30)),rows=[];
  for(const date of dates)for(const row of storeRows(shop,date))rows.push(row);
  return {period,dates,rows};
}
function reconcileTrend(){
  const screen=root?.querySelector('.store-trend-screen');if(!screen||!screen.querySelector('.trend-result-head'))return;
  const shop=activeShop(),source=trendRows(shop,screen),allMachines=machineStoreSummaries(source.rows),available=allMachines.map(row=>String(row.machine)),selected=readMachineSelection('trend',shop,available),machines=filterMachineSummaries(allMachines,selected),key=`${shop}|${source.period}|${source.dates[0]||''}|${source.rows.length}|${JSON.stringify(selected)}`;
  let node=screen.querySelector('[data-vps-trend-machine-summary]');if(node?.dataset.key===key)return;const wasOpen=preserveFilterOpen(node,'trend');
  const html=`<section class="vps-audit-summary" data-vps-trend-machine-summary data-key="${esc(key)}"><div class="vps-audit-machine-title">機種別の設定傾向 / 平均出率</div>${machineFilterHtml('trend',allMachines,selected)}<div class="vps-audit-machines">${machineCards(machines,{trend:true})||'<div class="vps-audit-muted">選択中の機種はありません。</div>'}</div></section>`;
  node?.remove();screen.querySelector('.trend-result-head')?.insertAdjacentHTML('afterend',html);restoreFilterOpen(screen,'trend',wasOpen);
}

function evidenceHtml(row){
  const evidence=Array.isArray(row?.evidence)?row.evidence:[];
  if(!evidence.length)return '<div class="vps-audit-muted">別々の傾向として確認できた根拠なし</div>';
  return `<details class="vps-pre-evidence"><summary>根拠 ${Number(row.evidenceFamilyCount)||0}系統（該当${Number(row.evidenceMatchedCount)||0}件）</summary>${evidence.map(item=>`<span><b>${esc(item.label||item.familyKey||'根拠')}</b><br>信頼 ${Math.round(Number(item.confidence)||0)} / 対象数 ${Number.isFinite(Number(item.support))?Math.round(Number(item.support)):'—'} / 比較倍率（lift） ${fmtRaw(item.lift,3)} / 重み ${fmtRaw(item.weight,3)}</span>`).join('')}</details>`;
}
function renderPreAudit(storeRead){
  const rankings=Array.isArray(storeRead?.rankings)?storeRead.rankings:[];
  return `<div class="vps-pre-audit-note">狙い指数と根拠の信頼度は0〜100の指標です。設定4以上の確率や予測の的中率ではありません。</div>${rankings.slice(0,20).map(row=>`<div class="vps-pre-audit-row"><span class="rank">${Number(row.rank)||'—'}</span><div class="vps-pre-audit-main"><b>${esc(row.tableNo||row.machineKey)}番 ${esc(row.machineName||'')}</b><small>狙い ${Math.round(Number(row.aimScore)||0)} / 根拠の信頼度 ${Math.round(Number(row.evidenceConfidence)||0)}/100 / 独立 ${Number(row.evidenceFamilyCount)||0}系統</small>${evidenceHtml(row)}</div><div class="vps-pre-audit-score"><b>${Math.round(Number(row.aimScore)||0)}</b><small>計算上の点数 ${fmtRaw(row.score,3)}</small></div></div>`).join('')}`;
}
async function loadPre(shop,targetDate){
  const key=`${shop}|${targetDate}`;if(preBusy||preKey===key&&preData)return;
  preKey=key;preData=null;preError='';preBusy=true;try{const payload=await getAnalyticsClient().getStoreRead(shop);if(preKey!==key)return;preData=payload?.storeRead||null}catch(error){if(preKey===key)preError=String(error?.message||error)}finally{if(preKey===key){preBusy=false;schedule()}}
}
function reconcilePre(){
  const plan=root?.querySelector('[data-vps-pre-plan]'),screen=plan?.closest?.('.workspace');if(!plan||!screen)return;
  const shop=activeShop(),targetDate=String(screen.querySelector('[data-plan-date]')?.value||'').trim(),key=`${shop}|${targetDate}`;
  if(!shop||!targetDate)return;
  const list=plan.querySelector('.vps-pre-list');if(!list)return;
  // Use the same immutable response as the primary card; don't issue a second request
  // while the primary card is loading or render evidence from a different response.
  const shared=plan._preStoreRead;
  if(!shared){if(preKey!==key||(!preData&&!preBusy&&!preError))void loadPre(shop,targetDate)}
  if(shared){const hasAudit=Array.isArray(shared.rankings)&&shared.rankings.some(row=>Number.isFinite(Number(row.aimScore)));
    if(hasAudit){if(list._preAuditSource!==shared){list.innerHTML=renderPreAudit(shared);list._preAuditSource=shared}return}
    if(!list.querySelector('[data-vps-audit-pending]'))list.insertAdjacentHTML('afterbegin','<div class="vps-pre-audit-note" data-vps-audit-pending>この予測は以前の形式で保存されています。次回の予測から根拠と信頼度を表示します。</div>');return
  }
  if(preBusy){if(!list.querySelector('[data-vps-audit-loading]'))list.insertAdjacentHTML('afterbegin','<div class="vps-audit-muted" data-vps-audit-loading>予測の根拠を読み込み中…</div>');return}
  const storeRead=preData;if(!storeRead||storeRead.targetDate!==targetDate)return;
  const hasAudit=Array.isArray(storeRead.rankings)&&storeRead.rankings.some(row=>Number.isFinite(Number(row.aimScore)));
  if(!hasAudit){if(!list.querySelector('[data-vps-audit-pending]'))list.insertAdjacentHTML('afterbegin','<div class="vps-pre-audit-note" data-vps-audit-pending>この予測は以前の形式で保存されています。次回の予測から根拠と信頼度を表示します。</div>');return}
  if(list.dataset.vpsAuditKey===key)return;list.innerHTML=renderPreAudit(storeRead);list.dataset.vpsAuditKey=key;
}

function reconcileExclusions(){
  for(const node of root?.querySelectorAll?.('.vps-compare-day-meta')||[]){
    if(node.dataset.vpsExclusionLabel)return;const match=String(node.textContent||'').trim().match(/^除外:\s*([a-z0-9_]+)$/i);if(!match)continue;
    const code=match[1],label=exclusionReasonLabel(code);node.innerHTML=`除外: ${esc(label)}<span class="vps-exclusion-code">${esc(code)}</span>`;node.dataset.vpsExclusionLabel=code;
  }
}
function handleMatrixSearchInput(event){
 const input=event?.target?.closest?.('[data-vps-matrix-search]');if(!input)return;
 const panel=input.closest('[data-vps-store-data-summary]'),shop=activeShop();
 if(!panel)return;matrixSearchState={shop,query:String(input.value||'')};applyMatrixSearch(panel,matrixSearchState.query);
}
function handleMachineFilterChange(event){
  const density=event?.target?.closest?.('[data-vps-matrix-density]');if(density){const mode=writeMatrixDensity(activeShop(),density.value);density.closest('[data-vps-store-data-summary]')?.querySelector('.vps-matrix-wrap')?.classList.toggle('vps-matrix-dense',mode==='dense');return}
 const period=event?.target?.closest?.('[data-vps-matrix-period]');if(period){writeMatrixPeriod(activeShop(),period.value);matrixCell=null;schedule();return}
  const input=event?.target?.closest?.('[data-vps-machine-choice]');if(!input){schedule();return}
  const panel=input.closest('[data-vps-machine-filter]'),scope=String(panel?.dataset?.vpsMachineFilter||''),shop=activeShop(),boxes=[...(panel?.querySelectorAll?.('[data-vps-machine-choice]')||[])],available=boxes.map(box=>String(box.value)),selected=boxes.filter(box=>box.checked).map(box=>String(box.value));
  if(scope&&shop)writeMachineSelection(scope,shop,available,selected);schedule();
}
function handleMachineFilterClick(event){
  const close=event?.target?.closest?.('[data-vps-matrix-detail-close]');
  if(close){
    const chosen=root.querySelector('.vps-matrix-cell[aria-pressed="true"]');
    matrixCell=null;root.querySelector('.vps-matrix-floating')?.remove();
    chosen?.setAttribute('aria-pressed','false');chosen?.focus({preventScroll:true});return;
  }
  const cell=event?.target?.closest?.('[data-vps-matrix-cell]');
  if(cell){
    const wrap=cell.closest?.('.vps-matrix-wrap'),shop=activeShop();
    if(!wrap||!matrixView||!matrixView.screen.contains(cell))return;
    wrap.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
    cell.setAttribute('aria-pressed','true');
    matrixCell={shop,date:cell.dataset.date,machine:cell.dataset.machine,tableNo:cell.dataset.tableNo};
    showMatrixDetail(matrixView.source,shop);return;
  }
  const button=event?.target?.closest?.('[data-vps-machine-action]');if(!button)return;
  const panel=button.closest('[data-vps-machine-filter]'),scope=String(panel?.dataset?.vpsMachineFilter||''),shop=activeShop(),boxes=[...(panel?.querySelectorAll?.('[data-vps-machine-choice]')||[])],available=boxes.map(box=>String(box.value)),selected=button.dataset.vpsMachineAction==='all'?available:[];
  event.preventDefault();for(const box of boxes)box.checked=selected.includes(String(box.value));if(scope&&shop)writeMachineSelection(scope,shop,available,selected);schedule();
}
function reconcile(){if(!root)return;ensureStyle();reconcileStoreData();reconcileTrend();reconcilePre();reconcileExclusions()}
function attach(candidate){
  if(app===candidate&&root===candidate?.shadowRoot)return true;observer?.disconnect();app=candidate;root=candidate?.shadowRoot||null;if(!root)return false;
  observer=new MutationObserver(schedule);observer.observe(root,{childList:true,subtree:true});root.addEventListener('change',handleMachineFilterChange,true);root.addEventListener('input',handleMatrixSearchInput,true);root.addEventListener('click',handleMachineFilterClick,true);schedule();return true;
}
function boot(){const candidate=document.querySelector('jugest-app');if(attach(candidate))return;globalThis.setTimeout(boot,50)}
boot();

export const __test={fmtDiff,fmtRate,fmtSetting,fmtGames,renderPreAudit,machineFilterHtml,readMachineSelection,writeMachineSelection,readMatrixPeriod,writeMatrixPeriod,matrixHtml,matrixMatches,readMatrixDensity,writeMatrixDensity};
