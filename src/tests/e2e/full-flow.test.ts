import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connection } from '../../queue/connection.js';
import { createTakedownWorker } from '../../queue/takedown.worker.js';
import { takedownQueue } from '../../queue/takedown.queue.js';
import type { JobStatusResponse } from '../../types/index.js';
import { closeTestApp, createTestApp } from '../helpers/app.js';
import { withAllFields } from '../helpers/payloads.js';

interface QueuedResponse {
  jobId: string;
  status: 'queued';
}

interface ValidationResponse {
  error: 'Validation failed';
  details: Array<{
    field: string;
    message: string;
  }>;
}

async function waitForCompletion(baseUrl: string, jobId: string, maxWaitMs = 10000): Promise<JobStatusResponse> {
  const start = Date.now();

  while (Date.now() - start < maxWaitMs) {
    const response = await fetch(`${baseUrl}/jobs/${jobId}`);
    const data = (await response.json()) as JobStatusResponse;

    if (data.status === 'completed' || data.status === 'failed') {
      return data;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`Job ${jobId} did not complete within ${maxWaitMs}ms`);
}

async function postViolation(baseUrl: string, adId: string, tenantId: string): Promise<{
  body: QueuedResponse;
  status: number;
}> {
  const response = await fetch(`${baseUrl}/webhook/violation`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(withAllFields({ adId, tenantId })),
  });

  return {
    body: (await response.json()) as QueuedResponse,
    status: response.status,
  };
}

describe('fluxo completo E2E', () => {
  let app: FastifyInstance;
  let baseUrl: string;
  let worker: ReturnType<typeof createTakedownWorker>;

  beforeAll(async () => {
    app = await createTestApp(['webhook', 'jobs']);
    worker = createTakedownWorker();
    await app.listen({ host: '0.0.0.0', port: 0 });

    const address = app.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  beforeEach(async () => {
    await takedownQueue.obliterate({ force: true });
  });

  afterAll(async () => {
    await worker.close();
    await closeTestApp(app);
    await takedownQueue.close();
    await connection.quit();
  });

  it('POST válido deve retornar 202 com jobId', async () => {
    const response = await postViolation(baseUrl, 'e2e-post-ad', 'e2e-tenant');

    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      jobId: 'e2e-post-ad:e2e-tenant',
      status: 'queued',
    });

    await waitForCompletion(baseUrl, response.body.jobId);
  });

  it('GET imediatamente após POST deve retornar waiting quando fila está pausada', async () => {
    await takedownQueue.pause();
    let jobId: string | null = null;

    try {
      const queued = await postViolation(baseUrl, 'e2e-waiting-ad', 'e2e-tenant');
      jobId = queued.body.jobId;
      const response = await fetch(`${baseUrl}/jobs/${queued.body.jobId}`);
      const body = (await response.json()) as JobStatusResponse;

      expect(response.status).toBe(200);
      expect(body.status).toBe('waiting');
    } finally {
      await takedownQueue.resume();
    }

    if (jobId) {
      await waitForCompletion(baseUrl, jobId);
    }
  });

  it('GET após processamento deve retornar completed com statusCode 200', async () => {
    const queued = await postViolation(baseUrl, 'e2e-complete-ad', 'e2e-tenant');
    const body = await waitForCompletion(baseUrl, queued.body.jobId);

    expect(body.status).toBe('completed');
    expect(body.result).toMatchObject({ statusCode: 200 });
    expect(body.error).toBeNull();
    expect(body.attempts).toBe(1);
  });

  it('dois POSTs idênticos devem retornar o mesmo jobId', async () => {
    await takedownQueue.pause();
    let jobId: string | null = null;

    try {
      const first = await postViolation(baseUrl, 'e2e-idem-ad', 'e2e-tenant');
      const second = await postViolation(baseUrl, 'e2e-idem-ad', 'e2e-tenant');
      jobId = first.body.jobId;

      expect(second.body.jobId).toBe(first.body.jobId);
    } finally {
      await takedownQueue.resume();
    }

    if (jobId) {
      await waitForCompletion(baseUrl, jobId);
    }
  });

  it('GET do job idempotente deve retornar dados de um único job processado', async () => {
    await takedownQueue.pause();
    const first = await postViolation(baseUrl, 'e2e-single-ad', 'e2e-tenant');
    await postViolation(baseUrl, 'e2e-single-ad', 'e2e-tenant');
    await takedownQueue.resume();

    const body = await waitForCompletion(baseUrl, first.body.jobId);

    expect(body.jobId).toBe(first.body.jobId);
    expect(body.status).toBe('completed');
  });

  it('POST inválido retorna 400 e não cria job na fila', async () => {
    const response = await fetch(`${baseUrl}/webhook/violation`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({ adId: 'invalid-only' }),
    });
    const body = (await response.json()) as ValidationResponse;
    const jobs = await takedownQueue.getJobs(['waiting', 'active', 'delayed', 'completed', 'failed']);

    expect(response.status).toBe(400);
    expect(body.error).toBe('Validation failed');
    expect(jobs).toHaveLength(0);
  });

  it('GET de jobId inventado retorna 404', async () => {
    const response = await fetch(`${baseUrl}/jobs/nao-existe`);

    expect(response.status).toBe(404);
  });

  it('cinco POSTs com pares distintos devem completar independentemente', { timeout: 30000 }, async () => {
    const queuedJobs = await Promise.all(
      Array.from({ length: 5 }, (_value, index) => {
        return postViolation(baseUrl, `e2e-many-ad-${index}`, `e2e-many-tenant-${index}`);
      }),
    );

    const completedJobs = await Promise.all(
      queuedJobs.map((queued) => waitForCompletion(baseUrl, queued.body.jobId, 15000)),
    );

    expect(new Set(queuedJobs.map((queued) => queued.body.jobId)).size).toBe(5);
    expect(completedJobs.every((job) => job.status === 'completed')).toBe(true);
    expect(completedJobs.every((job) => job.result !== null)).toBe(true);
  });
});
