// Read-only VPS verification. No prediction or backtest work may run on the handset.
import {createVpsAnalyticsClient} from './vps-browser-analytics.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>v==null||v===''||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('ja-JP',{maximumFractionDigits:2});
const pct=v=>v==null||!Number.isFinite(Number(v))?'—':(100*Number(v)).toFixed(1)+'%';
const lift=v=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)+'×';
const winner=v=>v==='pre_research'?'PRE版':v==='current_shadow'?'現行版':v==='tie'?'引き分け':'未採点';
const value=v=>v==null||!Number.isFinite(Number(v))?'—':Math.max(0,Number(v)).toLocaleString('ja-JP');
function stat(name,result){return '<div class="sv2-verify-stat"><small>'+name+'</small><strong>'+esc(result)+'</strong></div>'}
function message(title,details){return '<div class="sv2-verify-message"><b>'+esc(title)+'</b><span>'+esc(details)+'</span></div>'}
function engineTable(a,b){
 const metrics=[['1位の一致倍率（Top1 lift）',lift(a?.top1?.lift),lift(b?.top1?.lift)],['上位3台の一致倍率（Top3 lift）',lift(a?.top3?.lift),lift(b?.top3?.lift)],['上位5台の一致倍率（Top5 lift）',lift(a?.top5?.lift),lift(b?.top5?.lift)],['順位相関',n(a?.rankCorrelation),n(b?.rankCorrelation)],['対象台カバー率',pct(a?.coverage),pct(b?.coverage)]];
 return '<div class="sv2-verify-matrix-scroll"><table class="sv2-verify-matrix"><thead><tr><th>指標</th><th>PRE版</th><th>現行版</th></tr></thead><tbody>'+
 metrics.map(([key,x,y])=>'<tr><th scope="row">'+key+'</th><td>'+esc(x)+'</td><td>'+esc(y)+'</td></tr>').join('')+'</tbody></table></div>';
}
function hits(a,b){
 const available=['top1','top3','top5'].some(k=>a?.hitRates?.[k]||b?.hitRates?.[k]);if(!available)return '';
 const lane=(x,color)=>{const days=Number(x?.days),hits=Number(x?.hits),valid=x!=null&&Number.isFinite(days)&&days>0&&Number.isFinite(hits)&&hits>=0&&hits<=days;return '<div class="wide-hit-lane"><span class="wide-hit-track"><i style="width:'+(valid?100*hits/days:0)+'%;background:'+color+'"></i></span><b>'+esc(valid?hits+'/'+days+'日':'—')+'</b></div>'};
 return '<section class="wide-hit-panel"><b>実績上位と1台以上一致した日数</b>'+['top1','top3','top5'].map((k,i)=>'<div class="wide-hit-group"><small>'+[ '1位','上位3台','上位5台'][i]+'</small><div>'+lane(a?.hitRates?.[k],'#49cce3')+lane(b?.hitRates?.[k],'#a99ce9')+'</div></div>').join('')+'<small>水色：PRE版 ／ 紫：現行版</small></section>';
}
function metrics(a,b){return '<div class="wide-verify-compare">'+engineTable(a,b)+hits(a,b)+'</div>'}
function periodMetrics(summary){
 const recent=summary?.recent30,available=Number(recent?.days)>0;
 return '<div class="wide-tools">'+buttonForPeriod('取得範囲全体','all',true)+(available?buttonForPeriod('直近'+recent.days+'採点日','recent',false):'')+'</div><section data-wide-verify-period="all">'+metrics(summary.newEngine,summary.currentEngine)+'</section>'+(available?'<section data-wide-verify-period="recent" hidden>'+metrics(recent.newEngine,recent.currentEngine)+'</section>':'');
}
function buttonForPeriod(label,key,active){return '<button type="button" data-wide-verify-window="'+key+'" aria-pressed="'+active+'">'+esc(label)+'</button>'}
function dailyTrend(rows){
 const scored=rows.filter(r=>!r.excludedReason&&['pre_research','current_shadow','tie'].includes(r.winner)).slice().sort((a,b)=>String(a.targetDate).localeCompare(String(b.targetDate)));
 if(!scored.length)return '';
 let sum=0;const ys=scored.map(r=>sum+=r.winner==='pre_research'?1:r.winner==='current_shadow'?-1:0),max=Math.max(1,...ys.map(Math.abs)),x=i=>20+(i+1)*280/scored.length,y=v=>52-v/max*40;
 const points='20,52 '+ys.map((v,i)=>x(i).toFixed(2)+','+y(v).toFixed(2)).join(' ');
 return '<section class="wide-verify-trend"><b>累積優勢差（表示可能な採点日 '+scored.length+'日）</b><svg viewBox="0 0 320 108" role="img" aria-label="累積優勢差 '+esc(sum)+'日"><line x1="20" x2="300" y1="52" y2="52" stroke="#8295b1" stroke-dasharray="4 3"/><polyline points="'+points+'" fill="none" stroke="#49cce3" stroke-width="2"/><text x="20" y="103" fill="currentColor" font-size="9">'+esc(scored[0].targetDate)+'</text><text x="300" y="103" text-anchor="end" fill="currentColor" font-size="9">'+esc(scored.at(-1).targetDate)+'</text><text x="315" y="11" text-anchor="end" fill="currentColor" font-size="10">'+(sum>0?'+':'')+sum+'日</text></svg><small>PRE版優勢の日に+1、現行版優勢の日に−1。性能差の大きさではありません。</small></section>';
}
function dailyMetrics(pre,cur,row){
 const a=pre||{},b=cur||{},entries=[['1位の一致数',a.top1?.overlap,b.top1?.overlap],['上位3台の一致数',a.top3?.overlap,b.top3?.overlap],['上位5台の一致数',a.top5?.overlap,b.top5?.overlap],['順位相関',a.rankCorrelation,b.rankCorrelation],['対象台カバー率',a.coverage==null?'—':pct(a.coverage),b.coverage==null?'—':pct(b.coverage)]];
 const fp=row.predictions?.pre_research,frontier=fp?.sourceFrontierDate||row.preFrontierDate,model=fp?.modelFingerprint||row.preFingerprint;
 return '<table class="wide-table"><thead><tr><th>指標</th><th>PRE版</th><th>現行版</th></tr></thead><tbody>'+entries.map(([l,x,y])=>'<tr><th>'+esc(l)+'</th><td>'+esc(x??'—')+'</td><td>'+esc(y??'—')+'</td></tr>').join('')+'</tbody></table>'+(frontier?'<p>学習対象の最終日 '+esc(frontier)+'</p>':'')+(model?'<p>モデル識別子 '+esc(model)+'</p>':'');
}
function dayList(rows,mode){
 if(!rows.length)return message('表示できる日別結果はまだありません','予測の固定・実績取得・採点が完了すると、ここに蓄積されます。');
 return '<div class="sv2-verify-days">'+rows.slice(0,30).map(row=>{
  const pre=mode==='live'?row?.scores?.pre_research?.metrics:row?.preMetrics;
  const cur=mode==='live'?row?.scores?.current_shadow?.metrics:row?.currentMetrics;
  const status=row?.excludedReason?'未採点':winner(row?.winner);
  return '<details class="sv2-verify-day"><summary><b>'+esc(row?.targetDate||'—')+'</b><span>'+esc(status)+'</span></summary><div>'+
   (row?.excludedReason?'<p>状態：'+esc(row.excludedReason)+'</p>':'<p>PRE評価 '+esc(n(pre?.quality))+' / 現行評価 '+esc(n(cur?.quality))+'</p>')+
   dailyMetrics(pre,cur,row)+'<p>固定予測と実績の比較記録（この画面では再計算しません）</p></div></details>';
 }).join('')+'</div>';
}
export function renderVerificationResults(comparison,mode){
 if(!comparison)return message('検証データを取得できません','VPSの保存済み結果がまだ利用できません。');
 if(mode==='historical'){
  const h=comparison.historical;
  if(!h)return message('過去検証の準備中','VPSのwalk-forward検証が未作成です。ジョブの処理状況を確認してください。');
  const processed=Number(h.processed)||0,total=Number(h.totalCandidates)||0,scored=Number(h.scored)||0;
  let body='<div class="sv2-verify-kpis">'+stat('採点済み',scored+'日')+stat('進捗',total?processed+'/'+total:'未作成')+stat('未採点',value(h.excluded)+'日')+'</div>';
  if(h.refreshPending)body+='<p class="sv2-verify-notice">新しい実績を反映する再検証を待っています。</p>';
  if(total)body+='<progress class="sv2-verify-progress" max="'+total+'" value="'+Math.min(processed,total)+'"></progress>';
  if(scored>0){
   body+='<div class="sv2-verify-card"><b>PRE版 vs 現行版</b><div class="sv2-verify-kpis">'+stat('PRE版優勢',value(h.newWins)+'日')+stat('現行版優勢',value(h.currentWins)+'日')+stat('引き分け',value(h.ties)+'日')+'</div>'+periodMetrics(h)+'</div>';
  }else body+=message('採点可能な結果はまだありません',total?'VPSで過去検証を進行中です。':'学習履歴が不足しているか、検証ジョブがまだ始まっていません。');
  body+='<div class="sv2-verify-card"><b>過去の日別結果</b>'+dailyTrend(Array.isArray(h.rows)?h.rows:[])+dayList(Array.isArray(h.rows)?h.rows:[],'historical')+'</div>';
  return body+'<p class="sv2-verify-disclaimer">各日より前のデータだけで予測した過去検証。LIVE実績とは分けて集計しています。差枚順位との比較であり、真の設定の的中率ではありません。</p>';
 }
 const live=comparison.live;
 if(!live)return message('LIVE検証の記録がありません','翌日予測を固定し、実績が到着した後に採点した結果を表示します。');
 const days=Number(live.days)||0,unscored=Number(live.excluded)||0;
 let body='<div class="sv2-verify-kpis">'+stat('採点済み',days+'日')+stat('未採点',unscored+'日')+stat('方式','日次固定予測')+'</div>';
 if(days>0){
  body+='<div class="sv2-verify-card"><b>PRE版 vs 現行版</b><div class="sv2-verify-kpis">'+stat('PRE版優勢',value(live.newWins)+'日')+stat('現行版優勢',value(live.currentWins)+'日')+stat('引き分け',value(live.ties)+'日')+'</div>'+periodMetrics(live)+'</div>';
 }else body+=message('答え合わせを蓄積中','VPSが翌日予測を固定保存し、後日届いた実績データで自動採点します。');
 body+='<div class="sv2-verify-card"><b>日別の答え合わせ</b>'+dailyTrend(Array.isArray(live.rows)?live.rows:[])+dayList(Array.isArray(live.rows)?live.rows:[],'live')+'</div>';
 return body+'<p class="sv2-verify-disclaimer">未来情報を使わない日次固定予測の成績です。差枚に基づく実績順位との比較で、真の設定の的中率ではありません。</p>';
}
export function errorMessage(error){
 const code=String(error?.code||'');
 if(code==='vps_credentials_unavailable'||code==='unauthorized'||code==='http_401')return message('VPS連携が必要です','設定からiPhone Collector連携を行ってください。端末側で検証計算は実行しません。');
 if(code==='vps_store_not_found'||code==='store_not_found')return message('VPSにこの店舗の検証記録がありません','店舗データの収集・同期状況を確認してください。');
 if(code==='forbidden'||code==='pia_view_scope_denied'||code==='http_403')return message('この検証記録への閲覧権限がありません','VPSのCollector連携またはアクセス権限を確認してください。');
 return message('VPSから結果を取得できませんでした',String(error?.message||'通信状態を確認して再試行してください。'));
}
export function createVerificationReader({client=createVpsAnalyticsClient(),clock=()=>Date.now(),ttlMs=60000}={}){
 const cache=new Map(),pending=new Map();
 async function read(shop,{force=false}={}){
  const key=String(shop||'').trim();
  if(!key)throw Object.assign(new Error('店舗が未選択です'),{code:'vps_store_required'});
  const cached=cache.get(key);
  if(!force&&cached&&clock()-cached.when<ttlMs)return cached.result;
  if(pending.has(key))return pending.get(key);
  const work=Promise.resolve().then(()=>client.getResearchComparison(key,{limit:90})).then(payload=>{
   const result=payload?.comparison??null;cache.set(key,{when:clock(),result});return result;
  }).finally(()=>{if(pending.get(key)===work)pending.delete(key)});
  pending.set(key,work);return work;
 }
 return {read,peek:shop=>{const item=cache.get(shop);return item&&clock()-item.when<ttlMs?item.result:null},clear:shop=>cache.delete(shop)};
}
export const __test={n,pct,lift,dayList};
