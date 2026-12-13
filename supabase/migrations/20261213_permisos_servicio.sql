-- La llave secreta del servidor actúa como el rol service_role. Se le dan permisos explícitos
-- sobre las tablas de la plataforma (solo la usa el servidor, nunca el navegador).
-- Se puede correr las veces que haga falta.
grant usage on schema public to service_role;
grant select, insert, update, delete on
  public.perfiles,
  public.perfiles_profesionales,
  public.asignaciones,
  public.citas,
  public.roles_pendientes
to service_role;
