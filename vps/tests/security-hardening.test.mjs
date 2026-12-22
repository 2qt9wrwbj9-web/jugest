import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createWebServer} from '../src/web-server.mjs';
import {createOAuthHandler,REGISTRATION_LIMITS} from '../src/oauth-handler.mjs';

async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port}
async function stop(server){server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve))}
function raw(port,target){return new Promise((resolve,reject)=>{
  const socket=net.connect(port,'127.0.0.1',()=>socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  let out='';socket.on('data',data=>{out+=data});socket.on('end',()=>resolve(out));socket.on('error',reject);
})}
const registration=(uri='https://chatgpt.com/connector_platform_oauth_redirect')=>JSON.stringify({client_name:'t',redirect_uris:[uri],token_endpoint_auth_method:'none'});

test('every response carries the baseline headers and unparsable targets are refused as client errors',async()=>{
  const root=mkdtempSync(join(tmpdir(),'jugest-harden-')),server=createWebServer({rootDir:root});
  writeFileSync(join(root,'index.html'),'<title>x</title><script>1</script>');writeFileSync(join(root,'a.js'),'1');
  const port=await listen(server),base=`http://127.0.0.1:${port}`;
  try{
    for(const path of ['/','/a.js','/missing','/api/health']){
      const response=await fetch(base+path);await response.arrayBuffer();
      assert.match(response.headers.get('strict-transport-security'),/^max-age=\d+$/,path);
      assert.equal(response.headers.get('x-frame-options'),'DENY',path);
      assert.equal(response.headers.get('x-content-type-options'),'nosniff',path);
      assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/,path);
      assert.doesNotMatch(response.headers.get('content-security-policy'),/script-src|default-src|connect-src/,path);
    }
    // A page with its own policy keeps it.
    const login=await fetch(base+'/admin/login');
    assert.match(login.headers.get('content-security-policy'),/default-src 'none'; script-src 'self'/);
    assert.equal(login.headers.get('referrer-policy'),'no-referrer');
    for(const target of ['//','http://[bad/'])assert.match(await raw(port,target),/^HTTP\/1\.1 400 /,target);
    assert.equal((await fetch(base+'/api/health')).status,200);
  }finally{await stop(server);rmSync(root,{recursive:true,force:true})}
});

test('OAuth registration is bounded per address and overall, then recovers',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'jugest-harden-')),clock={at:1_800_000_000_000};
  const handler=createOAuthHandler({relayDbPath:join(dir,'relay.sqlite'),now:()=>clock.at}),server=http.createServer((req,res)=>handler(req,res));
  const port=await listen(server);
  const register=async(address,body=registration())=>{const r=await fetch(`http://127.0.0.1:${port}/oauth/register`,{method:'POST',headers:{'content-type':'application/json','x-real-ip':address},body});await r.arrayBuffer();return r.status};
  try{
    // Invalid attempts must not use up the allowance.
    for(let i=0;i<20;i+=1)assert.equal(await register('192.0.2.1',registration('https://evil.example/')),400);
    assert.equal(await register('192.0.2.1',registration('https://chatgpt.com/'+'a'.repeat(REGISTRATION_LIMITS.redirectUriLength))),400);
    for(let i=0;i<REGISTRATION_LIMITS.perAddress;i+=1)assert.equal(await register('192.0.2.1'),201);
    assert.equal(await register('192.0.2.1'),429);
    assert.equal(await register('192.0.2.2'),201);
    for(let i=REGISTRATION_LIMITS.perAddress+1;i<REGISTRATION_LIMITS.total;i+=1)assert.equal(await register(`198.51.100.${i}`),201);
    assert.equal(await register('203.0.113.9'),429);
    clock.at+=REGISTRATION_LIMITS.windowMs+1;
    assert.equal(await register('192.0.2.1'),201);
  }finally{await stop(server);rmSync(dir,{recursive:true,force:true})}
});
