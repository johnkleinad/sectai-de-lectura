-- Club de lectura: esquema y permisos.
-- Dos reglas viven aquí y no en las pantallas: cada club está separado de los demás,
-- y nadie ve un comentario de un capítulo que no ha leído.
create schema club;
-- Amplify solo publica el esquema public. Las tablas viven en club, así que desde fuera
-- solo se puede entrar por las funciones de 002_api.sql. Esas funciones corren con los
-- permisos de quien llama (rol authenticated), y las reglas de este archivo aplican siempre.
grant usage on schema club to authenticated;

-- ---------- Límites, en un solo lugar ----------
create table club.setting (key text primary key, value int not null);
insert into club.setting values
  ('members_per_club', 50), ('clubs_organized', 3), ('clubs_joined', 10),
  ('ai_index_per_account', 10), ('ai_index_per_club', 30), ('ai_sheet_per_club', 8);

-- ---------- Personas y clubes ----------
create table club.account (
  -- Al borrar la cuenta en Amplify se borra todo lo de la persona, en cadena.
  id text primary key references auth."user"(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  staff boolean not null default false,       -- quien atiende reportes de toda la app
  created_at timestamptz not null default now()
);
create table club.club (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  access text not null default 'invite' check (access in ('open','invite')),
  created_at timestamptz not null default now()
);
create table club.invite (club_id uuid primary key references club.club on delete cascade, code text not null unique);
-- El papel es por club: se puede organizar uno y ser integrante de otro.
create table club.membership (
  club_id uuid not null references club.club on delete cascade,
  account_id text not null references club.account on delete cascade,
  role text not null default 'member' check (role in ('organizer','member')),
  state text not null default 'active' check (state in ('active','removed')),
  share_stats boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (club_id, account_id)
);
create index on club.membership (account_id);

-- ---------- Libros ----------
create table club.book (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references club.club on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200), author text not null default '',
  status text not null default 'active' check (status in ('active','finished')),
  created_at timestamptz not null default now()
);
create unique index one_active_book on club.book (club_id) where status = 'active';
create table club.chapter (
  book_id uuid not null references club.book on delete cascade,
  ord int not null check (ord > 0), label text not null, title text not null default '',
  primary key (book_id, ord)
);
create table club.session (
  book_id uuid not null references club.book on delete cascade,
  ord int not null, from_ord int not null, to_ord int not null check (from_ord <= to_ord),
  primary key (book_id, ord)
);
create table club.meeting (
  book_id uuid not null references club.book on delete cascade,
  ord int not null, held_on date not null, up_to_ord int not null,
  primary key (book_id, ord)
);
-- Páginas de cada edición. account_id nulo = la de quien organiza, que sirve de base.
create table club.edition (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references club.book on delete cascade,
  account_id text references club.account on delete cascade,
  starts int[] not null, last_page int not null,
  unique nulls not distinct (book_id, account_id)
);

-- ---------- Lectura ----------
-- Un solo horario por persona, compartido entre todos sus libros.
create table club.schedule (
  account_id text primary key references club.account on delete cascade,
  days int[] not null check (days <@ array[1,2,3,4,5,6,7] and cardinality(days) > 0),
  at time not null, minutes int not null check (minutes between 5 and 240),
  notify boolean not null default false, paused_until date
);
-- Una lectura va de Empezar a Terminar. Se guardan los momentos, no un contador:
-- el teléfono suspende las páginas en segundo plano y un contador mentiría.
create table club.reading_run (
  id uuid primary key,
  account_id text not null references club.account on delete cascade,
  closed boolean not null default false
);
create unique index one_open_run on club.reading_run (account_id) where not closed;
create table club.reading_event (
  id uuid primary key,
  run_id uuid not null references club.reading_run on delete cascade,
  kind text not null check (kind in ('start','pause','resume','confirm','end')),
  at timestamptz not null,
  typed boolean not null default false,   -- la hora salió de una respuesta, no del botón
  received_at timestamptz not null default now()
);
create index on club.reading_event (run_id, at);
-- Registro crudo: qué capítulo marcó cada quien y cuándo, según la hora de su teléfono.
-- Nada se borra: al desmarcar se anota undone_at, y la marca deja de contar.
create table club.reading_mark (
  id uuid primary key,             -- lo genera el teléfono, así reenviar sin conexión no duplica
  account_id text not null references club.account on delete cascade,
  book_id uuid not null, chapter_ord int not null,
  run_id uuid references club.reading_run on delete set null, -- nulo si marcó sin empezar una lectura
  marked_at timestamptz not null,
  received_at timestamptz not null default now(),
  pages int not null check (pages >= 0),  -- en la edición de esa persona
  undone_at timestamptz,
  foreign key (book_id, chapter_ord) references club.chapter on delete cascade
);
create unique index one_live_mark on club.reading_mark (account_id, book_id, chapter_ord) where undone_at is null;
create index on club.reading_mark (book_id, marked_at);

