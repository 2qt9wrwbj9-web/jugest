"""Read-only receipt consumer. Source bytes remain in receiver DB.
Never dispatch network requests. Revisions and review context are immutable inputs.
No historical model inferred from the current page. No producer is started here.
"""
import argparse,datetime as dt,hashlib,json,re,sqlite3
from pathlib import Path
from urllib.parse import urlsplit,parse_qs,urljoin
from html_decode import ana_html,minrepo_whole,minrepo_unit,papimo_html,pmoba_html,Doc,norm
from adapters.providers import anaslo
from discover import minrepo_base,minrepo_model
from adapters.extract import display_row,unique_rows
VERSION='r9.1'
FIELDS=('games','bb','rb','diff')
def packed(x):return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False)
def sha(x):return hashlib.sha256(x).hexdigest()
def require(x,msg):
 if not x:raise ValueError(msg)
def init(path):
 c=sqlite3.connect(path,timeout=20);c.execute('pragma journal_mode=WAL');c.execute('pragma synchronous=FULL');c.execute('pragma foreign_keys=ON')
 c.executescript("""
 CREATE TABLE IF NOT EXISTS result(
 raw_id TEXT NOT NULL,decoder TEXT NOT NULL,context_hash TEXT NOT NULL,sha256 TEXT NOT NULL,
 source TEXT NOT NULL,store TEXT NOT NULL,page_day TEXT NOT NULL,role TEXT NOT NULL,url TEXT NOT NULL,
 raw_format TEXT NOT NULL,outcome TEXT NOT NULL,reason TEXT NOT NULL,
 PRIMARY KEY(raw_id,decoder,context_hash));
 CREATE TABLE IF NOT EXISTS row_observation(
 raw_id TEXT NOT NULL,decoder TEXT NOT NULL,context_hash TEXT NOT NULL,
 target_day TEXT NOT NULL,unit TEXT NOT NULL,kind TEXT NOT NULL,model TEXT,
 payload TEXT NOT NULL,PRIMARY KEY(raw_id,decoder,context_hash,target_day,unit),
 FOREIGN KEY(raw_id,decoder,context_hash) REFERENCES result(raw_id,decoder,context_hash));
 CREATE TABLE IF NOT EXISTS scan_cursor(
 source_db TEXT NOT NULL,decoder TEXT NOT NULL,registry_hash TEXT NOT NULL,
 last_rowid INTEGER NOT NULL,PRIMARY KEY(source_db,decoder,registry_hash));
 CREATE TABLE IF NOT EXISTS model_evidence(
 source TEXT NOT NULL,store TEXT NOT NULL,day TEXT NOT NULL,unit TEXT NOT NULL,model TEXT NOT NULL,
 raw_id TEXT NOT NULL,decoder TEXT NOT NULL,context_hash TEXT NOT NULL,
 PRIMARY KEY(source,store,day,unit,raw_id,decoder,context_hash),
 FOREIGN KEY(raw_id,decoder,context_hash) REFERENCES result(raw_id,decoder,context_hash));
 """)
 return c
def ro(path):
 c=sqlite3.connect(Path(path).resolve().as_uri()+'?mode=ro',uri=True);c.row_factory=sqlite3.Row;c.execute('pragma query_only=on');return c
def find_contract(p,registry):
 k=(p['provider'],p['store'],p['revision'],p['route'],p['role'])
 hits=[x for x in registry if tuple(x.get(f) for f in ('source','store','revision','route','role'))==k]
 require(len(hits)==1,'reviewed route context missing or ambiguous')
 x=hits[0]
 require(x.get('name') and x.get('evidence') and x.get('raw_format') in ('html','archived_display'),'context')
 require(x.get('url')==p['url'] or (isinstance(x.get('template'),str) and x['template'].count('{date}')==1 and x['template'].replace('{date}',p['day'] if x.get('dateFormat','yyyy-MM-dd')=='yyyy-MM-dd' else p['day'].replace('-',''))==p['url']),'review URL mismatch')
 return x
def auto_context(p, context):
 # Store identity comes from the authenticated local collector.
 # Source documents must still independently prove their store/date/model.
 q=parse_qs(urlsplit(p['url']).query)
 x=dict(source=p['provider'],store=p['store'],revision=p['revision'],route=p['route'],role=p['role'],
        name=context[0],address=context[1],url=p['url'],evidence='authenticated device submission; source validation required',raw_format='html')
 if p['provider']=='slonavi':x['provider_store_id']=urlsplit(p['url']).path.rstrip('/').split('-')[-1]
 if p['role']=='model' and len(q.get('kishu',[]))==1:x['model']=q['kishu'][0]
 if p['role']=='unit' and len(q.get('num',[]))==1:x['unit']=q['num'][0]
 return x

