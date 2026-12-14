// Reglas de la escucha breve que comparten el navegador y el servidor.
// La semana de los tokens va de lunes a domingo en HORA DE COLOMBIA para todas las personas
// (Colombia no tiene horario de verano: siempre UTC-5). Así nadie puede ganar un token extra cambiando su zona horaria.

export const MINUTOS_ESCUCHA = 10;
export const MAX_TOKENS_COMPRADOS_POR_SEMANA = 3;
export const MINUTOS_VIGENCIA_SOLICITUD = 15; // una solicitud sin respuesta caduca
export const MINUTOS_PARA_ENTRAR = 5; // tras aceptar el profesional, plazo para que el paciente entre
export const HORAS_DISPONIBILIDAD = 2; // cuánto dura "estoy disponible" antes de apagarse solo

const DESFASE_COLOMBIA_MS = 5 * 3600000;

export function semanaColombia(ahora: Date = new Date()) {
  const b = new Date(ahora.getTime() - DESFASE_COLOMBIA_MS);
  const diaDesdeLunes = (b.getUTCDay() + 6) % 7;
  const lunes = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() - diaDesdeLunes));
  const inicio = new Date(lunes.getTime() + DESFASE_COLOMBIA_MS); // lunes 00:00 de Colombia, en UTC
  return {
    lunes: lunes.toISOString().slice(0, 10), // "2026-12-14": identifica la semana
    inicioIso: inicio.toISOString(),
    siguienteIso: new Date(inicio.getTime() + 7 * 86400000).toISOString(), // próxima renovación
  };
}
