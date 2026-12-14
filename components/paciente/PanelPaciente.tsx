"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dictionary, Locale } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { ContextoPaciente, PerfilPaciente } from "@/lib/paciente/tipos";
import { useAvisos } from "@/lib/profesional/usar-avisos";
import { zonaDelNavegador, zonaValida } from "@/lib/profesional/zona";
import { BotonCampana, PanelAvisos } from "@/components/profesional/Avisos";
import Proximamente from "./Proximamente";
import SeccionCitas from "./SeccionCitas";
import SeccionPagos from "./SeccionPagos";
import SeccionEscucha from "./SeccionEscucha";
import SeccionInicio from "./SeccionInicio";
import SeccionPerfilPaciente from "./SeccionPerfilPaciente";

const SECCIONES = ["inicio", "citas", "pagos", "escucha", "recursos", "perfil"] as const;
type Seccion = (typeof SECCIONES)[number];

// Mi espacio del paciente (etapa 1): Inicio, Mis citas (lectura), Mi perfil y Avisos con datos reales.
// Todo se lee con la sesión de la propia persona: las reglas RLS de Supabase solo le dejan ver lo suyo.
function PanelInterno({
  lang,
  t,
  sb,
  usuario,
  alSalir,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  sb: SupabaseClient;
  usuario: { id: string; correo: string };
  alSalir: () => void | Promise<void>;
}) {
  const idioma = lang === "es" ? "es" : "en";
  const [seccion, setSeccion] = useState<Seccion>("inicio");
  const [perfil, setPerfil] = useState<PerfilPaciente | null>(null);
  const [profesionales, setProfesionales] = useState<Map<string, string>>(new Map());
  const [errorCarga, setErrorCarga] = useState(false);
  const [verAvisos, setVerAvisos] = useState(false);
  const [retornoPago, setRetornoPago] = useState<string | null>(null);
  const avisos = useAvisos(sb, usuario.id);

  // Al volver de Stripe (?pago=ok o ?pago=cancelado) se abre Mis pagos.
  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get("pago");
    if (r === "ok" || r === "cancelado") {
      setRetornoPago(r);
      setSeccion("pagos");
    }
  }, []);

  useEffect(() => {
    let activo = true;
    Promise.all([
      sb
        .from("perfiles")
        .select("nombre, idioma, zona_horaria, consentimiento_en, consentimiento_version")
        .eq("id", usuario.id)
        .maybeSingle(),
      sb.rpc("mis_profesionales"),
    ]).then(([a, b]) => {
      if (!activo) return;
      if (a.error || !a.data) setErrorCarga(true);
      setPerfil(
        (a.data as PerfilPaciente | null) ?? {
          nombre: null,
          idioma,
          zona_horaria: null,
          consentimiento_en: null,
          consentimiento_version: null,
        },
      );
      const lista = (b.data as { id: string; nombre: string | null }[] | null) ?? [];
      setProfesionales(new Map(lista.filter((p) => p.nombre?.trim()).map((p) => [p.id, p.nombre as string])));
    });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, idioma]);

  const tz = perfil?.zona_horaria && zonaValida(perfil.zona_horaria) ? perfil.zona_horaria : zonaDelNavegador();
  const tp = t.panelPaciente;

  const ctx = useMemo<ContextoPaciente>(
    () => ({ sb, usuario, lang: idioma, idioma, tz, t: tp, profesionales }),
    [sb, usuario, idioma, tz, tp, profesionales],
  );

  if (!perfil) return <p className="text-center text-texto/80">{t.cargando}</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-oscuro">
          {tp.saludo}, {perfil.nombre?.trim() || usuario.correo}
        </h2>
        <div className="flex items-center gap-3">
          <BotonCampana noLeidos={avisos.noLeidos} abierto={verAvisos} alAlternar={() => setVerAvisos((v) => !v)} ctx={{ t: tp, tz, idioma }} />
          <button type="button" onClick={alSalir} className="min-h-11 text-sm font-semibold text-azul hover:text-oscuro hover:underline">
            {t.salir}
          </button>
        </div>
      </div>

      {verAvisos && (
        <PanelAvisos
          ctx={{ t: tp, tz, idioma }}
          avisos={avisos.avisos}
          noLeidos={avisos.noLeidos}
          cargando={avisos.cargando}
          marcar={avisos.marcar}
          marcarTodos={avisos.marcarTodos}
        />
      )}

      {errorCarga && (
        <p role="alert" className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
          {tp.errorDatos}
        </p>
      )}

      <div className="flex flex-wrap gap-2" role="tablist">
        {SECCIONES.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={seccion === id}
            onClick={() => setSeccion(id)}
            className={
              seccion === id
                ? "min-h-11 rounded-full bg-azul px-4 py-2 text-sm font-semibold text-white"
                : "min-h-11 rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
            }
          >
            {tp.secciones[id]}
          </button>
        ))}
      </div>

      {seccion === "inicio" && (
        <SeccionInicio ctx={ctx} consentimientoAceptado={Boolean(perfil.consentimiento_en)} alIr={setSeccion} />
      )}
      {seccion === "citas" && <SeccionCitas ctx={ctx} />}
      {seccion === "pagos" && <SeccionPagos ctx={ctx} retorno={retornoPago} />}
      {seccion === "escucha" && <SeccionEscucha ctx={ctx} alIr={setSeccion} />}
      {seccion === "recursos" && <Proximamente ctx={ctx} titulo={tp.secciones.recursos} />}
      {seccion === "perfil" && <SeccionPerfilPaciente ctx={ctx} perfil={perfil} alGuardar={setPerfil} />}
    </div>
  );
}

// Abre la conexión con Supabase en el navegador (con la sesión de esta persona) y muestra el panel.
export default function PanelPaciente(props: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  usuario: { id: string; correo: string };
  alSalir: () => void | Promise<void>;
}) {
  const [sb, setSb] = useState<SupabaseClient | null>(null);
  useEffect(() => setSb(supabase()), []);
  if (!sb) return <p className="text-center text-texto/80">{props.t.cargando}</p>;
  return <PanelInterno {...props} sb={sb} />;
}
