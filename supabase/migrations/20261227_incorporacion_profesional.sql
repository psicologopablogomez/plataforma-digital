-- Incorporación de profesionales por enlace: datos privados (formación, registro, contacto interno,
-- condiciones aceptadas) y estado del proceso, más los enlaces de invitación.
-- Se puede correr más de una vez sin romper nada. Requiere 20261224 (datos de pago).

-- =====================================================================================
-- 1. Proceso de incorporación de cada profesional
-- =====================================================================================
create table if not exists public.incorporacion_profesional (
  profesional_id uuid primary key references public.perfiles (id) on delete cascade,
  estado text not null default 'invitado'
    check (estado in ('invitado', 'en_construccion', 'en_revision', 'cambios', 'aprobado')),
  formacion text not null default '' check (char_length(formacion) <= 300),
  pais_formacion text not null default '' check (char_length(pais_formacion) <= 60),
  registro_numero text not null default '' check (char_length(registro_numero) <= 60),
  colegio text not null default '' check (char_length(colegio) <= 120),
  contacto_interno text not null default '' check (char_length(contacto_interno) <= 80),
  condiciones_version text check (condiciones_version is null or char_length(condiciones_version) <= 40),
  condiciones_aceptadas_en timestamptz,
  enviado_en timestamptz,
  nota_admin text check (nota_admin is null or char_length(nota_admin) <= 1000),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
alter table public.incorporacion_profesional enable row level security;

create or replace function public.fechar_incorporacion()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
drop trigger if exists fechar_incorporacion on public.incorporacion_profesional;
create trigger fechar_incorporacion before update on public.incorporacion_profesional
  for each row execute function public.fechar_incorporacion();

-- Cada profesional ve y edita SOLO sus datos personales; el superadministrador los ve todos.
-- El estado, la aceptación de condiciones y la nota de revisión solo los cambia el servidor.
drop policy if exists "incorporacion_ver" on public.incorporacion_profesional;
create policy "incorporacion_ver" on public.incorporacion_profesional
  for select to authenticated
  using (profesional_id = (select auth.uid()) or public.tiene_rol('superadministrador'));

drop policy if exists "incorporacion_editar" on public.incorporacion_profesional;
create policy "incorporacion_editar" on public.incorporacion_profesional
  for update to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'))
  with check (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'));

revoke all on public.incorporacion_profesional from anon, authenticated;
grant select on public.incorporacion_profesional to authenticated;
grant update (formacion, pais_formacion, registro_numero, colegio, contacto_interno)
  on public.incorporacion_profesional to authenticated;
grant select, insert, update, delete on public.incorporacion_profesional to service_role;

-- =====================================================================================
-- 2. Enlaces de invitación (solo el servidor los lee y escribe; se guarda el hash, no el enlace)
-- =====================================================================================
create table if not exists public.invitaciones_profesional (
  profesional_id uuid primary key references public.perfiles (id) on delete cascade,
  token_hash text not null unique check (char_length(token_hash) = 64),
  vence_en timestamptz not null,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
alter table public.invitaciones_profesional enable row level security;
revoke all on public.invitaciones_profesional from anon, authenticated;
grant select, insert, update, delete on public.invitaciones_profesional to service_role;
