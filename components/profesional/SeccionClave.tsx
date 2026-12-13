"use client";

import { useState } from "react";
import { estilosBoton } from "@/components/Button";
import { cambiarClave } from "@/lib/acciones";
import type { ContextoPanel } from "@/lib/profesional/tipos";
import { campo, etiqueta, tarjeta } from "./estilos";

// Cambiar contraseña: pide la actual (se comprueba iniciando sesión de nuevo) y la nueva (la cambia el servidor).
export default function SeccionClave({ ctx }: { ctx: ContextoPanel }) {
  const tc = ctx.t.clave;
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [estado, setEstado] = useState<"" | "guardando" | "ok">("");
  const [error, setError] = useState("");

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setEstado("");
    if (nueva.length < 8) return setError(tc.errores.corta);
    if (nueva !== repetida) return setError(tc.errores.distinta);
    if (nueva === actual) return setError(tc.errores.igual);
    setEstado("guardando");
    const { error: errorActual } = await ctx.sb.auth.signInWithPassword({
      email: ctx.usuario.correo,
      password: actual,
    });
    if (errorActual) {
      setEstado("");
      return setError(tc.errores.actual);
    }
    const r = await cambiarClave(nueva);
    if (r !== "ok") {
      setEstado("");
      return setError(r === "corta" ? tc.errores.corta : r === "igual" ? tc.errores.igual : tc.errores.otro);
    }
    setActual("");
    setNueva("");
    setRepetida("");
    setEstado("ok");
  }

  return (
    <form onSubmit={guardar} className={tarjeta + " flex max-w-md flex-col gap-4"}>
      <h3 className="text-xl font-bold text-oscuro">{tc.titulo}</h3>
      <label className={etiqueta}>
        {tc.actual}
        <input
          required
          type="password"
          autoComplete="current-password"
          value={actual}
          onChange={(e) => setActual(e.target.value)}
          className={campo}
        />
      </label>
      <label className={etiqueta}>
        {tc.nueva}
        <input
          required
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
          className={campo}
        />
        <span className="text-xs font-normal text-texto/70">{tc.ayuda}</span>
      </label>
      <label className={etiqueta}>
        {tc.repetir}
        <input
          required
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={repetida}
          onChange={(e) => setRepetida(e.target.value)}
          className={campo}
        />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={estado === "guardando"}
          className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
        >
          {estado === "guardando" ? tc.guardando : tc.guardar}
        </button>
        <span role="status" className="text-sm font-medium text-oscuro">
          {estado === "ok" && tc.listo}
          {error}
        </span>
      </div>
    </form>
  );
}
