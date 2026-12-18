import { NextResponse, type NextRequest } from "next/server";
import { prepararAccesoIncorporacion } from "@/lib/incorporacion-acceso";

// Botón "Empezar" de la página del enlace de incorporación. Es un envío de formulario normal
// (no una acción del servidor) para que el navegador cargue la página completa tras el acceso.
export async function POST(request: NextRequest) {
  const datos = await request.formData();
  const token = String(datos.get("token") ?? "");
  const lang = datos.get("lang") === "en" ? "en" : "es";
  const destino = await prepararAccesoIncorporacion(lang, token);
  return NextResponse.redirect(new URL(destino, request.url), 303);
}
