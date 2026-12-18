-- Documento de formación y registro del profesional (PDF o imagen), en un depósito PRIVADO.
-- Cada profesional sube y ve solo el suyo; el superadministrador puede verlo para revisarlo.
-- Se puede correr más de una vez. Requiere 20261227.

alter table public.incorporacion_profesional
  add column if not exists documento_ruta text,
  add column if not exists documento_nombre text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.incorporacion_profesional'::regclass and conname = 'documento_ruta_propia'
  ) then
    -- La ruta debe estar dentro de la carpeta del propio profesional.
    alter table public.incorporacion_profesional
      add constraint documento_ruta_propia check (
        documento_ruta is null
        or (char_length(documento_ruta) <= 200 and documento_ruta like profesional_id::text || '/%')
      ),
      add constraint documento_nombre_corto check (documento_nombre is null or char_length(documento_nombre) <= 150);
  end if;
end $$;

grant update (documento_ruta, documento_nombre) on public.incorporacion_profesional to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos-profesionales', 'documentos-profesionales', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "docs_pro_subir" on storage.objects;
create policy "docs_pro_subir" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documentos-profesionales'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.tiene_rol('profesional')
  );

drop policy if exists "docs_pro_ver_propios" on storage.objects;
create policy "docs_pro_ver_propios" on storage.objects
  for select to authenticated
  using (bucket_id = 'documentos-profesionales' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "docs_pro_borrar_propios" on storage.objects;
create policy "docs_pro_borrar_propios" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documentos-profesionales'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.tiene_rol('profesional')
  );

drop policy if exists "docs_pro_admin_ve" on storage.objects;
create policy "docs_pro_admin_ve" on storage.objects
  for select to authenticated
  using (bucket_id = 'documentos-profesionales' and public.tiene_rol('superadministrador'));
