import "server-only";
import { site } from "@/config/site";
import { getDictionary, isLocale, type Locale } from "@/lib/i18n";
import { clienteAdmin } from "@/lib/supabase/admin";
import { enviarCorreo, correoConfigurado } from "@/lib/correo";

// Convierte los avisos de la campanita (tabla "avisos") en correos. Un trabajo programado llama a
// procesarAvisosPendientes() cada pocos minutos (app/api/correo/enviar). Cubre los avisos creados por
// la base de datos y por el servidor, sin tocar cada lugar donde se crean.
// Reglas: el correo repite el mismo texto del aviso (sin datos clínicos) y lleva un botón al panel.

const TIPOS_PACIENTE = new Set([
  "mi_cita_creada", "mi_cita_cambiada", "mi_cita_cancelada", "mi_cita_por_pagar", "mi_cita_pagada",
  "pago_confirmado", "pago_rechazado", "reembolso_pagado", "token_confirmado", "material_asignado", "escucha_aceptada",
]);
const TIPOS_PROFESIONAL = new Set([
  "paciente_asignado", "cita_creada", "cita_cambiada", "cita_cancelada", "escucha_solicitada",
  "material_completado", "perfil_aprobado", "perfil_cambios", "cita_pagada", "diario_compartido",
]);
const MAX_INTENTOS = 5;
const LOTE = 40;

type Aviso = { id: string; usuario_id: string; tipo: string; datos: Record<string, string | number | undefined>; correo_intentos: number };
type Perfil = { id: string; correo: string; nombre: string | null; idioma: string | null; zona_horaria: string | null };

const llenar = (txt: string, v: Record<string, string>) => txt.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

function fechaLegible(iso: string, tz: string, idioma: Locale) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(idioma === "en" ? "en-AU" : "es-CO", {
      timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
    }).format(d);
  } catch {
    return "";
  }
}

// Arma el correo de un aviso. Devuelve null si el tipo no se envía por correo.
export function armarCorreo(a: Aviso, p: Perfil) {
  const esPaciente = TIPOS_PACIENTE.has(a.tipo);
  if (!esPaciente && !TIPOS_PROFESIONAL.has(a.tipo)) return null;
  const idioma: Locale = isLocale(p.idioma ?? "") ? (p.idioma as Locale) : "es";
  const t = getDictionary(idioma).miEspacio;
  const tipos = (esPaciente ? t.panelPaciente.avisos.tipos : t.panelPro.avisos.tipos) as Record<string, string>;
  const plantilla = tipos[a.tipo] ?? tipos.otro;
  const tz = p.zona_horaria || "UTC";
  const mensaje = llenar(plantilla, {
    paciente: String(a.datos.paciente ?? "—"),
    fecha: a.datos.inicio ? fechaLegible(String(a.datos.inicio), tz, idioma) : "",
    sesiones: String(a.datos.sesiones ?? ""),
    servicio: String(a.datos.servicio ?? ""),
  });
  const en = idioma === "en";
  const url = `https://${site.domain}/${idioma}/${esPaciente ? "mi-espacio" : "profesional"}`;
  const saludo = p.nombre?.trim() ? (en ? `Hello ${p.nombre.trim()},` : `Hola ${p.nombre.trim()},`) : en ? "Hello," : "Hola,";
  const boton = en ? "Open my space" : "Abrir mi espacio";
  const pie = en
    ? `This is an automatic message. For questions write to ${site.correos.citas}. Never share your password by email.`
    : `Este es un mensaje automático. Si tienes dudas escribe a ${site.correos.citas}. Nunca compartas tu contraseña por correo.`;
  const asunto = en ? "You have a new notice on Senderomente" : "Tienes un aviso nuevo en Senderomente";
  return {
    para: p.correo,
    asunto,
    responderA: esPaciente ? site.correos.citas : site.correos.contacto,
    texto: `${saludo}\n\n${mensaje}\n\n${boton}: ${url}\n\n${pie}\n`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#16323b;max-width:520px;margin:auto;line-height:1.5">
<p>${esc(saludo)}</p><p style="font-size:16px">${esc(mensaje)}</p>
<p><a href="${url}" style="display:inline-block;background:#176f81;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">${boton}</a></p>
<p style="font-size:12px;color:#5b6f76">${esc(pie)}</p></div>`,
  };
}

export type Resultado = { enviados: number; omitidos: number; fallidos: number; pendientes: number; configurado: boolean };

export async function procesarAvisosPendientes(simular = false): Promise<Resultado> {
  const r: Resultado = { enviados: 0, omitidos: 0, fallidos: 0, pendientes: 0, configurado: correoConfigurado() };
  if (!r.configurado && !simular) return r;
  const sb = clienteAdmin();
  const desde = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const { data: avisos } = await sb
    .from("avisos")
    .select("id, usuario_id, tipo, datos, correo_intentos")
    .is("correo_enviado_en", null)
    .lt("correo_intentos", MAX_INTENTOS)
    .gt("creado_en", desde)
    .order("creado_en")
    .limit(LOTE);
  const lista = (avisos ?? []) as Aviso[];
  r.pendientes = lista.length;
  if (lista.length === 0) return r;

  const { data: perfiles } = await sb
    .from("perfiles")
    .select("id, correo, nombre, idioma, zona_horaria")
    .in("id", [...new Set(lista.map((a) => a.usuario_id))]);
  const porId = new Map(((perfiles ?? []) as Perfil[]).map((p) => [p.id, p]));

  for (const a of lista) {
    const p = porId.get(a.usuario_id);
    const c = p ? armarCorreo(a, p) : null;
    if (!c) {
      // Tipo que no se envía por correo, o usuario sin perfil: se marca para no revisarlo otra vez.
      if (!simular) await sb.from("avisos").update({ correo_enviado_en: new Date().toISOString() }).eq("id", a.id);
      r.omitidos++;
      continue;
    }
    if (simular) {
      r.omitidos++;
      continue;
    }
    if (await enviarCorreo(c)) {
      await sb.from("avisos").update({ correo_enviado_en: new Date().toISOString() }).eq("id", a.id);
      r.enviados++;
    } else {
      await sb.from("avisos").update({ correo_intentos: a.correo_intentos + 1 }).eq("id", a.id);
      r.fallidos++;
    }
  }
  return r;
}
