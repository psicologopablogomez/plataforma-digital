import { DIAS, type Horario } from "./tipos";
import { diaDeSemana } from "./zona";

// ¿La hora cae fuera del horario disponible del profesional? Si aún no configuró ningún horario,
// no hay nada que avisar. Es solo una advertencia: no impide crear la cita.
export function fueraDeHorario(horario: Horario, dia: string, hora: string): boolean {
  const configurado = DIAS.some((d) => (horario[d]?.length ?? 0) > 0);
  if (!configurado) return false;
  const franjas = horario[DIAS[diaDeSemana(dia)]] ?? [];
  return !franjas.some((f) => f.desde <= hora && hora < f.hasta);
}
