-- Consulta mínima para mantener activo el proyecto (la usa .github/workflows/mantener-supabase.yml).
-- No lee tablas ni devuelve datos. Se ejecuta en Supabase > SQL Editor y se puede repetir sin problema.
create or replace function public.ping()
returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;

revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
