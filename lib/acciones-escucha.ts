"use server";

import { obtenerContexto, type Contexto } from "@/lib/auth";
import { MINUTOS_ESCUCHA, MINUTOS_PARA_ENTRAR, MINUTOS_VIGENCIA_SOLICITUD, semanaColombia } from "@/lib/escucha/semana";
import { clienteAdmin } from "@/lib/supabase/admin";

// Escucha breve (10 minutos, por chat o por llamada). Estas acciones usan la llave secreta, así que cada una
// comprueba en el servidor quién llama, que la relación paciente-profesional exista y todas las reglas
// (disponibilidad, token, duración). Los relojes son los del servidor, nunca los del navegador.

export type CodigoEscucha =
  | "ok"
  | "sinPermiso"
  | "consentimiento"
  | "sinProfesional"
  | "noDisponible"
  | "sinTokens"
  | "sinMeet"
  | "yaHayUna"
  | "noEncontrada"
  | "otro";
export type ResultadoEscucha = { codigo: CodigoEscucha; id?: string; detalle?: string };

const MIN = 60000;

async function comoPaciente(): Promise<Contexto | null> {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave && ctx.roles.includes("paciente") ? ctx : null;
}
async function comoProfesional(): Promise<Contexto | null> {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave && ctx.roles.includes("profesional") ? ctx : null;
}

// Cierra lo que ya venció: solicitudes sin respuesta y sesiones cuyos 10 minutos terminaron.
async function cerrarVencidas() {
  const sb = clienteAdmin();
  const ahora = Date.now();
  await sb
    .from("escuchas")
    .update({ estado: "expirada" })
    .eq("estado", "solicitada")
    .lt("creado_en", new Date(ahora - MINUTOS_VIGENCIA_SOLICITUD * MIN).toISOString());
  await sb
    .from("escuchas")
    .update({ estado: "expirada" })
    .eq("estado", "aceptada")
    .lt("aceptada_en", new Date(ahora - MINUTOS_PARA_ENTRAR * MIN).toISOString());
  await sb.from("escuchas").update({ estado: "finalizada" }).eq("estado", "en_curso").lt("fin_en", new Date(ahora).toISOString());
}

async function hayTokenDisponible(paciente: string) {
  const sb = clienteAdmin();
  const { data: gratis } = await sb
    .from("tokens_gratis_usados")
    .select("semana")
    .eq("paciente_id", paciente)
    .eq("semana", semanaColombia().lunes)
    .maybeSingle();
  if (!gratis) return true;
  const { count } = await sb
    .from("tokens_comprados")
    .select("id", { count: "exact", head: true })
    .eq("paciente_id", paciente)
    .is("usado_en", null);
  return (count ?? 0) > 0;
}

// Paciente: pide una escucha breve a uno de sus profesionales que esté disponible.
export async function pedirEscucha(modalidad: string, profesionalId?: string): Promise<ResultadoEscucha> {
  const ctx = await comoPaciente();
  if (!ctx) return { codigo: "sinPermiso" };
  if (modalidad !== "chat" && modalidad !== "llamada") return { codigo: "otro" };
  const sb = clienteAdmin();

  const { data: perfil } = await sb.from("perfiles").select("consentimiento_en").eq("id", ctx.id).maybeSingle();
  if (!perfil?.consentimiento_en) return { codigo: "consentimiento" };

  await cerrarVencidas();

  const { data: asignados } = await sb.from("asignaciones").select("profesional_id").eq("paciente_id", ctx.id).is("alta_en", null);
  let ids = (asignados ?? []).map((a) => a.profesional_id as string);
  if (profesionalId) ids = ids.filter((i) => i === profesionalId);
  if (ids.length === 0) return { codigo: "sinProfesional" };

  const { data: pros } = await sb.from("perfiles_profesionales").select("id, escucha_hasta, enlace_meet").in("id", ids);
  const ahoraIso = new Date().toISOString();
  const libre = (pros ?? []).find((p) => p.escucha_hasta && (p.escucha_hasta as string) > ahoraIso);
  if (!libre) return { codigo: "noDisponible" };
  if (modalidad === "llamada" && !(libre.enlace_meet as string | null)?.trim()) return { codigo: "sinMeet" };

  if (!(await hayTokenDisponible(ctx.id))) return { codigo: "sinTokens" };

  const { data, error } = await sb
    .from("escuchas")
    .insert({ paciente_id: ctx.id, profesional_id: libre.id, modalidad })
    .select("id")
    .single();
  if (error) return { codigo: error.code === "23505" ? "yaHayUna" : "otro", detalle: error.message };
  await sb.from("avisos").insert({
    usuario_id: libre.id,
    tipo: "escucha_solicitada",
    datos: { paciente: ctx.nombre?.trim() || ctx.correo.split("@")[0] },
  });
  return { codigo: "ok", id: data.id as string };
}

