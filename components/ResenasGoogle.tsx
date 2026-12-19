"use client";

import { useEffect, useRef, useState } from "react";
import type { ResenaGoogle } from "@/lib/google-resenas";

// Carrusel de reseñas de Google. Avanza solo cada pocos segundos y vuelve al principio;
// se detiene al pasar el cursor o enfocar con el teclado, y no se mueve solo para quien tiene
// activado "reducir movimiento". Siempre se puede avanzar con las flechas o deslizando.
const SEGUNDOS = 6;

export default function ResenasGoogle({
  resenas,
  anterior,
  siguiente,
  etiqueta,
}: {
  resenas: ResenaGoogle[];
  anterior: string;
  siguiente: string;
  etiqueta: string;
}) {
  const pista = useRef<HTMLUListElement>(null);
  const [pausa, setPausa] = useState(false);

  const mover = (dir: 1 | -1) => {
    const el = pista.current;
    const tarjeta = el?.firstElementChild as HTMLElement | null;
    if (!el || !tarjeta) return;
    const paso = tarjeta.offsetWidth + 16;
    const fin = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    if (dir === 1 && fin) el.scrollTo({ left: 0, behavior: "smooth" });
    else if (dir === -1 && el.scrollLeft <= 4) el.scrollTo({ left: el.scrollWidth, behavior: "smooth" });
    else el.scrollBy({ left: dir * paso, behavior: "smooth" });
  };

  useEffect(() => {
    if (pausa || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => mover(1), SEGUNDOS * 1000);
    return () => clearInterval(id);
  }, [pausa]);

  return (
    <div
      role="region"
      aria-label={etiqueta}
      className="relative"
      onMouseEnter={() => setPausa(true)}
      onMouseLeave={() => setPausa(false)}
      onFocus={() => setPausa(true)}
      onBlur={() => setPausa(false)}
    >
      <ul
        ref={pista}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {resenas.map((r, n) => (
          <li
            key={n}
            className="flex min-h-44 shrink-0 basis-full snap-start flex-col gap-2 rounded-2xl bg-white p-5 shadow-sm md:basis-[calc(50%-0.5rem)] lg:basis-[calc(33.333%-0.7rem)]"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-azul text-base font-bold text-white"
              >
                {r.autor.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold text-oscuro">{r.autor}</p>
                <p className="text-xs text-texto/70">{r.cuando}</p>
              </div>
            </div>
            <p className="text-lg leading-none text-naranja" aria-label={`${r.estrellas} / 5`}>
              {"★".repeat(r.estrellas)}
              <span className="text-oscuro/20">{"★".repeat(5 - r.estrellas)}</span>
            </p>
            <p className="line-clamp-5 text-sm text-texto">{r.texto}</p>
          </li>
        ))}
      </ul>
      {resenas.length > 1 && (
        <div className="mt-3 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => mover(-1)}
            aria-label={anterior}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-azul text-azul hover:bg-azul hover:text-white"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => mover(1)}
            aria-label={siguiente}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-azul text-azul hover:bg-azul hover:text-white"
          >
            ›
          </button>
        </div>
      )}
    </div>
  );
}
