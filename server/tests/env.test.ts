import { generateKeyPairSync } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { loadEnv } from '../src/config/env';

const base = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/floodsafe_v2_test',
  CORS_ORIGINS: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789abcdef',
  FASTAPI_INTROSPECTION_PUBLIC_KEY: process.env.FASTAPI_INTROSPECTION_PUBLIC_KEY,
};

describe('environment configuration', () => {
  it('applies safe development defaults', () => {
    const env = loadEnv(base);

    expect(env.PORT).toBe(4000);
    expect(env.HOST).toBe('0.0.0.0');
    expect(env.API_PREFIX).toBe('/api/v2');
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173']);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.RATE_LIMIT_ENABLED).toBe(true);
    expect(env.RATE_LIMIT_MAX).toBe(300);
    expect(env.ACCESS_TOKEN_TTL_MINUTES).toBe(15);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.COOKIE_SAME_SITE).toBe('strict');
  });

  it('parses explicit boolean and numeric settings', () => {
    const env = loadEnv({
      ...base,
      PORT: '4100',
      TRUST_PROXY: '1',
      RATE_LIMIT_ENABLED: 'false',
      RATE_LIMIT_MAX: '25',
    });

    expect(env.PORT).toBe(4100);
    expect(env.TRUST_PROXY).toBe(1);
    expect(env.RATE_LIMIT_ENABLED).toBe(false);
    expect(env.RATE_LIMIT_MAX).toBe(25);
  });

  it('rejects an invalid MongoDB URI', () => {
    expect(() =>
      loadEnv({
        ...base,
        MONGODB_URI: 'http://127.0.0.1:27017/floodsafe',
      }),
    ).toThrow(/MONGODB_URI/);
  });

  it('rejects a wildcard CORS origin', () => {
    expect(() =>
      loadEnv({
        ...base,
        CORS_ORIGINS: '*',
      }),
    ).toThrow(/wildcard/);
  });

  it('rejects plain HTTP non-localhost origins in production', () => {
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        CORS_ORIGINS: 'http://floodsafe.example.com',
      }),
    ).toThrow(/https/);
  });

  it('accepts HTTPS production origins', () => {
    const env = loadEnv({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://floodsafe.example.com,https://www.floodsafe.example.com',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'https://floodsafe.example.com',
      'https://www.floodsafe.example.com',
    ]);
  });

  it('requires a valid FastAPI service public key in production', () => {
    expect(() => loadEnv({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://floodsafe.example.com',
      BCRYPT_ROUNDS: '12',
      FASTAPI_INTROSPECTION_PUBLIC_KEY: '',
    })).toThrow(/FASTAPI_INTROSPECTION_PUBLIC_KEY/);
  });

  it('accepts a production key ring and rejects malformed or weak entries', () => {
    const strong = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    const weak = generateKeyPairSync('rsa', { modulusLength: 1024 })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();

    const env = loadEnv({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://floodsafe.example.com',
      BCRYPT_ROUNDS: '12',
      FASTAPI_INTROSPECTION_PUBLIC_KEY: '',
      FASTAPI_INTROSPECTION_PUBLIC_KEYS: JSON.stringify({ 'key-2026-01': strong }),
    });
    expect(env.FASTAPI_INTROSPECTION_PUBLIC_KEYS).toHaveProperty('key-2026-01');

    expect(() =>
      loadEnv({ ...base, FASTAPI_INTROSPECTION_PUBLIC_KEYS: '{not-json' }),
    ).toThrow(/JSON object/);

    expect(() =>
      loadEnv({
        ...base,
        FASTAPI_INTROSPECTION_PUBLIC_KEYS: JSON.stringify({ 'bad key!': strong }),
      }),
    ).toThrow(/invalid key id/);

    expect(() =>
      loadEnv({
        ...base,
        FASTAPI_INTROSPECTION_PUBLIC_KEYS: JSON.stringify({ 'weak-key': weak }),
      }),
    ).toThrow(/at least 2048 bits/);
  });

  it('normalises trailing slashes on CORS origins', () => {
    const env = loadEnv({
      ...base,
      CORS_ORIGINS: 'http://localhost:5173/',
    });

    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173']);
  });

  it('rejects CORS origins that include a path', () => {
    expect(() =>
      loadEnv({
        ...base,
        CORS_ORIGINS: 'http://localhost:5173/api',
      }),
    ).toThrow(/without paths/);
  });

  it('rejects an invalid trust proxy value', () => {
    expect(() =>
      loadEnv({
        ...base,
        TRUST_PROXY: 'yes',
      }),
    ).toThrow(/TRUST_PROXY/);
  });

  it('rejects a short JWT signing secret', () => {
    expect(() =>
      loadEnv({
        ...base,
        JWT_ACCESS_SECRET: 'too-short',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects a placeholder JWT signing secret', () => {
    expect(() =>
      loadEnv({
        ...base,
        JWT_ACCESS_SECRET: 'change-me-please-0123456789abcdef0123456789',
      }),
    ).toThrow(/placeholder/);
  });

  it('enables secure cookies automatically in production', () => {
    const env = loadEnv({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://floodsafe.example.com',
      BCRYPT_ROUNDS: '12',
    });

    expect(env.COOKIE_SECURE).toBe(true);
  });

  it('rejects SameSite=none without a secure cookie', () => {
    expect(() =>
      loadEnv({
        ...base,
        COOKIE_SAME_SITE: 'none',
        COOKIE_SECURE: 'false',
      }),
    ).toThrow(/secure/);
  });

  it('rejects weak bcrypt rounds in production', () => {
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://floodsafe.example.com',
        BCRYPT_ROUNDS: '4',
      }),
    ).toThrow(/BCRYPT_ROUNDS/);
  });

  it('rejects out-of-range token lifetimes', () => {
    expect(() => loadEnv({ ...base, ACCESS_TOKEN_TTL_MINUTES: '0' })).toThrow(/ACCESS_TOKEN_TTL_MINUTES/);
    expect(() => loadEnv({ ...base, REFRESH_TOKEN_TTL_DAYS: '31' })).toThrow(/REFRESH_TOKEN_TTL_DAYS/);
  });
});