export async function cancelarSolicitudEscucha(id: string): Promise<ResultadoEscucha> {
  const ctx = await comoPaciente();
  if (!ctx) return { codigo: "sinPermiso" };
  const { data } = await clienteAdmin()
    .from("escuchas")
    .update({ estado: "cancelada" })
    .eq("id", id)
    .eq("paciente_id", ctx.id)
    .in("estado", ["solicitada", "aceptada"])
    .select("id");
  return data?.length ? { codigo: "ok" } : { codigo: "noEncontrada" };
}

// Profesional: acepta (queda esperando a que el paciente entre; aún no se gasta nada) o rechaza.
export async function responderEscucha(id: string, aceptar: boolean): Promise<ResultadoEscucha> {
  const ctx = await comoProfesional();
  if (!ctx) return { codigo: "sinPermiso" };
  const sb = clienteAdmin();
  await cerrarVencidas();

  if (!aceptar) {
    const { data } = await sb
      .from("escuchas")
      .update({ estado: "rechazada" })
      .eq("id", id)
      .eq("profesional_id", ctx.id)
      .in("estado", ["solicitada", "aceptada"])
      .select("id");
    return data?.length ? { codigo: "ok" } : { codigo: "noEncontrada" };
  }

  const { data: e } = await sb
    .from("escuchas")
    .select("id, paciente_id, modalidad")
    .eq("id", id)
    .eq("profesional_id", ctx.id)
    .eq("estado", "solicitada")
    .maybeSingle();
  if (!e) return { codigo: "noEncontrada" };

  // El paciente debe seguir asignado a este profesional.
  const { data: asig } = await sb
    .from("asignaciones")
    .select("paciente_id")
    .eq("profesional_id", ctx.id)
    .eq("paciente_id", e.paciente_id)
    .is("alta_en", null)
    .maybeSingle();
  if (!asig) return { codigo: "sinPermiso" };

  let meet: string | null = null;
  if (e.modalidad === "llamada") {
    const { data: pp } = await sb.from("perfiles_profesionales").select("enlace_meet").eq("id", ctx.id).maybeSingle();
    meet = (pp?.enlace_meet as string | null)?.trim() || null;
    if (!meet) return { codigo: "sinMeet" };
  }

  if (!(await hayTokenDisponible(e.paciente_id as string))) {
    await sb.from("escuchas").update({ estado: "cancelada" }).eq("id", id).eq("estado", "solicitada");
    return { codigo: "sinTokens" };
  }

  const { data: aceptada } = await sb
    .from("escuchas")
    .update({ estado: "aceptada", aceptada_en: new Date().toISOString(), enlace_meet: meet })
    .eq("id", id)
    .eq("estado", "solicitada")
    .select("id");
  if (!aceptada?.length) return { codigo: "noEncontrada" };
  await sb.from("avisos").insert({ usuario_id: e.paciente_id, tipo: "escucha_aceptada", datos: {} });
  return { codigo: "ok", id };
}

// Paciente: entra a la escucha aceptada. Solo ahora (con los dos presentes) empiezan los 10 minutos
// y se gasta el token.
export async function entrarEscucha(id: string): Promise<ResultadoEscucha> {
  const ctx = await comoPaciente();
  if (!ctx) return { codigo: "sinPermiso" };
  const sb = clienteAdmin();
  await cerrarVencidas();

  const inicio = new Date();
  const { data: abierta } = await sb
    .from("escuchas")
    .update({
      estado: "en_curso",
      inicio_en: inicio.toISOString(),
      fin_en: new Date(inicio.getTime() + MINUTOS_ESCUCHA * MIN).toISOString(),
    })
    .eq("id", id)
    .eq("paciente_id", ctx.id)
    .eq("estado", "aceptada")
    .select("id");
  if (!abierta?.length) return { codigo: "noEncontrada" };

  const { data: origen, error } = await sb.rpc("consumir_token_escucha", {
    p_paciente: ctx.id,
    p_semana: semanaColombia().lunes,
    p_escucha: id,
  });
  if (error || !origen) {
    // Sin token (lo usó en otro lado): no se atiende y no se cobra nada.
    await sb.from("escuchas").update({ estado: "cancelada" }).eq("id", id);
    return { codigo: "sinTokens" };
  }
  await sb.from("escuchas").update({ token_origen: origen }).eq("id", id);
  return { codigo: "ok", id };
}

// Cualquiera de los dos puede terminar la sesión antes de tiempo.
export async function finalizarEscucha(id: string): Promise<ResultadoEscucha> {
  const ctx = await obtenerContexto();
  if (!ctx || !ctx.activo || ctx.debeCambiarClave) return { codigo: "sinPermiso" };
  const { data } = await clienteAdmin()
    .from("escuchas")
    .update({ estado: "finalizada" })
    .eq("id", id)
    .eq("estado", "en_curso")
    .or(`paciente_id.eq.${ctx.id},profesional_id.eq.${ctx.id}`)
    .select("id");
  return data?.length ? { codigo: "ok" } : { codigo: "noEncontrada" };
}
