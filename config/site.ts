// Aquí viven el nombre, los precios, los enlaces y las líneas de crisis.
// Todo lo que diga [[POR DEFINIR: ...]] es un dato que todavía no tenemos:
// se muestra como texto de relleno visible. No inventar datos.

export const site = {
  name: "Senderomente", // provisional: puede cambiar a "Sendera"
  domain: "senderomente.com",
  email: "contacto@senderomente.com",
  // Correos de Google Workspace: contacto (público y envío), citas (respuestas de citas y pagos), equipo (avisos internos).
  correos: {
    contacto: "contacto@senderomente.com",
    citas: "citas@senderomente.com",
    equipo: "equipo@senderomente.com",
  },
  whatsapp: "+61404712121", // WhatsApp Business
  sessionMinutes: 50,

  // Precios por región. Cuando un valor no está definido, es un texto de relleno.
  prices: {
    CO: { currency: "COP", first: 100000, member4: 380000, member8: 720000 },
    AU: { currency: "AUD", first: 45, member4: 171, member8: 324 },
    OTROS: {
      currency: "USD",
      first: 25,
      member4: 95,
      member8: 180,
    },
  },

  // Enlaces: escucha gratuita (Cal.com) y redes. La primera cita y los pagos ya no usan enlaces
  // públicos: se reservan y se pagan dentro de Mi espacio.
  links: {
    agendaEscucha: "https://cal.com/senderomente/escucha-gratuita", // escucha gratuita, 10 min
    facebook: "https://www.facebook.com/people/Senderomente/61596785103836/",
    instagram: "https://www.instagram.com/senderomente/",
    tiktok: "[[POR DEFINIR]]",
    // Enlace para dejar una reseña en Google (se copia desde el perfil de empresa de Google).
    googleResena: "[[POR DEFINIR: enlace para dejar reseña en Google]]",
  },

  // Las líneas de ayuda en crisis por país están en config/crisis.ts.
} as const;

export type Site = typeof site;
