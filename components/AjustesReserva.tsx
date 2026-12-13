"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ResultadoAjuste } from "@/lib/acciones-saldo";
import { estilosBoton } from "./Button";

const campo =
  "min-h-11 w-32 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";

const mensaje = (r: ResultadoAjuste) =>
  r.codigo === "ok"
    ? "Guardado."
    : r.codigo === "sinPermiso"
      ? "No tienes permiso para esta acción."
      : r.codigo === "invalido"
        ? "Revisa los datos."
        : "No pudimos guardarlo. Inténtalo de nuevo.";

// Superadministrador: regalar sesiones a un paciente (cortesía).
export function OtorgarSesiones({
  paciente,
  alOtorgar,
}: {
  paciente: string;
  alOtorgar: (paciente: string, cantidad: number, meses: number) => Promise<ResultadoAjuste>;
}) {
  const router = useRouter();
  const [cantidad, setCantidad] = useState("1");
  const [meses, setMeses] = useState("0");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        const r = await alOtorgar(paciente, Number(cantidad), Number(meses));
        setOcupado(false);
        setAviso(mensaje(r));
        if (r.codigo === "ok") router.refresh();
      }}
      className="flex flex-wrap items-end gap-3 rounded-xl bg-fondo p-3"
    >
      <label className={etiqueta}>
        Sesiones de cortesía
        <input type="number" min={1} max={20} value={cantidad} onChange={(e) => setCantidad(e.target.value)} className={campo} />
      </label>
      <label className={etiqueta}>
        Vigencia en meses (0 = sin vencimiento)
        <input type="number" min={0} max={24} value={meses} onChange={(e) => setMeses(e.target.value)} className={campo} />
      </label>
      <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:opacity-60")}>
        Dar sesiones
      </button>
      {aviso && (
        <span role="status" className="text-sm font-medium text-oscuro">
          {aviso}
        </span>
      )}
    </form>
  );
}

// Superadministrador: número del tipo de cita de Cal.com con el que reserva un profesional.
export function TipoCitaCal({
  profesional,
  actual,
  alGuardar,
}: {
  profesional: string;
  actual: number | null;
  alGuardar: (profesional: string, id: number) => Promise<ResultadoAjuste>;
}) {
  const router = useRouter();
  const [valor, setValor] = useState(actual ? String(actual) : "");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        const r = await alGuardar(profesional, valor.trim() === "" ? 0 : Number(valor));
        setOcupado(false);
        setAviso(mensaje(r));
        if (r.codigo === "ok") router.refresh();
      }}
      className="flex flex-wrap items-end gap-3 rounded-xl bg-fondo p-3"
    >
      <label className={etiqueta}>
        Tipo de cita en Cal.com (número, vacío = ninguno)
        <input type="number" min={0} value={valor} onChange={(e) => setValor(e.target.value)} className={campo} />
      </label>
      <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:opacity-60")}>
        Guardar
      </button>
      {aviso && (
        <span role="status" className="text-sm font-medium text-oscuro">
          {aviso}
        </span>
      )}
    </form>
  );
}
