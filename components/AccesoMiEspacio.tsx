"use client";

import { useEffect, useState } from "react";
import type { Dictionary, Locale } from "@/lib/i18n";
import type { Pais } from "@/lib/paises";
import { supabase, supabaseListo } from "@/lib/supabase";
import { estilosBoton } from "./Button";
import MiEspacio from "./MiEspacio";
import PanelProfesional from "./PanelProfesional";

type Rol = "miembro" | "profesional" | "superadministrador";
type Usuario = { id: string; correo: string };

const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";

// Puerta de Mi espacio: inicio de sesión con correo y contraseña (Supabase) y, según el rol de
// la persona, su panel. Esto solo decide qué se muestra: lo que protege los datos son las
// reglas de seguridad (RLS) de las tablas en Supabase.
export default function AccesoMiEspacio({
  lang,
  t,
  etapas,
  paises,
  idiomas,
  atenciones,
  especialidades,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  etapas: string[];
  paises: { principales: Pais[]; otros: Pais[] };
  idiomas: { es: string; en: string };
  atenciones: { id: string; texto: string }[];
  especialidades: { id: string; texto: string }[];
}) {
  // undefined = todavía comprobando si hay una sesión abierta
  const [usuario, setUsuario] = useState<Usuario | null | undefined>(undefined);
  const [rol, setRol] = useState<Rol | null | undefined>(undefined);
  const [demo, setDemo] = useState(false);
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  // Sesión: al entrar, al iniciar y al cerrar.
  useEffect(() => {
    const sb = supabase();
    if (!sb) {
      setUsuario(null);
      return;
    }
    const desde = (u: { id: string; email?: string } | null | undefined) =>
      u ? { id: u.id, correo: u.email ?? "" } : null;
    sb.auth.getSession().then(({ data }) => setUsuario(desde(data.session?.user)));
    const { data } = sb.auth.onAuthStateChange((_evento, sesion) => {
      setUsuario((previo) => {
        const nuevo = desde(sesion?.user);
        return previo && nuevo && previo.id === nuevo.id ? previo : nuevo;
      });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Rol de la persona (tabla "perfiles").
  const idUsuario = usuario?.id;
  useEffect(() => {
    const sb = supabase();
    if (!sb || !idUsuario) {
      setRol(undefined);
      return;
    }
    let activo = true;
    sb.from("perfiles")
      .select("rol")
      .eq("id", idUsuario)
      .maybeSingle()
      .then(({ data }) => {
        if (activo) setRol((data?.rol as Rol | undefined) ?? null);
      });
    return () => {
      activo = false;
    };
  }, [idUsuario]);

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
    setEnviando(false);
    if (fallo) {
      const codigo = (fallo as { code?: string }).code ?? "";
      setError(
        codigo === "invalid_credentials" || fallo.status === 400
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
  }

  async function salir() {
    await supabase()?.auth.signOut();
    setUsuario(null);
    setRol(undefined);
  }

  const textoSalir = (
    <button
      type="button"
      onClick={salir}
      className="text-sm font-semibold text-azul hover:text-oscuro hover:underline"
    >
      {t.salir}
    </button>
  );

  // ---------- Vista de ejemplo ----------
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

  // ---------- Comprobando sesión ----------
  if (usuario === undefined) {
    return <p className="text-center text-texto/80">{t.cargando}</p>;
  }

  // ---------- Inicio de sesión ----------
  if (!usuario) {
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
        <button
          type="button"
          onClick={() => setDemo(true)}
          className="mt-6 text-sm font-semibold text-azul hover:text-oscuro hover:underline"
        >
          {t.acceso.verEjemplo}
        </button>
      </div>
    );
  }

  // ---------- Con sesión: esperando el rol ----------
  if (rol === undefined) {
    return <p className="text-center text-texto/80">{t.cargando}</p>;
  }

  // ---------- Cuenta sin rol asignado ----------
  if (rol === null) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-start gap-3 rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
        <h2 className="text-xl font-bold text-oscuro">{t.sinRol.titulo}</h2>
        <p className="text-texto/80">{t.sinRol.texto}</p>
        {textoSalir}
      </div>
    );
  }

  // ---------- Profesional o superadministrador ----------
  if (rol === "profesional" || rol === "superadministrador") {
    const sb = supabase();
    if (!sb) return null;
    return (
      <PanelProfesional
        lang={lang}
        t={t}
        sb={sb}
        usuario={usuario}
        rol={rol}
        atenciones={atenciones}
        especialidades={especialidades}
        alSalir={salir}
      />
    );
  }

  // ---------- Miembro ----------
  return (
    <MiEspacio
      lang={lang}
      t={t}
      etapas={etapas}
      paises={paises}
      idiomas={idiomas}
      correo={usuario.correo}
      demo={false}
      alSalir={salir}
    />
  );
}
