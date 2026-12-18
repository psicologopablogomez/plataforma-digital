import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hashToken } from "@/lib/incorporacion-acceso";
import { estilosBoton } from "@/components/Button";
import { getDictionary, isLocale } from "@/lib/i18n";
import { plantilla } from "@/components/profesional/estilos";
import { clienteAdmin } from "@/lib/supabase/admin";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Enlace de incorporación: el profesional lo abre, ve su bienvenida y pulsa "Empezar".
// Abrir la página no consume nada: solo el botón genera el acceso (así no lo gastan vistas previas).
export default async function Incorporacion({ params }: { params: Promise<{ lang: string; token: string }> }) {
  const { lang, token } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang).miEspacio.incorporacionEnlace;

  let nombre = "";
  let valido = false;
  try {
    const sb = clienteAdmin();
    const { data: inv } = await sb
      .from("invitaciones_profesional")
      .select("profesional_id, vence_en")
      .eq("token_hash", hashToken(decodeURIComponent(token)))
      .maybeSingle();
    if (inv && new Date(inv.vence_en as string).getTime() > Date.now()) {
      const [proceso, perfil] = await Promise.all([
        sb.from("incorporacion_profesional").select("estado").eq("profesional_id", inv.profesional_id as string).maybeSingle(),
        sb.from("perfiles").select("nombre").eq("id", inv.profesional_id as string).maybeSingle(),
      ]);
      valido = proceso.data?.estado === "invitado";
      nombre = (perfil.data?.nombre as string | null) ?? "";
    }
  } catch {
    valido = false;
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
      <div className="flex flex-col items-start gap-4 rounded-2xl border border-oscuro/10 bg-white p-8 shadow-sm">
        <h1 className="font-editorial text-3xl text-oscuro">{valido ? t.titulo : t.invalidoTitulo}</h1>
        {valido ? (
          <>
            <p className="text-lg text-texto/90">{plantilla(t.saludo, { nombre: nombre || "" })}</p>
            <p className="text-texto/80">{t.texto}</p>
            <ul className="flex list-disc flex-col gap-1 pl-6 text-texto/80 marker:text-azul">
              {t.necesitaras.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <form method="post" action="/auth/incorporacion">
              <input type="hidden" name="token" value={decodeURIComponent(token)} />
              <input type="hidden" name="lang" value={lang} />
              <button type="submit" className={estilosBoton("principal")}>
                {t.boton}
              </button>
            </form>
          </>
        ) : (
          <p className="text-texto/80">{t.invalido}</p>
        )}
      </div>
    </main>
  );
}
