import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requerirRol } from "@/lib/auth";
import { cerrarSesion } from "@/lib/acciones";
import { cambiarActivo, crearPaciente, restablecerClave } from "@/lib/acciones-cuentas";
import { getDictionary, isLocale } from "@/lib/i18n";
import { tituloPagina } from "@/lib/metadata";
import PanelProfesional from "@/components/PanelProfesional";
import SelectorVista from "@/components/SelectorVista";

export function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return tituloPagina(params, (t) => t.miEspacio.roles.profesional, {
    robots: { index: false, follow: false },
  } satisfies Metadata);
}

// Vista del profesional de salud (capa 2: requerirRol; capa 3: RLS en Supabase).
export default async function Profesional({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const ctx = await requerirRol(lang, "profesional");
  const t = getDictionary(lang);

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
      <h1 className="mb-8 text-center font-editorial text-3xl text-oscuro sm:text-5xl">
        {t.miEspacio.roles.profesional}
      </h1>
      <SelectorVista lang={lang} t={t.miEspacio} roles={ctx.roles} actual="profesional" />
      <PanelProfesional
        lang={lang}
        t={t.miEspacio}
        usuario={{ id: ctx.id, correo: ctx.correo }}
        atenciones={t.servicios.tipos.items.map((item, n) => ({
          id: ["individual", "pareja", "familiar", "migrantes"][n],
          texto: item.titulo,
        }))}
        especialidades={Object.entries(t.especialidades).map(([id, texto]) => ({ id, texto }))}
        alSalir={cerrarSesion.bind(null, lang)}
        alCrearPaciente={crearPaciente.bind(null, lang)}
        alRestablecer={restablecerClave.bind(null, lang)}
        alCambiarActivo={cambiarActivo.bind(null, lang)}
      />
    </main>
  );
}
