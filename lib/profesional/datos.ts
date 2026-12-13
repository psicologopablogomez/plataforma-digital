import type { SupabaseClient } from "@supabase/supabase-js";

// Operaciones sobre citas y pacientes desde el navegador. Las reglas RLS de Supabase son la barrera
// real: solo dejan tocar las citas y los pacientes propios. Se pide "select" al final para
// confirmar que de verdad se cambió una fila.

export type CambiosCita = {
  estado?: string;
  inicio?: string;
  fin?: string;
  enlace_meet?: string | null;
  monto?: number | null;
  pago_estado?: "pendiente" | "pagado";
  pago_metodo?: string | null;
  pagado_en?: string | null;
};

export async function actualizarCita(sb: SupabaseClient, profesional: string, id: string, cambios: CambiosCita) {
  const { data, error } = await sb
    .from("citas")
    .update(cambios)
    .eq("id", id)
    .eq("profesional_id", profesional)
    .select("id");
  return !error && Boolean(data?.length);
}

export async function crearCitaNueva(
  sb: SupabaseClient,
  profesional: string,
  datos: {
    paciente_id: string;
    inicio: string;
    fin: string;
    enlace_meet: string | null;
    monto: number | null;
    tipo?: string;
  },
) {
  const { data, error } = await sb
    .from("citas")
    .insert({ profesional_id: profesional, tipo: "sesion", estado: "programada", pago_estado: "pendiente", ...datos })
    .select("id");
  return !error && Boolean(data?.length);
}

// Archivar = marcar el alta del paciente: no se borra nada. Las citas programadas que aún no
// ocurren se cancelan; las pasadas no se tocan. Reactivar quita la marca.
export async function archivarPaciente(sb: SupabaseClient, profesional: string, paciente: string, archivar: boolean) {
  const { data, error } = await sb
    .from("asignaciones")
    .update({ alta_en: archivar ? new Date().toISOString() : null })
    .eq("profesional_id", profesional)
    .eq("paciente_id", paciente)
    .select("paciente_id");
  if (error || !data?.length) return false;
  if (archivar) {
    const { error: e2 } = await sb
      .from("citas")
      .update({ estado: "cancelada" })
      .eq("profesional_id", profesional)
      .eq("paciente_id", paciente)
      .eq("estado", "programada")
      .gte("inicio", new Date().toISOString());
    return !e2;
  }
  return true;
}

export async function guardarNombrePaciente(sb: SupabaseClient, paciente: string, nombre: string) {
  const { data, error } = await sb
    .from("perfiles")
    .update({ nombre: nombre.trim() || null })
    .eq("id", paciente)
    .select("id");
  return !error && Boolean(data?.length);
}

export const enlaceValido = (v: string) => v === "" || /^https:\/\/\S+$/i.test(v);
