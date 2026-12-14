"use client";

import { useEffect, useState } from "react";

// Cuenta regresiva hasta un instante (ISO). Devuelve los segundos que faltan (0 si ya pasó) y el texto mm:ss.
export function useRestante(finIso: string | null) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!finIso) return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [finIso]);
  const segundos = finIso ? Math.max(0, Math.ceil((new Date(finIso).getTime() - ahora) / 1000)) : 0;
  const texto = `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`;
  return { segundos, texto };
}
