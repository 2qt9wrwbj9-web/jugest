"""Local JUGEST collection database. Local commits and remote receipts are separate."""
from worker import *
from routes import norm,published
import re,shutil,threading,traceback
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parent
SOURCES=['pworld','slonavi','minrepo','anaslo','slorepo']
def init(db,cfg):
    c=open_state(db)
    c.executescript("""
    create index if not exists next_source on jobs(src,due);
    create index if not exists archive_capture on archive(stamp);
    create table if not exists captures(id primary key,compressed_rows blob,stored real);
    create view if not exists local_targets as
      select o.*,s.name,s.region,a.url,a.digest,coalesce(r.rate,'unknown') rate,r.evidence
      from observed o join captures q on q.id=o.receipt join stores s on s.id=o.store
      join archive a on a.id=q.id left join rates r on r.store=o.store and r.day=o.day and r.unit=o.unit;
    create view if not exists local_20 as
      select * from (select t.*,row_number() over(partition by store,day,unit order by
      case src when 'anaslo' then 1 when 'slorepo' then 2 when 'minrepo' then 3 else 4 end,stamp desc) as rank
      from local_targets t where rate='20' and length(evidence)>0 and games is not null and bb is not null and rb is not null and diff is not null)
      where rank=1;
    """)
    c.execute("create index if not exists daily_pick on jobs(src,day desc,due) where day!='' and due<1e12")
    c.execute("create index if not exists index_pick on jobs(src,due) where day=''")
    with c:plan(c,cfg)
    return c
def keep(c,j,body,rows):
    key=j['store'];day=j['day']
    # Keep source evidence and compressed target rows locally. Do not fake an HTTP acknowledgement.
    archive(c,j,body,rows)
    id_=c.execute("select id from archive where src=? and store=? and day=? and url=? and digest=?",
        (j['src'],key,day,j['url'],sha(body))).fetchone()[0]
    c.execute("insert or ignore into captures values(?,?,?)",(id_,zlib.compress(pack(rows).encode(),6),time.time()))
    c.execute("update archive set body=NULL where id=?",(id_,))
def history(c,j,b,name):
    url=j['url'];hall=u.urlsplit(url).path.strip('/').split('/')[-1]
    from html_decode import Doc
    require(norm(Doc(b).title.split('｜')[0])==norm(name),'hall mismatch')
    dates={}
    for x,p,label in published(b,url):
        if p.netloc!='slo-navi.com' or p.query:continue
        m=re.fullmatch(r'/data/(\d{4}-\d\d-\d\d)-'+re.escape(hall)+'/',p.path)
        if m and dt.date.fromisoformat(m[1])<today():dates[m[1]]=x
    require(dates,'no historical reports')
    newest=max(dates)
    ordered=sorted(dates,reverse=True)
    c.executemany("insert or ignore into jobs(src,store,day,role,url,due) values('slonavi',?,?,'whole',?,?)",
        [(j['store'],day,clean(dates[day]),time.time()) for day in ordered])
    c.execute("insert or replace into status values(?,?)",('latest:'+j['store'],newest))
    return 21600 if newest>=(today()-dt.timedelta(days=2)).isoformat() else 43200
def process(c,j,b,cfg):
    src,key,day,role,url=[j[k] for k in ('src','store','day','role','url')]
    if role=='directory':
        delay=dispatch(c,j,b,cfg)
        # Revisit each day soon after midnight JST, keeping the first scan and next page separate.
        next_run=dt.datetime.combine(today()+dt.timedelta(days=1),dt.time(0,15),JST)
        return max(600,next_run.timestamp()-time.time())
    name=c.execute('select name from stores where id=?',(key,)).fetchone()[0]
    if role=='index' and src=='slonavi' and '/hall/' in url:return history(c,j,b,name)
    if role in ('report','index'):return dispatch(c,j,b,cfg)
    rows,kids=parse(src,b,url,name,day,role)
    for sub,link in kids:put(c,src,key,day,sub,link)
    if rows:keep(c,j,b,rows)
    elif not kids:require(src in ('anaslo','slonavi','minrepo') and role=='whole','empty')
    return 43200 if day==(today()-dt.timedelta(days=1)).isoformat() and dt.datetime.now(JST).hour<12 else None
