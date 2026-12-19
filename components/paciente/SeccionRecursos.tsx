"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AbrirTestButton from "@/components/AbrirTestButton";
import { estilosBoton } from "@/components/Button";
import { Adjuntos, escalaDe, SELECT_MATERIAL, VerRespuestas, type Material, type Respuesta } from "@/components/materiales/comun";
import { botonChico, campo, etiqueta, plantilla } from "@/components/profesional/estilos";
import type { ContextoPaciente } from "@/lib/paciente/tipos";
import SeccionDiario from "./SeccionDiario";
import { claveDia, formatoDia } from "@/lib/profesional/zona";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";

function Completar({ m, ctx, alGuardar }: { m: Material; ctx: ContextoPaciente; alGuardar: () => void }) {
  const tr = ctx.t.recursos;
  const [valores, setValores] = useState<(Respuesta | null)[]>(() => m.preguntas.map(() => null));
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const poner = (i: number, v: Respuesta) => setValores((a) => a.map((x, j) => (j === i ? v : x)));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    let respuestas: Respuesta[] = [];
    if (m.tipo === "actividad" && texto.trim()) respuestas = [texto.trim()];
    if (m.tipo === "cuestionario") {
      if (valores.some((v) => v === null || (typeof v === "string" && !v.trim()))) {
        setError(tr.faltan);
        return;
      }
      respuestas = valores.map((v) => (typeof v === "string" ? v.trim() : (v as number)));
    }
    setError("");
    setOcupado(true);
    const { data, error: err } = await ctx.sb.rpc("completar_material", { p_id: m.id, p_respuestas: respuestas });
    setOcupado(false);
    if (err || data !== true) setError(tr.error);
    else alGuardar();
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {m.tipo === "actividad" && (
        <label className={etiqueta}>
          {tr.tuRespuesta}
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} rows={5} className={campo + " font-normal"} />
        </label>
      )}
      {m.tipo === "cuestionario" &&
        m.preguntas.map((q, i) =>
          q.tipo === "escala" ? (
            <fieldset key={i}>
              <legend className="mb-2 text-sm font-semibold text-oscuro">{q.texto}</legend>
              {/* En el celular las opciones van una debajo de otra; en pantallas anchas, en una fila de 5. */}
              <div className="grid gap-2 sm:grid-cols-5">
                {tr.escalas[escalaDe(q)].opciones.map((opcion, n) => (
                  <label key={n} className="cursor-pointer">
                    <input type="radio" name={`${m.id}-${i}`} checked={valores[i] === n} onChange={() => poner(i, n)} className="peer sr-only" />
                    <span
                      className={`flex h-full min-h-11 items-center gap-3 rounded-xl border px-3 py-3 text-sm transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-azul/50 sm:flex-col sm:justify-start sm:gap-2 sm:text-center ${
                        valores[i] === n ? "border-azul bg-azul font-semibold text-white" : "border-oscuro/20 bg-white text-oscuro hover:border-azul"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${valores[i] === n ? "border-white" : "border-azul"}`}
                      >
                        {valores[i] === n && <span className="h-2.5 w-2.5 rounded-full bg-white" />}
                      </span>
                      {opcion}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <label key={i} className={etiqueta}>
              {q.texto}
              <textarea
                value={(valores[i] as string | null) ?? ""}
                onChange={(e) => poner(i, e.target.value)}
                maxLength={2000}
                rows={3}
                className={campo + " font-normal"}
              />
            </label>
          ),
        )}
      {m.tipo !== "material" && <p className="text-sm text-texto/70">{tr.quienLoVe}</p>}
      {error && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {error}
        </p>
      )}
      <div>
        <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
          {m.tipo === "material" ? tr.marcarRevisado : tr.enviar}
        </button>
      </div>
    </form>
  );
}

