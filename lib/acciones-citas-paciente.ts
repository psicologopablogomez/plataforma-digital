"use server";

import { obtenerContexto, type Contexto } from "@/lib/auth";
import { cancelarReserva, calConfigurado, crearReserva, duracionesDeTipo, horariosLibres, reprogramarReserva } from "@/lib/cal";
import { clienteAdmin } from "@/lib/supabase/admin";
import { zonaValida } from "@/lib/profesional/zona";

// Acciones del paciente sobre sus citas. Usan la llave secreta de Supabase y la de Cal.com, así que CADA una
// comprueba en el servidor quién llama, que la cita sea suya y las reglas (saldo, 24 horas, 2 reprogramaciones).
// Las horas límite se calculan aquí con el reloj del servidor, nunca con lo que mande el navegador.

export type CodigoCita =
  | "ok"
  | "sinPermiso"
  | "sinSaldo"
  | "sinProfesional"
  | "noConfigurado"
  | "consentimiento"
  | "fueraDePlazo"
  | "sinReprogramaciones"
  | "horarioNoDisponible"
  | "noEncontrada"
  | "otro";
export type ResultadoCita = { codigo: CodigoCita; horarios?: string[]; profesionalId?: string; detalle?: string };

const HORA = 3600000;
const PLAZO_HORAS = 24;
const MAX_REPROGRAMACIONES = 2;

async function llamante(): Promise<Contexto | null> {
  const ctx = await obtenerContexto();
  return ctx && ctx.activo && !ctx.debeCambiarClave && ctx.roles.includes("paciente") ? ctx : null;
}

const fechaValida = (v: string) => /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) && !Number.isNaN(new Date(v).getTime());

// Profesional con el que reserva el paciente (uno de los suyos, sin alta) y su tipo de cita de Cal.com.
async function profesionalDelPaciente(ctx: Contexto, profesionalId?: string) {
  const sb = clienteAdmin();
  const { data: asignados } = await sb
    .from("asignaciones")
    .select("profesional_id")
    .eq("paciente_id", ctx.id)
    .is("alta_en", null);
  const ids = (asignados ?? []).map((a) => a.profesional_id as string);
  const id = profesionalId ? (ids.includes(profesionalId) ? profesionalId : null) : (ids[0] ?? null);
  if (!id) return null;
  const [cal, pro] = await Promise.all([
    sb.from("profesionales_cal").select("event_type_id").eq("profesional_id", id).maybeSingle(),
    sb.from("perfiles_profesionales").select("enlace_meet").eq("id", id).maybeSingle(),
  ]);
  return {
    id,
    eventTypeId: (cal.data?.event_type_id as number | undefined) ?? null,
    meetPorDefecto: (pro.data?.enlace_meet as string | null | undefined) ?? null,
  };
}

async function consentimientoAceptado(id: string) {
  const { data } = await clienteAdmin().from("perfiles").select("consentimiento_en").eq("id", id).maybeSingle();
  return Boolean(data?.consentimiento_en);
}

const nombreDe = (ctx: Contexto) => ctx.nombre?.trim() || ctx.correo.split("@")[0];

async function avisarProfesional(profesional: string, tipo: string, ctx: Contexto, inicio: string) {
  await clienteAdmin()
    .from("avisos")
    .insert({ usuario_id: profesional, tipo, datos: { paciente: nombreDe(ctx), inicio } });
}

// ---------------- Horarios libres ----------------

export async function obtenerHorarios(desde: string, dias: number, zona: string, profesionalId?: string): Promise<ResultadoCita> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };
  if (!calConfigurado()) return { codigo: "noConfigurado" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !zonaValida(zona)) return { codigo: "otro" };
  const n = Math.min(Math.max(Math.floor(dias) || 7, 1), 14);

  const pro = await profesionalDelPaciente(ctx, profesionalId);
  if (!pro) return { codigo: "sinProfesional" };
  if (!pro.eventTypeId) return { codigo: "noConfigurado" };

  const hasta = new Date(`${desde}T00:00:00Z`);
  hasta.setUTCDate(hasta.getUTCDate() + n);
  const r = await horariosLibres(pro.eventTypeId, desde, hasta.toISOString().slice(0, 10), zona);
  if (!r.ok) return { codigo: "otro", detalle: r.mensaje };
  const limite = Date.now() + 60000;
  return { codigo: "ok", profesionalId: pro.id, horarios: r.datos.filter((h) => new Date(h).getTime() > limite).slice(0, 400) };
}

// ---------------- Agendar ----------------

