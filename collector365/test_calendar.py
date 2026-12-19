import tempfile
from unittest.mock import patch
from worker import *
from routes import directory
def simulate(folder):
    config={'regions':['神奈川県'],'lookback':7}
    key='pworld-70721'
    url='https://www.p-world.co.jp/kanagawa/halls'
    def card(k,name,rates):
        return f"""<div class="js-hallList-item"><h2 class="hallList-item-name">{name}</h2>
        <p class="js-hallList-item-address">神奈川県鎌倉市大船</p>
        <p class="js-hallList-item-url">https://{k}.p-world.jp</p>
        <p class="hallList-item-rates">{rates}</p></div>"""
    high='<span data-type="s">1000円/46枚</span>'
    low='<span data-type="s">1000円/200枚</span>'
    page=(card('70721','単価試験店',high)+card('12','併設試験店',high+low)+card('13','PIAテスト',high)).encode()
    stores,_,_=directory(page,url,'神奈川県')
    assert set(stores)=={key,'pworld-12'}
    assert stores[key]['rate_only'] and not stores['pworld-12']['rate_only']
    db=folder/'queue'
    source='https://ana-slo.com/'
    c=open_state(db)
    with c:plan(c,config)
    start=dt.date(2026,1,1)
    for i in range(366):
        d=start+dt.timedelta(days=i)
        if i%31==0:
            c.close();c=open_state(db)
            with c:plan(c,config)
        last=(d-dt.timedelta(days=1)).isoformat()
        with patch('worker.today',return_value=d),c:
            dispatch(c,dict(src='pworld',store='神奈川県',role='directory',url=url,day=''),page,config)
            if not i:continue
            index=dict(src='anaslo',store=key,role='index',day='',url=source)
            link=source+last+'-単価試験店-data/'
            html=('<a href="'+link+'">掲載</a>').encode()
            dispatch(c,index,html,config);dispatch(c,index,html,config)
            j=c.execute("select * from jobs where day=? and store=?",(last,key)).fetchone()
            assert j and j['role']=='whole'
            archive(c,j,html,[dict(machine_no='101',model='マイジャグラーV',games=100,bb=1,rb=0,diff=-10)])
            c.execute("update archive set ack=1 where day=?",(last,))
    assert health(c)['eligible']==365
    assert c.execute("select count(*) from jobs where day!=''").fetchone()[0]==365
    from gaps import report
    assert sum(row['eligible'] for row in report(c,'2026-12-31'))==1
    print('PASS 365 synthetic business days, 12 reopens after startup, duplicate discovery, single/mixed rate, PIA exclusion')
    c.close()
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d:simulate(Path(d))
