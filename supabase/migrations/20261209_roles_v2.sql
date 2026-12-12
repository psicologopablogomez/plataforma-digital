-- Roles de Senderomente, versión 2: paciente · profesional · superadministrador.
-- Una persona puede tener varios roles: un rol principal y roles adicionales.
-- Se ejecuta DESPUÉS de 20261202_roles.sql y 20261203_panel_profesional.sql:
--   Supabase > SQL Editor > New query > pegar > Run.
-- Se puede volver a ejecutar sin problema.
--
-- Es compatible con el sitio actual: la columna vieja "perfiles.rol" y la función "mi_rol()"
-- siguen existiendo (se mantienen sincronizadas) hasta que el código nuevo esté publicado.
-- Después se eliminan con un SQL de limpieza aparte.
--
-- Reglas de seguridad (RLS):
--   * Todas las políticas usan UNA sola función: public.tiene_rol('...').
--   * El superadministrador ve todo (perfiles, perfiles profesionales, asignaciones y citas) y
--     puede crear, editar y borrar asignaciones, citas y perfiles profesionales de cualquiera.
--     Lo hace con su propia sesión: las reglas (RLS) lo dejan solo a él, sin llave secreta.
--   * Un profesional puede crear y editar citas (incluido su estado), pero solo con SUS pacientes
--     asignados (no las borra: para cancelar, cambia el estado).
--   * Un profesional edita el nombre de SUS pacientes y los desvincula (no elimina cuentas).
--     El superadministrador edita el nombre de cualquiera y elimina cuentas (eliminar_usuario),
--     menos la suya.
--   * AGREGAR personas nuevas (crear la cuenta) no se puede hacer desde la base de datos: lo hará
--     /admin y /profesional con acciones de servidor y la llave secreta (Fase B).
--   * Los roles solo se cambian con la función cambiar_roles(), y solo la puede usar el
--     superadministrador, nunca sobre su propia cuenta. Ninguna otra vía de la web cambia roles.
--   * Un profesional solo ve sus asignaciones, sus pacientes y sus citas.
--   * Nadie puede cambiarse el rol desde la web.

-- 1. Renombrar el rol "miembro" a "paciente" (solo si todavía se llama miembro)
do $$ begin
  if exists (
    select 1
    from pg_enum e
    join pg_type t on t.oid = e.enumtypid
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'rol_app' and e.enumlabel = 'miembro'
  ) then
    alter type public.rol_app rename value 'miembro' to 'paciente';
  end if;
end $$;

-- 2. Rol principal y roles adicionales
alter table public.perfiles add column if not exists rol_principal public.rol_app;
alter table public.perfiles add column if not exists roles_adicionales public.rol_app[] not null default '{}';

update public.perfiles set rol_principal = rol where rol_principal is null;

alter table public.perfiles alter column rol_principal set default 'paciente';
alter table public.perfiles alter column rol_principal set not null;
alter table public.perfiles alter column rol set default 'paciente'; -- columna vieja, solo por compatibilidad

-- El rol adicional no puede repetir el principal
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'perfiles_adicionales_sin_principal') then
    alter table public.perfiles
      add constraint perfiles_adicionales_sin_principal
      check (not (rol_principal = any (roles_adicionales)));
  end if;
end $$;

-- 3. La única función que dice qué rol tiene quien está conectado.
--    Es "security definer" para poder leer perfiles sin activar sus propias reglas (evita el bucle).
create or replace function public.tiene_rol(rol_buscado public.rol_app)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.perfiles p
    where p.id = (select auth.uid())
      and (p.rol_principal = rol_buscado or rol_buscado = any (p.roles_adicionales))
  )
$$;
revoke execute on function public.tiene_rol(public.rol_app) from public, anon;
grant execute on function public.tiene_rol(public.rol_app) to authenticated;

-- mi_rol() queda solo por compatibilidad con el código actual; ya no se usa en las reglas.
create or replace function public.mi_rol()
returns public.rol_app
language sql
stable
security definer
set search_path = ''
as $$
  select rol_principal from public.perfiles where id = (select auth.uid())
$$;
revoke execute on function public.mi_rol() from public, anon;
grant execute on function public.mi_rol() to authenticated;

