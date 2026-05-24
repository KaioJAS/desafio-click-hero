import { Worker } from 'bullmq';
import { createChildLogger, serializeError } from '../lib/logger.js';
import { connection } from './connection.js';
import { TAKEDOWN_QUEUE_NAME } from './takedown.queue.js';
import type { TakedownJobData, TakedownJobResult } from '../types/index.js';
import type { Job } from 'bullmq';

const TAKEDOWN_URL = 'https://jsonplaceholder.typicode.com/posts/1';
const REQUEST_TIMEOUT_MS = 5000;
const DEFAULT_MAX_ATTEMPTS = 3;
const HTTP_STATUS_ERROR_NAME = 'TakedownHttpStatusError';

type TakedownJob = Pick<
  Job<TakedownJobData, TakedownJobResult>,
  'attemptsMade' | 'data' | 'id' | 'opts'
>;

const workerLogger = createChildLogger({
  component: 'worker',
  queue: TAKEDOWN_QUEUE_NAME,
});

export function createTakedownWorker(): Worker<TakedownJobData, TakedownJobResult> {
  const worker = new Worker<TakedownJobData, TakedownJobResult>(
    TAKEDOWN_QUEUE_NAME,
    processTakedownJob,
    {
      connection,
    },
  );

  worker.on('completed', (job, result) => {
    workerLogger.info(
      {
        adId: job.data.adId,
        jobId: getJobId(job),
        statusCode: result.statusCode,
        tenantId: job.data.tenantId,
        totalAttempts: job.attemptsMade,
      },
      'job-completed',
    );
  });

  worker.on('failed', (job, error) => {
    if (!job) {
      workerLogger.error(
        {
          err: serializeError(error),
          jobId: 'unknown',
        },
        'job-failed',
      );
      return;
    }

    const maxAttempts = getMaxAttempts(job);
    const totalAttempts = job.attemptsMade;
    const logPayload = {
      adId: job.data.adId,
      attempt: totalAttempts,
      err: serializeError(error),
      jobId: getJobId(job),
      tenantId: job.data.tenantId,
      totalAttempts,
      willRetry: totalAttempts < maxAttempts,
    };

    if (totalAttempts >= maxAttempts) {
      workerLogger.error(logPayload, 'job-failed');
      return;
    }

    workerLogger.warn(logPayload, 'job-attempt-failed');
  });

  return worker;
}

export async function processTakedownJob(job?: TakedownJob): Promise<TakedownJobResult> {
  const jobId = job ? getJobId(job) : 'unit-test';
  const attempt = job ? job.attemptsMade + 1 : 1;
  const maxAttempts = job ? getMaxAttempts(job) : DEFAULT_MAX_ATTEMPTS;
  const jobData = job?.data;

  workerLogger.info(
    {
      adId: jobData?.adId,
      attempt,
      jobId,
      maxAttempts,
      severity: jobData?.severity,
      tenantId: jobData?.tenantId,
      violationType: jobData?.violationType,
    },
    'job-started',
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const httpStart = Date.now();

  try {
    workerLogger.debug(
      {
        attempt,
        jobId,
        url: TAKEDOWN_URL,
      },
      'http-started',
    );

    const response = await fetch(TAKEDOWN_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    const durationMs = Date.now() - httpStart;

    if (!response.ok) {
      workerLogger.warn(
        {
          attempt,
          durationMs,
          jobId,
          statusCode: response.status,
          willRetry: attempt < maxAttempts,
        },
        'http-result',
      );

      const statusError = new Error(`Takedown request failed with status ${response.status}`);
      statusError.name = HTTP_STATUS_ERROR_NAME;

      throw statusError;
    }

    workerLogger.info(
      {
        attempt,
        durationMs,
        jobId,
        statusCode: response.status,
      },
      'http-result',
    );

    return {
      statusCode: response.status,
      processedAt: new Date().toISOString(),
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      workerLogger.warn(
        {
          attempt,
          durationMs: Date.now() - httpStart,
          jobId,
          timeoutMs: REQUEST_TIMEOUT_MS,
          willRetry: attempt < maxAttempts,
        },
        'http-timeout',
      );
      throw new Error('Request timeout');
    }

    if (error instanceof Error && error.name === HTTP_STATUS_ERROR_NAME) {
      throw error;
    }

    if (error instanceof Error) {
      const logPayload = {
        attempt,
        durationMs: Date.now() - httpStart,
        err: serializeError(error),
        jobId,
        willRetry: attempt < maxAttempts,
      };

      if (attempt < maxAttempts) {
        workerLogger.warn(logPayload, 'http-network-error');
      } else {
        workerLogger.error(logPayload, 'http-network-error');
      }

      throw error;
    }

    throw new Error('Takedown request failed');
  } finally {
    clearTimeout(timeout);
  }
}

function getJobId(job: Pick<Job<TakedownJobData, TakedownJobResult>, 'id'>): string {
  return job.id ? decodeURIComponent(job.id) : 'unknown';
}

function getMaxAttempts(job: Pick<Job<TakedownJobData, TakedownJobResult>, 'opts'>): number {
  return typeof job.opts.attempts === 'number' ? job.opts.attempts : DEFAULT_MAX_ATTEMPTS;
}
