"use client";

import { useMemo } from "react";
import { useCitas } from "@/lib/profesional/usar-citas";
import { formatoDia, hoyEn, rangoDeDias, sumarDias } from "@/lib/profesional/zona";
import { formatoMonto, type ContextoPanel } from "@/lib/profesional/tipos";
import TarjetaCita from "./TarjetaCita";
import { plantilla, tarjeta } from "./estilos";

// Las citas de hoy, con la hora en la zona horaria del profesional.
export default function SeccionHoy({ ctx, alVerAgenda }: { ctx: ContextoPanel; alVerAgenda: () => void }) {
  const { t, tz, idioma, moneda } = ctx;
  const th = t.hoy;
  const hoy = hoyEn(tz);
  const rango = useMemo(() => rangoDeDias(hoy, sumarDias(hoy, 1), tz), [hoy, tz]);
  const { citas, cargando, error, cambiar } = useCitas(ctx.sb, ctx.usuario.id, rango);

  const activas = citas.filter((c) => c.estado !== "cancelada");
  const porCobrar = activas
    .filter((c) => c.pago_estado === "pendiente" && c.monto != null)
    .reduce((suma, c) => suma + (c.monto ?? 0), 0);

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h3 className="text-xl font-bold text-oscuro first-letter:uppercase">
          {formatoDia(hoy, idioma, { weekday: "long", day: "numeric", month: "long" })}
        </h3>
        <p className="mt-1 text-sm text-texto/80">{plantilla(th.zona, { zona: tz })}</p>
      </div>

      {cargando ? (
        <p className="text-texto/80">{t.cargando}</p>
      ) : error ? (
        <p role="alert" className="text-texto/80">{t.errorDatos}</p>
      ) : citas.length === 0 ? (
        <div className={tarjeta}>
          <p className="text-texto/80">{th.vacio}</p>
          <button
            type="button"
            onClick={alVerAgenda}
            className="mt-3 min-h-11 text-sm font-semibold text-azul underline hover:text-oscuro"
          >
            {th.verAgenda}
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm font-medium text-oscuro">
            {plantilla(activas.length === 1 ? th.una : th.varias, { n: activas.length })}
            {porCobrar > 0 && ` · ${plantilla(th.porCobrar, { monto: formatoMonto(porCobrar, moneda, idioma) })}`}
          </p>
          <ul className="flex flex-col gap-3">
            {citas.map((c) => (
              <TarjetaCita key={c.id} c={c} ctx={ctx} alCambiar={cambiar} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
