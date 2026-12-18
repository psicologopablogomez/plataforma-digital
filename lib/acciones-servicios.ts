"use server";

import { redirect } from "next/navigation";
import { obtenerContexto } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";

import { convertir, esMoneda } from "@/lib/pagos/precios";
import { obtenerTasas } from "@/lib/pagos/tasas";
import { clienteServidor } from "@/lib/supabase/servidor";

// El superadministrador acepta o cancela un servicio que propuso un profesional. Se escribe con su
// propia sesión: la función de la base de datos vuelve a comprobar que sea superadministrador.
export async function resolverServicio(lang: string, formData: FormData) {
  const l = isLocale(lang) ? lang : "es";
  const ctx = await obtenerContexto();
  if (!ctx) redirect(`/${l}/ingresar`);
  if (!ctx.roles.includes("superadministrador")) redirect(`/${l}`);
  const sb = await clienteServidor();
  if (!sb) redirect(`/${l}`);

  const id = String(formData.get("propuesta") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const base = `/${l}/admin?tab=profesionales`;
  if (!/^[0-9a-f-]{36}$/i.test(id) || (decision !== "aprobar" && decision !== "cancelar")) {
    redirect(`${base}&aviso=error&detalle=${encodeURIComponent("Datos incompletos.")}`);
  }
  // Al aceptar, el superadministrador puede corregir nombre, minutos, costo y moneda.
  const nombre = String(formData.get("nombre") ?? "").trim();
  const duracion = Number(formData.get("duracion"));
  const precio = Number(String(formData.get("precio") ?? "").replace(",", "."));
  const monedaForm = String(formData.get("moneda") ?? "");
  const hayEdicion = decision === "aprobar" && nombre !== "";
  if (hayEdicion && (nombre.length < 2 || nombre.length > 80 || !Number.isInteger(duracion) || duracion < 5 || duracion > 480 || !Number.isFinite(precio) || precio < 0 || !esMoneda(monedaForm))) {
    redirect(`${base}&aviso=error&detalle=${encodeURIComponent("Revisa el nombre, los minutos (5 a 480), el costo y la moneda.")}`);
  }

  // Si la moneda final es distinta a la del perfil, se convierte con la tasa del día.
  let precioFinal: number | null = null;
  if (decision === "aprobar") {
    const { data: prop } = await sb.from("servicios_propuestos").select("precio, moneda, profesional_id").eq("id", id).maybeSingle();
    if (prop) {
      const { data: pp } = await sb.from("perfiles_profesionales").select("moneda").eq("id", prop.profesional_id as string).maybeSingle();
      const de = hayEdicion ? monedaForm : (prop.moneda as string);
      const monto = hayEdicion ? precio : Number(prop.precio);
      const a = (pp?.moneda as string | undefined) ?? "";
      if (a && de !== a && esMoneda(de) && esMoneda(a)) precioFinal = convertir(monto, de, a, (await obtenerTasas()).tasas);
    }
  }
  const { error } = await sb.rpc("resolver_servicio_propuesto", {
    propuesta: id,
    aprobar: decision === "aprobar",
    precio_final: precioFinal,
    ...(hayEdicion ? { p_nombre: nombre, p_duracion: duracion, p_precio: precio, p_moneda: monedaForm } : {}),
  });
  if (error) redirect(`${base}&aviso=error&detalle=${encodeURIComponent(error.message.slice(0, 200))}`);
  redirect(`${base}&aviso=${decision === "aprobar" ? "servicioAprobado" : "servicioCancelado"}`);
}
