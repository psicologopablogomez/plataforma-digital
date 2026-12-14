"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { agregarAdicional, quitarAdicional } from "@/lib/acciones-ajustes";
import { campoAdmin, dinero, etiquetaAdmin } from "@/lib/admin/comun";

export type Adicional = { id: string; monto: number; moneda: string; motivo: string };

const boton = "min-h-11 rounded-lg border border-azul px-3 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white disabled:opacity-60";

export default function Adicionales({ profesional, mes, lista }: { profesional: string; mes: string; lista: Adicional[] }) {
  const router = useRouter();
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState("COP");
  const [motivo, setMotivo] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-oscuro">Adicionales</p>
      {lista.length > 0 && (
        <ul className="flex flex-col gap-1">
          {lista.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="break-words">
                <span className="font-semibold text-oscuro">{dinero(a.monto, a.moneda)}</span> · {a.motivo}
              </span>
              <button
                type="button"
                className="min-h-11 text-sm font-semibold text-azul hover:underline"
                onClick={async () => {
                  if (!window.confirm("¿Quitar este adicional?")) return;
                  await quitarAdicional(a.id);
                  router.refresh();
                }}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setOcupado(true);
          const r = await agregarAdicional(profesional, mes, Number(monto.replace(",", ".")), moneda, motivo);
          setOcupado(false);
          if (r === "ok") {
            setMonto("");
            setMotivo("");
            setAviso("");
            router.refresh();
          } else setAviso(r === "invalido" ? "Escribe un monto y el motivo (mínimo 3 letras)." : "No se pudo guardar.");
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className={etiquetaAdmin}>
          Monto
          <input inputMode="decimal" required value={monto} onChange={(e) => setMonto(e.target.value)} className={campoAdmin + " w-32"} />
        </label>
        <label className={etiquetaAdmin}>
          Moneda
          <select value={moneda} onChange={(e) => setMoneda(e.target.value)} className={campoAdmin}>
            <option>COP</option>
            <option>AUD</option>
            <option>USD</option>
          </select>
        </label>
        <label className={etiquetaAdmin + " min-w-52 flex-1"}>
          Motivo del pago
          <input required value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} className={campoAdmin} />
        </label>
        <button type="submit" disabled={ocupado} className={boton}>
          Agregar
        </button>
      </form>
      {aviso && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {aviso}
        </p>
      )}
    </div>
  );
}
