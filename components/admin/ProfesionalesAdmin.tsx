import { estilosBoton } from "@/components/Button";
import { decidirIncorporacion } from "@/lib/acciones-incorporacion";
import { resolverServicio } from "@/lib/acciones-servicios";
import { esMoneda, formatoMonto } from "@/lib/pagos/precios";
import type { Estudio } from "@/lib/profesional/incorporacion";
import { campoAdmin, etiquetaAdmin, tarjetaAdmin } from "@/lib/admin/comun";

export type ProfesionalFila = {
  id: string;
  nombre: string;
  correo: string;
  activo: boolean;
  incorporacion: {
    estado: string;
    formacion: string;
    pais_formacion: string;
    registro_numero: string;
    colegio: string;
    contacto_interno: string;
    otros_estudios: Estudio[];
    documento_nombre: string | null;
    condiciones_aceptadas_en: string | null;
    enviado_en: string | null;
  } | null;
  documentoUrl: string | null;
  moneda: string | null;
  servicios: { nombre: string; duracion: number; precio: number | null }[];
  propuestas: { id: string; nombre: string; duracion: number; precio: number; moneda: string; estado: string; precioPerfil?: number | null }[];
};

const ESTADOS: Record<string, string> = {
  invitado: "Invitado",
  en_construccion: "En construcción",
  en_revision: "En revisión",
  cambios: "Cambios solicitados",
  aprobado: "Aprobado",
};

const dinero = (n: number, moneda: string | null, lang: string) => (moneda && esMoneda(moneda) ? formatoMonto(n, moneda, lang) : `${n} ${moneda ?? ""}`.trim());

