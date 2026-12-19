"""Within-document consistency check using per-model detail blocks, not the main table."""
from .extract import HEADINGS, display_row, unique_rows, require

def detail_tables(text):
    lines=[x.strip() for x in text.splitlines()]
    start=lines.index("詳細データ")
    records=[]
    for end in (i for i in range(start,len(lines)) if lines[i]=="設置機種一覧へ戻る"):
        marks=[i for i in range(start,end) if lines[i].replace("\t"," ").split()==["•","グラフ表示"]]
        require(len(marks)==1,"detail section boundary")
        mark=marks[0]
        model=lines[mark-2]
        require(lines[mark-1].split()==["•","データ表示"],"missing model caption")
        cursor=mark+1
        while cursor<end and lines[cursor] in HEADINGS:
            cursor+=1
        headers=lines[mark+1:cursor]
        require({"台番号","G数","BB","RB"}<=set(headers) and len(headers)==len(set(headers)),"detail headings")
        require((end-cursor)%len(headers)==0,"misaligned detail block")
        for pos in range(cursor,end,len(headers)):
            fields=dict(zip(headers,lines[pos:pos+len(headers)]))
            if fields["台番号"]=="平均":
                require(pos+len(headers)==end,"average inside data")
                continue
            fields.setdefault("機種名",model)
            records.append(display_row(fields))
        start=end+1
    return unique_rows(records)
