import {openDatabase} from './db.mjs';
import {migrate} from './schema.mjs';
import {buildResourceStatus} from './resource-telemetry.mjs';
import {loadStoreDays} from './analysis/store-data.mjs';
import {runExistingLegacyStorePlan} from './analysis/runtime-adapter.mjs';
import {buildComparisonSummary} from './research/live-comparison.mjs';
import {enrichStoredStoreReadPayload,getActiveStoreModel} from './research/store-read-output.mjs';
import {JUDGE_MACHINE_KEYS,judgeJugglerExternal} from './judge/juggler-external-judge.mjs';
import {canAccessStoreMetadata,storeMetadata} from './store-access.mjs';
import {authenticateReceiver,authenticateAssistantRead,assistantReadKeyStatus,rotateAssistantReadKey,revokeAssistantReadKey} from './assistant-read-key.mjs';
import {observationStores,observationDetail} from './pia-observations.mjs';
import {canReadPiaRoute} from './access/handler.mjs';
import {readStoreTwins,storeTwins} from './store-twins.mjs';
import {createPicksReader,createPastPicksReader,createOwnerPicksReader,createOwnerPastPicksReader,preferOwner,isPicksDay,readPicksStatus,sendPicks} from './picks.mjs';
import {askReader} from './ask.mjs';

const ANALYSIS_VERSION='vps-runtime-v1';
const STORE_READ_VERSION='store-read-v1';
const JUDGE_VERSION='external-juggler-browser-parity-v1';
const JUDGE_MACHINE_KEY_SET=new Set(JUDGE_MACHINE_KEYS);
function sendJson(req,res,status,payload,extra={}){const body=Buffer.from(JSON.stringify(payload));res.writeHead(status,{'content-type':'application/json; charset=utf-8','content-length':String(body.length),'cache-control':'no-store','x-content-type-options':'nosniff',...extra});if(String(req.method||'GET').toUpperCase()==='HEAD')res.end();else res.end(body)}
function safeJson(text,fallback=null){try{return JSON.parse(text)}catch{return fallback}}
// An invited viewer reads the same stores and candidate lists as the administrator. Changing anything stays with the administrator.
function visibleInApp(metadata,reader){
  return metadata.source==='pia-public-ranking-top'||(reader&&metadata.source==='collector365-v1'&&metadata.visibility==='private'&&metadata.ownerStoreList===true);
}
function authorizedStore(db,storeId,channelId,piaOnly=false,admin=false){const row=db.prepare('SELECT id,name,source_metadata_json,created_at,updated_at FROM stores WHERE id=?').get(storeId);if(!row)return {status:404,store:null};const metadata=storeMetadata(row.source_metadata_json);if(piaOnly?!visibleInApp(metadata,admin):!canAccessStoreMetadata(metadata,channelId))return {status:403,store:null};return {status:200,store:{id:row.id,name:row.name,createdAt:row.created_at,updatedAt:row.updated_at}}}
function parseApiPath(pathname){let decoded;try{decoded=decodeURIComponent(pathname)}catch{return null}if(decoded.includes('\0')||decoded.includes('\\'))return null;return decoded.split('/').filter(Boolean)}
function isJudgeMachinesRoute(parts){return !!parts&&parts.length===4&&parts[0]==='api'&&parts[1]==='vps'&&parts[2]==='judge'&&parts[3]==='machines'}
function isAssistantKeyRoute(parts){return !!parts&&parts.length===3&&parts[0]==='api'&&parts[1]==='vps'&&parts[2]==='assistant-key'}
function assistantReadRouteAllowed(parts,method){
  if(!['GET','HEAD'].includes(method)||!parts||parts[0]!=='api'||parts[1]!=='vps')return false;
  if(parts.length===3&&parts[2]==='stores')return true;
  if(parts[2]!=='stores'||parts.length<5)return false;
  if(parts.length===5&&['days','legacy-plan'].includes(parts[4]))return true;
  if(parts.length===6&&parts[4]==='days')return true;
  return parts.length===6&&parts[4]==='research'&&['store-read','comparison'].includes(parts[5]);
}
async function readJsonBody(req,{maxBytes=262144}={}){
  let size=0;const chunks=[];
  for await(const chunk of req){const data=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=data.length;if(size>maxBytes){const error=new Error('body_too_large');error.code='body_too_large';throw error}chunks.push(data)}
  if(!chunks.length)return null;
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{const error=new Error('bad_json');error.code='bad_json';throw error}
}
function finiteNumber(value){const n=Number(value);return Number.isFinite(n)?n:null}
async function judgeInputRow(raw,index,rootDir){
  const tableNo=String(raw?.tableNo??'').trim().slice(0,80),base={ok:false,index,tableNo};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return {...base,code:'bad_machine_row'};
  const machine=String(raw.machine??'').trim();
  if(!JUDGE_MACHINE_KEY_SET.has(machine))return {...base,machine,code:'unsupported_machine'};
  const games=finiteNumber(raw.games);if(games==null||games<=0)return {...base,machine,code:'bad_games'};
  const bb=raw.bb==null?0:finiteNumber(raw.bb),rb=raw.rb==null?0:finiteNumber(raw.rb);
  if(bb==null||rb==null||!Number.isInteger(bb)||!Number.isInteger(rb)||bb<0||rb<0)return {...base,machine,code:'bad_bonus_count'};
  if(bb+rb>games)return {...base,machine,code:'bonus_exceeds_games'};
  const hasDiff=raw.diff!==null&&raw.diff!==undefined&&raw.diff!=='';
  const diff=hasDiff?finiteNumber(raw.diff):null;if(hasDiff&&diff==null)return {...base,machine,code:'bad_diff'};
  const judged=await judgeJugglerExternal({machine,games,bb,rb,diff},{rootDir});
  if(!judged)return {...base,machine,code:'judge_unavailable'};
  return {ok:true,index,tableNo,...judged};
}
function auditStoreRead(db,storeId,payload){
  if(!payload||payload.explanationVersion==='pre-audit-v1')return payload;
  try{
    const activeModel=getActiveStoreModel(db,{storeId});
    if(!activeModel||String(activeModel.fingerprint||'')!==String(payload.modelFingerprint||''))return payload;
    const {days}=loadStoreDays(db,storeId,{limit:400});
    return enrichStoredStoreReadPayload({payload,activeModel,days});
  }catch{return payload}
}

