-- Pagos a profesionales: adicionales (o descuentos) con su motivo. Solo el superadministrador.
-- Se puede correr más de una vez sin romper nada.

create table if not exists public.ajustes_profesional (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  periodo date not null check (extract(day from periodo) = 1),
  monto numeric(12, 2) not null check (monto <> 0),
  moneda text not null check (moneda in ('COP', 'AUD', 'USD')),
  motivo text not null check (length(trim(motivo)) between 3 and 300),
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create index if not exists ajustes_profesional_periodo on public.ajustes_profesional (periodo, profesional_id);
alter table public.ajustes_profesional enable row level security;

drop policy if exists "ajustes_admin" on public.ajustes_profesional;
create policy "ajustes_admin" on public.ajustes_profesional
  for all to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

revoke all on public.ajustes_profesional from anon, authenticated;
grant select, insert, delete on public.ajustes_profesional to authenticated;
grant select, insert, update, delete on public.ajustes_profesional to service_role;
