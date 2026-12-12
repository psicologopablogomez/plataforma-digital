"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary, Locale } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { estilosBoton } from "./Button";

const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";

// Pantalla para elegir la contraseña, a la que llega quien recibió una invitación por correo.
export default function FormularioClave({ lang, t }: { lang: Locale; t: Dictionary["miEspacio"] }) {
  const c = t.clave;
  const router = useRouter();
  const [clave, setClave] = useState("");
  const [repetida, setRepetida] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (clave.length < 8) return setError(c.errores.corta);
    if (clave !== repetida) return setError(c.errores.distinta);
    const sb = supabase();
    if (!sb) return setError(c.errores.otro);
    setGuardando(true);
    setError("");
    const { error: fallo } = await sb.auth.updateUser({ password: clave });
    setGuardando(false);
    if (fallo) {
      const codigo = (fallo as { code?: string }).code ?? "";
      return setError(
        codigo === "weak_password" ? c.errores.corta : codigo === "same_password" ? c.errores.igual : c.errores.otro,
      );
    }
    router.replace(`/${lang}/ingresar`);
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
      <h2 className="text-xl font-bold text-oscuro">{c.titulo}</h2>
      <p className="mt-2 text-texto/80">{c.texto}</p>
      <form onSubmit={guardar} className="mt-6 flex flex-col gap-4">
        <label className={etiqueta}>
          {c.nueva}
          <input
            required
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className={campo}
          />
          <span className="text-xs font-normal text-texto/70">{c.ayuda}</span>
        </label>
        <label className={etiqueta}>
          {c.repetir}
          <input
            required
            type="password"
            autoComplete="new-password"
            value={repetida}
            onChange={(e) => setRepetida(e.target.value)}
            className={campo}
          />
        </label>
        {error && (
          <p role="alert" className="rounded-xl bg-[#d64545]/10 p-3 text-sm font-medium text-oscuro">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={guardando}
          className={estilosBoton("principal", "self-start disabled:cursor-not-allowed disabled:opacity-60")}
        >
          {guardando ? c.guardando : c.boton}
        </button>
      </form>
    </div>
  );
}
