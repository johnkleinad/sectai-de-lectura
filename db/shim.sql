-- Solo para desarrollo y pruebas: imita lo que Amplify ya trae (roles, auth."user" y auth.uid()).
do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin nobypassrls', r); end if;
  end loop;
end $$;
create schema auth;
create table auth."user" (id text primary key, name text not null, email text not null unique, "emailVerified" boolean not null default true, "createdAt" timestamptz not null default now());
create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('app.uid', true), '') $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
