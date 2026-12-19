"use server";

import { avisarAlEquipo } from "@/lib/correo";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { obtenerContexto, type Contexto } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";
import { crearCuentaSinClave } from "@/lib/cuentas";
import { hashToken } from "@/lib/incorporacion-acceso";
import { CORREO_VALIDO, invitarCuenta, origenDelSitio } from "@/lib/invitaciones";
import { CONDICIONES_VERSION, COLUMNAS_INCORPORACION, evaluarPasos, PASOS, type Incorporacion } from "@/lib/profesional/incorporacion";
import { COLUMNAS_PERFIL_PRO, type PerfilPro } from "@/lib/profesional/tipos";
import { clienteAdmin } from "@/lib/supabase/admin";

// Incorporación de profesionales por enlace. Estas acciones usan la llave secreta: CADA una
// comprueba en el servidor quién llama antes de hacer nada.

const DIAS_ENLACE = 7;
const idioma = (lang: string) => (isLocale(lang) ? lang : "es");
const texto = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

async function llamante(rol: "superadministrador" | "profesional"): Promise<Contexto | null> {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave && ctx.roles.includes(rol) ? ctx : null;
}

export type ResultadoInvitacion = {
  codigo: "" | "ok" | "existe" | "invalido" | "noConfigurado" | "sinPermiso" | "otro";
  enlace?: string;
  correoEnviado?: boolean;
  nombre?: string;
  detalle?: string;
};

// Superadministrador: crea la cuenta de un profesional, envía el correo de invitación (si se puede)
// y devuelve un enlace de un solo uso para copiar. La plataforma guarda solo el hash del enlace.
export async function invitarProfesional(lang: string, _anterior: ResultadoInvitacion, formData: FormData): Promise<ResultadoInvitacion> {
  const l = idioma(lang);
  const ctx = await llamante("superadministrador");
  if (!ctx) return { codigo: "sinPermiso" };

  const correo = texto(formData.get("correo")).trim().toLowerCase();
  const nombre = texto(formData.get("nombre")).trim();
  if (!CORREO_VALIDO.test(correo) || correo.length > 254 || nombre.length < 2) return { codigo: "invalido" };

  let sb;
  try {
    sb = clienteAdmin();
  } catch {
    return { codigo: "noConfigurado" };
  }

  // 1. La cuenta: primero con correo de invitación; si el correo falla, sin enviarlo.
  let id: string | undefined;
  let correoEnviado = false;
  const invitada = await invitarCuenta({ correo, nombre, lang: l, rolPrincipal: "profesional", rolesAdicionales: [] });
  if (invitada.codigo === "ok") {
    id = invitada.id;
    correoEnviado = true;
  } else if (invitada.codigo === "existe" || invitada.codigo === "invalido" || invitada.codigo === "noConfigurado") {
    return { codigo: invitada.codigo };
  } else if (invitada.id) {
    return { codigo: "otro", detalle: invitada.detalle };
  } else {
    const creada = await crearCuentaSinClave({ correo, nombre, rolPrincipal: "profesional" });
    if (creada.codigo !== "ok" || !creada.id) return { codigo: creada.codigo === "ok" ? "otro" : creada.codigo, detalle: creada.detalle };
    id = creada.id;
  }
  if (!id) return { codigo: "otro" };

  // 2. El proceso de incorporación y el enlace de un solo uso.
  const token = randomBytes(32).toString("base64url");
  const vence = new Date(Date.now() + DIAS_ENLACE * 86400000).toISOString();
  const [proceso, invitacion] = await Promise.all([
    sb.from("incorporacion_profesional").upsert({ profesional_id: id, estado: "invitado" }, { onConflict: "profesional_id" }),
    sb
      .from("invitaciones_profesional")
      .upsert({ profesional_id: id, token_hash: hashToken(token), vence_en: vence, creado_por: ctx.id }, { onConflict: "profesional_id" }),
  ]);
  if (proceso.error || invitacion.error) return { codigo: "otro", detalle: proceso.error?.message ?? invitacion.error?.message };

  return { codigo: "ok", correoEnviado, nombre, enlace: `${await origenDelSitio()}/${l}/incorporacion/${token}` };
}

export type ResultadoIncorporacion = { codigo: "ok" | "sinPermiso" | "incompleto" | "otro"; faltan?: string[] };

