"use client";

import { useActionState, useState } from "react";
import { estilosBoton } from "@/components/Button";
import type { ResultadoInvitacion } from "@/lib/acciones-incorporacion";
import { campoAdmin, etiquetaAdmin, tarjetaAdmin } from "@/lib/admin/comun";

const ERRORES: Record<string, string> = {
  existe: "Ya existe una cuenta con ese correo. Búscala en la lista de usuarios.",
  invalido: "Escribe el nombre y un correo válido.",
  noConfigurado: "Falta configurar la llave secreta del servidor.",
  sinPermiso: "No tienes permiso para hacer esto.",
  otro: "No se pudo crear la invitación. Inténtalo de nuevo.",
};

function Copiable({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-semibold text-oscuro">{etiqueta}</span>
      <div className="flex flex-wrap items-center gap-2">
        <input readOnly value={valor} onFocus={(e) => e.currentTarget.select()} className={campoAdmin + " min-w-0 flex-1"} />
        <button
          type="button"
          className="min-h-11 rounded-lg border border-azul px-3 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(valor);
              setCopiado(true);
            } catch {
              setCopiado(false);
            }
          }}
        >
          {copiado ? "Copiado ✓" : "Copiar"}
        </button>
      </div>
    </div>
  );
}

// Invitar a un profesional: crea la cuenta y entrega un enlace de un solo uso (vence en 7 días).
export default function InvitarProfesional({ accion }: { accion: (anterior: ResultadoInvitacion, datos: FormData) => Promise<ResultadoInvitacion> }) {
  const [estado, enviar, enviando] = useActionState(accion, { codigo: "" } as ResultadoInvitacion);
  const mensaje = estado.enlace
    ? `Hola ${estado.nombre ?? ""}, te invitamos a Senderomente como profesional. Abre este enlace para elegir tu contraseña y completar tu perfil (vence en 7 días): ${estado.enlace}`
    : "";

  return (
    <details className={tarjetaAdmin}>
      <summary className="min-h-11 cursor-pointer py-2 text-lg font-bold text-oscuro">Invitar a un profesional</summary>
      <div className="mt-3 flex flex-col gap-4">
        <p className="text-sm text-texto/80">
          La persona recibe un enlace para elegir su contraseña y completar su perfil, sus datos de formación y registro, sus datos
          bancarios y las condiciones. Tú lo revisas antes de que pueda atender pacientes.
        </p>
        <form action={enviar} className="flex flex-wrap items-end gap-3">
          <label className={etiquetaAdmin}>
            Nombre
            <input name="nombre" required minLength={2} maxLength={120} className={campoAdmin} />
          </label>
          <label className={etiquetaAdmin + " min-w-60 flex-1"}>
            Correo
            <input name="correo" type="email" required maxLength={254} className={campoAdmin} />
          </label>
          <button type="submit" disabled={enviando} className={estilosBoton("principal", "py-2 disabled:opacity-60")}>
            {enviando ? "Creando…" : "Invitar"}
          </button>
        </form>

        {estado.codigo !== "" && estado.codigo !== "ok" && (
          <p role="alert" className="text-sm font-medium text-oscuro">
            {ERRORES[estado.codigo] ?? ERRORES.otro}
            {estado.detalle ? ` (${estado.detalle})` : ""}
          </p>
        )}

        {estado.codigo === "ok" && estado.enlace && (
          <div className="flex flex-col gap-3 rounded-xl bg-fondo p-4">
            <p role="status" className="font-semibold text-oscuro">
              Cuenta creada para {estado.nombre}.{" "}
              {estado.correoEnviado
                ? "También enviamos un correo de invitación."
                : "No se pudo enviar el correo (límite del servicio de correo): comparte el enlace por WhatsApp."}
            </p>
            <Copiable etiqueta="Enlace de un solo uso (vence en 7 días)" valor={estado.enlace} />
            <Copiable etiqueta="Mensaje listo para WhatsApp" valor={mensaje} />
            <p className="text-xs text-texto/70">
              Este enlace solo se muestra ahora. Quien lo tenga puede entrar a esa cuenta hasta que la persona llegue a su panel:
              compártelo solo con ella.
            </p>
          </div>
        )}
      </div>
    </details>
  );
}
