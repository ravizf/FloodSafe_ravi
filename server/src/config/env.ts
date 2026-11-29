import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const DEFAULT_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173';

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('0.0.0.0'),
  API_PREFIX: z.string().regex(/^\/[A-Za-z0-9/_-]*$/, 'API_PREFIX must start with /').default('/api/v2'),
  MONGODB_URI: z
    .string()
    .min(1)
    .refine((value) => /^mongodb(\+srv)?:\/\//.test(value), 'MONGODB_URI must start with mongodb:// or mongodb+srv://')
    .default('mongodb://127.0.0.1:27017/floodsafe_v2'),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(5000),
  CORS_ORIGINS: z.string().default(DEFAULT_CORS_ORIGINS),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.string().default('false'),
  RATE_LIMIT_ENABLED: z.enum(['true', 'false']).default('true'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).default(300),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(10_000),
  SERVICE_NAME: z.string().min(1).default('floodsafe-api-v2'),
  SERVICE_VERSION: z.string().min(1).default('2.0.0-phase1'),
});

export type TrustProxySetting = boolean | number;

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  HOST: string;
  API_PREFIX: string;
  MONGODB_URI: string;
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: number;
  CORS_ORIGINS: string[];
  LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  TRUST_PROXY: TrustProxySetting;
  RATE_LIMIT_ENABLED: boolean;
  RATE_LIMIT_WINDOW_MS: number;
  RATE_LIMIT_MAX: number;
  SHUTDOWN_TIMEOUT_MS: number;
  SERVICE_NAME: string;
  SERVICE_VERSION: string;
}

function parseTrustProxy(value: string): TrustProxySetting {
  const normalised = value.trim().toLowerCase();
  if (normalised === 'true') return true;
  if (normalised === 'false') return false;

  const hops = Number(normalised);
  if (Number.isInteger(hops) && hops >= 0) return hops;

  throw new Error('TRUST_PROXY must be true, false, or a non-negative integer hop count');
}

function parseCorsOrigins(value: string, environment: AppEnv['NODE_ENV']): string[] {
  const origins = value
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one origin');
  }

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('CORS_ORIGINS must not contain a wildcard origin');
    }

    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGINS contains an invalid origin: ${origin}`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`CORS_ORIGINS must use http or https: ${origin}`);
    }

    if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error(`CORS_ORIGINS must contain origins without paths or queries: ${origin}`);
    }

    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (environment === 'production' && parsed.protocol !== 'https:' && !isLocal) {
      throw new Error(`CORS_ORIGINS must use https outside development: ${origin}`);
    }
  }

  return origins;
}

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'environment';
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = rawEnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${formatIssues(parsed.error)}`);
  }

  return {
    ...parsed.data,
    CORS_ORIGINS: parseCorsOrigins(parsed.data.CORS_ORIGINS, parsed.data.NODE_ENV),
    TRUST_PROXY: parseTrustProxy(parsed.data.TRUST_PROXY),
    RATE_LIMIT_ENABLED: parsed.data.RATE_LIMIT_ENABLED === 'true',
  };
}

export const env = loadEnv();
