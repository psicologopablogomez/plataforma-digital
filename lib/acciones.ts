"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_VISTA, RUTA_DE_ROL, ROLES, obtenerContexto, type Rol } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";
import { clienteServidor } from "@/lib/supabase/servidor";

const idioma = (lang: string) => (isLocale(lang) ? lang : "es");

export async function cerrarSesion(lang: string) {
  const sb = await clienteServidor();
  await sb?.auth.signOut();
  (await cookies()).delete(COOKIE_VISTA);
  redirect(`/${idioma(lang)}/ingresar`);
}

// Cambia la vista activa (solo entre los roles que la persona realmente tiene).
export async function cambiarVista(lang: string, rol: string) {
  const ctx = await obtenerContexto();
  if (!ctx) redirect(`/${idioma(lang)}/ingresar`);
  if (!ROLES.includes(rol as Rol) || !ctx.roles.includes(rol as Rol)) redirect(`/${idioma(lang)}`);
  (await cookies()).set(COOKIE_VISTA, rol, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect(`/${idioma(lang)}/${RUTA_DE_ROL[rol as Rol]}`);
}
