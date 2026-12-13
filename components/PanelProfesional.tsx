"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dictionary, Locale } from "@/lib/i18n";
import type { ResultadoCuenta } from "@/lib/acciones-cuentas";
import type { Opcion } from "@/lib/opciones";
import { supabase } from "@/lib/supabase";
import PanelPro from "./profesional/PanelPro";

// Abre la conexión con Supabase en el navegador (con la sesión de esta persona) y muestra el panel.
// El panel está en components/profesional/.
export default function PanelProfesional({
  lang,
  t,
  usuario,
  atenciones,
  especialidades,
  alSalir,
  alCrearPaciente,
  alRestablecer,
  alCambiarActivo,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  usuario: { id: string; correo: string };
  atenciones: Opcion[];
  especialidades: Opcion[];
  alSalir: () => void | Promise<void>;
  alCrearPaciente: (anterior: ResultadoCuenta, datos: FormData) => Promise<ResultadoCuenta>;
  alRestablecer: (usuario: string) => Promise<ResultadoCuenta>;
  alCambiarActivo: (usuario: string, activo: boolean) => Promise<ResultadoCuenta>;
}) {
  const [sb, setSb] = useState<SupabaseClient | null>(null);
  useEffect(() => setSb(supabase()), []);
  if (!sb) return <p className="text-center text-texto/80">{t.cargando}</p>;
  return (
    <PanelPro
      lang={lang}
      t={t}
      sb={sb}
      usuario={usuario}
      atenciones={atenciones}
      especialidades={especialidades}
      alSalir={alSalir}
      acciones={{ alCrearPaciente, alRestablecer, alCambiarActivo }}
    />
  );
}
