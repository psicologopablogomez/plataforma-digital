-- Cuentas desde las que el superadministrador paga a los profesionales, con la dirección de cada banco.
-- No guarda usuarios ni claves del banco. Se puede correr más de una vez sin romper nada.

create table if not exists public.cuentas_origen (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 2 and 60),
  banco_url text not null check (banco_url ~* '^https://[a-z0-9.-]+\.[a-z]{2,}(/[^\s]*)?$' and length(banco_url) <= 300),
  moneda text not null check (moneda in ('COP', 'AUD', 'USD')),
  nota text not null default '' check (length(nota) <= 200),
  creado_en timestamptz not null default now()
);
alter table public.cuentas_origen enable row level security;

drop policy if exists "cuentas_origen_admin" on public.cuentas_origen;
create policy "cuentas_origen_admin" on public.cuentas_origen
  for all to authenticated
  using (public.tiene_rol('superadministrador'))
  with check (public.tiene_rol('superadministrador'));

revoke all on public.cuentas_origen from anon, authenticated;
grant select, insert, update, delete on public.cuentas_origen to authenticated;
grant select, insert, update, delete on public.cuentas_origen to service_role;
