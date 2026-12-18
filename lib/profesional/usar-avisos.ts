"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Aviso = {
  id: string;
  tipo: string;
  datos: { paciente?: string; inicio?: string; sesiones?: string; servicio?: string };
  creado_en: string;
  leido_en: string | null;
};

// Avisos de esta persona (la campanita). Cada persona solo puede leer y marcar los suyos (RLS).
// Se vuelven a pedir cada minuto y cuando la pestaña vuelve a estar a la vista.
export function useAvisos(sb: SupabaseClient, usuario: string) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [noLeidos, setNoLeidos] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [n, setN] = useState(0);

  useEffect(() => {
    let activo = true;
    const pedir = async () => {
      const [lista, cuenta] = await Promise.all([
        sb
          .from("avisos")
          .select("id, tipo, datos, creado_en, leido_en")
          .eq("usuario_id", usuario)
          .order("creado_en", { ascending: false })
          .limit(30),
        sb.from("avisos").select("id", { count: "exact", head: true }).eq("usuario_id", usuario).is("leido_en", null),
      ]);
      if (!activo) return;
      setAvisos((lista.data as unknown as Aviso[]) ?? []);
      setNoLeidos(cuenta.count ?? 0);
      setCargando(false);
    };
    pedir();
    const cada = setInterval(pedir, 60000);
    const alVolver = () => document.visibilityState === "visible" && pedir();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      activo = false;
      clearInterval(cada);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [sb, usuario, n]);

  const recargar = useCallback(() => setN((x) => x + 1), []);

  const marcar = useCallback(
    async (id: string) => {
      await sb.from("avisos").update({ leido_en: new Date().toISOString() }).eq("id", id).eq("usuario_id", usuario);
      setN((x) => x + 1);
    },
    [sb, usuario],
  );

  const marcarTodos = useCallback(async () => {
    await sb
      .from("avisos")
      .update({ leido_en: new Date().toISOString() })
      .eq("usuario_id", usuario)
      .is("leido_en", null);
    setN((x) => x + 1);
  }, [sb, usuario]);

  return { avisos, noLeidos, cargando, recargar, marcar, marcarTodos };
}
