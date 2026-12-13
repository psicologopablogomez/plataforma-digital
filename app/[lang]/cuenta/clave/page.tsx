import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { obtenerContexto } from "@/lib/auth";
import { getDictionary, isLocale } from "@/lib/i18n";
import { tituloPagina } from "@/lib/metadata";
import FormularioClave from "@/components/FormularioClave";

export function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return tituloPagina(params, (t) => t.miEspacio.clave.titulo, {
    robots: { index: false, follow: false },
  } satisfies Metadata);
}

// Elegir o cambiar la contraseña. Exige sesión (proxy.ts y esta comprobación).
export default async function Clave({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const ctx = await obtenerContexto();
  if (!ctx || !ctx.activo) redirect(`/${lang}/ingresar`);
  const t = getDictionary(lang);
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
      <h1 className="mb-8 text-center font-editorial text-3xl text-oscuro sm:text-5xl">{t.miEspacio.titulo}</h1>
      {ctx.debeCambiarClave && (
        <p role="status" className="mx-auto mb-6 max-w-md rounded-xl bg-naranja/15 p-4 text-center font-medium text-oscuro">
          {t.miEspacio.clave.aviso}
        </p>
      )}
      <FormularioClave lang={lang} t={t.miEspacio} />
    </main>
  );
}
