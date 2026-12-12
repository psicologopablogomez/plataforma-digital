import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { clienteServidor } from "@/lib/supabase/servidor";

const TIPOS: EmailOtpType[] = ["invite", "recovery", "email", "signup", "magiclink", "email_change"];

// Destino de los enlaces de los correos de Supabase (invitación, recuperar contraseña...).
// Canjea el código del enlace por una sesión y lleva a la persona a la página indicada en "next".
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const tipo = searchParams.get("type") as EmailOtpType | null;
  const siguiente = searchParams.get("next") ?? "";
  // Solo rutas internas del sitio (evita redirigir a otros dominios).
  const destino = siguiente.startsWith("/") && !siguiente.startsWith("//") ? siguiente : "/es/ingresar";
  const lang = destino.startsWith("/en") ? "en" : "es";

  if (tokenHash && tipo && TIPOS.includes(tipo)) {
    const sb = await clienteServidor();
    const { error } = (await sb?.auth.verifyOtp({ type: tipo, token_hash: tokenHash })) ?? { error: true };
    if (!error) return NextResponse.redirect(new URL(destino, request.url));
  }
  return NextResponse.redirect(new URL(`/${lang}/ingresar`, request.url));
}
