const BRIDGE_ANCHOR=' getCollectorKey:()=>v510GetCollectorKey(),';
const BRIDGE_START='window.JUGEST_CORE_BRIDGE=window.JUGESTCoreV510.createBridge({';
const BACKFILL_BRIDGE=' getVpsBackfillDays:()=>JSON.parse(JSON.stringify(externalDays)),';
const JUDGED_STORE_DAY_BRIDGE=' getVpsJudgedStoreDay:(name,date)=>{if(vpsUsesOwnerImportedDay(name,date))return vpsMergedStoreDay(name,date);let days=v510StoreDays(name),day=days.find(d=>d.date===date)||days[0]||null;if(day)ensureExternalJudgedSync([day],name);if(days.length)return v510StoreDay(name,date);return vpsMergedStoreDay(name,date)},';
const STORE_RESET_BRIDGE=' resetStoreAcquiredData:(name)=>vpsResetStoreAcquiredData(name),';
const COLLECTOR_CREDENTIALS_BRIDGE=' getCollectorConnectionInfo:(includeSecret=false)=>({channelId:String(relayReceiver?.channelId||""),receiverToken:includeSecret?String(relayReceiver?.receiverToken||""):""}),';
const MODULE_TAG='<script type="module" src="./vps-ui-enhancements.mjs"></script>';
const HISTORICAL_UI_MODULE_TAG='<script type="module" src="./vps-ui-historical-comparison.mjs"></script>';
const STORE_RESET_MODULE_TAG='<script type="module" src="./vps-store-reset.mjs"></script>';
const RESOURCE_UI_MODULE_TAG='<script type="module" src="./vps-resource-ui.mjs"></script>';
const AUDIT_STORE_UI_MODULE_TAG='<script type="module" src="./vps-ui-audit-store.mjs"></script>';
const STORE_V2_UI_MODULE_TAG='<script type="module" src="./vps-ui-store-v2.mjs"></script>';
const COLLECTOR_CREDENTIALS_MODULE_TAG='<script type="module" src="./vps-ui-collector-credentials.mjs?v=collector-chatgpt-2"></script>';
const RELEASE_VERSION_MODULE_TAG='<script type="module" src="./vps-release-version.mjs?v=602-historical-audit-1"></script>';
const REMOTE_STORES_MODULE_TAG='<script type="module" src="./vps-ui-remote-stores.mjs"></script>';
const PIA_ACCESS_MODULE_TAG='<script type="module" src="./vps-ui-pia-access.mjs"></script>';
const PACHINKO_UI_MODULE_TAG='<script type="module" src="./vps-ui-pachinko.mjs"></script>';
function patchStorageProtection(source){
  if(source.includes('function vpsAssertStoredStateReadable()'))return source;
  const anchor='function restoreSavedState(){';
  if(!source.includes(anchor)){if(source.includes('function autoSaveState(){'))throw new Error('JUGEST storage restore anchor not found');return source}
  const helper=`let vpsStorageReadError="",vpsExternalReadError="";
function vpsAssertStoredStateReadable(){
 if(vpsStorageReadError)throw new Error(vpsStorageReadError);
 try{
  for(const key of [STORAGE_KEY,"hanaJudgeStateV3","jugglerDeviceSync:v1"]){
   let raw=localStorage.getItem(key);if(raw===null)continue;
   let value=JSON.parse(raw);if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("保存形式が不正");
   if(key===STORAGE_KEY){
    for(const field of ["shops","sessions","tags","modelForecasts","v4LayoutOverrides","v4MoveHistory"])if(field in value&&(!Array.isArray(value[field])||value[field].some(row=>!row||typeof row!=="object"||Array.isArray(row))))throw new Error("保存済み一覧が不正");
    for(const field of ["shops","tags"])if(value[field]?.some(row=>!String(row.name??"").trim()))throw new Error("保存済み店舗・タグの識別情報が不正");
    if(value.modelForecasts?.some(row=>!row.shop||!row.targetDate))throw new Error("保存済み予測の識別情報が不正");
    if(value.v4LayoutOverrides?.some(row=>!row.shopName||!row.tableNo||!M[row.machine]))throw new Error("保存済み台配置の識別情報が不正");
    for(const field of ["data","liveSessions","rev","v4HybridProfiles"])if(field in value&&(!value[field]||typeof value[field]!=="object"||Array.isArray(value[field])))throw new Error("保存済み入力の形式が不正");
    for(const machine of MACHINE_KEYS){
     if(!value.data||!(machine in value.data))continue;
     const row=value.data[machine];if(!row||typeof row!=="object"||Array.isArray(row))throw new Error("保存済み台入力の形式が不正");
     for(const field of ["v","on"])if(field in row&&(!row[field]||typeof row[field]!=="object"||Array.isArray(row[field])))throw new Error("保存済み台根拠の形式が不正");
     if("G" in row&&!["number","string"].includes(typeof row.G))throw new Error("保存済みゲーム数の形式が不正");
    }
    if("cmpData" in value&&!(Array.isArray(value.cmpData)&&value.cmpData.length===0)&&(!value.cmpData||typeof value.cmpData!=="object"||Array.isArray(value.cmpData)||Object.values(value.cmpData).some(rows=>!Array.isArray(rows))))throw new Error("保存済み比較一覧が不正");
   }
   if(key==="jugglerDeviceSync:v1"){
    if("sectionMeta" in value&&(!value.sectionMeta||typeof value.sectionMeta!=="object"||Array.isArray(value.sectionMeta)))throw new Error("同期の保存形式が不正");
    if("link" in value&&value.link!==null&&(!value.link||typeof value.link!=="object"||Array.isArray(value.link)))throw new Error("同期の接続形式が不正");
   }
  }
 }catch(e){vpsStorageReadError="端末の保存データを読み出せなかったよ。自動保存と同期を止めたので、バックアップから復元して再読み込みしてね";throw new Error(vpsStorageReadError)}
}
`;
  source=source.replace(anchor,`${helper}${anchor}\n try{vpsAssertStoredStateReadable()}catch(e){return false}`);
  const changes=[
    ['function autoSaveState(){','function autoSaveState(){\n try{vpsAssertStoredStateReadable()}catch(e){return false}'],
    ['async function v510RunDeviceSync(onProgress){','async function v510RunDeviceSync(onProgress){\n vpsAssertStoredStateReadable();if(vpsExternalReadError)throw new Error(vpsExternalReadError);'],
    ['function v510HanaWriteState(){','function v510HanaWriteState(){\n try{vpsAssertStoredStateReadable()}catch(e){return false}'],
    ['  let saved=await externalDbGet();','  let saved=await externalDbGet();\n  if(saved!==null&&!Array.isArray(saved))throw new Error("保存済み店舗データの形式が不正");'],
    [' }catch(e){console.error("external storage init",e)}',' }catch(e){vpsExternalReadError="店舗データを読み出せなかったよ。同期を止めたので、バックアップを確認してね";console.error("external storage init",e)}'],
    [' if(!autoSaveState())throw new Error("現在の入力を保存できないので、復元を開始できません");',' if(!vpsStorageReadError&&!autoSaveState())throw new Error("現在の入力を保存できないので、復元を開始できません");']
  ];
  for(const [from,to] of changes){if(!source.includes(from))throw new Error(`JUGEST storage safety anchor not found: ${from}`);source=source.replace(from,to)}
  return source;
}
const REMOTE_STORE_HELPER=`function vpsRemoteStoreCache(){return globalThis.JUGEST_VPS_REMOTE_STORES||null}
function vpsHasLocalStoreData(name){return v510StoreDates(name,1).length>0}
function vpsOwnerImportedDates(name,limit=120){let cache=vpsRemoteStoreCache();return cache?.getStores?.().some(row=>row.name===name&&row.ownerStoreList===true&&row.visibility==="private")?(cache.getDates?.(name,limit)||[]):[]}
function vpsUsesOwnerImportedDay(name,date=""){let remote=vpsOwnerImportedDates(name),target=String(date||vpsMergedStoreDates(name,1)[0]||"");return remote.includes(target)&&!v510StoreDates(name,366).includes(target)}
function vpsMergedStoreRows(){
 let local=v510KnownStoreRows().map(x=>({...x})),remote=vpsRemoteStoreCache()?.getStores?.()||[],rows=new Map(local.map(x=>[x.name,x]));
 for(const row of remote){if(!row?.name)continue;let current=rows.get(row.name);if(!current||!vpsHasLocalStoreData(row.name))rows.set(row.name,{...current,...row})}
 return [...rows.values()].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"ja"))
}
function vpsMergedStoreDates(name,limit=120){let local=v510StoreDates(name,limit),owned=vpsOwnerImportedDates(name,limit);return owned.length?[...new Set([...local,...owned])].sort((a,b)=>b.localeCompare(a)).slice(0,limit):local.length?local:(vpsRemoteStoreCache()?.getDates?.(name,limit)||[])}
function vpsMergedStoreDay(name,date=""){let localDates=v510StoreDates(name,1);return localDates.length&&!vpsUsesOwnerImportedDay(name,date)?v510StoreDay(name,date):(vpsRemoteStoreCache()?.getDay?.(name,date)||{shop:name,date:String(date||""),rows:[]})}
function vpsMergedStoreOverview(name){
 let local=v510StoreOverview(name),remote=vpsRemoteStoreCache()?.getOverview?.(name),owned=vpsOwnerImportedDates(name);
 if(!vpsHasLocalStoreData(name))return remote||local;
 if(!owned.length||!remote||!local)return local;
 let overlap=new Set(v510StoreDates(name,366)),extra=owned.filter(date=>!overlap.has(date)).length;
 return {...(vpsUsesOwnerImportedDay(name)?remote:local),storedDays:(Number(local.storedDays)||0)+extra};
}
function vpsSetActiveStore(name,opts={}){
 if(v510SetActiveStore(name,opts))return true;
 name=String(name||"").trim();if(!name||!(vpsRemoteStoreCache()?.getStores?.()||[]).some(x=>x?.name===name))return false;
 let sh=ensureShopInMaster(name,{save:false});
 v510ActiveStore=name;bruteShopFilter=name;trendShopFilter=name;jdataShopFilter=name;v4PlanShop=name;v4ReplayShop=name;modelPerfShopFilter=name;
 try{v4Context.isNew=false;v4Context.shopId=String(sh?.id||"");v4Context.shopName=name;v4Context.layoutEdit=false}catch(_e){}
 queueAutoSave();if(!opts?.silent)v510NotifyUI();return true
}
try{globalThis.addEventListener?.("jugest:vps-remote-updated",()=>v510NotifyUI())}catch(_e){}`;

