-- Lo único que se puede llamar desde fuera. Cada función corre con los permisos de quien llama.
create function club.iso(t timestamptz) returns text language sql immutable as
$$ select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;
-- La hora la pone el teléfono. Si va adelantada más de 5 minutos, se usa la del servidor.
create function club.phone_time(t text) returns timestamptz language sql stable as
$$ select case when t::timestamptz > club.clock() + interval '5 minutes' then club.clock() else t::timestamptz end $$;
create function club.ints(a jsonb) returns int[] language sql immutable as $$ select coalesce(array_agg(x::int order by n), '{}') from jsonb_array_elements_text(a) with ordinality e(x, n) $$;
create function club.need(t text, max int, what text) returns text language plpgsql immutable as $$
begin
  if coalesce(trim(t), '') = '' then raise exception 'Falta %', what; end if;
  if length(trim(t)) > max then raise exception 'Es demasiado largo: máximo % letras', max; end if;
  return trim(t);
end $$;
create function club.must_organize(c uuid) returns void language plpgsql stable as $$
begin if not coalesce(club.organizes(c), false) then raise exception 'Solo lo puede hacer quien organiza'; end if; end $$;
create function club.active_book(c uuid) returns uuid language plpgsql stable as $$
declare b uuid; begin
  select id into b from club.book where club_id = c and status = 'active';
  if b is null then raise exception 'Este club todavía no tiene libro'; end if;
  return b;
end $$;
create function club.check_pages(starts int[], last int) returns void language plpgsql immutable as $$
begin
  if coalesce(cardinality(starts), 0) = 0 then raise exception 'Faltan los capítulos'; end if;
  for i in 1..cardinality(starts) loop
    if starts[i] is null or starts[i] < 1 then raise exception 'Capítulo %: falta la página', i; end if;
    if i > 1 and starts[i] <= starts[i - 1] then raise exception 'Capítulo %: empieza antes que el anterior', i; end if;
  end loop;
  if last is null or last < starts[cardinality(starts)] then raise exception 'Revisa la última página del libro'; end if;
end $$;
create function club.save_plan(b uuid, a jsonb) returns void language plpgsql as $$
declare total int; nxt int := 1; prev_day date; prev_end int; r record;
begin
  select count(*) into total from club.chapters(b);
  for r in select (v->>'from')::int f, (v->>'to')::int t from jsonb_array_elements(a->'sessions') with ordinality e(v, n) order by n loop
    if r.f <> nxt or r.t < r.f then raise exception 'Las sesiones deben cubrir todos los capítulos, en orden'; end if;
    nxt := r.t + 1;
  end loop;
  if nxt <> total + 1 then raise exception 'Las sesiones deben cubrir todos los capítulos, en orden'; end if;
  if jsonb_array_length(a->'meetings') = 0 then raise exception 'Falta la fecha de la reunión'; end if;
  for r in select nullif(v->>'date', '')::date d, (v->>'upTo')::int u, n from jsonb_array_elements(a->'meetings') with ordinality e(v, n) order by n loop
    if r.d is null then raise exception 'Falta la fecha de la reunión'; end if;
    if r.n > 1 and (r.d <= prev_day or r.u <= prev_end) then raise exception 'Las reuniones deben ir en orden'; end if;
    prev_day := r.d; prev_end := r.u;
  end loop;
  if prev_end <> total then raise exception 'La última reunión debe cubrir el libro completo'; end if;
  delete from club.session where book_id = b;
  insert into club.session select b, n, (v->>'from')::int, (v->>'to')::int from jsonb_array_elements(a->'sessions') with ordinality e(v, n);
  delete from club.meeting where book_id = b and ord > jsonb_array_length(a->'meetings');
  insert into club.meeting select b, n, (v->>'date')::date, (v->>'upTo')::int from jsonb_array_elements(a->'meetings') with ordinality e(v, n)
    on conflict (book_id, ord) do update set held_on = excluded.held_on, up_to_ord = excluded.up_to_ord;
end $$;

