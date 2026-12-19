-- Programa en Supabase (gratis) el envío de correos de avisos: cada 5 minutos llama a
-- https://senderomente.com/api/correo/enviar con el secreto CRON_SECRET.
-- NO es una migración: se corre a mano, UNA vez, cuando el sitio con ese endpoint ya esté publicado.
-- Antes de correrlo se cambia __CRON_SECRET__ por el valor de CRON_SECRET (el mismo de Vercel).
-- Nunca se sube a GitHub con el valor real puesto. Se puede correr más de una vez (actualiza el secreto y la hora).
-- Para apagarlo:  select cron.unschedule('correo_avisos');

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
declare
  id_secreto uuid;
begin
  select id into id_secreto from vault.secrets where name = 'correo_cron_secret';
  if id_secreto is null then
    perform vault.create_secret('__CRON_SECRET__', 'correo_cron_secret', 'Secreto del trabajo que envía correos');
  else
    perform vault.update_secret(id_secreto, '__CRON_SECRET__', 'correo_cron_secret', 'Secreto del trabajo que envía correos');
  end if;

  if exists (select 1 from cron.job where jobname = 'correo_avisos') then
    perform cron.unschedule('correo_avisos');
  end if;

  perform cron.schedule('correo_avisos', '*/5 * * * *', $job$
    select net.http_post(
      url := 'https://senderomente.com/api/correo/enviar',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'correo_cron_secret'),
        'Content-Type', 'application/json'
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000
    );
  $job$);
end $$;

-- Comprobación: debe salir una fila con active = true.
select jobname, schedule, active from cron.job where jobname = 'correo_avisos';
