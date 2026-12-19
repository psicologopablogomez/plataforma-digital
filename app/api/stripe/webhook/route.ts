import { NextResponse } from "next/server";
import { aUnidadMenor, firmaValida } from "@/lib/stripe";
import { clienteAdmin } from "@/lib/supabase/admin";
import { avisarAlEquipo } from "@/lib/correo";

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
  customer_details?: { email?: string | null } | null;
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
  if (!s || s.payment_status !== "paid") return NextResponse.json({ recibido: true });

  // Pago hecho por un enlace público (no lo creó la plataforma): se guarda para que el superadministrador lo vincule.
  if (!pagoId) {
    const moneda = s.currency?.toUpperCase();
    if (!s.id || !s.amount_total || (moneda !== "COP" && moneda !== "AUD" && moneda !== "USD")) return NextResponse.json({ recibido: true });
    const { error: e } = await clienteAdmin()
      .from("pagos_sin_identificar")
      .upsert(
        {
          origen: "stripe",
          stripe_session_id: s.id,
          stripe_payment_intent: typeof s.payment_intent === "string" ? s.payment_intent : null,
          monto: s.amount_total / aUnidadMenor(1),
          moneda,
          correo: s.customer_details?.email?.slice(0, 320) ?? null,
        },
        { onConflict: "stripe_session_id", ignoreDuplicates: true },
      );
    if (e) return NextResponse.json({ error: "guardar" }, { status: 500 });
    await avisarAlEquipo("Pago sin identificar en Stripe", "Llegó un pago hecho por un enlace público que no se pudo vincular a ningún paciente. Vincúlalo en Admin → Pagos.");
    return NextResponse.json({ recibido: true });
  }

  const sb = clienteAdmin();
  const { data: pago } = await sb
    .from("pagos")
    .select("id, monto_total, moneda, estado, metodo")
    .eq("id", pagoId)
    .maybeSingle();
  if (!pago || pago.metodo !== "stripe") return NextResponse.json({ recibido: true });

  if (s.amount_total !== aUnidadMenor(Number(pago.monto_total)) || s.currency?.toUpperCase() !== pago.moneda) {
    await sb.from("pagos").update({ nota: "El monto o la moneda de Stripe no coinciden. Revisar a mano." }).eq("id", pagoId);
    await avisarAlEquipo("Un pago de Stripe no coincide", `El pago ${pagoId} llegó con un monto o moneda distinto al esperado. Revísalo en Admin → Pagos.`);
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
