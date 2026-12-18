"use client";

// Lo mínimo que necesitan estos componentes: sirven igual para el panel del profesional y el del paciente.
export type ContextoAvisos = {
  tz: string;
  idioma: string;
  t: {
    cargando: string;
    avisos: {
      boton: string;
      botonConNuevos: string;
      titulo: string;
      vacio: string;
      marcarTodos: string;
      marcarLeido: string;
      tipos: Record<string, string>;
    };
  };
};
import type { Aviso } from "@/lib/profesional/usar-avisos";
import { claveDia, formatoDia, formatoHora } from "@/lib/profesional/zona";
import { botonChico, plantilla, tarjeta } from "./estilos";

// Botón de la campanita con el número de avisos sin leer.
export function BotonCampana({
  noLeidos,
  abierto,
  alAlternar,
  ctx,
}: {
  noLeidos: number;
  abierto: boolean;
  alAlternar: () => void;
  ctx: ContextoAvisos;
}) {
  const ta = ctx.t.avisos;
  return (
    <button
      type="button"
      onClick={alAlternar}
      aria-expanded={abierto}
      aria-label={noLeidos > 0 ? plantilla(ta.botonConNuevos, { n: noLeidos }) : ta.boton}
      className="relative flex h-11 w-11 items-center justify-center rounded-full border border-azul text-azul hover:bg-azul hover:text-white"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </svg>
      {noLeidos > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold text-white"
        >
          {noLeidos > 99 ? "99+" : noLeidos}
        </span>
      )}
    </button>
  );
}

function textoDe(a: Aviso, ctx: ContextoAvisos) {
  const { t, tz, idioma } = ctx;
  const paciente = a.datos.paciente || "—";
  const cuando = a.datos.inicio
    ? `${formatoDia(claveDia(a.datos.inicio, tz), idioma, { weekday: "short", day: "numeric", month: "short" })}, ${formatoHora(a.datos.inicio, tz, idioma)}`
    : "";
  const plantillaTipo = t.avisos.tipos[a.tipo] ?? t.avisos.tipos.otro;
  return plantilla(plantillaTipo, { paciente, fecha: cuando, sesiones: a.datos.sesiones ?? "", servicio: a.datos.servicio ?? "" });
}

// Lista de avisos: los no leídos van resaltados y se marcan al tocarlos.
export function PanelAvisos({
  ctx,
  avisos,
  noLeidos,
  cargando,
  marcar,
  marcarTodos,
}: {
  ctx: ContextoAvisos;
  avisos: Aviso[];
  noLeidos: number;
  cargando: boolean;
  marcar: (id: string) => void;
  marcarTodos: () => void;
}) {
  const { t, tz, idioma } = ctx;
  const ta = t.avisos;
  return (
    <section aria-label={ta.titulo} className={tarjeta + " flex flex-col gap-3"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-oscuro">{ta.titulo}</h3>
        {noLeidos > 0 && (
          <button type="button" onClick={marcarTodos} className={botonChico}>
            {ta.marcarTodos}
          </button>
        )}
      </div>
      {cargando ? (
        <p className="text-texto/80">{t.cargando}</p>
      ) : avisos.length === 0 ? (
        <p className="text-texto/80">{ta.vacio}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {avisos.map((a) => (
            <li
              key={a.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                a.leido_en ? "border-oscuro/10 bg-white" : "border-azul/40 bg-azul/10"
              }`}
            >
              <span>
                <span className={`block ${a.leido_en ? "text-texto/80" : "font-semibold text-oscuro"}`}>{textoDe(a, ctx)}</span>
                <span className="text-xs text-texto/70">
                  {formatoDia(claveDia(a.creado_en, tz), idioma, { day: "numeric", month: "short" })} ·{" "}
                  {formatoHora(a.creado_en, tz, idioma)}
                </span>
              </span>
              {!a.leido_en && (
                <button type="button" onClick={() => marcar(a.id)} className={botonChico}>
                  {ta.marcarLeido}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
