import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
for (const [repo,port] of [['baseline',4311],['jugest',4312]]) {
 const rootDir=resolve(repo), dir=mkdtempSync(join(tmpdir(),'jugest-ui-'));
 const {createWebServer}=await import(pathToFileURL(join(rootDir,'vps/src/web-server.mjs')));
 const app=createWebServer({rootDir,relayDbPath:join(dir,'relay.sqlite'),canonicalDbPath:join(dir,'canonical.sqlite'),rawRoot:join(dir,'raw'),accessConfig:null});
 app.listen(port,'127.0.0.1',()=>console.log(repo,port));
}
