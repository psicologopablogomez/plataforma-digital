// Reseñas de Google: se leen en el servidor con la API de Google Places (nueva).
// La llave (GOOGLE_PLACES_API_KEY) y el identificador del lugar (GOOGLE_PLACE_ID) viven solo en
// .env.local y en Vercel: nunca llegan al navegador. Si falta cualquiera de los dos, o Google
// falla, la función devuelve null y el sitio simplemente no muestra reseñas.
// Google entrega como máximo 5 reseñas por lugar; el resultado se guarda 6 horas.

export type ResenaGoogle = {
  autor: string;
  estrellas: number;
  cuando: string;
  texto: string;
};

export type ResumenGoogle = {
  puntaje: number;
  total: number;
  urlMapa: string | null;
  resenas: ResenaGoogle[];
};

type RespuestaGoogle = {
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: {
    rating?: number;
    relativePublishTimeDescription?: string;
    text?: { text?: string };
    originalText?: { text?: string };
    authorAttribution?: { displayName?: string };
  }[];
};

export async function obtenerResenasGoogle(lang: string): Promise<ResumenGoogle | null> {
  const llave = process.env.GOOGLE_PLACES_API_KEY;
  const lugar = process.env.GOOGLE_PLACE_ID;
  if (!llave || !lugar || !/^[A-Za-z0-9_-]{10,200}$/.test(lugar)) return null;

  try {
    const r = await fetch(
      `https://places.googleapis.com/v1/places/${lugar}?languageCode=${lang === "en" ? "en" : "es"}`,
      {
        headers: {
          "X-Goog-Api-Key": llave,
          "X-Goog-FieldMask": "rating,userRatingCount,googleMapsUri,reviews",
        },
        next: { revalidate: 21600 },
      },
    );
    if (!r.ok) return null;
    const d = (await r.json()) as RespuestaGoogle;
    const resenas = (d.reviews ?? [])
      .map((x) => ({
        autor: x.authorAttribution?.displayName?.trim() ?? "",
        estrellas: Math.round(x.rating ?? 0),
        cuando: x.relativePublishTimeDescription ?? "",
        texto: (x.text?.text ?? x.originalText?.text ?? "").trim(),
      }))
      // Solo las que traen comentario: una calificación sin texto no aporta en una tarjeta.
      .filter((x) => x.autor && x.texto && x.estrellas >= 1);
    if (resenas.length === 0 || !d.rating) return null;
    return {
      puntaje: d.rating,
      total: d.userRatingCount ?? resenas.length,
      urlMapa: d.googleMapsUri ?? null,
      resenas,
    };
  } catch {
    return null;
  }
}
