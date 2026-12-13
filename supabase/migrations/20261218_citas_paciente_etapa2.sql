-- Mi espacio del paciente, etapa 2: saldo de sesiones, reservas con Cal.com, reprogramaciones y cancelaciones.
-- Se puede correr las veces que haga falta. Requiere las migraciones anteriores. No borra nada.

-- =====================================================================================
-- 1. Saldo de sesiones: "lotes". Cada pago (o cortesía) crea un lote; cada cita agendada consume 1.
--    Solo el servidor escribe aquí; cada paciente solo puede LEER sus lotes.
-- =====================================================================================
create table if not exists public.lotes_sesiones (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  total integer not null check (total > 0 and total <= 100),
  usadas integer not null default 0,
  vence_en timestamptz,
  origen text not null check (origen in ('pago_individual', 'plan', 'saldo_cancelacion', 'cortesia')),
  referencia text,
  creado_en timestamptz not null default now(),
  check (usadas >= 0 and usadas <= total)
);
create index if not exists lotes_sesiones_paciente on public.lotes_sesiones (paciente_id, vence_en);
alter table public.lotes_sesiones enable row level security;

drop policy if exists "lotes_ver_mios" on public.lotes_sesiones;
create policy "lotes_ver_mios" on public.lotes_sesiones
  for select to authenticated
  using (paciente_id = (select auth.uid()));

drop policy if exists "lotes_admin_ve" on public.lotes_sesiones;
create policy "lotes_admin_ve" on public.lotes_sesiones
  for select to authenticated
  using (public.tiene_rol('superadministrador'));

revoke all on public.lotes_sesiones from anon, authenticated;
grant select on public.lotes_sesiones to authenticated;
grant select, insert, update, delete on public.lotes_sesiones to service_role;

-- Toma 1 sesión del lote que primero vence (sin pasarse del saldo, aunque haya reservas a la vez).
-- Devuelve el lote usado, o nulo si no hay saldo.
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

-- Devuelve 1 sesión al paciente (saldo a favor). Si el lote ya venció, crea uno nuevo de 30 días.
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
    insert into public.lotes_sesiones (paciente_id, total, vence_en, origen, referencia)
    values (p_paciente, 1, now() + interval '30 days', 'saldo_cancelacion', p_lote::text);
  else
    update public.lotes_sesiones set usadas = greatest(usadas - 1, 0) where id = p_lote;
  end if;
end;
$$;
revoke execute on function public.devolver_sesion(uuid, uuid) from public, anon, authenticated;
grant execute on function public.devolver_sesion(uuid, uuid) to service_role;

-- =====================================================================================
-- 2. Citas: reserva en Cal.com, reprogramaciones (máximo 2), cancelación y reembolso
-- =====================================================================================
alter table public.citas
  add column if not exists cal_uid text,
  add column if not exists reprogramaciones smallint not null default 0,
  add column if not exists lote_id uuid references public.lotes_sesiones (id) on delete set null,
  add column if not exists cancelada_en timestamptz,
  add column if not exists cancelacion_tipo text,
  add column if not exists reembolso_estado text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'citas_reprogramaciones_max' and conrelid = 'public.citas'::regclass) then
    alter table public.citas add constraint citas_reprogramaciones_max check (reprogramaciones between 0 and 2);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'citas_cancelacion_tipo_valido' and conrelid = 'public.citas'::regclass) then
    alter table public.citas add constraint citas_cancelacion_tipo_valido
      check (cancelacion_tipo is null or cancelacion_tipo in ('saldo', 'reembolso', 'sin_reembolso'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'citas_reembolso_estado_valido' and conrelid = 'public.citas'::regclass) then
    alter table public.citas add constraint citas_reembolso_estado_valido
      check (reembolso_estado is null or reembolso_estado in ('pendiente', 'pagado'));
  end if;
end $$;
create unique index if not exists citas_cal_uid_unico on public.citas (cal_uid) where cal_uid is not null;

-- Desde el navegador (profesional o superadministrador) solo se editan los datos de la cita;
-- las columnas de reservas, saldo y cancelaciones las escribe únicamente el servidor.
revoke update on public.citas from authenticated;
grant update (profesional_id, paciente_id, inicio, fin, tipo, estado, enlace_meet, monto, pago_estado, pago_metodo, pagado_en)
  on public.citas to authenticated;
-- Al crear una cita desde el navegador tampoco se pueden fijar esas columnas.
revoke insert on public.citas from authenticated;
grant insert (profesional_id, paciente_id, inicio, fin, tipo, estado, enlace_meet, monto, pago_estado, pago_metodo, pagado_en)
  on public.citas to authenticated;
grant select, insert, update, delete on public.citas to service_role;

-- Si el profesional (u otra persona que no sea el paciente) cancela una cita pagada con saldo,
-- la sesión vuelve al paciente como saldo a favor.
create or replace function public.devolver_al_cancelar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quien uuid := (select auth.uid());
begin
  if new.estado = 'cancelada' and old.estado is distinct from 'cancelada'
     and new.lote_id is not null and new.cancelacion_tipo is null
     and quien is not null and quien is distinct from new.paciente_id then
    perform public.devolver_sesion(new.lote_id, new.paciente_id);
    new.cancelacion_tipo := 'saldo';
    new.cancelada_en := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.devolver_al_cancelar() from public, anon, authenticated;

drop trigger if exists devolver_al_cancelar on public.citas;
create trigger devolver_al_cancelar
  before update on public.citas
  for each row execute function public.devolver_al_cancelar();

-- =====================================================================================
-- 3. Tipo de cita de Cal.com de cada profesional (solo el superadministrador lo ve y lo cambia;
--    el servidor lo lee con su llave).
-- =====================================================================================
create table if not exists public.profesionales_cal (
  profesional_id uuid primary key references public.perfiles (id) on delete cascade,
  event_type_id integer not null check (event_type_id > 0),
  actualizado_en timestamptz not null default now()
);
alter table public.profesionales_cal enable row level security;

drop policy if exists "profesionales_cal_admin" on public.profesionales_cal;
create policy "profesionales_cal_admin" on public.profesionales_cal
  for all to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

revoke all on public.profesionales_cal from anon, authenticated;
grant select, insert, update, delete on public.profesionales_cal to authenticated;
grant select, insert, update, delete on public.profesionales_cal to service_role;
