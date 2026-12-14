"use client";

import { useEffect } from "react";

// Avisos sonoros de una escucha: un tono cuando falta 1 minuto y tres al terminar.
// Los tonos se programan de antemano en el reloj de audio del navegador: así suenan a tiempo aunque la persona
// esté en otra pestaña (por ejemplo en Meet), donde los temporizadores normales se retrasan.
// Además, el título de la pestaña muestra el tiempo que falta.
export function useAlertasFin(finIso: string | null, textoRestante: string) {
  useEffect(() => {
    if (!finIso) return;
    const faltan = (new Date(finIso).getTime() - Date.now()) / 1000;
    if (faltan <= 0) return;
    let audio: AudioContext | null = null;
    try {
      audio = new AudioContext();
      void audio.resume();
      const tono = (en: number, frecuencia: number) => {
        const o = audio!.createOscillator();
        const g = audio!.createGain();
        const t = audio!.currentTime + en;
        o.frequency.value = frecuencia;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g).connect(audio!.destination);
        o.start(t);
        o.stop(t + 0.55);
      };
      if (faltan > 60) tono(faltan - 60, 660);
      for (const i of [0, 1, 2]) tono(faltan + i * 0.7, 880);
    } catch {
      // Sin audio disponible: queda el reloj en pantalla.
    }
    return () => {
      const a = audio;
      if (!a) return;
      // Si la sesión se cerró antes de tiempo se cancelan los tonos; si llegó a su fin, se dejan sonar.
      if (new Date(finIso).getTime() - Date.now() > 2000) void a.close();
      else setTimeout(() => void a.close(), 4000);
    };
  }, [finIso]);

  useEffect(() => {
    if (!finIso) return;
    const original = document.title;
    return () => {
      document.title = original;
    };
  }, [finIso]);

  useEffect(() => {
    if (finIso) document.title = `⏱ ${textoRestante} · Senderomente`;
  }, [finIso, textoRestante]);
}
