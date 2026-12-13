"use client";

import { useMemo, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { fusionarOtras, idPropia, type Opcion } from "@/lib/opciones";
import { enlaceValido } from "@/lib/profesional/datos";
import { DIAS, type ContextoPanel, type DiaSemana, type Franja, type Horario, type PerfilPro, type Servicio } from "@/lib/profesional/tipos";
import { formatoHoraTexto, zonaDelNavegador, zonasDisponibles } from "@/lib/profesional/zona";
import GrupoOpciones from "./GrupoOpciones";
import { botonChico, campo, etiqueta, tarjeta } from "./estilos";

const IDIOMAS: [string, string][] = [
  ["es", "Español"],
  ["en", "English"],
  ["pt", "Português"],
  ["fr", "Français"],
  ["de", "Deutsch"],
  ["it", "Italiano"],
];
const MONEDAS = ["USD", "EUR", "COP", "MXN", "ARS", "CLP", "PEN", "BRL", "GBP", "CAD"];
const HORAS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const BUCKET = "fotos-profesionales";
const TIPOS_FOTO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

type ServicioForm = { nombre: string; duracion: string; precio: string };

// Mi perfil: lo que ven los pacientes (foto, presentación, servicios, etiquetas) y lo que organiza la agenda
// (zona horaria, idiomas, moneda, horario disponible, enlace de Meet).
export default function SeccionPerfil({
  ctx,
  perfil,
  nombre: nombreInicial,
  atenciones,
  especialidades,
  alGuardar,
}: {
  ctx: ContextoPanel;
  perfil: PerfilPro;
  nombre: string;
  atenciones: Opcion[];
  especialidades: Opcion[];
  alGuardar: (perfil: PerfilPro, nombre: string) => void;
}) {
  const { t, sb, usuario } = ctx;
  const tp = t.perfil;
  const [nombre, setNombre] = useState(nombreInicial);
  const [presentacion, setPresentacion] = useState(perfil.presentacion);
  const [servicios, setServicios] = useState<ServicioForm[]>(
    perfil.servicios.map((s) => ({ nombre: s.nombre, duracion: String(s.duracion), precio: s.precio == null ? "" : String(s.precio) })),
  );
  const [zona, setZona] = useState(perfil.zona_horaria ?? zonaDelNavegador());
  const [idiomas, setIdiomas] = useState<string[]>(perfil.idiomas);
  const [moneda, setMoneda] = useState(perfil.moneda);
  const [horario, setHorario] = useState<Horario>(perfil.horario);
  const [meet, setMeet] = useState(perfil.enlace_meet ?? "");
  const [misAtenciones, setMisAtenciones] = useState(perfil.atenciones);
  const [misAreas, setMisAreas] = useState(perfil.especialidades);
  const [atencionesPropias, setAtencionesPropias] = useState(perfil.atenciones_otras);
  const [areasPropias, setAreasPropias] = useState(perfil.especialidades_otras);
  const [abiertoAt, setAbiertoAt] = useState(false);
  const [abiertoAr, setAbiertoAr] = useState(false);
  const [textoAt, setTextoAt] = useState("");
  const [textoAr, setTextoAr] = useState("");
  const [estado, setEstado] = useState<"" | "guardando" | "guardado" | "error">("");
  const [mensajeError, setMensajeError] = useState("");

  const [fotoRuta, setFotoRuta] = useState(perfil.foto_ruta);
  const [fotoEstado, setFotoEstado] = useState<"" | "subiendo" | "ok" | "tipo" | "grande" | "error">("");
  const zonas = useMemo(() => {
    const l = zonasDisponibles();
    return l.includes(zona) ? l : [zona, ...l];
  }, [zona]);

  const urlFoto = fotoRuta ? sb.storage.from(BUCKET).getPublicUrl(fotoRuta).data.publicUrl : null;

  async function subirFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    const ext = TIPOS_FOTO[archivo.type];
    if (!ext) return setFotoEstado("tipo");
    if (archivo.size > 2 * 1024 * 1024) return setFotoEstado("grande");
    setFotoEstado("subiendo");
    const ruta = `${usuario.id}/${Date.now()}.${ext}`;
    const subida = await sb.storage.from(BUCKET).upload(ruta, archivo, { contentType: archivo.type, upsert: false });
    if (subida.error) return setFotoEstado("error");
    const { data, error } = await sb
      .from("perfiles_profesionales")
      .upsert({ id: usuario.id, foto_ruta: ruta, actualizado_en: new Date().toISOString() })
      .select("id");
    if (error || !data?.length) {
      await sb.storage.from(BUCKET).remove([ruta]);
      return setFotoEstado("error");
    }
    if (fotoRuta) await sb.storage.from(BUCKET).remove([fotoRuta]);
    setFotoRuta(ruta);
    setFotoEstado("ok");
    alGuardar({ ...perfil, foto_ruta: ruta }, nombre);
  }

  async function quitarFoto() {
    if (!fotoRuta) return;
    setFotoEstado("subiendo");
    const { error } = await sb
      .from("perfiles_profesionales")
      .update({ foto_ruta: null, actualizado_en: new Date().toISOString() })
      .eq("id", usuario.id);
    if (error) return setFotoEstado("error");
    await sb.storage.from(BUCKET).remove([fotoRuta]);
    setFotoRuta(null);
    setFotoEstado("");
    alGuardar({ ...perfil, foto_ruta: null }, nombre);
  }

  function cambiarFranja(dia: DiaSemana, i: number, cambio: Partial<Franja>) {
    setHorario((h) => ({ ...h, [dia]: (h[dia] ?? []).map((f, j) => (j === i ? { ...f, ...cambio } : f)) }));
  }
  const agregarFranja = (dia: DiaSemana) =>
    setHorario((h) => ({ ...h, [dia]: [...(h[dia] ?? []), { desde: "09:00", hasta: "13:00" }] }));
  const quitarFranja = (dia: DiaSemana, i: number) =>
    setHorario((h) => ({ ...h, [dia]: (h[dia] ?? []).filter((_, j) => j !== i) }));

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
    setMensajeError("");

    // Servicios
    const serviciosLimpios: Servicio[] = [];
    for (const s of servicios) {
      if (!s.nombre.trim() && !s.duracion && !s.precio) continue;
      const duracion = Number(s.duracion);
      const precio = s.precio.trim() === "" ? null : Number(s.precio.replace(",", "."));
      if (!s.nombre.trim() || !Number.isInteger(duracion) || duracion < 5 || duracion > 480 || (precio !== null && !(precio >= 0))) {
        setMensajeError(tp.errorServicios);
        return setEstado("error");
      }
      serviciosLimpios.push({ nombre: s.nombre.trim().slice(0, 80), duracion, precio });
    }

    // Horario: cada franja debe terminar después de empezar; se ordenan y se descartan las vacías
    const horarioLimpio: Horario = {};
    for (const d of DIAS) {
      const franjas = [...(horario[d] ?? [])].sort((a, b) => a.desde.localeCompare(b.desde));
      if (franjas.some((f) => f.hasta <= f.desde)) {
        setMensajeError(tp.errorHorario);
        return setEstado("error");
      }
      if (franjas.length) horarioLimpio[d] = franjas;
    }

    if (!enlaceValido(meet.trim())) {
      setMensajeError(tp.errorMeet);
      return setEstado("error");
    }

    setEstado("guardando");
    const at = fusionarOtras(atencionesPropias, misAtenciones, abiertoAt ? textoAt : "", atenciones);
    const ar = fusionarOtras(areasPropias, misAreas, abiertoAr ? textoAr : "", especialidades);
    const nuevo: PerfilPro = {
      foto_ruta: fotoRuta,
      presentacion: presentacion.trim().slice(0, 1500),
      servicios: serviciosLimpios,
      zona_horaria: zona,
      idiomas,
      moneda,
      horario: horarioLimpio,
      enlace_meet: meet.trim() || null,
      atenciones: at.marcadas,
      especialidades: ar.marcadas,
      atenciones_otras: at.propias,
      especialidades_otras: ar.propias,
    };
    const a = await sb.from("perfiles").update({ nombre: nombre.trim() || null }).eq("id", usuario.id);
    const b = await sb.from("perfiles_profesionales").upsert({
      id: usuario.id,
      ...nuevo,
      actualizado_en: new Date().toISOString(),
    });
    if (a.error || b.error) {
      setMensajeError(tp.error);
      return setEstado("error");
    }
    setMisAtenciones(at.marcadas);
    setMisAreas(ar.marcadas);
    setAtencionesPropias(at.propias);
    setAreasPropias(ar.propias);
    setTextoAt("");
    setTextoAr("");
    setAbiertoAt(false);
    setAbiertoAr(false);
    setHorario(horarioLimpio);
    setPresentacion(nuevo.presentacion);
    setEstado("guardado");
    alGuardar(nuevo, nombre.trim());
  }

  const alternarIdioma = (id: string) =>
    setIdiomas((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const caja =
    "flex min-h-11 items-center gap-3 rounded-xl border border-oscuro/15 px-3 py-1 hover:border-azul hover:bg-azul/5";

  return (
    <form onSubmit={guardar} className="flex flex-col gap-6">
      <div className={tarjeta + " flex flex-col gap-4"}>
        <h3 className="text-xl font-bold text-oscuro">{tp.titulo}</h3>

        <div className="flex flex-wrap items-center gap-4">
          {urlFoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urlFoto} alt={tp.fotoAlt} className="h-24 w-24 rounded-full object-cover" />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-24 w-24 items-center justify-center rounded-full bg-azul/15 text-3xl font-bold text-oscuro"
            >
              {(nombre.trim() || usuario.correo).charAt(0).toUpperCase()}
            </span>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-oscuro">{tp.foto}</p>
            <div className="flex flex-wrap gap-2">
              <label className={botonChico + " inline-flex cursor-pointer items-center"}>
                {urlFoto ? tp.cambiarFoto : tp.subirFoto}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={subirFoto} className="sr-only" />
              </label>
              {urlFoto && (
                <button type="button" onClick={quitarFoto} className={botonChico}>
                  {tp.quitarFoto}
                </button>
              )}
            </div>
            <p role="status" className="text-xs text-texto/70">
              {fotoEstado === "subiendo"
                ? tp.fotoSubiendo
                : fotoEstado === "ok"
                  ? tp.fotoGuardada
                  : fotoEstado === "tipo"
                    ? tp.fotoTipo
                    : fotoEstado === "grande"
                      ? tp.fotoGrande
                      : fotoEstado === "error"
                        ? tp.fotoError
                        : tp.fotoAyuda}
            </p>
          </div>
        </div>

        <label className={etiqueta}>
          {tp.nombre}
          <input type="text" autoComplete="name" value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
        </label>

        <label className={etiqueta}>
          {tp.presentacion}
          <textarea
            rows={5}
            maxLength={1500}
            value={presentacion}
            onChange={(e) => setPresentacion(e.target.value)}
            className={campo}
          />
          <span className="text-xs font-normal text-texto/70">
            {tp.presentacionAyuda} ({presentacion.length}/1500)
          </span>
        </label>
      </div>

      <div className={tarjeta + " flex flex-col gap-4"}>
        <h3 className="text-lg font-bold text-oscuro">{tp.servicios}</h3>
        <p className="text-sm text-texto/80">{tp.serviciosAyuda}</p>
        <ul className="flex flex-col gap-3">
          {servicios.map((s, i) => (
            <li key={i} className="grid gap-3 rounded-xl bg-fondo p-3 sm:grid-cols-[1fr_8rem_8rem_auto] sm:items-end">
              <label className={etiqueta}>
                {tp.servicioNombre}
                <input
                  type="text"
                  maxLength={80}
                  value={s.nombre}
                  onChange={(e) => setServicios((l) => l.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))}
                  className={campo}
                />
              </label>
              <label className={etiqueta}>
                {tp.servicioDuracion}
                <input
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={s.duracion}
                  onChange={(e) => setServicios((l) => l.map((x, j) => (j === i ? { ...x, duracion: e.target.value } : x)))}
                  className={campo}
                />
              </label>
              <label className={etiqueta}>
                {tp.servicioPrecio} ({moneda})
                <input
                  type="text"
                  inputMode="decimal"
                  value={s.precio}
                  onChange={(e) => setServicios((l) => l.map((x, j) => (j === i ? { ...x, precio: e.target.value } : x)))}
                  className={campo}
                />
              </label>
              <button type="button" onClick={() => setServicios((l) => l.filter((_, j) => j !== i))} className={botonChico}>
                {tp.quitarServicio}
              </button>
            </li>
          ))}
        </ul>
        {servicios.length < 20 && (
          <div>
            <button
              type="button"
              onClick={() => setServicios((l) => [...l, { nombre: "", duracion: "50", precio: "" }])}
              className={botonChico}
            >
              {tp.agregarServicio}
            </button>
          </div>
        )}
      </div>

      <div className={tarjeta + " flex flex-col gap-6"}>
        <GrupoOpciones
          titulo={tp.atencionesTitulo}
          ayuda={tp.atencionesAyuda}
          predefinidas={atenciones}
          propias={atencionesPropias}
          marcadas={misAtenciones}
          alCambiar={setMisAtenciones}
          alQuitarPropia={(x) => quitarPropia(x, atencionesPropias, misAtenciones, setAtencionesPropias, setMisAtenciones)}
          abierto={abiertoAt}
          alAbrir={setAbiertoAt}
          texto={textoAt}
          alTexto={setTextoAt}
          etiquetaOtras={tp.otrasEtiquetaAtenciones}
          ayudaOtras={tp.otrasAyuda}
          textoOtras={tp.otras}
          textoQuitar={tp.quitar}
        />
        <GrupoOpciones
          titulo={tp.especialidadesTitulo}
          ayuda={tp.especialidadesAyuda}
          predefinidas={especialidades}
          propias={areasPropias}
          marcadas={misAreas}
          alCambiar={setMisAreas}
          alQuitarPropia={(x) => quitarPropia(x, areasPropias, misAreas, setAreasPropias, setMisAreas)}
          abierto={abiertoAr}
          alAbrir={setAbiertoAr}
          texto={textoAr}
          alTexto={setTextoAr}
          etiquetaOtras={tp.otrasEtiqueta}
          ayudaOtras={tp.otrasAyuda}
          textoOtras={tp.otras}
          textoQuitar={tp.quitar}
        />
      </div>

      <div className={tarjeta + " flex flex-col gap-4"}>
        <h3 className="text-lg font-bold text-oscuro">{tp.atencion}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={etiqueta}>
            {tp.zona}
            <select value={zona} onChange={(e) => setZona(e.target.value)} className={campo}>
              {zonas.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </select>
            <span className="text-xs font-normal text-texto/70">{tp.zonaAyuda}</span>
          </label>
          <label className={etiqueta}>
            {tp.moneda}
            <select value={moneda} onChange={(e) => setMoneda(e.target.value)} className={campo}>
              {(MONEDAS.includes(moneda) ? MONEDAS : [moneda, ...MONEDAS]).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        </div>

        <fieldset>
          <legend className="font-bold text-oscuro">{tp.idiomas}</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {IDIOMAS.map(([id, texto]) => (
              <label key={id} className={caja}>
                <input
                  type="checkbox"
                  checked={idiomas.includes(id)}
                  onChange={() => alternarIdioma(id)}
                  className="h-5 w-5 shrink-0 accent-azul"
                />
                {texto}
              </label>
            ))}
          </div>
        </fieldset>

        <label className={etiqueta}>
          {tp.meet}
          <input
            type="url"
            inputMode="url"
            maxLength={300}
            placeholder="https://meet.google.com/…"
            value={meet}
            onChange={(e) => setMeet(e.target.value)}
            className={campo}
          />
          <span className="text-xs font-normal text-texto/70">{tp.meetAyuda}</span>
        </label>
      </div>

      <div className={tarjeta + " flex flex-col gap-4"}>
        <h3 className="text-lg font-bold text-oscuro">{tp.horario}</h3>
        <p className="text-sm text-texto/80">{tp.horarioAyuda}</p>
        <ul className="flex flex-col gap-3">
          {DIAS.map((d) => (
            <li key={d} className="flex flex-col gap-2 border-b border-oscuro/10 pb-3 last:border-b-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-oscuro">{tp.dias[d]}</span>
                <button type="button" onClick={() => agregarFranja(d)} className={botonChico}>
                  {tp.agregarFranja}
                </button>
              </div>
              {(horario[d] ?? []).length === 0 ? (
                <p className="text-sm text-texto/70">{tp.sinFranjas}</p>
              ) : (
                (horario[d] ?? []).map((f, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`${tp.dias[d]} ${tp.desde}`}
                      value={f.desde}
                      onChange={(e) => cambiarFranja(d, i, { desde: e.target.value })}
                      className={campo + " !w-auto"}
                    >
                      {HORAS.map((h) => (
                        <option key={h} value={h}>
                          {formatoHoraTexto(h, ctx.idioma)}
                        </option>
                      ))}
                    </select>
                    <span aria-hidden="true">–</span>
                    <select
                      aria-label={`${tp.dias[d]} ${tp.hasta}`}
                      value={f.hasta}
                      onChange={(e) => cambiarFranja(d, i, { hasta: e.target.value })}
                      className={campo + " !w-auto"}
                    >
                      {[...HORAS.slice(1), "23:59"].map((h) => (
                        <option key={h} value={h}>
                          {formatoHoraTexto(h, ctx.idioma)}
                        </option>
                      ))}
                    </select>
                    <button type="button" onClick={() => quitarFranja(d, i)} className={botonChico}>
                      {tp.quitarFranja}
                    </button>
                  </div>
                ))
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={estado === "guardando"}
          className={estilosBoton("principal", "disabled:cursor-not-allowed disabled:opacity-60")}
        >
          {estado === "guardando" ? tp.guardando : tp.guardar}
        </button>
        <span role="status" className="text-sm font-medium text-oscuro">
          {estado === "guardado" && tp.guardado}
          {estado === "error" && (mensajeError || tp.error)}
        </span>
      </div>
    </form>
  );
}
