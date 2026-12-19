"use client";

import { useEffect, useRef } from "react";

// Logo animado de Senderomente (las líneas entrecortadas del sendero avanzan). Es un video corto en bucle:
// pesa mucho menos que un GIF. El video tiene fondo blanco, por eso se mezcla con "multiplicar": el blanco
// toma el color del encabezado y solo queda el logo. Se recorta a la zona del logo (el video es apaisado).
// Quien tiene activado "reducir movimiento" en su equipo ve el logo quieto.
export default function LogoAnimado({ className = "" }: { className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) video.current?.pause();
  }, []);
  return (
    <span aria-hidden="true" className={`relative isolate block aspect-square overflow-hidden bg-fondo ${className}`}>
      <video
        ref={video}
        src="/images/logo/logo-animado.mp4"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        tabIndex={-1}
        className="pointer-events-none absolute max-w-none mix-blend-multiply"
        style={{ width: "184.6%", left: "-43%", top: "-3%" }}
      />
    </span>
  );
}
