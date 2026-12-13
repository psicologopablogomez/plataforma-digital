"use client";

import { useState } from "react";
import SelectorHora from "./SelectorHora";

const campo =
  "min-h-11 rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";

const aPartes = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return { fecha: "", hora: "09:00" };
  const z = (n: number) => String(n).padStart(2, "0");
  return {
    fecha: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`,
    hora: `${z(d.getHours())}:${z(d.getMinutes())}`,
  };
};

// Fecha y hora en la hora del navegador de quien escribe. Al enviar el formulario viaja como fecha
// ISO (con zona horaria) en un campo oculto, para que el servidor no la interprete en otra zona.
export default function CampoFechaHora({
  nombre,
  etiqueta,
  inicial,
  idioma = "es",
}: {
  nombre: string;
  etiqueta: string;
  inicial?: string; // fecha ISO
  idioma?: string;
}) {
  const inicio = aPartes(inicial);
  const [fecha, setFecha] = useState(inicio.fecha);
  const [hora, setHora] = useState(inicio.hora);
  const fechaHora = fecha ? new Date(`${fecha}T${hora}`) : null;
  const iso = fechaHora && !Number.isNaN(fechaHora.getTime()) ? fechaHora.toISOString() : "";
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-semibold text-oscuro">
        {etiqueta}
        <input required type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
      </label>
      <SelectorHora valor={hora} alCambiar={setHora} etiqueta={idioma === "en" ? "Time" : "Hora"} idioma={idioma} />
      <input type="hidden" name={nombre} value={iso} />
    </div>
  );
}
