import { existsSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.RATE_LIMIT_ENABLED = 'false';
process.env.MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/floodsafe_v2_test';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef0123456789abcdef';
process.env.JWT_ISSUER = 'floodsafe-express';
process.env.JWT_AUDIENCE = 'floodsafe-api';
process.env.ACCESS_TOKEN_TTL_MINUTES = '15';
process.env.REFRESH_TOKEN_TTL_DAYS = '7';
process.env.BCRYPT_ROUNDS = '4';
process.env.AUTH_MAX_FAILED_ATTEMPTS = '5';
process.env.AUTH_LOCKOUT_MINUTES = '15';
process.env.AUTH_RATE_LIMIT_WINDOW_MS = '900000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAME_SITE = 'strict';
process.env.SERVICE_VERSION = '2.0.0-phase2';
const introspectionKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const introspectionPublicKey = introspectionKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
process.env.FASTAPI_INTROSPECTION_PUBLIC_KEY = introspectionPublicKey;
process.env.FASTAPI_INTROSPECTION_PUBLIC_KEYS = JSON.stringify({ 'test-key-1': introspectionPublicKey });
process.env.FASTAPI_INTROSPECTION_ISSUER = 'floodsafe-fastapi-test';
process.env.FASTAPI_INTROSPECTION_AUDIENCE = 'floodsafe-express-introspection';
process.env.TEST_FASTAPI_INTROSPECTION_PRIVATE_KEY = introspectionKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
// Test-only dummy value; all provider calls are mocked in AI tests.
process.env.GEMINI_API_KEY = 'test-only-not-a-real-gemini-key';

// mongodb-memory-server can use an installed MongoDB binary instead of
// downloading one. This keeps local test runs fast on the Windows development
// machine; CI can still let the package download its own binary.
if (!process.env.MONGOMS_SYSTEM_BINARY) {
  const candidates = [
    'C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    '/usr/bin/mongod',
    '/usr/local/bin/mongod',
  ];
  const systemBinary = candidates.find((candidate) => existsSync(candidate));
  if (systemBinary) {
    process.env.MONGOMS_SYSTEM_BINARY = systemBinary;
  }
}