-- 4. Nadie cambia roles desde la web. Solo se cambian desde Supabase (SQL Editor / servidor).
--    Capa 1: permisos de columna. Capa 2: este disparador, por si algún permiso se abre sin querer.
create or replace function public.perfiles_proteger_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      raise exception 'Los perfiles se crean solo automáticamente al crear el usuario.' using errcode = '42501';
    end if;
    if new.id is distinct from old.id
       or new.rol_principal is distinct from old.rol_principal
       or new.roles_adicionales is distinct from old.roles_adicionales
       or new.rol is distinct from old.rol then
      raise exception 'No se puede cambiar el rol desde la web.' using errcode = '42501';
    end if;
  end if;
  new.rol := new.rol_principal; -- mantiene sincronizada la columna vieja
  return new;
end;
$$;

drop trigger if exists perfiles_proteger_roles on public.perfiles;
create trigger perfiles_proteger_roles
  before insert or update on public.perfiles
  for each row execute function public.perfiles_proteger_roles();

-- Permisos de tabla: leer sí; escribir solo el nombre; nada para quien no ha iniciado sesión
revoke all on public.perfiles from anon;
revoke insert, update, delete, truncate on public.perfiles from authenticated;
grant select on public.perfiles to authenticated;
grant update (nombre) on public.perfiles to authenticated;

-- 5. Roles asignados de antemano por correo (rol principal + roles adicionales)
alter table public.roles_pendientes add column if not exists roles_adicionales public.rol_app[] not null default '{}';
revoke all on public.roles_pendientes from anon, authenticated;

-- Aplica los roles pendientes a un perfil. Solo se llama desde los disparadores de abajo.
create or replace function public.aplicar_roles_pendientes(usuario uuid, correo_usuario text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.perfiles p
  set rol_principal = rp.rol,
      roles_adicionales = array_remove(rp.roles_adicionales, rp.rol)
  from public.roles_pendientes rp
  where p.id = usuario
    and lower(rp.correo) = lower(correo_usuario)
$$;
revoke execute on function public.aplicar_roles_pendientes(uuid, text) from public, anon, authenticated;

-- 6. Al crear un usuario: perfil automático, SIEMPRE como paciente (no se lee nada que mande el navegador).
create or replace function public.al_crear_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (id, correo, rol_principal)
  values (new.id, coalesce(new.email, ''), 'paciente')
  on conflict (id) do nothing;

  -- Si el correo ya viene confirmado (usuario creado por invitación), se aplican sus roles pendientes
  if new.email_confirmed_at is not null and new.email is not null then
    perform public.aplicar_roles_pendientes(new.id, new.email);
  end if;
  return new;
end;
$$;
revoke execute on function public.al_crear_usuario() from public, anon, authenticated;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario
  after insert on auth.users
  for each row execute function public.al_crear_usuario();

-- Los roles pendientes solo se aplican cuando la persona CONFIRMA su correo
-- (así nadie hereda un rol registrando el correo de otra persona).
create or replace function public.al_confirmar_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and new.email is not null then
    perform public.aplicar_roles_pendientes(new.id, new.email);
  end if;
  return new;
end;
$$;
revoke execute on function public.al_confirmar_usuario() from public, anon, authenticated;

drop trigger if exists al_confirmar_usuario on auth.users;
create trigger al_confirmar_usuario
  after update of email_confirmed_at on auth.users
  for each row execute function public.al_confirmar_usuario();

-- 7. Perfiles que falten (usuarios creados antes de los disparadores)
insert into public.perfiles (id, correo, rol_principal)
select u.id, coalesce(u.email, ''), 'paciente'
from auth.users u
where not exists (select 1 from public.perfiles p where p.id = u.id)
on conflict (id) do nothing;

-- 8. Tus roles: superadministrador (principal) y profesional (adicional) para contacto@senderomente.com.
--    roles_pendientes es la fuente de los roles que se asignan por correo; al volver a ejecutar
--    este archivo se vuelven a aplicar a las cuentas ya confirmadas.
insert into public.roles_pendientes (correo, rol, roles_adicionales)
values ('contacto@senderomente.com', 'superadministrador', '{profesional}')
on conflict (correo) do update
  set rol = excluded.rol, roles_adicionales = excluded.roles_adicionales;

do $$
declare u record;
begin
  for u in
    select au.id, au.email from auth.users au
    where au.email_confirmed_at is not null
      and exists (select 1 from public.roles_pendientes rp where lower(rp.correo) = lower(au.email))
  loop
    perform public.aplicar_roles_pendientes(u.id, u.email);
  end loop;
end $$;

-- 9. Reglas de seguridad (RLS) con una sola función: tiene_rol()

-- perfiles: cada quien el suyo; el profesional, el de SUS pacientes; el superadministrador, todos
drop policy if exists "ver_mi_perfil" on public.perfiles;
create policy "ver_mi_perfil" on public.perfiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "ver_mis_pacientes" on public.perfiles;
create policy "ver_mis_pacientes" on public.perfiles
  for select to authenticated
  using (
    public.tiene_rol('profesional')
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid()) and a.paciente_id = perfiles.id
    )
  );

