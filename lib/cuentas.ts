import "server-only";
import { randomInt } from "node:crypto";
import { clienteAdmin } from "@/lib/supabase/admin";
import type { Rol } from "@/lib/auth";

// Operaciones con la LLAVE SECRETA sobre cuentas. Quien las llame debe comprobar ANTES, en el
// servidor, que la persona tiene permiso (ver lib/acciones-cuentas.ts).

const MAYUSCULAS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I ni O
const MINUSCULAS = "abcdefghijkmnpqrstuvwxyz"; // sin l ni o
const DIGITOS = "23456789"; // sin 0 ni 1
const TODOS = MAYUSCULAS + MINUSCULAS + DIGITOS;

const elegir = (conjunto: string) => conjunto[randomInt(conjunto.length)];

// Contraseña provisional aleatoria (criptográficamente segura) y fácil de leer por teléfono:
// sin caracteres que se confundan. Siempre trae mayúscula, minúscula y número.
export function generarClave(largo = 12) {
  const chars = [elegir(MAYUSCULAS), elegir(MINUSCULAS), elegir(DIGITOS)];
  while (chars.length < largo) chars.push(elegir(TODOS));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export type CodigoCuenta = "ok" | "existe" | "invalido" | "noConfigurado" | "otro";

function admin() {
  try {
    return clienteAdmin();
  } catch {
    return null;
  }
}

// Crea la cuenta con el correo ya confirmado y una contraseña provisional, y marca que debe
// cambiarla en el primer ingreso. Si algo falla a medias, borra la cuenta: nunca queda una cuenta
// con contraseña provisional SIN la obligación de cambiarla.
export async function crearCuentaConClave(opciones: {
  correo: string;
  nombre: string;
  rolPrincipal: Rol;
  rolesAdicionales: Rol[];
  asignarAProfesional?: string;
}): Promise<{ codigo: CodigoCuenta; id?: string; clave?: string; detalle?: string }> {
  const sb = admin();
  if (!sb) return { codigo: "noConfigurado" };
  const correo = opciones.correo.trim().toLowerCase();
  const clave = generarClave();

  const { data, error } = await sb.auth.admin.createUser({ email: correo, password: clave, email_confirm: true });
  if (error || !data?.user) {
    const existe = error?.code === "email_exists" || /already|registered/i.test(error?.message ?? "");
    return { codigo: existe ? "existe" : "otro", detalle: error?.message };
  }
  const id = data.user.id;

  const deshacer = async (detalle: string) => {
    await sb.auth.admin.deleteUser(id);
    return { codigo: "otro" as const, detalle };
  };

  const adicionales = opciones.rolesAdicionales.filter((r) => r !== opciones.rolPrincipal);
  const { error: errorPerfil } = await sb
    .from("perfiles")
    .update({
      nombre: opciones.nombre.trim().slice(0, 120) || null,
      rol_principal: opciones.rolPrincipal,
      roles_adicionales: adicionales,
      debe_cambiar_clave: true,
      activo: true,
    })
    .eq("id", id);
  if (errorPerfil) return deshacer(errorPerfil.message);

  if (opciones.asignarAProfesional) {
    const { error: errorAsig } = await sb
      .from("asignaciones")
      .insert({ profesional_id: opciones.asignarAProfesional, paciente_id: id });
    if (errorAsig) return deshacer(errorAsig.message);
  }
  return { codigo: "ok", id, clave };
}

// Nueva contraseña provisional para una cuenta existente. Primero se marca el cambio obligatorio
// y después se cambia la contraseña: si algo falla, el peor caso es pedir el cambio una vez de más.
export async function nuevaClaveProvisional(usuario: string): Promise<{ codigo: CodigoCuenta; clave?: string; detalle?: string }> {
  const sb = admin();
  if (!sb) return { codigo: "noConfigurado" };
  const { error: e1 } = await sb.from("perfiles").update({ debe_cambiar_clave: true }).eq("id", usuario);
  if (e1) return { codigo: "otro", detalle: e1.message };
  const clave = generarClave();
  const { error: e2 } = await sb.auth.admin.updateUserById(usuario, { password: clave });
  if (e2) return { codigo: "otro", detalle: e2.message };
  return { codigo: "ok", clave };
}

// Activa o desactiva una cuenta. Desactivar: primero se marca el perfil (la base de datos deja de
// reconocer a la persona) y luego se bloquea el ingreso en Supabase Auth. Activar: al revés.
export async function fijarActivo(usuario: string, activo: boolean): Promise<{ codigo: CodigoCuenta; detalle?: string }> {
  const sb = admin();
  if (!sb) return { codigo: "noConfigurado" };
  const actualizarPerfil = () => sb.from("perfiles").update({ activo }).eq("id", usuario);
  const bloqueo = () => sb.auth.admin.updateUserById(usuario, { ban_duration: activo ? "none" : "876000h" });

  if (!activo) {
    const { error } = await actualizarPerfil();
    if (error) return { codigo: "otro", detalle: error.message };
    const { error: e2 } = await bloqueo();
    if (e2) return { codigo: "otro", detalle: e2.message };
  } else {
    const { error } = await bloqueo();
    if (error) return { codigo: "otro", detalle: error.message };
    const { error: e2 } = await actualizarPerfil();
    if (e2) return { codigo: "otro", detalle: e2.message };
  }
  return { codigo: "ok" };
}

// Fija la contraseña elegida por la propia persona y baja la marca de cambio obligatorio.
export async function marcarClaveCambiada(usuario: string): Promise<boolean> {
  const sb = admin();
  if (!sb) return false;
  const { error } = await sb.from("perfiles").update({ debe_cambiar_clave: false }).eq("id", usuario);
  return !error;
}

// Cambia el correo de una cuenta: queda confirmado de inmediato (no se envía ningún correo) y se
// actualiza también el correo del perfil. Si el perfil no se puede actualizar, se devuelve el correo
// anterior para que Supabase Auth y el perfil nunca queden con correos distintos.
export async function cambiarCorreoCuenta(usuario: string, correo: string): Promise<{ codigo: CodigoCuenta; detalle?: string }> {
  const sb = admin();
  if (!sb) return { codigo: "noConfigurado" };
  const nuevo = correo.trim().toLowerCase();
  const { data: actual, error: e0 } = await sb.auth.admin.getUserById(usuario);
  const anterior = actual?.user?.email;
  if (e0 || !anterior) return { codigo: "otro", detalle: e0?.message ?? "No se encontró la cuenta." };
  if (anterior.toLowerCase() === nuevo) return { codigo: "ok" };

  const { error } = await sb.auth.admin.updateUserById(usuario, { email: nuevo, email_confirm: true });
  if (error) {
    const yaExiste = error.code === "email_exists" || /already|registered|exists/i.test(error.message);
    return { codigo: yaExiste ? "existe" : "otro", detalle: error.message };
  }
  const { error: e2 } = await sb.from("perfiles").update({ correo: nuevo }).eq("id", usuario);
  if (e2) {
    await sb.auth.admin.updateUserById(usuario, { email: anterior, email_confirm: true });
    return { codigo: "otro", detalle: e2.message };
  }
  return { codigo: "ok" };
}

// Crea la cuenta con el correo ya confirmado y SIN contraseña ni correo enviado: la persona entrará
// con un enlace de un solo uso (ver lib/acciones-incorporacion.ts). Si algo falla, borra la cuenta.
export async function crearCuentaSinClave(opciones: {
  correo: string;
  nombre: string;
  rolPrincipal: Rol;
}): Promise<{ codigo: CodigoCuenta; id?: string; detalle?: string }> {
  const sb = admin();
  if (!sb) return { codigo: "noConfigurado" };
  const correo = opciones.correo.trim().toLowerCase();
  const { data, error } = await sb.auth.admin.createUser({ email: correo, email_confirm: true });
  if (error || !data?.user) {
    const existe = error?.code === "email_exists" || /already|registered/i.test(error?.message ?? "");
    return { codigo: existe ? "existe" : "otro", detalle: error?.message };
  }
  const id = data.user.id;
  const { error: errorPerfil } = await sb
    .from("perfiles")
    .update({ nombre: opciones.nombre.trim().slice(0, 120) || null, rol_principal: opciones.rolPrincipal, roles_adicionales: [], activo: true })
    .eq("id", id);
  if (errorPerfil) {
    await sb.auth.admin.deleteUser(id);
    return { codigo: "otro", detalle: errorPerfil.message };
  }
  return { codigo: "ok", id };
}
