-- Servicios adicionales de un profesional que el paciente PAGA en la plataforma y luego agenda.
-- Cada pago de un servicio crea un "crédito" (lote de 1 cita) atado a ese profesional y a ese servicio:
-- no se puede usar como sesión individual y la sesión individual no lo consume.
-- Se puede correr más de una vez sin romper nada. Requiere 20261218, 20261219, 20261220 y 20261230.

-- =====================================================================================
-- 1. Lotes de sesiones: datos del servicio al que pertenece el crédito (nulo = sesión normal)
-- =====================================================================================
alter table public.lotes_sesiones
  add column if not exists profesional_id uuid references public.perfiles (id) on delete set null,
  add column if not exists servicio_nombre text check (servicio_nombre is null or char_length(servicio_nombre) <= 80),
  add column if not exists servicio_duracion integer check (servicio_duracion is null or servicio_duracion between 5 and 480);

alter table public.lotes_sesiones drop constraint if exists lotes_sesiones_origen_check;
alter table public.lotes_sesiones add constraint lotes_sesiones_origen_check
  check (origen in ('pago_individual', 'plan', 'saldo_cancelacion', 'cortesia', 'servicio'));

-- =====================================================================================
-- 2. Pagos: nuevo producto "servicio", con el nombre y la duración congelados al momento de pagar
-- =====================================================================================
alter table public.pagos
  add column if not exists servicio_profesional_id uuid references public.perfiles (id) on delete set null,
  add column if not exists servicio_nombre text check (servicio_nombre is null or char_length(servicio_nombre) <= 80),
  add column if not exists servicio_duracion integer check (servicio_duracion is null or servicio_duracion between 5 and 480);

alter table public.pagos drop constraint if exists pagos_producto_check;
alter table public.pagos add constraint pagos_producto_check
  check (producto in ('sesion', 'plan4', 'plan8', 'token', 'servicio'));

-- =====================================================================================
-- 3. Acreditar: un pago de servicio crea un lote de 1 atado al servicio
-- =====================================================================================
create or replace function public.acreditar_pago(p_pago uuid, p_por uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pagos%rowtype;
  v_lote uuid;
begin
  select * into p from public.pagos where id = p_pago for update;
  if not found then
    return null;
  end if;
  if p.estado = 'pagado' then
    return p.lote_id;
  end if;

  if p.producto = 'token' then
    insert into public.tokens_comprados (paciente_id, pago_id) values (p.paciente_id, p.id) on conflict (pago_id) do nothing;
    insert into public.avisos (usuario_id, tipo, datos) values (p.paciente_id, 'token_confirmado', '{}'::jsonb);
  elsif p.producto = 'servicio' then
    insert into public.lotes_sesiones (paciente_id, total, vence_en, origen, referencia, profesional_id, servicio_nombre, servicio_duracion)
    values (p.paciente_id, 1, now() + interval '6 months', 'servicio', p.id::text, p.servicio_profesional_id, p.servicio_nombre, p.servicio_duracion)
    returning id into v_lote;
    insert into public.avisos (usuario_id, tipo, datos)
    values (p.paciente_id, 'pago_confirmado', jsonb_build_object('sesiones', '1'));
  else
    insert into public.lotes_sesiones (paciente_id, total, vence_en, origen, referencia)
    values (
      p.paciente_id,
      p.sesiones,
      now() + interval '6 months',
      case when p.producto = 'sesion' then 'pago_individual' else 'plan' end,
      p.id::text
    )
    returning id into v_lote;
    insert into public.avisos (usuario_id, tipo, datos)
    values (p.paciente_id, 'pago_confirmado', jsonb_build_object('sesiones', p.sesiones::text));
  end if;

  update public.pagos
  set estado = 'pagado',
      pagado_en = now(),
      lote_id = v_lote,
      revisado_por = p_por,
      revisado_en = case when p_por is null then null else now() end
  where id = p_pago;
  return v_lote;
end;
$$;
revoke execute on function public.acreditar_pago(uuid, uuid) from public, anon, authenticated;
grant execute on function public.acreditar_pago(uuid, uuid) to service_role;

-- =====================================================================================
-- 4. Consumir y devolver: la sesión individual NO toca créditos de servicio; el servicio usa el suyo
-- =====================================================================================
create or replace function public.consumir_sesion(p_paciente uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  select id into v
  from public.lotes_sesiones
  where paciente_id = p_paciente
    and servicio_nombre is null
    and usadas < total
    and (vence_en is null or vence_en > now())
  order by vence_en nulls last, creado_en
  limit 1
  for update skip locked;
  if v is null then
    return null;
  end if;
  update public.lotes_sesiones set usadas = usadas + 1 where id = v;
  return v;
end;
$$;
revoke execute on function public.consumir_sesion(uuid) from public, anon, authenticated;
grant execute on function public.consumir_sesion(uuid) to service_role;

-- Usa el crédito de un servicio concreto (del propio paciente, vigente y con cita disponible).
create or replace function public.consumir_servicio(p_paciente uuid, p_lote uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  select id into v
  from public.lotes_sesiones
  where id = p_lote
    and paciente_id = p_paciente
    and servicio_nombre is not null
    and usadas < total
    and (vence_en is null or vence_en > now())
  for update skip locked;
  if v is null then
    return null;
  end if;
  update public.lotes_sesiones set usadas = usadas + 1 where id = v;
  return v;
end;
$$;
revoke execute on function public.consumir_servicio(uuid, uuid) from public, anon, authenticated;
grant execute on function public.consumir_servicio(uuid, uuid) to service_role;

-- Devuelve 1 sesión (o 1 cita de servicio). Si el lote ya venció, crea uno nuevo de 30 días
-- que conserva el servicio, para que no se convierta en una sesión normal.
create or replace function public.devolver_sesion(p_lote uuid, p_paciente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.lotes_sesiones%rowtype;
begin
  select * into l from public.lotes_sesiones where id = p_lote and paciente_id = p_paciente for update;
  if not found then
    return;
  end if;
  if l.vence_en is not null and l.vence_en <= now() then
    insert into public.lotes_sesiones (paciente_id, total, vence_en, origen, referencia, profesional_id, servicio_nombre, servicio_duracion)
    values (p_paciente, 1, now() + interval '30 days', 'saldo_cancelacion', p_lote::text, l.profesional_id, l.servicio_nombre, l.servicio_duracion);
  else
    update public.lotes_sesiones set usadas = greatest(usadas - 1, 0) where id = p_lote;
  end if;
end;
$$;
revoke execute on function public.devolver_sesion(uuid, uuid) from public, anon, authenticated;
grant execute on function public.devolver_sesion(uuid, uuid) to service_role;
