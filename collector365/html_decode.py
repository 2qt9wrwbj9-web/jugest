"""Offline decoding of source-specific HTML tables.
The page shape is based on published display and existing launcher evidence.
Actual HTTP originals are required for production qualification.
No fetching, no guessed URL enumeration, no scripts executed.
"""
import re,unicodedata
from datetime import date,timedelta
from html.parser import HTMLParser
from urllib.parse import urlsplit,parse_qs,unquote
from adapters.extract import display_row,require,unique_rows,integer
from adapters.providers import minrepo

def norm(x):
 return re.sub(r'\s+','',unicodedata.normalize('NFKC',x))
def txt(x):return ' '.join(x.split())
class Doc(HTMLParser):
 def __init__(self,raw):
  require(isinstance(raw,bytes) and 0<len(raw)<=8_000_000,'HTML size')
  super().__init__(convert_charrefs=True)
  self.title='';self.title_on=False;self.ignore=0;self.words=[];self.tables=[];self.heading='';self.h=None;self.stack=[]
  self.feed(raw.decode('utf-8-sig','strict'));self.close()
  require(not self.stack,'unclosed table')
 def handle_starttag(self,tag,attrs):
  if tag in ('script','style','template'):self.ignore+=1
  if self.ignore:return
  if tag=='title':self.title_on=True
  elif tag in ('h1','h2','h3','h4','h5','h6'):self.h=[]
  elif tag=='table':
   self.stack.append({'rows':[],'row':None,'cell':None,'heading':self.heading,'complex':False})
  elif self.stack:
   t=self.stack[-1]
   if tag=='tr':
    require(t['row'] is None,'nested row');t['row']=[]
   elif tag in ('td','th') and t['row'] is not None:
    require(t['cell'] is None,'nested cell');t['cell']=[]
    a=dict(attrs)
    if a.get('rowspan','1')!='1' or a.get('colspan','1')!='1':t['complex']=True
   elif tag=='br' and t['cell'] is not None:t['cell'].append(' ')
 def handle_data(self,s):
  if self.ignore:return
  if self.title_on:self.title+=s
  if self.h is not None:self.h.append(s)
  if s.strip():self.words.append(s)
  if self.stack and self.stack[-1]['cell'] is not None:self.stack[-1]['cell'].append(s)
 def handle_endtag(self,tag):
  if tag in ('script','style','template'):
   self.ignore=max(0,self.ignore-1);return
  if self.ignore:return
  if tag=='title':self.title_on=False
  elif tag in ('h1','h2','h3','h4','h5','h6') and self.h is not None:
   self.heading=txt(''.join(self.h));self.h=None
  elif self.stack:
   t=self.stack[-1]
   if tag in ('td','th') and t['cell'] is not None:
    t['row'].append(txt(''.join(t['cell'])));t['cell']=None
   elif tag=='tr' and t['row'] is not None:
    require(t['cell'] is None,'unclosed cell')
    if t['row']:t['rows'].append(t['row'])
    t['row']=None
   elif tag=='table':
    require(t['row'] is None and t['cell'] is None,'unclosed row')
    self.tables.append(self.stack.pop())
 @property
 def text(self):return '\n'.join(self.words)
def table(doc,required,heading=None):
 candidates=[]
 for t in doc.tables:
  if not t['rows']:continue
  h=[norm(x) for x in t['rows'][0]]
  if required<=set(h) and (heading is None or heading(norm(t['heading']))):
   require(not t['complex'] and len(set(h))==len(h),'ambiguous table layout')
   require(all(len(r)==len(h) for r in t['rows'][1:]),'ragged table')
   candidates.append([dict(zip(h,r)) for r in t['rows'][1:]])
 require(len(candidates)==1,'missing or ambiguous table')
 require(candidates[0],'empty table')
 return candidates[0]
