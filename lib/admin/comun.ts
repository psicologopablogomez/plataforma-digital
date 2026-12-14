import type { Rol } from "@/lib/auth";

export type Perfil = {
  id: string;
  correo: string;
  nombre: string | null;
  rol_principal: Rol;
  roles_adicionales: Rol[];
  activo: boolean;
  zona_horaria?: string | null;
};
export type Asignacion = { profesional_id: string; paciente_id: string; creado_en: string; alta_en: string | null };

export const rolesDe = (p: Perfil) => [p.rol_principal, ...p.roles_adicionales];
export const nombreDe = (p?: Perfil) => p?.nombre?.trim() || p?.correo || "—";

export type EstadoPaciente = "activo" | "alta" | "desactivado" | "sinAsignar";
export const ETIQUETA_PACIENTE: Record<EstadoPaciente, string> = {
  activo: "Activo",
  alta: "De alta",
  desactivado: "Desactivado",
  sinAsignar: "Sin asignar",
};

export function estadoPaciente(p: Perfil, asignaciones: Asignacion[]): EstadoPaciente {
  if (!p.activo) return "desactivado";
  const suyas = asignaciones.filter((a) => a.paciente_id === p.id);
  if (suyas.length === 0) return "sinAsignar";
  return suyas.every((a) => a.alta_en) ? "alta" : "activo";
}

// Paciente de OTRO profesional: está asignado, pero no a quien está mirando el panel.
export function esAjeno(paciente: string, yo: string, asignaciones: Asignacion[]): boolean {
  const suyas = asignaciones.filter((a) => a.paciente_id === paciente);
  return suyas.length > 0 && !suyas.some((a) => a.profesional_id === yo);
}

// De los pacientes de otros profesionales solo se muestra el nombre (nunca el correo).
export function nombrePaciente(p: Perfil | undefined, yo: string, asignaciones: Asignacion[]): string {
  if (!p) return "—";
  if (!esAjeno(p.id, yo, asignaciones)) return nombreDe(p);
  return p.nombre?.trim() || `Paciente sin nombre (…${p.id.slice(-4)})`;
}

export const dinero = (monto: number, moneda: string) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: moneda, maximumFractionDigits: moneda === "COP" ? 0 : 2 }).format(monto);

export type Montos = Record<string, number>;
export const sumar = (m: Montos, moneda: string, monto: number) => {
  m[moneda] = (m[moneda] ?? 0) + monto;
};
export const textoMontos = (m: Montos) =>
  Object.entries(m)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => dinero(v, k))
    .join(" · ") || "—";

export const campoAdmin =
  "min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
export const tarjetaAdmin = "rounded-2xl border border-oscuro/10 bg-white p-5 shadow-sm";
export const etiquetaAdmin = "flex flex-col gap-1 text-sm font-semibold text-oscuro";
