"use server";

import { obtenerContexto } from "@/lib/auth";
import { clienteAdmin } from "@/lib/supabase/admin";

// El profesional crea una cita para uno de sus pacientes. La cita se cobra en la plataforma:
// si el paciente ya tiene saldo (o el crédito de ese servicio) se aplica al instante y queda "pagada";
// si no, queda "pendiente" y el paciente recibe un aviso para pagarla. Al confirmarse su pago, el crédito
// se aplica solo (ver aplicar_creditos_pendientes en la base de datos).

export type ResultadoCitaPro = { codigo: "ok" | "sinPermiso" | "invalido" | "otro"; pagada?: boolean };

export async function crearCitaProfesional(datos: {
  paciente: string;
  inicio: string;
  minutos: number;
  // "sesion" = sesión individual de Senderomente; "extra-N" = servicio aprobado N de su lista
  servicio: string;
  enlaceMeet: string | null;
  monto: number | null;
}): Promise<ResultadoCitaPro> {
  const ctx = await obtenerContexto();
  if (!ctx || !ctx.activo || ctx.debeCambiarClave || !ctx.roles.includes("profesional")) return { codigo: "sinPermiso" };

  const inicio = new Date(datos.inicio);
  const meet = datos.enlaceMeet?.trim() || null;
  if (
    !/^[0-9a-f-]{36}$/i.test(datos.paciente) ||
    Number.isNaN(inicio.getTime()) ||
    inicio.getTime() <= Date.now() ||
    !Number.isInteger(datos.minutos) ||
    datos.minutos < 5 ||
    datos.minutos > 480 ||
    (meet !== null && !/^https:\/\/\S+$/i.test(meet)) ||
    (meet !== null && meet.length > 300) ||
    (datos.monto !== null && !(datos.monto >= 0 && datos.monto < 100000000))
  ) {
    return { codigo: "invalido" };
  }

  const sb = clienteAdmin();
  // Solo pacientes asignados a este profesional y sin alta
  const { data: asig } = await sb
    .from("asignaciones")
    .select("paciente_id")
    .eq("profesional_id", ctx.id)
    .eq("paciente_id", datos.paciente)
    .is("alta_en", null)
    .maybeSingle();
  if (!asig) return { codigo: "sinPermiso" };

  // El nombre del servicio sale de la lista del profesional en la base de datos, no del navegador.
  let servicioNombre: string | null = null;
  const extra = /^extra-(\d{1,2})$/.exec(datos.servicio);
  if (extra) {
    const { data: pp } = await sb.from("perfiles_profesionales").select("servicios").eq("id", ctx.id).maybeSingle();
    const lista = Array.isArray(pp?.servicios) ? (pp.servicios as { nombre?: unknown }[]) : [];
    const nombre = lista[Number(extra[1])]?.nombre;
    if (typeof nombre !== "string" || !nombre.trim()) return { codigo: "invalido" };
    servicioNombre = nombre.trim().slice(0, 80);
  } else if (datos.servicio !== "sesion") {
    return { codigo: "invalido" };
  }

  const { data: cita, error } = await sb
    .from("citas")
    .insert({
      profesional_id: ctx.id,
      paciente_id: datos.paciente,
      inicio: inicio.toISOString(),
      fin: new Date(inicio.getTime() + datos.minutos * 60000).toISOString(),
      tipo: "sesion",
      estado: "programada",
      pago_estado: "pendiente",
      enlace_meet: meet,
      monto: datos.monto,
      servicio_nombre: servicioNombre,
    })
    .select("id")
    .single();
  if (error || !cita) return { codigo: "otro" };

  // ¿Ya tiene con qué pagarla?
  await sb.rpc("aplicar_creditos_pendientes", { p_paciente: datos.paciente });
  const { data: despues } = await sb.from("citas").select("pago_estado").eq("id", cita.id).maybeSingle();
  const pagada = despues?.pago_estado === "pagado";

  // Aviso al paciente. Si ya quedó pagada, el aviso de pago lo creó la función; si no, se le pide pagar.
  if (!pagada) {
    await sb.from("avisos").insert({
      usuario_id: datos.paciente,
      tipo: "mi_cita_por_pagar",
      datos: { inicio: inicio.toISOString(), servicio: servicioNombre ?? "" },
    });
  } else {
    await sb.from("avisos").insert({ usuario_id: datos.paciente, tipo: "mi_cita_creada", datos: { inicio: inicio.toISOString() } });
  }
  return { codigo: "ok", pagada };
}
