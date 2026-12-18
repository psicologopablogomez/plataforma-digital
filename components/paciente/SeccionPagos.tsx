"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { estilosBoton } from "@/components/Button";
import { botonChico, plantilla } from "@/components/profesional/estilos";
import {
  adjuntarComprobante,
  cancelarPagoPendiente,
  iniciarPagoTarjeta,
  iniciarTransferencia,
  type ResultadoPago,
} from "@/lib/acciones-pagos";
import { serviciosDelProfesional, type ServicioProfesional } from "@/lib/acciones-citas-paciente";
import { MAX_TOKENS_COMPRADOS_POR_SEMANA, semanaColombia } from "@/lib/escucha/semana";
import { usarTasas } from "@/components/usarTasas";
import { convertir, cotizar, esMoneda, formatoMonto, monedaPorZona, MONEDAS, PRODUCTOS, type Moneda } from "@/lib/pagos/precios";
import type { ContextoPaciente } from "@/lib/paciente/tipos";
import { claveDia, formatoDia } from "@/lib/profesional/zona";

const tarjeta = "rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8";
const MAX_BYTES = 5 * 1024 * 1024;
const TIPOS_ARCHIVO = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

type Pago = {
  id: string;
  producto: "sesion" | "plan4" | "plan8" | "token" | "servicio";
  servicio_nombre: string | null;
  sesiones: number;
  moneda: Moneda;
  monto_total: number;
  metodo: "stripe" | "transferencia";
  estado: "pendiente" | "verificando" | "pagado" | "rechazado" | "cancelado";

  referencia: string;
  nota: string | null;
  creado_en: string;
};
type Lote = { id: string; total: number; usadas: number; vence_en: string | null; origen: string; creado_en: string; servicio_nombre: string | null };

// Nombre para mostrar de lo que se pagó (los servicios adicionales llevan el suyo).
const nombreDePago = (p: Pago, nombres: Record<"sesion" | "plan4" | "plan8" | "token", { nombre: string }>) =>
  p.producto === "servicio" ? (p.servicio_nombre ?? "") : nombres[p.producto].nombre;

function SubirComprobante({ pago, ctx, alTerminar }: { pago: Pago; ctx: ContextoPaciente; alTerminar: () => void }) {
  const tp = ctx.t.pagos;
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    if (!archivo) return;
    if (!TIPOS_ARCHIVO.includes(archivo.type) || archivo.size > MAX_BYTES) {
      setError(tp.errores.archivo);
      return;
    }
    setEnviando(true);
    setError("");
    const ext = archivo.type === "application/pdf" ? "pdf" : archivo.type.split("/")[1];
    const ruta = `${ctx.usuario.id}/${pago.id}-${Date.now()}.${ext}`;
    const { error: e1 } = await ctx.sb.storage.from("comprobantes").upload(ruta, archivo, { contentType: archivo.type });
    if (e1) {
      setEnviando(false);
      setError(tp.errores.otro);
      return;
    }
    const r = await adjuntarComprobante(pago.id, ruta);
    setEnviando(false);
    if (r.codigo === "ok") alTerminar();
    else setError(tp.errores[r.codigo as keyof typeof tp.errores] ?? tp.errores.otro);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
        {tp.subirComprobante}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          className="min-h-11 text-sm font-normal"
        />
      </label>
      <p className="text-xs text-texto/70">{tp.archivoAyuda}</p>
      {error && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {error}
        </p>
      )}
      <div>
        <button
          type="button"
          disabled={!archivo || enviando}
          onClick={enviar}
          className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
        >
          {enviando ? tp.enviando : tp.enviarComprobante}
        </button>
      </div>
    </div>
  );
}