-- ---------- Conversación ----------
create table club.comment (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references club.book on delete cascade,
  account_id text not null references club.account on delete cascade,
  chapter_ord int not null,       -- el capítulo del que habla: decide quién lo ve y en qué reunión entra
  body text not null check (length(body) between 1 and 4000),
  visibility text not null default 'club' check (visibility in ('club','me')),
  removed boolean not null default false,   -- retirado por quien organiza o por el equipo
  created_at timestamptz not null default now(),
  foreign key (book_id, chapter_ord) references club.chapter on delete cascade
);
create index on club.comment (book_id, chapter_ord);
create table club.report (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references club.comment on delete cascade,
  account_id text references club.account on delete set null,
  reason text not null check (reason in ('spoiler','abuse','spam','other')),
  state text not null default 'open' check (state in ('open','done')),
  created_at timestamptz not null default now(),
  unique (comment_id, account_id)
);
-- La hoja guarda qué comentarios lleva y las preguntas. El texto se lee al abrirla,
-- así que si se mueve un corte o se borra un comentario, la hoja no lo enseña.
create table club.sheet (
  book_id uuid not null, meeting_ord int not null,
  comment_ids uuid[] not null default '{}', questions text[] not null default '{}',
  made_by text not null default 'code' check (made_by in ('code','ai')),
  updated_at timestamptz not null default now(),
  primary key (book_id, meeting_ord),
  foreign key (book_id, meeting_ord) references club.meeting on delete cascade
);

-- ---------- Lista de deseos y votación ----------
-- La lista es de la persona. La ven quienes comparten un club con ella.
create table club.wish (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references club.account on delete cascade,
  title text not null check (length(title) between 1 and 200),
  author text not null default '', note text not null default '',
  created_at timestamptz not null default now()
);
create index on club.wish (account_id);
create table club.wish_support (
  wish_id uuid not null references club.wish on delete cascade,
  account_id text not null references club.account on delete cascade,
  primary key (wish_id, account_id)
);
create table club.poll (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references club.club on delete cascade,
  state text not null default 'open' check (state in ('open','closed')),
  created_at timestamptz not null default now()
);
create unique index one_open_poll on club.poll (club_id) where state = 'open';
-- El título se copia: si alguien borra su deseo o su cuenta, la votación sigue entera.
create table club.poll_option (
  poll_id uuid not null references club.poll on delete cascade,
  ord int not null, title text not null, author text not null default '',
  primary key (poll_id, ord)
);
create table club.ballot (
  poll_id uuid not null, account_id text not null references club.account on delete cascade, ord int not null,
  primary key (poll_id, account_id),
  foreign key (poll_id, ord) references club.poll_option on delete cascade
);