// Recursos y tests: lo que el profesional asignó a esta persona y, aparte, la biblioteca pública.
function Materiales({ ctx }: { ctx: ContextoPaciente }) {
  const { sb, usuario, tz, idioma, t } = ctx;
  const tr = t.recursos;
  const [materiales, setMateriales] = useState<Material[] | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const [n, setN] = useState(0);
  const recargar = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    let activo = true;
    sb.from("materiales_paciente")
      .select(SELECT_MATERIAL)
      .eq("paciente_id", usuario.id)
      .order("creado_en", { ascending: false })
      .then(({ data, error }) => {
        if (!activo) return;
        setFallo(Boolean(error));
        setMateriales((data as unknown as Material[] | null) ?? []);
      });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, n]);

  const fecha = (iso: string) => formatoDia(claveDia(iso, tz), idioma, { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="flex flex-col gap-4">
      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tr.paraTi}</h3>
        {materiales === null ? (
          <p className="mt-3 text-texto/80">{tr.cargando}</p>
        ) : fallo ? (
          <p role="alert" className="mt-3 text-sm font-medium text-oscuro">
            {tr.error}
          </p>
        ) : materiales.length === 0 ? (
          <p className="mt-3 text-texto/80">{tr.vacio}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {materiales.map((m) => (
              <li key={m.id} className="flex flex-col gap-3 border-b border-oscuro/10 pb-3 last:border-b-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-oscuro">{m.titulo}</p>
                    <p className="text-sm text-texto/70">
                      {tr.tipos[m.tipo]} · {plantilla(tr.asignadoEl, { fecha: fecha(m.creado_en) })}
                      {ctx.profesionales.get(m.profesional_id) ? ` · ${ctx.profesionales.get(m.profesional_id)}` : ""}
                    </p>
                  </div>
                  <span className="flex items-center gap-2">
                    <span className={`rounded-full px-3 py-1 text-sm font-semibold text-oscuro ${m.estado === "completada" ? "bg-turquesa/20" : "bg-naranja/20"}`}>
                      {tr.estados[m.estado]}
                    </span>
                    <button type="button" onClick={() => setAbierto(abierto === m.id ? null : m.id)} aria-expanded={abierto === m.id} className={botonChico}>
                      {abierto === m.id ? tr.cerrar : tr.abrir}
                    </button>
                  </span>
                </div>
                {abierto === m.id && (
                  <div className="flex flex-col gap-4 rounded-xl bg-fondo p-4">
                    {m.indicaciones && <p className="whitespace-pre-wrap break-words text-texto">{m.indicaciones}</p>}
                    <Adjuntos sb={sb} m={m} textos={tr} />
                    {m.estado === "pendiente" ? (
                      <Completar m={m} ctx={ctx} alGuardar={recargar} />
                    ) : (
                      <>
                        {m.completada_en && <p className="text-sm font-semibold text-oscuro">{plantilla(tr.completadoEl, { fecha: fecha(m.completada_en) })}</p>}
                        <VerRespuestas m={m} sinTexto={tr.sinTexto} escalas={tr.escalas} />
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={tarjeta + " flex flex-col gap-3"}>
        <h3 className="text-lg font-bold text-oscuro">{tr.biblioteca}</h3>
        <p className="text-texto/80">{tr.bibliotecaIntro}</p>
        <div className="flex flex-wrap gap-3">
          <AbrirTestButton variante="contorno">{tr.hacerTest}</AbrirTestButton>
          <Link href={`/${idioma}/recursos`} className={estilosBoton("contorno")}>
            {tr.verBiblioteca}
          </Link>
        </div>
      </section>
    </div>
  );
}

// Recursos y tests: los materiales que asigna el profesional y "Mi diario" (autorregistro privado del paciente).
export default function SeccionRecursos({ ctx }: { ctx: ContextoPaciente }) {
  const td = ctx.t.diario;
  const [vista, setVista] = useState<"materiales" | "diario">("materiales");
  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" className="flex flex-wrap gap-2">
        {(["materiales", "diario"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={vista === v}
            onClick={() => setVista(v)}
            className={`min-h-11 rounded-full border px-5 py-2 text-sm font-semibold ${
              vista === v ? "border-azul bg-azul text-white" : "border-azul text-azul hover:bg-azul hover:text-white"
            }`}
          >
            {v === "materiales" ? td.pestanaMateriales : td.pestanaDiario}
          </button>
        ))}
      </div>
      {vista === "materiales" ? <Materiales ctx={ctx} /> : <SeccionDiario ctx={ctx} />}
    </div>
  );
}
