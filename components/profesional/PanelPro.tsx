"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dictionary, Locale } from "@/lib/i18n";
import type { ResultadoCuenta } from "@/lib/acciones-cuentas";
import type { Opcion } from "@/lib/opciones";
import { COLUMNAS_INCORPORACION, type Incorporacion } from "@/lib/profesional/incorporacion";
import { COLUMNAS_PERFIL_PRO, type ContextoPanel, type PerfilPro } from "@/lib/profesional/tipos";
import { useAvisos } from "@/lib/profesional/usar-avisos";
import { zonaDelNavegador, zonaValida } from "@/lib/profesional/zona";
import { BotonCampana, PanelAvisos } from "./Avisos";
import SeccionAgenda from "./SeccionAgenda";
import SeccionAsistencia from "./SeccionAsistencia";
import SeccionClave from "./SeccionClave";
import SeccionDatosPago from "./SeccionDatosPago";
import SeccionEscucha from "./SeccionEscucha";
import SeccionHoy from "./SeccionHoy";
import SeccionIncorporacion from "./SeccionIncorporacion";
import ServiciosPlataforma from "./ServiciosPlataforma";
import SeccionPacientes from "./SeccionPacientes";
import SeccionPerfil from "./SeccionPerfil";
import { plantilla } from "./estilos";

const SECCIONES = ["hoy", "agenda", "pacientes", "escucha", "asistencia", "datosPago", "perfil", "clave"] as const;
type Seccion = (typeof SECCIONES)[number] | "incorporacion";

const PERFIL_VACIO: PerfilPro = {
  foto_ruta: null,
  presentacion: "",
  servicios: [],
  zona_horaria: null,
  idiomas: ["es"],
  moneda: "USD",
  horario: {},
  enlace_meet: null,
  atenciones: [],
  especialidades: [],
  atenciones_otras: [],
  especialidades_otras: [],
};

type Acciones = {
  alCrearPaciente: (anterior: ResultadoCuenta, datos: FormData) => Promise<ResultadoCuenta>;
  alRestablecer: (usuario: string) => Promise<ResultadoCuenta>;
  alCambiarActivo: (usuario: string, activo: boolean) => Promise<ResultadoCuenta>;
};

