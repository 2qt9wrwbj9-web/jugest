#!/bin/bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
cd /
d=/opt/jugest-collector-sync
u=/etc/systemd/system/jugest-collector-sync
test ! -e "$d"
test ! -e "$u.timer"
test ! -e "$u.service"
test -f /var/lib/jugest/jugest.sqlite
runuser -u jugest -- test -s /opt/jugest/pia-owner-channel
install -d -m755 "$d"
cat > "$d/export365.py" <<'END_PY'
from pathlib import Path
import sqlite3,json,sys
p=Path.home()/'.local/share/jugest365/collector.sqlite'
db=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
db.execute('begin')
start=int(sys.argv[1])
end=db.execute('select max(rowid) from archive').fetchone()[0] or 0
if start>end: raise RuntimeError('source cursor changed')
end=min(start+1200,end)
print(json.dumps([start,end]))
for key,day,name,region in db.execute("""select a.store,a.day,s.name,s.region from archive a
join stores s on a.store=s.id where a.rowid>? and a.rowid<=? group by a.store,a.day""",(start,end)):
 rows=db.execute("""select o.unit,o.model,o.games,o.bb,o.rb,o.diff,o.src,coalesce(r.rate,'unknown'),a.digest
 from observed o join captures q on q.id=o.receipt join archive a on a.id=q.id
 left join rates r on r.store=o.store and r.day=o.day and r.unit=o.unit
 where o.store=? and o.day=? and o.games is not null and o.bb is not null and o.rb is not null
 order by cast(o.unit as integer),o.diff is null,case o.src when 'anaslo' then 0 when 'slorepo' then 1 when 'minrepo' then 2 else 3 end,o.stamp desc""",(key,day)).fetchall()
 if rows: print(json.dumps([key,day,name,region,rows],ensure_ascii=False))
print(json.dumps(['complete',end]))

