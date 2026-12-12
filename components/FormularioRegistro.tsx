"use client";

import { useState } from "react";
import Link from "next/link";
import type { Dictionary, Locale } from "@/lib/i18n";
import { supabase, supabaseListo } from "@/lib/supabase";
import { estilosBoton } from "./Button";

const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";

// Registro de pacientes. No se envía ningún rol: la base de datos crea el perfil siempre como
// "paciente". Los profesionales y administradores los asigna solo el superadministrador.
export default function FormularioRegistro({
  lang,
  t,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
}) {
  const r = t.registro;
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabase();
    if (!sb) {
      setError(r.errores.noListo);
      return;
    }
    setEnviando(true);
    setError("");
    const { data, error: fallo } = await sb.auth.signUp({
      email: correo.trim(),
      password: clave,
      options: { emailRedirectTo: `${window.location.origin}/${lang}/ingresar` },
    });
    setEnviando(false);
    if (fallo) {
      const codigo = (fallo as { code?: string }).code ?? "";
      setError(
        codigo === "user_already_exists"
          ? r.errores.existe
          : codigo === "weak_password" || codigo === "validation_failed"
            ? r.errores.claveDebil
            : codigo.includes("rate_limit") || fallo.status === 429
              ? r.errores.intentos
              : r.errores.otro,
      );
      return;
    }
    // Si el correo ya existía, Supabase no avisa (por privacidad): se muestra el mismo mensaje.
    void data;
    setClave("");
    setListo(true);
  }

  if (listo) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
        <h2 className="text-xl font-bold text-oscuro">{r.listo.titulo}</h2>
        <p role="status" className="mt-2 text-texto/80">
          {r.listo.texto}
        </p>
        <Link
          href={`/${lang}/ingresar`}
          className="mt-6 inline-flex min-h-11 items-center text-sm font-semibold text-azul hover:text-oscuro hover:underline"
        >
          {r.yaTengo}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
      <h2 className="text-xl font-bold text-oscuro">{r.titulo}</h2>
      <p className="mt-2 text-texto/80">{r.texto}</p>
      <form onSubmit={crear} className="mt-6 flex flex-col gap-4">
        <label className={etiqueta}>
          {r.correo}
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
          {r.clave}
          <input
            required
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className={campo}
          />
          <span className="text-xs font-normal text-texto/70">{r.claveAyuda}</span>
        </label>
        {(error || !supabaseListo) && (
          <p role="alert" className="rounded-xl bg-[#d64545]/10 p-3 text-sm font-medium text-oscuro">
            {error || r.errores.noListo}
          </p>
        )}
        <button
          type="submit"
          disabled={enviando || !supabaseListo}
          className={estilosBoton("principal", "self-start disabled:cursor-not-allowed disabled:opacity-60")}
        >
          {enviando ? r.creando : r.boton}
        </button>
      </form>
      <Link
        href={`/${lang}/ingresar`}
        className="mt-6 inline-flex min-h-11 items-center text-sm font-semibold text-azul hover:text-oscuro hover:underline"
      >
        {r.yaTengo}
      </Link>
    </div>
  );
}
