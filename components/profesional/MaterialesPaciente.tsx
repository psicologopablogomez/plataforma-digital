"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { Adjuntos, escalaDe, ESCALAS, SELECT_MATERIAL, VerRespuestas, type Escala, type Material, type Pregunta, type TipoMaterial } from "@/components/materiales/comun";
import type { ContextoPanel } from "@/lib/profesional/tipos";
import { claveDia, formatoDia } from "@/lib/profesional/zona";
import { botonChico, campo, etiqueta, plantilla } from "./estilos";

const MAX_PDF = 10 * 1024 * 1024;

function Formulario({ paciente, ctx, alAsignar }: { paciente: string; ctx: ContextoPanel; alAsignar: () => void }) {
  const { sb, usuario, t } = ctx;
  const tm = t.materiales;
  const [tipo, setTipo] = useState<TipoMaterial>("material");
  const [titulo, setTitulo] = useState("");
  const [indicaciones, setIndicaciones] = useState("");
  const [enlace, setEnlace] = useState("");
  const [preguntas, setPreguntas] = useState<Pregunta[]>([{ texto: "", tipo: "escala" }]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const archivoRef = useRef<HTMLInputElement>(null);
  const cambiar = (i: number, cambio: Partial<Pregunta>) => setPreguntas((a) => a.map((q, j) => (j === i ? { ...q, ...cambio } : q)));

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const archivo = archivoRef.current?.files?.[0];
    const link = enlace.trim();
    const lista = tipo === "cuestionario" ? preguntas.map((q) => ({ ...q, texto: q.texto.trim() })).filter((q) => q.texto) : [];
    if (!titulo.trim()) return setError(tm.faltaTitulo);
    if (link && !/^https:\/\//i.test(link)) return setError(tm.enlaceInvalido);
    if (archivo && (archivo.type !== "application/pdf" || archivo.size > MAX_PDF)) return setError(tm.pdfInvalido);
    if (tipo === "cuestionario" && lista.length === 0) return setError(tm.faltanPreguntas);

    setOcupado(true);
    let ruta: string | null = null;
    if (archivo) {
      ruta = `${usuario.id}/${crypto.randomUUID()}.pdf`;
      const subida = await sb.storage.from("materiales").upload(ruta, archivo, { contentType: "application/pdf" });
      if (subida.error) {
        setOcupado(false);
        return setError(tm.error);
      }
    }
    const { error: err } = await sb.from("materiales_paciente").insert({
      profesional_id: usuario.id,
      paciente_id: paciente,
      tipo,
      titulo: titulo.trim(),
      indicaciones: indicaciones.trim(),
      enlace: link || null,
      archivo: ruta,
      preguntas: lista,
    });
    if (err && ruta) await sb.storage.from("materiales").remove([ruta]);
    setOcupado(false);
    if (err) return setError(tm.error);
    alAsignar();
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3 rounded-xl bg-white p-4">
      <label className={etiqueta}>
        {tm.tipo}
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMaterial)} className={campo}>
          {(["material", "actividad", "cuestionario"] as const).map((x) => (
            <option key={x} value={x}>
              {tm.tipos[x]}
            </option>
          ))}
        </select>
      </label>
      <label className={etiqueta}>
        {tm.titulo}
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={150} className={campo} />
      </label>
      <label className={etiqueta}>
        {tm.indicaciones}
        <textarea value={indicaciones} onChange={(e) => setIndicaciones(e.target.value)} maxLength={4000} rows={3} className={campo + " font-normal"} />
      </label>
      <label className={etiqueta}>
        {tm.enlace}
        <input type="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} maxLength={500} placeholder="https://" className={campo} />
      </label>
      <label className={etiqueta}>
        {tm.pdf}
        <input ref={archivoRef} type="file" accept="application/pdf" className="min-h-11 text-sm font-normal" />
      </label>

      {tipo === "cuestionario" && (
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-semibold text-oscuro">{tm.preguntas}</legend>
          {preguntas.map((q, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <input
                value={q.texto}
                onChange={(e) => cambiar(i, { texto: e.target.value })}
                maxLength={300}
                aria-label={plantilla(tm.pregunta, { n: i + 1 })}
                placeholder={plantilla(tm.pregunta, { n: i + 1 })}
                className={campo + " min-w-48 flex-1"}
              />
              <select
                value={q.tipo === "texto" ? "texto" : escalaDe(q)}
                onChange={(e) =>
                  cambiar(i, e.target.value === "texto" ? { tipo: "texto", escala: undefined } : { tipo: "escala", escala: e.target.value as Escala })
                }
                aria-label={tm.tipoRespuesta}
                className={campo + " w-auto"}
              >
                {ESCALAS.map((x) => (
                  <option key={x} value={x}>
                    {tm.escalas[x].nombre}
                  </option>
                ))}
                <option value="texto">{tm.respuestaTexto}</option>
              </select>
              {preguntas.length > 1 && (
                <button type="button" onClick={() => setPreguntas((a) => a.filter((_, j) => j !== i))} className={botonChico}>
                  {tm.quitarPregunta}
                </button>
              )}
              {q.tipo === "escala" && <p className="w-full text-xs text-texto/70">{tm.escalas[escalaDe(q)].opciones.join(" · ")}</p>}
            </div>
          ))}
          {preguntas.length < 20 && (
            <div>
              <button type="button" onClick={() => setPreguntas((a) => [...a, { texto: "", tipo: "escala" }])} className={botonChico}>
                {tm.agregarPregunta}
              </button>
            </div>
          )}
        </fieldset>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {error}
        </p>
      )}
      <div>
        <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
          {ocupado ? tm.guardando : tm.asignar}
        </button>
      </div>
    </form>
  );
}

