// "Mi diario emocional": lista cerrada de emociones (la misma que valida la base de datos) y tipos.
export const EMOCIONES = [
  "tristeza",
  "ansiedad",
  "rabia",
  "miedo",
  "culpa",
  "verguenza",
  "alegria",
  "calma",
  "esperanza",
  "gratitud",
  "soledad",
  "cansancio",
  "frustracion",
  "confusion",
  "alivio",
  "orgullo",
] as const;
export type Emocion = (typeof EMOCIONES)[number];
export const MAX_EMOCIONES = 5;

// Versión del texto de uso del diario. Si el texto cambia, se sube la versión y se pide aceptarlo de nuevo.
export const VERSION_DIARIO = "2026-12-borrador";

export type EntradaDiario = {
  id: string;
  ocurrio_en: string;
  emociones: Emocion[];
  intensidad: number;
  situacion: string;
  pensamiento: string;
  texto: string;
  editado_en: string | null;
};
export const SELECT_ENTRADA = "id, ocurrio_en, emociones, intensidad, situacion, pensamiento, texto, editado_en";