def day_title(day,name,doc):
 d=date.fromisoformat(day)
 label=f'{d.month}/{d.day}({"月火水木金土日"[d.weekday()]}) {name}'
 require(norm(doc.title.split(' | ',1)[0])==norm(label),'business day/store mismatch')
 # publication year alone is insufficient across New Year. Require an observed
 # dated publication marker, and only allow same day or next two days.
 years=[]
 for y,m,n in re.findall(r'(20\d\d)年\s*(\d{1,2})月\s*(\d{1,2})日',doc.text):
  try:years.append(date(int(y),int(m),int(n)))
  except ValueError:pass
 require(len(set(years))==1 and d<=years[0]<=d+timedelta(days=2),'year/publication not established')

def ana_html(raw,store,day):
 doc=Doc(raw);d=date.fromisoformat(day)
 require(norm(doc.title.split(' - ',1)[0])==norm(f'{d:%Y/%m/%d} {store} データまとめ'),'store/date')
 rows=table(doc,{'機種名','台番号','G数','BB','RB'},lambda h:h=='全データ一覧')
 return unique_rows([display_row(r) for r in rows])

def minrepo_whole(raw,store,day):
 doc=Doc(raw);day_title(day,store,doc)
 rows=table(doc,{'機種','台番','G数','差枚'},lambda h:h=='全台データ一覧')
 return {'store':store,'day':day,'rows':[{'機種名':r['機種'],'台番':r['台番'],'G数':r['G数'],'差枚':r['差枚']} for r in rows]}

def minrepo_unit(raw,store,day,unit,verified_models=None):
 doc=Doc(raw);day_title(day,store,doc)
 require(re.fullmatch(r'[0-9]+',unit) is not None,'unit')
 a=table(doc,{'機種','差枚','G数'},lambda h:h==unit+'番台')
 b=table(doc,{'BB','RB'},lambda h:h==unit+'番台')
 require(len(a)==len(b)==1,'summary count')
 model=a[0]['機種'];d=date.fromisoformat(day)
 cur=display_row({'機種名':model,'台番号':unit,'G数':a[0]['G数'],'差枚':a[0]['差枚'],'BB':b[0]['BB'],'RB':b[0]['RB']})
 history=table(doc,{'日付','差枚','G数','BB','RB'},lambda h:h==unit+'番台過去10日間データ')
 require(len(history)<=10,'history length')
 out={day:cur};unresolved={}
 previous=d
 for r in history:
  m=re.fullmatch(r'(\d{1,2})/(\d{1,2})\(([月火水木金土日])\)',norm(r['日付']))
  require(m is not None,'history date')
  dates=[d-timedelta(days=i) for i in range(1,11) if ((d-timedelta(days=i)).month,(d-timedelta(days=i)).day)==(int(m[1]),int(m[2]))]
  require(len(dates)==1 and dates[0]<previous and '月火水木金土日'[dates[0].weekday()]==m[3],'history day conflict')
  dt=dates[0];previous=dt;k=dt.isoformat()
  # History contains no historical model column. Do not inherit today's model.
  f={'台番号':unit,'G数':r['G数'],'差枚':r['差枚'],'BB':r['BB'],'RB':r['RB']}
  historical=(verified_models or {}).get(k)
  if historical:
   out[k]=display_row(dict(f,機種名=historical))
  else:
   unresolved[k]={'unit':unit,'model':None,'games':integer(f['G数']),'diff':integer(f['差枚'],signed=True),'bb':integer(f['BB']),'rb':integer(f['RB']),'reason':'historical_model_unverified'}
 return {'rows':out,'unresolved_history':unresolved}

