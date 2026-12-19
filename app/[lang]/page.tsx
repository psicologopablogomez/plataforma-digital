import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hayEvento, isLocale } from "@/lib/i18n";
import { fotoExiste } from "@/lib/fotos";
import { recursos } from "@/config/recursos";
import Foto from "@/components/Foto";
import HeroFondo from "@/components/HeroFondo";
import Button from "@/components/Button";
import AbrirTestButton from "@/components/AbrirTestButton";
import AbrirTestEnlace from "@/components/AbrirTestEnlace";
import Seccion from "@/components/Seccion";
import ProfessionalCard from "@/components/ProfessionalCard";
import { profesionales } from "@/config/profesionales";
import { site } from "@/config/site";
import { isPlaceholder } from "@/lib/i18n";
import { obtenerResenasGoogle } from "@/lib/google-resenas";
import ResenasGoogle from "@/components/ResenasGoogle";

// Página de inicio (esquema 6.1). Las fotos las sube Juan Pablo a
// /public/images/inicio/: mientras tanto se usan fondos de color.

// A qué parte de Servicios lleva cada frase (en el mismo orden del texto).
const anclasServicios = ["individual", "pareja", "familiar", "migrantes"];

// A dónde lleva cada tarjeta de "Cómo funciona" (en el mismo orden de los pasos).
// "test" abre la ventana del test de orientación.
const destinosPasos: { principal: "test" | string; secundaria?: string }[] = [
  { principal: "test", secundaria: "/agenda#escucha" },
  { principal: "/agenda" },
  { principal: "/servicios#tarifas", secundaria: "/ingresar" },
];