// Mis pagos y membresías: comprar sesiones (tarjeta o transferencia), seguir los pagos y ver el saldo.
// Los precios que se muestran aquí son informativos: el servidor los recalcula al cobrar.
export default function SeccionPagos({ ctx, retorno }: { ctx: ContextoPaciente; retorno: string | null }) {
  const { t, tz, idioma, sb, usuario } = ctx;
  const tp = t.pagos;
  const { tasas } = usarTasas();
  const [pagos, setPagos] = useState<Pago[] | null>(null);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [extras, setExtras] = useState<ServicioProfesional[]>([]);
  const [bancos, setBancos] = useState<Record<string, string>>({});
  const [moneda, setMoneda] = useState<Moneda>(() => monedaPorZona(tz));
  const [metodo, setMetodo] = useState<"tarjeta" | "transferencia">("tarjeta");
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  const [n, setN] = useState(0);
  const [aviso, setAviso] = useState("");
  const [irAlFormulario, setIrAlFormulario] = useState(false);
  const seccionTransferencia = useRef<HTMLElement | null>(null);
  const recargar = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    let activo = true;
    Promise.all([
      sb
        .from("pagos")
        .select("id, producto, servicio_nombre, sesiones, moneda, monto_total, metodo, estado, referencia, nota, creado_en")
        .eq("paciente_id", usuario.id)
        .order("creado_en", { ascending: false })
        .limit(50),
      sb.from("lotes_sesiones").select("id, total, usadas, vence_en, origen, creado_en, servicio_nombre").eq("paciente_id", usuario.id).order("creado_en", { ascending: false }),
      sb.from("datos_bancarios").select("pais, texto"),
    ]).then(([a, b, c]) => {
      if (!activo) return;
      setPagos(((a.data ?? []) as unknown as Pago[]).map((p) => ({ ...p, monto_total: Number(p.monto_total) })));
      setLotes((b.data ?? []) as Lote[]);
      setBancos(Object.fromEntries(((c.data ?? []) as { pais: string; texto: string }[]).map((x) => [x.pais, x.texto])));
    });
    return () => {
      activo = false;
    };
  }, [sb, usuario.id, n]);

  useEffect(() => {
    let activo = true;
    serviciosDelProfesional()
      .then((r) => {
        if (activo) setExtras(r.servicios.filter((x) => x.precio != null && x.precio > 0));
      })
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, []);

  // Al volver de Stripe, el aviso de pago puede tardar unos segundos: se vuelve a mirar unas veces.
  useEffect(() => {
    if (retorno !== "ok") return;
    let veces = 0;
    const id = setInterval(() => {
      recargar();
      if (++veces >= 8) clearInterval(id);
    }, 3000);
    return () => clearInterval(id);
  }, [retorno, recargar]);

  // Tras crear una transferencia, se lleva a la persona al formulario con los datos bancarios.
  useEffect(() => {
    if (irAlFormulario && seccionTransferencia.current) {
      seccionTransferencia.current.scrollIntoView({ behavior: "smooth", block: "start" });
      seccionTransferencia.current.focus();
      setIrAlFormulario(false);
    }
  }, [irAlFormulario, pagos]);

  const ahoraIso = new Date().toISOString();
  const vigentes = lotes.filter((l) => !l.servicio_nombre && (!l.vence_en || l.vence_en > ahoraIso));
  const disponibles = vigentes.reduce((s, l) => s + l.total - l.usadas, 0);
  const proximoVence = vigentes
    .filter((l) => l.total - l.usadas > 0 && l.vence_en)
    .map((l) => l.vence_en as string)
    .sort()[0];
  const fecha = (iso: string) => formatoDia(claveDia(iso, tz), idioma, { day: "numeric", month: "long", year: "numeric" });
  const textoError = (r: ResultadoPago) => tp.errores[r.codigo as keyof typeof tp.errores] ?? tp.errores.otro;
  const inicioSemana = semanaColombia().inicioIso;
  const tokensEstaSemana = (pagos ?? []).filter(
    (p) => p.producto === "token" &&
      ["pendiente", "verificando", "pagado"].includes(p.estado) &&
      p.creado_en >= inicioSemana &&
      !(p.metodo === "stripe" && p.estado === "pendiente" && new Date(p.creado_en).getTime() < Date.now() - 3600000),
  ).length;
  const metodoActual = metodo;
  // Las transferencias en dólares americanos se reciben en la misma cuenta que las de dólares australianos.
  const pais = moneda === "COP" ? "CO" : "AU";

  async function comprar(producto: string) {
    setError("");
    setAviso("");
    setOcupado(producto);
    if (metodoActual === "tarjeta") {
      const r = await iniciarPagoTarjeta(producto, moneda, idioma);
      if (r.codigo === "ok" && r.url) {
        window.location.href = r.url;
        return;
      }
      setError(textoError(r));
    } else {
      const r = await iniciarTransferencia(producto, moneda);
      if (r.codigo === "ok") {
        setAviso(tp.transferenciaCreada);
        setIrAlFormulario(true);
        recargar();
      } else setError(textoError(r));
    }
    setOcupado("");
  }

  async function cancelar(id: string) {
    const r = await cancelarPagoPendiente(id);
    if (r.codigo !== "ok") setError(textoError(r));
    recargar();
  }

  const porCompletar = (pagos ?? []).filter(
    (p) => p.metodo === "transferencia" && (p.estado === "pendiente" || p.estado === "rechazado" || p.estado === "verificando"),
  );

  return (
    <div className="flex flex-col gap-4">
      {retorno === "ok" && (
        <p role="status" className="rounded-xl bg-turquesa/15 p-3 text-sm font-medium text-oscuro">
          {tp.pagoOk}
        </p>
      )}
      {retorno === "cancelado" && (
        <p role="status" className="rounded-xl bg-naranja/15 p-3 text-sm font-medium text-oscuro">
          {tp.pagoCancelado}
        </p>
      )}

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tp.saldoTitulo}</h3>
        <p className="mt-2 text-2xl font-bold text-oscuro">{plantilla(tp.disponibles, { n: disponibles })}</p>
        {proximoVence ? (
          <p className="text-sm text-texto/80">{plantilla(tp.vence, { fecha: fecha(proximoVence) })}</p>
        ) : (
          disponibles === 0 && <p className="text-sm text-texto/80">{tp.sinSesiones}</p>
        )}
      </section>

      <section className={tarjeta + " flex flex-col gap-4"}>
        <h3 className="text-lg font-bold text-oscuro">{tp.comprarTitulo}</h3>
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            {tp.moneda}
            <select
              value={moneda}
              onChange={(e) => setMoneda(e.target.value as Moneda)}
              className="min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base font-normal text-texto"
            >
              {MONEDAS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
            {tp.metodo}
            <select
              value={metodoActual}
              onChange={(e) => setMetodo(e.target.value as "tarjeta" | "transferencia")}
              className="min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base font-normal text-texto"
            >
              <option value="tarjeta">{tp.tarjeta}</option>
              <option value="transferencia">{tp.transferencia}</option>
            </select>
          </label>
        </div>

        {aviso && (
          <p role="status" className="rounded-xl bg-turquesa/15 p-3 text-sm font-medium text-oscuro">
            {aviso}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-[#d64545]/10 p-3 text-sm font-medium text-oscuro">
            {error}
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          {PRODUCTOS.map((id) => {
            const c = cotizar(id, moneda, tasas);
            return (
              <div key={id} className="flex flex-col gap-2 rounded-xl border border-azul/30 bg-fondo p-4">
                <p className="font-bold text-oscuro">{tp.productos[id].nombre}</p>
                <p className="text-sm text-texto/80">{tp.productos[id].detalle}</p>
                {c.descuentoPct > 0 && (
                  <>
                    <p className="text-sm text-texto/70">
                      {tp.precioNormal}: <span className="line-through">{formatoMonto(c.original, moneda, idioma)}</span>
                    </p>
                    <p className="text-sm font-semibold text-oscuro">
                      {plantilla(tp.descuento, { n: c.descuentoPct })} · {tp.ahorras} {formatoMonto(c.ahorro, moneda, idioma)}
                    </p>
                  </>
                )}
                <p className="text-sm text-texto/80">{tp.total}</p>
                <p className="text-2xl font-bold text-oscuro">{formatoMonto(c.total, moneda, idioma)}</p>
                <button
                  type="button"
                  disabled={ocupado !== ""}
                  onClick={() => comprar(id)}
                  className={estilosBoton("principal", "mt-auto py-2 disabled:cursor-not-allowed disabled:opacity-60")}
                >
                  {ocupado === id ? tp.redirigiendo : metodoActual === "tarjeta" ? tp.pagarTarjeta : tp.pagarTransferencia}
                </button>
              </div>
            );
          })}
        </div>
        <p className="text-sm text-texto/70">{tp.vigencia}</p>

        {extras.length > 0 && (
          <div className="flex flex-col gap-3">
            <h4 className="font-bold text-oscuro">{tp.serviciosTitulo}</h4>
            <p className="text-sm text-texto/80">{tp.serviciosTexto}</p>
            <div className="grid gap-4 md:grid-cols-3">
              {extras.map((x) => {
                const clave = `servicio-${x.profesionalId}-${x.indice}`;
                const precio = esMoneda(x.moneda) && x.precio != null ? convertir(x.precio, x.moneda, moneda, tasas) : null;
                return (
                  <div key={clave} className="flex flex-col gap-2 rounded-xl border border-azul/30 bg-fondo p-4">
                    <p className="font-bold text-oscuro">{x.nombre}</p>
                    {x.profesional && <p className="text-xs text-texto/70">{x.profesional}</p>}
                    <p className="text-sm text-texto/80">{plantilla(tp.serviciosMinutos, { n: x.duracion })}</p>
                    {precio != null && <p className="text-2xl font-bold text-oscuro">{formatoMonto(precio, moneda, idioma)}</p>}
                    <button
                      type="button"
                      disabled={ocupado !== ""}
                      onClick={() => comprar(clave)}
                      className={estilosBoton("principal", "mt-auto py-2 disabled:cursor-not-allowed disabled:opacity-60")}
                    >
                      {ocupado === clave ? tp.redirigiendo : metodoActual === "tarjeta" ? tp.pagarTarjeta : tp.pagarTransferencia}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 rounded-xl border border-azul/30 bg-fondo p-4">
          <p className="font-bold text-oscuro">{tp.tokenTitulo}</p>
          <p className="text-sm text-texto/80">{plantilla(tp.tokenIntro, { max: MAX_TOKENS_COMPRADOS_POR_SEMANA })}</p>
          <p className="text-2xl font-bold text-oscuro">{formatoMonto(cotizar("token", moneda, tasas).total, moneda, idioma)}</p>
          <p className="text-sm text-texto/80">{plantilla(tp.tokenSemana, { n: tokensEstaSemana, max: MAX_TOKENS_COMPRADOS_POR_SEMANA })}</p>
          <div>
            <button
              type="button"
              disabled={ocupado !== "" || tokensEstaSemana >= MAX_TOKENS_COMPRADOS_POR_SEMANA}
              onClick={() => comprar("token")}
              className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
            >
              {ocupado === "token" ? tp.redirigiendo : tp.comprarToken}
            </button>
          </div>
        </div>
      </section>

      {porCompletar.length > 0 && (
        <section ref={seccionTransferencia} tabIndex={-1} className={tarjeta + " flex flex-col gap-4 outline-none"}>
          <h3 className="text-lg font-bold text-oscuro">{tp.transferenciaTitulo}</h3>
          {porCompletar.map((p) => {
            const paisPago = p.moneda === "COP" ? "CO" : "AU";
            return (
              <div key={p.id} className="flex flex-col gap-3 rounded-xl bg-fondo p-4">
                <p className="font-semibold text-oscuro">
                  {nombreDePago(p, tp.productos)} · {formatoMonto(p.monto_total, p.moneda, idioma)}
                </p>
                {p.estado === "verificando" ? (
                  <p className="text-sm text-oscuro">{tp.enVerificacion}</p>
                ) : (
                  <>
                    <p className="text-sm text-oscuro">
                      {plantilla(tp.transferenciaIntro, { monto: formatoMonto(p.monto_total, p.moneda, idioma), ref: p.referencia })}
                    </p>
                    {p.estado === "rechazado" && (
                      <p role="alert" className="text-sm font-medium text-oscuro">
                        {tp.rechazado} {p.nota ? plantilla(tp.motivo, { motivo: p.nota }) : ""}
                      </p>
                    )}
                    <div>
                      <p className="text-sm font-semibold text-oscuro">{tp.datosBancarios}</p>
                      <p className="whitespace-pre-line text-sm text-texto">{bancos[paisPago]?.trim() || tp.sinDatos}</p>
                    </div>
                    <SubirComprobante pago={p} ctx={ctx} alTerminar={recargar} />
                    <div>
                      <button type="button" onClick={() => cancelar(p.id)} className={botonChico}>
                        {tp.cancelarPago}
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </section>
      )}

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tp.sesionesTitulo}</h3>
        {lotes.length === 0 ? (
          <p className="mt-3 text-texto/80">{tp.vacioSesiones}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {lotes.map((l) => {
              const vencido = Boolean(l.vence_en && l.vence_en <= ahoraIso);
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-oscuro/10 pb-3 last:border-b-0">
                  <span className="font-semibold text-oscuro">{tp.origenes[l.origen as keyof typeof tp.origenes] ?? l.origen}</span>
                  <span className="text-sm text-texto/80">
                    {plantilla(tp.usadasDe, { usadas: l.usadas, total: l.total })} ·{" "}
                    {l.vence_en ? (vencido ? tp.vencido : plantilla(tp.venceEl, { fecha: fecha(l.vence_en) })) : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={tarjeta}>
        <h3 className="text-lg font-bold text-oscuro">{tp.historialTitulo}</h3>
        {pagos === null ? null : pagos.length === 0 ? (
          <p className="mt-3 text-texto/80">{tp.vacioHistorial}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {pagos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-oscuro/10 pb-3 last:border-b-0">
                <div>
                  <p className="font-semibold text-oscuro">
                    {nombreDePago(p, tp.productos)} · {formatoMonto(p.monto_total, p.moneda, idioma)}
                  </p>
                  <p className="text-sm text-texto/70">
                    {fecha(p.creado_en)} · {tp.metodos[p.metodo]} · {p.referencia}
                  </p>
                </div>
                <span className="rounded-full bg-oscuro/10 px-3 py-1 text-sm font-semibold text-oscuro">{tp.estados[p.estado]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
