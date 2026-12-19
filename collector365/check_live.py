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
        if host=='slo-navi.com':print(host,len(decode_slona(b,url,'アビバ南足柄店','2026-11-18','11555')))
        if host=='ana-slo.com':print(host,len(ana_html(b,'ジアス大船','2026-12-14')))
    except Exception as e:print(host,type(e).__name__,str(e)[:120])
with ThreadPoolExecutor(4) as pool:list(pool.map(test,samples))
