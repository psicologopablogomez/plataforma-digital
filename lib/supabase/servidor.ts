import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabaseClave, supabaseUrl } from "./config";

// Conexión con Supabase desde el servidor, a nombre de la persona que tiene la sesión abierta
// (lee su sesión de las cookies). Las reglas de seguridad (RLS) se aplican con SUS permisos.
export async function clienteServidor(): Promise<SupabaseClient | null> {
  // Leer las cookies primero: así toda página que dependa de la sesión es siempre dinámica
  // (nunca se genera de antemano en la compilación, aunque falten las variables).
  const almacen = await cookies();
  if (!supabaseUrl || !supabaseClave) return null;
  return createServerClient(supabaseUrl, supabaseClave, {
    cookies: {
      getAll: () => almacen.getAll(),
      setAll(lista) {
        // En páginas (Server Components) no se pueden escribir cookies; el proxy ya renovó la sesión.
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, options);
        } catch {}
      },
    },
  });
}
