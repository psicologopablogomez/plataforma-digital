"use client";

import { useMemo, useState } from "react";
import { useCitas, usePacientes } from "@/lib/profesional/usar-citas";
import { ESTADOS, colorDe, nombreDe, type Cita, type ContextoPanel } from "@/lib/profesional/tipos";
import {
  claveDia,
  diaDeSemana,
  formatoDia,
  formatoHora,
  hoyEn,
  inicioDeMes,
  inicioDeSemana,
  rangoDeDias,
  sumarDias,
  sumarMeses,
} from "@/lib/profesional/zona";
import FormularioCitaPro from "./FormularioCitaPro";
import TarjetaCita from "./TarjetaCita";
import { botonChico, tarjeta } from "./estilos";

type Vista = "semana" | "mes";

// Agenda del profesional: vista de semana o de mes, siempre en su zona horaria.
export default function SeccionAgenda({ ctx }: { ctx: ContextoPanel }) {
  const { t, tz, idioma } = ctx;
  const ta = t.agenda;
  const hoy = hoyEn(tz);
  const [vista, setVista] = useState<Vista>("semana");
  const [ancla, setAncla] = useState(hoy);
  const [diaSel, setDiaSel] = useState<string | null>(null);
  const [formAbierto, setFormAbierto] = useState(false);

  // Días que se muestran: 7 (semana) o 42 (mes, desde el lunes de la primera semana)
  const dias = useMemo(() => {
    const primero = vista === "semana" ? inicioDeSemana(ancla) : inicioDeSemana(inicioDeMes(ancla));
    return Array.from({ length: vista === "semana" ? 7 : 42 }, (_, i) => sumarDias(primero, i));
  }, [vista, ancla]);
  const rango = useMemo(() => rangoDeDias(dias[0], sumarDias(dias[dias.length - 1], 1), tz), [dias, tz]);

  const { citas, cargando, error, recargar, cambiar } = useCitas(ctx.sb, ctx.usuario.id, rango);
  const { lista: asignados } = usePacientes(ctx.sb, ctx.usuario.id);
  const pacientesActivos = (asignados ?? [])
    .filter((a) => !a.alta_en)
    .map((a) => ({ id: a.paciente_id, nombre: nombreDe(a.paciente, ta.paciente) }));

  const porDia = useMemo(() => {
    const m = new Map<string, Cita[]>();
    for (const c of citas) {
      const k = claveDia(c.inicio, tz);
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    return m;
  }, [citas, tz]);

  const mesActual = ancla.slice(0, 7);
  const titulo =
    vista === "mes"
      ? formatoDia(inicioDeMes(ancla), idioma, { month: "long", year: "numeric" })
      : `${formatoDia(dias[0], idioma, { day: "numeric", month: "short" })} – ${formatoDia(dias[6], idioma, { day: "numeric", month: "short", year: "numeric" })}`;

  const mover = (n: number) => setAncla(vista === "mes" ? sumarMeses(ancla, n) : sumarDias(ancla, 7 * n));
  const elegirDia = (d: string) => {
    setDiaSel(d);
    setFormAbierto(true);
    requestAnimationFrame(() =>
      document.getElementById("formulario-cita")?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    );
  };

  const citasVisibles = vista === "mes" ? citas.filter((c) => claveDia(c.inicio, tz).slice(0, 7) === mesActual) : citas;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-oscuro first-letter:uppercase">{titulo}</h3>
        <div className="flex flex-wrap gap-2">
          <div role="group" aria-label={ta.vista} className="flex gap-1 rounded-full border border-azul p-1">
            {(["semana", "mes"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vista === v}
                onClick={() => setVista(v)}
                className={`min-h-9 rounded-full px-4 text-sm font-semibold ${
                  vista === v ? "bg-azul text-white" : "text-azul hover:bg-azul/10"
                }`}
              >
                {ta[v]}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => mover(-1)} className={botonChico}>
            ← {ta.anterior}
          </button>
          <button type="button" onClick={() => setAncla(hoy)} className={botonChico}>
            {ta.hoy}
          </button>
          <button type="button" onClick={() => mover(1)} className={botonChico}>
            {ta.siguiente} →
          </button>
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-texto/80" aria-label={ta.leyenda}>
        {ESTADOS.map((e) => (
          <li key={e} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-3 w-3 rounded-full ${colorDe(e).punto}`} />
            {t.estados[e]}
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold uppercase text-texto/70">
        {dias.slice(0, 7).map((d) => (
          <span key={d}>{formatoDia(d, idioma, { weekday: "short" })}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {dias.map((d) => {
          const delDia = porDia.get(d) ?? [];
          const fuera = vista === "mes" && d.slice(0, 7) !== mesActual;
          const columna = diaDeSemana(d);
          const alineacion = columna >= 5 ? "right-0" : "left-1/2 -translate-x-1/2";
          return (
            <div
              key={d}
              role="button"
              tabIndex={0}
              aria-pressed={diaSel === d}
              aria-label={formatoDia(d, idioma, { weekday: "long", day: "numeric", month: "long" })}
              onClick={() => elegirDia(d)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  elegirDia(d);
                }
              }}
              className={`group relative flex cursor-pointer flex-col items-center gap-1 rounded-lg border p-1 hover:border-azul focus:outline-none focus-visible:ring-2 focus-visible:ring-azul ${
                vista === "semana" ? "min-h-28 sm:min-h-36" : "min-h-16 sm:min-h-20"
              } ${
                diaSel === d
                  ? "border-azul bg-azul/25 ring-2 ring-azul"
                  : d === hoy
                    ? "border-azul bg-azul/10"
                    : "border-oscuro/10 bg-white"
              } ${fuera ? "opacity-40" : ""}`}
            >
              <span className="text-sm font-semibold text-oscuro">{Number(d.slice(8))}</span>
              {vista === "semana" ? (
                <span className="flex w-full flex-col gap-1">
                  {delDia.map((c) => (
                    <span
                      key={c.id}
                      className={`truncate rounded px-1 py-0.5 text-left text-[11px] font-semibold ${colorDe(c.estado).pastilla}`}
                    >
                      {formatoHora(c.inicio, tz, idioma)} {nombreDe(c.paciente, "")}
                    </span>
                  ))}
                </span>
              ) : (
                delDia.length > 0 && (
                  <span className="flex flex-wrap justify-center gap-1">
                    {ESTADOS.map((e) => {
                      const n = delDia.filter((c) => c.estado === e).length;
                      return (
                        n > 0 && (
                          <span
                            key={e}
                            title={t.estados[e]}
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${colorDe(e).pastilla}`}
                          >
                            <span className="sr-only">{t.estados[e]}: </span>
                            {n}
                          </span>
                        )
                      );
                    })}
                  </span>
                )
              )}
              {delDia.length > 0 && (
                <ul
                  role="tooltip"
                  className={`pointer-events-none absolute top-full z-20 mt-1 hidden w-56 max-w-[70vw] flex-col gap-1 rounded-xl border border-oscuro/15 bg-white p-3 text-left text-xs shadow-lg group-hover:flex group-focus:flex ${alineacion}`}
                >
                  {delDia.map((c) => (
                    <li key={c.id} className="flex flex-col">
                      <span className="font-bold text-oscuro">{nombreDe(c.paciente, ta.paciente)}</span>
                      <span className="text-texto/80">
                        {formatoHora(c.inicio, tz, idioma)}–{formatoHora(c.fin, tz, idioma)}
                      </span>
                      <span className={`mt-0.5 w-fit rounded-full px-2 py-0.5 font-semibold ${colorDe(c.estado).etiqueta}`}>
                        {t.estados[c.estado as keyof typeof t.estados] ?? c.estado}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {formAbierto ? (
        <FormularioCitaPro
          ctx={ctx}
          pacientes={pacientesActivos}
          dia={diaSel}
          alCerrar={() => {
            setFormAbierto(false);
            setDiaSel(null);
          }}
          alCrear={recargar}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setFormAbierto(true)} className={botonChico}>
            {ta.nueva}
          </button>
          <span className="text-sm text-texto/80">{ta.pista}</span>
        </div>
      )}

      <div className={tarjeta}>
        <h4 className="font-bold text-oscuro">{ta.citasDelRango}</h4>
        {cargando ? (
          <p className="mt-2 text-texto/80">{t.cargando}</p>
        ) : error ? (
          <p role="alert" className="mt-2 text-texto/80">{t.errorDatos}</p>
        ) : citasVisibles.length === 0 ? (
          <p className="mt-2 text-texto/80">{ta.vacioRango}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {citasVisibles.map((c) => (
              <TarjetaCita key={c.id} c={c} ctx={ctx} alCambiar={cambiar} mostrarFecha />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
