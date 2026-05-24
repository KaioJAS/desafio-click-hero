import formBody from '@fastify/formbody';
import Fastify from 'fastify';
import { env } from './config/env.js';
import { REQUEST_BODY_LIMIT_BYTES } from './config/http.js';
import { getRequestId } from './lib/correlation.js';
import { logger, serializeError } from './lib/logger.js';
import { connection } from './queue/connection.js';
import { createTakedownWorker } from './queue/takedown.worker.js';
import { takedownQueue } from './queue/takedown.queue.js';
import { jobsRoutes } from './routes/jobs.js';
import { webhookRoutes } from './routes/webhook.js';

logger.info(
  {
    bodyLimitBytes: REQUEST_BODY_LIMIT_BYTES,
    env: env.NODE_ENV,
    nodeVersion: process.version,
    port: env.PORT,
  },
  'server-starting',
);

const app = Fastify({
  bodyLimit: REQUEST_BODY_LIMIT_BYTES,
  genReqId: (request) => getRequestId(request.headers),
  loggerInstance: logger,
});

const takedownWorker = createTakedownWorker();

app.addHook('onClose', async () => {
  await takedownWorker.close();
  await takedownQueue.close();
  await connection.quit();
});

await app.register(formBody);
await app.register(webhookRoutes);
await app.register(jobsRoutes);

await app.listen({
  host: '0.0.0.0',
  port: env.PORT,
});

logger.info({ host: '0.0.0.0', port: env.PORT }, 'server-ready');

let isShuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  logger.info({ signal }, 'shutdown-started');

  try {
    await app.close();
    logger.info({ signal }, 'shutdown-completed');
    process.exit(0);
  } catch (error) {
    logger.error(
      {
        err: error instanceof Error ? serializeError(error) : undefined,
        signal,
      },
      'shutdown-failed',
    );
    process.exit(1);
  }
}

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