def papimo_html(raw,url,store,day,unit,model,hall_id,verified_models=None):
 p=urlsplit(url)
 require(p.scheme=='https' and p.hostname=='papimo.jp' and p.username is None and p.password is None and not p.query and not p.fragment and p.port in (None,443),'source URL')
 m=re.fullmatch(r'/h/(\d+)/hit/view/(\d+)/(\d{8})/?',p.path)
 require(m is not None and m[1]==hall_id and int(m[2])==int(unit) and m[3]==day.replace('-',''),'url identity')
 doc=Doc(raw)
 require(norm(doc.title)==norm(store+' - '+model+' - 大当り情報'),'store/model')
 require(any(norm(w)==norm(unit+'番台') for w in doc.words),'unit')
 d=date.fromisoformat(day)
 # A standalone selected-day label must exist; never infer from updated-at.
 require(any(norm(w)==d.strftime('%Y/%m/%d') for w in doc.words),'selected day not shown')
 rows=table(doc,{'BB回数','RB回数','総スタート',''},None)
 require(1<=len(rows)<=7,'history length')
 out={};unresolved={};missing=[]
 for i,r in enumerate(rows):
  require(norm(r[''])==('本日' if i==0 else str(i)+'日前'),'history order')
  k=(d-timedelta(days=i)).isoformat()
  values={a:integer(r[b],signed=a=='diff') if b in r else None for a,b in [('games','総スタート'),('bb','BB回数'),('rb','RB回数'),('diff','差メダル')]}
  if all(values[f] is None for f in ('games','bb','rb')):
   missing.append(k);continue
  historical=model if i==0 else (verified_models or {}).get(k)
  if not historical:
   unresolved[k]={'unit':unit,'model':None,**values,'reason':'historical_model_unverified'};continue
  f={'機種名':historical,'台番号':unit,'G数':r['総スタート'],'BB':r['BB回数'],'RB':r['RB回数']}
  if '差メダル' in r:f['差枚']=r['差メダル']
  row=display_row(f)
  row['signals'].update({x:r[x] for x in ('最大出メダル','最終スタート','総スタート','差メダル') if x in r})
  row['definition']='papimo_displayed_counters'
  out[k]=row
 return {'rows':out,'unresolved_history':unresolved,'missing_days':missing}

def pmoba_html(raw,url,store,anchor_day,unit,model,*,verified_year,verified_models=None):
 # The site shows month/day, not year. An independently established year is
 # mandatory (e.g. an authorized live capture with matching local date).
 p=urlsplit(url)
 require(p.scheme=='https' and p.hostname and p.hostname.endswith('.p-moba.net') and p.username is None and p.password is None and p.port in (None,443) and not p.fragment and p.path=='/game_ctm_machine_detail.php' and parse_qs(p.query)=={'id':[unit]},'URL identity')
 d=date.fromisoformat(anchor_day)
 require(type(verified_year) is int and d.year==verified_year,'unverified year')
 doc=Doc(raw)
 require(norm(doc.title.split('：',1)[0]).startswith(norm(model)) and norm(doc.title.split('：',1)[-1])==norm(store+'｜設置台詳細'),'title identity')
 require(any(re.fullmatch(re.escape(unit)+'番台.*スロット',norm(w)) for w in doc.words),'unit/slot identity')
 require(any(norm(w)==norm(f'本日の大当り履歴詳細({d:%m}月{d:%d}日)') for w in doc.words),'page date')
 out={};unresolved={};missing=[]
 for i in range(7):
  label='今日' if i==0 else '昨日' if i==1 else f'{i}日前'
  a=table(doc,{'BB','RB'},lambda h:h==label)
  b=table(doc,{'最大持玉','累計スタート'},lambda h:h==label)
  require(len(a)==len(b)==1,'multiple units')
  x=a[0]|b[0];k=(d-timedelta(days=i)).isoformat()
  vals={f:integer(x[h]) for f,h in [('games','累計スタート'),('bb','BB'),('rb','RB')]}
  if all(v is None for v in vals.values()):missing.append(k);continue
  historical=model if i==0 else (verified_models or {}).get(k)
  if not historical:
   unresolved[k]={'unit':unit,'model':None,**vals,'diff':None,'reason':'historical_model_unverified'};continue
  row=display_row({'機種名':historical,'台番号':unit,'G数':x['累計スタート'],'BB':x['BB'],'RB':x['RB']})
  row['signals'].update({'最大持玉':x['最大持玉']})
  row['definition']='pmoba_displayed_counters_semantics_unverified'
  for f in ('bb','rb'):
   if row[f] is not None:row['status'][f]='displayed_semantics_unverified'
  out[k]=row
 return {'rows':out,'unresolved_history':unresolved,'missing_days':missing}
