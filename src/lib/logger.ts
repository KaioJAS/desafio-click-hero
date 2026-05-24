import pino, { type Logger } from 'pino';
import { env } from '../config/env.js';

const isProduction = env.NODE_ENV === 'production';

export interface LogError {
  message: string;
  stack?: string;
  type: string;
}

export const logger = pino({
  name: 'fury-api',
  level: env.LOG_LEVEL,
  formatters: {
    level: (label) => ({ level: label }),
  },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie'],
    remove: true,
  },
  transport:
    env.NODE_ENV === 'development'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'HH:MM:ss.l',
          },
        }
      : undefined,
});

export function createChildLogger(context: Record<string, unknown>): Logger {
  return logger.child(context);
}

export function serializeError(error: Error): LogError {
  return {
    message: error.message,
    stack: isProduction ? undefined : error.stack,
    type: error.constructor.name,
  };
}
