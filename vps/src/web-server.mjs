import http from 'node:http';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {readFile,realpath,stat} from 'node:fs/promises';
import {getGeneratedIcon} from './icon-assets.mjs';
import {createVpsRelayHandler} from './relay-handler.mjs';
import {createAnalyticsHandler} from './analytics-handler.mjs';
import {createDeviceBackfillHandler} from './device-backfill-handler.mjs';
import {createMcpHandler,judgeMachinesPublic} from './mcp-handler.mjs';
import {createOAuthHandler} from './oauth-handler.mjs';
import {createVpsSyncHandler} from './sync-handler.mjs';
import {createSourceSurveyHandler} from './source-survey-handler.mjs';
import {patchJugestIndexSource} from './ui-source-patch.mjs';
import {createAccessHandler} from './access/handler.mjs';
import {readAccessConfig,assertPrivateAccessPath} from './access/config.mjs';
import {renderAccessPage} from './access/pages.mjs';
import {assertPiaSharingOwnership} from './store-access.mjs';
import {createPachinkoHandler} from './pachinko/handler.mjs';

const BLOCKED_TOP_LEVEL=new Set(['AGENTS.md','README.md','build.mjs','build-analysis-jitter-fix.mjs','build-store-analysis-view.mjs','api','scripts','payload','.git','.github','vps','docs','tests','research','probes','data','static','raw','backup','backups']);
const BLOCKED_DATA_EXTENSION=/\.(?:json|jsonl|ndjson|csv|sqlite(?:-wal|-shm)?|sqlite3|db|bak|backup|gz|zip)$/i;
const MIME_TYPES=new Map([
  ['.html','text/html; charset=utf-8'],
  ['.css','text/css; charset=utf-8'],
  ['.js','text/javascript; charset=utf-8'],
  ['.mjs','text/javascript; charset=utf-8'],
  ['.json','application/json; charset=utf-8'],
  ['.webmanifest','application/manifest+json'],
  ['.svg','image/svg+xml'],
  ['.png','image/png'],
  ['.jpg','image/jpeg'],
  ['.jpeg','image/jpeg'],
  ['.webp','image/webp'],
  ['.ico','image/x-icon'],
  ['.txt','text/plain; charset=utf-8'],
  ['.woff','font/woff'],
  ['.woff2','font/woff2']
]);

function send(res,status,body='',headers={}){
  const data=Buffer.isBuffer(body)?body:Buffer.from(body);
  res.writeHead(status,{'content-length':String(data.length),...headers});
  if(res.req?.method==='HEAD')res.end();
  else res.end(data);
}

function requestPath(rawUrl){
  let pathname;
  try{
    pathname=new URL(rawUrl||'/','http://127.0.0.1').pathname;
    pathname=decodeURIComponent(pathname);
  }catch{
    return null;
  }
  if(pathname.includes('\0')||pathname.includes('\\'))return null;
  const segments=pathname.split('/').filter(Boolean);
  if(segments.some(segment=>segment==='.'||segment==='..'||segment.startsWith('.')))return null;
  if(segments.length&&BLOCKED_TOP_LEVEL.has(segments[0]))return null;
  if(segments.some(segment=>BLOCKED_DATA_EXTENSION.test(segment)))return null;
  return segments;
}

async function resolveStaticFile(rootDir,segments){
  const root=await realpath(rootDir);
  const requested=segments.length?path.join(root,...segments):path.join(root,'index.html');
  let info;
  try{info=await stat(requested)}catch{return null}
  let target=requested;
  if(info.isDirectory()){
    target=path.join(requested,'index.html');
    try{info=await stat(target)}catch{return null}
  }
  if(!info.isFile())return null;
  let resolved;
  try{resolved=await realpath(target)}catch{return null}
  const prefix=root.endsWith(path.sep)?root:`${root}${path.sep}`;
  if(resolved!==root&&!resolved.startsWith(prefix))return null;
  const resolvedSegments=path.relative(root,resolved).split(path.sep);
  if(BLOCKED_TOP_LEVEL.has(resolvedSegments[0])||resolvedSegments.some(segment=>segment.startsWith('.')||BLOCKED_DATA_EXTENSION.test(segment)))return null;
  return {path:resolved,size:info.size,mtime:info.mtime};
}