// El profesional acepta las condiciones vigentes. La fecha la pone el servidor.
export async function aceptarCondiciones(version: string): Promise<ResultadoIncorporacion> {
  const ctx = await llamante("profesional");
  if (!ctx || version !== CONDICIONES_VERSION) return { codigo: "sinPermiso" };
  const { data, error } = await clienteAdmin()
    .from("incorporacion_profesional")
    .update({ condiciones_version: CONDICIONES_VERSION, condiciones_aceptadas_en: new Date().toISOString() })
    .eq("profesional_id", ctx.id)
    .select("profesional_id");
  return error || !data?.length ? { codigo: "otro" } : { codigo: "ok" };
}

// El profesional envía su perfil a revisión. El servidor vuelve a comprobar que todo esté completo.
export async function enviarARevision(): Promise<ResultadoIncorporacion> {
  const ctx = await llamante("profesional");
  if (!ctx) return { codigo: "sinPermiso" };
  const sb = clienteAdmin();
  const [perfil, pro, pago, inc] = await Promise.all([
    sb.from("perfiles").select("nombre").eq("id", ctx.id).maybeSingle(),
    sb.from("perfiles_profesionales").select(COLUMNAS_PERFIL_PRO).eq("id", ctx.id).maybeSingle(),
    sb.from("datos_pago_profesional").select("profesional_id").eq("profesional_id", ctx.id).maybeSingle(),
    sb.from("incorporacion_profesional").select(COLUMNAS_INCORPORACION).eq("profesional_id", ctx.id).maybeSingle(),
  ]);
  if (!inc.data || perfil.error || pro.error || pago.error || inc.error) return { codigo: "otro" };
  const estado = (inc.data as Incorporacion).estado;
  if (estado === "en_revision" || estado === "aprobado") return { codigo: "ok" };

  const pasos = evaluarPasos({
    nombre: (perfil.data?.nombre as string | null) ?? "",
    perfil: {
      foto_ruta: null,
      presentacion: "",
      servicios: [],
      zona_horaria: null,
      idiomas: [],
      horario: {},
      enlace_meet: null,
      atenciones: [],
      especialidades: [],
      atenciones_otras: [],
      especialidades_otras: [],
      ...((pro.data as Partial<PerfilPro> | null) ?? {}),
    },
    tieneDatosPago: Boolean(pago.data),
    inc: inc.data as Incorporacion,
  });
  const faltan = PASOS.filter((p) => !pasos[p]);
  if (faltan.length > 0) return { codigo: "incompleto", faltan };

  const { error } = await sb
    .from("incorporacion_profesional")
    .update({ estado: "en_revision", enviado_en: new Date().toISOString() })
    .eq("profesional_id", ctx.id);
  if (error) return { codigo: "otro" };
  await avisarAlEquipo("Un perfil profesional espera revisión", `${(perfil.data?.nombre as string | null) || "Un profesional"} envió su perfil a revisión. Entra a Admin → Profesionales para aprobarlo o pedir cambios.`);
  return { codigo: "ok" };
}

// El superadministrador aprueba el perfil o pide cambios (con una nota que el profesional ve). Solo actúa
// sobre procesos que están "en revisión". Si aprueba, el profesional deja de ver la guía de incorporación.
export async function decidirIncorporacion(lang: string, formData: FormData) {
  const l = idioma(lang);
  const ctx = await llamante("superadministrador");
  if (!ctx) redirect(`/${l}`);
  const base = `/${l}/admin?tab=profesionales`;
  const error = (m: string) => redirect(`${base}&aviso=error&detalle=${encodeURIComponent(m)}`);

  const profesional = texto(formData.get("profesional"));
  const decision = texto(formData.get("decision"));
  const nota = texto(formData.get("nota")).trim().slice(0, 1000);
  if (!/^[0-9a-f-]{36}$/i.test(profesional) || (decision !== "aprobar" && decision !== "cambios")) error("Datos incompletos.");
  if (decision === "cambios" && nota.length < 3) error("Escribe qué debe corregir el profesional.");

  const sb = clienteAdmin();
  const { data: fila, error: e1 } = await sb
    .from("incorporacion_profesional")
    .update(
      decision === "aprobar"
        ? { estado: "aprobado", nota_admin: null }
        : { estado: "cambios", nota_admin: nota },
    )
    .eq("profesional_id", profesional)
    .eq("estado", "en_revision")
    .select("profesional_id");
  if (e1) error(e1.message.slice(0, 200));
  if (!fila || fila.length === 0) error("Este perfil ya no está en revisión.");

  await sb.from("avisos").insert({
    usuario_id: profesional,
    tipo: decision === "aprobar" ? "perfil_aprobado" : "perfil_cambios",
    datos: {},
  });
  redirect(`${base}&aviso=${decision === "aprobar" ? "perfilAprobado" : "perfilCambios"}`);
}
