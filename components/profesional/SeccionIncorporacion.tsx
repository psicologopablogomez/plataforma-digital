"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { estilosBoton } from "@/components/Button";
import { aceptarCondiciones, enviarARevision } from "@/lib/acciones-incorporacion";
import { COMISION_PLATAFORMA } from "@/lib/admin/reparto";
import {
  COLUMNAS_INCORPORACION,
  CONDICIONES_VERSION,
  evaluarPasos,
  limpiarEstudios,
  MAX_BYTES_DOCUMENTO,
  MAX_ESTUDIOS,
  TIPOS_DOCUMENTO,
  PASOS,
  type Estudio,
  type Incorporacion,
  type Paso,
} from "@/lib/profesional/incorporacion";
import type { ContextoPanel, PerfilPro } from "@/lib/profesional/tipos";
import { formatoDia } from "@/lib/profesional/zona";
import { botonChico, campo, etiqueta, plantilla, tarjeta } from "./estilos";
import SeccionDatosPago from "./SeccionDatosPago";
import SeccionPerfil from "./SeccionPerfil";
import ServiciosPlataforma from "./ServiciosPlataforma";

// Los cinco pasos de la guía. El del perfil junta "perfil público" y "servicios y horario", que
// viven en el mismo formulario.
const GUIA: { id: "datos" | "perfil" | "bancarios" | "condiciones" | "revision"; pasos: Paso[] }[] = [
  { id: "datos", pasos: ["datosPersonales"] },
  { id: "perfil", pasos: ["perfilPublico", "atencion"] },
  { id: "bancarios", pasos: ["bancarios"] },
  { id: "condiciones", pasos: ["condiciones"] },
  { id: "revision", pasos: [] },
];
const PASO_A_GUIA: Record<Paso, number> = { datosPersonales: 0, perfilPublico: 1, atencion: 1, bancarios: 2, condiciones: 3 };