def take(c,src,now,prefer=False):
    if c.execute("select 1 from cooldown where host=? and until>?",(src,now)).fetchone():return
    row=c.execute("""select * from jobs where src=? and day!='' and due<1e12 and due<=?
        order by day desc,due limit 1""",(src,now)).fetchone()
    if row and (prefer or row['day']>=(today()-dt.timedelta(days=3)).isoformat()):return row
    return c.execute("select * from jobs where src=? and day='' and due<=? order by due limit 1",(src,now)).fetchone() or row
def execute(c,j,cfg,http,cache):
    src,key,role,url=[j[k] for k in ('src','store','role','url')]
    try:
        region=key if src=='pworld' else c.execute("select region from stores where id=?",(key,)).fetchone()[0]
        if region not in cfg['regions']:
            with c:c.execute('update jobs set due=? where id=?',(time.time()+86400,j['id']))
            return
        shared=role=='index' and ('/prefecture/' in url or (src=='slonavi' and '/hall/' not in url))
        if shared and cache.get(url,(0,))[0]>time.time():b=cache[url][1]
        else:
            b=http(url,8000000 if src=='slonavi' else 4000000)
            if shared:
                cache[url]=(time.time()+21600,b)
                if len(cache)>6:cache.pop(next(iter(cache)))
        if src=='minrepo' and len(b)<1024 and b'<script' in b:
            raise Deferred('not a data page',21600)
        with c:
            delay=process(c,j,b,cfg)
            c.execute("update jobs set due=?,tries=0,error='' where id=?",(time.time()+delay if delay else 1e12,j['id']))
    except (sqlite3.Error,MemoryError):raise
    except Exception as e:
        err=type(e).__name__+' '+str(e)[:120]
        delay=min(86400,900*2**min(7,j['tries']))
        with c:
            if isinstance(e,Deferred) or (src=='minrepo' and 'body limit 0' in str(e)):
                delay=getattr(e,'seconds',21600)
                c.execute('insert or replace into cooldown values(?,?,?)',(src,time.time()+delay,err))
            elif getattr(e,'code',0)==404 or 'missing or ambiguous hall' in str(e):delay=604800
            elif src=='minrepo' and role=='whole':put(c,src,key,j['day'],'report',url.split('?')[0])
            c.execute('update jobs set due=?,tries=tries+1,error=? where id=?',(time.time()+delay,err,j['id']))
        if j['tries']==0 and 'missing or ambiguous hall' not in err:print(src,key,role,err,flush=True)
def daemon(db,cfg,limit=0):
    lock=Path(str(db)+'.lock').open('a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    c=init(db,cfg);stop=threading.Event();http=Http()
    def loop(src):
        cn=sqlite3.connect(db,timeout=60);cn.row_factory=sqlite3.Row;cache={};i=0
        try:
            while not stop.is_set():
                if shutil.disk_usage(db).free<4*1024**3:raise RuntimeError('disk reserve reached')
                i+=1; j=take(cn,src,time.time(),i%3!=1)
                if j:execute(cn,j,cfg,http,cache)
                else:stop.wait(5)
        finally:cn.close()
    start=time.monotonic()
    with ThreadPoolExecutor(5) as pool:
        jobs=[pool.submit(loop,src) for src in SOURCES]
        try:
            while True:
                for job in jobs:
                    if job.done():job.result()
                with c:c.execute("insert or replace into status values('heartbeat',?)",(time.time(),))
                print('status',today(),c.execute('select count(*) from stores').fetchone()[0],c.execute('select count(*) from captures').fetchone()[0],flush=True)
                if limit and time.monotonic()-start>=limit:break
                stop.wait(10 if limit else 60)
        finally:stop.set()
if __name__=='__main__':
    db=Path(sys.argv[1]).resolve();db.parent.mkdir(parents=True,exist_ok=True)
    daemon(db,json.loads((ROOT/'config.json').read_text()),int(sys.argv[2]) if len(sys.argv)>2 else 0)
