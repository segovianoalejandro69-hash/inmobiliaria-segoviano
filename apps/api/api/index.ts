import type { FastifyInstance } from 'fastify';

/**
 * Function serverless de Vercel para la API de Nexo Inbox.
 *
 * Monta la app Fastify existente (`buildApp`, sin `listen()`) sobre el
 * servidor HTTP de la Function. No arranca workers BullMQ persists ni
 * Socket.io (en serverless el frontend degrada a polling); las colas se
 * encolan con `safeAdd` sin lanzar si Redis no está disponible y el puente
 * a n8n entrega por HTTP directo registrando en OutboxEvent.
 *
 * Todas las rutas útiles cuelgan de /api/v1 (ver src/routes/index.ts).
 * El frontend comprueba GET /health en la raíz: se redirige a /api/v1/health.
 */

interface VercelLikeRequest {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface VercelLikeResponse {
  statusCode?: number;
  setHeader?(name: string, value: string | string[]): unknown;
  end(chunk?: unknown): unknown;
}

let cachedApp: Promise<FastifyInstance> | undefined;

async function loadApp(): Promise<FastifyInstance> {
  if (!cachedApp) {
    cachedApp = import('../src/app')
      .then((mod) => mod.buildApp())
      .catch((error: unknown) => {
        cachedApp = undefined;
        throw error;
      });
  }
  return cachedApp;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse): Promise<void> {
  const url = req.url ?? '/';
  if (url === '/health' || url.startsWith('/health?')) {
    req.url = url.replace(/^\/health/, '/api/v1/health');
  }
  try {
    const app = await loadApp();
    await app.ready();
    app.server.emit('request', req, res);
  } catch (error: unknown) {
    console.error('[serverless] error:', error instanceof Error ? error.message : String(error));
    if ((res.statusCode ?? 200) < 400) res.statusCode = 500;
    res.end('Internal Server Error');
  }
}
