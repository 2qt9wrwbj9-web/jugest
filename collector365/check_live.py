import tempfile,os
from worker import *
from receiver_v3 import persist
from raw_storage import open_db
from receive_only import route_request
from normalizer import scan
from contextlib import closing
from routes import target
cfg=json.loads(Path(__file__).with_name('config.json').read_text())
def exercise(folder):
    c=open_state(folder/'state')
    with c:plan(c,cfg)
    raw=folder/'raw';norm=folder/'norm'
    def post(data):
        def save(user,obj,b):
            with closing(open_db(raw)) as conn:persist(conn,user,obj,b)
        code,ack=route_request('POST',PATH,'Bearer '+'a'*48,data,lambda t:'test',save)
        assert code==200,code
        return ack
    http=Http()
    for src,key in [('slonavi','pworld-55949'),('minrepo','pworld-70721')]:
        try:
            j=c.execute("select * from jobs where src=? and store=? and role='index'",(src,key)).fetchone()
            from routes import Doc,published
            page=http(j['url'])
            print(src,Doc(page).title,[(p.path,t) for x,p,t in published(page,j['url']) if '/data/' in p.path][:4])
            try:
                with c:dispatch(c,j,page,cfg)
            except ValueError:
                if src!='slonavi':raise
                links=days(src,page,j['url'],'アビバ南足柄店',[(today()-dt.timedelta(days=i)).isoformat() for i in range(1,62)])
                d=max(links)
                with c:put(c,src,key,d,'whole',links[d])
                print('historical public control')
            j=c.execute("select * from jobs where src=? and store=? and role='whole' order by day desc",(src,key)).fetchone()
            assert j,'no dated report'
            print(src,j['day'],j['url'])
            if src=='minrepo':
                j=dict(j);j.update(role='report',url=j['url'].split('?')[0])
            try:b=http(j['url'])
            except ValueError:raise
            print(src,Doc(b).title,len(b))
            if src=='minrepo':print('report models',[(p.query[:60],t) for x,p,t in published(b,j['url']) if p.query.startswith('kishu=')][:2])
            with c:dispatch(c,j,b,cfg)
            child=c.execute("select * from jobs where src=? and role='model' order by day desc",(src,)).fetchone()
            if child:
                with c:dispatch(c,child,http(child['url']),cfg)
        except Exception as e:print(src,type(e).__name__,str(e)[:150])
    while send(c,post):pass
    print(health(c))
    print('counts',list(map(tuple,c.execute("select src,day,role,count(*),count(bb),count(diff) from observed group by 1,2,3"))))
    if raw.exists():
        result=scan(raw,norm,[])
        print('normalized',result)
        assert result['decoded']>0 and not result['held']
    else:raise AssertionError('no live receipts')
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as td:exercise(Path(td))
