"use client";

import { useState } from "react";
import type { ResultadoCuenta } from "@/lib/acciones-cuentas";
import AccionesCuenta from "@/components/AccionesCuenta";
import { estilosBoton } from "@/components/Button";
import { archivarPaciente, guardarNombrePaciente } from "@/lib/profesional/datos";
import { formatoMonto, nombreDe, type Asignado, type ContextoPanel } from "@/lib/profesional/tipos";
import { useCitas, usePacientes } from "@/lib/profesional/usar-citas";
import { formatoDia } from "@/lib/profesional/zona";
import DiarioPaciente from "./DiarioPaciente";
import MaterialesPaciente from "./MaterialesPaciente";
import FormularioNuevoPaciente from "./FormularioNuevoPaciente";
import TarjetaCita from "./TarjetaCita";
import { botonChico, campo, etiqueta, plantilla, tarjeta } from "./estilos";

type AccionNuevoPaciente = (anterior: ResultadoCuenta, datos: FormData) => Promise<ResultadoCuenta>;
type AccionRestablecer = (usuario: string) => Promise<ResultadoCuenta>;
type AccionActivo = (usuario: string, activo: boolean) => Promise<ResultadoCuenta>;

type Acciones = {
  alCrearPaciente: AccionNuevoPaciente;
  alRestablecer: AccionRestablecer;
  alCambiarActivo: AccionActivo;
};

// Mis pacientes: lista con filtro activos/archivados y una ficha por paciente (historial de citas y pagos).
// Archivar no borra nada: conserva la cuenta y el historial, y se puede reactivar.
export default function SeccionPacientes({ ctx, acciones }: { ctx: ContextoPanel; acciones: Acciones }) {
  const { t, idioma } = ctx;
  const tp = t.pacientes;
  const { lista, error, recargar } = usePacientes(ctx.sb, ctx.usuario.id);
  const [filtro, setFiltro] = useState<"activos" | "archivados">("activos");
  const [agregando, setAgregando] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);

  const activos = (lista ?? []).filter((a) => !a.alta_en);
  const archivados = (lista ?? []).filter((a) => a.alta_en);
  const visibles = filtro === "activos" ? activos : archivados;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-oscuro">{tp.titulo}</h3>
        <button type="button" onClick={() => setAgregando((v) => !v)} className={botonChico} aria-expanded={agregando}>
          {agregando ? tp.ocultarAgregar : tp.agregar}
        </button>
      </div>

      {agregando && (
        <FormularioNuevoPaciente
          t={ctx.textosViejos.nuevoPaciente}
          tc={ctx.textosViejos.cuentas}
          alCrear={acciones.alCrearPaciente}
          alTerminar={recargar}
        />
      )}

      <div role="group" aria-label={tp.filtro} className="flex gap-2">
        {(["activos", "archivados"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filtro === f}
            onClick={() => setFiltro(f)}
            className={
              filtro === f
                ? "min-h-11 rounded-full bg-azul px-4 py-2 text-sm font-semibold text-white"
                : botonChico
            }
          >
            {tp[f]} ({f === "activos" ? activos.length : archivados.length})
          </button>
        ))}
      </div>

      <div className={tarjeta}>
        {lista === null ? (
          <p className="text-texto/80">{t.cargando}</p>
        ) : error ? (
          <p role="alert" className="text-texto/80">{t.errorDatos}</p>
        ) : visibles.length === 0 ? (
          <p className="text-texto/80">{filtro === "activos" ? tp.vacio : tp.vacioArchivados}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {visibles.map((a) => (
              <FichaPaciente
                key={a.paciente_id}
                a={a}
                ctx={ctx}
                abierto={abierto === a.paciente_id}
                alAlternar={() => setAbierto(abierto === a.paciente_id ? null : a.paciente_id)}
                acciones={acciones}
                alCambio={recargar}
              />
            ))}
          </ul>
        )}
      </div>
      <p className="text-sm text-texto/80">{tp.nota}</p>
    </section>
  );
}

