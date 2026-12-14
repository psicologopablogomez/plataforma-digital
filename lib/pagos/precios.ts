// Precios de sesiones y planes. Se usa en el navegador (para mostrar) y en el servidor (para cobrar:
// allí SIEMPRE se recalcula, nunca se confía en lo que mande el navegador).
// Regla: sesión individual = misma tarifa que la primera cita; plan de 4 = -5 %; plan de 8 = -10 %.
export type Moneda = "COP" | "AUD" | "USD";
export type Producto = "sesion" | "plan4" | "plan8" | "token";

export const MONEDAS: readonly Moneda[] = ["COP", "AUD", "USD"];
// Las tres opciones de sesiones que se muestran como tarjetas. El token de escucha breve se vende aparte.
export const PRODUCTOS: readonly Producto[] = ["sesion", "plan4", "plan8"];

const PRECIO_SESION: Record<Moneda, number> = { COP: 100000, AUD: 45, USD: 25 };
// Token de escucha breve: 10.000 COP. Los equivalentes en AUD y USD son valores fijos aproximados
// (revisarlos cada tanto, o conectarlos a una tasa de cambio más adelante).
export const PRECIO_TOKEN: Record<Moneda, number> = { COP: 10000, AUD: 4, USD: 3 };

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

export function cotizar(producto: Producto, moneda: Moneda): Cotizacion {
  const { sesiones, descuento } = PLANES[producto];
  const original = redondear((producto === "token" ? PRECIO_TOKEN[moneda] : PRECIO_SESION[moneda]) * sesiones);
  const total = redondear(original * (1 - descuento / 100));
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
