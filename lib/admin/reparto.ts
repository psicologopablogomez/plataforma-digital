// Cómo se reparte cada pago entre la plataforma, el costo de la tarjeta y el profesional.
// Las tarifas de tarjeta son una ESTIMACIÓN (Stripe Australia, diciembre de 2026): tarjeta australiana
// 1,65 % + AUD 0,30; tarjeta internacional 3,5 % + AUD 0,30, más 2 % si hay cambio de moneda.
// El valor real de cada cobro está en el panel de Stripe.

export const COMISION_PLATAFORMA = 15; // %

const TARJETA: Record<string, { pct: number; fijo: number }> = {
  AUD: { pct: 1.65, fijo: 0.3 },
  USD: { pct: 5.5, fijo: 0.2 }, // 0,30 AUD en dólares americanos, aproximado
  COP: { pct: 5.5, fijo: 690 }, // 0,30 AUD en pesos, aproximado
};

export function repartir(bruto: number, moneda: string, metodo: string, comisionPct: number) {
  const t = TARJETA[moneda];
  const tarjeta = metodo === "stripe" && t ? (bruto * t.pct) / 100 + t.fijo : 0;
  const plataforma = (bruto * comisionPct) / 100;
  return { tarjeta, plataforma, profesional: Math.max(0, bruto - tarjeta - plataforma) };
}
