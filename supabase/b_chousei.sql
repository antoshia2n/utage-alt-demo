-- 調整くん（2026-12-03 統括依頼・Naoki OK 15:50）：調整さん風の日程調整。
-- 本番のプロジェクト（htzadzpckcpdrmpjvaut）に 1 回流す。何回流しても同じ結果になる。読み書きは Worker が秘密の鍵で行う。
--  ・b_chousei：調整 1 件 1 行。回答の住所は lp.shia2n.jp/c/<token>（推測できない 32 桁）。作る・直す・決めるはシアニン用の画面（/admin）だけ
--  ・b_chousei_answers：回答 1 人 1 行。ログインなしで答える。同じ端末で直すための鍵は、そのまま持たず SHA-256 の形（edit_hash）で持つ
--  ・候補日は options（[{id, label}] の並び）。候補を直しても id を残すので、回答の ○△×（marks：{候補の id: "o"|"t"|"x"}）は崩れない
--  ・いたずらの回答は消さずに hidden で隠す（元に戻せる）
--  ・答え・直し・決定は b_inbound_log の channel=chousei に 1 件ずつ残る（いつ・どの調整・名前）
-- 戻し方：drop table public.b_chousei_answers; drop table public.b_chousei;
create table if not exists public.b_chousei (
  id              uuid primary key default gen_random_uuid(),
  token           text not null unique check (token ~ '^[0-9a-f]{32}$'),
  title           text not null check (char_length(title) between 1 and 120),
  memo            text not null default '' check (char_length(memo) <= 1000),
  options         jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  deadline        timestamptz,
  minutes         integer not null default 60 check (minutes between 5 and 1440),
  note            text not null default '' check (char_length(note) <= 500),
  decided_option  text,
  decided_at      timestamptz,
  archived        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      text not null default ''
);
create index if not exists b_chousei_created on public.b_chousei (created_at desc);

create table if not exists public.b_chousei_answers (
  id          uuid primary key default gen_random_uuid(),
  chousei_id  uuid not null references public.b_chousei(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  comment     text not null default '' check (char_length(comment) <= 200),
  marks       jsonb not null default '{}'::jsonb check (jsonb_typeof(marks) = 'object'),
  edit_hash   text not null check (edit_hash ~ '^[0-9a-f]{64}$'),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists b_chousei_answers_chousei on public.b_chousei_answers (chousei_id);

alter table public.b_chousei enable row level security;
alter table public.b_chousei_answers enable row level security;
revoke all on public.b_chousei from anon, authenticated;
revoke all on public.b_chousei_answers from anon, authenticated;

-- 確かめ：2 本の表があり、どちらも RLS が有効なら 2 行・rls が true で返る
select relname, relrowsecurity as rls from pg_class where relname in ('b_chousei', 'b_chousei_answers') order by relname;
