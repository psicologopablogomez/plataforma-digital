-- Otros estudios del profesional (cursos, posgrados, certificaciones) dentro de su incorporación.
-- Es una lista corta guardada junto a sus datos privados. Se puede correr más de una vez.
-- Requiere 20261227.

alter table public.incorporacion_profesional
  add column if not exists otros_estudios jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.incorporacion_profesional'::regclass and conname = 'otros_estudios_valido'
  ) then
    alter table public.incorporacion_profesional
      add constraint otros_estudios_valido check (
        jsonb_typeof(otros_estudios) = 'array'
        and jsonb_array_length(otros_estudios) <= 15
        and octet_length(otros_estudios::text) <= 6000
      );
  end if;
end $$;

-- Igual que sus otros datos personales: el profesional edita solo su fila.
grant update (otros_estudios) on public.incorporacion_profesional to authenticated;
