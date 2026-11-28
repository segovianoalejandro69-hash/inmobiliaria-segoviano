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
    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts, dimensions: EMBEDDING_DIMENSIONS }),
    });
    if (!response.ok) throw new Error(`OpenAI embeddings respondió ${response.status}: ${await response.text()}`);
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

/** Llamada al LLM configurado. Nunca se usa cuando AI_PROVIDER=none. */
export async function completeChat(system: string, user: string): Promise<string> {
  if (!aiConfigured()) throw new AiNotConfiguredError();
  if (env.AI_PROVIDER === 'openai') {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.AI_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.2,
      }),
    });
    if (!response.ok) throw new Error(`OpenAI chat respondió ${response.status}: ${await response.text()}`);
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() ?? '';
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
