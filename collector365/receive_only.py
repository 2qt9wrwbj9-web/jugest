"""Receive-only v3 contract. Staging adapter; production ingestion must be wired explicitly."""
import base64
import binascii
import datetime as dt
import hashlib
import json
import math
import re
import sqlite3
import time
import unicodedata
from urllib.parse import urlsplit

PATH = "/collector-autonomous/v3/raw/submit"
MAX_REQUEST = 6_000_000
DOMAINS = {"slonavi":"slo-navi.com", "anaslo": "ana-slo.com", "slorepo": "slorepo.com", "minrepo": "min-repo.com"}
SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,80}\Z")
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z")
DIGEST = re.compile(r"[0-9a-f]{64}\Z")

class Invalid(ValueError):
    pass

class Conflict(ValueError):
    pass

def unique(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise Invalid("duplicate key")
        out[key] = value
    return out

def require(ok, msg):
    if not ok:
        raise Invalid(msg)

def string(obj, key, maxlen):
    v = obj.get(key)
    require(isinstance(v, str) and 0 < len(v) <= maxlen and not any(ord(c) < 32 for c in v), key)
    return v

def normalized(s):
    return "".join(unicodedata.normalize("NFKC", s).split()).casefold()

def validate(data):
    require(isinstance(data, bytes) and 0 < len(data) <= MAX_REQUEST, "request size")
    try:
        obj = json.loads(data, object_pairs_hook=unique)
        require(isinstance(obj, dict), "envelope")
        require(set(obj) == {"raw", "storeName", "storeAddress"}, "envelope fields")
        name = string(obj, "storeName", 256)
        address = string(obj, "storeAddress", 512)
        require(bool(normalized(name)) and bool(normalized(address)), "store identity")
        raw = obj.get("raw")
        require(isinstance(raw, dict), "raw")
        require(set(raw) <= {"id","store","date","provider","route","revision","url","media","capturedAt","sha256","body","role"}, "raw fields")
        require(UUID.fullmatch(string(raw, "id", 36)) is not None, "id")
        for key in ("store", "route", "revision"):
            require(SAFE_ID.fullmatch(string(raw, key, 80)) is not None, key)
        date = string(raw, "date", 10)
        day = dt.date.fromisoformat(date)
        today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
        require(day.isoformat() == date and dt.date(2000,1,1) <= day < today, "date")
        provider = string(raw, "provider", 32)
        require(provider in DOMAINS, "provider")
        url = string(raw, "url", 2048)
        u = urlsplit(url)
        host = u.hostname or ""
        domain = DOMAINS[provider]
        require(u.scheme == "https" and (host == domain or host.endswith("." + domain)) and u.port in (None,443) and u.username is None and u.password is None and not u.fragment and "\\" not in url and not any(c.isspace() for c in url), "url")
        role = raw.get("role", "whole")
        require(role in ("whole", "day_index", "model", "unit", "export"), "role")
        media = string(raw, "media", 64)
        require(media in ("text/html", "application/json", "text/csv"), "media")
        stamp = raw.get("capturedAt")
        require(type(stamp) in (int,float) and math.isfinite(stamp) and 0 < stamp <= time.time()+300, "capture time")
        digest = string(raw, "sha256", 64)
        require(DIGEST.fullmatch(digest) is not None, "digest")
        encoded = raw.get("body")
        require(isinstance(encoded,str), "body")
        body = base64.b64decode(encoded, validate=True)
        cap = 4_000_000 if provider in ("anaslo","slonavi") and role == "whole" and media == "text/html" else 1_000_000
        require(0 < len(body) <= cap, "body size")
        require(hashlib.sha256(body).hexdigest() == digest, "body digest")
        return obj, body
    except (UnicodeError, ValueError, TypeError, OverflowError, binascii.Error, RecursionError) as exc:
        raise Invalid("invalid submission") from exc

def principal_for(authorization, authenticate):
    if not isinstance(authorization,str) or not authorization.startswith("Bearer "):
        return None
    token = authorization[7:]
    try:
        if not 32 <= len(token.encode("utf-8")) <= 128:
            return None
    except UnicodeError:
        return None
    return authenticate(token)

def handle_status(authorization, authenticate):
    return (200, {"mode":"receive-only-v3"}) if principal_for(authorization,authenticate) else (401, {"error":"unauthorized"})

def handle_submission(authorization, data, authenticate, persist):
    """authenticate(token)->principal or None; persist(principal,obj,body) returns after durable commit.
    No outbound HTTP and no plan/catalog lookup. Only a successful durable commit produces a receipt.
    Production must supply its existing credential check and canonical ingestion adapter.
    """
    principal = principal_for(authorization, authenticate)
    if not principal:
        return 401, {"error":"unauthorized"}
    try:
        obj, body = validate(data)
    except Invalid:
        return 400, {"error":"invalid_submission"}
    try:
        persist(principal, obj, body)
    except Conflict:
        return 409, {"error":"identity_conflict"}
    except Exception:
        return 503, {"error":"storage_unavailable"}
    return 200, {"id":obj["raw"]["id"], "sha256":obj["raw"]["sha256"]}

def route_request(method, path, authorization, data, authenticate, persist):
    if method == "POST" and path == PATH:
        return handle_submission(authorization,data,authenticate,persist)
    if method == "GET" and path == "/collector-autonomous/v3/status":
        return handle_status(authorization,authenticate)
    return 404, {"error":"not_found"}


class StagingArchive:
    """Isolated test storage only. Not the production JUGEST database."""
    def __init__(self, path):
        self.path = str(path)
        with self.connect() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS stores(principal TEXT, id TEXT, name TEXT, address TEXT,
                PRIMARY KEY(principal,id));
            CREATE TABLE IF NOT EXISTS originals(principal TEXT, id TEXT, envelope TEXT, body BLOB,
                PRIMARY KEY(principal,id));
            """)
    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.execute("PRAGMA synchronous=FULL")
        return db
    def __call__(self, principal, obj, body):
        raw = obj["raw"]
        name, address = normalized(obj["storeName"]), normalized(obj["storeAddress"])
        envelope = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",",":"))
        db = self.connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            old = db.execute("SELECT envelope FROM originals WHERE principal=? AND id=?", (principal,raw["id"])).fetchone()
            if old:
                if old[0] != envelope:
                    raise Conflict("original mismatch")
                db.commit()
                return
            old = db.execute("SELECT name,address FROM stores WHERE principal=? AND id=?", (principal,raw["store"])).fetchone()
            if old and old != (name,address):
                raise Conflict("store identity changed")
            db.execute("INSERT OR IGNORE INTO stores VALUES (?,?,?,?)", (principal,raw["store"],name,address))
            db.execute("INSERT INTO originals VALUES (?,?,?,?)", (principal,raw["id"],envelope,body))
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()
