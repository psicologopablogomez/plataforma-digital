-- Mi espacio del paciente, etapa 5: materiales, actividades y cuestionarios asignados a cada paciente.
-- Se puede correr más de una vez sin romper nada.
--
-- Reglas:
--   * El profesional asigna a sus pacientes activos y ve lo que ha asignado y las respuestas.
--   * Cada paciente ve solo lo suyo. Las respuestas solo se guardan con la función completar_material().
--   * El superadministrador NO lee materiales ni respuestas (son información clínica).

create or replace function public.preguntas_validas(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p) <> 'array' then false
    when jsonb_array_length(p) > 20 then false
    else not exists (
      select 1 from jsonb_array_elements(p) as q
      where jsonb_typeof(q) <> 'object'
         or coalesce(q->>'tipo', '') not in ('texto', 'escala')
         or length(trim(coalesce(q->>'texto', ''))) not between 1 and 300
    )
  end;
$$;

create table if not exists public.materiales_paciente (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  tipo text not null check (tipo in ('material', 'actividad', 'cuestionario')),
  titulo text not null check (length(trim(titulo)) between 1 and 150),
  indicaciones text not null default '' check (length(indicaciones) <= 4000),
  enlace text check (enlace is null or (enlace ~* '^https://' and length(enlace) <= 500)),
  archivo text,
  preguntas jsonb not null default '[]'::jsonb check (public.preguntas_validas(preguntas)),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'completada')),
  creado_en timestamptz not null default now(),
  completada_en timestamptz,
  constraint materiales_archivo_propio check (archivo is null or starts_with(archivo, profesional_id::text || '/')),
  constraint materiales_cuestionario_con_preguntas check ((tipo = 'cuestionario') = (jsonb_array_length(preguntas) > 0))
);
create index if not exists materiales_paciente_fecha on public.materiales_paciente (paciente_id, creado_en desc);
create index if not exists materiales_profesional on public.materiales_paciente (profesional_id, paciente_id);

create table if not exists public.respuestas_material (
  material_id uuid primary key references public.materiales_paciente (id) on delete cascade,
  respuestas jsonb not null,
  creado_en timestamptz not null default now()
);

alter table public.materiales_paciente enable row level security;
alter table public.respuestas_material enable row level security;

revoke all on public.materiales_paciente, public.respuestas_material from anon, authenticated;
grant select, delete on public.materiales_paciente to authenticated;
grant insert (profesional_id, paciente_id, tipo, titulo, indicaciones, enlace, archivo, preguntas)
  on public.materiales_paciente to authenticated;
grant select on public.respuestas_material to authenticated;

drop policy if exists "materiales_ver" on public.materiales_paciente;
create policy "materiales_ver" on public.materiales_paciente
  for select to authenticated
  using (
    paciente_id = (select auth.uid())
    or (
      profesional_id = (select auth.uid())
      and public.tiene_rol('profesional')
      and exists (
        select 1 from public.asignaciones a
        where a.profesional_id = (select auth.uid()) and a.paciente_id = materiales_paciente.paciente_id
      )
    )
  );

drop policy if exists "materiales_asignar" on public.materiales_paciente;
create policy "materiales_asignar" on public.materiales_paciente
  for insert to authenticated
  with check (
    profesional_id = (select auth.uid())
    and public.tiene_rol('profesional')
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid())
        and a.paciente_id = materiales_paciente.paciente_id
        and a.alta_en is null
    )
  );

-- Solo se puede retirar lo que el paciente todavía no ha completado.
drop policy if exists "materiales_retirar" on public.materiales_paciente;
create policy "materiales_retirar" on public.materiales_paciente
  for delete to authenticated
  using (
    profesional_id = (select auth.uid())
    and estado = 'pendiente'
    and public.tiene_rol('profesional')
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid()) and a.paciente_id = materiales_paciente.paciente_id
    )
  );

-- Las respuestas las ve quien puede ver el material (la consulta respeta las reglas de materiales_paciente).
drop policy if exists "respuestas_ver" on public.respuestas_material;
create policy "respuestas_ver" on public.respuestas_material
  for select to authenticated
  using (exists (select 1 from public.materiales_paciente m where m.id = respuestas_material.material_id));

