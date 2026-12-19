-- Pruebas de las reglas de seguridad (RLS) de Senderomente.
-- Cómo usarlo: Supabase > SQL Editor > New query > pegar todo > Run.
--
-- NO modifica tus datos: crea personas de prueba, las prueba como si fueran cada rol y al final
-- provoca un error a propósito para que todo se deshaga. El informe aparece en el mensaje de error:
-- cada línea dice OK o FALLA. Si hay alguna FALLA, copia el informe completo.
-- Se puede correr las veces que quieras. Corre DESPUÉS de las migraciones de supabase/migrations.

do $$
declare
  a  uuid := '00000000-0000-0000-0000-0000000000a1'; -- superadministrador + profesional
  p1 uuid := '00000000-0000-0000-0000-0000000000b1'; -- profesional 1
  p2 uuid := '00000000-0000-0000-0000-0000000000b2'; -- profesional 2
  x  uuid := '00000000-0000-0000-0000-0000000000c1'; -- paciente de p1
  y  uuid := '00000000-0000-0000-0000-0000000000c2'; -- paciente de p2
  z  uuid := '00000000-0000-0000-0000-0000000000d1'; -- paciente sin asignar (para eliminar)
  c1 uuid := '00000000-0000-0000-0000-0000000000e1'; -- cita de p1 con x
  c2 uuid := '00000000-0000-0000-0000-0000000000e2'; -- cita de p2 con y
  n int;
  ok boolean;
  rol_txt text;
  r text := '';
  fallas int;
