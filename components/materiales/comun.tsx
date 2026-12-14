"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { botonChico } from "@/components/profesional/estilos";

export type TipoMaterial = "material" | "actividad" | "cuestionario";
// Escalas tipo Likert de 5 puntos, cada punto con su palabra. Se guarda el valor 0–4.
// "intensidad" y "frecuencia" son unipolares; "acuerdo" y "satisfaccion" son bipolares (con punto neutral).
export const ESCALAS = ["intensidad", "frecuencia", "acuerdo", "satisfaccion"] as const;
export type Escala = (typeof ESCALAS)[number];
export type TextosEscalas = Record<Escala, { nombre: string; opciones: string[] }>;
export type Pregunta = { texto: string; tipo: "texto" | "escala"; escala?: Escala };

export const escalaDe = (q: Pregunta): Escala => (q.escala && ESCALAS.includes(q.escala) ? q.escala : "intensidad");
export type Respuesta = string | number;

export type Material = {
  id: string;
  profesional_id: string;
  paciente_id: string;
  tipo: TipoMaterial;
  titulo: string;
  indicaciones: string;
  enlace: string | null;
  archivo: string | null;
  preguntas: Pregunta[];
  estado: "pendiente" | "completada";
  creado_en: string;
  completada_en: string | null;
  // La relación es uno a uno: Supabase devuelve un objeto (o null).
  respuestas_material: { respuestas: Respuesta[] } | { respuestas: Respuesta[] }[] | null;
};

export const SELECT_MATERIAL =
  "id, profesional_id, paciente_id, tipo, titulo, indicaciones, enlace, archivo, preguntas, estado, creado_en, completada_en, respuestas_material(respuestas)";

export const respuestasDe = (m: Material): Respuesta[] => {
  const r = Array.isArray(m.respuestas_material) ? m.respuestas_material[0] : m.respuestas_material;
  return r?.respuestas ?? [];
};

export const enlaceHttps = (url: string | null) => (url && /^https:\/\//i.test(url) ? url : null);

export type TextosAdjuntos = { abrirEnlace: string; descargarPdf: string; errorArchivo: string };

// Enlace externo y PDF de un material. El PDF es privado: se pide una dirección temporal de 1 minuto.
export function Adjuntos({ sb, m, textos }: { sb: SupabaseClient; m: Material; textos: TextosAdjuntos }) {
  const [error, setError] = useState(false);
  const link = enlaceHttps(m.enlace);
  if (!link && !m.archivo) return null;
  async function descargar() {
    setError(false);
    const { data, error: e } = await sb.storage.from("materiales").createSignedUrl(m.archivo!, 60, { download: true });
    if (e || !data) setError(true);
    else window.location.assign(data.signedUrl);
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className={botonChico + " inline-flex items-center"}>
          {textos.abrirEnlace}
        </a>
      )}
      {m.archivo && (
        <button type="button" onClick={descargar} className={botonChico}>
          {textos.descargarPdf}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {textos.errorArchivo}
        </p>
      )}
    </div>
  );
}

// Lo que respondió el paciente, pregunta por pregunta.
export function VerRespuestas({ m, sinTexto, escalas }: { m: Material; sinTexto: string; escalas: TextosEscalas }) {
  const r = respuestasDe(m);
  if (m.tipo === "actividad") {
    return r[0] ? <p className="whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-sm text-oscuro">{r[0]}</p> : <p className="text-sm text-texto/70">{sinTexto}</p>;
  }
  if (m.tipo !== "cuestionario") return null;
  return (
    <ol className="flex flex-col gap-2">
      {m.preguntas.map((q, i) => (
        <li key={i} className="rounded-lg bg-white p-3 text-sm">
          <p className="font-semibold text-oscuro">{q.texto}</p>
          <p className="whitespace-pre-wrap break-words text-texto">{q.tipo === "escala" ? `${escalas[escalaDe(q)].opciones[Number(r[i])] ?? r[i]} (${r[i]} / 4)` : r[i]}</p>
        </li>
      ))}
    </ol>
  );
}
