import re, json, html, datetime as dt, urllib.parse as u
from pathlib import Path
from discover import published,minrepo_base,minrepo_model
from html_decode import norm,ana_html,minrepo_unit,Doc
from normalizer import slorepo_model,require
from net import clean
from slonavi_decode import decode_slona
REGIONS=json.loads(Path(__file__).with_name('regions.json').read_text())
def target(model):
    return bool(re.search('ジャグラー|ハナハナ|JUGGLER|HANA[- ]?HANA',norm(model).upper()))
def plain(x):
    return ' '.join(html.unescape(re.sub('<[^>]+>','',x)).split())
def directory(body,url,region):
    prefix='https://www.p-world.co.jp/'+REGIONS[region]+'/halls'
    require(url.split('?')[0]==prefix,'region')
    s=body.decode('utf8')
    cards=re.split(r'''<div\b[^>]*class=["'][^"']*\bjs-hallList-item\b[^"']*["'][^>]*>''',s)[1:]
    out={}
    for card in cards:
        def field(tag,key):
            m=re.search(fr'''<{tag}\b[^>]*class=["'][^"']*\b{key}\b[^"']*["'][^>]*>(.*?)</{tag}>''',card,re.S)
            return plain(re.sub(r'<a\b[^>]*>.*?</a>','',m[1],flags=re.S) if 'address' in key else m[1]) if m else ''
        name=field('h2','hallList-item-name')
        addr=field('p','js-hallList-item-address')
        key=re.fullmatch(r'https://([a-zA-Z0-9-]+)\.p-world\.jp/?',field('p','js-hallList-item-url'))
        if not name or not key or not addr.startswith(region):continue
        if re.match('PIA|ピア(?:横浜|大船|川崎|町田|上野|池袋)',norm(name).upper()):continue
        rates=[norm(plain(v)) for v in re.findall(r'''<span\s+[^>]*data-type=["']s["'][^>]*>(.*?)</span>''',card,re.S)]
        def high(v):
            m=re.fullmatch(r'(\d+)円/(\d+)枚',v)
            return bool(m and int(m[2]) and 20<=int(m[1])/int(m[2])<22) or v in ('20','20円')
        out['pworld-'+key[1].lower()]=dict(name=name,address=addr,region=region,
            rate_only=bool(rates) and all(map(high,rates)),rates=rates,evidence=url)
    require(out,'empty directory')
    nxt=next((clean(x) for x,p,t in published(body,url) if x.split('?')[0]==prefix and x!=url and norm(t) in ('次へ','次へ>','次のページ')),None)
    return out,nxt,len(cards)
def indexes(store):
    region=store['region'];name=u.quote(store['name'],safe='')
    return {'slonavi':store.get('slonavi') or 'https://slo-navi.com/'+REGIONS[region]+'/', 'anaslo':clean('https://ana-slo.com/ホールデータ/'+region+'/'+name+'-データ一覧/'),
            'minrepo':'https://min-repo.com/tag/'+name+'/',
            'slorepo':store.get('slorepo') or 'https://www.slorepo.com/prefecture/?prefecture='+u.quote(region)}
def hall(body,url,name):
    matches={clean(x) for x,p,t in published(body,url) if p.netloc=='www.slorepo.com' and norm(t)==norm(name)
        and re.fullmatch(r'/(?:hall/\d+|hole/[0-9a-fA-F]+code)/',p.path) and not p.query}
    require(len(matches)==1,'missing or ambiguous hall')
    return matches.pop()
def days(src,body,url,name,window):
    result={};root=u.urlsplit(url)
    for x,p,t in published(body,url):
        if p.netloc!=root.netloc or p.query:continue
        path=u.unquote(p.path);label=norm(t)
        for day in window:
            d=dt.date.fromisoformat(day)
            if src=='slonavi':
                m=re.fullmatch('/hall/([0-9]+)/',root.path)
                if not m or path!='/data/'+day+'-'+m[1]+'/':continue
            elif src=='anaslo':
                if norm(path)!=norm('/'+day+'-'+name+'-data/'):continue
            elif src=='slorepo':
                if path.rstrip('/')!=root.path+d.strftime('%Y%m%d'):continue
                x=x.rstrip('/')+'/'
            elif src=='minrepo':
                if not re.fullmatch('/[0-9]+/',path):continue
                weekday='月火水木金土日'[d.weekday()]
                if not re.fullmatch(fr'(?:{d.year}[/.-])?0?{d.month}[/.-]0?{d.day}\({weekday}\)(?:{re.escape(norm(name))})?',label) and label not in (day,day.replace('-','/')):continue
                x+='?kishu=all'
            else:continue
            require(day not in result or result[day]==clean(x),'ambiguous day')
            result[day]=clean(x)
    return result
def parse(src,body,url,name,day,role):
    p=u.urlsplit(url);q=u.parse_qs(p.query);children=[]
    if src=='anaslo':rows=ana_html(body,name,day)
    elif src=='slonavi':
        rows=decode_slona(body,url,name,day,p.path.rstrip('/').split('-')[-1])
    elif src=='slorepo' and role=='day_index':
        require(norm(Doc(body).title)==norm(name) and p.path.endswith('/'+day.replace('-','')+'/'),'hall identity')
        rows=[]
        for x,a,t in published(body,url):
            v=u.parse_qs(a.query)
            if a.netloc==p.netloc and a.path==p.path+'kishu/' and list(v)==['kishu'] and len(v['kishu'])==1 and target(v['kishu'][0]):
                children.append(('model',clean(x)))
        require(children,'no target links')
    elif src=='slorepo':rows=slorepo_model(body,url,name,day,q['kishu'][0])
    elif role=='whole':
        info=minrepo_base(body,url,name,day);rows=info['rows']
        covered=set()
        for a in info['model_candidates']:
            if target(a['model']):
                children.append(('model',clean(a['url'])));covered.add(a['model'])
        missing={r['machine_no'] for r in rows if target(r['model']) and r['model'] not in covered}
        children.extend(('unit',clean(a['url'])) for a in info['unit_candidates'] if a['unit'] in missing)
    elif role=='model':rows=minrepo_model(body,url,name,day,q['kishu'][0])
    else:rows=[minrepo_unit(body,name,day,q['num'][0])['rows'][day]]
    return [r for r in rows if target(r['model'])],sorted(set(children))

def report_links(body,url,name,day):
    from html_decode import day_title
    day_title(day,name,Doc(body))
    base=u.urlsplit(url)
    links=set()
    for x,p,t in published(body,url):
        q=u.parse_qs(p.query)
        if p.netloc==base.netloc and p.path==base.path and list(q)==['kishu'] and len(q['kishu'])==1 and target(q['kishu'][0]):
            links.add(('model',clean(x)))
    require(links,'no published model links')
    return sorted(links)
