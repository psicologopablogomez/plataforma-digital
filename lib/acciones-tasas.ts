"use server";

import { obtenerTasas, type InfoTasas } from "@/lib/pagos/tasas";

// Para que los paneles (en el navegador) muestren precios con la misma tasa que usa el servidor.
export async function tasasActuales(): Promise<InfoTasas> {
  return obtenerTasas();
}
