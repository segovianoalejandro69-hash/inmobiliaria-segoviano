import { buildApp } from './app';
import { env } from './config/env';
import { disconnectPrisma } from './db';
import { EmailAdapter } from './channels/registry';
import { getCredentials } from './channels/credentials';
import { ingestInbound } from './channels/ingest';
import { closeRealtime, initRealtime } from './realtime';
import { closeQueues, ensureRedis } from './jobs/queue';
import { startOutboxWorker } from './jobs/outbox';
import { scheduleSlaChecks, startSlaWorker } from './jobs/sla';
import { startSnoozeWorker } from './jobs/snooze';

type WorkerLike = { close: () => Promise<void> };

async function main(): Promise<void> {
  const app = await buildApp();
  initRealtime(app.server);

  // Los workers se crean sólo cuando Redis responde; si no, se reintentan cada
  // 30 s sin llenar los logs ni impedir que la API sirva peticiones.
  let workers: WorkerLike[] = [];
  const startWorkers = async (): Promise<void> => {
    if (workers.length > 0 || !(await ensureRedis())) return;
    workers = [startSlaWorker(), startSnoozeWorker(), startOutboxWorker()];
    void scheduleSlaChecks();
    app.log.info('Workers BullMQ iniciados (Redis disponible).');
  };
  await startWorkers();
  const workerTimer = setInterval(() => void startWorkers(), 30_000);
  workerTimer.unref();

  // Sondeo IMAP real cuando el canal de correo está configurado. Si no lo está,
  // el adaptador registra un aviso y no simula mensajes.
  const emailAdapter = new EmailAdapter();
  const emailTimer = setInterval(async () => {
    try {
      const credentials = await getCredentials('EMAIL');
      const messages = await emailAdapter.poll(credentials);
      for (const message of messages) await ingestInbound('EMAIL', message);
    } catch (error) {
      console.error('[EMAIL] error en el sondeo:', error instanceof Error ? error.message : error);
    }
  }, 5 * 60_000);
  emailTimer.unref();

  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  app.log.info(`Inmobiliaria Segoviano API escuchando en http://localhost:${env.PORT}/api/v1`);

  let closing = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    app.log.info(`Cerrando por ${signal}...`);
    clearInterval(emailTimer);
    clearInterval(workerTimer);
    try {
      await app.close();
      await closeRealtime();
      await Promise.allSettled(workers.map((worker) => worker.close()));
      await closeQueues();
      await disconnectPrisma();
      process.exit(0);
    } catch (error) {
      console.error('Error durante el apagado:', error);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => console.error('Promise rechazada no gestionada:', reason));
}

main().catch((error: unknown) => {
  console.error('No se pudo arrancar la API:', error);
  process.exit(1);
});
