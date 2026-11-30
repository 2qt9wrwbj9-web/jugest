(function(global){
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=(value,digits=2)=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('ja-JP',{maximumFractionDigits:digits}):'—';
const grape=value=>Number.isFinite(value)?`1/${number(value)}`:'—';
const percent=value=>Number.isFinite(value)?`${(value*100).toFixed(1)}%`:'—';
const top=result=>result.mostLikelySettings.map(s=>`設定${s}`).join(' / ');
const rate=(games,count)=>count>0?`1/${number(games/count)}`:'0回';
const pair=(label,value)=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
function fields(row,machines){
 const x=row.input,id=esc(row.id);
 const errorId=key=>`observed-${id}-${key}`;
 const invalid=key=>row.errors[key]?` aria-invalid="true" aria-describedby="${errorId(key)}"`:'';
 const error=key=>row.errors[key]?`<small id="${errorId(key)}" class="observed-error">${esc(row.errors[key])}</small>`:'';
 const inputs=[['games','通常ゲーム数','G'],['bb','ビッグ回数','BB'],['rb','レギュラー回数','RB'],['tableNo','台番号','任意'],['diff','差枚','任意']];
 return `<div class="observed-fields" data-observed-row="${id}">
   <label class="field-machine"><span>機種</span><select data-observed-field="machine"${invalid('machine')}><option value="">選択してください</option>${machines.map(m=>`<option value="${esc(m.key)}" ${x.machine===m.key?'selected':''}>${esc(m.name)}</option>`).join('')}</select>${error('machine')}</label>
   ${inputs.map(([key,label,hint])=>`<label class="field-${key}"><span>${label} <small>${hint}</small></span><input type="text" inputmode="${key==='diff'?'text':'numeric'}" enterkeyhint="${key==='diff'?'done':'next'}" data-observed-field="${key}" value="${esc(x[key])}" autocomplete="off"${invalid(key)}>${error(key)}</label>`).join('')}
  </div>${Object.entries(row.errors).filter(([key])=>!['machine','games','bb','rb','diff','tableNo'].includes(key)).map(([,message])=>`<p class="observed-error" role="alert">${esc(message)}</p>`).join('')}`;
}
// Display aliases only; the existing machine keys and judgement inputs are unchanged.
const shortNames=Object.freeze({my:'マイV',my6:'マイⅥ',im:'アイム',go:'ゴー3',fk:'ファン2',hp:'ハッピー',gg:'ガールズ',mr:'ミスター',um:'ウルミラ'});
function parallelEditor(rows,machines){
 const columns=[['tableNo','台番'],['machine','機種'],['games','G'],['bb','BB'],['rb','RB'],['diff','差枚']];
 const lines=rows.map((row,index)=>{
  const errorId=`observed-row-errors-${esc(row.id)}`,x=row.input;
  const cells=Object.fromEntries(columns.map(([key,label])=>{
   const invalid=row.errors[key]?` aria-invalid="true" aria-describedby="${errorId}"`:'';
   const attrs=`data-observed-field="${key}" aria-label="${index+1}行目 ${label}"${invalid}`;
   const input=key==='machine'?`<select ${attrs}><option value="">選択</option>${machines.map(m=>`<option value="${esc(m.key)}" ${x.machine===m.key?'selected':''}>${esc(shortNames[m.key]||m.name)}</option>`).join('')}</select>`:`<input type="text" inputmode="${key==='diff'?'text':'numeric'}" ${attrs} value="${esc(x[key])}" autocomplete="off" autocorrect="off" spellcheck="false">`;
   return [key,`<label><span>${key==='tableNo'?`${index+1} · `:''}${label}${key==='diff'?'（任意）':''}</span>${input}</label>`];
  }));
  const errors=Object.values(row.errors);
  return `<div class="observed-table-row" data-observed-row="${esc(row.id)}" data-observed-card><div class="observed-table-identity">${cells.tableNo}${cells.machine}<div class="observed-table-actions"><button type="button" data-observed-action="duplicate" data-row-id="${esc(row.id)}" aria-label="${index+1}行目を複製">複製</button><button type="button" data-observed-action="delete" data-row-id="${esc(row.id)}" aria-label="${index+1}行目を削除">×</button></div></div><div class="observed-table-numbers">${['games','bb','rb','diff'].map(key=>cells[key]).join('')}</div>${errors.length?`<div class="observed-error observed-row-errors" id="${errorId}" role="alert">${index+1}行目：${errors.map(esc).join(' ')}</div>`:''}</div>`;
 }).join('');
 return `<div class="observed-parallel-editor" data-observed-parallel-editor role="group" aria-label="並列判別の台データ">${lines||'<p class="observed-help">行を追加して入力してください。</p>'}</div>`;
}
function parallelResults(rows,{sort='input'}={}){
 const judged=rows.filter(row=>row.result).slice();
 if(!judged.length)return '';
 if(sort==='tableNo')judged.sort((a,b)=>String(a.result.input.tableNo||'').localeCompare(String(b.result.input.tableNo||''),'ja',{numeric:true})||rows.indexOf(a)-rows.indexOf(b));
 else if(['expectedSetting','p4','p5','p6'].includes(sort))judged.sort((a,b)=>b.result[sort]-a.result[sort]||rows.indexOf(a)-rows.indexOf(b));
 const order=[['input','入力順'],['tableNo','台番順'],['expectedSetting','期待設定が高い順'],['p4','設定4以上（P4+）'],['p5','設定5以上（P5+）'],['p6','設定6（P6）']];
 return `<section class="observed-parallel-results" aria-label="並列判別結果"><div class="observed-result-heading"><h2>個別の判別結果</h2><label>並べ替え<select data-observed-sort aria-label="結果の並べ替え">${order.map(([value,label])=>`<option value="${value}" ${sort===value?'selected':''}>${label}</option>`).join('')}</select></label></div>${judged.map(row=>{
  const r=row.result;
  const label=(r.q||[]).map((p,i)=>`設定${i+1} ${percent(p)}`).join('、');
  return `<button type="button" class="observed-result-row" data-row-summary data-observed-result-row="${esc(row.id)}" data-observed-action="detail" data-row-id="${esc(row.id)}"><span class="observed-result-main"><b>${esc(r.input.tableNo||`台番なし（${rows.indexOf(row)+1}行目）`)}</b><span>${esc(shortNames[r.input.machine]||r.machineName)}</span><span>期待設定 <strong>${number(r.expectedSetting)}</strong></span></span><span class="observed-result-probs"><span title="設定4以上の確率" aria-label="設定4以上 ${percent(r.p4)}">P4+ <b>${percent(r.p4)}</b></span><span title="設定5以上の確率" aria-label="設定5以上 ${percent(r.p5)}">P5+ <b>${percent(r.p5)}</b></span><span title="設定6の確率">P6 <b>${percent(r.p6)}</b></span><span>推定ブドウ <b>${grape(r.estimatedGrape)}</b> · 最有力 <b>${esc(top(r))}</b></span></span><span class="observed-result-band" role="img" aria-label="${esc(label)}">${(r.q||[]).map((p,i)=>`<span style="width:${Number.isFinite(p)?Math.max(0,p*100):0}%;background:${['#c6d0fa','#a8b9fa','#8ba0f6','#6f89f2','#5271eb','#3657dd'][i]}"></span>`).join('')}</span></button>`;
 }).join('')}<p class="observed-help">結果をタップすると詳細を表示します。</p></section>`;
}
function summary(result){return `<dl class="observed-summary">${pair('期待設定',number(result.expectedSetting))}${pair('最有力設定',top(result))}${pair('P4+',percent(result.p4))}${pair('P5+',percent(result.p5))}${pair('P6',percent(result.p6))}${pair('推定ブドウ',grape(result.estimatedGrape))}${pair('分布集中度',`${number(result.distributionConcentration,1)}%`)}</dl>`}
function developerInfo(result){
 const x=result.input,d=result.diagnostics,z=d.reverse,table=result.engine.table;
 return `<details class="panel observed-details" data-observed-debug><summary>開発者情報</summary><dl class="observed-input-summary">${pair('使用モード（method）',result.method)}${pair('打ち方条件','不明（unknown）')}</dl>
   <h3>設定別ログ尤度</h3><dl class="observed-input-summary">${(d.logs||[]).map((value,i)=>pair(`設定${i+1}`,Number.isFinite(value)?number(value,6):'−∞')).join('')}</dl><p class="observed-help">同じ判別実行で計算された値です。ログ尤度の大きさは、判別の的中率を表しません。</p>
   ${z?`<h3>既存の設定別逆算行</h3><div class="observed-diagnostic-rows">${z.rows.map(row=>`<details><summary>設定${row.s}</summary><dl class="observed-input-summary">${pair('逆算ブドウ個数 V',number(row.V))}${pair('逆算分母 vg',number(row.vg))}${pair('テーブルのブドウ分母 tg',number(row.tg))}${pair('テーブルのBB分母 b',number(row.b))}${pair('テーブルのRB分母 r',number(row.r))}${pair('逆算標準偏差 sd',number(row.sd))}</dl></details>`).join('')}</div><p class="observed-help">打ち方混合：${z.unknownMix?'既存の不明打ち方混合を使用':'なし'}。観測値ではなく、既存エンジンの逆算値です。</p>`:'<p class="observed-help">差枚を使用した逆算情報はありません。</p>'}
  <details class="panel observed-details"><summary>技術情報を見る</summary><dl class="observed-input-summary">${pair('判別方式',result.method)}${pair('機種名',result.machineName)}${pair('内部機種キー',x.machine)}${pair('MCP判別識別子',result.engine.judgeVersion)}${pair('UIコード版',result.engine.uiVersion)}${pair('Bridgeコード版',result.engine.bridgeVersion)}${pair('判別の正','既存 externalJudge')}${pair('小役逆算の打ち方','unknown')}</dl><details><summary>使用テーブルJSON</summary><h3>使用した既存テーブル</h3><pre>${esc(JSON.stringify(table,null,2))}</pre></details><p class="observed-help">UI・Bridge・MCPの識別子はそれぞれ別のものです。単一の判別数学バージョンではありません。</p></details>
 </details>`;
}
/* Display-only interpolation. Existing judgement probabilities are untouched. */
function equivalentSetting(observedProbability,denominators){
 if(!Array.isArray(denominators)||denominators.length!==6||denominators.some(d=>!Number.isFinite(d)||d<=0))return{kind:'missing',label:'—'};
 const p=denominators.map(d=>1/d),eps=1e-12;
 if(p.some((v,i)=>i&&v+eps<p[i-1]))return{kind:'missing',label:'—'};
 if(!Number.isFinite(observedProbability)||observedProbability<0)return{kind:'missing',label:'—'};
 if(p.every(v=>Math.abs(v-p[0])<=eps))return{kind:'range',start:1,end:6,value:3.5,label:'設定差なし'};
 if(observedProbability<p[0]-eps)return{kind:'below',value:1,label:'1未満'};
 if(observedProbability>p[5]+eps)return{kind:'above',value:6,label:'6超'};
 const matches=p.flatMap((v,i)=>Math.abs(v-observedProbability)<=eps?[i+1]:[]);
 if(matches.length>1)return{kind:'range',start:matches[0],end:matches.at(-1),value:(matches[0]+matches.at(-1))/2,label:`${matches[0]}〜${matches.at(-1)}`};
 if(matches.length===1)return{kind:'point',value:matches[0],label:String(matches[0])};
 for(let i=0;i<5;i++){
  if(p[i+1]-p[i]<=eps||observedProbability<p[i]||observedProbability>p[i+1])continue;
  const value=i+1+(observedProbability-p[i])/(p[i+1]-p[i]);
  return{kind:'point',value,label:value.toFixed(1)};
 }
 return{kind:'missing',label:'—'};
}
const factorPct=value=>((Math.max(1,Math.min(6,value))-1)*20).toFixed(3);
function factorRow(name,odds,probability,denominators,color,estimated=false){
 const eq=equivalentSetting(probability,denominators),available=eq.kind!=='missing';
 const at=available?factorPct(eq.value):'0';
 const start=eq.kind==='range'?factorPct(eq.start):'0';
 const width=eq.kind==='range'?((eq.end-eq.start)*20).toFixed(3):at;
 const side=eq.kind==='below'||eq.value<=1?'left':eq.kind==='above'||eq.value>=6?'right':'';
 return `<div class="observed-factor-row" style="--factor-color:${color}">
   <div class="observed-factor-value"><b>${esc(name)}</b><span>${esc(odds)}${estimated?'<small>推定</small>':''}</span></div>
   <div class="observed-factor-plot" aria-label="${esc(name)} ${esc(odds)} 設定相当 ${esc(available?eq.label:'算出不可')}">
    <span class="observed-factor-rail" aria-hidden="true"></span>
    ${available?`<span class="observed-factor-fill" style="left:${start}%;width:${width}%" aria-hidden="true"></span>
    <span class="observed-factor-marker ${eq.kind==='range'?'range':''}" style="left:${at}%" aria-hidden="true"></span>
    <span class="observed-factor-label ${side}" style="left:${at}%">${esc(eq.label)}</span>`:
    '<span class="observed-factor-unknown">算出不可</span>'}
   </div></div>`;
}
function unifiedSummary(result){
 const distribution=Array.isArray(result.q)&&result.q.length===6?result.q:[0,0,0,0,0,0];
 const colors=['#c6d0fa','#a8b9fa','#8ba0f6','#6f89f2','#5271eb','#3657dd'];
 const bars=distribution.map((p,i)=>`<span class="observed-unified-segment" style="width:${Number.isFinite(p)?Math.max(0,p*100):0}%;background:${colors[i]}" aria-hidden="true"></span>`).join('');
 const bandLabel=distribution.map((p,i)=>`設定${i+1} ${percent(p)}`).join('、');
 return `<div class="observed-unified-header">
  <div class="observed-unified-highlights">
   <div><span>期待設定</span><strong>${number(result.expectedSetting)}</strong></div>
   <div><span>最有力設定</span><strong>${esc(top(result))}</strong></div>
  </div>
  <div class="observed-unified-odds">
   <span>設定4以上 <small>（P4+）</small><strong>${percent(result.p4)}</strong></span>
   <span>設定5以上 <small>（P5+）</small><strong>${percent(result.p5)}</strong></span>
  </div>
  <div class="observed-unified-distribution">
   <div class="observed-unified-distribution-head">
    <h3>設定1〜6の確率</h3>
    <details class="observed-unified-concentration"><summary>分布集中度 ${number(result.distributionConcentration,1)}%</summary>
     <p>分布集中度は、設定確率がどれだけ一部の設定へ集中しているかを表す指標で、判別の的中率ではありません。</p></details>
   </div>
   <div class="observed-unified-band" role="img" aria-label="${esc(bandLabel)}">${bars}</div>
   <div class="observed-unified-labels">${distribution.map((p,i)=>`<div><span>設定${i+1}</span><i class="probability-track" aria-hidden="true"><i style="transform:scaleX(${Number.isFinite(p)?Math.max(0,Math.min(1,p)):0})"></i></i><strong>${percent(p)}</strong></div>`).join('')}</div>
  </div>
 </div>`;
}
function factorPanel(result){
 const x=result.input,settings=result.engine?.table?.settings;
 const rows=Array.isArray(settings)&&settings.length===6?settings:null;
 const specs=key=>rows?rows.map(item=>Number(item?.[key])):[];
 const bb=specs('b'),rb=specs('r'),g=specs('g');
 const combined=rows?rows.map((_,i)=>bb[i]>0&&rb[i]>0?1/(1/bb[i]+1/rb[i]):NaN):[];
 const estimated=Number.isFinite(result.estimatedGrape)&&result.estimatedGrape>0;
 const factors=[
  factorRow('BB',rate(x.games,x.bb),x.bb/x.games,bb,'#ef4444'),
  factorRow('RB',rate(x.games,x.rb),x.rb/x.games,rb,'#3b82f6'),
  factorRow('合算',rate(x.games,x.bb+x.rb),(x.bb+x.rb)/x.games,combined,'#8b5cf6'),
  factorRow('ぶどう',estimated?grape(result.estimatedGrape):'未推定',estimated?1/result.estimatedGrape:NaN,g,'#22c55e',true)
 ].join('');
 const header=['設定','BB','RB','合算','ぶどう'];
 const body=rows?rows.map((row,i)=>`<tr><th scope="row">${i+1}</th>${[bb[i],rb[i],combined[i],g[i]].map(v=>`<td>${grape(v)}</td>`).join('')}</tr>`).join(''):'<tr><td colspan="5">機種スペックを取得できませんでした。</td></tr>';
 return `<div class="observed-factor-content"><h3 class="factor-heading">判別要素別の設定相当値</h3>
  <dl class="observed-compact-summary">${pair('通常G',`${number(x.games,0)}G`)}${pair('BB',number(x.bb,0))}${pair('RB',number(x.rb,0))}${pair('差枚',x.diff==null?'未入力':`${x.diff>=0?'+':''}${number(x.diff,0)}枚`)}</dl>
  <div class="observed-factor-axis" aria-hidden="true"><span></span><div>${Array.from({length:6},(_,i)=>`<span>${i+1}</span>`).join('')}</div></div>
  <div class="observed-factor-rows">${factors}</div>

  <details class="spec-disclosure"><summary>機種スペック表</summary>
  <div class="observed-spec-scroll" role="region" aria-label="機種スペック表" tabindex="0"><table class="observed-spec-table"><thead><tr>${header.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div></details>
  <details class="observed-factor-details observed-details"><summary>詳細分析を見る</summary><p class="observed-help">設定相当値は参考値です。ぶどうは差枚からの推定値です。</p><dl class="observed-input-summary">${pair('推定ブドウ確率',estimated?grape(result.estimatedGrape):'未使用')}${pair('推定ブドウ個数',number(result.estimatedGrapeCount))}${pair('既存逆算範囲（個数）',Number.isFinite(result.grapeCountLo)&&Number.isFinite(result.grapeCountHi)?`${number(result.grapeCountLo)}〜${number(result.grapeCountHi)}`:'未使用')}</dl></details>
 </div>`;
}
function result(result,{debug=false}={}){
 const x=result.input;
 return `<section class="observed-result" data-observed-result tabindex="-1" aria-label="設定判別の結果">
 <section class="panel observed-factor-card observed-unified-card" data-observed-unified>
  <h2>${esc(result.machineName)}${x.tableNo?` · 台${esc(x.tableNo)}`:''}</h2>
  ${unifiedSummary(result)}
  ${result.warnings.map(w=>`<p class="observed-error" role="alert">${result.reverseWarn?'逆算警告：':''}${esc(w)}</p>`).join('')}
  ${factorPanel(result)}
 </section>
 ${debug===true?developerInfo(result):''}
 </section>`;
}
global.JUGESTJudgementView=Object.freeze({fields,parallelEditor,parallelResults,summary,result,equivalentSetting,factorPanel});
})(typeof globalThis!=='undefined'?globalThis:this);
