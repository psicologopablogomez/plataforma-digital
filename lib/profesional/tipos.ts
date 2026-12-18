import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dictionary } from "@/lib/i18n";

export const ESTADOS = ["programada", "realizada", "cancelada", "no_asistio"] as const;
export type EstadoCita = (typeof ESTADOS)[number];

// Un color por estado de la cita: se usa en la agenda, las tarjetas y los resúmenes.
export const COLOR_ESTADO: Record<EstadoCita, { pastilla: string; etiqueta: string; punto: string }> = {
  programada: { pastilla: "bg-red-600 text-white", etiqueta: "bg-red-100 text-red-900", punto: "bg-red-600" },
  realizada: { pastilla: "bg-green-700 text-white", etiqueta: "bg-green-100 text-green-900", punto: "bg-green-700" },
  no_asistio: { pastilla: "bg-blue-700 text-white", etiqueta: "bg-blue-100 text-blue-900", punto: "bg-blue-700" },
  cancelada: { pastilla: "bg-yellow-300 text-oscuro", etiqueta: "bg-yellow-100 text-yellow-900", punto: "bg-yellow-400" },
};
export const colorDe = (estado: string) => COLOR_ESTADO[estado as EstadoCita] ?? COLOR_ESTADO.programada;

export type Persona = { nombre: string | null; correo: string; activo?: boolean } | null;

export type Cita = {
  id: string;
  inicio: string;
  fin: string;
  tipo: string;
  estado: string;
  paciente_id: string;
  enlace_meet: string | null;
  monto: number | null;
  pago_estado: "pendiente" | "pagado";
  pago_metodo: string | null;
  pagado_en: string | null;
  servicio_nombre: string | null;
  paciente: Persona;
};

export const SELECT_CITA =
  "id, inicio, fin, tipo, estado, paciente_id, enlace_meet, monto, pago_estado, pago_metodo, pagado_en, servicio_nombre, paciente:perfiles!paciente_id(nombre, correo)";

export type Servicio = { nombre: string; duracion: number; precio: number | null };

export const DIAS = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"] as const;
export type DiaSemana = (typeof DIAS)[number];
export type Franja = { desde: string; hasta: string };
export type Horario = Partial<Record<DiaSemana, Franja[]>>;

export type PerfilPro = {
  foto_ruta: string | null;
  presentacion: string;
  servicios: Servicio[];
  zona_horaria: string | null;
  idiomas: string[];
  moneda: string;
  horario: Horario;
  enlace_meet: string | null;
  atenciones: string[];
  especialidades: string[];
  atenciones_otras: string[];
  especialidades_otras: string[];
};

export const COLUMNAS_PERFIL_PRO =
  "foto_ruta, presentacion, servicios, zona_horaria, idiomas, moneda, horario, enlace_meet, atenciones, especialidades, atenciones_otras, especialidades_otras";

export type Asignado = { creado_en: string; alta_en: string | null; paciente_id: string; paciente: Persona };

export type TextosPanel = Dictionary["miEspacio"]["panelPro"];

// Todo lo que comparten las secciones del panel
export type ContextoPanel = {
  sb: SupabaseClient;
  usuario: { id: string; correo: string };
  tz: string; // zona horaria del profesional
  idioma: string; // "es" | "en"
  moneda: string;
  meet: string | null; // enlace de Meet por defecto
  servicios: Servicio[];
  horario: Horario;
  t: TextosPanel;
  // Textos que ya existían (alta de pacientes y acciones de cuenta)
  textosViejos: {
    nuevoPaciente: Dictionary["miEspacio"]["pro"]["nuevoPaciente"];
    cuentas: Dictionary["miEspacio"]["cuentas"];
  };
};

export const nombreDe = (p: Persona, vacio: string) => p?.nombre?.trim() || p?.correo || vacio;

export function formatoMonto(monto: number, moneda: string, idioma: string) {
  try {
    return new Intl.NumberFormat(idioma, { style: "currency", currency: moneda }).format(monto);
  } catch {
    return `${monto} ${moneda}`;
  }
}
