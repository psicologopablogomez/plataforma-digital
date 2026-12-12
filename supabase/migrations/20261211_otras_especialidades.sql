-- "Otras" áreas de especialidad: texto libre que escribe el profesional cuando su área
-- no está en la lista. Se ejecuta en Supabase > SQL Editor y se puede repetir sin problema.
-- Se ejecuta DESPUÉS de 20261203_panel_profesional.sql.
alter table public.perfiles_profesionales
  add column if not exists otras_especialidades text not null default '';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'otras_especialidades_largo') then
    alter table public.perfiles_profesionales
      add constraint otras_especialidades_largo check (char_length(otras_especialidades) <= 200);
  end if;
end $$;
