"use client";

import { useEffect, useMemo, useState } from "react";
import { COLOR_ESTADO, colorDe, ESTADOS } from "@/lib/profesional/tipos";
import { enlaceSeguro, SELECT_CITA_PACIENTE, type CitaPaciente, type ContextoPaciente } from "@/lib/paciente/tipos";
import { claveDia, formatoDia, formatoHora } from "@/lib/profesional/zona";
import { estilosBoton } from "@/components/Button";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";

function FilaCita({ c, ctx }: { c: CitaPaciente; ctx: ContextoPaciente }) {
  const { t, tz, idioma } = ctx;
  const color = colorDe(c.estado);
  const prof = ctx.profesionales.get(c.profesional_id);
  const link = enlaceSeguro(c.enlace_meet);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-oscuro/10 pb-3 last:border-b-0">
      <div>
        <p className="flex items-center gap-2 font-semibold text-oscuro">
          <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${color.punto}`} />
          <span className={c.estado === "cancelada" ? "capitalize line-through opacity-70" : "capitalize"}>
            {formatoDia(claveDia(c.inicio, tz), idioma, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} ·{" "}
            {formatoHora(c.inicio, tz, idioma)}–{formatoHora(c.fin, tz, idioma)}
          </span>
        </p>
        {prof && <p className="text-sm text-texto/80">{prof}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${color.etiqueta}`}>
          {t.citas.estados[c.estado as keyof typeof t.citas.estados] ?? c.estado}
        </span>
        {c.estado === "programada" && link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className={estilosBoton("principal", "py-2 text-sm")}>
            {t.citas.entrar}
          </a>
        )}
      </div>
    </li>
  );
}

// Mis citas: próximas e historial con su estado, en la zona horaria de la persona.
// Agendar, reprogramar y cancelar llegan en la etapa 2 (con las reglas de pago y de 24 horas).
export default function SeccionCitas({ ctx }: { ctx: ContextoPaciente }) {
  const { t, tz } = ctx;
  const tc = t.citas;
  const [citas, setCitas] = useState<CitaPaciente[] | null>(null);
  const [error, setError] = useState(false);
  const ahora = useMemo(() => new Date().toISOString(), []);

  useEffect(() => {
    let activo = true;
    ctx.sb
      .from("citas")
      .select(SELECT_CITA_PACIENTE)
      .eq("paciente_id", ctx.usuario.id)
      .order("inicio", { ascending: false })
      .limit(200)
      .then(({ data, error: e }) => {
        if (!activo) return;
        setError(Boolean(e));
        setCitas((data as unknown as CitaPaciente[]) ?? []);
      });
    return () => {
      activo = false;
    };
  }, [ctx.sb, ctx.usuario.id]);

  const proximas = (citas ?? [])
    .filter((c) => c.estado === "programada" && c.fin >= ahora)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const historial = (citas ?? []).filter((c) => !proximas.includes(c));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texto/70">{t.inicio.zona.replace("{zona}", tz)}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-texto/80" aria-label={tc.leyenda}>
        {ESTADOS.map((e) => (
          <li key={e} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-3 w-3 rounded-full ${COLOR_ESTADO[e].punto}`} />
            {tc.estados[e]}
          </li>
        ))}
      </ul>

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tc.proximas}</h3>
        {citas === null ? (
          <p className="mt-3 text-texto/80">{t.cargando}</p>
        ) : error ? (
          <p role="alert" className="mt-3 text-texto/80">{t.errorDatos}</p>
        ) : proximas.length === 0 ? (
          <p className="mt-3 text-texto/80">{tc.vacioProximas}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {proximas.map((c) => (
              <FilaCita key={c.id} c={c} ctx={ctx} />
            ))}
          </ul>
        )}
        <p className="mt-4 rounded-xl bg-turquesa/15 p-3 text-sm text-oscuro">{tc.pronto}</p>
      </section>

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tc.historial}</h3>
        {citas === null ? null : historial.length === 0 ? (
          <p className="mt-3 text-texto/80">{tc.vacioHistorial}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {historial.map((c) => (
              <FilaCita key={c.id} c={c} ctx={ctx} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
