import type { Opcion } from "@/lib/opciones";
import { idPropia } from "@/lib/opciones";

const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";

// Casillas de un grupo (atenciones o áreas) para el formulario del superadministrador.
// Sin JavaScript en el navegador: las opciones propias viajan en campos ocultos.
export default function OpcionesAdmin({
  titulo,
  campoMarcadas,
  campoPropias,
  campoOtras,
  predefinidas,
  propias,
  marcadas,
}: {
  titulo: string;
  campoMarcadas: string;
  campoPropias: string;
  campoOtras: string;
  predefinidas: Opcion[];
  propias: string[];
  marcadas: string[];
}) {
  const caja = "flex min-h-11 items-center gap-3 rounded-xl border border-oscuro/15 px-3 py-1 text-sm";
  return (
    <fieldset>
      <legend className="font-bold text-oscuro">{titulo}</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {predefinidas.map((o) => (
          <label key={o.id} className={caja}>
            <input type="checkbox" name={campoMarcadas} value={o.id} defaultChecked={marcadas.includes(o.id)} className="h-5 w-5 shrink-0 accent-azul" />
            {o.texto}
          </label>
        ))}
        {propias.map((x) => (
          <label key={x} className={caja}>
            <input type="checkbox" name={campoMarcadas} value={idPropia(x)} defaultChecked={marcadas.includes(idPropia(x))} className="h-5 w-5 shrink-0 accent-azul" />
            <input type="hidden" name={campoPropias} value={x} />
            {x}
          </label>
        ))}
      </div>
      <label className="mt-3 flex flex-col gap-1 text-sm font-semibold text-oscuro">
        Otras (separadas por comas; se agregan a la lista)
        <input type="text" name={campoOtras} maxLength={200} className={campo} />
      </label>
    </fieldset>
  );
}
