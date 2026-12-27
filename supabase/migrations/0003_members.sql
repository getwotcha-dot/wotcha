-- ---------------------------------------------------------------- small helpers
create function app.fail(code text, msg text) returns void language plpgsql set search_path = '' as $$
begin raise exception '%', msg using errcode = 'P0001', hint = code; end $$;

create function app.age(d date) returns int language sql stable set search_path = '' as
$$ select extract(year from pg_catalog.age((now() at time zone 'Europe/London')::date, d))::int $$;

create function app.clean(t text, n int) returns text language sql immutable set search_path = '' as
$$ select left(btrim(regexp_replace(coalesce(t, ''), '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F\u200B-\u200F\u202A-\u202E\u2066-\u2069]', '', 'g')), n) $$;

create function app.arr(j jsonb, maxn int, maxlen int) returns text[] language sql immutable set search_path = '' as
$$ select coalesce(array_agg(distinct app.clean(v, maxlen)), '{}') from (select v from jsonb_array_elements_text(case when jsonb_typeof(j) = 'array' then j else '[]' end) v where btrim(v) <> '' limit maxn) s $$;

-- what a piece of writing trips: 'stop' (never sent), 'rude', 'money', 'link' or nothing
create function app.flag(t text) returns text language plpgsql stable security definer set search_path = '' as $$
declare k text; x text := lower(regexp_replace(t, '\s+', ' ', 'g'));
begin
  select w.kind into k from app.words w
   where x ~ ('(^|[^[:alnum:]])' || regexp_replace(lower(w.word), '([^[:alnum:] ])', '\\\1', 'g') || '($|[^[:alnum:]])')
   order by case w.kind when 'stop' then 0 when 'rude' then 1 else 2 end limit 1;
  if k is not null then return k; end if;
  if x ~ '(https?://|www\.|[a-z0-9-]+\.(com|co\.uk|net|org|io|me|ly|gg|link|xyz|app)(/|\s|$))' then return 'link'; end if;
  return null;
end $$;

-- who is asking. Stops anyone who is not a member, or is suspended or banned.
create function app.me(allow_paused boolean default false) returns app.members language plpgsql security definer set search_path = '' as $$
declare m app.members; u uuid := (select auth.uid());
begin
  if u is null then perform app.fail('signed_out', 'Please sign in again.'); end if;
  select * into m from app.members where id = u;
  if not found then perform app.fail('not_member', 'This account is not part of the test.'); end if;
  if m.status = 'suspended' and m.suspended_until is not null and m.suspended_until <= now() then
    update app.members set status = 'active', suspended_until = null, status_reason = '' where id = u returning * into m;
  end if;
  if m.last_seen < now() - interval '1 minute' then update app.members set last_seen = now() where id = u; end if;
  if m.status <> 'active' and not allow_paused then
    perform app.fail(m.status, case m.status when 'banned' then 'Your account has been closed.' else 'Your account is paused.' end);
  end if;
  return m;
end $$;

create function app.boss() returns app.members language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin if m.role <> 'admin' then perform app.fail('no', 'You can''t do that.'); end if; return m; end $$;

create function app.blocked(x uuid, y uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.blocks where (who = x and whom = y) or (who = y and whom = x)) $$;

create function app.likes_age_gender(m app.members, o app.members) returns boolean language sql stable set search_path = '' as
$$ select (cardinality(m.meet) = 0 or o.gender = any(m.meet)) and app.age(o.dob) between m.age_min and m.age_max $$;

-- can these two come up for each other? Both sides' choices have to fit.
create function app.fits(m app.members, o app.members) returns boolean language sql stable security definer set search_path = '' as
$$ select m.id <> o.id and o.ready and not o.hidden and o.status = 'active'
     and app.likes_age_gender(m, o) and app.likes_age_gender(o, m)
     and (not m.city_only or lower(m.city) = lower(o.city)) and (not o.city_only or lower(m.city) = lower(o.city))
     and not app.blocked(m.id, o.id)
     and exists (select 1 from app.photos p where p.member = o.id and p.status = 'ok') $$;

