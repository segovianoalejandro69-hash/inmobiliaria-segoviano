import type { ConversationIntent } from '@nexo/shared';
import { aiConfigured, completeChat } from './embeddings';

export type IntentSource = 'ai' | 'keywords';

export interface IntentClassification {
  intent: ConversationIntent;
  confidence: number;
  source: IntentSource;
}

export const CONVERSATION_INTENTS: ConversationIntent[] = [
  'SALES',
  'SUPPORT',
  'COMPLAINT',
  'HUMAN_REQUEST',
  'OTHER',
];

/** Etiqueta automática por intención (se conserva junto a las existentes). */
export const INTENT_LABELS: Record<ConversationIntent, { name: string; color: string }> = {
  SALES: { name: 'intent-ventas', color: '#5A789E' },
  SUPPORT: { name: 'intent-soporte', color: '#A08048' },
  COMPLAINT: { name: 'intent-queja', color: '#9E5060' },
  HUMAN_REQUEST: { name: 'intent-humano', color: '#AB606E' },
  OTHER: { name: 'intent-otro', color: '#8A8D93' },
};

const VALID_INTENTS = new Set<string>(CONVERSATION_INTENTS);

/** Minúsculas sin tildes, para que el fallback en español no dependa de la escritura. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function countHits(normalized: string, phrases: string[]): number {
  return phrases.filter((phrase) => normalized.includes(phrase)).length;
}

/**
 * Patrones explícitos de petición de una persona (HUMAN_REQUEST).
 * Son deliberadamente fuertes: se aplican también como red de seguridad sobre
 * la clasificación de la IA, porque perder una derivación a humano es peor
 * que derivar de más. P. ej. "quiero hablar con una persona",
 * "necesito un asesor", "¿tienen un agente real?", "no quiero un bot".
 */
const HUMAN_PATTERNS: RegExp[] = [
  /\b(humano|humana)\b/,
  /\b(no|nunca|sin)\b[^.]{0,25}\b(bot|robot|maquina|automatico)\b/,
  /\b(persona|agente|asesor|asesora|ser humano)\s+(real|de verdad)\b/,
  /\b(hablar|habla|hablen|comunicarme|comunicar|contactar|pasenme|pasame|pasar|deriven|deriva|transfieran|conecten|atienda|atiende|atencion)\b[^.]{0,50}\b(humano|humana|persona|asesor|asesora|agente|ejecutivo|ejecutiva|representante|operador|operadora)\b/,
  /\b(quiero|necesito|prefiero|deseo|solicito|busco|pido|espero)\b[^.]{0,40}\b(humano|humana|persona|asesor|asesora|agente|ejecutivo|ejecutiva|representante|operador|operadora)\b/,
  /\b(asesor|asesora|agente|persona|humano|humana)\b[^.]{0,20}\bpor favor\b/,
  /\bpor favor\b[^.]{0,30}\b(asesor|asesora|agente|persona|humano|humana|ejecutivo)\b/,
];

function isExplicitHumanRequest(normalized: string): boolean {
  for (const pattern of HUMAN_PATTERNS) {
    if (pattern.test(normalized)) return true;
  }
  // "Quiero hablar ..." sólo cuenta si nombra a una persona.
  return /\bquiero hablar\b[^.]{0,40}\b(humano|humana|persona|asesor|asesora|agente|ejecutivo|representante|alguien|persona real)\b/.test(
    normalized,
  );
}

const COMPLAINT_PHRASES = [
  'queja',
  'quejarme',
  'reclam',
  'enojad',
  'molest',
  'furios',
  'indignad',
  'pesimo',
  'terrible',
  'horrible',
  'decepcion',
  'incompetente',
  'estaf',
  'fraude',
  'abus',
  'mal servicio',
  'mala atencion',
  'muy mal',
  'nunca responden',
  'no responden',
  'no contestan',
  'nunca contestan',
  'tardaron mucho',
  'tardanza',
  'demora injustific',
  'cobro indebido',
  'me cobraron',
  'cargo indebido',
  'incumpl',
  'demanda',
  'abogado',
  'denunci',
  'encanado',
  'encanada',
  'hart',
  'irritad',
  'descontent',
];

const SUPPORT_PHRASES = [
  'soporte',
  'ayuda con',
  'problema con',
  'no funciona',
  'no puedo acceder',
  'no puedo entrar',
  'error',
  'falla',
  'fallando',
  'seguimiento de mi',
  'estado de mi',
  'como va mi',
  'cuando es mi cita',
  'cambiar mi cita',
  'reagendar',
  'reprogramar',
  'documentos pendientes',
  'documento pendiente',
  'ya firme',
  'contrato firmado',
  'firma del contrato',
  'escritura',
  'mi tramite',
  'pago de mi',
  'mi mensualidad',
  'atrasado en mi pago',
  'se rompio',
  'reparacion de la',
  'mantenimiento de la',
  'quiero saber el estado',
  'donde esta mi',
  'no recibi',
  'no me llego',
];

