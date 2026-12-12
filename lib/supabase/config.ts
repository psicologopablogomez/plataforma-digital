// URL y clave pública ("publishable") de Supabase. Se pueden ver en el navegador: lo que protege
// los datos son las reglas de seguridad (RLS) de las tablas. La clave secreta NO va aquí.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseClave =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
