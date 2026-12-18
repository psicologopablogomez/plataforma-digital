import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dictionary } from "@/lib/i18n";

// Versión del texto del consentimiento informado que acepta la persona (se guarda junto con la fecha).
export const VERSION_CONSENTIMIENTO = "2026-12";

export type TextosPaciente = Dictionary["miEspacio"]["panelPaciente"];

export type CitaPaciente = {
  id: string;
  inicio: string;
  fin: string;
  estado: string;
  enlace_meet: string | null;
  monto: number | null;
  pago_estado: "pendiente" | "pagado";
  profesional_id: string;
  reprogramaciones: number;
  lote_id: string | null;
  cancelacion_tipo: string | null;
  servicio_nombre: string | null;
};

export const SELECT_CITA_PACIENTE =
  "id, inicio, fin, estado, enlace_meet, monto, pago_estado, profesional_id, reprogramaciones, lote_id, cancelacion_tipo, servicio_nombre";

export type PerfilPaciente = {
  nombre: string | null;
  idioma: "es" | "en";
  zona_horaria: string | null;
  consentimiento_en: string | null;
  consentimiento_version: string | null;
};

export type ContextoPaciente = {
  sb: SupabaseClient;
  usuario: { id: string; correo: string };
  lang: "es" | "en";
  idioma: string;
  tz: string;
  t: TextosPaciente;
  profesionales: Map<string, string>; // id -> nombre
};

export const enlaceSeguro = (v: string | null) => (v && /^https:\/\/\S+$/i.test(v) ? v : null);
