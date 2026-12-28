import {createRelayStore} from './relay-store.mjs';

// iPhoneで調べた「店とデータ公開サービスの対応」を、管理者の端末どうしで共有するための置き場。
// 台データ、パスワード、Cookieは受け取らない。中身の読み書きは端末側で行い、ここは最新の1件を預かるだけ。
const MAX_BYTES=2*1024*1024,KEYS=new Set(['version','updated','services','stores']);
const fail=(status,code)=>Object.assign(new Error(code),{status,code});
const header=(req,name)=>String([req.headers?.[name]].flat()[0]??'');

async function readBody(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>MAX_BYTES)throw fail(413,'payload_too_large');chunks.push(chunk)}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw fail(400,'invalid_json')}
}
function checkSurvey(survey){
  const ok=survey&&typeof survey==='object'&&Object.keys(survey).every(key=>KEYS.has(key))&&survey.version===1&&/^\d{4}-\d\d-\d\d$/.test(survey.updated)
    &&Array.isArray(survey.services)&&survey.services.length<=500&&Array.isArray(survey.stores)&&survey.stores.length<=20000;
  if(!ok)throw fail(400,'invalid_survey');
  return survey;
}

export function createSourceSurveyHandler({dbPath,authenticate,origin}){
  const store=createRelayStore('source-survey-v1',{dbPath});
  return async function sourceSurveyHandler(req,res){
    const send=(status,body,extra={})=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra});res.end(JSON.stringify(body))};
    try{
      const principal=authenticate(req);
      if(!principal)throw fail(401,'authentication_required');
      if(principal.kind!=='admin')throw fail(403,'admin_required');
      if(req.method==='GET'){
        const saved=await store.getWithMetadata('latest');
        return send(200,{ok:true,revision:saved?.etag??'',survey:saved?.value??null});
      }
      if(req.method!=='POST')return send(405,{ok:false,code:'method_not_allowed'},{allow:'GET, POST'});
      if(header(req,'origin')!==origin||header(req,'x-jugest-access')!=='1'||!/^application\/json(?:\s*;|$)/i.test(header(req,'content-type')))throw fail(403,'origin_denied');
      const body=await readBody(req),survey=checkSurvey(body?.survey),base=String(body?.revision??'');
      // 別の端末が先に書いていたら断る。端末は読み直して混ぜてから、もう一度送る。
      const saved=await store.setJSON('latest',survey,base?{ifMatch:base}:{onlyIfNew:true});
      if(!saved.modified)throw fail(409,'survey_conflict');
      return send(200,{ok:true,revision:saved.etag});
    }catch(error){
      if(error?.status===412)return send(409,{ok:false,code:'survey_conflict'});
      return send(error?.status??500,{ok:false,code:error?.code&&error?.status?error.code:'internal_error'});
    }
  };
}
