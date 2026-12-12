// Estados posibles de una cita (el campo "estado" de la tabla citas es texto libre en la base).
export const ESTADOS_CITA = ["programada", "realizada", "cancelada", "no_asistio"] as const;
export type EstadoCita = (typeof ESTADOS_CITA)[number];

// Etiquetas del panel de superadministrador (solo en español).
export const ETIQUETA_ESTADO: Record<EstadoCita, string> = {
  programada: "Programada",
  realizada: "Realizada",
  cancelada: "Cancelada",
  no_asistio: "No asistió",
};

export const esEstadoCita = (v: string): v is EstadoCita => (ESTADOS_CITA as readonly string[]).includes(v);
