"""Unattended Collector for JUGEST, one process per state directory."""
import base64,datetime as dt,fcntl,hashlib,json,os,sqlite3,sys,time,uuid,zlib
import urllib.request as req,urllib.parse as u
from pathlib import Path
from routes import directory,indexes,hall,days,parse,report_links,REGIONS,clean,require
from net import Http,Deferred,Strict
from receive_only import validate,PATH
JST=dt.timezone(dt.timedelta(hours=9))
def today():return dt.datetime.now(JST).date()
def pack(obj):return json.dumps(obj,ensure_ascii=False,separators=(',',':'))
def sha(b):return hashlib.sha256(b).hexdigest()
def transmit(data):
    token=Path(os.environ['JUGEST_TOKEN_FILE']).read_text().strip()
    request=req.Request('https://jugest.net'+PATH,data,{'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with req.build_opener(Strict).open(request,timeout=30) as f:
        require(f.status==200,'receiver HTTP')
        return json.loads(f.read(4096))
def open_state(path):
    c=sqlite3.connect(path,timeout=20);c.row_factory=sqlite3.Row
    c.executescript("""
    pragma journal_mode=WAL; pragma synchronous=FULL;
    create table if not exists stores(id primary key,region,name,address,meta,seen);
    create table if not exists jobs(id integer primary key,src,store,day,role,url,due,tries default 0,error default '',unique(src,store,day,role,url));
    create index if not exists ready on jobs(due);
    create table if not exists cooldown(host primary key,until,reason);
    create table if not exists archive(id primary key,src,store,day,role,url,digest,stamp,body,ack default 0,due default 0,tries default 0,error default '',unique(src,store,day,url,digest));
    create index if not exists pending on archive(ack,due);
    create table if not exists observed(store,day,unit,src,role,model,games,bb,rb,diff,receipt,stamp,primary key(store,day,unit,src,role));
    create table if not exists rates(store,day,unit,rate,evidence,primary key(store,day,unit));
    create index if not exists observations_by_receipt on observed(receipt);
    create index if not exists archive_by_day on archive(store,day,ack);
    create table if not exists status(k primary key,v);
    create view if not exists eligible as
    with ranked as (select o.*,r.evidence,row_number() over(partition by o.store,o.day,o.unit order by
      case o.src when 'anaslo' then 0 when 'slorepo' then 1 else 2 end,o.stamp desc,o.receipt) as priority
      from observed o join rates r using(store,day,unit) join archive a on o.receipt=a.id
      where a.ack=1 and r.rate='20' and length(r.evidence)>0 and o.games is not null and o.bb is not null and o.rb is not null and o.diff is not null)
    select * from ranked where priority=1;
    """)
    return c
def put(c,src,store,day,role,url):
    c.execute('insert or ignore into jobs(src,store,day,role,url,due) values(?,?,?,?,?,?)',(src,store,day,role,clean(url),time.time()))
def register(c,key,s):
    old=c.execute('select * from stores where id=?',(key,)).fetchone()
    if old:
        if (old['name'],old['address'])!=(s['name'],s['address']):
            c.execute('insert or replace into status values(?,?)',('changed:'+key,pack(s)));return
        s={**json.loads(old['meta']),**s}
    c.execute('insert or replace into stores values(?,?,?,?,?,?)',(key,s['region'],s['name'],s['address'],pack(s),time.time()))
    for src,url in indexes(s).items():put(c,src,key,'','index',url)
def plan(c,cfg):
    for region in cfg['regions']:
        put(c,'pworld',region,'','directory','https://www.p-world.co.jp/'+REGIONS[region]+'/halls')
    for key,s in cfg.get('seeds',{}).items():
        if s['region'] in cfg['regions']:register(c,key,s)
    for r in cfg.get('rates',[]):
        require(r[3] in ('20','low') and r[4],'rate evidence')
        c.execute('insert or replace into rates values(?,?,?,?,?)',r)
def archive(c,j,b,rows):
    src,key,day,role,url=[j[k] for k in ('src','store','day','role','url')]
    stamp=time.time();digest=sha(b);ticket=str(uuid.uuid4())
    c.execute('insert or ignore into archive(id,src,store,day,role,url,digest,stamp,body) values(?,?,?,?,?,?,?,?,?)',
              (ticket,src,key,day,role,url,digest,stamp,zlib.compress(b,3)))
    if not c.execute('select changes()').fetchone()[0]:return
    proof=c.execute('select v from status where k=?',('rate:'+key+':'+day,)).fetchone()
    for r in rows:
        if proof and json.loads(proof[0])[0]:
            c.execute("insert or ignore into rates values(?,?,?,'20',?)",(key,day,r['machine_no'],proof[0]))
        c.execute('insert or replace into observed values(?,?,?,?,?,?,?,?,?,?,?,?)',
            (key,day,r['machine_no'],src,role,r['model'],r['games'],r['bb'],r['rb'],r['diff'],ticket,stamp))
def dispatch(c,j,body,cfg):
    src,key,day,role,url=[j[k] for k in ('src','store','day','role','url')]
    if role=='directory':
        stores,nxt,count=directory(body,url,key)
        for sid,s in stores.items():
            register(c,sid,s)
            c.execute("insert or replace into status values(?,?)",('rate:'+sid+':'+today().isoformat(),pack([s['rate_only'],url,s['rates']])))
        if nxt:put(c,src,key,'',role,nxt)
        c.execute('insert or replace into status values(?,?)',(url,pack([len(stores),count])))
        return 86400
    s=json.loads(c.execute('select meta from stores where id=?',(key,)).fetchone()[0])
    if role=='index':
        if src=='slonavi' and '/hall/' not in url:
            from discover import published
            from html_decode import norm
            import re
            matches={clean(x) for x,p,t in published(body,url) if p.netloc=='slo-navi.com' and norm(t)==norm(s['name']) and re.fullmatch(r'/hall/\d+/',p.path)}
            require(len(matches)==1,'missing or ambiguous hall')
            put(c,src,key,'','index',matches.pop())
            return 604800
        if src=='slorepo' and '/prefecture/' in url:
            dest=hall(body,url,s['name'])
            put(c,src,key,'','index',dest)
            return 604800
        window=[(today()-dt.timedelta(days=i)).isoformat() for i in range(1,cfg.get('lookback',7)+1)]
        found=days(src,body,url,s['name'],window)
        if not found:
            if src=='slonavi':
                history=days(src,body,url,s['name'],[(today()-dt.timedelta(days=i)).isoformat() for i in range(1,62)])
                if history:
                    stale=max(history)
                    put(c,src,key,stale,'whole',history[stale])
                    c.execute('insert or replace into status values(?,?)',('stale:'+src+':'+key,stale))
                    return 86400
            raise ValueError('no current links')
        c.execute('delete from status where k=?',('stale:'+src+':'+key,))
        for d,x in sorted(found.items(),reverse=True):
            put(c,src,key,d,'day_index' if src=='slorepo' else 'whole',x)
        return 21600 if window[0] in found else 5400
    require(dt.date.fromisoformat(day)<today(),'unfinished day')
    if role=='report':
        for sub,x in report_links(body,url,s['name'],day):put(c,src,key,day,sub,x)
        return None
    rows,children=parse(src,body,url,s['name'],day,role)
    for sub,link in children:put(c,src,key,day,sub,link)
    if role!='day_index':
        if rows:archive(c,j,body,rows)
        else:raise ValueError('empty target set; not a receipt')
    # One delayed revision check after publication, then retire this URL.
    return 43200 if day==(today()-dt.timedelta(days=1)).isoformat() and dt.datetime.now(JST).hour<12 else None
def envelope(c,a):
    s=c.execute('select name,address from stores where id=?',(a['store'],)).fetchone()
    raw=dict(id=a['id'],store=a['store'],date=a['day'],provider=a['src'],route='auto-'+sha(a['url'].encode())[:40],
             revision='collector-local-v3',url=a['url'],media='text/html',role=a['role'],capturedAt=a['stamp'],
             sha256=a['digest'],body=base64.b64encode(zlib.decompress(a['body'])).decode())
    data=pack(dict(storeName=s[0],storeAddress=s[1],raw=raw)).encode()
    validate(data)
    return data
def send(c,post):
    a=c.execute('select * from archive where ack=0 and due<=? order by due,stamp limit 1',(time.time(),)).fetchone()
    if not a:return False
    try:
        ack=post(envelope(c,a))
        require(ack==dict(id=a['id'],sha256=a['digest']),'receipt mismatch')
        with c:c.execute("update archive set ack=1,body=NULL,error='' where id=?",(a['id'],))
    except Exception as e:
        with c:c.execute('update archive set tries=tries+1,due=?,error=? where id=?',
            (time.time()+min(21600,60*2**min(9,a['tries'])),str(e)[:160],a['id']))
    return True

def step(c,cfg,http):
    now=time.time()
    jobs=c.execute("""select j.* from jobs j left join cooldown h on h.host=j.src
        where due<=? and coalesce(h.until,0)<=? order by due,id limit 1""",(now,now))
    j=jobs.fetchone()
    if not j:return False
    src,key,role,url=[j[k] for k in ('src','store','role','url')]
    try:
        if src=='pworld':region=key
        else:region=c.execute('select region from stores where id=?',(key,)).fetchone()[0]
        if region not in cfg['regions']:
            with c:c.execute('update jobs set due=? where id=?',(now+86400,j['id']))
            return True
        # Once an acknowledged whole report has all counters for its target units,
        # avoid repeating the machine-by-machine crawl on secondary providers.
        if j['day'] and src in ('minrepo','slorepo') and c.execute("""
            select 1 from archive a join observed o on a.id=o.receipt
            where a.store=? and a.day=? and a.ack=1 and a.src='anaslo' and a.role='whole'
            group by a.id having count(*)=count(o.bb) and count(*)=count(o.rb)
                and count(*)=count(o.games) and count(*)=count(o.diff)""",(key,j['day'])).fetchone():
            with c:c.execute("update jobs set due=1e12,error='' where id=?",(j['id'],))
            return True
        if role=='index' and ('/prefecture/' in url or (src=='slonavi' and '/hall/' not in url)):
            if not hasattr(http,'history'):http.history={}
            at,b=http.history.get(url,(0,None))
            if now-at>21600:
                b=http(url);http.history[url]=(now,b)
        else:b=http(url)
        with c:
            delay=dispatch(c,j,b,cfg)
            c.execute("update jobs set due=?,tries=0,error='' where id=?",(now+delay if delay else 1e12,j['id']))
    except Exception as e:
        err=type(e).__name__+' '+str(e)[:150]
        delay=min(86400,300*2**min(9,j['tries']))
        with c:
            if role in ('model','unit','whole','day_index','report') and j['tries']>=5:
                delay=86400*7
            if isinstance(e,Deferred):
                delay=e.seconds
                c.execute('insert or replace into cooldown values(?,?,?)',(src,now+delay,err))
            elif src=='minrepo' and role=='whole':
                put(c,src,key,j['day'],'report',url.split('?')[0])
            if role=='index' and getattr(e,'code',0)==404:delay=86400*3
            c.execute('update jobs set due=?,tries=tries+1,error=? where id=?',(now+delay,err,j['id']))
        print('retry',src,key,role,delay,err,flush=True)
    return True
def health(c):
    return {k:c.execute(sql).fetchone()[0] for k,sql in {
        'stale_indexes':"select count(*) from status where k like 'stale:%'",
        'stores':'select count(*) from stores','retry':"select count(*) from jobs where error!=''",
        'unconfirmed':'select count(*) from archive where ack=0','receipts':'select count(*) from archive where ack=1',
        'last_capture':'select max(stamp) from archive','eligible':'select count(*) from eligible',
        'pending_bytes':'select coalesce(sum(length(body)),0) from archive where ack=0'}.items()}
def run(cfg):
    path=Path(cfg['state']);path.mkdir(parents=True,exist_ok=True)
    lock=(path/'lock').open('a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    c=open_state(path/'collector.sqlite');http=Http()
    with c:plan(c,cfg)
    next_status=0;pending=0
    while True:
        if time.time()>=next_status:
            stats=health(c);pending=stats['pending_bytes']
            print(pack(stats),flush=True)
            with c:
                c.execute("insert or replace into status values('heartbeat',?)",(time.time(),))
                c.execute("delete from jobs where day!='' and day<? and due=1e12",((today()-dt.timedelta(days=max(62,cfg.get('lookback',7)+14))).isoformat(),))
            next_status=time.time()+60
        busy=send(c,transmit)
        if pending<cfg.get('max_pending',2000000000):busy=step(c,cfg,http) or busy
        if not busy:time.sleep(10)
if __name__=='__main__':run(json.loads(Path(sys.argv[1]).read_text()))
