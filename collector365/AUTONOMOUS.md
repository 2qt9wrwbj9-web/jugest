# 常駐版の動作範囲

local365.py は従来の worker.py の解析・台帳・原本検証コードを共有し、専用のデータベースを使う。起動定義は jugest-collector365.service。東京と神奈川を config.json で指定した。既存の端末受信サーバーに送信せず、既存のPIAデータは変更しない。

## 監視

実行ユーザーで systemctl --user status jugest-collector365.service と journalctl --user -u jugest-collector365.service で確認できる。状態は ~/.local/share/jugest365/collector.sqlite に保存する。

- stores は探索した候補。PIAを除く。掲載元に店舗識別子のない店は未登録になる。
- jobs は取得待ちと再試行の台帳。登録済み営業日は取得成功を意味しない。due が 1e12 の行は処理済み。
- status の heartbeat は巡回本体の稼働時刻。latest: で始まる項目はスロナビで発見した最新営業日。cooldown に取得先別の再試行日時と理由を記録する。
- captures は取得元・営業日ごとに抽出した対象行を圧縮して保存する。archive にはURLと原本の要約値を残し、元ページのHTMLは保持しない。ack は外部受信確認用で、この版は変更しない。
- local_targets は出典別の観測値。local_20 は当日の台帳で高貸し単独と確認した店、もしくは個別の貸出根拠が登録された台に限定する。過去の不明分は保留。既存版用の gaps.py は使わない。
- 履歴はスロナビの公開日付リンクを一括登録し、各日1ページを取得する。新しい日を優先し、古い日と店舗探索は交互に処理する。アナスロ・スロレポの403は24時間、みんレポの空応答は6時間休止する。取得拒否は成功扱いしない。
- 空き4GiB未満で停止して再試行。サービスは失敗後30秒で自動再起動し、24時間ごとにも再起動。長期連続試験は未完了。

集計例

```sql
select src,max(day),count(distinct store),count(*) from local_targets group by src;
select day,count(*) from local_20 group by day order by day desc limit 10;
select src,role,count(*),sum(tries>0) from jobs group by src,role;
```
