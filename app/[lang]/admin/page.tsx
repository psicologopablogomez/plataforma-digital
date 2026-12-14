import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requerirRol, ROLES, type Rol } from "@/lib/auth";
import { cerrarSesion } from "@/lib/acciones";
import {
  actualizarCitaAdmin,
  crearAsignacion,
  crearCitaAdmin,
  editarPerfilAdmin,
  eliminarCitaAdmin,
  eliminarCuenta,
  guardarRoles,
  quitarAsignacion,
} from "@/lib/acciones-admin";
import { ESTADOS_CITA, ETIQUETA_ESTADO } from "@/lib/citas";
import { getDictionary, isLocale } from "@/lib/i18n";
import { tituloPagina } from "@/lib/metadata";
import { clienteServidor } from "@/lib/supabase/servidor";
import { estilosBoton } from "@/components/Button";
import SelectorVista from "@/components/SelectorVista";
import CampoFechaHora from "@/components/CampoFechaHora";
import OpcionesAdmin from "@/components/OpcionesAdmin";
import AgregarPersona from "@/components/AgregarPersona";
import AccionesCuenta from "@/components/AccionesCuenta";
import CambiarCorreo from "@/components/CambiarCorreo";
import { OtorgarSesiones, TipoCitaCal } from "@/components/AjustesReserva";
import PagosAdmin, { type PagoPorVerificar, type ReembolsoPendiente } from "@/components/PagosAdmin";
import { confirmarTransferencia, guardarDatosBancarios, rechazarTransferencia, reembolsarCita, verComprobante } from "@/lib/acciones-pagos-admin";
import { guardarTipoCitaCal, otorgarSesiones } from "@/lib/acciones-saldo";
import { cambiarActivo, cambiarCorreo, crearCuentaAdmin, restablecerClave } from "@/lib/acciones-cuentas";
import { opcionesDelCatalogo } from "@/lib/opciones";

export function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return tituloPagina(params, (t) => t.miEspacio.roles.superadministrador, {
    robots: { index: false, follow: false },
  } satisfies Metadata);
}

const campo =
  "min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-5 shadow-sm";

type Perfil = {
  id: string;
  correo: string;
  nombre: string | null;
  rol_principal: Rol;
  roles_adicionales: Rol[];
  activo: boolean;
};

const AVISOS: Record<string, string> = {
  roles: "Roles guardados.",
  eliminada: "Cuenta eliminada.",
  asignada: "Paciente asignado.",
  desvinculada: "Asignación quitada.",
  citaCreada: "Cita creada.",
  citaGuardada: "Cita guardada.",
  citaEliminada: "Cita eliminada.",
  cuentaCreada: "Invitación enviada. La persona recibirá un correo para elegir su contraseña.",
  perfilGuardado: "Perfil guardado.",
};

const roles = (p: Perfil) => [p.rol_principal, ...p.roles_adicionales];
const nombreDe = (p?: Perfil) => p?.nombre?.trim() || p?.correo || "—";

