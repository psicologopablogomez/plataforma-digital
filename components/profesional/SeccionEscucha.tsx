"use client";

import { useCallback, useEffect, useState } from "react";
import { estilosBoton } from "@/components/Button";
import ChatEscucha from "@/components/escucha/ChatEscucha";
import { useAlertasFin } from "@/components/escucha/usar-alertas-fin";
import { useRestante } from "@/components/escucha/usar-restante";
import { finalizarEscucha, responderEscucha, type ResultadoEscucha } from "@/lib/acciones-escucha";
import { HORAS_DISPONIBILIDAD, MINUTOS_PARA_ENTRAR, MINUTOS_VIGENCIA_SOLICITUD } from "@/lib/escucha/semana";
import { enlaceSeguro } from "@/lib/paciente/tipos";
import type { ContextoPanel } from "@/lib/profesional/tipos";
import { claveDia, formatoDia, formatoHora } from "@/lib/profesional/zona";
import { botonChico, plantilla, tarjeta } from "./estilos";

type Escucha = {
  id: string;
  paciente_id: string;
  modalidad: "chat" | "llamada";
  estado: "solicitada" | "aceptada" | "en_curso" | "finalizada" | "rechazada" | "cancelada" | "expirada";
  enlace_meet: string | null;
  creado_en: string;
  aceptada_en: string | null;
  fin_en: string | null;
};

function estadoReal(e: Escucha, ahora: number): Escucha["estado"] {
  if (e.estado === "en_curso" && e.fin_en && new Date(e.fin_en).getTime() <= ahora) return "finalizada";
  if (e.estado === "solicitada" && new Date(e.creado_en).getTime() < ahora - MINUTOS_VIGENCIA_SOLICITUD * 60000) return "expirada";
  if (e.estado === "aceptada" && e.aceptada_en && new Date(e.aceptada_en).getTime() < ahora - MINUTOS_PARA_ENTRAR * 60000) return "expirada";
  return e.estado;
}

function Sesion({ e, nombre, ctx, alCambiar }: { e: Escucha; nombre: string; ctx: ContextoPanel; alCambiar: () => void }) {
  const te = ctx.t.escucha;
  const { segundos, texto } = useRestante(e.fin_en);
  const link = enlaceSeguro(e.enlace_meet);
  useAlertasFin(e.fin_en, texto);
  useEffect(() => {
    if (segundos === 0) alCambiar();
  }, [segundos, alCambiar]);
  return (
    <section className={tarjeta + " flex flex-col gap-4"}>
      <h3 className="text-lg font-bold text-oscuro">{plantilla(te.enCurso, { paciente: nombre })}</h3>
      <p className="text-2xl font-bold text-oscuro" role="timer">
        {plantilla(te.tiempoRestante, { tiempo: texto })}
      </p>
      {segundos <= 60 && (
        <p role="alert" className="rounded-xl bg-naranja/15 p-3 text-sm font-semibold text-oscuro">
          {te.ultimoMinuto}
        </p>
      )}
      {e.modalidad === "llamada" && <p className="text-sm text-texto/80">{te.notaLlamada}</p>}
      {e.modalidad === "llamada" ? (
        link && (
          <div>
            <a href={link} target="_blank" rel="noopener noreferrer" className={estilosBoton("principal", "py-2")}>
              {te.entrarLlamada}
            </a>
          </div>
        )
      ) : (
        <ChatEscucha
          sb={ctx.sb}
          escuchaId={e.id}
          usuarioId={ctx.usuario.id}
          abierto={segundos > 0}
          tz={ctx.tz}
          idioma={ctx.idioma}
          textos={{ escribe: te.escribe, enviar: te.enviar, vacio: te.chatVacio, cerrado: te.chatCerrado, tu: te.tu, otra: nombre, error: te.errores.otro }}
        />
      )}
      <div>
        <button
          type="button"
          onClick={async () => {
            await finalizarEscucha(e.id);
            alCambiar();
          }}
          className={botonChico}
        >
          {te.terminar}
        </button>
      </div>
    </section>
  );
}

