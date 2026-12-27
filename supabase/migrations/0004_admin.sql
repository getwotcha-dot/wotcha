-- ---------------------------------------------------------------- the person who runs Wotcha
create function app.note(m app.members, w text, d text) returns void language sql security definer set search_path = '' as
$$ insert into app.log (admin, admin_name, what, detail) values (m.id, m.name, w, left(d, 400)) $$;

create function app.new_code() returns text language sql volatile security definer set search_path = '' as
$$ select string_agg(case when i = 4 then '-' else substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 31, 1) end, '' order by i) from (select extensions.gen_random_bytes(10) b) x, generate_series(0, 8) i $$;

create function app.admin_home(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss();
begin
  return jsonb_build_object(
   'reports', (select count(*) from app.reports where status = 'open'), 'urgent', (select count(*) from app.reports where status = 'open' and urgent),
   'photos', (select count(*) from app.photos where status = 'waiting'), 'feedback', (select count(*) from app.feedback where not done),
   'members', (select count(*) from app.members), 'ready', (select count(*) from app.members where ready), 'today', (select count(*) from app.members where last_seen > now() - interval '1 day'),
   'waves', (select count(*) from app.swipes where kind = 'wave'), 'matches', (select count(*) from app.matches), 'messages', (select count(*) from app.messages),
   'talking', (select count(*) from (select match from app.messages group by match having count(distinct sender) = 2) q),
   'invites', (select count(*) from app.invites where not off and uses_left > 0 and expires_at > now()),
   'settings', (select to_jsonb(s) - 'id' from app.settings s),
   'log', (select coalesce(jsonb_agg(jsonb_build_object('who', admin_name, 'what', what, 'detail', detail, 'at', at) order by id desc), '[]') from (select * from app.log order by id desc limit 30) l));
end $$;

create function app.admin_settings(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss(); e text := app.clean(args->>'contact_email', 120);
begin
  if args ? 'contact_email' and e <> '' and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform app.fail('bad', 'That email doesn''t look right.'); end if;
  update app.settings set owner_name = coalesce(app.clean(args->>'owner_name', 60), owner_name), contact_email = coalesce(case when args ? 'contact_email' then e end, contact_email) where args ? 'owner_name' or args ? 'contact_email';
  update app.settings set photo_check = coalesce((args->>'photo_check')::boolean, photo_check), signups_open = coalesce((args->>'signups_open')::boolean, signups_open) where true;
  perform app.note(m, 'Changed settings', (select string_agg(k, ', ') from jsonb_object_keys(args) k));
  return app.admin_home('{}');
end $$;

create function app.admin_reports(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss();
begin
  return jsonb_build_object('reports', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('about_status', (select status from app.members where id = r.about_id), 'before', (select count(*) from app.reports z where z.about_id = r.about_id and z.id <> r.id)) order by r.status desc, r.urgent desc, r.at desc), '[]')
    from (select * from app.reports where status = coalesce(args->>'status', 'open') order by urgent desc, at desc limit 60) r));
end $$;

