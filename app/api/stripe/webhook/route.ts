import { NextResponse } from "next/server";
import { aUnidadMenor, firmaValida } from "@/lib/stripe";
import { clienteAdmin } from "@/lib/supabase/admin";

// Aviso de Stripe cuando un pago termina. Es la ÚNICA forma de acreditar sesiones con tarjeta:
// el navegador del paciente nunca decide si un pago se hizo. Se verifica la firma, y que el monto
// y la moneda coincidan con el pago que creamos.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Sesion = {
  id?: string;
  payment_status?: string;
  amount_total?: number;
  currency?: string;
  payment_intent?: string | null;
  metadata?: { pago_id?: string };
};

export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (!firmaValida(cuerpo, req.headers.get("stripe-signature"))) {
    return NextResponse.json({ error: "firma" }, { status: 400 });
  }
  let evento: { type?: string; data?: { object?: Sesion } };
  try {
    evento = JSON.parse(cuerpo);
  } catch {
    return NextResponse.json({ error: "json" }, { status: 400 });
  }

  const tipo = evento.type;
  if (tipo !== "checkout.session.completed" && tipo !== "checkout.session.async_payment_succeeded") {
    return NextResponse.json({ recibido: true });
  }
  const s = evento.data?.object;
  const pagoId = s?.metadata?.pago_id;
  if (!s || !pagoId || s.payment_status !== "paid") return NextResponse.json({ recibido: true });

  const sb = clienteAdmin();
  const { data: pago } = await sb
    .from("pagos")
    .select("id, monto_total, moneda, estado, metodo")
    .eq("id", pagoId)
    .maybeSingle();
  if (!pago || pago.metodo !== "stripe") return NextResponse.json({ recibido: true });

  if (s.amount_total !== aUnidadMenor(Number(pago.monto_total)) || s.currency?.toUpperCase() !== pago.moneda) {
    await sb.from("pagos").update({ nota: "El monto o la moneda de Stripe no coinciden. Revisar a mano." }).eq("id", pagoId);
    return NextResponse.json({ recibido: true });
  }

  await sb
    .from("pagos")
    .update({ stripe_payment_intent: typeof s.payment_intent === "string" ? s.payment_intent : null })
    .eq("id", pagoId);
  const { error } = await sb.rpc("acreditar_pago", { p_pago: pagoId, p_por: null });
  // Si falla, se responde error para que Stripe reintente el aviso más tarde.
  if (error) return NextResponse.json({ error: "acreditar" }, { status: 500 });
  return NextResponse.json({ recibido: true });
}
