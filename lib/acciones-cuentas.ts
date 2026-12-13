"use server";

import { obtenerContexto, ROLES, type Contexto, type Rol } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";
import { clienteAdmin } from "@/lib/supabase/admin";
import { cambiarCorreoCuenta, crearCuentaConClave, fijarActivo, nuevaClaveProvisional } from "@/lib/cuentas";
import { CORREO_VALIDO, invitarCuenta, origenDelSitio } from "@/lib/invitaciones";
import { mensajeWhatsApp } from "@/lib/mensajes-cuenta";

// Acciones de cuentas (crear, restablecer contraseña, activar/desactivar) para el superadministrador
// y, limitado a sus pacientes, para los profesionales. Usan la llave secreta, así que CADA una
// comprueba en el servidor quién llama y sobre quién actúa antes de hacer nada.

export type ResultadoCuenta = {
  codigo: "" | "ok" | "invitada" | "existe" | "invalido" | "noConfigurado" | "limite" | "sinPermiso" | "otro";
  mensaje?: string; // texto listo para copiar a WhatsApp (solo se devuelve aquí, nunca se guarda)
  detalle?: string;
};

const texto = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
const esRol = (v: string): v is Rol => ROLES.includes(v as Rol);
const idioma = (lang: string) => (isLocale(lang) ? lang : "es");

// Quien llama debe tener sesión, cuenta activa y su contraseña propia ya elegida.
async function llamante(): Promise<Contexto | null> {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave ? ctx : null;
}

// ¿Puede esta persona gestionar la cuenta del objetivo?
//  - Superadministrador: cualquiera, menos él mismo.
//  - Profesional: solo pacientes asignados a él que sean solo pacientes (nunca un superadministrador
//    ni otro profesional, aunque también atienda como paciente).
async function puedeGestionar(ctx: Contexto, objetivo: string): Promise<boolean> {
  if (!objetivo || objetivo === ctx.id) return false;
  if (ctx.roles.includes("superadministrador")) return true;
  if (!ctx.roles.includes("profesional")) return false;
  const sb = clienteAdmin();
  const [asignacion, perfil] = await Promise.all([
    sb.from("asignaciones").select("paciente_id").eq("profesional_id", ctx.id).eq("paciente_id", objetivo).maybeSingle(),
    sb.from("perfiles").select("rol_principal, roles_adicionales").eq("id", objetivo).maybeSingle(),
  ]);
  return (
    Boolean(asignacion.data) &&
    perfil.data?.rol_principal === "paciente" &&
    ((perfil.data?.roles_adicionales as unknown[] | null) ?? []).length === 0
  );
}

// ---------------- Crear ----------------

// Superadministrador: agrega a cualquier persona, con contraseña provisional o por invitación.
export async function crearCuentaAdmin(lang: string, _anterior: ResultadoCuenta, formData: FormData): Promise<ResultadoCuenta> {
  const l = idioma(lang);
  const ctx = await llamante();
  if (!ctx || !ctx.roles.includes("superadministrador")) return { codigo: "sinPermiso" };

  const correo = texto(formData.get("correo")).trim();
  const nombre = texto(formData.get("nombre"));
  const principal = texto(formData.get("principal"));
  const adicionales = formData.getAll("adicionales").map(String).filter(esRol);
  if (!CORREO_VALIDO.test(correo) || !esRol(principal)) return { codigo: "invalido" };

  if (texto(formData.get("metodo")) === "invitacion") {
    const r = await invitarCuenta({ correo, nombre, lang: l, rolPrincipal: principal, rolesAdicionales: adicionales });
    return r.codigo === "ok" ? { codigo: "invitada" } : { codigo: r.codigo, detalle: r.detalle };
  }

  const r = await crearCuentaConClave({ correo, nombre, rolPrincipal: principal, rolesAdicionales: adicionales });
  if (r.codigo !== "ok" || !r.clave) return { codigo: r.codigo, detalle: r.detalle };
  const mensaje = mensajeWhatsApp({ lang: l, nombre, correo: correo.toLowerCase(), clave: r.clave, sitio: await origenDelSitio() });
  return { codigo: "ok", mensaje };
}

