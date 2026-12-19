import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { procesarAvisosPendientes } from "@/lib/correo-avisos";

// Lo llama un trabajo programado (cada pocos minutos) para enviar por correo los avisos nuevos.
// Se protege con CRON_SECRET: sin él (o con uno distinto) responde 401 y no hace nada.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function autorizado(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || secreto.length < 24) return false;
  const dado = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(dado);
  const b = Buffer.from(secreto);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function manejar(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  const simular = new URL(req.url).searchParams.get("simular") === "1";
  try {
    return NextResponse.json(await procesarAvisosPendientes(simular));
  } catch {
    return NextResponse.json({ error: "fallo" }, { status: 500 });
  }
}

export const GET = manejar;
export const POST = manejar;
