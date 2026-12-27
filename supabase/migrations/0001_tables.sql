-- Wotcha: first test version.
-- Everything lives in the private schema "app", which the web API does not expose.
-- The app only reaches it through the small functions in "public" at the bottom.

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;
alter default privileges in schema app revoke execute on functions from public;

-- ---------------------------------------------------------------- tables
create table app.settings (
  id boolean primary key default true check (id),
  owner_name text not null default '',
  contact_email text not null default '',
  photo_check boolean not null default true,
  signups_open boolean not null default true
);
insert into app.settings default values;

create table app.members (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('member','admin')),
  status text not null default 'active' check (status in ('active','suspended','banned')),
  suspended_until timestamptz,
  status_reason text not null default '',
  name text not null check (char_length(name) between 2 and 24),
  dob date not null,
  gender text check (gender in ('man','woman','nonbinary','na')),
  meet text[] not null default '{}',
  city text not null default '',
  bio text not null default '' check (char_length(bio) <= 400),
  prompts jsonb not null default '[]',
  interests text[] not null default '{}',
  here_for text[] not null default '{}',
  up_for text, up_for_at timestamptz,
  ready boolean not null default false,
  hidden boolean not null default false,
  age_min int not null default 18 check (age_min between 18 and 99),
  age_max int not null default 99 check (age_max between 18 and 99),
  city_only boolean not null default false,
  agreed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  invite text
);

create table app.photos (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references app.members(id) on delete cascade,
  path text not null unique,
  pos int not null default 0,
  status text not null default 'waiting' check (status in ('waiting','ok','no')),
  reason text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index on app.photos (member, pos);
create index on app.photos (status) where status = 'waiting';

create table app.invites (
  code text primary key,
  label text not null default '',
  role text not null default 'member' check (role in ('member','admin')),
  uses_left int not null default 1 check (uses_left >= 0),
  created_by uuid references app.members(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  off boolean not null default false
);
create index on app.invites (created_by);

create table app.reset_codes (
  hash text primary key,
  member uuid not null references app.members(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '24 hours',
  used boolean not null default false
);
create index on app.reset_codes (member);

create table app.tries ( id bigint generated always as identity primary key, ip text not null, at timestamptz not null default now() );
create index on app.tries (ip, at);

create table app.barred ( email_hash text primary key, at timestamptz not null default now() );

create table app.swipes (
  who uuid not null references app.members(id) on delete cascade,
  whom uuid not null references app.members(id) on delete cascade,
  kind text not null check (kind in ('wave','pass')),
  at timestamptz not null default now(),
  primary key (who, whom), check (who <> whom)
);
create index on app.swipes (whom, kind);

create table app.matches (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references app.members(id) on delete cascade,
  b uuid not null references app.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  a_read timestamptz not null default 'epoch', b_read timestamptz not null default 'epoch',
  ended_at timestamptz, ended_by uuid,
  unique (a, b), check (a < b)
);
create index on app.matches (b);

create table app.messages (
  id bigint generated always as identity primary key,
  match uuid not null references app.matches(id) on delete cascade,
  sender uuid not null references app.members(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  photo text,
  flag text check (flag in ('money','link','rude')),
  at timestamptz not null default now(),
  check (body <> '' or photo is not null)
);
create index on app.messages (match, id);
create index on app.messages (sender, at);

create table app.blocks (
  who uuid not null references app.members(id) on delete cascade,
  whom uuid not null references app.members(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (who, whom), check (who <> whom)
);
create index on app.blocks (whom);

-- a report keeps its own copy of what was said, so it still makes sense if someone deletes their account
create table app.reports (
  id bigint generated always as identity primary key,
  by_id uuid references app.members(id) on delete set null,
  about_id uuid references app.members(id) on delete set null,
  by_name text not null, about_name text not null,
  reason text not null, details text not null default '',
  evidence jsonb not null default '{}',
  urgent boolean not null default false,
  status text not null default 'open' check (status in ('open','done')),
  action text, note text not null default '',
  decided_by uuid references app.members(id) on delete set null, decided_at timestamptz,
  at timestamptz not null default now()
);
create index on app.reports (status, urgent desc, at);
create index on app.reports (by_id); create index on app.reports (about_id); create index on app.reports (decided_by);

create table app.notices (
  id bigint generated always as identity primary key,
  member uuid not null references app.members(id) on delete cascade,
  body text not null, at timestamptz not null default now(), seen boolean not null default false
);
create index on app.notices (member) where not seen;

create table app.feedback (
  id bigint generated always as identity primary key,
  member uuid references app.members(id) on delete set null,
  name text not null default '', body text not null, screen text not null default '', device text not null default '',
  done boolean not null default false, at timestamptz not null default now()
);
create index on app.feedback (member);

create table app.words ( id bigint generated always as identity primary key, word text not null unique, kind text not null check (kind in ('stop','rude','money')) );
insert into app.words (word, kind) values
 ('kill yourself','stop'),('kys','stop'),('rape','stop'),
 ('send nudes','stop'),('nudes','rude'),('sexting','rude'),('dick pic','stop'),('dickpic','stop'),('slut','rude'),('whore','rude'),
 ('gift card','money'),('gift cards','money'),('bitcoin','money'),('crypto','money'),('western union','money'),('bank details','money'),('sort code','money'),
 ('send me money','money'),('lend me','money'),('cash app','money'),('cashapp','money'),('paypal','money'),('wire transfer','money'),('investment opportunity','money'),('card number','money');

create table app.log (
  id bigint generated always as identity primary key,
  admin uuid references app.members(id) on delete set null, admin_name text not null,
  what text not null, detail text not null default '', at timestamptz not null default now()
);
create index on app.log (admin);

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
    execute format('revoke all on app.%I from public, anon, authenticated', t);
  end loop;
end $$;
