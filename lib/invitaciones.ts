import "server-only";
import { headers } from "next/headers";
import { clienteAdmin } from "@/lib/supabase/admin";
import type { Rol } from "@/lib/auth";

export type CodigoInvitacion = "ok" | "existe" | "invalido" | "noConfigurado" | "limite" | "otro";

export const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function origenDelSitio() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

// Crea la cuenta con la LLAVE SECRETA y le manda a la persona una invitación por correo para que
// fije su propia contraseña. Quien llama debe haber comprobado ANTES que tiene permiso.
// El perfil lo crea el disparador de la base de datos (como paciente); aquí se fijan nombre y roles.
export async function invitarCuenta(opciones: {
  correo: string;
  nombre: string;
  lang: string;
  rolPrincipal: Rol;
  rolesAdicionales: Rol[];
  asignarAProfesional?: string; // id del profesional al que se asigna el paciente nuevo
}): Promise<{ codigo: CodigoInvitacion; id?: string; detalle?: string }> {
  const correo = opciones.correo.trim().toLowerCase();
  if (!CORREO_VALIDO.test(correo) || correo.length > 254) return { codigo: "invalido" };

  let admin;
  try {
    admin = clienteAdmin();
  } catch {
    return { codigo: "noConfigurado" };
  }

  const destino = `/${opciones.lang === "en" ? "en" : "es"}/cuenta/clave`;
  const redirectTo = `${await origenDelSitio()}/auth/confirmar?next=${encodeURIComponent(destino)}`;
  const { data, error } = await admin.auth.admin.inviteUserByEmail(correo, { redirectTo });
  if (error || !data?.user) {
    const existe = error?.code === "email_exists" || /already|registered/i.test(error?.message ?? "");
    const limite = error?.code === "over_email_send_rate_limit" || /rate limit/i.test(error?.message ?? "");
    return { codigo: existe ? "existe" : limite ? "limite" : "otro", detalle: error?.message };
  }
  const id = data.user.id;

  const adicionales = opciones.rolesAdicionales.filter((r) => r !== opciones.rolPrincipal);
  const { error: errorPerfil } = await admin
    .from("perfiles")
    .update({
      nombre: opciones.nombre.trim().slice(0, 120) || null,
      rol_principal: opciones.rolPrincipal,
      roles_adicionales: adicionales,
    })
    .eq("id", id);
  if (errorPerfil) return { codigo: "otro", id, detalle: errorPerfil.message };

  if (opciones.asignarAProfesional) {
    const { error: errorAsig } = await admin
      .from("asignaciones")
      .insert({ profesional_id: opciones.asignarAProfesional, paciente_id: id });
    if (errorAsig) return { codigo: "otro", id, detalle: errorAsig.message };
  }
  return { codigo: "ok", id };
}
