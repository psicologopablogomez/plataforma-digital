"use client";

import { useEffect, useMemo, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { botonChico } from "@/components/profesional/estilos";
import { obtenerHorarios, type ResultadoCita } from "@/lib/acciones-citas-paciente";
import type { ContextoPaciente } from "@/lib/paciente/tipos";
import { claveDia, formatoDia, formatoHora, hoyEn, sumarDias } from "@/lib/profesional/zona";

// Elegir día y hora entre los horarios libres reales del profesional (vienen de Cal.com, calculados en el servidor).
// Sirve para agendar una sesión nueva y para reprogramar una existente.
export default function SelectorHorario({
  ctx,
  textoConfirmar,
  alConfirmar,
  alCancelar,
  profesionalId,
}: {
  ctx: ContextoPaciente;
  textoConfirmar: string;
  alConfirmar: (inicio: string) => Promise<ResultadoCita>;
  alCancelar: () => void;
  profesionalId?: string;
}) {
  const { t, tz, idioma } = ctx;
  const th = t.citas;
  const hoy = hoyEn(tz);
  const [desde, setDesde] = useState(hoy);
  const [horarios, setHorarios] = useState<string[] | null>(null);
  const [error, setError] = useState<string>("");
  const [dia, setDia] = useState<string | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let activo = true;
    setHorarios(null);
    setError("");
    setDia(null);
    setHora(null);
    obtenerHorarios(desde, 7, tz, profesionalId).then((r) => {
      if (!activo) return;
      if (r.codigo === "ok") setHorarios(r.horarios ?? []);
      else {
        setHorarios([]);
        setError(th.errores[r.codigo as keyof typeof th.errores] ?? th.errores.otro);
      }
    });
    return () => {
      activo = false;
    };
  }, [desde, tz, th.errores]);

  const porDia = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const h of horarios ?? []) {
      const k = claveDia(h, tz);
      m.set(k, [...(m.get(k) ?? []), h]);
    }
    return m;
  }, [horarios, tz]);
  const dias = [...porDia.keys()].sort();

  async function confirmar() {
    if (!hora) return;
    setEnviando(true);
    setError("");
    const r = await alConfirmar(hora);
    setEnviando(false);
    if (r.codigo !== "ok") setError(th.errores[r.codigo as keyof typeof th.errores] ?? th.errores.otro);
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-azul/30 bg-fondo p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-texto/80">{th.zonaHorarios.replace("{zona}", tz)}</p>
        <div className="flex gap-2">
          <button type="button" disabled={desde <= hoy} onClick={() => setDesde(sumarDias(desde, -7) < hoy ? hoy : sumarDias(desde, -7))} className={botonChico}>
            ← {th.semanaAnterior}
          </button>
          <button type="button" onClick={() => setDesde(sumarDias(desde, 7))} className={botonChico}>
            {th.semanaSiguiente} →
          </button>
        </div>
      </div>

      {horarios === null ? (
        <p className="text-texto/80">{th.cargandoHorarios}</p>
      ) : dias.length === 0 ? (
        <p role={error ? "alert" : undefined} className="text-texto/80">{error || th.sinHorarios}</p>
      ) : (
        <>
          <div role="group" aria-label={th.elegirDia} className="flex flex-wrap gap-2">
            {dias.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={dia === d}
                onClick={() => {
                  setDia(d);
                  setHora(null);
                }}
                className={
                  dia === d
                    ? "min-h-11 rounded-full bg-azul px-4 py-2 text-sm font-semibold capitalize text-white"
                    : botonChico + " capitalize"
                }
              >
                {formatoDia(d, idioma, { weekday: "short", day: "numeric", month: "short" })}
              </button>
            ))}
          </div>
          {dia && (
            <div role="group" aria-label={th.elegirHora} className="flex flex-wrap gap-2">
              {(porDia.get(dia) ?? []).map((h) => (
                <button
                  key={h}
                  type="button"
                  aria-pressed={hora === h}
                  onClick={() => setHora(h)}
                  className={
                    hora === h
                      ? "min-h-11 rounded-lg bg-turquesa px-4 py-2 text-sm font-semibold text-oscuro"
                      : "min-h-11 rounded-lg border border-oscuro/20 bg-white px-4 py-2 text-sm font-semibold text-oscuro hover:border-azul"
                  }
                >
                  {formatoHora(h, tz, idioma)}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {error && dias.length > 0 && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!hora || enviando}
          onClick={confirmar}
          className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
        >
          {enviando ? th.confirmando : textoConfirmar}
        </button>
        <button type="button" onClick={alCancelar} className={botonChico}>
          {th.volver}
        </button>
        {hora && (
          <span className="text-sm text-texto/80">
            {formatoDia(claveDia(hora, tz), idioma, { weekday: "long", day: "numeric", month: "long" })} · {formatoHora(hora, tz, idioma)}
          </span>
        )}
      </div>
    </div>
  );
}
