-- Mi espacio del paciente, etapa 1: perfil (idioma, zona horaria, consentimiento) y avisos de citas.
-- Se puede correr las veces que haga falta. Requiere las migraciones anteriores. No borra nada.

-- =====================================================================================
-- 1. Perfil del paciente: idioma, zona horaria y consentimiento informado
-- =====================================================================================
alter table public.perfiles
  add column if not exists idioma text not null default 'es',
  add column if not exists zona_horaria text,
  add column if not exists consentimiento_en timestamptz,
  add column if not exists consentimiento_version text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'perfiles_idioma_valido' and conrelid = 'public.perfiles'::regclass) then
    alter table public.perfiles add constraint perfiles_idioma_valido check (idioma in ('es', 'en'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'perfiles_zona_largo' and conrelid = 'public.perfiles'::regclass) then
    alter table public.perfiles add constraint perfiles_zona_largo check (zona_horaria is null or char_length(zona_horaria) <= 64);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'perfiles_consent_version_largo' and conrelid = 'public.perfiles'::regclass) then
    alter table public.perfiles add constraint perfiles_consent_version_largo
      check (consentimiento_version is null or char_length(consentimiento_version) <= 40);
  end if;
end $$;

-- Cada persona edita su nombre, idioma y zona horaria (la política "editar_mi_nombre" ya limita a la fila propia).
-- El consentimiento NO se edita directamente: solo con la función aceptar_consentimiento().
grant update (nombre, idioma, zona_horaria) on public.perfiles to authenticated;

-- Registra la aceptación del consentimiento informado de quien llama (fecha del servidor, no del navegador).
create or replace function public.aceptar_consentimiento(version_texto text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  quien uuid := (select auth.uid());
  ahora timestamptz := now();
begin
  if quien is null or not public.tiene_rol('paciente') then
    raise exception 'No tienes permiso para esta acción.' using errcode = '42501';
  end if;
  if version_texto is null or char_length(version_texto) not between 1 and 40 then
    raise exception 'Versión de consentimiento no válida.' using errcode = '22023';
  end if;
  update public.perfiles
    set consentimiento_en = ahora, consentimiento_version = version_texto
    where id = quien;
  return ahora;
end;
$$;
revoke execute on function public.aceptar_consentimiento(text) from public, anon;
grant execute on function public.aceptar_consentimiento(text) to authenticated;

-- Los profesionales asignados a quien llama (solo id y nombre: nunca correo ni datos de cuenta).
create or replace function public.mis_profesionales()
returns table (id uuid, nombre text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nombre
  from public.asignaciones a
  join public.perfiles p on p.id = a.profesional_id
  where a.paciente_id = (select auth.uid())
    and public.tiene_rol('paciente');
$$;
revoke execute on function public.mis_profesionales() from public, anon;
grant execute on function public.mis_profesionales() to authenticated;

-- =====================================================================================
-- 2. Avisos al paciente cuando OTRA persona crea, cancela o cambia la hora de su cita.
--    (Reemplaza la función de la migración 20261216; el aviso al profesional queda igual.)
-- =====================================================================================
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
  tipo_paciente text;
begin
  if quien is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.inicio is not distinct from old.inicio and new.estado is not distinct from old.estado then
    return new;
  end if;

  -- Al profesional (si el cambio lo hizo otra persona)
  if quien is distinct from new.profesional_id then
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
  end if;

  -- Al paciente (si el cambio lo hizo otra persona): solo cita nueva, cancelada o con otra hora
  if quien is distinct from new.paciente_id then
    tipo_paciente := case
      when tg_op = 'INSERT' and new.estado = 'programada' then 'mi_cita_creada'
      when tg_op = 'UPDATE' and new.estado = 'cancelada' and old.estado is distinct from 'cancelada' then 'mi_cita_cancelada'
      when tg_op = 'UPDATE' and new.estado = 'programada' and new.inicio is distinct from old.inicio then 'mi_cita_cambiada'
      else null
    end;
    if tipo_paciente is not null then
      insert into public.avisos (usuario_id, tipo, datos)
      values (new.paciente_id, tipo_paciente, jsonb_build_object('inicio', new.inicio));
    end if;
  end if;

  return new;
end;
$$;
revoke execute on function public.avisar_cambio_cita() from public, anon, authenticated;

-- El disparador ya existe (migración 20261216); se deja igual por si esta migración corre sola.
drop trigger if exists avisar_cambio_cita on public.citas;
create trigger avisar_cambio_cita
  after insert or update on public.citas
  for each row execute function public.avisar_cambio_cita();
