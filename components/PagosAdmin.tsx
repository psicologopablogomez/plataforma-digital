"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ResultadoAdminPago } from "@/lib/acciones-pagos-admin";
import { formatoMonto, type Moneda } from "@/lib/pagos/precios";
import { estilosBoton } from "./Button";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-5 shadow-sm";
const boton = "min-h-11 rounded-lg border border-azul px-3 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white";
const campo =
  "w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";

export type PagoPorVerificar = {
  id: string;
  paciente: string;
  producto: string;
  sesiones: number;
  moneda: Moneda;
  monto: number;
  referencia: string;
  tieneComprobante: boolean;
};
export type ReembolsoPendiente = { id: string; paciente: string; cuando: string; origen: "stripe" | "manual" };

type Acciones = {
  confirmar: (id: string) => Promise<ResultadoAdminPago>;
  rechazar: (id: string, motivo: string) => Promise<ResultadoAdminPago>;
  ver: (id: string) => Promise<ResultadoAdminPago>;
  reembolsar: (id: string) => Promise<ResultadoAdminPago>;
  guardarBanco: (pais: string, texto: string) => Promise<ResultadoAdminPago>;
};

const MENSAJES: Record<string, string> = {
  ok: "Hecho.",
  sinPermiso: "No tienes permiso.",
  invalido: "Revisa los datos.",
  noEncontrado: "No se encontró (puede que ya haya cambiado). Recarga la página.",
  otro: "No se pudo completar.",
};

function FilaPago({ p, a }: { p: PagoPorVerificar; a: Acciones }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function correr(fn: () => Promise<ResultadoAdminPago>) {
    setOcupado(true);
    const r = await fn();
    setOcupado(false);
    setAviso(r.codigo === "ok" ? MENSAJES.ok : `${MENSAJES[r.codigo] ?? MENSAJES.otro} ${r.detalle ?? ""}`);
    if (r.codigo === "ok") router.refresh();
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl bg-fondo p-4">
      <p className="font-semibold text-oscuro">
        {p.paciente} · {p.sesiones} sesión(es) · {formatoMonto(p.monto, p.moneda, "es")}
      </p>
      <p className="text-sm text-texto/80">
        Referencia: <span className="font-mono font-semibold text-oscuro">{p.referencia}</span>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {p.tieneComprobante && (
          <button
            type="button"
            className={boton}
            onClick={async () => {
              const r = await a.ver(p.id);
              if (r.codigo === "ok" && r.url) window.open(r.url, "_blank", "noopener,noreferrer");
              else setAviso(MENSAJES[r.codigo] ?? MENSAJES.otro);
            }}
          >
            Ver comprobante
          </button>
        )}
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            if (window.confirm("¿Confirmas que el dinero ya llegó a la cuenta? Se sumarán las sesiones al paciente.")) correr(() => a.confirmar(p.id));
          }}
          className={estilosBoton("principal", "py-2 disabled:opacity-60")}
        >
          Confirmar pago
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-60 flex-1 flex-col gap-1 text-sm font-semibold text-oscuro">
          Motivo del rechazo (se le muestra al paciente)
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} className={campo} />
        </label>
        <button type="button" disabled={ocupado} onClick={() => correr(() => a.rechazar(p.id, motivo))} className={boton}>
          Rechazar
        </button>
      </div>
      {aviso && (
        <p role="status" className="text-sm font-medium text-oscuro">
          {aviso}
        </p>
      )}
    </li>
  );
}

function FilaReembolso({ r, a }: { r: ReembolsoPendiente; a: Acciones }) {
  const router = useRouter();
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <li className="flex flex-col gap-2 rounded-xl bg-fondo p-4">
      <p className="font-semibold text-oscuro">
        {r.paciente} · cita del {r.cuando}
      </p>
      <p className="text-sm text-texto/80">
        {r.origen === "stripe"
          ? "Se devuelve automáticamente a la tarjeta por Stripe (una sesión)."
          : "Se pagó por transferencia: devuélvelo tú desde el banco y luego pulsa el botón para marcarlo."}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={ocupado}
          onClick={async () => {
            if (!window.confirm(r.origen === "stripe" ? "¿Reembolsar esta sesión por Stripe?" : "¿Ya hiciste la devolución desde el banco?")) return;
            setOcupado(true);
            const res = await a.reembolsar(r.id);
            setOcupado(false);
            setAviso(res.codigo === "ok" ? MENSAJES.ok : `${MENSAJES[res.codigo] ?? MENSAJES.otro} ${res.detalle ?? ""}`);
            if (res.codigo === "ok") router.refresh();
          }}
          className={estilosBoton("principal", "py-2 disabled:opacity-60")}
        >
          {r.origen === "stripe" ? "Reembolsar por Stripe" : "Marcar como devuelto"}
        </button>
        {aviso && (
          <span role="status" className="text-sm font-medium text-oscuro">
            {aviso}
          </span>
        )}
      </div>
    </li>
  );
}

function FormBanco({ pais, titulo, inicial, a }: { pais: "CO" | "AU"; titulo: string; inicial: string; a: Acciones }) {
  const router = useRouter();
  const [texto, setTexto] = useState(inicial);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        const r = await a.guardarBanco(pais, texto);
        setOcupado(false);
        setAviso(r.codigo === "ok" ? "Guardado." : (MENSAJES[r.codigo] ?? MENSAJES.otro));
        if (r.codigo === "ok") router.refresh();
      }}
      className="flex flex-col gap-2"
    >
      <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
        {titulo}
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} maxLength={1500} className={campo} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:opacity-60")}>
          Guardar
        </button>
        {aviso && (
          <span role="status" className="text-sm font-medium text-oscuro">
            {aviso}
          </span>
        )}
      </div>
    </form>
  );
}

// Superadministrador: verificar transferencias, devolver dinero de citas canceladas y escribir los datos bancarios.
export default function PagosAdmin({
  porVerificar,
  reembolsos,
  bancos,
  acciones,
}: {
  porVerificar: PagoPorVerificar[];
  reembolsos: ReembolsoPendiente[];
  bancos: { CO: string; AU: string };
  acciones: Acciones;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">Transferencias por verificar</h3>
        {porVerificar.length === 0 ? (
          <p className="mt-2 text-sm text-texto/80">No hay transferencias esperando.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {porVerificar.map((p) => (
              <FilaPago key={p.id} p={p} a={acciones} />
            ))}
          </ul>
        )}
      </div>
      <div className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">Reembolsos pendientes</h3>
        {reembolsos.length === 0 ? (
          <p className="mt-2 text-sm text-texto/80">No hay reembolsos pendientes.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {reembolsos.map((r) => (
              <FilaReembolso key={r.id} r={r} a={acciones} />
            ))}
          </ul>
        )}
      </div>
      <div className={tarjeta + " flex flex-col gap-4"}>
        <h3 className="text-lg font-bold text-oscuro">Datos bancarios para transferencias</h3>
        <p className="text-sm text-texto/80">
          Este texto se le muestra al paciente cuando elige pagar por transferencia. Escribe banco, tipo y número de cuenta, titular y documento (Colombia) o titular, BSB y número de cuenta (Australia). La cuenta de Australia se usa también para dólares americanos: incluye el código SWIFT/BIC para transferencias internacionales.
        </p>
        <FormBanco pais="CO" titulo="Colombia (pesos colombianos)" inicial={bancos.CO} a={acciones} />
        <FormBanco pais="AU" titulo="Australia (dólares australianos y americanos)" inicial={bancos.AU} a={acciones} />
      </div>
    </div>
  );
}
