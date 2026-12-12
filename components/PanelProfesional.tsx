"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dictionary, Locale } from "@/lib/i18n";
import type { EstadoNuevoPaciente } from "@/lib/acciones-profesional";
import { fusionarOtras, idPropia } from "@/lib/opciones";
import { supabase } from "@/lib/supabase";
import { estilosBoton } from "./Button";

type Pestana = "calendario" | "pacientes" | "perfil";
type Opcion = { id: string; texto: string };
type Persona = { nombre: string | null; correo: string } | null;
type Cita = { id: string; inicio: string; fin: string; tipo: string; estado: string; paciente_id: string; paciente: Persona };
type Asignado = { creado_en: string; paciente_id: string; paciente: Persona };

const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";
const URL_CAL = "https://app.cal.com/availability";
const ESTADOS = ["programada", "realizada", "cancelada", "no_asistio"] as const;
const DURACION_POR_DEFECTO = 50;

// "2026-12-14T10:00" (hora local del navegador) <-> fecha ISO
const aLocal = (iso: string) => {
  const d = new Date(iso);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};
const minutosEntre = (a: string, b: string) => Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));

const mismoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

type AccionNuevoPaciente = (anterior: EstadoNuevoPaciente, datos: FormData) => Promise<EstadoNuevoPaciente>;
type TextosCitas = Dictionary["miEspacio"]["pro"]["citasGestion"];
type TextosPacientes = Dictionary["miEspacio"]["pro"]["pacientesAcciones"];

const botonChico =
  "min-h-11 rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white disabled:cursor-not-allowed disabled:opacity-60";

// Formulario para crear una cita con uno de los pacientes asignados.
function FormularioCita({
  t,
  pacientes,
  alCrear,
}: {
  t: TextosCitas;
  pacientes: { id: string; nombre: string }[];
  alCrear: (pacienteId: string, inicioLocal: string, minutos: number) => Promise<boolean>;
}) {
  const [paciente, setPaciente] = useState("");
  const [inicio, setInicio] = useState("");
  const [minutos, setMinutos] = useState(DURACION_POR_DEFECTO);
  const [estado, setEstado] = useState<"" | "creando" | "creada" | "error">("");

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEstado("creando");
    const ok = await alCrear(paciente, inicio, minutos);
    setEstado(ok ? "creada" : "error");
    if (ok) {
      setInicio("");
      setPaciente("");
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
      <h4 className="font-bold text-oscuro">{t.nueva}</h4>
      {pacientes.length === 0 ? (
        <p className="text-texto/80">{t.sinPacientes}</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={etiqueta}>
              {t.paciente}
              <select required value={paciente} onChange={(e) => setPaciente(e.target.value)} className={campo}>
                <option value="" disabled>
                  {t.elegir}
                </option>
                {pacientes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className={etiqueta}>
              {t.inicio}
              <input required type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} className={campo} />
            </label>
            <label className={etiqueta}>
              {t.duracion}
              <input
                required
                type="number"
                min={5}
                max={480}
                step={5}
                value={minutos}
                onChange={(e) => setMinutos(Number(e.target.value))}
                className={campo}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={estado === "creando"} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
              {estado === "creando" ? t.creando : t.crear}
            </button>
            <span role="status" className="text-sm font-medium text-oscuro">
              {estado === "creada" && t.creada}
              {estado === "error" && t.error}
            </span>
          </div>
        </>
      )}
    </form>
  );
}