-- ---------- Leer ----------
create function club.view(c uuid) returns jsonb language plpgsql stable as $$
declare b uuid; p uuid;
begin
  select id into b from club.book where club_id = c and status = 'active';
  select id into p from club.poll where club_id = c order by created_at desc limit 1;
  return (select jsonb_build_object(
    'id', k.id, 'name', k.name, 'description', k.description, 'access', k.access,
    'code', (select code from club.invite where club_id = c), 'role', m.role, 'shareStats', m.share_stats,
    'members', (select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'role', x.role) order by a.name, a.id) from club.membership x join club.account a on a.id = x.account_id where x.club_id = c),
    'book', (select jsonb_build_object('id', id, 'title', title, 'author', author) from club.book where id = b),
    'chapters', (select coalesce(jsonb_agg(jsonb_build_object('ord', ord, 'label', label, 'title', title) order by ord), '[]') from club.chapters(b)),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('ord', ord, 'from', from_ord, 'to', to_ord) order by ord), '[]') from club.session where book_id = b),
    'meetings', (select coalesce(jsonb_agg(jsonb_build_object('ord', ord, 'date', held_on, 'upTo', up_to_ord) order by ord), '[]') from club.meeting where book_id = b),
    'edition', (select jsonb_build_object('starts', starts, 'last', last_page, 'own', account_id is not null) from club.edition where book_id = b order by account_id nulls last limit 1),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'accountId', account_id, 'chapter', chapter_ord, 'body', body, 'visibility', visibility, 'removed', removed, 'createdAt', club.iso(created_at)) order by chapter_ord, created_at, id), '[]') from club.comment where book_id = b),
    'waiting', (select coalesce(jsonb_agg(jsonb_build_object('chapter', chapter_ord, 'n', n) order by chapter_ord), '[]') from club.waiting(b)),
    'progress', (select coalesce(jsonb_agg(jsonb_build_object('accountId', account_id, 'chapters', chapters) order by account_id), '[]') from club.progress_of_all(b)),
    'totals', (select jsonb_build_object('people', people, 'pages', pages, 'chapters', chapters) from club.totals(c)),
    'shared', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'pages', pages, 'chapters', chapters) order by pages desc, name), '[]') from club.shared_stats(c)),
    'wishes', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'accountId', w.account_id, 'title', w.title, 'author', w.author, 'note', w.note,
        'support', (select coalesce(jsonb_agg(s.account_id order by s.account_id), '[]') from club.wish_support s join club.membership y on y.account_id = s.account_id and y.club_id = c where s.wish_id = w.id)) order by w.created_at, w.id), '[]')
      from club.wish w join club.membership x on x.account_id = w.account_id and x.club_id = c),
    'poll', (select jsonb_build_object('id', q.id, 'state', q.state, 'mine', (select ord from club.ballot where poll_id = p),
        'options', (select jsonb_agg(jsonb_build_object('ord', o.ord, 'title', o.title, 'author', o.author, 'n', n.n) order by o.ord) from club.poll_option o join club.poll_counts(p) n on n.ord = o.ord where o.poll_id = p)) from club.poll q where q.id = p),
    'sheets', (select coalesce(jsonb_agg(jsonb_build_object('meeting', s.meeting_ord, 'questions', s.questions, 'madeBy', s.made_by,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('commentId', i.id, 'accountId', i.account_id, 'chapter', i.chapter_ord, 'body', i.body) order by i.chapter_ord, i.id), '[]') from club.sheet_items(b, s.meeting_ord) i)) order by s.meeting_ord), '[]') from club.sheet s where s.book_id = b),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('commentId', comment_id, 'accountId', account_id, 'chapter', chapter_ord, 'body', body, 'reasons', reasons) order by chapter_ord, comment_id), '[]') from club.reports(c)))
  from club.club k join club.membership m on m.club_id = k.id and m.account_id = club.me() where k.id = c);
end $$;

