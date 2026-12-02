-- Panel profesional de Senderomente: perfil configurable, pacientes asignados y citas.
-- Se ejecuta DESPUÉS de 20261202_roles.sql: Supabase > SQL Editor > New query > pegar > Run.
-- Se puede volver a ejecutar sin problema.
-- Aquí NO se guardan notas clínicas: solo nombre, correo, asignaciones y horarios.

-- 1. Nombre para mostrar en cada perfil
alter table public.perfiles add column if not exists nombre text;

-- 2. Función auxiliar: el rol de quien está conectado
create or replace function public.mi_rol()
returns public.rol_app
language sql
stable
security definer
set search_path = ''
as $$
  select rol from public.perfiles where id = (select auth.uid())
$$;
revoke execute on function public.mi_rol() from public, anon;
grant execute on function public.mi_rol() to authenticated;

-- 3. Cada persona puede cambiar solo su nombre (nunca su rol)
revoke update on public.perfiles from authenticated;
grant update (nombre) on public.perfiles to authenticated;
drop policy if exists "editar_mi_nombre" on public.perfiles;
create policy "editar_mi_nombre" on public.perfiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 4. Atenciones y áreas de especialidad de cada profesional
create table if not exists public.perfiles_profesionales (
  id uuid primary key references public.perfiles (id) on delete cascade,
  atenciones text[] not null default '{}',
  especialidades text[] not null default '{}',
  actualizado_en timestamptz not null default now()
);
alter table public.perfiles_profesionales enable row level security;

drop policy if exists "ver_mi_perfil_profesional" on public.perfiles_profesionales;
create policy "ver_mi_perfil_profesional" on public.perfiles_profesionales
  for select to authenticated
  using (id = (select auth.uid()) or public.mi_rol() = 'superadministrador');

drop policy if exists "crear_mi_perfil_profesional" on public.perfiles_profesionales;
create policy "crear_mi_perfil_profesional" on public.perfiles_profesionales
  for insert to authenticated
  with check (id = (select auth.uid()) and public.mi_rol() in ('profesional', 'superadministrador'));

drop policy if exists "editar_mi_perfil_profesional" on public.perfiles_profesionales;
create policy "editar_mi_perfil_profesional" on public.perfiles_profesionales
  for update to authenticated
  using (id = (select auth.uid()) and public.mi_rol() in ('profesional', 'superadministrador'))
  with check (id = (select auth.uid()) and public.mi_rol() in ('profesional', 'superadministrador'));

-- 5. Pacientes asignados a cada profesional (solo el superadministrador las crea, desde Supabase)
create table if not exists public.asignaciones (
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (profesional_id, paciente_id)
);
alter table public.asignaciones enable row level security;

drop policy if exists "ver_mis_asignaciones" on public.asignaciones;
create policy "ver_mis_asignaciones" on public.asignaciones
  for select to authenticated
  using (
    profesional_id = (select auth.uid())
    or paciente_id = (select auth.uid())
    or public.mi_rol() = 'superadministrador'
  );

-- Un profesional puede ver el nombre y el correo de SUS pacientes asignados (y de nadie más)
drop policy if exists "ver_mis_pacientes" on public.perfiles;
create policy "ver_mis_pacientes" on public.perfiles
  for select to authenticated
  using (
    exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid()) and a.paciente_id = perfiles.id
    )
    or public.mi_rol() = 'superadministrador'
  );

-- 6. Citas (hoy se cargan desde Supabase; luego las llenará la conexión con Cal.com)
create table if not exists public.citas (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  inicio timestamptz not null,
  fin timestamptz not null,
  tipo text not null default 'sesion',
  estado text not null default 'programada',
  check (fin > inicio)
);
create index if not exists citas_profesional_inicio on public.citas (profesional_id, inicio);
alter table public.citas enable row level security;

drop policy if exists "ver_mis_citas" on public.citas;
create policy "ver_mis_citas" on public.citas
  for select to authenticated
  using (
    profesional_id = (select auth.uid())
    or paciente_id = (select auth.uid())
    or public.mi_rol() = 'superadministrador'
  );

-- 7. Quien no ha iniciado sesión no ve nada de esto
revoke all on public.perfiles_profesionales, public.asignaciones, public.citas from anon;
