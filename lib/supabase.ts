import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

// Conexión con Supabase desde el navegador. Usa solo la URL del proyecto y la clave pública
// ("publishable"), que están hechas para verse en el navegador: lo que protege los datos son
// las reglas de seguridad de cada tabla (RLS) que se crean en supabase/migrations/.
// La clave secreta nunca va aquí.
//
// Variables en Vercel (Settings > Environment Variables):
//   NEXT_PUBLIC_SUPABASE_URL
//   NEXT_PUBLIC_SUPABASE_ANON_KEY   (la "publishable key")
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const clave =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabaseListo = Boolean(url && clave);

let cliente: SupabaseClient | null = null;

export function supabase(): SupabaseClient | null {
  if (!url || !clave) return null;
  cliente ??= createBrowserClient(url, clave);
  return cliente;
}
