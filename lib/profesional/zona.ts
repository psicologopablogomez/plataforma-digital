// Fechas y horas en la ZONA HORARIA DEL PROFESIONAL (no la del navegador ni la del servidor).
// Las citas se guardan como instantes (UTC) y aquí se convierten a "fecha de pared" y viceversa.
// Un "día" se representa como texto "YYYY-MM-DD".

export const zonaDelNavegador = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function zonasDisponibles(): string[] {
  try {
    const lista = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (lista?.length) return lista;
  } catch {
    // se usa la lista de respaldo
  }
  return [zonaDelNavegador()];
}

export const zonaValida = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const z = (n: number) => String(n).padStart(2, "0");

function partes(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = Number(p.value);
  return o;
}

// Diferencia (ms) entre la hora de pared en la zona y UTC en ese instante.
function desfase(ms: number, tz: string) {
  const base = Math.floor(ms / 1000) * 1000;
  const p = partes(base, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - base;
}

// "2026-12-14" + "10:30" en la zona tz  ->  instante real
export function paredAUtc(dia: string, hora: string, tz: string): Date {
  const [y, m, d] = dia.split("-").map(Number);
  const [h, mi] = hora.split(":").map(Number);
  const supuesto = Date.UTC(y, m - 1, d, h, mi);
  let t = supuesto - desfase(supuesto, tz);
  t = supuesto - desfase(t, tz); // segunda pasada: cambios de horario de verano
  return new Date(t);
}

export function claveDia(instante: string | Date, tz: string): string {
  const p = partes(new Date(instante).getTime(), tz);
  return `${p.year}-${z(p.month)}-${z(p.day)}`;
}

export function horaEnZona(instante: string | Date, tz: string): string {
  const p = partes(new Date(instante).getTime(), tz);
  return `${z(p.hour)}:${z(p.minute)}`;
}

export const hoyEn = (tz: string) => claveDia(new Date(), tz);

export function sumarDias(dia: string, n: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  const f = new Date(Date.UTC(y, m - 1, d + n));
  return `${f.getUTCFullYear()}-${z(f.getUTCMonth() + 1)}-${z(f.getUTCDate())}`;
}

// 0 = lunes ... 6 = domingo
export function diaDeSemana(dia: string): number {
  const [y, m, d] = dia.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export const inicioDeSemana = (dia: string) => sumarDias(dia, -diaDeSemana(dia));
export const inicioDeMes = (dia: string) => `${dia.slice(0, 7)}-01`;

export function sumarMeses(dia: string, n: number): string {
  const [y, m] = dia.split("-").map(Number);
  const f = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${f.getUTCFullYear()}-${z(f.getUTCMonth() + 1)}-01`;
}

// Rango [desde, hasta) en instantes reales que cubre los días desde "primero" hasta antes de "despues"
export const rangoDeDias = (primero: string, despues: string, tz: string) => ({
  desde: paredAUtc(primero, "00:00", tz).toISOString(),
  hasta: paredAUtc(despues, "00:00", tz).toISOString(),
});

// Formatos legibles (los días se formatean en UTC porque ya son fechas de pared)
export function formatoDia(dia: string, idioma: string, opciones: Intl.DateTimeFormatOptions) {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(idioma, { ...opciones, timeZone: "UTC" });
}

export function formatoHora(instante: string | Date, tz: string, idioma: string) {
  return new Date(instante).toLocaleTimeString(idioma, { timeZone: tz, hour: "2-digit", minute: "2-digit" });
}

export function formatoHoraTexto(hora: string, idioma: string) {
  const [h, m] = hora.split(":").map(Number);
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString(idioma, { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
}

export const minutosEntre = (a: string, b: string) =>
  Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));
