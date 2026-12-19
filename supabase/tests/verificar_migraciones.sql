-- Verifica que las migraciones 20261213, 20261214 y 20261215 estén aplicadas.
-- Solo LEE: no cambia nada. Devuelve una fila; cada columna debe decir "true" (salvo donde se indica).
select
  -- 20261214: alta clínica
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'asignaciones' and column_name = 'alta_en'
  ) as a1_columna_alta_en,
  exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'asignaciones' and policyname = 'asignaciones_profesional_alta'
  ) as a2_politica_alta,
  has_column_privilege('authenticated', 'public.asignaciones', 'alta_en', 'update') as a3_puede_dar_alta,
  not has_column_privilege('authenticated', 'public.asignaciones', 'paciente_id', 'update') as a4_no_puede_mover_asignacion,
  exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'citas' and policyname = 'citas_profesional_crear'
      and with_check like '%alta_en%'
  ) as a5_citas_exigen_paciente_activo,
  -- 20261213: permisos del servidor (alta de pacientes por invitación)
  has_table_privilege('service_role', 'public.perfiles', 'update') as b1_servidor_edita_perfiles,
  has_table_privilege('service_role', 'public.asignaciones', 'insert') as b2_servidor_crea_asignaciones,
  -- 20261215: cuentas con contraseña provisional y desactivación
  (
    select count(*) = 2 from information_schema.columns
    where table_schema = 'public' and table_name = 'perfiles' and column_name in ('debe_cambiar_clave', 'activo')
  ) as c1_columnas_cuenta,
  exists (
    select 1 from pg_proc where proname = 'tiene_rol' and pronamespace = 'public'::regnamespace
      and prosrc like '%debe_cambiar_clave%'
  ) as c2_rol_exige_cuenta_activa,
  -- 20261216: panel del profesional v1 (perfil ampliado, pagos, Meet, avisos, fotos)
  (
    select count(*) = 8 from information_schema.columns
    where table_schema = 'public' and table_name = 'perfiles_profesionales'
      and column_name in ('foto_ruta', 'presentacion', 'servicios', 'zona_horaria', 'idiomas', 'moneda', 'horario', 'enlace_meet')
  ) as d1_perfil_ampliado,
  (
    select count(*) = 5 from information_schema.columns
    where table_schema = 'public' and table_name = 'citas'
      and column_name in ('enlace_meet', 'monto', 'pago_estado', 'pago_metodo', 'pagado_en')
  ) as d2_citas_con_pagos,
  to_regclass('public.avisos') is not null as d3_tabla_avisos,
  not has_column_privilege('authenticated', 'public.avisos', 'tipo', 'update')
    and has_column_privilege('authenticated', 'public.avisos', 'leido_en', 'update') as d4_avisos_solo_marcar_leido,
  not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'asignaciones' and policyname = 'asignaciones_profesional_desvincular'
  ) as d5_profesional_no_desvincula,
  exists (select 1 from storage.buckets where id = 'fotos-profesionales' and file_size_limit = 2097152) as d6_bucket_fotos,
  -- 20261217: Mi espacio del paciente, etapa 1
  (
    select count(*) = 4 from information_schema.columns
    where table_schema = 'public' and table_name = 'perfiles'
      and column_name in ('idioma', 'zona_horaria', 'consentimiento_en', 'consentimiento_version')
  ) as e1_perfil_paciente,
  (
    has_column_privilege('authenticated', 'public.perfiles', 'idioma', 'update')
    and not has_column_privilege('authenticated', 'public.perfiles', 'consentimiento_en', 'update')
  ) as e2_consentimiento_protegido,
  (
    to_regprocedure('public.aceptar_consentimiento(text)') is not null
    and to_regprocedure('public.mis_profesionales()') is not null
  ) as e3_funciones_paciente,
  -- 20261218: Mi espacio del paciente, etapa 2
  (
    to_regclass('public.lotes_sesiones') is not null
    and to_regclass('public.profesionales_cal') is not null
    and (select count(*) = 6 from information_schema.columns where table_schema = 'public' and table_name = 'citas'
         and column_name in ('cal_uid', 'reprogramaciones', 'lote_id', 'cancelada_en', 'cancelacion_tipo', 'reembolso_estado'))
  ) as f1_tablas_y_columnas,
  (
    not has_column_privilege('authenticated', 'public.citas', 'cal_uid', 'update')
    and not has_column_privilege('authenticated', 'public.citas', 'reprogramaciones', 'update')
    and not has_column_privilege('authenticated', 'public.citas', 'lote_id', 'insert')
    and has_column_privilege('authenticated', 'public.citas', 'estado', 'update')
  ) as f2_columnas_de_reserva_protegidas,
  (
    not has_table_privilege('authenticated', 'public.lotes_sesiones', 'insert')
    and not has_table_privilege('authenticated', 'public.lotes_sesiones', 'update')
    and not has_function_privilege('authenticated', 'public.consumir_sesion(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.devolver_sesion(uuid, uuid)', 'execute')
  ) as f3_saldo_solo_servidor,
  -- 20261219: Mi espacio del paciente, etapa 3 (pagos)
  (
    to_regclass('public.pagos') is not null
    and to_regclass('public.datos_bancarios') is not null
    and not has_table_privilege('authenticated', 'public.pagos', 'insert')
    and not has_table_privilege('authenticated', 'public.pagos', 'update')
    and not has_function_privilege('authenticated', 'public.acreditar_pago(uuid, uuid)', 'execute')
  ) as g1_pagos_solo_servidor,
  exists (select 1 from storage.buckets where id = 'comprobantes' and public = false and file_size_limit = 5242880) as g2_bucket_comprobantes_privado,
  (select count(*) = 2 from public.datos_bancarios where pais in ('CO', 'AU')) as g3_datos_bancarios,
  -- 20261220: Mi espacio del paciente, etapa 4 (escucha breve)
  (
    to_regclass('public.escuchas') is not null
    and to_regclass('public.mensajes_escucha') is not null
    and to_regclass('public.tokens_gratis_usados') is not null
    and to_regclass('public.tokens_comprados') is not null
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'perfiles_profesionales' and column_name = 'escucha_hasta')
  ) as h1_tablas_escucha,
  (
    not has_table_privilege('authenticated', 'public.escuchas', 'insert')
    and not has_table_privilege('authenticated', 'public.escuchas', 'update')
    and not has_table_privilege('authenticated', 'public.tokens_comprados', 'insert')
    and not has_function_privilege('authenticated', 'public.consumir_token_escucha(uuid, date, uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.mis_profesionales_escucha()', 'execute')
  ) as h2_escucha_solo_servidor,
  exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensajes_escucha'
  ) as h3_chat_en_tiempo_real,
  -- 20261221: Mi espacio del paciente, etapa 5 (materiales y tests)
  (
    to_regclass('public.materiales_paciente') is not null
    and to_regclass('public.respuestas_material') is not null
  ) as i1_tablas_materiales,
  (
    not has_table_privilege('authenticated', 'public.respuestas_material', 'insert')
    and not has_table_privilege('authenticated', 'public.materiales_paciente', 'update')
    and has_function_privilege('authenticated', 'public.completar_material(uuid, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.completar_material(uuid, jsonb)', 'execute')
  ) as i2_respuestas_protegidas,
  exists (select 1 from storage.buckets where id = 'materiales' and not public) as i3_pdf_privados,
  -- 20261222: panel del superadministrador
  (
    to_regclass('public.pagos_sin_identificar') is not null
    and not has_table_privilege('authenticated', 'public.pagos_sin_identificar', 'insert')
    and not has_function_privilege('authenticated', 'public.vincular_pago(uuid, uuid, text, uuid)', 'execute')
  ) as j1_pagos_sin_identificar,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'escuchas' and column_name = 'aceptada_en'
  ) as j2_escucha_aceptada,
  exists (select 1 from public.datos_bancarios where pais = 'US') as j3_transferencias_usd,
  -- 20261223: pagos a profesionales
  (
    to_regclass('public.ajustes_profesional') is not null
    and not has_table_privilege('anon', 'public.ajustes_profesional', 'select')
  ) as k1_pagos_a_profesionales,
  -- 20261224: datos bancarios del profesional y pago mensual
  (
    to_regclass('public.datos_pago_profesional') is not null
    and to_regclass('public.liquidaciones') is not null
    and not has_table_privilege('anon', 'public.datos_pago_profesional', 'select')
  ) as l1_datos_y_pago_mensual,
  -- 20261225: cuentas desde las que se paga
  (
    to_regclass('public.cuentas_origen') is not null
    and not has_table_privilege('anon', 'public.cuentas_origen', 'select')
  ) as m1_cuentas_de_pago,
  -- 20261227: incorporación de profesionales
  (
    to_regclass('public.incorporacion_profesional') is not null
    and to_regclass('public.invitaciones_profesional') is not null
    and not has_table_privilege('authenticated', 'public.invitaciones_profesional', 'select')
    and not has_column_privilege('authenticated', 'public.incorporacion_profesional', 'estado', 'update')
    and has_column_privilege('authenticated', 'public.incorporacion_profesional', 'formacion', 'update')
  ) as o1_incorporacion,
  -- 20261228: otros estudios del profesional
  (
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'incorporacion_profesional' and column_name = 'otros_estudios')
    and has_column_privilege('authenticated', 'public.incorporacion_profesional', 'otros_estudios', 'update')
  ) as o2_otros_estudios,
  -- 20261229: documento de formación (depósito privado)
  (
    exists (select 1 from storage.buckets where id = 'documentos-profesionales' and public = false)
    and exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'docs_pro_admin_ve')
    and has_column_privilege('authenticated', 'public.incorporacion_profesional', 'documento_ruta', 'update')
  ) as o3_documento_formacion,
  -- 20261230: servicios propuestos por el profesional
  (
    to_regclass('public.servicios_propuestos') is not null
    and to_regprocedure('public.resolver_servicio_propuesto(uuid, boolean, numeric, text, integer, numeric, text)') is not null
    and not has_column_privilege('authenticated', 'public.servicios_propuestos', 'estado', 'insert')
    and not has_table_privilege('authenticated', 'public.servicios_propuestos', 'update')
  ) as o4_servicios_propuestos,
  -- 20261231: servicios pagados (créditos atados al servicio)
  (
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'lotes_sesiones' and column_name = 'servicio_nombre')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pagos' and column_name = 'servicio_nombre')
    and to_regprocedure('public.consumir_servicio(uuid, uuid)') is not null
    and not has_function_privilege('authenticated', 'public.consumir_servicio(uuid, uuid)', 'execute')
    and pg_get_functiondef('public.consumir_sesion(uuid)'::regprocedure) like '%servicio_nombre is null%'
  ) as o5_servicios_pagados,
  -- 20261232: cita con pago previo
  (
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'citas' and column_name = 'servicio_nombre')
    and to_regprocedure('public.aplicar_creditos_pendientes(uuid)') is not null
    and not has_function_privilege('authenticated', 'public.aplicar_creditos_pendientes(uuid)', 'execute')
    and pg_get_functiondef('public.acreditar_pago(uuid, uuid)'::regprocedure) like '%aplicar_creditos_pendientes%'
  ) as o6_cita_pago_previo,
  -- 20261233: Mi diario emocional (sin lectura para el superadministrador)
  (
    to_regclass('public.diario_entradas') is not null
    and to_regclass('public.diario_compartidas') is not null
    and to_regclass('public.diario_consentimientos') is not null
    and (select relrowsecurity from pg_class where oid = 'public.diario_entradas'::regclass)
    and (select relrowsecurity from pg_class where oid = 'public.diario_compartidas'::regclass)
    and (select relrowsecurity from pg_class where oid = 'public.diario_consentimientos'::regclass)
    and not has_table_privilege('anon', 'public.diario_entradas', 'select')
    and not exists (select 1 from pg_policies where schemaname = 'public' and tablename like 'diario\_%' and (qual ilike '%superadministrador%' or with_check ilike '%superadministrador%'))
    and exists (select 1 from pg_trigger where tgname = 'diario_quitar_acceso_alta' and not tgisinternal)
    and exists (select 1 from pg_trigger where tgname = 'diario_avisar_compartida' and not tgisinternal)
  ) as o7_diario,
  -- 20261234: un solo aviso al compartir varias entradas
  (pg_get_functiondef('public.diario_avisar_compartida()'::regprocedure) like '%interval ''1 hour''%') as o8_diario_un_aviso,
  -- 20261235: correos de avisos
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'avisos' and column_name = 'correo_enviado_en') as o9_correo_avisos;