create table club.push_subscription (
  endpoint text primary key,
  account_id text not null references club.account on delete cascade,
  p256dh text not null, auth text not null, created_at timestamptz not null default now()
);
-- Cada uso de IA se cuenta antes de hacerlo, para que el gasto tenga techo.
create table club.ai_use (
  id bigint generated always as identity primary key,
  club_id uuid not null references club.club on delete cascade,
  account_id text references club.account on delete set null,
  kind text not null check (kind in ('index','sheet')),
  at timestamptz not null default now()
);
create index on club.ai_use (club_id, kind, at);

-- ---------- Quién pregunta ----------
create function club.me() returns text language sql stable set search_path = '' as $$ select auth.uid() $$;
create function club.clock() returns timestamptz language sql stable as $$ select now() $$;
create function club.today() returns date language sql stable as $$ select (club.clock() at time zone 'America/Mexico_City')::date $$;
create function club.month_start() returns timestamptz language sql stable as
$$ select date_trunc('month', club.clock() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City' $$;
create function club.lim(k text) returns int language sql stable security definer set search_path = '' as $$ select value from club.setting where key = k $$;
create function club.in_club(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from club.membership where club_id = c and account_id = club.me() and state = 'active') $$;
create function club.organizes(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from club.membership where club_id = c and account_id = club.me() and state = 'active' and role = 'organizer') $$;
create function club.club_of(b uuid) returns uuid language sql stable security definer set search_path = '' as $$ select club_id from club.book where id = b $$;
create function club.shares_club(a text) returns boolean language sql stable security definer set search_path = '' as
$$ select a = club.me() or exists (select 1 from club.membership x join club.membership y using (club_id)
   where x.account_id = club.me() and y.account_id = a and x.state = 'active' and y.state = 'active') $$;
create function club.has_read(b uuid, ch int) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from club.reading_mark where account_id = club.me() and book_id = b and chapter_ord = ch and undone_at is null) $$;

-- ---------- Lo que se puede saber sin ver el contenido ----------
create function club.waiting(b uuid) returns table (chapter_ord int, n int) language sql stable security definer set search_path = '' as
$$ select c.chapter_ord, count(*)::int from club.comment c
   where club.in_club(club.club_of(b)) and c.book_id = b and c.visibility = 'club' and not c.removed
     and c.account_id <> club.me() and not club.has_read(b, c.chapter_ord) group by 1 $$;
-- Los títulos de capítulos también cuentan la trama: solo los que ya leíste.
create function club.chapters(b uuid) returns table (ord int, label text, title text) language sql stable security definer set search_path = '' as
$$ select c.ord, c.label, case when club.has_read(b, c.ord) then c.title end
   from club.chapter c where club.in_club(club.club_of(b)) and c.book_id = b order by c.ord $$;
-- Totales del mes. Con menos de 3 lectores no se muestran, porque delatarían a alguien.
create function club.totals(c uuid) returns table (people int, pages int, chapters int) language sql stable security definer set search_path = '' as
$$ select count(distinct k.account_id)::int, coalesce(sum(k.pages),0)::int, count(*)::int
   from club.reading_mark k join club.book b on b.id = k.book_id
   where club.in_club(c) and b.club_id = c and k.undone_at is null and k.marked_at >= club.month_start()
   having count(distinct k.account_id) >= 3 $$;
create function club.shared_stats(c uuid) returns table (name text, pages int, chapters int) language sql stable security definer set search_path = '' as
$$ select a.name, coalesce(sum(k.pages),0)::int, count(k.id)::int
   from club.membership m join club.account a on a.id = m.account_id
   left join (club.reading_mark k join club.book b on b.id = k.book_id and b.club_id = c)
     on k.account_id = m.account_id and k.undone_at is null and k.marked_at >= club.month_start()
   where club.in_club(c) and m.club_id = c and m.state = 'active' and m.share_stats group by a.id, a.name order by 2 desc, 1 $$;
create function club.progress_of_all(b uuid) returns table (account_id text, chapters int) language sql stable security definer set search_path = '' as
$$ select m.account_id, count(k.id)::int from club.membership m
   left join club.reading_mark k on k.account_id = m.account_id and k.book_id = b and k.undone_at is null
   where club.organizes(club.club_of(b)) and m.club_id = club.club_of(b) and m.state = 'active' group by 1 $$;
