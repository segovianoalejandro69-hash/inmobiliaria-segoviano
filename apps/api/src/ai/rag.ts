import { randomUUID } from 'node:crypto';
import { prisma } from '../db';
import { aiConfigured, AI_UNAVAILABLE_MESSAGE, completeChat, embedTexts, vectorLiteral } from './embeddings';

export interface KnowledgeSource {
  id: string;
  source: string;
  content: string;
  score: number;
}

/** Divide un texto en fragmentos con solapamiento para RAG. */
export function chunkText(text: string, size = 900, overlap = 120): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(start + size, clean.length);
    chunks.push(clean.slice(start, end));
    if (end >= clean.length) break;
    start = Math.max(start + size - overlap, start + 1);
  }
  return chunks;
}

/** Indexa todos los artículos publicados en pgvector (embeddings reales). */
export async function indexHelpArticles(): Promise<{ articles: number; chunks: number }> {
  if (!aiConfigured()) {
    console.warn('[rag] IA no configurada: no se indexan documentos.');
    return { articles: 0, chunks: 0 };
  }
  const articles = await prisma.helpArticle.findMany({ where: { published: true } });
  let chunks = 0;
  for (const article of articles) {
    const pieces = chunkText(article.body);
    if (pieces.length === 0) continue;
    const vectors = await embedTexts(pieces);
    await prisma.$executeRaw`DELETE FROM "KnowledgeChunk" WHERE "articleId" = ${article.id}`;
    for (let i = 0; i < pieces.length; i += 1) {
      await prisma.$executeRaw`
        INSERT INTO "KnowledgeChunk" (id, "articleId", source, content, embedding, "createdAt")
        VALUES (${randomUUID()}, ${article.id}, ${`help:${article.slug}`}, ${pieces[i]}, ${vectorLiteral(vectors[i] ?? [])}::vector, NOW())
      `;
    }
    chunks += pieces.length;
  }
  return { articles: articles.length, chunks };
}

/** Búsqueda semántica real sobre pgvector (distancia coseno). */
export async function searchKnowledge(question: string, topK = 5): Promise<KnowledgeSource[]> {
  if (!aiConfigured()) return [];
  const [vector] = await embedTexts([question]);
  if (!vector) return [];
  const literal = vectorLiteral(vector);
  const rows = await prisma.$queryRaw<Array<{ id: string; source: string; content: string; score: number }>>`
    SELECT id, source, content, 1 - (embedding <=> ${literal}::vector) AS score
    FROM "KnowledgeChunk"
    WHERE embedding IS NOT NULL
    ORDER BY embedding <=> ${literal}::vector
    LIMIT ${topK}
  `;
  return rows.map((row) => ({ ...row, score: Number(row.score) }));
}

/** Respuesta RAG: con IA sin configurar devuelve un mensaje explícito, nunca inventa. */
export async function answerWithRag(question: string): Promise<{ answer: string; sources: KnowledgeSource[] }> {
  if (!aiConfigured()) return { answer: AI_UNAVAILABLE_MESSAGE, sources: [] };
  const sources = await searchKnowledge(question);
  if (sources.length === 0) {
    return {
      answer: 'No hay documentación indexada que responda a esta pregunta. Puedes indexar los artículos con POST /api/v1/ai/index.',
      sources: [],
    };
  }
  const context = sources.map((item, index) => `[${index + 1}] ${item.source}: ${item.content}`).join('\n\n');
  const answer = await completeChat(
    'Eres el asistente de Inmobiliaria Segoviano. Responde en español, de forma breve y precisa, usando SOLO el contexto proporcionado. Si el contexto no basta, dilo explícitamente. Cita las fuentes como [1], [2]...',
    `Contexto:\n${context}\n\nPregunta: ${question}`,
  );
  return { answer, sources };
}
