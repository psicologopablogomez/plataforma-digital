-- Cuentas con contraseña provisional: cambio obligatorio en el primer ingreso y cuentas activas o
-- desactivadas. Se puede correr las veces que haga falta.

-- 1. Dos marcas en cada perfil. Solo el servidor (llave secreta) las cambia.
alter table public.perfiles add column if not exists debe_cambiar_clave boolean not null default false;
alter table public.perfiles add column if not exists activo boolean not null default true;

-- 2. El disparador que protege los roles ahora protege también estas dos marcas:
--    ni siquiera con un permiso abierto por error se pueden cambiar desde la web.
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
    if new.activo is distinct from old.activo
       or new.debe_cambiar_clave is distinct from old.debe_cambiar_clave then
      raise exception 'No se puede cambiar el estado de la cuenta desde la web.' using errcode = '42501';
    end if;
  end if;
  new.rol := new.rol_principal; -- mantiene sincronizada la columna vieja
  return new;
end;
$$;

-- 3. La función única de rol exige además que la cuenta esté activa y que no tenga pendiente
--    el cambio de contraseña provisional. Así la propia base de datos niega todo hasta entonces.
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
      and p.activo
      and not p.debe_cambiar_clave
      and (p.rol_principal = rol_buscado or rol_buscado = any (p.roles_adicionales))
  )
$$;
revoke execute on function public.tiene_rol(public.rol_app) from public, anon;
grant execute on function public.tiene_rol(public.rol_app) to authenticated;
