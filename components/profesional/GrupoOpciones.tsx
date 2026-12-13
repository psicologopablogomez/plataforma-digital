"use client";

import { idPropia, type Opcion } from "@/lib/opciones";
import { campo, etiqueta } from "./estilos";

// Un grupo de casillas (atenciones o áreas): opciones fijas, opciones propias y "Otras".
export default function GrupoOpciones({
  titulo,
  ayuda,
  predefinidas,
  propias,
  marcadas,
  alCambiar,
  alQuitarPropia,
  abierto,
  alAbrir,
  texto,
  alTexto,
  etiquetaOtras,
  ayudaOtras,
  textoOtras,
  textoQuitar,
}: {
  titulo: string;
  ayuda: string;
  predefinidas: Opcion[];
  propias: string[];
  marcadas: string[];
  alCambiar: (ids: string[]) => void;
  alQuitarPropia: (texto: string) => void;
  abierto: boolean;
  alAbrir: (abierto: boolean) => void;
  texto: string;
  alTexto: (texto: string) => void;
  etiquetaOtras: string;
  ayudaOtras: string;
  textoOtras: string;
  textoQuitar: string;
}) {
  const alternarId = (id: string) =>
    alCambiar(marcadas.includes(id) ? marcadas.filter((x) => x !== id) : [...marcadas, id]);
  const caja =
    "flex min-h-11 items-center gap-3 rounded-xl border border-oscuro/15 px-3 py-1 hover:border-azul hover:bg-azul/5";
  return (
    <fieldset>
      <legend className="font-bold text-oscuro">{titulo}</legend>
      <p className="mt-1 text-sm text-texto/80">{ayuda}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {predefinidas.map((o) => (
          <label key={o.id} className={caja}>
            <input
              type="checkbox"
              checked={marcadas.includes(o.id)}
              onChange={() => alternarId(o.id)}
              className="h-5 w-5 shrink-0 accent-azul"
            />
            {o.texto}
          </label>
        ))}
        {propias.map((x) => (
          <div key={x} className={caja + " justify-between"}>
            <label className="flex min-h-11 flex-1 items-center gap-3">
              <input
                type="checkbox"
                checked={marcadas.includes(idPropia(x))}
                onChange={() => alternarId(idPropia(x))}
                className="h-5 w-5 shrink-0 accent-azul"
              />
              {x}
            </label>
            <button
              type="button"
              onClick={() => alQuitarPropia(x)}
              aria-label={`${textoQuitar}: ${x}`}
              title={textoQuitar}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg font-bold text-azul hover:bg-azul hover:text-white"
            >
              ×
            </button>
          </div>
        ))}
        <label className={caja}>
          <input
            type="checkbox"
            checked={abierto}
            onChange={() => alAbrir(!abierto)}
            className="h-5 w-5 shrink-0 accent-azul"
          />
          {textoOtras}
        </label>
      </div>
      {abierto && (
        <label className={etiqueta + " mt-3"}>
          {etiquetaOtras}
          <input
            type="text"
            maxLength={200}
            value={texto}
            onChange={(e) => alTexto(e.target.value)}
            className={campo}
          />
          <span className="text-xs font-normal text-texto/70">{ayudaOtras}</span>
        </label>
      )}
    </fieldset>
  );
}
