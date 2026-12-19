"""Decode an explicitly reviewed Slonavi daily table. No network access."""
import re,datetime as dt
from urllib.parse import urlsplit
from html_decode import Doc,norm
from adapters.extract import display_row,unique_rows,require
def decode_slona(body,url,store,day,provider_id):
 u=urlsplit(url)
 require(u.scheme=='https' and u.hostname=='slo-navi.com' and not u.query and not u.fragment and not u.username and not u.password and u.port in (None,443),'URL origin')
 require(isinstance(provider_id,str) and re.fullmatch(r'[0-9]+',provider_id) and u.path==f'/data/{day}-{provider_id}/','store/day URL')
 d=dt.date.fromisoformat(day);doc=Doc(body)
 match=re.match(r'^(\d{4})/(\d{1,2})/(\d{1,2})(?:\(([月火水木金土日])\))?\s+(.+?)(?:｜|$)',doc.title)
 require(match and dt.date(*map(int,match.groups()[:3]))==d and (not match[4] or match[4]=='月火水木金土日'[d.weekday()]) and norm(match[5])==norm(store),'store/day title')
 need={'機種名','台番号','G数','差枚','BB','RB'}
 tables=[]
 for t in doc.tables:
  if not t['rows']:continue
  h=[norm(x) for x in t['rows'][0]]
  if not need<=set(h):continue
  require(not t['complex'] and len(set(h))==len(h),'table shape')
  require(all(len(x)==len(h) for x in t['rows'][1:]),'ragged')
  tables.append((h,t['rows'][1:]))
 require(tables,'missing daily table')
 tables.sort(key=lambda t:len(t[1]),reverse=True)
 def as_rows(h,rows):
  return [display_row(dict(zip(h,x))) for x in rows if re.fullmatch('[0-9]+',x[h.index('台番号')])]
 out=unique_rows(as_rows(*tables[0]))
 base={r['machine_no']:r for r in out}
 for h,rows in tables[1:]:
  for r in as_rows(h,rows):
   require(base.get(r['machine_no'])==r,'conflicting secondary table')
 return out
