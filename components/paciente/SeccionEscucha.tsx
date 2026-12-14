"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { estilosBoton } from "@/components/Button";
import ChatEscucha from "@/components/escucha/ChatEscucha";
import { useAlertasFin } from "@/components/escucha/usar-alertas-fin";
import { useRestante } from "@/components/escucha/usar-restante";
import { botonChico, plantilla } from "@/components/profesional/estilos";
import { cancelarSolicitudEscucha, entrarEscucha, finalizarEscucha, pedirEscucha, type ResultadoEscucha } from "@/lib/acciones-escucha";
import { MINUTOS_PARA_ENTRAR, MINUTOS_VIGENCIA_SOLICITUD, semanaColombia } from "@/lib/escucha/semana";
import { enlaceSeguro, type ContextoPaciente } from "@/lib/paciente/tipos";
import { claveDia, formatoDia } from "@/lib/profesional/zona";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";

type Escucha = {
  id: string;
  profesional_id: string;
  modalidad: "chat" | "llamada";
  estado: "solicitada" | "aceptada" | "en_curso" | "finalizada" | "rechazada" | "cancelada" | "expirada";
  enlace_meet: string | null;
  creado_en: string;
  aceptada_en: string | null;
  inicio_en: string | null;
  fin_en: string | null;
};
type ProEscucha = { id: string; nombre: string | null; disponible: boolean; con_meet: boolean };

// El estado "real" mira también el reloj: la base lo cierra en la siguiente acción, pero aquí ya se ve terminado.
function estadoReal(e: Escucha, ahora: number): Escucha["estado"] {
  if (e.estado === "en_curso" && e.fin_en && new Date(e.fin_en).getTime() <= ahora) return "finalizada";
  if (e.estado === "solicitada" && new Date(e.creado_en).getTime() < ahora - MINUTOS_VIGENCIA_SOLICITUD * 60000) return "expirada";
  if (e.estado === "aceptada" && e.aceptada_en && new Date(e.aceptada_en).getTime() < ahora - MINUTOS_PARA_ENTRAR * 60000) return "expirada";
  return e.estado;
}

