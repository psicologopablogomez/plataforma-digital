import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { estilosBoton } from "@/components/Button";
import Adicionales, { type Adicional } from "@/components/admin/Adicionales";
import CampoMes from "@/components/admin/CampoMes";
import MarcarPagado from "@/components/admin/MarcarPagado";
import { Copiar, CuentasOrigen, IrAlBanco, type CuentaOrigen } from "@/components/admin/RealizarPago";
import {
  campoAdmin,
  dinero,
  etiquetaAdmin,
  nombreDe,
  rolesDe,
  sumar,
  tarjetaAdmin,
  textoMontos,
  type Asignacion,
  type Montos,
  type Perfil,
} from "@/lib/admin/comun";
import { COMISION_PLATAFORMA, repartir } from "@/lib/admin/reparto";
import { claveDia, formatoDia, inicioDeMes, rangoDeDias, sumarMeses } from "@/lib/profesional/zona";

type Ficha = {
  atenciones: number;
  sinPago: number;
  escuchas: number;
  tokens: number;
  brutoSesiones: Montos;
  brutoTokens: Montos;
  plataforma: Montos;
  tarjeta: Montos;
  profesional: Montos;
  adicionales: Adicional[];
};

const nueva = (): Ficha => ({ atenciones: 0, sinPago: 0, escuchas: 0, tokens: 0, brutoSesiones: {}, brutoTokens: {}, plataforma: {}, tarjeta: {}, profesional: {}, adicionales: [] });

