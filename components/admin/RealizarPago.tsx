"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { estilosBoton } from "@/components/Button";
import { guardarCuentaOrigen, quitarCuentaOrigen } from "@/lib/acciones-ajustes";
import { campoAdmin, etiquetaAdmin, tarjetaAdmin } from "@/lib/admin/comun";

export type CuentaOrigen = { id: string; nombre: string; banco_url: string; moneda: string; nota: string };

const boton = "min-h-11 rounded-lg border border-azul px-3 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white disabled:opacity-60";

const dominio = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

// Datos para copiar en la página del banco, un botón por dato.
export function Copiar({ datos }: { datos: { etiqueta: string; valor: string }[] }) {
  const [copiado, setCopiado] = useState("");
  return (
    <dl className="flex flex-col gap-1">
      {datos
        .filter((d) => d.valor)
        .map((d) => (
          <div key={d.etiqueta} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <dt className="text-texto/80">{d.etiqueta}</dt>
            <dd className="flex items-center gap-2">
              <span className="break-all font-semibold text-oscuro">{d.valor}</span>
              <button
                type="button"
                className="min-h-11 text-sm font-semibold text-azul hover:underline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(d.valor);
                    setCopiado(d.etiqueta);
                  } catch {
                    setCopiado("");
                  }
                }}
              >
                {copiado === d.etiqueta ? "Copiado ✓" : "Copiar"}
              </button>
            </dd>
          </div>
        ))}
    </dl>
  );
}

// Elegir desde qué cuenta se paga y abrir la página de ese banco en otra pestaña.
export function IrAlBanco({ cuentas }: { cuentas: CuentaOrigen[] }) {
  const [id, setId] = useState(cuentas[0]?.id ?? "");
  const cuenta = cuentas.find((c) => c.id === id) ?? cuentas[0];
  if (!cuenta) return <p className="text-sm text-texto/80">Primero guarda abajo una cuenta desde la que pagas.</p>;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className={etiquetaAdmin}>
        Pagar desde
        <select value={cuenta.id} onChange={(e) => setId(e.target.value)} className={campoAdmin}>
          {cuentas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre} ({c.moneda})
            </option>
          ))}
        </select>
      </label>
      <a href={cuenta.banco_url} target="_blank" rel="noopener noreferrer" className={estilosBoton("principal", "py-2")}>
        Ir al banco: {dominio(cuenta.banco_url)}
      </a>
    </div>
  );
}

function FormCuenta({ cuenta, alTerminar }: { cuenta: CuentaOrigen | null; alTerminar?: () => void }) {
  const router = useRouter();
  const [nombre, setNombre] = useState(cuenta?.nombre ?? "");
  const [url, setUrl] = useState(cuenta?.banco_url ?? "");
  const [moneda, setMoneda] = useState(cuenta?.moneda ?? "COP");
  const [nota, setNota] = useState(cuenta?.nota ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        const r = await guardarCuentaOrigen(cuenta?.id ?? null, nombre, url, moneda, nota);
        setOcupado(false);
        if (r !== "ok") return setAviso(r === "invalido" ? "Escribe un nombre y la dirección del banco empezando por https://" : "No se pudo guardar.");
        setAviso("");
        if (!cuenta) {
          setNombre("");
          setUrl("");
          setNota("");
        }
        alTerminar?.();
        router.refresh();
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <label className={etiquetaAdmin}>
        Nombre de la cuenta
        <input required value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} className={campoAdmin} />
      </label>
      <label className={etiquetaAdmin + " min-w-60 flex-1"}>
        Dirección de la página del banco
        <input required type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={300} className={campoAdmin} />
      </label>
      <label className={etiquetaAdmin}>
        Moneda
        <select value={moneda} onChange={(e) => setMoneda(e.target.value)} className={campoAdmin}>
          <option>COP</option>
          <option>AUD</option>
          <option>USD</option>
        </select>
      </label>
      <label className={etiquetaAdmin}>
        Nota (opcional)
        <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} className={campoAdmin} />
      </label>
      <button type="submit" disabled={ocupado} className={boton}>
        {cuenta ? "Guardar cambios" : "Agregar cuenta"}
      </button>
      {aviso && (
        <span role="alert" className="text-sm font-medium text-oscuro">
          {aviso}
        </span>
      )}
    </form>
  );
}

export function CuentasOrigen({ cuentas }: { cuentas: CuentaOrigen[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<string | null>(null);
  return (
    <div className={tarjetaAdmin + " flex flex-col gap-4"}>
      <h3 className="text-lg font-bold text-oscuro">Cuentas desde las que pagas</h3>
      <p className="text-sm text-texto/80">
        Guarda el nombre y la dirección de la página de cada banco. No escribas usuarios, claves ni códigos: la plataforma no los necesita.
      </p>
      {cuentas.length > 0 && (
        <ul className="flex flex-col gap-3">
          {cuentas.map((c) => (
            <li key={c.id} className="flex flex-col gap-3 rounded-xl bg-fondo p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="break-all text-sm">
                  <span className="font-semibold text-oscuro">{c.nombre}</span> · {c.moneda} · {c.banco_url}
                  {c.nota ? ` · ${c.nota}` : ""}
                </p>
                <span className="flex gap-2">
                  <button type="button" className={boton} onClick={() => setEditando(editando === c.id ? null : c.id)}>
                    {editando === c.id ? "Cancelar" : "Editar"}
                  </button>
                  <button
                    type="button"
                    className={boton}
                    onClick={async () => {
                      if (!window.confirm(`¿Quitar la cuenta "${c.nombre}"?`)) return;
                      await quitarCuentaOrigen(c.id);
                      router.refresh();
                    }}
                  >
                    Quitar
                  </button>
                </span>
              </div>
              {editando === c.id && <FormCuenta cuenta={c} alTerminar={() => setEditando(null)} />}
            </li>
          ))}
        </ul>
      )}
      <FormCuenta cuenta={null} />
    </div>
  );
}
