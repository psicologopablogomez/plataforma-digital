import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Cliente mínimo de Stripe (sin librería). SOLO en el servidor: STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET
// nunca llegan al navegador.
export const stripeConfigurado = () => Boolean(process.env.STRIPE_SECRET_KEY);
export const webhookConfigurado = () => Boolean(process.env.STRIPE_WEBHOOK_SECRET);

export type RespuestaStripe<T> = { ok: true; datos: T } | { ok: false; estado: number; mensaje: string };

async function llamar(ruta: string, campos: Record<string, string>, idempotencia?: string): Promise<RespuestaStripe<Record<string, unknown>>> {
  const llave = process.env.STRIPE_SECRET_KEY;
  if (!llave) return { ok: false, estado: 0, mensaje: "Falta STRIPE_SECRET_KEY en el servidor." };
  try {
    const r = await fetch(`https://api.stripe.com/v1${ruta}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${llave}`,
        "Content-Type": "application/x-www-form-urlencoded",
        ...(idempotencia ? { "Idempotency-Key": idempotencia } : {}),
      },
      body: new URLSearchParams(campos).toString(),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    const json = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (!r.ok) {
      const m = (json?.error as { message?: string } | undefined)?.message;
      return { ok: false, estado: r.status, mensaje: (m ?? "Error de Stripe").slice(0, 300) };
    }
    return { ok: true, datos: json ?? {} };
  } catch (e) {
    return { ok: false, estado: 0, mensaje: e instanceof Error ? e.message : "No se pudo conectar con Stripe." };
  }
}

// Stripe cuenta en la unidad menor de la moneda (centavos): COP, AUD y USD llevan 2 decimales.
export const aUnidadMenor = (monto: number) => Math.round(monto * 100);

export async function crearCheckout(d: {
  pagoId: string;
  correo: string;
  nombreProducto: string;
  moneda: string;
  monto: number;
  exitoUrl: string;
  cancelUrl: string;
}) {
  const r = await llamar(
    "/checkout/sessions",
    {
      mode: "payment",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": d.moneda.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(aUnidadMenor(d.monto)),
      "line_items[0][price_data][product_data][name]": d.nombreProducto,
      customer_email: d.correo,
      client_reference_id: d.pagoId,
      "metadata[pago_id]": d.pagoId,
      "payment_intent_data[metadata][pago_id]": d.pagoId,
      success_url: d.exitoUrl,
      cancel_url: d.cancelUrl,
    },
    `checkout-${d.pagoId}`,
  );
  if (!r.ok) return r;
  const url = r.datos.url;
  const id = r.datos.id;
  return typeof url === "string" && typeof id === "string"
    ? ({ ok: true, datos: { url, id } } as const)
    : ({ ok: false, estado: 502, mensaje: "Respuesta inesperada de Stripe." } as const);
}

export async function reembolsar(paymentIntent: string, monto: number, idempotencia: string) {
  return llamar(
    "/refunds",
    { payment_intent: paymentIntent, amount: String(aUnidadMenor(monto)) },
    idempotencia,
  );
}

// Comprueba la firma del aviso (webhook) con el secreto de Stripe: HMAC-SHA256 de "{t}.{cuerpo}".
// Se rechaza si la firma no coincide o si el aviso tiene más de 5 minutos.
export function firmaValida(cuerpo: string, cabecera: string | null): boolean {
  const secreto = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secreto || !cabecera) return false;
  const partes = Object.fromEntries(
    cabecera.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = partes.t;
  if (!t || !/^\d+$/.test(t) || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const esperada = createHmac("sha256", secreto).update(`${t}.${cuerpo}`).digest("hex");
  // Puede haber varias firmas v1 (cuando se rota el secreto): basta con que una coincida.
  const candidatas = cabecera
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  const a = Buffer.from(esperada);
  return candidatas.some((c) => {
    const b = Buffer.from(c);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}
