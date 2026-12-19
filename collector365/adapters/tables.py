"""Offline HTML only. Never requests URLs. The test HTML is synthetic."""
from datetime import date
from html.parser import HTMLParser
import re
from .extract import STORES, display_row, require, unique_rows

class Tables(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.tables, self.title = [], ""
        self.table = self.row = self.cell = None
        self.in_title = False
        self.feed(text)
        self.close()
        require(self.table is None and not self.in_title, "unclosed document")

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self.in_title = True
        elif tag == "table":
            require(self.table is None, "nested table")
            self.table = []
        elif tag == "tr" and self.table is not None:
            require(self.row is None, "nested row")
            self.row = []
        elif tag in ("td","th") and self.row is not None:
            require(self.cell is None, "nested cell")
            self.cell = []
        elif tag == "br" and self.cell is not None:
            self.cell.append(" ")

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        elif tag in ("td","th") and self.cell is not None:
            self.row.append("".join(self.cell).strip())
            self.cell = None
        elif tag == "tr" and self.row is not None:
            require(self.cell is None, "unclosed cell")
            if self.row:
                self.table.append(self.row)
            self.row = None
        elif tag == "table" and self.table is not None:
            require(self.row is None, "unclosed row")
            if self.table:
                self.tables.append(self.table)
            self.table = None

def slonavi_html(text, store, day):
    require(store in {"11493", "11583"}, "unknown store")
    doc = Tables(text)
    title = re.fullmatch(r"(\d{4})/(\d{1,2})/(\d{1,2})\((.)\)\s*(.+?)｜データ詳細", doc.title.strip())
    require(title is not None, "unrecognized title")
    dt = date(*map(int, title.groups()[:3]))
    require(dt.isoformat()==day and title[4]=="月火水木金土日"[dt.weekday()]
            and title[5]==STORES[store], "wrong store/day")
    must = {"台番号","機種名","G数","BB","RB","差枚"}
    tables = [t for t in doc.tables if must <= set(t[0])]
    # Do not silently select longest if multiple full candidate tables exist.
    require(len(tables)==1, "absent or ambiguous full table")
    header, *body = tables[0]
    require(len(header)==len(set(header)), "duplicate column")
    require(all(len(r)==len(header) for r in body), "row alignment")
    return unique_rows([display_row(dict(zip(header,r))) for r in body])

def minrepo_join(base, supplements):
    """Join documented views after a permitted export. Inputs are labelled tables, not URLs."""
    store, day = base["store"], base["day"]
    require(bool(store) and date.fromisoformat(day).isoformat()==day, "base identity")
    rows = unique_rows([display_row({("台番号" if k=="台番" else k):v for k,v in raw.items()})
                        for raw in base["rows"]])
    lookup = {r["machine_no"]:r for r in rows}
    seen = set()
    for part in supplements:
        require((part["store"],part["day"])==(store,day), "supplement store/day")
        for raw in part["rows"]:
            other = display_row({**raw,"機種名":part["model"],"台番号":raw["台番"]})
            key = other["machine_no"]
            require(key in lookup and key not in seen, "unknown/duplicate supplement key")
            target = lookup[key]
            require(all(target[f]==other[f] for f in ("model","games","diff")), "conflicting views")
            for field in ("bb","rb"):
                require(target[field] is None or target[field]==other[field],
                        "conflicting bonus")
                target[field] = other[field]
                target["status"][field] = other["status"][field]
            target["signals"].update(other["signals"])
            seen.add(key)
    return rows
