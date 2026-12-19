"""Extract actual published links, not guessed paths. Offline only.
Discovery candidates do not authorize requests. The caller binds a reviewed
store/page identity and must separately validate provider permission.
"""
from html.parser import HTMLParser
from urllib.parse import urlsplit,urljoin,parse_qs
import hashlib,json,re
from html_decode import Doc,day_title,norm,table,require
from adapters.extract import display_row,unique_rows
class Links(HTMLParser):
 def __init__(self,raw):
  super().__init__(convert_charrefs=True);self.a=None;self.out=[];self.ignore=0
  require(isinstance(raw,bytes) and 0<len(raw)<=8_000_000,'raw size')
  self.feed(raw.decode('utf-8-sig','strict'));self.close()
 def handle_starttag(self,t,attrs):
  if t in ('script','style','template'):self.ignore+=1
  if self.ignore:return
  if t=='a':
   require(self.a is None,'nested link')
   self.a=[dict(attrs).get('href',''),'']
 def handle_data(self,x):
  if not self.ignore and self.a is not None:self.a[1]+=x
 def handle_endtag(self,t):
  if t in ('script','style','template'):
   self.ignore=max(0,self.ignore-1);return
  if not self.ignore and t=='a' and self.a is not None:
   self.out.append(self.a);self.a=None

def safe(u):
 try:
  p=urlsplit(u)
  if p.scheme!='https' or not p.hostname or p.username is not None or p.password is not None or p.port not in (None,443) or p.fragment or '\\' in u or any(ord(c)<33 for c in u):return None
  return p
 except ValueError:return None
def published(raw,base):
 require(safe(base) is not None,'base')
 for href,label in Links(raw).out:
  if not href or '\\' in href or any(ord(c)<33 for c in href):continue
  u=urljoin(base,href);p=safe(u)
  if p:yield u,p,label.strip()
def candidate(raw,base,url,role,**fields):
 return dict(url=url,role=role,source_url=base,source_sha256=hashlib.sha256(raw).hexdigest(),dispatch_allowed=False,**fields)

def whole_tables(doc,required,heading):
 # A published all-unit table may be split into chunks or have repeated headers.
 # Do not choose a longest table or silently accept different schemas.
 groups=[]
 for t in doc.tables:
  if not t['rows'] or not heading(norm(t['heading'])):continue
  h=[norm(v) for v in t['rows'][0]]
  if not required<=set(h):continue
  require(not t['complex'] and len(h)==len(set(h)),'table layout')
  for row in t['rows'][1:]:
   require(len(row)==len(h),'row length')
   if [norm(v) for v in row]==h:continue
   groups.append(dict(zip(h,row)))
 require(groups,'no data table')
 return groups
def minrepo_base(raw,base,store,day):
 p=safe(base);require(p and p.hostname in ('min-repo.com','www.min-repo.com') and re.fullmatch(r'/[0-9]+/?',p.path) and parse_qs(p.query)=={'kishu':['all']},'source URL')
 doc=Doc(raw);day_title(day,store,doc)
 rows=whole_tables(doc,{'機種','台番','G数','差枚'},lambda h:h=='全台データ一覧')
 rows=unique_rows([display_row({'機種名':x['機種'],'台番号':x['台番'],'G数':x['G数'],'差枚':x['差枚']}) for x in rows])
 units={x['machine_no'] for x in rows};models={x['model'] for x in rows}
 unitlinks={};modellinks={}
 for u,q,label in published(raw,base):
  if q.hostname!=p.hostname or q.path.rstrip('/')!=p.path.rstrip('/'):continue
  params=parse_qs(q.query)
  if set(params)=={'num'} and len(params['num'])==1 and params['num'][0] in units and label==params['num'][0]:
   k=params['num'][0];require(k not in unitlinks or unitlinks[k]==u,'ambiguous unit URL');unitlinks[k]=u
  elif set(params)=={'kishu'} and len(params['kishu'])==1 and params['kishu'][0] in models and label==params['kishu'][0]:
   k=params['kishu'][0];require(k not in modellinks or modellinks[k]==u,'ambiguous model URL');modellinks[k]=u
 # Prefer one machine-model table over N unit pages, only where actually linked.
 # Never mark a missing link as a successful collection.
 return {'rows':rows,'model_candidates':[candidate(raw,base,v,'model',model=k,day=day) for k,v in sorted(modellinks.items())],
 'unit_candidates':[candidate(raw,base,v,'unit',unit=k,day=day) for k,v in sorted(unitlinks.items())],
 'missing_models':sorted(models-set(modellinks)),'missing_units':sorted(units-set(unitlinks))}
