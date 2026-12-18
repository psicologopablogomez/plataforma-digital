"use server";

import { obtenerContexto, type Contexto } from "@/lib/auth";
import { origenDelSitio } from "@/lib/invitaciones";
import { MAX_TOKENS_COMPRADOS_POR_SEMANA, semanaColombia } from "@/lib/escucha/semana";
import { convertir, cotizar, esMoneda, esProducto, type Producto } from "@/lib/pagos/precios";
import { obtenerTasas } from "@/lib/pagos/tasas";
import { crearCheckout, stripeConfigurado } from "@/lib/stripe";
import { clienteAdmin } from "@/lib/supabase/admin";

// Acciones del paciente para pagar. Los precios se recalculan AQUÍ; del navegador solo llegan
// el producto y la moneda elegidos. Nada se acredita desde aquí: lo hace el webhook de Stripe
// (tarjeta) o el superadministrador al verificar la transferencia.

export type CodigoPago = "ok" | "sinPermiso" | "invalido" | "noConfigurado" | "limite" | "limiteTokens" | "noEncontrado" | "otro";
export type ResultadoPago = { codigo: CodigoPago; url?: string; pagoId?: string; referencia?: string; detalle?: string };

const MAX_PENDIENTES = 5;

// Un pago con tarjeta que quedó a medias deja de contar para los límites después de 1 hora
// (si Stripe lo confirmara más tarde, se acredita igual).
const sinAbandonados = () => `metodo.neq.stripe,estado.neq.pendiente,creado_en.gt.${new Date(Date.now() - 3600000).toISOString()}`;

async function llamante(): Promise<Contexto | null> {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave && ctx.roles.includes("paciente") ? ctx : null;
}

async function demasiadosPendientes(paciente: string) {
  const { count } = await clienteAdmin()
    .from("pagos")
    .select("id", { count: "exact", head: true })
    .eq("paciente_id", paciente)
    .in("estado", ["pendiente", "verificando"])
    .or(sinAbandonados());
  return (count ?? 0) >= MAX_PENDIENTES;
}

// Tokens de escucha breve: como máximo 3 por semana (cuentan los pendientes, en verificación y pagados).
async function llegoAlLimiteDeTokens(paciente: string) {
  const { count } = await clienteAdmin()
    .from("pagos")
    .select("id", { count: "exact", head: true })
    .eq("paciente_id", paciente)
    .eq("producto", "token")
    .in("estado", ["pendiente", "verificando", "pagado"])
    .or(sinAbandonados())
    .gte("creado_en", semanaColombia().inicioIso);
  return (count ?? 0) >= MAX_TOKENS_COMPRADOS_POR_SEMANA;
}

async function crearRegistro(ctx: Contexto, producto: string, moneda: string, metodo: "stripe" | "transferencia") {
  if (!esProducto(producto) || !esMoneda(moneda)) return null;
  if (producto === "token" && (await llegoAlLimiteDeTokens(ctx.id))) return { limiteTokens: true as const };
  // El precio se calcula en pesos y se convierte con la tasa de cambio automática del momento.
  const c = cotizar(producto, moneda, (await obtenerTasas()).tasas);
  const { data, error } = await clienteAdmin()
    .from("pagos")
    .insert({
      paciente_id: ctx.id,
      producto,
      sesiones: c.sesiones,
      moneda,
      monto_original: c.original,
      descuento_pct: c.descuentoPct,
      monto_total: c.total,
      metodo,
    })
    .select("id, referencia")
    .single();
  return error || !data ? { error: error?.message ?? "No se pudo crear el pago." } : { id: data.id as string, referencia: data.referencia as string, cotizacion: c };
}

// Un servicio adicional del profesional se pide como "servicio-<posición en su lista>". El precio sale de
// SU lista (en la moneda de su perfil) y se convierte a la moneda del paciente con la tasa del momento.
const SERVICIO = /^servicio-([0-9a-f-]{36})-(\d{1,2})$/i;

async function crearRegistroServicio(ctx: Contexto, proId: string, indice: number, moneda: string, metodo: "stripe" | "transferencia") {
  if (!esMoneda(moneda)) return null;
  const sb = clienteAdmin();
  // Solo servicios de un profesional que el paciente tiene asignado (sin alta)
  const { data: asig } = await sb.from("asignaciones").select("profesional_id").eq("paciente_id", ctx.id).eq("profesional_id", proId).is("alta_en", null);
  if (!asig || asig.length === 0) return null;
  const { data: pp } = await sb.from("perfiles_profesionales").select("servicios, moneda").eq("id", proId).maybeSingle();
  const lista = Array.isArray(pp?.servicios) ? (pp.servicios as { nombre?: unknown; duracion?: unknown; precio?: unknown }[]) : [];
  const s = lista[indice];
  const monedaPerfil = pp?.moneda;
  if (!s || typeof s.nombre !== "string" || !s.nombre.trim() || typeof s.precio !== "number" || !(s.precio > 0) || !esMoneda(monedaPerfil)) return null;
  const duracion = Number(s.duracion);
  if (!Number.isInteger(duracion) || duracion < 5 || duracion > 480) return null;
  const total = convertir(s.precio, monedaPerfil, moneda, (await obtenerTasas()).tasas);
  if (!(total > 0)) return null;
  const nombre = s.nombre.trim().slice(0, 80);
  const { data, error } = await sb
    .from("pagos")
    .insert({
      paciente_id: ctx.id,
      producto: "servicio",
      sesiones: 1,
      moneda,
      monto_original: total,
      descuento_pct: 0,
      monto_total: total,
      metodo,
      servicio_profesional_id: proId,
      servicio_nombre: nombre,
      servicio_duracion: duracion,
    })
    .select("id, referencia")
    .single();
  return error || !data
    ? { error: error?.message ?? "No se pudo crear el pago." }
    : { id: data.id as string, referencia: data.referencia as string, cotizacion: { total }, nombreServicio: nombre };
}

