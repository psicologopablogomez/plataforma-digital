"use client";

import { useCallback, useEffect, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { botonChico, campo, etiqueta, plantilla } from "@/components/profesional/estilos";
import { EMOCIONES, MAX_EMOCIONES, SELECT_ENTRADA, VERSION_DIARIO, type Emocion, type EntradaDiario } from "@/lib/diario/tipos";
import type { ContextoPaciente } from "@/lib/paciente/tipos";
import { claveDia, formatoDia, hoyEn, paredAUtc } from "@/lib/profesional/zona";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";

// ---------------------------------------------------------------------------------------------
// Primer uso: texto de uso del diario (con autorización de un adulto si la persona es menor).
// ---------------------------------------------------------------------------------------------
function Consentimiento({ ctx, alAceptar }: { ctx: ContextoPaciente; alAceptar: () => void }) {
  const tc = ctx.t.diario.consentimiento;
  const [acepto, setAcepto] = useState(false);
  const [menor, setMenor] = useState(false);
  const [tutor, setTutor] = useState("");
  const [parentesco, setParentesco] = useState("");
  const [estado, setEstado] = useState<"" | "guardando" | "error">("");

  const completo = acepto && (!menor || (tutor.trim().length >= 2 && parentesco.trim().length >= 2));

  async function aceptar(e: React.FormEvent) {
    e.preventDefault();
    if (!completo) {
      setEstado("error");
      return;
    }
    setEstado("guardando");
    const { error } = await ctx.sb.from("diario_consentimientos").insert({
      paciente_id: ctx.usuario.id,
      version: VERSION_DIARIO,
      es_menor: menor,
      tutor_nombre: menor ? tutor.trim().slice(0, 120) : null,
      tutor_parentesco: menor ? parentesco.trim().slice(0, 60) : null,
    });
    if (error && error.code !== "23505") setEstado("error");
    else alAceptar();
  }

  return (
    <form onSubmit={aceptar} className={tarjeta + " flex flex-col gap-4"}>
      <h3 className="text-lg font-bold text-oscuro">{tc.titulo}</h3>
      <p role="note" className="rounded-xl bg-naranja/15 p-3 text-sm font-semibold text-oscuro">
        {tc.borrador}
      </p>
      <div tabIndex={0} aria-label={tc.titulo} className="flex max-h-80 flex-col gap-3 overflow-y-auto rounded-xl bg-fondo p-4 text-sm text-texto focus:outline-none focus:ring-2 focus:ring-azul/40">
        {tc.puntos.map((p) => (
          <p key={p} className="max-w-none">
            {p}
          </p>
        ))}
      </div>

      <label className="flex items-start gap-3 text-sm font-semibold text-oscuro">
        <input type="checkbox" checked={menor} onChange={(e) => setMenor(e.target.checked)} className="mt-1 h-5 w-5" />
        {tc.soyMenor}
      </label>
      {menor && (
        <div className="flex flex-col gap-3 rounded-xl bg-fondo p-4">
          <p className="text-sm text-texto/80">{tc.tutorAyuda}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={etiqueta}>
              {tc.tutorNombre}
              <input value={tutor} onChange={(e) => setTutor(e.target.value)} maxLength={120} className={campo + " font-normal"} />
            </label>
            <label className={etiqueta}>
              {tc.tutorParentesco}
              <input value={parentesco} onChange={(e) => setParentesco(e.target.value)} maxLength={60} className={campo + " font-normal"} />
            </label>
          </div>
        </div>
      )}

      <label className="flex items-start gap-3 text-sm font-semibold text-oscuro">
        <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} className="mt-1 h-5 w-5" />
        {tc.acepto}
      </label>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={!completo || estado === "guardando"} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
          {estado === "guardando" ? tc.aceptando : tc.aceptar}
        </button>
        {estado === "error" && (
          <span role="alert" className="text-sm font-medium text-oscuro">
            {tc.errorAceptar}
          </span>
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// Formulario de una entrada (nueva o para editar)
// ---------------------------------------------------------------------------------------------
function FormularioEntrada({
  ctx,
  entrada,
  alTerminar,
  alCancelar,
}: {
  ctx: ContextoPaciente;
  entrada: EntradaDiario | null;
  alTerminar: () => void;
  alCancelar: () => void;
}) {
  const td = ctx.t.diario;
  const { tz } = ctx;
  const fechaInicial = entrada ? claveDia(entrada.ocurrio_en, tz) : hoyEn(tz);
  const [fecha, setFecha] = useState(fechaInicial);
  const [emociones, setEmociones] = useState<Emocion[]>(entrada?.emociones ?? []);
  const [intensidad, setIntensidad] = useState(entrada?.intensidad ?? 5);
  const [situacion, setSituacion] = useState(entrada?.situacion ?? "");
  const [pensamiento, setPensamiento] = useState(entrada?.pensamiento ?? "");
  const [texto, setTexto] = useState(entrada?.texto ?? "");
  const [estado, setEstado] = useState<"" | "guardando" | "falta" | "error">("");

  const alternar = (e: Emocion) =>
    setEmociones((a) => (a.includes(e) ? a.filter((x) => x !== e) : a.length >= MAX_EMOCIONES ? a : [...a, e]));

  async function guardar(ev: React.FormEvent) {
    ev.preventDefault();
    if (emociones.length === 0) {
      setEstado("falta");
      return;
    }
    setEstado("guardando");
    // Si no se cambió el día, se conserva la hora original; si es otro día, se guarda a mediodía de ese día.
    const ocurrio =
      entrada && fecha === fechaInicial
        ? entrada.ocurrio_en
        : fecha === hoyEn(tz)
          ? new Date().toISOString()
          : paredAUtc(fecha, "12:00", tz).toISOString();
    const datos = { ocurrio_en: ocurrio, emociones, intensidad, situacion: situacion.trim(), pensamiento: pensamiento.trim(), texto: texto.trim() };
    const { error } = entrada
      ? await ctx.sb.from("diario_entradas").update(datos).eq("id", entrada.id)
      : await ctx.sb.from("diario_entradas").insert({ paciente_id: ctx.usuario.id, ...datos });
    if (error) setEstado("error");
    else alTerminar();
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-5 rounded-2xl border border-azul/30 bg-white p-5 shadow-sm">
      <label className={etiqueta + " sm:max-w-xs"}>
        {td.cuando}
        <input type="date" required value={fecha} max={hoyEn(tz)} onChange={(e) => setFecha(e.target.value)} className={campo + " font-normal"} />
      </label>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-oscuro">{td.queSentiste}</legend>
        <div className="flex flex-wrap gap-2">
          {EMOCIONES.map((e) => {
            const activa = emociones.includes(e);
            return (
              <button
                key={e}
                type="button"
                aria-pressed={activa}
                onClick={() => alternar(e)}
                className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${
                  activa ? "border-azul bg-azul text-white" : "border-oscuro/20 bg-white text-oscuro hover:border-azul"
                }`}
              >
                {td.emociones[e]}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-texto/70">{td.maxEmociones}</p>
      </fieldset>

      <label className={etiqueta}>
        {plantilla(td.intensidad, { n: intensidad })}
        <input type="range" min={0} max={10} step={1} value={intensidad} onChange={(e) => setIntensidad(Number(e.target.value))} className="h-11 w-full accent-azul sm:max-w-md" />
        <span className="text-xs font-normal text-texto/70">{td.intensidadAyuda}</span>
      </label>

      <label className={etiqueta}>
        {td.situacion}
        <textarea value={situacion} onChange={(e) => setSituacion(e.target.value)} maxLength={1500} rows={3} className={campo + " font-normal"} />
      </label>
      <label className={etiqueta}>
        {td.pensamiento}
        <textarea value={pensamiento} onChange={(e) => setPensamiento(e.target.value)} maxLength={1500} rows={3} className={campo + " font-normal"} />
      </label>
      <label className={etiqueta}>
        {td.texto}
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} rows={4} className={campo + " font-normal"} />
      </label>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={estado === "guardando"} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
          {estado === "guardando" ? td.guardando : td.guardar}
        </button>
        <button type="button" onClick={alCancelar} className={botonChico}>
          {td.cancelar}
        </button>
        <span role="alert" className="text-sm font-medium text-oscuro">
          {estado === "falta" && td.faltaEmocion}
          {estado === "error" && td.errorGuardar}
        </span>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// Resumen por semana: solo conteos y promedios de lo que la persona registró (no interpreta nada).
// ---------------------------------------------------------------------------------------------
const lunesDe = (clave: string) => {
  const d = new Date(`${clave}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const masDias = (clave: string, n: number) => {
  const d = new Date(`${clave}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function ResumenSemanal({ entradas, ctx }: { entradas: EntradaDiario[]; ctx: ContextoPaciente }) {
  const td = ctx.t.diario;
  const { tz, idioma } = ctx;
  const semanas = new Map<string, EntradaDiario[]>();
  for (const e of entradas) {
    const l = lunesDe(claveDia(e.ocurrio_en, tz));
    semanas.set(l, [...(semanas.get(l) ?? []), e]);
  }
  const lista = [...semanas.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 4);
  const corto = (c: string) => formatoDia(c, idioma, { day: "numeric", month: "short" });
  return (
    <section className={tarjeta + " flex flex-col gap-3"}>
      <h3 className="text-lg font-bold text-oscuro">{td.resumenTitulo}</h3>
      <p className="text-sm text-texto/80">{td.resumenAyuda}</p>
      <ul className="flex flex-col gap-3">
        {lista.map(([lunes, es]) => {
          const conteo = new Map<Emocion, number>();
          for (const e of es) for (const x of e.emociones) conteo.set(x, (conteo.get(x) ?? 0) + 1);
          const top = [...conteo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
          const promedio = es.reduce((s, e) => s + e.intensidad, 0) / es.length;
          return (
            <li key={lunes} className="flex flex-col gap-2 rounded-xl bg-fondo p-4">
              <p className="font-semibold text-oscuro">{plantilla(td.semanaDel, { inicio: corto(lunes), fin: corto(masDias(lunes, 6)) })}</p>
              <p className="text-sm text-texto">
                {plantilla(td.entradasN, { n: es.length })} · {plantilla(td.promedio, { p: promedio.toFixed(1) })}
              </p>
              <p className="flex flex-wrap gap-2 text-sm">
                {top.map(([x, n]) => (
                  <span key={x} className="rounded-full bg-turquesa/20 px-3 py-1 font-semibold text-oscuro">
                    {td.emociones[x]} ×{n}
                  </span>
                ))}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Preparar mi sesión: elegir entradas recientes y compartirlas con un profesional concreto.
// ---------------------------------------------------------------------------------------------
function PrepararSesion({
  entradas,
  comparticiones,
  ctx,
  alCompartir,
  alCerrar,
}: {
  entradas: EntradaDiario[];
  comparticiones: Record<string, string[]>;
  ctx: ContextoPaciente;
  alCompartir: (entradas: string[], profesional: string) => Promise<boolean>;
  alCerrar: () => void;
}) {
  const td = ctx.t.diario;
  const profesionales = [...ctx.profesionales.entries()];
  const [profesional, setProfesional] = useState(profesionales[0]?.[0] ?? "");
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const desde = Date.now() - 30 * 24 * 3600000;
  const recientes = entradas.filter((e) => new Date(e.ocurrio_en).getTime() >= desde).slice(0, 20);
  const yaCompartida = (id: string) => (comparticiones[id] ?? []).includes(profesional);
  const dia = (iso: string) => formatoDia(claveDia(iso, ctx.tz), ctx.idioma, { day: "numeric", month: "short" });

  async function compartir() {
    const ids = elegidas.filter((id) => !yaCompartida(id));
    if (ids.length === 0) {
      setMensaje(td.prepararNinguna);
      return;
    }
    setOcupado(true);
    const ok = await alCompartir(ids, profesional);
    setOcupado(false);
    setElegidas([]);
    setMensaje(ok ? plantilla(td.prepararListo, { n: ids.length, nombre: ctx.profesionales.get(profesional) ?? "" }) : td.errorCompartir);
  }

  return (
    <section className={tarjeta + " flex flex-col gap-4"}>
      <h3 className="text-lg font-bold text-oscuro">{td.prepararTitulo}</h3>
      {profesionales.length === 0 ? (
        <p className="text-sm text-texto/80">{td.sinProfesionales}</p>
      ) : recientes.length === 0 ? (
        <p className="text-sm text-texto/80">{td.prepararVacio}</p>
      ) : (
        <>
          <p className="text-sm text-texto">{td.prepararIntro}</p>
          <label className={etiqueta + " sm:max-w-sm"}>
            {td.prepararProfesional}
            <select value={profesional} onChange={(e) => { setProfesional(e.target.value); setMensaje(""); }} className={campo + " font-normal"}>
              {profesionales.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-semibold text-oscuro">{td.prepararEntradas}</legend>
            {recientes.map((e) => (
              <label key={e.id} className="flex min-h-11 items-center gap-3 text-sm text-oscuro">
                <input
                  type="checkbox"
                  disabled={yaCompartida(e.id)}
                  checked={yaCompartida(e.id) || elegidas.includes(e.id)}
                  onChange={(ev) => setElegidas((a) => (ev.target.checked ? [...a, e.id] : a.filter((x) => x !== e.id)))}
                  className="h-5 w-5"
                />
                <span>
                  {dia(e.ocurrio_en)} · {e.emociones.map((x) => td.emociones[x]).join(", ")} · {e.intensidad}/10
                  {yaCompartida(e.id) && <span className="ml-2 text-xs text-texto/70">({td.yaCompartida})</span>}
                </span>
              </label>
            ))}
          </fieldset>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {profesionales.length > 0 && recientes.length > 0 && (
          <button type="button" disabled={ocupado} onClick={compartir} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
            {td.prepararBoton}
          </button>
        )}
        <button type="button" onClick={alCerrar} className={botonChico}>
          {td.cerrarCompartir}
        </button>
        {mensaje && (
          <span role="status" className="text-sm font-semibold text-oscuro">
            {mensaje}
          </span>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Sección completa
// ---------------------------------------------------------------------------------------------
export default function SeccionDiario({ ctx }: { ctx: ContextoPaciente }) {
  const { sb, usuario, tz, idioma, t } = ctx;
  const td = t.diario;
  const [consentido, setConsentido] = useState<boolean | null>(null);
  const [entradas, setEntradas] = useState<EntradaDiario[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [editando, setEditando] = useState<"nueva" | EntradaDiario | null>(null);
  const [borrando, setBorrando] = useState<string | null>(null);
  // entrada -> ids de los profesionales con quienes está compartida
  const [comparticiones, setComparticiones] = useState<Record<string, string[]>>({});
  const [compartiendo, setCompartiendo] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [errorCompartir, setErrorCompartir] = useState(false);
  const [aviso, setAviso] = useState("");
  const [n, setN] = useState(0);
  const recargar = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    let activo = true;
    sb.from("diario_consentimientos")
      .select("version")
      .eq("paciente_id", usuario.id)
      .eq("version", VERSION_DIARIO)
      .then(({ data, error }) => {
        if (!activo) return;
        setFallo(Boolean(error));
        setConsentido(!error && (data?.length ?? 0) > 0);
      });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id]);

  useEffect(() => {
    if (!consentido) return;
    let activo = true;
    Promise.all([
      sb.from("diario_entradas").select(SELECT_ENTRADA).eq("paciente_id", usuario.id).order("ocurrio_en", { ascending: false }).limit(200),
      sb.from("diario_compartidas").select("entrada_id, profesional_id"),
    ]).then(([e, c]) => {
      if (!activo) return;
      setFallo(Boolean(e.error || c.error));
      setEntradas((e.data as unknown as EntradaDiario[] | null) ?? []);
      const mapa: Record<string, string[]> = {};
      for (const x of (c.data as { entrada_id: string; profesional_id: string }[] | null) ?? []) (mapa[x.entrada_id] ??= []).push(x.profesional_id);
      setComparticiones(mapa);
    });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, consentido, n]);

  // Compartir o dejar de compartir una entrada con uno de MIS profesionales.
  async function alternarCompartir(entrada: string, profesional: string, compartir: boolean) {
    setErrorCompartir(false);
    const { error } = compartir
      ? await sb.from("diario_compartidas").insert({ entrada_id: entrada, profesional_id: profesional })
      : await sb.from("diario_compartidas").delete().eq("entrada_id", entrada).eq("profesional_id", profesional);
    if (error) {
      setErrorCompartir(true);
      return;
    }
    setComparticiones((m) => {
      const actual = m[entrada] ?? [];
      return { ...m, [entrada]: compartir ? [...actual, profesional] : actual.filter((p) => p !== profesional) };
    });
  }

  // Compartir varias entradas de una vez con un profesional (Preparar mi sesión).
  async function compartirVarias(ids: string[], profesional: string) {
    const { error } = await sb.from("diario_compartidas").insert(ids.map((id) => ({ entrada_id: id, profesional_id: profesional })));
    if (error) return false;
    setComparticiones((m) => {
      const copia = { ...m };
      for (const id of ids) copia[id] = [...(copia[id] ?? []), profesional];
      return copia;
    });
    return true;
  }

  async function borrar(id: string) {
    const { error } = await sb.from("diario_entradas").delete().eq("id", id);
    setBorrando(null);
    setAviso(error ? td.errorBorrar : td.borrada);
    if (!error) recargar();
  }

  const dia = (iso: string) => formatoDia(claveDia(iso, tz), idioma, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  if (consentido === null) return <p className="text-texto/80">{td.cargando}</p>;
  if (fallo && !consentido) {
    return (
      <p role="alert" className="text-sm font-medium text-oscuro">
        {td.error}
      </p>
    );
  }
  if (!consentido) return <Consentimiento ctx={ctx} alAceptar={() => setConsentido(true)} />;

  return (
    <div className="flex flex-col gap-4">
      <section className={tarjeta + " flex flex-col gap-3"}>
        <h3 className="text-lg font-bold text-oscuro">{td.titulo}</h3>
        <p className="text-texto">{td.intro}</p>
        <p role="note" className="rounded-xl bg-naranja/15 p-3 text-sm text-oscuro">
          {td.crisis}
        </p>
        {editando === null && (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                setAviso("");
                setEditando("nueva");
              }}
              className={estilosBoton("principal", "py-2")}
            >
              {td.nueva}
            </button>
            {entradas && entradas.length > 0 && (
              <button type="button" onClick={() => setPreparando((v) => !v)} aria-expanded={preparando} className={botonChico}>
                {td.prepararTitulo}
              </button>
            )}
          </div>
        )}
        {aviso && (
          <p role="status" className="text-sm font-semibold text-oscuro">
            {aviso}
          </p>
        )}
      </section>

      {editando !== null && (
        <FormularioEntrada
          ctx={ctx}
          entrada={editando === "nueva" ? null : editando}
          alCancelar={() => setEditando(null)}
          alTerminar={() => {
            setEditando(null);
            setAviso(td.guardada);
            recargar();
          }}
        />
      )}

      {preparando && entradas && editando === null && (
        <PrepararSesion entradas={entradas} comparticiones={comparticiones} ctx={ctx} alCompartir={compartirVarias} alCerrar={() => setPreparando(false)} />
      )}

      {editando === null && entradas && entradas.length > 0 && <ResumenSemanal entradas={entradas} ctx={ctx} />}

      <section className={tarjeta}>
        {entradas === null ? (
          <p className="text-texto/80">{td.cargando}</p>
        ) : fallo ? (
          <p role="alert" className="text-sm font-medium text-oscuro">
            {td.error}
          </p>
        ) : entradas.length === 0 ? (
          <p className="text-texto/80">{td.vacio}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {entradas.map((e) => (
              <li key={e.id} className="flex flex-col gap-2 border-b border-oscuro/10 pb-4 last:border-b-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold capitalize text-oscuro">
                    {dia(e.ocurrio_en)}
                    {e.editado_en && <span className="ml-2 text-xs font-normal normal-case text-texto/70">· {td.editadaEl}</span>}
                  </p>
                  <span className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => { setAviso(""); setEditando(e); }} className={botonChico}>
                      {td.editar}
                    </button>
                    <button type="button" onClick={() => setBorrando(borrando === e.id ? null : e.id)} className={botonChico}>
                      {td.borrar}
                    </button>
                  </span>
                </div>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  {e.emociones.map((x) => (
                    <span key={x} className="rounded-full bg-turquesa/20 px-3 py-1 font-semibold text-oscuro">
                      {td.emociones[x]}
                    </span>
                  ))}
                  <span className="font-semibold text-oscuro">
                    {td.intensidadLbl}: {e.intensidad}/10
                  </span>
                </p>
                {e.situacion && (
                  <p className="whitespace-pre-wrap break-words">
                    <span className="font-semibold text-oscuro">{td.situacionLbl}: </span>
                    {e.situacion}
                  </p>
                )}
                {e.pensamiento && (
                  <p className="whitespace-pre-wrap break-words">
                    <span className="font-semibold text-oscuro">{td.pensamientoLbl}: </span>
                    {e.pensamiento}
                  </p>
                )}
                {e.texto && <p className="whitespace-pre-wrap break-words">{e.texto}</p>}
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className={(comparticiones[e.id] ?? []).length > 0 ? "font-semibold text-oscuro" : "text-texto/70"}>
                    {(comparticiones[e.id] ?? []).length > 0
                      ? plantilla(td.compartidaCon, { nombres: (comparticiones[e.id] ?? []).map((p) => ctx.profesionales.get(p) ?? "").filter(Boolean).join(", ") })
                      : td.privada}
                  </span>
                  <button type="button" onClick={() => { setErrorCompartir(false); setCompartiendo(compartiendo === e.id ? null : e.id); }} aria-expanded={compartiendo === e.id} className={botonChico}>
                    {compartiendo === e.id ? td.cerrarCompartir : td.compartir}
                  </button>
                </div>
                {compartiendo === e.id && (
                  <div className="flex flex-col gap-2 rounded-xl bg-fondo p-3">
                    {ctx.profesionales.size === 0 ? (
                      <p className="text-sm text-texto/80">{td.sinProfesionales}</p>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-oscuro">{td.compartirTitulo}</p>
                        {[...ctx.profesionales.entries()].map(([id, nombre]) => (
                          <label key={id} className="flex min-h-11 items-center gap-3 text-sm text-oscuro">
                            <input
                              type="checkbox"
                              checked={(comparticiones[e.id] ?? []).includes(id)}
                              onChange={(ev) => alternarCompartir(e.id, id, ev.target.checked)}
                              className="h-5 w-5"
                            />
                            {nombre}
                          </label>
                        ))}
                        <p className="text-xs text-texto/70">{td.compartirAyuda}</p>
                      </>
                    )}
                    {errorCompartir && (
                      <p role="alert" className="text-sm font-medium text-oscuro">
                        {td.errorCompartir}
                      </p>
                    )}
                  </div>
                )}
                {borrando === e.id && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl bg-fondo p-3">
                    <p className="text-sm font-semibold text-oscuro">{td.confirmarBorrar}</p>
                    <button type="button" onClick={() => borrar(e.id)} className={estilosBoton("principal", "py-2")}>
                      {td.siBorrar}
                    </button>
                    <button type="button" onClick={() => setBorrando(null)} className={botonChico}>
                      {td.cancelar}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
