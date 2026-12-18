import "server-only";
import { TASAS_RESPALDO, type Tasas } from "@/lib/pagos/precios";

// Tasa de cambio automática con base en pesos colombianos (COP). Fuente pública sin llave:
// ExchangeRate-API (https://www.exchangerate-api.com), que se actualiza una vez al día.
// No se envía ningún dato de personas: solo se pide la tasa. Se guarda 6 horas en caché del servidor.
export type InfoTasas = { tasas: Tasas; fecha: string | null; automatica: boolean };

const FUENTE = "https://open.er-api.com/v6/latest/COP";
// Una tasa muy lejos del respaldo es señal de un error de la fuente: se descarta.
const dentroDeLoNormal = (v: unknown, base: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > base * 0.6 && v < base * 1.6;

export async function obtenerTasas(): Promise<InfoTasas> {
  try {
    const r = await fetch(FUENTE, { next: { revalidate: 21600 }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string };
    const aud = j.rates?.AUD;
    const usd = j.rates?.USD;
    if (j.result !== "success" || !dentroDeLoNormal(aud, TASAS_RESPALDO.AUD) || !dentroDeLoNormal(usd, TASAS_RESPALDO.USD)) {
      throw new Error("respuesta inesperada");
    }
    return { tasas: { AUD: aud, USD: usd }, fecha: j.time_last_update_utc ?? null, automatica: true };
  } catch {
    return { tasas: TASAS_RESPALDO, fecha: null, automatica: false };
  }
}
