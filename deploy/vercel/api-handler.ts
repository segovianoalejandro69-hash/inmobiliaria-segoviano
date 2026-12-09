/**
 * Nexo Inbox — BORRADOR de adaptador serverless para la API Fastify.
 *
 * NO sustituye al backend actual (apps/api). Es un borrador compile-friendly
 * para preparar la clase de despliegue: NO se ha desplegado ni probado contra
 * Vercel. Lee `docs/VERCEL.md` y `docs/DESPLEGUE-VERCEL.md` antes de usarlo.
 *
 * ---------------------------------------------------------------------------
 * QUÉ HAY QUE INSTALAR / CONFIGURAR (cuando el backend tenga entrypoint listo)
 * ---------------------------------------------------------------------------
 *   npm install --prefix apps/api @fastify/aws-lambda @vercel/functions
 *   npm install --prefix apps/api -D @types/node
 *
 * La app Fastify DEBE exportarse sin llamar a `listen()` en serverless, p. ej.:
 *
 *   // apps/api/src/app.ts
 *   export function createApp() { return Fastify({ logger: true }) ... }
 *   export default createApp();          // o export { app }
 *
 * Después: copiar este fichero a `api/index.ts` del proyecto API de Vercel (o
 * apuntar el Root Directory a la carpeta que contenga `api/`), y reemplazar
 * el valor por defecto de `NEXO_API_APP_MODULE` por la ruta real del módulo.
 *
 * Variante equivalente con el adaptador de AWS Lambda (patrón documentado por
 * Fastify; requiere un runtime compatible con Lambda o una envolvente propia):
 *
 *   import awsLambdaFastify from '@fastify/aws-lambda';
 *   const fastify = await loadApp();
 *   export const handler = awsLambdaFastify(fastify, {
 *     serializeLambdaArguments: true,
 *   });
 *
 * ---------------------------------------------------------------------------
 * LIMITACIONES REALES EN SERVERLESS (no son detalles menores)
 * ---------------------------------------------------------------------------
 * 1. BullMQ / workers persistentes: una Function muere al devolver la
 *    respuesta o al llegar a `maxDuration`. `queue.process()` NO sobrevive.
 *    Usar Vercel Queues (beta) / QStash, o mantener el worker actual en un
 *    servicio externo (Fly.io, Railway, Cloud Run) conectado a Redis.
 *    Patrón outbox + idempotencia (`dedupeKey`, `externalId`) sigue obligatorio.
 * 2. IMAP IDLE: conexión TCP abierta, incompatible con Functions. Usar worker
 *    externo siempre activo o Vercel Schedules con polling (`SEARCH UNSEEN`).
 *    En Hobby el intervalo mínimo realista es de 15 min; en Pro, 1 min.
 * 3. WebSockets (Socket.io): requieren Fluid compute activo (por defecto en
 *    proyectos nuevos). Cliente con `transports: ['websocket']` y `path`
 *    correcto; salas/presence/typing en Redis (`@socket.io/redis-adapter`),
 *    nunca en memoria. La conexión se corta en `maxDuration` → reconectar y
 *    re-suscribirse a `inbox:global` / `conversation:<id>`.
 * 4. `maxDuration`: 300 s en Hobby; 300 s por defecto / hasta 800 s en Pro
 *    (1800 s en beta con requisitos adicionales). Ponerlo en `vercel-api.json`.
 *    Los webhooks deben responder 200 rápido y encolar el trabajo pesado.
 * 5. Prisma: usar URL *pooled* (Supabase/Neon) y, si hace falta,
 *    `attachDatabasePool` de `@vercel/functions`. Migraciones fuera de la
 *    Function (CI o local con la URL directa). Crear extensiones (pgvector)
 *    en Supabase antes de desplegar.
 * 6. Firma de webhooks: el adaptador Meta/WhatsApp necesita el body CRUDO
 *    (Buffer/string), no el JSON parseado. Verificar HMAC SHA-256 en tiempo
 *    constante antes de publicar cualquier evento.
 * 7. Disco local: `./uploads` no persiste. Adjuntos a Supabase Storage/S3/R2;
 *    en BD solo URL + MIME + nombre.
 * 8. Secretos: NUNCA con prefijo `NEXT_PUBLIC_*`. Los `NEXT_PUBLIC_*` se
 *    incrustan en el bundle del frontend en tiempo de build.
 */

