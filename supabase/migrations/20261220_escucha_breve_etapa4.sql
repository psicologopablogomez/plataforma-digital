-- Mi espacio del paciente, etapa 4: escucha breve (tokens, solicitudes, chat y llamada).
-- Se puede correr las veces que haga falta. Requiere 20261219. No borra nada.

-- =====================================================================================
-- 1. Disponibilidad del profesional: "disponible hasta" (se apaga sola si se le olvida)
-- =====================================================================================
alter table public.perfiles_profesionales add column if not exists escucha_hasta timestamptz;

-- =====================================================================================
-- 2. Tokens. El gratuito (1 por semana, sin acumular) se marca al usarlo; los comprados
--    se crean cuando se confirma el pago. Solo el servidor escribe; cada paciente lee los suyos.
-- =====================================================================================
create table if not exists public.tokens_gratis_usados (
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  semana date not null, -- el lunes de esa semana (hora de Colombia)
  escucha_id uuid,
  usado_en timestamptz not null default now(),
  primary key (paciente_id, semana)
);
alter table public.tokens_gratis_usados enable row level security;

create table if not exists public.tokens_comprados (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  pago_id uuid unique references public.pagos (id) on delete set null,
  creado_en timestamptz not null default now(),
  usado_en timestamptz,
  escucha_id uuid
);
create index if not exists tokens_comprados_libres on public.tokens_comprados (paciente_id) where usado_en is null;
alter table public.tokens_comprados enable row level security;

drop policy if exists "tokens_gratis_mios" on public.tokens_gratis_usados;
create policy "tokens_gratis_mios" on public.tokens_gratis_usados
  for select to authenticated using (paciente_id = (select auth.uid()));
drop policy if exists "tokens_comprados_mios" on public.tokens_comprados;
create policy "tokens_comprados_mios" on public.tokens_comprados
  for select to authenticated using (paciente_id = (select auth.uid()));

revoke all on public.tokens_gratis_usados, public.tokens_comprados from anon, authenticated;
grant select on public.tokens_gratis_usados, public.tokens_comprados to authenticated;
grant select, insert, update, delete on public.tokens_gratis_usados, public.tokens_comprados to service_role;

-- =====================================================================================
-- 3. Pagos: ahora también se pueden comprar tokens (de uno en uno)
-- =====================================================================================
alter table public.pagos drop constraint if exists pagos_producto_check;
alter table public.pagos add constraint pagos_producto_check check (producto in ('sesion', 'plan4', 'plan8', 'token'));

