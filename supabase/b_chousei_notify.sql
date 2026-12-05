-- 調整くんの回答のメール通知（2026-12-05 Naoki OK）。本番（htzadzpckcpdrmpjvaut）に 1 回流す。何回流しても同じ結果になる
--  ・notify：回答が来たら主催者へメールで知らせるか（既定 true・今ある調整にも効く）
--  ・notify_to：届く先。空なら作った人のメール、AI から作ったものはメールの返信先（事業の受信箱）
-- 戻し方：alter table public.b_chousei drop column notify_to; alter table public.b_chousei drop column notify;
alter table public.b_chousei add column if not exists notify boolean not null default true;
alter table public.b_chousei add column if not exists notify_to text not null default '' check (notify_to = '' or notify_to ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$');

-- 確かめ：2 行（notify・notify_to）が返る
select column_name, data_type, column_default from information_schema.columns where table_name = 'b_chousei' and column_name in ('notify', 'notify_to') order by column_name;
