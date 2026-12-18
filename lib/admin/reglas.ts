import { MAX_TOKENS_COMPRADOS_POR_SEMANA, MINUTOS_ESCUCHA, MINUTOS_PARA_ENTRAR, MINUTOS_VIGENCIA_SOLICITUD, HORAS_DISPONIBILIDAD } from "@/lib/escucha/semana";
import { PRECIO_TOKEN_COP } from "@/lib/pagos/precios";

// Reglas que se programaron con un supuesto, porque todavía no las ha decidido el superadministrador.
// Cuando se decida una, se ajusta el código y se quita de esta lista.
export const REGLAS_PROVISIONALES: { tema: string; regla: string }[] = [
  { tema: "Escucha breve", regla: `Todos los precios se definen en pesos (el token extra cuesta COP ${PRECIO_TOKEN_COP}). En AUD y USD se calculan con una tasa de cambio automática (ExchangeRate-API, diaria); si la fuente falla se usa una tasa de respaldo fija. Cada pago queda registrado en la moneda y el monto en que se cobró.` },
  { tema: "Escucha breve", regla: "La semana de los tokens empieza el lunes en hora de Colombia, también para pacientes en otros países." },
  { tema: "Escucha breve", regla: `Una solicitud sin respuesta vence a los ${MINUTOS_VIGENCIA_SOLICITUD} minutos. Si el profesional acepta, el paciente tiene ${MINUTOS_PARA_ENTRAR} minutos para entrar.` },
  { tema: "Escucha breve", regla: `"Estoy disponible" se apaga solo a las ${HORAS_DISPONIBILIDAD} horas.` },
  { tema: "Escucha breve", regla: `Los chats (sesiones de ${MINUTOS_ESCUCHA} minutos) se guardan sin plazo de borrado.` },
  { tema: "Escucha breve", regla: `El límite de ${MAX_TOKENS_COMPRADOS_POR_SEMANA} tokens comprados por semana cuenta también los pagos en verificación.` },
  { tema: "Pagos", regla: "Un paciente puede tener como máximo 5 pagos pendientes. Los de tarjeta abandonados dejan de contar tras 1 hora." },
  { tema: "Pagos", regla: "En el resumen, cada pago se atribuye al profesional asignado. Si el paciente no tiene o tiene varios, queda \"Sin atribuir\"." },
  { tema: "Pagos", regla: "Pendiente de cobro = transferencias por verificar y citas marcadas como pendientes. No cuenta los intentos con tarjeta sin terminar." },
  { tema: "Pagos a profesionales", regla: "La comisión de la plataforma es 15 % (se puede probar otra en la pestaña). El costo de tarjeta es una estimación de las tarifas de Stripe Australia." },
  { tema: "Pagos a profesionales", regla: "El pago es mensual: se marca como pagado cuando termina el mes (hora de Colombia). La transferencia la haces tú desde tu banco." },
  { tema: "Pagos a profesionales", regla: "Se paga por atención marcada como realizada. Los tokens comprados se atribuyen al profesional asignado al paciente." },
  { tema: "Pagos", regla: "Las transferencias en dólares americanos se reciben en la cuenta de Australia." },
  { tema: "Resumen", regla: "Las citas se cuentan de lunes a domingo y los pagos por mes, cada moneda por separado, sin convertir." },
  { tema: "Privacidad", regla: "El superadministrador no puede leer chats de escucha ni cuestionarios y sus respuestas." },
  { tema: "Privacidad", regla: "De los pacientes de otros profesionales el panel muestra el nombre y el estado. En Usuarios se ve además el correo para administrar la cuenta." },
  { tema: "Materiales", regla: "Un PDF de material puede pesar hasta 10 MB y solo se puede retirar lo que el paciente no ha completado." },
];
