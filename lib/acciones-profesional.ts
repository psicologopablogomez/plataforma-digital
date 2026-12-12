"use server";

import { obtenerContexto } from "@/lib/auth";
import { CORREO_VALIDO, invitarCuenta } from "@/lib/invitaciones";

export type EstadoNuevoPaciente = {
  codigo: "" | "ok" | "existe" | "invalido" | "noConfigurado" | "limite" | "sinPermiso" | "otro";
};

// Un profesional da de alta a un paciente: se crea la cuenta (con la llave secreta, solo en el
// servidor), se le envía una invitación por correo y queda asignado a quien lo da de alta.
// Siempre se crea como paciente: el rol no viene del formulario.
export async function crearPaciente(
  lang: string,
  _anterior: EstadoNuevoPaciente,
  formData: FormData,
): Promise<EstadoNuevoPaciente> {
  const ctx = await obtenerContexto();
  if (!ctx || !ctx.roles.includes("profesional")) return { codigo: "sinPermiso" };

  const correo = String(formData.get("correo") ?? "").trim();
  const nombre = String(formData.get("nombre") ?? "");
  if (!CORREO_VALIDO.test(correo)) return { codigo: "invalido" };

  const r = await invitarCuenta({
    correo,
    nombre,
    lang,
    rolPrincipal: "paciente",
    rolesAdicionales: [],
    asignarAProfesional: ctx.id,
  });
  return { codigo: r.codigo };
}
