"use server";

import { obtenerContexto } from "@/lib/auth";
import { clienteServidor } from "@/lib/supabase/servidor";

// Pagos adicionales (o descuentos) a un profesional, con su motivo. Se escriben con la sesión de quien
// entra: las reglas RLS solo se lo permiten al superadministrador.
export type ResultadoAjusteProfesional = "ok" | "sinPermiso" | "invalido" | "otro";

async function cliente() {
  const ctx = await obtenerContexto();
  if (!ctx || !ctx.activo || ctx.debeCambiarClave || !ctx.roles.includes("superadministrador")) return null;
  const sb = await clienteServidor();
  return sb ? { sb, ctx } : null;
}

export async function agregarAdicional(profesional: string, mes: string, monto: number, moneda: string, motivo: string): Promise<ResultadoAjusteProfesional> {
  const c = await cliente();
  if (!c) return "sinPermiso";
  const texto = motivo.trim();
  if (!/^\d{4}-\d{2}$/.test(mes) || !Number.isFinite(monto) || monto === 0 || Math.abs(monto) > 99999999) return "invalido";
  if (!["COP", "AUD", "USD"].includes(moneda) || texto.length < 3 || texto.length > 300) return "invalido";
  const { error } = await c.sb
    .from("ajustes_profesional")
    .insert({ profesional_id: profesional, periodo: `${mes}-01`, monto, moneda, motivo: texto, creado_por: c.ctx.id });
  return error ? "otro" : "ok";
}

export async function quitarAdicional(id: string): Promise<ResultadoAjusteProfesional> {
  const c = await cliente();
  if (!c) return "sinPermiso";
  const { data } = await c.sb.from("ajustes_profesional").delete().eq("id", id).select("id");
  return data?.length ? "ok" : "otro";
}

// Pago mensual: se registra cuando el superadministrador ya hizo la transferencia desde su banco.
// La plataforma no mueve dinero.
export async function registrarPagoMensual(profesional: string, mes: string, total: string, detalle: string): Promise<ResultadoAjusteProfesional> {
  const c = await cliente();
  if (!c) return "sinPermiso";
  const mesActual = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(mes) || mes >= mesActual || !total || total.length > 200) return "invalido";
  const { error } = await c.sb
    .from("liquidaciones")
    .insert({ profesional_id: profesional, periodo: `${mes}-01`, total, detalle: detalle.slice(0, 1000), pagado_por: c.ctx.id });
  return error ? "otro" : "ok";
}

export async function anularPagoMensual(id: string): Promise<ResultadoAjusteProfesional> {
  const c = await cliente();
  if (!c) return "sinPermiso";
  const { data } = await c.sb.from("liquidaciones").delete().eq("id", id).select("id");
  return data?.length ? "ok" : "otro";
}

// Cuentas desde las que se paga: nombre, dirección del banco y moneda. Nunca usuarios ni claves.
export async function guardarCuentaOrigen(id: string | null, nombre: string, url: string, moneda: string, nota: string): Promise<ResultadoAjusteProfesional> {
  const c = await cliente();
  if (!c) return "sinPermiso";
  const n = nombre.trim();
  const u = url.trim();
  if (n.length < 2 || n.length > 60 || u.length > 300 || !["COP", "AUD", "USD"].includes(moneda) || nota.length > 200) return "invalido";
  try {
    const d = new URL(u);
    // Sin usuario ni clave dentro de la dirección.
    if (d.protocol !== "https:" || d.username || d.password) return "invalido";
  } catch {
    return "invalido";
  }
  const fila = { nombre: n, banco_url: u, moneda, nota: nota.trim() };
  const { data, error } = id
    ? await c.sb.from("cuentas_origen").update(fila).eq("id", id).select("id")
    : await c.sb.from("cuentas_origen").insert(fila).select("id");
  return error || !data?.length ? "otro" : "ok";
}

export async function quitarCuentaOrigen(id: string): Promise<ResultadoAjusteProfesional> {
  const c = await cliente();
  if (!c) return "sinPermiso";
  const { data } = await c.sb.from("cuentas_origen").delete().eq("id", id).select("id");
  return data?.length ? "ok" : "otro";
}