drop policy if exists "admin_ve_perfiles" on public.perfiles;
create policy "admin_ve_perfiles" on public.perfiles
  for select to authenticated
  using (public.tiene_rol('superadministrador'));

drop policy if exists "editar_mi_nombre" on public.perfiles;
create policy "editar_mi_nombre" on public.perfiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- El superadministrador edita el nombre de cualquier perfil
drop policy if exists "admin_edita_perfiles" on public.perfiles;
create policy "admin_edita_perfiles" on public.perfiles
  for update to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

-- El profesional edita el nombre de SUS pacientes asignados (solo si son únicamente pacientes)
drop policy if exists "profesional_edita_mis_pacientes" on public.perfiles;
create policy "profesional_edita_mis_pacientes" on public.perfiles
  for update to authenticated
  using (
    public.tiene_rol('profesional')
    and perfiles.rol_principal = 'paciente'
    and cardinality(perfiles.roles_adicionales) = 0
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid()) and a.paciente_id = perfiles.id
    )
  )
  with check (
    public.tiene_rol('profesional')
    and perfiles.rol_principal = 'paciente'
    and cardinality(perfiles.roles_adicionales) = 0
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid()) and a.paciente_id = perfiles.id
    )
  );

-- perfiles_profesionales: solo quien tiene el rol profesional crea y edita el suyo
drop policy if exists "ver_mi_perfil_profesional" on public.perfiles_profesionales;
create policy "ver_mi_perfil_profesional" on public.perfiles_profesionales
  for select to authenticated
  using (id = (select auth.uid()) or public.tiene_rol('superadministrador'));

drop policy if exists "crear_mi_perfil_profesional" on public.perfiles_profesionales;
create policy "crear_mi_perfil_profesional" on public.perfiles_profesionales
  for insert to authenticated
  with check (id = (select auth.uid()) and public.tiene_rol('profesional'));

drop policy if exists "editar_mi_perfil_profesional" on public.perfiles_profesionales;
create policy "editar_mi_perfil_profesional" on public.perfiles_profesionales
  for update to authenticated
  using (id = (select auth.uid()) and public.tiene_rol('profesional'))
  with check (id = (select auth.uid()) and public.tiene_rol('profesional'));

-- asignaciones: el profesional ve las suyas, el paciente la suya, el superadministrador todas
drop policy if exists "ver_mis_asignaciones" on public.asignaciones;
drop policy if exists "asignaciones_profesional" on public.asignaciones;
create policy "asignaciones_profesional" on public.asignaciones
  for select to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'));

-- El profesional puede desvincular a sus pacientes (borrar su propia asignación).
-- Asignar pacientes NO está permitido desde aquí: una asignación nueva la crea el superadministrador
-- o el servidor al dar de alta al paciente, para que nadie se "adjudique" pacientes ajenos.
drop policy if exists "asignaciones_profesional_desvincular" on public.asignaciones;
create policy "asignaciones_profesional_desvincular" on public.asignaciones
  for delete to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'));

drop policy if exists "asignaciones_paciente" on public.asignaciones;
create policy "asignaciones_paciente" on public.asignaciones
  for select to authenticated
  using (paciente_id = (select auth.uid()));

drop policy if exists "asignaciones_admin" on public.asignaciones;
create policy "asignaciones_admin" on public.asignaciones
  for all to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

-- citas: el profesional ve las suyas, el paciente las suyas y el superadministrador todas.
drop policy if exists "ver_mis_citas" on public.citas;
drop policy if exists "citas_profesional" on public.citas;
create policy "citas_profesional" on public.citas
  for select to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'));

-- El profesional crea y edita citas solo con pacientes que tiene asignados, y siempre a su nombre
drop policy if exists "citas_profesional_crear" on public.citas;
create policy "citas_profesional_crear" on public.citas
  for insert to authenticated
  with check (
    profesional_id = (select auth.uid())
    and public.tiene_rol('profesional')
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid()) and a.paciente_id = citas.paciente_id
    )
  );

