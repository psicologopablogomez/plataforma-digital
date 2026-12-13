"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/lib/i18n";
import type { ResultadoCuenta } from "@/lib/acciones-cuentas";
import MensajeWhatsApp from "./MensajeWhatsApp";
import { estilosBoton } from "./Button";

const campo =
  "min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";

const ERRORES: Record<string, string> = {
  existe: "Ya existe una cuenta con ese correo.",
  invalido: "Revisa el correo y el rol: algún dato no es válido.",
  noConfigurado: "Falta configurar SUPABASE_SECRET_KEY en el servidor (ver .env.example).",
  limite: "Supabase limitó el envío de correos por ahora. Usa la contraseña provisional o espera un rato.",
  sinPermiso: "No tienes permiso para esta acción.",
  otro: "No se pudo crear la cuenta.",
};

// Formulario del superadministrador para agregar personas, sin entrar a Supabase.
// Por defecto crea la cuenta con una contraseña provisional (se entrega por WhatsApp);
// también puede mandar una invitación por correo.
export default function AgregarPersona({
  accion,
  roles,
  t,
}: {
  accion: (anterior: ResultadoCuenta, datos: FormData) => Promise<ResultadoCuenta>;
  roles: { id: string; etiqueta: string }[];
  t: Dictionary["miEspacio"]["cuentas"];
}) {
  const router = useRouter();
  const [estado, enviar, enviando] = useActionState(accion, { codigo: "" } as ResultadoCuenta);
  const [version, setVersion] = useState(0);
  const [metodo, setMetodo] = useState<"clave" | "invitacion">("clave");

  useEffect(() => {
    if (estado.codigo === "ok" || estado.codigo === "invitada") {
      setVersion((n) => n + 1); // vacía el formulario
      router.refresh(); // actualiza la lista de personas
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  return (
    <div className="flex flex-col gap-4">
      <form key={version} action={enviar} className="flex flex-col gap-4 rounded-2xl border border-oscuro/10 bg-white p-5 shadow-sm">
        <h3 className="font-bold text-oscuro">Agregar una persona</h3>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-oscuro">Cómo crear la cuenta</legend>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="radio" name="metodo" value="clave" checked={metodo === "clave"} onChange={() => setMetodo("clave")} className="mt-1 h-5 w-5 accent-azul" />
            <span>
              <strong>Contraseña provisional</strong>: la cuenta queda lista con el correo confirmado. Te damos un mensaje para
              enviarle por WhatsApp. Tendrá que cambiarla al entrar.
            </span>
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="radio" name="metodo" value="invitacion" checked={metodo === "invitacion"} onChange={() => setMetodo("invitacion")} className="mt-1 h-5 w-5 accent-azul" />
            <span>
              <strong>Invitación por correo</strong>: recibe un correo para elegir su contraseña (requiere el correo propio de
              Supabase configurado).
            </span>
          </label>
        </fieldset>
        <div className="flex flex-wrap items-end gap-4">
          <label className={etiqueta}>
            Correo
            <input name="correo" type="email" required autoComplete="off" className={`${campo} w-72`} />
          </label>
          <label className={etiqueta}>
            Nombre (opcional)
            <input name="nombre" type="text" maxLength={120} autoComplete="off" className={`${campo} w-64`} />
          </label>
          <label className={etiqueta}>
            Rol principal
            <select name="principal" defaultValue="paciente" className={campo}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.etiqueta}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-semibold text-oscuro">Roles adicionales</legend>
            <div className="flex flex-wrap gap-3">
              {roles.map((r) => (
                <label key={r.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="adicionales" value={r.id} className="h-5 w-5 accent-azul" />
                  {r.etiqueta}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={enviando} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
            {enviando ? "Creando…" : metodo === "clave" ? "Crear cuenta" : "Enviar invitación"}
          </button>
        </div>
        {estado.codigo !== "" && estado.codigo !== "ok" && estado.codigo !== "invitada" && (
          <p role="alert" className="text-sm font-medium text-oscuro">
            {ERRORES[estado.codigo] ?? ERRORES.otro}
            {estado.codigo === "otro" && estado.detalle ? ` (${estado.detalle})` : ""}
          </p>
        )}
        {estado.codigo === "invitada" && (
          <p role="status" className="text-sm font-medium text-oscuro">
            Invitación enviada. La persona recibirá un correo para elegir su contraseña.
          </p>
        )}
      </form>
      {estado.codigo === "ok" && estado.mensaje && <MensajeWhatsApp mensaje={estado.mensaje} t={t} />}
    </div>
  );
}
