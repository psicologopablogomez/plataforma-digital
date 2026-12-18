-- Citas que crea el profesional: el paciente las ve, las PAGA en la plataforma y, al confirmarse el pago,
-- el crédito se aplica solo a su cita (queda "pagada"). Mientras no se pague, la cita figura "pendiente".
-- Se puede correr más de una vez sin romper nada. Requiere 20261231.

-- 1. Nombre del servicio de la cita (nulo = sesión individual)
alter table public.citas
  add column if not exists servicio_nombre text check (servicio_nombre is null or char_length(servicio_nombre) <= 80);

-- Desde el navegador solo se lee; el servicio lo fija el servidor al crear la cita.

-- 2. Aplica créditos disponibles del paciente a sus citas pendientes de pago (la más próxima primero).
--    Sesión individual → saldo normal. Servicio → crédito de ESE servicio con ESE profesional.
create or replace function public.aplicar_creditos_pendientes(p_paciente uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_lote uuid;
  n integer := 0;
begin
  for c in
    select id, profesional_id, servicio_nombre, inicio
    from public.citas
    where paciente_id = p_paciente
      and estado = 'programada'
      and pago_estado = 'pendiente'
      and lote_id is null
      and inicio > now()
    order by inicio
    for update
  loop
    if c.servicio_nombre is null then
      v_lote := public.consumir_sesion(p_paciente);
    else
      select id into v_lote
      from public.lotes_sesiones
      where paciente_id = p_paciente
        and servicio_nombre = c.servicio_nombre
        and profesional_id = c.profesional_id
        and usadas < total
        and (vence_en is null or vence_en > now())
      order by vence_en nulls last, creado_en
      limit 1
      for update skip locked;
      if v_lote is not null then
        update public.lotes_sesiones set usadas = usadas + 1 where id = v_lote;
      end if;
    end if;

    if v_lote is not null then
      update public.citas
         set lote_id = v_lote, pago_estado = 'pagado', pago_metodo = 'plataforma', pagado_en = now()
       where id = c.id;
      insert into public.avisos (usuario_id, tipo, datos)
      values (p_paciente, 'mi_cita_pagada', jsonb_build_object('inicio', c.inicio));
      insert into public.avisos (usuario_id, tipo, datos)
      values (c.profesional_id, 'cita_pagada',
        jsonb_build_object('paciente', coalesce((select nullif(trim(p.nombre), '') from public.perfiles p where p.id = p_paciente), ''), 'inicio', c.inicio));
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.aplicar_creditos_pendientes(uuid) from public, anon, authenticated;
grant execute on function public.aplicar_creditos_pendientes(uuid) to service_role;

-- 3. Al acreditar un pago, se aplican de inmediato a las citas que esperaban ese pago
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

  if p.producto <> 'token' then
    perform public.aplicar_creditos_pendientes(p.paciente_id);
  end if;
  return v_lote;
end;
$$;
revoke execute on function public.acreditar_pago(uuid, uuid) from public, anon, authenticated;
grant execute on function public.acreditar_pago(uuid, uuid) to service_role;
