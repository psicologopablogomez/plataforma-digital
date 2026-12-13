"use client";

const caja =
  "min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const z = (n: number) => String(n).padStart(2, "0");

const TEXTOS = {
  es: { hora: "Hora", minutos: "Minutos" },
  en: { hora: "Hour", minutes: "Minutes", minutos: "Minutes" },
};

// Selector de hora con tres controles grandes: hora, minutos y AM/PM. El valor siempre es "HH:MM" en 24 horas.
export default function SelectorHora({
  valor,
  alCambiar,
  etiqueta,
  idioma = "es",
}: {
  valor: string;
  alCambiar: (nuevo: string) => void;
  etiqueta: string;
  idioma?: string;
}) {
  const t = idioma === "en" ? TEXTOS.en : TEXTOS.es;
  const [hh, mm] = (valor || "09:00").split(":").map(Number);
  const pm = hh >= 12;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  const minutos = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!minutos.includes(mm)) minutos.push(mm), minutos.sort((a, b) => a - b);

  const emitir = (h: number, m: number, esPm: boolean) => alCambiar(`${z((h % 12) + (esPm ? 12 : 0))}:${z(m)}`);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold text-oscuro">{etiqueta}</legend>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-texto/80">
          <span className="sr-only">{t.hora}</span>
          <select aria-label={t.hora} value={h12} onChange={(e) => emitir(Number(e.target.value), mm, pm)} className={caja}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </label>
        <span aria-hidden="true" className="font-bold text-oscuro">
          :
        </span>
        <select aria-label={t.minutos} value={mm} onChange={(e) => emitir(h12, Number(e.target.value), pm)} className={caja}>
          {minutos.map((m) => (
            <option key={m} value={m}>
              {z(m)}
            </option>
          ))}
        </select>
        <div role="group" aria-label="AM/PM" className="flex overflow-hidden rounded-lg border border-oscuro/20">
          {[false, true].map((esPm) => (
            <button
              key={String(esPm)}
              type="button"
              aria-pressed={pm === esPm}
              onClick={() => emitir(h12, mm, esPm)}
              className={`min-h-11 px-4 text-sm font-semibold ${
                pm === esPm ? "bg-azul text-white" : "bg-white text-azul hover:bg-azul/10"
              }`}
            >
              {esPm ? "PM" : "AM"}
            </button>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