-- El paciente completa un material, actividad o cuestionario (una sola vez).
--   material:     respuestas = []
--   actividad:    respuestas = [] o ["texto"]
--   cuestionario: una respuesta por pregunta (texto, o número de 0 a 4 en las de escala)
create or replace function public.completar_material(p_id uuid, p_respuestas jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  m public.materiales_paciente%rowtype;
  r jsonb;
  q jsonb;
  i int;
  total int;
  nombre_paciente text;
begin
  select * into m from public.materiales_paciente
   where id = p_id and paciente_id = (select auth.uid()) and estado = 'pendiente'
   for update;
  if not found then return false; end if;

  if p_respuestas is null or jsonb_typeof(p_respuestas) <> 'array' then return false; end if;
  total := jsonb_array_length(p_respuestas);

  if m.tipo = 'material' and total <> 0 then return false; end if;
  if m.tipo = 'actividad' then
    if total > 1 then return false; end if;
    if total = 1 and (jsonb_typeof(p_respuestas->0) <> 'string' or length(p_respuestas->>0) > 4000) then return false; end if;
  end if;
  if m.tipo = 'cuestionario' then
    if total <> jsonb_array_length(m.preguntas) then return false; end if;
    for i in 0 .. total - 1 loop
      r := p_respuestas->i;
      q := m.preguntas->i;
      if q->>'tipo' = 'escala' then
        if jsonb_typeof(r) <> 'number' or (r #>> '{}') !~ '^[0-4]$' then return false; end if;
      else
        if jsonb_typeof(r) <> 'string' or length(trim(r #>> '{}')) not between 1 and 2000 then return false; end if;
      end if;
    end loop;
  end if;

  insert into public.respuestas_material (material_id, respuestas) values (m.id, p_respuestas);
  update public.materiales_paciente set estado = 'completada', completada_en = now() where id = m.id;

  if exists (select 1 from public.asignaciones a where a.profesional_id = m.profesional_id and a.paciente_id = m.paciente_id) then
    select coalesce(nullif(trim(p.nombre), ''), p.correo) into nombre_paciente from public.perfiles p where p.id = m.paciente_id;
    insert into public.avisos (usuario_id, tipo, datos)
    values (m.profesional_id, 'material_completado', jsonb_build_object('paciente', coalesce(nombre_paciente, '')));
  end if;
  return true;
end;
$$;
revoke execute on function public.completar_material(uuid, jsonb) from public, anon;
grant execute on function public.completar_material(uuid, jsonb) to authenticated;

-- Aviso al paciente cuando le asignan algo (sin el título, para no mostrar información clínica en la campanita).
create or replace function public.avisar_material_asignado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.avisos (usuario_id, tipo, datos) values (new.paciente_id, 'material_asignado', '{}'::jsonb);
  return new;
end;
$$;
revoke execute on function public.avisar_material_asignado() from public, anon, authenticated;
drop trigger if exists avisar_material_asignado on public.materiales_paciente;
create trigger avisar_material_asignado
  after insert on public.materiales_paciente
  for each row execute function public.avisar_material_asignado();

-- Archivos PDF de los materiales: bucket privado. Cada profesional sube a su propia carpeta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('materiales', 'materiales', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf'];

drop policy if exists "materiales_subir" on storage.objects;
create policy "materiales_subir" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'materiales'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.tiene_rol('profesional')
  );

drop policy if exists "materiales_descargar" on storage.objects;
create policy "materiales_descargar" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'materiales'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text and public.tiene_rol('profesional'))
      or exists (
        select 1 from public.materiales_paciente m
        where m.archivo = objects.name and m.paciente_id = (select auth.uid())
      )
    )
  );

-- Un PDF que ya está asignado a alguien no se puede borrar.
drop policy if exists "materiales_borrar_archivo" on storage.objects;
create policy "materiales_borrar_archivo" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'materiales'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.tiene_rol('profesional')
    and not exists (select 1 from public.materiales_paciente m where m.archivo = objects.name)
  );
