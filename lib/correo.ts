import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { site } from "@/config/site";

// Envío de correo por Google Workspace (SMTP de Gmail). SOLO en el servidor.
// Variables (en .env.local y en Vercel, nunca con NEXT_PUBLIC_ ni en el chat ni en GitHub):
//   CORREO_USUARIO    buzón que envía (por ejemplo contacto@senderomente.com)
//   CORREO_CLAVE_APP  "contraseña de aplicación" de Google de ese buzón (16 letras)
// Si falta alguna, no se envía nada y no se rompe ninguna página: la función devuelve false.

export const correoConfigurado = () => Boolean(process.env.CORREO_USUARIO && process.env.CORREO_CLAVE_APP);

let transporte: Transporter | null = null;
function obtenerTransporte() {
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: process.env.CORREO_USUARIO, pass: process.env.CORREO_CLAVE_APP },
    });
  }
  return transporte;
}

export type Correo = {
  para: string;
  asunto: string;
  texto: string;
  html?: string;
  responderA?: string;
};

export async function enviarCorreo(c: Correo): Promise<boolean> {
  if (!correoConfigurado()) return false;
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(c.para)) return false;
  try {
    await obtenerTransporte().sendMail({
      from: { name: site.name, address: process.env.CORREO_USUARIO as string },
      to: c.para,
      replyTo: c.responderA ?? site.correos.contacto,
      subject: c.asunto.slice(0, 200),
      text: c.texto,
      html: c.html,
    });
    return true;
  } catch (e) {
    console.error("[correo] no se pudo enviar:", e instanceof Error ? e.message : "error");
    return false;
  }
}

// Aviso interno al grupo equipo@. Nunca lleva datos clínicos. No interrumpe la acción que lo origina.
export async function avisarAlEquipo(asunto: string, texto: string): Promise<void> {
  await enviarCorreo({ para: site.correos.equipo, asunto: `[Senderomente] ${asunto}`, texto, responderA: site.correos.equipo });
}
