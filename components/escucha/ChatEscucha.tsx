"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { estilosBoton } from "@/components/Button";
import { campo } from "@/components/profesional/estilos";
import { formatoHora } from "@/lib/profesional/zona";

type Mensaje = { id: number; autor_id: string; texto: string; creado_en: string };
export type TextosChat = { escribe: string; enviar: string; vacio: string; cerrado: string; tu: string; otra: string; error: string };

// Chat de una escucha breve. Los mensajes llegan en tiempo real (Supabase Realtime) y, por si la conexión
// en vivo falla, se vuelve a consultar cada pocos segundos. Las reglas RLS de la base de datos dejan leer
// solo a los dos participantes y escribir solo mientras la sesión está en curso.
export default function ChatEscucha({
  sb,
  escuchaId,
  usuarioId,
  abierto,
  tz,
  idioma,
  textos,
}: {
  sb: SupabaseClient;
  escuchaId: string;
  usuarioId: string;
  abierto: boolean;
  tz: string;
  idioma: string;
  textos: TextosChat;
}) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(false);
  const ultimo = useRef(0);
  const fondo = useRef<HTMLDivElement | null>(null);

  const agregar = useCallback((nuevos: Mensaje[]) => {
    setMensajes((actual) => {
      const ids = new Set(actual.map((m) => m.id));
      const faltan = nuevos.filter((m) => !ids.has(m.id));
      if (faltan.length === 0) return actual;
      const lista = [...actual, ...faltan].sort((a, b) => a.id - b.id);
      ultimo.current = lista[lista.length - 1].id;
      return lista;
    });
  }, []);

  useEffect(() => {
    let activo = true;
    const traer = async () => {
      const { data } = await sb
        .from("mensajes_escucha")
        .select("id, autor_id, texto, creado_en")
        .eq("escucha_id", escuchaId)
        .gt("id", ultimo.current)
        .order("id");
      if (activo && data?.length) agregar(data as Mensaje[]);
    };
    traer();
    const canal = sb
      .channel(`escucha-${escuchaId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "mensajes_escucha", filter: `escucha_id=eq.${escuchaId}` },
        (p) => agregar([p.new as Mensaje]),
      )
      .subscribe();
    const respaldo = setInterval(traer, 5000);
    return () => {
      activo = false;
      clearInterval(respaldo);
      sb.removeChannel(canal);
    };
  }, [sb, escuchaId, agregar]);

  useEffect(() => {
    fondo.current?.scrollIntoView({ block: "end" });
  }, [mensajes.length]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const limpio = texto.trim();
    if (!limpio || enviando || !abierto) return;
    setEnviando(true);
    setError(false);
    const { data, error: err } = await sb
      .from("mensajes_escucha")
      .insert({ escucha_id: escuchaId, autor_id: usuarioId, texto: limpio.slice(0, 1000) })
      .select("id, autor_id, texto, creado_en")
      .single();
    setEnviando(false);
    if (err || !data) {
      setError(true);
      return;
    }
    agregar([data as Mensaje]);
    setTexto("");
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="log"
        aria-live="polite"
        className="flex h-72 flex-col gap-2 overflow-y-auto rounded-xl border border-oscuro/10 bg-fondo p-3"
      >
        {mensajes.length === 0 && <p className="text-sm text-texto/70">{textos.vacio}</p>}
        {mensajes.map((m) => {
          const mio = m.autor_id === usuarioId;
          return (
            <div key={m.id} className={mio ? "self-end text-right" : "self-start"}>
              <p className="text-xs text-texto/60">
                {mio ? textos.tu : textos.otra} · {formatoHora(m.creado_en, tz, idioma)}
              </p>
              <p
                className={`inline-block max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-left text-sm ${
                  mio ? "bg-azul text-white" : "bg-white text-oscuro"
                }`}
              >
                {m.texto}
              </p>
            </div>
          );
        })}
        <div ref={fondo} />
      </div>
      {abierto ? (
        <form onSubmit={enviar} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor={`msg-${escuchaId}`}>
            {textos.escribe}
          </label>
          <input
            id={`msg-${escuchaId}`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={1000}
            placeholder={textos.escribe}
            autoComplete="off"
            className={campo + " flex-1"}
          />
          <button
            type="submit"
            disabled={enviando || !texto.trim()}
            className={estilosBoton("principal", "py-2 disabled:cursor-not-allowed disabled:opacity-60")}
          >
            {textos.enviar}
          </button>
        </form>
      ) : (
        <p className="text-sm font-medium text-oscuro">{textos.cerrado}</p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-oscuro">
          {textos.error}
        </p>
      )}
    </div>
  );
}