export function createWebHandler({rootDir,relayDbPath=null,canonicalDbPath=null,rawRoot=null,pachinkoDbPath=null,enterCollectorBarrier=async()=>({ok:true,noCoordinator:true}),syncCutoverEnabled=false,accessConfig=readAccessConfig()}={}){
  if(typeof rootDir!=='string'||!rootDir.trim())throw new TypeError('rootDir is required');
  if(typeof enterCollectorBarrier!=='function')throw new TypeError('enterCollectorBarrier must be a function');
  const absoluteRoot=path.resolve(rootDir);
  const access=createAccessHandler({config:accessConfig});
  assertPrivateAccessPath(access.config,absoluteRoot,[relayDbPath,canonicalDbPath,pachinkoDbPath]);
  if(access.config)assertPiaSharingOwnership();
  const relayHandler=typeof relayDbPath==='string'&&relayDbPath.trim()?createVpsRelayHandler({dbPath:relayDbPath,canonicalDbPath,rawRoot,enterCollectorBarrier}):null;
  const analyticsHandler=typeof relayDbPath==='string'&&relayDbPath.trim()&&typeof canonicalDbPath==='string'&&canonicalDbPath.trim()
    ?createAnalyticsHandler({rootDir:absoluteRoot,relayDbPath,canonicalDbPath,authenticatePia:access.authenticate})
    :null;
  const mcpHandler=typeof relayDbPath==='string'&&relayDbPath.trim()&&typeof canonicalDbPath==='string'&&canonicalDbPath.trim()
    ?createMcpHandler({rootDir:absoluteRoot,relayDbPath,canonicalDbPath})
    :null;
  const syncHandler=typeof relayDbPath==='string'&&relayDbPath.trim()?createVpsSyncHandler({dbPath:relayDbPath}):null;
  const oauthHandler=typeof relayDbPath==='string'&&relayDbPath.trim()?createOAuthHandler({relayDbPath}):null;
  const backfillHandler=typeof relayDbPath==='string'&&relayDbPath.trim()&&typeof canonicalDbPath==='string'&&canonicalDbPath.trim()&&typeof rawRoot==='string'&&rawRoot.trim()
    ?createDeviceBackfillHandler({relayDbPath,canonicalDbPath,rawRoot})
    :null;
  const pachinkoHandler=typeof pachinkoDbPath==='string'&&pachinkoDbPath.trim()
    ?createPachinkoHandler({dbPath:pachinkoDbPath,relayDbPath,authenticatePia:access.authenticate})
    :null;
  const surveyHandler=access.config&&typeof relayDbPath==='string'&&relayDbPath.trim()?createSourceSurveyHandler({dbPath:relayDbPath,authenticate:access.authenticate,origin:access.config.origin}):null;
  return async function jugestWebHandler(req,res){
    const url=new URL(req.url||'/','http://127.0.0.1');
    if(url.pathname==='/api/access'||url.pathname.startsWith('/api/access/'))return await access.handle(req,res);
    if(url.pathname==='/api/source-survey'&&surveyHandler)return await surveyHandler(req,res);
    if(url.pathname==='/api/pachinko'||url.pathname.startsWith('/api/pachinko/')){
      if(!pachinkoHandler){send(res,503,JSON.stringify({ok:false,code:'pachinko_preparation_required'}),{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});return}
      return await pachinkoHandler(req,res);
    }
    const accessPage={'/admin/login':'login','/admin/register':'register','/admin':'admin','/pia/access':'access','/pia':'pia'}[url.pathname];
    if(accessPage){
      if(!['GET','HEAD'].includes(req.method)){send(res,405,'Method Not Allowed\n',{'allow':'GET, HEAD'});return}
      if(accessPage==='admin'||accessPage==='pia'){
        const principal=access.authenticate(req);
        if(!principal||(accessPage==='admin'&&principal.kind!=='admin')){
          send(res,principal?403:401,accessPage==='admin'?'<p>管理者の本人確認が必要だよ。<a href="/admin/login">ログイン</a></p>':'<p>閲覧権限が必要だよ。<a href="/pia/access">招待コードを入力</a></p>',{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});return;
        }
      }
      send(res,200,renderAccessPage(accessPage),{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"});return;
    }
    if(url.pathname==='/.well-known/oauth-protected-resource'||url.pathname==='/.well-known/oauth-authorization-server'||url.pathname==='/oauth/register'||url.pathname==='/oauth/authorize'||url.pathname==='/oauth/token'){
      if(!oauthHandler){
        send(res,404,'Not Found\n',{'content-type':'text/plain; charset=utf-8'});
        return;
      }
      return await oauthHandler(req,res);
    }
    if(url.pathname==='/api/sync'){
      // An empty store must never stand in for the legacy one before migration is verified.
      if(!syncCutoverEnabled||!syncHandler){
        send(res,503,JSON.stringify({ok:false,code:syncCutoverEnabled?'sync_storage_unavailable':'sync_migration_required',message:'以前の同期データを保護するため、保存先の切替確認が終わるまで端末同期を停止しているよ'}),{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
        return;
      }
      return await syncHandler(req,res);
    }
    if(url.pathname==='/api/relay'){
      if(!relayHandler){
        send(res,404,'Not Found\n',{'content-type':'text/plain; charset=utf-8'});
        return;
      }
      return await relayHandler(req,res);
    }
    if(url.pathname==='/api/vps/backfill'){
      if(!backfillHandler){
        send(res,404,'Not Found\n',{'content-type':'text/plain; charset=utf-8'});
        return;
      }
      return await backfillHandler(req,res);
    }
    if(url.pathname==='/api/vps'||url.pathname.startsWith('/api/vps/')){
      if(!analyticsHandler){
        send(res,404,'Not Found\n',{'content-type':'text/plain; charset=utf-8'});
        return;
      }
      return await analyticsHandler(req,res);
    }
    if(url.pathname==='/mcp'){
      if(!mcpHandler){
        send(res,404,'Not Found\n',{'content-type':'text/plain; charset=utf-8'});
        return;
      }
      return await mcpHandler(req,res);
    }

    if(url.pathname==='/api/public/judge'){
      if(req.method!=='GET'&&req.method!=='HEAD'){
        send(res,405,'Method Not Allowed\n',{'content-type':'text/plain; charset=utf-8','allow':'GET, HEAD'});
        return;
      }
      const required=['machine','games','bb','rb'];
      const missing=required.filter(name=>!url.searchParams.has(name));
      if(missing.length){
        const body=JSON.stringify({ok:false,code:'missing_required_query',required,missing});
        send(res,400,body,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
        return;
      }
      const machine={
        machine:url.searchParams.get('machine'),
        games:url.searchParams.get('games'),
        bb:url.searchParams.get('bb'),
        rb:url.searchParams.get('rb')
      };
      if(url.searchParams.has('tableNo'))machine.tableNo=url.searchParams.get('tableNo');
      if(url.searchParams.has('diff'))machine.diff=url.searchParams.get('diff');
      const payload=await judgeMachinesPublic([machine],{rootDir:absoluteRoot});
      const body=JSON.stringify(payload);
      send(res,200,body,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
      return;
    }

    if(req.method!=='GET'&&req.method!=='HEAD'){
      send(res,405,'Method Not Allowed\n',{'content-type':'text/plain; charset=utf-8','allow':'GET, HEAD'});
      return;
    }

    if(url.pathname==='/api/health'){
      const body=JSON.stringify({ok:true,service:'jugest-vps-web'});
      send(res,200,body,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
      return;
    }

    const segments=requestPath(req.url);
    if(!segments){
      send(res,404,'Not Found\n',{'content-type':'text/plain; charset=utf-8'});
      return;
    }

    const file=await resolveStaticFile(absoluteRoot,segments);
    if(!file){
      const icon=segments.length===1?await getGeneratedIcon(absoluteRoot,segments[0]):null;
      if(icon){
        send(res,200,icon,{
          'content-type':'image/png',
          'x-content-type-options':'nosniff',
          'cache-control':'public, max-age=300'
        });
        return;
      }
      send(res,404,'Not Found\n',{'content-type':'text/plain; charset=utf-8'});
      return;
    }

    const ext=path.extname(file.path).toLowerCase();
    const contentType=MIME_TYPES.get(ext)||'application/octet-stream';
    const isRootIndex=ext==='.html'&&(segments.length===0||(segments.length===1&&segments[0]==='index.html'));
    if(isRootIndex){
      const source=await readFile(file.path,'utf8');
      const body=source.includes('window.JUGEST_CORE_BRIDGE=')?patchJugestIndexSource(source):source;
      send(res,200,body,{
        'content-type':contentType,
        'last-modified':file.mtime.toUTCString(),
        'x-content-type-options':'nosniff',
        'cache-control':'no-cache'
      });
      return;
    }
    const headers={
      'content-type':contentType,
      'content-length':String(file.size),
      'last-modified':file.mtime.toUTCString(),
      'x-content-type-options':'nosniff',
      'cache-control':ext==='.html'?'no-cache':'public, max-age=300'
    };
    res.writeHead(200,headers);
    if(req.method==='HEAD'){
      res.end();
      return;
    }
    const stream=createReadStream(file.path);
    stream.on('error',()=>{
      if(!res.headersSent)send(res,500,'Internal Server Error\n',{'content-type':'text/plain; charset=utf-8'});
      else res.destroy();
    });
    stream.pipe(res);
  };
}

// Defaults only: a route that sets its own stricter policy in writeHead still wins.
// base-uri/object-src/frame-ancestors do not restrict the app's own inline scripts or bookmarklets.
const SECURITY_HEADERS=Object.freeze({
  'strict-transport-security':'max-age=2592000',
  'content-security-policy':"frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'x-frame-options':'DENY',
  'x-content-type-options':'nosniff',
  'referrer-policy':'strict-origin-when-cross-origin'
});
function parsableTarget(raw){try{new URL(raw||'/','http://127.0.0.1');return true}catch{return false}}

export function createWebServer(options={}){
  const handler=createWebHandler(options);
  return http.createServer((req,res)=>{
    for(const [name,value] of Object.entries(SECURITY_HEADERS))res.setHeader(name,value);
    if(!parsableTarget(req.url)){send(res,400,'Bad Request\n',{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});return}
    Promise.resolve(handler(req,res)).catch(error=>{
      console.error(JSON.stringify({level:'error',event:'web_request_failed',message:String(error?.message??error)}));
      if(!res.headersSent)send(res,500,'Internal Server Error\n',{'content-type':'text/plain; charset=utf-8'});
      else res.destroy(error);
    });
  });
}
