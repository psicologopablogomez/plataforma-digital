"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dictionary, Locale } from "@/lib/i18n";
import { estilosBoton } from "./Button";

type Pestana = "calendario" | "pacientes" | "perfil";
type Opcion = { id: string; texto: string };
type Persona = { nombre: string | null; correo: string } | null;
type Cita = { id: string; inicio: string; fin: string; tipo: string; estado: string; paciente: Persona };
type Asignado = { creado_en: string; paciente: Persona };

const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";
const URL_CAL = "https://app.cal.com/availability";

const mismoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// Panel de profesionales (y del superadministrador): calendario, pacientes asignados y perfil.
export default function PanelProfesional({
  lang,
  t,
  sb,
  usuario,
  rol,
  atenciones,
  especialidades,
  alSalir,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  sb: SupabaseClient;
  usuario: { id: string; correo: string };
  rol: "profesional" | "superadministrador";
  atenciones: Opcion[];
  especialidades: Opcion[];
  alSalir: () => void;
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
      .select("id, inicio, fin, tipo, estado, paciente:perfiles!paciente_id(nombre, correo)")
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
  }, [sb, usuario.id, desde, hasta]);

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
  const [errorPacientes, setErrorPacientes] = useState(false);
  useEffect(() => {
    let activo = true;
    sb.from("asignaciones")
      .select("creado_en, paciente:perfiles!paciente_id(nombre, correo)")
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
  }, [sb, usuario.id]);

  // ---------------- Mi perfil ----------------
  const [nombre, setNombre] = useState("");
  const [misAtenciones, setMisAtenciones] = useState<string[]>([]);
  const [misAreas, setMisAreas] = useState<string[]>([]);
  const [perfilListo, setPerfilListo] = useState(false);
  const [estado, setEstado] = useState<"" | "guardando" | "guardado" | "error">("");

  useEffect(() => {
    let activo = true;
    Promise.all([
      sb.from("perfiles").select("nombre").eq("id", usuario.id).maybeSingle(),
      sb.from("perfiles_profesionales").select("atenciones, especialidades").eq("id", usuario.id).maybeSingle(),
    ]).then(([a, b]) => {
      if (!activo) return;
      setNombre((a.data?.nombre as string | null) ?? "");
      setMisAtenciones((b.data?.atenciones as string[] | undefined) ?? []);
      setMisAreas((b.data?.especialidades as string[] | undefined) ?? []);
      setPerfilListo(true);
    });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id]);

  const alternar = (lista: string[], id: string) =>
    lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id];

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setEstado("guardando");
    const a = await sb.from("perfiles").update({ nombre: nombre.trim() || null }).eq("id", usuario.id);
    const b = await sb.from("perfiles_profesionales").upsert({
      id: usuario.id,
      atenciones: misAtenciones,
      especialidades: misAreas,
      actualizado_en: new Date().toISOString(),
    });
    setEstado(a.error || b.error ? "error" : "guardado");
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
                  <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-oscuro/10 pb-2">
                    <span className="font-semibold capitalize text-oscuro">
                      {fechaCorta(c.inicio)} · {hora(c.inicio)}–{hora(c.fin)}
                    </span>
                    <span className="text-texto/80">{nombreDe(c.paciente)}</span>
                  </li>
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
                  <li key={a.paciente?.correo ?? a.creado_en} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-oscuro/10 pb-3">
                    <span>
                      <span className="block font-semibold text-oscuro">{nombreDe(a.paciente)}</span>
                      {a.paciente?.nombre && <span className="text-sm text-texto/80">{a.paciente.correo}</span>}
                    </span>
                    <span className="text-sm text-texto/70">
                      {p.pacientes.desde}{" "}
                      {new Date(a.creado_en).toLocaleDateString(idioma, { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  </li>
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

              <fieldset>
                <legend className="font-bold text-oscuro">{p.perfil.atencionesTitulo}</legend>
                <p className="mt-1 text-sm text-texto/80">{p.perfil.atencionesAyuda}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {atenciones.map((o) => (
                    <label key={o.id} className="flex min-h-11 items-center gap-3 rounded-xl border border-oscuro/15 px-3 hover:border-azul hover:bg-azul/5">
                      <input
                        type="checkbox"
                        checked={misAtenciones.includes(o.id)}
                        onChange={() => setMisAtenciones(alternar(misAtenciones, o.id))}
                        className="h-5 w-5 accent-azul"
                      />
                      {o.texto}
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="font-bold text-oscuro">{p.perfil.especialidadesTitulo}</legend>
                <p className="mt-1 text-sm text-texto/80">{p.perfil.especialidadesAyuda}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {especialidades.map((o) => (
                    <label key={o.id} className="flex min-h-11 items-center gap-3 rounded-xl border border-oscuro/15 px-3 py-1 hover:border-azul hover:bg-azul/5">
                      <input
                        type="checkbox"
                        checked={misAreas.includes(o.id)}
                        onChange={() => setMisAreas(alternar(misAreas, o.id))}
                        className="h-5 w-5 shrink-0 accent-azul"
                      />
                      {o.texto}
                    </label>
                  ))}
                </div>
              </fieldset>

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