const STORE_RESET_HELPER=`async function vpsResetStoreAcquiredData(name){
 name=String(name||"").trim();if(!name)throw new Error("店舗名がありません");
 if(!storeAnalysisHistoryReady)await storeAnalysisLoadIndex();
 let oldDays=externalDays,oldForecasts=modelForecasts,oldHistory=storeAnalysisHistoryIndex;
 let nextDays=(externalDays||[]).filter(d=>d?.shop!==name),
     nextForecasts=(modelForecasts||[]).filter(f=>f?.shop!==name),
     resetIds=(storeAnalysisHistoryIndex||[]).filter(x=>x?.shop===name).map(x=>x.id),
     nextHistory=(storeAnalysisHistoryIndex||[]).filter(x=>x?.shop!==name),
     result={shop:name,deletedDays:(externalDays||[]).length-nextDays.length,deletedForecasts:(modelForecasts||[]).length-nextForecasts.length,deletedAnalysis:resetIds.length};
 externalDays=nextDays;modelForecasts=nextForecasts;storeAnalysisHistoryIndex=nextHistory;externalPreview=null;bruteResults=null;
 try{
  await externalDbSet(externalDays);
  await storeAnalysisSaveIndex();
  if(!autoSaveState())throw new Error("通常設定の保存に失敗したよ");
 }catch(e){
  externalDays=oldDays;modelForecasts=oldForecasts;storeAnalysisHistoryIndex=oldHistory;
  try{await externalDbSet(externalDays);await storeAnalysisSaveIndex();autoSaveState()}catch(_e){}
  throw e
 }
 for(const id of resetIds)try{await storeAnalysisDbDelete(STORE_ANALYSIS_PAYLOAD_PREFIX+id)}catch(e){console.warn("store reset snapshot cleanup",e)}
 if(resetIds.includes(storeAnalysisHistoryOpenId))storeAnalysisHistoryOpenId="";
 try{EXTERNAL_FLAT_CACHE=new WeakMap;externalJudgeEpoch++}catch(_e){}
 v510NotifyUI();return result
}`;

