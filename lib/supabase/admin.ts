import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./config";

// Conexión con la LLAVE SECRETA de Supabase: se salta todas las reglas de seguridad (RLS).
// Reglas de uso:
//  - Solo en el servidor (este archivo importa "server-only": si se importa desde un componente
//    del navegador, el sitio no compila).
//  - Solo dentro de acciones de servidor que ANTES comprueben quién llama y qué rol tiene.
//  - La variable SUPABASE_SECRET_KEY nunca lleva el prefijo NEXT_PUBLIC_.
export function clienteAdmin(): SupabaseClient {
  const llave = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !llave) {
    throw new Error("Falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SECRET_KEY en el servidor.");
  }
  return createClient(supabaseUrl, llave, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
