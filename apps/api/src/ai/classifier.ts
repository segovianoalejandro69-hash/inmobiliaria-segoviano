import type { ConversationIntent, LeadType, Urgency } from '@nexo/shared';
import { aiConfigured, completeChat } from './embeddings';

export type IntentSource = 'ai' | 'keywords';

export interface IntentClassification {
  intent: ConversationIntent;
  confidence: number;
  source: IntentSource;
  /** Segmentación IA: tipo de cliente. */
  leadType: LeadType | null;
  /** Segmentación IA: urgencia del mensaje. */
  urgency: Urgency;
  /** Segmentación IA: quiere visitar una propiedad. */
  wantsVisit: boolean;
  /** Resumen corto en español de lo que necesita el cliente (solo IA; null en fallback). */
  summary: string | null;
}

export type { LeadType, Urgency };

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
const VALID_LEAD_TYPES = new Set<string>(['BUYER', 'RENTER', 'SELLER', 'OTHER']);
const VALID_URGENCY = new Set<string>(['HIGH', 'MEDIUM', 'LOW']);

/** Etiquetas automáticas de segmento (backend) según la clasificación IA. */
export const SEGMENT_LABELS = {
  buyer: { name: 'seg-comprador', color: '#46617F' },
  renter: { name: 'seg-inquilino', color: '#6B7FA3' },
  seller: { name: 'seg-vendedor', color: '#8A6D5A' },
  visit: { name: 'seg-visita', color: '#9E5060' },
  urgencyHigh: { name: 'urgencia-alta', color: '#9E5060' },
  urgencyMedium: { name: 'urgencia-media', color: '#A08048' },
} as const;

/** Etiquetas de segmento a aplicar para una clasificación (se suman a las existentes). */
export function segmentLabelsFor(input: { intent?: ConversationIntent; leadType: LeadType | null; urgency: Urgency; wantsVisit: boolean }): Array<{ name: string; color: string }> {
  const labels: Array<{ name: string; color: string }> = [];
  if (input.leadType === 'BUYER') labels.push(SEGMENT_LABELS.buyer);
  if (input.leadType === 'RENTER') labels.push(SEGMENT_LABELS.renter);
  if (input.leadType === 'SELLER') labels.push(SEGMENT_LABELS.seller);
  if (input.wantsVisit) labels.push(SEGMENT_LABELS.visit);
  if (input.urgency === 'HIGH') labels.push(SEGMENT_LABELS.urgencyHigh);
  // La urgencia media por defecto no etiqueta saludos/OTHER (evita ruido de segmento).
  if (input.urgency === 'MEDIUM' && input.intent !== 'OTHER') labels.push(SEGMENT_LABELS.urgencyMedium);
  return labels;
}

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
  'desesperad',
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
  'no abre',
  'no me devuelve',
  'no me devuelv',
  'fianza',
  'casero',
  'sin poder sacar',
  'puerta del garaje',
  'no funciona la puerta',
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

const SELLER_PHRASES = [
  'vender mi',
  'rentar mi',
  'alquilar mi',
  'mi casa para vender',
  'mi casa para rentar',
  'mi casa para alquilar',
  'mi departamento para',
  'mi propiedad para',
  'tengo una casa para',
  'tengo un departamento para',
  'poner en venta',
  'poner en renta',
  'ofrecer mi propiedad',
];

const BUYER_PHRASES = [
  'comprar',
  'quiero comprar',
  'busco comprar',
  'me interesa comprar',
  'comprarme',
  'adquirir una casa',
  'adquirir un departamento',
];

const RENTER_PHRASES = [
  'busco un piso',
  'busco una casa',
  'busco departamento',
  'busco depa',
  'busco rentar',
  'quiero rentar',
  'quiero alquilar',
  'necesito rentar',
  'mudarnos',
  'mudanza',
  'para vivir',
  'encontrar un alquiler',
];

