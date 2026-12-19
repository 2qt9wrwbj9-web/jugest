"""Offline decoders for archived display text, normalized JSON and PIA snapshots."""
from collections import Counter, defaultdict
from datetime import date, timedelta
import hashlib
import json
import re
import unicodedata

STORES = {
    "ana:e76103916b38e6d527225216": "金時大森東口店",
    "ana:e961c96fc484ff2466c2c46a": "ジアス大船",
    "ana:9c15bc30e50df938eebbb0c9": "パラッツォ葛西店",
    "pia:35": "PIA大船1",
    "11583": "ジアス大船",
    "11493": "金時大森東口店",
}
HEADINGS = {"機種名", "台番号", "G数", "差枚", "BB", "RB", "ART", "合成確率", "BB確率", "RB確率", "ART確率"}
KEYS = {"機種名", "台番号", "G数", "BB", "RB"}
METRICS = {"G数": "games", "BB": "bb", "RB": "rb", "差枚": "diff"}
JUGGLER_PIA = {"ＳマイジャグラーⅥＫＫ", "ＳネオアイムジャグラーＥＸ-ＫＫ", "Ｓゴーゴージャグラー３ＫＡ"}
PIA_SIGNALS = ("store_id", "machine_no", "name", "sis_machine_code", "store_machine_id",
               "special", "start", "final_start", "special_1", "special_2", "special_2d",
               "special_out", "special_safe", "out", "safe", "difference")

def digest(data):
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":"), allow_nan=False).encode()).hexdigest()

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def integer(value, signed=False):
    if value is None:
        return None
    if type(value) is int:
        n = value
    else:
        require(isinstance(value, str), "invalid counter type")
        text = unicodedata.normalize("NFKC", value).strip().replace("−", "-")
        if text in {"", "-", "—", "非公開", "欠損", "対象外"}:
            return None
        require(re.fullmatch(r"[+-]?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)", text), "invalid integer")
        n = int(text.replace(",", ""))
    require(signed or n >= 0, "negative counter")
    return n

def machine_no(value):
    require(type(value) in (str, int), "machine number type")
    no = str(value)
    require(re.fullmatch(r"[0-9]+", no), "machine number")
    return no

def display_row(fields):
    model = fields["機種名"]
    require(isinstance(model, str) and model.strip() and model == model.strip(), "invalid model")
    row = {"machine_no": machine_no(fields["台番号"]), "model": model}
    labels = {}
    for label, field in METRICS.items():
        value = fields.get(label)
        row[field] = integer(value, signed=field == "diff")
        if label not in fields:
            labels[field] = "column_absent"
        elif value == "対象外":
            labels[field] = "explicit_not_applicable"
        elif row[field] is None:
            labels[field] = "missing"
        else:
            labels[field] = "displayed"
    row["status"] = labels
    row["signals"] = {k: fields[k] for k in ("BB", "RB", "ART") if k in fields}
    row["definition"] = "displayed_labels" if "ジャグラー" in model else "source_labels_semantics_unverified"
    return row

def unique_rows(rows):
    require(bool(rows), "empty data")
    numbers = [r["machine_no"] for r in rows]
    require(len(set(numbers)) == len(numbers), "duplicate machine number")
    require(len({int(k) for k in numbers}) == len(numbers), "ambiguous leading-zero identity")
    return sorted(rows, key=lambda r: r["machine_no"])

def ana_display(text, store, day):
    return ana_named_display(text, STORES[store], day)

def ana_named_display(text, name, day):
    require(isinstance(name,str) and name.strip()==name and bool(name), "invalid store name")
    lines = [line.strip() for line in text.splitlines()]
    title = f"{date.fromisoformat(day):%Y/%m/%d} {name} データまとめ"
    require(lines.count(title) == 1 and lines.count("全データ一覧") == 1, "store/day/header mismatch")
    start = lines.index("全データ一覧", lines.index(title) + 1)
    start = lines.index("機種名", start + 1)
    cursor = start
    while cursor < len(lines) and lines[cursor] in HEADINGS:
        cursor += 1
    head = lines[start:cursor]
    require(KEYS <= set(head) and len(head) == len(set(head)), "invalid field headings")
    ends = [i for i in range(cursor, len(lines)) if lines[i] in {"機種別データピックアップ", "詳細データ"}]
    require(bool(ends), "unrecognized end of main table")
    body = lines[cursor:min(ends)]
    # Blank between sections is outside the table. Keep blank cells within a row.
    require(body and body[-1] == "", "missing main table separator")
    body.pop()
    require(len(body) % len(head) == 0, "truncated/misaligned main table")
    return unique_rows([display_row(dict(zip(head, body[i:i+len(head)])))
                        for i in range(0, len(body), len(head))])

