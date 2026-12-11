import { env } from '../config/env';
import { DomainError } from '../domain/errors';

export class AiNotConfiguredError extends DomainError {
  constructor() {
    super(
      'IA no configurada: define AI_PROVIDER=openai con OPENAI_API_KEY o AI_PROVIDER=local con Ollama. No se ha generado ninguna respuesta.',
      503,
      'AI_NOT_CONFIGURED',
    );
  }
}

export const AI_UNAVAILABLE_MESSAGE =
  'IA no configurada. Configura AI_PROVIDER=openai (OPENAI_API_KEY) o AI_PROVIDER=local (Ollama) para generar sugerencias; no se ha inventado contenido.';

const EMBEDDING_MODEL = 'text-embedding-3-small';
const EMBEDDING_DIMENSIONS = 1536;

/** Base URL del proveedor compatible con OpenAI (OpenAI u OpenRouter). */
export function aiBaseUrl(): string {
  const raw = env.OPENAI_BASE_URL.trim();
  return (raw || 'https://api.openai.com/v1').replace(/\/$/, '');
}

function embeddingModel(): string {
  return aiBaseUrl().includes('openrouter.ai') ? 'openai/text-embedding-3-small' : EMBEDDING_MODEL;
}

function vectorLiteral(vector: number[]): string {
  const padded = [...vector];
  while (padded.length < EMBEDDING_DIMENSIONS) padded.push(0);
  return `[${padded.slice(0, EMBEDDING_DIMENSIONS).join(',')}]`;
}

export { vectorLiteral };

export function aiConfigured(): boolean {
  if (env.AI_PROVIDER === 'openai') return Boolean(env.OPENAI_API_KEY);
  if (env.AI_PROVIDER === 'local') return Boolean(env.OLLAMA_URL);
  return false;
}

/** Genera embeddings reales. Con AI_PROVIDER=none lanza un error explícito. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (env.AI_PROVIDER === 'none' || !aiConfigured()) throw new AiNotConfiguredError();
  if (env.AI_PROVIDER === 'openai') {
    const response = await fetch(`${aiBaseUrl()}/embeddings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: embeddingModel(), input: texts, dimensions: EMBEDDING_DIMENSIONS }),
    });
    if (!response.ok) throw new Error(`Proveedor IA (embeddings) respondió ${response.status}: ${await response.text()}`);
    const data = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
    return (data.data ?? []).map((item) => item.embedding ?? []);
  }

  const results: number[][] = [];
  for (const text of texts) {
    const response = await fetch(`${env.OLLAMA_URL.replace(/\/$/, '')}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: env.AI_MODEL, prompt: text }),
    });
    if (!response.ok) throw new Error(`Ollama embeddings respondió ${response.status}: ${await response.text()}`);
    const data = (await response.json()) as { embedding?: number[] };
    results.push(data.embedding ?? []);
  }
  return results;
}

/**
 * Modelos free de OpenRouter usados como respaldo cuando el principal
 * devuelve 429 (rate-limit upstream típico en modelos :free) o vacío.
 * Solo se usan si el proveedor es OpenRouter; con OpenAI real se respeta
 * únicamente AI_MODEL.
 */
const OPENROUTER_FREE_FALLBACKS = [
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'google/gemma-4-31b-it:free',
  'openrouter/free',
];

function chatModelCandidates(): string[] {
  const primary = env.AI_MODEL.trim();
  if (!aiBaseUrl().includes('openrouter.ai')) return [primary];
  const isFree = primary.includes(':free') || primary === 'openrouter/free';
  if (!isFree) return [primary];
  return [...new Set([primary, ...OPENROUTER_FREE_FALLBACKS])];
}

interface ChatCompletionChunk {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
      reasoning?: string;
      reasoning_content?: string;
    };
  }>;
}

function extractChatContent(data: ChatCompletionChunk): string {
  const message = data.choices?.[0]?.message;
  if (!message) return '';
  if (typeof message.content === 'string' && message.content.trim()) return message.content.trim();
  if (Array.isArray(message.content)) {
    const text = message.content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
    if (text) return text;
  }
  // Algunos modelos free de razonamiento devuelven solo el campo reasoning.
  const reasoning = (message.reasoning_content ?? message.reasoning ?? '').trim();
  return reasoning;
}

/** Llamada al LLM configurado. Nunca se usa cuando AI_PROVIDER=none. */
export async function completeChat(system: string, user: string): Promise<string> {
  if (!aiConfigured()) throw new AiNotConfiguredError();
  if (env.AI_PROVIDER === 'openai') {
    const candidates = chatModelCandidates();
    let lastError = '';
    for (const model of candidates) {
      try {
        const response = await fetch(`${aiBaseUrl()}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.OPENAI_API_KEY}`,
            'Content-Type': 'application/json',
            'X-Title': 'Inmobiliaria Segoviano CRM',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            temperature: 0.2,
            // Los modelos free de razonamiento consumen tokens pensando;
            // con un límite bajo la respuesta llegaría vacía.
            max_tokens: 1200,
          }),
        });
        if (!response.ok) {
          lastError = `Proveedor IA (chat) respondió ${response.status}: ${await response.text()}`;
          continue;
        }
        const data = (await response.json()) as ChatCompletionChunk;
        const content = extractChatContent(data);
        if (content) return content;
        lastError = `Proveedor IA (chat) respondió vacío con el modelo ${model}`;
      } catch (cause) {
        lastError = cause instanceof Error ? cause.message : String(cause);
      }
    }
    throw new Error(lastError || 'Proveedor IA (chat) sin respuesta');
  }
  const response = await fetch(`${env.OLLAMA_URL.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: env.AI_MODEL,
      stream: false,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Ollama chat respondió ${response.status}: ${await response.text()}`);
  const data = (await response.json()) as { message?: { content?: string } };
  return data.message?.content?.trim() ?? '';
}
