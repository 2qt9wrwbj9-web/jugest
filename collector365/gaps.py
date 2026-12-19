"""Report exact gaps for a selected business day. No writes or network access."""
import sys,sqlite3,json,datetime as dt
from pathlib import Path
from worker import today
def report(c,day):
    rows=c.execute("""
    with metrics as (
      select o.store,unit,max(games is not null and bb is not null and rb is not null and diff is not null) as complete
      from observed o join archive a on a.id=o.receipt
      where o.day=? and a.ack=1 group by o.store,unit
    ), total as (
      select store,count(*) as units,sum(complete) as full from metrics group by store
    ), rated as (
      select store,count(*) as n from eligible where day=? group by store
    )
    select s.region,s.name,s.id,coalesce(t.units,0),coalesce(t.full,0),coalesce(e.n,0)
    from stores s left join total t on s.id=t.store left join rated e on s.id=e.store
    order by s.region,s.name""",(day,day))
    for region,name,key,units,full,eligible in rows:
        yield dict(region=region,store=name,key=key,date=day,observed=units,all_fields=full,eligible=eligible)
if __name__=='__main__':
    db=sqlite3.connect(Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True)
    day=dt.date.fromisoformat(sys.argv[2]) if len(sys.argv)>2 else today()-dt.timedelta(days=1)
    for row in report(db,day.isoformat()):print(json.dumps(row,ensure_ascii=False))
