import "server-only";

// Cliente mínimo de la API v2 de Cal.com. SOLO en el servidor: la llave (CAL_API_KEY) nunca va al navegador.
// Cada llamada indica su versión de API porque Cal.com usa una distinta por endpoint.
const BASE = "https://api.cal.com/v2";
const VERSION_RESERVAS = "2026-02-25";
const VERSION_HORARIOS = "2024-09-04";

export type ReservaCal = { uid: string; inicio: string; fin: string; enlaceMeet: string | null };
export type RespuestaCal<T> = { ok: true; datos: T } | { ok: false; estado: number; mensaje: string };

export const calConfigurado = () => Boolean(process.env.CAL_API_KEY);

async function llamar(
  metodo: "GET" | "POST",
  ruta: string,
  version: string,
  opciones: { cuerpo?: unknown; consulta?: Record<string, string> } = {},
): Promise<RespuestaCal<unknown>> {
  const llave = process.env.CAL_API_KEY;
  if (!llave) return { ok: false, estado: 0, mensaje: "Falta CAL_API_KEY en el servidor." };
  const url = new URL(BASE + ruta);
  for (const [k, v] of Object.entries(opciones.consulta ?? {})) url.searchParams.set(k, v);
  try {
    const r = await fetch(url, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${llave}`,
        "cal-api-version": version,
        ...(opciones.cuerpo ? { "Content-Type": "application/json" } : {}),
      },
      body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined,
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    const texto = await r.text();
    let json: unknown = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      // respuesta que no es JSON
    }
    if (!r.ok) {
      const m = (json as { error?: { message?: string }; message?: string } | null);
      return { ok: false, estado: r.status, mensaje: (m?.error?.message ?? m?.message ?? texto).toString().slice(0, 300) };
    }
    return { ok: true, datos: (json as { data?: unknown } | null)?.data ?? null };
  } catch (e) {
    return { ok: false, estado: 0, mensaje: e instanceof Error ? e.message : "No se pudo conectar con Cal.com." };
  }
}

const esHttps = (v: unknown): v is string => typeof v === "string" && /^https:\/\/\S+$/i.test(v);

// Convierte la respuesta de una reserva. El enlace de Meet puede venir en "location" o en
// "metadata.videoCallUrl" según la configuración del tipo de cita (se prueban los dos sitios).
function leerReserva(d: unknown): ReservaCal | null {
  const o = d as Record<string, unknown> | null;
  if (!o || typeof o.uid !== "string" || typeof o.start !== "string" || typeof o.end !== "string") return null;
  const meta = (o.metadata ?? {}) as Record<string, unknown>;
  const enlace = [o.location, o.meetingUrl, meta.videoCallUrl].find(esHttps) ?? null;
  return { uid: o.uid, inicio: new Date(o.start).toISOString(), fin: new Date(o.end).toISOString(), enlaceMeet: enlace };
}

// Horarios libres de un tipo de cita, como instantes UTC (ISO).
export async function horariosLibres(eventTypeId: number, desde: string, hasta: string, zona: string): Promise<RespuestaCal<string[]>> {
  const r = await llamar("GET", "/slots", VERSION_HORARIOS, {
    consulta: { eventTypeId: String(eventTypeId), start: desde, end: hasta, timeZone: zona },
  });
  if (!r.ok) return r;
  const porDia = (r.datos ?? {}) as Record<string, unknown[]>;
  const lista: string[] = [];
  for (const dia of Object.values(porDia)) {
    for (const h of Array.isArray(dia) ? dia : []) {
      const inicio = typeof h === "string" ? h : (h as { start?: string })?.start;
      const f = inicio ? new Date(inicio) : null;
      if (f && !Number.isNaN(f.getTime())) lista.push(f.toISOString());
    }
  }
  return { ok: true, datos: [...new Set(lista)].sort() };
}

export async function crearReserva(datos: {
  eventTypeId: number;
  inicio: string;
  nombre: string;
  correo: string;
  zona: string;
  idioma: "es" | "en";
  // Duración distinta a la normal del tipo de cita (solo si ese tipo la admite; ver duracionesDeTipo).
  duracion?: number;
}): Promise<RespuestaCal<ReservaCal>> {
  const r = await llamar("POST", "/bookings", VERSION_RESERVAS, {
    cuerpo: {
      start: datos.inicio,
      eventTypeId: datos.eventTypeId,
      ...(datos.duracion ? { lengthInMinutes: datos.duracion } : {}),
      attendee: { name: datos.nombre, email: datos.correo, timeZone: datos.zona, language: datos.idioma },
      metadata: { origen: "senderomente" },
    },
  });
  if (!r.ok) return r;
  const reserva = leerReserva(r.datos);
  return reserva ? { ok: true, datos: reserva } : { ok: false, estado: 502, mensaje: "Respuesta inesperada de Cal.com." };
}

export async function reprogramarReserva(uid: string, inicio: string): Promise<RespuestaCal<ReservaCal>> {
  const r = await llamar("POST", `/bookings/${encodeURIComponent(uid)}/reschedule`, VERSION_RESERVAS, {
    cuerpo: { start: inicio, reschedulingReason: "Reprogramada por el paciente desde Mi espacio" },
  });
  if (!r.ok) return r;
  const reserva = leerReserva(r.datos);
  return reserva ? { ok: true, datos: reserva } : { ok: false, estado: 502, mensaje: "Respuesta inesperada de Cal.com." };
}

export async function cancelarReserva(uid: string, motivo: string): Promise<RespuestaCal<null>> {
  const r = await llamar("POST", `/bookings/${encodeURIComponent(uid)}/cancel`, VERSION_RESERVAS, {
    cuerpo: { cancellationReason: motivo.slice(0, 200) },
  });
  return r.ok ? { ok: true, datos: null } : r;
}

// Duraciones que admite un tipo de cita: la normal y, si las tiene, las opciones. Si no se puede
// consultar, se devuelve vacío y la reserva usa la duración normal del tipo.
export async function duracionesDeTipo(eventTypeId: number): Promise<{ normal: number | null; opciones: number[] }> {
  const r = await llamar("GET", `/event-types/${eventTypeId}`, "2024-06-14");
  if (!r.ok) return { normal: null, opciones: [] };
  const o = (r.datos ?? {}) as { lengthInMinutes?: unknown; lengthInMinutesOptions?: unknown };
  const normal = typeof o.lengthInMinutes === "number" ? o.lengthInMinutes : null;
  const opciones = Array.isArray(o.lengthInMinutesOptions) ? o.lengthInMinutesOptions.filter((n): n is number => typeof n === "number") : [];
  return { normal, opciones };
}