def minrepo_model(raw,base,store,day,model):
 p=safe(base);require(p and p.hostname in ('min-repo.com','www.min-repo.com') and re.fullmatch(r'/[0-9]+/?',p.path) and parse_qs(p.query)=={'kishu':[model]},'model URL')
 doc=Doc(raw);day_title(day,store,doc)
 rows=whole_tables(doc,{'台番','G数','差枚','BB','RB'},lambda h:h==norm(model+'データ一覧'))
 out=[]
 for i,x in enumerate(rows):
  if norm(x['台番'])=='平均':
   require(i==len(rows)-1,'average not final');continue
  out.append(display_row({'機種名':model,'台番号':x['台番'],'G数':x['G数'],'差枚':x['差枚'],'BB':x['BB'],'RB':x['RB']}))
 return unique_rows(out)
def papimo_models(raw,base,store,hall_id):
 p=safe(base);require(p and p.hostname=='papimo.jp' and not p.query,'source URL')
 m=re.fullmatch(r'/h/([0-9]+)/hit/index_machine/(1-[0-9]+-[0-9]+)/?',p.path)
 require(m and m[1]==hall_id,'hall/rate')
 doc=Doc(raw);require(norm(doc.title)==norm(store+' - パチスロ機種一覧 - 大当り情報'),'identity')
 result={}
 for u,q,label in published(raw,base):
  if q.hostname!=p.hostname or q.query:continue
  a=re.fullmatch(r'/h/([0-9]+)/hit/index_sort/([0-9]+)/([^/]+)/?',q.path)
  if not a or a[1]!=hall_id or a[3]!=m[2]:continue
  v=re.fullmatch(r'(.+?)\s*([0-9]+)台',label)
  if not v:continue
  n=int(v[2]);require(1<=n<=2000,'model count')
  k=a[2];x=candidate(raw,base,u,'model_index',model=v[1].strip(),reported_count=n,rate_key=m[2],model_key=k)
  require(k not in result or result[k]==x,'model conflict');result[k]=x
 require(result,'no model links')
 return list(result.values())
def papimo_units(raw,base,store,hall_id,model,expected_count):
 p=safe(base);require(p and p.hostname=='papimo.jp' and not p.query,'source URL')
 m=re.fullmatch(r'/h/([0-9]+)/hit/index_sort/([0-9]+)/(1-[0-9]+-[0-9]+)/?',p.path)
 require(m and m[1]==hall_id,'hall/rate')
 doc=Doc(raw);require(norm(doc.title)==norm(store+' - '+model+' - 大当り情報'),'identity')
 rows=table(doc,{'台番','BB回数','RB回数','総スタート'})
 units={x['台番'] for x in rows}
 require(len(units)==len(rows)==expected_count and all(re.fullmatch('[0-9]+',u) for u in units) and len({int(u) for u in units})==len(units),'roster mismatch')
 result={}
 for u,q,label in published(raw,base):
  if q.hostname!=p.hostname or q.query:continue
  a=re.fullmatch(r'/h/([0-9]+)/hit/view/([0-9]+)/?',q.path)
  if not a or a[1]!=hall_id:continue
  k=label.removesuffix('番台').strip()
  if k not in units or int(a[2])!=int(k):continue
  x=candidate(raw,base,u,'unit_index',unit=k,model=model,rate_key=m[3],model_key=m[2])
  require(k not in result or result[k]==x,'unit conflict');result[k]=x
 return {'candidates':list(result.values()),'missing_units':sorted(units-set(result)),'scope':'current_published_model_roster_not_historical'}
