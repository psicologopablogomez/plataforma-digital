"use client";

import { useState } from "react";

const campo =
  "min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";

const aLocal = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};

// Fecha y hora en la hora del navegador de quien escribe. Al enviar el formulario viaja como fecha
// ISO (con zona horaria) en un campo oculto, para que el servidor no la interprete en otra zona.
export default function CampoFechaHora({
  nombre,
  etiqueta,
  inicial,
}: {
  nombre: string;
  etiqueta: string;
  inicial?: string; // fecha ISO
}) {
  const [local, setLocal] = useState(inicial ? aLocal(inicial) : "");
  const iso = local && !Number.isNaN(new Date(local).getTime()) ? new Date(local).toISOString() : "";
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
      {etiqueta}
      <input required type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} className={campo} />
      <input type="hidden" name={nombre} value={iso} />
    </label>
  );
}