// Una cita de la lista: se puede cambiar el estado al instante y editar fecha, hora y duración.
function FilaCita({
  c,
  t,
  etiquetaFecha,
  nombre,
  alCambiar,
}: {
  c: Cita;
  t: TextosCitas;
  etiquetaFecha: string;
  nombre: string;
  alCambiar: (id: string, cambios: { estado?: string; inicio?: string; fin?: string }) => Promise<boolean>;
}) {
  const [editando, setEditando] = useState(false);
  const [inicio, setInicio] = useState(aLocal(c.inicio));
  const [minutos, setMinutos] = useState(minutosEntre(c.inicio, c.fin));
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState(false);

  async function cambiarEstado(nuevo: string) {
    setOcupado(true);
    setFallo(!(await alCambiar(c.id, { estado: nuevo })));
    setOcupado(false);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const ini = new Date(inicio);
    if (Number.isNaN(ini.getTime()) || !(minutos > 0)) {
      setFallo(true);
      return;
    }
    setOcupado(true);
    const ok = await alCambiar(c.id, {
      inicio: ini.toISOString(),
      fin: new Date(ini.getTime() + minutos * 60000).toISOString(),
    });
    setOcupado(false);
    setFallo(!ok);
    if (ok) setEditando(false);
  }

  const cancelada = c.estado === "cancelada";
  return (
    <li className="flex flex-col gap-3 border-b border-oscuro/10 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`font-semibold capitalize text-oscuro ${cancelada ? "line-through opacity-60" : ""}`}>
          {etiquetaFecha}
        </span>
        <span className="text-texto/80">{nombre}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-oscuro">
          {t.estado}
          <select
            value={c.estado}
            disabled={ocupado}
            onChange={(e) => cambiarEstado(e.target.value)}
            className="min-h-11 rounded-lg border border-oscuro/20 bg-white px-2 text-base font-normal text-texto"
          >
            {ESTADOS.map((x) => (
              <option key={x} value={x}>
                {t.estados[x]}
              </option>
            ))}
          </select>
        </label>
        {!editando && (
          <button type="button" onClick={() => setEditando(true)} className={botonChico}>
            {t.editar}
          </button>
        )}
        {fallo && (
          <span role="alert" className="text-sm font-medium text-oscuro">
            {t.error}
          </span>
        )}
      </div>
      {editando && (
        <form onSubmit={guardar} className="flex flex-wrap items-end gap-3 rounded-xl bg-fondo p-3">
          <label className={etiqueta}>
            {t.inicio}
            <input required type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} className={campo} />
          </label>
          <label className={etiqueta}>
            {t.duracion}
            <input required type="number" min={5} max={480} step={5} value={minutos} onChange={(e) => setMinutos(Number(e.target.value))} className={campo} />
          </label>
          <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
            {ocupado ? t.guardando : t.guardar}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditando(false);
              setInicio(aLocal(c.inicio));
              setMinutos(minutosEntre(c.inicio, c.fin));
              setFallo(false);
            }}
            className={botonChico}
          >
            {t.cancelar}
          </button>
        </form>
      )}
    </li>
  );
}

