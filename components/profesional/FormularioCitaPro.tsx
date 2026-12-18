"use client";

import { useEffect, useState } from "react";
import SelectorHora from "@/components/SelectorHora";
import { estilosBoton } from "@/components/Button";
import { crearCitaProfesional } from "@/lib/acciones-citas-pro";
import { usarTasas } from "@/components/usarTasas";
import { convertir, esMoneda, PRECIO_SESION_COP } from "@/lib/pagos/precios";
import { enlaceValido } from "@/lib/profesional/datos";
import { fueraDeHorario } from "@/lib/profesional/horario";
import type { ContextoPanel } from "@/lib/profesional/tipos";
import { formatoDia, hoyEn, paredAUtc } from "@/lib/profesional/zona";
import { botonChico, campo, etiqueta, plantilla } from "./estilos";

// Crear una cita: paciente, día, hora, duración, servicio (opcional), enlace de Meet y monto.
// El enlace de Meet y la duración se heredan del perfil y se pueden cambiar en esta cita.
export default function FormularioCitaPro({
  ctx,
  pacientes,
  dia,
  alCerrar,
  alCrear,
}: {
  ctx: ContextoPanel;
  pacientes: { id: string; nombre: string }[];
  dia: string | null;
  alCerrar: () => void;
  alCrear: () => void;
}) {
  const { t, tz, idioma, moneda } = ctx;
  const ta = t.agenda;
  const [paciente, setPaciente] = useState("");
  const [fecha, setFecha] = useState(dia ?? hoyEn(tz));
  const [hora, setHora] = useState("09:00");
  const { tasas } = usarTasas();
  const [minutos, setMinutos] = useState(50);
  // "sesion" = sesión individual de Senderomente; "extra-N" = servicio aprobado N del profesional
  const [servicio, setServicio] = useState("sesion");
  const [meet, setMeet] = useState(ctx.meet ?? "");
  const [monto, setMonto] = useState("");
  const [estado, setEstado] = useState<"" | "creando" | "pagada" | "porPagar" | "error">("");
  const precioSesion = esMoneda(moneda) ? Math.round(convertir(PRECIO_SESION_COP, "COP", moneda, tasas)) : null;

  // La sesión individual trae su precio de Senderomente desde el inicio.
  useEffect(() => {
    if (servicio === "sesion" && monto === "" && precioSesion != null) setMonto(String(precioSesion));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [precioSesion]);

  useEffect(() => {
    if (dia) setFecha(dia);
  }, [dia]);

  function elegirServicio(v: string) {
    setServicio(v);
    if (v === "sesion") {
      setMinutos(50);
      setMonto(precioSesion == null ? "" : String(precioSesion));
      return;
    }
    const s = ctx.servicios[Number(v.replace("extra-", ""))];
    if (s) {
      setMinutos(s.duracion);
      setMonto(s.precio == null ? "" : String(s.precio));
    }
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    const importe = monto.trim() === "" ? null : Number(monto.replace(",", "."));
    if (!paciente || !fecha || !(minutos > 0) || !enlaceValido(meet.trim()) || (importe !== null && !(importe >= 0))) {
      setEstado("error");
      return;
    }
    setEstado("creando");
    const inicio = paredAUtc(fecha, hora, tz);
    const r = await crearCitaProfesional({
      paciente,
      inicio: inicio.toISOString(),
      minutos,
      servicio,
      enlaceMeet: meet.trim() || null,
      monto: importe,
    });
    if (r.codigo === "ok") {
      setEstado(r.pagada ? "pagada" : "porPagar");
      setPaciente("");
      alCrear();
    } else {
      setEstado("error");
    }
  }

  return (
    <form
      id="formulario-cita"
      onSubmit={crear}
      className="flex flex-col gap-4 rounded-2xl border border-azul/30 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h4 className="font-bold text-oscuro">
          {dia ? `${ta.nuevaEl} ${formatoDia(fecha, idioma, { weekday: "long", day: "numeric", month: "long" })}` : ta.nueva}
        </h4>
        <button type="button" onClick={alCerrar} className="min-h-11 text-sm font-semibold text-azul hover:underline">
          {ta.cerrar}
        </button>
      </div>

      {pacientes.length === 0 ? (
        <p className="text-sm text-texto/80">{ta.sinPacientes}</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={etiqueta}>
              {ta.paciente}
              <select required value={paciente} onChange={(e) => setPaciente(e.target.value)} className={campo}>
                <option value="">{ta.elegir}</option>
                {pacientes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className={etiqueta}>
              {ta.fecha}
              <input required type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
            </label>
          </div>

          <SelectorHora valor={hora} alCambiar={setHora} etiqueta={ta.hora} idioma={idioma} />
          {fueraDeHorario(ctx.horario, fecha, hora) && (
            <p role="status" className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
              {ta.fueraHorario}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={etiqueta + " sm:col-span-2"}>
              {ta.servicioCita}
              <select value={servicio} onChange={(e) => elegirServicio(e.target.value)} className={campo}>
                <optgroup label={ta.servicioSenderomente}>
                  <option value="sesion">{ta.servicioSesion}</option>
                </optgroup>
                {ctx.servicios.length > 0 && (
                  <optgroup label={ta.servicioPropios}>
                    {ctx.servicios.map((s, i) => (
                      <option key={`${s.nombre}-${i}`} value={`extra-${i}`}>
                        {s.nombre} · {s.duracion} min
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <span className="text-xs font-normal text-texto/70">{ta.pagoPrevioAyuda}</span>
            </label>
            <label className={etiqueta}>
              {ta.duracion}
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
            <label className={etiqueta}>
              {plantilla(ta.monto, { moneda })}
              <input
                type="text"
                inputMode="decimal"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                className={campo}
              />
            </label>
            <label className={etiqueta + " sm:col-span-2"}>
              {ta.meet}
              <input
                type="url"
                inputMode="url"
                maxLength={300}
                placeholder="https://meet.google.com/…"
                value={meet}
                onChange={(e) => setMeet(e.target.value)}
                className={campo}
              />
              <span className="text-xs font-normal text-texto/70">{ctx.meet ? ta.meetAyuda : ta.meetSinPerfil}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={estado === "creando"}
              className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
            >
              {estado === "creando" ? ta.creando : ta.crear}
            </button>
            <button type="button" onClick={alCerrar} className={botonChico}>
              {ta.cancelar}
            </button>
            <span role="status" className="text-sm font-medium text-oscuro">
              {estado === "pagada" && ta.creadaPagada}
              {estado === "porPagar" && ta.creadaPorPagar}
              {estado === "error" && ta.errorCrear}
            </span>
          </div>
        </>
      )}
    </form>
  );
}
