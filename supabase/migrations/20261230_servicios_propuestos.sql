-- Servicios adicionales que un profesional propone y el superadministrador acepta o cancela.
-- Si se acepta, el servicio (con su costo) pasa a la lista de servicios de ese profesional.
-- Se puede correr más de una vez sin romper nada. Requiere 20261216 y 20261227.

create table if not exists public.servicios_propuestos (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 2 and 80),
  duracion integer not null check (duracion between 5 and 480),
  precio numeric(12, 2) not null check (precio >= 0 and precio < 100000000),
  moneda text not null check (moneda in ('COP', 'AUD', 'USD')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'cancelado')),
  creado_en timestamptz not null default now(),
  resuelto_en timestamptz,
  resuelto_por uuid references public.perfiles (id) on delete set null,
  ajustado boolean not null default false
);
alter table public.servicios_propuestos add column if not exists ajustado boolean not null default false;
create index if not exists servicios_propuestos_pro_idx on public.servicios_propuestos (profesional_id, estado);
alter table public.servicios_propuestos enable row level security;

drop policy if exists "servprop_ver" on public.servicios_propuestos;
create policy "servprop_ver" on public.servicios_propuestos
  for select to authenticated
  using (profesional_id = (select auth.uid()) or public.tiene_rol('superadministrador'));

-- El profesional solo puede crear propuestas PENDIENTES a su nombre, y retirar las que siguen pendientes.
drop policy if exists "servprop_crear" on public.servicios_propuestos;
create policy "servprop_crear" on public.servicios_propuestos
  for insert to authenticated
  with check (profesional_id = (select auth.uid()) and public.tiene_rol('profesional') and estado = 'pendiente');

drop policy if exists "servprop_retirar" on public.servicios_propuestos;
create policy "servprop_retirar" on public.servicios_propuestos
  for delete to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional') and estado = 'pendiente');

revoke all on public.servicios_propuestos from anon, authenticated;
grant select, delete on public.servicios_propuestos to authenticated;
grant insert (profesional_id, nombre, duracion, precio, moneda) on public.servicios_propuestos to authenticated;
grant select, insert, update, delete on public.servicios_propuestos to service_role;

-- Aceptar o cancelar: solo el superadministrador. Al aceptar, el servicio se agrega al perfil del profesional.
-- Aceptar o cancelar: solo el superadministrador. Al aceptar puede CORREGIR el nombre, los minutos, el costo
-- o la moneda; el servicio entra a la lista del profesional tal como quedó. Si la moneda final es distinta
-- a la del perfil del profesional, el servidor calcula el precio convertido y lo pasa en precio_final.
drop function if exists public.resolver_servicio_propuesto(uuid, boolean);
drop function if exists public.resolver_servicio_propuesto(uuid, boolean, numeric);
create or replace function public.resolver_servicio_propuesto(
  propuesta uuid,
  aprobar boolean,
  precio_final numeric default null,
  p_nombre text default null,
  p_duracion integer default null,
  p_precio numeric default null,
  p_moneda text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.servicios_propuestos%rowtype;
  moneda_perfil text;
  cantidad integer;
  v_nombre text;
  v_duracion integer;
  v_precio numeric;
  v_moneda text;
  precio_nuevo numeric;
  cambio boolean;
begin
  if not public.tiene_rol('superadministrador') then
    raise exception 'Solo el superadministrador puede resolver propuestas.' using errcode = '42501';
  end if;

  select * into p from public.servicios_propuestos where id = propuesta and estado = 'pendiente' for update;
  if not found then
    raise exception 'La propuesta no existe o ya fue resuelta.';
  end if;

  if aprobar then
    v_nombre := coalesce(nullif(btrim(p_nombre), ''), p.nombre);
    v_duracion := coalesce(p_duracion, p.duracion);
    v_precio := coalesce(p_precio, p.precio);
    v_moneda := coalesce(p_moneda, p.moneda);
    if char_length(v_nombre) not between 2 and 80 then raise exception 'El nombre debe tener entre 2 y 80 caracteres.'; end if;
    if v_duracion not between 5 and 480 then raise exception 'Los minutos deben estar entre 5 y 480.'; end if;
    if v_precio < 0 or v_precio >= 100000000 then raise exception 'El costo no es válido.'; end if;
    if v_moneda not in ('COP', 'AUD', 'USD') then raise exception 'La moneda no es válida.'; end if;
    cambio := v_nombre is distinct from p.nombre or v_duracion is distinct from p.duracion
              or v_precio is distinct from p.precio or v_moneda is distinct from p.moneda;

    select moneda, jsonb_array_length(servicios) into moneda_perfil, cantidad
      from public.perfiles_profesionales where id = p.profesional_id for update;
    if not found then
      raise exception 'El profesional todavía no tiene perfil profesional.';
    end if;
    if moneda_perfil is not distinct from v_moneda then
      precio_nuevo := round(v_precio, 2);
    elsif precio_final is not null and precio_final >= 0 and precio_final < 100000000 then
      precio_nuevo := round(precio_final, 2);
    else
      raise exception 'La moneda del servicio (%) no coincide con la del perfil (%) y falta el precio convertido.', v_moneda, coalesce(moneda_perfil, 'sin definir');
    end if;
    if cantidad >= 20 then
      raise exception 'El profesional ya tiene el máximo de 20 servicios.';
    end if;
    update public.perfiles_profesionales
       set servicios = servicios || jsonb_build_array(
             jsonb_build_object('nombre', v_nombre, 'duracion', v_duracion, 'precio', precio_nuevo))
     where id = p.profesional_id;
    update public.servicios_propuestos
       set nombre = v_nombre, duracion = v_duracion, precio = round(v_precio, 2), moneda = v_moneda, ajustado = cambio
     where id = propuesta;
  end if;

  update public.servicios_propuestos
     set estado = case when aprobar then 'aprobado' else 'cancelado' end,
         resuelto_en = now(),
         resuelto_por = (select auth.uid())
   where id = propuesta;
end;
$$;
revoke execute on function public.resolver_servicio_propuesto(uuid, boolean, numeric, text, integer, numeric, text) from public, anon;
grant execute on function public.resolver_servicio_propuesto(uuid, boolean, numeric, text, integer, numeric, text) to authenticated;
