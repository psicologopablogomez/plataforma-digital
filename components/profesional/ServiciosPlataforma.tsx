"use client";

import { useCallback, useEffect, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { usarTasas } from "@/components/usarTasas";
import { cotizar, esMoneda, formatoMonto, MONEDAS, type Moneda, type Producto } from "@/lib/pagos/precios";
import type { ContextoPanel } from "@/lib/profesional/tipos";
import { botonChico, campo, etiqueta, plantilla, tarjeta } from "./estilos";

type Propuesta = { id: string; nombre: string; duracion: number; precio: number; moneda: string; estado: "pendiente" | "aprobado" | "cancelado"; ajustado: boolean };

const FILAS: { id: Producto; clave: "sesion" | "plan4" | "plan8" | "token" }[] = [
  { id: "sesion", clave: "sesion" },
  { id: "plan4", clave: "plan4" },
  { id: "plan8", clave: "plan8" },
  { id: "token", clave: "token" },
];

// Resumen breve de lo que ofrece Senderomente, con su costo en la moneda que se elija, y la opción
// de proponer un servicio adicional (queda pendiente hasta que el administrador lo acepte).
export default function ServiciosPlataforma({ ctx }: { ctx: ContextoPanel }) {
  const { sb, usuario, idioma, t } = ctx;
  const ts = t.incorporacion.serviciosPlataforma;
  const { tasas, fecha, automatica } = usarTasas();
  const [moneda, setMoneda] = useState<Moneda>("COP");
  const [propuestas, setPropuestas] = useState<Propuesta[]>([]);
  const [form, setForm] = useState({ nombre: "", duracion: "50", precio: "" });
  const [monedaServicio, setMonedaServicio] = useState<Moneda>("COP");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  const cargar = useCallback(async () => {
    const { data } = await sb
      .from("servicios_propuestos")
      .select("id, nombre, duracion, precio, moneda, estado, ajustado")
      .eq("profesional_id", usuario.id)
      .order("creado_en", { ascending: false });
    setPropuestas(((data ?? []) as Propuesta[]).map((p) => ({ ...p, precio: Number(p.precio) })));
  }, [sb, usuario.id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function proponer(e: React.FormEvent) {
    e.preventDefault();
    const nombre = form.nombre.trim();
    const duracion = Number(form.duracion);
    const precio = Number(form.precio.replace(",", "."));
    if (nombre.length < 2 || !Number.isInteger(duracion) || duracion < 5 || duracion > 480 || !Number.isFinite(precio) || precio < 0) {
      setAviso(ts.errorDatos);
      return;
    }
    setOcupado(true);
    const { error } = await sb
      .from("servicios_propuestos")
      .insert({ profesional_id: usuario.id, nombre: nombre.slice(0, 80), duracion, precio, moneda: monedaServicio });
    setOcupado(false);
    if (error) {
      setAviso(ts.error);
      return;
    }
    setForm({ nombre: "", duracion: "50", precio: "" });
    setAviso(ts.enviada);
    await cargar();
  }

  async function retirar(id: string) {
    const { error } = await sb.from("servicios_propuestos").delete().eq("id", id).eq("estado", "pendiente");
    setAviso(error ? ts.error : ts.retirada);
    if (!error) await cargar();
  }

  return (
    <section className={tarjeta + " flex flex-col gap-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-oscuro">{ts.titulo}</h3>
        <label className="flex items-center gap-2 text-sm font-semibold text-oscuro">
          {ts.moneda}
          <select value={moneda} onChange={(e) => setMoneda(e.target.value as Moneda)} className={campo + " w-auto"}>
            {MONEDAS.map((m) => (
              <option key={m} value={m}>
                {ts.nombresMoneda[m]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-sm text-texto/80">{ts.intro}</p>
      <ul className="flex flex-col divide-y divide-oscuro/10 rounded-xl bg-fondo">
        {FILAS.map(({ id, clave }) => {
          const precio = cotizar(id, moneda, tasas).total;
          return (
            <li key={id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
              <span>
                <span className="font-semibold text-oscuro">{ts.servicios[clave].nombre}</span>
                <span className="block text-sm text-texto/80">{ts.servicios[clave].texto}</span>
              </span>
              <span className="font-bold text-oscuro">{formatoMonto(precio, moneda, idioma)}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-texto/70">
        {automatica
          ? plantilla(ts.notaAutomatica, { fecha: fecha ? new Date(fecha).toLocaleDateString(idioma === "es" ? "es" : "en") : "" })
          : ts.notaRespaldo}
      </p>

      <div className="flex flex-col gap-3 border-t border-oscuro/10 pt-4">
        <h4 className="font-bold text-oscuro">{ts.otroTitulo}</h4>
        <p className="text-sm text-texto/80">{ts.otroTexto}</p>
        <form onSubmit={proponer} className="grid gap-3 sm:grid-cols-[2fr_6rem_8rem_8rem_auto] sm:items-end">
          <label className={etiqueta}>
            {ts.nombre}
            <input value={form.nombre} maxLength={80} onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))} className={campo} />
          </label>
          <label className={etiqueta}>
            {ts.duracion}
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              value={form.duracion}
              onChange={(e) => setForm((f) => ({ ...f, duracion: e.target.value }))}
              className={campo}
            />
          </label>
          <label className={etiqueta}>
            {plantilla(ts.precio, { moneda: monedaServicio })}
            <input inputMode="decimal" value={form.precio} onChange={(e) => setForm((f) => ({ ...f, precio: e.target.value }))} className={campo} />
          </label>
          <label className={etiqueta}>
            {ts.monedaServicio}
            <select value={monedaServicio} onChange={(e) => setMonedaServicio(e.target.value as Moneda)} className={campo}>
              {MONEDAS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:opacity-60")}>
            {ocupado ? ts.enviando : ts.proponer}
          </button>
        </form>
        {aviso && (
          <p role="status" className="text-sm font-medium text-oscuro">
            {aviso}
          </p>
        )}
        {propuestas.length > 0 && (
          <ul className="flex flex-col gap-2">
            {propuestas.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fondo p-3 text-sm">
                <span>
                  <span className="font-semibold text-oscuro">{p.nombre}</span> · {p.duracion} min ·{" "}
                  {esMoneda(p.moneda) ? formatoMonto(p.precio, p.moneda, idioma) : `${p.precio} ${p.moneda}`}
                  <span
                    className={`mt-1 block font-medium ${p.estado === "pendiente" ? "text-oscuro" : p.estado === "aprobado" ? "text-green-800" : "text-texto/70"}`}
                  >
                    {ts.estados[p.estado]}
                    {p.estado === "aprobado" && p.ajustado ? ` · ${ts.ajustado}` : ""}
                  </span>
                </span>
                {p.estado === "pendiente" && (
                  <button type="button" onClick={() => retirar(p.id)} className={botonChico}>
                    {ts.retirar}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
