import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirRol, ROLES } from "@/lib/auth";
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
import { invitarProfesional } from "@/lib/acciones-incorporacion";
import InvitarProfesional from "@/components/admin/InvitarProfesional";
import { convertir, esMoneda } from "@/lib/pagos/precios";
import { obtenerTasas } from "@/lib/pagos/tasas";
import ProfesionalesAdmin, { type ProfesionalFila } from "@/components/admin/ProfesionalesAdmin";
import { opcionesDelCatalogo } from "@/lib/opciones";
import Resumen from "@/components/admin/Resumen";
import PagosProfesionales from "@/components/admin/PagosProfesionales";
import SinIdentificar, { type SinIdentificarFila } from "@/components/admin/SinIdentificar";
import { estadoPaciente, ETIQUETA_PACIENTE, nombreDe, nombrePaciente, rolesDe, type Asignacion, type Perfil } from "@/lib/admin/comun";
import { REGLAS_PROVISIONALES } from "@/lib/admin/reglas";
import { claveDia, rangoDeDias, sumarDias, zonaValida } from "@/lib/profesional/zona";

export function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return tituloPagina(params, (t) => t.miEspacio.roles.superadministrador, {
    robots: { index: false, follow: false },
  } satisfies Metadata);
}

const campo =
  "min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-5 shadow-sm";

const AVISOS: Record<string, string> = {
  perfilAprobado: "Perfil aprobado. El profesional ya puede usar su panel completo.",
  perfilCambios: "Se pidieron cambios. El profesional verá tu nota y podrá volver a enviar.",
  roles: "Roles guardados.",
  eliminada: "Cuenta eliminada.",
  asignada: "Paciente asignado.",
  desvinculada: "Asignación quitada.",
  citaCreada: "Cita creada.",
  citaGuardada: "Cita guardada.",
  citaEliminada: "Cita eliminada.",
  cuentaCreada: "Invitación enviada. La persona recibirá un correo para elegir su contraseña.",
  perfilGuardado: "Perfil guardado.",
  servicioAprobado: "Servicio aprobado: ya aparece en los servicios del profesional.",
  servicioCancelado: "Servicio cancelado.",
};

const roles = rolesDe;

// Grupos de la pestaña Usuarios: "" = todos.
const GRUPOS_USUARIOS: [string, string][] = [
  ["", "Todos"],
  ["profesional", "Profesionales"],
  ["paciente", "Pacientes"],
  ["superadministrador", "Superadministradores"],
];

const PESTANAS = [
  ["resumen", "Resumen"],
  ["usuarios", "Usuarios"],
  ["profesionales", "Profesionales"],
  ["asignaciones", "Asignaciones"],
  ["citas", "Citas"],
  ["pagos", "Pagos"],
  ["reglas", "Reglas provisionales"],
] as const;
type Pestana = (typeof PESTANAS)[number][0];

const esFecha = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

type Busqueda = {
  tab?: string;
  aviso?: string;
  detalle?: string;
  q?: string;
  rol?: string;
  profesional?: string;
  paciente?: string;
  desde?: string;
  hasta?: string;
  estado?: string;
  pago?: string;
  sub?: string;
  mes?: string;
  comision?: string;
};