-- Acredita un pago una sola vez. Sesiones y planes crean un lote (vigencia 6 meses); un token crea un token comprado.
create or replace function public.acreditar_pago(p_pago uuid, p_por uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pagos%rowtype;
  v_lote uuid;
begin
  select * into p from public.pagos where id = p_pago for update;
  if not found then
    return null;
  end if;
  if p.estado = 'pagado' then
    return p.lote_id;
  end if;

  if p.producto = 'token' then
    insert into public.tokens_comprados (paciente_id, pago_id) values (p.paciente_id, p.id) on conflict (pago_id) do nothing;
    insert into public.avisos (usuario_id, tipo, datos) values (p.paciente_id, 'token_confirmado', '{}'::jsonb);
  else
    insert into public.lotes_sesiones (paciente_id, total, vence_en, origen, referencia)
    values (
      p.paciente_id,
      p.sesiones,
      now() + interval '6 months',
      case when p.producto = 'sesion' then 'pago_individual' else 'plan' end,
      p.id::text
    )
    returning id into v_lote;
    insert into public.avisos (usuario_id, tipo, datos)
    values (p.paciente_id, 'pago_confirmado', jsonb_build_object('sesiones', p.sesiones::text));
  end if;

  update public.pagos
  set estado = 'pagado',
      pagado_en = now(),
      lote_id = v_lote,
      revisado_por = p_por,
      revisado_en = case when p_por is null then null else now() end
  where id = p_pago;
  return v_lote;
end;
$$;
revoke execute on function public.acreditar_pago(uuid, uuid) from public, anon, authenticated;
grant execute on function public.acreditar_pago(uuid, uuid) to service_role;

-- =====================================================================================
-- 4. Solicitudes de escucha breve (10 minutos, por chat o llamada)
-- =====================================================================================
create table if not exists public.escuchas (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  profesional_id uuid not null references public.perfiles (id) on delete cascade,
  modalidad text not null check (modalidad in ('chat', 'llamada')),
  estado text not null default 'solicitada'
    check (estado in ('solicitada', 'en_curso', 'finalizada', 'rechazada', 'cancelada', 'expirada')),
  token_origen text check (token_origen is null or token_origen in ('gratis', 'comprado')),
  enlace_meet text,
  creado_en timestamptz not null default now(),
  inicio_en timestamptz,
  fin_en timestamptz
);
-- Una persona solo puede tener una solicitud abierta a la vez.
create unique index if not exists escuchas_una_abierta on public.escuchas (paciente_id) where estado in ('solicitada', 'en_curso');
create index if not exists escuchas_profesional on public.escuchas (profesional_id, creado_en desc);
alter table public.escuchas enable row level security;

drop policy if exists "escuchas_participantes" on public.escuchas;
create policy "escuchas_participantes" on public.escuchas
  for select to authenticated
  using (paciente_id = (select auth.uid()) or profesional_id = (select auth.uid()));

revoke all on public.escuchas from anon, authenticated;
grant select on public.escuchas to authenticated;
grant select, insert, update, delete on public.escuchas to service_role;

-- Mensajes del chat: solo los dos participantes los leen, y solo se escribe mientras la sesión está en curso.
create table if not exists public.mensajes_escucha (
  id bigint generated always as identity primary key,
  escucha_id uuid not null references public.escuchas (id) on delete cascade,
  autor_id uuid not null references public.perfiles (id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 1000),
  creado_en timestamptz not null default now()
);
create index if not exists mensajes_escucha_sesion on public.mensajes_escucha (escucha_id, id);
alter table public.mensajes_escucha enable row level security;

drop policy if exists "mensajes_ver" on public.mensajes_escucha;
create policy "mensajes_ver" on public.mensajes_escucha
  for select to authenticated
  using (exists (
    select 1 from public.escuchas e
    where e.id = escucha_id and (e.paciente_id = (select auth.uid()) or e.profesional_id = (select auth.uid()))
  ));

drop policy if exists "mensajes_escribir" on public.mensajes_escucha;
create policy "mensajes_escribir" on public.mensajes_escucha
  for insert to authenticated
  with check (
    autor_id = (select auth.uid())
    and exists (
      select 1 from public.escuchas e
      where e.id = escucha_id
        and e.estado = 'en_curso'
        and e.modalidad = 'chat'
        and now() < e.fin_en
        and (e.paciente_id = (select auth.uid()) or e.profesional_id = (select auth.uid()))
    )
  );

revoke all on public.mensajes_escucha from anon, authenticated;
grant select on public.mensajes_escucha to authenticated;
grant insert (escucha_id, autor_id, texto) on public.mensajes_escucha to authenticated;
grant select, insert, update, delete on public.mensajes_escucha to service_role;

-- Chat en tiempo real (Supabase Realtime): se publican los mensajes nuevos. Las reglas RLS siguen aplicando.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensajes_escucha'
     ) then
    alter publication supabase_realtime add table public.mensajes_escucha;
  end if;
end $$;

-- =====================================================================================
-- 5. Consumo de un token, de forma atómica: primero el gratuito de la semana, luego uno comprado.
--    Devuelve 'gratis', 'comprado' o nulo si no queda ninguno. Solo la ejecuta el servidor.
-- =====================================================================================
create or replace function public.consumir_token_escucha(p_paciente uuid, p_semana date, p_escucha uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  insert into public.tokens_gratis_usados (paciente_id, semana, escucha_id)
  values (p_paciente, p_semana, p_escucha)
  on conflict do nothing;
  if found then
    return 'gratis';
  end if;

  select id into v
  from public.tokens_comprados
  where paciente_id = p_paciente and usado_en is null
  order by creado_en
  limit 1
  for update skip locked;
  if v is null then
    return null;
  end if;
  update public.tokens_comprados set usado_en = now(), escucha_id = p_escucha where id = v;
  return 'comprado';
end;
$$;
revoke execute on function public.consumir_token_escucha(uuid, date, uuid) from public, anon, authenticated;
grant execute on function public.consumir_token_escucha(uuid, date, uuid) to service_role;

-- =====================================================================================
-- 6. Qué profesionales del paciente están disponibles para escucha breve (sin exponer el resto del perfil)
-- =====================================================================================
create or replace function public.mis_profesionales_escucha()
returns table (id uuid, nombre text, disponible boolean, con_meet boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         p.nombre,
         coalesce(pp.escucha_hasta > now(), false) as disponible,
         coalesce(pp.enlace_meet is not null and pp.enlace_meet <> '', false) as con_meet
  from public.asignaciones a
  join public.perfiles p on p.id = a.profesional_id
  left join public.perfiles_profesionales pp on pp.id = p.id
  where a.paciente_id = (select auth.uid())
    and a.alta_en is null
    and public.tiene_rol('paciente')
  order by p.nombre;
$$;
revoke execute on function public.mis_profesionales_escucha() from public, anon;
grant execute on function public.mis_profesionales_escucha() to authenticated;
