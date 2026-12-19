-- "Mi diario emocional" (fase 1: base de datos y reglas de acceso).
-- Solo crea tablas y funciones nuevas; no cambia nada de lo que ya existe.
-- Reglas: cada paciente ve y maneja SOLO lo suyo. Un profesional ve únicamente las entradas que el paciente
-- compartió CON ÉL, y solo mientras ese paciente siga asignado (sin alta). El superadministrador NO tiene
-- ninguna regla de lectura aquí: no ve el contenido. Se puede correr más de una vez sin romper nada.

-- =====================================================================================
-- 1. Lista cerrada de emociones (de 1 a 5 por entrada, sin repetir)
-- =====================================================================================
create or replace function public.diario_emociones_validas(e text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select e is not null
    and cardinality(e) between 1 and 5
    and (select count(distinct x) from unnest(e) as x) = cardinality(e)
    and not exists (
      select 1 from unnest(e) as x
      where x not in ('tristeza', 'ansiedad', 'rabia', 'miedo', 'culpa', 'verguenza', 'alegria', 'calma',
                      'esperanza', 'gratitud', 'soledad', 'cansancio', 'frustracion', 'confusion', 'alivio', 'orgullo')
    );
$$;

-- =====================================================================================
-- 2. Tablas
-- =====================================================================================
create table if not exists public.diario_entradas (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  ocurrio_en timestamptz not null default now(),
  emociones text[] not null check (public.diario_emociones_validas(emociones)),
  intensidad smallint not null check (intensidad between 0 and 10),
  situacion text not null default '' check (char_length(situacion) <= 1500),
  pensamiento text not null default '' check (char_length(pensamiento) <= 1500),
  texto text not null default '' check (char_length(texto) <= 4000),
  creado_en timestamptz not null default now(),
  editado_en timestamptz
);
create index if not exists diario_entradas_paciente_fecha on public.diario_entradas (paciente_id, ocurrio_en desc);

create table if not exists public.diario_compartidas (
  entrada_id uuid not null references public.diario_entradas (id) on delete cascade,
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  compartida_en timestamptz not null default now(),
  visto_en timestamptz,
  primary key (entrada_id, profesional_id)
);
create index if not exists diario_compartidas_profesional on public.diario_compartidas (profesional_id, compartida_en desc);

-- Aceptación del texto de uso del diario (una fila por versión). Si es menor de edad, queda quién lo autoriza.
create table if not exists public.diario_consentimientos (
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  version text not null check (char_length(version) between 1 and 40),
  aceptado_en timestamptz not null default now(),
  es_menor boolean not null default false,
  tutor_nombre text check (tutor_nombre is null or char_length(tutor_nombre) <= 120),
  tutor_parentesco text check (tutor_parentesco is null or char_length(tutor_parentesco) <= 60),
  primary key (paciente_id, version),
  constraint diario_menor_con_tutor check (
    not es_menor or (char_length(btrim(coalesce(tutor_nombre, ''))) >= 2 and char_length(btrim(coalesce(tutor_parentesco, ''))) >= 2)
  )
);

alter table public.diario_entradas enable row level security;
alter table public.diario_compartidas enable row level security;
alter table public.diario_consentimientos enable row level security;

-- =====================================================================================
-- 3. Funciones auxiliares (evitan que las reglas se llamen entre sí en círculo)
-- =====================================================================================
create or replace function public.diario_entrada_es_mia(p_entrada uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.diario_entradas where id = p_entrada and paciente_id = (select auth.uid()));
$$;

-- ¿El profesional que llama tiene esta entrada compartida y su paciente sigue asignado?
create or replace function public.diario_me_comparten(p_entrada uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.diario_compartidas c
    join public.diario_entradas e on e.id = c.entrada_id
    join public.asignaciones a on a.profesional_id = c.profesional_id and a.paciente_id = e.paciente_id and a.alta_en is null
    where c.entrada_id = p_entrada and c.profesional_id = (select auth.uid())
  );
$$;

-- ¿Este profesional es uno de MIS profesionales (asignado y sin alta)?
create or replace function public.diario_es_mi_profesional(p_profesional uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.asignaciones
    where paciente_id = (select auth.uid()) and profesional_id = p_profesional and alta_en is null
  );
$$;

create or replace function public.diario_tengo_consentimiento()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.diario_consentimientos where paciente_id = (select auth.uid()));
$$;