// Con loteServicio se agenda un servicio ya pagado (usa ESE crédito, con el profesional y la duración del
// servicio). Sin él, se agenda una sesión individual con el saldo normal.
export async function agendarCita(inicio: string, zona: string, idioma: string, profesionalId?: string, loteServicio?: string): Promise<ResultadoCita> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };
  if (!calConfigurado()) return { codigo: "noConfigurado" };
  if (!fechaValida(inicio) || new Date(inicio).getTime() <= Date.now() || !zonaValida(zona)) return { codigo: "otro" };
  if (!(await consentimientoAceptado(ctx.id))) return { codigo: "consentimiento" };

  const sb = clienteAdmin();
  let duracionServicio: number | null = null;
  let profesionalElegido = profesionalId;
  if (loteServicio) {
    if (!/^[0-9a-f-]{36}$/i.test(loteServicio)) return { codigo: "otro" };
    const { data: l } = await sb
      .from("lotes_sesiones")
      .select("profesional_id, servicio_duracion, servicio_nombre")
      .eq("id", loteServicio)
      .eq("paciente_id", ctx.id)
      .maybeSingle();
    if (!l?.servicio_nombre || !l.profesional_id) return { codigo: "noEncontrada" };
    profesionalElegido = l.profesional_id as string;
    duracionServicio = (l.servicio_duracion as number | null) ?? null;
  }

  const pro = await profesionalDelPaciente(ctx, profesionalElegido);
  if (!pro) return { codigo: "sinProfesional" };
  if (!pro.eventTypeId) return { codigo: "noConfigurado" };

  // 1) Se aparta 1 sesión (o 1 cita del servicio) de forma atómica. Sin saldo no se reserva nada.
  const { data: lote, error: e1 } = loteServicio
    ? await sb.rpc("consumir_servicio", { p_paciente: ctx.id, p_lote: loteServicio })
    : await sb.rpc("consumir_sesion", { p_paciente: ctx.id });
  if (e1) return { codigo: "otro", detalle: e1.message };
  if (!lote) return { codigo: "sinSaldo" };
  const devolver = () => sb.rpc("devolver_sesion", { p_lote: lote, p_paciente: ctx.id });

  // 2) Se reserva en Cal.com. Si falla, la sesión vuelve al saldo.
  // Si el servicio dura distinto a la cita normal y el tipo de cita lo admite, se reserva con esa duración.
  let duracion: number | undefined;
  if (duracionServicio) {
    const d = await duracionesDeTipo(pro.eventTypeId);
    if (d.normal !== duracionServicio && d.opciones.includes(duracionServicio)) duracion = duracionServicio;
  }
  const reserva = await crearReserva({
    eventTypeId: pro.eventTypeId,
    inicio: new Date(inicio).toISOString(),
    nombre: nombreDe(ctx),
    correo: ctx.correo,
    zona,
    idioma: idioma === "en" ? "en" : "es",
    duracion,
  });
  if (!reserva.ok) {
    await devolver();
    return { codigo: reserva.estado >= 400 && reserva.estado < 500 ? "horarioNoDisponible" : "otro", detalle: reserva.mensaje };
  }

  // 3) Se guarda la cita. Si falla, se deshace la reserva y la sesión vuelve al saldo.
  const { error: e3 } = await sb.from("citas").insert({
    profesional_id: pro.id,
    paciente_id: ctx.id,
    inicio: reserva.datos.inicio,
    fin: reserva.datos.fin,
    tipo: "sesion",
    estado: "programada",
    pago_estado: "pagado",
    enlace_meet: reserva.datos.enlaceMeet ?? pro.meetPorDefecto,
    cal_uid: reserva.datos.uid,
    lote_id: lote,
  });
  if (e3) {
    await cancelarReserva(reserva.datos.uid, "Error al guardar la cita");
    await devolver();
    return { codigo: "otro", detalle: e3.message };
  }
  await avisarProfesional(pro.id, "cita_creada", ctx, reserva.datos.inicio);
  return { codigo: "ok" };
}

// ---------------- Reprogramar (máximo 2, hasta 24 horas antes) ----------------

export async function reprogramarCita(citaId: string, nuevoInicio: string): Promise<ResultadoCita> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };
  if (!calConfigurado()) return { codigo: "noConfigurado" };
  if (!fechaValida(nuevoInicio) || new Date(nuevoInicio).getTime() <= Date.now()) return { codigo: "otro" };

  const sb = clienteAdmin();
  const { data: cita } = await sb
    .from("citas")
    .select("id, profesional_id, inicio, estado, cal_uid, reprogramaciones")
    .eq("id", citaId)
    .eq("paciente_id", ctx.id)
    .maybeSingle();
  if (!cita || cita.estado !== "programada" || !cita.cal_uid) return { codigo: "noEncontrada" };
  if (new Date(cita.inicio as string).getTime() - Date.now() < PLAZO_HORAS * HORA) return { codigo: "fueraDePlazo" };
  if ((cita.reprogramaciones as number) >= MAX_REPROGRAMACIONES) return { codigo: "sinReprogramaciones" };

  const r = await reprogramarReserva(cita.cal_uid as string, new Date(nuevoInicio).toISOString());
  if (!r.ok) return { codigo: r.estado >= 400 && r.estado < 500 ? "horarioNoDisponible" : "otro", detalle: r.mensaje };

  const cambios: Record<string, unknown> = {
    inicio: r.datos.inicio,
    fin: r.datos.fin,
    cal_uid: r.datos.uid,
    reprogramaciones: (cita.reprogramaciones as number) + 1,
  };
  if (r.datos.enlaceMeet) cambios.enlace_meet = r.datos.enlaceMeet;
  const { data, error } = await sb
    .from("citas")
    .update(cambios)
    .eq("id", citaId)
    .eq("reprogramaciones", cita.reprogramaciones as number)
    .select("id");
  if (error || !data?.length) return { codigo: "otro", detalle: error?.message ?? "No se pudo guardar el cambio." };
  await avisarProfesional(cita.profesional_id as string, "cita_cambiada", ctx, r.datos.inicio);
  return { codigo: "ok" };
}

