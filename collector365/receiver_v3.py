"""New receive-only service, uses existing raw_receipts_v2 table. No provider requests."""
import argparse, hmac, json, re, sqlite3, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import closing
from raw_storage import open_db
from receive_only import route_request, Conflict, normalized, MAX_REQUEST

def setup(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS raw_store_identity_v3(
        store TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS raw_context_v3(
        raw_id TEXT PRIMARY KEY REFERENCES raw_receipts_v2(id),
        name TEXT NOT NULL, address TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS raw_alias_v3(
        id TEXT PRIMARY KEY, raw_id TEXT NOT NULL REFERENCES raw_receipts_v2(id),
        sha256 TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS raw_versions_v3(
        id TEXT PRIMARY KEY, original_id TEXT NOT NULL REFERENCES raw_receipts_v2(id),
        store TEXT NOT NULL, day TEXT NOT NULL, provider TEXT NOT NULL, route TEXT NOT NULL,
        role TEXT NOT NULL, revision TEXT NOT NULL, url TEXT NOT NULL, media TEXT NOT NULL,
        captured_at REAL NOT NULL, sha256 TEXT NOT NULL, body BLOB NOT NULL,
        received_at REAL NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL,
        UNIQUE(original_id,sha256));
    """)

def persist(c, principal, obj, body):
    p = obj["raw"]
    name, addr = obj["storeName"], obj["storeAddress"]
    record = (p["id"],p["store"],p["date"],p["provider"],p["route"],p.get("role","whole"),p["revision"],p["url"],p["media"],p["capturedAt"],p["sha256"],body)
    setup(c)
    with c:
        c.execute("BEGIN IMMEDIATE")
        identity = c.execute("SELECT name,address FROM raw_store_identity_v3 WHERE store=?", (p["store"],)).fetchone()
        if identity and tuple(map(normalized,identity)) != (normalized(name),normalized(addr)):
            raise Conflict("store identity changed")
        alias = c.execute("SELECT raw_id,sha256 FROM raw_alias_v3 WHERE id=?", (p["id"],)).fetchone()
        old = c.execute("SELECT id,store,day,provider,route,role,revision,url,media,captured_at,sha256,body FROM raw_receipts_v2 WHERE id=? OR (store=? AND day=? AND provider=? AND route=? AND role=? AND url=?)",
                        (p["id"],p["store"],p["date"],p["provider"],p["route"],p.get("role","whole"),p["url"])).fetchall()
        if old:
            if len(old)!=1:raise Conflict("ambiguous original")
            prev=old[0]
            if prev[1:6]!=record[1:6] or prev[7:9]!=record[7:9]:
                raise Conflict("conflicting original identity")
            if prev[0]==p["id"] and prev!=record:raise Conflict("ticket metadata changed")
            canonical_id=prev[0]
            if alias and alias!=(canonical_id,p["sha256"]):raise Conflict("alias mismatch")
            ctx=c.execute("SELECT name,address FROM raw_context_v3 WHERE raw_id=?",(canonical_id,)).fetchone()
            if ctx and tuple(map(normalized,ctx))!=(normalized(name),normalized(addr)):raise Conflict("context mismatch")
            if prev[10]==record[10]:
                if prev[11]!=record[11]:raise Conflict("digest collision")
            else:
                # Source page changed. Keep both byte-for-byte versions, not a replacement.
                variant=c.execute("SELECT id,store,day,provider,route,role,revision,url,media,captured_at,sha256,body FROM raw_versions_v3 WHERE original_id=? AND sha256=?",(canonical_id,p["sha256"])).fetchone()
                if variant:
                    if variant[1:6]!=record[1:6] or variant[7:9]!=record[7:9] or variant[10:]!=record[10:]:
                        raise Conflict("version identity mismatch")
                    if variant[0]==p["id"] and variant!=record:raise Conflict("version ticket metadata changed")
                else:
                    if alias:raise Conflict("missing aliased version")
                    c.execute("INSERT INTO raw_versions_v3 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                              (record[0],canonical_id)+record[1:]+(time.time(),name,addr))
        else:
            if alias:raise Conflict("alias already used")
            c.execute("INSERT INTO raw_receipts_v2 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",record+(time.time(),))
            canonical_id=p["id"]
        if alias and alias!=(canonical_id,p["sha256"]):raise Conflict("alias mismatch")
        ctx=c.execute("SELECT name,address FROM raw_context_v3 WHERE raw_id=?",(canonical_id,)).fetchone()
        if ctx and tuple(map(normalized,ctx))!=(normalized(name),normalized(addr)):raise Conflict("context mismatch")
        c.execute("INSERT OR IGNORE INTO raw_store_identity_v3 VALUES(?,?,?)",(p["store"],name,addr))
        c.execute("INSERT OR IGNORE INTO raw_context_v3 VALUES(?,?,?)",(canonical_id,name,addr))
        c.execute("INSERT OR IGNORE INTO raw_alias_v3 VALUES(?,?,?)",(p["id"],canonical_id,p["sha256"]))

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,status,obj):
        body=json.dumps(obj,separators=(",",":")).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.end_headers();self.wfile.write(body)
    def auth(self,token):
        return "device" if hmac.compare_digest(token,self.server.key) else None
    def dispatch(self,method,data):
        path=self.path
        if path in ("/raw/submit","/status"):path="/collector-autonomous/v3"+path
        def save(principal,obj,body):
            with closing(open_db(self.server.db)) as c:persist(c,principal,obj,body)
        status,out=route_request(method,path,self.headers.get("Authorization"),data,self.auth,save)
        self.reply(status,out)
    def do_GET(self):
        self.connection.settimeout(20);self.dispatch("GET",b"")
    def do_POST(self):
        self.connection.settimeout(30)
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 1<=n<=MAX_REQUEST or self.headers.get("Transfer-Encoding"):raise ValueError("length")
            data=self.rfile.read(n)
            if len(data)!=n:raise ValueError("truncated")
        except (ValueError,OSError):
            self.reply(400,{"error":"invalid_length"});return
        self.dispatch("POST",data)

def run(config,port):
    key=config["key"];assert re.fullmatch(r"[A-Za-z0-9_-]{32,128}",key)
    db=Path(config["db"]).resolve()
    with closing(open_db(db)) as c:setup(c)
    s=ThreadingHTTPServer(("127.0.0.1",port),Handler);s.key=key;s.db=db
    s.serve_forever()
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--config",required=True);p.add_argument("--port",type=int,required=True);a=p.parse_args()
    run(json.loads(Path(a.config).read_text()),a.port)
