import type { Dictionary } from "@/lib/i18n";

// Opciones de "Atenciones que ofreces" y "Áreas de especialidad" de cada profesional.
export type Opcion = { id: string; texto: string };

// Las que cada profesional agrega con "Otras" se guardan como opciones propias (id "otra:<texto>").
export const PREFIJO_PROPIA = "otra:";
export const MAX_PROPIAS = 20;
export const idPropia = (texto: string) => PREFIJO_PROPIA + texto;

export const limpiarTexto = (v: string) => v.trim().replace(/\s+/g, " ").slice(0, 60);

// Convierte lo escrito en "Otras" (separado por comas) en opciones propias ya marcadas.
export function fusionarOtras(propias: string[], seleccion: string[], texto: string, predefinidas: Opcion[]) {
  const nuevas = texto.split(",").map(limpiarTexto).filter(Boolean);
  const listaPropias = [...propias];
  const marcadas = [...seleccion];
  for (const n of nuevas) {
    const k = n.toLowerCase();
    const predefinida = predefinidas.find((o) => o.texto.toLowerCase() === k);
    const propia = listaPropias.find((x) => x.toLowerCase() === k);
    const id = predefinida ? predefinida.id : propia ? idPropia(propia) : null;
    if (id) {
      if (!marcadas.includes(id)) marcadas.push(id);
      continue;
    }
    if (listaPropias.length >= MAX_PROPIAS) break;
    listaPropias.push(n);
    marcadas.push(idPropia(n));
  }
  return { propias: listaPropias, marcadas };
}

// Las opciones fijas (las mismas del panel del profesional), según el idioma.
export function opcionesDelCatalogo(t: Dictionary): { atenciones: Opcion[]; especialidades: Opcion[] } {
  return {
    atenciones: t.servicios.tipos.items.map((item, n) => ({
      id: ["individual", "pareja", "familiar", "migrantes"][n],
      texto: item.titulo,
    })),
    especialidades: Object.entries(t.especialidades).map(([id, texto]) => ({ id, texto })),
  };
}
