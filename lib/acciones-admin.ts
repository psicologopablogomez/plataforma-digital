"use server";

import { redirect } from "next/navigation";
import { obtenerContexto, ROLES, type Rol } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";
import { clienteServidor } from "@/lib/supabase/servidor";

// Acciones del panel de superadministrador. Cada una vuelve a comprobar el rol en el servidor
// (no basta con que el botón se vea) y escribe con la sesión de quien llama: las reglas RLS y las
// funciones de la base de datos (cambiar_roles, eliminar_usuario) son la barrera real.
// No usan la llave secreta.

async function soloSuperadmin(lang: string) {
  const l = isLocale(lang) ? lang : "es";
  const ctx = await obtenerContexto();
  if (!ctx) redirect(`/${l}/ingresar`);
  if (!ctx.roles.includes("superadministrador")) redirect(`/${l}`);
  const sb = await clienteServidor();
  if (!sb) redirect(`/${l}`);
  return { sb, ctx, l };
}

const volver = (l: string, tab: "usuarios" | "asignaciones" | "citas", aviso: string, detalle?: string): never =>
  redirect(`/${l}/admin?tab=${tab}&aviso=${aviso}${detalle ? `&detalle=${encodeURIComponent(detalle.slice(0, 200))}` : ""}`);

const texto = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
const esRol = (v: string): v is Rol => ROLES.includes(v as Rol);

export async function guardarRoles(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const usuario = texto(formData.get("usuario"));
  const principal = texto(formData.get("principal"));
  const adicionales = formData.getAll("adicionales").map(String).filter(esRol);
  if (!usuario || !esRol(principal)) return volver(l, "usuarios", "error", "Datos incompletos.");
  const { error } = await sb.rpc("cambiar_roles", {
    usuario,
    nuevo_principal: principal,
    nuevos_adicionales: adicionales,
  });
  if (error) return volver(l, "usuarios", "error", error.message);
  return volver(l, "usuarios", "roles");
}

export async function eliminarCuenta(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const usuario = texto(formData.get("usuario"));
  if (!usuario || formData.get("confirmo") !== "si") return volver(l, "usuarios", "error", "Marca la casilla para confirmar.");
  const { error } = await sb.rpc("eliminar_usuario", { usuario });
  if (error) return volver(l, "usuarios", "error", error.message);
  return volver(l, "usuarios", "eliminada");
}

export async function crearAsignacion(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const profesional = texto(formData.get("profesional"));
  const paciente = texto(formData.get("paciente"));
  if (!profesional || !paciente || profesional === paciente) return volver(l, "asignaciones", "error", "Elige un profesional y un paciente distintos.");

  // Comprueba aquí que cada persona tiene el rol que le toca (la base de datos no lo exige).
  const { data } = await sb
    .from("perfiles")
    .select("id, rol_principal, roles_adicionales")
    .in("id", [profesional, paciente]);
  const roles = (id: string): string[] => {
    const f = data?.find((p) => p.id === id);
    return f ? [f.rol_principal, ...(f.roles_adicionales ?? [])] : [];
  };
  if (!roles(profesional).includes("profesional")) return volver(l, "asignaciones", "error", "Esa persona no tiene el rol de profesional.");
  if (!roles(paciente).includes("paciente")) return volver(l, "asignaciones", "error", "Esa persona no tiene el rol de paciente.");

  const { error } = await sb.from("asignaciones").insert({ profesional_id: profesional, paciente_id: paciente });
  if (error) return volver(l, "asignaciones", "error", error.code === "23505" ? "Esa asignación ya existe." : error.message);
  return volver(l, "asignaciones", "asignada");
}

export async function quitarAsignacion(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const profesional = texto(formData.get("profesional"));
  const paciente = texto(formData.get("paciente"));
  const { error } = await sb
    .from("asignaciones")
    .delete()
    .eq("profesional_id", profesional)
    .eq("paciente_id", paciente);
  if (error) return volver(l, "asignaciones", "error", error.message);
  return volver(l, "asignaciones", "desvinculada");
}

// ---------------- Citas ----------------
import { esEstadoCita } from "@/lib/citas";

const fechaValida = (v: string) => v !== "" && !Number.isNaN(new Date(v).getTime());
const minutosValidos = (n: number) => Number.isFinite(n) && n >= 5 && n <= 480;

