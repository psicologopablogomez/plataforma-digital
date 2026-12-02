-- Roles de Senderomente (plan, sección 8): miembro · profesional · superadministrador.
-- Se ejecuta una sola vez en Supabase: SQL Editor > New query > pegar > Run.
-- Se puede volver a ejecutar sin problema (no duplica nada).

-- 1. Los tres roles posibles
do $$ begin
  create type public.rol_app as enum ('miembro', 'profesional', 'superadministrador');
exception when duplicate_object then null;
end $$;

-- 2. Un perfil por cada persona registrada, con su rol
create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  correo text not null,
  rol public.rol_app not null default 'miembro',
  creado_en timestamptz not null default now()
);
alter table public.perfiles enable row level security;

-- 3. Roles asignados de antemano, para quien todavía no se ha registrado
create table if not exists public.roles_pendientes (
  correo text primary key,
  rol public.rol_app not null
);
alter table public.roles_pendientes enable row level security; -- sin políticas: nadie la ve desde la web

-- 4. Al crearse un usuario, se le crea el perfil (con el rol pendiente si lo tiene, o "miembro")
create or replace function public.al_crear_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (id, correo, rol)
  values (
    new.id,
    new.email,
    coalesce(
      (select rp.rol from public.roles_pendientes rp where lower(rp.correo) = lower(new.email)),
      'miembro'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.al_crear_usuario() from public, anon, authenticated;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario
  after insert on auth.users
  for each row execute function public.al_crear_usuario();

-- 5. Cada persona solo puede ver su propio perfil. Nadie puede cambiarse el rol desde la web:
--    los roles solo se cambian desde Supabase (como en el paso 6).
drop policy if exists "ver_mi_perfil" on public.perfiles;
create policy "ver_mi_perfil" on public.perfiles
  for select to authenticated
  using (id = (select auth.uid()));

-- 6. Rol de profesional de salud para contacto@senderomente.com
insert into public.roles_pendientes (correo, rol)
values ('contacto@senderomente.com', 'profesional')
on conflict (correo) do update set rol = excluded.rol;

-- Si esa persona ya está registrada, se le asigna ahora mismo
insert into public.perfiles (id, correo, rol)
select id, email, 'profesional'
from auth.users
where lower(email) = 'contacto@senderomente.com'
on conflict (id) do update set rol = 'profesional';