class SlorepoDoc(Doc):
 def __init__(self,body,base,model):
  self.base=base;self.model=model;self.anchor=None;self.unit=None;self.links=[];self.headings=[]
  super().__init__(body)
 def handle_starttag(self,tag,attrs):
  super().handle_starttag(tag,attrs)
  if self.ignore:return
  if tag=='a':self.anchor=[dict(attrs).get('href',''),'']
  elif tag=='table' and self.stack:
   self.stack[-1]['unit']=self.unit
   self.unit=None
 def handle_data(self,s):
  super().handle_data(s)
  if not self.ignore and self.anchor is not None:self.anchor[1]+=s
 def handle_endtag(self,tag):
  if tag in ('h1','h2','h3','h4','h5','h6') and self.h is not None and not self.ignore:
   self.headings.append(norm(''.join(self.h)))
  super().handle_endtag(tag)
  if tag=='a' and self.anchor is not None:
   href,label=self.anchor;self.anchor=None
   u=urlsplit(urljoin(self.base,href));b=urlsplit(self.base)
   self.links.append((u,norm(label)))
   q=parse_qs(u.query)
   if (u.scheme,u.netloc,u.path)==(b.scheme,b.netloc,b.path) and set(q)=={'kishu','daiban'} and q['kishu']==[self.model] and len(q['daiban'])==1 and re.fullmatch(r'[0-9]+',q['daiban'][0]) and norm(label)==q['daiban'][0]:
    self.unit=q['daiban'][0]

def slorepo_model(body,url,store,day,model):
 d=dt.date.fromisoformat(day);u=urlsplit(url)
 m=re.fullmatch(r'(/(?:hall/[0-9]+|hole/[0-9a-fA-F]+code)/)([0-9]{8})/kishu/',u.path)
 require(u.hostname=='www.slorepo.com' and m and m[2]==d.strftime('%Y%m%d') and parse_qs(u.query)=={'kishu':[model]},'slorepo model URL')
 doc=SlorepoDoc(body,url,model)
 require(norm(doc.title)==norm(store),'slorepo store title')
 require(norm(model) in doc.headings,'slorepo model heading')
 stamp=d.strftime('%Y/%m/%d')+'('+'月火水木金土日'[d.weekday()]+')'
 require(any(a.path==m[1] and a.netloc==u.netloc and a.scheme==u.scheme and not a.query and b==norm(store) for a,b in doc.links),'slorepo store link')
 require(any(a.path==m[1]+m[2]+'/' and a.netloc==u.netloc and a.scheme==u.scheme and not a.query and b in (stamp,day) for a,b in doc.links),'slorepo date link')
 cards=[];whole=[]
 for t in doc.tables:
  if not t['rows']:continue
  h=[norm(c).replace('⇅','') for c in t['rows'][0]]
  if not {'G数','差枚','BB','RB'}<=set(h):continue
  require(not t['complex'] and len(h)==len(set(h)),'slorepo model table')
  require('台番' in h or t.get('unit') is not None,'slorepo unit identity')
  for r in t['rows'][1:]:
   require(len(r)==len(h),'slorepo ragged table')
   if [norm(c).replace('⇅','') for c in r]==h:continue
   values=dict(zip(h,r))
   if values.get('台番')=='平均':continue
   unit=values.get('台番',t.get('unit'))
   require(unit is not None and ('台番' in values or len(t['rows'])==2),'slorepo unit identity')
   row=display_row({'機種名':model,'台番号':unit,'G数':values['G数'],'差枚':values['差枚'],'BB':values['BB'],'RB':values['RB']})
   (whole if '台番' in values else cards).append(row)
 if whole and cards:
  require(unique_rows(whole)==unique_rows(cards),'slorepo card/table mismatch')
 return unique_rows(whole or cards)