const SALES_PHRASES = [
  'comprar',
  'quiero comprar',
  'interesado en comprar',
  'me interesa comprar',
  'precio',
  'cotizacion',
  'cotizar',
  'cuanto cuesta',
  'cuesta',
  'en venta',
  'vender mi',
  'quiero vender',
  'rentar',
  'renta',
  'alquiler',
  'alquilar',
  'invertir',
  'inversion',
  'inversionista',
  'credito hipotecario',
  'hipoteca',
  'enganche',
  'oferta',
  'propiedad en venta',
  'casa en venta',
  'departamento en venta',
  'terreno',
  'disponibilidad',
  'esta disponible',
  'sigue disponible',
  'agendar una visita',
  'quiero ver la casa',
  'quiero ver el departamento',
  'quiero ver la propiedad',
  'visita a la casa',
  'informes de la casa',
  'informes del departamento',
  'informes de la propiedad',
  'me interesa la casa',
  'me interesa el departamento',
  'me interesa la propiedad',
];

/**
 * Fallback determinista por palabras clave (español, sin tildes).
 * Orden de desempate: HUMAN_REQUEST > COMPLAINT > SUPPORT > SALES > OTHER.
 */
export function classifyByKeywords(text: string): IntentClassification {
  const normalized = normalize(text ?? '');
  if (isExplicitHumanRequest(normalized)) {
    return { intent: 'HUMAN_REQUEST', confidence: 0.9, source: 'keywords' };
  }
  const scores: Array<{ intent: ConversationIntent; score: number }> = [
    { intent: 'COMPLAINT', score: countHits(normalized, COMPLAINT_PHRASES) },
    { intent: 'SUPPORT', score: countHits(normalized, SUPPORT_PHRASES) },
    { intent: 'SALES', score: countHits(normalized, SALES_PHRASES) },
  ];
  scores.sort((a, b) => b.score - a.score);
  const top = scores[0];
  if (!top || top.score === 0) {
    return { intent: 'OTHER', confidence: 0.5, source: 'keywords' };
  }
  return {
    intent: top.intent,
    confidence: Math.min(0.6 + top.score * 0.1, 0.95),
    source: 'keywords',
  };
}

/** Extrae y valida {intent, confidence} de la respuesta del modelo. Null si no sirve. */
export function parseIntentResponse(raw: string): { intent: ConversationIntent; confidence: number } | null {
  if (!raw) return null;
  const match = raw.match(/\{[\s\S]*?\}/);
  if (!match) return null;
  try {
    const data = JSON.parse(match[0]) as { intent?: unknown; confidence?: unknown };
    if (typeof data.intent !== 'string' || !VALID_INTENTS.has(data.intent)) return null;
    const confidence =
      typeof data.confidence === 'number' && Number.isFinite(data.confidence)
        ? Math.max(0, Math.min(1, data.confidence))
        : 0.6;
    return { intent: data.intent as ConversationIntent, confidence };
  } catch {
    return null;
  }
}

const CLASSIFIER_SYSTEM_PROMPT =
  'Clasifica la intención de este mensaje de un cliente inmobiliario en UNA sola categoría: ' +
  'SALES (quiere comprar, vender, rentar o cotizar una propiedad), ' +
  'SUPPORT (seguimiento, citas, trámites, pagos, problemas con un servicio ya contratado) o ' +
  'COMPLAINT (queja, reclamo, enojo o mal servicio), ' +
  'HUMAN_REQUEST (pide hablar con una persona, asesor o agente real) o OTHER (saludos, gracias u otro tema). ' +
  'Responde ÚNICAMENTE con JSON válido: {"intent":"...","confidence":0.0} sin texto adicional.';

/**
 * Clasificación de intención: IA sólo si está configurada (completeChat con el
 * modelo free ya fijado por entorno en Vercel/OpenRouter) y fallback por
 * palabras clave ante cualquier fallo, vacío o no-configuración. Nunca lanza
 * y nunca activa un modelo de pago: completeChat respeta AI_MODEL/OPENAI_BASE_URL.
 * Una petición explícita de humano por palabras clave siempre gana (seguridad HITL).
 */
export async function classifyIntent(text: string): Promise<IntentClassification> {
  const body = (text ?? '').trim();
  if (!body) return { intent: 'OTHER', confidence: 0.5, source: 'keywords' };

  const keywordFallback = classifyByKeywords(body);

  if (!aiConfigured()) return keywordFallback;

  try {
    const raw = await completeChat(CLASSIFIER_SYSTEM_PROMPT, body.slice(0, 1000));
    const parsed = parseIntentResponse(raw);
    if (!parsed) return keywordFallback;
    if (keywordFallback.intent === 'HUMAN_REQUEST') return keywordFallback;
    return { intent: parsed.intent, confidence: parsed.confidence, source: 'ai' };
  } catch {
    return keywordFallback;
  }
}
