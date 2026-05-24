import type { FastifyInstance } from 'fastify';
import { Worker } from 'bullmq';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connection } from '../../queue/connection.js';
import { TAKEDOWN_QUEUE_NAME, takedownQueue, toBullMqJobId } from '../../queue/takedown.queue.js';
import type { TakedownJobData, TakedownJobResult } from '../../types/index.js';
import { closeTestApp, createTestApp } from '../helpers/app.js';
import { withAllFields } from '../helpers/payloads.js';

interface QueuedResponse {
  jobId: string;
  status: 'queued';
}

async function waitForState(jobId: string, expectedState: string, maxWaitMs = 5000): Promise<void> {
  const start = Date.now();

  while (Date.now() - start < maxWaitMs) {
    const job = await takedownQueue.getJob(toBullMqJobId(jobId));
    const state = job ? await job.getState() : 'missing';

    if (state === expectedState) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(`Job ${jobId} did not reach ${expectedState}`);
}

async function countJobsForPair(adId: string, tenantId: string): Promise<number> {
  const jobs = await takedownQueue.getJobs(['waiting', 'active', 'delayed', 'completed', 'failed']);

  return jobs.filter((job) => job.data.adId === adId && job.data.tenantId === tenantId).length;
}

describe('idempotência com Redis real', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    await takedownQueue.obliterate({ force: true });
    app = await createTestApp(['webhook']);
  });

  afterEach(async () => {
    await closeTestApp(app);
    await takedownQueue.obliterate({ force: true });
  });

  afterAll(async () => {
    await takedownQueue.close();
    await connection.quit();
  });

  async function postPayload(adId: string, tenantId: string): Promise<{
    body: QueuedResponse;
    statusCode: number;
  }> {
    const response = await app.inject({
      method: 'POST',
      url: '/webhook/violation',
      headers: {
        'content-type': 'application/json',
      },
      payload: JSON.stringify(withAllFields({ adId, tenantId })),
    });

    return {
      body: response.json<QueuedResponse>(),
      statusCode: response.statusCode,
    };
  }

  it('dois POSTs com mesmo adId e tenantId devem retornar o mesmo jobId', async () => {
    const first = await postPayload('same-ad', 'same-tenant');
    const second = await postPayload('same-ad', 'same-tenant');

    expect(first.body.jobId).toBe('same-ad:same-tenant');
    expect(second.body.jobId).toBe(first.body.jobId);
  });

  it('apenas um job deve existir na fila após dois POSTs idênticos', async () => {
    await postPayload('one-job-ad', 'one-job-tenant');
    await postPayload('one-job-ad', 'one-job-tenant');

    await expect(countJobsForPair('one-job-ad', 'one-job-tenant')).resolves.toBe(1);
  });

  it('o segundo POST deve retornar 202', async () => {
    await postPayload('status-ad', 'status-tenant');
    const second = await postPayload('status-ad', 'status-tenant');

    expect(second.statusCode).toBe(202);
  });

  it('três POSTs com mesmo par devem manter apenas um job na fila', async () => {
    await postPayload('triple-ad', 'triple-tenant');
    await postPayload('triple-ad', 'triple-tenant');
    await postPayload('triple-ad', 'triple-tenant');

    await expect(countJobsForPair('triple-ad', 'triple-tenant')).resolves.toBe(1);
  });

  it('POSTs com adId diferente e mesmo tenantId devem gerar jobs distintos', async () => {
    const first = await postPayload('ad-a', 'tenant-shared');
    const second = await postPayload('ad-b', 'tenant-shared');

    expect(second.body.jobId).not.toBe(first.body.jobId);
  });

  it('POSTs com mesmo adId e tenantId diferente devem gerar jobs distintos', async () => {
    const first = await postPayload('ad-shared', 'tenant-a');
    const second = await postPayload('ad-shared', 'tenant-b');

    expect(second.body.jobId).not.toBe(first.body.jobId);
  });

  it('POSTs completamente diferentes devem gerar jobs distintos', async () => {
    const first = await postPayload('ad-one', 'tenant-one');
    const second = await postPayload('ad-two', 'tenant-two');

    expect(second.body.jobId).not.toBe(first.body.jobId);
  });

  it('jobId deve ter formato adId:tenantId e ser consistente', async () => {
    const first = await postPayload('format-ad', 'format-tenant');
    const second = await postPayload('format-ad', 'format-tenant');

    expect(first.body.jobId).toBe('format-ad:format-tenant');
    expect(second.body.jobId).toBe('format-ad:format-tenant');
  });

  it(
    'após job completado, novo POST com mesmo par deve criar novo job em estado inicial',
    { timeout: 15000 },
    async () => {
      const worker = new Worker<TakedownJobData, TakedownJobResult>(
        TAKEDOWN_QUEUE_NAME,
        async () => ({
          statusCode: 200,
          processedAt: new Date().toISOString(),
        }),
        { connection },
      );

      const first = await postPayload('completed-ad', 'completed-tenant');
      await waitForState(first.body.jobId, 'completed');
      await worker.close();
      await new Promise((resolve) => setTimeout(resolve, 20));

      const second = await postPayload('completed-ad', 'completed-tenant');
      const job = await takedownQueue.getJob(toBullMqJobId(second.body.jobId));
      const state = job ? await job.getState() : 'missing';

      expect(second.body.jobId).toBe(first.body.jobId);
      expect(['waiting', 'active']).toContain(state);
    },
  );
});