export async function crearCitaAdmin(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const profesional = texto(formData.get("profesional"));
  const paciente = texto(formData.get("paciente"));
  const inicio = texto(formData.get("inicio"));
  const minutos = Number(texto(formData.get("minutos")));
  const estado = texto(formData.get("estado")) || "programada";
  if (!profesional || !paciente || profesional === paciente) return volver(l, "citas", "error", "Elige un profesional y un paciente distintos.");
  if (!fechaValida(inicio) || !minutosValidos(minutos) || !esEstadoCita(estado)) return volver(l, "citas", "error", "Revisa la fecha, la duración y el estado.");

  const { data } = await sb.from("perfiles").select("id, rol_principal, roles_adicionales").in("id", [profesional, paciente]);
  const rolesDe = (id: string): string[] => {
    const f = data?.find((p) => p.id === id);
    return f ? [f.rol_principal, ...(f.roles_adicionales ?? [])] : [];
  };
  if (!rolesDe(profesional).includes("profesional")) return volver(l, "citas", "error", "Esa persona no tiene el rol de profesional.");
  if (!rolesDe(paciente).includes("paciente")) return volver(l, "citas", "error", "Esa persona no tiene el rol de paciente.");

  const ini = new Date(inicio);
  const { error } = await sb.from("citas").insert({
    profesional_id: profesional,
    paciente_id: paciente,
    inicio: ini.toISOString(),
    fin: new Date(ini.getTime() + minutos * 60000).toISOString(),
    tipo: "sesion",
    estado,
  });
  if (error) return volver(l, "citas", "error", error.message);
  return volver(l, "citas", "citaCreada");
}

export async function actualizarCitaAdmin(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const id = texto(formData.get("id"));
  const inicio = texto(formData.get("inicio"));
  const minutos = Number(texto(formData.get("minutos")));
  const estado = texto(formData.get("estado"));
  if (!id || !fechaValida(inicio) || !minutosValidos(minutos) || !esEstadoCita(estado)) {
    return volver(l, "citas", "error", "Revisa la fecha, la duración y el estado.");
  }
  const ini = new Date(inicio);
  const { data, error } = await sb
    .from("citas")
    .update({ inicio: ini.toISOString(), fin: new Date(ini.getTime() + minutos * 60000).toISOString(), estado })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return volver(l, "citas", "error", error?.message ?? "No se encontró la cita.");
  return volver(l, "citas", "citaGuardada");
}

export async function eliminarCitaAdmin(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const id = texto(formData.get("id"));
  if (!id || formData.get("confirmo") !== "si") return volver(l, "citas", "error", "Marca la casilla para confirmar.");
  const { data, error } = await sb.from("citas").delete().eq("id", id).select("id");
  if (error || !data?.length) return volver(l, "citas", "error", error?.message ?? "No se encontró la cita.");
  return volver(l, "citas", "citaEliminada");
}

// ---------------- Cuentas y perfiles ----------------
import { getDictionary } from "@/lib/i18n";
import { fusionarOtras, limpiarTexto, opcionesDelCatalogo, PREFIJO_PROPIA, MAX_PROPIAS } from "@/lib/opciones";

// Edita el nombre de cualquier persona y, si es profesional, sus atenciones y áreas de especialidad.
export async function editarPerfilAdmin(lang: string, formData: FormData) {
  const { sb, l } = await soloSuperadmin(lang);
  const usuario = texto(formData.get("usuario"));
  const nombre = texto(formData.get("nombre")).trim().slice(0, 120);
  if (!usuario) return volver(l, "usuarios", "error", "Datos incompletos.");

  const { data: perfil } = await sb.from("perfiles").select("id, rol_principal, roles_adicionales").eq("id", usuario).maybeSingle();
  if (!perfil) return volver(l, "usuarios", "error", "Esa persona no tiene perfil.");
  const { error: e1 } = await sb.from("perfiles").update({ nombre: nombre || null }).eq("id", usuario);
  if (e1) return volver(l, "usuarios", "error", e1.message);

  const esProfesional = [perfil.rol_principal, ...(perfil.roles_adicionales ?? [])].includes("profesional");
  if (esProfesional && formData.has("edita_opciones")) {
    const catalogo = opcionesDelCatalogo(getDictionary(isLocale(l) ? l : "es"));
    const procesar = (campo: string, campoPropias: string, campoOtras: string, predefinidas: { id: string; texto: string }[]) => {
      const propias = [...new Set(formData.getAll(campoPropias).map((x) => limpiarTexto(String(x))).filter(Boolean))].slice(0, MAX_PROPIAS);
      const marcadas = formData
        .getAll(campo)
        .map(String)
        .filter(
          (id) =>
            predefinidas.some((o) => o.id === id) ||
            (id.startsWith(PREFIJO_PROPIA) && propias.includes(id.slice(PREFIJO_PROPIA.length))),
        );
      return fusionarOtras(propias, marcadas, texto(formData.get(campoOtras)), predefinidas);
    };
    const at = procesar("atenciones", "propias_atenciones", "otras_atenciones", catalogo.atenciones);
    const ar = procesar("especialidades", "propias_especialidades", "otras_especialidades", catalogo.especialidades);
    const { error: e2 } = await sb.from("perfiles_profesionales").upsert({
      id: usuario,
      atenciones: at.marcadas,
      especialidades: ar.marcadas,
      atenciones_otras: at.propias,
      especialidades_otras: ar.propias,
      actualizado_en: new Date().toISOString(),
    });
    if (e2) return volver(l, "usuarios", "error", e2.message);
  }
  return volver(l, "usuarios", "perfilGuardado");
}
