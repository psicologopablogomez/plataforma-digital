import { cambiarVista } from "@/lib/acciones";
import type { Rol } from "@/lib/auth";
import type { Dictionary, Locale } from "@/lib/i18n";

// Selector para cambiar de vista entre los roles que la persona tiene. Solo aparece si tiene más
// de uno. Cambiar de vista NO da permisos: la base de datos decide con los roles reales.
export default function SelectorVista({
  lang,
  t,
  roles,
  actual,
}: {
  lang: Locale;
  t: Dictionary["miEspacio"];
  roles: Rol[];
  actual: Rol;
}) {
  if (roles.length < 2) return null;
  return (
    <nav
      aria-label={t.vista.cambiar}
      className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-oscuro/10 bg-white p-3"
    >
      <span className="px-2 text-sm font-semibold text-oscuro">{t.vista.etiqueta}:</span>
      {roles.map((r) => (
        <form key={r} action={cambiarVista.bind(null, lang, r)}>
          <button
            type="submit"
            aria-current={r === actual ? "page" : undefined}
            className={
              r === actual
                ? "min-h-11 rounded-full bg-azul px-4 py-2 text-sm font-semibold text-white"
                : "min-h-11 rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white"
            }
          >
            {t.roles[r]}
          </button>
        </form>
      ))}
    </nav>
  );
}
