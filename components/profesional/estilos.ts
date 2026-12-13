export const campo =
  "min-h-11 w-full rounded-lg border border-oscuro/20 bg-white px-3 py-2 text-base text-texto focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/30";
export const etiqueta = "flex flex-col gap-1 text-sm font-semibold text-oscuro";
export const botonChico =
  "min-h-11 rounded-full border border-azul px-4 py-2 text-sm font-semibold text-azul hover:bg-azul hover:text-white disabled:cursor-not-allowed disabled:opacity-60";
export const tarjeta = "rounded-2xl bg-white p-5 shadow-sm";
export const plantilla = (texto: string, valores: Record<string, string | number>) =>
  texto.replace(/\{(\w+)\}/g, (_, k) => String(valores[k] ?? ""));