// ---------------- Cancelar ----------------
// Con más de 24 horas: el paciente elige entre saldo a favor o reembolso. Con menos: no hay reembolso ni saldo.

export async function cancelarCita(citaId: string, opcion: "saldo" | "reembolso"): Promise<ResultadoCita> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso" };

  const sb = clienteAdmin();
  const { data: cita } = await sb
    .from("citas")
    .select("id, profesional_id, inicio, estado, cal_uid, lote_id")
    .eq("id", citaId)
    .eq("paciente_id", ctx.id)
    .maybeSingle();
  if (!cita || cita.estado !== "programada") return { codigo: "noEncontrada" };

  const conPlazo = new Date(cita.inicio as string).getTime() - Date.now() > PLAZO_HORAS * HORA;
  const tieneSaldo = Boolean(cita.lote_id);
  // Una cita que no se pagó con saldo (la creó el profesional) se cancela sin devolución.
  const tipo = !tieneSaldo ? null : !conPlazo ? "sin_reembolso" : opcion === "reembolso" ? "reembolso" : "saldo";

  if (cita.cal_uid) {
    if (!calConfigurado()) return { codigo: "noConfigurado" };
    const r = await cancelarReserva(cita.cal_uid as string, "Cancelada por el paciente desde Mi espacio");
    if (!r.ok && r.estado !== 404) return { codigo: "otro", detalle: r.mensaje };
  }

  const { data, error } = await sb
    .from("citas")
    .update({
      estado: "cancelada",
      cancelada_en: new Date().toISOString(),
      cancelacion_tipo: tipo,
      reembolso_estado: tipo === "reembolso" ? "pendiente" : null,
    })
    .eq("id", citaId)
    .eq("estado", "programada")
    .select("id");
  if (error || !data?.length) return { codigo: "otro", detalle: error?.message ?? "La cita ya había cambiado." };

  if (tipo === "saldo") await sb.rpc("devolver_sesion", { p_lote: cita.lote_id, p_paciente: ctx.id });
  await avisarProfesional(cita.profesional_id as string, "cita_cancelada", ctx, cita.inicio as string);
  return { codigo: "ok" };
}

// ---------------- Servicios para elegir al agendar ----------------

export type ServicioProfesional = {
  profesionalId: string;
  profesional: string;
  indice: number;
  nombre: string;
  duracion: number;
  precio: number | null;
  moneda: string;
};

// Servicios APROBADOS del profesional del paciente (los que están en su perfil). Los cuatro estándar de
// Senderomente no salen de aquí: son iguales para todos. El paciente no lee el perfil del profesional
// directamente, así que se entrega solo nombre, duración y precio.
export async function serviciosDelProfesional(): Promise<{ codigo: CodigoCita; servicios: ServicioProfesional[] }> {
  const ctx = await llamante();
  if (!ctx) return { codigo: "sinPermiso", servicios: [] };
  const sb = clienteAdmin();
  // De TODOS sus profesionales (sin alta), cada servicio con el nombre de quien lo ofrece.
  const { data: asig } = await sb.from("asignaciones").select("profesional_id").eq("paciente_id", ctx.id).is("alta_en", null);
  const ids = (asig ?? []).map((a) => a.profesional_id as string);
  if (ids.length === 0) return { codigo: "ok", servicios: [] };
  const [perfiles, datos] = await Promise.all([
    sb.from("perfiles").select("id, nombre").in("id", ids),
    sb.from("perfiles_profesionales").select("id, servicios, moneda").in("id", ids),
  ]);
  const nombres = new Map((perfiles.data ?? []).map((p) => [p.id as string, ((p.nombre as string | null) ?? "").trim()]));
  const servicios: ServicioProfesional[] = [];
  for (const d of datos.data ?? []) {
    const lista = Array.isArray(d.servicios) ? (d.servicios as { nombre?: unknown; duracion?: unknown; precio?: unknown }[]) : [];
    const moneda = typeof d.moneda === "string" ? d.moneda : "USD";
    lista.forEach((s, indice) => {
      const nombre = typeof s.nombre === "string" ? s.nombre.slice(0, 80) : "";
      const duracion = Number(s.duracion) || 0;
      if (!nombre || duracion <= 0) return;
      servicios.push({
        profesionalId: d.id as string,
        profesional: nombres.get(d.id as string) ?? "",
        indice,
        nombre,
        duracion,
        precio: typeof s.precio === "number" ? s.precio : null,
        moneda,
      });
    });
  }
  return { codigo: "ok", servicios };
}
