import "server-only";
import { createHash } from "node:crypto";
import { clienteAdmin } from "@/lib/supabase/admin";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Comprueba el enlace de incorporación y, si sirve, genera un acceso nuevo de un solo uso.
// Devuelve la ruta a la que llevar a la persona: a elegir su contraseña, o de vuelta a la página
// del enlace (que explica por qué no sirve). Solo lo llama la ruta POST /auth/incorporacion.
export async function prepararAccesoIncorporacion(lang: "es" | "en", token: string): Promise<string> {
  const volver = `/${lang}/incorporacion/${encodeURIComponent(token)}`;
  if (token.length < 20 || token.length > 100) return volver;
  try {
    const sb = clienteAdmin();
    const { data: inv } = await sb
      .from("invitaciones_profesional")
      .select("profesional_id, vence_en")
      .eq("token_hash", hashToken(token))
      .maybeSingle();
    if (!inv || new Date(inv.vence_en as string).getTime() < Date.now()) return volver;
    const id = inv.profesional_id as string;

    const { data: proceso } = await sb.from("incorporacion_profesional").select("estado").eq("profesional_id", id).maybeSingle();
    if (proceso?.estado !== "invitado") return volver;

    const { data: usuario } = await sb.auth.admin.getUserById(id);
    const correo = usuario?.user?.email;
    if (!correo) return volver;
    if (!usuario?.user?.email_confirmed_at) await sb.auth.admin.updateUserById(id, { email_confirm: true });

    const { data: enlace } = await sb.auth.admin.generateLink({ type: "recovery", email: correo });
    const hashed = enlace?.properties?.hashed_token;
    if (!hashed) return volver;
    return `/auth/confirmar?token_hash=${encodeURIComponent(hashed)}&type=recovery&next=${encodeURIComponent(`/${lang}/cuenta/clave`)}`;
  } catch {
    return volver;
  }
}
