// Presentation-only layer. All persisted edits go through the existing input handlers.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=v=>Number.isFinite(v)?(100*v).toFixed(1)+'%':'—';
const num=(v,d=2)=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('ja-JP',{maximumFractionDigits:d});
const button=(label,attrs='')=>'<button type="button" '+attrs+'>'+esc(label)+'</button>';
const CSS=`
[data-wide-hidden]{display:none!important}
.wide-tools{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:3px 0 6px}
.wide-tools button,.wide-tools select{min-height:36px;padding:5px 9px;font-size:11px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);border-radius:7px}
.wide-tools button[aria-pressed=true]{background:#294967;color:#f2f6ff;border-color:#80a5e1}
.wide-table-scroll{overflow:auto;max-width:100%;min-height:0;overscroll-behavior:contain}
.wide-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12px;font-variant-numeric:tabular-nums;text-align:right}
.wide-table th,.wide-table td{padding:5px 7px;white-space:nowrap;border-bottom:1px solid var(--line);text-align:right}
.wide-table th:first-child,.wide-table td:first-child{text-align:left}
.wide-table thead th{position:sticky;top:0;z-index:2;background:var(--surface-2);color:var(--muted);font-size:10px}
.wide-table th button{border:0;background:none;color:inherit;font:inherit;min-height:26px;padding:0 2px;white-space:nowrap}
.wide-table th button[aria-pressed=true]{color:#9cbeff}
.wide-table tbody tr:nth-child(even){background:var(--surface)}
.wide-table td[data-wide-em]{color:#4ee3ff;font-weight:800}
.wide-table td.wide-prob{border-left:1px solid var(--line)}
.wide-table tr[data-wide-detail]{cursor:pointer}
.wide-heading{font-size:12px;font-weight:800;color:var(--ink);margin:5px 0}
.wide-kpis{display:flex;flex-wrap:wrap;gap:0;border:1px solid var(--line);border-radius:7px;margin:4px 0;padding:3px 0}
.wide-kpis>span{flex:1;min-width:75px;padding:4px 8px;border-right:1px solid var(--line);font-variant-numeric:tabular-nums}
.wide-kpis>span:last-child{border:0}.wide-kpis small{display:block;color:var(--muted);font-size:10px}.wide-kpis b{display:block;font-size:16px}
.wide-probs{display:grid;gap:3px;margin:4px 0}.wide-prob-row{display:grid;grid-template-columns:30px minmax(0,1fr) 48px;align-items:center;gap:5px;font-size:11px}
.wide-rail{height:7px;background:var(--surface-2);border-radius:2px;overflow:hidden}.wide-rail i{display:block;height:100%;background:#889ff0}
.wide-sheet{position:fixed;z-index:1000;inset:0;display:grid;place-items:center;background:#060c17b5;padding: max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));box-sizing:border-box}
.wide-dialog{background:#151f33;color:#f2f6ff;border:1px solid #405270;border-radius:12px;max-height:100%;width:min(100%,640px);overflow:auto;padding:10px;box-sizing:border-box;box-shadow:0 8px 30px #0006}
.wide-dialog header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}
.wide-dialog header b{font-size:13px}.wide-dialog button{background:#20334c;color:#edf4ff;border:1px solid #405270;border-radius:7px;padding:5px 8px;font-weight:700;min-height:36px;touch-action:manipulation}
.wide-dialog button:disabled{opacity:.4}.wide-dialog button.wide-primary{background:#365cba;color:white}
.wide-stale-note{margin:5px 0;padding:6px;border:1px solid var(--line);border-radius:6px;font-size:11px;color:var(--ink)}.wide-draft-state{font-size:10px;color:#b8c9e1;text-align:right}.wide-dialog .wide-value{font-size:27px;line-height:1.2;text-align:right;white-space:pre-wrap;overflow-wrap:anywhere;max-height:92px;overflow:auto;font-variant-numeric:tabular-nums;margin:3px 0 7px;color:#4ee3ff}
.wide-pad{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
.wide-pad button{height:47px;font-size:19px}.wide-pad button[data-key=done],.wide-pad button[data-key=next],.wide-pad button[data-key=prev],.wide-pad button[data-key=clear]{font-size:12px}
.wide-key-footer{display:flex;gap:5px;margin-top:6px}.wide-key-footer button{flex:1}
.wide-text-keys{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:3px}.wide-text-keys button{min-height:30px;padding:2px;font-size:12px}
.wide-date-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.wide-date-grid button{min-height:32px}.wide-dialog [aria-current=true]{border-color:#49d7ef;background:#294967}
.wide-dialog button:active,.wide-tools button:active,.wide-pad button[data-wide-pressed]{filter:brightness(1.22);transform:scale(.98)}
.wide-draft-tools{margin:3px 0 0;justify-content:flex-end}
.wide-dialog .wide-draft-tools button{min-height:25px;font-size:10px;padding:2px 6px}
.wide-pad button{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.wide-dialog button:focus-visible,.wide-table button:focus-visible{outline:2px solid #8dc5ff;outline-offset:2px}
.wide-sheet.wide-keyboard .wide-dialog{width:min(100%,390px)}
:host .sv2-workspace.store-data-screen>.vps-audit-summary.wide-full-matrix{position:fixed!important;inset:max(4px,env(safe-area-inset-top)) max(4px,env(safe-area-inset-right)) max(4px,env(safe-area-inset-bottom)) max(4px,env(safe-area-inset-left));z-index:900;background:var(--surface);padding:6px;display:flex!important;flex-direction:column;overflow:hidden}
.wide-full-matrix .vps-matrix-tools{display:flex!important;flex-wrap:wrap}.wide-full-matrix .vps-matrix-wrap{flex:1!important;min-height:0!important;height:auto!important;max-height:none!important}
.wide-full-matrix .vps-audit-machines,.wide-full-matrix .vps-audit-machine-title,.wide-full-matrix .vps-audit-kpis{display:none}
.wide-matrix-group td{background:var(--surface-2);color:var(--ink);font-weight:800;font-size:11px;padding:3px 7px;text-align:left;position:sticky;left:0}
.wide-matrix-group button{border:0;color:inherit;background:none;padding:2px 4px;font:inherit}
.wide-matrix-group td:first-child{position:sticky;left:0;z-index:2}
.wide-matrix-group~tr .vps-matrix-label{white-space:nowrap}
.sv2-verify .sv2-verify-card>b,.sv2-verify .sv2-verify-day b,.sv2-verify .sv2-verify-message b{color:var(--ink)}
.sv2-verify .sv2-verify-message,.sv2-verify .sv2-verify-card,.sv2-verify .sv2-verify-day{background:var(--surface);color:var(--ink);border-color:var(--line)}
.sv2-verify .sv2-verify-message span,.sv2-verify .sv2-verify-disclaimer,.sv2-verify .sv2-verify-day p{color:var(--muted)}
.sv2-verify .sv2-verify-matrix th,.sv2-verify .sv2-verify-matrix td{color:var(--ink);border-color:var(--line)}
.sv2-verify .sv2-verify-stat small{color:var(--muted)}
.wide-trend-layout{display:flex;flex-direction:column;gap:4px}
.wide-trend-layout .wide-table-scroll{max-height:50vh}
@media(orientation:landscape) and (max-height:600px){
 .wide-sheet.wide-keyboard{place-items:center end;background:#060c174d}
 .wide-sheet.wide-keyboard .wide-dialog{width:min(46vw,390px)}
 .wide-pad button{height:clamp(32px,11vh,47px)}
 .wide-dialog .wide-value{font-size:24px;max-height:52px}
 .wide-dialog{padding:8px}
 .observed-page.wide-parallel>.observed-parallel-layout{display:flex;flex-direction:column;grid-column:1/-1;overflow:auto;min-height:0;gap:4px}
 .wide-parallel .observed-parallel-inputs,.wide-parallel .observed-parallel-output{display:block;overflow:visible;height:auto;max-height:none}
 .wide-parallel .observed-parallel-editor{max-height:none;overflow:visible;display:grid;gap:3px}
 .wide-parallel .observed-table-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.45fr);gap:4px;padding:3px;margin:0}
 .wide-parallel .observed-table-identity{display:grid;grid-template-columns:1fr 1.5fr auto;gap:3px;align-items:end}
 .wide-parallel .observed-table-numbers{display:grid;grid-template-columns:1.2fr .8fr .8fr 1.2fr;gap:3px}
 .wide-parallel .observed-table-row input,.wide-parallel .observed-table-row select,.wide-parallel .observed-table-actions button{height:34px;min-height:34px;padding:3px 5px;font-size:12px}
 .wide-parallel .observed-table-row label>span{font-size:9px;white-space:nowrap}
 .wide-parallel .observed-parallel-actions{margin:3px 0;gap:4px}.wide-parallel .observed-parallel-actions button{min-height:36px;padding:4px 8px}
 .wide-parallel .observed-group-toggle{margin:3px 0;padding:5px}
 .wide-parallel .observed-parallel-output .landscape-result-placeholder{display:none}
 .wide-parallel .observed-result-heading{display:none}
 .observed-page:has(>.observed-card):not(.wide-parallel){grid-template-columns:minmax(0,.77fr) minmax(0,1.5fr)}
 .observed-unified-card:has(.wide-prob-bars) .observed-unified-band,.observed-unified-card:has(.wide-prob-bars) .observed-unified-labels{display:none}
 .observed-unified-card .observed-unified-header{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:3px}
 .observed-unified-card .observed-unified-distribution{grid-column:1/-1}
 .observed-unified-card .observed-unified-highlights strong{font-size:21px!important}
 .observed-unified-card .observed-unified-odds{display:grid;grid-template-columns:1fr;gap:3px;margin:0}
 .observed-unified-card .observed-unified-distribution-head h3{font-size:12px}
 .observed-unified-card .observed-factor-content{padding-top:4px}
 .observed-unified-card .observed-compact-summary{display:none}
 .observed-unified-card .observed-spec-table td,.observed-unified-card .observed-spec-table th{padding:3px;font-size:10px}
 .compare-screen .compare-row{padding:3px;gap:3px}
 .compare-screen .compare-row input,.compare-screen .compare-row select{min-height:34px;height:34px;font-size:12px;padding:3px 5px}
 .compare-screen .ranking-head{position:static}.compare-screen .ranking-head>div{display:none}
 .move-screen .move-candidates{max-height:170px;overflow:auto}
 .sv2-workspace .sv2-header{margin-bottom:3px}.sv2-workspace .sv2-subnav{min-height:30px;margin:3px 0}
 .sv2-workspace .sv2-subnav button{min-height:30px;padding:3px 7px}
 .sv2-workspace .sv2-section-title{margin:2px 0;font-size:11px}
 .sv2-workspace.store-trend-screen .trend-controls select{min-height:34px;height:34px}
 .sv2-workspace.store-trend-screen .trend-summary{padding:3px 6px;margin:2px 0}
 .sv2-workspace.store-trend-screen .trend-summary button{min-height:34px}
 .sv2-workspace.store-data-screen .vps-matrix-head{margin:0}
 .sv2-workspace.store-data-screen .vps-matrix-tools input,.sv2-workspace.store-data-screen .vps-matrix-tools select{height:32px;min-height:32px}
 .sv2-verify .sv2-verify-toolbar{margin:2px 0;padding:0}
 .sv2-verify .sv2-verify-toolbar button{min-height:32px;padding:4px 8px}
 .sv2-verify .sv2-verify-kpis{margin:3px 0;padding:4px 0;gap:4px}
 .sv2-verify .sv2-verify-stat{padding:3px 6px}
 .sv2-verify .sv2-verify-stat strong{font-size:17px}
 .sv2-verify .sv2-verify-card{padding:6px;margin:4px 0}
 .sv2-verify .sv2-verify-matrix th,.sv2-verify .sv2-verify-matrix td{padding:4px 6px}
}
[data-wide-active]{outline:2px solid #4ee3ff!important;outline-offset:-2px}
.wide-input-header{display:none}
[data-wide-full-title]{display:none}
.wide-full-matrix [data-wide-full-title]{display:block;font-size:12px;color:var(--ink);font-weight:800}
.wide-full-matrix .vps-audit-kpis,.wide-full-matrix .vps-audit-machine-title,.wide-full-matrix .vps-audit-machines{display:none!important}
.wide-full-matrix .vps-matrix-head{justify-content:space-between;width:100%;margin:0!important;min-height:30px}
.wide-full-matrix .vps-matrix-tools{margin:0!important;width:100%;flex-wrap:nowrap}
.wide-full-matrix .vps-setting-legend{width:100%!important;max-width:none!important}
.wide-matrix-group-label{max-width:88px;min-width:88px;width:88px;white-space:normal}
.wide-matrix-group-label button{font-size:10px;text-align:left;line-height:1.3}
.wide-matrix-group td{height:21px;padding:0 3px}
.vps-matrix-detail.vps-matrix-floating{grid-template-columns:repeat(3,minmax(0,1fr))!important;width:min(340px,calc(100vw - 16px))!important;gap:4px!important;padding:7px!important}
.vps-matrix-floating>div{min-width:0;padding:5px!important}.vps-matrix-floating>div:first-of-type{grid-column:1/-1}
.vps-matrix-floating [data-wide-cellnav]{grid-column:1/-1;display:flex;margin:0!important;padding:0!important;gap:4px}
.vps-matrix-floating [data-wide-cellnav] button{flex:1;min-height:32px;font-size:11px}
.wide-home-summary{margin-top:4px}
.wide-home-summary .wide-kpis{margin:0}
@media(orientation:landscape) and (max-height:600px){
 .observed-page:has(>.observed-card):not(.wide-parallel){grid-template-columns:minmax(0,.85fr) minmax(0,1.6fr)}
 .observed-page>.observed-card{padding:6px!important}
 .observed-card .observed-fields{gap:3px!important}
 .observed-card .observed-fields input,.observed-card .observed-fields select{height:35px;min-height:35px;font-size:14px;padding:3px 5px}
 .observed-card .observed-fields label>span{font-size:9px;line-height:1.15;min-height:0}
 .observed-card .observed-fields label>span small{font-size:8px}
 .observed-card .primary-btn{min-height:36px}
 .observed-page .observed-unified-card{display:grid;grid-template-columns:minmax(0,.83fr) minmax(0,1.17fr);gap:3px 8px;padding:7px!important}
 .observed-unified-card>h2{grid-column:1/-1;font-size:12px!important;margin:0!important}
 .observed-unified-card .observed-unified-header{display:contents}
 .observed-unified-card .observed-unified-highlights,.observed-unified-card .observed-unified-odds{margin:0!important;padding:0!important;gap:3px!important}
 .observed-unified-card .observed-unified-highlights>div{padding:2px 3px!important}
 .observed-unified-card .observed-unified-highlights span,.observed-unified-card .observed-unified-odds span{font-size:10px}
 .observed-unified-card .observed-unified-highlights strong{font-size:20px!important}
 .observed-unified-card .observed-unified-odds{grid-template-columns:1fr;align-content:center}
 .observed-unified-card .observed-unified-odds strong{font-size:12px}
 .observed-unified-card .observed-unified-distribution{grid-column:1;align-self:start}
 .observed-unified-card .observed-unified-distribution-head{display:block;margin:0}
 .observed-unified-card .observed-unified-distribution-head h3{font-size:11px;margin:0}
 .observed-unified-card .observed-unified-concentration{font-size:9px;line-height:1.2;margin:2px 0}
 .observed-unified-card .wide-probs{gap:2px;margin:3px 0}
 .observed-unified-card .wide-prob-row{grid-template-columns:30px minmax(0,1fr) 39px;gap:3px;font-size:10px;line-height:1.2}
 .observed-unified-card .wide-spec{grid-column:2;align-self:start}
 .observed-unified-card .wide-spec h3{margin:0 0 3px!important;font-size:11px!important}
 .observed-unified-card .wide-spec table{font-size:10px!important;width:100%}
 .observed-unified-card .wide-spec th,.observed-unified-card .wide-spec td{font-size:9px!important;padding:2px 1px!important}
 .observed-unified-card .observed-factor-content,.observed-unified-card>.observed-error{grid-column:1/-1}
 .observed-unified-card .observed-factor-content{margin-top:0;padding-top:2px}
 .wide-parallel .observed-parallel-inputs{display:flex;flex-direction:column;min-height:0;overflow:auto}
 .wide-parallel .observed-parallel-editor{flex:1 1 auto;min-height:60px;overflow:auto;padding:0 0 1px}
 .wide-parallel [data-wide-input-tools]{margin:0 0 2px}
 .wide-parallel [data-wide-input-tools] button{min-height:26px;padding:3px 6px;font-size:10px}
 .wide-parallel .wide-input-header{display:grid;grid-template-columns:9% 16% 16% 15% 11% 10% 23%;gap:1px;padding:1px 5px;color:var(--muted);font-size:9px}
 .wide-parallel .observed-table-row label>span{display:none}
 .wide-parallel .observed-table-row{padding:2px 4px;grid-template-columns:minmax(0,1fr) minmax(0,1.45fr)}
 .wide-parallel .observed-table-row input,.wide-parallel .observed-table-row select,.wide-parallel .observed-table-actions button{height:32px;min-height:32px;font-size:12px}
 .wide-parallel .observed-parallel-actions{position:sticky;bottom:0;background:var(--bg);z-index:3}
 .wide-parallel .observed-parallel-inputs>.observed-help{font-size:9px;line-height:1.2;margin:0}
 .wide-parallel .observed-group-toggle{padding:3px!important;margin:0}
 .wide-parallel .observed-group-toggle small{font-size:9px}.wide-parallel .observed-group-toggle b{font-size:11px}
 .wide-parallel .wide-tools button{min-height:30px;padding:4px 6px}
 .wide-parallel .wide-table th,.wide-parallel .wide-table td{padding:4px 3px;font-size:11px}
 .wide-parallel .wide-table th button{font-size:10px}
 .wide-parallel .wide-kpis>span{min-width:0;padding:3px 4px}
 .wide-parallel .wide-kpis b{font-size:12px;white-space:nowrap}.wide-parallel .wide-kpis small{font-size:9px}
 .wide-parallel .observed-group-report{margin:3px 0!important;padding:6px!important}
 .wide-parallel .observed-group-report h2{margin:2px 0;font-size:13px}
 .wide-parallel .observed-group-report .observed-help{font-size:10px;line-height:1.3;margin:2px 0}
 .wide-parallel .landscape-group-overview table th,.wide-parallel .landscape-group-overview table td{padding:3px}
 .wide-matrix-grouped tbody .vps-matrix-label>b{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .wide-matrix-grouped tbody .vps-matrix-label>small{font-size:12px;white-space:nowrap}
 .wide-matrix-grouped .vps-matrix-label{height:28px!important}
 .wide-matrix-grouped .vps-matrix-cell{height:28px!important;min-height:28px!important}
 :host .sv2-workspace.store-data-screen .wide-full-matrix .vps-matrix-wrap{max-height:none!important;height:auto!important;min-height:0!important}
 .sv2-workspace.store-trend-screen{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:3px 6px}
 .store-trend-screen>.sv2-header{grid-column:1;grid-row:1}
 .store-trend-screen>.sv2-tabs{grid-column:2;grid-row:1}
 .store-trend-screen>.sv2-section-title{display:none}
 .store-trend-screen>.sv2-subnav{grid-column:1;grid-row:2}
 .store-trend-screen>.trend-controls{grid-column:2;grid-row:2;display:flex;gap:4px;margin:0!important}
 .store-trend-screen>.trend-controls label{display:flex;gap:3px;align-items:center;min-width:0;flex:1;padding:3px!important}
 .store-trend-screen>.trend-controls label>small{white-space:nowrap}
 .store-trend-screen>.trend-controls select{min-height:30px!important;height:30px!important;padding:3px;font-size:11px}
 .store-trend-screen>.trend-summary{grid-column:1/-1;grid-row:3;margin:0!important;padding:2px 6px!important}
 .store-trend-screen>.trend-summary>div{display:flex;gap:6px;align-items:center}
 .store-trend-screen>.trend-result-head{grid-column:1/-1;margin:1px 0}
 .store-trend-screen>[data-wide-view=trend],.store-trend-screen>[data-vps-trend-machine-summary],.store-trend-screen>.trend-list,.store-trend-screen>.more-btn{grid-column:1/-1}
 .store-trend-screen [data-wide-view=trend] .wide-tools{margin:1px 0}
 .store-trend-screen [data-wide-view=trend] .wide-tools button{min-height:28px;font-size:10px}
 .store-trend-screen [data-wide-view=trend] .wide-table th,.store-trend-screen [data-wide-view=trend] .wide-table td{padding:3px 6px}
 .store-trend-screen [data-wide-view=trend] .wide-table-scroll{max-height:none}
 .home-workspace .home-shortcuts{grid-template-columns:repeat(2,minmax(0,1fr))}
 .home-workspace .home-shortcuts button{min-height:42px;padding:5px 8px}
 .home-workspace .wide-home-summary{grid-column:1/-1}
}

[data-wide-verify-period][hidden]{display:none!important}
.wide-verify-compare{display:grid;gap:6px}
.wide-hit-panel{padding:6px;border:1px solid var(--line);border-radius:7px;font-size:11px;color:var(--ink)}
.wide-hit-panel>b{display:block;margin-bottom:5px;font-size:11px}.wide-hit-group{display:grid;grid-template-columns:54px minmax(0,1fr);gap:4px;align-items:center;margin:4px 0}
.wide-hit-lane{display:grid;grid-template-columns:minmax(0,1fr) 43px;gap:4px;align-items:center;font-size:10px;margin:3px 0}
.wide-hit-track{height:7px;background:var(--surface-2);border-radius:2px;overflow:hidden}.wide-hit-track i{display:block;height:100%}
.wide-verify-trend{font-size:11px;color:var(--ink);margin:5px 0}.wide-verify-trend svg{max-height:135px;width:100%}.wide-verify-trend small{display:block;color:var(--muted)}
.wide-verify-compare th{white-space:normal}
@media(orientation:landscape) and (max-height:600px){
 .wide-verify-compare{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);align-items:start}
 .sv2-verify .sv2-verify-kpis{margin:1px 0!important}
 .sv2-verify .sv2-verify-stat{min-height:0!important}
 .sv2-verify .sv2-verify-card>.sv2-verify-kpis{margin:2px 0!important}
 .sv2-verify .sv2-verify-kpis .sv2-verify-stat strong{font-size:14px}
 .sv2-verify .sv2-verify-card .sv2-verify-matrix th,.sv2-verify .sv2-verify-card .sv2-verify-matrix td{padding:3px 5px;font-size:10px}
 .sv2-verify .sv2-verify-card .wide-tools{margin:1px 0}.sv2-verify .wide-tools button{min-height:27px}
 .wide-plan-screen{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:4px 6px}
 .wide-plan-screen>.sv2-header{grid-column:1;grid-row:1}.wide-plan-screen>.sv2-tabs{grid-column:2;grid-row:1}
 .wide-plan-screen>.sv2-section-title{display:none}
 .wide-plan-screen>.plan-mode-switch{grid-column:1;grid-row:2;margin:1px 0!important}.wide-plan-screen>.plan-mode-switch button{min-height:32px}
 .wide-plan-screen>.sv2-plan-settings{grid-column:2;grid-row:2;margin:0!important;padding:4px 6px;min-width:0}
 .wide-plan-screen>.sv2-plan-settings summary{min-height:24px;padding:0!important}
 .wide-plan-screen>.sv2-plan-settings[open] .plan-controls{display:flex;flex-wrap:wrap;gap:3px;margin:3px 0!important}
 .wide-plan-screen .plan-controls label{flex:1;min-width:60px}
 .wide-plan-screen .plan-controls input{min-height:30px!important;height:30px!important;font-size:11px;padding:3px 4px}
 .wide-plan-screen .plan-controls button{min-height:30px!important;width:100%;font-size:11px}
 .wide-plan-screen>.plan-mode-label,.wide-plan-screen>.micro-note,.wide-plan-screen>.intel-hero,.wide-plan-screen>.section-label,.wide-plan-screen>[data-wide-view],.wide-plan-screen>.info-card,.wide-plan-screen>.empty-card,.wide-plan-screen>.error-panel,.wide-plan-screen .vps-pre-plan,.wide-plan-screen .vps-plan-fallback{grid-column:1/-1}
 .wide-plan-screen .vps-pre-hero{padding:7px;margin:3px 0}.wide-plan-screen .vps-pre-hero h2{font-size:13px;margin:2px 0}.wide-plan-screen .vps-pre-hero p{font-size:10px;margin:2px 0}.wide-plan-screen .vps-pre-meta{margin:4px 0;gap:3px}.wide-plan-screen .vps-pre-meta>div{padding:4px}
 .wide-plan-screen .intel-hero{padding:5px!important;margin:2px 0!important}.wide-plan-screen .intel-hero strong{font-size:24px!important}
 .wide-plan-screen .wide-table th,.wide-plan-screen .wide-table td{padding:4px 4px;font-size:11px}
 .intelligence-screen>[data-wide-view=evidence]{grid-column:1/-1}
 .analysis-screen .analysis-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
 .analysis-screen .analysis-grid>div{padding:7px 5px}.analysis-screen .analysis-grid b{font-size:14px}
}
@media(orientation:landscape) and (max-height:600px){
 .observed-card .observed-fields label>span{height:22px;display:flex;align-items:end;line-height:1.05}
 .observed-card .observed-fields .field-machine>span,.observed-card .observed-fields .field-tableNo>span,.observed-card .observed-fields .field-diff>span{height:auto}
 .observed-page .observed-unified-card .observed-factor-content{padding-top:0}
 .observed-page .observed-unified-card .observed-factor-content>.wide-heading{margin:2px 0}
 .observed-unified-card .observed-unified-odds{display:flex;flex-wrap:wrap;align-content:center;gap:3px 7px!important}
 .observed-unified-card .observed-unified-odds span{white-space:nowrap}
 .wide-parallel .observed-parallel-inputs{position:relative;display:grid;grid-template-columns:1fr;grid-template-rows:auto auto minmax(0,1fr) auto;gap:2px;overflow:hidden}
 .wide-parallel .observed-parallel-inputs>.observed-help{display:none}
 .wide-parallel .observed-group-toggle{position:absolute;top:0;right:0;margin:0!important;border:0;background:none;min-height:0!important;gap:3px}
 .wide-parallel .observed-group-toggle input{width:18px;height:18px;min-width:18px;min-height:18px}
 .wide-parallel .observed-group-toggle small{display:none}
 .wide-parallel .observed-group-toggle span{display:block}
 .wide-parallel .observed-parallel-editor{min-height:0;overflow:auto;flex:none}
 .wide-parallel .observed-parallel-actions{position:static;margin:0}
 .wide-parallel .observed-parallel-actions button{min-height:32px!important}
 .wide-parallel .observed-parallel-layout{gap:2px}
 .wide-parallel .observed-parallel-layout>[data-wide-view=parallel-nav] .wide-tools{margin:0 0 2px}
 .wide-parallel .wide-input-header{grid-template-columns:10% 16% 15% 17% 11% 11% 19%}
 .wide-parallel .observed-table-row input,.wide-parallel .observed-table-row select,.wide-parallel .observed-table-actions button{min-height:30px;height:30px}
 .wide-parallel .observed-table-row{gap:3px}
 .wide-parallel .observed-table-actions{gap:3px}
 .wide-parallel .observed-table-actions button{min-width:32px;padding-inline:4px}
 .wide-parallel .observed-parallel-actions~.observed-group-toggle b{font-size:11px}
 .vps-matrix-floating{z-index:950!important}
 :host .sv2-workspace.store-data-screen>.vps-audit-summary.wide-full-matrix{margin:0!important;gap:3px}
 .wide-full-matrix .vps-matrix-head select{min-height:28px!important;height:28px!important}
 .wide-full-matrix .vps-matrix-head{height:30px!important}
 .wide-full-matrix .vps-matrix-tools input,.wide-full-matrix .vps-matrix-tools select{height:30px!important;min-height:30px!important}
 .wide-full-matrix .vps-matrix-tools .vps-machine-filter summary{min-height:30px}
 .wide-full-matrix .vps-matrix-wrap .vps-matrix-label{height:27px!important}
 .wide-full-matrix .vps-matrix-wrap .vps-matrix-cell{height:27px!important;min-height:27px!important}
 .wide-full-matrix .vps-matrix-wrap td{padding-block:0!important}
 .rev-compact .rev-result:has([data-wide-view=rev-probs]){display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px 7px;padding:8px}
 .rev-result>.judge-result-top,.rev-result>.rev-odds,.rev-result>.judge-warning{grid-column:1/-1}
 .rev-result>.rev-probs{grid-column:1;grid-row:3/5;margin:0}
 .rev-result>.rev-est{grid-column:2;grid-row:3;grid-template-columns:1fr;margin:0}
 .rev-result>.rev-range{grid-column:2;grid-row:4;display:grid;gap:2px;white-space:normal}
 .rev-result>.rev-range[hidden]{display:none}
 .rev-result .rev-probs-band,.rev-result .rev-probs-vals{display:none}
 .rev-result .wide-probs{gap:3px}
 .rev-result .wide-prob-row{font-size:10px;grid-template-columns:27px 1fr 40px}
 .wide-compare.compare-screen{grid-template-columns:1fr 1fr;grid-template-rows:44px auto minmax(0,1fr) auto}
 .wide-compare.compare-screen>.compare-toolbar{grid-column:1/-1;display:flex;gap:5px;align-items:center}
 .wide-compare .compare-toolbar label{flex:1;min-width:100px}
 .wide-compare .compare-toolbar button,.wide-compare .compare-toolbar select{min-height:32px!important;height:32px!important}
 .wide-compare .compare-toolbar [data-wide-view=compare-tabs] .wide-tools{margin:0}
 .wide-compare.compare-screen>.compare-list,.wide-compare.compare-screen>.ranking-panel{grid-column:1/-1;grid-row:3;min-height:0;height:100%;overflow:auto}
 .wide-compare.compare-screen>.compare-actions{grid-column:1/-1;grid-row:4;justify-self:end;width:100px}
 .wide-compare.compare-screen>.compare-actions>button{min-height:30px}
 .wide-compare .wide-compare-header,.wide-compare.compare-screen .compare-row{display:grid;grid-template-columns:minmax(48px,.9fr) minmax(52px,1.05fr) minmax(65px,1.15fr) minmax(48px,.9fr) minmax(32px,.65fr) minmax(32px,.65fr) minmax(47px,.9fr) minmax(38px,.75fr) minmax(44px,.85fr) minmax(44px,.85fr) 29px;gap:3px;align-items:center}
 .wide-compare .wide-compare-header{font-size:9px;color:var(--muted);text-align:center;position:sticky;top:0;background:var(--surface);z-index:2;padding:3px}
 .wide-compare.compare-screen .compare-row{padding:3px;border-radius:5px}
 .wide-compare .compare-row>*{grid-column:auto!important;grid-row:auto!important}
 .wide-compare .compare-row>input[data-field=label]{grid-column:1!important;grid-row:1!important;min-width:0}
 .wide-compare .compare-row>[data-compare-machine],.wide-compare .compare-row>.wide-compare-machine{grid-column:2!important;grid-row:1!important;min-width:0}
 .wide-compare .compare-row>[data-compare-style]{grid-column:3!important;grid-row:1!important;min-width:0}
 .wide-compare .compare-inputs{display:contents}
 .wide-compare .compare-inputs label{min-width:0}
 .wide-compare .compare-inputs label>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .wide-compare .compare-row-head{grid-column:11!important;grid-row:1!important}
 .wide-compare .compare-row-head b{position:absolute;clip-path:inset(50%)}
 .wide-compare .compare-row-head button{font-size:9px;padding:2px;min-height:32px;min-width:0}
 .wide-compare .wide-compare-result{display:contents}
 .wide-compare .wide-compare-result span{text-align:right;min-width:0;font-size:11px}
 .wide-compare .wide-compare-result span small{display:none}
 .wide-compare .wide-compare-result span:first-child b{color:#4ee3ff}
 .wide-compare .compare-row .compare-status{grid-column:1/-1!important;grid-row:2!important;font-size:9px;line-height:1.1}
 .wide-compare .compare-row input,.wide-compare .compare-row select{width:100%;min-width:0;padding:3px!important;height:32px;min-height:32px;font-size:11px}
 .move-screen>.live-tabs{grid-column:2!important;grid-row:1!important}
 .move-screen>.back-row{display:none}
 .move-screen>.move-current,.move-screen>.info-card{padding:5px 8px;margin:0}
 .move-screen>.move-candidates{display:grid;gap:2px;max-height:190px}
 .move-screen .move-candidate{min-height:35px;padding:4px 8px;border-radius:5px}
 .move-screen .move-candidate span{display:flex;align-items:center;gap:8px;min-width:0}
 .move-screen .move-candidate small{font-size:10px}
 .move-screen>.wide-move-history{grid-column:1/-1}
 .wide-move-history summary{font-size:11px;color:var(--muted);padding:6px}
 :host .sv2-workspace.wide-plan-screen>.plan-mode-switch{grid-column:1!important;grid-row:2!important}
 :host .sv2-workspace.wide-plan-screen>.sv2-plan-settings{grid-column:2!important;grid-row:2!important}
 :host .sv2-workspace.wide-plan-screen>.plan-mode-label,:host .sv2-workspace.wide-plan-screen>.micro-note,:host .sv2-workspace.wide-plan-screen>.intel-hero,:host .sv2-workspace.wide-plan-screen>.section-label,:host .sv2-workspace.wide-plan-screen>[data-wide-view],:host .sv2-workspace.wide-plan-screen>.info-card,:host .sv2-workspace.wide-plan-screen>.empty-card,:host .sv2-workspace.wide-plan-screen>.error-panel{grid-column:1/-1!important}
}
@media(orientation:portrait){.wide-compare-header{display:none}.wide-compare-result{grid-column:1/-1;display:flex;justify-content:space-between;gap:3px}.wide-compare-result small{display:block;font-size:9px;color:var(--muted)}}
@media(prefers-reduced-motion:reduce){.wide-dialog button,.wide-tools button{transition:none;transform:none!important}}
`;
function kpis(items){return '<div class="wide-kpis">'+items.map(([l,v])=>'<span><small>'+esc(l)+'</small><b>'+esc(v)+'</b></span>').join('')+'</div>'}
function table(cols,rows,sort,kind){
 const sortKey=sort?.key,dir=sort?.dir||-1,display=rows.slice();
 if(sortKey){display.sort((a,b)=>{const x=a[sortKey],y=b[sortKey];if(x==null)return y==null?0:1;if(y==null)return -1;return dir*(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'ja',{numeric:true}))})}
 return '<div class="wide-table-scroll"><table class="wide-table" aria-label="'+esc(kind)+'"><thead><tr>'+cols.map(c=>'<th scope="col" '+(c[0]===sortKey?'aria-sort="'+(dir===1?'ascending':'descending')+'"':'')+'>'+button(c[1]+(sortKey===c[0]?(dir===1?' ↑':' ↓'):''),'data-wide-sort="'+esc(c[0])+'" data-wide-kind="'+kind+'" aria-pressed="'+(sortKey===c[0])+'"')+'</th>').join('')+'</tr></thead><tbody>'+display.map(r=>'<tr '+(r.detail!=null?'data-wide-detail="'+esc(r.detail)+'" data-wide-kind="'+kind+'" tabindex="0"':'')+'>'+cols.map(c=>'<td '+(c[0]==='es'?'data-wide-em':'')+(c[0]==='q1'?' class="wide-prob"':'')+'>'+esc(c[2]?c[2](r[c[0]],r):r[c[0]]??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
export function groupTotals(rows){
 const list=rows.filter(r=>r.result?.ok).map(r=>r.result.input),g=list.reduce((a,r)=>a+r.games,0),bb=list.reduce((a,r)=>a+r.bb,0),rb=list.reduce((a,r)=>a+r.rb,0);
 const diffRows=list.filter(r=>r.diff!=null&&Number.isFinite(r.diff)),dg=diffRows.reduce((a,r)=>a+r.games,0),d=diffRows.reduce((a,r)=>a+r.diff,0);
 return {count:list.length,g,bb,rb,d,diffCount:diffRows.length,diffGames:dg,rate:dg>0?100*(1+d/(3*dg)):null};
}
export function inputKind(el){
 if(!el||el.disabled||(el.readOnly&&!el.hasAttribute('data-wide-managed'))||el.closest('[data-record-field],.record-editor-screen,[data-record-tag-name]'))return null;
 if(el.type==='date')return 'date';
 if(el.matches('[data-observed-field]:not(select),[data-judge-table],[data-vps-matrix-search]')||el.type==='number'||['numeric','decimal'].includes(el.dataset.wideOriginalMode||el.inputMode))return 'number';
 if(el.matches('textarea,input:not([type]),input[type=text],input[type=search],input[type=url],input[type=password],input[type=email],input[type=tel]'))return 'text';
 return null;
}
export function numericKey(value,key,{fresh=false,signed=false,decimal=false}={}){
 if(key==='clear')return '';
 if(key==='back')return value.slice(0,-1);
 if(key==='sign')return signed?(value.startsWith('-')?value.slice(1):'-'+value):value;
 if(key==='.')return decimal&&!(!fresh&&value.includes('.'))?(fresh?'0.':value===''||value==='-'?value+'0.':value+'.'):value;
 if(!/^\d{1,2}$/.test(key))return value;
 return fresh?key:value.length+key.length<=16?value+key:value;
}
const scrollMemory=new Map(),trackedScroll=new WeakMap(),collapsedGroups=new Map();
const scrollSelectors=['.wide-table-scroll','.observed-parallel-editor','.compare-list','.vps-matrix-wrap'];
function rememberScroll(key,value){scrollMemory.delete(key);scrollMemory.set(key,value);if(scrollMemory.size>100)scrollMemory.delete(scrollMemory.keys().next().value)}
function scrollContext(){return JSON.stringify([scopeKey(),app.state.storeDate,app.state.trendPeriod,app.state.trendMachine,app.state.planMode])}
function scrollKey(el,selector,index){return scrollContext()+'|'+selector+'|'+(el.closest('[data-wide-view]')?.dataset.wideView||index)}
function trackScroll(screen){for(const selector of scrollSelectors){for(const [i,el] of qa(selector,screen).entries()){
 if(!el.getClientRects().length)continue;const key=scrollKey(el,selector,i);if(trackedScroll.get(el)===key)continue;
 trackedScroll.set(el,key);const old=scrollMemory.get(key);if(old){el.scrollTop=old.top;el.scrollLeft=old.left}
 if(!el._wideScrollListener){el._wideScrollListener=true;el.addEventListener('scroll',()=>{const k=trackedScroll.get(el);if(k&&el.isConnected&&el.getClientRects().length)rememberScroll(k,{top:el.scrollTop,left:el.scrollLeft})},{passive:true})}
}}}
let pendingJudgeNavigation=false;
let app,root,observer,pending=false,editor=null,parallelTab='input',parallelSort={key:'p4',dir:-1},parallelMode='judge',trendSort={key:'es',dir:-1},trendMode='table',rankSort={key:'p4',dir:-1},planSort=null,verifyMode='all',lastScreen='',lastParallelResult='',matrixFull=false;
const ios=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
const touch=()=>globalThis.matchMedia?.('(pointer: coarse)').matches||(/iPhone|iPad|iPod/.test(navigator.userAgent)&&navigator.maxTouchPoints>0);
const q=(s,base=root)=>base?.querySelector(s),qa=(s,base=root)=>[...(base?.querySelectorAll(s)||[])];
function schedule(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;try{reconcile()}catch(e){console.error('JUGEST wide UI',e)}})}
function put(parent,marker,html,before=null){let node=q(':scope > [data-wide-view="'+marker+'"]',parent);if(!node){node=document.createElement('div');node.dataset.wideView=marker;parent.insertBefore(node,before)}if(node._wideHTML!==html){const old=q('.wide-table-scroll',node),pos=old?{top:old.scrollTop,left:old.scrollLeft}:null,active=root.activeElement,sort=active&&node.contains(active)?active.dataset.wideSort:null;
 node._wideHTML=html;node.innerHTML=html;const current=q('.wide-table-scroll',node);if(pos&&current){current.scrollTop=pos.top;current.scrollLeft=pos.left}if(sort)qa('[data-wide-sort]',node).find(b=>b.dataset.wideSort===sort)?.focus({preventScroll:true})}return node}
function hide(node,hidden=true){if(node)node.toggleAttribute('data-wide-hidden',hidden)}
function targetKey(el){
 const attrs=[...el.attributes].filter(a=>a.name.startsWith('data-')&&!a.name.startsWith('data-wide-')).map(a=>[a.name,a.value]);
 const parent=el.closest('[data-observed-row],[data-compare-row]');
 return {attrs,original:el,id:el.id,aria:el.getAttribute('aria-label'),name:el.name,placeholder:el.placeholder,parent:parent?parent.hasAttribute('data-observed-row')?['data-observed-row',parent.dataset.observedRow]:['data-compare-row',parent.dataset.compareRow]:null,tag:el.tagName};
}
function findTarget(key){
 if(key.original?.isConnected)return key.original;
 const matches=qa(key.tag.toLowerCase()).filter(el=>key.attrs.every(([k,v])=>el.getAttribute(k)===v)&&(!key.parent||el.closest('['+key.parent[0]+']')?.getAttribute(key.parent[0])===key.parent[1])&&(!key.id||el.id===key.id)&&(!key.aria||el.getAttribute('aria-label')===key.aria)&&(!key.name||el.name===key.name)&&(!key.placeholder||el.placeholder===key.placeholder));
 return matches.length===1?matches[0]:null;
}
function titleFor(el){const label=el.getAttribute('aria-label')||el.closest('label')?.querySelector('small,span')?.textContent?.trim()||el.placeholder||'入力',row=el.closest('[data-observed-row],[data-compare-row]'),n=row?.querySelector('[data-observed-field=tableNo],[data-field=label]')?.value;return n&&el!==row.querySelector('[data-observed-field=tableNo],[data-field=label]')?n+'番 ／ '+label:label}
function eligible(){return qa('input,textarea').filter(el=>inputKind(el)==='number'&&el.getClientRects().length&&!el.closest('[data-wide-hidden]'))}
function scopeKey(){const st=app.state;return JSON.stringify([st.workspace,st.screen,st.activeStore,st.compareBucket,app.observed?.mode,st.judge?.machine,st.rev?.machine,st.planDate])}
function openEditor(el){
 const kind=inputKind(el);if(!kind)return;
 editor={secret:el.type==='password',scope:scopeKey(),key:targetKey(el),value:el.value,original:el.value,kind,title:titleFor(el),fresh:true,signed:el.matches('[data-observed-field=diff],[data-rev-d],[data-move-d],[data-field=D],[data-hana-field=diff],[data-store-finance-value]')||(el.type==='number'&&Number(el.min)<0),decimal:(el.dataset.wideOriginalMode||el.inputMode)==='decimal'||el.step==='any'||(el.step!==''&&Number(el.step)%1!==0),lang:'kana'};
 el.setAttribute('data-wide-active','');
 if(kind==='date'){const now=new Date(),v=el.value||now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');editor.month=v.slice(0,7)}
 el.blur();drawEditor();q('[data-wide-sheet] [data-key=cancel]')?.focus({preventScroll:true});
}
export function draftError(value,{kind='number',signed=false,decimal=false,required=false,min='',max='',step=''}={}){
 if(value==='')return required?'入力してください。':'';
 if(kind!=='number')return '';
 const pattern=decimal?/^-?(?:\d+(?:\.\d*)?|\.\d+)$/:/^-?\d+$/;
 if(!pattern.test(value)||(!signed&&value.startsWith('-'))||!Number.isFinite(Number(value)))return '入力できる数値の形式を確認してください。';
 const n=Number(value);if(min!==''&&n<Number(min))return min+'以上で入力してください。';if(max!==''&&n>Number(max))return max+'以下で入力してください。';
 if(step&&step!=='any'&&Number(step)>0){const units=(n-(min===''?0:Number(min)))/Number(step);if(Math.abs(units-Math.round(units))>1e-7)return step+'刻みで入力してください。'}
 return '';
}
function editorMessage(message){const n=q('[data-wide-input-message]');if(n)n.textContent=message}
function updateDraftDisplay(){if(!editor)return;const value=q('[data-wide-value]'),status=q('[data-wide-draft-state]');if(value)value.textContent=editor.value?(editor.secret?'•'.repeat(Math.min(32,editor.value.length)):editor.value):'—';if(status)status.textContent=editor.value===editor.original?'変更なし':'未確定の入力';}
function closeEditor(commit=false,{restoreFocus=true}={}){
 const ed=editor;if(!ed)return;
 const target=commit&&findTarget(ed.key);
 if(commit&&(!target||ed.scope!==scopeKey()||target.value!==ed.original)){editorMessage('入力対象が更新されました。取消後、開き直してください。');return false}
 if(commit){const issue=draftError(ed.value,{...ed,required:target.required,min:target.min||'',max:target.max||'',step:target.step||''});if(issue){editorMessage(issue);return false}}
 editor=null;stopRepeat();repeatFired=false;q('[data-wide-sheet]')?.remove();qa('[data-wide-active]').forEach(el=>el.removeAttribute('data-wide-active'));
 if(commit&&ed.value!==ed.original){const el=target;el.value=ed.value;el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));if(ed.kind==='date'&&el.isConnected)el.dispatchEvent(new Event('change',{bubbles:true,composed:true}))}
 if(restoreFocus){const el=findTarget(ed.key);if(el?.readOnly)el.focus({preventScroll:true})}
 return true
}
function shiftEditor(dir){
 const ed=editor,el=ed&&findTarget(ed.key);if(!el)return closeEditor();
 const fields=eligible(),index=fields.indexOf(el),next=fields[index+dir],key=next&&targetKey(next);
 if(closeEditor(true,{restoreFocus:false})===false)return;
 if(key){const current=findTarget(key);if(current){current.scrollIntoView({block:'nearest'});openEditor(current);return}}
 if(dir>0&&ed.kind==='number'&&app.observed?.mode==='parallel'&&app.state.workspace==='judgement'){
  q('[data-observed-action=add]')?.click();const field=eligible().at(-5);if(field)openEditor(field)
 }
}
function drawEditor(){
 const ed=editor;if(!ed)return;
 let sheet=q('[data-wide-sheet]');if(!sheet){sheet=document.createElement('div');sheet.dataset.wideSheet='';sheet.className='wide-sheet wide-keyboard';root.append(sheet)}
 let keys='';
 if(ed.kind==='number'){
  keys='<div class="wide-pad">'+[['7','7'],['8','8'],['9','9'],['back','⌫'],['4','4'],['5','5'],['6','6'],['clear','消去'],['1','1'],['2','2'],['3','3'],['sign','±'],['0','0'],['00','00'],['.', '小数点'],['next','次へ ›']].map(([key,label])=>button(label,'data-key="'+key+'" '+(key==='sign'&&!ed.signed||key==='.'&&!ed.decimal?'disabled':''))).join('')+'</div>';
 }else if(ed.kind==='date'){
  const [y,m]=ed.month.split('-').map(Number),start=new Date(y,m-1,1).getDay(),days=new Date(y,m,0).getDate();
  keys='<div class="wide-tools">'+button('‹ 前月','data-key="month-prev"')+'<b>'+y+'年'+m+'月</b>'+button('翌月 ›','data-key="month-next"')+'</div><div class="wide-date-grid">'+['日','月','火','水','木','金','土'].map(s=>'<small>'+s+'</small>').join('')+'<span></span>'.repeat(start)+Array.from({length:days},(_,i)=>button(i+1,'data-key="date:'+ed.month+'-'+String(i+1).padStart(2,'0')+'" aria-current="'+(ed.value===ed.month+'-'+String(i+1).padStart(2,'0'))+'"')).join('')+'</div>';
 }else{
  const chars=ed.lang!=='ascii'?Array.from('あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゃゅょっー'):Array.from('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_.:/?&=%+@#[]{}"');
  keys='<div class="wide-tools">'+button('かな','data-key="kana"')+button('カナ','data-key="kata"')+button('英数','data-key="ascii"')+button('貼り付け','data-key="paste"')+button('⌫','data-key="back"')+button('消去','data-key="clear"')+'</div><div class="wide-text-keys">'+chars.map(c=>ed.lang==='kata'&&c.charCodeAt(0)>=0x3041&&c.charCodeAt(0)<=0x3096?String.fromCharCode(c.charCodeAt(0)+0x60):c).map(c=>button(c,'data-key="'+esc('char:'+c)+'"')).join('')+button('空白','data-key="char: "')+'</div><p style="font-size:10px;color:#a8bad6;margin:3px 0">漢字・URL・JSONはコピー済みの文字を貼り付けできます。</p>';
 }
 sheet.innerHTML='<section role="dialog" aria-modal="true" aria-label="'+esc(ed.title)+'" class="wide-dialog"><header><b>'+esc(ed.title)+'</b>'+button('取消 ×','data-key="cancel"')+'</header><div class="wide-draft-state" data-wide-draft-state>'+ (ed.value===ed.original?'変更なし':'未確定の入力')+'</div><div class="wide-value" aria-live="polite" data-wide-value>'+esc(ed.secret&&ed.value?'•'.repeat(Math.min(32,ed.value.length)):ed.value||'—')+'</div>'+keys+'<div class="wide-key-footer">'+(ed.kind==='number'?button('‹ 前へ','data-key="prev"')+(ed.key.original?.matches('[data-vps-matrix-search]')?button('文字検索','data-key="text-mode"'):''):'')+button('完了','data-key="done" class="wide-primary"')+'</div>'+(ed.kind==='number'?'<div class="wide-tools wide-draft-tools">'+button('入力前に戻す','data-key="restore"')+button('貼り付け','data-key="paste"')+'</div>':'')+'<div data-wide-input-message role="status" style="font-size:11px;color:#edc27d"></div></section>';
}
function keyPress(key){
 const ed=editor;if(!ed)return;
 if(key==='restore'){ed.value=ed.original;ed.fresh=true;ed.revision=(ed.revision||0)+1;editorMessage('');updateDraftDisplay();return}
 if(key==='text-mode'){ed.kind='text';ed.lang='kana';drawEditor();return}if(key==='cancel')return closeEditor();if(key==='done')return closeEditor(true);if(key==='next'||key==='prev')return shiftEditor(key==='next'?1:-1);
 if(key==='paste'){if(!navigator.clipboard?.readText){q('[data-wide-input-message]').textContent='この環境では貼り付けを利用できません。';return}const revision=ed.revision||0;navigator.clipboard.readText().then(value=>{if(editor!==ed||(ed.revision||0)!==revision)return;const pasted=ed.kind==='number'?String(value).trim():value;
 if(ed.kind==='number'&&draftError(pasted,ed)){editorMessage('数値として貼り付けられません。元の入力を保持しました。');return}
 ed.value=pasted;ed.fresh=false;ed.revision=revision+1;editorMessage('');updateDraftDisplay()}).catch(()=>{if(editor===ed)q('[data-wide-input-message]').textContent='貼り付け権限がありません。コピーとブラウザの設定を確認してください。'});return}
 if(key==='kana'||key==='kata'||key==='ascii'){ed.lang=key;drawEditor();return}
 if(key.startsWith('month-')){const [y,m]=ed.month.split('-').map(Number),d=new Date(y,m-1+(key==='month-next'?1:-1),1);ed.month=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');drawEditor();return}
 if(key.startsWith('date:')){ed.value=key.slice(5);closeEditor(true);return}
 if(ed.kind==='number')ed.value=numericKey(ed.value,key,ed);
 else if(key==='clear')ed.value='';else if(key==='back')ed.value=Array.from(ed.value).slice(0,-1).join('');else if(key.startsWith('char:'))ed.value=(ed.fresh?'':ed.value)+key.slice(5);
 ed.fresh=false;ed.revision=(ed.revision||0)+1;editorMessage('');updateDraftDisplay();
}
function observedBars(screen){
 for(const section of qa('[data-observed-unified]',screen)){
  const distribution=q('.observed-unified-distribution',section),labels=qa('.observed-unified-labels>div',section);if(!distribution||labels.length!==6)continue;
  const odds=q('.observed-unified-odds',section);if(odds&&!q('[data-wide-p6]',odds)){const p=document.createElement('span');p.dataset.wideP6='';p.innerHTML='設定6 <strong>'+esc(labels[5].querySelector('strong')?.textContent||'—')+'</strong>';odds.append(p)}
  const html='<div class="wide-probs">'+labels.map((el,i)=>{const p=el.querySelector('strong')?.textContent||'—',width=parseFloat(p);return '<div class="wide-prob-row"><span>設定'+(i+1)+'</span><span class="wide-rail"><i style="width:'+Math.max(0,Math.min(100,width||0))+'%"></i></span><b>'+esc(p)+'</b></div>'}).join('')+'</div>';
  const node=put(distribution,'probs',html);node.className='wide-prob-bars';
  const factors=q('.observed-factor-content',section),specTitle=q('.observed-spec-title',section),specTable=q('.observed-spec-scroll',section);
  if(specTitle&&specTable&&!q('.wide-spec',section)){const block=document.createElement('div');block.className='wide-spec';section.insertBefore(block,factors);block.append(specTitle,specTable)}
  if(factors&&!q('[data-wide-factor-title]',factors)){const h=document.createElement('h3');h.dataset.wideFactorTitle='';h.className='wide-heading';h.textContent='判別要素別の設定相当値（参考）';factors.insertBefore(h,q('.observed-factor-axis',factors))}
 }
}
function parallel(screen){
 const layout=q('.observed-parallel-layout',screen);if(!layout)return;
 screen.classList.add('wide-parallel');
 const inputs=q('.observed-parallel-inputs',layout),output=q('.observed-parallel-output',layout),results=q('.observed-parallel-results',output),report=q('[data-observed-group-report]',output);
 const rows=app.observed.rows||[],judged=rows.filter(r=>r.result?.ok),sig=judged.map(r=>r.id+':'+JSON.stringify(r.result.input)).join('|');
 const invalid=rows.filter(r=>Object.keys(r.errors||{}).length);
 if(invalid.length&&parallelTab==='results'&&pendingJudgeNavigation)parallelTab='input';
 if(pendingJudgeNavigation){pendingJudgeNavigation=false;if(invalid.length){requestAnimationFrame(()=>{const el=q('.observed-parallel-editor [aria-invalid=true]')||q('.observed-row-errors');el?.scrollIntoView({block:'nearest',inline:'nearest'})})}}
 if(sig!==lastParallelResult&&judged.length&&!invalid.length&&parallelTab==='input'&&lastParallelResult==='')parallelTab='results';
 lastParallelResult=sig;
 if(parallelTab==='results'&&!judged.length)parallelTab='input';
 if(parallelTab==='group'&&!app.observed.groupEnabled)parallelTab='input';
 const nav=put(layout,'parallel-nav','<div class="wide-tools">'+[['input','入力'],['results','個別結果'],['group','全台系判定']].map(([key,label])=>button(label,'data-wide-parallel="'+key+'" aria-pressed="'+(parallelTab===key)+'" '+(key==='group'&&!app.observed.groupEnabled?'disabled':'')+(key==='results'&&!judged.length?' disabled':''))).join('')+'<span style="font-size:11px;color:var(--muted)">'+rows.length+'台 / 判別済み '+judged.length+'台'+(invalid.length?' / 要修正 '+invalid.length+'台':'')+'</span></div>',inputs);
 if(!q('[data-wide-input-tools]',inputs)){const tools=document.createElement('div');tools.dataset.wideInputTools='';tools.className='wide-tools';tools.innerHTML=button('機種一括指定','data-wide-bulk-machine')+button('空欄台番を連番入力','data-wide-serial');inputs.insertBefore(tools,q('.observed-parallel-editor',inputs))}
 if(!q('[data-wide-input-header]',inputs)){const header=document.createElement('div');header.dataset.wideInputHeader='';header.className='wide-input-header';header.innerHTML='<span>台番</span><span>機種</span><span>操作</span><span>G</span><span>BB</span><span>RB</span><span>差枚（任意）</span>';q('.observed-parallel-editor',inputs)?.before(header)}
 hide(inputs,parallelTab!=='input');hide(output,parallelTab==='input');hide(results,true);hide(report,parallelTab!=='group');
 const resultRows=judged.map(r=>{const x=r.result,i=x.input;return {detail:r.id,n:i.tableNo||'—',machine:shortMachine(x.machineName),es:x.expectedSetting,p4:x.p4,p5:x.p5,p6:x.p6,grape:x.estimatedGrape,g:i.games,bb:i.bb,rb:i.rb,diff:i.diff,top:x.mostLikelySettings.join('/'),concentration:x.distributionConcentration,...Object.fromEntries(x.q.map((p,j)=>['q'+(j+1),p]))}});
 const cols=parallelMode==='judge'?[['n','台番'],['machine','機種'],['es','期待設定',v=>num(v)],['p4','4以上',pct],['p5','5以上',pct],['p6','設定6',pct],...Array.from({length:6},(_,i)=>['q'+(i+1),'設定'+(i+1),pct])]:[['n','台番'],['machine','機種'],['g','G'],['bb','BB'],['rb','RB'],['diff','差枚'],['grape','推定ぶどう',v=>v==null?'—':'1/'+num(v)],['top','最有力'],['concentration','分布集中度',v=>num(v,1)+'%']];
 const resultView=put(output,'parallel-results','<div class="wide-tools">'+button('判別結果','data-wide-parallel-mode="judge" aria-pressed="'+(parallelMode==='judge')+'"')+button('実測・補助指標','data-wide-parallel-mode="raw" aria-pressed="'+(parallelMode==='raw')+'"')+'<small>台を選択して詳細</small></div><div class="wide-heading">'+(parallelMode==='judge'?'主要判別結果 ／ 設定別確率（設定1〜6）':'実測データ・補助指標')+'</div>'+table(cols,resultRows,parallelSort,'parallel'));
 hide(resultView,parallelTab!=='results');
 const t=groupTotals(rows),summary=put(output,'group-totals',kpis([['判別済み',t.count+'台'],['総G',num(t.g,0)],['平均G',t.count?num(t.g/t.count,0):'—'],['BB',t.bb],['RB',t.rb],['合算',t.bb+t.rb?'1/'+num(t.g/(t.bb+t.rb)):'—'],['総差枚',t.diffCount?num(t.d,0)+'枚':'—'],['実出率（差枚あり '+t.diffCount+'台）',t.rate==null?'—':t.rate.toFixed(2)+'%']]),report);
 hide(summary,parallelTab!=='group');
}
const shortMachine=s=>String(s||'').replace('マイジャグラー','マイ').replace('ゴーゴージャグラー','ゴージャグ').replace('ネオアイムジャグラー','ネオアイム').replace('ファンキージャグラー','ファンキー').replace('ジャグラー','').replace('ハナハナ','ハナ');
function reverseBars(screen){
 const panel=q('.rev-probs',screen),labels=qa('[data-rev-q]',panel);if(!panel||labels.length!==6)return;
 const html='<div class="wide-probs">'+labels.map((el,i)=>{const text=el.textContent.trim(),v=parseFloat(text);return '<div class="wide-prob-row"><span>設定'+(i+1)+'</span><span class="wide-rail"><i style="width:'+Math.max(0,Math.min(100,v||0))+'%"></i></span><b>'+esc(text)+'</b></div>'}).join('')+'</div>';
 put(panel,'rev-probs',html);
}
let compareMode='combined';
function compare(screen){
 const panel=q('.ranking-panel',screen),list=q('[data-compare-ranking]',screen);if(!panel||!list)return;
 const sig=list.innerHTML+'|'+rankSort.key+'|'+rankSort.dir+'|'+compareMode;if(panel._wideCompareSig===sig)return;panel._wideCompareSig=sig;const dataSig=list.innerHTML;let st=panel._wideCompareData;if(panel._wideCompareDataSig!==dataSig||!st){st=app.bridge()?.getCompareState?.(app.state.compareBucket,app.state.compareSort);panel._wideCompareData=st;panel._wideCompareDataSig=dataSig}if(!st)return;
 const rows=(st.ranking||[]).map((r,i)=>({rank:i+1,n:r.label,machine:r.machineName,style:r.styleLabel,es:r.avg,p4:r.p4,p5:r.p5,p6:r.p6,grape:r.denom}));
 const editorList=q('.compare-list',screen),toolbar=q('.compare-toolbar',screen);screen.classList.add('wide-compare');
 if(toolbar)put(toolbar,'compare-tabs','<div class="wide-tools">'+button('入力＋結果','data-wide-compare="combined" aria-pressed="'+(compareMode==='combined')+'"')+button('ランキング','data-wide-compare="ranking" aria-pressed="'+(compareMode==='ranking')+'"')+'</div>');
 hide(editorList,compareMode==='ranking');hide(panel,compareMode==='combined');
 hide(q('.compare-actions',screen),compareMode==='ranking');
 if(editorList){if(!q('[data-wide-compare-header]',editorList)){const h=document.createElement('div');h.dataset.wideCompareHeader='';h.className='wide-compare-header';h.innerHTML=['台番','機種','打ち方','G','BB','RB','差枚','期待','4以上','最高設定',''].map(l=>'<span>'+l+'</span>').join('');editorList.prepend(h)}
  for(const el of qa('[data-compare-row]',editorList)){const id=String(el.dataset.compareRow),r=st.ranking.find(x=>String(x.id)===id),status=q('.compare-status',el);if(!el.dataset.wideCompareRow){el.dataset.wideCompareRow='1';if(!q('[data-compare-machine]',el)){const spacer=document.createElement('span');spacer.className='wide-compare-machine';spacer.textContent=st.rows.find(x=>String(x.id)===id)?.machine||'—';q('[data-compare-style]',el)?.before(spacer)}const sel=q('[data-compare-machine]',el);if(sel)for(const o of sel.options){o.title=o.textContent;o.textContent=shortMachine(o.textContent)}}
   const values=put(el,'compare-result','<span><small>期待設定</small><b>'+esc(r?num(r.avg):'—')+'</b></span><span><small>4以上</small><b>'+esc(r?pct(r.p4):'—')+'</b></span><span><small>最高設定</small><b>'+esc(r?pct(r.p6):'—')+'</b></span>',status);values.className='wide-compare-result';const source=st.rows.find(x=>String(x.id)===id);if(status&&source){const message=source.status||'';if(status.textContent!==message)status.textContent=message;status.hidden=!message}
  }
 }
 if(!rows.length){hide(list,false);hide(q('[data-wide-view=compare]',panel));return}
 hide(list);hide(put(panel,'compare',table([['rank','元順位'],['n','台番'],['es','期待設定',v=>num(v)],['p4','4以上',pct],['p5','5以上',pct],['p6','最高設定',pct],['grape','推定小役',v=>Number.isFinite(v)?'1/'+num(v):'—']],rows,rankSort,'compare')),false);
}
function move(screen){
 const history=q('.move-history',screen);if(history&&!history.closest('details')){const d=document.createElement('details');d.className='wide-move-history';const summary=document.createElement('summary');summary.textContent='今日の比較履歴';const old=history.previousElementSibling;if(old?.classList.contains('section-label'))hide(old);history.before(d);d.append(summary,history)}
 const target=q('.move-target',screen),decision=q('.move-decision',screen);if(target&&decision){decision.classList.add('wide-move-decision')}
}
function trend(screen){
 const result=app.state.trendResult,head=q('.trend-result-head',screen),list=q('.trend-list',screen),machines=q('[data-vps-trend-machine-summary]',screen);
 if(!result||result.error||!head||!list)return;
 const wrap=put(screen,'trend','<div class="wide-tools">'+button('台番別','data-wide-trend="table" aria-pressed="'+(trendMode==='table')+'"')+button('機種別','data-wide-trend="machine" aria-pressed="'+(trendMode==='machine')+'"')+'<small>信頼度：設定確率の集中度の平均（的中率ではない）</small></div>'+table([['rank','元順位'],['n','台番'],['machine','機種'],['es','平均期待設定',v=>num(v)],['confidence','信頼度',v=>v==null?'—':num(v,1)+'%'],['days','観測日数'],['latest','最終日']],(result.rows||[]).map((r,i)=>({rank:i+1,n:r.tableNo,machine:r.machineName,es:r.avgES,confidence:r.confidence,days:r.days,latest:r.latest})),trendSort,'trend'),head.nextSibling);
 hide(list);hide(q('.wide-table-scroll',wrap),trendMode!=='table');hide(machines,trendMode!=='machine');
 // Preserve the existing pagination button and machine summaries; the table uses the returned rows only.
}
let evidenceKind='positive',evidenceSort={key:'effect',dir:-1};
function evidenceRows(r){
 const convert=(arr,scope)=>Array.isArray(arr)?arr.map((e,i)=>({label:e.label,scope:scope||e.scope||'店舗全体',effect:e.practicalEffect??e.forecastEffect,confidence:e.confidence,days:e.days,rows:e.rows,capped:e.capped,grade:e.grade,source:e})): [];
 return {positive:convert(r.positive,'店舗全体'),negative:convert(r.negative,'店舗全体'),machine:(r.machinePositive||[]).flatMap(g=>convert(g.evidence,g.machineName)),patterns:[...convert(r.patterns,'店舗全体'),...convert(r.machinePatterns)]};
}
function evidence(screen){
 const r=app.state.analysisResult,list=q('.evidence-list',screen);if(!list||!r||r.error||app.state.screen!=='analysis')return;
 const data=evidenceRows(r)[evidenceKind]||[],columns=[['label','条件'],['scope','範囲'],['effect','効果量', (v,row)=>v==null?'—':(v>=0?'+':'')+num(v,3)+(row.capped?' 上限':'')],['confidence','根拠信頼',v=>num(v,1)],['days','観測日数'],['rows','台日']];
 const rows=data.map((x,i)=>({...x,detail:i})),head='<div class="wide-tools">'+[['positive','プラス根拠'],['negative','避け根拠'],['machine','機種別'],['patterns','複合パターン']].map(([k,l])=>button(l,'data-wide-evidence="'+k+'" aria-pressed="'+(evidenceKind===k)+'"')).join('')+'</div>';
 const wrapper=put(screen,'evidence',head+(rows.length?table(columns,rows,evidenceSort,'evidence'):'<p class="observed-help">表示できる根拠がありません。</p>'),list);
 hide(list);const label=list.previousElementSibling;if(label?.classList.contains('section-label'))hide(label);
 // All existing details/history remain accessible, including capped warnings and raw condition counts.
}
function matrix(screen){
 const summary=q('[data-vps-store-data-summary]',screen),wrap=q('.vps-matrix-wrap',summary);if(!summary||!wrap)return;
 if(!q('[data-wide-matrix]',summary)){const b=document.createElement('button');b.type='button';b.dataset.wideMatrix='';b.textContent='全画面 ↗';b.className='wide-matrix-toggle';const tools=q('.vps-matrix-tools',summary);if(tools){tools.append(b)}}
 summary.classList.toggle('wide-full-matrix',matrixFull);
 for(const node of qa(':scope > .vps-audit-kpis,:scope > .vps-audit-machine-title,:scope > .vps-audit-machines',summary)){if(matrixFull)node.style.setProperty('display','none','important');else if(node.style.getPropertyValue('display')==='none')node.style.removeProperty('display')}
const b=q('[data-wide-matrix]',summary),label=matrixFull?'全画面終了 ×':'全画面 ↗';if(b&&b.textContent!==label)b.textContent=label;
 const tbody=q('.vps-matrix tbody',summary);if(!tbody)return;
 function applyGroups(){const searching=!!q('[data-vps-matrix-search]',summary)?.value.trim(),shop=String(app.state.activeStore||'');for(const group of qa('button[data-wide-group]',tbody)){const name=group.dataset.wideGroup,collapsed=!searching&&collapsedGroups.get(shop)?.has(name),rows=qa('[data-wide-machine]',tbody).filter(r=>r.dataset.wideMachine===name);group.closest('tr').hidden=!rows.some(row=>!row.hidden);const label=name+(collapsed?' ▸':' ▾');if(group.textContent!==label)group.textContent=label;group.setAttribute('aria-expanded',String(!collapsed));for(const r of rows)hide(r,!!collapsed)}}
 if(tbody.dataset.wideGrouped){applyGroups();return}tbody.dataset.wideGrouped='1';
 let last='';
 for(const row of qa('[data-vps-matrix-row]',tbody)){
  const label=q('.vps-matrix-label',row),name=q('b',label)?.textContent;if(!name)continue;
  if(name!==last){const tr=document.createElement('tr');tr.className='wide-matrix-group';tr.dataset.wideGroupRow=name;const td=document.createElement('td');td.className='wide-matrix-group-label';td.innerHTML=button(name+' ▾','data-wide-group="'+esc(name)+'" aria-expanded="true"');const rest=document.createElement('td');rest.colSpan=row.children.length-1;tr.append(td,rest);tbody.insertBefore(tr,row);last=name}
  row.dataset.wideMachine=name;label.title=name+' '+q('small',label)?.textContent;
 }
 // Keep machine name on each row for existing accessibility/search semantics; collapse visually only in group mode.
 summary.classList.add('wide-matrix-grouped');applyGroups();
 if(!q('[data-wide-full-title]',summary)){const el=document.createElement('div');el.dataset.wideFullTitle='';el.textContent=app.state.activeStore+' ｜ 期待設定ヒートマップ';summary.prepend(el)}

}
function matrixDetail(){
 const box=q('.vps-matrix-floating'),cell=q('.vps-matrix-cell[aria-pressed=true]');if(!box||!cell||q('[data-wide-cellnav]',box))return;
 const nav=document.createElement('div');nav.dataset.wideCellnav='';nav.className='wide-tools';nav.innerHTML=button('‹ 新しい日','data-wide-cell="newer"')+button('古い日 ›','data-wide-cell="older"');box.append(nav);
}
function plan(screen){
 const r=app.state.planResult,list=q('.intel-list',screen),pre=q('.vps-pre-list',screen);
 if(q('.plan-controls',screen)&&!r&&(list||q('.intel-hero',screen)||q('[data-wide-view=plan]',screen))){
  hide(list);hide(q('.intel-hero',screen));hide(q('[data-wide-view=plan]',screen));if(list?.previousElementSibling?.classList.contains('section-label'))hide(list.previousElementSibling);
  put(screen,'stale-plan','<p class="wide-stale-note" role="status">条件が変わりました。旧版の結果を表示するには作戦を再計算してください。</p>');
 }
 if(r){q('[data-wide-view=stale-plan]',screen)?.remove();hide(q('.intel-hero',screen),false)}

 if(pre){if(q('.vps-pre-audit-row',pre)){hide(pre,false);q('[data-wide-view=pre]',pre.parentElement)?.remove();return}const card=q('.vps-pre-hero',screen);if(card&&!card.dataset.wideLabels){card.dataset.wideLabels='1';const labels=qa('.vps-pre-meta small',card);for(const [i,l] of ['学習対象の最終日','検証評価値','モデル識別子'].entries())if(labels[i])labels[i].textContent=l;const badge=q('.vps-pre-badge',card);if(badge)badge.textContent='新版予測（PRE）'}const rows=qa('.vps-pre-row',pre).map(row=>({rank:Number(q('.rank',row)?.textContent),name:q('b',row)?.textContent,score:Number(q('.vps-pre-score',row)?.textContent)}));if(rows.length){hide(pre);put(pre.parentElement,'pre',(q('[data-vps-audit-pending]',pre)?'<p class="wide-stale-note">'+esc(q('[data-vps-audit-pending]',pre).textContent)+'</p>':'')+table([['rank','元順位'],['name','台・機種'],['score','予測スコア',v=>Number.isFinite(v)?v.toFixed(3):'—']],rows,planSort,'pre'))}}
 if(list&&r?.available&&Array.isArray(r.candidates)&&r.candidates.length){hide(list);put(list.parentElement,'plan',table([['rank','元順位'],['n','台番'],['machine','機種'],['aim','狙い指数'],['es','予測期待設定',v=>num(v)],['p4',r.shortHistory?'4以上の目安':'予測4以上',pct],['confidence','根拠信頼',pct],['families','系統数']],r.candidates.map((c,i)=>({rank:i+1,detail:i,n:c.tableNo,machine:c.machineName,aim:c.aimScore,es:c.predES,p4:c.predP4,confidence:c.rootConfidence,families:c.rootFamilyCount})),planSort,'plan'))}
}
function home(screen){
 const shortcuts=q('.home-shortcuts',screen);if(shortcuts&&!q('[data-wide-live]',shortcuts)){const b=document.createElement('button');b.type='button';b.dataset.action='live-judge';b.dataset.wideLive='';b.textContent='実戦判別';b.innerHTML='<span aria-hidden="true">◎</span>実戦判別';shortcuts.prepend(b)}
 const recent=q('.home-recent',screen),sum=q('[data-wide-view=home-summary]',screen)?null:app.bridge()?.getRecordsSummary?.();
 if(recent&&sum){const group=put(screen,'home-summary',kpis([['全記録 総G',num(sum.totalG,0)],['実差枚',sum.actualN?num(sum.actualDiff,0)+'枚':'—'],['平均期待設定',num(sum.expectedSetting)],['実出率',Number.isFinite(sum.actualRate)?sum.actualRate.toFixed(2)+'%':'—']]));group.className='wide-home-summary'}

}
function reconcile(){
 if(!root||!app)return;
 if(!q('[data-wide-style]')){const style=document.createElement('style');style.dataset.wideStyle='';style.textContent=CSS+'\n.wide-matrix-toggle{font-size:11px;min-height:32px;padding:4px;border:1px solid var(--line);border-radius:6px;background:var(--surface-2);color:var(--ink);white-space:nowrap}.wide-matrix-grouped .vps-matrix-tools.sv2-tools-unified{display:flex!important;flex-wrap:wrap;gap:3px}.wide-matrix-grouped .vps-matrix-search{flex:1;min-width:60px}.wide-matrix-grouped .vps-matrix-density{flex:none}.wide-matrix-grouped .vps-matrix-label{width:88px!important;min-width:88px!important;max-width:88px!important}.wide-matrix-grouped tbody .vps-matrix-label>b{font-size:9px}.wide-matrix-grouped tbody .vps-matrix-label>small{font-size:11px;font-weight:800;color:var(--ink)}@media(max-width:600px) and (orientation:portrait){.wide-prob-bars{display:none}}';root.append(style)}
 const screen=q('.view>.workspace')||q('.view .workspace');if(!screen)return;
 const key=app.state.workspace+':'+app.state.screen;if(key!==lastScreen){matrixFull=false;lastScreen=key;if(editor)closeEditor(false,{restoreFocus:false})}
 if(editor){const target=findTarget(editor.key);if(target&&editor.scope===scopeKey()&&target.value===editor.original)target.setAttribute('data-wide-active','');else editorMessage('入力対象が更新されました。取消後、開き直してください。')}
 if(screen.matches('.observed-page')){observedBars(screen);parallel(screen)}
 if(screen.matches('.compare-screen'))compare(screen);
 if(screen.matches('.reverse-screen'))reverseBars(screen);
 if(screen.matches('.move-screen'))move(screen);
 if(screen.matches('.store-trend-screen'))trend(screen);
 if(screen.matches('.store-data-screen')){matrix(screen);matrixDetail()}
 if(screen.matches('.intelligence-screen')){plan(screen);evidence(screen);if(q('.plan-controls',screen))screen.classList.add('wide-plan-screen')}
 if(screen.matches('.home-workspace'))home(screen);trackScroll(screen);
 // For coarse-pointer inputs, suppress the system keyboard without changing values or validation.
 if(touch())for(const el of qa('input,textarea')){if(!inputKind(el))continue;if(el.getAttribute('inputmode')!=='none'){el.dataset.wideOriginalMode=el.inputMode;el.setAttribute('inputmode','none')}if(ios()&&!el.hasAttribute('data-wide-managed')){el.setAttribute('data-wide-managed','');el.readOnly=true;el.setAttribute('aria-haspopup','dialog')}}
}
function detail(kind,id){
 if(kind==='evidence'){const data=evidenceRows(app.state.analysisResult||{})[evidenceKind]||[],r=data[Number(id)];if(!r)return;
  const e=r.source,related=Array.isArray(e.relatedConditions)?e.relatedConditions:[];
  const el=document.createElement('div');el.className='wide-sheet';el.dataset.wideDetailSheet='';el.innerHTML='<section class="wide-dialog" role="dialog" aria-modal="true"><header><b>'+esc(r.label)+'</b>'+button('閉じる ×','data-wide-detail-close')+'</header>'+kpis([['範囲',r.scope],['効果量',r.effect==null?'—':num(r.effect,3)],['根拠信頼',num(r.confidence,1)],['観測日数',num(r.days,0)],['観測台日',num(r.rows,0)]])+(r.capped?'<p>効果量の上限に到達した表示です。</p>':'')+(r.grade?'<p>既存評価区分：'+esc(r.grade)+'</p>':'')+'<div class="wide-heading">関連条件</div>'+(related.length?'<ul>'+related.map(x=>'<li>'+esc(typeof x==='string'?x:x?.label||x?.condition||'名称なし')+'</li>').join('')+'</ul>':'<p>関連条件のデータはありません。</p>')+'<p>観測された関連の評価です。設定投入の確約ではありません。</p></section>';root.append(el);return}
 if(kind==='parallel'){app.handleObservedAction('detail',id);return}
 if(kind==='plan'){const r=app.state.planResult?.candidates?.[Number(id)];if(!r)return;
  const html=kpis([['予測期待設定',num(r.predES)],['予測4以上',pct(r.predP4)],['根拠信頼',pct(r.rootConfidence)],['独立根拠',r.rootFamilyCount]])+'<div class="wide-heading">既存エンジンの根拠寄与（上位表示）</div>'+table([['label','条件'],['scope','範囲'],['effect','寄与',v=>num(v,3)],['confidence','信頼'],['days','日数'],['rows','台日']],(r.evidence||[]).map(e=>({label:e.label,scope:e.scope==='machine'?'機種別':'店舗全体',effect:e.contributionES,confidence:num(e.confidence,1),days:e.days,rows:e.rows})),null,'detail');
  const el=document.createElement('div');el.className='wide-sheet';el.dataset.wideDetailSheet='';el.innerHTML='<section class="wide-dialog" role="dialog" aria-modal="true"><header><b>'+esc(r.tableNo+'番 '+r.machineName)+'</b>'+button('閉じる ×','data-wide-detail-close')+'</header>'+html+'</section>';root.append(el)
 }
}
function click(e){
 const t=e.target.closest?.('button,[data-wide-detail],input,textarea');if(!t)return;
 const key=t.dataset.key;
 if(key!=null&&t.closest('[data-wide-sheet]')){e.preventDefault();e.stopImmediatePropagation();if(key==='back'&&repeatFired){repeatFired=false;return}keyPress(key);return}
 if(t.hasAttribute('data-wide-detail-close')){q('[data-wide-detail-sheet]')?.remove();return}
 if(t.hasAttribute('data-wide-bulk-machine')){const fields=qa('.observed-parallel-editor select[data-observed-field=machine]');if(!fields.length)return;const choices=[...fields[0].options].filter(o=>o.value);const el=document.createElement('div');el.className='wide-sheet';el.dataset.wideDetailSheet='';el.innerHTML='<section class="wide-dialog" role="dialog" aria-modal="true"><header><b>機種を一括指定</b>'+button('取消','data-wide-detail-close')+'</header><div class="wide-tools">'+choices.map(o=>button(o.textContent,'data-wide-bulk-value="'+esc(o.value)+'"')).join('')+'</div><p>入力済みの機種も置き換えます。</p></section>';root.append(el);return}
 if(t.dataset.wideBulkValue){q('[data-wide-detail-sheet]')?.remove();for(const el of qa('.observed-parallel-editor select[data-observed-field=machine]')){el.value=t.dataset.wideBulkValue;el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));el.dispatchEvent(new Event('change',{bubbles:true,composed:true}))}return}
 if(t.hasAttribute('data-wide-serial')){const fields=qa('.observed-parallel-editor [data-observed-field=tableNo]');let prior='';for(const el of fields){if(el.value){prior=el.value;continue}if(/^\d+$/.test(prior)&&Number.isSafeInteger(Number(prior)+1)){el.value=String(Number(prior)+1).padStart(prior.length,'0');el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));prior=el.value}}return}
 if(t.dataset.wideCell){const cell=q('.vps-matrix-cell[aria-pressed=true]'),target=cell?.closest('td')?.[t.dataset.wideCell==='newer'?'previousElementSibling':'nextElementSibling']?.querySelector('button:not(:disabled)');if(target){target.click();target.scrollIntoView({block:'nearest',inline:'nearest'})}return}
 if(t.dataset.wideVerifyWindow){const k=t.dataset.wideVerifyWindow,card=t.closest('.sv2-verify-card');for(const b of qa('[data-wide-verify-window]',card))b.setAttribute('aria-pressed',String(b.dataset.wideVerifyWindow===k));for(const node of qa('[data-wide-verify-period]',card))node.hidden=node.dataset.wideVerifyPeriod!==k;return}
 if(t.dataset.wideParallel){parallelTab=t.dataset.wideParallel;reconcile();return}
 if(t.dataset.wideParallelMode){parallelMode=t.dataset.wideParallelMode;reconcile();return}
 if(t.dataset.wideCompare){compareMode=t.dataset.wideCompare;reconcile();return}
 if(t.dataset.wideTrend){trendMode=t.dataset.wideTrend;reconcile();return}
 if(t.dataset.wideEvidence){evidenceKind=t.dataset.wideEvidence;reconcile();return}
 if(t.dataset.wideSort){const k=t.dataset.wideSort,kind=t.dataset.wideKind,old=kind==='parallel'?parallelSort:kind==='trend'?trendSort:kind==='compare'?rankSort:kind==='evidence'?evidenceSort:planSort,s={key:k,dir:old?.key===k?-old.dir:k==='n'||k==='rank'||k==='grape'?1:-1};
  if(kind==='parallel')parallelSort=s;else if(kind==='trend')trendSort=s;else if(kind==='compare')rankSort=s;else if(kind==='evidence')evidenceSort=s;else planSort=s;const pre=q('.vps-pre-list');reconcile();return}
 if(t.dataset.wideDetail!=null){detail(t.dataset.wideKind,t.dataset.wideDetail);return}
 if(t.hasAttribute('data-wide-matrix')){matrixFull=!matrixFull;reconcile();return}
 if(t.dataset.wideGroup){const shop=String(app.state.activeStore||''),name=t.dataset.wideGroup;let set=collapsedGroups.get(shop);if(!set){set=new Set();collapsedGroups.set(shop,set)}if(q('[data-vps-matrix-search]')?.value.trim())return;if(set.has(name))set.delete(name);else set.add(name);reconcile();return}
 if(t.matches('[data-observed-action=judge-all]')){parallelTab='results';pendingJudgeNavigation=true;requestAnimationFrame(schedule);return}
 if(t.matches('[data-observed-action=parallel]')){parallelTab='input';lastParallelResult='';return}
 if(touch()&&t.matches('input,textarea')&&inputKind(t)){e.preventDefault();e.stopImmediatePropagation();openEditor(t)}
}
let repeatTimer=null,repeatInterval=null,repeatFired=false,pressedKey=null;
function clearPressed(){pressedKey?.removeAttribute('data-wide-pressed');pressedKey=null}
function pressKey(e){const b=e.target.closest?.('.wide-pad button:not(:disabled)');if(!b||!e.isPrimary)return;clearPressed();pressedKey=b;b.setAttribute('data-wide-pressed','')}
function stopRepeat(){clearTimeout(repeatTimer);clearInterval(repeatInterval);repeatTimer=repeatInterval=null}
function attach(candidate){if(!candidate?.shadowRoot)return false;app=candidate;root=app.shadowRoot;
 observer=new MutationObserver(records=>{if(records.some(r=>!r.target.closest?.('[data-wide-sheet]')))schedule()});observer.observe(root,{childList:true,subtree:true});
 root.addEventListener('pointerdown',e=>{pressKey(e);const el=e.target.closest?.('input,textarea');if(touch()&&el&&inputKind(el)){e.preventDefault();return}const b=e.target.closest?.('[data-key=back]');if(b&&b.closest('[data-wide-sheet]')){stopRepeat();repeatFired=false;repeatTimer=setTimeout(()=>{repeatFired=true;keyPress('back');repeatInterval=setInterval(()=>keyPress('back'),95)},400)}},true);
 root.addEventListener('pointerup',()=>{stopRepeat();clearPressed()},true);root.addEventListener('pointercancel',()=>{stopRepeat();clearPressed();repeatFired=false},true);root.addEventListener('pointerout',e=>{if(e.target.closest?.('[data-key=back]')&&!e.relatedTarget?.closest?.('[data-key=back]'))stopRepeat();if(pressedKey&&!pressedKey.contains(e.relatedTarget))clearPressed()},true);
 root.addEventListener('click',click,true);
 root.addEventListener('input',e=>{if(e.target.matches?.('[data-vps-matrix-search],[data-plan-lottery],[data-plan-queue]'))schedule()},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){stopRepeat();clearPressed()}});window.addEventListener('pagehide',()=>{stopRepeat();clearPressed()});window.addEventListener('blur',()=>{stopRepeat();clearPressed()});
 root.addEventListener('focusin',e=>{const el=e.target;if(touch()&&!el.readOnly&&e.isTrusted&&inputKind(el)&&el.matches('input,textarea')&&el.getAttribute('inputmode')==='none'&&el===document.activeElement?.shadowRoot?.activeElement){el.blur();}},true);
 root.addEventListener('keydown',e=>{if(editor&&e.key==='Tab'){const controls=qa('[data-wide-sheet] button:not(:disabled)'),i=controls.indexOf(root.activeElement);if(controls.length){e.preventDefault();controls[(i+(e.shiftKey?-1:1)+controls.length)%controls.length].focus({preventScroll:true})}return}
 if(!editor&&touch()&&e.target.matches?.('input,textarea')&&inputKind(e.target)&&['Enter',' '].includes(e.key)){e.preventDefault();openEditor(e.target);return}
 if(editor&&e.key!=='Escape'&&editor.kind==='number'&&(/^\d$/.test(e.key)||['Backspace','Enter','-','.'].includes(e.key))){e.preventDefault();keyPress(({Backspace:'back',Enter:'done','-':'sign'})[e.key]||e.key);return}
 if(e.key==='Escape'){if(editor){e.preventDefault();closeEditor()}else if(q('[data-wide-detail-sheet]'))q('[data-wide-detail-sheet]').remove();else if(matrixFull){matrixFull=false;reconcile()}}else if((e.key==='Enter'||e.key===' ')&&e.target.dataset.wideDetail!=null){e.preventDefault();detail(e.target.dataset.wideKind,e.target.dataset.wideDetail)}},true);
 schedule();return true;
}
function boot(){if(!attach(document.querySelector('jugest-app')))setTimeout(boot,60)}
if(typeof document!=='undefined')boot();
