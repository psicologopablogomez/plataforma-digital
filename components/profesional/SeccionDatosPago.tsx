"use client";

import { useCallback, useEffect, useState } from "react";
import { estilosBoton } from "@/components/Button";
import type { ContextoPanel } from "@/lib/profesional/tipos";
import { formatoDia } from "@/lib/profesional/zona";
import { campo, etiqueta, plantilla, tarjeta } from "./estilos";

type Datos = { pais: string; titular: string; banco: string; tipo_cuenta: string; numero: string; codigo: string; documento: string };
type Pago = { id: string; periodo: string; total: string; pagado_en: string };
const VACIO: Datos = { pais: "CO", titular: "", banco: "", tipo_cuenta: "", numero: "", codigo: "", documento: "" };

// Datos bancarios del profesional para el pago mensual, y los pagos que ya recibió.
// Las reglas RLS solo dejan leerlos al propio profesional y al superadministrador.
export default function SeccionDatosPago({ ctx, alGuardar }: { ctx: ContextoPanel; alGuardar?: () => void }) {
  const { sb, usuario, idioma, t } = ctx;
  const td = t.datosPago;
  const [datos, setDatos] = useState<Datos | null>(null);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [fallo, setFallo] = useState(false);

  const cargar = useCallback(async () => {
    const [d, p] = await Promise.all([
      sb.from("datos_pago_profesional").select("pais, titular, banco, tipo_cuenta, numero, codigo, documento").eq("profesional_id", usuario.id).maybeSingle(),
      sb.from("liquidaciones").select("id, periodo, total, pagado_en").eq("profesional_id", usuario.id).order("periodo", { ascending: false }).limit(24),
    ]);
    setFallo(Boolean(d.error || p.error));
    setDatos((d.data as Datos | null) ?? VACIO);
    setPagos((p.data as Pago[] | null) ?? []);
  }, [sb, usuario.id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!datos) return <p className="text-texto/80">{t.cargando}</p>;
  const poner = (k: keyof Datos, v: string) => setDatos((d) => ({ ...(d as Datos), [k]: v }));

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const d = datos as Datos;
    if (d.titular.trim().length < 3 || d.banco.trim().length < 2 || d.numero.trim().length < 4) return setAviso(td.faltan);
    setOcupado(true);
    const { error } = await sb.from("datos_pago_profesional").upsert({
      profesional_id: usuario.id,
      pais: d.pais,
      titular: d.titular.trim(),
      banco: d.banco.trim(),
      tipo_cuenta: d.tipo_cuenta.trim(),
      numero: d.numero.trim(),
      codigo: d.codigo.trim(),
      documento: d.documento.trim(),
    });
    setOcupado(false);
    setAviso(error ? td.error : td.guardado);
    if (!error) alGuardar?.();
  }

  const campos: { k: Exclude<keyof Datos, "pais">; max: number }[] = [
    { k: "titular", max: 120 },
    { k: "banco", max: 120 },
    { k: "tipo_cuenta", max: 40 },
    { k: "numero", max: 40 },
    { k: "codigo", max: 20 },
    { k: "documento", max: 30 },
  ];

  return (
    <div className="flex flex-col gap-4">
      <section className={tarjeta + " flex flex-col gap-3"}>
        <h3 className="text-lg font-bold text-oscuro">{td.titulo}</h3>
        <p className="text-sm text-texto/80">{td.intro}</p>
        {fallo && (
          <p role="alert" className="text-sm font-medium text-oscuro">
            {td.error}
          </p>
        )}
        <form onSubmit={guardar} className="grid gap-3 sm:grid-cols-2">
          <label className={etiqueta}>
            {td.pais}
            <select value={datos.pais} onChange={(e) => poner("pais", e.target.value)} className={campo}>
              <option value="CO">{td.paises.CO}</option>
              <option value="AU">{td.paises.AU}</option>
              <option value="OTRO">{td.paises.OTRO}</option>
            </select>
          </label>
          {campos.map(({ k, max }) => (
            <label key={k} className={etiqueta}>
              {td.campos[k]}
              <input value={datos[k]} onChange={(e) => poner(k, e.target.value)} maxLength={max} autoComplete="off" className={campo} />
            </label>
          ))}
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
              {td.guardar}
            </button>
            {aviso && (
              <span role="status" className="text-sm font-medium text-oscuro">
                {aviso}
              </span>
            )}
          </div>
        </form>
      </section>

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{td.recibidos}</h3>
        {pagos.length === 0 ? (
          <p className="mt-3 text-texto/80">{td.sinPagos}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {pagos.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 border-b border-oscuro/10 pb-2 text-sm last:border-b-0">
                <span className="text-oscuro">
                  {formatoDia(p.periodo, idioma, { month: "long", year: "numeric" })} ·{" "}
                  {plantilla(td.pagadoEl, { fecha: formatoDia(p.pagado_en.slice(0, 10), idioma, { day: "numeric", month: "short" }) })}
                </span>
                <span className="font-semibold text-oscuro">{p.total}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
