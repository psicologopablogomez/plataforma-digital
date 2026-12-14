-- Panel del superadministrador y correcciones: pagos sin identificar, transferencias en USD y
-- escucha breve con "aceptada" (el token se gasta cuando los dos han entrado).
-- Se puede correr más de una vez sin romper nada. No borra datos.

-- =====================================================================================
-- 1. Escucha breve: solicitada -> aceptada (profesional) -> en_curso (entra el paciente).
-- =====================================================================================
alter table public.escuchas add column if not exists aceptada_en timestamptz;
alter table public.escuchas drop constraint if exists escuchas_estado_check;
alter table public.escuchas add constraint escuchas_estado_check
  check (estado in ('solicitada', 'aceptada', 'en_curso', 'finalizada', 'rechazada', 'cancelada', 'expirada'));
drop index if exists public.escuchas_una_abierta;
create unique index if not exists escuchas_una_abierta on public.escuchas (paciente_id)
  where estado in ('solicitada', 'aceptada', 'en_curso');

-- =====================================================================================
-- 2. Cuenta bancaria para transferencias en dólares americanos.
-- =====================================================================================
alter table public.datos_bancarios drop constraint if exists datos_bancarios_pais_check;
alter table public.datos_bancarios add constraint datos_bancarios_pais_check check (pais in ('CO', 'AU', 'US'));
insert into public.datos_bancarios (pais) values ('US') on conflict do nothing;

-- =====================================================================================
-- 3. Pagos sin identificar: llegaron (enlace público de Stripe o transferencia) pero no se sabe
--    de qué paciente son. Solo el superadministrador los lee; solo el servidor escribe.
-- =====================================================================================
create table if not exists public.pagos_sin_identificar (
  id uuid primary key default gen_random_uuid(),
  origen text not null check (origen in ('stripe', 'manual')),
  stripe_session_id text unique,
  stripe_payment_intent text,
  monto numeric(12, 2) not null check (monto > 0),
  moneda text not null check (moneda in ('COP', 'AUD', 'USD')),
  correo text check (correo is null or length(correo) <= 320),
  nota text check (nota is null or length(nota) <= 300),
  recibido_en timestamptz not null default now(),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'vinculado', 'descartado')),
  pago_id uuid references public.pagos (id) on delete set null,
  resuelto_por uuid references public.perfiles (id) on delete set null,
  resuelto_en timestamptz
);
alter table public.pagos_sin_identificar enable row level security;

drop policy if exists "sin_identificar_admin_ve" on public.pagos_sin_identificar;
create policy "sin_identificar_admin_ve" on public.pagos_sin_identificar
  for select to authenticated
  using (public.tiene_rol('superadministrador'));

revoke all on public.pagos_sin_identificar from anon, authenticated;
grant select on public.pagos_sin_identificar to authenticated;
grant select, insert, update, delete on public.pagos_sin_identificar to service_role;

-- Vincula un pago sin identificar a un paciente: crea el pago y lo acredita, todo o nada.
create or replace function public.vincular_pago(p_id uuid, p_paciente uuid, p_producto text, p_por uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.pagos_sin_identificar%rowtype;
  v_pago uuid;
begin
  select * into s from public.pagos_sin_identificar where id = p_id and estado = 'pendiente' for update;
  if not found then return null; end if;
  if p_producto not in ('sesion', 'plan4', 'plan8', 'token') then return null; end if;
  if not exists (
    select 1 from public.perfiles p
    where p.id = p_paciente and (p.rol_principal = 'paciente' or 'paciente' = any (p.roles_adicionales))
  ) then
    return null;
  end if;

  insert into public.pagos (
    paciente_id, producto, sesiones, moneda, monto_original, descuento_pct, monto_total,
    metodo, estado, stripe_session_id, stripe_payment_intent, nota
  ) values (
    p_paciente,
    p_producto,
    case p_producto when 'plan4' then 4 when 'plan8' then 8 else 1 end,
    s.moneda,
    s.monto,
    0,
    s.monto,
    case when s.origen = 'stripe' then 'stripe' else 'transferencia' end,
    'verificando',
    s.stripe_session_id,
    s.stripe_payment_intent,
    s.nota
  ) returning id into v_pago;

  perform public.acreditar_pago(v_pago, p_por);
  update public.pagos_sin_identificar
     set estado = 'vinculado', pago_id = v_pago, resuelto_por = p_por, resuelto_en = now()
   where id = p_id;
  return v_pago;
end;
$$;
revoke execute on function public.vincular_pago(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.vincular_pago(uuid, uuid, text, uuid) to service_role;
