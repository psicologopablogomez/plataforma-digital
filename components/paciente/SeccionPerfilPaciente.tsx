"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { estilosBoton } from "@/components/Button";
import { botonChico, campo, etiqueta, plantilla } from "@/components/profesional/estilos";
import SeccionClave from "@/components/profesional/SeccionClave";
import { VERSION_CONSENTIMIENTO, type ContextoPaciente, type PerfilPaciente } from "@/lib/paciente/tipos";
import { zonaDelNavegador, zonasDisponibles, zonaValida } from "@/lib/profesional/zona";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";

// Mi perfil: datos personales, idioma, zona horaria, consentimiento informado y contraseña.
export default function SeccionPerfilPaciente({
  ctx,
  perfil,
  alGuardar,
}: {
  ctx: ContextoPaciente;
  perfil: PerfilPaciente;
  alGuardar: (p: PerfilPaciente) => void;
}) {
  const { t, sb, usuario, lang } = ctx;
  const tp = t.perfil;
  const router = useRouter();
  const [nombre, setNombre] = useState(perfil.nombre ?? "");
  const [idioma, setIdioma] = useState<"es" | "en">(perfil.idioma);
  const [zona, setZona] = useState(perfil.zona_horaria && zonaValida(perfil.zona_horaria) ? perfil.zona_horaria : zonaDelNavegador());
  const [estado, setEstado] = useState<"" | "guardando" | "guardado" | "error">("");
  const zonas = useMemo(() => {
    const l = zonasDisponibles();
    return l.includes(zona) ? l : [zona, ...l];
  }, [zona]);

  const [acepto, setAcepto] = useState(false);
  const [estadoConsent, setEstadoConsent] = useState<"" | "guardando" | "error">("");

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setEstado("guardando");
    const { data, error } = await sb
      .from("perfiles")
      .update({ nombre: nombre.trim() || null, idioma, zona_horaria: zona })
      .eq("id", usuario.id)
      .select("id");
    if (error || !data?.length) return setEstado("error");
    setEstado("guardado");
    alGuardar({ ...perfil, nombre: nombre.trim() || null, idioma, zona_horaria: zona });
    if (idioma !== lang) router.replace(`/${idioma}/mi-espacio`);
  }

  async function aceptarConsentimiento() {
    setEstadoConsent("guardando");
    const { data, error } = await sb.rpc("aceptar_consentimiento", { version_texto: VERSION_CONSENTIMIENTO });
    if (error || !data) return setEstadoConsent("error");
    setEstadoConsent("");
    alGuardar({ ...perfil, consentimiento_en: data as string, consentimiento_version: VERSION_CONSENTIMIENTO });
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={guardar} className={tarjeta + " flex max-w-xl flex-col gap-4"}>
        <h3 className="text-lg font-bold text-oscuro">{tp.titulo}</h3>
        <label className={etiqueta}>
          {tp.nombre}
          <input type="text" autoComplete="name" maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
        </label>
        <label className={etiqueta}>
          {tp.correo}
          <input type="email" value={usuario.correo} readOnly className={campo + " bg-fondo"} />
          <span className="text-xs font-normal text-texto/70">{tp.correoAyuda}</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={etiqueta}>
            {tp.idioma}
            <select value={idioma} onChange={(e) => setIdioma(e.target.value as "es" | "en")} className={campo}>
              <option value="es">{tp.idiomas.es}</option>
              <option value="en">{tp.idiomas.en}</option>
            </select>
          </label>
          <label className={etiqueta}>
            {tp.zona}
            <select value={zona} onChange={(e) => setZona(e.target.value)} className={campo}>
              {zonas.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-texto/70">{tp.zonaAyuda}</p>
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
            {estado === "error" && tp.error}
          </span>
        </div>
      </form>

      <section className={tarjeta + " flex max-w-xl flex-col gap-3"}>
        <h3 className="text-lg font-bold text-oscuro">{tp.consentimiento.titulo}</h3>
        {perfil.consentimiento_en ? (
          <p className="rounded-xl bg-turquesa/15 p-3 text-sm font-medium text-oscuro">
            {plantilla(tp.consentimiento.aceptado, {
              fecha: new Date(perfil.consentimiento_en).toLocaleString(ctx.idioma, {
                timeZone: zona,
                day: "numeric",
                month: "long",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }),
              version: perfil.consentimiento_version ?? "",
            })}
          </p>
        ) : (
          <>
            <p className="text-sm text-texto/80">{tp.consentimiento.pendiente}</p>
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} className="mt-1 h-5 w-5 accent-azul" />
              <span>{tp.consentimiento.acepto}</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!acepto || estadoConsent === "guardando"}
                onClick={aceptarConsentimiento}
                className={estilosBoton("principal", "disabled:cursor-not-allowed disabled:opacity-60")}
              >
                {estadoConsent === "guardando" ? tp.consentimiento.guardando : tp.consentimiento.boton}
              </button>
              {estadoConsent === "error" && (
                <span role="alert" className="text-sm font-medium text-oscuro">
                  {tp.consentimiento.error}
                </span>
              )}
            </div>
          </>
        )}
        <a href={`/${lang}/consentimiento-informado`} target="_blank" rel="noopener noreferrer" className={botonChico + " inline-flex w-fit items-center"}>
          {tp.consentimiento.leer}
        </a>
      </section>

      <div className="flex flex-col gap-2">
        <SeccionClave sb={sb} correo={usuario.correo} t={t.clave} />
        <p className="max-w-md text-sm text-texto/80">{t.clave.olvido}</p>
      </div>
    </div>
  );
}