drop policy if exists "citas_profesional_editar" on public.citas;
create policy "citas_profesional_editar" on public.citas
  for update to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'))
  with check (
    profesional_id = (select auth.uid())
    and public.tiene_rol('profesional')
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid()) and a.paciente_id = citas.paciente_id
    )
  );

drop policy if exists "citas_paciente" on public.citas;
create policy "citas_paciente" on public.citas
  for select to authenticated
  using (paciente_id = (select auth.uid()));

drop policy if exists "citas_admin" on public.citas;
create policy "citas_admin" on public.citas
  for all to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

-- perfiles_profesionales: el superadministrador crea y edita los de cualquier profesional
drop policy if exists "admin_gestiona_perfiles_profesionales" on public.perfiles_profesionales;
create policy "admin_gestiona_perfiles_profesionales" on public.perfiles_profesionales
  for all to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

-- 10. Permisos de tabla. Escribir exige permiso aquí Y que pase una política de la sección 9:
--     en asignaciones solo el superadministrador; en citas el superadministrador y el profesional
--     (solo las suyas, sin borrar); en perfiles_profesionales, el dueño (si es profesional) o el
--     superadministrador. Nadie vacía tablas.
revoke truncate on public.asignaciones, public.citas, public.perfiles_profesionales from authenticated;
grant select, insert, update, delete on public.asignaciones, public.citas, public.perfiles_profesionales to authenticated;
revoke all on public.perfiles, public.perfiles_profesionales, public.asignaciones, public.citas from anon;

-- 11. Cambiar roles desde la web: única vía permitida.
--     Solo la puede usar el superadministrador y nunca sobre su propia cuenta (así nadie se
--     auto-asigna un rol ni se quita el suyo por error; siempre queda al menos un superadministrador).
--     Se llama así:  select public.cambiar_roles('<id del usuario>', 'profesional', '{paciente}');
create or replace function public.cambiar_roles(
  usuario uuid,
  nuevo_principal public.rol_app,
  nuevos_adicionales public.rol_app[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  adicionales public.rol_app[];
begin
  if not public.tiene_rol('superadministrador') then
    raise exception 'Solo el superadministrador puede cambiar roles.' using errcode = '42501';
  end if;
  if usuario = (select auth.uid()) then
    raise exception 'No puedes cambiar tu propio rol.' using errcode = '42501';
  end if;
  if nuevo_principal is null then
    raise exception 'Falta el rol principal.' using errcode = '22004';
  end if;
  if not exists (select 1 from public.perfiles where id = usuario) then
    raise exception 'Esa persona no tiene perfil.' using errcode = 'P0002';
  end if;

  -- Sin repetidos y sin repetir el principal
  adicionales := coalesce(
    array(
      select distinct r from unnest(coalesce(nuevos_adicionales, '{}')) as r
      where r <> nuevo_principal
      order by r
    ),
    '{}'
  );

  update public.perfiles
  set rol_principal = nuevo_principal, roles_adicionales = adicionales
  where id = usuario;
end;
$$;
revoke execute on function public.cambiar_roles(uuid, public.rol_app, public.rol_app[]) from public, anon;
grant execute on function public.cambiar_roles(uuid, public.rol_app, public.rol_app[]) to authenticated;

-- 12. Eliminar cuentas desde la web (borra también perfil, asignaciones y citas de esa persona).
--     * Solo el superadministrador, a cualquiera menos a sí mismo.
--     * Un profesional NO elimina cuentas (se conservan sus citas como registro): solo desvincula
--       a sus pacientes, borrando su propia asignación.
--     Se llama así:  select public.eliminar_usuario('<id del usuario>');
create or replace function public.eliminar_usuario(usuario uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  quien uuid := (select auth.uid());
begin
  if quien is null then
    raise exception 'Debes iniciar sesión.' using errcode = '42501';
  end if;
  if usuario = quien then
    raise exception 'No puedes eliminar tu propia cuenta.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.perfiles where id = usuario) then
    raise exception 'Esa persona no tiene perfil.' using errcode = 'P0002';
  end if;

  if not public.tiene_rol('superadministrador') then
    raise exception 'Solo el superadministrador puede eliminar cuentas. Un profesional puede desvincular a sus pacientes.'
      using errcode = '42501';
  end if;

  delete from auth.users where id = usuario;
end;
$$;
revoke execute on function public.eliminar_usuario(uuid) from public, anon;
grant execute on function public.eliminar_usuario(uuid) to authenticated;
