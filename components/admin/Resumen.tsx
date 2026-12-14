import { estadoPaciente, nombreDe, rolesDe, sumar, tarjetaAdmin, textoMontos, type Asignacion, type Montos, type Perfil } from "@/lib/admin/comun";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claveDia, formatoDia, inicioDeMes, inicioDeSemana, rangoDeDias, sumarDias, sumarMeses } from "@/lib/profesional/zona";

type Fila = { nombre: string; citas: number; activos: number; recibido: Montos; pendiente: Montos };

// Resumen: citas de la semana, pacientes activos y pagos del mes (recibidos y pendientes), en total y por profesional.
export default async function Resumen({
  sb,
  perfiles,
  asignaciones,
  tz,
}: {
  sb: SupabaseClient;
  perfiles: Perfil[];
  asignaciones: Asignacion[];
  tz: string;
}) {
  const hoy = claveDia(new Date(), tz);
  const lunes = inicioDeSemana(hoy);
  const semana = rangoDeDias(lunes, sumarDias(lunes, 7), tz);
  const primero = inicioDeMes(hoy);
  const mes = rangoDeDias(primero, sumarMeses(primero, 1), tz);

  const [citasSem, pagosMes, porVerificar, citasMes, citasPend, monedas] = await Promise.all([
    sb.from("citas").select("profesional_id").neq("estado", "cancelada").gte("inicio", semana.desde).lt("inicio", semana.hasta),
    sb.from("pagos").select("paciente_id, moneda, monto_total").eq("estado", "pagado").gte("pagado_en", mes.desde).lt("pagado_en", mes.hasta),
    sb.from("pagos").select("paciente_id, moneda, monto_total").eq("estado", "verificando").eq("metodo", "transferencia"),
    sb.from("citas").select("profesional_id, monto").eq("pago_estado", "pagado").is("lote_id", null).not("monto", "is", null).gte("inicio", mes.desde).lt("inicio", mes.hasta),
    sb.from("citas").select("profesional_id, monto").eq("pago_estado", "pendiente").neq("estado", "cancelada").is("lote_id", null).not("monto", "is", null),
    sb.from("perfiles_profesionales").select("id, moneda"),
  ]);
  const fallo = [citasSem, pagosMes, porVerificar, citasMes, citasPend, monedas].some((r) => r.error);

  const porId = new Map(perfiles.map((p) => [p.id, p]));
  const monedaDe = new Map((monedas.data ?? []).map((x) => [x.id as string, (x.moneda as string) || "USD"]));
  const filas = new Map<string, Fila>();
  const fila = (id: string) => {
    let f = filas.get(id);
    if (!f) {
      f = { nombre: id === "" ? "Sin atribuir" : nombreDe(porId.get(id)), citas: 0, activos: 0, recibido: {}, pendiente: {} };
      filas.set(id, f);
    }
    return f;
  };
  perfiles.filter((p) => rolesDe(p).includes("profesional")).forEach((p) => fila(p.id));

  const total: Fila = { nombre: "Total", citas: 0, activos: 0, recibido: {}, pendiente: {} };
  for (const c of citasSem.data ?? []) {
    fila(c.profesional_id as string).citas++;
    total.citas++;
  }
  const activos = perfiles.filter((p) => rolesDe(p).includes("paciente") && estadoPaciente(p, asignaciones) === "activo");
  total.activos = activos.length;
  for (const p of activos) for (const a of asignaciones) if (a.paciente_id === p.id && !a.alta_en) fila(a.profesional_id).activos++;

  // Un pago es del paciente: se atribuye a su profesional solo si tiene exactamente uno.
  const proDe = (paciente: string) => {
    const suyas = asignaciones.filter((a) => a.paciente_id === paciente && !a.alta_en);
    return suyas.length === 1 ? suyas[0].profesional_id : "";
  };
  const poner = (id: string, campo: "recibido" | "pendiente", moneda: string, monto: number) => {
    sumar(fila(id)[campo], moneda, monto);
    sumar(total[campo], moneda, monto);
  };
  for (const p of pagosMes.data ?? []) poner(proDe(p.paciente_id as string), "recibido", p.moneda as string, Number(p.monto_total));
  for (const p of porVerificar.data ?? []) poner(proDe(p.paciente_id as string), "pendiente", p.moneda as string, Number(p.monto_total));
  for (const c of citasMes.data ?? []) poner(c.profesional_id as string, "recibido", monedaDe.get(c.profesional_id as string) ?? "USD", Number(c.monto));
  for (const c of citasPend.data ?? []) poner(c.profesional_id as string, "pendiente", monedaDe.get(c.profesional_id as string) ?? "USD", Number(c.monto));

  const dia = (d: string) => formatoDia(d, "es", { day: "numeric", month: "short" });
  const cifras = [
    { titulo: "Citas de la semana", valor: String(total.citas), nota: `${dia(lunes)} – ${dia(sumarDias(lunes, 6))}` },
    { titulo: "Pacientes activos", valor: String(total.activos), nota: "Con profesional y sin alta" },
    { titulo: "Pagos recibidos", valor: textoMontos(total.recibido), nota: formatoDia(hoy, "es", { month: "long", year: "numeric" }) },
    { titulo: "Pagos pendientes", valor: textoMontos(total.pendiente), nota: "A la fecha" },
  ];

  return (
    <section className="flex flex-col gap-4">
      {fallo && (
        <p role="alert" className="rounded-xl bg-[#d64545]/10 p-3 text-sm font-medium text-oscuro">
          No pudimos cargar todas las cifras. Recarga la página.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cifras.map((c) => (
          <div key={c.titulo} className={tarjetaAdmin}>
            <p className="text-xs font-semibold uppercase text-texto/70">{c.titulo}</p>
            <p className="mt-1 break-words text-2xl font-bold text-oscuro">{c.valor}</p>
            <p className="text-sm text-texto/70">{c.nota}</p>
          </div>
        ))}
      </div>
      <div className={tarjetaAdmin + " overflow-x-auto"}>
        <h3 className="mb-3 text-lg font-bold text-oscuro">Por profesional</h3>
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="text-xs uppercase text-texto/70">
            <tr>
              <th className="py-2 pr-3">Profesional</th>
              <th className="py-2 pr-3">Citas semana</th>
              <th className="py-2 pr-3">Pacientes activos</th>
              <th className="py-2 pr-3">Recibido (mes)</th>
              <th className="py-2">Pendiente</th>
            </tr>
          </thead>
          <tbody>
            {[...filas.values()].map((f) => (
              <tr key={f.nombre} className="border-t border-oscuro/10">
                <td className="py-2 pr-3 font-semibold text-oscuro">{f.nombre}</td>
                <td className="py-2 pr-3">{f.citas}</td>
                <td className="py-2 pr-3">{f.activos}</td>
                <td className="py-2 pr-3">{textoMontos(f.recibido)}</td>
                <td className="py-2">{textoMontos(f.pendiente)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-texto/70">
          Incluye los pagos hechos en la plataforma y las citas que cada profesional marcó como pagadas o pendientes, en la moneda de su perfil (USD si no la ha cambiado).
        </p>
      </div>
    </section>
  );
}