// Un paciente asignado: editar su nombre y desvincularlo (no se eliminan cuentas desde aquí).
function FilaPaciente({
  a,
  t,
  nombre,
  desde,
  alGuardarNombre,
  alDesvincular,
}: {
  a: Asignado;
  t: TextosPacientes;
  nombre: string;
  desde: string;
  alGuardarNombre: (id: string, nombre: string) => Promise<boolean>;
  alDesvincular: (id: string) => Promise<boolean>;
}) {
  const [editando, setEditando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [valor, setValor] = useState(a.paciente?.nombre ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const ok = await alGuardarNombre(a.paciente_id, valor);
    setOcupado(false);
    setFallo(!ok);
    if (ok) setEditando(false);
  }

  async function desvincular() {
    setOcupado(true);
    const ok = await alDesvincular(a.paciente_id);
    setOcupado(false);
    setFallo(!ok);
    if (ok) setConfirmando(false);
  }

  return (
    <li className="flex flex-col gap-3 border-b border-oscuro/10 pb-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          <span className="block font-semibold text-oscuro">{nombre}</span>
          {a.paciente?.nombre && <span className="text-sm text-texto/80">{a.paciente.correo}</span>}
        </span>
        <span className="text-sm text-texto/70">{desde}</span>
      </div>
      {!editando && !confirmando && (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setEditando(true)} className={botonChico}>
            {t.editarNombre}
          </button>
          <button type="button" onClick={() => setConfirmando(true)} className={botonChico}>
            {t.desvincular}
          </button>
        </div>
      )}
      {editando && (
        <form onSubmit={guardar} className="flex flex-wrap items-end gap-3 rounded-xl bg-fondo p-3">
          <label className={etiqueta}>
            {t.nombre}
            <input type="text" maxLength={120} value={valor} onChange={(e) => setValor(e.target.value)} className={campo} />
          </label>
          <button type="submit" disabled={ocupado} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
            {t.guardar}
          </button>
          <button type="button" onClick={() => setEditando(false)} className={botonChico}>
            {t.cancelar}
          </button>
        </form>
      )}
      {confirmando && (
        <div role="alertdialog" className="flex flex-col gap-3 rounded-xl bg-naranja/15 p-3">
          <p className="text-sm font-medium text-oscuro">{t.confirmar}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={ocupado} onClick={desvincular} className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}>
              {t.si}
            </button>
            <button type="button" onClick={() => setConfirmando(false)} className={botonChico}>
              {t.cancelar}
            </button>
          </div>
        </div>
      )}
      {fallo && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {t.error}
        </p>
      )}
    </li>
  );
}

