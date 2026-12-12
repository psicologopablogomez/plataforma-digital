import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// CAPA 1 de seguridad: si no hay sesión, se manda al login.
// (Next.js 16 llama "proxy" a lo que antes se llamaba "middleware".)
// Aquí solo se comprueba que haya una sesión válida y se renueva su cookie. NO se revisa el rol:
// eso lo hace cada página en el servidor (capa 2, lib/auth.ts) y la base de datos (capa 3, RLS).
export async function proxy(request: NextRequest) {
  const lang = request.nextUrl.pathname.split("/")[1] === "en" ? "en" : "es";
  const irAlLogin = () => NextResponse.redirect(new URL(`/${lang}/ingresar`, request.url));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !clave) return irAlLogin();

  let respuesta = NextResponse.next({ request });
  const supabase = createServerClient(url, clave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(lista) {
        for (const { name, value } of lista) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of lista) respuesta.cookies.set(name, value, options);
      },
    },
  });

  // getClaims valida la firma del token y lo renueva si venció.
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return irAlLogin();

  respuesta.headers.set("Cache-Control", "private, no-store");
  return respuesta;
}

export const config = {
  matcher: [
    "/es/mi-espacio/:path*",
    "/en/mi-espacio/:path*",
    "/es/profesional/:path*",
    "/en/profesional/:path*",
    "/es/admin/:path*",
    "/en/admin/:path*",
    "/es/cuenta/:path*",
    "/en/cuenta/:path*",
  ],
};
