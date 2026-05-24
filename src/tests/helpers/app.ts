import formBody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { REQUEST_BODY_LIMIT_BYTES } from '../../config/http.js';

export type TestRoute = 'webhook' | 'jobs';

export async function createTestApp(routes: TestRoute[] = ['webhook', 'jobs']): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: REQUEST_BODY_LIMIT_BYTES,
    logger: false,
  });

  await app.register(formBody);

  if (routes.includes('webhook')) {
    const { webhookRoutes } = await import('../../routes/webhook.js');
    await app.register(webhookRoutes);
  }

  if (routes.includes('jobs')) {
    const { jobsRoutes } = await import('../../routes/jobs.js');
    await app.register(jobsRoutes);
  }

  await app.ready();

  return app;
}

export async function closeTestApp(app: FastifyInstance): Promise<void> {
  await app.close();
}