create function app.admin_decide(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss(); r app.reports; act text := args->>'action';
begin
  if act is null or act not in ('none','warn','suspend','ban') then perform app.fail('bad', 'Pick what to do.'); end if;
  select * into r from app.reports where id = (args->>'id')::bigint and status = 'open' for update;
  if not found then perform app.fail('gone', 'That report is already finished.'); end if;
  if act <> 'none' and r.about_id is not null then perform app.punish(m, r.about_id, act, args->>'message'); end if;
  update app.reports set status = 'done', action = act, note = app.clean(args->>'note', 1000), decided_by = m.id, decided_at = now() where id = r.id;
  if act = 'none' then perform app.note(m, 'Closed a report, no action', r.about_name); end if;
  if r.by_id is not null then insert into app.notices (member, body) values (r.by_id, 'Thanks for reporting ' || r.about_name || '. We looked at it' || case when act = 'none' then ' and didn''t find anything that breaks the rules this time.' else ' and took action.' end || ' You can still block anyone you don''t want to hear from.'); perform app.nudge(r.by_id, 'notice'); end if;
  return '{}';
end $$;

create function app.admin_photos(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss();
begin return jsonb_build_object('photos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path, 'member', o.id, 'name', o.name, 'age', app.age(o.dob), 'at', p.created_at) order by p.created_at), '[]') from (select * from app.photos where status = 'waiting' order by created_at limit 40) p join app.members o on o.id = p.member)); end $$;

create function app.admin_photo(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss(); p app.photos; ok boolean := (args->>'ok')::boolean; w text := app.clean(args->>'reason', 200);
begin
  update app.photos set status = case when ok then 'ok' else 'no' end, reason = case when ok then '' else coalesce(nullif(w, ''), 'It doesn''t fit the photo rules.') end, reviewed_at = now() where id = (args->>'id')::uuid returning * into p;
  if not found then perform app.fail('gone', 'That photo has been removed.'); end if;
  if not ok then
    insert into app.notices (member, body) values (p.member, 'One of your photos wasn''t accepted. ' || p.reason || ' Please add a different one.');
    update app.members set ready = ready and exists (select 1 from app.photos where member = p.member and status <> 'no') where id = p.member;
  end if;
  perform app.nudge(p.member, 'notice');
  perform app.note(m, case when ok then 'Approved a photo' else 'Refused a photo' end, (select name from app.members where id = p.member));
  return '{}';
end $$;

create function app.admin_members(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss(); q text := lower(app.clean(args->>'q', 60));
begin
  return jsonb_build_object('members', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'age', app.age(o.dob), 'city', o.city, 'role', o.role, 'status', o.status, 'until', o.suspended_until, 'ready', o.ready, 'seen', o.last_seen, 'joined', o.created_at, 'email', u.email,
     'photo', (select path from app.photos p where p.member = o.id and p.status = 'ok' order by pos limit 1), 'reports', (select count(*) from app.reports r where r.about_id = o.id)) order by o.created_at desc), '[]')
    from app.members o join auth.users u on u.id = o.id where q = '' or strpos(lower(o.name || ' ' || o.city || ' ' || u.email), q) > 0));
end $$;

create function app.admin_member(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss();
begin perform app.punish(m, (args->>'id')::uuid, args->>'action', args->>'message'); return app.admin_members('{}'); end $$;

create function app.admin_invites(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss();
begin return jsonb_build_object('invites', (select coalesce(jsonb_agg(to_jsonb(i) - 'created_by' || jsonb_build_object('live', not i.off and i.uses_left > 0 and i.expires_at > now(), 'joined', (select coalesce(jsonb_agg(name), '[]') from app.members where invite = i.code)) order by i.created_at desc), '[]') from app.invites i)); end $$;

create function app.admin_invite(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss(); s app.settings; c text;
begin
  select * into s from app.settings;
  if args ? 'off' then update app.invites set off = true where code = args->>'off'; perform app.note(m, 'Turned off an invite', args->>'off'); return app.admin_invites('{}'); end if;
  if s.owner_name = '' or s.contact_email = '' then perform app.fail('owner', 'Add your name and a contact email in Settings first. Testers have to be told who holds their information.'); end if;
  c := app.new_code();
  insert into app.invites (code, label, uses_left, created_by, expires_at) values (c, app.clean(args->>'label', 40), greatest(1, least(20, coalesce((args->>'uses')::int, 1))), m.id, now() + interval '30 days');
  perform app.note(m, 'Made an invite', coalesce(args->>'label', ''));
  return app.admin_invites('{}') || jsonb_build_object('code', c);
end $$;

create function app.admin_reset(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss(); c text := app.new_code(); o app.members;
begin
  select * into o from app.members where id = (args->>'id')::uuid;
  if not found then perform app.fail('gone', 'That account has been deleted.'); end if;
  if o.role = 'admin' and o.id <> m.id then perform app.fail('no', 'You can''t do that to an admin account.'); end if;
  update app.reset_codes set used = true where member = o.id;
  insert into app.reset_codes (hash, member) values (encode(extensions.digest(c, 'sha256'), 'hex'), o.id);
  perform app.note(m, 'Made a password reset code', o.name);
  return jsonb_build_object('code', c, 'name', o.name);
end $$;

create function app.admin_feedback(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss();
begin
  if args ? 'done' then update app.feedback set done = not done where id = (args->>'done')::bigint; end if;
  return jsonb_build_object('feedback', (select coalesce(jsonb_agg(to_jsonb(f) order by f.done, f.id desc), '[]') from (select * from app.feedback order by done, id desc limit 100) f));
end $$;

-- ---------------------------------------------------------------- joining. Only the server function "account" can call these.
create function app.srv_invite(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i app.invites; s app.settings;
begin
  select * into s from app.settings;
  select * into i from app.invites where code = upper(btrim(coalesce(args->>'code', '')));
  if not found or i.off or i.uses_left < 1 or i.expires_at < now() then perform app.fail('code', 'That invite code doesn''t work. Check it, or ask for a new one.'); end if;
  if not s.signups_open and i.role <> 'admin' then perform app.fail('closed', 'New sign-ups are paused at the moment.'); end if;
  if (args->>'dob')::date > (now() at time zone 'Europe/London')::date - interval '18 years' then perform app.fail('under18', 'Wotcha is only for people aged 18 or over.'); end if;
  if args ? 'email' and exists (select 1 from app.barred where email_hash = encode(extensions.digest(lower(args->>'email'), 'sha256'), 'hex')) then perform app.fail('no', 'You can''t join with that email.'); end if;
  return jsonb_build_object('ok', true, 'owner', jsonb_build_object('name', s.owner_name, 'email', s.contact_email));
end $$;

create function app.srv_join(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i app.invites; d date := (args->>'dob')::date; n text := app.clean(args->>'name', 24);
begin
  if d > (now() at time zone 'Europe/London')::date - interval '18 years' then perform app.fail('under18', 'Wotcha is only for people aged 18 or over.'); end if;
  if app.age(d) > 110 then perform app.fail('bad', 'Check your date of birth.'); end if;
  if char_length(n) < 2 or app.flag(n) is not null then perform app.fail('bad', 'Pick a different name.'); end if;
  update app.invites set uses_left = uses_left - 1 where code = upper(btrim(args->>'code')) and not off and uses_left > 0 and expires_at > now() returning * into i;
  if not found then perform app.fail('code', 'That invite code has just been used up.'); end if;
  insert into app.members (id, role, name, dob, invite) values ((args->>'id')::uuid, i.role, n, d, i.code);
  return '{}';
end $$;

create function app.srv_reset(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare w uuid;
begin
  update app.reset_codes r set used = true from auth.users u where u.id = r.member and lower(u.email) = lower(btrim(args->>'email')) and r.hash = encode(extensions.digest(upper(btrim(args->>'code')), 'sha256'), 'hex') and not r.used and r.expires_at > now() returning r.member into w;
  if w is null then perform app.fail('code', 'That code and email don''t go together, or the code is too old.'); end if;
  return jsonb_build_object('id', w);
end $$;

create function app.srv_files(args jsonb) returns jsonb language sql stable security definer set search_path = '' as
$$ select jsonb_build_object('files', coalesce(jsonb_agg(name), '[]')) from storage.objects where bucket_id = 'photos' and (name like (args->>'id') || '/%' or (name like 'chat/%' and split_part(name, '/', 3) = args->>'id')) $$;

-- ---------------------------------------------------------------- the doors
revoke execute on all functions in schema app from public, anon;
do $$ declare f text; begin
  foreach f in array array['my_profile','my_counts','save_profile','photo_add','photo_remove','photo_first','discover','swipe','undo_pass','forget_passes','waves','chats','chat','send','end_chat','block','unblock','blocked_list','report','seen_notice','feedback','my_data',
    'admin_home','admin_settings','admin_reports','admin_decide','admin_photos','admin_photo','admin_members','admin_member','admin_invites','admin_invite','admin_reset','admin_feedback','admin_words'] loop
    execute format('create function public.%I(args jsonb default ''{}'') returns jsonb language sql security invoker set search_path = '''' as $f$ select app.%I(args) $f$', f, f);
    execute format('revoke execute on function public.%I(jsonb) from public, anon, service_role', f);
    execute format('grant execute on function public.%I(jsonb) to authenticated', f);
    execute format('grant execute on function app.%I(jsonb) to authenticated', f);
  end loop;
  foreach f in array array['srv_try','srv_invite','srv_join','srv_reset','srv_files'] loop
    execute format('create function public.%I(args jsonb default ''{}'') returns jsonb language sql security invoker set search_path = '''' as $f$ select app.%I(args) $f$', f, f);
    execute format('revoke execute on function public.%I(jsonb) from public, anon, authenticated', f);
    execute format('grant execute on function public.%I(jsonb) to service_role', f);
    execute format('grant execute on function app.%I(jsonb) to service_role', f);
  end loop;
end $$;
grant execute on function app.can_upload(text), app.can_view(text) to authenticated;