create function club.poll_counts(p uuid) returns table (ord int, n int) language sql stable security definer set search_path = '' as
$$ select o.ord, count(b.account_id)::int from club.poll_option o join club.poll q on q.id = o.poll_id
   left join club.ballot b on b.poll_id = o.poll_id and b.ord = o.ord
   where club.in_club(q.club_id) and o.poll_id = p group by 1 order by 1 $$;
create function club.directory() returns table (id uuid, name text, description text, members int, book text) language sql stable security definer set search_path = '' as
$$ select c.id, c.name, c.description, (select count(*)::int from club.membership m where m.club_id = c.id and m.state = 'active'),
          (select title from club.book b where b.club_id = c.id and b.status = 'active')
   from club.club c where club.me() is not null and c.access = 'open'
     and not exists (select 1 from club.membership m where m.club_id = c.id and m.account_id = club.me())
   order by 4 desc, c.created_at desc limit 50 $$;

-- ---------- Entrar, salir y administrar ----------
create function club.create_club(n text, d text, a text) returns uuid language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if club.me() is null then raise exception 'Entra a tu cuenta primero'; end if;
  if (select count(*) from club.membership where account_id = club.me() and role = 'organizer' and state = 'active') >= club.lim('clubs_organized')
    then raise exception 'Puedes organizar hasta % clubes', club.lim('clubs_organized'); end if;
  insert into club.club (name, description, access) values (trim(n), trim(d), a) returning id into c;
  insert into club.invite values (c, replace(gen_random_uuid()::text, '-', ''));
  insert into club.membership (club_id, account_id, role) values (c, club.me(), 'organizer');
  return c;
