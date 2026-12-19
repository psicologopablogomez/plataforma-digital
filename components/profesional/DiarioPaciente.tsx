"use client";

import { useEffect, useState } from "react";
import { SELECT_ENTRADA, type EntradaDiario } from "@/lib/diario/tipos";
import type { ContextoPanel } from "@/lib/profesional/tipos";
import { claveDia, formatoDia } from "@/lib/profesional/zona";
import { botonChico, plantilla } from "./estilos";

type Compartida = { entrada_id: string; compartida_en: string; visto_en: string | null };

// Diario compartido de un paciente, dentro de su ficha. SOLO LECTURA: la base de datos solo entrega las
// entradas que el paciente compartió con este profesional (y mientras siga asignado).
export default function DiarioPaciente({ paciente, ctx }: { paciente: string; ctx: ContextoPanel }) {
  const { sb, usuario, tz, idioma, t } = ctx;
  const td = t.diario;
  const [abierto, setAbierto] = useState(false);
  const [entradas, setEntradas] = useState<EntradaDiario[] | null>(null);
  const [nuevas, setNuevas] = useState<Set<string>>(new Set());
  const [fechas, setFechas] = useState<Map<string, string>>(new Map());
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    (async () => {
      const [e, c] = await Promise.all([
        sb.from("diario_entradas").select(SELECT_ENTRADA).eq("paciente_id", paciente).order("ocurrio_en", { ascending: false }).limit(200),
        sb.from("diario_compartidas").select("entrada_id, compartida_en, visto_en").eq("profesional_id", usuario.id),
      ]);
      if (!activo) return;
      setFallo(Boolean(e.error || c.error));
      const lista = (e.data as unknown as EntradaDiario[] | null) ?? [];
      const comp = (c.data as Compartida[] | null) ?? [];
      const ids = new Set(lista.map((x) => x.id));
      const propias = comp.filter((x) => ids.has(x.entrada_id));
      setEntradas(lista);
      setFechas(new Map(propias.map((x) => [x.entrada_id, x.compartida_en])));
      const sinVer = propias.filter((x) => !x.visto_en).map((x) => x.entrada_id);
      setNuevas(new Set(sinVer));
      // Al abrirlas quedan como vistas (el "Nuevo" se mantiene mientras esta lista siga abierta).
      if (sinVer.length > 0) {
        await sb.from("diario_compartidas").update({ visto_en: new Date().toISOString() }).eq("profesional_id", usuario.id).in("entrada_id", sinVer);
      }
    })();
    return () => {
      activo = false;
    };
  }, [abierto, sb, paciente, usuario.id]);

  const dia = (iso: string) => formatoDia(claveDia(iso, tz), idioma, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-oscuro">{td.titulo}</h3>
        <button type="button" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} className={botonChico}>
          {abierto ? td.ocultar : td.mostrar}
        </button>
      </div>
      {abierto && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-texto/80">{td.intro}</p>
          {entradas === null ? (
            <p className="text-texto/80">{t.cargando}</p>
          ) : fallo ? (
            <p role="alert" className="text-sm font-medium text-oscuro">
              {td.error}
            </p>
          ) : entradas.length === 0 ? (
            <p className="text-texto/80">{td.vacio}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {entradas.map((e) => (
                <li key={e.id} className="flex flex-col gap-2 rounded-xl bg-white p-4 shadow-sm">
                  <p className="flex flex-wrap items-center gap-2 font-semibold capitalize text-oscuro">
                    {dia(e.ocurrio_en)}
                    {nuevas.has(e.id) && <span className="rounded-full bg-naranja/30 px-2 py-0.5 text-xs font-semibold normal-case text-oscuro">{td.nuevo}</span>}
                    {e.editado_en && <span className="text-xs font-normal normal-case text-texto/70">· {td.editada}</span>}
                  </p>
                  {fechas.get(e.id) && (
                    <p className="text-xs text-texto/70">{plantilla(td.compartidaEl, { fecha: dia(fechas.get(e.id) as string) })}</p>
                  )}
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    {e.emociones.map((x) => (
                      <span key={x} className="rounded-full bg-turquesa/20 px-3 py-1 font-semibold text-oscuro">
                        {td.emociones[x]}
                      </span>
                    ))}
                    <span className="font-semibold text-oscuro">
                      {td.intensidad}: {e.intensidad}/10
                    </span>
                  </p>
                  {e.situacion && (
                    <p className="whitespace-pre-wrap break-words">
                      <span className="font-semibold text-oscuro">{td.situacion}: </span>
                      {e.situacion}
                    </p>
                  )}
                  {e.pensamiento && (
                    <p className="whitespace-pre-wrap break-words">
                      <span className="font-semibold text-oscuro">{td.pensamiento}: </span>
                      {e.pensamiento}
                    </p>
                  )}
                  {e.texto && <p className="whitespace-pre-wrap break-words">{e.texto}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
