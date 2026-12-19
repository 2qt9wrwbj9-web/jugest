from routes import *
from net import Http,ThreadPoolExecutor
import re
from slonavi_decode import decode_slona
from html_decode import ana_html
http=Http()
samples=['https://www.p-world.co.jp/kanagawa/halls','https://ana-slo.com/2026-12-14-ジアス大船-data/',
'https://min-repo.com/tag/ジアス大船/','https://www.slorepo.com/hall/1299/',
'https://slo-navi.com/data/2026-11-18-11555/','https://papimo.jp/h/00031568/hit/view/663',
'https://presas.p-moba.net/s/game_machine_detail.php?id=172','https://www.pscube.jp/h/a702002/',
'https://www.maruhan.co.jp/app/','https://daidata.goraggio.com/100963']
def test(url):
    host=url.split('/')[2]
    try:
        b=http(url)
        print(host,'received',len(b),re.findall('<title>(.*?)</title>',b.decode('utf8','replace'))[:1])
        if host=='slo-navi.com':
            import collections
            print('headers',collections.Counter(tuple(t['rows'][0]) for t in Doc(b).tables if t['rows']).most_common(8))
            print('example',[(t['heading'],len(t['rows']),t['rows'][:2]) for t in Doc(b).tables if len(t['rows'])>4][:3])
            print(host,len(decode_slona(b,url,'アビバ南足柄店','2026-11-18','11555')))
        if host=='www.p-world.co.jp':
            out,nxt,count=directory(b,clean(url),'神奈川県')
            cards=re.split(r'<div[^>]*class="[^"]*js-hallList-item[^"]*"[^>]*>',b.decode())[1:]
            print('examples',[(plain(v[:1800])[:180]) for v in cards if '.p-world.jp' not in v or not any(a['name'] in v[:2200] for a in out.values())][:3])
            print('directory',len(out),count,nxt)
        if host=='min-repo.com':
            window=[(dt.date.today()-dt.timedelta(days=i)).isoformat() for i in range(1,9)]
            plan=days('minrepo',b,clean(url),'ジアス大船',window)
            print('days',plan,[(p.path,t) for _,p,t in published(b,clean(url)) if re.fullmatch('/[0-9]+/',p.path)][:3])
            if plan:
                day=max(plan);link=plan[day]
                print('daily',link)
                daily=http(link,12000000)
                print('body',len(daily),daily[:65])
                rows,kids=parse('minrepo',daily,link,'ジアス大船',day,'whole')
                print('minrepo targets',len(rows),len(kids))
                for role,x in kids[:1]:
                    rr,_=parse('minrepo',http(x),x,'ジアス大船',day,role)
                    print('model',len(rr),rr[0])
        if host=='ana-slo.com':print(host,len(ana_html(b,'ジアス大船','2026-12-14')))
    except Exception as e:print(host,type(e).__name__,str(e)[:120])
with ThreadPoolExecutor(4) as pool:list(pool.map(test,[samples[i] for i in (0,2,4)]))
