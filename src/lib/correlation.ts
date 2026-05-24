import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

export function createRequestId(): string {
  return randomUUID();
}

export function getRequestId(headers: IncomingHttpHeaders): string {
  const forwardedRequestId = headers['x-request-id'];

  if (Array.isArray(forwardedRequestId)) {
    return forwardedRequestId[0] ?? createRequestId();
  }

  return forwardedRequestId ?? createRequestId();
}
