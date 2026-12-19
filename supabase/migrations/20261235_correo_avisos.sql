-- Correos de la plataforma: cada aviso se envía por correo una sola vez.
-- Solo agrega dos columnas a "avisos" y marca los avisos que ya existen como enviados, para que al
-- encender los correos no salgan avisos viejos. Se puede correr más de una vez sin romper nada.

alter table public.avisos add column if not exists correo_enviado_en timestamptz;
alter table public.avisos add column if not exists correo_intentos smallint not null default 0;

-- Los avisos de antes de esta migración no se envían por correo.
update public.avisos set correo_enviado_en = now() where correo_enviado_en is null and creado_en < now();

-- Pendientes de enviar (índice pequeño: casi siempre vacío).
create index if not exists avisos_correo_pendiente on public.avisos (creado_en) where correo_enviado_en is null;
