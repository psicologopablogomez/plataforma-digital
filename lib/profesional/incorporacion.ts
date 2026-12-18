import type { Horario, PerfilPro } from "./tipos";

// Incorporación de un profesional nuevo: qué debe completar y cuándo está listo para revisión.
// Lo usan el panel (lista de avance) y el servidor (antes de aceptar el envío a revisión).

// Cambia esta versión cada vez que cambie el texto de las condiciones: pedirá aceptarlas de nuevo.
export const CONDICIONES_VERSION = "2026-12-borrador";

export const PASOS = ["datosPersonales", "perfilPublico", "atencion", "bancarios", "condiciones"] as const;
export type Paso = (typeof PASOS)[number];

export type EstadoIncorporacion = "invitado" | "en_construccion" | "en_revision" | "cambios" | "aprobado";

export const TIPOS_DOCUMENTO = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const MAX_BYTES_DOCUMENTO = 5 * 1024 * 1024;

export type Estudio = { titulo: string; institucion: string; anio: string };

export const MAX_ESTUDIOS = 15;

// Limpia la lista antes de guardarla: sin filas vacías y con largos razonables.
export function limpiarEstudios(lista: Estudio[]): Estudio[] {
  return lista
    .map((e) => ({
      titulo: e.titulo.trim().slice(0, 150),
      institucion: e.institucion.trim().slice(0, 150),
      anio: e.anio.replace(/\D/g, "").slice(0, 4),
    }))
    .filter((e) => e.titulo.length > 0)
    .slice(0, MAX_ESTUDIOS);
}

export type Incorporacion = {
  estado: EstadoIncorporacion;
  formacion: string;
  pais_formacion: string;
  registro_numero: string;
  colegio: string;
  contacto_interno: string;
  otros_estudios: Estudio[];
  documento_ruta: string | null;
  documento_nombre: string | null;
  condiciones_version: string | null;
  condiciones_aceptadas_en: string | null;
  nota_admin: string | null;
};

export const COLUMNAS_INCORPORACION =
  "estado, formacion, pais_formacion, registro_numero, colegio, contacto_interno, otros_estudios, documento_ruta, documento_nombre, condiciones_version, condiciones_aceptadas_en, nota_admin";

const largo = (v: string | null | undefined, min: number) => (v ?? "").trim().length >= min;
const hayFranja = (h: Horario) => Object.values(h ?? {}).some((f) => (f ?? []).length > 0);

export function evaluarPasos(d: {
  nombre: string;
  perfil: Pick<
    PerfilPro,
    | "foto_ruta"
    | "presentacion"
    | "servicios"
    | "zona_horaria"
    | "idiomas"
    | "horario"
    | "enlace_meet"
    | "atenciones"
    | "especialidades"
    | "atenciones_otras"
    | "especialidades_otras"
  >;
  tieneDatosPago: boolean;
  inc: Pick<Incorporacion, "formacion" | "pais_formacion" | "registro_numero" | "colegio" | "contacto_interno" | "condiciones_version">;
}): Record<Paso, boolean> {
  const { perfil: p, inc } = d;
  return {
    datosPersonales:
      largo(inc.formacion, 3) && largo(inc.pais_formacion, 2) && largo(inc.registro_numero, 2) && largo(inc.colegio, 2) && largo(inc.contacto_interno, 5),
    perfilPublico:
      largo(d.nombre, 3) &&
      Boolean(p.foto_ruta) &&
      largo(p.presentacion, 80) &&
      p.atenciones.length + p.atenciones_otras.length > 0 &&
      p.especialidades.length + p.especialidades_otras.length > 0 &&
      p.idiomas.length > 0,
    atencion:
      Boolean(p.zona_horaria) && hayFranja(p.horario) && (p.enlace_meet ?? "").startsWith("https://"),
    bancarios: d.tieneDatosPago,
    condiciones: inc.condiciones_version === CONDICIONES_VERSION,
  };
}
