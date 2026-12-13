import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { clienteServidor } from "@/lib/supabase/servidor";

// CAPA 2 de seguridad: cada página privada llama a requerirRol() en el servidor.
// Si no hay sesión va al login; si el rol no corresponde, regresa al inicio.
export type Rol = "paciente" | "profesional" | "superadministrador";
export const ROLES: readonly Rol[] = ["paciente", "profesional", "superadministrador"];

// Carpeta de cada rol dentro de /es y /en
export const RUTA_DE_ROL: Record<Rol, string> = {
  paciente: "mi-espacio",
  profesional: "profesional",
  superadministrador: "admin",
};

export const COOKIE_VISTA = "vista";

export type Contexto = {
  id: string;
  correo: string;
  nombre: string | null;
  principal: Rol | null;
  roles: Rol[]; // principal primero, luego los adicionales; vacío si aún no hay perfil
  activo: boolean; // false = cuenta desactivada por el administrador
  debeCambiarClave: boolean; // true = tiene una contraseña provisional y debe cambiarla
};

const esRol = (v: unknown): v is Rol => ROLES.includes(v as Rol);

// Quién es la persona y qué roles tiene. getUser() confirma la sesión con Supabase (no se fía
// solo de la cookie). El rol viene de la tabla perfiles, que solo se cambia desde el servidor.
export const obtenerContexto = cache(async (): Promise<Contexto | null> => {
  const sb = await clienteServidor();
  if (!sb) return null;
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;

  const { data: perfil } = await sb
    .from("perfiles")
    .select("nombre, rol_principal, roles_adicionales, activo, debe_cambiar_clave")
    .eq("id", auth.user.id)
    .maybeSingle();

  const principal = esRol(perfil?.rol_principal) ? perfil.rol_principal : null;
  const adicionales = ((perfil?.roles_adicionales as unknown[] | undefined) ?? []).filter(esRol);
  const roles = principal ? [principal, ...adicionales.filter((r) => r !== principal)] : [];
  return {
    id: auth.user.id,
    correo: auth.user.email ?? "",
    nombre: (perfil?.nombre as string | null | undefined) ?? null,
    principal,
    roles,
    activo: perfil?.activo !== false,
    debeCambiarClave: perfil?.debe_cambiar_clave === true,
  };
});

// Vista elegida con el selector. Es solo comodidad de pantalla: se valida contra los roles reales
// y NUNCA da permisos (los permisos los decide la base de datos).
export async function vistaActiva(ctx: Contexto): Promise<Rol | null> {
  const guardada = (await cookies()).get(COOKIE_VISTA)?.value;
  if (esRol(guardada) && ctx.roles.includes(guardada)) return guardada;
  return ctx.principal;
}

export async function requerirRol(lang: string, rol: Rol): Promise<Contexto> {
  const ctx = await obtenerContexto();
  if (!ctx) redirect(`/${lang}/ingresar`);
  // Cuenta desactivada: la pantalla de ingreso explica qué pasa y deja salir.
  if (!ctx.activo) redirect(`/${lang}/ingresar`);
  // Contraseña provisional: hasta cambiarla no se entra a ninguna otra pantalla.
  if (ctx.debeCambiarClave) redirect(`/${lang}/cuenta/clave`);
  if (!ctx.roles.includes(rol)) redirect(`/${lang}`);
  return ctx;
}
