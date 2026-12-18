"use client";

import { useState } from "react";
import SelectorHora from "@/components/SelectorHora";
import { estilosBoton } from "@/components/Button";
import { type CambiosCita, enlaceValido } from "@/lib/profesional/datos";
import { ESTADOS, colorDe, formatoMonto, nombreDe, type Cita, type ContextoPanel } from "@/lib/profesional/tipos";
import { campo, etiqueta, botonChico } from "./estilos";
import { claveDia, formatoDia, formatoHora, horaEnZona, minutosEntre, paredAUtc } from "@/lib/profesional/zona";


const METODOS = ["transferencia", "efectivo", "tarjeta", "otro"] as const;

// Una cita con todo lo que el profesional necesita: hora en SU zona horaria, paciente, enlace de Meet,
// estado, pago y edición. Se usa en Hoy, Agenda, la ficha del paciente y Asistencia.
export default function TarjetaCita({
  c,
  ctx,
  alCambiar,
  mostrarFecha = false,
}: {
  c: Cita;
  ctx: ContextoPanel;
  alCambiar: (id: string, cambios: CambiosCita) => Promise<boolean>;
  mostrarFecha?: boolean;
}) {
  const { t, tz, idioma, moneda } = ctx;
  const tc = t.cita;
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [fecha, setFecha] = useState(claveDia(c.inicio, tz));
  const [hora, setHora] = useState(horaEnZona(c.inicio, tz));
  const [minutos, setMinutos] = useState(minutosEntre(c.inicio, c.fin));
  const [meet, setMeet] = useState(c.enlace_meet ?? "");
  const [monto, setMonto] = useState(c.monto == null ? "" : String(c.monto));
  const [metodo, setMetodo] = useState(c.pago_metodo ?? "");

  async function aplicar(cambios: CambiosCita) {
    setOcupado(true);
    const ok = await alCambiar(c.id, cambios);
    setOcupado(false);
    setFallo(!ok);
    return ok;
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const importe = monto.trim() === "" ? null : Number(monto.replace(",", "."));
    if (!fecha || !(minutos > 0) || !enlaceValido(meet.trim()) || (importe !== null && !(importe >= 0))) {
      setFallo(true);
      return;
    }
    const inicio = paredAUtc(fecha, hora, tz);
    const ok = await aplicar({
      inicio: inicio.toISOString(),
      fin: new Date(inicio.getTime() + minutos * 60000).toISOString(),
      enlace_meet: meet.trim() || null,
      monto: importe,
      pago_metodo: metodo || null,
    });
    if (ok) setEditando(false);
  }

  const pagado = c.pago_estado === "pagado";
  const cancelada = c.estado === "cancelada";
  const color = colorDe(c.estado);

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-oscuro/10 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className={cancelada ? "opacity-60" : ""}>
          <p className="flex items-center gap-2 font-semibold text-oscuro">
            <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${color.punto}`} />
            <span className={cancelada ? "line-through" : ""}>
              {mostrarFecha && (
                <span className="capitalize">
                  {formatoDia(claveDia(c.inicio, tz), idioma, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                </span>
              )}
              {formatoHora(c.inicio, tz, idioma)}–{formatoHora(c.fin, tz, idioma)}
            </span>
          </p>
          <p className="text-texto/80">{nombreDe(c.paciente, tc.sinNombre)}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${color.etiqueta}`}>
          {t.estados[c.estado as keyof typeof t.estados] ?? c.estado}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        {c.enlace_meet ? (
          <a
            href={c.enlace_meet}
            target="_blank"
            rel="noopener noreferrer"
            className={estilosBoton("principal", "py-2 text-sm")}
          >
            {tc.abrirMeet}
          </a>
        ) : (
          <span className="text-texto/70">{tc.sinMeet}</span>
        )}
        <span
          className={`rounded-full px-3 py-1 font-semibold ${
            pagado ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"
          }`}
        >
          {c.servicio_nombre ? `${c.servicio_nombre} · ` : ""}
          {pagado ? tc.pagado : tc.pendiente}
          {c.monto != null && ` · ${formatoMonto(c.monto, moneda, idioma)}`}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-oscuro">
          {tc.estado}
          <select
            value={c.estado}
            disabled={ocupado}
            onChange={(e) => aplicar({ estado: e.target.value })}
            className="min-h-11 rounded-lg border border-oscuro/20 bg-white px-2 text-base font-normal text-texto"
          >
            {ESTADOS.map((x) => (
              <option key={x} value={x}>
                {t.estados[x]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={ocupado}
          onClick={() =>
            aplicar(
              pagado
                ? { pago_estado: "pendiente", pagado_en: null }
                : { pago_estado: "pagado", pagado_en: new Date().toISOString() },
            )
          }
          className={botonChico}
        >
          {pagado ? tc.marcarPendiente : tc.marcarPagado}
        </button>
        {!editando && (
          <button type="button" onClick={() => setEditando(true)} className={botonChico}>
            {tc.editar}
          </button>
        )}
        {fallo && (
          <span role="alert" className="text-sm font-medium text-oscuro">
            {tc.error}
          </span>
        )}
      </div>

      {editando && (
        <form onSubmit={guardar} className="flex flex-col gap-4 rounded-xl bg-fondo p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={etiqueta}>
              {tc.fecha}
              <input required type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
            </label>
            <label className={etiqueta}>
              {tc.duracion}
              <input
                required
                type="number"
                min={5}
                max={480}
                step={5}
                value={minutos}
                onChange={(e) => setMinutos(Number(e.target.value))}
                className={campo}
              />
            </label>
          </div>
          <SelectorHora valor={hora} alCambiar={setHora} etiqueta={tc.hora} idioma={idioma} />
          <label className={etiqueta}>
            {tc.meet}
            <input
              type="url"
              inputMode="url"
              placeholder="https://meet.google.com/…"
              maxLength={300}
              value={meet}
              onChange={(e) => setMeet(e.target.value)}
              className={campo}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={etiqueta}>
              {tc.monto} ({moneda})
              <input
                type="text"
                inputMode="decimal"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                className={campo}
              />
            </label>
            <label className={etiqueta}>
              {tc.metodo}
              <select value={metodo} onChange={(e) => setMetodo(e.target.value)} className={campo}>
                <option value="">{tc.metodos.ninguno}</option>
                {METODOS.map((m) => (
                  <option key={m} value={m}>
                    {tc.metodos[m]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={ocupado}
              className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
            >
              {ocupado ? tc.guardando : tc.guardar}
            </button>
            <button type="button" onClick={() => setEditando(false)} className={botonChico}>
              {tc.cancelar}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
