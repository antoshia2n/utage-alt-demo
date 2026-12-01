-- 2026-12-01：予約のあとに書く先に ic_person（コンサルマネージャーの一覧 ic_persons に足す）を足す。
-- あわせて、一般公開の 3 つのメニューのスイッチを入れる（作る前の 1 枚で Naoki OK・しあらぼの個別相談は会員なので入れない）。
-- 何回流しても同じ。
alter table public.b_booking_types drop constraint if exists b_booking_types_after_chk;
alter table public.b_booking_types add constraint b_booking_types_after_chk check (after_actions <@ '{shr_next_mtg,ic_person}'::text[]);
update public.b_booking_types
   set after_actions = array(select distinct unnest(after_actions || '{ic_person}'::text[]))
 where slug in ('consult-30', 'x-roadmap-consult', 'bwbc0-zoom') and not ('ic_person' = any(after_actions));
