-- Datos bancarios de cada profesional y registro del pago mensual.
-- Se puede correr más de una vez sin romper nada. Requiere 20261223.

-- =====================================================================================
-- 1. Datos bancarios del profesional: cada uno escribe los suyos; solo él y el superadministrador los leen.
-- =====================================================================================
create table if not exists public.datos_pago_profesional (
  profesional_id uuid primary key references public.perfiles (id) on delete cascade,
  pais text not null check (pais in ('CO', 'AU', 'OTRO')),
  titular text not null check (length(trim(titular)) between 3 and 120),
  banco text not null check (length(trim(banco)) between 2 and 120),
  tipo_cuenta text not null default '' check (length(tipo_cuenta) <= 40),
  numero text not null check (length(trim(numero)) between 4 and 40),
  codigo text not null default '' check (length(codigo) <= 20),
  documento text not null default '' check (length(documento) <= 30),
  actualizado_en timestamptz not null default now()
);
alter table public.datos_pago_profesional enable row level security;

-- La fecha de actualización la pone siempre la base de datos (sirve para notar un cambio de cuenta).
create or replace function public.fechar_datos_pago()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
drop trigger if exists fechar_datos_pago on public.datos_pago_profesional;
create trigger fechar_datos_pago before insert or update on public.datos_pago_profesional
  for each row execute function public.fechar_datos_pago();

drop policy if exists "datos_pago_ver" on public.datos_pago_profesional;
create policy "datos_pago_ver" on public.datos_pago_profesional
  for select to authenticated
  using (profesional_id = (select auth.uid()) or public.tiene_rol('superadministrador'));

drop policy if exists "datos_pago_crear" on public.datos_pago_profesional;
create policy "datos_pago_crear" on public.datos_pago_profesional
  for insert to authenticated
  with check (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'));

drop policy if exists "datos_pago_editar" on public.datos_pago_profesional;
create policy "datos_pago_editar" on public.datos_pago_profesional
  for update to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'))
  with check (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'));

revoke all on public.datos_pago_profesional from anon, authenticated;
grant select, insert, update on public.datos_pago_profesional to authenticated;
grant select, insert, update, delete on public.datos_pago_profesional to service_role;

-- =====================================================================================
-- 2. Pago mensual: una sola vez por profesional y mes. El profesional ve los suyos.
-- =====================================================================================
create table if not exists public.liquidaciones (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  periodo date not null check (extract(day from periodo) = 1),
  total text not null check (length(total) between 1 and 200),
  detalle text not null default '' check (length(detalle) <= 1000),
  pagado_en timestamptz not null default now(),
  pagado_por uuid references public.perfiles (id) on delete set null,
  unique (profesional_id, periodo)
);
alter table public.liquidaciones enable row level security;

drop policy if exists "liquidaciones_ver" on public.liquidaciones;
create policy "liquidaciones_ver" on public.liquidaciones
  for select to authenticated
  using (profesional_id = (select auth.uid()) or public.tiene_rol('superadministrador'));

drop policy if exists "liquidaciones_crear" on public.liquidaciones;
create policy "liquidaciones_crear" on public.liquidaciones
  for insert to authenticated
  with check (public.tiene_rol('superadministrador'));

drop policy if exists "liquidaciones_anular" on public.liquidaciones;
create policy "liquidaciones_anular" on public.liquidaciones
  for delete to authenticated
  using (public.tiene_rol('superadministrador'));

revoke all on public.liquidaciones from anon, authenticated;
grant select, insert, delete on public.liquidaciones to authenticated;
grant select, insert, update, delete on public.liquidaciones to service_role;

-- Con el mes ya pagado no se pueden agregar ni quitar adicionales de ese mes.
create or replace function public.bloquear_adicionales_pagados()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a public.ajustes_profesional%rowtype;
begin
  if tg_op = 'DELETE' then a := old; else a := new; end if;
  if exists (select 1 from public.liquidaciones l where l.profesional_id = a.profesional_id and l.periodo = a.periodo)
     -- al eliminar la cuenta del profesional se borra todo en cascada
     and exists (select 1 from public.perfiles p where p.id = a.profesional_id) then
    raise exception 'Ese mes ya está pagado.' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke execute on function public.bloquear_adicionales_pagados() from public, anon, authenticated;
drop trigger if exists bloquear_adicionales_pagados on public.ajustes_profesional;
create trigger bloquear_adicionales_pagados before insert or update or delete on public.ajustes_profesional
  for each row execute function public.bloquear_adicionales_pagados();