type Env = Record<string, string | undefined>;

const env: Env =
  (globalThis as unknown as { process?: { env?: Env } }).process?.env ?? {};

/** Tipos estructurales: en runtime son los objetos reales de Node de Vercel. */
export interface VercelLikeRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
}

export interface VercelLikeResponse {
  statusCode?: number;
  setHeader(name: string, value: string | string[]): unknown;
  end(chunk?: unknown): unknown;
}

/** Mínima interfaz que necesitamos de la app Fastify. */
export interface FastifyLikeApp {
  ready(): Promise<unknown>;
  server: { emit(event: string, ...args: unknown[]): boolean };
  log?: { error(...args: unknown[]): void };
}

function isFastifyLikeApp(value: unknown): value is FastifyLikeApp {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<FastifyLikeApp>;
  return (
    typeof candidate.ready === 'function' &&
    typeof candidate.server === 'object' &&
    candidate.server !== null &&
    typeof candidate.server.emit === 'function'
  );
}

async function appFromModule(mod: unknown): Promise<FastifyLikeApp> {
  if (typeof mod !== 'object' || mod === null) {
    throw new Error('El módulo de la API no exporta una app Fastify.');
  }
  const exports = mod as Record<string, unknown>;
  for (const candidate of [exports.default, exports.app]) {
    if (isFastifyLikeApp(candidate)) return candidate;
  }
  if (typeof exports.createApp === 'function') {
    const created = await (exports.createApp as () => Promise<unknown> | unknown)();
    if (isFastifyLikeApp(created)) return created;
  }
  throw new Error(
    'No se encontró export `default`, `app` ni `createApp()` con una app Fastify.',
  );
}

let cachedApp: Promise<FastifyLikeApp> | undefined;

/**
 * Carga perezosa de la app: se crea una vez por instancia de Function y se
 * reutiliza entre invocaciones en caliente. El specifier es dinámico para que
 * este borrador compile sin dependencias; en un despliegue real sustitúyelo por
 * un `import` estático resuelto por el bundler de Vercel.
 */
export async function loadApp(): Promise<FastifyLikeApp> {
  if (!cachedApp) {
    const modulePath =
      env.NEXO_API_APP_MODULE ?? '../../apps/api/src/app';
    cachedApp = import(modulePath)
      .then(appFromModule)
      .catch((error: unknown) => {
        cachedApp = undefined; // permitir reintento en la siguiente invocación
        throw error;
      });
  }
  return cachedApp;
}

/** Rutas públicas del contrato que esta Function debe atender. */
function isRoutable(url: string): boolean {
  return (
    url.startsWith('/api/v1') ||
    url.startsWith('/public/widget') ||
    url.startsWith('/webhooks') ||
    url === '/health'
  );
}

/**
 * Handler estilo Vercel Node Function: `(req, res)`. La app Fastify se monta
 * sobre el servidor HTTP subyacente con `server.emit('request', req, res)`.
 */
export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse,
): Promise<void> {
  const url = req.url ?? '';
  if (!req.method || !isRoutable(url)) {
    res.statusCode = 404;
    res.end('Not Found');
    return;
  }

  let app: FastifyLikeApp | undefined;
  try {
    app = await loadApp();
    await app.ready(); // registra plugins/routes antes de la primera request
    // En runtime, req/res son IncomingMessage/ServerResponse reales.
    app.server.emit('request', req, res);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    app?.log?.error?.('[serverless] error al procesar la request:', message);
    if (res.statusCode === undefined || res.statusCode < 200) {
      res.statusCode = 500;
      res.end('Internal Server Error');
    }
  }
}