// Profesional: da de alta a un paciente (contraseña provisional o invitación por correo).
// Siempre se crea como paciente y queda asignado a quien lo crea: el rol no viene del formulario.
export async function crearPaciente(lang: string, _anterior: ResultadoCuenta, formData: FormData): Promise<ResultadoCuenta> {
  const l = idioma(lang);
  const ctx = await llamante();
  if (!ctx || !ctx.roles.includes("profesional")) return { codigo: "sinPermiso" };

  const correo = texto(formData.get("correo")).trim();
  const nombre = texto(formData.get("nombre"));
  if (!CORREO_VALIDO.test(correo)) return { codigo: "invalido" };

  if (texto(formData.get("metodo")) === "invitacion") {
    const r = await invitarCuenta({
      correo,
      nombre,
      lang: l,
      rolPrincipal: "paciente",
      rolesAdicionales: [],
      asignarAProfesional: ctx.id,
    });
    return r.codigo === "ok" ? { codigo: "invitada" } : { codigo: r.codigo, detalle: r.detalle };
  }

  const r = await crearCuentaConClave({
    correo,
    nombre,
    rolPrincipal: "paciente",
    rolesAdicionales: [],
    asignarAProfesional: ctx.id,
  });
  if (r.codigo !== "ok" || !r.clave) return { codigo: r.codigo, detalle: r.detalle };
  const mensaje = mensajeWhatsApp({ lang: l, nombre, correo: correo.toLowerCase(), clave: r.clave, sitio: await origenDelSitio() });
  return { codigo: "ok", mensaje };
}

// ---------------- Restablecer y activar/desactivar ----------------

export async function restablecerClave(lang: string, objetivo: string): Promise<ResultadoCuenta> {
  const l = idioma(lang);
  const ctx = await llamante();
  if (!ctx || !(await puedeGestionar(ctx, objetivo))) return { codigo: "sinPermiso" };

  const { data: perfil } = await clienteAdmin().from("perfiles").select("nombre, correo").eq("id", objetivo).maybeSingle();
  if (!perfil) return { codigo: "otro", detalle: "No se encontró la cuenta." };

  const r = await nuevaClaveProvisional(objetivo);
  if (r.codigo !== "ok" || !r.clave) return { codigo: r.codigo, detalle: r.detalle };
  const mensaje = mensajeWhatsApp({
    lang: l,
    nombre: perfil.nombre as string | null,
    correo: perfil.correo as string,
    clave: r.clave,
    sitio: await origenDelSitio(),
    restablecida: true,
  });
  return { codigo: "ok", mensaje };
}

export async function cambiarActivo(lang: string, objetivo: string, activo: boolean): Promise<ResultadoCuenta> {
  void lang;
  const ctx = await llamante();
  if (!ctx || !(await puedeGestionar(ctx, objetivo))) return { codigo: "sinPermiso" };
  const r = await fijarActivo(objetivo, activo);
  return { codigo: r.codigo === "ok" ? "ok" : r.codigo, detalle: r.detalle };
}

// Solo el superadministrador cambia el correo de otra persona (queda confirmado, sin enviar correos).
// No puede cambiar el suyo: un error de tecleo lo dejaría sin poder entrar.
export async function cambiarCorreo(lang: string, objetivo: string, correo: string): Promise<ResultadoCuenta> {
  void lang;
  const ctx = await llamante();
  if (!ctx || !ctx.roles.includes("superadministrador") || !objetivo || objetivo === ctx.id) return { codigo: "sinPermiso" };
  const limpio = correo.trim();
  if (!CORREO_VALIDO.test(limpio)) return { codigo: "invalido" };
  const r = await cambiarCorreoCuenta(objetivo, limpio);
  return { codigo: r.codigo === "ok" ? "ok" : r.codigo, detalle: r.detalle };
}
