"use client";

import { useActionState, useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n";
import type { ResultadoCuenta } from "@/lib/acciones-cuentas";
import { estilosBoton } from "@/components/Button";
import MensajeWhatsApp from "@/components/MensajeWhatsApp";
import { campo, etiqueta } from "./estilos";

type AccionNuevoPaciente = (anterior: ResultadoCuenta, datos: FormData) => Promise<ResultadoCuenta>;

// Formulario para dar de alta a un paciente: el servidor crea la cuenta y lo asigna a esta persona.
// Con contraseña provisional se muestra un mensaje para WhatsApp; con invitación sale un correo.
export default function FormularioNuevoPaciente({
  t,
  tc,
  alCrear,
  alTerminar,
}: {
  t: Dictionary["miEspacio"]["pro"]["nuevoPaciente"];
  tc: Dictionary["miEspacio"]["cuentas"];
  alCrear: AccionNuevoPaciente;
  alTerminar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(alCrear, { codigo: "" } as ResultadoCuenta);
  const [version, setVersion] = useState(0);
  const [metodo, setMetodo] = useState<"clave" | "invitacion">("clave");
  useEffect(() => {
    if (estado.codigo === "ok" || estado.codigo === "invitada") {
      alTerminar();
      setVersion((n) => n + 1); // vacía el formulario
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  const error =
    estado.codigo === "" || estado.codigo === "ok" || estado.codigo === "invitada"
      ? ""
      : t.errores[estado.codigo as keyof typeof t.errores] ?? t.errores.otro;

  return (
    <div className="flex flex-col gap-4">
      <form key={version} action={accion} className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
        <h4 className="font-bold text-oscuro">{t.titulo}</h4>
        <p className="text-sm text-texto/80">{t.texto}</p>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-oscuro">{t.metodo}</legend>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="radio" name="metodo" value="clave" checked={metodo === "clave"} onChange={() => setMetodo("clave")} className="mt-1 h-5 w-5 accent-azul" />
            <span>{t.metodoClave}</span>
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="radio" name="metodo" value="invitacion" checked={metodo === "invitacion"} onChange={() => setMetodo("invitacion")} className="mt-1 h-5 w-5 accent-azul" />
            <span>{t.metodoInvitacion}</span>
          </label>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={etiqueta}>
            {t.correo}
            <input required type="email" name="correo" autoComplete="off" className={campo} />
          </label>
          <label className={etiqueta}>
            {t.nombre}
            <input type="text" name="nombre" maxLength={120} autoComplete="off" className={campo} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={enviando} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
            {enviando ? t.enviando : metodo === "clave" ? t.botonClave : t.boton}
          </button>
          <span role="status" className="text-sm font-medium text-oscuro">
            {estado.codigo === "invitada" && t.ok}
            {error}
          </span>
        </div>
      </form>
      {estado.codigo === "ok" && estado.mensaje && <MensajeWhatsApp mensaje={estado.mensaje} t={tc} />}
    </div>
  );
}
