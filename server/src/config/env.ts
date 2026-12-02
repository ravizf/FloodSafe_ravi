import dotenv from 'dotenv';
import { createPublicKey } from 'node:crypto';
import { z } from 'zod';

dotenv.config();

const DEFAULT_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173';

const INSECURE_SECRET_MARKERS = [
  'change-me',
  'changeme',
  'change_me',
  'replace-with',
  'replace_with',
  'insecure',
  'placeholder',
  'example',
  'your-secret',
  'secret-key-here',
];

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
  SERVICE_VERSION: z.string().min(1).default('2.0.0-phase2'),
  FASTAPI_BASE_URL: z.string().url().default('http://127.0.0.1:8000'),
  FASTAPI_INTROSPECTION_PUBLIC_KEY: z.string().default(''),
  FASTAPI_INTROSPECTION_PUBLIC_KEYS: z.string().default(''),
  FASTAPI_INTROSPECTION_ISSUER: z.string().min(1).default('floodsafe-fastapi'),
  FASTAPI_INTROSPECTION_AUDIENCE: z.string().min(1).default('floodsafe-express-introspection'),
  GEMINI_API_KEY: z.string().trim().default(''),
  GEMINI_MODEL: z.string().regex(/^[a-z0-9._-]{1,80}$/i).default('gemini-3.8-flash'),
  GEMINI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(15000),

  // Authentication. The signing secret must never be committed; only the
  // placeholder template lives in .env.example.
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ISSUER: z.string().min(1).default('floodsafe-express'),
  JWT_AUDIENCE: z.string().min(1).default('floodsafe-api'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(60_000).max(3_600_000).default(900_000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(20),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('strict'),
  COOKIE_DOMAIN: z.string().default(''),
});

export type TrustProxySetting = boolean | number;
export type CookieSameSite = 'strict' | 'lax' | 'none';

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
  FASTAPI_BASE_URL: string;
  FASTAPI_INTROSPECTION_PUBLIC_KEY: string;
  FASTAPI_INTROSPECTION_PUBLIC_KEYS: Record<string, string>;
  FASTAPI_INTROSPECTION_ISSUER: string;
  FASTAPI_INTROSPECTION_AUDIENCE: string;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  GEMINI_REQUEST_TIMEOUT_MS: number;
  JWT_ACCESS_SECRET: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  ACCESS_TOKEN_TTL_MINUTES: number;
  REFRESH_TOKEN_TTL_DAYS: number;
  BCRYPT_ROUNDS: number;
  AUTH_MAX_FAILED_ATTEMPTS: number;
  AUTH_LOCKOUT_MINUTES: number;
  AUTH_RATE_LIMIT_WINDOW_MS: number;
  AUTH_RATE_LIMIT_MAX: number;
  COOKIE_SECURE: boolean;
  COOKIE_SAME_SITE: CookieSameSite;
  COOKIE_DOMAIN: string | undefined;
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

function validateJwtSecret(secret: string): void {
  const normalised = secret.toLowerCase();
  if (INSECURE_SECRET_MARKERS.some((marker) => normalised.includes(marker))) {
    throw new Error('JWT_ACCESS_SECRET looks like a placeholder; generate a random secret');
  }
}

const KEY_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

function validateRsaPublicKey(pem: string, label: string): void {
  try {
    const key = createPublicKey(pem.replace(/\\n/g, '\n'));
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      throw new Error('The key must be RSA with at least 2048 bits');
    }
  } catch {
    throw new Error(`${label} must be a valid RSA public key of at least 2048 bits`);
  }
}

function parseIntrospectionPublicKeys(raw: string): Record<string, string> {
  if (!raw.trim()) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('FASTAPI_INTROSPECTION_PUBLIC_KEYS must be a JSON object of key id to PEM');
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('FASTAPI_INTROSPECTION_PUBLIC_KEYS must be a JSON object of key id to PEM');
  }

  const entries = Object.entries(parsed);
  if (entries.length === 0) {
    throw new Error('FASTAPI_INTROSPECTION_PUBLIC_KEYS must contain at least one key');
  }

  const keys: Record<string, string> = {};
  for (const [keyId, value] of entries) {
    if (!KEY_ID_PATTERN.test(keyId)) {
      throw new Error(`FASTAPI_INTROSPECTION_PUBLIC_KEYS contains an invalid key id: ${keyId}`);
    }
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`FASTAPI_INTROSPECTION_PUBLIC_KEYS entry ${keyId} must be a PEM string`);
    }
    validateRsaPublicKey(value, `FASTAPI_INTROSPECTION_PUBLIC_KEYS entry ${keyId}`);
    keys[keyId] = value.replace(/\\n/g, '\n');
  }

  return keys;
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

  const data = parsed.data;
  validateJwtSecret(data.JWT_ACCESS_SECRET);

  const introspectionPublicKeys = parseIntrospectionPublicKeys(data.FASTAPI_INTROSPECTION_PUBLIC_KEYS);
  const hasSingleIntrospectionKey = Boolean(data.FASTAPI_INTROSPECTION_PUBLIC_KEY.trim());

  if (
    data.NODE_ENV === 'production' &&
    !hasSingleIntrospectionKey &&
    Object.keys(introspectionPublicKeys).length === 0
  ) {
    throw new Error(
      'FASTAPI_INTROSPECTION_PUBLIC_KEY or FASTAPI_INTROSPECTION_PUBLIC_KEYS is required in production',
    );
  }
  if (hasSingleIntrospectionKey) {
    validateRsaPublicKey(data.FASTAPI_INTROSPECTION_PUBLIC_KEY, 'FASTAPI_INTROSPECTION_PUBLIC_KEY');
  }

  if (data.NODE_ENV === 'production' && data.BCRYPT_ROUNDS < 12) {
    throw new Error('BCRYPT_ROUNDS must be at least 12 in production');
  }

  const cookieSecure = data.COOKIE_SECURE === 'auto' ? data.NODE_ENV === 'production' : data.COOKIE_SECURE === 'true';

  if (data.COOKIE_SAME_SITE === 'none' && !cookieSecure) {
    throw new Error('COOKIE_SAME_SITE=none requires a secure cookie');
  }

  return {
    ...data,
    FASTAPI_INTROSPECTION_PUBLIC_KEYS: introspectionPublicKeys,
    CORS_ORIGINS: parseCorsOrigins(data.CORS_ORIGINS, data.NODE_ENV),
    TRUST_PROXY: parseTrustProxy(data.TRUST_PROXY),
    RATE_LIMIT_ENABLED: data.RATE_LIMIT_ENABLED === 'true',
    COOKIE_SECURE: cookieSecure,
    COOKIE_DOMAIN: data.COOKIE_DOMAIN.trim() || undefined,
  };
}

export const env = loadEnv();
