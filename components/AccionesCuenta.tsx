"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/lib/i18n";
import type { ResultadoCuenta } from "@/lib/acciones-cuentas";
import MensajeWhatsApp from "./MensajeWhatsApp";
import { estilosBoton } from "./Button";

const botonChico =
  "min-h-11 rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white disabled:cursor-not-allowed disabled:opacity-60";

// Botones de una cuenta: restablecer la contraseña (genera otra provisional) y activar/desactivar.
// Cada uno pide confirmación. Quién puede usarlos lo decide el servidor, no esta pantalla.
export default function AccionesCuenta({
  usuario,
  activo,
  t,
  alRestablecer,
  alCambiarActivo,
  alTerminar,
}: {
  usuario: string;
  activo: boolean;
  t: Dictionary["miEspacio"]["cuentas"];
  alRestablecer: (usuario: string) => Promise<ResultadoCuenta>;
  alCambiarActivo: (usuario: string, activo: boolean) => Promise<ResultadoCuenta>;
  alTerminar?: () => void;
}) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState<null | "clave" | "activo">(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [aviso, setAviso] = useState("");

  const textoError = (r: ResultadoCuenta) =>
    r.codigo === "sinPermiso" ? t.errores.sinPermiso : r.codigo === "noConfigurado" ? t.errores.noConfigurado : t.errores.otro;

  async function restablecer() {
    setOcupado(true);
    setAviso("");
    const r = await alRestablecer(usuario);
    setOcupado(false);
    setConfirmando(null);
    if (r.codigo === "ok" && r.mensaje) setMensaje(r.mensaje);
    else setAviso(textoError(r));
  }

  async function cambiarActivo() {
    setOcupado(true);
    setAviso("");
    setMensaje("");
    const r = await alCambiarActivo(usuario, !activo);
    setOcupado(false);
    setConfirmando(null);
    if (r.codigo === "ok") {
      setAviso(activo ? t.desactivada : t.activada);
      alTerminar?.();
      router.refresh();
    } else setAviso(textoError(r));
  }

  return (
    <div className="flex flex-col gap-3">
      {!confirmando && (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => { setMensaje(""); setConfirmando("clave"); }} className={botonChico}>
            {t.restablecer}
          </button>
          <button type="button" onClick={() => { setMensaje(""); setConfirmando("activo"); }} className={botonChico}>
            {activo ? t.desactivar : t.activar}
          </button>
        </div>
      )}
      {confirmando && (
        <div role="alertdialog" className="flex flex-col gap-3 rounded-xl bg-naranja/15 p-3">
          <p className="text-sm font-medium text-oscuro">
            {confirmando === "clave" ? t.confirmarRestablecer : activo ? t.confirmarDesactivar : t.confirmarActivar}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={ocupado}
              onClick={confirmando === "clave" ? restablecer : cambiarActivo}
              className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
            >
              {confirmando === "clave" ? t.siRestablecer : activo ? t.siDesactivar : t.siActivar}
            </button>
            <button type="button" onClick={() => setConfirmando(null)} className={botonChico}>
              {t.cancelar}
            </button>
          </div>
        </div>
      )}
      {aviso && (
        <p role="status" className="text-sm font-medium text-oscuro">
          {aviso}
        </p>
      )}
      {mensaje && <MensajeWhatsApp mensaje={mensaje} t={t} />}
    </div>
  );
}
