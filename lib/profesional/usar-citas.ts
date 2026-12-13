"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { actualizarCita, type CambiosCita } from "./datos";
import { SELECT_CITA, type Asignado, type Cita } from "./tipos";

// Carga las citas de UN profesional en un rango de fechas (siempre filtrando por su id: quien además
// es superadministrador ve aquí solo lo suyo). Las reglas RLS de Supabase son la barrera real.
export function useCitas(
  sb: SupabaseClient,
  profesional: string,
  rango: { desde: string; hasta: string } | null,
  opciones: { paciente?: string; limite?: number; descendente?: boolean } = {},
) {
  const [citas, setCitas] = useState<Cita[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [n, setN] = useState(0);
  const desde = rango?.desde;
  const hasta = rango?.hasta;
  const { paciente, limite, descendente } = opciones;

  useEffect(() => {
    let activo = true;
    setCargando(true);
    let consulta = sb.from("citas").select(SELECT_CITA).eq("profesional_id", profesional);
    if (paciente) consulta = consulta.eq("paciente_id", paciente);
    if (desde) consulta = consulta.gte("inicio", desde);
    if (hasta) consulta = consulta.lt("inicio", hasta);
    consulta = consulta.order("inicio", { ascending: !descendente });
    if (limite) consulta = consulta.limit(limite);
    consulta.then(({ data, error: e }) => {
      if (!activo) return;
      setError(Boolean(e));
      setCitas((data as unknown as Cita[]) ?? []);
      setCargando(false);
    });
    return () => {
      activo = false;
    };
  }, [sb, profesional, desde, hasta, paciente, limite, descendente, n]);

  const recargar = useCallback(() => setN((x) => x + 1), []);

  const cambiar = useCallback(
    async (id: string, cambios: CambiosCita) => {
      const ok = await actualizarCita(sb, profesional, id, cambios);
      if (ok) setN((x) => x + 1);
      return ok;
    },
    [sb, profesional],
  );

  return { citas, cargando, error, recargar, cambiar };
}

// Pacientes asignados a este profesional (activos y archivados).
export function usePacientes(sb: SupabaseClient, profesional: string) {
  const [lista, setLista] = useState<Asignado[] | null>(null);
  const [error, setError] = useState(false);
  const [n, setN] = useState(0);

  useEffect(() => {
    let activo = true;
    sb.from("asignaciones")
      .select("creado_en, alta_en, paciente_id, paciente:perfiles!paciente_id(nombre, correo, activo)")
      .eq("profesional_id", profesional)
      .order("creado_en", { ascending: false })
      .then(({ data, error: e }) => {
        if (!activo) return;
        setError(Boolean(e));
        setLista((data as unknown as Asignado[]) ?? []);
      });
    return () => {
      activo = false;
    };
  }, [sb, profesional, n]);

  return { lista, error, recargar: useCallback(() => setN((x) => x + 1), []) };
}