export async function iniciarPagoTarjeta(producto: string, moneda: string, lang: string): Promise<ResultadoPago> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };
  const servicio = SERVICIO.exec(producto);
  if ((!servicio && !esProducto(producto)) || !esMoneda(moneda)) return { codigo: "invalido" };
  if (!stripeConfigurado()) return { codigo: "noConfigurado" };
  if (await demasiadosPendientes(ctx.id)) return { codigo: "limite" };

  const reg = servicio ? await crearRegistroServicio(ctx, servicio[1], Number(servicio[2]), moneda, "stripe") : await crearRegistro(ctx, producto, moneda, "stripe");
  if (!reg) return { codigo: "invalido" };
  if ("limiteTokens" in reg) return { codigo: "limiteTokens" };
  if ("error" in reg) return { codigo: "otro", detalle: reg.error };

  const en = lang === "en";
  const origen = await origenDelSitio();
  const nombres = {
    sesion: en ? "Individual session (50 min)" : "Sesión individual (50 min)",
    plan4: en ? "Plan of 4 sessions" : "Plan de 4 sesiones",
    plan8: en ? "Plan of 8 sessions" : "Plan de 8 sesiones",
    token: en ? "Brief listening token (10 min)" : "Token de escucha breve (10 min)",
  };
  const r = await crearCheckout({
    pagoId: reg.id,
    correo: ctx.correo,
    nombreProducto: `Senderomente · ${"nombreServicio" in reg ? reg.nombreServicio : nombres[producto as Producto]}`,
    moneda,
    monto: reg.cotizacion.total,
    exitoUrl: `${origen}/${en ? "en" : "es"}/mi-espacio?pago=ok`,
    cancelUrl: `${origen}/${en ? "en" : "es"}/mi-espacio?pago=cancelado`,
  });
  if (!r.ok) {
    await clienteAdmin().from("pagos").update({ estado: "cancelado", nota: r.mensaje }).eq("id", reg.id);
    return { codigo: "otro", detalle: r.mensaje };
  }
  await clienteAdmin().from("pagos").update({ stripe_session_id: r.datos.id }).eq("id", reg.id);
  return { codigo: "ok", url: r.datos.url, pagoId: reg.id };
}

export async function iniciarTransferencia(producto: string, moneda: string): Promise<ResultadoPago> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };
  const servicio = SERVICIO.exec(producto);
  if ((!servicio && !esProducto(producto)) || !esMoneda(moneda)) return { codigo: "invalido" };
  if (await demasiadosPendientes(ctx.id)) return { codigo: "limite" };
  const reg = servicio ? await crearRegistroServicio(ctx, servicio[1], Number(servicio[2]), moneda, "transferencia") : await crearRegistro(ctx, producto, moneda, "transferencia");
  if (!reg) return { codigo: "invalido" };
  if ("limiteTokens" in reg) return { codigo: "limiteTokens" };
  if ("error" in reg) return { codigo: "otro", detalle: reg.error };
  return { codigo: "ok", pagoId: reg.id, referencia: reg.referencia };
}

// El comprobante ya se subió al bucket privado desde el navegador (solo en la carpeta de la propia persona).
export async function adjuntarComprobante(pagoId: string, ruta: string): Promise<ResultadoPago> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };
  if (!ruta.startsWith(`${ctx.id}/`) || ruta.includes("..") || ruta.length > 200) return { codigo: "invalido" };
  const { data } = await clienteAdmin()
    .from("pagos")
    .update({ comprobante_ruta: ruta, estado: "verificando", nota: null })
    .eq("id", pagoId)
    .eq("paciente_id", ctx.id)
    .eq("metodo", "transferencia")
    .in("estado", ["pendiente", "rechazado", "verificando"])
    .select("id");
  return data?.length ? { codigo: "ok" } : { codigo: "noEncontrado" };
}

export async function cancelarPagoPendiente(pagoId: string): Promise<ResultadoPago> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };
  const { data } = await clienteAdmin()
    .from("pagos")
    .update({ estado: "cancelado" })
    .eq("id", pagoId)
    .eq("paciente_id", ctx.id)
    .in("estado", ["pendiente", "rechazado"])
    .select("id");
  return data?.length ? { codigo: "ok" } : { codigo: "noEncontrado" };
}
