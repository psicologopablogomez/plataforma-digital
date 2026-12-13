import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RUTA_DE_ROL, obtenerContexto, vistaActiva } from "@/lib/auth";
import { cerrarSesion } from "@/lib/acciones";
import { getDictionary, isLocale } from "@/lib/i18n";
import { tituloPagina } from "@/lib/metadata";
import { listaPaises } from "@/lib/paises";
import FormularioIngreso from "@/components/FormularioIngreso";
import { estilosBoton } from "@/components/Button";

export function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return tituloPagina(params, (t) => t.miEspacio.acceso.titulo, {
    robots: { index: false, follow: false },
  } satisfies Metadata);
}

// Puerta de entrada: sin sesión muestra el login; con sesión lleva a la vista de la persona
// (la que eligió con el selector o, si no, la de su rol principal).
export default async function Ingresar({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang);

  const ctx = await obtenerContexto();
  if (ctx && !ctx.activo) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
        <div className="mx-auto flex max-w-md flex-col items-start gap-3 rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-oscuro">{t.miEspacio.desactivada.titulo}</h1>
          <p className="text-texto/80">{t.miEspacio.desactivada.texto}</p>
          <form action={cerrarSesion.bind(null, lang)}>
            <button type="submit" className={estilosBoton("contorno")}>
              {t.miEspacio.salir}
            </button>
          </form>
        </div>
      </main>
    );
  }
  // Contraseña provisional: primero elige la suya.
  if (ctx?.debeCambiarClave) redirect(`/${lang}/cuenta/clave`);
  if (ctx) {
    const vista = await vistaActiva(ctx);
    if (vista) redirect(`/${lang}/${RUTA_DE_ROL[vista]}`);
    // Con sesión pero sin perfil o sin rol.
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
        <div className="mx-auto flex max-w-md flex-col items-start gap-3 rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-oscuro">{t.miEspacio.sinRol.titulo}</h1>
          <p className="text-texto/80">{t.miEspacio.sinRol.texto}</p>
          <form action={cerrarSesion.bind(null, lang)}>
            <button type="submit" className={estilosBoton("contorno")}>
              {t.miEspacio.salir}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
      <h1 className="mb-8 text-center font-editorial text-3xl text-oscuro sm:text-5xl">
        {t.miEspacio.titulo}
      </h1>
      <FormularioIngreso
        lang={lang}
        t={t.miEspacio}
        etapas={t.marca.etapas}
        paises={listaPaises(lang)}
        idiomas={t.agenda.form.idiomas}
      />
    </main>
  );
}