export function createAnalyticsHandler({rootDir,relayDbPath,canonicalDbPath,resourceStatusBuilder=buildResourceStatus,authenticatePia=()=>null,piaObservationDb=process.env.JUGEST_PIA_OBSERVATION_DB,readPicks=createPicksReader(),readPastPicks=createPastPicksReader(),readOwnerPicks=createOwnerPicksReader(),readOwnerPastPicks=createOwnerPastPicksReader()}={}){
  const adminPicks=preferOwner(readOwnerPicks,readPicks),adminPastPicks=preferOwner(readOwnerPastPicks,readPastPicks);
  if(typeof relayDbPath!=='string'||!relayDbPath.trim())throw new TypeError('relayDbPath is required');
  if(typeof canonicalDbPath!=='string'||!canonicalDbPath.trim())throw new TypeError('canonicalDbPath is required');
  if(typeof resourceStatusBuilder!=='function')throw new TypeError('resourceStatusBuilder must be a function');
  return async function analyticsHandler(req,res){
    const method=String(req.method||'GET').toUpperCase();
    const url=new URL(req.url||'/','http://127.0.0.1');const parts=parseApiPath(url.pathname);
    if(!parts||parts[0]!=='api'||parts[1]!=='vps'){sendJson(req,res,404,{ok:false,code:'not_found'});return}
    const assistantKeyRoute=isAssistantKeyRoute(parts);
    if(assistantKeyRoute){
      if(!['GET','POST','DELETE'].includes(method)){sendJson(req,res,405,{ok:false,code:'method_not_allowed'},{allow:'GET, POST, DELETE'});return}
      const owner=await authenticateReceiver(req,relayDbPath);if(!owner){sendJson(req,res,authenticatePia(req)?403:401,{ok:false,code:'unauthorized'});return}
      if(method==='GET'){sendJson(req,res,200,{ok:true,...await assistantReadKeyStatus(relayDbPath,owner.channelId)});return}
      if(method==='POST'){sendJson(req,res,200,{ok:true,...await rotateAssistantReadKey(relayDbPath,owner.channelId)});return}
      sendJson(req,res,200,{ok:true,...await revokeAssistantReadKey(relayDbPath,owner.channelId)});return;
    }
    const judgeRoute=isJudgeMachinesRoute(parts),askRoute=parts.length===3&&parts[2]==='ask';
    if(judgeRoute||askRoute){if(method!=='POST'){sendJson(req,res,405,{ok:false,code:'method_not_allowed'},{allow:'POST'});return}}
    else if(method!=='GET'&&method!=='HEAD'){sendJson(req,res,405,{ok:false,code:'method_not_allowed'},{allow:'GET, HEAD'});return}
    const auth=await authenticateReceiver(req,relayDbPath)||await authenticateAssistantRead(req,relayDbPath)||authenticatePia(req);
    if(!auth){sendJson(req,res,401,{ok:false,code:'unauthorized'});return}
    const piaOnly=auth.kind==='admin'||auth.kind==='pia-viewer';
    if(askRoute){
      // The administrator only. Nothing is written, and the same header as the other first-party posts is required.
      if(auth.kind!=='admin'){sendJson(req,res,403,{ok:false,code:'administrator_required'});return}
      if(req.headers['x-jugest-access']!=='1'){sendJson(req,res,403,{ok:false,code:'origin_denied'});return}
      let body;try{body=await readJsonBody(req,{maxBytes:60000})}catch(error){const tooLarge=error?.code==='body_too_large';sendJson(req,res,tooLarge?413:400,{ok:false,code:tooLarge?'body_too_large':'bad_json'});return}
      if(!body||typeof body!=='object'||Array.isArray(body)){sendJson(req,res,400,{ok:false,code:'bad_json'});return}
      const got=await askReader(body);
      if(!got){sendJson(req,res,503,{ok:false,code:'ask_unavailable'});return}
      sendJson(req,res,got.status===200?200:got.status===429?429:400,got.status===200?{ok:true,...got.answer}:{ok:false,code:got.status===429?'ask_limit':'ask_refused'});return;
    }
    if(parts.length===3&&parts[2]==='picks'){
      if(!piaOnly){sendJson(req,res,403,{ok:false,code:'reader_required'});return}
      await sendPicks(req,res,auth.kind==='admin'?adminPicks:readPicks);return;
    }
    if(parts.length===4&&parts[2]==='picks'&&parts[3]==='status'){
      if(!piaOnly){sendJson(req,res,403,{ok:false,code:'reader_required'});return}
      const status=await readPicksStatus();sendJson(req,res,status?200:503,status??{ok:false,code:'picks_unavailable'});return;
    }
    if(parts.length===4&&parts[2]==='picks'&&isPicksDay(parts[3])){
      if(!piaOnly){sendJson(req,res,403,{ok:false,code:'reader_required'});return}
      await sendPicks(req,res,()=>(auth.kind==='admin'?adminPastPicks:readPastPicks)(parts[3]),404);return;
    }
    if(piaOnly&&!canReadPiaRoute(parts,method)){sendJson(req,res,403,{ok:false,code:'pia_view_scope_denied'});return}
    if(auth.authType==='assistant-read'&&!assistantReadRouteAllowed(parts,method)){sendJson(req,res,403,{ok:false,code:'assistant_read_scope_denied'});return}
    if(judgeRoute){
      let body;try{body=await readJsonBody(req)}catch(error){const tooLarge=error?.code==='body_too_large';sendJson(req,res,tooLarge?413:400,{ok:false,code:tooLarge?'body_too_large':'bad_json'});return}
      if(!Array.isArray(body?.machines)){sendJson(req,res,400,{ok:false,code:'bad_machines'});return}
      if(body.machines.length>200){sendJson(req,res,413,{ok:false,code:'batch_too_large',maxMachines:200});return}
      if(!rootDir){sendJson(req,res,503,{ok:false,code:'judge_runtime_unavailable'});return}
      const machines=await Promise.all(body.machines.map((row,index)=>judgeInputRow(row,index,rootDir)));
      sendJson(req,res,200,{ok:true,judgeVersion:JUDGE_VERSION,machines});return;
    }
    if(parts.length===5&&parts[2]==='stores'&&parts[4]==='observations'){
      if(!piaOnly){sendJson(req,res,403,{ok:false,code:'pia_view_scope_denied'});return}
      const result=observationDetail(piaObservationDb,rootDir,parts[3],url.searchParams.get('machine'));
      sendJson(req,res,result?200:404,result?{ok:true,...result}:{ok:false,code:'observation_not_found'});return;
    }
    const db=openDatabase(canonicalDbPath);
    try{
      migrate(db);
      if(parts.length===4&&parts[2]==='system'&&parts[3]==='resources'){
        try{sendJson(req,res,200,{ok:true,resources:await resourceStatusBuilder(db)});}catch(error){sendJson(req,res,503,{ok:false,code:'resource_telemetry_unavailable',message:String(error?.message??error)});}return;
      }
      if(parts.length===3&&parts[2]==='stores'){
        const rows=db.prepare('SELECT id,name,source_metadata_json,created_at,updated_at FROM stores ORDER BY name,id').all();
        const twins=storeTwins(rows);
        const stores=rows.flatMap(row=>{if(twins.isEarlier(row.id))return [];const earlier=twins.earlier(row.id),metadata=storeMetadata(row.source_metadata_json);if(piaOnly?!visibleInApp(metadata,piaOnly):!canAccessStoreMetadata(metadata,auth.channelId))return [];const ids=[row.id,...earlier.map(e=>e.id)],latest=db.prepare(`SELECT MAX(business_date) AS latest,COUNT(DISTINCT business_date) AS days FROM store_days WHERE store_id IN (${ids.map(()=>'?').join(',')}) AND quality_status='valid'`).get(...ids);return [{id:row.id,name:earlier[0]?.name??row.name,latestDate:latest?.latest??null,dayCount:Number(latest?.days)||0,updatedAt:row.updated_at,source:String(metadata.source||''),visibility:metadata.visibility==='public'?'public':'private',...(!piaOnly&&metadata.ownerStoreList===true&&metadata.visibility==='private'?{ownerStoreList:true}:{})}]});
        if(piaOnly){for(const o of observationStores(piaObservationDb,rootDir)){const existing=stores.find(s=>s.id===o.id);if(existing){existing.observationAvailable=true;existing.observation=o;}else stores.push({id:o.id,name:o.name,latestDate:null,dayCount:0,updatedAt:null,source:'pia-public-ranking-top',visibility:'public',observationOnly:true,observationAvailable:true,observation:o})}}
        sendJson(req,res,200,{ok:true,stores});return;
      }
      if(parts[2]!=='stores'||parts.length<4){sendJson(req,res,404,{ok:false,code:'not_found'});return}
      // Only the day history joins the two IDs of one store. Stored analysis stays under the ID it was made for.
      const twins=parts[4]==='days'?readStoreTwins(db):null,storeId=twins?twins.mainId(parts[3]):parts[3];
      const dayIds=twins?[storeId,...twins.earlier(storeId).map(e=>e.id)]:[storeId],marks=dayIds.map(()=>'?').join(',');
      if(piaOnly&&parts.length===5&&parts[4]==='days'&&!db.prepare('SELECT 1 FROM stores WHERE id=?').get(storeId)){
        const o=observationStores(piaObservationDb,rootDir).find(x=>x.id===storeId);
        if(o){sendJson(req,res,200,{ok:true,store:{id:o.id,name:o.name},days:[],observationOnly:true});return}
      }
      const access=authorizedStore(db,storeId,auth.channelId,piaOnly,piaOnly);if(!access.store){sendJson(req,res,access.status,{ok:false,code:access.status===403?'forbidden':'store_not_found'});return}
      if(parts.length===5&&parts[4]==='days'){
        const limit=Math.min(366,Math.max(1,Math.trunc(Number(url.searchParams.get('limit'))||60)));
        const all=db.prepare(`SELECT d.store_id,d.business_date,d.parser_version,d.quality_status,COUNT(m.machine_key) AS machine_count FROM store_days d LEFT JOIN machine_day_data m ON m.store_id=d.store_id AND m.business_date=d.business_date WHERE d.store_id IN (${marks}) AND d.quality_status='valid' GROUP BY d.store_id,d.business_date ORDER BY d.business_date DESC LIMIT ?`).all(...dayIds,limit*dayIds.length);
        const best=new Map();for(const row of all){const seen=best.get(row.business_date);if(!seen||row.machine_count>seen.machine_count||(row.machine_count===seen.machine_count&&row.store_id===storeId))best.set(row.business_date,row)}
        const rows=[...best.values()].slice(0,limit).reverse();
        sendJson(req,res,200,{ok:true,store:access.store,days:rows.map(row=>({date:row.business_date,parserVersion:row.parser_version||'',qualityStatus:row.quality_status,machineCount:Number(row.machine_count)||0}))});return;
      }
      if(parts.length===5&&parts[4]==='legacy-plan'){
        const date=String(url.searchParams.get('date')||'').trim();
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){sendJson(req,res,400,{ok:false,code:'bad_date'});return}
        if(!rootDir){sendJson(req,res,503,{ok:false,code:'legacy_runtime_unavailable'});return}
        const {days}=loadStoreDays(db,storeId,{limit:400});
        const lottery=Math.max(0,Math.trunc(Number(url.searchParams.get('lottery'))||0)),queue=Math.max(0,Math.trunc(Number(url.searchParams.get('queue'))||0));
        try{
          const plan=await runExistingLegacyStorePlan({rootDir,shop:access.store.name,sourceStoreId:storeId,days,targetDate:date,options:{lottery,queue}});
          sendJson(req,res,200,{ok:true,store:access.store,plan});
        }catch(error){
          sendJson(req,res,500,{ok:false,code:'legacy_plan_failed',message:String(error?.message||error)});
        }
        return;
      }
      if(parts.length===6&&parts[4]==='days'){
        const date=parts[5];if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){sendJson(req,res,400,{ok:false,code:'bad_date'});return}
        const day=db.prepare(`SELECT store_id,business_date,parser_version,quality_status FROM store_days d WHERE store_id IN (${marks}) AND business_date=? AND quality_status='valid' ORDER BY (SELECT COUNT(*) FROM machine_day_data m WHERE m.store_id=d.store_id AND m.business_date=d.business_date) DESC,store_id=? DESC LIMIT 1`).get(...dayIds,date,storeId);if(!day){sendJson(req,res,404,{ok:false,code:'day_not_found'});return}
        const machines=db.prepare('SELECT payload_json FROM machine_day_data WHERE store_id=? AND business_date=? ORDER BY machine_key').all(day.store_id,date).map(row=>safeJson(row.payload_json,null)).filter(Boolean);sendJson(req,res,200,{ok:true,store:access.store,day:{date:day.business_date,parserVersion:day.parser_version||'',qualityStatus:day.quality_status,machines}});return;
      }
      if(parts.length===6&&parts[4]==='analysis'&&parts[5]==='default'){
        const row=db.prepare(`SELECT business_date,payload_json,payload_hash,updated_at FROM client_snapshots WHERE store_id=? AND snapshot_type='store-analysis-default' AND version=?`).get(storeId,ANALYSIS_VERSION);sendJson(req,res,200,{ok:true,store:access.store,analysis:row?safeJson(row.payload_json,null):null,businessDate:row?.business_date??null,payloadHash:row?.payload_hash??null,updatedAt:row?.updated_at??null});return;
      }
      if(parts.length===6&&parts[4]==='analysis'&&parts[5]==='history'){
        const rows=db.prepare(`SELECT target_date,component,version,input_hash,output_hash,created_at FROM analysis_receipts WHERE store_id=? ORDER BY id DESC LIMIT 100`).all(storeId);sendJson(req,res,200,{ok:true,store:access.store,history:rows.map(row=>({targetDate:row.target_date,component:row.component,version:row.version,inputHash:row.input_hash,outputHash:row.output_hash,createdAt:row.created_at}))});return;
      }
      if(parts.length===6&&parts[4]==='research'&&parts[5]==='store-read'){
        const row=db.prepare(`SELECT business_date,payload_json,payload_hash,updated_at FROM client_snapshots WHERE store_id=? AND snapshot_type='store-read-active' AND version=?`).get(storeId,STORE_READ_VERSION);
        const stored=row?safeJson(row.payload_json,null):null,storeRead=auditStoreRead(db,storeId,stored),auditEnriched=Boolean(storeRead&&storeRead!==stored);
        sendJson(req,res,200,{ok:true,store:access.store,storeRead,businessDate:row?.business_date??null,payloadHash:row?.payload_hash??null,updatedAt:row?.updated_at??null,auditEnriched});return;
      }
      if(parts.length===6&&parts[4]==='research'&&parts[5]==='comparison'){
        const limit=Math.min(366,Math.max(1,Math.trunc(Number(url.searchParams.get('limit'))||90)));
        const comparison=buildComparisonSummary(db,{storeId,limit});
        sendJson(req,res,200,{ok:true,store:access.store,limit,comparison});return;
      }
      if(parts.length===5&&parts[4]==='status'){
        const row=db.prepare(`SELECT business_date,payload_json,payload_hash,updated_at FROM client_snapshots WHERE store_id=? AND snapshot_type='store-latest-status' AND version=?`).get(storeId,ANALYSIS_VERSION);
        const refresh=db.prepare(`SELECT generation,completed_generation,active_job_id,updated_at FROM analysis_refresh_state WHERE store_id=? AND analysis_version=?`).get(storeId,ANALYSIS_VERSION);
        const status=row?safeJson(row.payload_json,null):{status:refresh&&refresh.generation>refresh.completed_generation?'pending':'unavailable',generation:refresh?.generation??0,completedGeneration:refresh?.completed_generation??0};sendJson(req,res,200,{ok:true,store:access.store,status,businessDate:row?.business_date??null,payloadHash:row?.payload_hash??null,updatedAt:row?.updated_at??refresh?.updated_at??null});return;
      }
      sendJson(req,res,404,{ok:false,code:'not_found'});
    }finally{db.close()}
  };
}
export const __test={ANALYSIS_VERSION,STORE_READ_VERSION,JUDGE_VERSION,auditStoreRead,isJudgeMachinesRoute,isAssistantKeyRoute,assistantReadRouteAllowed,judgeInputRow};