// Materiales y tests de un paciente, dentro de su ficha: asignar, ver respuestas y retirar lo que no ha completado.
export default function MaterialesPaciente({ paciente, ctx, archivado }: { paciente: string; ctx: ContextoPanel; archivado: boolean }) {
  const { sb, usuario, tz, idioma, t } = ctx;
  const tm = t.materiales;
  const [materiales, setMateriales] = useState<Material[] | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [retirar, setRetirar] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const [n, setN] = useState(0);
  const recargar = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    let activo = true;
    sb.from("materiales_paciente")
      .select(SELECT_MATERIAL)
      .eq("profesional_id", usuario.id)
      .eq("paciente_id", paciente)
      .order("creado_en", { ascending: false })
      .then(({ data, error }) => {
        if (!activo) return;
        setFallo(Boolean(error));
        setMateriales((data as unknown as Material[] | null) ?? []);
      });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, paciente, n]);

  async function confirmarRetiro(m: Material) {
    const { data } = await sb.from("materiales_paciente").delete().eq("id", m.id).select("id");
    setRetirar(null);
    if (!data?.length) setFallo(true);
    else if (m.archivo) await sb.storage.from("materiales").remove([m.archivo]);
    recargar();
  }

  const fecha = (iso: string) => formatoDia(claveDia(iso, tz), idioma, { day: "numeric", month: "short" });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-oscuro">{tm.tituloSeccion}</h3>
        {!archivado && (
          <button type="button" onClick={() => setNuevo((v) => !v)} aria-expanded={nuevo} className={botonChico}>
            {nuevo ? tm.cancelar : tm.nuevo}
          </button>
        )}
      </div>

      {nuevo && !archivado && (
        <Formulario
          paciente={paciente}
          ctx={ctx}
          alAsignar={() => {
            setNuevo(false);
            recargar();
          }}
        />
      )}

      {fallo && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {tm.error}
        </p>
      )}
      {materiales === null ? (
        <p className="text-texto/80">{t.cargando}</p>
      ) : materiales.length === 0 ? (
        <p className="text-texto/80">{tm.vacio}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {materiales.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 rounded-xl bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-oscuro">{m.titulo}</p>
                  <p className="text-sm text-texto/70">
                    {tm.tipos[m.tipo]} · {fecha(m.creado_en)} · {tm.estados[m.estado]}
                    {m.completada_en ? ` ${fecha(m.completada_en)}` : ""}
                  </p>
                </div>
                <button type="button" onClick={() => setAbierto(abierto === m.id ? null : m.id)} aria-expanded={abierto === m.id} className={botonChico}>
                  {abierto === m.id ? tm.cerrar : tm.ver}
                </button>
              </div>
              {abierto === m.id && (
                <div className="flex flex-col gap-3 rounded-lg bg-fondo p-3">
                  {m.indicaciones && <p className="whitespace-pre-wrap break-words text-sm text-texto">{m.indicaciones}</p>}
                  <Adjuntos sb={sb} m={m} textos={tm} />
                  {m.estado === "completada" ? (
                    <VerRespuestas m={m} sinTexto={tm.sinTexto} escalas={tm.escalas} />
                  ) : (
                    <>
                      {m.preguntas.length > 0 && (
                        <ol className="list-decimal pl-5 text-sm text-texto">
                          {m.preguntas.map((q, i) => (
                            <li key={i}>{q.texto}</li>
                          ))}
                        </ol>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {retirar === m.id ? (
                          <>
                            <button type="button" onClick={() => confirmarRetiro(m)} className={botonChico}>
                              {tm.confirmarRetiro}
                            </button>
                            <button type="button" onClick={() => setRetirar(null)} className={botonChico}>
                              {tm.cancelar}
                            </button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setRetirar(m.id)} className={botonChico}>
                            {tm.retirar}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