create function app.nudge(u uuid, what text, extra jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $$
begin perform realtime.send(extra, what, 'user:' || u::text, true); exception when others then null; end $$;

-- what one member may see about another: no birthday, no email, no exact last-seen time
create function app.card(m app.members, o app.members) returns jsonb language sql stable security definer set search_path = '' as $$
 select jsonb_build_object(
  'id', o.id, 'name', o.name, 'age', app.age(o.dob), 'city', o.city, 'bio', o.bio, 'prompts', o.prompts,
  'interests', to_jsonb(o.interests), 'here_for', to_jsonb(o.here_for),
  'same', (select coalesce(jsonb_agg(i), '[]') from unnest(o.interests) i where i = any(m.interests)),
  'up_for', case when (o.up_for_at at time zone 'Europe/London')::date = (now() at time zone 'Europe/London')::date then o.up_for end,
  'seen', case when o.last_seen > now() - interval '10 minutes' then 'Active now' when o.last_seen > now() - interval '1 day' then 'Active today' when o.last_seen > now() - interval '7 days' then 'Active this week' else '' end,
  'photos', (select coalesce(jsonb_agg(p.path order by p.pos, p.created_at), '[]') from app.photos p where p.member = o.id and p.status = 'ok')) $$;

create function app.my_match(m app.members, mid uuid, live boolean default true) returns app.matches language plpgsql security definer set search_path = '' as $$
declare x app.matches;
begin
  select * into x from app.matches where id = mid and m.id in (a, b);
  if not found or (live and x.ended_at is not null) or app.blocked(x.a, x.b) then perform app.fail('gone', 'This chat has ended.'); end if;
  return x;
end $$;

-- ---------------------------------------------------------------- photo storage rules
create function app.can_upload(n text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare u uuid := (select auth.uid()); p text[] := string_to_array(n, '/');
begin
  if not exists (select 1 from app.members where id = u and status = 'active') then return false; end if;
  if n ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and p[1] = u::text then
    return (select count(*) from storage.objects o where o.bucket_id = 'photos' and o.name like u::text || '/%') < 20;
  end if;
  if n ~ '^chat/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and p[3] = u::text then
    return exists (select 1 from app.matches x where x.id = p[2]::uuid and u in (x.a, x.b) and x.ended_at is null and not app.blocked(x.a, x.b));
  end if;
  return false;
end $$;

create function app.can_view(n text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare u uuid := (select auth.uid()); p text[] := string_to_array(n, '/'); me app.members;
begin
  select * into me from app.members where id = u;
  if not found then return false; end if;
  if p[1] = u::text then return true; end if;
  if me.status <> 'active' then return false; end if;
  if p[1] = 'chat' and n ~ '^chat/[0-9a-f-]{36}/' then
    if exists (select 1 from app.matches x where x.id = p[2]::uuid and u in (x.a, x.b) and x.ended_at is null and not app.blocked(x.a, x.b)) then return true; end if;
    -- the person who runs Wotcha only sees chat photos that are part of a report
    return me.role = 'admin' and exists (select 1 from app.reports r where r.evidence->'messages' @> jsonb_build_array(jsonb_build_object('photo', n)));
  end if;
  if me.role = 'admin' then return true; end if;
  return exists (select 1 from app.photos f join app.members o on o.id = f.member
                 where f.path = n and f.status = 'ok' and o.status = 'active' and not app.blocked(u, o.id));
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 4194304, array['image/jpeg']) on conflict (id) do nothing;

create policy "wotcha upload own photos" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and app.can_upload(name));
create policy "wotcha see allowed photos" on storage.objects for select to authenticated using (bucket_id = 'photos' and app.can_view(name));

-- live updates: each person can only listen to their own channel, and nobody can post to one from the app
create policy "wotcha own channel" on realtime.messages for select to authenticated
 using (extension = 'broadcast' and (select realtime.topic()) = 'user:' || (select auth.uid())::text);

-- ---------------------------------------------------------------- what members can do
create function app.my_profile(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(true); s app.settings;
begin
  select * into s from app.settings;
  return jsonb_build_object(
   'me', jsonb_build_object('id', m.id, 'role', m.role, 'status', m.status, 'until', m.suspended_until, 'why', m.status_reason, 'name', m.name, 'dob', m.dob, 'age', app.age(m.dob),
     'gender', m.gender, 'meet', to_jsonb(m.meet), 'city', m.city, 'bio', m.bio, 'prompts', m.prompts, 'interests', to_jsonb(m.interests), 'here_for', to_jsonb(m.here_for),
     'up_for', case when (m.up_for_at at time zone 'Europe/London')::date = (now() at time zone 'Europe/London')::date then m.up_for end,
     'ready', m.ready, 'hidden', m.hidden, 'age_min', m.age_min, 'age_max', m.age_max, 'city_only', m.city_only),
   'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'path', path, 'status', status, 'reason', reason) order by pos, created_at), '[]') from app.photos where member = m.id),
   'notices', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'body', body, 'at', at) order by id), '[]') from app.notices where member = m.id and not seen),
   'owner', jsonb_build_object('name', s.owner_name, 'email', s.contact_email),
   'counts', app.counts(m));
