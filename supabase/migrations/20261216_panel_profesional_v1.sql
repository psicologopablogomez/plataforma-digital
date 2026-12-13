-- Panel del profesional, versión 1: perfil ampliado, pagos y enlace de Meet por cita, avisos y fotos.
-- Se puede correr las veces que haga falta. Requiere las migraciones anteriores.

-- =====================================================================================
-- 1. Perfil del profesional: foto, presentación, servicios, zona horaria, idiomas, moneda, horario
-- =====================================================================================
alter table public.perfiles_profesionales
  add column if not exists foto_ruta text,
  add column if not exists presentacion text not null default '',
  add column if not exists servicios jsonb not null default '[]'::jsonb,
  add column if not exists zona_horaria text,
  add column if not exists idiomas text[] not null default '{es}',
  add column if not exists moneda text not null default 'USD',
  add column if not exists horario jsonb not null default '{}'::jsonb,
  add column if not exists enlace_meet text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pp_presentacion_largo' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_presentacion_largo check (char_length(presentacion) <= 1500);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pp_servicios_forma' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_servicios_forma
      check (jsonb_typeof(servicios) = 'array' and jsonb_array_length(servicios) <= 20);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pp_horario_forma' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_horario_forma check (jsonb_typeof(horario) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pp_zona_largo' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_zona_largo check (zona_horaria is null or char_length(zona_horaria) <= 64);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pp_moneda_forma' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_moneda_forma check (moneda ~ '^[A-Z]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pp_idiomas_max' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_idiomas_max check (cardinality(idiomas) <= 10);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pp_meet_forma' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_meet_forma
      check (enlace_meet is null or (enlace_meet ~* '^https://[^[:space:]]+$' and char_length(enlace_meet) <= 300));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pp_foto_forma' and conrelid = 'public.perfiles_profesionales'::regclass) then
    alter table public.perfiles_profesionales add constraint pp_foto_forma
      check (foto_ruta is null or (char_length(foto_ruta) <= 200 and foto_ruta not like '%..%'));
  end if;
end $$;

-- =====================================================================================
-- 2. Citas: enlace de Meet y pago (registro manual, no se cobra desde la plataforma)
-- =====================================================================================
alter table public.citas
  add column if not exists enlace_meet text,
  add column if not exists monto numeric(10, 2),
  add column if not exists pago_estado text not null default 'pendiente',
  add column if not exists pago_metodo text,
  add column if not exists pagado_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'citas_meet_forma' and conrelid = 'public.citas'::regclass) then
    alter table public.citas add constraint citas_meet_forma
      check (enlace_meet is null or (enlace_meet ~* '^https://[^[:space:]]+$' and char_length(enlace_meet) <= 300));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'citas_monto_rango' and conrelid = 'public.citas'::regclass) then
    alter table public.citas add constraint citas_monto_rango check (monto is null or (monto >= 0 and monto <= 99999999));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'citas_pago_estado_valido' and conrelid = 'public.citas'::regclass) then
    alter table public.citas add constraint citas_pago_estado_valido check (pago_estado in ('pendiente', 'pagado'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'citas_pago_metodo_largo' and conrelid = 'public.citas'::regclass) then
    alter table public.citas add constraint citas_pago_metodo_largo check (pago_metodo is null or char_length(pago_metodo) <= 40);
  end if;
end $$;

-- =====================================================================================
-- 3. Pacientes: se archivan (alta_en), no se desvinculan. Desvincular queda solo para el
--    superadministrador (su política "asignaciones_admin" ya cubre borrar).
-- =====================================================================================
drop policy if exists "asignaciones_profesional_desvincular" on public.asignaciones;

-- =====================================================================================
-- 4. Avisos (campanita): cada persona ve y marca como leídos solo los suyos.
--    Los avisos los crean disparadores de la base de datos, nunca el navegador.
--    Se guarda el tipo y unos datos; el texto se arma en la pantalla según el idioma.
-- =====================================================================================
create table if not exists public.avisos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfiles (id) on delete cascade,
  tipo text not null,
  datos jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now(),
  leido_en timestamptz
);
create index if not exists avisos_usuario_fecha on public.avisos (usuario_id, creado_en desc);
alter table public.avisos enable row level security;

