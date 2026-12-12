-- Opciones propias de cada profesional en "Atenciones que ofreces" y "Áreas de especialidad".
-- Lo que el profesional escribe en "Otras" se guarda como una opción más de SU lista, que puede
-- marcar y desmarcar. Se ejecuta en Supabase > SQL Editor y se puede repetir sin problema.
-- Se ejecuta DESPUÉS de 20261211_otras_especialidades.sql.
--
-- Cómo se guarda:
--   atenciones_otras / especialidades_otras  = las opciones propias que existen en su lista
--   atenciones / especialidades              = las marcadas (las propias como 'otra:<texto>')

alter table public.perfiles_profesionales
  add column if not exists atenciones_otras text[] not null default '{}',
  add column if not exists especialidades_otras text[] not null default '{}';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'atenciones_otras_largo') then
    alter table public.perfiles_profesionales
      add constraint atenciones_otras_largo
      check (cardinality(atenciones_otras) <= 20 and char_length(array_to_string(atenciones_otras, ',')) <= 1200);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'especialidades_otras_largo') then
    alter table public.perfiles_profesionales
      add constraint especialidades_otras_largo
      check (cardinality(especialidades_otras) <= 20 and char_length(array_to_string(especialidades_otras, ',')) <= 1200);
  end if;
end $$;

-- Convierte el texto libre anterior ("otras_especialidades") en opciones propias ya marcadas.
update public.perfiles_profesionales pp
set especialidades_otras = sub.items,
    especialidades = array_remove(pp.especialidades, 'otras')
      || coalesce((select array_agg('otra:' || i) from unnest(sub.items) as i), '{}'),
    otras_especialidades = ''
from (
  select id,
         array(
           select left(trim(x), 60)
           from unnest(string_to_array(otras_especialidades, ',')) as x
           where trim(x) <> ''
           limit 20
         ) as items
  from public.perfiles_profesionales
  where otras_especialidades <> ''
) sub
where pp.id = sub.id;

-- La casilla "otras" de antes ya no se guarda como marca.
update public.perfiles_profesionales
set especialidades = array_remove(especialidades, 'otras')
where 'otras' = any (especialidades);
