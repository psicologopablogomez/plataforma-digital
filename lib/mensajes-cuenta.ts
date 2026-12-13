// Mensaje listo para copiar y pegar en WhatsApp con los datos de ingreso.
// Es texto plano a propósito (WhatsApp muestra tal cual los saltos de línea).
export function mensajeWhatsApp(datos: {
  lang: string;
  nombre: string | null;
  correo: string;
  clave: string;
  sitio: string; // por ejemplo https://senderomente.com
  restablecida?: boolean;
}) {
  const en = datos.lang === "en";
  const enlace = `${datos.sitio}/${en ? "en" : "es"}/ingresar`;
  const quien = datos.nombre?.trim() || datos.correo;
  if (en) {
    return [
      datos.restablecida ? `Hi ${quien}, we reset your password for Senderomente.` : `Hi ${quien}, welcome to Senderomente.`,
      `Sign in here: ${enlace}`,
      `User: ${datos.correo}`,
      `Temporary password: ${datos.clave}`,
      `When you sign in we will ask you to create your own password.`,
    ].join("\n");
  }
  return [
    datos.restablecida ? `Hola ${quien}, restablecimos tu contraseña de Senderomente.` : `Hola ${quien}, te damos la bienvenida a Senderomente.`,
    `Ingresa aquí: ${enlace}`,
    `Usuario: ${datos.correo}`,
    `Contraseña provisional: ${datos.clave}`,
    `Al entrar te pediremos crear tu propia contraseña.`,
  ].join("\n");
}