export function patchJugestIndexSource(input){
  let source=String(input??'');
  source=patchStorageProtection(source);
  if(!source.includes('async function vpsResetStoreAcquiredData(name)')){
    if(!source.includes(BRIDGE_START))throw new Error('JUGEST bridge anchor (start) not found');
    source=source.replace(BRIDGE_START,`${STORE_RESET_HELPER}\n\n${BRIDGE_START}`);
  }
  if(!source.includes('function vpsMergedStoreRows()')){
    if(!source.includes(BRIDGE_START))throw new Error('JUGEST remote-store bridge anchor not found');
    source=source.replace(BRIDGE_START,`${REMOTE_STORE_HELPER}\n\n${BRIDGE_START}`);
  }
  const remoteBridgeReplacements=[
    [' getStores:()=>v510KnownStoreRows().map(x=>({...x})),',' getStores:()=>vpsMergedStoreRows(),'],
    [' getStoreOverview:(name)=>v510StoreOverview(name||v510GetActiveStore()),',' getStoreOverview:(name)=>vpsMergedStoreOverview(name||v510GetActiveStore()),'],
    [' getStoreDates:(name,limit)=>v510StoreDates(name||v510GetActiveStore(),limit),',' getStoreDates:(name,limit)=>vpsMergedStoreDates(name||v510GetActiveStore(),limit),'],
    [' getStoreDay:(name,date)=>v510StoreDay(name||v510GetActiveStore(),date||""),',' getStoreDay:(name,date)=>vpsMergedStoreDay(name||v510GetActiveStore(),date||""),'],
    [' setActiveStore:(name,opts)=>v510SetActiveStore(name,opts||{}),',' setActiveStore:(name,opts)=>vpsSetActiveStore(name,opts||{}),']
  ];
  for(const [from,to] of remoteBridgeReplacements){if(source.includes(to))continue;if(source.includes(from))source=source.replace(from,to)}
  if(source.includes('function v510RecordBase(snap,entryType){')&&!source.includes('function v510ResolveRecordShop(cx)')){
    const start='function v510RecordBase(snap,entryType){',end='function v510HanaQ6(';
    const a=source.indexOf(start),b=source.indexOf(end,a);if(a<0||b<a)throw new Error('JUGEST record-base anchor not found');
    const fixed=`function v510ResolveRecordShop(cx){
 let sh=v4ShopById(cx?.shopId||"");if(sh)return sh;
 let name=shopMasterName(cx?.shopName||v510ActiveStore);if(!name)return null;
 return ensureShopInMaster(name,{save:true})
}
function v510RecordBase(snap,entryType){
 let cx=v4ResolvedContext(),sh=v510ResolveRecordShop(cx),shopId=sh?String(sh.id||""):"";
 if(sh){cx.shopId=shopId;cx.shopName=sh.name;cx.isNew=false}
 return{...snap,machineName:analysisMachineName(snap.machine),id:null,date:cx.date||localDateString(),tableNo:cx.tableNo||"",shopId,actualDiff:"",cashDiff:"",savedCoinDelta:"",financeVersion:2,loanCoinsPer1000:"",exchangeCoinsPer1000:"",savedInvestCoins:"",cashInvestYen:"",collectedCoins:"",exchangedYen:"",exchangeUsedCoinsOverride:"",memo:"",entryType,tagIds:[],v4Context:clone(cx)}
}
`;
    source=source.slice(0,a)+fixed+source.slice(b);
  }
  if(source.includes('function v510GetRecordOptions(){')&&!source.includes('for(const row of v510KnownStoreRows())ensureShopInMaster(row.name,{save:false})')){
    const start='function v510GetRecordOptions(){',end='function v510AddRecordTag(';
    const a=source.indexOf(start),b=source.indexOf(end,a);if(a<0||b<a)throw new Error('JUGEST record-options anchor not found');
    const fixed=`function v510GetRecordOptions(){
 let before=(shops||[]).length;for(const row of v510KnownStoreRows())ensureShopInMaster(row.name,{save:false});if((shops||[]).length!==before)queueAutoSave();
 return{shops:(shops||[]).map(s=>({id:String(s.id),name:s.name,loanCoinsPer1000:s.loanCoinsPer1000??null,exchangeCoinsPer1000:s.exchangeCoinsPer1000??null})),tags:knownTags().map(t=>({id:String(t.id),name:t.name,active:t.active!==false}))}
}
`;
    source=source.slice(0,a)+fixed+source.slice(b);
  }
  if(!source.includes(BACKFILL_BRIDGE)||!source.includes(JUDGED_STORE_DAY_BRIDGE)||!source.includes(STORE_RESET_BRIDGE)||!source.includes(COLLECTOR_CREDENTIALS_BRIDGE)){
    if(!source.includes(BRIDGE_ANCHOR))throw new Error('JUGEST bridge anchor not found');
    const additions=[BACKFILL_BRIDGE,JUDGED_STORE_DAY_BRIDGE,STORE_RESET_BRIDGE,COLLECTOR_CREDENTIALS_BRIDGE].filter(token=>!source.includes(token)).join('\n');
    source=source.replace(BRIDGE_ANCHOR,`${BRIDGE_ANCHOR}\n${additions}`);
  }
  for(const tag of [MODULE_TAG,HISTORICAL_UI_MODULE_TAG,STORE_RESET_MODULE_TAG,RESOURCE_UI_MODULE_TAG,AUDIT_STORE_UI_MODULE_TAG,STORE_V2_UI_MODULE_TAG,COLLECTOR_CREDENTIALS_MODULE_TAG,REMOTE_STORES_MODULE_TAG,PIA_ACCESS_MODULE_TAG,PACHINKO_UI_MODULE_TAG,RELEASE_VERSION_MODULE_TAG]){
    if(source.includes(tag))continue;
    if(!/<\/body>/i.test(source))throw new Error('JUGEST body anchor not found');
    source=source.replace(/<\/body>/i,`${tag}\n</body>`);
  }
  return source;
}

export const __test={BRIDGE_ANCHOR,BRIDGE_START,BACKFILL_BRIDGE,JUDGED_STORE_DAY_BRIDGE,STORE_RESET_BRIDGE,COLLECTOR_CREDENTIALS_BRIDGE,MODULE_TAG,HISTORICAL_UI_MODULE_TAG,STORE_RESET_MODULE_TAG,RESOURCE_UI_MODULE_TAG,AUDIT_STORE_UI_MODULE_TAG,STORE_V2_UI_MODULE_TAG,COLLECTOR_CREDENTIALS_MODULE_TAG,REMOTE_STORES_MODULE_TAG,PIA_ACCESS_MODULE_TAG,PACHINKO_UI_MODULE_TAG,RELEASE_VERSION_MODULE_TAG,REMOTE_STORE_HELPER,STORE_RESET_HELPER};
