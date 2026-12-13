"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Dictionary, Locale } from "@/lib/i18n";
import type { Pais } from "@/lib/paises";
import { supabase, supabaseListo } from "@/lib/supabase";
import { estilosBoton } from "./Button";
import MiEspacio from "./MiEspacio";

const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";

// Inicio de sesión con correo y contraseña. Al entrar, la página /ingresar (en el servidor)
// lleva a cada persona a la vista de su rol. Aquí no se decide nada de permisos.
export default function FormularioIngreso({
  lang,
  t,
  etapas,
  paises,
  idiomas,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  etapas: string[];
  paises: { principales: Pais[]; otros: Pais[] };
  idiomas: { es: string; en: string };
}) {
  const router = useRouter();
  const [demo, setDemo] = useState(false);
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabase();
    if (!sb) {
      setError(t.acceso.errores.noListo);
      return;
    }
    setEnviando(true);
    setError("");
    const { error: fallo } = await sb.auth.signInWithPassword({
      email: correo.trim(),
      password: clave,
    });
    if (fallo) {
      setEnviando(false);
      const codigo = (fallo as { code?: string }).code ?? "";
      setError(
        codigo === "user_banned"
          ? t.acceso.errores.desactivada
          : codigo === "invalid_credentials" || fallo.status === 400
          ? t.acceso.errores.credenciales
          : codigo === "email_not_confirmed"
            ? t.acceso.errores.confirmar
            : codigo === "over_request_rate_limit" || fallo.status === 429
              ? t.acceso.errores.intentos
              : t.acceso.errores.otro,
      );
      return;
    }
    setClave("");
    router.replace(`/${lang}/ingresar`);
    router.refresh();
  }

  if (demo) {
    return (
      <MiEspacio
        lang={lang}
        t={t}
        etapas={etapas}
        paises={paises}
        idiomas={idiomas}
        correo=""
        demo
        alSalir={() => setDemo(false)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
      <h2 className="text-xl font-bold text-oscuro">{t.acceso.titulo}</h2>
      <p className="mt-2 text-texto/80">{t.acceso.texto}</p>
      <form onSubmit={entrar} className="mt-6 flex flex-col gap-4">
        <label className={etiqueta}>
          {t.acceso.correo}
          <input
            required
            type="email"
            autoComplete="email"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            className={campo}
          />
        </label>
        <label className={etiqueta}>
          {t.acceso.clave}
          <input
            required
            type="password"
            autoComplete="current-password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className={campo}
          />
        </label>
        {(error || !supabaseListo) && (
          <p role="alert" className="rounded-xl bg-[#d64545]/10 p-3 text-sm font-medium text-oscuro">
            {error || t.acceso.errores.noListo}
          </p>
        )}
        <button
          type="submit"
          disabled={enviando || !supabaseListo}
          className={estilosBoton("principal", "self-start disabled:cursor-not-allowed disabled:opacity-60")}
        >
          {enviando ? t.acceso.entrando : t.acceso.boton}
        </button>
      </form>
      <p className="mt-4 text-sm text-texto/80">{t.acceso.olvido}</p>
      <div className="mt-6 flex flex-col items-start gap-3">
        <Link
          href={`/${lang}/registro`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-azul hover:text-oscuro hover:underline"
        >
          {t.acceso.registrar}
        </Link>
        <button
          type="button"
          onClick={() => setDemo(true)}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-azul hover:text-oscuro hover:underline"
        >
          {t.acceso.verEjemplo}
        </button>
      </div>
    </div>
  );
}