function SesionActiva({ e, ctx, alCambiar }: { e: Escucha; ctx: ContextoPaciente; alCambiar: () => void }) {
  const th = ctx.t.escucha;
  const { segundos, texto } = useRestante(e.fin_en);
  const link = enlaceSeguro(e.enlace_meet);
  useAlertasFin(e.fin_en, texto);
  useEffect(() => {
    if (segundos === 0) alCambiar();
  }, [segundos, alCambiar]);
  return (
    <section className={tarjeta + " flex flex-col gap-4"}>
      <h3 className="text-lg font-bold text-oscuro">{th.enCurso}</h3>
      <p className="text-2xl font-bold text-oscuro" role="timer">
        {plantilla(th.tiempoRestante, { tiempo: texto })}
      </p>
      {segundos <= 60 && (
        <p role="alert" className="rounded-xl bg-naranja/15 p-3 text-sm font-semibold text-oscuro">
          {th.ultimoMinuto}
        </p>
      )}
      {e.modalidad === "llamada" && <p className="text-sm text-texto/80">{th.notaLlamada}</p>}
      {e.modalidad === "llamada" ? (
        link ? (
          <div>
            <a href={link} target="_blank" rel="noopener noreferrer" className={estilosBoton("principal", "py-2")}>
              {th.entrarLlamada}
            </a>
          </div>
        ) : null
      ) : (
        <ChatEscucha
          sb={ctx.sb}
          escuchaId={e.id}
          usuarioId={ctx.usuario.id}
          abierto={segundos > 0}
          tz={ctx.tz}
          idioma={ctx.idioma}
          textos={{ escribe: th.escribe, enviar: th.enviar, vacio: th.chatVacio, cerrado: th.chatCerrado, tu: th.tu, otra: th.otra, error: th.otro }}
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
          {th.terminar}
        </button>
      </div>
    </section>
  );
}

// Escucha breve: 10 minutos por chat o llamada. Muestra los tokens (1 gratuito por semana sin acumular, más los comprados),
// permite pedir la escucha a un profesional disponible y atender la sesión en curso.
export default function SeccionEscucha({ ctx, alIr }: { ctx: ContextoPaciente; alIr: (s: "pagos") => void }) {
  const { sb, usuario, tz, idioma, t } = ctx;
  const th = t.escucha;
  const [pros, setPros] = useState<ProEscucha[] | null>(null);
  const [escuchas, setEscuchas] = useState<Escucha[] | null>(null);
  const [gratisUsado, setGratisUsado] = useState(false);
  const [comprados, setComprados] = useState(0);
  const [profesional, setProfesional] = useState("");
  const [modalidad, setModalidad] = useState<"chat" | "llamada">("chat");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [n, setN] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const recargar = useCallback(() => setN((x) => x + 1), []);
  const semana = useMemo(() => semanaColombia(), []);

  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      const [a, b, c, d] = await Promise.all([
        sb.rpc("mis_profesionales_escucha"),
        sb
          .from("escuchas")
          .select("id, profesional_id, modalidad, estado, enlace_meet, creado_en, aceptada_en, inicio_en, fin_en")
          .eq("paciente_id", usuario.id)
          .order("creado_en", { ascending: false })
          .limit(20),
        sb.from("tokens_gratis_usados").select("semana").eq("paciente_id", usuario.id).eq("semana", semanaColombia().lunes),
        sb.from("tokens_comprados").select("id", { count: "exact", head: true }).eq("paciente_id", usuario.id).is("usado_en", null),
      ]);
      if (!activo) return;
      setAhora(Date.now());
      setPros((a.data as ProEscucha[] | null) ?? []);
      setEscuchas((b.data as Escucha[] | null) ?? []);
      setGratisUsado((c.data?.length ?? 0) > 0);
      setComprados(d.count ?? 0);
    };
    cargar();
    const id = setInterval(cargar, 4000);
    return () => {
      activo = false;
      clearInterval(id);
    };
  }, [sb, usuario.id, n]);

  useEffect(() => {
    if (pros && pros.length && !profesional) setProfesional(pros.find((p) => p.disponible)?.id ?? pros[0].id);
  }, [pros, profesional]);

  const textoCodigo = (r: ResultadoEscucha) => th[r.codigo as keyof typeof th] as string | undefined;
  const activa = (escuchas ?? []).find((e) => {
    const s = estadoReal(e, ahora);
    return s === "solicitada" || s === "aceptada" || s === "en_curso";
  });
  const estadoActiva = activa ? estadoReal(activa, ahora) : null;
  const ultima = (escuchas ?? [])[0];
  const nombreDe = (id: string) => pros?.find((p) => p.id === id)?.nombre?.trim() || ctx.profesionales.get(id) || "—";
  const elegido = pros?.find((p) => p.id === profesional);
  const hayToken = !gratisUsado || comprados > 0;
  const fecha = (iso: string) => formatoDia(claveDia(iso, tz), idioma, { weekday: "long", day: "numeric", month: "long" });

  async function entrar(id: string) {
    setError("");
    setOcupado(true);
    const r = await entrarEscucha(id);
    setOcupado(false);
    if (r.codigo !== "ok") setError(textoCodigo(r) ?? th.otro);
    recargar();
  }

  async function pedir() {
    setError("");
    setOcupado(true);
    const r = await pedirEscucha(modalidad, profesional || undefined);
    setOcupado(false);
    if (r.codigo !== "ok") setError(textoCodigo(r) ?? th.otro);
    recargar();
  }

  return (
    <div className="flex flex-col gap-4">
      <p role="note" className="rounded-xl bg-naranja/15 p-4 text-sm font-medium text-oscuro">
        {th.emergencia}
      </p>

      <section className={tarjeta + " flex flex-col gap-3"}>
        <h3 className="text-lg font-bold text-oscuro">{th.titulo}</h3>
        <p className="text-texto/80">{th.intro}</p>
        <div className="rounded-xl bg-fondo p-4">
          <p className="font-semibold text-oscuro">{th.tokensTitulo}</p>
          <p className="text-sm text-oscuro">{gratisUsado ? th.gratisUsado : th.gratisDisponible}</p>
          <p className="text-sm text-texto/80">{plantilla(th.renueva, { fecha: fecha(semana.siguienteIso) })}</p>
          <p className="mt-1 text-sm text-oscuro">{plantilla(th.comprados, { n: comprados })}</p>
          <button type="button" onClick={() => alIr("pagos")} className={botonChico + " mt-3"}>
            {th.comprar}
          </button>
        </div>
      </section>

      {activa && estadoActiva === "solicitada" && (
        <section className={tarjeta + " flex flex-col gap-3"}>
          <p className="font-semibold text-oscuro">{plantilla(th.esperando, { profesional: nombreDe(activa.profesional_id) })}</p>
          <p className="text-sm text-texto/80">{plantilla(th.esperandoAyuda, { min: MINUTOS_VIGENCIA_SOLICITUD })}</p>
          <div>
            <button
              type="button"
              onClick={async () => {
                await cancelarSolicitudEscucha(activa.id);
                recargar();
              }}
              className={botonChico}
            >
              {th.cancelarSolicitud}
            </button>
          </div>
        </section>
      )}

      {activa && estadoActiva === "aceptada" && (
        <section role="status" className={tarjeta + " flex flex-col gap-3 border-azul"}>
          <p className="text-lg font-bold text-oscuro">{plantilla(th.aceptada, { profesional: nombreDe(activa.profesional_id) })}</p>
          <p className="text-sm text-texto/80">{plantilla(th.aceptadaAyuda, { min: MINUTOS_PARA_ENTRAR })}</p>
          {error && (
            <p role="alert" className="text-sm font-medium text-oscuro">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={ocupado} onClick={() => entrar(activa.id)} className={estilosBoton("principal", "py-2 disabled:opacity-60")}>
              {th.entrar}
            </button>
            <button
              type="button"
              onClick={async () => {
                await cancelarSolicitudEscucha(activa.id);
                recargar();
              }}
              className={botonChico}
            >
              {th.cancelarSolicitud}
            </button>
          </div>
        </section>
      )}

      {activa && estadoActiva === "en_curso" && <SesionActiva e={activa} ctx={ctx} alCambiar={recargar} />}

      {!activa && (
        <section className={tarjeta + " flex flex-col gap-4"}>
          {ultima && (
            <p role="status" className="rounded-xl bg-turquesa/15 p-3 text-sm font-medium text-oscuro">
              {th[({ finalizada: "terminada", rechazada: "rechazada", cancelada: "cancelada", expirada: "expirada" } as const)[estadoReal(ultima, ahora) as "finalizada" | "rechazada" | "cancelada" | "expirada"] ?? "terminada"]}
            </p>
          )}
          <h3 className="text-lg font-bold text-oscuro">{th.pedirTitulo}</h3>
          {pros === null ? (
            <p className="text-texto/80">{th.cargando}</p>
          ) : pros.length === 0 ? (
            <p className="text-texto/80">{th.sinProfesional}</p>
          ) : (
            <>
              {pros.length > 1 && (
                <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
                  {th.profesional}
                  <select
                    value={profesional}
                    onChange={(e) => setProfesional(e.target.value)}
                    className="min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base font-normal text-texto"
                  >
                    {pros.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre?.trim() || "—"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-semibold text-oscuro">{th.modalidad}</legend>
                {(["chat", "llamada"] as const).map((m) => (
                  <label key={m} className="flex min-h-11 items-center gap-3 text-sm">
                    <input type="radio" name="modalidad-escucha" checked={modalidad === m} onChange={() => setModalidad(m)} className="h-5 w-5 accent-azul" />
                    {th[m]}
                  </label>
                ))}
              </fieldset>
              {elegido && !elegido.disponible && <p className="text-sm font-medium text-oscuro">{th.noDisponible}</p>}
              {!hayToken && <p className="text-sm font-medium text-oscuro">{th.sinTokens}</p>}
              {modalidad === "llamada" && elegido && !elegido.con_meet && <p className="text-sm font-medium text-oscuro">{th.sinMeet}</p>}
              {error && (
                <p role="alert" className="text-sm font-medium text-oscuro">
                  {error}
                </p>
              )}
              <div>
                <button
                  type="button"
                  disabled={ocupado || !hayToken || !elegido?.disponible || (modalidad === "llamada" && !elegido?.con_meet)}
                  onClick={pedir}
                  className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
                >
                  {th.usar}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{th.historial}</h3>
        {escuchas === null ? null : escuchas.length === 0 ? (
          <p className="mt-3 text-texto/80">{th.historialVacio}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {escuchas.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-oscuro/10 pb-3 last:border-b-0">
                <span className="text-sm text-oscuro">
                  {fecha(e.creado_en)} · {th.modalidades[e.modalidad]} · {nombreDe(e.profesional_id)}
                </span>
                <span className="rounded-full bg-oscuro/10 px-3 py-1 text-sm font-semibold text-oscuro">{th.estados[estadoReal(e, ahora)]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