// Pagos a profesionales de un mes: atenciones realizadas, tokens comprados por sus pacientes y adicionales.
export default async function PagosProfesionales({
  sb,
  lang,
  perfiles,
  asignaciones,
  tz,
  mes,
  comision,
  modo,
}: {
  sb: SupabaseClient;
  lang: string;
  perfiles: Perfil[];
  asignaciones: Asignacion[];
  tz: string;
  mes?: string;
  comision?: string;
  modo: "resumen" | "pagar";
}) {
  const hoy = claveDia(new Date(), tz);
  const porDefecto = modo === "pagar" ? sumarMeses(inicioDeMes(hoy), -1).slice(0, 7) : hoy.slice(0, 7);
  const elegido = mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : porDefecto;
  const subPestana = modo === "pagar" ? "pagar" : "profesionales";
  const primero = inicioDeMes(`${elegido}-01`);
  const rango = rangoDeDias(primero, sumarMeses(primero, 1), tz);
  const pedida = Number(comision);
  const pct = comision && Number.isFinite(pedida) && pedida >= 0 && pedida <= 60 ? pedida : COMISION_PLATAFORMA;

  const terminado = elegido < claveDia(new Date(), "America/Bogota").slice(0, 7);
  const [datosRes, liqRes] = await Promise.all([
    sb.from("datos_pago_profesional").select("profesional_id, pais, titular, banco, tipo_cuenta, numero, codigo, documento, actualizado_en"),
    sb.from("liquidaciones").select("id, profesional_id, total, pagado_en").eq("periodo", primero),
  ]);
  const [citasRes, escuchasRes, tokensRes, ajustesRes] = await Promise.all([
    sb.from("citas").select("profesional_id, lote_id").eq("estado", "realizada").gte("inicio", rango.desde).lt("inicio", rango.hasta),
    sb.from("escuchas").select("profesional_id").eq("estado", "finalizada").gte("creado_en", rango.desde).lt("creado_en", rango.hasta),
    sb.from("pagos").select("paciente_id, moneda, monto_total, metodo").eq("producto", "token").eq("estado", "pagado").gte("pagado_en", rango.desde).lt("pagado_en", rango.hasta),
    sb.from("ajustes_profesional").select("id, profesional_id, monto, moneda, motivo").eq("periodo", primero).order("creado_en"),
  ]);

  // Lo que pagó el paciente por cada sesión realizada: cita -> lote de sesiones -> pago.
  const idsLote = [...new Set((citasRes.data ?? []).map((c) => c.lote_id).filter(Boolean))] as string[];
  const lotesRes = idsLote.length
    ? await sb.from("lotes_sesiones").select("id, referencia").in("id", idsLote)
    : { data: [] as { id: string; referencia: string | null }[], error: null };
  const refs = (lotesRes.data ?? []).map((l) => l.referencia).filter((r): r is string => Boolean(r) && /^[0-9a-f-]{36}$/.test(r as string));
  const pagosRes = refs.length
    ? await sb.from("pagos").select("id, moneda, monto_total, sesiones, metodo").in("id", refs)
    : { data: [] as { id: string; moneda: string; monto_total: number; sesiones: number; metodo: string }[], error: null };
  const fallo = [citasRes, escuchasRes, tokensRes, ajustesRes, lotesRes, pagosRes, datosRes, liqRes].some((r) => r.error);

  const fichas = new Map<string, Ficha>();
  const ficha = (id: string) => {
    let f = fichas.get(id);
    if (!f) fichas.set(id, (f = nueva()));
    return f;
  };
  perfiles.filter((p) => rolesDe(p).includes("profesional")).forEach((p) => ficha(p.id));

  const repartirEn = (f: Ficha, bruto: number, moneda: string, metodo: string) => {
    const r = repartir(bruto, moneda, metodo, pct);
    sumar(f.plataforma, moneda, r.plataforma);
    sumar(f.tarjeta, moneda, r.tarjeta);
    sumar(f.profesional, moneda, r.profesional);
  };

  for (const c of citasRes.data ?? []) {
    const f = ficha(c.profesional_id as string);
    f.atenciones++;
    const lote = (lotesRes.data ?? []).find((l) => l.id === c.lote_id);
    const pago = (pagosRes.data ?? []).find((p) => p.id === lote?.referencia);
    if (!pago) {
      f.sinPago++;
      continue;
    }
    const porSesion = Number(pago.monto_total) / Number(pago.sesiones);
    sumar(f.brutoSesiones, pago.moneda as string, porSesion);
    repartirEn(f, porSesion, pago.moneda as string, pago.metodo as string);
  }
  for (const e of escuchasRes.data ?? []) ficha(e.profesional_id as string).escuchas++;
  let tokensSinAtribuir = 0;
  for (const p of tokensRes.data ?? []) {
    const suyas = asignaciones.filter((a) => a.paciente_id === p.paciente_id && !a.alta_en);
    if (suyas.length !== 1) {
      tokensSinAtribuir++;
      continue;
    }
    const f = ficha(suyas[0].profesional_id);
    f.tokens++;
    sumar(f.brutoTokens, p.moneda as string, Number(p.monto_total));
    repartirEn(f, Number(p.monto_total), p.moneda as string, p.metodo as string);
  }
  for (const a of ajustesRes.data ?? []) {
    ficha(a.profesional_id as string).adicionales.push({ id: a.id as string, monto: Number(a.monto), moneda: a.moneda as string, motivo: a.motivo as string });
  }

  const porId = new Map(perfiles.map((p) => [p.id, p]));
  const cuentasRes = modo === "pagar" ? await sb.from("cuentas_origen").select("id, nombre, banco_url, moneda, nota").order("creado_en") : null;
  const cuentas = (cuentasRes?.data ?? []) as CuentaOrigen[];
  const nombreMes = formatoDia(primero, "es", { month: "long", year: "numeric" });

  return (
    <div className="flex flex-col gap-4">
      <form method="get" action={`/${lang}/admin`} className={tarjetaAdmin + " flex flex-wrap items-end gap-3"}>
        <input type="hidden" name="tab" value="pagos" />
        <input type="hidden" name="sub" value={subPestana} />
        <label className={etiquetaAdmin}>
          Mes
          <CampoMes valor={elegido} className={campoAdmin} />
        </label>
        <label className={etiquetaAdmin}>
          Comisión de la plataforma (%)
          <input type="number" name="comision" min={0} max={60} step={1} defaultValue={pct} className={campoAdmin + " w-32"} />
        </label>
        <button type="submit" className={estilosBoton("principal", "py-2")}>
          Calcular
        </button>
      </form>

      <p className="text-lg font-bold capitalize text-oscuro">{nombreMes}</p>

      {(fallo || ajustesRes.error || cuentasRes?.error) && (
        <p role="alert" className="rounded-xl bg-[#d64545]/10 p-3 text-sm font-medium text-oscuro">
          No pudimos cargar todos los datos. Recarga la página.
        </p>
      )}
      {tokensSinAtribuir > 0 && (
        <p className="rounded-xl bg-naranja/15 p-3 text-sm font-medium text-oscuro">
          {tokensSinAtribuir} token(s) comprado(s) sin atribuir: el paciente no tiene un único profesional asignado.
        </p>
      )}

      {[...fichas.entries()].map(([id, f]) => {
        const total: Montos = { ...f.profesional };
        for (const a of f.adicionales) sumar(total, a.moneda, a.monto);
        const datos = (datosRes.data ?? []).find((d) => d.profesional_id === id);
        const liq = (liqRes.data ?? []).find((l) => l.profesional_id === id);
        const filas = [
          ["Atenciones realizadas", `${f.atenciones}${f.sinPago ? ` (${f.sinPago} sin pago en la plataforma)` : ""}`],
          ["Cobrado por esas sesiones", textoMontos(f.brutoSesiones)],
          ["Escuchas breves atendidas", String(f.escuchas)],
          ["Tokens comprados por sus pacientes", f.tokens ? `${f.tokens} · ${textoMontos(f.brutoTokens)}` : "0"],
          ["Menos comisión de la plataforma", textoMontos(f.plataforma)],
          ["Menos costo de tarjeta (estimado)", textoMontos(f.tarjeta)],
        ];
        if (modo === "pagar") {
          return (
          <article key={id} className={tarjetaAdmin + " flex flex-col gap-4"}>
            <div className="flex flex-wrap justify-between gap-2">
              <h3 className="text-lg font-bold text-oscuro">{nombreDe(porId.get(id))}</h3>
              <p className="text-lg font-bold text-oscuro">{textoMontos(total)}</p>
            </div>
            {datos ? (
              <div className="rounded-xl bg-fondo p-3">
                <p className="mb-1 text-sm font-semibold text-oscuro">Cuenta del profesional ({datos.pais})</p>
                <Copiar
                  datos={[
                    { etiqueta: "Titular", valor: datos.titular as string },
                    { etiqueta: "Banco", valor: datos.banco as string },
                    { etiqueta: "Tipo de cuenta", valor: datos.tipo_cuenta as string },
                    { etiqueta: "Número", valor: datos.numero as string },
                    { etiqueta: "BSB / SWIFT", valor: datos.codigo as string },
                    { etiqueta: "Documento", valor: datos.documento as string },
                    { etiqueta: "Valor a pagar", valor: textoMontos(total) === "—" ? "" : textoMontos(total) },
                  ]}
                />
                <p className="mt-2 text-xs text-texto/70">
                  Actualizada el {claveDia(datos.actualizado_en as string, tz)}. Si cambió hace poco, confírmalo con el profesional antes de transferir.
                </p>
              </div>
            ) : (
              <p className="text-sm text-texto/80">El profesional todavía no ha escrito sus datos bancarios.</p>
            )}
            {!liq && datos && textoMontos(total) !== "—" && <IrAlBanco cuentas={cuentas} />}
            <MarcarPagado
              profesional={id}
              mes={elegido}
              terminado={terminado}
              total={textoMontos(total)}
              detalle={`${f.atenciones} atenciones, ${f.escuchas} escuchas, ${f.tokens} tokens, ${f.adicionales.length} adicionales`}
              pagado={liq ? { id: liq.id as string, fecha: claveDia(liq.pagado_en as string, tz), total: liq.total as string } : null}
            />
          </article>
          );
        }
        return (
          <article key={id} className={tarjetaAdmin + " flex flex-col gap-4"}>
            <h3 className="text-lg font-bold text-oscuro">{nombreDe(porId.get(id))}</h3>
            <dl className="text-sm">
              {filas.map(([k, v]) => (
                <div key={k} className="flex flex-wrap justify-between gap-2 border-b border-oscuro/10 py-2">
                  <dt className="text-texto/80">{k}</dt>
                  <dd className="font-semibold text-oscuro">{v}</dd>
                </div>
              ))}
            </dl>
            {liq ? (
              f.adicionales.map((a) => (
                <p key={a.id} className="break-words text-sm">
                  Adicional: <span className="font-semibold text-oscuro">{dinero(a.monto, a.moneda)}</span> · {a.motivo}
                </p>
              ))
            ) : (
              <Adicionales profesional={id} mes={elegido} lista={f.adicionales} />
            )}
            <p className="flex flex-wrap justify-between gap-2 rounded-xl bg-turquesa/15 p-3 font-bold text-oscuro">
              <span>Total a pagar</span>
              <span>{textoMontos(total)}</span>
            </p>
            {liq ? (
              <p className="font-semibold text-oscuro">✓ Pagado el {claveDia(liq.pagado_en as string, tz)}: {liq.total as string}</p>
            ) : (
              <Link href={`/${lang}/admin?tab=pagos&sub=pagar&mes=${elegido}`} className={estilosBoton("contorno", "self-start py-2")}>
                Realizar pago
              </Link>
            )}
          </article>
        );
      })}
      {modo === "pagar" && <CuentasOrigen cuentas={cuentas} />}
    </div>
  );
}
