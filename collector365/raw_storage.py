"""Durable raw archive, shared schema with v2. No plan or network dependency."""
import sqlite3
def open_db(path):
 c=sqlite3.connect(path,timeout=15);c.execute('pragma journal_mode=WAL');c.execute('pragma synchronous=FULL');c.execute('pragma foreign_keys=ON')
 c.execute('''create table if not exists raw_receipts_v2(id text primary key,store text not null,day text not null,provider text not null,route text not null,role text not null,revision text not null,url text not null,media text not null,captured_at real not null,sha256 text not null,body blob not null,received_at real not null,unique(store,day,provider,route,role,url))''');c.commit();return c
