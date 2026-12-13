"use client";

import { useMemo, useState } from "react";
import { useCitas } from "@/lib/profesional/usar-citas";
import { colorDe, nombreDe, type ContextoPanel } from "@/lib/profesional/tipos";
import { formatoDia, formatoHora, claveDia, hoyEn, inicioDeMes, rangoDeDias, sumarMeses } from "@/lib/profesional/zona";
import { botonChico, plantilla, tarjeta } from "./estilos";

// Asistencia: (1) sesiones ya ocurridas que faltan por registrar y (2) resumen por paciente y por mes.
// Porcentaje de asistencia = realizadas / (realizadas + no asistió + canceladas) de ese mes.
export default function SeccionAsistencia({ ctx }: { ctx: ContextoPanel }) {
  const { t, tz, idioma } = ctx;
  const tas = t.asistencia;
  const hoy = hoyEn(tz);
  const [mes, setMes] = useState(inicioDeMes(hoy));

  // Pendientes: sesiones "programadas" de los últimos 90 días cuya hora ya pasó
  const ventana = useMemo(() => {
    const ahora = new Date();
    return { desde: new Date(ahora.getTime() - 90 * 86400000).toISOString(), hasta: ahora.toISOString() };
  }, []);
  const pend = useCitas(ctx.sb, ctx.usuario.id, ventana);
  const porRegistrar = pend.citas.filter((c) => c.estado === "programada" && new Date(c.fin) <= new Date());

  const rangoMes = useMemo(() => rangoDeDias(mes, sumarMeses(mes, 1), tz), [mes, tz]);
  const delMes = useCitas(ctx.sb, ctx.usuario.id, rangoMes);

  async function registrar(id: string, estado: string) {
    const ok = await pend.cambiar(id, { estado });
    if (ok) delMes.recargar();
    return ok;
  }

  const filas = useMemo(() => {
    const m = new Map<string, { nombre: string; real: number; falto: number; cancel: number; prog: number }>();
    for (const c of delMes.citas) {
      const f = m.get(c.paciente_id) ?? {
        nombre: nombreDe(c.paciente, t.cita.sinNombre),
        real: 0,
        falto: 0,
        cancel: 0,
        prog: 0,
      };
      if (c.estado === "realizada") f.real++;
      else if (c.estado === "no_asistio") f.falto++;
      else if (c.estado === "cancelada") f.cancel++;
      else f.prog++;
      m.set(c.paciente_id, f);
    }
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, idioma));
  }, [delMes.citas, idioma, t.cita.sinNombre]);

  const total = filas.reduce(
    (s, f) => ({ real: s.real + f.real, falto: s.falto + f.falto, cancel: s.cancel + f.cancel, prog: s.prog + f.prog }),
    { real: 0, falto: 0, cancel: 0, prog: 0 },
  );
  const porcentaje = (f: { real: number; falto: number; cancel: number }) => {
    const base = f.real + f.falto + f.cancel;
    return base === 0 ? "—" : `${Math.round((f.real / base) * 100)} %`;
  };

  return (
    <section className="flex flex-col gap-6">
      <div className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tas.porRegistrar}</h3>
        <p className="mt-1 text-sm text-texto/80">{tas.porRegistrarAyuda}</p>
        {pend.cargando ? (
          <p className="mt-3 text-texto/80">{t.cargando}</p>
        ) : pend.error ? (
          <p role="alert" className="mt-3 text-texto/80">{t.errorDatos}</p>
        ) : porRegistrar.length === 0 ? (
          <p className="mt-3 text-texto/80">{tas.todoAlDia}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {porRegistrar.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-oscuro/10 pb-3">
                <span>
                  <span className="flex items-center gap-2 font-semibold text-oscuro">
                    <span aria-hidden="true" className={`h-3 w-3 rounded-full ${colorDe(c.estado).punto}`} />
                    <span className="capitalize">
                      {formatoDia(claveDia(c.inicio, tz), idioma, { weekday: "short", day: "numeric", month: "short" })}
                    </span>{" "}
                    · {formatoHora(c.inicio, tz, idioma)}
                  </span>
                  <span className="text-texto/80">{nombreDe(c.paciente, t.cita.sinNombre)}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => registrar(c.id, "realizada")} className={botonChico}>
                    {tas.asistio}
                  </button>
                  <button type="button" onClick={() => registrar(c.id, "no_asistio")} className={botonChico}>
                    {t.estados.no_asistio}
                  </button>
                  <button type="button" onClick={() => registrar(c.id, "cancelada")} className={botonChico}>
                    {t.estados.cancelada}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={tarjeta}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-oscuro first-letter:uppercase">
            {tas.resumen} · {formatoDia(mes, idioma, { month: "long", year: "numeric" })}
          </h3>
          <div className="flex gap-2">
            <button type="button" onClick={() => setMes(sumarMeses(mes, -1))} className={botonChico}>
              ← {tas.anterior}
            </button>
            <button type="button" onClick={() => setMes(inicioDeMes(hoy))} className={botonChico}>
              {tas.esteMes}
            </button>
            <button type="button" onClick={() => setMes(sumarMeses(mes, 1))} className={botonChico}>
              {tas.siguiente} →
            </button>
          </div>
        </div>

        {delMes.cargando ? (
          <p className="mt-3 text-texto/80">{t.cargando}</p>
        ) : delMes.error ? (
          <p role="alert" className="mt-3 text-texto/80">{t.errorDatos}</p>
        ) : filas.length === 0 ? (
          <p className="mt-3 text-texto/80">{tas.vacio}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead>
                <tr className="border-b border-oscuro/20 text-xs uppercase text-texto/70">
                  <th className="py-2 pr-3">{tas.paciente}</th>
                  <th className="px-2 py-2 text-center">{t.estados.realizada}</th>
                  <th className="px-2 py-2 text-center">{t.estados.no_asistio}</th>
                  <th className="px-2 py-2 text-center">{t.estados.cancelada}</th>
                  <th className="px-2 py-2 text-center">{t.estados.programada}</th>
                  <th className="px-2 py-2 text-center">{tas.porcentaje}</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.nombre} className="border-b border-oscuro/10">
                    <th scope="row" className="py-2 pr-3 font-semibold text-oscuro">{f.nombre}</th>
                    <td className="px-2 py-2 text-center">{f.real}</td>
                    <td className="px-2 py-2 text-center">{f.falto}</td>
                    <td className="px-2 py-2 text-center">{f.cancel}</td>
                    <td className="px-2 py-2 text-center">{f.prog}</td>
                    <td className="px-2 py-2 text-center font-semibold text-oscuro">{porcentaje(f)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-oscuro">
                  <th scope="row" className="py-2 pr-3">{tas.total}</th>
                  <td className="px-2 py-2 text-center">{total.real}</td>
                  <td className="px-2 py-2 text-center">{total.falto}</td>
                  <td className="px-2 py-2 text-center">{total.cancel}</td>
                  <td className="px-2 py-2 text-center">{total.prog}</td>
                  <td className="px-2 py-2 text-center">{porcentaje(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-texto/70">{plantilla(tas.nota, {})}</p>
      </div>
    </section>
  );
}
