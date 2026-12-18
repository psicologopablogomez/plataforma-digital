-- Asignación automática: cuando una persona que se registró sola CONFIRMA su correo y queda como
-- paciente sin ningún profesional, se le asigna el único profesional activo. Así puede reservar su
-- primera cita enseguida. Si hay 0 o 2 o más profesionales activos, no se asigna a nadie (lo hace
-- el superadministrador). Nunca cambia asignaciones que ya existan.
-- Se puede correr más de una vez sin romper nada. No toca pacientes que ya existen.

create or replace function public.asignar_profesional_unico(usuario uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[];
  nombre_paciente text;
begin
  -- Solo quien quedó como paciente puro (sin otros roles) y sin profesional.
  if not exists (
    select 1 from public.perfiles p
    where p.id = usuario and p.rol_principal = 'paciente' and p.roles_adicionales = '{}' and p.activo
  ) then
    return;
  end if;
  if exists (select 1 from public.asignaciones a where a.paciente_id = usuario) then
    return;
  end if;

  select array_agg(x.id) into ids
  from (
    select p.id
    from public.perfiles p
    where p.activo
      and p.id <> usuario
      and (p.rol_principal = 'profesional' or 'profesional' = any (p.roles_adicionales))
    limit 2
  ) x;

  if coalesce(cardinality(ids), 0) <> 1 then
    return;
  end if;

  insert into public.asignaciones (profesional_id, paciente_id) values (ids[1], usuario)
  on conflict do nothing;

  -- Aviso para el profesional (el disparador de asignaciones no avisa cuando no hay sesión).
  select coalesce(nullif(trim(p.nombre), ''), p.correo) into nombre_paciente from public.perfiles p where p.id = usuario;
  insert into public.avisos (usuario_id, tipo, datos)
  values (ids[1], 'paciente_asignado', jsonb_build_object('paciente', coalesce(nombre_paciente, '')));
end;
$$;
revoke execute on function public.asignar_profesional_unico(uuid) from public, anon, authenticated;

-- Mismo disparador de siempre (aplica los roles pendientes al confirmar) y, después, la asignación.
create or replace function public.al_confirmar_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and new.email is not null then
    perform public.aplicar_roles_pendientes(new.id, new.email);
    perform public.asignar_profesional_unico(new.id);
  end if;
  return new;
end;
$$;
revoke execute on function public.al_confirmar_usuario() from public, anon, authenticated;

drop trigger if exists al_confirmar_usuario on auth.users;
create trigger al_confirmar_usuario
  after update of email_confirmed_at on auth.users
  for each row execute function public.al_confirmar_usuario();
