"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_VISTA, RUTA_DE_ROL, ROLES, obtenerContexto, type Rol } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";
import { marcarClaveCambiada } from "@/lib/cuentas";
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

// La persona elige su propia contraseña (primer ingreso con una provisional, o invitación por correo).
// Se hace en el servidor para poder bajar la marca "debe cambiar la contraseña" solo cuando de
// verdad se cambió. Supabase rechaza una contraseña igual a la anterior, así que no se puede
// "cambiar" por la misma provisional.
export async function cambiarClave(clave: string): Promise<"ok" | "corta" | "igual" | "sinSesion" | "otro"> {
  const ctx = await obtenerContexto();
  const sb = await clienteServidor();
  if (!ctx || !ctx.activo || !sb) return "sinSesion";
  if (typeof clave !== "string" || clave.length < 8 || clave.length > 72) return "corta";
  const { error } = await sb.auth.updateUser({ password: clave });
  if (error) {
    const codigo = (error as { code?: string }).code ?? "";
    return codigo === "same_password" ? "igual" : codigo === "weak_password" ? "corta" : "otro";
  }
  return (await marcarClaveCambiada(ctx.id)) ? "ok" : "otro";
}
