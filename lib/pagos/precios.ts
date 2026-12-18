// Precios de sesiones y planes. Se usa en el navegador (para mostrar) y en el servidor (para cobrar:
// allí SIEMPRE se recalcula, nunca se confía en lo que mande el navegador).
// Regla: sesión individual = misma tarifa que la primera cita; plan de 4 = -5 %; plan de 8 = -10 %.
// BASE: los precios se definen en pesos colombianos (COP). Los de AUD y USD se calculan con una tasa de
// cambio automática (ver lib/pagos/tasas.ts); si la tasa no se puede obtener, se usa una de respaldo.
export type Moneda = "COP" | "AUD" | "USD";
export type Producto = "sesion" | "plan4" | "plan8" | "token";

export const MONEDAS: readonly Moneda[] = ["COP", "AUD", "USD"];
// Las tres opciones de sesiones que se muestran como tarjetas. El token de escucha breve se vende aparte.
export const PRODUCTOS: readonly Producto[] = ["sesion", "plan4", "plan8"];

export const PRECIO_SESION_COP = 100000;
// Token de escucha breve: 10.000 COP.
export const PRECIO_TOKEN_COP = 10000;

// Tasa: cuántas unidades de la moneda se obtienen por 1 peso colombiano.
export type Tasas = { AUD: number; USD: number };
// Respaldo (equivale a los precios fijos que se usaban antes: 45 AUD y 25 USD por 100.000 COP).
export const TASAS_RESPALDO: Tasas = { AUD: 0.00045, USD: 0.00025 };

// Redondeo de los montos en dólares: a 0,50 si son de 20 o más; a 0,05 si son menores.
function redondearDolares(n: number) {
  const paso = n >= 20 ? 0.5 : 0.05;
  return Math.round(Math.round(n / paso) * paso * 100) / 100;
}

// Convierte un monto entre dos monedas pasando por pesos (la base).
export function convertir(monto: number, de: Moneda, a: Moneda, tasas: Tasas = TASAS_RESPALDO): number {
  if (de === a) return monto;
  const cop = de === "COP" ? monto : monto / tasas[de];
  return a === "COP" ? Math.round(cop) : Math.round(cop * tasas[a] * 100) / 100;
}

// Convierte un valor en pesos a la moneda pedida con la tasa dada.
export function desdeCOP(cop: number, moneda: Moneda, tasas: Tasas = TASAS_RESPALDO): number {
  return moneda === "COP" ? cop : redondearDolares(cop * tasas[moneda]);
}

const PLANES: Record<Producto, { sesiones: number; descuento: number }> = {
  token: { sesiones: 1, descuento: 0 },
  sesion: { sesiones: 1, descuento: 0 },
  plan4: { sesiones: 4, descuento: 5 },
  plan8: { sesiones: 8, descuento: 10 },
};

export const VIGENCIA_MESES = 6;

export const esMoneda = (v: unknown): v is Moneda => MONEDAS.includes(v as Moneda);
export const esProducto = (v: unknown): v is Producto => PRODUCTOS.includes(v as Producto) || v === "token";

export type Cotizacion = {
  producto: Producto;
  moneda: Moneda;
  sesiones: number;
  original: number;
  descuentoPct: number;
  ahorro: number;
  total: number;
};

const redondear = (n: number) => Math.round(n * 100) / 100;

export function cotizar(producto: Producto, moneda: Moneda, tasas: Tasas = TASAS_RESPALDO): Cotizacion {
  const { sesiones, descuento } = PLANES[producto];
  // Se calcula en pesos y se convierte al final, para que cada moneda quede coherente con la de pesos.
  const originalCOP = (producto === "token" ? PRECIO_TOKEN_COP : PRECIO_SESION_COP) * sesiones;
  const totalCOP = redondear(originalCOP * (1 - descuento / 100));
  const original = desdeCOP(originalCOP, moneda, tasas);
  const total = desdeCOP(totalCOP, moneda, tasas);
  return { producto, moneda, sesiones, original, descuentoPct: descuento, ahorro: redondear(original - total), total };
}

export const monedaPorZona = (zona: string): Moneda =>
  zona.startsWith("America/Bogota") ? "COP" : zona.startsWith("Australia/") ? "AUD" : "USD";

export const formatoMonto = (monto: number, moneda: Moneda, idioma: string) =>
  new Intl.NumberFormat(idioma === "es" ? "es-CO" : "en-AU", {
    style: "currency",
    currency: moneda,
    maximumFractionDigits: moneda === "COP" ? 0 : 2,
  }).format(monto);