// Escucha breve (profesional): marcar disponibilidad, responder solicitudes, atender la sesión en curso e historial.
export default function SeccionEscucha({ ctx }: { ctx: ContextoPanel }) {
  const { sb, usuario, tz, idioma, t } = ctx;
  const te = t.escucha;
  const [hasta, setHasta] = useState<string | null>(null);
  const [meet, setMeet] = useState<string | null>(null);
  const [escuchas, setEscuchas] = useState<Escucha[] | null>(null);
  const [nombres, setNombres] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState("");
  const [n, setN] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const recargar = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      const [p, e] = await Promise.all([
        sb.from("perfiles_profesionales").select("escucha_hasta, enlace_meet").eq("id", usuario.id).maybeSingle(),
        sb
          .from("escuchas")
          .select("id, paciente_id, modalidad, estado, enlace_meet, creado_en, aceptada_en, fin_en")
          .eq("profesional_id", usuario.id)
          .order("creado_en", { ascending: false })
          .limit(30),
      ]);
      if (!activo) return;
      setAhora(Date.now());
      setHasta((p.data?.escucha_hasta as string | null) ?? null);
      setMeet((p.data?.enlace_meet as string | null) ?? null);
      const lista = (e.data as Escucha[] | null) ?? [];
      setEscuchas(lista);
      const ids = [...new Set(lista.map((x) => x.paciente_id))];
      if (ids.length) {
        const { data } = await sb.from("perfiles").select("id, nombre, correo").in("id", ids);
        if (activo) {
          setNombres(new Map((data ?? []).map((x) => [x.id as string, ((x.nombre as string | null)?.trim() || (x.correo as string).split("@")[0])])));
        }
      }
    };
    cargar();
    const id = setInterval(cargar, 4000);
    return () => {
      activo = false;
      clearInterval(id);
    };
  }, [sb, usuario.id, n]);

  const disponible = Boolean(hasta && new Date(hasta).getTime() > ahora);
  const nombreDe = (id: string) => nombres.get(id) ?? "—";
  const textoError = (r: ResultadoEscucha) => (te.errores as Record<string, string>)[r.codigo] ?? te.errores.otro;

  async function cambiarDisponibilidad(activar: boolean) {
    setError("");
    const valor = activar ? new Date(Date.now() + HORAS_DISPONIBILIDAD * 3600000).toISOString() : null;
    const { data } = await sb.from("perfiles_profesionales").update({ escucha_hasta: valor }).eq("id", usuario.id).select("id");
    if (!data?.length) {
      const { error: e2 } = await sb.from("perfiles_profesionales").insert({ id: usuario.id, escucha_hasta: valor });
      if (e2) setError(te.errores.otro);
    }
    recargar();
  }

  async function responder(id: string, aceptar: boolean) {
    setError("");
    const r = await responderEscucha(id, aceptar);
    if (r.codigo !== "ok") setError(textoError(r));
    recargar();
  }

  const solicitudes = (escuchas ?? []).filter((e) => estadoReal(e, ahora) === "solicitada");
  const enCurso = (escuchas ?? []).find((e) => estadoReal(e, ahora) === "en_curso");
  const esperandoEntrada = (escuchas ?? []).find((e) => estadoReal(e, ahora) === "aceptada");
  const historial = (escuchas ?? []).filter((e) => !["solicitada", "aceptada", "en_curso"].includes(estadoReal(e, ahora)));

  return (
    <div className="flex flex-col gap-4">
      <section className={tarjeta + " flex flex-col gap-3"}>
        <h3 className="text-lg font-bold text-oscuro">{te.titulo}</h3>
        <p className="text-texto/80">{te.intro}</p>
        <p className="font-semibold text-oscuro" role="status">
          {disponible && hasta ? plantilla(te.disponible, { hora: formatoHora(hasta, tz, idioma) }) : te.noDisponible}
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => cambiarDisponibilidad(true)} className={estilosBoton("principal", "py-2")}>
            {plantilla(te.activar, { horas: HORAS_DISPONIBILIDAD })}
          </button>
          {disponible && (
            <button type="button" onClick={() => cambiarDisponibilidad(false)} className={botonChico}>
              {te.desactivar}
            </button>
          )}
        </div>
        {!meet?.trim() && <p className="text-sm text-texto/80">{te.avisoMeet}</p>}
        {error && (
          <p role="alert" className="text-sm font-medium text-oscuro">
            {error}
          </p>
        )}
      </section>

      {esperandoEntrada && (
        <section role="status" className={tarjeta + " flex flex-col gap-3"}>
          <p className="font-semibold text-oscuro">{plantilla(te.esperandoEntrada, { paciente: nombreDe(esperandoEntrada.paciente_id), min: MINUTOS_PARA_ENTRAR })}</p>
          <div>
            <button type="button" onClick={() => responder(esperandoEntrada.id, false)} className={botonChico}>
              {te.cancelarAceptada}
            </button>
          </div>
        </section>
      )}

      {enCurso && <Sesion e={enCurso} nombre={nombreDe(enCurso.paciente_id)} ctx={ctx} alCambiar={recargar} />}

      <section className={tarjeta + " flex flex-col gap-3"}>
        <h3 className="text-lg font-bold text-oscuro">{te.solicitudes}</h3>
        {escuchas === null ? null : solicitudes.length === 0 ? (
          <p className="text-texto/80">{te.sinSolicitudes}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {solicitudes.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-fondo p-3">
                <span className="font-semibold text-oscuro">
                  {plantilla(te.pidio, { paciente: nombreDe(e.paciente_id), modalidad: te.modalidades[e.modalidad] })}
                </span>
                <span className="flex gap-2">
                  <button type="button" onClick={() => responder(e.id, true)} className={estilosBoton("principal", "py-2")}>
                    {te.aceptar}
                  </button>
                  <button type="button" onClick={() => responder(e.id, false)} className={botonChico}>
                    {te.rechazar}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{te.historial}</h3>
        {historial.length === 0 ? (
          <p className="mt-3 text-texto/80">{te.sinHistorial}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {historial.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-oscuro/10 pb-3 last:border-b-0">
                <span className="text-sm text-oscuro">
                  {formatoDia(claveDia(e.creado_en, tz), idioma, { day: "numeric", month: "short" })} · {nombreDe(e.paciente_id)} · {te.modalidades[e.modalidad]}
                </span>
                <span className="rounded-full bg-oscuro/10 px-3 py-1 text-sm font-semibold text-oscuro">{te.estados[estadoReal(e, ahora)]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
