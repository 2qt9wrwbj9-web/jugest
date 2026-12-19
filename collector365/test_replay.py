"""Replay actual published captures through isolated receiver handler and normalizer."""
from check_live import *
from receiver_v3 import Handler,ThreadingHTTPServer
import threading,sys
from routes import target
def exercise_replay(folder,fixtures):
    raw=folder/'raw';norm=folder/'norm';state=folder/'state'
    c=open_state(state)
    with c:plan(c,cfg)
    key='pworld-70721';day='2026-12-14'
    jobs=[('anaslo','whole','https://ana-slo.com/2026-12-14-ジアス大船-data/','anaslo-day'),
        ('slorepo','day_index','https://www.slorepo.com/hall/1299/20261214/','slorepo-day'),
        ('slorepo','model','https://www.slorepo.com/hall/1299/20261214/kishu/?kishu=マイジャグラーVI','slorepo-model'),
        ('minrepo','whole','https://min-repo.com/3529667/?kishu=all','minrepo-whole'),
        ('minrepo','unit','https://min-repo.com/3529667/?num=2025','minrepo-unit')]
    for src,role,url,f in jobs:
        j=dict(src=src,store=key,day=day,role=role,url=clean(url))
        b=(fixtures/(f+'.html')).read_bytes()
        with c:
            dispatch(c,j,b,cfg)
            dispatch(c,j,b,cfg)
    counts=list(map(tuple,c.execute('select src,role,count(*),count(bb),count(diff) from observed group by 1,2')))
    print(counts)
    print('linked',list(map(tuple,c.execute("select src,count(*) from jobs where role='model' group by 1"))))
    assert not target('スマスロ ハナビ') and target('スターハナハナ-30')
    assert health(c)['unconfirmed']==4
    with closing(open_db(raw)) as db:
        from receiver_v3 import setup
        setup(db)
    def post(data):
        def save(user,obj,b):
            with closing(open_db(raw)) as conn:persist(conn,user,obj,b)
        code,ack=route_request('POST',PATH,'Bearer '+'a'*48,data,lambda token:'test',save)
        assert code==200,code
        return ack
    try:
        assert send(c,lambda data: (post(data),{})[1])
        assert health(c)['receipts']==0
        c.close();c=open_state(state)
        with c:c.execute('update archive set due=0')
        while send(c,post):pass
        print('after restart',health(c))
        assert health(c)['receipts']==4
        assert health(c)['eligible']==0
        assert c.execute('select count(*) from archive where body is not null').fetchone()[0]==0
        result=scan(raw,norm,[]);print('scan',result)
        assert result['decoded']==4 and result['rows']==759,result
        assert scan(raw,norm,[])['processed']==0
        with c:
            for no,rate in [('2025','20'),('2026','low')]:
                c.execute('insert into rates values(?,?,?,?,?)',(key,day,no,rate,'synthetic test only'))
        assert health(c)['eligible']==1
        assert c.execute('select unit from eligible').fetchone()[0]=='2025'
        with c:
            c.execute('update jobs set due=1e12')
            c.execute("update jobs set due=0 where src='anaslo'")
        def denied(url):raise Deferred('403',86400)
        assert step(c,cfg,denied)
        assert not step(c,cfg,denied)
        print('PASS duplicate, lost ack, restart, receiver, normalize, rate filter, 403 cooldown')
    finally:c.close()
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d:exercise_replay(Path(d),Path(sys.argv[1]))
