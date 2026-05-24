import { z } from 'zod';

const logLevelSchema = z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']);

const envSchema = z.object({
  LOG_LEVEL: logLevelSchema.optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  REDIS_HOST: z.string().min(1).default('redis'),
  REDIS_PORT: z.coerce.number().int().positive().max(65535).default(6379),
  TAKEDOWN_QUEUE_NAME: z.string().min(1).default('takedown'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const details = parsedEnv.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');

  throw new Error(`Invalid environment variables: ${details}`);
}

export const env = {
  ...parsedEnv.data,
  LOG_LEVEL:
    parsedEnv.data.LOG_LEVEL ?? (parsedEnv.data.NODE_ENV === 'production' ? 'info' : 'debug'),
};