create function public.club_home() returns jsonb language plpgsql stable as $$
begin
  if club.me() is null then raise exception 'Entra a tu cuenta primero'; end if;
  return jsonb_build_object(
    'now', club.iso(club.clock()),
    'me', (select jsonb_build_object('id', id, 'name', name) from club.account where id = club.me()),
    'schedule', (select jsonb_build_object('days', days, 'at', to_char(at, 'HH24:MI'), 'minutes', minutes, 'notify', notify, 'pausedUntil', paused_until) from club.schedule),
    'marks', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'bookId', book_id, 'chapter', chapter_ord, 'runId', run_id, 'at', club.iso(marked_at), 'pages', pages, 'undoneAt', club.iso(undone_at)) order by marked_at, id), '[]') from club.reading_mark),
    'runs', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'closed', r.closed, 'events',
        (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'at', club.iso(e.at), 'typed', e.typed) order by e.at, e.received_at, e.id), '[]') from club.reading_event e where e.run_id = r.id)) order by r.id), '[]') from club.reading_run r),
    'booksFinished', (select count(*) from club.book b where exists (select 1 from club.session s where s.book_id = b.id)
        and not exists (select 1 from club.chapters(b.id) h where not club.has_read(b.id, h.ord))),
    'clubs', (select coalesce(jsonb_agg(club.view(m.club_id) order by m.joined_at, m.club_id), '[]') from club.membership m where m.account_id = club.me()),
    'directory', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from club.directory() d));
end $$;

-- ---------- Cambiar ----------
create function public.do_register(a jsonb) returns void language sql as
$$ insert into club.account (id, name) values (club.me(), club.need(a->>'name', 60, 'tu nombre')) on conflict (id) do update set name = excluded.name $$;
create function public.do_event(a jsonb) returns void language plpgsql as $$
begin
  if a->>'kind' = 'start' then
    if exists (select 1 from club.reading_run where not closed and id <> (a->>'runId')::uuid) then raise exception 'Ya tienes una lectura abierta'; end if;
    insert into club.reading_run (id, account_id) values ((a->>'runId')::uuid, club.me()) on conflict (id) do nothing;
  end if;
  insert into club.reading_event (id, run_id, kind, at, typed) values ((a->>'id')::uuid, (a->>'runId')::uuid, a->>'kind', club.phone_time(a->>'at'), coalesce((a->>'typed')::boolean, false)) on conflict (id) do nothing;
  if a->>'kind' = 'end' then update club.reading_run set closed = true where id = (a->>'runId')::uuid; end if;
end $$;
create function public.do_mark(a jsonb) returns void language plpgsql as $$
declare e club.edition; ch int := (a->>'chapter')::int; b uuid := (a->>'bookId')::uuid;
begin
  select * into e from club.edition where book_id = b order by account_id nulls last limit 1;
  if e.id is null or ch is null or ch < 1 or ch > cardinality(e.starts) then raise exception 'Ese capítulo no existe'; end if;
  insert into club.reading_mark (id, account_id, book_id, chapter_ord, run_id, marked_at, pages)
  values ((a->>'id')::uuid, club.me(), b, ch, (a->>'runId')::uuid, club.phone_time(a->>'at'), coalesce(e.starts[ch + 1], e.last_page + 1) - e.starts[ch]) on conflict do nothing;
end $$;
create function public.do_unmark(a jsonb) returns void language sql as
$$ update club.reading_mark set undone_at = club.phone_time(a->>'at') where book_id = (a->>'bookId')::uuid and chapter_ord = (a->>'chapter')::int and undone_at is null $$;
create function public.do_add_comment(a jsonb) returns void language plpgsql as $$
begin
  if not club.has_read((a->>'bookId')::uuid, (a->>'chapter')::int) then raise exception 'Marca el capítulo como leído antes de comentarlo'; end if;
  insert into club.comment (book_id, account_id, chapter_ord, body, visibility) values ((a->>'bookId')::uuid, club.me(), (a->>'chapter')::int, club.need(a->>'body', 4000, 'el comentario'), a->>'visibility');
end $$;
create function public.do_delete_comment(a jsonb) returns void language sql as $$ delete from club.comment where id = (a->>'id')::uuid $$;
create function public.do_report(a jsonb) returns void language sql as
$$ insert into club.report (comment_id, account_id, reason) values ((a->>'id')::uuid, club.me(), a->>'reason') on conflict do nothing $$;
create function public.do_resolve_report(a jsonb) returns void language plpgsql as $$
begin
  if a->>'action' = 'remove' then perform club.remove_comment((a->>'id')::uuid);
  elsif a->>'action' = 'later' then perform club.push_back((a->>'id')::uuid, (a->>'chapter')::int);
  else perform club.keep_comment((a->>'id')::uuid); end if;
