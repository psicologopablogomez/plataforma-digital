-- Mi diario emocional: si el paciente comparte varias entradas seguidas, el profesional recibe UN solo aviso
-- (mientras no haya leído el anterior de la última hora). Solo reemplaza una función; se puede correr más de una vez.
create or replace function public.diario_avisar_compartida()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nombre_paciente text;
begin
  select coalesce(nullif(trim(p.nombre), ''), p.correo, '') into nombre_paciente
  from public.diario_entradas e join public.perfiles p on p.id = e.paciente_id
  where e.id = new.entrada_id;

  if exists (
    select 1 from public.avisos
    where usuario_id = new.profesional_id
      and tipo = 'diario_compartido'
      and leido_en is null
      and creado_en > now() - interval '1 hour'
      and datos ->> 'paciente' = coalesce(nombre_paciente, '')
  ) then
    return new;
  end if;

  insert into public.avisos (usuario_id, tipo, datos)
  values (new.profesional_id, 'diario_compartido', jsonb_build_object('paciente', coalesce(nombre_paciente, '')));
  return new;
end;
$$;
revoke execute on function public.diario_avisar_compartida() from public, anon, authenticated;