end $$;

create function app.counts(m app.members) returns jsonb language sql stable security definer set search_path = '' as $$
 select jsonb_build_object(
  'waves', (select count(*) from app.swipes s join app.members o on o.id = s.who where s.whom = m.id and s.kind = 'wave' and app.fits(m, o) and not exists (select 1 from app.swipes z where z.who = m.id and z.whom = s.who)),
  'chats', (select count(*) from app.matches x where m.id in (x.a, x.b) and x.ended_at is null and not app.blocked(x.a, x.b)
            and (x.created_at > case when x.a = m.id then x.a_read else x.b_read end
              or exists (select 1 from app.messages g where g.match = x.id and g.sender <> m.id and g.at > case when x.a = m.id then x.a_read else x.b_read end))),
  'admin', case when m.role = 'admin' then (select count(*) from app.reports where status = 'open') + (select count(*) from app.photos where status = 'waiting') + (select count(*) from app.feedback where not done) else 0 end) $$;

create function app.my_counts(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin return app.counts(app.me()); end $$;

create function app.save_profile(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); t text; q jsonb; ps jsonb := '[]';
begin
  if args ? 'name' then m.name := app.clean(args->>'name', 24); if char_length(m.name) < 2 then perform app.fail('bad', 'Your name needs at least 2 letters.'); end if; end if;
  if args ? 'gender' then m.gender := args->>'gender'; if m.gender not in ('man','woman','nonbinary','na') then perform app.fail('bad', 'Pick one of the choices.'); end if; end if;
  if args ? 'meet' then m.meet := app.arr(args->'meet', 3, 12); if not m.meet <@ array['man','woman','nonbinary'] then perform app.fail('bad', 'Pick from the choices.'); end if; if cardinality(m.meet) = 3 then m.meet := '{}'; end if; end if;
  if args ? 'city' then m.city := app.clean(args->>'city', 40); end if;
  if args ? 'bio' then m.bio := app.clean(args->>'bio', 400); end if;
  if args ? 'interests' then m.interests := app.arr(args->'interests', 12, 24); end if;
  if args ? 'here_for' then m.here_for := app.arr(args->'here_for', 5, 30); end if;
  if args ? 'hidden' then m.hidden := (args->>'hidden')::boolean; end if;
  if args ? 'city_only' then m.city_only := (args->>'city_only')::boolean; end if;
  if args ? 'age_min' then m.age_min := greatest(18, least(99, (args->>'age_min')::int)); end if;
  if args ? 'age_max' then m.age_max := greatest(m.age_min, least(99, (args->>'age_max')::int)); end if;
  if args ? 'up_for' then m.up_for := nullif(app.clean(args->>'up_for', 40), ''); m.up_for_at := case when m.up_for is null then null else now() end; end if;
  if args ? 'prompts' then
    for q in select * from jsonb_array_elements(case when jsonb_typeof(args->'prompts') = 'array' then args->'prompts' else '[]' end) limit 3 loop
      if app.clean(q->>'a', 160) <> '' and app.clean(q->>'q', 80) <> '' then ps := ps || jsonb_build_array(jsonb_build_object('q', app.clean(q->>'q', 80), 'a', app.clean(q->>'a', 160))); end if;
    end loop; m.prompts := ps;
  end if;
  foreach t in array array[m.name, m.bio, coalesce(m.up_for, ''), m.city, array_to_string(m.interests || m.here_for, ' / '), (select coalesce(string_agg((e->>'q') || ' / ' || (e->>'a'), ' / '), '') from jsonb_array_elements(m.prompts) e)] loop
    if app.flag(t) in ('stop','rude') then perform app.fail('words', 'Some of those words aren''t allowed on a profile. Please change them.'); end if;
    if app.flag(t) is not null then perform app.fail('words', 'Please leave out links and anything about money on your profile.'); end if;
    if t ~ '(\+?\d[\d ().-]{8,}\d)' then perform app.fail('words', 'Please don''t put a phone number on your profile.'); end if;
  end loop;
  update app.members set name = m.name, gender = m.gender, meet = m.meet, city = m.city, bio = m.bio, interests = m.interests, here_for = m.here_for, hidden = m.hidden, city_only = m.city_only,
    age_min = m.age_min, age_max = m.age_max, up_for = m.up_for, up_for_at = m.up_for_at, prompts = m.prompts,
    ready = m.gender is not null and m.city <> '' and cardinality(m.interests) >= 3 and exists (select 1 from app.photos where member = m.id and status <> 'no') where id = m.id;
  return app.my_profile('{}');
end $$;

create function app.photo_add(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); p text := args->>'path'; n int;
begin
  if p is null or p !~ ('^' || m.id::text || '/[0-9a-f-]{36}\.jpg$') or not exists (select 1 from storage.objects where bucket_id = 'photos' and name = p) then perform app.fail('bad', 'That photo didn''t upload. Please try again.'); end if;
  select count(*) into n from app.photos where member = m.id;
  if n >= 6 then perform app.fail('bad', 'You can have up to 6 photos.'); end if;
  insert into app.photos (member, path, pos, status) values (m.id, p, coalesce((select max(pos) + 1 from app.photos where member = m.id), 0), case when (select photo_check from app.settings) then 'waiting' else 'ok' end);
  return app.save_profile('{}');
end $$;

create function app.photo_first(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin
  update app.photos set pos = coalesce((select min(pos) from app.photos where member = m.id), 0) - 1 where id = (args->>'id')::uuid and member = m.id;
  return app.my_profile('{}');
end $$;

create function app.discover(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin
  if not m.ready then perform app.fail('not_ready', 'Finish your profile first.'); end if;
  return jsonb_build_object(
   'people', (select coalesce(jsonb_agg(app.card(m, o) order by rk desc, r), '[]') from (
      select o, random() r, (case when (o.up_for_at at time zone 'Europe/London')::date = (now() at time zone 'Europe/London')::date then 3 else 0 end)
         + (case when lower(o.city) = lower(m.city) then 3 else 0 end) + (select count(*) from unnest(o.interests) i where i = any(m.interests)) rk
      from app.members o where app.fits(m, o) and not exists (select 1 from app.swipes s where s.who = m.id and s.whom = o.id) order by rk desc, r limit 20) q),
   'passed', (select count(*) from app.swipes s join app.members o on o.id = s.whom where s.who = m.id and s.kind = 'pass' and app.fits(m, o)));
end $$;

create function app.swipe(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); o app.members; k text := args->>'kind'; x app.matches;
begin
  if k not in ('wave','pass') then perform app.fail('bad', 'Try that again.'); end if;
  if not m.ready then perform app.fail('not_ready', 'Finish your profile first.'); end if;
  select * into o from app.members where id = (args->>'id')::uuid;
  if not found or not app.fits(m, o) then perform app.fail('gone', 'That person isn''t available any more.'); end if;
  if k = 'wave' and (select count(*) from app.swipes where who = m.id and kind = 'wave' and at > now() - interval '1 day') >= 100 then perform app.fail('slow', 'That''s 100 waves today. Come back tomorrow.'); end if;
  -- both people could wave at the same moment, so take the pair's lock first
  perform pg_advisory_xact_lock(hashtextextended(least(m.id, o.id)::text || greatest(m.id, o.id)::text, 0));
  if exists (select 1 from app.matches where a = least(m.id, o.id) and b = greatest(m.id, o.id)) then perform app.fail('gone', 'You two have already matched.'); end if;
  insert into app.swipes (who, whom, kind) values (m.id, o.id, k) on conflict (who, whom) do update set kind = excluded.kind, at = now();
  if k = 'wave' then
    if exists (select 1 from app.swipes where who = o.id and whom = m.id and kind = 'wave') then
      insert into app.matches (a, b) values (least(m.id, o.id), greatest(m.id, o.id)) returning * into x;
      perform app.nudge(o.id, 'match', jsonb_build_object('match', x.id));
      return jsonb_build_object('match', x.id, 'with', app.card(m, o));
    end if;
    perform app.nudge(o.id, 'wave');
  end if;
  return '{}';
end $$;

create function app.waves(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin
  return jsonb_build_object('people', (select coalesce(jsonb_agg(app.card(m, o) order by s.at desc), '[]') from app.swipes s join app.members o on o.id = s.who
    where s.whom = m.id and s.kind = 'wave' and app.fits(m, o) and not exists (select 1 from app.swipes z where z.who = m.id and z.whom = s.who)));
end $$;

create function app.chats(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin
  return jsonb_build_object('chats', (select coalesce(jsonb_agg(c order by (c->>'at') desc), '[]') from (
    select jsonb_build_object('id', x.id, 'who', app.card(m, o), 'at', coalesce(l.at, x.created_at), 'new', l.id is null, 'mine', l.sender = m.id,
      'last', case when l.id is null then null when l.photo is not null and l.body = '' then 'Photo' when l.sender <> m.id and l.flag = 'rude' then 'Message hidden' else left(l.body, 90) end,
      'unread', (select count(*) from app.messages g where g.match = x.id and g.sender <> m.id and g.at > case when x.a = m.id then x.a_read else x.b_read end)) c
    from app.matches x join app.members o on o.id = case when x.a = m.id then x.b else x.a end
    left join lateral (select * from app.messages g where g.match = x.id order by g.id desc limit 1) l on true
    where m.id in (x.a, x.b) and x.ended_at is null and o.status = 'active' and not app.blocked(x.a, x.b)) q));
end $$;

create function app.chat(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); x app.matches := app.my_match(m, (args->>'match')::uuid); o app.members; bf bigint := coalesce((args->>'before')::bigint, 9223372036854775807); af bigint := coalesce((args->>'after')::bigint, 0);
begin
  select * into o from app.members where id = case when x.a = m.id then x.b else x.a end;
  if o.status <> 'active' then perform app.fail('gone', 'This chat has ended.'); end if;
  if x.a = m.id then update app.matches set a_read = clock_timestamp() where id = x.id; else update app.matches set b_read = clock_timestamp() where id = x.id; end if;
  return jsonb_build_object('id', x.id, 'who', app.card(m, o), 'since', x.created_at, 'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'me', g.sender = m.id, 'body', g.body, 'photo', g.photo, 'flag', case when g.sender <> m.id then g.flag end, 'at', g.at) order by g.id), '[]')
    from (select * from app.messages where match = x.id and id < bf and id > af order by id desc limit 50) g));
end $$;

create function app.send(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); x app.matches := app.my_match(m, (args->>'match')::uuid); o uuid; t text := app.clean(args->>'body', 2000); p text := nullif(args->>'photo', ''); f text; g app.messages;
begin
  o := case when x.a = m.id then x.b else x.a end;
  if (select status from app.members where id = o) <> 'active' then perform app.fail('gone', 'This chat has ended.'); end if;
  if t = '' and p is null then perform app.fail('bad', 'Write something first.'); end if;
  if p is not null and (p !~ ('^chat/' || x.id::text || '/' || m.id::text || '/[0-9a-f-]{36}\.jpg$') or not exists (select 1 from storage.objects where bucket_id = 'photos' and name = p)) then perform app.fail('bad', 'That photo didn''t upload. Please try again.'); end if;
  if (select count(*) from app.messages where sender = m.id and at > now() - interval '1 minute') >= 30 then perform app.fail('slow', 'That''s a lot of messages. Wait a minute.'); end if;
  f := app.flag(t);
  if f = 'stop' then perform app.fail('words', 'That message can''t be sent. It breaks the house rules.'); end if;
  insert into app.messages (match, sender, body, photo, flag, at) values (x.id, m.id, t, p, f, clock_timestamp()) returning * into g;
  perform app.nudge(o, 'message', jsonb_build_object('match', x.id));
  return jsonb_build_object('id', g.id, 'me', true, 'body', g.body, 'photo', g.photo, 'at', g.at);
end $$;

create function app.end_chat(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); x app.matches := app.my_match(m, (args->>'match')::uuid);
begin
  update app.matches set ended_at = now(), ended_by = m.id where id = x.id;
  perform app.nudge(case when x.a = m.id then x.b else x.a end, 'ended', jsonb_build_object('match', x.id));
  return '{}';
end $$;

create function app.block(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); w uuid := (args->>'id')::uuid;
begin
  if w = m.id or not exists (select 1 from app.members where id = w) then perform app.fail('bad', 'Try that again.'); end if;
  insert into app.blocks (who, whom) values (m.id, w) on conflict do nothing;
  perform app.nudge(w, 'ended');
  return '{}';
end $$;

create function app.blocked_list(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin return jsonb_build_object('people', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by b.at desc), '[]') from app.blocks b join app.members o on o.id = b.whom where b.who = m.id)); end $$;

-- you can only report someone you could really have come across
create function app.report(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); o app.members; r text := args->>'reason'; x app.matches; ev jsonb;
begin
  select * into o from app.members where id = (args->>'id')::uuid and id <> m.id;
  if not found then perform app.fail('gone', 'That account doesn''t exist any more.'); end if;
  if r is null or r not in ('under18','threat','sexual','scam','fake','hate','dating','other') then perform app.fail('bad', 'Pick a reason.'); end if;
  if (select count(*) from app.reports where by_id = m.id and at > now() - interval '1 day') >= 20 then perform app.fail('slow', 'You''ve sent a lot of reports today. Email us if it''s urgent.'); end if;
  select * into x from app.matches where a = least(m.id, o.id) and b = greatest(m.id, o.id);
  ev := jsonb_build_object('profile', app.card(m, o),
    'photos', (select coalesce(jsonb_agg(p.path order by p.pos), '[]') from app.photos p where p.member = o.id),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('from', case when g.sender = m.id then m.name else o.name end, 'about', g.sender = o.id, 'body', g.body, 'photo', g.photo, 'flag', g.flag, 'at', g.at) order by g.id), '[]')
       from (select * from app.messages where match = x.id order by id desc limit 40) g));
  insert into app.reports (by_id, about_id, by_name, about_name, reason, details, evidence, urgent) values (m.id, o.id, m.name, o.name, r, app.clean(args->>'details', 1000), ev, r in ('under18','threat'));
  if coalesce((args->>'block')::boolean, true) then perform app.block(jsonb_build_object('id', o.id)); end if;
  perform app.nudge(a.id, 'admin') from app.members a where a.role = 'admin';
  return '{}';