/** Tipo de cliente por palabras clave (fallback segmentación). */
export function deriveLeadTypeByKeywords(normalized: string): LeadType | null {
  if (countHits(normalized, SELLER_PHRASES) > 0) return 'SELLER';
  if (countHits(normalized, BUYER_PHRASES) > 0) return 'BUYER';
  if (countHits(normalized, RENTER_PHRASES) > 0) return 'RENTER';
  if (/^(?=.*\b(rentar|alquilar|alquiler|renta)\b)(?=.*\b(busco|necesito|quiero|buscamos|necesitamos)\b)/.test(normalized)) return 'RENTER';
  return null;
}

const URGENCY_HIGH_PHRASES = [
  'urgente',
  'hoy mismo',
  'es para hoy',
  'ahora mismo',
  'cuanto antes',
  'lo antes posible',
  'esta semana',
  'inmediat',
  'emergencia',
  'no puedo esperar',
  'a la brevedad',
  'llevo dias',
  'llevo varios dias',
];

const URGENCY_LOW_PHRASES = [
  'con calma',
  'sin prisa',
  'cuando haya tiempo',
  'algun dia',
  'solo mirando',
  'solo quiero informacion',
  'curiosidad',
  'por curiosidad',
];

/** Urgencia por palabras clave; HUMAN_REQUEST siempre es prioridad alta. */
export function deriveUrgencyByKeywords(normalized: string, intent: ConversationIntent): Urgency {
  if (intent === 'HUMAN_REQUEST') return 'HIGH';
  if (countHits(normalized, URGENCY_HIGH_PHRASES) > 0) return 'HIGH';
  if (countHits(normalized, URGENCY_LOW_PHRASES) > 0) return 'LOW';
  return 'MEDIUM';
}

const VISIT_PHRASES = [
  'visita',
  'quiero ver',
  'ir a ver',
  'conocer la propiedad',
  'conocer el departamento',
  'conocer la casa',
  'agendar una cita',
  'agendar una visita',
  'programar una visita',
  'gustaria ver',
];

/** ¿Quiere visitar una propiedad? (palabras clave). */
export function deriveWantsVisitByKeywords(normalized: string): boolean {
  return countHits(normalized, VISIT_PHRASES) > 0;
}

/**
 * Fallback determinista por palabras clave (español, sin tildes).
 * Orden de desempate: HUMAN_REQUEST > COMPLAINT > SUPPORT > SALES > OTHER.
 * Deriva también la segmentación (leadType/urgency/wantsVisit) sin IA.
 */
export function classifyByKeywords(text: string): IntentClassification {
  const normalized = normalize(text ?? '');
  const leadType = deriveLeadTypeByKeywords(normalized);
  const wantsVisit = deriveWantsVisitByKeywords(normalized);
  if (isExplicitHumanRequest(normalized)) {
    return { intent: 'HUMAN_REQUEST', confidence: 0.9, source: 'keywords', leadType, urgency: 'HIGH', wantsVisit, summary: null };
  }
  const scores: Array<{ intent: ConversationIntent; score: number }> = [
    { intent: 'COMPLAINT', score: countHits(normalized, COMPLAINT_PHRASES) },
    { intent: 'SUPPORT', score: countHits(normalized, SUPPORT_PHRASES) },
    { intent: 'SALES', score: countHits(normalized, SALES_PHRASES) },
  ];
  scores.sort((a, b) => b.score - a.score);
  const top = scores[0];
  if (!top || top.score === 0) {
    return { intent: 'OTHER', confidence: 0.5, source: 'keywords', leadType, urgency: deriveUrgencyByKeywords(normalized, 'OTHER'), wantsVisit, summary: null };
  }
  return {
    intent: top.intent,
    confidence: Math.min(0.6 + top.score * 0.1, 0.95),
    source: 'keywords',
    leadType: leadType ?? (top.intent === 'SALES' ? 'OTHER' : null),
    urgency: deriveUrgencyByKeywords(normalized, top.intent),
    wantsVisit,
    summary: null,
  };
}

export interface ParsedClassification {
  intent: ConversationIntent;
  confidence: number;
  leadType: LeadType | null;
  urgency: Urgency;
  wantsVisit: boolean;
  summary: string | null;
}

/**
 * Extrae y valida la clasificación completa de la respuesta del modelo.
 * Tolerante a texto antes/después del JSON (modelos de razonamiento free):
 * toma desde la primera `{` hasta la última `}`. Null si no sirve.
 */
