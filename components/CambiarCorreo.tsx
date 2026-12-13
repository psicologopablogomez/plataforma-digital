"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/lib/i18n";
import type { ResultadoCuenta } from "@/lib/acciones-cuentas";
import { estilosBoton } from "./Button";

const botonChico =
  "min-h-11 rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white disabled:cursor-not-allowed disabled:opacity-60";
const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";

// Cambiar el correo de una cuenta (solo superadministrador; lo decide el servidor, no esta pantalla).
export default function CambiarCorreo({
  usuario,
  correoActual,
  t,
  tErrores,
  alCambiar,
}: {
  usuario: string;
  correoActual: string;
  t: Dictionary["miEspacio"]["cuentas"]["correo"];
  tErrores: Dictionary["miEspacio"]["cuentas"]["errores"];
  alCambiar: (usuario: string, correo: string) => Promise<ResultadoCuenta>;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [correo, setCorreo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setAviso("");
    const r = await alCambiar(usuario, correo);
    setOcupado(false);
    if (r.codigo === "ok") {
      setAviso(t.ok);
      setAbierto(false);
      setCorreo("");
      router.refresh();
    } else {
      setAviso(
        r.codigo === "existe"
          ? t.existe
          : r.codigo === "invalido"
            ? t.invalido
            : r.codigo === "sinPermiso"
              ? tErrores.sinPermiso
              : r.codigo === "noConfigurado"
                ? tErrores.noConfigurado
                : tErrores.otro,
      );
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {!abierto && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setAbierto(true)} className={botonChico}>
            {t.boton}
          </button>
          {aviso && (
            <span role="status" className="text-sm font-medium text-oscuro">
              {aviso}
            </span>
          )}
        </div>
      )}
      {abierto && (
        <form onSubmit={guardar} className="flex flex-col gap-3 rounded-xl bg-fondo p-4">
          <p className="text-sm text-texto/80">
            {t.actual}: <span className="font-semibold text-oscuro">{correoActual}</span>
          </p>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            {t.nuevo}
            <input
              required
              type="email"
              autoComplete="off"
              maxLength={200}
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              className={campo}
            />
          </label>
          <p className="text-sm text-texto/80">{t.aviso}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={ocupado}
              className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
            >
              {ocupado ? t.guardando : t.guardar}
            </button>
            <button type="button" onClick={() => setAbierto(false)} className={botonChico}>
              {t.cancelar}
            </button>
            {aviso && (
              <span role="alert" className="text-sm font-medium text-oscuro">
                {aviso}
              </span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