def decode(p,x):
 source=p['provider'];day=p['day'];body=p['body'];name=x['name'];role=p['role'];unit=x.get('unit')
 require(sha(body)==p['sha256'],'raw digest mismatch')
 require(dt.date.fromisoformat(day).isoformat()==day,'invalid day')
 rawformat=x['raw_format']
 if rawformat=='archived_display':
  require(source=='anaslo' and role=='archived_display' and x.get('archive_sha256')==p['sha256'],'archive context')
  return [(day,r['machine_no'],'direct',r) for r in anaslo(body.decode('utf8'),name,day)]
 require(p['media']=='text/html','unsupported media')
 if source=='slonavi' and role=='whole':
  from slonavi_decode import decode_slona
  rows=decode_slona(body,p['url'],name,day,x['provider_store_id'])
  return [(day,r['machine_no'],'direct',r) for r in rows]
 if source=='anaslo' and role=='whole':
  rows=ana_html(body,name,day);return [(day,r['machine_no'],'direct',r) for r in rows]
 if source=='slorepo' and role=='model':
  rows=slorepo_model(body,p['url'],name,day,x['model']);return [(day,r['machine_no'],'direct',r) for r in rows]
 if source=='minrepo' and role=='whole':
  rows=minrepo_base(body,p['url'],name,day)['rows']
  return [(day,r['machine_no'],'direct',r) for r in rows]
 if source=='minrepo' and role=='model':
  rows=minrepo_model(body,p['url'],name,day,x['model'])
  return [(day,r['machine_no'],'direct',r) for r in rows]
 require(role=='unit' and isinstance(unit,str) and re.fullmatch('[0-9]+',unit),'unsupported document')
 if source=='minrepo':
  u=urlsplit(p['url']);require(u.scheme=='https' and u.hostname in ('min-repo.com','www.min-repo.com') and parse_qs(u.query).get('num')==[unit],'unit URL')
  out=minrepo_unit(body,name,day,unit)
 elif source=='papimo':
  out=papimo_html(body,p['url'],name,day,unit,x['model'],x['hall_id'])
 elif source=='pmoba':
  # A date supplied by an untrusted page/caller cannot establish the year.
  require(x.get('year_evidence') and type(x.get('verified_year')) is int,'year evidence unavailable')
  out=pmoba_html(body,p['url'],name,day,unit,x['model'],verified_year=x['verified_year'])
 else:raise ValueError('decoder unavailable')
 rows=[(d,unit,'direct',r) for d,r in out['rows'].items()]
 rows.extend((d,unit,'history',r) for d,r in out['unresolved_history'].items())
 rows.extend((d,unit,'missing',{'unit':unit,'model':None,'reason':'source_missing'}) for d in out.get('missing_days',[]))
 require(len({(d,u) for d,u,_,_ in rows})==len(rows),'duplicate day/unit')
 return rows
def process(c,p,registry):
 # Context changes create distinct immutable observations. No implicit rewrite.
 try:x=find_contract(p,registry);context=sha(packed(x).encode())
 except ValueError as e:x=None;context='unreviewed';why=str(e)
 if x is None:rows=[];outcome='held';reason=why;rawformat='unknown'
 else:
  rawformat=x['raw_format']
  try:rows=decode(p,x);outcome='decoded' if rows else 'held';reason='' if rows else 'empty data'
  except (ValueError,KeyError,TypeError,UnicodeError,OverflowError) as e:rows=[];outcome='held';reason=str(e)[:300]
 key=(p['id'],VERSION,context)
 result=key+(p['sha256'],p['provider'],p['store'],p['day'],p['role'],p['url'],rawformat,outcome,reason)
 with c:
  c.execute('begin immediate')
  old=c.execute('select * from result where raw_id=? and decoder=? and context_hash=?',key).fetchone()
  if old:
   require(old==result,'immutable receipt/context conflict')
   stored=c.execute('select target_day,unit,kind,payload from row_observation where raw_id=? and decoder=? and context_hash=? order by target_day,unit',key).fetchall()
   require(stored==sorted((d,u,k,packed(r)) for d,u,k,r in rows),'normalization changed under same version')
   return outcome,len(rows)
  c.execute('insert into result values(?,?,?,?,?,?,?,?,?,?,?,?)',result)
  for d,u,k,r in rows:
   require(dt.date.fromisoformat(d).isoformat()==d and d<=p['day'],'future history')
   c.execute('insert into row_observation values(?,?,?,?,?,?,?,?)',key+(d,u,k,r.get('model'),packed(r)))
   if k=='direct' and d==p['day'] and r.get('model'):
    c.execute('insert into model_evidence values(?,?,?,?,?,?,?,?)',(p['provider'],p['store'],d,u,r['model'])+key)
 return outcome,len(rows)
def reusable(c,source,store,day,unit,required=('games','bb','rb')):
 """History reuse only after independent same-source/day model evidence.
 Reject disagreements and unknown semantics. No change to raw/cursor by this query.
 """
 models={m for m, in c.execute('select model from model_evidence where source=? and store=? and day=? and unit=?',(source,store,day,unit))}
 if len(models)!=1:return {'usable':False,'reason':'model_unknown_or_conflicting'}
 data=[]
 for kind,model,payload,rid,ch in c.execute('''select o.kind,o.model,o.payload,o.raw_id,o.context_hash from row_observation o join result r using(raw_id,decoder,context_hash) where r.source=? and r.store=? and o.target_day=? and o.unit=? and r.outcome='decoded' ''',(source,store,day,unit)):
  if kind=='missing':continue
  data.append((kind,model,json.loads(payload),rid,ch))
 if not data:return {'usable':False,'reason':'no_data'}
 values={f:{r.get(f) for _,_,r,_,_ in data if r.get(f) is not None} for f in FIELDS}
 if any(len(v)>1 for v in values.values()):return {'usable':False,'reason':'numeric_conflict'}
 # Never merge distinct partial records into a fictional complete observation.
 if source=='pmoba':return {'usable':False,'reason':'counter_semantics_unverified'}
 for k,m,r,rid,ch in data:
  if k=='direct' and m!=next(iter(models)):continue
  if any(r.get(f) is None for f in required):continue
  if any('unverified' in r.get('status',{}).get(f,'') for f in required):continue
  evidence=c.execute('select raw_id,context_hash from model_evidence where source=? and store=? and day=? and unit=? and model=? order by raw_id,context_hash',(source,store,day,unit,next(iter(models)))).fetchall()
  return {'usable':True,'model':next(iter(models)),'values':{f:r.get(f) for f in FIELDS},'raw_id':rid,'context_hash':ch,'model_evidence':evidence,'kind':k}
 return {'usable':False,'reason':'incomplete_required_fields'}
