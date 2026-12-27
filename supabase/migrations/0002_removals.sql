-- Everything that removes something, kept together.

create function app.photo_remove(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); p text;
begin
  if m.ready and (select count(*) from app.photos where member = m.id and status <> 'no' and id <> (args->>'id')::uuid) = 0 then perform app.fail('bad', 'Add another photo first. Your profile needs at least one.'); end if;
  delete from app.photos where id = (args->>'id')::uuid and member = m.id returning path into p;
  return app.save_profile('{}') || jsonb_build_object('removed', p);
end $$;

create function app.undo_pass(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(); w uuid; o app.members;
begin
  delete from app.swipes where who = m.id and kind = 'pass' and whom = (select whom from app.swipes where who = m.id and kind = 'pass' and at > now() - interval '1 hour' order by at desc limit 1) returning whom into w;
  if w is null then return '{}'; end if;
  select * into o from app.members where id = w;
  if not app.fits(m, o) then return '{}'; end if;
  return jsonb_build_object('person', app.card(m, o));
end $$;

create function app.forget_passes(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin delete from app.swipes where who = m.id and kind = 'pass'; return app.discover('{}'); end $$;

create function app.unblock(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me();
begin delete from app.blocks where who = m.id and whom = (args->>'id')::uuid; return app.blocked_list('{}'); end $$;

create function app.punish(m app.members, w uuid, act text, msg text) returns void language plpgsql security definer set search_path = '' as $$
declare o app.members; t text := app.clean(msg, 500);
begin
  if act = 'none' then return; end if;
  select * into o from app.members where id = w;
  if not found then perform app.fail('gone', 'That account has been deleted.'); end if;
  if o.role = 'admin' then perform app.fail('no', 'You can''t do that to an admin account.'); end if;
  if act = 'warn' then insert into app.notices (member, body) values (w, case when t = '' then 'One of your messages or photos broke the house rules. Please read them again.' else t end); perform app.nudge(w, 'notice');
  elsif act = 'suspend' then update app.members set status = 'suspended', suspended_until = now() + interval '7 days', status_reason = t where id = w; perform app.nudge(w, 'notice');
  elsif act = 'ban' then
    update app.members set status = 'banned', suspended_until = null, status_reason = t where id = w;
    insert into app.barred (email_hash) select encode(extensions.digest(lower(email), 'sha256'), 'hex') from auth.users where id = w and email is not null on conflict do nothing;
    perform app.nudge(w, 'notice');
  elsif act = 'restore' then
    update app.members set status = 'active', suspended_until = null, status_reason = '' where id = w;
    delete from app.barred where email_hash = (select encode(extensions.digest(lower(email), 'sha256'), 'hex') from auth.users where id = w); perform app.nudge(w, 'notice');
  else perform app.fail('bad', 'Pick what to do.'); end if;
  perform app.note(m, case act when 'warn' then 'Warned' when 'suspend' then 'Paused for 7 days' when 'ban' then 'Banned' else 'Let back in' end, o.name || case when t = '' then '' else ': ' || t end);
end $$;

create function app.admin_words(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m app.members := app.boss(); w text := lower(app.clean(args->>'add', 40));
begin
  if args ? 'add' then
    if char_length(w) < 3 then perform app.fail('bad', 'Use a word with at least 3 letters.'); end if;
    if args->>'kind' not in ('stop','rude','money') then perform app.fail('bad', 'Pick what the word should do.'); end if;
    insert into app.words (word, kind) values (w, args->>'kind') on conflict (word) do update set kind = excluded.kind; perform app.note(m, 'Added a filter word', w);
  end if;
  if args ? 'remove' then delete from app.words where id = (args->>'remove')::bigint; perform app.note(m, 'Removed a filter word', ''); end if;
  return jsonb_build_object('words', (select coalesce(jsonb_agg(to_jsonb(x) order by x.kind, x.word), '[]') from app.words x));
end $$;

create function app.srv_try(args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from app.tries where at < now() - interval '1 day';
  if (select count(*) from app.tries where ip = args->>'ip' and at > now() - interval '1 hour') >= 15 or (select count(*) from app.tries where at > now() - interval '1 hour') >= 300 then perform app.fail('slow', 'Too many tries. Wait an hour and try again.'); end if;
  insert into app.tries (ip) values (coalesce(args->>'ip', '?'));
  return '{}';
end $$;

create policy "wotcha remove own photos" on storage.objects for delete to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