end $$;
create function public.do_save_schedule(a jsonb) returns void language plpgsql as $$
declare d int[] := (select coalesce(array_agg(distinct x order by x), '{}') from unnest(club.ints(a->'days')) x); m int := (a->>'minutes')::int;
begin
  if cardinality(d) = 0 or not d <@ array[1,2,3,4,5,6,7] then raise exception 'Elige al menos un día'; end if;
  if m is null or m not between 5 and 240 then raise exception 'El tiempo va de 5 a 240 minutos'; end if;
  insert into club.schedule values (club.me(), d, (a->>'at')::time, m, (a->>'notify')::boolean, (a->>'pausedUntil')::date)
  on conflict (account_id) do update set days = excluded.days, at = excluded.at, minutes = excluded.minutes, notify = excluded.notify, paused_until = excluded.paused_until;
end $$;
create function public.do_save_edition(a jsonb) returns void language plpgsql as $$
declare b uuid := (a->>'bookId')::uuid; s int[] := club.ints(a->'starts'); n int := (select count(*) from club.chapters(b));
begin
  if cardinality(s) <> n then raise exception 'Tu edición debe tener % capítulos', n; end if;
  perform club.check_pages(s, (a->>'last')::int);
  insert into club.edition (book_id, account_id, starts, last_page) values (b, club.me(), s, (a->>'last')::int)
  on conflict (book_id, account_id) do update set starts = excluded.starts, last_page = excluded.last_page;
end $$;
create function public.do_share_stats(a jsonb) returns void language sql as
$$ update club.membership set share_stats = (a->>'on')::boolean where club_id = (a->>'clubId')::uuid and account_id = club.me() $$;
create function public.do_add_wish(a jsonb) returns void language sql as
$$ insert into club.wish (account_id, title, author, note) values (club.me(), club.need(a->>'title', 200, 'el título'), left(trim(coalesce(a->>'author', '')), 200), left(trim(coalesce(a->>'note', '')), 500)) $$;
create function public.do_remove_wish(a jsonb) returns void language sql as $$ delete from club.wish where id = (a->>'id')::uuid $$;
create function public.do_support_wish(a jsonb) returns void language plpgsql as $$
begin
  if (a->>'on')::boolean then insert into club.wish_support values ((a->>'id')::uuid, club.me()) on conflict do nothing;
  else delete from club.wish_support where wish_id = (a->>'id')::uuid and account_id = club.me(); end if;
end $$;
create function public.do_open_poll(a jsonb) returns void language plpgsql as $$
declare c uuid := (a->>'clubId')::uuid; p uuid;
begin
  perform club.must_organize(c);
  if exists (select 1 from club.poll where club_id = c and state = 'open') then raise exception 'Ya hay una votación abierta'; end if;
  if jsonb_array_length(a->'wishIds') not between 2 and 6 then raise exception 'Elige de 2 a 6 libros'; end if;
  insert into club.poll (club_id, created_at) values (c, clock_timestamp()) returning id into p;
  insert into club.poll_option select p, n, w.title, w.author from jsonb_array_elements_text(a->'wishIds') with ordinality e(x, n) join club.wish w on w.id = x::uuid join club.membership m on m.account_id = w.account_id and m.club_id = c;
end $$;
create function public.do_vote(a jsonb) returns void language plpgsql as $$
declare p uuid := (select id from club.poll where club_id = (a->>'clubId')::uuid and state = 'open');
begin
  if p is null then raise exception 'No hay votación abierta'; end if;
  insert into club.ballot values (p, club.me(), (a->>'ord')::int) on conflict (poll_id, account_id) do update set ord = excluded.ord;