def scan(rawdb,out,registry,limit=100):
 path=Path(rawdb).resolve()
 require(path!=Path(out).resolve(),'separate output required')
 require(type(limit) is int and 1<=limit<=10000,'limit')
 st=path.stat();source_db=packed([str(path),st.st_dev,st.st_ino])
 key=(source_db,VERSION,sha(packed(registry).encode()))
 src=ro(path);c=init(out);counts={'decoded':0,'held':0,'rows':0,'processed':0}
 try:
  has_context=src.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='raw_context_v3'").fetchone() is not None
  row=c.execute('select last_rowid from scan_cursor where source_db=? and decoder=? and registry_hash=?',key).fetchone()
  last=row[0] if row else 0
  # Receiver DB is append-only. Restoring/replacing the file requires a reviewed
  # new database identity; never delete or compact input rows.
  for p0 in src.execute('select rowid as position,* from raw_receipts_v2 where rowid>? order by rowid limit ?',(last,limit)):
   p=dict(p0);pos=p.pop('position')
   # New receipts carry immutable per-original identity, committed with the raw bytes.
   ctx=src.execute('SELECT name,address FROM raw_context_v3 WHERE raw_id=?',(p['id'],)).fetchone() if has_context else None
   if not ctx:
    k,n=process(c,p,registry)
    counts[k]+=1;counts['rows']+=n;counts['processed']+=1
   # The result transaction precedes the checkpoint. Crash here replays safely.
   with c:c.execute('insert into scan_cursor values(?,?,?,?) on conflict(source_db,decoder,registry_hash) do update set last_rowid=max(last_rowid,excluded.last_rowid)',key+(pos,))
  if has_context:
   auto_key=(source_db,VERSION,'receive-only-v3')
   row=c.execute('select last_rowid from scan_cursor where source_db=? and decoder=? and registry_hash=?',auto_key).fetchone()
   last=row[0] if row else 0
   for row in src.execute('select x.rowid as context_position,x.name as context_name,x.address as context_address,r.* from raw_context_v3 x join raw_receipts_v2 r on r.id=x.raw_id where x.rowid>? order by x.rowid limit ?',(last,limit)):
    p=dict(row);pos=p.pop('context_position');ctx=(p.pop('context_name'),p.pop('context_address'))
    k,n=process(c,p,[auto_context(p,ctx)])
    with c:c.execute('insert into scan_cursor values(?,?,?,?) on conflict(source_db,decoder,registry_hash) do update set last_rowid=max(last_rowid,excluded.last_rowid)',auto_key+(pos,))
    counts[k]+=1;counts['rows']+=n;counts['processed']+=1
  if src.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='raw_versions_v3'").fetchone():
   version_key=(source_db,VERSION,'receive-only-v3-versions')
   row=c.execute('select last_rowid from scan_cursor where source_db=? and decoder=? and registry_hash=?',version_key).fetchone()
   last=row[0] if row else 0
   for row in src.execute('select rowid as position,* from raw_versions_v3 where rowid>? order by rowid limit ?',(last,limit)):
    p=dict(row);pos=p.pop('position');ctx=(p.pop('name'),p.pop('address'));p.pop('original_id')
    k,n=process(c,p,[auto_context(p,ctx)])
    with c:c.execute('insert into scan_cursor values(?,?,?,?) on conflict(source_db,decoder,registry_hash) do update set last_rowid=max(last_rowid,excluded.last_rowid)',version_key+(pos,))
    counts[k]+=1;counts['rows']+=n;counts['processed']+=1
  return counts
 finally:src.close();c.close()
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--rawdb',required=True);p.add_argument('--out',required=True);p.add_argument('--registry',required=True);p.add_argument('--limit',type=int,default=100);a=p.parse_args()
 require(1<=a.limit<=10000,'limit')
 print(packed(scan(a.rawdb,a.out,json.loads(Path(a.registry).read_text()),a.limit)))
