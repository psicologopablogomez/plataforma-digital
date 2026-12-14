"use server";

import { obtenerContexto } from "@/lib/auth";
import { reembolsar } from "@/lib/stripe";
import { clienteAdmin } from "@/lib/supabase/admin";

// Acciones del superadministrador sobre pagos, reembolsos y datos bancarios.
// Cada una comprueba en el servidor que quien llama es superadministrador con la cuenta en regla.

export type ResultadoAdminPago = { codigo: "ok" | "sinPermiso" | "invalido" | "noEncontrado" | "otro"; detalle?: string; url?: string };

async function soloSuperadmin() {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave && ctx.roles.includes("superadministrador") ? ctx : null;
}

export async function confirmarTransferencia(pagoId: string): Promise<ResultadoAdminPago> {
  const ctx = await soloSuperadmin();
  if (!ctx) return { codigo: "sinPermiso" };
  const sb = clienteAdmin();
  const { data: p } = await sb.from("pagos").select("id, metodo, estado").eq("id", pagoId).maybeSingle();
  if (!p || p.metodo !== "transferencia" || p.estado === "pagado") return { codigo: "noEncontrado" };
  const { error } = await sb.rpc("acreditar_pago", { p_pago: pagoId, p_por: ctx.id });
  return error ? { codigo: "otro", detalle: error.message } : { codigo: "ok" };
}

export async function rechazarTransferencia(pagoId: string, motivo: string): Promise<ResultadoAdminPago> {
  const ctx = await soloSuperadmin();
  if (!ctx) return { codigo: "sinPermiso" };
  const sb = clienteAdmin();
  const { data } = await sb
    .from("pagos")
    .update({ estado: "rechazado", nota: motivo.trim().slice(0, 300) || null, revisado_por: ctx.id, revisado_en: new Date().toISOString() })
    .eq("id", pagoId)
    .eq("metodo", "transferencia")
    .eq("estado", "verificando")
    .select("id, paciente_id");
  if (!data?.length) return { codigo: "noEncontrado" };
  await sb.from("avisos").insert({ usuario_id: data[0].paciente_id, tipo: "pago_rechazado", datos: {} });
  return { codigo: "ok" };
}

// Enlace temporal (5 minutos) para ver el comprobante: el archivo sigue siendo privado.
export async function verComprobante(pagoId: string): Promise<ResultadoAdminPago> {
  if (!(await soloSuperadmin())) return { codigo: "sinPermiso" };
  const sb = clienteAdmin();
  const { data: p } = await sb.from("pagos").select("comprobante_ruta").eq("id", pagoId).maybeSingle();
  if (!p?.comprobante_ruta) return { codigo: "noEncontrado" };
  const { data, error } = await sb.storage.from("comprobantes").createSignedUrl(p.comprobante_ruta as string, 300);
  return error || !data ? { codigo: "otro", detalle: error?.message } : { codigo: "ok", url: data.signedUrl };
}

// Reembolso de UNA sesión de una cita cancelada con más de 24 h. Si el pago fue con tarjeta se
// devuelve por Stripe; si fue por transferencia, el superadministrador la devuelve a mano y aquí solo se marca.
export async function reembolsarCita(citaId: string): Promise<ResultadoAdminPago> {
  const ctx = await soloSuperadmin();
  if (!ctx) return { codigo: "sinPermiso" };
  const sb = clienteAdmin();
  const { data: c } = await sb
    .from("citas")
    .select("id, paciente_id, lote_id, reembolso_estado")
    .eq("id", citaId)
    .maybeSingle();
  if (!c || c.reembolso_estado !== "pendiente") return { codigo: "noEncontrado" };

  let manual = true;
  if (c.lote_id) {
    const { data: lote } = await sb.from("lotes_sesiones").select("referencia, total").eq("id", c.lote_id).maybeSingle();
    const { data: pago } = lote?.referencia
      ? await sb.from("pagos").select("id, metodo, monto_total, sesiones, stripe_payment_intent").eq("id", lote.referencia).maybeSingle()
      : { data: null };
    if (pago?.metodo === "stripe" && pago.stripe_payment_intent) {
      const porSesion = Math.round((Number(pago.monto_total) / Number(pago.sesiones)) * 100) / 100;
      const r = await reembolsar(pago.stripe_payment_intent as string, porSesion, `reembolso-${citaId}`);
      if (!r.ok) return { codigo: "otro", detalle: r.mensaje };
      manual = false;
    }
  }
  const { data } = await sb
    .from("citas")
    .update({ reembolso_estado: "pagado" })
    .eq("id", citaId)
    .eq("reembolso_estado", "pendiente")
    .select("id");
  if (!data?.length) return { codigo: "otro" };
  await sb.from("avisos").insert({ usuario_id: c.paciente_id, tipo: "reembolso_pagado", datos: {} });
  return { codigo: "ok", detalle: manual ? "manual" : "stripe" };
}

export async function guardarDatosBancarios(pais: string, texto: string): Promise<ResultadoAdminPago> {
  if (!(await soloSuperadmin())) return { codigo: "sinPermiso" };
  if (pais !== "CO" && pais !== "AU") return { codigo: "invalido" };
  const limpio = texto.replace(/\r\n/g, "\n").trim();
  if (limpio.length > 1500) return { codigo: "invalido" };
  const { error } = await clienteAdmin()
    .from("datos_bancarios")
    .upsert({ pais, texto: limpio, actualizado_en: new Date().toISOString() });
  return error ? { codigo: "otro", detalle: error.message } : { codigo: "ok" };
}

// ---------------- Pagos sin identificar ----------------
export async function registrarPagoManual(monto: number, moneda: string, nota: string): Promise<ResultadoAdminPago> {
  if (!(await soloSuperadmin())) return { codigo: "sinPermiso" };
  if (!Number.isFinite(monto) || monto <= 0 || monto > 99999999 || !["COP", "AUD", "USD"].includes(moneda)) return { codigo: "invalido" };
  const { error } = await clienteAdmin()
    .from("pagos_sin_identificar")
    .insert({ origen: "manual", monto, moneda, nota: nota.trim().slice(0, 300) || null });
  return error ? { codigo: "otro", detalle: error.message } : { codigo: "ok" };
}

export async function vincularPago(id: string, paciente: string, producto: string): Promise<ResultadoAdminPago> {
  const ctx = await soloSuperadmin();
  if (!ctx) return { codigo: "sinPermiso" };
  const { data, error } = await clienteAdmin().rpc("vincular_pago", { p_id: id, p_paciente: paciente, p_producto: producto, p_por: ctx.id });
  if (error) return { codigo: "otro", detalle: error.message };
  return data ? { codigo: "ok" } : { codigo: "noEncontrado" };
}

export async function descartarPago(id: string): Promise<ResultadoAdminPago> {
  const ctx = await soloSuperadmin();
  if (!ctx) return { codigo: "sinPermiso" };
  const { data } = await clienteAdmin()
    .from("pagos_sin_identificar")
    .update({ estado: "descartado", resuelto_por: ctx.id, resuelto_en: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "pendiente")
    .select("id");
  return data?.length ? { codigo: "ok" } : { codigo: "noEncontrado" };
}
