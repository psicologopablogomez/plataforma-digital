"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { botonChico } from "@/components/profesional/estilos";
import { agendarCita, cancelarCita, reprogramarCita, type ResultadoCita } from "@/lib/acciones-citas-paciente";
import { enlaceSeguro, SELECT_CITA_PACIENTE, type CitaPaciente, type ContextoPaciente } from "@/lib/paciente/tipos";
import { COLOR_ESTADO, colorDe, ESTADOS } from "@/lib/profesional/tipos";
import { claveDia, formatoDia, formatoHora } from "@/lib/profesional/zona";
import { plantilla } from "@/components/profesional/estilos";
import SelectorHorario from "./SelectorHorario";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";
const HORA = 3600000;
const MAX_REPROGRAMACIONES = 2;

type Accion = null | { tipo: "agendar" } | { tipo: "reprogramar"; cita: CitaPaciente } | { tipo: "cancelar"; cita: CitaPaciente };

function FilaCita({
  c,
  ctx,
  ahora,
  alAccion,
}: {
  c: CitaPaciente;
  ctx: ContextoPaciente;
  ahora: number;
  alAccion?: (a: Accion) => void;
}) {
  const { t, tz, idioma } = ctx;
  const color = colorDe(c.estado);
  const prof = ctx.profesionales.get(c.profesional_id);
  const link = enlaceSeguro(c.enlace_meet);
  const programada = c.estado === "programada" && c.fin >= new Date(ahora).toISOString();
  const conPlazo = new Date(c.inicio).getTime() - ahora >= 24 * HORA;
  const restantes = MAX_REPROGRAMACIONES - c.reprogramaciones;
  return (
    <li className="flex flex-col gap-3 border-b border-oscuro/10 pb-3 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-semibold text-oscuro">
            <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${color.punto}`} />
            <span className={c.estado === "cancelada" ? "capitalize line-through opacity-70" : "capitalize"}>
              {formatoDia(claveDia(c.inicio, tz), idioma, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} ·{" "}
              {formatoHora(c.inicio, tz, idioma)}–{formatoHora(c.fin, tz, idioma)}
            </span>
          </p>
          {prof && <p className="text-sm text-texto/80">{prof}</p>}
          {c.estado === "cancelada" && c.cancelacion_tipo && (
            <p className="text-sm text-texto/70">{t.citas.cancelacion[c.cancelacion_tipo as keyof typeof t.citas.cancelacion]}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${color.etiqueta}`}>
            {t.citas.estados[c.estado as keyof typeof t.citas.estados] ?? c.estado}
          </span>
          {programada && link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className={estilosBoton("principal", "py-2 text-sm")}>
              {t.citas.entrar}
            </a>
          )}
        </div>
      </div>
      {programada && alAccion && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!conPlazo || restantes <= 0}
            onClick={() => alAccion({ tipo: "reprogramar", cita: c })}
            className={botonChico}
          >
            {t.citas.reprogramar}
          </button>
          <button type="button" onClick={() => alAccion({ tipo: "cancelar", cita: c })} className={botonChico}>
            {t.citas.cancelar}
          </button>
          <span className="text-xs text-texto/70">
            {!conPlazo
              ? t.citas.sinPlazo
              : restantes <= 0
                ? t.citas.sinReprogramaciones
                : plantilla(restantes === 1 ? t.citas.quedaUna : t.citas.quedan, { n: restantes })}
          </span>
        </div>
      )}
    </li>
  );
}

