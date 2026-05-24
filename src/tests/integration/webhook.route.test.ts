import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUEST_BODY_LIMIT_BYTES } from '../../config/http.js';
import { addTakedownJob } from '../../queue/takedown.queue.js';
import type { TakedownJobData } from '../../types/index.js';
import { closeTestApp, createTestApp } from '../helpers/app.js';
import {
  severities,
  validPayload,
  violationTypes,
  withAllFields,
  withEmptyAdId,
  withInvalidDetectedAt,
  withInvalidSeverity,
  withInvalidViolationType,
  withoutAdId,
  withoutDetectedAt,
  withoutSeverity,
  withoutTenantId,
  withoutViolationType,
} from '../helpers/payloads.js';

vi.mock('../../queue/takedown.queue.js', () => ({
  addTakedownJob: vi.fn(),
}));

interface QueuedResponse {
  jobId: string;
  status: 'queued';
}

interface ErrorResponse {
  error: string;
  details: Array<{
    field: string;
    message: string;
  }>;
}

describe('POST /webhook/violation', () => {
  let app: FastifyInstance;
  const addTakedownJobMock = vi.mocked(addTakedownJob);

  beforeEach(async () => {
    addTakedownJobMock.mockImplementation(async (data: TakedownJobData) => {
      return {
        isDuplicate: false,
        jobId: `${data.adId}:${data.tenantId}`,
      };
    });
    app = await createTestApp(['webhook']);
  });

  afterEach(async () => {
    await closeTestApp(app);
    vi.clearAllMocks();
  });

  async function postJson(payload: unknown) {
    return app.inject({
      method: 'POST',
      url: '/webhook/violation',
      headers: {
        'content-type': 'application/json',
      },
      payload: JSON.stringify(payload),
    });
  }

  describe('sucesso', () => {
    it('deve retornar 202 com jobId e status queued para payload válido', async () => {
      const response = await postJson(validPayload());
      const body = response.json<QueuedResponse>();

      expect(response.statusCode).toBe(202);
      expect(body).toEqual({
        jobId: 'ad-test-001:tenant-test-abc',
        status: 'queued',
      });
    });

    it('deve retornar jobId como string não vazia', async () => {
      const response = await postJson(validPayload());
      const body = response.json<QueuedResponse>();

      expect(body.jobId).toBeTypeOf('string');
      expect(body.jobId.length).toBeGreaterThan(0);
    });

    it('deve retornar Content-Type application/json', async () => {
      const response = await postJson(validPayload());

      expect(response.headers['content-type']).toContain('application/json');
    });

    it('deve chamar a fila com os dados corretos do payload', async () => {
      const payload = validPayload();

      await postJson(payload);

      expect(addTakedownJobMock).toHaveBeenCalledWith(payload);
    });

    it.each(violationTypes)('deve funcionar para violationType %s', async (violationType) => {
      const response = await postJson(withAllFields({ violationType }));

      expect(response.statusCode).toBe(202);
    });

    it.each(severities)('deve funcionar para severity %s', async (severity) => {
      const response = await postJson(withAllFields({ severity }));

      expect(response.statusCode).toBe(202);
    });
  });

  describe('validação de campos ausentes', () => {
    it.each([
      ['adId', withoutAdId()],
      ['tenantId', withoutTenantId()],
      ['violationType', withoutViolationType()],
      ['severity', withoutSeverity()],
      ['detectedAt', withoutDetectedAt()],
      ['body vazio', {}],
    ])('deve retornar 400 quando %s estiver ausente', async (_label, payload) => {
      const response = await postJson(payload);

      expect(response.statusCode).toBe(400);
    });

    it('deve retornar 415 para body não JSON em text/plain', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/webhook/violation',
        headers: {
          'content-type': 'text/plain',
        },
        payload: JSON.stringify(validPayload()),
      });

      expect(response.statusCode).toBe(415);
      expect(addTakedownJobMock).not.toHaveBeenCalled();
    });
  });

  describe('formato dos erros 400', () => {
    it('deve ter campo error com valor Validation failed', async () => {
      const response = await postJson(withoutTenantId());
      const body = response.json<ErrorResponse>();

      expect(body.error).toBe('Validation failed');
    });

    it('deve ter details como array', async () => {
      const response = await postJson(withoutTenantId());
      const body = response.json<ErrorResponse>();

      expect(Array.isArray(body.details)).toBe(true);
    });

    it('cada item de details deve ter field e message', async () => {
      const response = await postJson(withoutTenantId());
      const body = response.json<ErrorResponse>();

      expect(body.details[0]).toEqual({
        field: 'tenantId',
        message: 'Required',
      });
    });

    it('múltiplos campos inválidos devem gerar múltiplos details', async () => {
      const response = await postJson({
        adId: '',
        tenantId: '',
        violationType: 'INVALID',
        severity: 'EXTREME',
        detectedAt: 'hoje',
      });
      const body = response.json<ErrorResponse>();

      expect(body.details).toHaveLength(5);
    });

    it('field deve identificar corretamente o campo que falhou', async () => {
      const response = await postJson(withInvalidViolationType());
      const body = response.json<ErrorResponse>();

      expect(body.details[0]?.field).toBe('violationType');
    });
  });

  describe('valores inválidos', () => {
    it.each([
      ['violationType inválido', withInvalidViolationType()],
      ['severity inválido', withInvalidSeverity()],
      ['detectedAt inválido', withInvalidDetectedAt()],
      ['adId vazio', withEmptyAdId()],
      ['adId numérico', withAllFields({ adId: 123 })],
    ])('deve retornar 400 para %s', async (_label, payload) => {
      const response = await postJson(payload);

      expect(response.statusCode).toBe(400);
    });
  });

  describe('comportamento HTTP', () => {
    it('deve aceitar Content-Type application/json', async () => {
      const response = await postJson(validPayload());

      expect(response.statusCode).toBe(202);
    });

    it('deve retornar 413 para payload acima do limite configurado', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/webhook/violation',
        headers: {
          'content-type': 'application/json',
        },
        payload: JSON.stringify(withAllFields({ adId: 'x'.repeat(REQUEST_BODY_LIMIT_BYTES) })),
      });

      expect(response.statusCode).toBe(413);
      expect(addTakedownJobMock).not.toHaveBeenCalled();
    });

    it('deve retornar 404 para GET em /webhook/violation', async () => {
      const response = await app.inject({ method: 'GET', url: '/webhook/violation' });

      expect(response.statusCode).toBe(404);
    });

    it('deve retornar 404 para PUT em /webhook/violation', async () => {
      const response = await app.inject({ method: 'PUT', url: '/webhook/violation' });

      expect(response.statusCode).toBe(404);
    });
  });
});