end $$;

create function app.seen_notice(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(true);
begin update app.notices set seen = true where member = m.id and id = (args->>'id')::bigint; return '{}'; end $$;

create function app.feedback(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(true); t text := app.clean(args->>'body', 2000);
begin
  if char_length(t) < 3 then perform app.fail('bad', 'Write a bit more first.'); end if;
  if (select count(*) from app.feedback where member = m.id and at > now() - interval '1 day') >= 30 then perform app.fail('slow', 'That''s a lot of messages today. Try again tomorrow.'); end if;
  insert into app.feedback (member, name, body, screen, device) values (m.id, m.name, t, app.clean(args->>'screen', 40), app.clean(args->>'device', 200));
  return '{}';
end $$;

-- everything we hold about you, so you can ask for a copy
create function app.my_data(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(true);
begin
  return jsonb_build_object('made_at', now(), 'profile', to_jsonb(m) - 'invite', 'email', (select email from auth.users where id = m.id),
   'photos', (select coalesce(jsonb_agg(jsonb_build_object('file', path, 'status', status, 'added', created_at)), '[]') from app.photos where member = m.id),
   'waves_and_passes_you_made', (select count(*) from app.swipes where who = m.id),
   'messages_you_sent', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'message', body, 'photo', photo) order by id), '[]') from app.messages where sender = m.id),
   'reports_you_made', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'reason', reason, 'details', details)), '[]') from app.reports where by_id = m.id),
   'feedback', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'text', body)), '[]') from app.feedback where member = m.id));
end $$;
