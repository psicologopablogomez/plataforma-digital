"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { estilosBoton } from "@/components/Button";
import { anularPagoMensual, registrarPagoMensual } from "@/lib/acciones-ajustes";

export default function MarcarPagado({
  profesional,
  mes,
  total,
  detalle,
  pagado,
  terminado,
}: {
  profesional: string;
  mes: string;
  total: string;
  detalle: string;
  pagado: { id: string; fecha: string; total: string } | null;
  terminado: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  async function correr(fn: () => Promise<string>) {
    setOcupado(true);
    const r = await fn();
    setOcupado(false);
    setAviso(r === "ok" ? "" : "No se pudo completar. Recarga la página.");
    router.refresh();
  }

  if (pagado) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-oscuro">
          ✓ Pagado el {pagado.fecha}: {pagado.total}
        </p>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            if (window.confirm("¿Anular el registro de este pago?")) correr(() => anularPagoMensual(pagado.id));
          }}
          className="min-h-11 text-sm font-semibold text-azul hover:underline"
        >
          Anular registro
        </button>
      </div>
    );
  }
  if (!terminado) return <p className="text-sm text-texto/80">Se podrá marcar como pagado cuando termine el mes.</p>;
  if (total === "—") return <p className="text-sm text-texto/80">Nada por pagar este mes.</p>;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={ocupado}
        onClick={() => {
          if (window.confirm(`¿Ya hiciste la transferencia de ${total}? Quedará registrado como pagado.`)) {
            correr(() => registrarPagoMensual(profesional, mes, total, detalle));
          }
        }}
        className={estilosBoton("principal", "py-2 disabled:opacity-60")}
      >
        Marcar como pagado
      </button>
      {aviso && (
        <span role="alert" className="text-sm font-medium text-oscuro">
          {aviso}
        </span>
      )}
    </div>
  );
}