revoke execute on function public.diario_entrada_es_mia(uuid), public.diario_me_comparten(uuid),
  public.diario_es_mi_profesional(uuid), public.diario_tengo_consentimiento() from public, anon;
grant execute on function public.diario_entrada_es_mia(uuid), public.diario_me_comparten(uuid),
  public.diario_es_mi_profesional(uuid), public.diario_tengo_consentimiento() to authenticated;

-- =====================================================================================
-- 4. Reglas de acceso (RLS) y permisos por columna
-- =====================================================================================
revoke all on public.diario_entradas, public.diario_compartidas, public.diario_consentimientos from anon, authenticated;

-- Entradas: el paciente maneja las suyas (para crear, debe haber aceptado el texto de uso);
-- el profesional solo lee las compartidas con él.
grant select, delete on public.diario_entradas to authenticated;
grant insert (paciente_id, ocurrio_en, emociones, intensidad, situacion, pensamiento, texto) on public.diario_entradas to authenticated;
grant update (ocurrio_en, emociones, intensidad, situacion, pensamiento, texto) on public.diario_entradas to authenticated;

drop policy if exists "diario_entradas_ver" on public.diario_entradas;
create policy "diario_entradas_ver" on public.diario_entradas
  for select to authenticated
  using (paciente_id = (select auth.uid()) or public.diario_me_comparten(id));

drop policy if exists "diario_entradas_crear" on public.diario_entradas;
create policy "diario_entradas_crear" on public.diario_entradas
  for insert to authenticated
  with check (paciente_id = (select auth.uid()) and public.tiene_rol('paciente') and public.diario_tengo_consentimiento());

drop policy if exists "diario_entradas_editar" on public.diario_entradas;
create policy "diario_entradas_editar" on public.diario_entradas
  for update to authenticated
  using (paciente_id = (select auth.uid()))
  with check (paciente_id = (select auth.uid()));

drop policy if exists "diario_entradas_borrar" on public.diario_entradas;
create policy "diario_entradas_borrar" on public.diario_entradas
  for delete to authenticated
  using (paciente_id = (select auth.uid()));

-- Compartidas: el paciente comparte con SUS profesionales y puede dejar de compartir cuando quiera;
-- el profesional ve las suyas y solo puede marcar "visto".
grant select, delete on public.diario_compartidas to authenticated;
grant insert (entrada_id, profesional_id) on public.diario_compartidas to authenticated;
grant update (visto_en) on public.diario_compartidas to authenticated;

drop policy if exists "diario_compartidas_ver" on public.diario_compartidas;
create policy "diario_compartidas_ver" on public.diario_compartidas
  for select to authenticated
  using (public.diario_entrada_es_mia(entrada_id) or profesional_id = (select auth.uid()));

drop policy if exists "diario_compartidas_crear" on public.diario_compartidas;
create policy "diario_compartidas_crear" on public.diario_compartidas
  for insert to authenticated
  with check (public.diario_entrada_es_mia(entrada_id) and public.diario_es_mi_profesional(profesional_id));

drop policy if exists "diario_compartidas_quitar" on public.diario_compartidas;
create policy "diario_compartidas_quitar" on public.diario_compartidas
  for delete to authenticated
  using (public.diario_entrada_es_mia(entrada_id));

drop policy if exists "diario_compartidas_visto" on public.diario_compartidas;
create policy "diario_compartidas_visto" on public.diario_compartidas
  for update to authenticated
  using (profesional_id = (select auth.uid()))
  with check (profesional_id = (select auth.uid()));