// Vista del superadministrador (panel en español, de uso interno). Capa 2: requerirRol. Capa 3: RLS
// y las funciones cambiar_roles / eliminar_usuario de Supabase. Todo se hace con la sesión de quien
// entra; no usa la llave secreta.
export default async function Admin({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ aviso?: string; detalle?: string }>;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const ctx = await requerirRol(lang, "superadministrador");
  const t = getDictionary(lang);
  const { aviso, detalle } = await searchParams;

  const sb = await clienteServidor();
  const [perfilesRes, asignRes, citasRes, proRes, calRes, lotesRes] = await Promise.all([
    sb!.from("perfiles").select("id, correo, nombre, rol_principal, roles_adicionales, activo").order("creado_en"),
    sb!.from("asignaciones").select("profesional_id, paciente_id, creado_en").order("creado_en", { ascending: false }),
    sb!
      .from("citas")
      .select("id, inicio, fin, estado, profesional_id, paciente_id")
      .order("inicio", { ascending: false })
      .limit(50),
    sb!.from("perfiles_profesionales").select("id, atenciones, especialidades, atenciones_otras, especialidades_otras"),
    sb!.from("profesionales_cal").select("profesional_id, event_type_id"),
    sb!.from("lotes_sesiones").select("paciente_id, total, usadas, vence_en"),
  ]);
  const calPorPro = new Map(((calRes.data ?? []) as { profesional_id: string; event_type_id: number }[]).map((c) => [c.profesional_id, c.event_type_id]));
  const ahoraIso = new Date().toISOString();
  const saldoPorPaciente = new Map<string, number>();
  for (const l of (lotesRes.data ?? []) as { paciente_id: string; total: number; usadas: number; vence_en: string | null }[]) {
    if (!l.vence_en || l.vence_en > ahoraIso) saldoPorPaciente.set(l.paciente_id, (saldoPorPaciente.get(l.paciente_id) ?? 0) + l.total - l.usadas);
  }
  // Pagos por verificar, reembolsos pendientes y datos bancarios (solo el superadministrador los puede leer).
  const [verifRes, reembRes, bancosRes] = await Promise.all([
    sb!.from("pagos").select("id, paciente_id, producto, sesiones, moneda, monto_total, referencia, comprobante_ruta").eq("estado", "verificando").order("creado_en"),
    sb!.from("citas").select("id, paciente_id, inicio, lote_id").eq("reembolso_estado", "pendiente").order("inicio"),
    sb!.from("datos_bancarios").select("pais, texto"),
  ]);
  const lotesReemb = (reembRes.data ?? []).map((c) => c.lote_id).filter(Boolean) as string[];
  const { data: lotesData } = lotesReemb.length
    ? await sb!.from("lotes_sesiones").select("id, referencia").in("id", lotesReemb)
    : { data: [] as { id: string; referencia: string | null }[] };
  const refsPago = (lotesData ?? []).map((l) => l.referencia).filter((r): r is string => Boolean(r) && /^[0-9a-f-]{36}$/.test(r as string));
  const { data: pagosReemb } = refsPago.length
    ? await sb!.from("pagos").select("id, metodo, stripe_payment_intent").in("id", refsPago)
    : { data: [] as { id: string; metodo: string; stripe_payment_intent: string | null }[] };
  const catalogo = opcionesDelCatalogo(t);
  type PerfilPro = { id: string; atenciones: string[]; especialidades: string[]; atenciones_otras: string[]; especialidades_otras: string[] };
  const proPorId = new Map(((proRes.data ?? []) as PerfilPro[]).map((x) => [x.id, x]));
  const perfiles = (perfilesRes.data ?? []) as Perfil[];
  const porId = new Map(perfiles.map((p) => [p.id, p]));
  const asignaciones = asignRes.data ?? [];
  const citas = citasRes.data ?? [];
  const profesionales = perfiles.filter((p) => roles(p).includes("profesional"));
  const pacientes = perfiles.filter((p) => roles(p).includes("paciente"));
  const fecha = (iso: string) =>
    new Date(iso).toLocaleString(lang === "es" ? "es" : "en", { dateStyle: "medium", timeStyle: "short" });
  const nombrePac = (id: string) => nombreDe(porId.get(id));
  const porVerificar: PagoPorVerificar[] = (verifRes.data ?? []).map((p) => ({
    id: p.id as string,
    paciente: nombrePac(p.paciente_id as string),
    producto: p.producto as string,
    sesiones: p.sesiones as number,
    moneda: p.moneda as PagoPorVerificar["moneda"],
    monto: Number(p.monto_total),
    referencia: p.referencia as string,
    tieneComprobante: Boolean(p.comprobante_ruta),
  }));
  const reembolsos: ReembolsoPendiente[] = (reembRes.data ?? []).map((c) => {
    const lote = (lotesData ?? []).find((l) => l.id === c.lote_id);
    const pago = (pagosReemb ?? []).find((p) => p.id === lote?.referencia);
    return {
      id: c.id as string,
      paciente: nombrePac(c.paciente_id as string),
      cuando: fecha(c.inicio as string),
      origen: pago?.metodo === "stripe" && pago.stripe_payment_intent ? "stripe" : "manual",
    };
  });
  const bancos = { CO: "", AU: "", ...Object.fromEntries((bancosRes.data ?? []).map((x) => [x.pais as string, x.texto as string])) };
  const hayError = perfilesRes.error || asignRes.error || citasRes.error || proRes.error;

  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
      <h1 className="mb-8 text-center font-editorial text-3xl text-oscuro sm:text-5xl">
        {t.miEspacio.roles.superadministrador}
      </h1>
      <SelectorVista lang={lang} t={t.miEspacio} roles={ctx.roles} actual="superadministrador" />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-texto/80">
          {ctx.nombre?.trim() ? `${ctx.nombre.trim()} · ${ctx.correo}` : ctx.correo}
        </p>
        <form action={cerrarSesion.bind(null, lang)}>
          <button type="submit" className="min-h-11 text-sm font-semibold text-azul hover:text-oscuro hover:underline">
            {t.miEspacio.salir}
          </button>
        </form>
      </div>

      {aviso && (
        <p
          role={aviso === "error" ? "alert" : "status"}
          className={`mb-6 rounded-xl p-3 text-sm font-medium text-oscuro ${aviso === "error" ? "bg-[#d64545]/10" : "bg-turquesa/20"}`}
        >
          {aviso === "error" ? `No se pudo completar: ${detalle ?? "error desconocido."}` : (AVISOS[aviso] ?? "")}
        </p>
      )}
      {hayError && (
        <p role="alert" className="mb-6 rounded-xl bg-[#d64545]/10 p-3 text-sm font-medium text-oscuro">
          No pudimos cargar algunos datos. Recarga la página en un momento.
        </p>
      )}

      {/* ---------- Personas y roles ---------- */}
      <section className="mb-10 flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Personas y roles</h2>
        <p className="text-sm text-texto/80">
          Cambia el rol principal y los roles adicionales. No puedes cambiar ni eliminar tu propia cuenta.
          Eliminar una cuenta borra también sus asignaciones y sus citas, y no se puede deshacer.
        </p>

        <AgregarPersona
          accion={crearCuentaAdmin.bind(null, lang)}
          roles={ROLES.map((r) => ({ id: r, etiqueta: t.miEspacio.roles[r] }))}
          t={t.miEspacio.cuentas}
        />
        {perfiles.map((p) => {
          const esYo = p.id === ctx.id;
          return (
            <div key={p.id} className={tarjeta}>
              <p className="font-semibold text-oscuro">
                {nombreDe(p)}
                {esYo && <span className="ml-2 rounded-full bg-turquesa/20 px-2 py-0.5 text-xs">tú</span>}
                {!p.activo && (
                  <span className="ml-2 rounded-full bg-yellow-200 px-2 py-0.5 text-xs font-semibold text-yellow-900">
                    {t.miEspacio.cuentas.inactiva}
                  </span>
                )}
              </p>
              <p className="text-sm text-texto/80">{p.correo}</p>
              {esYo ? (
                <p className="mt-3 text-sm text-texto/80">
                  {roles(p).map((r) => t.miEspacio.roles[r]).join(" · ")}
                </p>
              ) : (
                <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <form action={guardarRoles.bind(null, lang)} className="flex flex-wrap items-end gap-4">
                    <input type="hidden" name="usuario" value={p.id} />
                    <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
                      Rol principal
                      <select name="principal" defaultValue={p.rol_principal} className={campo}>
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {t.miEspacio.roles[r]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <fieldset className="flex flex-col gap-1">
                      <legend className="text-sm font-semibold text-oscuro">Roles adicionales</legend>
                      <div className="flex flex-wrap gap-3">
                        {ROLES.map((r) => (
                          <label key={r} className="flex min-h-11 items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              name="adicionales"
                              value={r}
                              defaultChecked={p.roles_adicionales.includes(r)}
                              className="h-5 w-5 accent-azul"
                            />
                            {t.miEspacio.roles[r]}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <button type="submit" className={estilosBoton("principal", "py-2")}>
                      Guardar roles
                    </button>
                  </form>
                  <form action={eliminarCuenta.bind(null, lang)} className="flex flex-wrap items-center gap-3">
                    <input type="hidden" name="usuario" value={p.id} />
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" name="confirmo" value="si" required className="h-5 w-5 accent-azul" />
                      Confirmo que quiero eliminarla
                    </label>
                    <button type="submit" className={estilosBoton("contorno", "py-2")}>
                      Eliminar cuenta
                    </button>
                  </form>
                </div>
              )}
              {!esYo && (
                <div className="mt-4">
                  <AccionesCuenta
                    usuario={p.id}
                    activo={p.activo}
                    t={t.miEspacio.cuentas}
                    alRestablecer={restablecerClave.bind(null, lang)}
                    alCambiarActivo={cambiarActivo.bind(null, lang)}
                  />
                </div>
              )}
              {roles(p).includes("profesional") && (
                <div className="mt-3">
                  <TipoCitaCal profesional={p.id} actual={calPorPro.get(p.id) ?? null} alGuardar={guardarTipoCitaCal} />
                </div>
              )}
              {roles(p).includes("paciente") && (
                <div className="mt-3">
                  <p className="mb-2 text-sm text-texto/80">Sesiones disponibles: <span className="font-semibold text-oscuro">{saldoPorPaciente.get(p.id) ?? 0}</span></p>
                  <OtorgarSesiones paciente={p.id} alOtorgar={otorgarSesiones} />
                </div>
              )}
              {!esYo && (
                <div className="mt-3">
                  <CambiarCorreo
                    usuario={p.id}
                    correoActual={p.correo}
                    t={t.miEspacio.cuentas.correo}
                    tErrores={t.miEspacio.cuentas.errores}
                    alCambiar={cambiarCorreo.bind(null, lang)}
                  />
                </div>
              )}
              <details className="mt-4">
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-azul hover:text-oscuro hover:underline">
                  Editar perfil
                </summary>
                <form action={editarPerfilAdmin.bind(null, lang)} className="mt-3 flex flex-col gap-4">
                  <input type="hidden" name="usuario" value={p.id} />
                  <label className="flex max-w-md flex-col gap-1 text-sm font-semibold text-oscuro">
                    Nombre para mostrar
                    <input name="nombre" type="text" maxLength={120} defaultValue={p.nombre ?? ""} className={campo} />
                  </label>
                  {roles(p).includes("profesional") && (
                    <>
                      <input type="hidden" name="edita_opciones" value="si" />
                      <OpcionesAdmin
                        titulo="Atenciones que ofrece"
                        campoMarcadas="atenciones"
                        campoPropias="propias_atenciones"
                        campoOtras="otras_atenciones"
                        predefinidas={catalogo.atenciones}
                        propias={proPorId.get(p.id)?.atenciones_otras ?? []}
                        marcadas={proPorId.get(p.id)?.atenciones ?? []}
                      />
                      <OpcionesAdmin
                        titulo="Áreas de especialidad"
                        campoMarcadas="especialidades"
                        campoPropias="propias_especialidades"
                        campoOtras="otras_especialidades"
                        predefinidas={catalogo.especialidades}
                        propias={proPorId.get(p.id)?.especialidades_otras ?? []}
                        marcadas={proPorId.get(p.id)?.especialidades ?? []}
                      />
                    </>
                  )}
                  <button type="submit" className={estilosBoton("principal", "self-start py-2")}>
                    Guardar perfil
                  </button>
                </form>
              </details>
            </div>
          );
        })}
      </section>

      {/* ---------- Pagos ---------- */}
      <section className="mb-10 flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Pagos y reembolsos</h2>
        <PagosAdmin
          porVerificar={porVerificar}
          reembolsos={reembolsos}
          bancos={bancos}
          acciones={{
            confirmar: confirmarTransferencia,
            rechazar: rechazarTransferencia,
            ver: verComprobante,
            reembolsar: reembolsarCita,
            guardarBanco: guardarDatosBancarios,
          }}
        />
      </section>

      {/* ---------- Asignaciones ---------- */}
      <section className="mb-10 flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Pacientes asignados a profesionales</h2>
        <form action={crearAsignacion.bind(null, lang)} className={`${tarjeta} flex flex-wrap items-end gap-4`}>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Profesional
            <select name="profesional" required defaultValue="" className={campo}>
              <option value="" disabled>
                Elige…
              </option>
              {profesionales.map((p) => (
                <option key={p.id} value={p.id}>
                  {nombreDe(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Paciente
            <select name="paciente" required defaultValue="" className={campo}>
              <option value="" disabled>
                Elige…
              </option>
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>
                  {nombreDe(p)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={estilosBoton("principal", "py-2")}>
            Asignar
          </button>
        </form>
        <div className={tarjeta}>
          {asignaciones.length === 0 ? (
            <p className="text-texto/80">Todavía no hay asignaciones.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {asignaciones.map((a) => (
                <li
                  key={`${a.profesional_id}-${a.paciente_id}`}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-oscuro/10 pb-3"
                >
                  <span>
                    <span className="font-semibold text-oscuro">{nombreDe(porId.get(a.paciente_id))}</span>
                    <span className="text-texto/80"> con {nombreDe(porId.get(a.profesional_id))}</span>
                  </span>
                  <form action={quitarAsignacion.bind(null, lang)}>
                    <input type="hidden" name="profesional" value={a.profesional_id} />
                    <input type="hidden" name="paciente" value={a.paciente_id} />
                    <button type="submit" className="min-h-11 text-sm font-semibold text-azul hover:text-oscuro hover:underline">
                      Quitar
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* ---------- Citas ---------- */}
      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Citas</h2>
        <p className="text-sm text-texto/80">
          Crea, edita o elimina la cita de cualquier profesional. Para que un profesional pueda
          editar una cita suya, el paciente debe estar asignado a él.
        </p>
        <form action={crearCitaAdmin.bind(null, lang)} className={`${tarjeta} flex flex-wrap items-end gap-4`}>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Profesional
            <select name="profesional" required defaultValue="" className={campo}>
              <option value="" disabled>
                Elige…
              </option>
              {profesionales.map((p) => (
                <option key={p.id} value={p.id}>
                  {nombreDe(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Paciente
            <select name="paciente" required defaultValue="" className={campo}>
              <option value="" disabled>
                Elige…
              </option>
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>
                  {nombreDe(p)}
                </option>
              ))}
            </select>
          </label>
          <CampoFechaHora nombre="inicio" etiqueta="Fecha y hora" />
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Duración (min)
            <input name="minutos" type="number" required min={5} max={480} step={5} defaultValue={50} className={`${campo} w-28`} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Estado
            <select name="estado" defaultValue="programada" className={campo}>
              {ESTADOS_CITA.map((e) => (
                <option key={e} value={e}>
                  {ETIQUETA_ESTADO[e]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={estilosBoton("principal", "py-2")}>
            Crear cita
          </button>
        </form>

        <div className={tarjeta}>
          {citas.length === 0 ? (
            <p className="text-texto/80">Todavía no hay citas.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {citas.map((c) => (
                <li key={c.id} className="flex flex-col gap-3 border-b border-oscuro/10 pb-4">
                  <p className="text-texto/80">
                    <span className="font-semibold text-oscuro">{nombreDe(porId.get(c.paciente_id))}</span> con{" "}
                    {nombreDe(porId.get(c.profesional_id))}
                  </p>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                    <form action={actualizarCitaAdmin.bind(null, lang)} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={c.id} />
                      <CampoFechaHora nombre="inicio" etiqueta="Fecha y hora" inicial={c.inicio} />
                      <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
                        Duración (min)
                        <input
                          name="minutos"
                          type="number"
                          required
                          min={5}
                          max={480}
                          step={5}
                          defaultValue={Math.max(1, Math.round((new Date(c.fin).getTime() - new Date(c.inicio).getTime()) / 60000))}
                          className={`${campo} w-28`}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
                        Estado
                        <select name="estado" defaultValue={c.estado} className={campo}>
                          {ESTADOS_CITA.map((e) => (
                            <option key={e} value={e}>
                              {ETIQUETA_ESTADO[e]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button type="submit" className={estilosBoton("principal", "py-2")}>
                        Guardar
                      </button>
                    </form>
                    <form action={eliminarCitaAdmin.bind(null, lang)} className="flex flex-wrap items-center gap-3">
                      <input type="hidden" name="id" value={c.id} />
                      <label className="flex min-h-11 items-center gap-2 text-sm">
                        <input type="checkbox" name="confirmo" value="si" required className="h-5 w-5 accent-azul" />
                        Confirmo que quiero eliminarla
                      </label>
                      <button type="submit" className={estilosBoton("contorno", "py-2")}>
                        Eliminar
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
