-- Alta clínica: el profesional marca que un paciente terminó su proceso ("dado de alta").
-- El paciente conserva su cuenta y su historial; solo deja de poder recibir citas nuevas.
-- Se puede correr las veces que haga falta.

alter table public.asignaciones add column if not exists alta_en timestamptz;

-- Hasta ahora quien tenía permiso sobre asignaciones podía cambiar cualquier columna. Para que un
-- profesional no pueda "mover" una asignación hacia otro paciente, solo se deja actualizar alta_en.
revoke update on public.asignaciones from authenticated;
grant update (alta_en) on public.asignaciones to authenticated;

-- El profesional marca o quita el alta solo en sus propias asignaciones
drop policy if exists "asignaciones_profesional_alta" on public.asignaciones;
create policy "asignaciones_profesional_alta" on public.asignaciones
  for update to authenticated
  using (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'))
  with check (profesional_id = (select auth.uid()) and public.tiene_rol('profesional'));

-- Crear citas nuevas exige que el paciente siga activo (sin alta). Editar las existentes no.
drop policy if exists "citas_profesional_crear" on public.citas;
create policy "citas_profesional_crear" on public.citas
  for insert to authenticated
  with check (
    profesional_id = (select auth.uid())
    and public.tiene_rol('profesional')
    and exists (
      select 1 from public.asignaciones a
      where a.profesional_id = (select auth.uid())
        and a.paciente_id = citas.paciente_id
        and a.alta_en is null
    )
  );
