import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('bullmq', () => ({
  Worker: vi.fn().mockImplementation(() => ({
    close: vi.fn(),
    on: vi.fn(),
  })),
}));

vi.mock('../../queue/connection.js', () => ({
  connection: {},
}));

vi.mock('../../queue/takedown.queue.js', () => ({
  TAKEDOWN_QUEUE_NAME: 'takedown',
}));

const { processTakedownJob } = await import('../../queue/takedown.worker.js');

function responseWithStatus(status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
  } as Response;
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

describe('processTakedownJob', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([200, 201])('deve retornar statusCode quando responde %s', async (status) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(responseWithStatus(status));
    vi.stubGlobal('fetch', fetchMock);

    await expect(processTakedownJob()).resolves.toMatchObject({ statusCode: status });
  });

  it('não deve lançar erro em caso de sucesso', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(responseWithStatus(200)));

    await expect(processTakedownJob()).resolves.not.toThrow();
  });

  it.each([400, 404, 500, 503])('deve lançar Error quando responde %s', async (status) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(responseWithStatus(status)));

    await expect(processTakedownJob()).rejects.toThrow(String(status));
  });

  it('deve lançar Request timeout quando a resposta demora mais de 5s', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_input, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError()));
        });
      }),
    );

    const promise = expect(processTakedownJob()).rejects.toThrow('Request timeout');
    await vi.advanceTimersByTimeAsync(5000);

    await promise;
  });

  it('deve chamar abort no AbortController após timeout', async () => {
    vi.useFakeTimers();
    const abortSpy = vi.spyOn(AbortController.prototype, 'abort');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_input, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError()));
        });
      }),
    );

    const promise = expect(processTakedownJob()).rejects.toThrow('Request timeout');
    await vi.advanceTimersByTimeAsync(5000);
    await promise;

    expect(abortSpy).toHaveBeenCalledTimes(1);
  });

  it('não deve deixar timer pendurado após sucesso', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(responseWithStatus(200)));

    await processTakedownJob();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('deve propagar TypeError de rede', async () => {
    const networkError = new TypeError('fetch failed');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(networkError));

    await expect(processTakedownJob()).rejects.toBe(networkError);
  });

  it('deve lançar erro genérico para rejeição desconhecida', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue('failed'));

    await expect(processTakedownJob()).rejects.toThrow('Takedown request failed');
  });
});
