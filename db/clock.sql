-- Solo para pruebas: permite fijar la hora.
create or replace function club.clock() returns timestamptz language sql stable as
$$ select coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now()) $$;