begin
  -- ===== Datos de prueba (como administrador de la base de datos) =====
  insert into auth.users (id, email) values
    (a, 'a@prueba.test'), (p1, 'p1@prueba.test'), (p2, 'p2@prueba.test'),
    (x, 'x@prueba.test'), (y, 'y@prueba.test'), (z, 'z@prueba.test');
  -- El disparador crea los perfiles como "paciente". Se ascienden desde aquí (permitido).
  update public.perfiles set rol_principal = 'superadministrador', roles_adicionales = '{profesional}' where id = a;
  update public.perfiles set rol_principal = 'profesional' where id in (p1, p2);
  insert into public.asignaciones (profesional_id, paciente_id) values (p1, x), (p2, y);
  insert into public.citas (id, profesional_id, paciente_id, inicio, fin) values
    (c1, p1, x, now() + interval '1 day', now() + interval '1 day 50 minutes'),
    (c2, p2, y, now() + interval '2 days', now() + interval '2 days 50 minutes');

  select count(*) into n from public.perfiles where id in (a, p1, p2, x, y, z);
  r := r || case when n = 6 then 'OK    ' else 'FALLA ' end || 'el disparador crea un perfil por cada usuario (' || n || E' de 6)\n';

  -- ===== Sin sesión (anon) =====
  set local role anon;
  ok := false;
  begin perform count(*) from public.perfiles; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'sin sesión no se puede leer perfiles\n';
  ok := false;
  begin perform count(*) from public.citas; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'sin sesión no se puede leer citas\n';
  ok := false;
  begin perform count(*) from public.roles_pendientes; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'sin sesión no se puede leer roles_pendientes\n';
  ok := false;
  begin ok := public.ping(); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'sin sesión sí funciona ping()\n';
  reset role;

  -- ===== Paciente X =====
  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.perfiles;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo su propio perfil (' || n || E')\n';
  select count(*) into n from public.citas;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo sus citas (' || n || E')\n';
  select count(*) into n from public.asignaciones;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo su asignación (' || n || E')\n';
  begin update public.perfiles set rol_principal = 'superadministrador' where id = x; exception when others then null; end;
  begin update public.perfiles set roles_adicionales = '{superadministrador}' where id = x; exception when others then null; end;
  update public.perfiles set nombre = 'Paciente X' where id = x;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente puede cambiar su propio nombre\n';
  update public.perfiles set nombre = 'hackeado' where id = y;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el paciente NO puede cambiar el nombre de otro\n';
  ok := false;
  begin insert into public.asignaciones (profesional_id, paciente_id) values (p2, x); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede crearse asignaciones\n';
  ok := false;
  begin insert into public.citas (profesional_id, paciente_id, inicio, fin) values (p1, x, now(), now() + interval '1 hour'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede crear citas\n';
  ok := false;
  begin perform public.cambiar_roles(x, 'superadministrador'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede usar cambiar_roles()\n';
  ok := false;
  begin perform public.eliminar_usuario(z); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede usar eliminar_usuario()\n';
  ok := false;
  begin insert into public.perfiles (id, correo) values (gen_random_uuid(), 'otro@prueba.test'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede crear perfiles\n';
  begin update public.perfiles set activo = false where id = x; exception when others then null; end;
  begin update public.perfiles set debe_cambiar_clave = true where id = x; exception when others then null; end;
  reset role;
  select rol_principal::text into rol_txt from public.perfiles where id = x;
  r := r || case when rol_txt = 'paciente' then 'OK    ' else 'FALLA ' end || E'el rol del paciente sigue siendo paciente\n';
  select count(*) into n from public.perfiles where id = x and activo and not debe_cambiar_clave;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente NO puede desactivarse ni cambiar sus marcas de cuenta (requiere migración 20261215)\n';
  select count(*) into n from public.perfiles where id = x and cardinality(roles_adicionales) = 0;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente no se agregó roles adicionales\n';

  -- ===== Profesional P1 =====
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.perfiles where id = x;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional ve a su paciente\n';
  select count(*) into n from public.perfiles where id in (y, a, p2);
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || 'el profesional NO ve a pacientes ni personas ajenas (' || n || E')\n';
  select count(*) into n from public.citas;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el profesional ve solo sus citas (' || n || E')\n';
  select count(*) into n from public.asignaciones;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el profesional ve solo sus asignaciones (' || n || E')\n';
  ok := true;
  begin insert into public.citas (profesional_id, paciente_id, inicio, fin) values (p1, x, now() + interval '3 days', now() + interval '3 days 1 hour'); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional puede crear una cita con su paciente\n';
  ok := false;
  begin insert into public.citas (profesional_id, paciente_id, inicio, fin) values (p1, y, now(), now() + interval '1 hour'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede crear citas con pacientes de otro\n';
  ok := false;
  begin insert into public.citas (profesional_id, paciente_id, inicio, fin) values (p2, x, now(), now() + interval '1 hour'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede crear citas a nombre de otro profesional\n';
  update public.citas set estado = 'realizada' where id = c1;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional puede cambiar el estado de su cita\n';
  update public.citas set estado = 'realizada' where id = c2;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO puede cambiar citas ajenas\n';
  ok := false;
  begin update public.citas set paciente_id = y where id = c1; exception when others then ok := true; end;
  get diagnostics n = row_count;
  r := r || case when ok or n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO puede pasar su cita a un paciente ajeno\n';
  delete from public.citas where id = c1;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO puede borrar citas\n';
  update public.perfiles set nombre = 'Nombre editado' where id = x;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional puede editar el nombre de su paciente\n';
  update public.perfiles set nombre = 'hackeado' where id = y;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO puede editar a pacientes ajenos\n';
  begin update public.perfiles set rol_principal = 'superadministrador' where id = p1; exception when others then null; end;
  ok := false;
  begin insert into public.asignaciones (profesional_id, paciente_id) values (p1, y); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede asignarse pacientes\n';
  ok := false;
  begin perform public.eliminar_usuario(x); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede eliminar cuentas\n';
  ok := false;
  begin perform public.cambiar_roles(x, 'profesional'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede cambiar roles\n';
  ok := true;
  begin insert into public.perfiles_profesionales (id, atenciones) values (p1, '{individual}'); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional puede crear su propio perfil profesional\n';
  ok := false;
  begin insert into public.perfiles_profesionales (id, atenciones) values (p2, '{individual}'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede crear el perfil profesional de otro\n';
  -- Alta clínica (requiere la migración 20261214)
  update public.asignaciones set alta_en = now() where profesional_id = p1 and paciente_id = x;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional puede dar de alta a su paciente\n';
  ok := false;
  begin insert into public.citas (profesional_id, paciente_id, inicio, fin) values (p1, x, now(), now() + interval '1 hour'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'con el paciente dado de alta no se pueden crear citas nuevas\n';
  update public.asignaciones set alta_en = null where profesional_id = p1 and paciente_id = x;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional puede reactivar al paciente\n';
  update public.asignaciones set alta_en = now() where profesional_id = p2 and paciente_id = y;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO puede dar de alta pacientes de otro\n';
  ok := false;
  begin update public.asignaciones set paciente_id = y where profesional_id = p1 and paciente_id = x; exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede mover una asignación hacia otro paciente\n';
  delete from public.asignaciones where profesional_id = p1 and paciente_id = x;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO puede desvincular (solo archiva; desvincular es del superadministrador)\n';
  -- Pagos y enlace de Meet por cita (requiere la migración 20261216)
  update public.citas set pago_estado = 'pagado', monto = 50, pago_metodo = 'efectivo', enlace_meet = 'https://meet.google.com/abc-defg-hij' where id = c1;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional registra pago y enlace de Meet en su cita\n';
  ok := false;
  begin update public.citas set pago_estado = 'regalo' where id = c1; exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un estado de pago inválido es rechazado\n';
  ok := false;
  begin update public.citas set enlace_meet = 'javascript:alert(1)' where id = c1; exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un enlace que no es https es rechazado\n';
  update public.citas set pago_estado = 'pagado' where id = c2;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO puede registrar pagos en citas de otro\n';
  ok := false;
  begin insert into public.avisos (usuario_id, tipo) values (p1, 'falso'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'nadie crea avisos desde el navegador\n';
  reset role;
  select rol_principal::text into rol_txt from public.perfiles where id = p1;
  r := r || case when rol_txt = 'profesional' then 'OK    ' else 'FALLA ' end || E'el rol del profesional sigue siendo profesional\n';

  -- ===== Cuenta con contraseña provisional / desactivada (P2) =====
  update public.perfiles set debe_cambiar_clave = true where id = p2;
  perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.citas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || 'con contraseña provisional sin cambiar, la base de datos no reconoce el rol (' || n || E' citas visibles)\n';
  select count(*) into n from public.perfiles where id = p2;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'con contraseña provisional puede leer su propio perfil (para poder cambiarla)\n';
  reset role;
  update public.perfiles set debe_cambiar_clave = false, activo = false where id = p2;
  perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.citas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'una cuenta desactivada no ve nada aunque conserve la sesión\n';
  reset role;
  update public.perfiles set activo = true where id = p2;

  -- ===== Superadministrador A (con rol profesional adicional) =====
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.perfiles where id in (a, p1, p2, x, y, z);
  r := r || case when n = 6 then 'OK    ' else 'FALLA ' end || 'el superadministrador ve todos los perfiles (' || n || E' de 6)\n';
  select count(*) into n from public.citas where id in (c1, c2);
  r := r || case when n = 2 then 'OK    ' else 'FALLA ' end || 'el superadministrador ve todas las citas (' || n || E' de 2)\n';
  ok := true;
  begin insert into public.asignaciones (profesional_id, paciente_id) values (p1, y); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador puede crear asignaciones\n';
  update public.citas set estado = 'cancelada' where id = c2;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el superadministrador puede editar citas de cualquiera\n';
  update public.perfiles set nombre = 'Editado por admin' where id = y;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el superadministrador puede editar el nombre de cualquiera\n';
  ok := true;
  begin perform public.cambiar_roles(y, 'profesional', '{paciente}'); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador puede cambiar roles de otros\n';
  ok := false;
  begin perform public.cambiar_roles(a, 'paciente'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador NO puede cambiar su propio rol\n';
  ok := false;
  begin perform public.eliminar_usuario(a); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador NO puede eliminarse a sí mismo\n';
  ok := false;
  begin update public.perfiles set rol_principal = 'paciente' where id = a; exception when others then ok := true; end;
  get diagnostics n = row_count;
  r := r || case when ok or n = 0 then 'OK    ' else 'FALLA ' end || E'ni siquiera el superadministrador cambia roles por la vía directa\n';
  ok := true;
  begin perform public.eliminar_usuario(z); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador puede eliminar una cuenta\n';
  reset role;
  select count(*) into n from public.perfiles where id = z;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'la cuenta eliminada desapareció\n';
  select count(*) into n from public.perfiles where id = y and rol_principal = 'profesional' and roles_adicionales = '{paciente}';
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'cambiar_roles dejó los roles esperados\n';

  -- ===== Avisos (campanita) =====
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := true;
  begin insert into public.citas (profesional_id, paciente_id, inicio, fin) values (p1, x, now() + interval '2 days', now() + interval '2 days 1 hour'); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador crea una cita para un profesional\n';
  reset role;
  select count(*) into n from public.avisos where usuario_id = p1 and tipo = 'cita_creada';
  r := r || case when n >= 1 then 'OK    ' else 'FALLA ' end || E'la cita creada por otra persona genera un aviso al profesional\n';
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.avisos where usuario_id = p1;
  r := r || case when n >= 1 then 'OK    ' else 'FALLA ' end || E'el profesional ve sus avisos\n';
  update public.avisos set leido_en = now() where usuario_id = p1 and tipo = 'cita_creada';
  get diagnostics n = row_count;
  r := r || case when n >= 1 then 'OK    ' else 'FALLA ' end || E'el profesional marca sus avisos como leídos\n';
  ok := false;
  begin update public.avisos set tipo = 'otro' where usuario_id = p1; exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede cambiar el contenido de un aviso\n';
  perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
  select count(*) into n from public.avisos where usuario_id = p1;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro profesional NO ve los avisos ajenos\n';
  reset role;

  -- ===== Paciente: perfil, consentimiento, profesionales y avisos (migración 20261217) =====
  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.perfiles set idioma = 'en', zona_horaria = 'America/Bogota', nombre = 'Paciente X' where id = x;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente edita su nombre, idioma y zona horaria\n';
  ok := false;
  begin update public.perfiles set idioma = 'fr' where id = x; exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un idioma no permitido es rechazado\n';
  ok := false;
  begin update public.perfiles set consentimiento_en = now() where id = x; exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede escribir la fecha del consentimiento a mano\n';
  perform public.aceptar_consentimiento('2026-12');
  select count(*) into n from public.perfiles where id = x and consentimiento_en is not null and consentimiento_version = '2026-12';
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'aceptar_consentimiento registra la fecha y la versión\n';
  select count(*) into n from public.mis_profesionales() where id = p1;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente ve a su profesional asignado (solo id y nombre)\n';
  select count(*) into n from public.perfiles where id = p1;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el paciente NO puede leer el perfil completo de su profesional\n';
  select count(*) into n from public.avisos where usuario_id = x and tipo = 'mi_cita_creada';
  r := r || case when n >= 1 then 'OK    ' else 'FALLA ' end || E'la cita creada por otra persona genera un aviso al paciente\n';
  ok := false;
  begin update public.avisos set tipo = 'otro' where usuario_id = x; exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede cambiar el contenido de un aviso\n';
  perform set_config('request.jwt.claims', json_build_object('sub', y::text, 'role', 'authenticated')::text, true);
  select count(*) into n from public.avisos where usuario_id = x;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro paciente NO ve los avisos ajenos\n';
  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  select count(*) into n from public.mis_profesionales() where id = p2;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'un paciente NO ve profesionales que no son suyos\n';
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  ok := false;
  begin perform public.aceptar_consentimiento('2026-12'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'quien no es paciente NO puede aceptar consentimientos\n';
  reset role;

  -- ===== Saldo, reservas, pagos y comprobantes (migraciones 20261218 y 20261219) =====
  declare
    l1 uuid := '00000000-0000-0000-0000-000000000f01'; -- lote de x
    l2 uuid := '00000000-0000-0000-0000-000000000f02'; -- lote de y
    l3 uuid := '00000000-0000-0000-0000-000000000f03'; -- lote de x, usado por la cita c3
    g1 uuid := '00000000-0000-0000-0000-000000000a01'; -- pago de x
    g2 uuid := '00000000-0000-0000-0000-000000000a02'; -- pago de y
    g3 uuid := '00000000-0000-0000-0000-000000000a03'; -- pago de w (se acredita)
    c3 uuid := '00000000-0000-0000-0000-0000000000e3'; -- cita de x pagada con el lote l3
    w  uuid := '00000000-0000-0000-0000-0000000000d2'; -- paciente propio de este bloque
    lote_usado uuid;
  begin
    insert into auth.users (id, email) values (w, 'w@prueba.test');
    -- Datos de prueba (como administrador de la base de datos)
    insert into public.lotes_sesiones (id, paciente_id, total, usadas, vence_en, origen) values
      (l1, x, 2, 0, now() + interval '6 months', 'pago_individual'),
      (l2, y, 1, 0, now() + interval '6 months', 'pago_individual'),
      (l3, x, 1, 1, now() + interval '6 months', 'plan');
    insert into public.pagos (id, paciente_id, producto, sesiones, moneda, monto_original, descuento_pct, monto_total, metodo) values
      (g1, x, 'sesion', 1, 'COP', 100000, 0, 100000, 'transferencia'),
      (g2, y, 'sesion', 1, 'COP', 100000, 0, 100000, 'transferencia'),
      (g3, w, 'sesion', 1, 'COP', 100000, 0, 100000, 'transferencia');
    insert into public.citas (id, profesional_id, paciente_id, inicio, fin, lote_id)
      values (c3, p1, x, now() + interval '3 days', now() + interval '3 days 50 minutes', l3);
    insert into public.profesionales_cal (profesional_id, event_type_id) values (p1, 123);
    insert into storage.objects (bucket_id, name) values
      ('comprobantes', x::text || '/x.pdf'), ('comprobantes', y::text || '/y.pdf');

    -- La acreditación es segura de repetir y los lotes caducados no se usan (como servidor)
    perform public.acreditar_pago(g3, null);
    perform public.acreditar_pago(g3, null);
    select count(*) into n from public.lotes_sesiones where referencia = g3::text;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'acreditar_pago dos veces crea un solo lote (' || n || E')\n';
    select count(*) into n from public.pagos where id = g3 and estado = 'pagado' and lote_id is not null;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'acreditar_pago deja el pago como pagado y enlazado al lote\n';
    select count(*) into n from public.avisos where usuario_id = w and tipo = 'pago_confirmado';
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'acreditar_pago avisa al paciente una sola vez (' || n || E')\n';
    insert into public.lotes_sesiones (paciente_id, total, vence_en, origen) values (w, 1, now() - interval '1 day', 'cortesia');
    lote_usado := public.consumir_sesion(w);
    r := r || case when lote_usado is not null then 'OK    ' else 'FALLA ' end || E'consumir_sesion toma una sesión del lote vigente\n';
    r := r || case when public.consumir_sesion(w) is null then 'OK    ' else 'FALLA ' end || E'consumir_sesion NO usa lotes caducados ni agotados\n';
    perform public.devolver_sesion(lote_usado, w);
    select count(*) into n from public.lotes_sesiones where id = lote_usado and usadas = 0;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'devolver_sesion devuelve la sesión al lote\n';

    -- Paciente X: solo lo suyo y sin poder tocar saldo, pagos ni reservas
    perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.lotes_sesiones;
    r := r || case when n = 2 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo sus lotes de sesiones (' || n || E')\n';
    select count(*) into n from public.pagos;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo sus pagos (' || n || E')\n';
    ok := false;
    begin insert into public.lotes_sesiones (paciente_id, total, origen) values (x, 5, 'cortesia'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede regalarse sesiones\n';
    ok := false;
    begin update public.lotes_sesiones set usadas = 0, total = 99 where id = l1; exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede cambiar sus lotes\n';
    ok := false;
    begin insert into public.pagos (paciente_id, producto, sesiones, moneda, monto_original, monto_total, metodo, estado)
      values (x, 'plan8', 8, 'COP', 800000, 1, 'stripe', 'pagado'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede crear pagos\n';
    ok := false;
    begin update public.pagos set estado = 'pagado' where id = g1; exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede marcar su pago como pagado\n';
    ok := false;
    begin perform public.acreditar_pago(g1, null); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede ejecutar acreditar_pago\n';
    ok := false;
    begin perform public.consumir_sesion(x); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede ejecutar consumir_sesion\n';
    ok := false;
    begin perform public.devolver_sesion(l1, x); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede ejecutar devolver_sesion\n';
    ok := false;
    begin update public.citas set reprogramaciones = 0 where id = c1; exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede cambiar el contador de reprogramaciones\n';
    ok := false;
    begin update public.citas set lote_id = l1, cal_uid = 'x' where id = c1; exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede cambiar el lote ni la reserva de una cita\n';
    select count(*) into n from public.profesionales_cal;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el paciente NO ve los tipos de cita de Cal.com\n';
    select count(*) into n from public.datos_bancarios where pais in ('CO', 'AU');
    r := r || case when n = 2 then 'OK    ' else 'FALLA ' end || 'el paciente ve los datos bancarios (' || n || E')\n';
    update public.datos_bancarios set texto = 'cuenta falsa' where pais = 'CO';
    get diagnostics n = row_count;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el paciente NO puede cambiar los datos bancarios\n';
    select count(*) into n from storage.objects where bucket_id = 'comprobantes';
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo sus comprobantes (' || n || E')\n';
    ok := false;
    begin insert into storage.objects (bucket_id, name) values ('comprobantes', y::text || '/falso.pdf'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede subir comprobantes a la carpeta de otro\n';
    ok := true;
    begin insert into storage.objects (bucket_id, name) values ('comprobantes', x::text || '/nuevo.pdf'); exception when others then ok := false; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente SÍ puede subir comprobantes a su propia carpeta\n';

    -- Paciente Y: no ve nada de X
    perform set_config('request.jwt.claims', json_build_object('sub', y::text, 'role', 'authenticated')::text, true);
    select count(*) into n from public.lotes_sesiones where paciente_id = x;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro paciente NO ve los lotes ajenos\n';
    select count(*) into n from public.pagos where paciente_id = x;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro paciente NO ve los pagos ajenos\n';
    select count(*) into n from storage.objects where bucket_id = 'comprobantes' and name like x::text || '/%';
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro paciente NO ve los comprobantes ajenos\n';
    reset role;

    -- Profesional P1: no ve saldos, pagos, comprobantes, datos bancarios ni tipos de cita
    perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.lotes_sesiones;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve lotes de sesiones\n';
    select count(*) into n from public.pagos;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve pagos\n';
    select count(*) into n from storage.objects where bucket_id = 'comprobantes';
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve comprobantes\n';
    select count(*) into n from public.datos_bancarios;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve los datos bancarios\n';
    select count(*) into n from public.profesionales_cal;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve los tipos de cita de Cal.com\n';
    -- Si el profesional cancela una cita pagada con saldo, la sesión vuelve al paciente
    update public.citas set estado = 'cancelada' where id = c3;
    reset role;
    select count(*) into n from public.lotes_sesiones where id = l3 and usadas = 0;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'si el profesional cancela una cita pagada, la sesión vuelve al paciente\n';
    select count(*) into n from public.citas where id = c3 and cancelacion_tipo = 'saldo' and cancelada_en is not null;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'la cancelación del profesional queda registrada como saldo\n';

    -- Superadministrador A: ve todo y edita los datos bancarios y los tipos de cita
    perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.pagos where id in (g1, g2, g3);
    r := r || case when n = 3 then 'OK    ' else 'FALLA ' end || 'el superadministrador ve todos los pagos (' || n || E')\n';
    select count(*) into n from storage.objects where bucket_id = 'comprobantes';
    r := r || case when n >= 3 then 'OK    ' else 'FALLA ' end || 'el superadministrador ve todos los comprobantes (' || n || E')\n';
    select count(*) into n from public.profesionales_cal where profesional_id = p1;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el superadministrador ve los tipos de cita de Cal.com\n';
    update public.datos_bancarios set texto = 'prueba' where pais = 'CO';
    get diagnostics n = row_count;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el superadministrador SÍ puede cambiar los datos bancarios\n';
    reset role;
  end;

  -- ===== Escucha breve: tokens, solicitudes y chat (migración 20261220) =====
  declare
    v  uuid := '00000000-0000-0000-0000-0000000000d3'; -- paciente propio de este bloque
    s1 uuid := '00000000-0000-0000-0000-000000000b01'; -- escucha de x con p1 (en curso)
    s2 uuid := '00000000-0000-0000-0000-000000000b02'; -- escucha de y con p2 (en curso)
    origen text;
  begin
    insert into auth.users (id, email) values (v, 'v@prueba.test');
    insert into public.escuchas (id, paciente_id, profesional_id, modalidad, estado, inicio_en, fin_en) values
      (s1, x, p1, 'chat', 'en_curso', now(), now() + interval '10 minutes'),
      (s2, y, p2, 'chat', 'en_curso', now(), now() + interval '10 minutes');
    insert into public.tokens_comprados (paciente_id) values (x), (y);

    -- Consumo de tokens (como servidor): primero el gratuito de la semana, luego los comprados, nunca de más
    origen := public.consumir_token_escucha(v, date '2026-01-05', null);
    r := r || case when origen = 'gratis' then 'OK    ' else 'FALLA ' end || E'el primer token de la semana es el gratuito\n';
    origen := public.consumir_token_escucha(v, date '2026-01-05', null);
    r := r || case when origen is null then 'OK    ' else 'FALLA ' end || E'el token gratuito NO se puede usar dos veces en la misma semana\n';
    origen := public.consumir_token_escucha(v, date '2026-01-12', null);
    r := r || case when origen = 'gratis' then 'OK    ' else 'FALLA ' end || E'el token gratuito se renueva la semana siguiente\n';
    insert into public.tokens_comprados (paciente_id) values (v);
    origen := public.consumir_token_escucha(v, date '2026-01-12', null);
    r := r || case when origen = 'comprado' then 'OK    ' else 'FALLA ' end || E'con el gratuito usado se descuenta un token comprado\n';
    origen := public.consumir_token_escucha(v, date '2026-01-12', null);
    r := r || case when origen is null then 'OK    ' else 'FALLA ' end || E'sin tokens no se descuenta nada\n';

    -- Paciente X
    perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.tokens_comprados;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo sus tokens comprados (' || n || E')\n';
    ok := false;
    begin insert into public.tokens_comprados (paciente_id) values (x); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede regalarse tokens\n';
    ok := false;
    begin insert into public.tokens_gratis_usados (paciente_id, semana) values (x, date '2030-01-07'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede tocar el registro del token gratuito\n';
    ok := false;
    begin perform public.consumir_token_escucha(x, date '2030-01-07', null); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede ejecutar consumir_token_escucha\n';
    ok := false;
    begin insert into public.escuchas (paciente_id, profesional_id, modalidad) values (x, p1, 'chat'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede crear solicitudes por su cuenta\n';
    ok := false;
    begin update public.escuchas set estado = 'finalizada' where id = s1; exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede cambiar el estado de una escucha\n';
    select count(*) into n from public.escuchas;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo sus escuchas (' || n || E')\n';
    select count(*) into n from public.mis_profesionales_escucha() where id = p1;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente ve la disponibilidad de su profesional\n';
    select count(*) into n from public.mis_profesionales_escucha() where id = p2;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el paciente NO ve profesionales que no son suyos\n';
    select count(*) into n from public.perfiles_profesionales where id = p1;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el paciente NO lee la disponibilidad directamente del perfil\n';
    insert into public.mensajes_escucha (escucha_id, autor_id, texto) values (s1, x, 'hola');
    get diagnostics n = row_count;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente escribe en su chat en curso\n';
    ok := false;
    begin insert into public.mensajes_escucha (escucha_id, autor_id, texto) values (s1, y, 'suplantado'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'nadie puede escribir haciéndose pasar por otra persona\n';
    ok := false;
    begin insert into public.mensajes_escucha (escucha_id, autor_id, texto) values (s2, x, 'intruso'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede escribir en el chat de otra persona\n';
    ok := false;
    begin insert into public.mensajes_escucha (escucha_id, autor_id, texto) values (s1, x, repeat('a', 1001)); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un mensaje de más de 1000 caracteres es rechazado\n';
    reset role;

    -- Profesional P1: lee y escribe en el chat de su paciente; marca su disponibilidad
    perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.mensajes_escucha (escucha_id, autor_id, texto) values (s1, p1, 'te escucho');
    get diagnostics n = row_count;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional escribe en el chat de su paciente\n';
    select count(*) into n from public.mensajes_escucha where escucha_id = s1;
    r := r || case when n = 2 then 'OK    ' else 'FALLA ' end || 'el profesional lee los mensajes de su chat (' || n || E')\n';
    select count(*) into n from public.mensajes_escucha where escucha_id = s2;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO lee chats de otros\n';
    select count(*) into n from public.tokens_comprados;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve los tokens de los pacientes\n';
    update public.perfiles_profesionales set escucha_hasta = now() + interval '2 hours' where id = p1;
    get diagnostics n = row_count;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional marca su disponibilidad\n';
    select count(*) into n from public.mis_profesionales_escucha();
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'quien no es paciente no obtiene lista de profesionales\n';
    reset role;

    -- Otro paciente (Y) no ve nada del chat de X; el superadministrador tampoco lo lee
    perform set_config('request.jwt.claims', json_build_object('sub', y::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.mensajes_escucha where escucha_id = s1;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro paciente NO lee el chat ajeno\n';
    select count(*) into n from public.escuchas where id = s1;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro paciente NO ve las escuchas ajenas\n';
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.mensajes_escucha where escucha_id in (s1, s2);
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el superadministrador NO lee los chats de escucha\n';
    reset role;

    -- Al pasar los 10 minutos ya no se puede escribir
    update public.escuchas set fin_en = now() - interval '1 minute' where id = s1;
    perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    ok := false;
    begin insert into public.mensajes_escucha (escucha_id, autor_id, texto) values (s1, x, 'tarde'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'pasados los 10 minutos ya no se puede escribir\n';
    reset role;
  end;

  -- ===== Materiales, actividades y cuestionarios (migración 20261221) =====
  declare
    m1 uuid := '00000000-0000-0000-0000-000000000c01'; -- cuestionario de p1 para x
    m2 uuid := '00000000-0000-0000-0000-000000000c02'; -- material de p2 para y
    hecho boolean;
    u  uuid := '00000000-0000-0000-0000-0000000000d4'; -- paciente que no está asignado a P1
  begin
    insert into auth.users (id, email) values (u, 'u@prueba.test');
    insert into public.materiales_paciente (id, profesional_id, paciente_id, tipo, titulo, archivo, preguntas) values
      (m2, p2, y, 'material', 'De P2', p2::text || '/b.pdf', '[]');

    -- Profesional P1 asigna a su paciente y no a pacientes ajenos
    perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    ok := true;
    begin
      insert into public.materiales_paciente (profesional_id, paciente_id, tipo, titulo, preguntas)
      values (p1, x, 'cuestionario', 'Ánimo', '[{"texto":"¿Cómo dormiste?","tipo":"escala"},{"texto":"Cuenta algo","tipo":"texto"}]');
    exception when others then ok := false; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional asigna un cuestionario a su paciente\n';
    ok := false;
    begin insert into public.materiales_paciente (profesional_id, paciente_id, tipo, titulo) values (p1, u, 'material', 'intruso'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO asigna a pacientes que no son suyos\n';
    ok := false;
    begin insert into public.materiales_paciente (profesional_id, paciente_id, tipo, titulo) values (p2, x, 'material', 'suplantado'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO asigna en nombre de otro\n';
    ok := false;
    begin insert into public.materiales_paciente (profesional_id, paciente_id, tipo, titulo, archivo) values (p1, x, 'material', 'ajeno', p2::text || '/b.pdf'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'no se puede adjuntar el PDF de otro profesional\n';
    ok := false;
    begin insert into public.materiales_paciente (profesional_id, paciente_id, tipo, titulo, enlace) values (p1, x, 'material', 'malo', 'javascript:alert(1)'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un enlace que no es https es rechazado\n';
    select count(*) into n from public.materiales_paciente where id = m2;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve materiales de otro profesional\n';
    reset role;
    select id into m1 from public.materiales_paciente where profesional_id = p1 and paciente_id = x limit 1;

    -- Paciente X
    perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.materiales_paciente;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el paciente ve solo sus materiales (' || n || E')\n';
    ok := false;
    begin insert into public.materiales_paciente (profesional_id, paciente_id, tipo, titulo) values (x, x, 'material', 'propio'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede asignar materiales\n';
    ok := false;
    begin update public.materiales_paciente set estado = 'completada' where id = m1; exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO cambia el estado por su cuenta\n';
    ok := false;
    begin insert into public.respuestas_material (material_id, respuestas) values (m1, '[]'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO escribe respuestas directamente\n';
    hecho := public.completar_material(m2, '[]');
    r := r || case when not hecho then 'OK    ' else 'FALLA ' end || E'el paciente NO completa materiales ajenos\n';
    hecho := public.completar_material(m1, '[3]');
    r := r || case when not hecho then 'OK    ' else 'FALLA ' end || E'un cuestionario incompleto es rechazado\n';
    hecho := public.completar_material(m1, '[9, "algo"]');
    r := r || case when not hecho then 'OK    ' else 'FALLA ' end || E'un valor fuera de la escala es rechazado\n';
    hecho := public.completar_material(m1, '[3, "dormí bien"]');
    r := r || case when hecho then 'OK    ' else 'FALLA ' end || E'el paciente completa su cuestionario\n';
    hecho := public.completar_material(m1, '[1, "otra vez"]');
    r := r || case when not hecho then 'OK    ' else 'FALLA ' end || E'no se puede responder dos veces\n';
    select count(*) into n from public.respuestas_material;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el paciente ve sus propias respuestas\n';
    reset role;

    -- Profesional P1 ve las respuestas y ya no puede retirar lo completado
    perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.respuestas_material where material_id = m1;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional ve las respuestas de su paciente\n';
    delete from public.materiales_paciente where id = m1;
    get diagnostics n = row_count;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'no se puede retirar lo que ya se completó\n';
    reset role;

    -- Nadie más ve las respuestas: otro profesional, otro paciente y el superadministrador
    perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.respuestas_material where material_id = m1;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro profesional NO ve las respuestas\n';
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', y::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.respuestas_material where material_id = m1;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro paciente NO ve las respuestas\n';
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.materiales_paciente;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el superadministrador NO lee materiales ni cuestionarios\n';
    reset role;
  end;

  -- ===== Panel del superadministrador (migración 20261222) =====
  declare
    u   uuid := '00000000-0000-0000-0000-0000000000d5'; -- paciente propio de este bloque
    sin1 uuid := '00000000-0000-0000-0000-000000000d01';
    pago uuid;
  begin
    insert into auth.users (id, email) values (u, 'admin-pagos@prueba.test');
    insert into public.pagos_sin_identificar (id, origen, monto, moneda, correo) values (sin1, 'stripe', 100000, 'COP', 'alguien@prueba.test');

    pago := public.vincular_pago(sin1, p1, 'sesion', a);
    r := r || case when pago is null then 'OK    ' else 'FALLA ' end || E'no se puede vincular un pago a quien no es paciente\n';
    pago := public.vincular_pago(sin1, u, 'sesion', a);
    select count(*) into n from public.lotes_sesiones where paciente_id = u;
    r := r || case when pago is not null and n = 1 then 'OK    ' else 'FALLA ' end || E'vincular un pago acredita la sesión al paciente\n';
    pago := public.vincular_pago(sin1, u, 'sesion', a);
    select count(*) into n from public.lotes_sesiones where paciente_id = u;
    r := r || case when pago is null and n = 1 then 'OK    ' else 'FALLA ' end || E'un pago no se puede vincular dos veces\n';

    ok := true;
    begin update public.datos_bancarios set texto = texto where pais = 'US'; exception when others then ok := false; end;
    r := r || case when ok and exists (select 1 from public.datos_bancarios where pais = 'US') then 'OK    ' else 'FALLA ' end || E'existe la cuenta para transferencias en dólares\n';

    -- Superadministrador
    perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.pagos_sin_identificar where id = sin1;
    r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el superadministrador ve los pagos sin identificar\n';
    ok := false;
    begin perform public.vincular_pago(sin1, u, 'sesion', a); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'vincular pagos solo se puede desde el servidor\n';
    reset role;

    -- Profesional y paciente no los ven ni los escriben
    perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.pagos_sin_identificar;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve los pagos sin identificar\n';
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', u::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.pagos_sin_identificar;
    r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el paciente NO ve los pagos sin identificar\n';
    ok := false;
    begin insert into public.pagos_sin_identificar (origen, monto, moneda) values ('manual', 1, 'COP'); exception when others then ok := true; end;
    r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente NO puede anotar pagos\n';
    reset role;
  end;

  -- ===== Pagos a profesionales (migración 20261223) =====
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := true;
  begin insert into public.ajustes_profesional (profesional_id, periodo, monto, moneda, motivo) values (p1, date '2026-12-01', 50, 'AUD', 'Taller de grupo'); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador agrega un adicional\n';
  ok := false;
  begin insert into public.ajustes_profesional (profesional_id, periodo, monto, moneda, motivo) values (p1, date '2026-12-01', 50, 'AUD', ' '); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un adicional sin motivo es rechazado\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ajustes_profesional;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve ni toca los adicionales\n';
  ok := false;
  begin insert into public.ajustes_profesional (profesional_id, periodo, monto, moneda, motivo) values (p1, date '2026-12-01', 999, 'AUD', 'autopago'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede agregarse un pago\n';
  reset role;

  -- ===== Datos bancarios y pago mensual (migración 20261224) =====
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := true;
  begin insert into public.datos_pago_profesional (profesional_id, pais, titular, banco, numero) values (p1, 'CO', 'Titular Prueba', 'Banco', '123456'); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional guarda sus datos bancarios\n';
  ok := false;
  begin insert into public.datos_pago_profesional (profesional_id, pais, titular, banco, numero) values (p2, 'CO', 'Intruso', 'Banco', '999999'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO escribe la cuenta de otro\n';
  ok := false;
  begin insert into public.liquidaciones (profesional_id, periodo, total) values (p1, date '2026-11-01', '1 AUD'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede marcarse como pagado\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.datos_pago_profesional where profesional_id = p1;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro profesional NO ve la cuenta bancaria\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.datos_pago_profesional;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'un paciente NO ve cuentas de profesionales\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.datos_pago_profesional where profesional_id = p1;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el superadministrador ve la cuenta para pagar\n';
  update public.datos_pago_profesional set numero = '000000' where profesional_id = p1;
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el superadministrador NO cambia la cuenta del profesional\n';
  insert into public.liquidaciones (profesional_id, periodo, total) values (p1, date '2026-12-01', '50 AUD');
  ok := false;
  begin insert into public.liquidaciones (profesional_id, periodo, total) values (p1, date '2026-12-01', '50 AUD'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un mes no se puede pagar dos veces\n';
  ok := false;
  begin insert into public.ajustes_profesional (profesional_id, periodo, monto, moneda, motivo) values (p1, date '2026-12-01', 10, 'AUD', 'tarde'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'con el mes pagado no se agregan adicionales\n';
  reset role;

  -- ===== Cuentas desde las que se paga (migración 20261225) =====
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := true;
  begin insert into public.cuentas_origen (nombre, banco_url, moneda) values ('Prueba', 'https://banco.example.com/entrar', 'COP'); exception when others then ok := false; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el superadministrador guarda una cuenta de pago\n';
  ok := false;
  begin insert into public.cuentas_origen (nombre, banco_url, moneda) values ('Mala', 'javascript:alert(1)', 'COP'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'una dirección que no es https es rechazada\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.cuentas_origen;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional NO ve las cuentas de pago\n';
  ok := false;
  begin insert into public.cuentas_origen (nombre, banco_url, moneda) values ('Falsa', 'https://falso.example.com', 'COP'); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede agregar cuentas de pago\n';
  reset role;

  -- ===== Incorporación de profesionales (migración 20261227) =====
  insert into public.incorporacion_profesional (profesional_id, estado) values (p1, 'en_construccion');
  insert into public.invitaciones_profesional (profesional_id, token_hash, vence_en)
    values (p1, repeat('a', 64), now() + interval '7 days');
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.incorporacion_profesional;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || 'el profesional ve solo su incorporación (' || n || E')\n';
  update public.incorporacion_profesional set formacion = 'Psicólogo, Universidad de prueba' where profesional_id = p1;
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional edita sus datos personales\n';
  ok := false;
  begin update public.incorporacion_profesional set estado = 'aprobado' where profesional_id = p1; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede aprobarse a sí mismo\n';
  ok := false;
  begin update public.incorporacion_profesional set condiciones_version = 'x', condiciones_aceptadas_en = now() where profesional_id = p1; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede falsear la aceptación de condiciones\n';
  ok := false;
  begin insert into public.incorporacion_profesional (profesional_id) values (p2); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede crear procesos de incorporación\n';
  ok := false;
  begin perform count(*) from public.invitaciones_profesional; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede leer los enlaces de invitación\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.incorporacion_profesional;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro profesional NO ve datos privados ajenos\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.incorporacion_profesional;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'un paciente NO ve datos privados de profesionales\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.incorporacion_profesional where profesional_id = p1;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el superadministrador ve la incorporación para revisarla\n';
  ok := false;
  begin perform count(*) from public.invitaciones_profesional; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'ni el superadministrador lee los enlaces desde la web (solo el servidor)\n';
  reset role;

  -- ===== Servicios propuestos (migración 20261230) =====
  insert into public.perfiles_profesionales (id) values (p1) on conflict (id) do nothing;
  update public.perfiles_profesionales set moneda = 'COP', servicios = '[]'::jsonb where id = p1;
  insert into public.servicios_propuestos (id, profesional_id, nombre, duracion, precio, moneda)
    values ('00000000-0000-0000-0000-0000000000f9', p1, 'Terapia de pareja', 60, 150000, 'COP');
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.servicios_propuestos (profesional_id, nombre, duracion, precio, moneda) values (p1, 'Taller breve', 30, 50000, 'COP');
  r := r || 'OK    ' || E'el profesional propone un servicio adicional\n';
  ok := false;
  begin insert into public.servicios_propuestos (profesional_id, nombre, duracion, precio, moneda, estado) values (p1, 'Truco', 30, 1, 'COP', 'aprobado'); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede crear una propuesta ya aprobada\n';
  ok := false;
  begin update public.servicios_propuestos set estado = 'aprobado' where profesional_id = p1; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede aprobar su propio servicio\n';
  ok := false;
  begin perform public.resolver_servicio_propuesto('00000000-0000-0000-0000-0000000000f9', true); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede usar la función de aprobar\n';
  ok := false;
  begin insert into public.servicios_propuestos (profesional_id, nombre, duracion, precio, moneda) values (p2, 'A nombre de otro', 30, 1, 'COP'); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional NO puede proponer a nombre de otro\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.servicios_propuestos;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro profesional NO ve propuestas ajenas\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.resolver_servicio_propuesto('00000000-0000-0000-0000-0000000000f9', true, null, 'Terapia de pareja (ajustada)', 45, 120000, 'COP');
  reset role;
  select jsonb_array_length(servicios) into n from public.perfiles_profesionales where id = p1;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'al aceptar, el servicio aparece en los servicios del profesional\n';
  ok := exists (select 1 from public.perfiles_profesionales where id = p1 and servicios -> 0 ->> 'nombre' = 'Terapia de pareja (ajustada)' and (servicios -> 0 ->> 'duracion')::int = 45 and (servicios -> 0 ->> 'precio')::numeric = 120000);
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el servicio entra con los cambios que hizo el superadministrador\n';
  ok := exists (select 1 from public.servicios_propuestos where id = '00000000-0000-0000-0000-0000000000f9' and ajustado);
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'la propuesta queda marcada como ajustada\n';
  ok := false;
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.resolver_servicio_propuesto('00000000-0000-0000-0000-0000000000f9', true); exception when others then ok := true; end;
  reset role;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'una propuesta ya resuelta no se puede aprobar dos veces\n';

  -- ===== Servicios pagados (migración 20261231) =====
  insert into public.lotes_sesiones (id, paciente_id, total, origen, servicio_nombre, servicio_duracion, profesional_id)
    values ('00000000-0000-0000-0000-0000000000f7', x, 1, 'servicio', 'Taller breve', 30, p1);
  perform public.consumir_sesion(x);
  select usadas into n from public.lotes_sesiones where id = '00000000-0000-0000-0000-0000000000f7';
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'la sesión individual NO consume un crédito de servicio\n';
  ok := public.consumir_servicio(y, '00000000-0000-0000-0000-0000000000f7') is null;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'otro paciente NO puede usar el crédito de servicio ajeno\n';
  ok := public.consumir_servicio(x, '00000000-0000-0000-0000-0000000000f7') is not null;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el paciente usa su crédito de servicio\n';
  ok := public.consumir_servicio(x, '00000000-0000-0000-0000-0000000000f7') is null;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el crédito de servicio no se puede usar dos veces\n';
  perform public.devolver_sesion('00000000-0000-0000-0000-0000000000f7', x);
  select usadas into n from public.lotes_sesiones where id = '00000000-0000-0000-0000-0000000000f7';
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'al cancelar, el crédito de servicio vuelve\n';
  insert into public.pagos (id, paciente_id, producto, sesiones, moneda, monto_original, monto_total, metodo, estado, servicio_profesional_id, servicio_nombre, servicio_duracion)
    values ('00000000-0000-0000-0000-0000000000f8', y, 'servicio', 1, 'COP', 60000, 60000, 'transferencia', 'verificando', p1, 'Terapia de pareja', 60);
  perform public.acreditar_pago('00000000-0000-0000-0000-0000000000f8', null);
  select count(*) into n from public.lotes_sesiones
    where paciente_id = y and servicio_nombre = 'Terapia de pareja' and servicio_duracion = 60 and profesional_id = p1 and total = 1;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'al acreditar un pago de servicio se crea un crédito atado al servicio\n';

  -- ===== Cita con pago previo (migración 20261232) =====
  insert into public.citas (id, profesional_id, paciente_id, inicio, fin, estado, pago_estado, servicio_nombre)
    values ('00000000-0000-0000-0000-0000000000fa', p1, x, now() + interval '3 days', now() + interval '3 days 50 minutes', 'programada', 'pendiente', 'Taller breve');
  insert into public.citas (id, profesional_id, paciente_id, inicio, fin, estado, pago_estado)
    values ('00000000-0000-0000-0000-0000000000fb', p1, x, now() + interval '4 days', now() + interval '4 days 50 minutes', 'programada', 'pendiente');
  perform public.aplicar_creditos_pendientes(x);
  select count(*) into n from public.citas where id = '00000000-0000-0000-0000-0000000000fa' and pago_estado = 'pagado' and lote_id = '00000000-0000-0000-0000-0000000000f7';
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'la cita de un servicio se paga con el crédito de ESE servicio\n';
  select count(*) into n from public.citas where id = '00000000-0000-0000-0000-0000000000fb' and pago_estado = 'pagado';
  r := r || case when n = 0 or exists (select 1 from public.lotes_sesiones where paciente_id = x and servicio_nombre is null and usadas < total and (vence_en is null or vence_en > now())) then 'OK    ' else 'FALLA ' end || E'la sesión individual solo se paga con saldo de sesiones (no con créditos de servicio)\n';
  ok := not has_function_privilege('authenticated', 'public.aplicar_creditos_pendientes(uuid)', 'execute');
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un usuario no puede aplicar créditos a citas por su cuenta\n';

  -- ===== Una sesión agendada descuenta 1 del plan o de la sesión individual (20261232) =====
  delete from public.citas where paciente_id = x and pago_estado = 'pendiente' and lote_id is null;
  update public.lotes_sesiones set usadas = total where paciente_id = x;
  insert into public.lotes_sesiones (id, paciente_id, total, origen, referencia)
    values ('00000000-0000-0000-0000-0000000000e4', x, 4, 'plan', 'plan 4'),
           ('00000000-0000-0000-0000-0000000000e8', x, 8, 'plan', 'plan 8'),
           ('00000000-0000-0000-0000-0000000000e1', x, 1, 'pago_individual', 'sesion');
  insert into public.citas (id, profesional_id, paciente_id, inicio, fin, estado, pago_estado)
    values ('00000000-0000-0000-0000-0000000000fc', p1, x, now() + interval '5 days', now() + interval '5 days 50 minutes', 'programada', 'pendiente');
  perform public.aplicar_creditos_pendientes(x);
  select count(*) into n from public.lotes_sesiones where id in ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000e8', '00000000-0000-0000-0000-0000000000e1') and usadas = 1;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'agendar UNA sesión descuenta exactamente 1 (de un plan de 4, de 8 o individual), no más\n';
  select count(*) into n from public.citas where id = '00000000-0000-0000-0000-0000000000fc' and pago_estado = 'pagado' and lote_id is not null;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'la cita queda pagada y atada al lote del que se descontó\n';
  select count(*) into n from public.lotes_sesiones where id in ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000e8', '00000000-0000-0000-0000-0000000000e1') and usadas > 1;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'ningún lote descuenta de más\n';

  -- ===== Mi diario emocional (migración 20261233) =====
  reset role;
  insert into public.asignaciones (profesional_id, paciente_id, alta_en) values (p1, x, null), (p2, y, null)
    on conflict (profesional_id, paciente_id) do update set alta_en = null;
  insert into public.diario_entradas (id, paciente_id, emociones, intensidad, situacion, pensamiento, texto) values
    ('00000000-0000-0000-0000-0000000000d1', x, '{tristeza,cansancio}', 6, 'Situación de X', 'Pensamiento de X', 'Texto de X'),
    ('00000000-0000-0000-0000-0000000000d2', y, '{calma}', 3, 'Situación de Y', 'Pensamiento de Y', 'Texto de Y');

  -- Sin haber aceptado el texto de uso, no se puede escribir en el diario
  perform set_config('request.jwt.claims', json_build_object('sub', y::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false;
  begin insert into public.diario_entradas (paciente_id, emociones, intensidad) values (y, '{calma}', 2); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el diario exige haber aceptado el texto de uso antes de escribir\n';
  ok := false;
  begin insert into public.diario_consentimientos (paciente_id, version, es_menor) values (y, 'v1', true); exception when check_violation then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'un menor de edad no puede aceptar sin los datos de quien lo autoriza\n';
  insert into public.diario_consentimientos (paciente_id, version, es_menor, tutor_nombre, tutor_parentesco) values (y, 'v1', true, 'Madre de Y', 'madre');
  ok := false;
  begin insert into public.diario_consentimientos (paciente_id, version) values (x, 'v1'); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'nadie acepta el consentimiento a nombre de otra persona\n';
  reset role;

  -- Paciente X
  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.diario_consentimientos (paciente_id, version) values (x, 'v1');
  select count(*) into n from public.diario_consentimientos;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'cada persona ve solo su propio consentimiento (el de otro paciente no aparece)\n';
  insert into public.diario_entradas (paciente_id, emociones, intensidad, texto) values (x, '{alegria}', 8, 'Una entrada nueva');
  select count(*) into n from public.diario_entradas;
  r := r || case when n = 2 then 'OK    ' else 'FALLA ' end || E'el paciente ve solo sus entradas (no las de otro paciente)\n';
  ok := false;
  begin insert into public.diario_entradas (paciente_id, emociones, intensidad) values (x, '{no_existe}', 5); exception when check_violation then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'solo se aceptan emociones de la lista\n';
  ok := false;
  begin insert into public.diario_entradas (paciente_id, emociones, intensidad) values (x, '{calma}', 11); exception when check_violation then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'la intensidad solo va de 0 a 10\n';
  ok := false;
  begin insert into public.diario_entradas (paciente_id, emociones, intensidad) values (y, '{calma}', 5); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'no se puede escribir una entrada a nombre de otro paciente\n';
  update public.diario_entradas set texto = 'Texto editado' where id = '00000000-0000-0000-0000-0000000000d1';
  select count(*) into n from public.diario_entradas where id = '00000000-0000-0000-0000-0000000000d1' and editado_en is not null;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'al editar una entrada queda marcada como editada\n';
  update public.diario_entradas set texto = 'Hackeado' where id = '00000000-0000-0000-0000-0000000000d2';
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'no se puede editar la entrada de otro paciente\n';
  delete from public.diario_entradas where id = '00000000-0000-0000-0000-0000000000d2';
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'no se puede borrar la entrada de otro paciente\n';

  -- Compartir: solo con SUS profesionales y solo entradas propias
  ok := false;
  begin insert into public.diario_compartidas (entrada_id, profesional_id) values ('00000000-0000-0000-0000-0000000000d1', p2); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'no se puede compartir con un profesional que no es suyo\n';
  ok := false;
  begin insert into public.diario_compartidas (entrada_id, profesional_id) values ('00000000-0000-0000-0000-0000000000d2', p1); exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'no se puede compartir una entrada ajena\n';
  reset role;
  select count(*) into n from public.avisos where usuario_id = p1 and tipo = 'diario_compartido';
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'sin compartir, el profesional no recibe ningún aviso\n';

  -- Profesional 1: antes de que X comparta, no ve nada del diario
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.diario_entradas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional no ve entradas que no le compartieron\n';
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.diario_compartidas (entrada_id, profesional_id) values ('00000000-0000-0000-0000-0000000000d1', p1);
  reset role;
  select count(*) into n from public.avisos where usuario_id = p1 and tipo = 'diario_compartido' and not (datos ? 'texto') and not (datos ? 'situacion');
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'al compartir, el profesional recibe un aviso sin contenido del diario\n';

  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.diario_entradas;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional ve solo la entrada que le compartieron\n';
  select count(*) into n from public.diario_entradas where id = '00000000-0000-0000-0000-0000000000d1' and texto = 'Texto editado';
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional ve el contenido actual (con los cambios del paciente)\n';
  update public.diario_entradas set texto = 'El profesional escribe' where id = '00000000-0000-0000-0000-0000000000d1';
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional no puede editar entradas (solo lectura)\n';
  delete from public.diario_entradas where id = '00000000-0000-0000-0000-0000000000d1';
  get diagnostics n = row_count;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el profesional no puede borrar entradas\n';
  update public.diario_compartidas set visto_en = now();
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'el profesional puede marcar como vista la entrada compartida\n';
  ok := false;
  begin update public.diario_compartidas set compartida_en = now() - interval '5 years'; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional no puede cambiar nada más de la compartición\n';
  ok := false;
  begin insert into public.diario_compartidas (entrada_id, profesional_id) values ('00000000-0000-0000-0000-0000000000d1', p1); exception when others then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'el profesional no puede compartirse entradas a sí mismo\n';
  reset role;

  -- Otros: el otro profesional, el superadministrador y quien no ha iniciado sesión no ven nada
  perform set_config('request.jwt.claims', json_build_object('sub', p2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.diario_entradas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'otro profesional no ve nada del diario de este paciente\n';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.diario_entradas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el superadministrador NO ve el contenido del diario\n';
  select count(*) into n from public.diario_compartidas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'el superadministrador no ve quién comparte con quién\n';
  reset role;
  set local role anon;
  ok := false;
  begin perform count(*) from public.diario_entradas; exception when insufficient_privilege then ok := true; end;
  r := r || case when ok then 'OK    ' else 'FALLA ' end || E'sin sesión no se puede leer el diario\n';
  reset role;

  -- Alta o desvinculación: el profesional pierde el acceso y no reaparece al reasignar
  update public.asignaciones set alta_en = now() where profesional_id = p1 and paciente_id = x;
  select count(*) into n from public.diario_compartidas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'al dar de alta al paciente se quitan las comparticiones con ese profesional\n';
  update public.asignaciones set alta_en = null where profesional_id = p1 and paciente_id = x;
  perform set_config('request.jwt.claims', json_build_object('sub', p1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.diario_entradas;
  r := r || case when n = 0 then 'OK    ' else 'FALLA ' end || E'al reactivar al paciente, el profesional NO recupera el acceso por su cuenta\n';
  reset role;
  -- Compartir varias entradas seguidas genera un solo aviso (migración 20261234)
  perform set_config('request.jwt.claims', json_build_object('sub', x::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.diario_compartidas (entrada_id, profesional_id) select id, p1 from public.diario_entradas where paciente_id = x;
  reset role;
  select count(*) into n from public.avisos where usuario_id = p1 and tipo = 'diario_compartido' and leido_en is null;
  r := r || case when n = 1 then 'OK    ' else 'FALLA ' end || E'compartir varias entradas seguidas genera un solo aviso al profesional\n';
  delete from public.diario_entradas where paciente_id in (x, y);
  delete from public.diario_consentimientos where paciente_id in (x, y);

  -- ===== Informe =====
  fallas := (length(r) - length(replace(r, 'FALLA', ''))) / 5;
  -- El error deshace todo lo creado arriba; el informe va en el mensaje.
  raise exception E'\n===== INFORME DE PRUEBAS (se deshizo todo) =====\nFALLAS: %\n\n%', fallas, r;
end $$;