// Panel del superadministrador (en español, de uso interno). Capa 2: requerirRol. Capa 3: RLS
// y las funciones de la base de datos. Las lecturas se hacen con la sesión de quien entra.
// De los pacientes de otros profesionales solo se muestran nombre y estado; los chats y
// cuestionarios no los puede leer el superadministrador (lo impide la base de datos).
export default async function Admin({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Busqueda>;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const ctx = await requerirRol(lang, "superadministrador");
  const t = getDictionary(lang);
  const filtro = await searchParams;
  const { aviso, detalle } = filtro;
  const tab: Pestana = PESTANAS.some(([id]) => id === filtro.tab) ? (filtro.tab as Pestana) : "resumen";

  const sb = (await clienteServidor())!;
  const [perfilesRes, asignRes] = await Promise.all([
    sb.from("perfiles").select("id, correo, nombre, rol_principal, roles_adicionales, activo, zona_horaria").order("creado_en"),
    sb.from("asignaciones").select("profesional_id, paciente_id, creado_en, alta_en").order("creado_en", { ascending: false }),
  ]);
  const perfiles = (perfilesRes.data ?? []) as Perfil[];
  const porId = new Map(perfiles.map((p) => [p.id, p]));
  const asignaciones = (asignRes.data ?? []) as Asignacion[];
  const profesionales = perfiles.filter((p) => rolesDe(p).includes("profesional"));
  const pacientes = perfiles.filter((p) => rolesDe(p).includes("paciente"));
  const miZona = porId.get(ctx.id)?.zona_horaria;
  const tz = miZona && zonaValida(miZona) ? miZona : "America/Bogota";
  const nombrePac = (id: string) => nombrePaciente(porId.get(id), ctx.id, asignaciones);
  const fecha = (iso: string) =>
    new Date(iso).toLocaleString(lang === "es" ? "es" : "en", { dateStyle: "medium", timeStyle: "short", timeZone: tz });
  let hayError = Boolean(perfilesRes.error || asignRes.error);

  // ---------- Datos de cada pestaña ----------
  let usuariosVisibles: Perfil[] = [];
  let calPorPro = new Map<string, number>();
  type PerfilPro = { id: string; atenciones: string[]; especialidades: string[]; atenciones_otras: string[]; especialidades_otras: string[] };
  let proPorId = new Map<string, PerfilPro>();
  const catalogo = opcionesDelCatalogo(t);
  if (tab === "usuarios") {
    const [proRes, calRes] = await Promise.all([
      sb.from("perfiles_profesionales").select("id, atenciones, especialidades, atenciones_otras, especialidades_otras"),
      sb.from("profesionales_cal").select("profesional_id, event_type_id"),
    ]);
    hayError ||= Boolean(proRes.error || calRes.error);
    proPorId = new Map(((proRes.data ?? []) as PerfilPro[]).map((x) => [x.id, x]));
    calPorPro = new Map(((calRes.data ?? []) as { profesional_id: string; event_type_id: number }[]).map((c) => [c.profesional_id, c.event_type_id]));
    const q = (filtro.q ?? "").trim().toLowerCase();
    usuariosVisibles = perfiles.filter(
      (p) =>
        (!q || `${p.nombre ?? ""} ${p.correo}`.toLowerCase().includes(q)) &&
        (!filtro.rol || rolesDe(p).includes(filtro.rol as Perfil["rol_principal"])),
    );
  }

  let filasPro: ProfesionalFila[] = [];
  if (tab === "profesionales") {
    const ids = profesionales.map((p) => p.id);
    const [incRes, ppRes, propRes] = await Promise.all([
      sb.from("incorporacion_profesional").select("profesional_id, estado, formacion, pais_formacion, registro_numero, colegio, contacto_interno, otros_estudios, documento_ruta, documento_nombre, condiciones_aceptadas_en, enviado_en").in("profesional_id", ids),
      sb.from("perfiles_profesionales").select("id, moneda, servicios").in("id", ids),
      sb.from("servicios_propuestos").select("id, profesional_id, nombre, duracion, precio, moneda, estado").in("profesional_id", ids).order("creado_en", { ascending: false }),
    ]);
    hayError ||= Boolean(incRes.error || ppRes.error || propRes.error);
    type IncFila = NonNullable<ProfesionalFila["incorporacion"]> & { profesional_id: string; documento_ruta: string | null };
    const incPorId = new Map(((incRes.data ?? []) as IncFila[]).map((x) => [x.profesional_id, x]));
    const ppPorId = new Map(((ppRes.data ?? []) as { id: string; moneda: string; servicios: ProfesionalFila["servicios"] }[]).map((x) => [x.id, x]));
    const propuestas = (propRes.data ?? []) as (ProfesionalFila["propuestas"][number] & { profesional_id: string })[];
    const { tasas } = await obtenerTasas();
    filasPro = await Promise.all(
      profesionales.map(async (p) => {
        const inc = incPorId.get(p.id) ?? null;
        let documentoUrl: string | null = null;
        if (inc?.documento_ruta) {
          const firmada = await sb.storage.from("documentos-profesionales").createSignedUrl(inc.documento_ruta, 300);
          documentoUrl = firmada.data?.signedUrl ?? null;
        }
        return {
          id: p.id,
          nombre: nombreDe(p),
          correo: p.correo,
          activo: p.activo,
          incorporacion: inc,
          documentoUrl,
          moneda: ppPorId.get(p.id)?.moneda ?? null,
          servicios: ppPorId.get(p.id)?.servicios ?? [],
          propuestas: propuestas
            .filter((x) => x.profesional_id === p.id)
            .map((x) => {
              const mp = ppPorId.get(p.id)?.moneda ?? "";
              const precioPerfil = x.moneda !== mp && esMoneda(x.moneda) && esMoneda(mp) ? convertir(Number(x.precio), x.moneda, mp, tasas) : null;
              return { ...x, precio: Number(x.precio), precioPerfil };
            }),
        };
      }),
    );
    // Primero los que tienen algo por revisar.
    const pesoEstado = (f: ProfesionalFila) => f.propuestas.filter((x) => x.estado === "pendiente").length * 10 + (f.incorporacion?.estado === "en_revision" ? 5 : 0);
    filasPro.sort((x, y) => pesoEstado(y) - pesoEstado(x));
  }

  type CitaFila = { id: string; inicio: string; fin: string; estado: string; pago_estado: string; profesional_id: string; paciente_id: string };
  let citas: CitaFila[] = [];
  const desde = esFecha(filtro.desde);
  const hasta = esFecha(filtro.hasta);
  if (tab === "citas") {
    let c = sb.from("citas").select("id, inicio, fin, estado, pago_estado, profesional_id, paciente_id");
    if (filtro.profesional) c = c.eq("profesional_id", filtro.profesional);
    if (filtro.paciente) c = c.eq("paciente_id", filtro.paciente);
    if (filtro.estado && (ESTADOS_CITA as readonly string[]).includes(filtro.estado)) c = c.eq("estado", filtro.estado);
    if (filtro.pago === "pagado" || filtro.pago === "pendiente") c = c.eq("pago_estado", filtro.pago);
    const limite = (dia: string) => rangoDeDias(dia, sumarDias(dia, 1), tz).desde;
    if (desde) c = c.gte("inicio", limite(desde));
    if (hasta) c = c.lt("inicio", limite(sumarDias(hasta, 1)));
    const r = await c.order("inicio", { ascending: false }).limit(100);
    hayError ||= Boolean(r.error);
    citas = (r.data ?? []) as CitaFila[];
  }

  let porVerificar: PagoPorVerificar[] = [];
  let reembolsos: ReembolsoPendiente[] = [];
  let bancos = { CO: "", AU: "" };
  let sinIdentificar: SinIdentificarFila[] = [];
  const saldoPorPaciente = new Map<string, number>();
  const subPagos = filtro.sub === "profesionales" || filtro.sub === "pagar" ? filtro.sub : "pacientes";
  if (tab === "pagos" && subPagos === "pacientes") {
    const [verifRes, reembRes, bancosRes, sinRes, lotesRes] = await Promise.all([
      sb.from("pagos").select("id, paciente_id, producto, sesiones, moneda, monto_total, referencia, comprobante_ruta").eq("estado", "verificando").eq("metodo", "transferencia").order("creado_en"),
      sb.from("citas").select("id, paciente_id, inicio, lote_id").eq("reembolso_estado", "pendiente").order("inicio"),
      sb.from("datos_bancarios").select("pais, texto"),
      sb.from("pagos_sin_identificar").select("id, origen, monto, moneda, correo, nota, recibido_en").eq("estado", "pendiente").order("recibido_en"),
      sb.from("lotes_sesiones").select("paciente_id, total, usadas, vence_en"),
    ]);
    hayError ||= Boolean(verifRes.error || reembRes.error || bancosRes.error || sinRes.error || lotesRes.error);
    const ahoraIso = new Date().toISOString();
    for (const l of (lotesRes.data ?? []) as { paciente_id: string; total: number; usadas: number; vence_en: string | null }[]) {
      if (!l.vence_en || l.vence_en > ahoraIso) saldoPorPaciente.set(l.paciente_id, (saldoPorPaciente.get(l.paciente_id) ?? 0) + l.total - l.usadas);
    }
    const lotesReemb = (reembRes.data ?? []).map((c) => c.lote_id).filter(Boolean) as string[];
    const { data: lotesData } = lotesReemb.length
      ? await sb.from("lotes_sesiones").select("id, referencia").in("id", lotesReemb)
      : { data: [] as { id: string; referencia: string | null }[] };
    const refsPago = (lotesData ?? []).map((l) => l.referencia).filter((r): r is string => Boolean(r) && /^[0-9a-f-]{36}$/.test(r as string));
    const { data: pagosReemb } = refsPago.length
      ? await sb.from("pagos").select("id, metodo, stripe_payment_intent").in("id", refsPago)
      : { data: [] as { id: string; metodo: string; stripe_payment_intent: string | null }[] };
    porVerificar = (verifRes.data ?? []).map((p) => ({
      id: p.id as string,
      paciente: nombrePac(p.paciente_id as string),
      producto: p.producto as string,
      sesiones: p.sesiones as number,
      moneda: p.moneda as PagoPorVerificar["moneda"],
      monto: Number(p.monto_total),
      referencia: p.referencia as string,
      tieneComprobante: Boolean(p.comprobante_ruta),
    }));
    reembolsos = (reembRes.data ?? []).map((c) => {
      const lote = (lotesData ?? []).find((l) => l.id === c.lote_id);
      const pago = (pagosReemb ?? []).find((p) => p.id === lote?.referencia);
      return {
        id: c.id as string,
        paciente: nombrePac(c.paciente_id as string),
        cuando: fecha(c.inicio as string),
        origen: pago?.metodo === "stripe" && pago.stripe_payment_intent ? "stripe" : "manual",
      };
    });
    bancos = { ...bancos, ...Object.fromEntries((bancosRes.data ?? []).map((x) => [x.pais as string, x.texto as string])) };
    sinIdentificar = (sinRes.data ?? []).map((x) => ({
      id: x.id as string,
      origen: x.origen as "stripe" | "manual",
      monto: Number(x.monto),
      moneda: x.moneda as string,
      correo: x.correo as string | null,
      nota: x.nota as string | null,
      cuando: claveDia(x.recibido_en as string, tz),
    }));
  }
  const opcionesPaciente = pacientes.map((p) => ({ id: p.id, nombre: nombrePac(p.id) }));

  return (
    <main className="panel-ancho mx-auto max-w-7xl px-4 py-12 sm:py-16">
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

      <nav className="mb-8 flex flex-wrap gap-2" aria-label="Secciones del panel">
        {PESTANAS.map(([id, nombre]) => (
          <Link
            key={id}
            href={`/${lang}/admin?tab=${id}`}
            aria-current={tab === id ? "page" : undefined}
            className={
              tab === id
                ? "inline-flex min-h-11 items-center rounded-full bg-azul px-4 py-2 text-sm font-semibold text-white"
                : "inline-flex min-h-11 items-center rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
            }
          >
            {nombre}
          </Link>
        ))}
      </nav>

      {tab === "resumen" && <Resumen sb={sb} perfiles={perfiles} asignaciones={asignaciones} tz={tz} />}

      {tab === "usuarios" && (
      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Usuarios</h2>
        <p className="text-sm text-texto/80">
          Da de alta, cambia roles, restablece contraseñas y activa o desactiva cuentas. No puedes cambiar ni eliminar tu
          propia cuenta. Eliminar una cuenta borra también sus asignaciones y sus citas, y no se puede deshacer.
        </p>
        <InvitarProfesional accion={invitarProfesional.bind(null, lang)} />
        <AgregarPersona
          accion={crearCuentaAdmin.bind(null, lang)}
          roles={ROLES.map((r) => ({ id: r, etiqueta: t.miEspacio.roles[r] }))}
          t={t.miEspacio.cuentas}
        />
        <form method="get" className={`${tarjeta} flex flex-wrap items-end gap-3`}>
          <input type="hidden" name="tab" value="usuarios" />
          <label className="flex min-w-52 flex-1 flex-col gap-1 text-sm font-semibold text-oscuro">
            Buscar por nombre o correo
            <input name="q" defaultValue={filtro.q ?? ""} className={campo} />
          </label>
          {filtro.rol && <input type="hidden" name="rol" value={filtro.rol} />}
          <button type="submit" className={estilosBoton("contorno", "py-2")}>
            Filtrar
          </button>
        </form>
        <nav aria-label="Tipo de cuenta" className="flex flex-wrap gap-2">
          {GRUPOS_USUARIOS.map(([id, titulo]) => {
            const activa = (filtro.rol ?? "") === id;
            const n = id === "" ? perfiles.length : perfiles.filter((p) => p.rol_principal === id).length;
            const href = `?tab=usuarios${id ? `&rol=${id}` : ""}${filtro.q ? `&q=${encodeURIComponent(filtro.q)}` : ""}`;
            return (
              <Link
                key={id || "todos"}
                href={href}
                aria-current={activa ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
                  activa ? "border-azul bg-azul text-white" : "border-azul text-azul hover:bg-azul/10"
                }`}
              >
                {titulo} ({n})
              </Link>
            );
          })}
        </nav>
        {usuariosVisibles.length === 0 && <p className="text-texto/80">Nadie coincide con la búsqueda.</p>}
        {GRUPOS_USUARIOS.filter(([id]) => (filtro.rol ? id === filtro.rol : id !== "")).map(([grupo, titulo]) => {
          const lista = usuariosVisibles.filter((p) => Boolean(filtro.rol) || p.rol_principal === grupo);
          if (lista.length === 0) return null;
          return (
          <div key={grupo} className="flex flex-col gap-3">
            {!filtro.rol && <h3 className="mt-2 text-xl font-bold text-oscuro">{titulo} ({lista.length})</h3>}
        {lista.map((p) => {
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
              {rolesDe(p).includes("paciente") && (
                <p className="text-sm text-texto/80">Estado como paciente: <span className="font-semibold text-oscuro">{ETIQUETA_PACIENTE[estadoPaciente(p, asignaciones)]}</span></p>
              )}
              <details className="mt-3">
              <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-azul px-4 text-sm font-semibold text-azul hover:bg-azul/10">
                Gestionar cuenta
              </summary>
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
              </details>
            </div>
          );
        })}
          </div>
          );
        })}
      </section>
      )}

      {tab === "profesionales" && <ProfesionalesAdmin lista={filasPro} lang={lang} />}

      {tab === "asignaciones" && (
      <section className="flex flex-col gap-4">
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
                  {nombrePac(p.id)}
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
              {asignaciones.map((a) => {
                const p = porId.get(a.paciente_id);
                return (
                  <li
                    key={`${a.profesional_id}-${a.paciente_id}`}
                    className="flex flex-wrap items-center justify-between gap-3 border-b border-oscuro/10 pb-3"
                  >
                    <span>
                      <span className="font-semibold text-oscuro">{nombrePac(a.paciente_id)}</span>
                      <span className="text-texto/80"> con {nombreDe(porId.get(a.profesional_id))}</span>
                      <span className="ml-2 rounded-full bg-oscuro/10 px-2 py-0.5 text-xs font-semibold text-oscuro">
                        {a.alta_en ? "De alta" : p ? ETIQUETA_PACIENTE[estadoPaciente(p, asignaciones)] : "—"}
                      </span>
                    </span>
                    <form action={quitarAsignacion.bind(null, lang)}>
                      <input type="hidden" name="profesional" value={a.profesional_id} />
                      <input type="hidden" name="paciente" value={a.paciente_id} />
                      <button type="submit" className="min-h-11 text-sm font-semibold text-azul hover:text-oscuro hover:underline">
                        Quitar
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
      )}

      {tab === "citas" && (
      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Todas las citas</h2>
        <form method="get" className={`${tarjeta} flex flex-wrap items-end gap-3`}>
          <input type="hidden" name="tab" value="citas" />
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Profesional
            <select name="profesional" defaultValue={filtro.profesional ?? ""} className={campo}>
              <option value="">Todos</option>
              {profesionales.map((p) => (
                <option key={p.id} value={p.id}>
                  {nombreDe(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Paciente
            <select name="paciente" defaultValue={filtro.paciente ?? ""} className={campo}>
              <option value="">Todos</option>
              {opcionesPaciente.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Desde
            <input type="date" name="desde" defaultValue={desde} className={campo} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Hasta
            <input type="date" name="hasta" defaultValue={hasta} className={campo} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Estado
            <select name="estado" defaultValue={filtro.estado ?? ""} className={campo}>
              <option value="">Todos</option>
              {ESTADOS_CITA.map((e) => (
                <option key={e} value={e}>
                  {ETIQUETA_ESTADO[e]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            Pago
            <select name="pago" defaultValue={filtro.pago ?? ""} className={campo}>
              <option value="">Todos</option>
              <option value="pagado">Pagado</option>
              <option value="pendiente">Pendiente</option>
            </select>
          </label>
          <button type="submit" className={estilosBoton("principal", "py-2")}>
            Filtrar
          </button>
          <Link href={`/${lang}/admin?tab=citas`} className="inline-flex min-h-11 items-center text-sm font-semibold text-azul hover:underline">
            Quitar filtros
          </Link>
        </form>

        <details className={tarjeta}>
          <summary className="cursor-pointer font-semibold text-azul">Crear una cita</summary>
          <div className="mt-4">
        <form action={crearCitaAdmin.bind(null, lang)} className="flex flex-wrap items-end gap-4">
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
                  {nombrePac(p.id)}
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

          </div>
        </details>

        <div className={tarjeta}>
          <p className="mb-3 text-sm text-texto/80">
            {citas.length} cita(s){citas.length >= 100 ? " (se muestran las 100 más recientes; usa los filtros)" : ""}
          </p>
          {citas.length === 0 ? (
            <p className="text-texto/80">No hay citas con esos filtros.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {citas.map((c) => (
                <li key={c.id} className="flex flex-col gap-2 border-b border-oscuro/10 pb-3">
                  <p className="text-texto/80">
                    <span className="font-semibold text-oscuro">{fecha(c.inicio)}</span> · {nombrePac(c.paciente_id)} con{" "}
                    {nombreDe(porId.get(c.profesional_id))} · {ETIQUETA_ESTADO[c.estado as keyof typeof ETIQUETA_ESTADO] ?? c.estado} · pago {c.pago_estado}
                  </p>
                  <details>
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-azul hover:underline">
                      Editar o eliminar
                    </summary>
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
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      )}

      {tab === "pagos" && (
      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Pagos</h2>
        <nav className="flex flex-wrap gap-2" aria-label="Tipo de pagos">
          {(["pacientes", "profesionales", "pagar"] as const).map((x) => (
            <Link
              key={x}
              href={`/${lang}/admin?tab=pagos&sub=${x}`}
              aria-current={subPagos === x ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold ${subPagos === x ? "bg-oscuro text-white" : "border border-oscuro/20 text-oscuro hover:bg-fondo"}`}
            >
              {{ pacientes: "Pagos de pacientes", profesionales: "Pagos a profesionales", pagar: "Realizar pago" }[x]}
            </Link>
          ))}
        </nav>
        {subPagos !== "pacientes" ? (
          <PagosProfesionales sb={sb} lang={lang} perfiles={perfiles} asignaciones={asignaciones} tz={tz} mes={filtro.mes} comision={filtro.comision} modo={subPagos === "pagar" ? "pagar" : "resumen"} />
        ) : (
        <>
        <SinIdentificar filas={sinIdentificar} pacientes={opcionesPaciente} />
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
        <div className={tarjeta}>
          <h3 className="text-lg font-bold text-oscuro">Sesiones disponibles por paciente</h3>
          <ul className="mt-3 flex flex-col gap-4">
            {pacientes.map((p) => (
              <li key={p.id} className="border-b border-oscuro/10 pb-3 last:border-b-0">
                <p className="mb-2 text-sm text-texto/80">
                  <span className="font-semibold text-oscuro">{nombrePac(p.id)}</span>: {saldoPorPaciente.get(p.id) ?? 0} sesión(es)
                </p>
                <OtorgarSesiones paciente={p.id} alOtorgar={otorgarSesiones} />
              </li>
            ))}
          </ul>
        </div>
        </>
        )}
      </section>
      )}

      {tab === "reglas" && (
      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold text-oscuro">Reglas provisionales</h2>
        <p className="text-sm text-texto/80">
          Esto se programó con un supuesto porque todavía no lo has decidido. Cuando decidas una regla, se ajusta y sale de la lista.
        </p>
        <div className={tarjeta}>
          <ol className="flex list-decimal flex-col gap-3 pl-5">
            {REGLAS_PROVISIONALES.map((r, n) => (
              <li key={n} className="text-texto">
                <span className="mr-2 rounded-full bg-turquesa/20 px-2 py-0.5 text-xs font-bold uppercase text-oscuro">{r.tema}</span>
                {r.regla}
              </li>
            ))}
          </ol>
        </div>
      </section>
      )}
    </main>
  );
}