drop policy if exists "avisos_ver_mios" on public.avisos;
create policy "avisos_ver_mios" on public.avisos
  for select to authenticated
  using (usuario_id = (select auth.uid()));

drop policy if exists "avisos_marcar_mios" on public.avisos;
create policy "avisos_marcar_mios" on public.avisos
  for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));

revoke all on public.avisos from anon, authenticated;
grant select on public.avisos to authenticated;
grant update (leido_en) on public.avisos to authenticated;
grant select, insert, update, delete on public.avisos to service_role;

-- Aviso al profesional cuando OTRA persona (el superadministrador) le asigna un paciente.
-- Si lo hace el propio profesional, o el servidor al dar de alta un paciente, no hay aviso.
create or replace function public.avisar_nueva_asignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quien uuid := (select auth.uid());
  nombre_paciente text;
begin
  if quien is not null and quien is distinct from new.profesional_id then
    select coalesce(nullif(trim(p.nombre), ''), p.correo) into nombre_paciente from public.perfiles p where p.id = new.paciente_id;
    insert into public.avisos (usuario_id, tipo, datos)
    values (new.profesional_id, 'paciente_asignado', jsonb_build_object('paciente', coalesce(nombre_paciente, '')));
  end if;
  return new;
end;
$$;
revoke execute on function public.avisar_nueva_asignacion() from public, anon, authenticated;

drop trigger if exists avisar_nueva_asignacion on public.asignaciones;
create trigger avisar_nueva_asignacion
  after insert on public.asignaciones
  for each row execute function public.avisar_nueva_asignacion();

-- Aviso al profesional cuando OTRA persona crea, cambia de horario o cancela una de sus citas.
create or replace function public.avisar_cambio_cita()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quien uuid := (select auth.uid());
  nombre_paciente text;
  tipo_aviso text;
begin
  if quien is null or quien is not distinct from new.profesional_id then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.inicio is not distinct from old.inicio and new.estado is not distinct from old.estado then
    return new;
  end if;
  select coalesce(nullif(trim(p.nombre), ''), p.correo) into nombre_paciente from public.perfiles p where p.id = new.paciente_id;
  tipo_aviso := case
    when tg_op = 'INSERT' then 'cita_creada'
    when new.estado = 'cancelada' then 'cita_cancelada'
    else 'cita_cambiada'
  end;
  insert into public.avisos (usuario_id, tipo, datos)
  values (
    new.profesional_id,
    tipo_aviso,
    jsonb_build_object('paciente', coalesce(nombre_paciente, ''), 'inicio', new.inicio)
  );
  return new;
end;
$$;
revoke execute on function public.avisar_cambio_cita() from public, anon, authenticated;

drop trigger if exists avisar_cambio_cita on public.citas;
create trigger avisar_cambio_cita
  after insert or update on public.citas
  for each row execute function public.avisar_cambio_cita();

-- =====================================================================================
-- 5. Fotos de los profesionales: carpeta propia, solo imágenes, máximo 2 MB.
--    El bucket es público para poder mostrar la foto en el sitio; solo su dueño puede subir o borrar.
-- =====================================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-profesionales', 'fotos-profesionales', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "fotos_prof_subir" on storage.objects;
create policy "fotos_prof_subir" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fotos-profesionales'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.tiene_rol('profesional')
  );

drop policy if exists "fotos_prof_ver_propias" on storage.objects;
create policy "fotos_prof_ver_propias" on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos-profesionales' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "fotos_prof_borrar" on storage.objects;
create policy "fotos_prof_borrar" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'fotos-profesionales'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.tiene_rol('profesional')
  );