// Mis citas: próximas e historial en la zona horaria de la persona. Agenda con su saldo de sesiones,
// reprograma (máximo 2, hasta 24 horas antes) y cancela (con más de 24 horas elige saldo o reembolso).
export default function SeccionCitas({ ctx }: { ctx: ContextoPaciente }) {
  const { t, tz, sb, usuario } = ctx;
  const tc = t.citas;
  const [citas, setCitas] = useState<CitaPaciente[] | null>(null);
  const [saldo, setSaldo] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [accion, setAccion] = useState<Accion>(null);
  const [aviso, setAviso] = useState("");
  const [opcion, setOpcion] = useState<"saldo" | "reembolso">("saldo");
  const [ocupado, setOcupado] = useState(false);
  const [n, setN] = useState(0);
  const ahora = useMemo(() => Date.now(), [n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let activo = true;
    Promise.all([
      sb.from("citas").select(SELECT_CITA_PACIENTE).eq("paciente_id", usuario.id).order("inicio", { ascending: false }).limit(200),
      sb.from("lotes_sesiones").select("total, usadas, vence_en").eq("paciente_id", usuario.id),
    ]).then(([a, b]) => {
      if (!activo) return;
      setError(Boolean(a.error));
      setCitas((a.data as unknown as CitaPaciente[]) ?? []);
      const ahoraIso = new Date().toISOString();
      setSaldo(
        ((b.data as { total: number; usadas: number; vence_en: string | null }[] | null) ?? [])
          .filter((l) => !l.vence_en || l.vence_en > ahoraIso)
          .reduce((s, l) => s + (l.total - l.usadas), 0),
      );
    });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, n]);

  const recargar = useCallback(() => setN((x) => x + 1), []);
  const textoCodigo = (r: ResultadoCita) => tc.errores[r.codigo as keyof typeof tc.errores] ?? tc.errores.otro;

  async function agendar(inicio: string) {
    const r = await agendarCita(inicio, tz, ctx.idioma);
    if (r.codigo === "ok") {
      setAccion(null);
      setAviso(tc.exito.agendada);
      recargar();
    }
    return r;
  }

  async function reprogramar(cita: CitaPaciente, inicio: string) {
    const r = await reprogramarCita(cita.id, inicio);
    if (r.codigo === "ok") {
      setAccion(null);
      setAviso(tc.exito.reprogramada);
      recargar();
    }
    return r;
  }

  async function cancelar(cita: CitaPaciente) {
    setOcupado(true);
    const r = await cancelarCita(cita.id, opcion);
    setOcupado(false);
    if (r.codigo === "ok") {
      setAccion(null);
      const conPlazo = new Date(cita.inicio).getTime() - Date.now() > 24 * HORA;
      setAviso(!cita.lote_id || !conPlazo ? tc.exito.cancelada : opcion === "reembolso" ? tc.exito.canceladaReembolso : tc.exito.canceladaSaldo);
      recargar();
    } else setAviso(textoCodigo(r));
  }

  const proximas = (citas ?? [])
    .filter((c) => c.estado === "programada" && c.fin >= new Date(ahora).toISOString())
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const historial = (citas ?? []).filter((c) => !proximas.includes(c));
  const cancelando = accion?.tipo === "cancelar" ? accion.cita : null;
  const cancelandoConPlazo = cancelando ? new Date(cancelando.inicio).getTime() - Date.now() > 24 * HORA : false;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-texto/70">{t.inicio.zona.replace("{zona}", tz)}</p>
        <p className="text-sm font-semibold text-oscuro">
          {saldo === null ? "" : plantilla(tc.saldo, { n: saldo })}
        </p>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-texto/80" aria-label={tc.leyenda}>
        {ESTADOS.map((e) => (
          <li key={e} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-3 w-3 rounded-full ${COLOR_ESTADO[e].punto}`} />
            {tc.estados[e]}
          </li>
        ))}
      </ul>

      {aviso && (
        <p role="status" className="rounded-xl bg-turquesa/15 p-3 text-sm font-medium text-oscuro">
          {aviso}
        </p>
      )}

      <section className={tarjeta + " flex flex-col gap-4"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-oscuro">{tc.proximas}</h3>
          {accion?.tipo !== "agendar" && (
            <button
              type="button"
              onClick={() => {
                setAviso("");
                setAccion({ tipo: "agendar" });
              }}
              className={estilosBoton("principal", "py-2")}
            >
              {tc.agendar}
            </button>
          )}
        </div>

        {accion?.tipo === "agendar" &&
          (saldo === 0 ? (
            <div className="rounded-xl bg-naranja/15 p-4 text-sm font-medium text-oscuro">
              <p>{tc.sinSaldo}</p>
              <button type="button" onClick={() => setAccion(null)} className={botonChico + " mt-3"}>
                {tc.volver}
              </button>
            </div>
          ) : (
            <SelectorHorario ctx={ctx} textoConfirmar={tc.confirmarAgendar} alConfirmar={agendar} alCancelar={() => setAccion(null)} />
          ))}

        {accion?.tipo === "reprogramar" && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-oscuro">{tc.reprogramarTitulo}</p>
            <SelectorHorario
              ctx={ctx}
              textoConfirmar={tc.confirmarReprogramar}
              alConfirmar={(inicio) => reprogramar(accion.cita, inicio)}
              alCancelar={() => setAccion(null)}
            />
          </div>
        )}

        {cancelando && (
          <div role="alertdialog" className="flex flex-col gap-3 rounded-xl bg-naranja/15 p-4">
            <p className="font-semibold text-oscuro">{tc.cancelarTitulo}</p>
            {!cancelando.lote_id ? (
              <p className="text-sm text-oscuro">{tc.cancelarSinSaldo}</p>
            ) : cancelandoConPlazo ? (
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm text-oscuro">{tc.cancelarMas24}</legend>
                {(["saldo", "reembolso"] as const).map((o) => (
                  <label key={o} className="flex min-h-11 items-start gap-3 text-sm">
                    <input type="radio" name="opcion-cancelacion" checked={opcion === o} onChange={() => setOpcion(o)} className="mt-1 h-5 w-5 accent-azul" />
                    <span>{o === "saldo" ? tc.opcionSaldo : tc.opcionReembolso}</span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <p className="text-sm font-medium text-oscuro">{tc.cancelarMenos24}</p>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={ocupado}
                onClick={() => cancelar(cancelando)}
                className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
              >
                {ocupado ? tc.cancelando : tc.siCancelar}
              </button>
              <button type="button" onClick={() => setAccion(null)} className={botonChico}>
                {tc.volver}
              </button>
            </div>
          </div>
        )}

        {citas === null ? (
          <p className="text-texto/80">{t.cargando}</p>
        ) : error ? (
          <p role="alert" className="text-texto/80">{t.errorDatos}</p>
        ) : proximas.length === 0 ? (
          <p className="text-texto/80">{tc.vacioProximas}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {proximas.map((c) => (
              <FilaCita
                key={c.id}
                c={c}
                ctx={ctx}
                ahora={ahora}
                alAccion={(a) => {
                  setAviso("");
                  setOpcion("saldo");
                  setAccion(a);
                }}
              />
            ))}
          </ul>
        )}
      </section>

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tc.historial}</h3>
        {citas === null ? null : historial.length === 0 ? (
          <p className="mt-3 text-texto/80">{tc.vacioHistorial}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {historial.map((c) => (
              <FilaCita key={c.id} c={c} ctx={ctx} ahora={ahora} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
