"""Normalize verified labelled display records. No URL fetch, no guessed field mappings.
Structured inputs must be bound to an observed source identity and selected day by the acquisition adapter.
Do not treat this display layer as a raw-HTML parser."""
from datetime import date,timedelta
import re
from .extract import ana_named_display,display_row,require,unique_rows,integer
from .section_check import detail_tables
from .tables import minrepo_join

def anaslo(text,name,day):
 rows=ana_named_display(text,name,day)
 detail=detail_tables(text)
 keys=("machine_no","model","games","bb","rb","diff")
 require([[r[k] for k in keys] for r in rows]==[[r[k] for k in keys] for r in detail],"main/detail disagreement")
 return rows

def minrepo(base,supplements,expected_count=None):
 require(base.get('store') and base.get('day'),"identity")
 rows=minrepo_join(base,supplements)
 if expected_count is not None:require(type(expected_count) is int and len(rows)==expected_count,"whole-day count mismatch")
 return rows

def papimo(x):
 # Explicit selected date, not the update timestamp or the label 本日 alone.
 require(x['store'] and x['model'] and re.fullmatch(r'[0-9]+',x['unit']),"identity")
 require(date.fromisoformat(x['selected_day']).isoformat()==x['day'],"wrong selected date")
 require(x['is_slot'] is True,"not slot")
 a=x['current'];require(set(a)>={'BB回数','RB回数','総スタート'},"unrecognized labels")
 # Main repeated summary must agree with the selected-day row when present.
 if 'summary' in x:
  b=x['summary']
  for k in ('BB回数','RB回数','総スタート','差メダル','最大出メダル'):
   if k in a and k in b:require(integer(a[k],signed=k=='差メダル')==integer(b[k],signed=k=='差メダル'),"summary conflict")
 f={'機種名':x['model'],'台番号':x['unit'],'G数':a['総スタート'],'BB':a['BB回数'],'RB':a['RB回数']}
 if '差メダル' in a:f['差枚']=a['差メダル']
 r=display_row(f);r['signals'].update({k:a[k] for k in ('総スタート','最終スタート','差メダル','最大出メダル') if k in a})
 r['definition']='papimo_displayed_counters'
 # Maximum output is NOT net difference.
 return unique_rows([r])

def pmoba(x):
 require(x['store'] and x['model'] and re.fullmatch(r'[0-9]+',x['unit']),"identity")
 require(x['is_slot'] is True,"not slot")
 # This date must be extracted from the actual page, with independently resolved year.
 anchor=date.fromisoformat(x['page_day']);target=date.fromisoformat(x['day'])
 require(x['date_basis']=='explicit_page_day_year_resolved' and 0<=(anchor-target).days<=6,"ambiguous or unavailable day")
 delta=(anchor-target).days;label='今日' if delta==0 else '昨日' if delta==1 else str(delta)+'日前'
 a=x['blocks'][label];require(set(a)>={'BB','RB','累計スタート'},"unrecognized labels")
 f={'機種名':x['model'],'台番号':x['unit'],'G数':a['累計スタート'],'BB':a['BB'],'RB':a['RB']}
 # No net difference mapping until a source-specific actual net label is verified.
 r=display_row(f);r['signals'].update({k:a[k] for k in ('累計スタート','最大差玉','最大持玉','スタート','最終スタート','ART') if k in a})
 r['definition']='pmoba_displayed_counters_semantics_unverified'
 # The provider explicitly warns that displayed BB/RB may be different signals.
 for k in ('bb','rb'):
  if r[k] is not None:r['status'][k]='displayed_semantics_unverified'
 return unique_rows([r])

DECODERS={'anaslo':anaslo,'minrepo':minrepo,'papimo':papimo,'pmoba':pmoba}