def slonavi_saved(store, day, receipt, rows, expected_hash):
    require(store in {"11493", "11583"} and receipt["store"] == store
            and receipt["business_date"] == day, "receipt store/day mismatch")
    require(date.fromisoformat(day).isoformat() == day, "date")
    require(digest(rows) == expected_hash == receipt["content_hash"], "normalized receipt hash mismatch")
    mapping = {"model": "機種名", "machine_no": "台番号", "games": "G数",
               "bb": "BB", "rb": "RB", "diff": "差枚"}
    for row in rows:
        require(set(mapping) <= row.keys(), "incomplete saved object")
    return unique_rows([display_row({label: row[key] for key, label in mapping.items()}) for row in rows])

def pia_snapshot(data):
    require(type(data.get("status")) is int and data["status"] == 0, "snapshot status")
    groups = defaultdict(list)
    for row in data["ranking"]:
        require(str(row["store_id"]) == "35", "unexpected PIA store")
        no = machine_no(row["machine_no"])
        require(all(k in row for k in PIA_SIGNALS), "missing signature field")
        groups[no].append(row)
    require(groups and len(groups) == len({int(k) for k in groups}), "invalid PIA groups")
    return date.fromisoformat(data["server_date_time"]["date"]), groups

def pia_pair(previous, current, day):
    old_date, old = pia_snapshot(previous)
    new_date, new = pia_snapshot(current)
    business = date.fromisoformat(day)
    require(old_date == business and new_date == business + timedelta(days=1), "nonadjacent snapshots")
    rows, withheld = [], {}
    for no in sorted(set(old) | set(new)):
        a, b = old.get(no, []), new.get(no, [])
        identities = {(r["name"], r["sis_machine_code"], r["store_machine_id"]) for r in a+b}
        if not a or not b or len(identities) != 1 or any(x is None or x == "" for x in next(iter(identities))):
            withheld[no] = "missing_or_changed_identity"
            continue
        def signature(r):
            return tuple(r[k] for k in PIA_SIGNALS)
        ca, cb = Counter(map(signature, a)), Counter(map(signature, b))
        added, removed = cb-ca, ca-cb
        if (sum(added.values()) != 1 or
            not ((len(a) < 30 and len(b) == len(a)+1 and not removed)
                 or (len(a) == len(b) == 30 and sum(removed.values()) == 1))):
            withheld[no] = "ambiguous_transition"
            continue
        item = next(r for r in b if signature(r) in added)
        sig = {k: item[k] for k in ("out", "safe", "special_out", "special_1", "special_2d", "special_2")}
        counts = {k: integer(v) for k, v in sig.items()}
        diff = integer(item["difference"], signed=True)
        if None not in (diff, counts["safe"], counts["out"]):
            require(diff == counts["safe"]-counts["out"], "PIA net mismatch")
        known = item["name"] in JUGGLER_PIA
        fields = {"機種名": item["name"], "台番号": no, "差枚": diff}
        if known:
            o, so = counts["out"], counts["special_out"]
            if o is not None and so is not None:
                require(o >= so, "PIA counter order")
                fields["G数"] = (o-so+1)//3
            fields.update({"BB": counts["special_1"], "RB": counts["special_2d"]})
        row = display_row(fields)
        row["signals"] = sig
        row["definition"] = "pia_juggler_counter_mapping" if known else "unmapped_raw_counters"
        if not known:
            row["status"].update({k:"unknown_definition" for k in ("games","bb","rb")})
        else:
            row["status"]["games"] = "counter_derived" if row["games"] is not None else "missing"
            for key in ("bb", "rb"):
                if row[key] is not None:
                    row["status"][key] = "counter_mapped"
        if row["diff"] is not None:
            row["status"]["diff"] = "provider_numeric"
        rows.append(row)
    return (unique_rows(rows) if rows else []), withheld