// Revisión de cada profesional: sus datos privados, su documento, sus servicios y los servicios
// adicionales que propuso (con Aceptar / Cancelar).
export default function ProfesionalesAdmin({ lista, lang }: { lista: ProfesionalFila[]; lang: string }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold text-oscuro">Profesionales</h2>
      <p className="text-sm text-texto/80">
        Aquí revisas a cada profesional: su formación, su documento, sus servicios y los servicios adicionales que propone. Los datos
        bancarios no se muestran aquí: están en la pestaña Pagos.
      </p>
      {lista.length === 0 && <p className="text-texto/80">Todavía no hay profesionales.</p>}
      {lista.map((p) => {
        const pendientes = p.propuestas.filter((x) => x.estado === "pendiente");
        const resueltas = p.propuestas.filter((x) => x.estado !== "pendiente");
        const inc = p.incorporacion;
        return (
          <div key={p.id} className={tarjetaAdmin}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-oscuro">{p.nombre}</h3>
              <span className="rounded-full bg-turquesa/20 px-3 py-0.5 text-xs font-semibold text-oscuro">
                {inc ? (ESTADOS[inc.estado] ?? inc.estado) : "Sin proceso de incorporación"}
              </span>
              {!p.activo && <span className="rounded-full bg-yellow-200 px-3 py-0.5 text-xs font-semibold text-yellow-900">Cuenta inactiva</span>}
              {pendientes.length > 0 && (
                <span className="rounded-full bg-naranja/30 px-3 py-0.5 text-xs font-semibold text-oscuro">
                  {pendientes.length} servicio{pendientes.length > 1 ? "s" : ""} por revisar
                </span>
              )}
            </div>
            <p className="text-sm text-texto/80">{p.correo}</p>

            {inc?.estado === "en_revision" && (
              <form action={decidirIncorporacion.bind(null, lang)} className="mt-4 flex flex-col gap-3 rounded-xl bg-turquesa/10 p-4">
                <input type="hidden" name="profesional" value={p.id} />
                <p className="text-sm font-bold text-oscuro">Este perfil está esperando tu decisión</p>
                <p className="text-xs text-texto/80">
                  Revisa abajo la formación, el documento y los servicios. Si apruebas, el profesional pasa a su panel completo. Si pides cambios,
                  verá tu nota y podrá corregir y volver a enviar.
                </p>
                <label className={etiquetaAdmin}>
                  Nota para el profesional (solo si pides cambios)
                  <textarea name="nota" rows={2} maxLength={1000} className={campoAdmin} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" name="decision" value="aprobar" className={estilosBoton("principal", "py-2")}>
                    Aprobar perfil
                  </button>
                  <button type="submit" name="decision" value="cambios" className={estilosBoton("contorno", "py-2")}>
                    Pedir cambios
                  </button>
                </div>
              </form>
            )}

            {pendientes.length > 0 && (
              <div className="mt-4 flex flex-col gap-2 rounded-xl bg-naranja/10 p-3">
                <p className="text-sm font-bold text-oscuro">Servicios adicionales por aprobar</p>
                {pendientes.map((s) => (
                  <form key={s.id} action={resolverServicio.bind(null, lang)} className="flex flex-col gap-3 rounded-lg bg-white p-3">
                    <input type="hidden" name="propuesta" value={s.id} />
                    <div className="grid gap-3 sm:grid-cols-[2fr_6rem_8rem_7rem]">
                      <label className={etiquetaAdmin}>
                        Nombre
                        <input name="nombre" defaultValue={s.nombre} required minLength={2} maxLength={80} className={campoAdmin} />
                      </label>
                      <label className={etiquetaAdmin}>
                        Minutos
                        <input name="duracion" type="number" min={5} max={480} step={5} defaultValue={s.duracion} required className={campoAdmin} />
                      </label>
                      <label className={etiquetaAdmin}>
                        Costo
                        <input name="precio" inputMode="decimal" defaultValue={String(s.precio)} required className={campoAdmin} />
                      </label>
                      <label className={etiquetaAdmin}>
                        Moneda
                        <select name="moneda" defaultValue={s.moneda} className={campoAdmin}>
                          {["COP", "AUD", "USD"].map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <p className="text-xs text-texto/80">
                      Puedes corregirlo antes de aceptar: el profesional lo verá tal como lo dejes.
                      {s.precioPerfil != null && ` Su perfil está en ${p.moneda}: si no cambias la moneda, se agregará como ${dinero(s.precioPerfil, p.moneda, lang)} (tasa de hoy).`}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" name="decision" value="aprobar" className={estilosBoton("principal", "py-2")}>
                        Aceptar
                      </button>
                      <button type="submit" name="decision" value="cancelar" formNoValidate className={estilosBoton("contorno", "py-2")}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                ))}
              </div>
            )}

            <details className="mt-4">
              <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-azul px-4 text-sm font-semibold text-azul hover:bg-azul/10">
                Ver formación, documento y servicios
              </summary>
              <div className="mt-3 flex flex-col gap-4 text-sm">
                {inc ? (
                  <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                    {(
                      [
                        ["Título y universidad", inc.formacion],
                        ["País de la formación", inc.pais_formacion],
                        ["Registro profesional", inc.registro_numero],
                        ["Colegio o entidad", inc.colegio],
                        ["Contacto interno", inc.contacto_interno],
                        ["Condiciones aceptadas", inc.condiciones_aceptadas_en ? new Date(inc.condiciones_aceptadas_en).toLocaleDateString(lang === "es" ? "es" : "en") : "No"],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k}>
                        <dt className="font-semibold text-oscuro">{k}</dt>
                        <dd className="text-texto/90">{v || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-texto/80">Esta cuenta no pasó por la incorporación por enlace.</p>
                )}
                {inc && (
                  <div>
                    <p className="font-semibold text-oscuro">Documento de formación y registro</p>
                    {p.documentoUrl ? (
                      <a href={p.documentoUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-azul hover:underline">
                        Abrir {inc.documento_nombre || "documento"} (el enlace dura 5 minutos)
                      </a>
                    ) : (
                      <p className="text-texto/80">No subió documento.</p>
                    )}
                  </div>
                )}
                {inc && inc.otros_estudios.length > 0 && (
                  <div>
                    <p className="font-semibold text-oscuro">Otros estudios</p>
                    <ul className="list-disc pl-5 text-texto/90">
                      {inc.otros_estudios.map((e, i) => (
                        <li key={i}>
                          {e.titulo}
                          {e.institucion ? ` · ${e.institucion}` : ""}
                          {e.anio ? ` · ${e.anio}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <p className="font-semibold text-oscuro">Servicios en su perfil</p>
                  {p.servicios.length === 0 ? (
                    <p className="text-texto/80">Ninguno todavía.</p>
                  ) : (
                    <ul className="list-disc pl-5 text-texto/90">
                      {p.servicios.map((s, i) => (
                        <li key={i}>
                          {s.nombre} · {s.duracion} min{s.precio != null ? ` · ${dinero(s.precio, p.moneda, lang)}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {resueltas.length > 0 && (
                  <div>
                    <p className="font-semibold text-oscuro">Propuestas resueltas</p>
                    <ul className="list-disc pl-5 text-texto/90">
                      {resueltas.map((s) => (
                        <li key={s.id}>
                          {s.nombre} · {dinero(s.precio, s.moneda, lang)} — {s.estado === "aprobado" ? "aceptado" : "cancelado"}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          </div>
        );
      })}
    </section>
  );
}
