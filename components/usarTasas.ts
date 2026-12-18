"use client";

import { useEffect, useState } from "react";
import { tasasActuales } from "@/lib/acciones-tasas";
import { TASAS_RESPALDO } from "@/lib/pagos/precios";
import type { InfoTasas } from "@/lib/pagos/tasas";

// Tasa de cambio automática (base COP) para mostrar precios. Empieza con la de respaldo y se
// actualiza en cuanto el servidor responde.
export function usarTasas(): InfoTasas {
  const [info, setInfo] = useState<InfoTasas>({ tasas: TASAS_RESPALDO, fecha: null, automatica: false });
  useEffect(() => {
    let activo = true;
    tasasActuales()
      .then((r) => {
        if (activo) setInfo(r);
      })
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, []);
  return info;
}
