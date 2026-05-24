import { Job } from 'bullmq';
import type { FastifyInstance } from 'fastify';
import { takedownQueue, toBullMqJobId } from '../queue/takedown.queue.js';
import type { JobStatusResponse, TakedownJobData, TakedownJobResult } from '../types/index.js';

interface JobParams {
  id: string;
}

interface JobNotFoundResponse {
  error: 'Job not found';
  jobId: string;
}

export async function jobsRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: JobParams }>('/jobs/:id', async (request, reply) => {
    const { id } = request.params;
    const job = await Job.fromId<TakedownJobData, TakedownJobResult>(
      takedownQueue,
      toBullMqJobId(id),
    );

    if (!job) {
      request.log.warn(
        {
          jobId: id,
          requestId: request.id,
        },
        'job-not-found',
      );

      const response: JobNotFoundResponse = {
        error: 'Job not found',
        jobId: id,
      };

      return reply.status(404).send(response);
    }

    const status = await job.getState();
    const response: JobStatusResponse = {
      jobId: id,
      status,
      attempts: job.attemptsMade,
      result: job.returnvalue ?? null,
      error: job.failedReason ?? null,
    };

    request.log.debug(
      {
        attempts: response.attempts,
        jobId: id,
        requestId: request.id,
        status,
      },
      'job-status-retrieved',
    );

    return reply.status(200).send(response);
  });
}