function FichaPaciente({
  a,
  ctx,
  abierto,
  alAlternar,
  acciones,
  alCambio,
}: {
  a: Asignado;
  ctx: ContextoPanel;
  abierto: boolean;
  alAlternar: () => void;
  acciones: Acciones;
  alCambio: () => void;
}) {
  const { t, idioma, moneda } = ctx;
  const tp = t.pacientes;
  const archivado = Boolean(a.alta_en);
  const nombre = nombreDe(a.paciente, t.cita.sinNombre);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(a.paciente?.nombre ?? "");
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState(false);

  // El historial solo se pide al abrir la ficha.
  const historial = useCitas(ctx.sb, ctx.usuario.id, null, {
    paciente: abierto ? a.paciente_id : "00000000-0000-0000-0000-000000000000",
    limite: 100,
    descendente: true,
  });
  const citas = abierto ? historial.citas : [];
  const pagado = citas.filter((c) => c.pago_estado === "pagado").reduce((s, c) => s + (c.monto ?? 0), 0);
  const pendiente = citas
    .filter((c) => c.pago_estado === "pendiente" && c.estado !== "cancelada" && c.monto != null)
    .reduce((s, c) => s + (c.monto ?? 0), 0);
  const realizadas = citas.filter((c) => c.estado === "realizada").length;

  async function guardarNombre(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const ok = await guardarNombrePaciente(ctx.sb, a.paciente_id, valor);
    setOcupado(false);
    setFallo(!ok);
    if (ok) {
      setEditando(false);
      alCambio();
    }
  }

  async function cambiarArchivo(archivar: boolean) {
    setOcupado(true);
    const ok = await archivarPaciente(ctx.sb, ctx.usuario.id, a.paciente_id, archivar);
    setOcupado(false);
    setFallo(!ok);
    if (ok) {
      setConfirmando(false);
      alCambio();
      historial.recargar();
    }
  }

  return (
    <li className="flex flex-col gap-3 border-b border-oscuro/10 pb-3 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-oscuro">
            {nombre}
            {a.paciente?.activo === false && (
              <span className="ml-2 rounded-full bg-yellow-200 px-2 py-0.5 text-xs font-semibold text-yellow-900">
                {tp.cuentaInactiva}
              </span>
            )}
            {archivado && (
              <span className="ml-2 rounded-full bg-oscuro/10 px-2 py-0.5 text-xs font-semibold text-oscuro">
                {tp.archivado}
              </span>
            )}
          </p>
          {a.paciente?.nombre && <p className="text-sm text-texto/80">{a.paciente.correo}</p>}
          <p className="text-sm text-texto/70">
            {archivado && a.alta_en
              ? `${tp.archivadoEl} ${formatoDia(a.alta_en.slice(0, 10), idioma, { day: "numeric", month: "short", year: "numeric" })}`
              : `${tp.desde} ${formatoDia(a.creado_en.slice(0, 10), idioma, { day: "numeric", month: "short", year: "numeric" })}`}
          </p>
        </div>
        <button type="button" onClick={alAlternar} aria-expanded={abierto} className={botonChico}>
          {abierto ? tp.cerrarFicha : tp.verFicha}
        </button>
      </div>

      {abierto && (
        <div className="flex flex-col gap-4 rounded-xl bg-fondo p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Dato titulo={tp.sesionesRealizadas} valor={String(realizadas)} />
            <Dato titulo={tp.pagadoTotal} valor={formatoMonto(pagado, moneda, idioma)} />
            <Dato titulo={tp.porCobrar} valor={formatoMonto(pendiente, moneda, idioma)} />
          </div>

          {editando ? (
            <form onSubmit={guardarNombre} className="flex flex-wrap items-end gap-3">
              <label className={etiqueta}>
                {tp.nombre}
                <input type="text" maxLength={120} value={valor} onChange={(e) => setValor(e.target.value)} className={campo} />
              </label>
              <button
                type="submit"
                disabled={ocupado}
                className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
              >
                {tp.guardar}
              </button>
              <button type="button" onClick={() => setEditando(false)} className={botonChico}>
                {tp.cancelar}
              </button>
            </form>
          ) : confirmando ? (
            <div role="alertdialog" className="flex flex-col gap-3 rounded-xl bg-naranja/15 p-3">
              <p className="text-sm font-medium text-oscuro">{tp.confirmarArchivar}</p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => cambiarArchivo(true)}
                  className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
                >
                  {tp.siArchivar}
                </button>
                <button type="button" onClick={() => setConfirmando(false)} className={botonChico}>
                  {tp.cancelar}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => setEditando(true)} className={botonChico}>
                {tp.editarNombre}
              </button>
              {archivado ? (
                <button type="button" disabled={ocupado} onClick={() => cambiarArchivo(false)} className={botonChico}>
                  {tp.reactivar}
                </button>
              ) : (
                <button type="button" onClick={() => setConfirmando(true)} className={botonChico}>
                  {tp.archivar}
                </button>
              )}
            </div>
          )}

          {!editando && !confirmando && (
            <AccionesCuenta
              usuario={a.paciente_id}
              activo={a.paciente?.activo !== false}
              t={ctx.textosViejos.cuentas}
              alRestablecer={acciones.alRestablecer}
              alCambiarActivo={acciones.alCambiarActivo}
              alTerminar={alCambio}
            />
          )}
          {fallo && (
            <p role="alert" className="text-sm font-medium text-oscuro">
              {tp.error}
            </p>
          )}

          <MaterialesPaciente paciente={a.paciente_id} ctx={ctx} archivado={archivado} />

          {!archivado && <DiarioPaciente paciente={a.paciente_id} ctx={ctx} />}

          <div>
            <h3 className="font-bold text-oscuro">{tp.historial}</h3>
            {historial.cargando ? (
              <p className="mt-2 text-texto/80">{t.cargando}</p>
            ) : citas.length === 0 ? (
              <p className="mt-2 text-texto/80">{tp.sinCitas}</p>
            ) : (
              <>
                <ul className="mt-3 flex flex-col gap-3">
                  {citas.map((c) => (
                    <TarjetaCita key={c.id} c={c} ctx={ctx} alCambiar={historial.cambiar} mostrarFecha />
                  ))}
                </ul>
                {citas.length >= 100 && (
                  <p className="mt-2 text-sm text-texto/70">{plantilla(tp.limiteHistorial, { n: 100 })}</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-xl bg-white p-3">
      <p className="text-xs font-semibold uppercase text-texto/70">{titulo}</p>
      <p className="mt-1 text-lg font-bold text-oscuro">{valor}</p>
    </div>
  );
}