// Recorrido guiado "Completa tu perfil": un paso a la vez, con barra de avance y un botón flotante
// "Guardar y continuar". Reúne los datos privados, el perfil, los datos bancarios y las condiciones.
export default function SeccionIncorporacion({
  ctx,
  perfil,
  nombre,
  incorp,
  alCambiar,
  atenciones,
  especialidades,
  alGuardarPerfil,
}: {
  ctx: ContextoPanel;
  perfil: PerfilPro;
  nombre: string;
  incorp: Incorporacion;
  alCambiar: (nueva: Incorporacion) => void;
  atenciones: ComponentProps<typeof SeccionPerfil>["atenciones"];
  especialidades: ComponentProps<typeof SeccionPerfil>["especialidades"];
  alGuardarPerfil: (perfil: PerfilPro, nombre: string) => void;
}) {
  const { sb, usuario, idioma, t } = ctx;
  const ti = t.incorporacion;
  const [tieneDatosPago, setTieneDatosPago] = useState<boolean | null>(null);
  const [form, setForm] = useState({
    formacion: incorp.formacion,
    pais_formacion: incorp.pais_formacion,
    registro_numero: incorp.registro_numero,
    colegio: incorp.colegio,
    contacto_interno: incorp.contacto_interno,
  });
  const [estudios, setEstudios] = useState<Estudio[]>(incorp.otros_estudios ?? []);
  const [acepto, setAcepto] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState("");
  const [indice, setIndice] = useState<number | null>(null);
  const [esperando, setEsperando] = useState(false);
  const perfilAlPulsar = useRef<PerfilPro | null>(null);
  const esperaPago = useRef(false);
  const panePerfil = useRef<HTMLDivElement>(null);
  const panePago = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let activo = true;
    sb.from("datos_pago_profesional")
      .select("profesional_id")
      .eq("profesional_id", usuario.id)
      .maybeSingle()
      .then(({ data }) => {
        if (activo) setTieneDatosPago(Boolean(data));
      });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id]);

  const recargar = useCallback(async () => {
    const { data } = await sb.from("incorporacion_profesional").select(COLUMNAS_INCORPORACION).eq("profesional_id", usuario.id).maybeSingle();
    if (data) alCambiar(data as Incorporacion);
  }, [sb, usuario.id, alCambiar]);

  const pasos = evaluarPasos({
    nombre,
    perfil,
    tieneDatosPago: Boolean(tieneDatosPago),
    inc: { ...incorp, ...form },
  });
  const listos = PASOS.filter((p) => pasos[p]).length;
  const enRevision = incorp.estado === "en_revision";
  const poner = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function guardarDatos(e?: React.FormEvent): Promise<boolean> {
    e?.preventDefault();
    setOcupado("datos");
    const { error } = await sb
      .from("incorporacion_profesional")
      .update({
        formacion: form.formacion.trim(),
        pais_formacion: form.pais_formacion.trim(),
        registro_numero: form.registro_numero.trim(),
        colegio: form.colegio.trim(),
        contacto_interno: form.contacto_interno.trim(),
        otros_estudios: limpiarEstudios(estudios),
      })
      .eq("profesional_id", usuario.id);
    setOcupado("");
    setAviso(error ? ti.error : ti.guardado);
    if (!error) await recargar();
    return !error;
  }

  async function subirDocumento(archivo: File | null) {
    if (!archivo) return;
    if (!TIPOS_DOCUMENTO.includes(archivo.type) || archivo.size > MAX_BYTES_DOCUMENTO) {
      setAviso(ti.documento.errorArchivo);
      return;
    }
    setOcupado("documento");
    const ext = archivo.type === "application/pdf" ? "pdf" : archivo.type.split("/")[1];
    const ruta = `${usuario.id}/formacion-${Date.now()}.${ext}`;
    const { error: e1 } = await sb.storage.from("documentos-profesionales").upload(ruta, archivo, { contentType: archivo.type });
    if (e1) {
      setOcupado("");
      setAviso(ti.error);
      return;
    }
    const anterior = incorp.documento_ruta;
    const { error: e2 } = await sb
      .from("incorporacion_profesional")
      .update({ documento_ruta: ruta, documento_nombre: archivo.name.slice(0, 150) })
      .eq("profesional_id", usuario.id);
    if (e2) {
      await sb.storage.from("documentos-profesionales").remove([ruta]);
    } else if (anterior) {
      await sb.storage.from("documentos-profesionales").remove([anterior]);
    }
    setOcupado("");
    setAviso(e2 ? ti.error : ti.documento.subido);
    if (!e2) await recargar();
  }

  async function verDocumento() {
    if (!incorp.documento_ruta) return;
    const { data } = await sb.storage.from("documentos-profesionales").createSignedUrl(incorp.documento_ruta, 120);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    else setAviso(ti.error);
  }

  async function quitarDocumento() {
    if (!incorp.documento_ruta) return;
    setOcupado("documento");
    const { error } = await sb
      .from("incorporacion_profesional")
      .update({ documento_ruta: null, documento_nombre: null })
      .eq("profesional_id", usuario.id);
    if (!error) await sb.storage.from("documentos-profesionales").remove([incorp.documento_ruta]);
    setOcupado("");
    setAviso(error ? ti.error : ti.documento.quitado);
    if (!error) await recargar();
  }

  async function aceptar(): Promise<boolean> {
    setOcupado("condiciones");
    const r = await aceptarCondiciones(CONDICIONES_VERSION);
    setOcupado("");
    setAviso(r.codigo === "ok" ? ti.guardado : ti.error);
    if (r.codigo === "ok") await recargar();
    return r.codigo === "ok";
  }

  async function enviar() {
    setOcupado("enviar");
    const r = await enviarARevision();
    setOcupado("");
    if (r.codigo === "ok") {
      setAviso("");
      await recargar();
    } else if (r.codigo === "incompleto") {
      setAviso(plantilla(ti.faltan, { pasos: (r.faltan ?? []).map((p) => ti.pasos[p as Paso].titulo).join(", ") }));
    } else {
      setAviso(ti.error);
    }
  }

  const g = ti.guia;
  const hechoGuia = (i: number) => GUIA[i].pasos.length > 0 && GUIA[i].pasos.every((p) => pasos[p]);
  const pendientes = PASOS.filter((p) => !pasos[p]);
  const porcentaje = Math.round((listos / PASOS.length) * 100);

  // Empieza por el primer paso que falte (o por el último si ya está todo).
  useEffect(() => {
    if (indice !== null || tieneDatosPago === null) return;
    const primero = GUIA.findIndex((_, i) => i < 4 && !hechoGuia(i));
    setIndice(primero === -1 ? 4 : primero);
  });

  const irAlPaso = useCallback((i: number) => {
    setAviso("");
    setIndice(Math.max(0, Math.min(4, i)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Tras "Guardar y continuar" en el perfil: se avanza cuando el perfil de verdad se guardó.
  useEffect(() => {
    if (!esperando || perfilAlPulsar.current === null || perfil === perfilAlPulsar.current) return;
    perfilAlPulsar.current = null;
    setEsperando(false);
    if (pasos.perfilPublico && pasos.atencion) irAlPaso(2);
    else {
      const faltan = (["perfilPublico", "atencion"] as Paso[]).filter((p) => !pasos[p]).map((p) => ti.pasos[p].titulo);
      setAviso(plantilla(g.faltaPerfil, { pasos: faltan.join(" y ") }));
    }
  });

  function alGuardarPago() {
    setTieneDatosPago(true);
    if (esperaPago.current) {
      esperaPago.current = false;
      setEsperando(false);
      irAlPaso(3);
    }
  }

  // Si el formulario no avanza (campos por corregir), se deja de esperar y se invita a revisarlo.
  function esperarGuardado(ms = 8000) {
    setEsperando(true);
    window.setTimeout(() => {
      setEsperando((e) => {
        if (e) {
          perfilAlPulsar.current = null;
          esperaPago.current = false;
          setAviso(g.revisaCampos);
        }
        return false;
      });
    }, ms);
  }

  async function guardarYContinuar() {
    setAviso("");
    const i = indice ?? 0;
    if (i === 0) {
      const ok = await guardarDatos();
      if (!ok) return;
      if (pasos.datosPersonales) irAlPaso(1);
      else setAviso(g.faltaDatos);
    } else if (i === 1) {
      perfilAlPulsar.current = perfil;
      esperarGuardado();
      panePerfil.current?.querySelector("form")?.requestSubmit();
    } else if (i === 2) {
      esperaPago.current = true;
      esperarGuardado();
      panePago.current?.querySelector("form")?.requestSubmit();
    } else if (i === 3) {
      if (pasos.condiciones || (await aceptar())) irAlPaso(4);
    } else {
      await enviar();
    }
  }

  const textoCondiciones = (
    <div className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-xl bg-fondo p-4 text-sm text-texto/90">
      <p className="font-semibold text-oscuro">{ti.condiciones.borrador}</p>
      {ti.condiciones.parrafos.map((p) => (
        <p key={p}>{plantilla(p, { comision: COMISION_PLATAFORMA })}</p>
      ))}
    </div>
  );

  if (indice === null) return <p className="text-texto/80">{t.cargando}</p>;
  const i = indice;
  const ultimo = i === 4;
  const ocupadoGeneral = ocupado !== "" || esperando;
  const deshabilitado =
    ocupadoGeneral || (i === 3 && !pasos.condiciones && !acepto) || (ultimo && (listos < PASOS.length || enRevision));
  const etiquetaBoton = ultimo
    ? ocupado === "enviar"
      ? ti.enviando
      : enRevision
        ? ti.enRevisionBoton
        : ti.enviar
    : ocupadoGeneral
      ? ti.guardando
      : i === 3 && pasos.condiciones
        ? g.continuar
        : g.guardarContinuar;
  const pane = (n: number, contenido: React.ReactNode, ref?: React.RefObject<HTMLDivElement | null>) => (
    <div ref={ref} hidden={i !== n} className="flex flex-col gap-4">
      {contenido}
    </div>
  );
  const cabeza = (n: number) => (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-azul">{plantilla(g.pasoDe, { n: n + 1, total: GUIA.length })}</p>
      <h3 className="text-xl font-bold text-oscuro">{g.titulos[GUIA[n].id]}</h3>
      <p className="text-sm text-texto/80">{g.textos[GUIA[n].id]}</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-4 pb-28">
      <section className={tarjeta + " flex flex-col gap-4"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xl font-bold text-oscuro">{ti.titulo}</h3>
          <span className="rounded-full bg-turquesa/20 px-3 py-1 text-sm font-semibold text-oscuro">{ti.estados[incorp.estado]}</span>
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between text-sm font-semibold text-oscuro">
            <span>{plantilla(ti.progreso, { n: listos, total: PASOS.length })}</span>
            <span>{plantilla(g.porcentaje, { n: porcentaje })}</span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={porcentaje}
            className="h-3 w-full overflow-hidden rounded-full bg-oscuro/10"
          >
            <div className="h-full rounded-full bg-turquesa transition-all duration-500" style={{ width: `${porcentaje}%` }} />
          </div>
        </div>
        <ol className="flex items-start justify-between gap-1">
          {GUIA.map((paso, n) => {
            const hecho = hechoGuia(n);
            const actual = n === i;
            return (
              <li key={paso.id} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                <button
                  type="button"
                  onClick={() => irAlPaso(n)}
                  aria-current={actual ? "step" : undefined}
                  aria-label={`${n + 1}. ${g.corto[paso.id]}${hecho ? ` (${ti.listo})` : ""}`}
                  className={`flex h-11 w-11 items-center justify-center rounded-full text-base font-bold transition ${
                    actual
                      ? "bg-azul text-white ring-4 ring-azul/25"
                      : hecho
                        ? "bg-green-700 text-white"
                        : "border-2 border-oscuro/30 text-oscuro/60 hover:border-azul"
                  }`}
                >
                  {hecho && !actual ? "✓" : n + 1}
                </button>
                <span className={`text-xs leading-tight ${actual ? "font-bold text-oscuro" : "text-texto/70"}`}>{g.corto[paso.id]}</span>
              </li>
            );
          })}
        </ol>
        {incorp.estado === "cambios" && incorp.nota_admin && (
          <p role="status" className="rounded-xl bg-naranja/15 p-3 text-sm text-oscuro">
            <span className="font-semibold">{ti.notaCambios}</span> {incorp.nota_admin}
          </p>
        )}
        {enRevision && (
          <p role="status" className="rounded-xl bg-turquesa/20 p-3 text-sm font-medium text-oscuro">
            {ti.enviado}
          </p>
        )}
      </section>

      {pane(
        0,
        <>
          {cabeza(0)}
          <section className={tarjeta + " flex flex-col gap-3"}>
            <form onSubmit={guardarDatos} className="grid gap-3 sm:grid-cols-2">
              <label className={etiqueta + " sm:col-span-2"}>
                {ti.campos.formacion}
                <input value={form.formacion} onChange={(e) => poner("formacion", e.target.value)} maxLength={300} className={campo} />
                <span className="text-xs font-normal text-texto/70">{ti.ayudas.formacion}</span>
              </label>
              <label className={etiqueta}>
                {ti.campos.pais}
                <input value={form.pais_formacion} onChange={(e) => poner("pais_formacion", e.target.value)} maxLength={60} className={campo} />
              </label>
              <label className={etiqueta}>
                {ti.campos.registro}
                <input value={form.registro_numero} onChange={(e) => poner("registro_numero", e.target.value)} maxLength={60} className={campo} />
              </label>
              <label className={etiqueta + " sm:col-span-2"}>
                {ti.campos.colegio}
                <input value={form.colegio} onChange={(e) => poner("colegio", e.target.value)} maxLength={120} className={campo} />
              </label>
              <label className={etiqueta + " sm:col-span-2"}>
                {ti.campos.contacto}
                <input value={form.contacto_interno} onChange={(e) => poner("contacto_interno", e.target.value)} maxLength={80} className={campo} />
                <span className="text-xs font-normal text-texto/70">{ti.ayudas.contacto}</span>
              </label>
              <div className="flex flex-col gap-2 rounded-xl bg-fondo p-3 sm:col-span-2">
                <span className="text-sm font-semibold text-oscuro">{ti.documento.titulo}</span>
                <p className="text-xs text-texto/70">{ti.documento.ayuda}</p>
                {incorp.documento_ruta && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-oscuro">{incorp.documento_nombre || ti.documento.archivo}</span>
                    <button type="button" onClick={verDocumento} className={botonChico}>
                      {ti.documento.ver}
                    </button>
                    <button type="button" disabled={ocupado === "documento"} onClick={quitarDocumento} className={botonChico}>
                      {ti.documento.quitar}
                    </button>
                  </div>
                )}
                <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
                  {incorp.documento_ruta ? ti.documento.reemplazar : ti.documento.subir}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    disabled={ocupado === "documento"}
                    onChange={(e) => {
                      void subirDocumento(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                    className="min-h-11 text-sm font-normal"
                  />
                </label>
                {ocupado === "documento" && <span className="text-xs text-texto/70">{ti.documento.subiendo}</span>}
              </div>
              <fieldset className="flex flex-col gap-3 sm:col-span-2">
                <legend className="text-sm font-semibold text-oscuro">{ti.estudios.titulo}</legend>
                <p className="text-xs text-texto/70">{ti.estudios.ayuda}</p>
                {estudios.map((est, n) => (
                  <div key={n} className="grid gap-2 rounded-xl bg-fondo p-3 sm:grid-cols-[2fr_2fr_6rem_auto] sm:items-end">
                    <label className={etiqueta}>
                      {ti.estudios.estudio}
                      <input
                        value={est.titulo}
                        maxLength={150}
                        onChange={(e) => setEstudios((l) => l.map((x, j) => (j === n ? { ...x, titulo: e.target.value } : x)))}
                        className={campo}
                      />
                    </label>
                    <label className={etiqueta}>
                      {ti.estudios.institucion}
                      <input
                        value={est.institucion}
                        maxLength={150}
                        onChange={(e) => setEstudios((l) => l.map((x, j) => (j === n ? { ...x, institucion: e.target.value } : x)))}
                        className={campo}
                      />
                    </label>
                    <label className={etiqueta}>
                      {ti.estudios.anio}
                      <input
                        value={est.anio}
                        inputMode="numeric"
                        maxLength={4}
                        onChange={(e) => setEstudios((l) => l.map((x, j) => (j === n ? { ...x, anio: e.target.value } : x)))}
                        className={campo}
                      />
                    </label>
                    <button type="button" onClick={() => setEstudios((l) => l.filter((_, j) => j !== n))} className={botonChico}>
                      {ti.estudios.quitar}
                    </button>
                  </div>
                ))}
                {estudios.length < MAX_ESTUDIOS && (
                  <div>
                    <button type="button" onClick={() => setEstudios((l) => [...l, { titulo: "", institucion: "", anio: "" }])} className={botonChico}>
                      {ti.estudios.agregar}
                    </button>
                  </div>
                )}
              </fieldset>
            </form>
          </section>
        </>,
      )}

      {pane(
        1,
        <>
          {cabeza(1)}
          <SeccionPerfil
            ctx={ctx}
            perfil={perfil}
            nombre={nombre}
            atenciones={atenciones}
            especialidades={especialidades}
            alGuardar={alGuardarPerfil}
          />
          <ServiciosPlataforma ctx={ctx} />
        </>,
        panePerfil,
      )}

      {pane(
        2,
        <>
          {cabeza(2)}
          <SeccionDatosPago ctx={ctx} alGuardar={alGuardarPago} />
        </>,
        panePago,
      )}

      {pane(
        3,
        <>
          {cabeza(3)}
          <section className={tarjeta + " flex flex-col gap-3"}>
            {textoCondiciones}
            {pasos.condiciones ? (
              <p className="text-sm font-semibold text-oscuro">
                {plantilla(ti.condiciones.aceptadas, {
                  fecha: incorp.condiciones_aceptadas_en ? formatoDia(incorp.condiciones_aceptadas_en.slice(0, 10), idioma, { day: "numeric", month: "long", year: "numeric" }) : "",
                })}
              </p>
            ) : (
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-oscuro">
                <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} className="h-5 w-5" />
                {ti.condiciones.acepto}
              </label>
            )}
          </section>
        </>,
      )}

      {pane(
        4,
        <>
          {cabeza(4)}
          <section className={tarjeta + " flex flex-col gap-3"}>
            <p className={`rounded-xl p-3 text-sm font-semibold ${pendientes.length === 0 ? "bg-green-100 text-green-900" : "bg-naranja/15 text-oscuro"}`}>
              {pendientes.length === 0 ? g.todoListo : plantilla(g.faltaAun, { n: pendientes.length })}
            </p>
            <ul className="flex flex-col divide-y divide-oscuro/10">
              {PASOS.map((p) => (
                <li key={p} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex items-center gap-3">
                    <span
                      aria-label={pasos[p] ? ti.listo : ti.pendiente}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        pasos[p] ? "bg-green-700 text-white" : "border-2 border-oscuro/30 text-oscuro/50"
                      }`}
                    >
                      {pasos[p] ? "✓" : ""}
                    </span>
                    <span className="font-semibold text-oscuro">{ti.pasos[p].titulo}</span>
                  </span>
                  {!pasos[p] && (
                    <button type="button" onClick={() => irAlPaso(PASO_A_GUIA[p])} className={botonChico}>
                      {g.completar}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>,
      )}

      {/* Barra flotante: siempre a la vista para guardar y seguir */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-oscuro/10 bg-white/95 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-4 py-3">
          {i > 0 && (
            <button type="button" onClick={() => irAlPaso(i - 1)} disabled={ocupadoGeneral} className={botonChico}>
              ← {g.atras}
            </button>
          )}
          <span role="status" className="min-w-0 flex-1 text-sm font-medium text-oscuro">
            {aviso || plantilla(g.pasoDe, { n: i + 1, total: GUIA.length })}
          </span>
          <button
            type="button"
            disabled={deshabilitado}
            onClick={guardarYContinuar}
            className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
          >
            {etiquetaBoton}
            {!ultimo && !ocupadoGeneral ? " →" : ""}
          </button>
        </div>
      </div>
    </div>
  );
}
