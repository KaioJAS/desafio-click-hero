import { Job } from 'bullmq';
import type { Job as BullJob } from 'bullmq';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TakedownJobData, TakedownJobResult } from '../../types/index.js';
import { closeTestApp, createTestApp } from '../helpers/app.js';

vi.mock('bullmq', () => ({
  Job: {
    fromId: vi.fn(),
  },
}));

vi.mock('../../queue/takedown.queue.js', () => ({
  takedownQueue: {},
  toBullMqJobId: vi.fn((jobId: string) => encodeURIComponent(jobId)),
}));

type MockJob = Pick<
  BullJob<TakedownJobData, TakedownJobResult>,
  'attemptsMade' | 'failedReason' | 'getState' | 'returnvalue'
>;

function createMockJob(input: {
  attemptsMade: number;
  failedReason?: string;
  returnvalue?: unknown;
  state: string;
}): MockJob {
  return {
    attemptsMade: input.attemptsMade,
    failedReason: input.failedReason,
    getState: async () => input.state,
    returnvalue: input.returnvalue,
  };
}

describe('GET /jobs/:id', () => {
  let app: FastifyInstance;
  const fromIdMock = vi.mocked(Job.fromId);

  beforeEach(async () => {
    app = await createTestApp(['jobs']);
  });

  afterEach(async () => {
    await closeTestApp(app);
    vi.clearAllMocks();
  });

  it.each(['completed', 'failed', 'waiting', 'active', 'delayed'])(
    'deve retornar 200 com status %s',
    async (state) => {
      fromIdMock.mockResolvedValue(
        createMockJob({
          attemptsMade: state === 'failed' ? 3 : 1,
          failedReason: state === 'failed' ? 'Request timeout' : undefined,
          returnvalue: state === 'completed' ? { statusCode: 200 } : undefined,
          state,
        }) as BullJob<TakedownJobData, TakedownJobResult>,
      );

      const response = await app.inject({ method: 'GET', url: '/jobs/ad-001:tenant-abc' });
      const body = response.json<Record<string, unknown>>();

      expect(response.statusCode).toBe(200);
      expect(body.status).toBe(state);
    },
  );

  it('deve retornar resposta 200 com os cinco campos especificados', async () => {
    fromIdMock.mockResolvedValue(
      createMockJob({
        attemptsMade: 1,
        returnvalue: { statusCode: 200 },
        state: 'completed',
      }) as BullJob<TakedownJobData, TakedownJobResult>,
    );

    const response = await app.inject({ method: 'GET', url: '/jobs/ad-001:tenant-abc' });
    const body = response.json<Record<string, unknown>>();

    expect(Object.keys(body).sort()).toEqual(['attempts', 'error', 'jobId', 'result', 'status']);
    expect(body.jobId).toBeTypeOf('string');
    expect(body.status).toBeTypeOf('string');
    expect(body.attempts).toBeTypeOf('number');
    expect(body).toHaveProperty('result');
    expect(body.error === null || typeof body.error === 'string').toBe(true);
  });

  it('job completado deve ter result e error null', async () => {
    fromIdMock.mockResolvedValue(
      createMockJob({
        attemptsMade: 1,
        returnvalue: { statusCode: 200 },
        state: 'completed',
      }) as BullJob<TakedownJobData, TakedownJobResult>,
    );

    const response = await app.inject({ method: 'GET', url: '/jobs/ad-001:tenant-abc' });
    const body = response.json<Record<string, unknown>>();

    expect(body.result).toEqual({ statusCode: 200 });
    expect(body.error).toBeNull();
  });

  it('job falho deve ter result null e error string', async () => {
    fromIdMock.mockResolvedValue(
      createMockJob({
        attemptsMade: 3,
        failedReason: 'Request timeout',
        state: 'failed',
      }) as BullJob<TakedownJobData, TakedownJobResult>,
    );

    const response = await app.inject({ method: 'GET', url: '/jobs/ad-001:tenant-abc' });
    const body = response.json<Record<string, unknown>>();

    expect(body.result).toBeNull();
    expect(body.error).toBe('Request timeout');
  });

  it('job waiting deve ter attempts 0', async () => {
    fromIdMock.mockResolvedValue(
      createMockJob({
        attemptsMade: 0,
        state: 'waiting',
      }) as BullJob<TakedownJobData, TakedownJobResult>,
    );

    const response = await app.inject({ method: 'GET', url: '/jobs/ad-001:tenant-abc' });
    const body = response.json<Record<string, unknown>>();

    expect(body.attempts).toBe(0);
  });

  it('job falho após 3 tentativas deve retornar attempts 3', async () => {
    fromIdMock.mockResolvedValue(
      createMockJob({
        attemptsMade: 3,
        failedReason: 'Request timeout',
        state: 'failed',
      }) as BullJob<TakedownJobData, TakedownJobResult>,
    );

    const response = await app.inject({ method: 'GET', url: '/jobs/ad-001:tenant-abc' });
    const body = response.json<Record<string, unknown>>();

    expect(body.attempts).toBe(3);
  });

  it('deve retornar 404 para ID inexistente', async () => {
    fromIdMock.mockResolvedValue(undefined);

    const response = await app.inject({ method: 'GET', url: '/jobs/nao-existe' });
    const body = response.json<Record<string, unknown>>();

    expect(response.statusCode).toBe(404);
    expect(body).toEqual({
      error: 'Job not found',
      jobId: 'nao-existe',
    });
  });

  it('deve funcionar com jobId no formato adId:tenantId', async () => {
    fromIdMock.mockResolvedValue(
      createMockJob({
        attemptsMade: 1,
        state: 'completed',
      }) as BullJob<TakedownJobData, TakedownJobResult>,
    );

    const response = await app.inject({ method: 'GET', url: '/jobs/ad-001:tenant-abc' });

    expect(response.statusCode).toBe(200);
  });

  it('deve funcionar com jobId UUID simples', async () => {
    fromIdMock.mockResolvedValue(
      createMockJob({
        attemptsMade: 1,
        state: 'completed',
      }) as BullJob<TakedownJobData, TakedownJobResult>,
    );

    const response = await app.inject({
      method: 'GET',
      url: '/jobs/550e8400-e29b-41d4-a716-446655440000',
    });

    expect(response.statusCode).toBe(200);
  });

  it('deve retornar 404 para ID com caracteres especiais inexistente', async () => {
    fromIdMock.mockResolvedValue(undefined);

    const response = await app.inject({ method: 'GET', url: '/jobs/id%20com%20espaco' });

    expect(response.statusCode).toBe(404);
  });
});
