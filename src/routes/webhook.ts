import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';
import { addTakedownJob } from '../queue/takedown.queue.js';
import { violationSchema } from '../schemas/violation.js';

interface ValidationErrorDetail {
  field: string;
  message: string;
}

interface ValidationErrorResponse {
  error: 'Validation failed';
  details: ValidationErrorDetail[];
}

interface QueuedJobResponse {
  jobId: string;
  status: 'queued';
}

interface UnsupportedMediaTypeResponse {
  error: 'Unsupported Media Type';
  message: string;
}

function isJsonContentType(contentType: string | string[] | undefined): boolean {
  const value = Array.isArray(contentType) ? contentType[0] : contentType;

  return value?.toLowerCase().includes('application/json') ?? false;
}

function getFieldsReceived(body: unknown): string[] {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    return Object.keys(body);
  }

  return [];
}

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  app.post('/webhook/violation', async (request, reply) => {
    const contentType = request.headers['content-type'];

    if (!isJsonContentType(contentType)) {
      const response: UnsupportedMediaTypeResponse = {
        error: 'Unsupported Media Type',
        message: 'Content-Type must be application/json',
      };

      request.log.warn(
        {
          contentType,
          requestId: request.id,
        },
        'unsupported-content-type',
      );

      return reply.status(415).send(response);
    }

    request.log.debug(
      {
        body: env.NODE_ENV === 'production' ? undefined : request.body,
        requestId: request.id,
      },
      'webhook-received',
    );

    const result = violationSchema.safeParse(request.body);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: String(issue.path[0] ?? 'body'),
        message: issue.message,
      }));
      const response: ValidationErrorResponse = {
        error: 'Validation failed',
        details,
      };

      request.log.warn(
        {
          errors: details,
          fieldsReceived: getFieldsReceived(request.body),
          requestId: request.id,
        },
        'validation-failed',
      );

      return reply.status(400).send(response);
    }

    const { isDuplicate, jobId } = await addTakedownJob(result.data);

    request.log.info(
      {
        adId: result.data.adId,
        isDuplicate,
        jobId,
        requestId: request.id,
        severity: result.data.severity,
        tenantId: result.data.tenantId,
        violationType: result.data.violationType,
      },
      'job-queued',
    );

    const response: QueuedJobResponse = {
      jobId,
      status: 'queued',
    };

    return reply.status(202).send(response);
  });
}
