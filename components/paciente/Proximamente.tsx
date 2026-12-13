import type { ContextoPaciente } from "@/lib/paciente/tipos";

// Las secciones que se construyen en las siguientes etapas muestran este aviso (sin datos de ejemplo).
export default function Proximamente({ ctx, titulo }: { ctx: ContextoPaciente; titulo: string }) {
  return (
    <section className="rounded-2xl border border-oscuro/10 bg-white p-6 shadow-sm sm:p-8">
      <h3 className="text-lg font-bold text-oscuro">{titulo}</h3>
      <p className="mt-2 text-texto/80">{ctx.t.proximamente}</p>
    </section>
  );
}
