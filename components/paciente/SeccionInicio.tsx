"use client";

import { useEffect, useMemo, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { enlaceSeguro, SELECT_CITA_PACIENTE, type CitaPaciente, type ContextoPaciente } from "@/lib/paciente/tipos";
import { claveDia, formatoDia, formatoHora, hoyEn } from "@/lib/profesional/zona";
import { plantilla } from "@/components/profesional/estilos";

type Seccion = "inicio" | "citas" | "pagos" | "escucha" | "recursos" | "perfil";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";

// Inicio: próxima cita con su enlace de Meet, avisos del día y accesos rápidos. Todo con datos reales.
export default function SeccionInicio({
  ctx,
  consentimientoAceptado,
  alIr,
}: {
  ctx: ContextoPaciente;
  consentimientoAceptado: boolean;
  alIr: (s: Seccion) => void;
}) {
  const { t, tz, idioma } = ctx;
  const ti = t.inicio;
  const [citas, setCitas] = useState<CitaPaciente[] | null>(null);
  const [error, setError] = useState(false);
  // El instante "ahora" se fija una vez al abrir la pantalla.
  const ahora = useMemo(() => new Date().toISOString(), []);

  useEffect(() => {
    let activo = true;
    ctx.sb
      .from("citas")
      .select(SELECT_CITA_PACIENTE)
      .eq("paciente_id", ctx.usuario.id)
      .neq("estado", "cancelada")
      .or(`fin.gte.${ahora},pago_estado.eq.pendiente`)
      .order("inicio")
      .limit(50)
      .then(({ data, error: e }) => {
        if (!activo) return;
        setError(Boolean(e));
        setCitas((data as unknown as CitaPaciente[]) ?? []);
      });
    return () => {
      activo = false;
    };
  }, [ctx.sb, ctx.usuario.id, ahora]);

  const proximas = (citas ?? []).filter((c) => c.estado === "programada" && c.fin >= ahora);
  const proxima = proximas[0];
  const hoy = hoyEn(tz);
  const deHoy = proximas.filter((c) => claveDia(c.inicio, tz) === hoy);
  const pendientes = (citas ?? []).filter((c) => c.pago_estado === "pendiente" && c.monto != null && c.estado !== "cancelada");

  return (
    <div className="flex flex-col gap-4">
      {(deHoy.length > 0 || pendientes.length > 0 || !consentimientoAceptado) && (
        <ul className="flex flex-col gap-2" aria-label={ti.avisos}>
          {deHoy.map((c) => (
            <li key={c.id} className="rounded-xl bg-turquesa/20 p-3 text-sm font-medium text-oscuro">
              {plantilla(ti.sesionHoy, { hora: formatoHora(c.inicio, tz, idioma) })}
            </li>
          ))}
          {pendientes.length > 0 && (
            <li className="rounded-xl bg-naranja/15 p-3 text-sm font-medium text-oscuro">
              {plantilla(pendientes.length === 1 ? ti.pagoPendiente : ti.pagosPendientes, { n: pendientes.length })}{" "}
              <button type="button" onClick={() => alIr("pagos")} className="font-semibold text-azul underline">
                {ti.verPagos}
              </button>
            </li>
          )}
          {!consentimientoAceptado && (
            <li className="rounded-xl bg-naranja/15 p-3 text-sm font-medium text-oscuro">
              {ti.consentimientoPendiente}{" "}
              <button type="button" onClick={() => alIr("perfil")} className="font-semibold text-azul underline">
                {ti.irPerfil}
              </button>
            </li>
          )}
        </ul>
      )}

      <section className={tarjeta + " flex flex-col gap-4"}>
        <h3 className="text-lg font-bold text-oscuro">{ti.proxima}</h3>
        {citas === null ? (
          <p className="text-texto/80">{t.cargando}</p>
        ) : error ? (
          <p role="alert" className="text-texto/80">{t.errorDatos}</p>
        ) : !proxima ? (
          <p className="text-texto/80">{ti.sinProxima}</p>
        ) : (
          <>
            <p className="font-editorial text-2xl capitalize text-oscuro">
              {formatoDia(claveDia(proxima.inicio, tz), idioma, { weekday: "long", day: "numeric", month: "long" })} ·{" "}
              {formatoHora(proxima.inicio, tz, idioma)}
            </p>
            <p className="text-sm text-texto/70">{plantilla(ti.zona, { zona: tz })}</p>
            {ctx.profesionales.get(proxima.profesional_id) && (
              <p className="text-texto/80">
                {plantilla(ti.con, { nombre: ctx.profesionales.get(proxima.profesional_id) ?? "" })}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {enlaceSeguro(proxima.enlace_meet) ? (
                <a href={enlaceSeguro(proxima.enlace_meet)!} target="_blank" rel="noopener noreferrer" className={estilosBoton("principal")}>
                  {ti.entrar}
                </a>
              ) : (
                <span className="text-sm text-texto/70">{ti.sinMeet}</span>
              )}
              <button type="button" onClick={() => alIr("citas")} className={estilosBoton("contorno")}>
                {ti.verCitas}
              </button>
            </div>
          </>
        )}
      </section>

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{ti.accesos}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {(
            [
              ["citas", ti.accesoCitas],
              ["pagos", ti.accesoPagos],
              ["escucha", ti.accesoEscucha],
            ] as const
          ).map(([id, texto]) => (
            <button
              key={id}
              type="button"
              onClick={() => alIr(id)}
              className="min-h-14 rounded-xl border border-azul px-4 py-3 text-left font-semibold text-azul hover:bg-azul hover:text-white"
            >
              {texto}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