end $$;
create function club.enter(c uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from club.club where id = c for update;
  if exists (select 1 from club.membership where club_id = c and account_id = club.me() and state = 'removed') then raise exception 'No puedes volver a entrar a este club'; end if;
  if club.in_club(c) then return; end if;
  if (select count(*) from club.membership where club_id = c and state = 'active') >= club.lim('members_per_club') then raise exception 'Este club ya está lleno'; end if;
  if (select count(*) from club.membership where account_id = club.me() and state = 'active') >= club.lim('clubs_joined') then raise exception 'Puedes estar en hasta % clubes', club.lim('clubs_joined'); end if;
  insert into club.membership (club_id, account_id) values (c, club.me());
end $$;
create function club.join_open(c uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if club.me() is null or not exists (select 1 from club.club where id = c and access = 'open') then raise exception 'Este club es solo por invitación'; end if;
  perform club.enter(c);
end $$;
create function club.join_code(k text) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  select club_id into c from club.invite where code = k;
  if club.me() is null or c is null then raise exception 'Esa invitación no existe o ya cambió'; end if;
  perform club.enter(c);
end $$;
create function club.new_code(c uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not club.organizes(c) then raise exception 'Solo lo puede hacer quien organiza'; end if;
  update club.invite set code = replace(gen_random_uuid()::text, '-', '') where club_id = c;
end $$;
-- Un club nunca se queda sin quien organice: pasa a quien lleva más tiempo, y si no queda nadie, se borra.
create function club.hand_over(c uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from club.membership where club_id = c and state = 'active') then delete from club.club where id = c;
  elsif not exists (select 1 from club.membership where club_id = c and state = 'active' and role = 'organizer') then
    update club.membership set role = 'organizer' where club_id = c and account_id =
      (select account_id from club.membership where club_id = c and state = 'active' order by joined_at, account_id limit 1);
  end if;
end $$;
create function club.leave(c uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from club.membership where club_id = c and account_id = club.me() and state = 'active';
end $$;
create function club.remove_member(c uuid, a text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not club.organizes(c) then raise exception 'Solo lo puede hacer quien organiza'; end if;
  if a = club.me() then raise exception 'Para irte, usa Salir del club'; end if;
  update club.membership set state = 'removed', role = 'member' where club_id = c and account_id = a;
end $$;
create function club.set_role(c uuid, a text, r text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not club.organizes(c) then raise exception 'Solo lo puede hacer quien organiza'; end if;
  update club.membership set role = r where club_id = c and account_id = a and state = 'active';
  perform club.hand_over(c);
end $$;
-- Corre también cuando alguien borra su cuenta y su membresía cae en cadena.
create function club.on_exit() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform club.hand_over(old.club_id); return null; end $$;
create trigger relay after delete on club.membership for each row execute function club.on_exit();
create function club.remove_comment(k uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from club.comment c where c.id = k and c.visibility = 'club' and
      (club.organizes(club.club_of(c.book_id)) or exists (select 1 from club.account where id = club.me() and staff)))
    then raise exception 'Solo lo puede hacer quien organiza'; end if;
  update club.comment set removed = true where id = k;
  update club.report set state = 'done' where comment_id = k;
end $$;
-- Si un comentario adelanta algo, quien organiza lo pasa a un capítulo posterior.
create function club.push_back(k uuid, to_chapter int) returns void language plpgsql security definer set search_path = '' as $$
begin
  update club.comment c set chapter_ord = to_chapter where c.id = k and c.visibility = 'club' and to_chapter > c.chapter_ord and club.organizes(club.club_of(c.book_id));
  if not found then raise exception 'Solo quien organiza puede pasarlo a un capítulo posterior'; end if;
  update club.report set state = 'done' where comment_id = k;
end $$;
create function club.keep_comment(k uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update club.report r set state = 'done' from club.comment c where r.comment_id = k and c.id = k
    and (club.organizes(club.club_of(c.book_id)) or exists (select 1 from club.account where id = club.me() and staff));
end $$;
-- Lo reportado, con texto: hace falta leerlo para decidir, así que la pantalla avisa antes.
create function club.reports(c uuid) returns table (comment_id uuid, account_id text, chapter_ord int, body text, reasons text[]) language sql stable security definer set search_path = '' as
$$ select k.id, k.account_id, k.chapter_ord, k.body, array_agg(distinct r.reason) from club.report r join club.comment k on k.id = r.comment_id
   where r.state = 'open' and not k.removed and club.club_of(k.book_id) = c
     and (club.organizes(c) or exists (select 1 from club.account where id = club.me() and staff)) group by k.id $$;

-- Comentarios para armar la hoja de una reunión: los del club hasta su último capítulo.
-- Es lo único que recibirá la IA: lo que va después de la reunión no le llega.
create function club.sheet_source(b uuid, m int) returns table (id uuid, account_id text, chapter_ord int, body text) language sql stable security definer set search_path = '' as
$$ select c.id, c.account_id, c.chapter_ord, c.body from club.comment c join club.meeting t on t.book_id = b and t.ord = m
   where club.organizes(club.club_of(b)) and c.book_id = b and c.visibility = 'club' and not c.removed and c.chapter_ord <= t.up_to_ord
     and c.chapter_ord > coalesce((select max(up_to_ord) from club.meeting where book_id = b and ord < m), 0)
   order by c.chapter_ord, c.created_at $$;
create function club.sheet_items(b uuid, m int) returns table (id uuid, account_id text, chapter_ord int, body text) language sql stable security definer set search_path = '' as
$$ select c.id, c.account_id, c.chapter_ord, c.body from club.sheet s
   join club.meeting t on t.book_id = s.book_id and t.ord = s.meeting_ord
   join club.comment c on c.id = any (s.comment_ids) and c.visibility = 'club' and not c.removed
   where s.book_id = b and s.meeting_ord = m and club.in_club(club.club_of(b))
     and (club.organizes(club.club_of(b)) or t.held_on <= club.today()) and c.chapter_ord <= t.up_to_ord
   order by c.chapter_ord, c.created_at $$;
create function club.spend_ai(c uuid, k text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not club.in_club(c) or (k = 'sheet' and not club.organizes(c)) then raise exception 'No tienes permiso para hacer eso'; end if;
  perform 1 from club.club where id = c for update;
  if (select count(*) from club.ai_use where club_id = c and kind = k and at >= club.month_start()) >= club.lim('ai_' || k || '_per_club')
    or (k = 'index' and (select count(*) from club.ai_use where account_id = club.me() and kind = k and at >= club.month_start()) >= club.lim('ai_index_per_account'))
    then raise exception 'Se acabaron los usos de IA de este mes. Puedes hacerlo a mano'; end if;
  insert into club.ai_use (club_id, account_id, kind, at) values (c, club.me(), k, club.clock());
end $$;

-- ---------- Permisos ----------
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'club' loop execute format('alter table club.%I enable row level security', t); end loop;
end $$;
grant select (id, name) on club.account to authenticated;
grant insert (id, name), update (name) on club.account to authenticated;
create policy join_app on club.account for insert to authenticated with check (id = club.me());
create policy mates on club.account for select to authenticated using (club.shares_club(id));
create policy own on club.account for update to authenticated using (id = club.me()) with check (id = club.me());

grant select on club.club, club.invite, club.membership to authenticated;
grant update (name, description, access) on club.club to authenticated;
grant update (share_stats) on club.membership to authenticated;
create policy mine on club.club for select to authenticated using (club.in_club(id));
create policy run on club.club for update to authenticated using (club.organizes(id)) with check (club.organizes(id));
create policy org on club.invite for select to authenticated using (club.organizes(club_id));
create policy mates on club.membership for select to authenticated using (state = 'active' and club.in_club(club_id));
create policy own on club.membership for update to authenticated using (account_id = club.me() and state = 'active') with check (account_id = club.me() and state = 'active');

grant select, insert, update on club.book to authenticated;
create policy mine on club.book for select to authenticated using (club.in_club(club_id));
create policy add on club.book for insert to authenticated with check (club.organizes(club_id));
create policy run on club.book for update to authenticated using (club.organizes(club_id)) with check (club.organizes(club_id));
-- club.chapter no tiene select: los títulos solo salen por club.chapters().
grant insert on club.chapter to authenticated;
create policy add on club.chapter for insert to authenticated with check (club.organizes(club.club_of(book_id)));
do $$ declare t text; begin
  foreach t in array array['session','meeting','sheet'] loop
    execute format('grant select, insert, update, delete on club.%I to authenticated', t);
    execute format('create policy org on club.%I for all to authenticated using (club.organizes(club.club_of(book_id))) with check (club.organizes(club.club_of(book_id)))', t);
  end loop;
  foreach t in array array['session','meeting'] loop
    execute format('create policy mine on club.%I for select to authenticated using (club.in_club(club.club_of(book_id)))', t);
  end loop;
  foreach t in array array['schedule','push_subscription'] loop
    execute format('grant select, insert, update, delete on club.%I to authenticated', t);
    execute format('create policy own on club.%I for all to authenticated using (account_id = club.me()) with check (account_id = club.me())', t);
  end loop;
end $$;
create policy on_the_day on club.sheet for select to authenticated using (club.in_club(club.club_of(book_id)) and exists
  (select 1 from club.meeting m where m.book_id = sheet.book_id and m.ord = sheet.meeting_ord and m.held_on <= club.today()));

grant select, insert, update on club.edition to authenticated;
create policy base on club.edition for select to authenticated using (club.in_club(club.club_of(book_id)) and (account_id is null or account_id = club.me()));
create policy own on club.edition for all to authenticated using (account_id = club.me()) with check (account_id = club.me() and club.in_club(club.club_of(book_id)));
create policy org on club.edition for all to authenticated using (account_id is null and club.organizes(club.club_of(book_id))) with check (account_id is null and club.organizes(club.club_of(book_id)));

-- El registro de lectura se agrega y se corrige, nunca se borra.
grant select, insert on club.reading_run, club.reading_event, club.reading_mark to authenticated;
grant update (closed) on club.reading_run to authenticated;
grant update (undone_at) on club.reading_mark to authenticated;
create policy own_read on club.reading_run for select to authenticated using (account_id = club.me());
create policy own_add on club.reading_run for insert to authenticated with check (account_id = club.me());
create policy own_fix on club.reading_run for update to authenticated using (account_id = club.me()) with check (account_id = club.me());
create policy own_read on club.reading_mark for select to authenticated using (account_id = club.me());
create policy own_add on club.reading_mark for insert to authenticated with check (account_id = club.me() and club.in_club(club.club_of(book_id)));
create policy own_fix on club.reading_mark for update to authenticated using (account_id = club.me()) with check (account_id = club.me());
create policy own_read on club.reading_event for select to authenticated using (exists (select 1 from club.reading_run r where r.id = run_id and r.account_id = club.me()));
create policy own_add on club.reading_event for insert to authenticated with check (exists (select 1 from club.reading_run r where r.id = run_id and r.account_id = club.me()));

-- LA REGLA: lo tuyo siempre; lo de los demás, solo de tus clubes y de capítulos que ya leíste.
grant select, insert, delete on club.comment to authenticated;
create policy no_spoilers on club.comment for select to authenticated using (
  account_id = club.me() or (visibility = 'club' and not removed and club.in_club(club.club_of(book_id)) and club.has_read(book_id, chapter_ord)));
create policy write_own on club.comment for insert to authenticated with check (
  account_id = club.me() and not removed and club.in_club(club.club_of(book_id)) and club.has_read(book_id, chapter_ord));
create policy drop_own on club.comment for delete to authenticated using (account_id = club.me());
grant insert (comment_id, account_id, reason) on club.report to authenticated;
create policy send on club.report for insert to authenticated with check (account_id = club.me() and exists (select 1 from club.comment c where c.id = comment_id and c.account_id <> club.me()));

grant select, insert, delete on club.wish, club.wish_support to authenticated;
create policy mates on club.wish for select to authenticated using (club.shares_club(account_id));
create policy own_add on club.wish for insert to authenticated with check (account_id = club.me());
create policy own_drop on club.wish for delete to authenticated using (account_id = club.me());
create policy mates on club.wish_support for select to authenticated using (club.shares_club(account_id));
create policy own_add on club.wish_support for insert to authenticated with check (account_id = club.me() and exists (select 1 from club.wish w where w.id = wish_id));
create policy own_drop on club.wish_support for delete to authenticated using (account_id = club.me());

grant select, insert on club.poll, club.poll_option to authenticated;
grant update (state) on club.poll to authenticated;
create policy mine on club.poll for select to authenticated using (club.in_club(club_id));
create policy add on club.poll for insert to authenticated with check (club.organizes(club_id));
create policy run on club.poll for update to authenticated using (club.organizes(club_id)) with check (club.organizes(club_id));
create policy mine on club.poll_option for select to authenticated using (exists (select 1 from club.poll p where p.id = poll_id));
create policy add on club.poll_option for insert to authenticated with check (exists (select 1 from club.poll p where p.id = poll_id and club.organizes(p.club_id)));
grant select, insert, update on club.ballot to authenticated;
create policy own_read on club.ballot for select to authenticated using (account_id = club.me());
create policy own_add on club.ballot for insert to authenticated with check (account_id = club.me() and exists (select 1 from club.poll p where p.id = poll_id and p.state = 'open'));
create policy own_fix on club.ballot for update to authenticated using (account_id = club.me()) with check (account_id = club.me() and exists (select 1 from club.poll p where p.id = poll_id and p.state = 'open'));

revoke all on all functions in schema club from public;
grant execute on all functions in schema club to authenticated;
revoke execute on function club.enter(uuid), club.hand_over(uuid), club.on_exit() from authenticated;