export default async function Home({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang);
  const i = t.inicio;
  const base = `/${lang}`;
  // Las guías se muestran solo cuando su PDF ya está subido.
  const hayGuias = recursos.some((r) => r.tipo === "guia" && r.archivo && fotoExiste(r.archivo));
  // Las 4 preguntas más importantes, tomadas de la lista completa (content "faq.items"):
  // solo para problemas graves, cómo son las sesiones, primera cita y urgencias.
  const faqDestacadas = [0, 1, 3, 11].map((n) => t.faq.items[n]);
  // Reseñas de Google: solo si ya están la llave y el lugar (si no, esta parte no se muestra).
  const google = await obtenerResenasGoogle(lang);
  const urlResena = site.links.googleResena;
  const hayEnlaceResena = !isPlaceholder(urlResena);

  return (
    <main>
      {/* 1. Portada: abre con la filosofía y la promesa */}
      <section className="relative bg-gradient-to-br from-oscuro to-azul text-white">
        {/* Foto de fondo (hero.jpg y hero-movil.jpg): si no está subida, queda el degradado */}
        <HeroFondo />
        <div className="relative mx-auto flex min-h-[70vh] max-w-4xl flex-col items-center justify-center gap-6 px-4 py-20 text-center [text-shadow:0_1px_14px_rgb(15_61_76/0.6)]">
          <h1 className="font-editorial text-4xl leading-tight sm:text-6xl">
            {t.marca.filosofia}
          </h1>
          <p className="max-w-2xl text-lg opacity-95 sm:text-xl">{t.marca.promesa}</p>
          <p className="text-base font-medium opacity-90">{i.hero.apoyo}</p>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <Button href={`${base}/agenda`} variante="acento">
              {i.hero.botonPrincipal}
            </Button>
            <AbrirTestButton variante="contornoClaro">
              {i.hero.botonSecundario}
            </AbrirTestButton>
          </div>
        </div>
      </section>

      {/* 2. ¿Te suena alguna de estas frases? */}
      <Seccion titulo={i.frases.titulo}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {i.frases.items.map((frase, n) => (
            <li key={frase}>
              <Link
                href={`${base}/servicios#${anclasServicios[n]}`}
                className="flex h-full items-center justify-center rounded-2xl bg-gradient-to-br from-oscuro to-azul p-6 text-center font-editorial text-xl text-white shadow-sm hover:from-azul hover:to-oscuro"
              >
                “{frase}”
              </Link>
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-8 max-w-2xl text-center text-lg text-texto/80">
          {i.frases.cierre}
        </p>
      </Seccion>

      {/* 3. Cómo funciona */}
      <Seccion titulo={i.comoFunciona.titulo} fondo="suave">
        <ol className="grid gap-6 md:grid-cols-3">
          {i.comoFunciona.pasos.map((paso, n) => {
            const accion = i.comoFunciona.acciones[n];
            const destino = destinosPasos[n];
            // Toda la tarjeta es clicable (la acción principal cubre la tarjeta);
            // la acción secundaria queda por encima, con su propio enlace.
            const principal =
              "text-azul after:absolute after:inset-0 after:rounded-2xl group-hover:text-oscuro focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-azul";
            return (
              <li
                key={paso.titulo}
                className="group relative flex flex-col rounded-2xl bg-white p-6 shadow-sm ring-1 ring-transparent transition hover:-translate-y-0.5 hover:shadow-md hover:ring-azul/40"
              >
                <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-azul text-lg font-bold text-white transition-colors group-hover:bg-naranja group-hover:text-oscuro">
                  {n + 1}
                </span>
                <h3 className="text-lg font-bold text-oscuro transition-colors group-hover:text-azul">
                  {paso.titulo}
                </h3>
                <p className="mt-2 text-texto/80">{paso.texto}</p>
                <div className="mt-auto flex flex-col pt-3 text-sm font-semibold">
                  {destino.principal === "test" ? (
                    <AbrirTestEnlace className={`${principal} min-h-11 self-start text-left`}>
                      {accion.principal} →
                    </AbrirTestEnlace>
                  ) : (
                    <Link href={`${base}${destino.principal}`} className={`${principal} inline-flex min-h-11 items-center self-start`}>
                      {accion.principal} →
                    </Link>
                  )}
                  {destino.secundaria && accion.secundaria && (
                    <Link
                      href={`${base}${destino.secundaria}`}
                      className="relative z-10 inline-flex min-h-11 items-center self-start text-texto/80 underline-offset-2 hover:text-azul hover:underline"
                    >
                      {accion.secundaria}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="mt-8 text-center text-lg font-semibold text-oscuro">
          {t.marca.etapas.join(" · ")}. {t.marca.lema}
        </p>
      </Seccion>

      {/* 4. En qué te acompañamos */}
      <Seccion titulo={i.acompanamos.titulo}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {i.acompanamos.items.map((item, n) => (
            <li key={item.titulo}>
              <Link
                href={`${base}/servicios#${anclasServicios[n]}`}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-oscuro/10 bg-white shadow-sm hover:border-azul hover:shadow-md"
              >
                <Foto
                  ruta={`/images/servicios/${anclasServicios[n]}.jpg`}
                  alt={item.titulo}
                  className="h-32"
                />
                <div className="flex flex-1 flex-col gap-1 p-5">
                  <h3 className="text-lg font-bold text-oscuro group-hover:text-azul">
                    {item.titulo}
                  </h3>
                  {item.subtitulo && (
                    <p className="text-sm font-medium text-azul">{item.subtitulo}</p>
                  )}
                  <p className="mt-1 text-sm text-texto/80">“{item.linea}”</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Seccion>

      {/* 5. Temas que trabajamos */}
      <Seccion id="temas" titulo={i.temas.titulo} fondo="suave">
        <ul className="flex flex-wrap justify-center gap-3">
          {profesionales[0].especialidades.map((id) => (
            <li key={id}>
              <Link
                href={`${base}/temas/${id}`}
                className="block rounded-full border border-azul/30 bg-white px-4 py-2 text-sm font-medium text-oscuro hover:border-azul hover:bg-azul hover:text-white"
              >
                {t.especialidades[id]}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-center text-sm text-texto/70">{t.temas.pista}</p>
      </Seccion>

      {/* 6. Quién te acompaña */}
      <Seccion titulo={i.quien.titulo}>
        <ProfessionalCard
          lang={lang}
          t={t}
          profesional={profesionales[0]}
          frase={i.quien.frase}
        />
      </Seccion>

      {/* 7. Recursos gratuitos y preguntas frecuentes, lado a lado para ocupar menos pantalla */}
      <Seccion fondo="suave">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
          <div>
            <h2 className="mb-5 font-editorial text-2xl text-oscuro">{i.recursos.titulo}</h2>
            <ul className="flex flex-col gap-3">
              {i.recursos.items.map((item, n) => (n === 0 || hayGuias) && (
                <li key={item.titulo} className="flex flex-col gap-1 rounded-xl bg-white p-4 shadow-sm">
                  <span className="w-fit rounded-full bg-turquesa/20 px-3 py-0.5 text-xs font-bold uppercase text-oscuro">
                    {item.tipo}
                  </span>
                  <p className="font-semibold text-oscuro">{item.titulo}</p>
                  {item.linea && <p className="text-sm text-texto/80">{item.linea}</p>}
                  {n === 0 ? (
                    <AbrirTestEnlace className="mt-1 min-h-11 w-fit text-left text-sm font-semibold text-azul underline-offset-4 hover:underline">
                      {item.boton} →
                    </AbrirTestEnlace>
                  ) : (
                    <Link href={`${base}/recursos`} className="mt-1 inline-flex min-h-11 w-fit items-center text-sm font-semibold text-azul underline-offset-4 hover:underline">
                      {i.recursos.verEnRecursos} →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <Button href={`${base}/recursos`} variante="contorno">
                {i.recursos.todos}
              </Button>
            </div>
          </div>

          <div>
            <h2 className="mb-5 font-editorial text-2xl text-oscuro">{i.faq.titulo}</h2>
            <div className="flex flex-col gap-3">
              {faqDestacadas.map((item) => (
                <details key={item.p} className="group rounded-xl bg-white p-4 shadow-sm open:shadow-md">
                  <summary className="-my-2.5 cursor-pointer list-none py-2.5 font-semibold text-oscuro marker:hidden hover:text-azul">
                    {item.p}
                  </summary>
                  <p className="mt-3 text-texto/80">{item.r}</p>
                </details>
              ))}
            </div>
            <div className="mt-4">
              <Button href={`${base}/preguntas-frecuentes`} variante="contorno">
                {i.faq.todas}
              </Button>
            </div>
          </div>
        </div>
      </Seccion>

      {/* 8. Próximo evento (sin ventana emergente) */}
      {hayEvento(t) && (
        <Seccion titulo={i.evento.titulo}>
          <div className="mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl bg-gradient-to-br from-oscuro to-azul p-8 text-white">
            <h3 className="font-editorial text-2xl">{i.evento.nombre}</h3>
            <p className="opacity-90">{i.evento.texto}</p>
            <p className="text-sm">
              <span className="font-semibold">{i.evento.etiquetaFecha}:</span>{" "}
              {i.evento.fecha}
              {" · "}
              <span className="font-semibold">{i.evento.etiquetaCosto}:</span>{" "}
              {i.evento.costo}
            </p>
            <div>
              <Button href={`${base}/eventos`} variante="acento">
                {i.evento.boton}
              </Button>
            </div>
          </div>
        </Seccion>

      )}

      {/* 9. Google: reseñas que rotan e invitación a dejar la tuya (solo aparece si hay datos) */}
      {(google || hayEnlaceResena) && (
        <Seccion titulo={i.google.titulo}>
          <div className="mx-auto flex max-w-5xl flex-col items-center gap-6">
            {google && (
              <>
                <p className="text-center text-sm text-texto/80">
                  <span className="font-bold text-oscuro">{google.puntaje.toFixed(1)}</span> ★ ·{" "}
                  {i.google.totalResenas.replace("{n}", String(google.total))} ·{" "}
                  {google.urlMapa ? (
                    <a href={google.urlMapa} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-azul">
                      Google
                    </a>
                  ) : (
                    "Google"
                  )}
                </p>
                <div className="w-full">
                  <ResenasGoogle resenas={google.resenas} anterior={i.google.anterior} siguiente={i.google.siguiente} etiqueta={i.google.titulo} />
                </div>
              </>
            )}
            {hayEnlaceResena && (
              <a
                href={urlResena}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-full border border-azul px-6 py-3 text-center text-base font-semibold text-azul hover:bg-azul hover:text-white"
              >
                {i.google.dejar}
              </a>
            )}
          </div>
        </Seccion>
      )}

      {/* 10. Cierre */}
      <section className="bg-gradient-to-br from-oscuro to-azul text-white">
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-16 text-center">
          <p className="font-editorial text-3xl sm:text-4xl">{t.marca.cierre}</p>
          <Button href={`${base}/agenda`} variante="acento">
            {i.cierre.boton}
          </Button>
        </div>
      </section>
    </main>
  );
}