// Panel del profesional (versión 1): Hoy, Agenda, Mis pacientes, Asistencia, Mi perfil, Avisos y contraseña.
// Todas las consultas filtran por la propia persona; la barrera real son las reglas RLS de Supabase.
export default function PanelPro({
  lang,
  t,
  sb,
  usuario,
  atenciones,
  especialidades,
  alSalir,
  acciones,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  sb: SupabaseClient;
  usuario: { id: string; correo: string };
  atenciones: Opcion[];
  especialidades: Opcion[];
  alSalir: () => void | Promise<void>;
  acciones: Acciones;
}) {
  const idioma = lang === "es" ? "es" : "en";
  const [seccion, setSeccion] = useState<Seccion>("hoy");
  const [perfil, setPerfil] = useState<PerfilPro | null>(null);
  const [nombre, setNombre] = useState("");
  const [incorp, setIncorp] = useState<Incorporacion | null>(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [verAvisos, setVerAvisos] = useState(false);
  const avisos = useAvisos(sb, usuario.id);

  useEffect(() => {
    let activo = true;
    Promise.all([
      sb.from("perfiles").select("nombre").eq("id", usuario.id).maybeSingle(),
      sb.from("perfiles_profesionales").select(COLUMNAS_PERFIL_PRO).eq("id", usuario.id).maybeSingle(),
      sb.from("incorporacion_profesional").select(COLUMNAS_INCORPORACION).eq("profesional_id", usuario.id).maybeSingle(),
    ]).then(([a, b, c]) => {
      if (!activo) return;
      if (a.error || b.error) setErrorCarga(true);
      const inc = (c.data as Incorporacion | null) ?? null;
      setIncorp(inc);
      // Quien aún está en incorporación empieza por su lista de pasos.
      if (inc && inc.estado !== "aprobado") setSeccion("incorporacion");
      setNombre((a.data?.nombre as string | null) ?? "");
      setPerfil({ ...PERFIL_VACIO, ...((b.data as Partial<PerfilPro> | null) ?? {}) });
    });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id]);

  const zonaElegida = perfil?.zona_horaria && zonaValida(perfil.zona_horaria) ? perfil.zona_horaria : null;
  const tz = zonaElegida ?? zonaDelNavegador();

  const ctx = useMemo<ContextoPanel | null>(
    () =>
      perfil && {
        sb,
        usuario,
        tz,
        idioma,
        moneda: perfil.moneda,
        meet: perfil.enlace_meet,
        servicios: perfil.servicios,
        horario: perfil.horario,
        t: t.panelPro,
        textosViejos: { nuevoPaciente: t.pro.nuevoPaciente, cuentas: t.cuentas },
      },
    [sb, usuario, tz, idioma, perfil, t],
  );

  if (!perfil || !ctx) return <p className="text-center text-texto/80">{t.cargando}</p>;
  const tp = t.panelPro;
  const lista: Seccion[] = incorp && incorp.estado !== "aprobado" ? ["incorporacion", ...SECCIONES] : [...SECCIONES];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-oscuro">
            {tp.saludo}, {nombre.trim() || usuario.correo}
          </h2>
          <p className="mt-1 text-sm text-texto/80">
            <span className="rounded-full bg-turquesa/20 px-3 py-1 font-semibold text-oscuro">{t.roles.profesional}</span>{" "}
            · {usuario.correo}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <BotonCampana noLeidos={avisos.noLeidos} abierto={verAvisos} alAlternar={() => setVerAvisos((v) => !v)} ctx={ctx} />
          <button
            type="button"
            onClick={alSalir}
            className="min-h-11 text-sm font-semibold text-azul hover:text-oscuro hover:underline"
          >
            {t.salir}
          </button>
        </div>
      </div>

      {verAvisos && (
        <PanelAvisos
          ctx={ctx}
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
      {!zonaElegida && (
        <p role="status" className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
          {plantilla(tp.avisoZona, { zona: tz })}{" "}
          <button type="button" onClick={() => setSeccion("perfil")} className="font-semibold underline">
            {tp.irAPerfil}
          </button>
        </p>
      )}

      <div className="flex flex-wrap gap-2" role="tablist">
        {lista.map((id) => (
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

      {seccion === "incorporacion" && incorp && (
        <SeccionIncorporacion ctx={ctx} perfil={perfil} nombre={nombre} incorp={incorp}
          alCambiar={setIncorp}
          atenciones={atenciones}
          especialidades={especialidades}
          alGuardarPerfil={(nuevo, n) => {
            setPerfil(nuevo);
            setNombre(n);
          }}
        />
      )}
      {seccion === "hoy" && <SeccionHoy ctx={ctx} alVerAgenda={() => setSeccion("agenda")} />}
      {seccion === "agenda" && <SeccionAgenda ctx={ctx} />}
      {seccion === "pacientes" && <SeccionPacientes ctx={ctx} acciones={acciones} />}
      {seccion === "escucha" && <SeccionEscucha ctx={ctx} />}
      {seccion === "asistencia" && <SeccionAsistencia ctx={ctx} />}
      {seccion === "datosPago" && <SeccionDatosPago ctx={ctx} />}
      {seccion === "perfil" && (
        <SeccionPerfil
          ctx={ctx}
          perfil={perfil}
          nombre={nombre}
          atenciones={atenciones}
          especialidades={especialidades}
          alGuardar={(nuevo, n) => {
            setPerfil(nuevo);
            setNombre(n);
          }}
        />
      )}
      {seccion === "perfil" && <ServiciosPlataforma ctx={ctx} />}
      {seccion === "clave" && <SeccionClave sb={sb} correo={usuario.correo} t={tp.clave} />}
    </div>
  );
}