// Formulario para dar de alta a un paciente: el servidor crea la cuenta, envía la invitación y lo asigna.
function FormularioNuevoPaciente({
  t,
  alCrear,
  alTerminar,
}: {
  t: Dictionary["miEspacio"]["pro"]["nuevoPaciente"];
  alCrear: AccionNuevoPaciente;
  alTerminar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(alCrear, { codigo: "" } as EstadoNuevoPaciente);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (estado.codigo === "ok") {
      alTerminar();
      setVersion((n) => n + 1); // vacía el formulario
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  return (
    <form key={version} action={accion} className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
      <h4 className="font-bold text-oscuro">{t.titulo}</h4>
      <p className="text-sm text-texto/80">{t.texto}</p>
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
          {enviando ? t.enviando : t.boton}
        </button>
        <span role="status" className="text-sm font-medium text-oscuro">
          {estado.codigo === "ok" && t.ok}
          {estado.codigo !== "" && estado.codigo !== "ok" && t.errores[estado.codigo]}
        </span>
      </div>
    </form>
  );
}

// Un grupo de casillas (atenciones o áreas): opciones fijas, opciones propias y "Otras".
function GrupoOpciones({
  titulo,
  ayuda,
  predefinidas,
  propias,
  marcadas,
  alCambiar,
  alQuitarPropia,
  abierto,
  alAbrir,
  texto,
  alTexto,
  etiquetaOtras,
  ayudaOtras,
  textoOtras,
  textoQuitar,
}: {
  titulo: string;
  ayuda: string;
  predefinidas: Opcion[];
  propias: string[];
  marcadas: string[];
  alCambiar: (ids: string[]) => void;
  alQuitarPropia: (texto: string) => void;
  abierto: boolean;
  alAbrir: (abierto: boolean) => void;
  texto: string;
  alTexto: (texto: string) => void;
  etiquetaOtras: string;
  ayudaOtras: string;
  textoOtras: string;
  textoQuitar: string;
}) {
  const alternarId = (id: string) =>
    alCambiar(marcadas.includes(id) ? marcadas.filter((x) => x !== id) : [...marcadas, id]);
  const caja =
    "flex min-h-11 items-center gap-3 rounded-xl border border-oscuro/15 px-3 py-1 hover:border-azul hover:bg-azul/5";
  return (
    <fieldset>
      <legend className="font-bold text-oscuro">{titulo}</legend>
      <p className="mt-1 text-sm text-texto/80">{ayuda}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {predefinidas.map((o) => (
          <label key={o.id} className={caja}>
            <input
              type="checkbox"
              checked={marcadas.includes(o.id)}
              onChange={() => alternarId(o.id)}
              className="h-5 w-5 shrink-0 accent-azul"
            />
            {o.texto}
          </label>
        ))}
        {propias.map((x) => (
          <div key={x} className={caja + " justify-between"}>
            <label className="flex min-h-11 flex-1 items-center gap-3">
              <input
                type="checkbox"
                checked={marcadas.includes(idPropia(x))}
                onChange={() => alternarId(idPropia(x))}
                className="h-5 w-5 shrink-0 accent-azul"
              />
              {x}
            </label>
            <button
              type="button"
              onClick={() => alQuitarPropia(x)}
              aria-label={`${textoQuitar}: ${x}`}
              title={textoQuitar}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg font-bold text-azul hover:bg-azul hover:text-white"
            >
              ×
            </button>
          </div>
        ))}
        <label className={caja}>
          <input
            type="checkbox"
            checked={abierto}
            onChange={() => alAbrir(!abierto)}
            className="h-5 w-5 shrink-0 accent-azul"
          />
          {textoOtras}
        </label>
      </div>
      {abierto && (
        <label className={etiqueta + " mt-3"}>
          {etiquetaOtras}
          <input
            type="text"
            maxLength={200}
            value={texto}
            onChange={(e) => alTexto(e.target.value)}
            className={campo}
          />
          <span className="text-xs font-normal text-texto/70">{ayudaOtras}</span>
        </label>
      )}
    </fieldset>
  );
}

// Panel de profesionales: calendario, pacientes asignados y perfil.
// Todas las consultas filtran por la propia persona (.eq("profesional_id", usuario.id)): así, quien
// además es superadministrador ve aquí solo lo suyo. La barrera real son las reglas RLS de Supabase.
function PanelProfesionalInterno({
  lang,
  t,
  sb,
  usuario,
  rol,
  atenciones,
  especialidades,
  alSalir,
  alCrearPaciente,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  sb: SupabaseClient;
  usuario: { id: string; correo: string };
  rol: "profesional";
  atenciones: Opcion[];
  especialidades: Opcion[];
  alSalir: () => void | Promise<void>;
  alCrearPaciente: AccionNuevoPaciente;
}) {
  const p = t.pro;
  const idioma = lang === "es" ? "es" : "en";
  const [pestana, setPestana] = useState<Pestana>("calendario");

  // ---------------- Calendario ----------------
  const [mes, setMes] = useState(() => {
    const h = new Date();
    return new Date(h.getFullYear(), h.getMonth(), 1);
  });
  const [citas, setCitas] = useState<Cita[]>([]);
  const [recargaCitas, setRecargaCitas] = useState(0);
  const [cargandoCitas, setCargandoCitas] = useState(true);
  const [errorCitas, setErrorCitas] = useState(false);

  const { dias, desde, hasta } = useMemo(() => {
    const desfase = (mes.getDay() + 6) % 7; // semana desde el lunes
    const inicio = new Date(mes.getFullYear(), mes.getMonth(), 1 - desfase);
    const lista = Array.from(
      { length: 42 },
      (_, i) => new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i),
    );
    return { dias: lista, desde: lista[0], hasta: new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 42) };
  }, [mes]);

  useEffect(() => {
    let activo = true;
    setCargandoCitas(true);
    setErrorCitas(false);
    sb.from("citas")
      .select("id, inicio, fin, tipo, estado, paciente_id, paciente:perfiles!paciente_id(nombre, correo)")
      .eq("profesional_id", usuario.id)
      .gte("inicio", desde.toISOString())
      .lt("inicio", hasta.toISOString())
      .order("inicio")
      .then(({ data, error }) => {
        if (!activo) return;
        setErrorCitas(Boolean(error));
        setCitas((data as unknown as Cita[]) ?? []);
        setCargandoCitas(false);
      });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, desde, hasta, recargaCitas]);

  const hora = (iso: string) =>
    new Date(iso).toLocaleTimeString(idioma, { hour: "2-digit", minute: "2-digit" });
  const fechaCorta = (iso: string) =>
    new Date(iso).toLocaleDateString(idioma, { weekday: "short", day: "numeric", month: "short" });
  const nombreDe = (persona: Persona) => persona?.nombre?.trim() || persona?.correo || p.calendario.sinNombre;
  const citasDelMes = citas.filter((c) => new Date(c.inicio).getMonth() === mes.getMonth());
  const hoy = new Date();
  const nombresDias = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(idioma, { weekday: "short" }),
  );

  // ---------------- Pacientes asignados ----------------
  const [pacientes, setPacientes] = useState<Asignado[] | null>(null);
  const [recargaPacientes, setRecargaPacientes] = useState(0);
  const [errorPacientes, setErrorPacientes] = useState(false);
  useEffect(() => {
    let activo = true;
    sb.from("asignaciones")
      .select("creado_en, paciente_id, paciente:perfiles!paciente_id(nombre, correo)")
      .eq("profesional_id", usuario.id)
      .order("creado_en", { ascending: false })
      .then(({ data, error }) => {
        if (!activo) return;
        setErrorPacientes(Boolean(error));
        setPacientes((data as unknown as Asignado[]) ?? []);
      });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, recargaPacientes]);

  // ---------------- Mi perfil ----------------
  const [nombre, setNombre] = useState("");
  const [misAtenciones, setMisAtenciones] = useState<string[]>([]);
  const [misAreas, setMisAreas] = useState<string[]>([]);
  const [atencionesPropias, setAtencionesPropias] = useState<string[]>([]);
  const [areasPropias, setAreasPropias] = useState<string[]>([]);
  const [abiertoAt, setAbiertoAt] = useState(false);
  const [abiertoAr, setAbiertoAr] = useState(false);
  const [textoAt, setTextoAt] = useState("");
  const [textoAr, setTextoAr] = useState("");
  const [perfilListo, setPerfilListo] = useState(false);
  const [estado, setEstado] = useState<"" | "guardando" | "guardado" | "error">("");

  useEffect(() => {
    let activo = true;
    Promise.all([
      sb.from("perfiles").select("nombre").eq("id", usuario.id).maybeSingle(),
      sb
        .from("perfiles_profesionales")
        .select("atenciones, especialidades, atenciones_otras, especialidades_otras")
        .eq("id", usuario.id)
        .maybeSingle(),
    ]).then(([a, b]) => {
      if (!activo) return;
      setNombre((a.data?.nombre as string | null) ?? "");
      setMisAtenciones((b.data?.atenciones as string[] | undefined) ?? []);
      setMisAreas((b.data?.especialidades as string[] | undefined) ?? []);
      setAtencionesPropias((b.data?.atenciones_otras as string[] | undefined) ?? []);
      setAreasPropias((b.data?.especialidades_otras as string[] | undefined) ?? []);
      setPerfilListo(true);
    });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id]);

  // Quita una opción propia de la lista (y su marca).
  const quitarPropia = (
    texto: string,
    propias: string[],
    marcadas: string[],
    fijarPropias: (l: string[]) => void,
    fijarMarcadas: (l: string[]) => void,
  ) => {
    fijarPropias(propias.filter((x) => x !== texto));
    fijarMarcadas(marcadas.filter((x) => x !== idPropia(texto)));
  };

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setEstado("guardando");
    // Lo escrito en "Otras" pasa a ser una opción más de la lista, ya marcada.
    const at = fusionarOtras(atencionesPropias, misAtenciones, abiertoAt ? textoAt : "", atenciones);
    const ar = fusionarOtras(areasPropias, misAreas, abiertoAr ? textoAr : "", especialidades);
    const a = await sb.from("perfiles").update({ nombre: nombre.trim() || null }).eq("id", usuario.id);
    const b = await sb.from("perfiles_profesionales").upsert({
      id: usuario.id,
      atenciones: at.marcadas,
      especialidades: ar.marcadas,
      atenciones_otras: at.propias,
      especialidades_otras: ar.propias,
      actualizado_en: new Date().toISOString(),
    });
    if (!a.error && !b.error) {
      setMisAtenciones(at.marcadas);
      setMisAreas(ar.marcadas);
      setAtencionesPropias(at.propias);
      setAreasPropias(ar.propias);
      setTextoAt("");
      setTextoAr("");
      setAbiertoAt(false);
      setAbiertoAr(false);
    }
    setEstado(a.error || b.error ? "error" : "guardado");
  }

  // ---------------- Acciones sobre citas y pacientes ----------------
  // Las reglas de Supabase (RLS) solo dejan crear y editar citas con pacientes asignados a esta
  // persona. Se pide "select" al final para confirmar que de verdad se cambió una fila.
  async function crearCita(pacienteId: string, inicioLocal: string, minutos: number) {
    const inicio = new Date(inicioLocal);
    if (!pacienteId || Number.isNaN(inicio.getTime()) || !(minutos > 0)) return false;
    const fin = new Date(inicio.getTime() + minutos * 60000);
    const { data, error } = await sb
      .from("citas")
      .insert({
        profesional_id: usuario.id,
        paciente_id: pacienteId,
        inicio: inicio.toISOString(),
        fin: fin.toISOString(),
        tipo: "sesion",
        estado: "programada",
      })
      .select("id");
    if (error || !data?.length) return false;
    setRecargaCitas((n) => n + 1);
    return true;
  }

  async function actualizarCita(id: string, cambios: { estado?: string; inicio?: string; fin?: string }) {
    const { data, error } = await sb
      .from("citas")
      .update(cambios)
      .eq("id", id)
      .eq("profesional_id", usuario.id)
      .select("id");
    if (error || !data?.length) return false;
    setRecargaCitas((n) => n + 1);
    return true;
  }

  async function guardarNombrePaciente(pacienteId: string, nuevo: string) {
    const { data, error } = await sb
      .from("perfiles")
      .update({ nombre: nuevo.trim() || null })
      .eq("id", pacienteId)
      .select("id");
    if (error || !data?.length) return false;
    setRecargaPacientes((n) => n + 1);
    setRecargaCitas((n) => n + 1);
    return true;
  }

  async function desvincularPaciente(pacienteId: string) {
    const { data, error } = await sb
      .from("asignaciones")
      .delete()
      .eq("profesional_id", usuario.id)
      .eq("paciente_id", pacienteId)
      .select("paciente_id");
    if (error || !data?.length) return false;
    setRecargaPacientes((n) => n + 1);
    setRecargaCitas((n) => n + 1);
    return true;
  }

  const pestanas = Object.keys(p.pestanas) as Pestana[];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-oscuro">
            {p.saludo}, {nombre.trim() || usuario.correo}
          </h2>
          <p className="mt-1 text-sm text-texto/80">
            <span className="rounded-full bg-turquesa/20 px-3 py-1 font-semibold text-oscuro">
              {t.roles[rol]}
            </span>{" "}
            · {usuario.correo}
          </p>
        </div>
        <button
          type="button"
          onClick={alSalir}
          className="text-sm font-semibold text-azul hover:text-oscuro hover:underline"
        >
          {t.salir}
        </button>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {pestanas.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pestana === id}
            onClick={() => setPestana(id)}
            className={
              pestana === id
                ? "min-h-11 rounded-full bg-azul px-4 py-2 text-sm font-semibold text-white"
                : "min-h-11 rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
            }
          >
            {p.pestanas[id]}
          </button>
        ))}
      </div>

      {/* ---------- Calendario ---------- */}
      {pestana === "calendario" && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xl font-bold text-oscuro first-letter:uppercase">
              {mes.toLocaleDateString(idioma, { month: "long", year: "numeric" })}
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}
                className="min-h-11 rounded-full border border-azul px-4 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
              >
                ← {p.calendario.anterior}
              </button>
              <button
                type="button"
                onClick={() => setMes(new Date(hoy.getFullYear(), hoy.getMonth(), 1))}
                className="min-h-11 rounded-full border border-azul px-4 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
              >
                {p.calendario.hoy}
              </button>
              <button
                type="button"
                onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}
                className="min-h-11 rounded-full border border-azul px-4 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
              >
                {p.calendario.siguiente} →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold uppercase text-texto/70">
            {nombresDias.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {dias.map((d) => {
              const delDia = citas.filter((c) => mismoDia(new Date(c.inicio), d));
              const fuera = d.getMonth() !== mes.getMonth();
              return (
                <div
                  key={d.toISOString()}
                  className={`flex min-h-16 flex-col items-center gap-1 rounded-lg border p-1 sm:min-h-20 ${
                    mismoDia(d, hoy) ? "border-azul bg-azul/10" : "border-oscuro/10 bg-white"
                  } ${fuera ? "opacity-40" : ""}`}
                >
                  <span className="text-sm font-semibold text-oscuro">{d.getDate()}</span>
                  {delDia.length > 0 && (
                    <span className="rounded-full bg-azul px-2 py-0.5 text-xs font-semibold text-white">
                      {delDia.length}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <FormularioCita
            t={p.citasGestion}
            pacientes={(pacientes ?? []).map((a) => ({ id: a.paciente_id, nombre: nombreDe(a.paciente) }))}
            alCrear={crearCita}
          />

          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h4 className="font-bold text-oscuro">{p.calendario.proximas}</h4>
            {cargandoCitas ? (
              <p className="mt-2 text-texto/80">{t.cargando}</p>
            ) : errorCitas ? (
              <p role="alert" className="mt-2 text-texto/80">{p.errorDatos}</p>
            ) : citasDelMes.length === 0 ? (
              <p className="mt-2 text-texto/80">{p.calendario.vacio}</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {citasDelMes.map((c) => (
                  <FilaCita
                    key={c.id}
                    c={c}
                    t={p.citasGestion}
                    etiquetaFecha={`${fechaCorta(c.inicio)} · ${hora(c.inicio)}–${hora(c.fin)}`}
                    nombre={nombreDe(c.paciente)}
                    alCambiar={actualizarCita}
                  />
                ))}
              </ul>
            )}
          </div>

          <p className="text-sm text-texto/80">
            {p.calendario.nota}{" "}
            <a
              href={URL_CAL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-azul underline hover:text-oscuro"
            >
              {p.calendario.abrirCal}
            </a>
          </p>
        </section>
      )}

      {/* ---------- Pacientes asignados ---------- */}
      {pestana === "pacientes" && (
        <section className="flex flex-col gap-4">
          <h3 className="text-xl font-bold text-oscuro">{p.pacientes.titulo}</h3>
          <FormularioNuevoPaciente
            t={p.nuevoPaciente}
            alCrear={alCrearPaciente}
            alTerminar={() => setRecargaPacientes((n) => n + 1)}
          />
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            {pacientes === null ? (
              <p className="text-texto/80">{t.cargando}</p>
            ) : errorPacientes ? (
              <p role="alert" className="text-texto/80">{p.errorDatos}</p>
            ) : pacientes.length === 0 ? (
              <p className="text-texto/80">{p.pacientes.vacio}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {pacientes.map((a) => (
                  <FilaPaciente
                    key={a.paciente_id}
                    a={a}
                    t={p.pacientesAcciones}
                    nombre={nombreDe(a.paciente)}
                    desde={`${p.pacientes.desde} ${new Date(a.creado_en).toLocaleDateString(idioma, { day: "numeric", month: "short", year: "numeric" })}`}
                    alGuardarNombre={guardarNombrePaciente}
                    alDesvincular={desvincularPaciente}
                  />
                ))}
              </ul>
            )}
          </div>
          <p className="text-sm text-texto/80">{p.pacientes.nota}</p>
        </section>
      )}

      {/* ---------- Mi perfil ---------- */}
      {pestana === "perfil" && (
        <form onSubmit={guardar} className="flex flex-col gap-6 rounded-2xl bg-white p-6 shadow-sm">
          <h3 className="text-xl font-bold text-oscuro">{p.perfil.titulo}</h3>
          {!perfilListo ? (
            <p className="text-texto/80">{t.cargando}</p>
          ) : (
            <>
              <label className={etiqueta}>
                {p.perfil.nombre}
                <input
                  type="text"
                  autoComplete="name"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className={campo}
                />
              </label>

              <GrupoOpciones
                titulo={p.perfil.atencionesTitulo}
                ayuda={p.perfil.atencionesAyuda}
                predefinidas={atenciones}
                propias={atencionesPropias}
                marcadas={misAtenciones}
                alCambiar={setMisAtenciones}
                alQuitarPropia={(x) =>
                  quitarPropia(x, atencionesPropias, misAtenciones, setAtencionesPropias, setMisAtenciones)
                }
                abierto={abiertoAt}
                alAbrir={setAbiertoAt}
                texto={textoAt}
                alTexto={setTextoAt}
                etiquetaOtras={p.perfil.otrasEtiquetaAtenciones}
                ayudaOtras={p.perfil.otrasAyuda}
                textoOtras={p.perfil.otras}
                textoQuitar={p.perfil.quitar}
              />

              <GrupoOpciones
                titulo={p.perfil.especialidadesTitulo}
                ayuda={p.perfil.especialidadesAyuda}
                predefinidas={especialidades}
                propias={areasPropias}
                marcadas={misAreas}
                alCambiar={setMisAreas}
                alQuitarPropia={(x) => quitarPropia(x, areasPropias, misAreas, setAreasPropias, setMisAreas)}
                abierto={abiertoAr}
                alAbrir={setAbiertoAr}
                texto={textoAr}
                alTexto={setTextoAr}
                etiquetaOtras={p.perfil.otrasEtiqueta}
                ayudaOtras={p.perfil.otrasAyuda}
                textoOtras={p.perfil.otras}
                textoQuitar={p.perfil.quitar}
              />

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="submit"
                  disabled={estado === "guardando"}
                  className={estilosBoton("principal", "disabled:cursor-not-allowed disabled:opacity-60")}
                >
                  {estado === "guardando" ? p.perfil.guardando : p.perfil.guardar}
                </button>
                <span role="status" className="text-sm font-medium text-oscuro">
                  {estado === "guardado" && p.perfil.guardado}
                  {estado === "error" && p.perfil.error}
                </span>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}

// Abre la conexión con Supabase en el navegador (con la sesión de esta persona) y muestra el panel.
export default function PanelProfesional({
  lang,
  t,
  usuario,
  atenciones,
  especialidades,
  alSalir,
  alCrearPaciente,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  usuario: { id: string; correo: string };
  atenciones: Opcion[];
  especialidades: Opcion[];
  alSalir: () => void | Promise<void>;
  alCrearPaciente: AccionNuevoPaciente;
}) {
  const [sb, setSb] = useState<SupabaseClient | null>(null);
  useEffect(() => setSb(supabase()), []);
  if (!sb) return <p className="text-center text-texto/80">{t.cargando}</p>;
  return (
    <PanelProfesionalInterno
      lang={lang}
      t={t}
      sb={sb}
      usuario={usuario}
      rol="profesional"
      atenciones={atenciones}
      especialidades={especialidades}
      alSalir={alSalir}
      alCrearPaciente={alCrearPaciente}
    />
  );
}
