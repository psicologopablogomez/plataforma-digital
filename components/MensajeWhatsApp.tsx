"use client";

import { useRef, useState } from "react";
import type { Dictionary } from "@/lib/i18n";
import { estilosBoton } from "./Button";

// Muestra el mensaje con los datos de ingreso, listo para copiar y pegar en WhatsApp.
// La contraseña provisional solo existe en esta pantalla: no se guarda en ningún lado.
export default function MensajeWhatsApp({ mensaje, t }: { mensaje: string; t: Dictionary["miEspacio"]["cuentas"] }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensaje);
    } catch {
      area.current?.select();
      document.execCommand("copy");
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 3000);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-turquesa/50 bg-turquesa/10 p-4">
      <h4 className="font-bold text-oscuro">{t.mensajeTitulo}</h4>
      <textarea
        ref={area}
        readOnly
        rows={6}
        value={mensaje}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded-lg border border-oscuro/20 bg-white p-3 text-base text-texto"
      />
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={copiar} className={estilosBoton("principal", "py-2")}>
          {t.copiar}
        </button>
        <span role="status" className="text-sm font-semibold text-oscuro">
          {copiado && t.copiado}
        </span>
      </div>
      <p className="text-sm text-texto/80">{t.avisoUnaVez}</p>
    </div>
  );
}