end $$;
create function public.do_close_poll(a jsonb) returns void language plpgsql as $$
begin perform club.must_organize((a->>'clubId')::uuid); update club.poll set state = 'closed' where club_id = (a->>'clubId')::uuid and state = 'open'; end $$;
create function public.do_create_book(a jsonb) returns void language plpgsql as $$
declare c uuid := (a->>'clubId')::uuid; b uuid := gen_random_uuid(); s int[] := club.ints(a->'starts');
begin
  perform club.must_organize(c);
  perform club.need(a->>'title', 200, 'el título');
  perform club.check_pages(s, (a->>'last')::int);
  if jsonb_array_length(a->'labels') <> cardinality(s) then raise exception 'Cada capítulo necesita número y página'; end if;
  update club.book set status = 'finished' where club_id = c and status = 'active';
  insert into club.book (id, club_id, title, author) values (b, c, trim(a->>'title'), trim(coalesce(a->>'author', '')));
  insert into club.chapter select b, n, club.need(x, 40, 'el número del capítulo'), coalesce(trim(a->'titles'->>(n::int - 1)), '') from jsonb_array_elements_text(a->'labels') with ordinality e(x, n);
  insert into club.edition (book_id, account_id, starts, last_page) values (b, null, s, (a->>'last')::int);
  perform club.save_plan(b, a);
end $$;
create function public.do_set_plan(a jsonb) returns void language plpgsql as $$
begin perform club.must_organize((a->>'clubId')::uuid); perform club.save_plan(club.active_book((a->>'clubId')::uuid), a); end $$;
create function public.do_finish_book(a jsonb) returns void language plpgsql as $$
begin perform club.must_organize((a->>'clubId')::uuid); update club.book set status = 'finished' where club_id = (a->>'clubId')::uuid and status = 'active'; end $$;
create function public.do_make_sheet(a jsonb) returns void language plpgsql as $$
declare c uuid := (a->>'clubId')::uuid; b uuid;
begin
  perform club.must_organize(c); b := club.active_book(c);
  insert into club.sheet (book_id, meeting_ord, comment_ids) select b, (a->>'meeting')::int, coalesce(array_agg(id), '{}') from club.sheet_source(b, (a->>'meeting')::int)
  on conflict (book_id, meeting_ord) do update set comment_ids = excluded.comment_ids, updated_at = now();
end $$;
create function public.do_save_questions(a jsonb) returns void language plpgsql as $$
declare c uuid := (a->>'clubId')::uuid;
begin
  perform club.must_organize(c);
  update club.sheet set questions = (select coalesce(array_agg(trim(x) order by n) filter (where trim(x) <> ''), '{}') from jsonb_array_elements_text(a->'questions') with ordinality e(x, n))
   where book_id = club.active_book(c) and meeting_ord = (a->>'meeting')::int;
end $$;
create function public.do_create_club(a jsonb) returns void language sql as $$ select club.create_club(club.need(a->>'name', 80, 'el nombre'), left(coalesce(a->>'description', ''), 500), a->>'access') $$;
create function public.do_edit_club(a jsonb) returns void language plpgsql as $$
begin perform club.must_organize((a->>'clubId')::uuid);
  update club.club set name = club.need(a->>'name', 80, 'el nombre'), description = left(trim(coalesce(a->>'description', '')), 500), access = a->>'access' where id = (a->>'clubId')::uuid; end $$;
create function public.do_join_open(a jsonb) returns void language sql as $$ select club.join_open((a->>'clubId')::uuid) $$;
create function public.do_join_code(a jsonb) returns void language sql as $$ select club.join_code(trim(a->>'code')) $$;
create function public.do_new_code(a jsonb) returns void language sql as $$ select club.new_code((a->>'clubId')::uuid) $$;
create function public.do_leave(a jsonb) returns void language sql as $$ select club.leave((a->>'clubId')::uuid) $$;
create function public.do_remove_member(a jsonb) returns void language sql as $$ select club.remove_member((a->>'clubId')::uuid, a->>'accountId') $$;
create function public.do_set_role(a jsonb) returns void language sql as $$ select club.set_role((a->>'clubId')::uuid, a->>'accountId', a->>'role') $$;
create function public.do_spend_ai(a jsonb) returns void language sql as $$ select club.spend_ai((a->>'clubId')::uuid, a->>'kind') $$;
create function public.do_save_push(a jsonb) returns void language sql as
$$ insert into club.push_subscription (endpoint, account_id, p256dh, auth) values (a->>'endpoint', club.me(), a->>'p256dh', a->>'auth') on conflict (endpoint) do nothing $$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'do\_%' or p.proname = 'club_home') loop
    execute 'revoke all on function ' || f || ' from public';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'club' and p.proname in ('iso','phone_time','ints','need','must_organize','active_book','check_pages','save_plan','view') loop
    execute 'revoke all on function ' || f || ' from public';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
