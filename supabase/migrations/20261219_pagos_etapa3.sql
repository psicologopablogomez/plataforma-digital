-- Mi espacio del paciente, etapa 3: pagos (Stripe y transferencias), planes y datos bancarios.
-- Se puede correr las veces que haga falta. Requiere 20261218. No borra nada.

-- =====================================================================================
-- 1. Pagos. Solo el servidor escribe; cada paciente solo lee los suyos; el superadministrador lee todos.
-- =====================================================================================
create table if not exists public.pagos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  producto text not null check (producto in ('sesion', 'plan4', 'plan8')),
  sesiones integer not null check (sesiones in (1, 4, 8)),
  moneda text not null check (moneda in ('COP', 'AUD', 'USD')),
  monto_original numeric(12, 2) not null check (monto_original > 0),
  descuento_pct smallint not null default 0 check (descuento_pct between 0 and 50),
  monto_total numeric(12, 2) not null check (monto_total > 0),
  metodo text not null check (metodo in ('stripe', 'transferencia')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'verificando', 'pagado', 'rechazado', 'cancelado')),
  referencia text not null unique default ('SM-' || upper(substr(md5(gen_random_uuid()::text), 1, 8))),
  stripe_session_id text unique,
  stripe_payment_intent text,
  comprobante_ruta text,
  nota text,
  lote_id uuid references public.lotes_sesiones (id) on delete set null,
  creado_en timestamptz not null default now(),
  pagado_en timestamptz,
  revisado_por uuid references public.perfiles (id) on delete set null,
  revisado_en timestamptz
);
create index if not exists pagos_paciente on public.pagos (paciente_id, creado_en desc);
create index if not exists pagos_por_verificar on public.pagos (estado) where estado = 'verificando';
alter table public.pagos enable row level security;

drop policy if exists "pagos_ver_mios" on public.pagos;
create policy "pagos_ver_mios" on public.pagos
  for select to authenticated
  using (paciente_id = (select auth.uid()));

drop policy if exists "pagos_admin_ve" on public.pagos;
create policy "pagos_admin_ve" on public.pagos
  for select to authenticated
  using (public.tiene_rol('superadministrador'));

revoke all on public.pagos from anon, authenticated;
grant select on public.pagos to authenticated;
grant select, insert, update, delete on public.pagos to service_role;

-- Acredita un pago una sola vez: crea el lote de sesiones (vigencia 6 meses) y avisa al paciente.
-- Es seguro llamarla de nuevo (Stripe reintenta los avisos): si ya estaba pagado no hace nada.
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

  insert into public.lotes_sesiones (paciente_id, total, vence_en, origen, referencia)
  values (
    p.paciente_id,
    p.sesiones,
    now() + interval '6 months',
    case when p.producto = 'sesion' then 'pago_individual' else 'plan' end,
    p.id::text
  )
  returning id into v_lote;

  update public.pagos
  set estado = 'pagado',
      pagado_en = now(),
      lote_id = v_lote,
      revisado_por = p_por,
      revisado_en = case when p_por is null then null else now() end
  where id = p_pago;

  insert into public.avisos (usuario_id, tipo, datos)
  values (p.paciente_id, 'pago_confirmado', jsonb_build_object('sesiones', p.sesiones::text));
  return v_lote;
end;
$$;
revoke execute on function public.acreditar_pago(uuid, uuid) from public, anon, authenticated;
grant execute on function public.acreditar_pago(uuid, uuid) to service_role;

-- =====================================================================================
-- 2. Comprobantes de transferencia: bucket PRIVADO (nadie lo abre sin permiso)
-- =====================================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes', 'comprobantes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "comprobantes_subir" on storage.objects;
create policy "comprobantes_subir" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'comprobantes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.tiene_rol('paciente')
  );

drop policy if exists "comprobantes_ver_propios" on storage.objects;
create policy "comprobantes_ver_propios" on storage.objects
  for select to authenticated
  using (bucket_id = 'comprobantes' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "comprobantes_admin_ve" on storage.objects;
create policy "comprobantes_admin_ve" on storage.objects
  for select to authenticated
  using (bucket_id = 'comprobantes' and public.tiene_rol('superadministrador'));

-- =====================================================================================
-- 3. Datos bancarios para transferencias (los escribe el superadministrador desde /admin;
--    así no quedan guardados en el código ni en GitHub).
-- =====================================================================================
create table if not exists public.datos_bancarios (
  pais text primary key check (pais in ('CO', 'AU')),
  texto text not null default '' check (char_length(texto) <= 1500),
  actualizado_en timestamptz not null default now()
);
insert into public.datos_bancarios (pais) values ('CO'), ('AU') on conflict do nothing;
alter table public.datos_bancarios enable row level security;

drop policy if exists "bancos_ver" on public.datos_bancarios;
create policy "bancos_ver" on public.datos_bancarios
  for select to authenticated
  using (public.tiene_rol('paciente') or public.tiene_rol('superadministrador'));

drop policy if exists "bancos_admin_escribe" on public.datos_bancarios;
create policy "bancos_admin_escribe" on public.datos_bancarios
  for all to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

revoke all on public.datos_bancarios from anon, authenticated;
grant select, insert, update on public.datos_bancarios to authenticated;
grant select, insert, update, delete on public.datos_bancarios to service_role;
