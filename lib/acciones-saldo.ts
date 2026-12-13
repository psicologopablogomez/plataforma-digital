"use server";

import { obtenerContexto } from "@/lib/auth";
import { clienteAdmin } from "@/lib/supabase/admin";

// Acciones del superadministrador sobre el saldo de sesiones y el tipo de cita de Cal.com de cada profesional.
// Cada una comprueba en el servidor que quien llama es superadministrador con la cuenta en regla.

export type ResultadoAjuste = { codigo: "" | "ok" | "sinPermiso" | "invalido" | "otro"; detalle?: string };

async function soloSuperadmin() {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave && ctx.roles.includes("superadministrador") ? ctx : null;
}

// Regala sesiones (cortesía o ajuste manual). Los pagos reales las crearán solos en la etapa de pagos.
export async function otorgarSesiones(paciente: string, cantidad: number, meses: number): Promise<ResultadoAjuste> {
  if (!(await soloSuperadmin())) return { codigo: "sinPermiso" };
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20 || !Number.isInteger(meses) || meses < 0 || meses > 24) {
    return { codigo: "invalido" };
  }
  const sb = clienteAdmin();
  const { data: p } = await sb.from("perfiles").select("rol_principal, roles_adicionales").eq("id", paciente).maybeSingle();
  const roles = p ? [p.rol_principal as string, ...((p.roles_adicionales as string[] | null) ?? [])] : [];
  if (!roles.includes("paciente")) return { codigo: "invalido" };
  const vence = meses > 0 ? new Date(new Date().setMonth(new Date().getMonth() + meses)).toISOString() : null;
  const { error } = await sb
    .from("lotes_sesiones")
    .insert({ paciente_id: paciente, total: cantidad, vence_en: vence, origen: "cortesia", referencia: "Ajuste del superadministrador" });
  return error ? { codigo: "otro", detalle: error.message } : { codigo: "ok" };
}

// Guarda (o quita, con 0) el número del tipo de cita de Cal.com con el que reserva un profesional.
export async function guardarTipoCitaCal(profesional: string, eventTypeId: number): Promise<ResultadoAjuste> {
  if (!(await soloSuperadmin())) return { codigo: "sinPermiso" };
  if (!Number.isInteger(eventTypeId) || eventTypeId < 0 || eventTypeId > 2147483647) return { codigo: "invalido" };
  const sb = clienteAdmin();
  const { data: p } = await sb.from("perfiles").select("rol_principal, roles_adicionales").eq("id", profesional).maybeSingle();
  const roles = p ? [p.rol_principal as string, ...((p.roles_adicionales as string[] | null) ?? [])] : [];
  if (!roles.includes("profesional")) return { codigo: "invalido" };
  const { error } =
    eventTypeId === 0
      ? await sb.from("profesionales_cal").delete().eq("profesional_id", profesional)
      : await sb
          .from("profesionales_cal")
          .upsert({ profesional_id: profesional, event_type_id: eventTypeId, actualizado_en: new Date().toISOString() });
  return error ? { codigo: "otro", detalle: error.message } : { codigo: "ok" };
}