export function parseIntentResponse(raw: string): ParsedClassification | null {
  if (!raw) return null;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    if (typeof data.intent !== 'string' || !VALID_INTENTS.has(data.intent)) return null;
    const confidence =
      typeof data.confidence === 'number' && Number.isFinite(data.confidence)
        ? Math.max(0, Math.min(1, data.confidence))
        : 0.6;
    const leadType =
      typeof data.leadType === 'string' && VALID_LEAD_TYPES.has(data.leadType) ? (data.leadType as LeadType) : null;
    const urgency =
      typeof data.urgency === 'string' && VALID_URGENCY.has(data.urgency) ? (data.urgency as Urgency) : 'MEDIUM';
    const wantsVisit = data.wantsVisit === true;
    const summary =
      typeof data.summary === 'string' && data.summary.trim() ? data.summary.trim().slice(0, 200) : null;
    return { intent: data.intent as ConversationIntent, confidence, leadType, urgency, wantsVisit, summary };
  } catch {
    return null;
  }
}

const CLASSIFIER_SYSTEM_PROMPT =
  'Analiza este mensaje de un cliente inmobiliario (venta y alquiler de propiedades) y responde ÚNICAMENTE con JSON válido, sin texto adicional: ' +
  '{"intent":"SALES|SUPPORT|COMPLAINT|HUMAN_REQUEST|OTHER","confidence":0.0,"leadType":"BUYER|RENTER|SELLER|OTHER","urgency":"HIGH|MEDIUM|LOW","wantsVisit":false,"summary":"qué necesita el cliente en español, máx. 15 palabras"}. ' +
  'intent: SALES (quiere comprar, vender, rentar o cotizar), SUPPORT (seguimiento, citas, trámites, pagos o problemas con un servicio ya contratado), COMPLAINT (queja, reclamo o mal servicio), HUMAN_REQUEST (pide una persona, asesor o agente real), OTHER (saludos, gracias u otro tema). ' +
  'leadType: BUYER quiere comprar, RENTER busca rentar/alquilar para vivir, SELLER quiere vender o rentar SU propiedad, OTHER si no aplica. ' +
  'urgency: HIGH si lo necesita hoy/urgente/inmediato o lleva días con un problema grave, LOW si solo pregunta sin prisa, MEDIUM en el resto. ' +
  'wantsVisit: true si quiere visitar, ver o agendar una cita para ver una propiedad.';

/**
 * Clasificación de intención: IA sólo si está configurada (completeChat con el
 * modelo free ya fijado por entorno en Vercel/OpenRouter) y fallback por
 * palabras clave ante cualquier fallo, vacío o no-configuración. Nunca lanza
 * y nunca activa un modelo de pago: completeChat respeta AI_MODEL/OPENAI_BASE_URL.
 * Una petición explícita de humano por palabras clave siempre gana (seguridad HITL).
 */
export async function classifyIntent(text: string): Promise<IntentClassification> {
  const body = (text ?? '').trim();
  if (!body) return { intent: 'OTHER', confidence: 0.5, source: 'keywords', leadType: null, urgency: 'MEDIUM', wantsVisit: false, summary: null };

  const keywordFallback = classifyByKeywords(body);

  if (!aiConfigured()) return keywordFallback;

  try {
    const raw = await completeChat(CLASSIFIER_SYSTEM_PROMPT, body.slice(0, 1000));
    const parsed = parseIntentResponse(raw);
    if (!parsed) return keywordFallback;
    if (keywordFallback.intent === 'HUMAN_REQUEST') return keywordFallback;
    return {
      intent: parsed.intent,
      confidence: parsed.confidence,
      source: 'ai',
      leadType: parsed.leadType ?? keywordFallback.leadType,
      urgency: parsed.intent === 'HUMAN_REQUEST' ? 'HIGH' : parsed.urgency,
      wantsVisit: parsed.wantsVisit || keywordFallback.wantsVisit,
      summary: parsed.summary,
    };
  } catch {
    return keywordFallback;
  }
}
