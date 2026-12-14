"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { estilosBoton } from "@/components/Button";
import { descartarPago, registrarPagoManual, vincularPago, type ResultadoAdminPago } from "@/lib/acciones-pagos-admin";
import { campoAdmin, dinero, etiquetaAdmin, tarjetaAdmin } from "@/lib/admin/comun";

export type SinIdentificarFila = { id: string; origen: "stripe" | "manual"; monto: number; moneda: string; correo: string | null; nota: string | null; cuando: string };
type Opcion = { id: string; nombre: string };

const boton = "min-h-11 rounded-lg border border-azul px-3 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white disabled:opacity-60";
const MENSAJES: Record<string, string> = {
  sinPermiso: "No tienes permiso.",
  invalido: "Revisa los datos.",
  noEncontrado: "Ese pago ya se había resuelto. Recarga la página.",
  otro: "No se pudo completar.",
};

function Fila({ f, pacientes }: { f: SinIdentificarFila; pacientes: Opcion[] }) {
  const router = useRouter();
  const [paciente, setPaciente] = useState("");
  const [producto, setProducto] = useState("sesion");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  async function correr(fn: () => Promise<ResultadoAdminPago>) {
    setOcupado(true);
    const r = await fn();
    setOcupado(false);
    if (r.codigo === "ok") router.refresh();
    else setAviso(MENSAJES[r.codigo] ?? MENSAJES.otro);
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl bg-fondo p-4">
      <p className="font-semibold text-oscuro">
        {dinero(f.monto, f.moneda)} · {f.origen === "stripe" ? "Enlace de Stripe" : "Anotado a mano"} · {f.cuando}
      </p>
      {(f.correo || f.nota) && <p className="break-words text-sm text-texto/80">{[f.correo, f.nota].filter(Boolean).join(" · ")}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className={etiquetaAdmin}>
          Paciente
          <select value={paciente} onChange={(e) => setPaciente(e.target.value)} className={campoAdmin}>
            <option value="">Elige…</option>
            {pacientes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className={etiquetaAdmin}>
          Corresponde a
          <select value={producto} onChange={(e) => setProducto(e.target.value)} className={campoAdmin}>
            <option value="sesion">1 sesión</option>
            <option value="plan4">Plan de 4</option>
            <option value="plan8">Plan de 8</option>
            <option value="token">1 token de escucha</option>
          </select>
        </label>
        <button
          type="button"
          disabled={ocupado || !paciente}
          onClick={() => {
            if (window.confirm("¿Vincular este pago? Se le sumará al paciente lo que elegiste y no se puede deshacer desde aquí.")) correr(() => vincularPago(f.id, paciente, producto));
          }}
          className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
        >
          Vincular
        </button>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            if (window.confirm("¿Descartar este pago? Dejará de aparecer en la lista.")) correr(() => descartarPago(f.id));
          }}
          className={boton}
        >
          Descartar
        </button>
      </div>
      {aviso && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {aviso}
        </p>
      )}
    </li>
  );
}

export default function SinIdentificar({ filas, pacientes }: { filas: SinIdentificarFila[]; pacientes: Opcion[] }) {
  const router = useRouter();
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState("COP");
  const [nota, setNota] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  return (
    <div className={tarjetaAdmin + " flex flex-col gap-4"}>
      <h3 className="text-lg font-bold text-oscuro">Pagos sin identificar</h3>
      <p className="text-sm text-texto/80">
        Aquí llegan los pagos hechos por los enlaces públicos de Stripe. También puedes anotar una transferencia que llegó sin referencia.
      </p>
      {filas.length === 0 ? (
        <p className="text-sm text-texto/80">No hay pagos sin identificar.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {filas.map((f) => (
            <Fila key={f.id} f={f} pacientes={pacientes} />
          ))}
        </ul>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setOcupado(true);
          const r = await registrarPagoManual(Number(monto.replace(",", ".")), moneda, nota);
          setOcupado(false);
          setAviso(r.codigo === "ok" ? "Anotado." : (MENSAJES[r.codigo] ?? MENSAJES.otro));
          if (r.codigo === "ok") {
            setMonto("");
            setNota("");
            router.refresh();
          }
        }}
        className="flex flex-wrap items-end gap-3 border-t border-oscuro/10 pt-4"
      >
        <label className={etiquetaAdmin}>
          Monto
          <input inputMode="decimal" required value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="100000" className={campoAdmin + " w-36"} />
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
          Nota (quién envió, fecha, banco)
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} className={campoAdmin} />
        </label>
        <button type="submit" disabled={ocupado} className={boton}>
          Anotar transferencia
        </button>
        {aviso && (
          <span role="status" className="text-sm font-medium text-oscuro">
            {aviso}
          </span>
        )}
      </form>
    </div>
  );
}