-- Consentimientos: cada persona acepta y ve los suyos; no se editan ni se borran (una versión nueva es una fila nueva).
grant select on public.diario_consentimientos to authenticated;
grant insert (paciente_id, version, es_menor, tutor_nombre, tutor_parentesco) on public.diario_consentimientos to authenticated;

drop policy if exists "diario_consentimientos_ver" on public.diario_consentimientos;
create policy "diario_consentimientos_ver" on public.diario_consentimientos
  for select to authenticated
  using (paciente_id = (select auth.uid()));

drop policy if exists "diario_consentimientos_crear" on public.diario_consentimientos;
create policy "diario_consentimientos_crear" on public.diario_consentimientos
  for insert to authenticated
  with check (paciente_id = (select auth.uid()) and public.tiene_rol('paciente'));

-- Nadie fuera del servidor puede usar estas tablas sin las reglas de arriba.
grant select, insert, update, delete on public.diario_entradas, public.diario_compartidas, public.diario_consentimientos to service_role;

-- =====================================================================================
-- 5. Disparadores
-- =====================================================================================
-- Marca "editada" cuando cambia el contenido de una entrada.
create or replace function public.diario_marcar_editada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.ocurrio_en, new.emociones, new.intensidad, new.situacion, new.pensamiento, new.texto)
     is distinct from (old.ocurrio_en, old.emociones, old.intensidad, old.situacion, old.pensamiento, old.texto) then
    new.editado_en := now();
  end if;
  return new;
end;
$$;
drop trigger if exists diario_marcar_editada on public.diario_entradas;
create trigger diario_marcar_editada before update on public.diario_entradas
  for each row execute function public.diario_marcar_editada();

-- Aviso al profesional cuando se le comparte una entrada (sin ningún contenido del diario).
create or replace function public.diario_avisar_compartida()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nombre_paciente text;
begin
  select coalesce(nullif(trim(p.nombre), ''), p.correo) into nombre_paciente
  from public.diario_entradas e join public.perfiles p on p.id = e.paciente_id
  where e.id = new.entrada_id;
  insert into public.avisos (usuario_id, tipo, datos)
  values (new.profesional_id, 'diario_compartido', jsonb_build_object('paciente', coalesce(nombre_paciente, '')));
  return new;
end;
$$;
revoke execute on function public.diario_avisar_compartida() from public, anon, authenticated;
drop trigger if exists diario_avisar_compartida on public.diario_compartidas;
create trigger diario_avisar_compartida after insert on public.diario_compartidas
  for each row execute function public.diario_avisar_compartida();

-- Si el paciente recibe el alta o se desvincula de un profesional, ese profesional pierde TODO acceso:
-- se borran las comparticiones, así no reaparecen si más adelante se vuelve a asignar.
create or replace function public.diario_quitar_acceso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pro uuid;
  v_pac uuid;
begin
  if tg_op = 'DELETE' then
    v_pro := old.profesional_id;
    v_pac := old.paciente_id;
  elsif new.alta_en is not null and old.alta_en is null then
    v_pro := new.profesional_id;
    v_pac := new.paciente_id;
  else
    return new;
  end if;
  delete from public.diario_compartidas c
  using public.diario_entradas e
  where c.entrada_id = e.id and c.profesional_id = v_pro and e.paciente_id = v_pac;
  return coalesce(new, old);
end;
$$;
revoke execute on function public.diario_quitar_acceso() from public, anon, authenticated;
drop trigger if exists diario_quitar_acceso_alta on public.asignaciones;
create trigger diario_quitar_acceso_alta after update of alta_en on public.asignaciones
  for each row execute function public.diario_quitar_acceso();
drop trigger if exists diario_quitar_acceso_baja on public.asignaciones;
create trigger diario_quitar_acceso_baja after delete on public.asignaciones
  for each row execute function public.diario_quitar_acceso();