END_PY
cat > "$d/import365.mjs" <<'END_JS'
import {openDatabase} from '/opt/jugest/current/vps/src/db.mjs';
import {migrate} from '/opt/jugest/current/vps/src/schema.mjs';
import {hashCanonical} from '/opt/jugest/current/vps/src/canonical-json.mjs';
import '/opt/jugest/current/machine-names.js';
import {readFileSync,existsSync} from 'node:fs';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const test=process.argv[2]==='test',file=test?'trial.sqlite':'/var/lib/jugest/jugest.sqlite';
const owner=test?'trial-owner':readFileSync('/opt/jugest/pia-owner-channel','utf8').trim();
assert(owner&&!owner.includes(','));
if(!test)assert(existsSync(file));
const db=openDatabase(file);
if(test)migrate(db);
const version='collector365-v1';
db.exec('CREATE TABLE IF NOT EXISTS collector365_sync(id INTEGER PRIMARY KEY,cursor INTEGER NOT NULL)');
const cursor=()=>db.prepare('SELECT cursor FROM collector365_sync WHERE id=1').get()?.cursor??0;
if(process.argv[3]==='cursor'){console.log(cursor());db.close();process.exit()}
let start,end,done=false,count=0,days=0,skipped=0;
const now=new Date().toISOString();
for await(const line of createInterface({input:process.stdin})){
 const data=JSON.parse(line);
 if(start===undefined){[start,end]=data;assert(start===cursor()&&Number.isSafeInteger(end)&&end>=start&&end<=start+1200);continue}
 assert(!done);
 if(data[0]==='complete'){assert(data[1]===end);done=true;continue}
 const [key,date,name,region,rows]=data;
 assert(/^pworld-[\da-z-]+$/.test(key)&&/^\d{4}-\d\d-\d\d$/.test(date)&&name.length<=150);
 if(/^(PIA|ピア)/i.test(name.normalize('NFKC')))continue;
 const id='collector365-'+key;
 const seen=new Set(),machines=[];
 for(const [no,model,games,bb,rb,diff,src,rate,digest] of rows){
  if(!/^\d+$/.test(no)||seen.has(Number(no))||rate==='low')continue;
  const machine=/マイジャグラーV1/i.test(model.normalize('NFKC'))?null:JugestMachineNames.resolve(model);
  if(!machine){skipped++;continue}
  assert([games,bb,rb].every(n=>Number.isSafeInteger(n)&&n>=0)&&(diff==null||Number.isSafeInteger(diff)));
  seen.add(Number(no));
  machines.push({tableNo:String(no),machine,sourceMachineName:model,games,bb,rb,diff,src,rate,digest})
 }
 if(!machines.length)continue;
 const meta=JSON.stringify({collectorChannelId:owner,source:version,visibility:'private',ownerStoreList:true,region,originalName:name});
 const title=name+'〔収集・貸出区分要確認〕';
 const hash=hashCanonical({date,machines});
 db.exec('BEGIN IMMEDIATE');
 try{
  const prior=db.prepare('SELECT source_metadata_json AS m FROM stores WHERE id=?').get(id);
  if(prior){const old=JSON.parse(prior.m);assert(old.source===version&&old.collectorChannelId===owner)}
  const day=db.prepare('SELECT parser_version AS v,normalized_payload_hash AS h FROM store_days WHERE store_id=? AND business_date=?').get(id,date);
  if(day)assert(day.v===version);
  if(day?.h!==hash){
   db.prepare('INSERT INTO stores(id,name,source_metadata_json,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,updated_at=excluded.updated_at,source_metadata_json=excluded.source_metadata_json').run(id,title,meta,now,now);
   db.prepare("INSERT INTO store_days(store_id,business_date,parser_version,source_hash,normalized_payload_hash,quality_status,created_at,updated_at) VALUES(?,?,?,?,?,'valid',?,?) ON CONFLICT(store_id,business_date) DO UPDATE SET source_hash=excluded.source_hash,normalized_payload_hash=excluded.normalized_payload_hash,updated_at=excluded.updated_at").run(id,date,version,hashCanonical(machines.map(m=>m.digest)),hash,now,now);
   db.prepare('DELETE FROM machine_day_data WHERE store_id=? AND business_date=?').run(id,date);
   const add=db.prepare('INSERT INTO machine_day_data(store_id,business_date,machine_key,payload_json) VALUES(?,?,?,?)');
   for(const m of machines)add.run(id,date,m.tableNo.padStart(8,'0'),JSON.stringify(m));
   days++;count+=machines.length;
  }
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
assert(done&&cursor()===start);
db.prepare('INSERT OR REPLACE INTO collector365_sync VALUES(1,?)').run(end);
console.log({start,end,days,count,skipped});
db.close();

END_JS
cat > "$d/sync" <<'END_RUN'
#!/bin/bash
set -euo pipefail
cd /opt/jugest-collector-sync
pos=$(runuser -u jugest -- /usr/bin/node import365.mjs production cursor)
runuser -u hiro-build -- /usr/bin/python3 -I -B export365.py "$pos" | runuser -u jugest -- /usr/bin/node import365.mjs production
END_RUN
chmod 644 "$d"/{export365.py,import365.mjs}
chmod 755 "$d/sync"
cat > "$u.service" <<'END_SERVICE'
[Unit]
Description=JUGEST collector to owner store list
[Service]
Type=oneshot
ExecStart=/opt/jugest-collector-sync/sync
TimeoutStartSec=240
Nice=10
UMask=0077
END_SERVICE
cat > "$u.timer" <<'END_TIMER'
[Unit]
Description=Refresh JUGEST collected stores
[Timer]
OnBootSec=2min
OnUnitInactiveSec=2min
AccuracySec=10s
[Install]
WantedBy=timers.target
END_TIMER
systemctl daemon-reload
systemctl start jugest-collector-sync.service
systemctl enable --now jugest-collector-sync.timer
systemctl is-active jugest-collector-sync.timer
journalctl --no-pager -n 6 -u jugest-collector-sync.service
