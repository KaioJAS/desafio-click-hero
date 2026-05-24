import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { createChildLogger } from '../lib/logger.js';
import { connection } from './connection.js';
import type { TakedownJobData, TakedownJobResult } from '../types/index.js';

export const TAKEDOWN_QUEUE_NAME = env.TAKEDOWN_QUEUE_NAME;
const queueLogger = createChildLogger({ component: 'queue', queue: TAKEDOWN_QUEUE_NAME });

export const takedownQueue = new Queue<TakedownJobData, TakedownJobResult>(
  TAKEDOWN_QUEUE_NAME,
  {
    connection,
  },
);

export function toBullMqJobId(jobId: string): string {
  return encodeURIComponent(jobId);
}

export interface AddTakedownJobResult {
  isDuplicate: boolean;
  jobId: string;
}

export async function addTakedownJob(data: TakedownJobData): Promise<AddTakedownJobResult> {
  const jobId = `${data.adId}:${data.tenantId}`;
  const bullMqJobId = toBullMqJobId(jobId);
  const existingJob = await takedownQueue.getJob(bullMqJobId);
  let isDuplicate = false;

  if (existingJob) {
    const state = await existingJob.getState();

    if (state === 'completed' || state === 'failed') {
      await existingJob.remove();
    } else {
      isDuplicate = true;
    }
  }

  queueLogger.debug(
    {
      adId: data.adId,
      bullMqJobId,
      isDuplicate,
      jobId,
      tenantId: data.tenantId,
    },
    'job-enqueueing',
  );

  const addJob = () =>
    takedownQueue.add('process-takedown', data, {
      jobId: bullMqJobId,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 1000,
      },
    });

  const job = await addJob();

  if (!job.id) {
    throw new Error('BullMQ did not return a job id');
  }

  return {
    isDuplicate,
    jobId,
  };
}
