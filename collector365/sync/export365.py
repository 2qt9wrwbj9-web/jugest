from pathlib import Path
import sqlite3,json,sys
p=Path.home()/'.local/share/jugest365/collector.sqlite'
db=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
db.execute('begin')
start=int(sys.argv[1])
end=db.execute('select max(rowid) from archive').fetchone()[0] or 0
if start>end: raise RuntimeError('source cursor changed')
end=min(start+1200,end)
print(json.dumps([start,end]))
for key,day,name,region in db.execute("""select a.store,a.day,s.name,s.region from archive a
join stores s on a.store=s.id where a.rowid>? and a.rowid<=? group by a.store,a.day""",(start,end)):
 rows=db.execute("""select o.unit,o.model,o.games,o.bb,o.rb,o.diff,o.src,coalesce(r.rate,'unknown'),a.digest
 from observed o join captures q on q.id=o.receipt join archive a on a.id=q.id
 left join rates r on r.store=o.store and r.day=o.day and r.unit=o.unit
 where o.store=? and o.day=? and o.games is not null and o.bb is not null and o.rb is not null
 order by cast(o.unit as integer),o.diff is null,case o.src when 'anaslo' then 0 when 'slorepo' then 1 when 'minrepo' then 2 else 3 end,o.stamp desc""",(key,day)).fetchall()
 if rows: print(json.dumps([key,day,name,region,rows],ensure_ascii=False))
print(json.dumps(['complete',end]))
