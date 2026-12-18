import { notFound } from "next/navigation";
import { getDictionary, isLocale } from "@/lib/i18n";
import { tituloPagina } from "@/lib/metadata";
import { whatsappHref } from "@/lib/whatsapp";
import Button from "@/components/Button";
import RecuadroAgenda from "@/components/RecuadroAgenda";

export function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return tituloPagina(params, (t) => t.paginas.agenda);
}

// La primera cita se reserva y se paga dentro de Mi espacio: aquí se explica el camino
// y se lleva a crear la cuenta o a entrar.
export default async function Agenda({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang);
  const a = t.agenda;

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <header className="mx-auto mb-10 max-w-3xl text-center">
        <h1 className="font-editorial text-3xl text-oscuro sm:text-5xl">{a.titulo}</h1>
        <p className="mt-4 text-lg text-texto/80">{a.texto}</p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <section className="flex flex-col gap-6 rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8">
          <ol className="flex flex-col gap-5">
            {a.camino.pasos.map((p, n) => (
              <li key={p.titulo} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-azul font-bold text-white"
                >
                  {n + 1}
                </span>
                <div>
                  <h2 className="text-lg font-bold text-oscuro">{p.titulo}</h2>
                  <p className="text-texto/80">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-4">
            <Button href={`/${lang}/registro`}>{a.camino.crear}</Button>
            <Button href={`/${lang}/ingresar`} variante="contorno">
              {a.camino.yaTengo}
            </Button>
          </div>
          <p className="text-sm text-texto/70">{a.camino.nota}</p>
        </section>

        <aside
          id="escucha"
          className="h-fit scroll-mt-24 rounded-2xl bg-gradient-to-br from-oscuro to-azul p-6 text-white lg:sticky lg:top-24"
        >
          <RecuadroAgenda t={a.lateral} wa={whatsappHref(t.whatsapp.mensaje)} />
        </aside>
      </div>
    </main>
  );
}
